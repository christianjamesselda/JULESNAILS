import { AutoScroll, EmblaCarousel } from '../vendor/studio.js?v=4';
import { renderIcons } from './studio-design.js?v=3';
import { icon } from './lookbook-elements.js?v=3';

const endpoint = '/api/portfolio';
const imageURL = id => `${endpoint}?id=${encodeURIComponent(id)}`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text, className, icon) {
  const node = element('button', className, text);
  node.type = 'button';
  if (icon) {
    const placeholder = element('span');
    placeholder.dataset.icon = icon;
    node.prepend(placeholder);
  }
  return node;
}

function openPortfolioPhoto(photo) {
  const image = document.getElementById('portfolio-viewer-image');
  image.src = imageURL(photo.id);
  image.alt = photo.title || 'Nail design by Jules Nail Studio';
  document.getElementById('portfolio-viewer-title').textContent = photo.title || 'Nail design';
  const description = document.getElementById('portfolio-viewer-description');
  description.textContent = photo.description;
  description.hidden = !photo.description;
  document.getElementById('portfolio-viewer').showModal();
}

function setupGallery(api) {
  const section = document.getElementById('portfolio');
  const track = document.getElementById('portfolio-track');
  const reel = track.firstElementChild;
  const navLink = document.getElementById('portfolio-nav-link');
  const viewer = document.getElementById('portfolio-viewer');
  const heroSource = document.querySelector('.hero-photo source');
  document.querySelector('.hero-photo img').addEventListener('error', () => {
    heroSource.removeAttribute('srcset');
  });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let hovering = false;
  let carousel;
  let visible = false;
  let dragging = false;
  let signature;
  let refreshVersion = 0;

  function syncMotion(delay = 0) {
    const scroll = carousel?.plugins().autoScroll;
    if (!scroll) return;
    if (!reduced.matches && !hovering && visible && !dragging && !section.closest('[inert]') && !document.hidden && !viewer.open && !track.querySelector(':focus-visible')) {
      scroll.play(delay);
    } else {
      scroll.stop();
    }
  }

  function showPhoto(photo) {
    openPortfolioPhoto(photo);
    syncMotion();
  }

  // Keep the rest of the carousel from competing with the first photo and booking dates.
  const nearby = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const image = entry.target;
      nearby.unobserve(image);
      image.src = image.dataset.src;
    }
  }, { root: track, rootMargin: '0px 180px' });

  function makeSlide(photo, index, original) {
    const card = original ? button('', 'portfolio-photo') : element('div', 'portfolio-photo');
    if (original) card.setAttribute('aria-label', 'View ' + (photo.title || 'nail design ' + (index + 1)));
    else card.setAttribute('aria-hidden', 'true');
    const image = element('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.fetchPriority = 'low';
    image.dataset.src = imageURL(photo.id);
    nearby.observe(image);
    card.append(image);
    card.addEventListener('click', () => showPhoto(photo));
    return card;
  }

  const gallery = document.querySelector('.hero-gallery');
  const desktop = matchMedia('(min-width: 761px)');
  let featured = [];

  function renderFeatured() {
    gallery.replaceChildren();
    if (desktop.matches) {
      featured.forEach((photo, index) => {
        const tile = element('div', 'hero-tile');
        const image = element('img');
        image.alt = photo.title || 'Featured manicure by Jules';
        image.draggable = false;
        image.fetchPriority = index ? 'auto' : 'high';
        image.addEventListener('error', () => {
          tile.remove();
          gallery.hidden = !gallery.childElementCount;
        });
        tile.append(image);
        gallery.append(tile);
        image.src = imageURL(photo.id);
      });
    }
    gallery.hidden = !gallery.childElementCount;
  }
  desktop.addEventListener('change', renderFeatured);

  function mountCarousel(photos) {
    nearby.disconnect();
    carousel?.destroy();
    carousel = undefined;
    dragging = false;
    track.classList.remove('is-enhanced');
    const repeats = Math.ceil(8 / photos.length);
    reel.replaceChildren(...Array.from({ length: repeats }, (_, copy) =>
      photos.map((photo, index) => makeSlide(photo, index, copy === 0))).flat());

    track.classList.add('is-enhanced');
    try {
      carousel = EmblaCarousel(track, { align: 'start', loop: true, dragFree: true }, [
        AutoScroll({
          playOnInit: false, speed: 0.58, stopOnInteraction: true, stopOnFocusIn: false,

        }),
      ]);
      carousel.on('reInit', () => syncMotion());
      carousel.on('pointerDown', () => {
        dragging = true;
        syncMotion();
      });
      carousel.on('pointerUp', () => {
        dragging = false;
        syncMotion(650);
      });
      syncMotion();
    } catch {
      track.classList.remove('is-enhanced');
    }
  }

  document.addEventListener('chat-visibility', () => syncMotion());
  reduced.addEventListener('change', () => syncMotion());
  section.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    hovering = true;
    syncMotion();
  });
  section.addEventListener('pointerleave', () => {
    hovering = false;
    syncMotion(900);
  });
  document.getElementById('portfolio-viewer-close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener('close', () => syncMotion());
  track.addEventListener('focusin', () => syncMotion());
  track.addEventListener('focusout', () => queueMicrotask(() => syncMotion()));
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(track);

  async function refresh() {
    const version = ++refreshVersion;
    try {
      const photos = await api(endpoint);
      if (version !== refreshVersion) return;
      const nextSignature = JSON.stringify(photos);
      if (nextSignature === signature) return;
      signature = nextSignature;
      featured = photos.slice(0, 1);
      renderFeatured();
      if (photos.length) {
        const hero = document.querySelector('.hero-photo img');
        hero.fetchPriority = 'high';
        heroSource.srcset = imageURL(photos[0].id);
      }
      else heroSource.removeAttribute('srcset');
      section.hidden = navLink.hidden = photos.length === 0;
      if (!photos.length) {
        nearby.disconnect();
        carousel?.destroy();
        carousel = undefined;
        reel.replaceChildren();
        return;
      }
      mountCarousel(photos);
    } catch {
      // Keep booking usable if the portfolio is unavailable.
    }
  }

  document.addEventListener('visibilitychange', () => {
    syncMotion();
    if (!document.hidden) refresh();
  });
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  refresh();
  return refresh;
}

function detailsFields(title = '', description = '') {
  const titleInput = element('input');
  titleInput.maxLength = 80;
  titleInput.value = title;
  const titleLabel = element('label', 'field', 'Title (optional)');
  titleLabel.append(titleInput);
  const descriptionInput = element('textarea');
  descriptionInput.rows = 2;
  descriptionInput.maxLength = 400;
  descriptionInput.value = description;
  const descriptionLabel = element('label', 'field portfolio-editor-description', 'Description (optional)');
  descriptionLabel.append(descriptionInput);
  return {
    title: titleLabel,
    description: descriptionLabel,
    values: () => ({ title: titleInput.value.trim(), description: descriptionInput.value.trim() }),
  };
}

export function setupPortfolio({ api, auth, compressImage }) {
  const refreshGallery = setupGallery(api);
  const list = document.getElementById('portfolio-admin-list');
  const total = document.getElementById('portfolio-total');
  const search = document.getElementById('portfolio-search');
  const filter = document.getElementById('portfolio-filter');
  const add = document.getElementById('portfolio-add');
  const status = document.getElementById('portfolio-status');
  const dialog = document.getElementById('portfolio-editor');
  const title = document.getElementById('portfolio-editor-title');
  const content = document.getElementById('portfolio-editor-content');
  const feedback = document.getElementById('portfolio-editor-status');
  const close = document.getElementById('portfolio-close');
  const menu = document.getElementById('portfolio-menu');
  const nativePopover = typeof menu.showPopover === 'function';
  if (!nativePopover) menu.removeAttribute('popover');
  let photos = [];
  let busy = false;
  let revision = 0;
  let toast;
  let trigger;
  let dirty;
  let dispose;
  const images = new Map();
  const mutate = (method, body) => api(endpoint, { method, headers: auth(), body: JSON.stringify(body) });

  function preview(photo, className) {
    const image = element('img', className);
    image.alt = photo.title || 'Nail design';
    if (!images.has(photo.id)) {
      images.set(photo.id, fetch(`${imageURL(photo.id)}&manage=1`, { headers: auth() })
        .then(response => {
          if (!response.ok) throw new Error('Preview unavailable.');
          return response.blob();
        }).then(blob => URL.createObjectURL(blob)).catch(() => {
          images.delete(photo.id);
          return null;
        }));
    }
    images.get(photo.id).then(url => { if (url) image.src = url; });
    return image;
  }

  function showEditor(heading, body, isDirty, cleanup) {
    dispose?.();
    title.textContent = heading;
    feedback.textContent = '';
    content.replaceChildren(body);
    dirty = isDirty;
    dispose = cleanup;
    renderIcons(content);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function allowClose() {
    return !busy && (!dirty?.() || window.confirm('Discard these unsaved changes?'));
  }
  const requestClose = () => { if (allowClose()) dialog.close(); };
  close.addEventListener('click', requestClose);
  dialog.addEventListener('cancel', event => { if (!allowClose()) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    dispose?.();
    dirty = dispose = undefined;
  });

  function footer(save) {
    const row = element('div', 'lookbook-editor-actions');
    const cancel = button('Cancel', 'button secondary');
    cancel.addEventListener('click', requestClose);
    row.append(cancel, save);
    return row;
  }

  function notify(message) {
    clearTimeout(toast);
    status.textContent = message;
    toast = setTimeout(() => { status.textContent = ''; }, 5000);
  }

  function openUpload() {
    const queue = new Map();
    const form = element('form', 'lookbook-editor-form');
    const zone = element('div', 'lookbook-drop-zone');
    const files = element('input', 'studio-sr-only');
    Object.assign(files, { id: 'portfolio-files', type: 'file', accept: 'image/*', multiple: true });
    const label = element('label');
    label.htmlFor = files.id;
    label.append(icon('upload'), element('span', 'button secondary', 'Browse Photos'),
      element('span', 'muted', 'Images under 20 MB. New photos start hidden.'));
    zone.append(files, label);
    const count = element('span', 'muted');
    count.setAttribute('role', 'status');
    const clear = button('Clear All', 'button secondary');
    const bar = element('div', 'portfolio-queue-bar');
    bar.append(count, clear);
    const grid = element('div', 'portfolio-queue');
    const progress = element('progress');
    progress.setAttribute('aria-label', 'Upload progress');
    progress.hidden = true;
    const save = button('Upload Photos', 'button primary');
    save.type = 'submit';
    form.append(zone, bar, grid, progress, footer(save));

    function update() {
      count.textContent = `${queue.size} ${queue.size === 1 ? 'photo' : 'photos'} selected`;
      clear.hidden = queue.size < 2;
      save.disabled = !queue.size || busy;
    }
    function remove(key, animate = false) {
      const item = queue.get(key);
      queue.delete(key);
      const discard = () => {
        URL.revokeObjectURL(item.url);
        item.card.remove();
      };
      if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches && item.card.animate) {
        item.card.inert = true;
        item.card.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.96)' }],
          { duration: 130, fill: 'forwards' }).finished.then(discard, discard);
      } else discard();
      update();
    }
    const clearQueue = () => { for (const key of queue.keys()) remove(key); };
    clear.addEventListener('click', clearQueue);
    files.addEventListener('change', () => {
      const errors = [];
      for (const file of files.files) {
        if (!file.type.startsWith('image/') || !file.size || file.size > 20_000_000) {
          errors.push(`${file.name}: choose an image under 20 MB.`);
          continue;
        }
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (queue.has(key)) continue;
        const card = element('article', 'portfolio-queued-photo');
        const image = element('img');
        const url = URL.createObjectURL(file);
        image.src = url;
        image.alt = file.name;
        const removeButton = button('', 'button secondary portfolio-remove');
        removeButton.append(icon('x'));
        removeButton.setAttribute('aria-label', `Remove ${file.name}`);
        removeButton.addEventListener('click', () => { remove(key, true); files.focus(); });
        const details = detailsFields();
        const options = element('details', 'lookbook-library');
        options.append(element('summary', '', 'Edit details'), details.title, details.description);
        card.append(image, removeButton, element('p', 'muted', file.name), options);
        grid.append(card);
        queue.set(key, { file, url, card, values: details.values });
      }
      files.value = '';
      feedback.textContent = errors.join(' ');
      update();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy || !queue.size) return;
      busy = true;
      close.disabled = true;
      form.querySelectorAll('button,input,textarea').forEach(control => { control.disabled = true; });
      progress.hidden = false;
      progress.max = queue.size;
      progress.value = 0;
      const errors = [];
      let uploaded = 0;
      try {
        for (const [key, item] of queue) {
          feedback.textContent = `Uploading ${progress.value + 1} of ${progress.max}…`;
          try {
            const data = await compressImage(item.file, 1600);
            await mutate('POST', { ...item.values(), image: data.split(',')[1] });
            uploaded++;
            remove(key);
          } catch (error) { errors.push(`${item.file.name}: ${error.message}`); }
          progress.value++;
        }
        if (uploaded) await loadOwner();
        if (errors.length) feedback.textContent = errors.join(' ');
        else {
          dialog.close();
          notify(`${uploaded} ${uploaded === 1 ? 'photo' : 'photos'} uploaded as hidden.`);
        }
      } finally {
        busy = close.disabled = false;
        form.querySelectorAll('button,input,textarea').forEach(control => { control.disabled = false; });
        update();
      }
    });
    update();
    showEditor('Add Photos', form, () => queue.size > 0, clearQueue);
  }

  async function saveAction(method, data, message, focusId = data.id) {
    if (busy) return;
    busy = close.disabled = true;
    try {
      const result = await mutate(method, data);
      if (result?.id) focusId = result.id;
      if (dialog.open) dialog.close();
      await Promise.all([loadOwner(), refreshGallery()]);
      notify(message);
      const updated = Array.from(list.querySelectorAll('[data-photo-id]')).find(card => card.dataset.photoId === focusId);
      (updated?.querySelector('button') || add).focus({ preventScroll: true });
    } catch (error) {
      if (dialog.open) feedback.textContent = error.message;
      else notify(error.message);
    } finally { busy = close.disabled = false; }
  }

  function edit(photo) {
    const form = element('form', 'lookbook-editor-form');
    const image = element('figure', 'lookbook-edit-preview');
    image.append(preview(photo));
    const details = detailsFields(photo.title, photo.description);
    const input = element('input');
    Object.assign(input, { type: 'checkbox', checked: photo.published });
    input.setAttribute('role', 'switch');
    const visibility = element('label', 'lookbook-switch');
    visibility.append(input, 'Publish to portfolio');
    const save = button('Save Changes', 'button primary');
    save.type = 'submit';
    const values = () => ({ ...details.values(), published: input.checked });
    const initial = JSON.stringify(values());
    const replacement = element('input');
    replacement.type = 'file';
    replacement.accept = 'image/jpeg,image/png,image/webp';
    const replaceLabel = element('label','field','Replace photo (optional)');
    const undo = button('Keep original photo','button secondary');
    undo.hidden = true;
    let url;
    const clear = () => { if(url) URL.revokeObjectURL(url); url = null; };
    replacement.onchange = () => {
      clear();
      const file = replacement.files[0];
      image.replaceChildren(preview(photo));
      undo.hidden = true;
      feedback.textContent = '';
      if(!file) return;
      if(file.size>8*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)){
        feedback.textContent='Choose a JPG, PNG or WebP up to 8 MB.';
        replacement.value='';
        return;
      }
      const next = element('img');
      next.src=url=URL.createObjectURL(file);
      next.alt='New photo preview';
      image.replaceChildren(next);
      undo.hidden=false;
    };
    undo.onclick=()=>{replacement.value=''; replacement.onchange();};
    replaceLabel.append(replacement);
    form.append(image, replaceLabel, undo, details.title, details.description, visibility, footer(save));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      save.disabled = true;
      feedback.textContent = 'Saving changes…';
      try {
        const file=replacement.files[0];
        if(file && !window.confirm('Replace this portfolio photo? The original image will be removed.')) return;
        const data={id:photo.id,...values()};
        if(file) {
          replacement.disabled=undo.disabled=close.disabled=busy=true;
          data.image=(await compressImage(file,1600)).split(',')[1];
          busy=false;
        }
        await saveAction('PATCH', data, 'Photo saved.');
      } catch { feedback.textContent='Could not prepare the photo. Please try a different file.'; }
      finally { save.disabled=replacement.disabled=undo.disabled=close.disabled=busy=false; }
    });
    showEditor('Edit Photo', form, () => Boolean(url) || JSON.stringify(values()) !== initial, clear);
  }

  function closeMenu(restoreFocus = false) {
    if (!trigger) return;
    const previous = trigger;
    trigger = undefined;
    previous.setAttribute('aria-expanded', 'false');
    if (nativePopover && menu.matches(':popover-open')) menu.hidePopover();
    if (!nativePopover) menu.hidden = true;
    if (restoreFocus) previous.focus({ preventScroll: true });
  }

  function openMenu(control, photo, name, last = false) {
    if (busy) return;
    if (trigger === control) { closeMenu(true); return; }
    closeMenu();
    trigger = control;
    const index = photos.indexOf(photo);
    menu.replaceChildren();
    menu.setAttribute('aria-label', `Actions for ${name}`);
    function action(label, glyph, run, disabled = false, danger = false) {
      const item = button(label, danger ? 'button danger portfolio-menu-delete' : 'button secondary');
      item.prepend(icon(glyph));
      item.disabled = disabled;
      item.tabIndex = -1;
      item.setAttribute('role', 'menuitem');
      item.addEventListener('click', () => { closeMenu(true); run(); });
      menu.append(item);
    }
    action('Edit details', 'pencil', () => edit(photo));
    action('Preview photo', 'image', () => showEditor(name, preview(photo, 'portfolio-owner-preview')));
    for (const [step, label, glyph] of [[-1, 'Move up', 'arrow-up'], [1, 'Move down', 'arrow-down']]) {
      const destination = index + step;
      action(label, glyph, () => {
        const order = photos.map(item => item.id);
        [order[index], order[destination]] = [order[destination], order[index]];
        saveAction('PATCH', { order }, 'Photo order saved.', photo.id);
      }, !photos[destination]);
    }
    action(photo.published ? 'Hide photo' : 'Publish photo', photo.published ? 'eye-off' : 'eye', () =>
      saveAction('PATCH', { id: photo.id, title: photo.title, description: photo.description, published: !photo.published },
        photo.published ? 'Photo hidden.' : 'Photo published.'));
    action('Delete photo', 'trash', () => {
      if (window.confirm(`Delete ${name} from the portfolio?`)) saveAction('DELETE', { id: photo.id }, 'Photo deleted.');
    }, false, true);
    control.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    if (nativePopover) menu.showPopover({ source: control });
    const anchor = control.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = menu;
    const viewportHeight = window.visualViewport?.height || innerHeight;
    const top = anchor.bottom + height + 8 <= viewportHeight ? anchor.bottom + 4 : anchor.top - height - 4;
    menu.style.left = `${Math.max(8, Math.min(anchor.right - width, innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(top, viewportHeight - height - 8))}px`;
    [...menu.querySelectorAll('button:not(:disabled)')].at(last ? -1 : 0)?.focus({ preventScroll: true });
  }

  menu.addEventListener('toggle', event => {
    if (event.newState === 'closed' && !menu.matches(':popover-open')) closeMenu();
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Tab') { closeMenu(true); return; }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    const items = [...menu.querySelectorAll('button:not(:disabled)')];
    const current = items.indexOf(document.activeElement);
    const target = { ArrowDown: (current + 1) % items.length, ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0, End: items.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    items[target]?.focus();
  });
  document.addEventListener('pointerdown', event => {
    if (trigger && !trigger.contains(event.target) && !menu.contains(event.target)) closeMenu();
  });
  document.getElementById('admin-dialog').addEventListener('scroll', () => closeMenu());
  window.addEventListener('resize', () => closeMenu());

  function renderOwner() {
    closeMenu();
    total.textContent = `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}`;
    const query = search.value.trim().toLowerCase();
    const cards = photos.flatMap((photo, index) => {
      const name = photo.title || `Nail design ${index + 1}`;
      const state = photo.published ? 'Published' : 'Hidden';
      if ((filter.value && filter.value !== state.toLowerCase()) ||
          !`${name} ${photo.description}`.toLowerCase().includes(query)) return [];
      const card = element('article', 'portfolio-management-card');
      card.dataset.photoId = photo.id;
      const info = element('div');
      info.append(element('h3', '', name), element('span', `portfolio-visibility ${photo.published ? 'is-published' : ''}`, state));
      const control = button('', 'button secondary lookbook-menu-trigger');
      control.append(icon('ellipsis'));
      control.setAttribute('aria-label', `Actions for ${name}`);
      control.setAttribute('aria-haspopup', 'menu');
      control.setAttribute('aria-controls', menu.id);
      control.setAttribute('aria-expanded', 'false');
      control.addEventListener('click', () => openMenu(control, photo, name));
      control.addEventListener('keydown', event => {
        if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        openMenu(control, photo, name, event.key === 'ArrowUp');
      });
      card.append(preview(photo), info, control);
      return card;
    });
    list.replaceChildren(...(cards.length ? cards : [element('p', 'muted', photos.length ? 'No photos match your filters.' : 'No portfolio photos yet.')]));
  }

  async function loadOwner() {
    const request = ++revision;
    try {
      const rows = await api(`${endpoint}?manage=1`, { headers: auth() });
      if (request !== revision) return;
      photos = rows;
      const ids = new Set(photos.map(photo => photo.id));
      for (const [id, url] of images) if (!ids.has(id)) {
        images.delete(id);
        url.then(value => { if (value) URL.revokeObjectURL(value); });
      }
      renderOwner();
    } catch (error) { if (request === revision) notify(error.message); }
  }

  add.addEventListener('click', openUpload);
  search.addEventListener('input', renderOwner);
  filter.addEventListener('change', renderOwner);
  return { loadOwner };
}
