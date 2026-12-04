import { compressImage } from './compress-image.js?v=1';
import { renderIcons } from './studio-design.js?v=3';

const endpoint = '/api/satisfaction';

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Please try again.');
  return data;
}

function post(url, body, headers = {}) {
  return request(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function append(parent, tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function photo(card, source) {
  const image = append(card, 'img', '', 'satisfaction-photo');
  image.alt = 'Nails photographed by the client';
  image.loading = 'lazy';
  image.src = source;
  return image;
}

export function setupOwnerReviews(auth) {
  const list = document.getElementById('owner-reviews');
  const status = document.getElementById('owner-review-status');
  const more = document.getElementById('owner-review-more');
  let page = 0;
  let loading = false;
  async function load(reset = true) {
    if (loading) return;
    loading = true;
    more.disabled = true;
    if (reset) { page = 0; list.replaceChildren(); more.hidden = true; }
    status.textContent = 'Loading reviews…';
    try {
      const { reviews, hasMore } = await request(`${endpoint}?owner&page=${page}`, { headers: auth() });
      for (const review of reviews) {
        const card = append(list, 'article', '', 'satisfaction-paper');
        card.dataset.paper = review.paper;
        append(card, 'h3', review.name);
        append(card, 'span', `${review.rating} out of 5 stars`, 'satisfaction-stars');
        append(card, 'p', review.note);
        const caption = append(card, 'div', review.approved ? 'Published' : review.consent ? 'Awaiting approval' : 'Private feedback');
        if (review.hasPhoto) {
          const view = append(card, 'button', 'View photo', 'button secondary');
          view.type = 'button';
          view.addEventListener('click', async () => {
            view.disabled = true;
            try {
              const response = await fetch(`${endpoint}?owner&photo=${review.id}`, { headers: auth() });
              if (!response.ok) throw new Error('The photo could not load.');
              const source = URL.createObjectURL(await response.blob());
              const image = photo(card, source);
              image.loading = 'eager';
              image.onload = image.onerror = () => URL.revokeObjectURL(source);
              view.remove();
            } catch (error) { status.textContent = error.message; view.disabled = false; }
          });
        }
        if (review.consent) {
          const toggle = append(card, 'button', review.approved ? 'Hide review' : 'Publish review', 'button secondary');
          toggle.type = 'button';
          toggle.addEventListener('click', async () => {
            toggle.disabled = true;
            try {
              const result = await post(`${endpoint}?owner`, { id: review.id, approved: !review.approved }, auth());
              review.approved = result.approved;
              caption.textContent = review.approved ? 'Published' : 'Awaiting approval';
              toggle.textContent = review.approved ? 'Hide review' : 'Publish review';
              status.textContent = review.approved ? 'Review published.' : 'Review hidden.';
            } catch (error) { status.textContent = error.message; }
            finally { toggle.disabled = false; }
          });
        }
      }
      more.hidden = !hasMore;
      status.textContent = list.childElementCount ? '' : 'No feedback submitted yet.';
      page++;
    } catch (error) { status.textContent = error.message; }
    finally { loading = false; more.disabled = false; }
  }
  more.addEventListener('click', () => load(false));
  return load;
}

export function createPublishedNotes(list) {
  let page = 0;
  let hasMore = true;
  let pending;
  const shown = new Set();
  function load() {
    if (!hasMore) return Promise.resolve();
    pending ??= request(`${endpoint}?page=${page}`).then(({ reviews, hasMore: morePages }) => {
      for (const review of reviews) {
        if (shown.has(review.id)) continue;
        shown.add(review.id);
        const card = append(list, 'article', '', 'satisfaction-paper');
        card.dataset.paper = review.paper;
        const stars = append(card, 'div', '★'.repeat(review.rating) + '☆'.repeat(5 - review.rating), 'satisfaction-stars');
        stars.setAttribute('role', 'img');
        stars.setAttribute('aria-label', `${review.rating} out of 5 stars`);
        append(card, 'p', review.note);
        if (review.hasPhoto) photo(card, `${endpoint}?photo=${review.id}`);
        const badge = append(card, 'span', '', 'satisfaction-verified');
        const icon = append(badge, 'span', '');
        icon.dataset.icon = 'circle-check';
        badge.append('Verified Client');
        renderIcons(card);
      }
      page++;
      hasMore = morePages;
    }).finally(() => { pending = undefined; });
    return pending;
  }
  return { load, get hasMore() { return hasMore; } };
}

async function setupWall() {
  const list = document.getElementById('published-reviews');
  const status = document.getElementById('wall-status');
  const more = document.getElementById('more-reviews');
  const empty = document.getElementById('love-note-empty');
  const notes = createPublishedNotes(list);
  async function load() {
    more.disabled = true;
    status.textContent = 'Loading notes…';
    try {
      await notes.load();
      more.hidden = !notes.hasMore;
      more.textContent = 'Load more notes';
      empty.hidden = list.childElementCount > 0;
      status.textContent = list.childElementCount ? '' : 'No published notes yet.';
    } catch (error) { status.textContent = error.message; more.hidden = false; more.textContent = 'Try again'; }
    finally { more.disabled = false; }
  }
  more.addEventListener('click', load);
  load();
  const linkStatus = document.getElementById('review-link-status');
  const editor = document.getElementById('write-review-dialog');
  const open = document.getElementById('write-review');
  const form = document.getElementById('write-review-form');
  const preview = document.getElementById('review-preview');
  const previewNote = document.getElementById('review-preview-note');
  const letter = document.getElementById('review-letter');
  const count = document.getElementById('review-count');
  const sent = document.getElementById('review-sent');
  const image = document.getElementById('review-photo-preview');
  const submitStatus = document.getElementById('review-submit-status');
  const submit = form.querySelector('[type="submit"]');
  const photoInput = form.elements.namedItem('photo');
  let token = '';
  let photoUrl = '';
  photoInput.addEventListener('change', () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const file = photoInput.files[0];
    photoUrl = file ? URL.createObjectURL(file) : '';
    image.hidden = !file;
    if (file) image.src = photoUrl;
    else image.removeAttribute('src');
  });
  function updateLetter() {
    const values = form.elements;
    const paper = values.namedItem('paper').value;
    const note = values.namedItem('note').value;
    const signature = values.namedItem('signature').value.trim().replace(/\s+/g, ' ');
    letter.dataset.paper = preview.dataset.paper = paper;
    count.textContent = `${note.length.toLocaleString('en-US')} / 1,200 characters`;
    previewNote.textContent = note.trim()
      ? `${note.trim()}${signature ? `\n\n— ${signature}` : ''}`
      : 'Your handwritten note will appear here.';
  }
  form.addEventListener('input', updateLetter);
  open.addEventListener('click', () => editor.showModal());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submittedToken = token;
    if (!submittedToken) return;
    submit.disabled = true;
    submitStatus.textContent = 'Sending your note…';
    try {
      const values = new FormData(form);
      const file = photoInput.files[0];
      const picture = file ? await compressImage(file, 900) : '';
      const consent = values.has('consent');
      await post(endpoint, { action: 'submit', token: submittedToken, rating: Number(values.get('rating')), paper: values.get('paper'),
        note: values.get('note'), signature: values.get('signature'), consent, photo: picture });
      if (token !== submittedToken) return;
      editor.close();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      open.hidden = true;
      sent.hidden = false;
      history.replaceState(null, '', location.pathname + location.search);
      linkStatus.textContent = consent ? 'Thank you! Jules will review your note before it appears on the wall.' : 'Thank you! Your feedback was sent privately to Jules.';
    } catch (error) { submitStatus.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  async function verifyLink() {
    const incoming = location.hash.slice(1);
    if (token && incoming !== token) {
      form.reset();
      updateLetter();
      preview.parentElement.open = false;
      submitStatus.textContent = '';
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      photoUrl = '';
      image.removeAttribute('src');
      image.hidden = true;
    }
    token = '';
    sent.hidden = true;
    open.hidden = true;
    if (editor.open) editor.close();
    linkStatus.textContent = incoming ? 'Checking your feedback link…' : '';
    if (!incoming) return;
    try {
      const { submitted } = await post(endpoint, { action: 'verify', token: incoming });
      if (location.hash.slice(1) !== incoming) return;
      linkStatus.textContent = submitted ? 'Feedback has already been submitted for this appointment.' : '';
      if (!submitted) {
        token = incoming;
        open.hidden = false;
        editor.showModal();
      }
    } catch (error) {
      if (location.hash.slice(1) === incoming) linkStatus.textContent = error.message;
    }
  }
  window.addEventListener('hashchange', verifyLink);
  verifyLink();
}

if (document.getElementById('published-reviews')) {
  renderIcons();
  setupWall();
}
