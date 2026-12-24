import { element, button, icon, imageThumbnail, lookbookEndpoint, lookbookImageURL, peso } from './lookbook-elements.js?v=2';

const motion = matchMedia('(prefers-reduced-motion: no-preference)');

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
  document.getElementById('choose-preview').addEventListener('click', () => {
    dialog.close();
    document.getElementById('choose-design').click();
  });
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

export function setupNailLookbook(api) {
  const trigger = document.getElementById('lookbook-open');
  const dialog = document.getElementById('lookbook-gallery');
  const title = document.getElementById('lookbook-gallery-title');
  const back = document.getElementById('lookbook-back');
  const pricesView = document.getElementById('lookbook-prices-view');
  const priceList = document.getElementById('lookbook-price-list');
  const pricesStatus = document.getElementById('lookbook-prices-status');
  const retry = document.getElementById('lookbook-prices-retry');
  const designsView = document.getElementById('lookbook-designs-view');
  const price = document.getElementById('lookbook-gallery-price');
  const description = document.getElementById('lookbook-gallery-description');
  const grid = document.getElementById('lookbook-photos');
  const status = document.getElementById('lookbook-gallery-status');
  const moreButton = document.getElementById('lookbook-more');
  const openPhoto = photoLightbox();
  let session;
  let priceRequest = 0;

  function showPrices(focus = false) {
    const previous = session;
    session = undefined;
    title.textContent = 'Nail Lookbook & Prices';
    back.hidden = price.hidden = designsView.hidden = true;
    pricesView.hidden = false;
    dialog.scrollTop = previous?.scrollTop ?? 0;
    if (focus) (previous?.trigger || title).focus({ preventScroll: true });
  }

  function loadMore(current) {
    current.pending ??= (async () => {
      const startedFromMore = document.activeElement === moreButton;
      moreButton.disabled = true;
      status.textContent = 'Loading designs…';
      try {
        const { photos, more } = await api(`${lookbookEndpoint}?collection=${encodeURIComponent(current.collection.id)}&offset=${current.photos.length}`);
        if (session !== current || !dialog.open) return;
        if (!current.photos.length) grid.replaceChildren();
        let firstCard;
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
          card.addEventListener('click', () => {
            card.focus({ preventScroll: true });
            openPhoto({ collection: current.collection, photos: current.photos, index,
              hasMore: () => current.more, loadMore: () => loadMore(current) });
          });
          firstCard ??= card;
          grid.append(card);
        }
        current.more = more;
        status.textContent = current.photos.length ? '' : 'There are no published designs in this collection.';
        moreButton.textContent = 'Load more designs';
        const restoreFocus = startedFromMore && (document.activeElement === moreButton || document.activeElement === document.body);
        moreButton.hidden = !more;
        if (restoreFocus) (firstCard || title).focus();
      } catch (error) {
        if (session === current && dialog.open) {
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

  function showDesigns(collection, control) {
    const current = { collection, trigger: control, scrollTop: dialog.scrollTop, photos: [], more: false, pending: null };
    session = current;
    pricesView.hidden = true;
    back.hidden = price.hidden = designsView.hidden = false;
    document.getElementById('choose-design').dataset.collection = collection.id;
    title.textContent = collection.name;
    price.textContent = peso.format(collection.price);
    description.textContent = collection.description;
    description.hidden = !collection.description;
    moreButton.hidden = true;
    grid.replaceChildren(...Array.from({ length: Math.min(collection.count, 6) }, () => {
      const placeholder = element('div', 'lookbook-skeleton');
      placeholder.setAttribute('aria-hidden', 'true');
      return placeholder;
    }));
    dialog.scrollTop = 0;
    back.focus({ preventScroll: true });
    loadMore(current).catch(() => {});
  }

  async function loadPrices() {
    if (!dialog.open || session) return;
    const version = ++priceRequest;
    if (document.activeElement === retry) title.focus({ preventScroll: true });
    retry.hidden = true;
    priceList.replaceChildren();
    priceList.setAttribute('aria-busy', 'true');
    pricesStatus.textContent = 'Loading prices…';
    try {
      const collections = await api(lookbookEndpoint);
      if (version !== priceRequest || !dialog.open) return;
      const entries = collections.filter(collection => collection.published && collection.count > 0).map(collection => {
        const entry = element('li');
        const control = button('', 'secondary lookbook-price-option');
        const details = element('span', 'lookbook-price-details');
        details.append(element('strong', '', collection.name),
          element('span', 'lookbook-price-count', `${collection.count} ${collection.count === 1 ? 'design' : 'designs'}`));
        control.append(details, element('span', 'lookbook-price', peso.format(collection.price)), icon('arrow-right'));
        control.addEventListener('click', () => showDesigns(collection, control));
        entry.append(control);
        return entry;
      });
      priceList.replaceChildren(...entries);
      pricesStatus.textContent = entries.length ? '' : 'There are no published collections to show yet.';
    } catch {
      if (version !== priceRequest || !dialog.open) return;
      pricesStatus.textContent = 'The Lookbook could not load.';
      retry.hidden = false;
    } finally {
      if (version === priceRequest) priceList.removeAttribute('aria-busy');
    }
  }

  function openCollection(collection) {
    showPrices();
    dialog.showModal();
    showDesigns(collection, null);
  }

  trigger.addEventListener('click', () => {
    showPrices();
    trigger.focus({ preventScroll: true });
    dialog.showModal();
    loadPrices();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    ++priceRequest;
    session = undefined;
  });
  back.addEventListener('click', () => {
    const fromPreview = !session?.trigger;
    showPrices(true);
    if (fromPreview) loadPrices();
  });
  retry.addEventListener('click', loadPrices);
  moreButton.addEventListener('click', () => { if (session) loadMore(session).catch(() => {}); });
  return openCollection;
}
