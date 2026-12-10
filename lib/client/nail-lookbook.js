import { element, button, imageThumbnail, lookbookEndpoint, lookbookImageURL, peso } from './lookbook-elements.js';

const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const tilt = matchMedia('(hover: hover) and (pointer: fine)');

function collectionAlbumCard(collection, open) {
  const card = element('article', 'lookbook-album');
  const stack = element('div', 'lookbook-stack');
  const frame = element('div', 'lookbook-frame');
  if (collection.coverId) {
    const image = imageThumbnail(collection.coverAlt || collection.coverName || `Nail design from ${collection.name}`);
    image.src = lookbookImageURL(collection.coverId);
    frame.append(image);
  } else {
    frame.setAttribute('aria-hidden', 'true');
    frame.append(element('span', 'lookbook-cover-type', collection.name));
  }
  stack.append(frame);
  const details = element('div', 'lookbook-album-details');
  const price = element('p', 'lookbook-price', peso.format(collection.price));
  const title = element('h3', '', collection.name);
  const count = element('p', 'lookbook-count', `${collection.count} ${collection.count === 1 ? 'design' : 'designs'}`);
  const explore = button('Explore Collection');
  explore.setAttribute('aria-haspopup', 'dialog');
  explore.setAttribute('aria-label', `Explore Collection: ${collection.name}`);
  explore.addEventListener('click', () => open(collection, stack));
  stack.addEventListener('pointermove', event => {
    if (!motion.matches || !tilt.matches || event.pointerType !== 'mouse') return;
    const box = card.getBoundingClientRect();
    stack.style.setProperty('--tilt-x', `${(0.5 - (event.clientY - box.top) / box.height) * 8}deg`);
    stack.style.setProperty('--tilt-y', `${((event.clientX - box.left) / box.width - 0.5) * 8}deg`);
  });
  stack.addEventListener('pointerleave', () => {
    stack.style.removeProperty('--tilt-x');
    stack.style.removeProperty('--tilt-y');
  });
  details.append(price, title, count, explore);
  card.append(stack, details);
  return card;
}

function photoLightbox() {
  const dialog = document.getElementById('lookbook-lightbox');
  const photo = document.getElementById('lookbook-full-photo');
  const title = document.getElementById('lookbook-photo-title');
  const description = document.getElementById('lookbook-photo-description');
  const price = document.getElementById('lookbook-photo-price');
  const status = document.getElementById('lookbook-photo-status');
  const previous = document.getElementById('lookbook-previous');
  const next = document.getElementById('lookbook-next');
  let selection;
  let gesture;
  let moving = false;

  function display(direction = 0) {
    const { photos, index, collection, hasMore } = selection;
    const item = photos[index];
    const label = item.name || `Nail design ${index + 1}`;
    title.textContent = label;
    description.textContent = item.description;
    price.textContent = peso.format(collection.price);
    status.textContent = hasMore() ? `Photo ${index + 1}` : `Photo ${index + 1} of ${photos.length}`;
    photo.alt = item.alt || `${label} in ${collection.name}`;
    photo.src = lookbookImageURL(item.id, true);
    previous.disabled = index === 0;
    next.disabled = index === photos.length - 1 && !hasMore();
    if (direction && motion.matches) photo.animate?.([
      { transform: `translateX(${direction * 20}px)`, opacity: .5 }, { transform: 'translateX(0)', opacity: 1 },
    ], { duration: 220, easing: 'ease-out' });
  }

  async function move(direction) {
    if (!selection || moving || selection.index + direction < 0) return;
    const current = selection;
    moving = true;
    try {
      const index = current.index + direction;
      if (index >= current.photos.length && current.hasMore()) {
        status.textContent = 'Loading more designs…';
        await current.loadMore();
      }
      if (selection !== current || !dialog.open) return;
      if (index < current.photos.length) current.index = index;
      display(direction);
    } catch (error) {
      if (selection === current) status.textContent = error.message;
    } finally { moving = false; }
  }

  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    selection = undefined;
    gesture = undefined;
    const clearPhoto = () => { if (!dialog.open) photo.removeAttribute('src'); };
    if (motion.matches) setTimeout(clearPhoto, 195);
    else clearPhoto();
  });
  photo.addEventListener('error', () => { if (dialog.open) status.textContent = 'This photo could not load.'; });
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  dialog.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1);
  });
  photo.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    gesture = { x: event.clientX, y: event.clientY };
    photo.setPointerCapture(event.pointerId);
  });
  photo.addEventListener('pointerup', event => {
    if (!gesture) return;
    const x = event.clientX - gesture.x;
    const y = event.clientY - gesture.y;
    gesture = undefined;
    if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.5) move(x < 0 ? 1 : -1);
  });
  photo.addEventListener('pointercancel', () => { gesture = undefined; });
  return value => { selection = value; display(); dialog.showModal(); };
}

function collectionGallery(api) {
  const dialog = document.getElementById('lookbook-gallery');
  const title = document.getElementById('lookbook-gallery-title');
  const price = document.getElementById('lookbook-gallery-price');
  const description = document.getElementById('lookbook-gallery-description');
  const grid = document.getElementById('lookbook-photos');
  const status = document.getElementById('lookbook-gallery-status');
  const moreButton = document.getElementById('lookbook-more');
  const openPhoto = photoLightbox();
  let session;

  function loadMore(current) {
    current.pending ??= (async () => {
      moreButton.disabled = true;
      status.textContent = 'Loading designs…';
      try {
        const { photos, more } = await api(`${lookbookEndpoint}?collection=${current.collection.id}&offset=${current.photos.length}`);
        if (session !== current) return;
        if (!current.photos.length) grid.replaceChildren();
        for (const item of photos) {
          const index = current.photos.length;
          current.photos.push(item);
          const label = item.name || `Nail design ${index + 1}`;
          const card = button('', 'lookbook-view-photo');
          card.setAttribute('aria-label', `View photo: ${label}`);
          card.setAttribute('aria-haspopup', 'dialog');
          card.style.setProperty('--photo-delay', `${Math.min(index % 24, 8) * 25}ms`);
          const thumbnail = imageThumbnail(item.alt || `${label} in ${current.collection.name}`);
          thumbnail.fetchPriority = 'low';
          thumbnail.src = lookbookImageURL(item.id);
          card.append(thumbnail, element('span', '', item.name || 'View Photo'));
          card.addEventListener('click', () => openPhoto({ collection: current.collection, photos: current.photos, index,
            hasMore: () => current.more, loadMore: () => loadMore(current) }));
          grid.append(card);
        }
        current.more = more;
        status.textContent = current.photos.length ? '' : 'Design photos are coming soon.';
        moreButton.textContent = 'Load more designs';
        moreButton.hidden = !more;
      } catch (error) {
        if (session === current) {
          if (!current.photos.length) grid.replaceChildren();
          status.textContent = error.message;
          moreButton.textContent = 'Try again';
          moreButton.hidden = false;
        }
        throw error;
      } finally {
        current.pending = null;
        if (session === current) moreButton.disabled = false;
      }
    })();
    return current.pending;
  }

  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { session = undefined; });
  moreButton.addEventListener('click', () => { if (session) loadMore(session).catch(() => {}); });
  return collection => {
    const current = { collection, photos: [], more: false, pending: null };
    session = current;
    title.textContent = collection.name;
    price.textContent = peso.format(collection.price);
    description.textContent = collection.description;
    description.hidden = !collection.description;
    moreButton.hidden = true;
    status.textContent = collection.count ? 'Loading designs…' : 'Design photos are coming soon.';
    grid.replaceChildren(...Array.from({ length: Math.min(collection.count, 6) }, () => element('div', 'lookbook-skeleton')));
    dialog.showModal();
    dialog.scrollTop = 0;
    if (collection.count) loadMore(current).catch(() => {});
  };
}

export function setupNailLookbook(api) {
  const section = document.getElementById('nail-lookbook');
  const albums = document.getElementById('lookbook-albums');
  const status = document.getElementById('lookbook-status');
  const openGallery = collectionGallery(api);
  let opening = false;
  let requestId = 0;
  let signature;

  async function open(collection, stack) {
    if (opening) return;
    opening = true;
    try {
      if (motion.matches && stack.animate) {
        await stack.animate([{ transform: 'scale(1)' }, { transform: 'translateY(-4px) scale(1.045)' }],
          { duration: 145, easing: 'ease-out' }).finished.catch(() => {});
      }
      openGallery(collection);
    } finally { opening = false; }
  }

  async function refresh() {
    const request = ++requestId;
    try {
      const collections = await api(lookbookEndpoint);
      if (request !== requestId) return;
      const serialized = JSON.stringify(collections);
      if (signature !== serialized) {
        albums.replaceChildren(...collections.map(collection => collectionAlbumCard(collection, open)));
        signature = serialized;
      }
      status.textContent = collections.length ? '' : 'The next collections are coming soon.';
    } catch {
      if (request !== requestId || signature !== undefined) return;
      albums.replaceChildren();
      const retry = button('Retry lookbook');
      retry.addEventListener('click', refresh);
      status.replaceChildren('The lookbook could not load. ', retry);
    } finally {
      if (request === requestId) albums.setAttribute('aria-busy', 'false');
    }
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      section.classList.add('lookbook-in-view');
      refresh();
    }, { rootMargin: '100px' });
    observer.observe(section);
  } else refresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && signature !== undefined) refresh(); });
  return refresh;
}
