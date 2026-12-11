import { AutoScroll, EmblaCarousel } from '../vendor/studio.js?v=4';
import { element, button, imageThumbnail, lookbookEndpoint, lookbookImageURL, peso } from './lookbook-elements.js?v=2';
import { setupMotionControl } from './studio-design.js?v=soft-glass';

const motion = matchMedia('(prefers-reduced-motion: no-preference)');

function collectionAlbumCard(collection, index, list) {
  const card = element('article', 'lookbook-album');
  card.dataset.album = collection.id;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-roledescription', 'slide');
  card.setAttribute('aria-label', `${index + 1} of ${list.length}`);
  const stack = element('div', 'lookbook-stack');
  const frame = element('div', 'lookbook-frame');
  if (collection.coverId) {
    const image = imageThumbnail(collection.coverAlt || collection.coverName || `Nail design from ${collection.name}`);
    if (index === 0) {
      image.loading = 'eager';
      image.fetchPriority = 'high';
    } else image.fetchPriority = 'low';
    image.src = `${lookbookImageURL(collection.coverId)}&v=${collection.coverVersion || ''}`;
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
  const viewport = document.getElementById('lookbook-albums');
  const albums = viewport.firstElementChild;
  const status = document.getElementById('lookbook-status');
  const dialog = document.getElementById('lookbook-gallery');
  const openGallery = collectionGallery(api);
  let collections = new Map();
  let carousel;
  let visible = false;
  let dragging = false;
  let interactionTimer;
  let wheelDistance = 0;
  let opening = false;
  let requestId = 0;
  let signature;
  let deferred;
  const pause = document.getElementById('lookbook-pause');
  const controls = setupMotionControl(pause, viewport, syncMotion);
  const canTilt = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  let tilted;
  let tiltFrame;

  function resetTilt() {
    cancelAnimationFrame(tiltFrame);
    tilted?.style.removeProperty('--tilt-x');
    tilted?.style.removeProperty('--tilt-y');
    tilted = undefined;
  }

  viewport.addEventListener('pointermove', event => {
    if (!canTilt.matches || event.pointerType !== 'mouse' || dragging) return;
    const stack = event.target.closest('.lookbook-stack');
    if (stack !== tilted) resetTilt();
    if (!stack) return;
    tilted = stack;
    cancelAnimationFrame(tiltFrame);
    tiltFrame = requestAnimationFrame(() => {
      const box = stack.parentElement.getBoundingClientRect();
      stack.style.setProperty('--tilt-x', `${(0.5 - (event.clientY - box.top) / box.height) * 5}deg`);
      stack.style.setProperty('--tilt-y', `${((event.clientX - box.left) / box.width - 0.5) * 5}deg`);
    });
  });
  viewport.addEventListener('pointerleave', resetTilt);
  canTilt.addEventListener('change', resetTilt);

  function syncMotion() {
    const autoScroll = carousel?.plugins().autoScroll;
    if (!autoScroll) return;
    if (visible && !controls.paused && !document.hidden && !dragging && !interactionTimer && !opening && !dialog.open &&
        !viewport.querySelector(':focus-visible') && !viewport.matches(':focus-visible')) {
      autoScroll.play(0);
    } else {
      autoScroll.stop();
    }
  }

  function waitAfterInteraction() {
    clearTimeout(interactionTimer);
    interactionTimer = setTimeout(() => {
      interactionTimer = undefined;
      wheelDistance = 0;
      syncMotion();
      applyDeferred();
    }, 1600);
    syncMotion();
  }

  function mountCarousel() {
    resetTilt();
    carousel?.destroy();
    carousel = undefined;
    dragging = false;
    viewport.classList.remove('is-enhanced');
    albums.querySelectorAll('.lookbook-album[aria-hidden="true"]').forEach(card => card.remove());
    controls.refresh(false);
    if (!motion.matches || collections.size < 2 || !('ResizeObserver' in window) || !('IntersectionObserver' in window)) return;

    const originals = [...albums.children];
    // Keep enough cards to fill the widest layout even when only two collections are published.
    const repeats = Math.ceil(8 / originals.length);
    for (let copy = 1; copy < repeats; copy++) {
      for (const original of originals) {
        const card = original.cloneNode(true);
        card.setAttribute('aria-hidden', 'true');
        const image = card.querySelector('img');
        if (image) {
          image.loading = 'lazy';
          image.fetchPriority = 'low';
        }
        const explore = card.querySelector('button');
        explore.replaceWith(element('span', explore.className, explore.textContent));
        albums.append(card);
      }
    }

    viewport.classList.add('is-enhanced');
    viewport.scrollLeft = 0;
    carousel = EmblaCarousel(viewport, { align: 'start', loop: true, dragFree: true }, [
      AutoScroll({ playOnInit: false, speed: 0.52, stopOnInteraction: true, stopOnFocusIn: false }),
    ]);
    carousel.on('pointerDown', () => {
      dragging = true;
      syncMotion();
    });
    carousel.on('pointerUp', () => {
      dragging = false;
      waitAfterInteraction();
    });
    function ready() {
      dragging = false;
      controls.refresh(Boolean(carousel.internalEngine().options.loop));
      syncMotion();
    }
    carousel.on('reInit', ready);
    ready();
  }

  function render(collectionList) {
    signature = JSON.stringify(collectionList);
    collections = new Map(collectionList.map(collection => [collection.id, collection]));
    albums.replaceChildren(...collectionList.map(collectionAlbumCard));
    viewport.hidden = !collectionList.length;
    status.textContent = collectionList.length ? '' : 'New collections are coming soon.';
    mountCarousel();
  }

  function applyDeferred() {
    const keyboardFocus = section.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
    if (!deferred || dialog.open || opening || dragging || interactionTimer || keyboardFocus) return;
    const values = deferred;
    deferred = undefined;
    render(values);
  }

  async function open(collection, stack) {
    if (opening || !collection) return;
    opening = true;
    syncMotion();
    try {
      if (motion.matches && stack.animate) {
        await stack.animate([{ transform: 'scale(1)' }, { transform: 'translateY(-4px) scale(1.045)' }],
          { duration: 145, easing: 'ease-out' }).finished.catch(() => {});
      }
      openGallery(collection);
    } finally {
      opening = false;
      syncMotion();
      applyDeferred();
    }
  }

  viewport.addEventListener('click', event => {
    const card = event.target.closest('[data-album]');
    if (!card || opening) return;
    // Repeated cards stay out of the tab order. Restore focus to the scroller when one is opened.
    (card.querySelector('button') || viewport).focus({ preventScroll: true });
    open(collections.get(card.dataset.album), card.querySelector('.lookbook-stack'));
  });
  viewport.addEventListener('wheel', event => {
    const { deltaX, deltaY, deltaMode, shiftKey, ctrlKey, cancelable } = event;
    if (!carousel || dragging || ctrlKey || !cancelable) return;
    const horizontal = shiftKey ? deltaX || deltaY : deltaX;
    if (!horizontal || (!shiftKey && Math.abs(deltaX) <= Math.abs(deltaY))) return;
    event.preventDefault();
    waitAfterInteraction();
    if (Math.sign(wheelDistance) !== Math.sign(horizontal)) wheelDistance = 0;
    const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? viewport.clientWidth : 1;
    wheelDistance += Math.sign(horizontal) * Math.min(Math.abs(horizontal * unit), 144);
    while (Math.abs(wheelDistance) >= 48) {
      if (wheelDistance > 0) {
        carousel.scrollNext();
        wheelDistance -= 48;
      } else {
        carousel.scrollPrev();
        wheelDistance += 48;
      }
    }
  }, { passive: false });
  viewport.addEventListener('focusin', syncMotion);
  viewport.addEventListener('focusout', () => queueMicrotask(() => {
    syncMotion();
    applyDeferred();
  }));
  dialog.addEventListener('close', waitAfterInteraction);
  motion.addEventListener('change', mountCarousel);

  async function refresh() {
    const request = ++requestId;
    try {
      const values = await api(lookbookEndpoint);
      if (request !== requestId) return;
      if (signature !== JSON.stringify(values)) {
        deferred = values;
        applyDeferred();
      } else {
        deferred = undefined;
      }
    } catch {
      if (request !== requestId || signature !== undefined) return;
      albums.replaceChildren();
      const retry = button('Retry lookbook');
      retry.addEventListener('click', refresh);
      status.replaceChildren('The lookbook could not load. ', retry);
    } finally {
      if (request === requestId) viewport.setAttribute('aria-busy', 'false');
    }
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncMotion();
    });
    observer.observe(section);
  } else visible = true;
  refresh();
  document.addEventListener('visibilitychange', () => {
    syncMotion();
    if (visible && !document.hidden && signature !== undefined) refresh();
  });
  setInterval(() => { if (visible && !document.hidden && signature !== undefined) refresh(); }, 60000);
  return refresh;
}
