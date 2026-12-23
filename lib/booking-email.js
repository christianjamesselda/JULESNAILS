import { appointmentMinutes, formatDuration, formatTime } from './time.js';
import { bookingLink } from './booking-link.js';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila',
});
const designReminder = 'Should you wish to make any changes to your preferred nail design, kindly inform us before your appointment and provide updated reference photos so we have enough time to prepare.';
const closing = 'We look forward to welcoming you to Jules Nail Studio!';
const studioLocation = 'Macky Store, Republic Avenue, Quezon City';
const mapLink = 'https://www.google.com/maps/search/?api=1&query=Macky%20Store%2C%20Republic%20Avenue%2C%20Quezon%20City';
const urgentFeeNotice = 'Urgent appointments have an additional fee. Contact Jules for the total.';
const cancellationPolicy = 'Please cancel online at least 2 days (48 hours) before your appointment. For later cancellations, email Jules for help.';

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
    text: [greeting, notice, rebook, `Book a new appointment: ${url}`, "Message Jules: https://julesnails.shop/#chat", 'Best regards,\nJules\nJules Nail Studio'].join('\n\n'),
    html: [
      `<p>${escapeHTML(greeting)}</p>`,
      `<p>${escapeHTML(notice)}</p>`,
      `<p><a href="https://julesnails.shop/#chat">Message Jules</a></p><p>${rebook} <a href="${url}">Book a new appointment</a></p>`,
      '<p>Best regards,<br>Jules<br><strong>Jules Nail Studio</strong></p>',
    ].join('\n'),
  };
}

export function completionEmail({ name, date, time, token }) {
  const greeting = `Hi ${name},`;
  const when = `${dateFormat.format(new Date(`${date}T12:00:00+08:00`))} at ${formatTime(time)}`;
  const url = `https://julesnails.shop/satisfaction.html#${encodeURIComponent(token)}`;
  const message = [
    'Your nail appointment at Jules Nail Studio is now complete!',
    'Thank you for trusting me with your nails. I hope you enjoyed your experience and love your new set.',
    'I’d love to hear your thoughts! Share your experience, rate my work, and leave a little handwritten note on our Love Notes Wall.',
  ];
  const closing = 'Your feedback means so much to me and helps me improve with every appointment. Looking forward to creating your next beautiful set!';
  return {
    text: [greeting, ...message, `Completed appointment: ${when}`, `Share Your Experience: ${url}`, "Message Jules: https://julesnails.shop/#chat", closing, 'With love,\nJules\nJules Nail Studio'].join('\n\n'),
    html: `<div style="background:#fff5f8;padding:20px;color:#492236;font:16px/1.6 Arial,sans-serif">
      <div style="max-width:560px;margin:auto;background:#fff;border:1px solid #ead6de;border-radius:12px;padding:24px">
        <p style="font:24px Georgia,serif">Jules Nail Studio</p>
        <div aria-hidden="true" style="font-size:28px;color:#a33468">✉</div>
        <h1 style="font:28px Georgia,serif;margin:8px 0">Appointment completed</h1>
        <p style="background:#fff1f6;padding:12px">${escapeHTML(when)}</p>
        <p>${escapeHTML(greeting)}</p>
        ${message.map(line => `<p>${line}</p>`).join('')}
        <p><a href="${escapeHTML(url)}" style="display:inline-block;background:#a33468;color:#fff;padding:12px 20px;border-radius:24px;text-decoration:none;font-weight:bold">Share Your Experience ♡</a></p>
        <p><a href="https://julesnails.shop/#chat">Message Jules</a></p><p>${closing}</p><p>With love,<br>Jules<br><strong>Jules Nail Studio</strong></p>
      </div>
    </div>`,
  };
}

export function bookingEmail({ name, date, time, id, duration = appointmentMinutes, kind }, confirmed, reminder = false, rescheduled = false) {
  const greeting = `Hi ${name},`;
  const intro = rescheduled === 'photo' ? 'Jules approved your updated reference photo. Your appointment date and time stay the same.'
    : rescheduled ? 'Your Jules Nail Studio booking time has changed. Here are the updated details.'
    : reminder ? 'A friendly reminder about your upcoming appointment at Jules Nail Studio.' : confirmed
    ? 'Thank you for choosing Jules Nail Studio! Your appointment is confirmed. Here are your appointment details.'
    : kind === 'urgent' ? 'Thank you for contacting Jules Nail Studio. We received your urgent appointment request for the preferred time below.'
    : 'Thank you for choosing Jules Nail Studio! We have received your appointment request with the following details:';
  const review = 'Your appointment request is currently under review. You will receive a separate email once your booking has been confirmed.';
  const statusUrl = id ? bookingLink(id) : '';
  const chatUrl = statusUrl + '/chat';
  const introChat = "Have a nail design in mind or a question about your appointment? Send your nail inspiration, discuss your preferred design, or reach out anytime for appointment updates. Your conversation is saved so you can return through your booking link.";
  const details = [
    ['Date', dateFormat.format(new Date(`${date}T12:00:00+08:00`))],
    ['Time', formatTime(time)],
    ['Estimated Duration', formatDuration(duration)],
    ['Location', studioLocation],
  ];
  const text = [
    greeting,
    intro,
    ['Appointment Details', ...details.map(([label, value]) => `- ${label}: ${value}`)].join('\n'),
    ...(statusUrl ? [reminder || rescheduled ? 'Message Jules: ' + chatUrl : "Let's Talk Nails ?? " + introChat + ' Chat with Jules: ' + chatUrl] : []),
    ...(kind === 'urgent' ? [urgentFeeNotice] : []),
    `View on Google Maps: ${mapLink}`,
    ...(statusUrl ? [`Check your booking, request a change, or cancel: ${statusUrl}`, cancellationPolicy] : []),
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
    !statusUrl ? '' : reminder || rescheduled ? `<p><a href="${escapeHTML(chatUrl)}">Message Jules</a></p>` :
      `<div style="background:#fff3f6;padding:18px;color:#60354a;border-radius:16px"><strong style="font:22px Georgia">Let's Talk Nails ??</strong><p>${introChat}</p><a style="display:inline-block;background:#88435c;color:white;border-radius:22px;padding:12px 18px" href="${escapeHTML(chatUrl)}">Chat with Jules</a></div>`,
    kind === 'urgent' ? `<p><strong>${urgentFeeNotice}</strong></p>` : '',
    `<p><a href="${escapeHTML(mapLink)}">View on Google Maps</a></p>`,
    statusUrl ? `<p><a href="${escapeHTML(statusUrl)}">Check my booking, request a change, or cancel</a></p><p>${cancellationPolicy}</p>` : '',
    confirmed ? '' : `<p>${review}</p>`,
    `<p>${designReminder}</p>`,
    `<p>${closing}</p>`,
    '<p>Best regards,<br>Jules<br><strong>Jules Nail Studio</strong></p>',
  ].join('\n');
  return { text, html };
}
