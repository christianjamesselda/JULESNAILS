import { element, button, imageThumbnail, lookbookEndpoint, lookbookImageURL, peso } from './lookbook-elements.js';
import { bulkImageUploader, collectionEditor, designImageEditor } from './lookbook-editors.js';

export function setupLookbookManager({ api, auth, onChange }) {
  const status = document.getElementById('lookbook-manager-status');
  const collectionList = document.getElementById('lookbook-manager-list');
  const photoPanel = document.getElementById('lookbook-manage-photos');
  const search = document.getElementById('lookbook-search');
  const priceFilter = document.getElementById('lookbook-price-filter');
  const editor = document.getElementById('lookbook-editor');
  const editorTitle = document.getElementById('lookbook-editor-title');
  const editorContent = document.getElementById('lookbook-editor-content');
  const editorStatus = document.getElementById('lookbook-editor-status');
  const editorClose = editor.querySelector('[data-close]');
  const confirmation = document.getElementById('lookbook-confirm');
  const addCollection = document.getElementById('lookbook-add-collection');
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

  function openEditor(title, content) {
    if (busy) return;
    editorTitle.textContent = title;
    editorStatus.textContent = '';
    editorContent.replaceChildren(content.form || content);
    disposeEditor = content.dispose;
    editor.showModal();
    editor.scrollTop = 0;
  }

  editorClose.addEventListener('click', () => editor.close());
  editor.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  editor.addEventListener('close', () => {
    clearPreviews(editorContent);
    disposeEditor?.();
    disposeEditor = undefined;
    editorContent.replaceChildren();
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

  async function saveEditor(control, getBody) {
    if (busy) return;
    setBusy(true);
    control.disabled = true;
    editorStatus.textContent = 'Saving changes…';
    try {
      await mutate(await getBody());
      editor.close();
      await refresh();
      status.textContent = 'Changes saved.';
      status.focus();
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
      status.textContent = message;
      const focusTarget = focusId ? document.getElementById(focusId) : status;
      (focusTarget || status).focus();
    } catch (error) { status.textContent = error.message; }
    finally { control.disabled = false; setBusy(false); }
  }

  function addPhotos(collection) {
    openEditor(`Add photos to ${collection.name}`, bulkImageUploader({
      api, auth, ownerThumbnail, setBusy, status: editorStatus,
      upload: fields => mutate({ action: 'save-photo', collectionId: collection.id, ...fields }),
      changed: refresh,
      done(message) { editor.close(); status.textContent = message; status.focus(); },
    }));
  }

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
    collectionList.replaceChildren();
    for (const [index, collection] of collections.entries()) {
      const { id, name, count, coverId, coverAlt, coverName, description, published } = collection;
      if ((price && Number(price) !== collection.price) || (text && !`${name} ${description}`.toLowerCase().includes(text))) continue;
      const card = element('article', 'lookbook-manager-card');
      const body = element('div', 'lookbook-manager-body');
      if (coverId) card.append(thumbnail(coverId, coverAlt || coverName || `${name} cover`));
      body.append(element('h3', '', name), element('p', 'lookbook-manager-meta',
        `${peso.format(collection.price)} · ${count} ${count === 1 ? 'photo' : 'photos'} · ${published ? 'Published' : 'Hidden'}`));
      const actions = element('div', 'lookbook-actions');
      const view = button(selected === id ? 'Viewing designs' : 'View Designs');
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
      const edit = button('Edit collection');
      edit.addEventListener('click', () => openEditor('Edit collection', collectionEditor(collection, saveEditor)));
      const upload = button('Add Photos', 'primary');
      upload.addEventListener('click', () => addPhotos(collection));
      const remove = button('Delete collection', 'danger');
      remove.addEventListener('click', () => confirmDelete(`Delete ${name}?`,
        'This deletes the collection and the photos added to it. Copies in the Nail Art Portfolio stay available.',
        () => act(remove, { action: 'delete-collection', id }, 'Collection deleted.', addCollection.id)));
      actions.append(view, upload, edit);
      if (!text && !price) addMoveButtons(actions, collections, index);
      actions.append(remove);
      body.append(actions);
      card.append(body);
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
