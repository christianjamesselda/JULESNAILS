import { element, button, icon, imageThumbnail, lookbookEndpoint, lookbookImageURL, peso } from './lookbook-elements.js?v=3';
import { bulkImageUploader, collectionEditor, designImageEditor, moveDesignEditor } from './lookbook-editors.js?v=3';

export function setupLookbookManager({ api, auth, onChange }) {
  const status = document.getElementById('lookbook-manager-status');
  const collectionList = document.getElementById('lookbook-manager-list');
  const search = document.getElementById('lookbook-search');
  const priceFilter = document.getElementById('lookbook-price-filter');
  const editor = document.getElementById('lookbook-editor');
  const editorTitle = document.getElementById('lookbook-editor-title');
  const editorSubtitle = document.getElementById('lookbook-editor-subtitle');
  const editorContent = document.getElementById('lookbook-editor-content');
  const editorStatus = document.getElementById('lookbook-editor-status');
  const editorClose = editor.querySelector('[data-close]');
  const confirmation = document.getElementById('lookbook-confirm');
  const confirmAccept = document.getElementById('lookbook-confirm-accept');
  const confirmCancel = document.getElementById('lookbook-confirm-cancel');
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
  let photosLoading = false;
  let photoError = '';
  let photoRevision = 0;
  let loading;
  let busy = false;
  let disposeEditor;
  let editorDirty;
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
    editorDirty = content.isDirty;
    editor.showModal();
    editor.scrollTop = 0;
  }

  function requestEditorClose() {
    if (busy) return;
    if (editorDirty?.()) {
      if (!confirmation.open) confirm('Discard changes?', 'Your edits to this design will be lost.',
        () => editor.close(), 'Discard changes', 'Keep editing');
    } else editor.close();
  }

  editorClose.addEventListener('click', requestEditorClose);
  editor.addEventListener('cancel', event => {
    if (busy || editorDirty?.()) {
      event.preventDefault();
      requestEditorClose();
    }
  });
  editor.addEventListener('close', () => {
    const revision = editorRevision;
    const dispose = disposeEditor;
    disposeEditor = undefined;
    editorDirty = undefined;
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
    if (confirmation.open) return;
    const action = confirmedAction;
    confirmedAction = undefined;
    const confirmed = confirmation.returnValue === 'confirm';
    confirmation.returnValue = '';
    if (confirmed) action?.();
  });

  function confirm(title, message, action, accept = 'Delete', cancel = 'Cancel') {
    if (busy) return;
    document.getElementById('lookbook-confirm-title').textContent = title;
    document.getElementById('lookbook-confirm-message').textContent = message;
    confirmAccept.textContent = accept;
    confirmCancel.textContent = cancel;
    confirmedAction = action;
    confirmation.returnValue = '';
    confirmation.showModal();
  }

  async function refresh(requiredPhotos = 0) {
    await load(requiredPhotos);
    onChange();
  }

  function notify(message, focusId, error = false) {
    clearTimeout(toastTimer);
    status.textContent = '';
    toast.classList.toggle('is-error', error);
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 4200);
    if (focusId) {
      const target = document.getElementById(focusId) || document.getElementById(`lookbook-view-${selected}`);
      target?.focus({ preventScroll: true });
    }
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

  async function act(control, body, message, focusId, requiredPhotos = 0) {
    if (busy) return;
    setBusy(true);
    control.disabled = true;
    status.textContent = 'Saving changes…';
    try {
      await mutate(typeof body === 'function' ? await body() : body);
      await refresh(requiredPhotos);
      notify(message, focusId);
    } catch (error) {
      control.disabled = false;
      notify(error.message, focusId, true);
    }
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

  function openMenu(trigger, buildActions, focusLast = false) {
    if (busy) return;
    if (menuTrigger === trigger) { closeMenu(true); return; }
    closeMenu();
    menuTrigger = trigger;
    menu.replaceChildren();
    menu.setAttribute('aria-labelledby', trigger.id);
    const addAction = (text, iconName, action, { danger = false, disabled = false } = {}) => {
      const control = button(text, danger ? 'danger' : 'secondary', iconName);
      control.disabled = disabled;
      control.tabIndex = -1;
      control.setAttribute('role', 'menuitem');
      control.addEventListener('click', () => { closeMenu(true); action(); });
      menu.append(control);
    };
    buildActions(addAction, trigger);
    trigger.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    menu.style.top = '0px';
    menu.style.left = '0px';
    if (nativePopover) menu.showPopover({ source: trigger });
    const anchor = trigger.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const top = anchor.bottom + height + 8 <= innerHeight ? anchor.bottom + 4 : anchor.top - height - 4;
    menu.style.left = `${Math.max(8, Math.min(anchor.right - width, innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(top, innerHeight - height - 8))}px`;
    const enabled = [...menu.querySelectorAll('button:not(:disabled)')];
    enabled.at(focusLast ? -1 : 0)?.focus();
  }

  function actionTrigger(id, name, buildActions) {
    const trigger = button('', 'lookbook-menu-trigger', 'ellipsis');
    trigger.id = id;
    trigger.setAttribute('aria-label', name);
    trigger.setAttribute('aria-controls', menu.id);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', () => openMenu(trigger, buildActions));
    trigger.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      openMenu(trigger, buildActions, event.key === 'ArrowUp');
    });
    return trigger;
  }

  menu.addEventListener('toggle', event => { if (event.newState === 'closed' && !menu.matches(':popover-open')) closeMenu(); });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === 'Tab') { closeMenu(true); return; }
    const items = [...menu.querySelectorAll('button:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const last = items.length - 1;
    const next = { ArrowDown: index === last ? 0 : index + 1, ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  });
  document.addEventListener('pointerdown', event => {
    if (menuTrigger && !menu.contains(event.target) && !menuTrigger.contains(event.target)) closeMenu();
  });
  document.getElementById('admin-dialog').addEventListener('scroll', () => closeMenu());
  window.addEventListener('resize', () => closeMenu());

  function addReorderActions(addAction, trigger, items, index, collectionId) {
    const item = items[index];
    for (const [direction, label, glyph] of [[-1, 'Move up', 'arrow-up'], [1, 'Move down', 'arrow-down']]) {
      const target = items[index + direction];
      const crossesPage = Boolean(collectionId && direction === 1 && !target && more);
      addAction(label, glyph, () => act(trigger, async () => {
        const adjacent = target || (await ownerRead(`&collection=${collectionId}&offset=${items.length}`)).photos[0];
        if (!adjacent) throw new Error('The order has changed. Refresh the collection and try again.');
        return { action: 'reorder', id: item.id, target: adjacent.id, collectionId };
      }, 'Order saved.', trigger.id, crossesPage ? items.length + 1 : 0), { disabled: !target && !crossesPage });
    }
  }

  function setExpanded(id, expanded) {
    const view = document.getElementById(`lookbook-view-${id}`);
    if (!view) return;
    view.setAttribute('aria-expanded', String(expanded));
    view.lastChild.textContent = expanded ? 'Hide Designs' : 'View Designs';
    document.getElementById(`lookbook-designs-${id}`).inert = !expanded;
  }

  function toggleCollection(id) {
    if (busy) return;
    const previous = selected;
    closeMenu();
    photoRevision++;
    selected = previous === id ? undefined : id;
    if (previous) setExpanded(previous, false);
    photos = [];
    more = false;
    photosLoading = false;
    photoError = '';
    if (selected) {
      setExpanded(selected, true);
      loadPhotos(0);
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
      const summary = element('div', 'lookbook-collection-summary');
      const frame = element('div', 'lookbook-collection-cover');
      frame.append(coverId ? thumbnail(coverId, coverAlt || coverName || `${name} cover`) : icon('image'));
      const body = element('div', 'lookbook-collection-info');
      const meta = element('p', 'lookbook-manager-meta');
      meta.append(element('strong', 'lookbook-price', peso.format(collection.price)),
        element('span', '', `${count} ${count === 1 ? 'design' : 'designs'}`),
        element('span', published ? 'lookbook-published' : '', published ? 'Published' : 'Hidden'));
      const title = element('h3', '', name);
      title.id = `lookbook-title-${id}`;
      body.append(title, meta);
      const trigger = actionTrigger(`lookbook-menu-${id}`, `Actions for ${name}`, (addAction, control) => {
        addAction('Edit collection', 'pencil', () => openEditor('Edit collection', collectionEditor(collection, saveEditor)));
        addReorderActions(addAction, control, collections, index);
        const visibility = published ? 'Hide collection' : 'Publish collection';
        addAction(visibility, published ? 'eye-off' : 'eye', () => act(control,
          { action: 'publish-collection', id, published: !published },
          published ? 'Collection hidden.' : 'Collection published.', control.id));
        addAction('Delete collection', 'trash', () => confirm(`Delete ${name}?`,
          'This deletes the collection and the photos added to it. Copies in the Nail Art Portfolio stay available.',
          () => act(control, { action: 'delete-collection', id }, 'Collection deleted.', addCollection.id)), { danger: true });
      });
      const view = button('View Designs', 'secondary lookbook-view-designs', 'chevron-down');
      view.id = `lookbook-view-${id}`;
      view.setAttribute('aria-controls', `lookbook-designs-${id}`);
      view.addEventListener('click', () => toggleCollection(id));
      const upload = button('Add Photos', 'primary', 'upload');
      upload.id = `lookbook-add-photos-${id}`;
      upload.addEventListener('click', () => addPhotos(collection));
      const actions = element('div', 'lookbook-collection-actions');
      actions.append(view, upload);
      const panel = element('section', 'lookbook-collection-disclosure');
      panel.id = `lookbook-designs-${id}`;
      panel.setAttribute('aria-labelledby', title.id);
      panel.append(element('div', 'lookbook-collection-disclosure-inner'));
      summary.append(frame, body, actions, trigger);
      card.append(summary, panel);
      collectionList.append(card);
      setExpanded(id, selected === id);
    }
    if (!collectionList.childElementCount) collectionList.append(element('p', 'muted', collections.length ? 'No collections match your search.' : 'No collections yet.'));
    renderPhotos();
  }

  function designCard(photo, index, collection) {
    const card = element('article', 'lookbook-manager-card lookbook-design-card');
    const name = photo.name || `Design ${index + 1}`;
    const body = element('div', 'lookbook-manager-body');
    const isCover = collection.coverId === photo.id;
    const badges = element('div', 'lookbook-design-badges');
    badges.append(element('span', photo.published ? 'lookbook-published' : '', photo.published ? 'Published' : 'Hidden'));
    if (isCover) badges.append(element('span', 'lookbook-cover-badge', 'Album cover'));
    body.append(element('h4', '', name), badges);
    const trigger = actionTrigger(`lookbook-photo-menu-${photo.id}`, `Actions for ${name}`, (addAction, control) => {
      addAction('Edit design', 'pencil', () => openEditor('Edit Design', designImageEditor(
        photo, collection.id, thumbnail(photo.id, photo.alt || name), saveEditor, requestEditorClose)));
      addAction('Set as album cover', 'image', () => act(control,
        { action: 'set-cover', id: collection.id, photoId: photo.id }, 'Album cover saved.', control.id), { disabled: isCover });
      addReorderActions(addAction, control, photos, index, collection.id);
      const destinations = collections.filter(item => item.id !== collection.id);
      addAction('Move to another collection', 'arrow-right', () => openEditor('Move Design',
        moveDesignEditor(photo, destinations, saveEditor, requestEditorClose), name), { disabled: !destinations.length });
      addAction(photo.published ? 'Hide design' : 'Publish design', photo.published ? 'eye-off' : 'eye', () => act(control,
        { action: 'save-photo', id: photo.id, collectionId: collection.id, name: photo.name,
          description: photo.description, alt: photo.alt, published: !photo.published },
        photo.published ? 'Design hidden.' : 'Design published.', control.id));
      addAction('Delete photo', 'trash', () => confirm(`Delete ${name}?`, 'This removes the photo from the lookbook.',
        () => act(control, { action: 'delete-photo', id: photo.id }, 'Photo deleted.', `lookbook-view-${collection.id}`)), { danger: true });
    });
    const handle = thumbnail(photo.id, '');
    handle.draggable = true;
    handle.addEventListener('dragstart', event => {
      if (busy) { event.preventDefault(); return; }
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
      if (draggedPhoto !== photo.id) act(trigger,
        { action: 'reorder', id: draggedPhoto, target: photo.id, collectionId: collection.id },
        'Photo order saved.', `lookbook-photo-menu-${draggedPhoto}`);
    });
    card.append(handle, body, trigger);
    return card;
  }

  function renderPhotos() {
    const collection = collections.find(item => item.id === selected);
    const panel = document.getElementById(`lookbook-designs-${selected}`)?.firstElementChild;
    if (!collection || !panel) return;
    clearPreviews(panel);
    const content = element('div', 'lookbook-designs');
    const header = element('header', 'lookbook-designs-heading');
    header.append(element('h4', '', 'Collection Designs'), element('p', 'muted',
      `${collection.count} ${collection.count === 1 ? 'photo' : 'photos'}`));
    content.append(header);
    if (photos.length) {
      const list = element('div', 'lookbook-design-list');
      list.append(...photos.map((photo, index) => designCard(photo, index, collection)));
      content.append(list);
    }
    if (photoError) {
      const retry = button('Retry loading designs');
      retry.addEventListener('click', () => loadPhotos(photos.length, photos.length + 24));
      content.append(element('p', 'muted', photoError), retry);
    } else if (photosLoading && !photos.length) content.append(element('p', 'muted', 'Loading designs…'));
    else if (!photos.length) content.append(element('p', 'muted', 'No photos in this collection yet.'));
    if (more) {
      const moreButton = button('Load more photos');
      moreButton.disabled = photosLoading;
      moreButton.addEventListener('click', async () => {
        moreButton.disabled = true;
        const count = photos.length;
        await loadPhotos(count);
        if (selected === collection.id && photos[count]) {
          document.getElementById(`lookbook-photo-menu-${photos[count].id}`)?.focus();
        }
      });
      content.append(moreButton);
    }
    panel.replaceChildren(content);
  }

  async function loadPhotos(offset, target = 24) {
    if (!selected) return;
    const revision = ++photoRevision;
    const id = selected;
    const loaded = offset ? photos.slice() : [];
    photosLoading = true;
    photoError = '';
    if (!offset) renderPhotos();
    try {
      let next;
      do {
        next = await ownerRead(`&collection=${id}&offset=${loaded.length}`);
        if (revision !== photoRevision || id !== selected) return;
        loaded.push(...next.photos);
      } while (next.more && loaded.length < target);
      photos = loaded;
      more = next.more;
    } catch (error) {
      if (revision === photoRevision) photoError = error.message;
    } finally {
      if (revision === photoRevision) {
        photosLoading = false;
        renderPhotos();
      }
    }
  }

  function load(requiredPhotos = 0) {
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
        if (selected) await loadPhotos(0, Math.max(photos.length, requiredPhotos));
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
