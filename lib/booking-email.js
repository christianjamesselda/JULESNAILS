import { appointmentMinutes, formatDuration, formatTime } from './time.js';
import { bookingLink } from './booking-link.js';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
});
const studioLocation = 'Macky Store, Republic Avenue, Quezon City';
const mapLink = 'https://www.google.com/maps/search/?api=1&query=Macky%20Store%2C%20Republic%20Avenue%2C%20Quezon%20City';

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

const chatLink = ['Message Jules', 'https://julesnails.shop/#chat'];

function visitTime(date, time) {
  return `${dateFormat.format(new Date(`${date}T12:00:00+08:00`))} at ${formatTime(time)}`;
}

// Keep the plain-text and HTML versions in sync.
function appointmentMessage(name, notice, details, links, notes = []) {
  const greeting = `Hi ${name},`;
  const text = [
    greeting, notice, details.join('\n'), ...notes,
    links.map(([label, url]) => `${label}: ${url}`).join('\n'),
    'Jules Nail Studio',
  ].join('\n\n');
  const html = `<div style="max-width:520px;margin:auto;color:#492236;font:16px/1.5 Arial,sans-serif">
    <p style="font:22px Georgia,serif;color:#551a32">Jules Nail Studio</p>
    <p>${escapeHTML(greeting)}</p>
    <p>${escapeHTML(notice)}</p>
    <p style="background:#fff3f6;padding:12px;border-radius:10px">${details.map(escapeHTML).join('<br>')}</p>
    ${notes.map(note => `<p>${escapeHTML(note)}</p>`).join('')}
    <p>${links.map(([label, url], index) => `<a href="${escapeHTML(url)}" style="${index ? 'color:#762444;display:inline-block;padding:8px 10px 8px 0' : 'display:inline-block;background:#651f3d;color:#fff;padding:11px 18px;border-radius:22px;text-decoration:none'}">${escapeHTML(label)}</a>${index ? '' : '<br>'}`).join(' ')}</p>
  </div>`;
  return { text, html };
}

export function cancellationEmail({ name, date, time }) {
  return appointmentMessage(name, 'Your appointment has been cancelled.', [visitTime(date, time)], [
    ['Book again', 'https://julesnails.shop/#booking'], chatLink,
  ]);
}

export function completionEmail({ name, date, time, token }) {
  return appointmentMessage(name, 'Thank you for visiting. How was your appointment?', [visitTime(date, time)], [
    ['Leave a review', `https://julesnails.shop/satisfaction.html#${encodeURIComponent(token)}`], chatLink,
  ]);
}

export function bookingEmail({ name, date, time, id, duration = appointmentMinutes, kind }, confirmed, reminder = false, rescheduled = false) {
  const notice = rescheduled === 'photo' ? 'Jules approved your new photo. Your time is unchanged.'
    : rescheduled ? 'Your appointment time has changed.'
    : reminder ? 'Your appointment is coming up.'
    : confirmed ? 'Your appointment is confirmed.'
    : kind === 'urgent' ? 'Your urgent request is pending. We will email you when confirmed.'
    : 'Your request is pending. We will email you when confirmed.';
  const details = [
    visitTime(date, time) + ' (Manila)',
    'About ' + formatDuration(duration),
    studioLocation,
  ];
  const notes = [];
  if (rescheduled && !confirmed) notes.push('Your booking is still pending confirmation.');
  if (kind === 'urgent') notes.push('An urgent fee applies. Ask Jules for the total.');
  if (!reminder && rescheduled !== 'photo') notes.push('Send design changes before your visit.');
  if (id) notes.push(reminder ? 'To cancel, contact Jules directly.' : 'Cancel online at least 48 hours ahead. For later cancellations, message Jules.');
  const links = [['View map', mapLink]];
  if (id) {
    const url = bookingLink(id);
    links.unshift(['Manage booking', url], ['Message Jules', url + '/chat']);
    if (!reminder && !rescheduled) links.push(['Download the app', 'https://julesnails.shop/install']);
  }
  return appointmentMessage(name, notice, details, links, notes);
}
