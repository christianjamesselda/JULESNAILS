import { compressImage } from './compress-image.js?v=1';

export function setupExtraBooking({ api, auth, today, onManualSaved }) {
  const dialog = document.getElementById('extra-booking-dialog');
  const form = document.getElementById('extra-booking-form');
  const owner = document.getElementById('extra-booking-owner');
  const feeNotice = document.getElementById('urgent-booking-fee');
  const cancellationPolicy = document.getElementById('urgent-cancellation-policy');
  const status = document.getElementById('extra-booking-status');
  const checkLink = document.getElementById('extra-booking-link');
  const close = document.getElementById('extra-booking-close');
  const submit = form.querySelector('[type="submit"]');
  const field = name => form.elements.namedItem(name);
  const photo = field('photo');
  const photoSelection = document.getElementById('extra-booking-photo-selection');
  const showPhotoSelection = () => { photoSelection.textContent = photo.files[0]?.name || 'No photo selected'; };
  let manual = false;

  function open(asOwner) {
    manual = asOwner;
    form.reset();
    showPhotoSelection();
    form.hidden = false;
    checkLink.hidden = true;
    status.textContent = '';
    owner.hidden = owner.disabled = !manual;
    feeNotice.hidden = cancellationPolicy.hidden = manual;
    dialog.setAttribute('aria-describedby', manual ? 'extra-booking-intro' : 'extra-booking-intro urgent-booking-fee urgent-cancellation-policy');
    field('date').min = manual ? '' : today();
    field('date').value = today();
    document.getElementById('extra-booking-title').textContent = manual ? 'Add manual booking' : 'Request an urgent appointment';
    document.getElementById('extra-booking-intro').textContent = manual
      ? 'Record an appointment at any time. Choose Completed for a visit that has already ended.'
      : 'Tell Jules when you need an appointment. She’ll confirm by email if she can fit you in.';
    document.getElementById('extra-booking-name-label').textContent = manual ? 'Client name' : 'Your name';
    document.getElementById('extra-booking-date-label').textContent = manual ? 'Appointment date' : 'Preferred date';
    document.getElementById('extra-booking-time-label').textContent = manual ? 'Start time' : 'Preferred time';
    document.getElementById('extra-booking-notes-label').textContent = manual ? 'Notes (optional)' : 'Reason for request (optional)';
    submit.textContent = manual ? 'Save and email client' : 'Send urgent request';
    dialog.showModal();
  }

  document.getElementById('open-urgent-booking').addEventListener('click', () => open(false));
  document.querySelectorAll('[data-open-manual-booking]').forEach(button => button.addEventListener('click', () => open(true)));
  photo.addEventListener('change', showPhotoSelection);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (close.disabled) event.preventDefault(); });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    close.disabled = submit.disabled = true;
    status.textContent = manual ? 'Saving booking…' : 'Sending request…';
    try {
      const data = new FormData(form);
      const file = data.get('photo');
      const photoData = file?.size ? await compressImage(file) : '';
      const body = {
        kind: manual ? 'manual' : 'urgent',
        name: data.get('name'), email: data.get('email'), date: data.get('date'),
        time: data.get('time'), notes: data.get('notes'),
        photoData, photoName: photoData ? file.name : '',
        ...(manual ? { duration: Number(data.get('duration')), status: data.get('status') } : {}),
      };
      const result = await api('/api/bookings', {
        method: 'POST', headers: manual ? auth() : {}, body: JSON.stringify(body),
      });
      form.hidden = true;
      if (manual) {
        status.textContent = result.emailSent ? 'Booking saved and client emailed.'
          : 'Booking saved. Email delivery could not be verified.';
        onManualSaved(result);
      } else {
        status.textContent = result.notificationSent ? 'Request sent. Jules will review your preferred time.'
          : 'Request saved. The email alert could not be verified. Please contact Jules if it’s time-sensitive.';
        checkLink.href = `booking-status.html#${encodeURIComponent(result.id)}`;
        checkLink.hidden = false;
      }
      close.disabled = false;
      close.focus();
    } catch (error) { status.textContent = error.message; }
    finally { close.disabled = submit.disabled = false; }
  });
}
