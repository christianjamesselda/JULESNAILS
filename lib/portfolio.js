const endpoint = '/api/portfolio';
const imageURL = id => `${endpoint}?id=${encodeURIComponent(id)}`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text, className) {
  const node = element('button', className, text);
  node.type = 'button';
  return node;
}

function setupGallery(api) {
  const section = document.getElementById('portfolio');
  const track = document.getElementById('portfolio-track');
  const controls = document.getElementById('portfolio-controls');
  const pauseButton = document.getElementById('portfolio-pause');
  const viewer = document.getElementById('portfolio-viewer');
  const viewerImage = document.getElementById('portfolio-viewer-image');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canHover = matchMedia('(hover: hover)');
  let paused = false;
  let touching = false;
  let manualUntil = 0;
  let visible = false;
  let middle;
  let period = 0;
  let animation;
  let lastTime;
  let remainder = 0;
  let signature;
  let refreshVersion = 0;

  const updatePauseButton = () => {
    pauseButton.hidden = reduced.matches;
    pauseButton.textContent = paused ? 'Play' : 'Pause';
    pauseButton.setAttribute('aria-label', paused ? 'Play portfolio auto-scroll' : 'Pause portfolio auto-scroll');
  };
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    updatePauseButton();
  });
  reduced.addEventListener('change', updatePauseButton);
  updatePauseButton();

  function showPhoto(photo) {
    viewerImage.src = imageURL(photo.id);
    viewerImage.alt = photo.title || 'Nail design';
    document.getElementById('portfolio-viewer-title').textContent = photo.title || 'Nail design';
    const description = document.getElementById('portfolio-viewer-description');
    description.textContent = photo.description;
    description.hidden = !photo.description;
    viewer.showModal();
  }
  document.getElementById('portfolio-viewer-close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });

  function makeBand(photos, loop, accessible) {
    const band = element('div', 'portfolio-band');
    const repeats = loop ? Math.ceil(6 / photos.length) : 1;
    for (let repeat = 0; repeat < repeats; repeat++) {
      for (const [index, photo] of photos.entries()) {
        const original = accessible && repeat === 0;
        const card = original ? button('', 'portfolio-photo') : element('div', 'portfolio-photo');
        if (original) card.setAttribute('aria-label', `View ${photo.title || `nail design ${index + 1}`}`);
        else card.setAttribute('aria-hidden', 'true');
        const image = element('img');
        image.src = imageURL(photo.id);
        image.alt = '';
        image.loading = 'lazy';
        image.decoding = 'async';
        card.append(image);
        card.addEventListener('click', () => showPhoto(photo));
        band.append(card);
      }
    }
    return band;
  }

  function normalizePosition() {
    if (!period) return;
    const offset = track.scrollLeft - period;
    if (offset < -1 || offset >= period) track.scrollLeft = period + ((offset % period) + period) % period;
  }

  function animate(now) {
    const elapsed = lastTime === undefined ? 0 : Math.min(50, now - lastTime);
    lastTime = now;
    if (visible && period && !document.hidden && !reduced.matches && !paused && !touching &&
        !(canHover.matches && track.matches(':hover')) && !track.querySelector(':focus-visible') &&
        !viewer.open && now >= manualUntil) {
      normalizePosition();
      remainder += elapsed * 0.035;
      const pixels = Math.floor(remainder);
      if (pixels) {
        track.scrollLeft += pixels;
        remainder -= pixels;
      }
    }
    animation = requestAnimationFrame(animate);
  }

  function move(direction) {
    if (!period) return;
    normalizePosition();
    manualUntil = performance.now() + 1800;
    const cardWidth = middle.firstElementChild.getBoundingClientRect().width;
    track.scrollBy({ left: direction * (cardWidth + 14), behavior: reduced.matches ? 'instant' : 'smooth' });
  }
  document.getElementById('portfolio-previous').addEventListener('click', () => move(-1));
  document.getElementById('portfolio-next').addEventListener('click', () => move(1));
  track.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  for (const name of ['touchend', 'touchcancel']) {
    track.addEventListener(name, event => {
      touching = event.touches.length > 0;
      manualUntil = performance.now() + 1800;
    }, { passive: true });
  }
  track.addEventListener('wheel', () => { manualUntil = performance.now() + 1800; }, { passive: true });
  track.addEventListener('focusin', event => {
    if (event.target.matches('button')) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(track);
  new ResizeObserver(() => { if (middle) period = middle.getBoundingClientRect().width; }).observe(track);

  async function refresh() {
    const version = ++refreshVersion;
    try {
      const photos = await api(endpoint);
      if (version !== refreshVersion) return;
      const nextSignature = JSON.stringify(photos);
      if (nextSignature === signature) return;
      signature = nextSignature;
      section.hidden = photos.length === 0;
      controls.hidden = photos.length < 2;
      middle = null;
      period = 0;
      track.replaceChildren();
      if (!photos.length) return;
      const loop = photos.length > 1;
      const band = makeBand(photos, loop, true);
      if (loop) {
        track.append(makeBand(photos, true, false), band, makeBand(photos, true, false));
        middle = band;
        period = band.getBoundingClientRect().width;
        track.scrollLeft = period;
        if (animation === undefined) animation = requestAnimationFrame(animate);
      } else {
        track.append(band);
        track.scrollLeft = 0;
      }
    } catch {
      // A gallery outage must not interrupt booking or remove photos already displayed.
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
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
  const previews = document.getElementById('portfolio-previews');
  const status = document.getElementById('portfolio-status');
  const list = document.getElementById('portfolio-admin-list');
  const ownerImages = new Map();
  let queue = [];
  let photos = [];
  let busy = false;
  let ownerVersion = 0;
  const mutate = (method, body) => api(endpoint, { method, headers: auth(), body: JSON.stringify(body) });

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
  });

  upload.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !queue.length) return;
    busy = true;
    const submit = upload.querySelector('[type="submit"]');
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
    files.disabled = submit.disabled = false;
    if (!queue.length) upload.reset();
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
      const remove = button('Delete', 'button secondary');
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
        const move = button(label, 'button secondary');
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
