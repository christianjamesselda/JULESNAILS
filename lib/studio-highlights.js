// From Uiverse.io by janisar-hyder - https://uiverse.io/janisar-hyder/dull-lionfish-98
// MIT License, Copyright (c) janisar-hyder (Muhammad Janisar)

import { renderIcons } from './studio-design.js?v=3';
import { setupHeroTilt } from './hero-tilt.js?v=2';

const endpoint = '/api/highlights';
const rotationInterval = 3000;
const expiryFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const imageUrl = id => '/api/portfolio?id=' + encodeURIComponent(id);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function makePolaroid({ title, text, photo, until, imageId }) {
  const card = element('article', 'highlight-polaroid');
  if (photo) {
    const image = element('img', 'highlight-picture');
    image.dataset.src = imageUrl(photo.id);
    image.alt = photo.title || 'Nail design by Jules Nail Studio';
    image.decoding = 'async';
    image.draggable = false;
    card.append(image);
  }

  const description = photo?.description?.trim();
  if (title || text || until || description || photo?.title) {
    const caption = element('div', 'highlight-copy');
    const heading = title || photo?.title;
    const price = title?.match(/^\s*(?:promo\s*:\s*|₱\s*)(?:₱\s*)?([\d,]+(?:\.\d{2})?)(?:\s+nail\s+promo)?\s*$/i)?.[1];
    if (heading) caption.append(element('h2', 'highlight-title', price ? '₱' + price : heading));
    if (text) caption.append(element('p', '', text));
    if (description && description !== text) caption.append(element('p', '', description));
    if (until) {
      const expiry = element('time', '', 'Until ' + expiryFormat.format(new Date(until + 'T12:00:00Z')));
      expiry.dateTime = until;
      caption.append(expiry);
    }
    if (title || text || until || imageId) {
      const book = element('a', 'button highlight-book', 'Book this offer');
      book.href = '#booking';
      const arrow = element('span');
      arrow.dataset.icon = 'arrow-right';
      book.append(arrow);
      caption.append(book);
    }
    card.append(caption);
  }
  return card;
}

function setupHighlightCarousel() {
  const feature = document.getElementById('studio-feature');
  const viewport = document.getElementById('highlight-viewport');
  const reel = document.getElementById('highlight-reel');
  const navigation = document.getElementById('highlight-navigation');
  const position = document.getElementById('highlight-position');
  const announcement = document.getElementById('highlight-announcement');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const resetTilt = setupHeroTilt(feature, () => reel);
  let cards = [];
  let index = 0;
  let revision = 0;
  let timer;
  let transition;
  let signature;
  let gesture;
  let suppressClick = false;
  let visible = false;
  let hovering = false;

  function setActive(card, active) {
    card.classList.toggle('is-current', active);
    card.inert = !active;
    card.setAttribute('aria-hidden', String(!active));
  }

  function prepare(card, priority = false) {
    const image = card?.querySelector('img[data-src]');
    if (!image) return;
    if (priority) image.fetchPriority = 'high';
    image.src = image.dataset.src;
    delete image.dataset.src;
  }

  function syncMotion(delay = rotationInterval) {
    clearTimeout(timer);
    const focused = viewport.contains(document.activeElement) || navigation.matches(':focus-within') && !!navigation.querySelector(':focus-visible');
    const stopped = reduced.matches || !visible || document.hidden || hovering || gesture || focused;
    feature.classList.toggle('highlight-motion-active', !stopped && !transition);
    if (!stopped && !transition && cards.length > 1) timer = setTimeout(() => move(1), delay);
  }

  async function move(direction, manual = false) {
    if (cards.length < 2 || transition) return;
    const started = performance.now();
    clearTimeout(timer);
    const outgoing = cards[index];
    const next = (index + direction + cards.length) % cards.length;
    const incoming = cards[next];
    const version = revision;
    transition = [];
    syncMotion();
    prepare(incoming);
    if (!reduced.matches) {
      const image = incoming.querySelector('img');
      if (image && !image.complete) {
        await Promise.race([image.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 500))]);
      }
      if (version !== revision) return;
    }

    if (!reduced.matches) {
      outgoing.classList.add('is-leaving');
      if (outgoing.contains(document.activeElement)) viewport.focus({ preventScroll: true });
      setActive(outgoing, false);
      setActive(incoming, true);
      const timing = { duration: 580, easing: 'cubic-bezier(.24,.7,.28,1)', fill: 'both' };
      transition.push(outgoing.animate([
        { transform: 'translateX(0) rotate(0)', opacity: 1 },
        { opacity: .9, offset: .24 },
        { transform: 'translateX(' + (-direction * 68) + '%) rotate(' + (-direction * 7) + 'deg)', opacity: 0 },
      ], timing));
      transition.push(incoming.animate([
        { transform: 'translateX(' + (direction * 69) + '%) rotate(' + (direction * 6) + 'deg)', opacity: 0 },
        { opacity: .9, offset: .64 },
        { transform: 'translateX(0) rotate(0)', opacity: 1 },
      ], timing));
      const caption = incoming.querySelector('.highlight-copy');
      if (caption) transition.push(caption.animate([
        { transform: 'translateX(' + (direction * 9) + 'px)', opacity: 0 },
        { transform: 'translateX(0)', opacity: 1 },
      ], { duration: 380, delay: 115, easing: 'ease-out', fill: 'both' }));
      await Promise.allSettled(transition.map(animation => animation.finished));
      if (version !== revision) return;
      transition.forEach(animation => animation.cancel());
      outgoing.classList.remove('is-leaving');
    }
    if (outgoing.contains(document.activeElement)) viewport.focus({ preventScroll: true });
    setActive(outgoing, false);
    setActive(incoming, true);
    index = next;
    position.textContent = (index + 1) + ' / ' + cards.length;
    if (manual) announcement.textContent = 'Highlight ' + (index + 1) + ' of ' + cards.length;
    transition = undefined;
    prepare(cards[(index + 1) % cards.length]);
    syncMotion(Math.max(0, rotationInterval - (performance.now() - started)));
  }

  viewport.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowRight' ? 1 : -1, true);
  });
  document.getElementById('highlight-previous').addEventListener('click', () => move(-1, true));
  document.getElementById('highlight-next').addEventListener('click', () => move(1, true));
  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || cards.length < 2) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
    syncMotion();
  });
  window.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture = undefined;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      move(dx < 0 ? 1 : -1, true);
    }
    syncMotion();
  });
  window.addEventListener('pointercancel', event => {
    if (gesture?.id !== event.pointerId) return;
    gesture = undefined;
    syncMotion();
  });
  viewport.addEventListener('click', event => {
    if (suppressClick) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  viewport.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    hovering = true;
    syncMotion();
  });
  viewport.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    hovering = false;
    syncMotion();
  });
  feature.addEventListener('focusin', () => syncMotion());
  feature.addEventListener('focusout', () => queueMicrotask(syncMotion));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) gesture = undefined;
    syncMotion();
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) transition?.forEach(animation => animation.finish());
    syncMotion();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(viewport);

  return slides => {
    const nextSignature = JSON.stringify(slides);
    if (nextSignature === signature) return;
    signature = nextSignature;
    revision++;
    transition?.forEach(animation => animation.cancel());
    transition = undefined;
    index = 0;
    gesture = undefined;
    feature.hidden = !slides.length;
    navigation.hidden = slides.length < 2;
    position.textContent = '1 / ' + slides.length;
    announcement.textContent = '';
    viewport.tabIndex = slides.length > 1 ? 0 : -1;
    viewport.setAttribute('aria-label', slides.length > 1
      ? 'Studio highlights. Swipe or use the left and right arrow keys to browse.'
      : 'Studio highlight');
    cards = slides.map(makePolaroid);
    cards.forEach((card, position) => {
      card.setAttribute('aria-roledescription', 'slide');
      card.setAttribute('aria-label', (position + 1) + ' of ' + cards.length);
      setActive(card, position === 0);
    });
    reel.replaceChildren(...cards);
    renderIcons(reel);
    prepare(cards[0], true);
    prepare(cards[1]);
    resetTilt();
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
