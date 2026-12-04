import { appointmentMinutes, formatTime } from './time.js';
import { bookingLink } from './booking-link.js';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
});
const designReminder = 'Should you wish to make any changes to your preferred nail design, kindly inform us before your appointment and provide updated reference photos so we have enough time to prepare.';
const closing = 'We look forward to welcoming you to Jules Nail Studio!';
const studioLocation = 'Macky Store, Republic Avenue, Quezon City';
const mapLink = 'https://www.google.com/maps/search/?api=1&query=Macky%20Store%2C%20Republic%20Avenue%2C%20Quezon%20City';

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

export function cancellationEmail({ name, date, time }) {
  const greeting = `Hi ${name},`;
  const appointment = `${dateFormat.format(new Date(`${date}T12:00:00+08:00`))} at ${formatTime(time)}`;
  const notice = `Your Jules Nail Studio booking for ${appointment} has been cancelled.`;
  const rebook = 'If you’d like another appointment, you’re welcome to make a new booking.';
  const url = 'https://julesnails.shop/#booking';
  return {
    text: [greeting, notice, rebook, `Book a new appointment: ${url}`, 'Best regards,\nJules\nJules Nail Studio'].join('\n\n'),
    html: [
      `<p>${escapeHTML(greeting)}</p>`,
      `<p>${escapeHTML(notice)}</p>`,
      `<p>${rebook} <a href="${url}">Book a new appointment</a></p>`,
      '<p>Best regards,<br>Jules<br><strong>Jules Nail Studio</strong></p>',
    ].join('\n'),
  };
}

export function bookingEmail({ name, date, time, id }, confirmed, reminder = false, rescheduled = false) {
  const greeting = `Hi ${name},`;
  const intro = rescheduled === 'photo' ? 'Jules approved your updated reference photo. Your appointment date and time stay the same.'
    : rescheduled ? 'Your Jules Nail Studio booking time has changed. Here are the updated details.'
    : reminder ? 'A friendly reminder about your upcoming appointment at Jules Nail Studio.' : confirmed
    ? 'Thank you for choosing Jules Nail Studio! Your appointment is confirmed. Here are your appointment details.'
    : 'Thank you for choosing Jules Nail Studio! We have received your appointment request with the following details:';
  const review = 'Your appointment request is currently under review. You will receive a separate email once your booking has been confirmed.';
  const statusUrl = id ? bookingLink(id) : '';
  const details = [
    ['Date', dateFormat.format(new Date(`${date}T12:00:00+08:00`))],
    ['Time', formatTime(time)],
    ['Estimated Duration', `${appointmentMinutes / 60} hours`],
    ['Location', studioLocation],
  ];
  const text = [
    greeting,
    intro,
    ['Appointment Details', ...details.map(([label, value]) => `- ${label}: ${value}`)].join('\n'),
    `View on Google Maps: ${mapLink}`,
    ...(statusUrl ? [`Check my booking or request a change: ${statusUrl}`] : []),
    ...(confirmed ? [] : [review]),
    designReminder,
    closing,
    'Best regards,\nJules\nJules Nail Studio',
  ].join('\n\n');
  const html = [
    `<p>${escapeHTML(greeting)}</p>`,
    `<p>${escapeHTML(intro)}</p>`,
    '<h1 style="font-size: 1.1em">Appointment Details</h1>',
    `<ul>${details.map(([label, value]) => `<li><strong>${label}:</strong> ${escapeHTML(value)}</li>`).join('')}</ul>`,
    `<p><a href="${escapeHTML(mapLink)}">View on Google Maps</a></p>`,
    statusUrl ? `<p><a href="${escapeHTML(statusUrl)}">Check my booking or request a change</a></p>` : '',
    confirmed ? '' : `<p>${review}</p>`,
    `<p>${designReminder}</p>`,
    `<p>${closing}</p>`,
    '<p>Best regards,<br>Jules<br><strong>Jules Nail Studio</strong></p>',
  ].join('\n');
  return { text, html };
}
