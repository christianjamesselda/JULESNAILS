import { element, button, icon, imageThumbnail, lookbookEndpoint, lookbookImageURL, peso } from './lookbook-elements.js?v=2';
import { bulkImageUploader, collectionEditor, designImageEditor } from './lookbook-editors.js?v=2';

export function setupLookbookManager({ api, auth, onChange }) {
  const status = document.getElementById('lookbook-manager-status');
  const collectionList = document.getElementById('lookbook-manager-list');
  const photoPanel = document.getElementById('lookbook-manage-photos');
  const search = document.getElementById('lookbook-search');
  const priceFilter = document.getElementById('lookbook-price-filter');
  const editor = document.getElementById('lookbook-editor');
  const editorTitle = document.getElementById('lookbook-editor-title');
  const editorSubtitle = document.getElementById('lookbook-editor-subtitle');
  const editorContent = document.getElementById('lookbook-editor-content');
  const editorStatus = document.getElementById('lookbook-editor-status');
  const editorClose = editor.querySelector('[data-close]');
  const confirmation = document.getElementById('lookbook-confirm');
  const addCollection = document.getElementById('lookbook-add-collection');
  const menu = document.getElementById('lookbook-action-menu');
  const toast = document.getElementById('lookbook-toast');
  const nativePopover = typeof menu.showPopover === 'function';
  if (!nativePopover) menu.removeAttribute('popover');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let collections = [];
  let selected;
  let photos = [];
  let more = false;
  let photoRevision = 0;
  let loading;
  let busy = false;
  let disposeEditor;
  let confirmedAction;
  let draggedPhoto;
  let menuTrigger;
  let toastTimer;
  let editorInvokerId;
  let editorRevision = 0;

  const thumbnailObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) loadThumbnail(entry.target);
  }) : null;

  async function loadThumbnail(image) {
    thumbnailObserver?.unobserve(image);
    if (!image.isConnected) return;
    try {
      const response = await fetch(image.dataset.source, { headers: auth() });
      if (!response.ok) return;
      const blob = await response.blob();
      if (!image.isConnected) return;
      const url = URL.createObjectURL(blob);
      image.onload = image.onerror = () => URL.revokeObjectURL(url);
      image.src = url;
    } catch { /* A thumbnail failure does not disable editing. */ }
  }

  function ownerThumbnail(source, alt) {
    const image = imageThumbnail(alt);
    image.dataset.source = source;
    if (thumbnailObserver) thumbnailObserver.observe(image);
    else queueMicrotask(() => loadThumbnail(image));
    return image;
  }

  function thumbnail(photoId, alt) {
    return ownerThumbnail(`${lookbookImageURL(photoId)}&manage=1`, alt);
  }

  function clearPreviews(container) {
    container.querySelectorAll('img[data-source]').forEach(image => thumbnailObserver?.unobserve(image));
  }

  const mutate = body => api(lookbookEndpoint, { method: 'POST', headers: auth(), body: JSON.stringify(body) });
  const ownerRead = query => api(`${lookbookEndpoint}?manage=1${query}`, { headers: auth() });

  function setBusy(value) {
    busy = value;
    editorClose.disabled = value;
  }

  function openEditor(title, content, subtitle = '') {
    if (busy) return;
    editorRevision++;
    editorInvokerId = document.activeElement.id;
    editorTitle.textContent = title;
    editorSubtitle.textContent = subtitle;
    editorSubtitle.hidden = !subtitle;
    editorStatus.textContent = '';
    const form = content.form || content;
    if (!form.contains(editorStatus)) editor.append(editorStatus);
    clearPreviews(editorContent);
    editorContent.replaceChildren(form);
    disposeEditor = content.dispose;
    editor.showModal();
    editor.scrollTop = 0;
  }

  editorClose.addEventListener('click', () => editor.close());
  editor.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  editor.addEventListener('close', () => {
    const revision = editorRevision;
    const dispose = disposeEditor;
    disposeEditor = undefined;
    const cleanUp = () => {
      dispose?.();
      if (editor.open || revision !== editorRevision) return;
      clearPreviews(editorContent);
      editor.append(editorStatus);
      editorContent.replaceChildren();
    };
    if (!reduced.matches) setTimeout(cleanUp, 200);
    else cleanUp();
  });
  confirmation.addEventListener('close', () => {
    const action = confirmedAction;
    confirmedAction = undefined;
    const confirmed = confirmation.returnValue === 'delete';
    confirmation.returnValue = '';
    if (confirmed) action?.();
  });

  function confirmDelete(title, message, action) {
    if (busy) return;
    document.getElementById('lookbook-confirm-title').textContent = title;
    document.getElementById('lookbook-confirm-message').textContent = message;
    confirmedAction = action;
    confirmation.showModal();
  }

  async function refresh() {
    await load();
    onChange();
  }

  function notify(message, focusId) {
    clearTimeout(toastTimer);
    status.textContent = '';
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 4200);
    if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
  }

  async function saveEditor(control, getBody) {
    if (busy) return;
    setBusy(true);
    control.disabled = true;
    editorStatus.textContent = 'Saving changes…';
    try {
      await mutate(await getBody());
      editor.close();
      await refresh();
      notify('Changes saved.', editorInvokerId);
    } catch (error) { editorStatus.textContent = error.message; }
    finally { control.disabled = false; setBusy(false); }
  }

  async function act(control, body, message, focusId) {
    if (busy) return;
    setBusy(true);
    control.disabled = true;
    status.textContent = 'Saving changes…';
    try {
      await mutate(body);
      await refresh();
      notify(message, focusId);
    } catch (error) { status.textContent = error.message; }
    finally { control.disabled = false; setBusy(false); }
  }

  function addPhotos(collection) {
    if (busy) return;
    openEditor('Add Photos', bulkImageUploader({
      api, auth, ownerThumbnail, setBusy, status: editorStatus,
      upload: fields => mutate({ action: 'save-photo', collectionId: collection.id, ...fields }),
      changed: refresh,
      done(message) { editor.close(); notify(message, editorInvokerId); },
    }), `${collection.name} · ${peso.format(collection.price)}`);
  }

  function closeMenu(restoreFocus = false) {
    if (!menuTrigger) return;
    const trigger = menuTrigger;
    menuTrigger = undefined;
    trigger.setAttribute('aria-expanded', 'false');
    if (nativePopover && menu.matches(':popover-open')) menu.hidePopover();
    if (!nativePopover) menu.hidden = true;
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  function openMenu(trigger, collection, index) {
    if (busy) return;
    if (menuTrigger === trigger) { closeMenu(true); return; }
    closeMenu();
    menuTrigger = trigger;
    const { id, name, published } = collection;
    const addAction = (text, iconName, action, { danger = false, disabled = false } = {}) => {
      const control = button(text, danger ? 'danger' : 'secondary', iconName);
      control.disabled = disabled;
      control.addEventListener('click', () => { closeMenu(true); action(); });
      menu.append(control);
    };
    menu.replaceChildren();
    menu.setAttribute('aria-label', `Actions for ${name}`);
    addAction('Edit collection', 'pencil', () => openEditor('Edit collection', collectionEditor(collection, saveEditor)));
    for (const [step, text, glyph] of [[-1, 'Move up', 'arrow-up'], [1, 'Move down', 'arrow-down']]) {
      const target = collections[index + step];
      addAction(text, glyph, () => act(trigger, { action: 'reorder', id, target: target.id }, 'Order saved.', trigger.id), { disabled: !target });
    }
    addAction('Publish collection', 'eye', () => act(trigger, { action: 'publish-collection', id, published: true }, 'Collection published.', trigger.id), { disabled: published });
    addAction('Hide collection', 'eye-off', () => act(trigger, { action: 'publish-collection', id, published: false }, 'Collection hidden.', trigger.id), { disabled: !published });
    addAction('Delete collection', 'trash', () => confirmDelete(`Delete ${name}?`,
      'This deletes the collection and the photos added to it. Copies in the Nail Art Portfolio stay available.',
      () => act(trigger, { action: 'delete-collection', id }, 'Collection deleted.', addCollection.id)), { danger: true });
    trigger.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    menu.style.top = '0px';
    menu.style.left = '0px';
    if (nativePopover) menu.showPopover();
    const anchor = trigger.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const top = anchor.bottom + height + 8 <= innerHeight ? anchor.bottom + 4 : anchor.top - height - 4;
    menu.style.left = `${Math.max(8, Math.min(anchor.right - width, innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(top, innerHeight - height - 8))}px`;
    menu.querySelector('button:not(:disabled)').focus({ preventScroll: true });
  }

  menu.addEventListener('toggle', event => { if (event.newState === 'closed' && !menu.matches(':popover-open')) closeMenu(); });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
  });
  document.addEventListener('pointerdown', event => {
    if (menuTrigger && !menu.contains(event.target) && !menuTrigger.contains(event.target)) closeMenu();
  });
  document.getElementById('admin-dialog').addEventListener('scroll', () => closeMenu());
  window.addEventListener('resize', () => closeMenu());

  function addMoveButtons(parent, items, index, collectionId) {
    const item = items[index];
    for (const [direction, label] of [[-1, 'Move up'], [1, 'Move down']]) {
      const move = button(label);
      const target = items[index + direction];
      move.disabled = !target;
      move.id = `lookbook-move-${item.id}-${direction}`;
      if (target) move.addEventListener('click', () => act(move, { action: 'reorder', id: item.id, target: target.id, collectionId },
        'Order saved.', `lookbook-move-${item.id}-${-direction}`));
      parent.append(move);
    }
  }

  function renderCollections() {
    const text = search.value.trim().toLowerCase();
    const price = priceFilter.value;
    clearPreviews(collectionList);
    closeMenu();
    collectionList.replaceChildren();
    for (const [index, collection] of collections.entries()) {
      const { id, name, count, coverId, coverAlt, coverName, description, published } = collection;
      if ((price && Number(price) !== collection.price) || (text && !`${name} ${description}`.toLowerCase().includes(text))) continue;
      const card = element('article', 'lookbook-manager-card lookbook-collection-card');
      const frame = element('div', 'lookbook-collection-cover');
      frame.append(coverId ? thumbnail(coverId, coverAlt || coverName || `${name} cover`) : icon('image'));
      const body = element('div', 'lookbook-collection-info');
      const meta = element('p', 'lookbook-manager-meta');
      meta.append(element('strong', 'lookbook-price', peso.format(collection.price)),
        ` · ${count} ${count === 1 ? 'design' : 'designs'} · `, element('span', published ? 'lookbook-published' : '', published ? 'Published' : 'Hidden'));
      body.append(element('h3', '', name), meta);
      const trigger = button('', 'lookbook-menu-trigger', 'ellipsis');
      trigger.id = `lookbook-menu-${id}`;
      trigger.setAttribute('aria-label', `Actions for ${name}`);
      trigger.setAttribute('aria-controls', menu.id);
      trigger.setAttribute('aria-expanded', 'false');
      trigger.addEventListener('click', () => openMenu(trigger, collection, index));
      const actions = element('div', 'lookbook-collection-actions');
      const view = button('View Designs', 'secondary', 'image');
      view.setAttribute('aria-pressed', String(selected === id));
      view.addEventListener('click', async () => {
        if (busy) return;
        selected = id;
        photos = [];
        more = false;
        renderCollections();
        renderPhotos();
        await loadPhotos(0);
        document.getElementById('lookbook-manage-photos-title')?.focus();
      });
      const upload = button('Add Photos', 'primary', 'upload');
      upload.id = `lookbook-add-photos-${id}`;
      upload.addEventListener('click', () => addPhotos(collection));
      actions.append(view, upload);
      card.append(frame, body, trigger, actions);
      collectionList.append(card);
    }
    if (!collectionList.childElementCount) collectionList.append(element('p', 'muted', collections.length ? 'No collections match your search.' : 'No collections yet.'));
  }

  function designCard(photo, index, collection) {
    const card = element('article', 'lookbook-manager-card');
    const name = photo.name || `Design ${index + 1}`;
    const body = element('div', 'lookbook-manager-body');
    card.append(thumbnail(photo.id, photo.alt || name));
    body.append(element('h4', '', name), element('p', 'lookbook-manager-meta',
      `${photo.published ? 'Published' : 'Hidden'}${collection.coverId === photo.id ? ' · Album cover' : ''}`));
    const actions = element('div', 'lookbook-actions');
    const edit = button('Edit design');
    edit.addEventListener('click', () => openEditor('Edit nail design', designImageEditor(photo, collection.id, collections, saveEditor)));
    const cover = button('Set as cover');
    cover.disabled = collection.coverId === photo.id;
    cover.addEventListener('click', () => act(cover, { action: 'set-cover', id: collection.id, photoId: photo.id }, 'Album cover saved.'));
    const remove = button('Delete photo', 'danger');
    remove.addEventListener('click', () => confirmDelete(`Delete ${name}?`, 'This removes the photo from the lookbook.',
      () => act(remove, { action: 'delete-photo', id: photo.id }, 'Photo deleted.', 'lookbook-manage-photos-title')));
    actions.append(edit, cover);
    addMoveButtons(actions, photos, index, collection.id);
    actions.append(remove);
    const handle = element('span', 'lookbook-drag-handle', 'Drag to reorder');
    handle.draggable = true;
    handle.setAttribute('aria-hidden', 'true');
    handle.addEventListener('dragstart', event => {
      draggedPhoto = photo.id;
      event.dataTransfer.setData('text/plain', photo.id);
      event.dataTransfer.effectAllowed = 'move';
    });
    handle.addEventListener('dragend', () => { draggedPhoto = undefined; });
    card.addEventListener('dragover', event => {
      if (busy || !draggedPhoto || draggedPhoto === photo.id) return;
      event.preventDefault();
      card.classList.add('is-over');
    });
    card.addEventListener('dragleave', event => { if (!card.contains(event.relatedTarget)) card.classList.remove('is-over'); });
    card.addEventListener('drop', event => {
      if (!draggedPhoto) return;
      event.preventDefault();
      card.classList.remove('is-over');
      if (draggedPhoto !== photo.id) act(edit, { action: 'reorder', id: draggedPhoto, target: photo.id, collectionId: collection.id }, 'Photo order saved.');
    });
    body.append(actions, handle);
    card.append(body);
    return card;
  }

  function renderPhotos() {
    clearPreviews(photoPanel);
    photoPanel.replaceChildren();
    const collection = collections.find(item => item.id === selected);
    photoPanel.hidden = !collection;
    if (!collection) return;
    const title = element('h3', '', `${collection.name} designs`);
    title.id = 'lookbook-manage-photos-title';
    title.tabIndex = -1;
    const upload = button('Add Photos', 'primary');
    upload.addEventListener('click', () => addPhotos(collection));
    photoPanel.append(title, upload, ...photos.map((photo, index) => designCard(photo, index, collection)));
    if (!photos.length) photoPanel.append(element('p', 'muted', collection.count ? 'Loading designs…' : 'No photos in this collection.'));
    if (more) {
      const moreButton = button('Load more photos');
      moreButton.addEventListener('click', async () => { moreButton.disabled = true; await loadPhotos(photos.length); moreButton.disabled = false; });
      photoPanel.append(moreButton);
    }
  }

  async function loadPhotos(offset, target = 24) {
    if (!selected) return;
    const revision = ++photoRevision;
    const id = selected;
    const loaded = offset ? photos.slice() : [];
    try {
      let next;
      do {
        next = await ownerRead(`&collection=${id}&offset=${loaded.length}`);
        if (revision !== photoRevision || id !== selected) return;
        loaded.push(...next.photos);
      } while (next.more && loaded.length < target);
      photos = loaded;
      more = next.more;
      renderPhotos();
    } catch (error) {
      if (revision === photoRevision) status.textContent = error.message;
    }
  }

  function load() {
    loading ??= (async () => {
      status.textContent = 'Loading lookbook…';
      try {
        collections = await ownerRead('');
        addCollection.disabled = false;
        const currentPrice = priceFilter.value;
        const prices = [...new Set(collections.map(item => item.price))].sort((a, b) => a - b);
        priceFilter.replaceChildren(new Option('All prices', ''), ...prices.map(price => new Option(peso.format(price), price)));
        priceFilter.value = prices.includes(Number(currentPrice)) ? currentPrice : '';
        if (!collections.some(item => item.id === selected)) { selected = undefined; photos = []; more = false; }
        renderCollections();
        status.textContent = '';
        if (selected) await loadPhotos(0, photos.length);
        else renderPhotos();
      } catch (error) { status.textContent = error.message; }
      finally { loading = undefined; }
    })();
    return loading;
  }

  addCollection.addEventListener('click', () => openEditor('Add price collection', collectionEditor({}, saveEditor)));
  search.addEventListener('input', renderCollections);
  priceFilter.addEventListener('change', renderCollections);
  return load;
}
