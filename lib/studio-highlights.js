import { EmblaCarousel } from './vendor/studio.js?v=3';
import { renderIcons, revealStudioContent } from './studio-design.js?v=3';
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
  const currentArt = () => reel.querySelector('[aria-hidden="false"] .highlight-picture-window');
  const updateParallax = setupHeroParallax(feature, currentArt);
  const resetTilt = setupHeroTilt(feature, currentArt);
  let carousel;
  let timer;
  let visible = false;
  let dragging = false;
  let signature;

  function move(direction) {
    if (!carousel) return;
    const length = reel.children.length;
    carousel.scrollTo((carousel.selectedScrollSnap() + direction + length) % length, reduced.matches);
  }

  function schedule() {
    clearTimeout(timer);
    if (!carousel || !visible || document.hidden || reduced.matches || dragging || viewer.open ||
        viewport.matches(':focus-visible') || reel.querySelector(':focus-visible')) return;
    timer = setTimeout(() => move(1), 3000);
  }

  function select(index) {
    for (const [position, slide] of Array.from(reel.children).entries()) {
      const current = position === index;
      slide.setAttribute('aria-hidden', String(!current));
      slide.inert = !current;
    }
    resetTilt();
    updateParallax();
    const info = reel.children[index]?.querySelector('.highlight-info');
    if (info) revealStudioContent(info, 5);
    schedule();
  }

  function makeSlide({ title, text, photo, until }, index) {
    const hasCopy = Boolean(title || text || until);
    const slide = element('div', photo && hasCopy ? 'highlight-slide is-split' : 'highlight-slide');
    if (photo) {
      // From Uiverse.io by janisar-hyder - https://uiverse.io/janisar-hyder/dull-lionfish-98
      // MIT License, Copyright (c) janisar-hyder (Muhammad Janisar)
      const art = element('div', 'highlight-art');
      const stack = element('div', 'highlight-picture-stack');
      const frame = element('div', 'highlight-picture-frame');
      const picture = element('div', 'highlight-picture-window');
      const image = element('img');
      image.src = imageUrl(photo.id);
      image.alt = photo.title || 'Nail design by Jules Nail Studio';
      image.decoding = 'async';
      image.loading = index < 2 ? 'eager' : 'lazy';
      if (index === 0) image.fetchPriority = 'high';
      picture.append(image);
      frame.append(picture);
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
  viewport.addEventListener('focusin', schedule);
  viewport.addEventListener('focusout', () => queueMicrotask(schedule));
  viewer.addEventListener('close', schedule);
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', schedule);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(viewport);

  return slides => {
    const nextSignature = JSON.stringify(slides);
    if (signature === nextSignature) return;
    signature = nextSignature;
    clearTimeout(timer);
    carousel?.destroy();
    carousel = undefined;
    dragging = false;
    feature.hidden = !slides.length;
    feature.classList.toggle('has-copy', slides.some(slide => slide.title || slide.text || slide.until));
    viewport.tabIndex = slides.length > 1 ? 0 : -1;
    viewport.setAttribute('aria-label', slides.length > 1
      ? 'Studio slides. Use the left and right arrow keys to browse.'
      : 'Studio highlight');
    reel.replaceChildren(...slides.map(makeSlide));
    renderIcons(reel);
    if (!slides.length) return;
    if (slides.length === 1) {
      select(0);
      return;
    }

    carousel = EmblaCarousel(viewport, { align: 'start', loop: true });
    carousel.on('select', () => select(carousel.selectedScrollSnap()));
    carousel.on('reInit', () => select(carousel.selectedScrollSnap()));
    carousel.on('pointerDown', () => {
      dragging = true;
      schedule();
    });
    carousel.on('pointerUp', () => {
      dragging = false;
      schedule();
    });
    select(0);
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
    renderCarousel(slides);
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
