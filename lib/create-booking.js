import { rememberBooking } from './device-bookings.js';
import { deliverCompletion, ensureFeedbackTable } from './appointment-feedback.js';
import { bookingEmail } from './booking-email.js';
import { bookingStart, scheduleWrite } from './booking-schedule.js';
import { availableStarts, getSettings, json, requireAdmin, sendEmail } from './shared.js';
import { appointmentMinutes, formatDuration, formatTime } from './time.js';

export async function createBooking(sql, schedule, env, request, body) {
  const kind = body.kind ?? 'standard';
  if (!['standard', 'manual', 'urgent'].includes(kind)) return json({ error: 'Choose a valid booking type.' }, 400);
  const manual = kind === 'manual';
  const urgent = kind === 'urgent';
  if (manual && !requireAdmin(request, env)) return json({ error: 'Owner sign-in required.' }, 401);
  if (kind !== 'standard' && !schedule.enabled) {
    return json({ error: manual
      ? 'Run the Manual and urgent appointments block in schema.sql in Neon to enable manual bookings.'
      : 'Urgent online requests are temporarily unavailable. Contact Jules for help.' }, 503);
  }
  const status = manual ? body.status : 'pending';
  if (manual && !['confirmed', 'completed'].includes(status)) return json({ error: 'Choose a booking status.' }, 400);
  const duration = manual ? body.duration : appointmentMinutes;
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim();
  const date = String(body.date || '');
  const time = String(body.time || '');
  const notes = String(body.notes || '').trim();
  const photo = String(body.photoData || '');
  const start = bookingStart(date, time);
  if (!name || name.length > 80 || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !Number.isFinite(start) || !Number.isInteger(duration) || duration < 15 || duration > 720 ||
      notes.length > 700 || photo.length > 3_500_000 ||
      (photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))) {
    return json({ error: 'Please check your details, time, duration, and any attached photo.' }, 400);
  }
  const now = Date.now();
  const end = start + duration * 60000;
  if (status === 'completed' ? end > now : (manual ? end <= now : start <= now)) {
    return json({ error: status === 'completed' ? 'Choose an appointment that has already ended.'
      : manual ? 'Choose Completed to record an appointment that has already ended.'
      : 'Choose a future start time.' }, 400);
  }
  if (kind === 'standard' && !availableStarts(date, await getSettings(sql)).includes(time)) {
    return json({ error: 'That date or time is no longer available. Please choose another.' }, 409);
  }

  if (status === 'completed') await ensureFeedbackTable(sql);
  const startAt = sql`(${date}::date + ${time}::time)`;
  const insert = sql`INSERT INTO appointments(customer_name, customer_email, appointment_date, start_time, notes,
      reference_name, reference_data, status ${schedule.enabled ? sql`, booking_kind, duration_minutes` : sql``})
    SELECT ${name}, ${email}, ${date}::date, ${time}::time, ${notes}, ${String(body.photoName || '').slice(0, 180)}, ${photo},
      ${status} ${schedule.enabled ? sql`, ${kind}, ${duration}` : sql``}
    WHERE ${urgent ? sql`true` : schedule.slotIsFree(startAt, sql`${duration}::integer`)}
    RETURNING id`;
  // Only move an unbooked browser session. Never authorize by typed email.
  const guestKey=!manual && request.headers.get('cookie')?.match(/(?:^|; )__Host-jules=([^;]+)/)?.[1]
  let create=insert
  if(guestKey){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(guestKey))
    const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')
    create=sql`WITH inserted AS (${insert}), linked AS (
      UPDATE chat_threads t SET email='booking:'||i.id::text,name=${name},updated=now()
      FROM inserted i,chat_keys k WHERE k.hash=${hash} AND k.session AND k.expires>now()
      AND k.email=t.email AND t.email LIKE 'guest:%' AND t.email NOT LIKE '%@%'
      RETURNING t.email
    ), renewed AS (
      UPDATE chat_keys k SET email=l.email, name=${name}, expires=now()+interval '30 days'
      FROM linked l WHERE k.hash=${hash}
    ) SELECT id FROM inserted`
  }
  const rows = await scheduleWrite(sql, status === 'completed' ? sql`WITH inserted AS (${insert})
    INSERT INTO appointment_feedback(appointment_id) SELECT id FROM inserted RETURNING appointment_id AS id, token` : create);
  if (!rows.length) return json({ error: 'That time overlaps an existing booking. Please choose another start time.' }, 409);
  const [{ id, token }] = rows;
  const booking = { name, email, date, time, id, token, duration, kind };
  if (status === 'completed') return json({ id, status, ...await deliverCompletion(sql, env, id, booking) }, 201);
  const receipt = bookingEmail(booking, manual);
  if (manual) {
    const delivery = await sendEmail(env, email, 'Your Jules Nail Studio appointment is confirmed', receipt.text, receipt.html);
    return json({ id, status, ...delivery }, 201);
  }
  const subject = urgent ? 'Urgent appointment request' : 'New nail appointment request';
  const when = `${date} at ${formatTime(time)} (${formatDuration(duration)})`;
  const message = `${subject}\n\n${name} (${email})\n${when}\n\nNotes: ${notes || 'None'}\nReference photo: ${body.photoName || 'None'}\n\nOpen the Jules Nail Studio owner dashboard to confirm or decline.`;
  const [receiptResult, owner] = await Promise.all([
    sendEmail(env, email, urgent ? 'We received your urgent Jules Nail Studio request' : 'We received your Jules Nail Studio booking request', receipt.text, receipt.html),
    sendEmail(env, env.JULIA_EMAIL || 'diegajuliamay@gmail.com', `${urgent ? 'Urgent' : 'New'} Jules Nail Studio booking request`, message),
  ]);
  const response = json({ id, status, receiptSent: receiptResult.emailSent, notificationSent: owner.emailSent }, 201);
  try {
    await rememberBooking(sql, request, id, response);
  } catch (error) {
    // A history error must never invite a duplicate booking.
    console.warn('Device history unavailable', error.name);
  }
  return response;
}
