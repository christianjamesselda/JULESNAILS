import { EmblaCarousel } from './vendor/studio.js?v=3';
import { renderIcons } from './studio-design.js?v=3';
import { setupHeroParallax } from './hero-parallax.js?v=2';
import { setupHeroTilt } from './hero-tilt.js?v=2';

const endpoint = '/api/highlights';
const expiryFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const imageUrl = id => `/api/portfolio?id=${encodeURIComponent(id)}`;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function setupHighlightCarousel() {
  const feature = document.getElementById('studio-feature');
  const viewport = document.getElementById('highlight-viewport');
  const reel = document.getElementById('highlight-reel');
  const viewer = document.getElementById('portfolio-viewer');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const currentStack = () => reel.children[carousel?.selectedScrollSnap() ?? 0]?.querySelector('.highlight-picture-stack');
  const currentArt = () => currentStack()?.firstElementChild?.firstElementChild;
  const updateParallax = setupHeroParallax(feature, currentArt);
  const resetTilt = setupHeroTilt(feature, currentArt);
  let carousel;
  let visible = false;
  let photos = [];
  let timer;
  let run = 0;
  let gesture;
  let signature;
  const decks = new WeakMap();

  function move(direction) {
    if (!carousel) return;
    const length = reel.children.length;
    carousel.scrollTo((carousel.selectedScrollSnap() + direction + length) % length, true);
  }

  function makeFrame(photo, priority = false) {
    const frame = element('div', 'highlight-picture-frame');
    const picture = element('div', 'highlight-picture-window');
    const image = element('img');
    image.alt = photo.title || 'Nail design by Jules Nail Studio';
    image.decoding = 'async';
    if (priority) image.fetchPriority = 'high';
    image.src = imageUrl(photo.id);
    picture.append(image);
    frame.append(picture);
    return frame;
  }

  function syncMotion(delay = 3500) {
    clearTimeout(timer);
    const revision = ++run;
    const stack = currentStack();
    if (!stack || photos.length < 2 || !visible || document.hidden || reduced.matches || viewer.open) return;
    const deck = decks.get(stack);
    const next = (deck.index + 1) % photos.length;
    const photo = photos[next];
    const incoming = deck.frames.get(photo.id) ?? makeFrame(photo);
    const ready = incoming.querySelector('img').decode().then(() => true, () => false);
    timer = setTimeout(async () => {
      const loaded = await ready;
      if (revision !== run) return;
      deck.index = next;
      if (!loaded) {
        deck.frames.delete(photo.id);
        syncMotion();
        return;
      }
      deck.frames.set(photo.id, incoming);
      const outgoing = stack.firstElementChild;
      if (incoming === outgoing) { syncMotion(); return; }
      outgoing.setAttribute('aria-hidden', 'true');
      stack.append(incoming);
      const timing = { duration: 580, easing: 'cubic-bezier(.24,.7,.28,1)', fill: 'both' };
      const enter = incoming.animate([
        { transform: 'translateX(44%) rotate(6deg) scale(.97)', opacity: 0 },
        { transform: 'translateX(0) rotate(0) scale(1)', opacity: 1 },
      ], timing);
      const leave = outgoing.animate([
        { transform: 'translateX(0) rotate(0)', opacity: 1 },
        { transform: 'translateX(-44%) rotate(-6deg)', opacity: 0 },
      ], timing);
      await Promise.allSettled([enter.finished, leave.finished]);
      outgoing.remove();
      outgoing.removeAttribute('aria-hidden');
      enter.cancel();
      leave.cancel();
      if (revision === run) {
        updateArt();
        syncMotion(3000);
      }
    }, delay);
  }

  function updateArt() {
    resetTilt();
    updateParallax();
  }

  function makeSlide({ title, text, photo, until }, index) {
    const hasCopy = Boolean(title || text || until);
    const slide = element('div', photo && hasCopy ? 'highlight-slide is-split' : 'highlight-slide');
    if (photo) {
      // From Uiverse.io by janisar-hyder - https://uiverse.io/janisar-hyder/dull-lionfish-98
      // MIT License, Copyright (c) janisar-hyder (Muhammad Janisar)
      const art = element('div', 'highlight-art');
      const stack = element('div', 'highlight-picture-stack');
      const frame = makeFrame(photo, index === 0);
      decks.set(stack, { index: photos.findIndex(item => item.id === photo.id), frames: new Map([[photo.id, frame]]) });
      stack.append(frame);
      art.append(stack);
      slide.append(art);
    }
    if (hasCopy) {
      const copy = element('div', 'highlight-copy');
      const info = element('div', 'highlight-info');
      const price = title?.match(/^\s*(?:promo\s*:\s*|₱\s*)(?:₱\s*)?([\d,]+(?:\.\d{2})?)(?:\s+nail\s+promo)?\s*$/i)?.[1];
      if (price || title) info.append(element('h2', 'highlight-title', price ? `₱${price}` : title));
      if (text) info.append(element('p', '', text));
      if (until) {
        const date = expiryFormat.format(new Date(`${until}T12:00:00Z`));
        const expiry = element('time', '', `Until ${date}`);
        expiry.dateTime = until;
        info.append(expiry);
      }
      const book = element('a', 'button highlight-book', 'Book this offer');
      book.href = '#booking';
      const arrow = element('span');
      arrow.dataset.icon = 'arrow-right';
      book.append(arrow);
      copy.append(element('span', 'highlight-kicker', 'Studio offer'), info, book);
      slide.append(copy);
    }
    return slide;
  }

  viewport.addEventListener('keydown', event => {
    if (event.target !== viewport || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1);
  });
  viewport.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) gesture = event;
  });
  viewport.addEventListener('pointercancel', () => { gesture = undefined; });
  viewport.addEventListener('pointerup', event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.clientX;
    const dy = event.clientY - gesture.clientY;
    gesture = undefined;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
  });
  viewer.addEventListener('close', () => syncMotion());
  document.addEventListener('visibilitychange', () => syncMotion());
  reduced.addEventListener('change', () => syncMotion());
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(viewport);

  return (slides, portfolio) => {
    const nextSignature = JSON.stringify([slides, portfolio]);
    if (signature === nextSignature) return;
    signature = nextSignature;
    carousel?.destroy();
    carousel = undefined;
    photos = portfolio;
    gesture = undefined;
    feature.hidden = !slides.length;
    feature.classList.toggle('has-copy', slides.some(slide => slide.title || slide.text || slide.until));
    viewport.tabIndex = slides.length > 1 ? 0 : -1;
    viewport.setAttribute('aria-label', slides.length > 1
      ? 'Studio slides. Use the left and right arrow keys to browse.'
      : 'Studio highlight');
    reel.replaceChildren(...slides.map(makeSlide));
    renderIcons(reel);
    if (slides.length > 1) {
      carousel = EmblaCarousel(viewport, { align: 'start', loop: true, watchDrag: false });
      carousel.on('select', () => { updateArt(); syncMotion(); });
      carousel.on('reInit', () => { updateArt(); syncMotion(); });
    }
    updateArt();
    syncMotion();
  };
}

export function setupStudioHighlights({ api, auth }) {
  const renderCarousel = setupHighlightCarousel();
  const form = document.getElementById('highlights-form');
  const editor = document.getElementById('highlights-editor');
  const status = document.getElementById('highlights-status');
  const includePortfolio = document.getElementById('highlights-portfolio');
  const add = document.getElementById('highlights-add');
  let photos = [];
  let settings;
  let ownerLoaded = false;
  let ownerLoading = false;
  let publicVersion = 0;

  function render() {
    const available = new Map(photos.map(photo => [photo.id, photo]));
    const slides = (settings?.slides || []).map(slide => ({ ...slide, photo: available.get(slide.imageId) }))
      .filter(slide => slide.title || slide.text || slide.photo);
    if (settings?.includePortfolio ?? true) {
      const used = new Set(slides.map(slide => slide.photo?.id));
      slides.push(...photos.filter(photo => !used.has(photo.id)).slice(0, 3).map(photo => ({ photo })));
    }
    renderCarousel(slides, photos);
  }

  async function refresh() {
    const version = ++publicVersion;
    try {
      const result = await api(endpoint);
      if (version !== publicVersion) return;
      settings = result;
      render();
    } catch {
      // Keep the photo display available if the highlights service is unavailable.
    }
  }

  function setPhotoOptions(select, value) {
    const options = [new Option('No photo (text slide)', '')];
    for (const [index, photo] of photos.entries()) {
      options.push(new Option(photo.title || `Portfolio photo ${index + 1}`, photo.id));
    }
    if (value && !photos.some(photo => photo.id === value)) options.push(new Option('Photo not currently published', value));
    select.replaceChildren(...options);
    select.value = value;
  }

  function label(text, input) {
    const field = element('label', 'field', text);
    field.append(input);
    return field;
  }

  function renumber() {
    for (const [index, item] of Array.from(editor.children).entries()) {
      item.firstElementChild.textContent = `Slide ${index + 1}`;
    }
    add.disabled = editor.children.length >= 8;
  }

  function addSlide(slide = {}) {
    const card = element('fieldset', 'highlight-edit');
    const title = element('input');
    title.name = 'title';
    title.maxLength = 70;
    title.value = slide.title || '';
    const message = element('textarea');
    message.name = 'text';
    message.maxLength = 130;
    message.rows = 2;
    message.value = slide.text || '';
    const photo = element('select');
    photo.name = 'imageId';
    setPhotoOptions(photo, slide.imageId || '');
    const until = element('input');
    until.name = 'until';
    until.type = 'date';
    until.value = slide.until || '';
    const remove = element('button', 'button secondary', 'Remove slide');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      card.remove();
      renumber();
      add.focus();
    });
    card.append(element('legend'), label('Headline', title), label('Message (optional)', message),
      label('Published portfolio photo (optional)', photo), label('Show through (optional)', until), remove);
    editor.append(card);
    renumber();
    return title;
  }

  add.addEventListener('click', () => addSlide().focus());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    status.textContent = 'Saving highlights…';
    try {
      const slides = [...editor.children].map(card => ({
        title: card.querySelector('[name="title"]').value,
        text: card.querySelector('[name="text"]').value,
        imageId: card.querySelector('[name="imageId"]').value,
        until: card.querySelector('[name="until"]').value,
      }));
      await api(endpoint, {
        method: 'PUT', headers: auth(), body: JSON.stringify({ includePortfolio: includePortfolio.checked, slides }),
      });
      await refresh();
      status.textContent = 'Highlights saved.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  async function loadOwner() {
    if (ownerLoaded || ownerLoading) return;
    ownerLoading = true;
    status.textContent = 'Loading highlights…';
    try {
      const owner = await api(`${endpoint}?manage=1`, { headers: auth() });
      includePortfolio.checked = owner.includePortfolio;
      editor.replaceChildren();
      owner.slides.forEach(addSlide);
      renumber();
      form.hidden = false;
      status.textContent = '';
      ownerLoaded = true;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      ownerLoading = false;
    }
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  refresh();
  return {
    loadOwner,
    setPhotos(published) {
      photos = published;
      editor.querySelectorAll('select').forEach(select => setPhotoOptions(select, select.value));
      render();
    },
  };
}
