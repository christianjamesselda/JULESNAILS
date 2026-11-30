import { EmblaCarousel } from './vendor/studio.js?v=3';
import { setupHeroParallax } from './hero-parallax.js?v=1';
import { setupHeroTilt } from './hero-tilt.js?v=1';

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
  const controls = document.getElementById('highlight-controls');
  const dots = document.getElementById('highlight-dots');
  const pause = document.getElementById('highlight-pause');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const updateParallax = setupHeroParallax(feature);
  setupHeroTilt(feature);
  let carousel;
  let timer;
  let visible = false;
  let paused = false;
  let dragging = false;
  let hovered = false;
  let signature;

  function schedule() {
    clearTimeout(timer);
    if (!carousel || !visible || document.hidden || reduced.matches || paused || dragging || hovered) return;
    timer = setTimeout(() => {
      carousel.scrollTo((carousel.selectedScrollSnap() + 1) % reel.children.length);
    }, 6500);
  }

  function select(index) {
    for (const [position, slide] of Array.from(reel.children).entries()) {
      const current = position === index;
      slide.setAttribute('aria-hidden', String(!current));
      dots.children[position]?.setAttribute('aria-current', String(current));
    }
    schedule();
  }

  function makeSlide({ title, text, photo, until }) {
    const slide = element('div', photo ? 'highlight-slide has-photo' : 'highlight-slide');
    if (photo) {
      const image = element('img');
      image.src = imageUrl(photo.id);
      image.alt = photo.title || 'Nail design by Jules Nail Studio';
      image.decoding = 'async';
      image.loading = 'lazy';
      slide.append(image);
    }
    if (title || text || until) {
      const copy = element('div', 'highlight-copy');
      if (title) copy.append(element('h2', '', title));
      if (text) copy.append(element('p', '', text));
      if (until) {
        const date = expiryFormat.format(new Date(`${until}T12:00:00Z`));
        const expiry = element('time', '', `Until ${date}`);
        expiry.dateTime = until;
        copy.append(expiry);
      }
      slide.append(copy);
    }
    return slide;
  }

  pause.addEventListener('click', () => {
    paused = !paused;
    pause.textContent = paused ? 'Play' : 'Pause';
    pause.setAttribute('aria-label', paused ? 'Play studio highlights' : 'Pause studio highlights');
    schedule();
  });
  viewport.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') {
      hovered = true;
      schedule();
    }
  });
  viewport.addEventListener('pointerleave', () => {
    hovered = false;
    schedule();
  });
  document.addEventListener('visibilitychange', schedule);
  reduced.addEventListener('change', () => {
    pause.hidden = reduced.matches;
    schedule();
  });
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
    controls.hidden = true;
    reel.replaceChildren(...slides.map(makeSlide));
    dots.replaceChildren();
    if (!slides.length) return;
    updateParallax();
    if (slides.length === 1) {
      select(0);
      return;
    }

    carousel = EmblaCarousel(viewport, { align: 'start', loop: true });
    controls.hidden = false;
    pause.hidden = reduced.matches;
    pause.setAttribute('aria-label', paused ? 'Play studio highlights' : 'Pause studio highlights');
    dots.replaceChildren(...slides.map((slide, index) => {
      const button = element('button');
      button.type = 'button';
      button.setAttribute('aria-label', slide.title || slide.photo?.title || `Highlight ${index + 1}`);
      button.addEventListener('click', () => {
        carousel.scrollTo(index, reduced.matches);
        if (carousel.selectedScrollSnap() === index) select(index);
      });
      return button;
    }));
    carousel.on('select', () => select(carousel.selectedScrollSnap()));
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
