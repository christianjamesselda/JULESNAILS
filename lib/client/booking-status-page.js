import { showStatus } from './visit.js';
import { formatTime } from '../time.js?v=3-hour-visits';
import { compressImage } from './compress-image.js?v=1';
import { setupDatePicker } from './date-picker.js?v=petal';
import { renderIcons } from './studio-design.js?v=3';
import { cancellationReasons, cancellationReasonLimit } from '../booking-cancellation.js';

const state = document.getElementById('booking-state');
const [id, mode] = location.hash.slice(1).split('/');
const change = document.getElementById('booking-change');
const note = document.getElementById('booking-change-note');
const form = document.getElementById('booking-change-form');
const dateInput = form.elements.date;
const times = document.getElementById('change-times');
const clearTime = document.getElementById('clear-change-time');
const photoInput = form.elements.photo;
const submit = form.querySelector('[type="submit"]');
const slotStatus = document.getElementById('change-slots');
const resultStatus = document.getElementById('change-result');
const preview = document.getElementById('change-preview');
const cancel = document.getElementById('booking-cancel');
const cancellationPolicy = document.getElementById('booking-cancellation-policy');
const cancelForm = document.getElementById('booking-cancel-form');
const reasons = document.getElementById('cancel-reasons');
const otherField = document.getElementById('cancel-other-field');
const details = cancelForm.elements.details;
const keep = document.getElementById('keep-booking');
const confirmCancel = cancelForm.querySelector('[type="submit"]');
const cancelResult = document.getElementById('cancel-result');
let previewUrl;
let availabilityRequest = 0;
let availabilityPending = false;
let datePicker;
let selectedTime = '';

async function api(fields = {}) {
  const response = await fetch('/api/booking-status', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...fields }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The booking service is temporarily unavailable.');
  return result;
}

for (const [value, text] of cancellationReasons) {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  Object.assign(radio, { type: 'radio', name: 'reason', value, required: true });
  const caption = document.createElement('span');
  caption.textContent = text;
  label.append(radio, caption);
  reasons.append(label);
}

details.maxLength = cancellationReasonLimit;
details.addEventListener('input', () => details.setCustomValidity(''));
reasons.addEventListener('change', () => {
  const other = cancelForm.elements.reason.value === 'other';
  otherField.hidden = details.disabled = !other;
  details.required = other;
  details.setCustomValidity('');
  cancelResult.textContent = '';
});

function closeChange() {
  form.hidden = true;
  change.setAttribute('aria-expanded', 'false');
}

function closeCancel() {
  cancelForm.hidden = true;
  cancel.setAttribute('aria-expanded', 'false');
}

function openCancel() {
  closeChange();
  cancel.setAttribute('aria-expanded', 'true');
  cancelForm.hidden = false;
  document.getElementById('cancel-form-title').focus();
}

function showCancellation(receiptSent) {
  showStatus('cancelled');
  closeChange();
  closeCancel();
  change.hidden = note.hidden = cancel.hidden = cancellationPolicy.hidden = true;
  state.textContent = 'Your booking is cancelled.';
  if (receiptSent === true) state.textContent += ' A cancellation confirmation was sent to your email.';
  if (receiptSent === false) state.textContent += ' The confirmation email could not be verified.';
}

cancel.addEventListener('click', () => {
  if (cancelForm.hidden) openCancel();
  else closeCancel();
});

keep.addEventListener('click', () => {
  closeCancel();
  cancel.focus();
});

cancelForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (confirmCancel.disabled) return;
  const reason = cancelForm.elements.reason.value;
  const explanation = reason === 'other' ? details.value.trim() : '';
  if (reason === 'other' && !explanation) {
    details.setCustomValidity('Enter a reason for cancelling.');
    details.reportValidity();
    return;
  }
  const dialog = document.getElementById('cancel-confirm');
  dialog.returnValue = 'keep';
  const confirmed = new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'cancel'), {once:true}));
  dialog.showModal();
  if (!await confirmed) return;
  confirmCancel.disabled = keep.disabled = reasons.disabled = details.disabled = change.disabled = cancel.disabled = true;
  cancelResult.textContent = 'Cancelling your booking…';
  try {
    const { receiptSent } = await api({ action: 'cancel', reason, details: explanation });
    showCancellation(receiptSent);
    state.tabIndex = -1;
    state.focus();
  } catch (error) {
    cancelResult.textContent = error.message;
  } finally {
    confirmCancel.disabled = keep.disabled = reasons.disabled = change.disabled = cancel.disabled = false;
    details.disabled = reason !== 'other';
  }
});

function openChange() {
  closeCancel();
  change.setAttribute('aria-expanded', 'true');
  form.hidden = false;
  if (!datePicker) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    datePicker = setupDatePicker({
      api: path => api({ action: 'dates', month: new URL(path, location.origin).searchParams.get('month') }),
      input: dateInput, today, onSelect: loadTimes,
    });
    renderIcons(form);
  }
  document.getElementById('change-form-title').focus();
}

change.addEventListener('click', () => {
  if (form.hidden) openChange();
  else closeChange();
});

function showTimesPlaceholder(message) {
  const placeholder = document.createElement('span');
  placeholder.className = 'slot-placeholder';
  placeholder.textContent = message;
  times.replaceChildren(placeholder);
}

clearTime.addEventListener('click', () => {
  datePicker.clear();
  loadTimes();
  document.getElementById('booking-month').focus();
});

async function loadTimes() {
  const version = ++availabilityRequest;
  selectedTime = '';
  availabilityPending = Boolean(dateInput.value);
  clearTime.hidden = !availabilityPending;
  if (!availabilityPending) {
    times.replaceChildren();
    slotStatus.textContent = 'Choose a new time only if you want to move your appointment.';
    return;
  }
  showTimesPlaceholder('Loading available times…');
  slotStatus.textContent = 'Checking available times…';
  try {
    const { slots } = await api({ action: 'slots', date: dateInput.value });
    if (version !== availabilityRequest) return;
    if (slots.length) {
      times.replaceChildren(...slots.map(time => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'time-option';
        button.textContent = formatTime(time);
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => {
          selectedTime = time;
          for (const option of times.children) option.setAttribute('aria-pressed', String(option === button));
          slotStatus.textContent = `${formatTime(time)} selected. Jules will review your request.`;
        });
        return button;
      }));
    } else {
      showTimesPlaceholder('No open times on this date');
      datePicker.markUnavailable(dateInput.value);
    }
    slotStatus.textContent = slots.length ? '' : 'No times are available on this date. Choose another date or clear it to change only the photo.';
  } catch (error) {
    if (version === availabilityRequest) {
      showTimesPlaceholder('Could not load available times');
      slotStatus.textContent = error.message;
    }
  } finally {
    if (version === availabilityRequest) availabilityPending = false;
  }
}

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
  const time = selectedTime;
  const [file] = photoInput.files;
  if (availabilityPending || (date && !time) || (!date && !file)) {
    resultStatus.textContent = 'Choose a new date and time, a replacement photo, or both.';
    return;
  }
  submit.disabled = true;
  cancel.disabled = true;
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
    note.textContent = 'Change request sent. Your current appointment details still apply while Jules reviews it.';
    note.hidden = false;
    note.tabIndex = -1;
    note.focus();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  } catch (error) {
    resultStatus.textContent = error.message;
  } finally {
    submit.disabled = false;
    cancel.disabled = false;
  }
});

async function loadBooking() {
  if (!id) {
    state.textContent = 'Open the private link from your booking email to see your status.';
    return;
  }
  try {
    const booking = await api();
    showStatus(booking.status);
    const date = new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' })
      .format(new Date(`${booking.date}T12:00:00Z`));
    const time = formatTime(booking.time);
    const closed = booking.status === 'cancelled';
    state.textContent = closed ? 'Declined or cancelled. This appointment will not go ahead.'
      : booking.status === 'completed' ? 'Completed. Thank you for visiting Jules Nail Studio!'
      : booking.status === 'confirmed' ? 'Confirmed. Jules is expecting you.'
        : booking.kind === 'urgent' ? 'Urgent request received. Jules will email you if she can confirm your preferred time.'
        : 'Pending review. Jules will email you if she confirms your request.';
    document.getElementById('booking-date').textContent = date;
    document.getElementById('booking-time').textContent = time;
    document.getElementById('booking-details').hidden = false;
    if (booking.cancelledByCustomer) showCancellation();
    if (booking.cancellationDeadline) {
      const deadline = new Intl.DateTimeFormat('en-PH', {
        dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila',
      }).format(new Date(booking.cancellationDeadline));
      cancellationPolicy.textContent = booking.canCancel
        ? `Cancel online by ${deadline} (Manila time), 48 hours before your appointment.`
        : 'The 48-hour online cancellation deadline has passed. Email Jules for help.';
      cancellationPolicy.hidden = false;
      cancel.hidden = !booking.canCancel;
      if (booking.canCancel && mode === 'cancel') openCancel();
    }
    if (booking.canChange) {
      const currentPhoto = document.getElementById('change-current-photo');
      if (booking.photoData) {
        currentPhoto.src = booking.photoData;
        currentPhoto.hidden = false;
      } else {
        document.getElementById('change-photo-label').textContent = 'No reference photo was uploaded for this booking.';
      }
      change.hidden = Boolean(booking.pendingChange);
      note.hidden = !booking.pendingChange;
      if (booking.pendingChange) note.textContent = 'Your change request is awaiting Jules’ review. Your current appointment details still apply.';
      if (!change.hidden && mode === 'change') openChange();
    }
  } catch (error) {
    state.textContent = error instanceof SyntaxError ? 'Booking status could not load. Refresh this page or email Jules for help.' : error.message;
  }
}

renderIcons();
loadBooking();
window.addEventListener('hashchange', () => location.reload());
