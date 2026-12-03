import { formatTime } from './time.js?v=3-hour-visits';
import { compressImage } from './compress-image.js?v=1';

const state = document.getElementById('booking-state');
const [id, mode] = location.hash.slice(1).split('/');
const change = document.getElementById('booking-change');
const note = document.getElementById('booking-change-note');
const form = document.getElementById('booking-change-form');
const dateInput = form.elements.date;
const timeInput = form.elements.time;
const photoInput = form.elements.photo;
const submit = form.querySelector('button');
const slotStatus = document.getElementById('change-slots');
const resultStatus = document.getElementById('change-result');
const preview = document.getElementById('change-preview');
let previewUrl;
let availabilityRequest = 0;
let availabilityPending = false;

async function api(fields = {}) {
  const response = await fetch('/api/booking-status', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...fields }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The booking service is temporarily unavailable.');
  return result;
}

function openChange() {
  change.setAttribute('aria-expanded', 'true');
  form.hidden = false;
  document.getElementById('change-form-title').focus();
}

change.addEventListener('click', () => {
  if (form.hidden) openChange();
  else {
    form.hidden = true;
    change.setAttribute('aria-expanded', 'false');
  }
});

dateInput.addEventListener('change', async () => {
  const version = ++availabilityRequest;
  timeInput.disabled = true;
  timeInput.required = Boolean(dateInput.value);
  timeInput.replaceChildren(new Option(dateInput.value ? 'Choose a time' : 'Choose a date first', ''));
  slotStatus.textContent = '';
  availabilityPending = Boolean(dateInput.value);
  if (!availabilityPending) return;
  slotStatus.textContent = 'Checking available times…';
  try {
    const { slots } = await api({ action: 'slots', date: dateInput.value });
    if (version !== availabilityRequest) return;
    timeInput.append(...slots.map(time => new Option(formatTime(time), time)));
    timeInput.disabled = !slots.length;
    slotStatus.textContent = slots.length ? '' : 'No times are available on this date. Choose another date or clear it to change only the photo.';
  } catch (error) {
    if (version === availabilityRequest) slotStatus.textContent = error.message;
  } finally {
    if (version === availabilityRequest) availabilityPending = false;
  }
});

photoInput.addEventListener('change', () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  preview.hidden = true;
  const [file] = photoInput.files;
  resultStatus.textContent = '';
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    photoInput.value = '';
    resultStatus.textContent = 'Choose a JPG, PNG, or WebP photo under 8 MB.';
    return;
  }
  previewUrl = URL.createObjectURL(file);
  preview.src = previewUrl;
  preview.hidden = false;
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const date = dateInput.value;
  const time = timeInput.value;
  const [file] = photoInput.files;
  if (availabilityPending || (date && !time) || (!date && !file)) {
    resultStatus.textContent = 'Choose a new date and time, a replacement photo, or both.';
    return;
  }
  submit.disabled = true;
  resultStatus.textContent = 'Sending your request…';
  try {
    let photoData = '';
    if (file) {
      try { photoData = await compressImage(file); }
      catch { throw new Error('This image could not be opened. Choose another photo.'); }
    }
    await api({ action: 'request', date, time, photoData, photoName: file?.name || '' });
    form.hidden = true;
    change.hidden = true;
    change.setAttribute('aria-expanded', 'false');
    note.textContent = 'Change request sent. Your current appointment details still apply while Julia reviews it.';
    note.hidden = false;
    note.tabIndex = -1;
    note.focus();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  } catch (error) {
    resultStatus.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

async function loadBooking() {
  if (!id) {
    state.textContent = 'Open the private link from your booking email to see your status.';
    return;
  }
  try {
    const booking = await api();
    const date = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' })
      .format(new Date(`${booking.date}T12:00:00Z`));
    const time = formatTime(booking.time);
    const closed = booking.status === 'cancelled';
    state.textContent = closed ? 'Declined or cancelled. This appointment will not go ahead.'
      : booking.status === 'confirmed' ? 'Confirmed. Julia is expecting you.'
        : 'Pending review. Julia will email you if she confirms your request.';
    document.getElementById('booking-date').textContent = date;
    document.getElementById('booking-time').textContent = time;
    document.getElementById('booking-details').hidden = false;
    if (booking.canChange) {
      dateInput.min = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const currentPhoto = document.getElementById('change-current-photo');
      if (booking.photoData) {
        currentPhoto.src = booking.photoData;
        currentPhoto.hidden = false;
      } else {
        document.getElementById('change-photo-label').textContent = 'No reference photo was uploaded for this booking.';
      }
      change.hidden = Boolean(booking.pendingChange);
      note.hidden = !booking.pendingChange;
      if (booking.pendingChange) note.textContent = 'Your change request is awaiting Julia’s review. Your current appointment details still apply.';
      if (!change.hidden && mode === 'change') openChange();
    }
  } catch (error) {
    state.textContent = error instanceof SyntaxError ? 'Booking status could not load. Refresh this page or email Julia for help.' : error.message;
  }
}

loadBooking();
window.addEventListener('hashchange', () => location.reload());
