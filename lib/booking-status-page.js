import { formatTime } from './time.js?v=3-hour-visits';

const state = document.getElementById('booking-state');
const id = location.hash.slice(1);

async function loadBooking() {
  if (!id) {
    state.textContent = 'Open the private link from your booking email to see your status.';
    return;
  }
  try {
    const response = await fetch('/api/booking-status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
    });
    const booking = await response.json();
    if (!response.ok) {
      state.textContent = booking.error;
      return;
    }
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
    if (!closed) {
      const change = document.getElementById('booking-change');
      change.href = 'mailto:diegajuliamay@gmail.com?subject=' + encodeURIComponent('Jules Nail Studio booking change') +
        '&body=' + encodeURIComponent(`Hi Julia,\n\nI'd like to request a change to my appointment on ${date} at ${time}.\n\nName:\nRequested change:\n\nThank you!`);
      change.hidden = false;
      document.getElementById('booking-change-note').hidden = false;
    }
  } catch {
    state.textContent = 'Booking status could not load. Refresh this page or email Julia for help.';
  }
}

loadBooking();
window.addEventListener('hashchange', () => location.reload());
