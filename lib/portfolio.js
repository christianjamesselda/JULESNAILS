import { AutoScroll, EmblaCarousel } from './vendor/studio.js?v=3';
import { renderIcons } from './studio-design.js?v=3';
import { setupHeroParallax } from './hero-parallax.js?v=1';
import { setupHeroTilt } from './hero-tilt.js?v=1';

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

function setupGallery(api) {
  const section = document.getElementById('portfolio');
  const track = document.getElementById('portfolio-track');
  const reel = track.firstElementChild;
  const feature = document.getElementById('studio-feature');
  const featureImage = document.getElementById('studio-feature-image');
  const updateHeroParallax = setupHeroParallax(feature);
  setupHeroTilt(feature);
  const navLink = document.getElementById('portfolio-nav-link');
  const viewer = document.getElementById('portfolio-viewer');
  const viewerImage = document.getElementById('portfolio-viewer-image');
  let carousel;
  let visible = false;
  let dragging = false;
  let signature;
  let refreshVersion = 0;

  function syncMotion(delay = 0) {
    const scroll = carousel?.plugins().autoScroll;
    if (!scroll) return;
    if (visible && !dragging && !document.hidden && !viewer.open && !track.querySelector(':focus-visible')) {
      scroll.play(delay);
    } else {
      scroll.stop();
    }
  }

  function showPhoto(photo) {
    viewerImage.src = imageURL(photo.id);
    viewerImage.alt = photo.title || 'Nail design by Jules Nail Studio';
    document.getElementById('portfolio-viewer-title').textContent = photo.title || 'Nail design';
    const description = document.getElementById('portfolio-viewer-description');
    description.textContent = photo.description;
    description.hidden = !photo.description;
    viewer.showModal();
    syncMotion();
  }

  function makeSlide(photo, index, original) {
    const card = original ? button('', 'portfolio-photo') : element('div', 'portfolio-photo');
    if (original) card.setAttribute('aria-label', 'View ' + (photo.title || 'nail design ' + (index + 1)));
    else card.setAttribute('aria-hidden', 'true');
    const image = element('img');
    image.src = imageURL(photo.id);
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    card.append(image);
    card.addEventListener('click', () => showPhoto(photo));
    return card;
  }

  function mountCarousel(photos) {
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
          breakpoints: { '(prefers-reduced-motion: reduce)': { speed: 0.25 } },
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
      section.hidden = feature.hidden = navLink.hidden = photos.length === 0;
      if (!photos.length) {
        carousel?.destroy();
        carousel = undefined;
        reel.replaceChildren();
        featureImage.removeAttribute('src');
        return;
      }
      const cover = photos[0];
      const source = imageURL(cover.id);
      featureImage.alt = cover.title || 'Nail design by Jules Nail Studio';
      if (featureImage.getAttribute('src') !== source) featureImage.src = source;
      updateHeroParallax();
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
  const descriptionLabel = element('label', 'field', 'Description (optional)');
  descriptionLabel.append(descriptionInput);
  return {
    fields: [titleLabel, descriptionLabel],
    values: () => ({ title: titleInput.value.trim(), description: descriptionInput.value.trim() }),
  };
}

export function setupPortfolio({ api, auth, compressImage }) {
  const refreshGallery = setupGallery(api);
  const upload = document.getElementById('portfolio-upload');
  const files = document.getElementById('portfolio-files');
  const fileSelection = document.getElementById('portfolio-file-selection');
  const submit = upload.querySelector('[type="submit"]');
  const previews = document.getElementById('portfolio-previews');
  const status = document.getElementById('portfolio-status');
  const list = document.getElementById('portfolio-admin-list');
  const ownerImages = new Map();
  let queue = [];
  let photos = [];
  let busy = false;
  let ownerVersion = 0;
  const mutate = (method, body) => api(endpoint, { method, headers: auth(), body: JSON.stringify(body) });

  function updateFileSelection() {
    const count = queue.length;
    fileSelection.textContent = count ? `${count} photo${count === 1 ? '' : 's'} selected` : 'No photos selected';
    submit.disabled = !count;
  }

  files.addEventListener('change', () => {
    for (const item of queue) URL.revokeObjectURL(item.url);
    previews.replaceChildren();
    queue = Array.from(files.files).map(file => {
      const card = element('div', 'portfolio-editor');
      const picture = element('img');
      const url = URL.createObjectURL(file);
      picture.src = url;
      picture.alt = `Preview of ${file.name}`;
      const details = detailsFields();
      const fields = element('div', 'portfolio-fields');
      fields.append(...details.fields);
      card.append(picture, fields);
      previews.append(card);
      return { card, file, url, values: details.values };
    });
    updateFileSelection();
  });

  upload.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !queue.length) return;
    busy = true;
    files.disabled = submit.disabled = true;
    const failed = [];
    let saved = 0;
    for (const item of queue) {
      status.textContent = `Uploading ${saved + failed.length + 1} of ${queue.length}…`;
      try {
        if (!item.file.type.startsWith('image/') || item.file.size > 20_000_000) {
          throw new Error('Choose an image under 20 MB.');
        }
        const dataURL = await compressImage(item.file, 1600);
        await mutate('POST', { ...item.values(), image: dataURL.split(',')[1] });
        saved++;
        URL.revokeObjectURL(item.url);
        item.card.remove();
      } catch (error) {
        failed.push(`${item.file.name}: ${error.message || 'The browser could not open this image.'}`);
      }
    }
    queue = queue.filter(item => item.card.isConnected);
    files.disabled = false;
    if (!queue.length) upload.reset();
    updateFileSelection();
    busy = false;
    await loadOwner();
    status.textContent = [saved ? `${saved} photo${saved === 1 ? '' : 's'} uploaded as hidden.` : '', ...failed].filter(Boolean).join(' ');
  });

  async function getOwnerImage(photo) {
    if (!ownerImages.has(photo.id)) {
      ownerImages.set(photo.id, fetch(`${imageURL(photo.id)}&manage=1`, { headers: auth() })
        .then(response => {
          if (!response.ok) throw new Error('Preview unavailable.');
          return response.blob();
        })
        .then(blob => URL.createObjectURL(blob))
        .catch(() => {
          ownerImages.delete(photo.id);
          return null;
        }));
    }
    return ownerImages.get(photo.id);
  }

  async function ownerAction(action, control, message, focusTarget) {
    if (busy) return;
    busy = true;
    control.disabled = true;
    status.textContent = '';
    try {
      await action();
      await Promise.all([loadOwner(), refreshGallery()]);
      status.textContent = message;
      if (focusTarget) {
        const card = Array.from(list.children).find(row => row.dataset.photoId === focusTarget.id);
        const move = card?.querySelector(`[data-move="${focusTarget.direction}"]:not(:disabled)`);
        (move || card?.querySelector('[data-move]:not(:disabled)'))?.focus();
      }
    } catch (error) {
      status.textContent = error.message;
    } finally {
      control.disabled = false;
      busy = false;
    }
  }

  function renderOwner() {
    if (!photos.length) {
      list.replaceChildren(element('p', 'muted', 'No portfolio photos yet.'));
      return;
    }
    list.replaceChildren(...photos.map((photo, index) => {
      const card = element('article', 'portfolio-editor');
      card.dataset.photoId = photo.id;
      const image = element('img');
      image.alt = photo.title || `Preview of nail design ${index + 1}`;
      getOwnerImage(photo).then(url => { if (url) image.src = url; });
      const fields = element('div', 'portfolio-fields');
      const details = detailsFields(photo.title, photo.description);
      const actions = element('div', 'portfolio-editor-actions');
      const save = button('Save details', 'button secondary');
      const visibility = button(photo.published ? 'Hide' : 'Publish', 'button primary');
      const remove = button('Delete', 'button secondary', 'trash');
      save.addEventListener('click', () => ownerAction(
        () => mutate('PATCH', { id: photo.id, ...details.values(), published: photo.published }), save, 'Photo details saved.',
      ));
      visibility.addEventListener('click', () => ownerAction(
        () => mutate('PATCH', { id: photo.id, ...details.values(), published: !photo.published }),
        visibility, photo.published ? 'Photo hidden from clients.' : 'Photo published.',
      ));
      remove.addEventListener('click', () => {
        if (!confirm(`Delete ${photo.title || 'this photo'} from the portfolio?`)) return;
        ownerAction(() => mutate('DELETE', { id: photo.id }), remove, 'Photo deleted.');
      });
      for (const [direction, label] of [[-1, 'Move up'], [1, 'Move down']]) {
        const move = button(label, 'button secondary', direction < 0 ? 'arrow-up' : 'arrow-down');
        move.dataset.move = direction;
        move.disabled = index + direction < 0 || index + direction >= photos.length;
        move.addEventListener('click', () => {
          const order = photos.map(item => item.id);
          [order[index], order[index + direction]] = [order[index + direction], order[index]];
          ownerAction(() => mutate('PATCH', { order }), move, 'Photo order saved.', { id: photo.id, direction });
        });
        actions.append(move);
      }
      actions.append(save, visibility, remove);
      fields.append(element('strong', 'portfolio-visibility', photo.published ? 'Published' : 'Hidden'), ...details.fields, actions);
      card.append(image, fields);
      return card;
    }));
    renderIcons(list);
  }

  async function loadOwner() {
    const version = ++ownerVersion;
    try {
      const rows = await api(`${endpoint}?manage=1`, { headers: auth() });
      if (version !== ownerVersion) return;
      photos = rows;
      const ids = new Set(photos.map(photo => photo.id));
      for (const [id, preview] of ownerImages) {
        if (!ids.has(id)) {
          preview.then(url => { if (url) URL.revokeObjectURL(url); });
          ownerImages.delete(id);
        }
      }
      renderOwner();
    } catch (error) {
      if (version === ownerVersion) status.textContent = error.message;
    }
  }

  return { loadOwner };
}
