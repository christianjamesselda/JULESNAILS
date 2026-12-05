import { compressImage } from './compress-image.js?v=1';
import { renderIcons } from './studio-design.js?v=3';

const endpoint = '/api/satisfaction';

async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Please try again.'), { status: response.status });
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

function reviewPhotoUrl(review, owner = false) {
  const source = ['invitation', 'shared'].includes(review.source) ? `&source=${review.source}` : '';
  return `${endpoint}?${owner ? 'owner&' : ''}photo=${review.id}${source}`;
}

function feedbackLink(token) {
  const url = new URL('/satisfaction.html', location.origin);
  url.hash = token;
  return url.href;
}

function selectLink(input) {
  input.focus();
  input.select();
}

function setupLinkCopy(button, input, status) {
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'Link copied.';
    } catch {
      requestAnimationFrame(() => {
        selectLink(input);
        status.textContent = 'Copy the selected link.';
      });
    }
  });
}

function setupLinkConfirmation() {
  const dialog = document.getElementById('review-replace-dialog');
  let replace;
  dialog.addEventListener('close', () => {
    const confirmed = dialog.returnValue === 'replace';
    dialog.returnValue = '';
    if (confirmed) replace?.();
    replace = undefined;
  });
  return action => {
    replace = action;
    dialog.showModal();
  };
}

function setupSharedLoveNoteLink(auth, confirmReplacement) {
  const create = document.getElementById('review-shared-create');
  const copy = document.getElementById('review-shared-copy');
  const replace = document.getElementById('review-shared-replace');
  const input = document.getElementById('review-shared-url');
  const result = document.getElementById('review-shared-result');
  const status = document.getElementById('review-shared-status');
  let token = null;
  let loading = false;

  async function update(action) {
    if (loading) return;
    loading = create.disabled = copy.disabled = replace.disabled = true;
    const replacing = action === 'replace-shared-link';
    status.textContent = replacing ? 'Replacing link…' : action ? 'Creating link…' : 'Loading shared link…';
    let reload = false;
    try {
      const data = action
        ? await post(`${endpoint}?owner`, { action, token }, auth())
        : await request(`${endpoint}?owner&shared-link`, { headers: auth() });
      token = data.token;
      input.value = token ? feedbackLink(token) : '';
      result.hidden = !token;
      create.hidden = Boolean(token);
      status.textContent = replacing ? 'New shared link ready. The previous link is inactive.' : action ? 'Shared link ready to copy.' : '';
      if (action && !replacing) {
        copy.disabled = false;
        copy.focus();
      }
    } catch (error) {
      status.textContent = error.message;
      reload = error.status === 409;
      if (reload) {
        token = null;
        input.value = '';
        result.hidden = true;
        create.hidden = false;
      }
    } finally {
      loading = create.disabled = copy.disabled = replace.disabled = false;
    }
    if (reload) {
      await update();
      if (token) status.textContent = 'This link was updated elsewhere. Copy the current link above.';
    }
  }
  create.addEventListener('click', () => update('create-shared-link'));
  setupLinkCopy(copy, input, status);
  replace.addEventListener('click', () => confirmReplacement(() => update('replace-shared-link')));
  return update;
}

function setupReviewInvitations(auth, reloadReviews, confirmReplacement) {
  const form = document.getElementById('review-invite-form');
  const name = form.elements.namedItem('name');
  const submit = form.querySelector('[type="submit"]');
  const result = document.getElementById('review-invite-result');
  const input = document.getElementById('review-invite-url');
  const status = document.getElementById('review-invite-status');
  const copy = document.getElementById('review-invite-copy');
  const replace = document.getElementById('review-invite-replace');
  let shownInvite;

  function showLink(token, name) {
    shownInvite = { token, name };
    input.value = feedbackLink(token);
    result.hidden = false;
    status.textContent = `Invite link ready for ${name}.`;
  }

  name.addEventListener('input', () => name.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const recipient = name.value.trim();
    if (!recipient) {
      name.setCustomValidity('Enter the client’s name.');
      name.reportValidity();
      return;
    }
    submit.disabled = true;
    result.hidden = true;
    status.textContent = 'Creating invite link…';
    try {
      const { token } = await post(`${endpoint}?owner`, { action: 'create-invite', name: recipient }, auth());
      form.reset();
      showLink(token, recipient);
      reloadReviews();
    } catch (error) { status.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  setupLinkCopy(copy, input, status);
  replace.addEventListener('click', () => confirmReplacement(async () => {
    const invite = shownInvite;
    submit.disabled = copy.disabled = replace.disabled = true;
    status.textContent = 'Replacing link…';
    try {
      const { token } = await post(`${endpoint}?owner`, { action: 'replace-invite', token: invite.token }, auth());
      showLink(token, invite.name);
      status.textContent = `New link ready for ${invite.name}. The previous link is inactive.`;
      reloadReviews();
    } catch (error) {
      status.textContent = error.message;
      if (error.status === 409) {
        result.hidden = true;
        reloadReviews();
      }
    } finally { submit.disabled = copy.disabled = replace.disabled = false; }
  }));
  return review => {
    showLink(review.token, review.name);
    requestAnimationFrame(() => selectLink(input));
  };
}

export function setupOwnerReviews(auth) {
  const list = document.getElementById('owner-reviews');
  const status = document.getElementById('owner-review-status');
  const more = document.getElementById('owner-review-more');
  let page = 0;
  let loading;
  const confirmReplacement = setupLinkConfirmation();
  const loadSharedLink = setupSharedLoveNoteLink(auth, confirmReplacement);
  const showInvite = setupReviewInvitations(auth, load, confirmReplacement);
  async function load(reset = true) {
    if (loading) {
      if (reset) await loading.catch(() => {});
      if (loading || !reset) return;
    }
    more.disabled = true;
    const requestedPage = reset ? 0 : page;
    status.textContent = 'Loading reviews…';
    try {
      loading = request(`${endpoint}?owner&page=${requestedPage}`, { headers: auth() });
      const { reviews, hasMore } = await loading;
      if (reset) list.replaceChildren();
      for (const review of reviews) {
        const card = append(list, 'article', '', 'satisfaction-paper');
        card.dataset.paper = review.paper || 'blush';
        append(card, 'h3', review.name);
        if (review.token) {
          card.classList.add('review-invite-pending');
          append(card, 'span', 'Waiting for a note', 'muted');
          const link = append(card, 'button', 'Show invite link', 'button secondary');
          link.type = 'button';
          link.addEventListener('click', () => showInvite(review));
          continue;
        }
        if (review.source === 'invitation') append(card, 'div', 'Submitted by invitation', 'muted');
        append(card, 'span', `${review.rating} out of 5 stars`, 'satisfaction-stars');
        append(card, 'p', review.note);
        const caption = append(card, 'div', review.approved ? 'Published' : review.consent ? 'Awaiting approval' : 'Private feedback');
        if (review.hasPhoto) {
          const view = append(card, 'button', 'View photo', 'button secondary');
          view.type = 'button';
          view.addEventListener('click', async () => {
            view.disabled = true;
            try {
              const response = await fetch(reviewPhotoUrl(review, true), { headers: auth() });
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
              const result = await post(`${endpoint}?owner`, { id: review.id, source: review.source, approved: !review.approved }, auth());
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
      page = requestedPage + 1;
    } catch (error) { status.textContent = error.message; }
    finally { loading = undefined; more.disabled = false; }
  }
  more.addEventListener('click', () => load(false));
  return () => { loadSharedLink(); return load(); };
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
        if (review.hasPhoto) photo(card, reviewPhotoUrl(review));
        const badge = append(card, 'span', '', 'satisfaction-verified');
        if (review.source === 'shared') {
          badge.append('Client Note');
        } else {
          const icon = append(badge, 'span', '');
          icon.dataset.icon = 'circle-check';
          badge.append(review.source === 'invitation' ? 'Studio Client' : 'Verified Client');
        }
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
  let shared = false;
  let submissionId;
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
    if (!submittedToken || submit.disabled) return;
    submit.disabled = true;
    submitStatus.textContent = 'Sending your note…';
    try {
      if (shared) submissionId ??= crypto.randomUUID();
      const values = new FormData(form);
      const file = photoInput.files[0];
      const picture = file ? await compressImage(file, 900) : '';
      const consent = values.has('consent');
      if (token !== submittedToken) return;
      await post(endpoint, { action: 'submit', token: submittedToken, rating: Number(values.get('rating')), paper: values.get('paper'),
        note: values.get('note'), signature: values.get('signature'), consent, photo: picture, submissionId });
      if (token !== submittedToken) return;
      editor.close();
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      open.hidden = true;
      sent.hidden = false;
      history.replaceState(null, '', location.pathname + location.search);
      linkStatus.textContent = consent ? 'Thank you! Jules will review your note before it appears on the wall.' : 'Thank you! Your feedback was sent privately to Jules.';
      sent.focus();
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
    shared = false;
    submissionId = undefined;
    sent.hidden = true;
    open.hidden = true;
    if (editor.open) editor.close();
    linkStatus.textContent = incoming ? 'Checking your feedback link…' : '';
    if (!incoming) return;
    try {
      const verification = await post(endpoint, { action: 'verify', token: incoming });
      if (location.hash.slice(1) !== incoming) return;
      linkStatus.textContent = verification.submitted ? 'This link has already been used to send a Love Note.' : '';
      if (!verification.submitted) {
        token = incoming;
        shared = verification.shared === true;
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
