import { getSql, json, methodNotAllowed, sendEmail } from '../../lib/shared.js';
import { formatTime } from '../../lib/time.js';
import { ensureBookingChanges, readBookingChanges, privateBookingId } from '../../lib/booking-changes.js';
import { availableBookingStarts, availableDates } from '../../lib/booking-availability.js';
import { bookingSchedule, bookingStart, scheduleWrite } from '../../lib/booking-schedule.js';
import { cancellationDeadline, cancellationNoticeHours, cancellationReasonText } from '../../lib/booking-cancellation.js';
import { cancellationEmail } from '../../lib/booking-email.js';

const cancellationCutoff = 'Online cancellations require at least 2 days (48 hours) before your appointment. Email Jules for help.';

async function cancelBooking(sql, env, id, booking, body) {
  if (booking.cancelledByCustomer) return json({ status: 'cancelled' });
  const reason = cancellationReasonText(body.reason, body.details);
  if (!reason) return json({ error: 'Choose a cancellation reason or enter up to 500 characters for Other.' }, 400);

  const cancel = () => scheduleWrite(sql, sql`UPDATE appointments
    SET status='cancelled', customer_cancellation_reason=${reason}
    WHERE id=${id}::uuid AND status IN ('pending','confirmed')
      AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila'
        >= statement_timestamp() + make_interval(hours => ${cancellationNoticeHours}::integer)
    RETURNING customer_name AS name, customer_email AS email,
      to_char(appointment_date,'YYYY-MM-DD') AS date, to_char(start_time,'HH24:MI') AS time`);
  let rows;
  try {
    rows = await cancel();
  } catch (error) {
    if (error?.code !== '42703') throw error;
    await sql`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS customer_cancellation_reason text`;
    rows = await cancel();
  }
  if (!rows.length) {
    const [latest] = await sql`SELECT status, to_jsonb(a)->>'customer_cancellation_reason' AS reason
      FROM appointments a WHERE id=${id}::uuid`;
    if (latest?.status === 'cancelled' && latest.reason) return json({ status: 'cancelled' });
    return json({ error: `This booking can no longer be cancelled online. ${cancellationCutoff}` }, 409);
  }
  const [customer] = rows;
  const email = cancellationEmail(customer);
  const [receipt, owner] = await Promise.all([
    sendEmail(env, customer.email, 'Your Jules Nail Studio booking was cancelled', email.text, email.html),
    sendEmail(env, env.JULIA_EMAIL || 'diegajuliamay@gmail.com', 'A client cancelled a Jules Nail Studio booking',
      `${customer.name} cancelled their appointment for ${customer.date} at ${formatTime(customer.time)}.\n\nReason: ${reason}`),
  ]);
  return json({ status: 'cancelled', receiptSent: receipt.emailSent, notificationSent: owner.emailSent });
}

async function changeSlots(sql, schedule, booking, date) {
  if (!Number.isFinite(bookingStart(date, '00:00'))) return [];
  const slots = await availableBookingStarts(sql, schedule, date, booking);
  return slots.filter(time => bookingStart(date, time) > Date.now());
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const body = await request.json().catch(() => null);
  const id = body?.id;
  if (typeof id !== 'string' || !privateBookingId.test(id)) {
    return json({ error: 'This booking link is invalid.' }, 404);
  }
  const sql = getSql(env);
  if (!sql) return json({ error: 'Booking status is temporarily unavailable.' }, 503);
  try {
    const schedule = await bookingSchedule(sql, env);
    const [booking] = await sql`SELECT status, to_char(appointment_date,'YYYY-MM-DD') AS date,
      to_char(start_time,'HH24:MI') AS time, reference_name AS "photoName",
      ${schedule.duration('a')} AS duration, ${schedule.kind('a')} AS kind,
      (to_jsonb(a)->>'customer_cancellation_reason' IS NOT NULL) AS "cancelledByCustomer",
      CASE WHEN ${!body.action} AND reference_name <> 'Jules chat.jpg' THEN reference_data ELSE '' END AS "photoData"
      FROM appointments a WHERE id=${id}::uuid`;
    if (!booking) return json({ error: 'This booking could not be found.' }, 404);
    const active = ['pending', 'confirmed'].includes(booking.status);
    const start = bookingStart(booking.date, booking.time);
    const now = Date.now();
    const deadline = cancellationDeadline(start);
    const canChange = active && start > now;
    const canCancel = active && deadline >= now;
    if (!body.action) {
      const [pending] = canChange ? await readBookingChanges(sql, id) : [];
      return json({ ...booking, canChange, canCancel, cancellationDeadline: active ? new Date(deadline).toISOString() : null,
        pendingChange: pending ? { date: pending.date, time: pending.time, photoName: pending.photoName } : null });
    }
    if (body.action === 'cancel') {
      if (!active && !booking.cancelledByCustomer) return json({ error: 'This booking can no longer be cancelled online.' }, 409);
      if (active && !canCancel) return json({ error: cancellationCutoff }, 409);
      return await cancelBooking(sql, env, id, booking, body);
    }
    if (!canChange) return json({ error: 'This appointment can no longer be changed online.' }, 409);
    if (body.action === 'dates') {
      if (typeof body.month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(body.month)) {
        return json({ error: 'Choose a valid month.' }, 400);
      }
      return json({ dates: await availableDates(sql, schedule, body.month, { ...booking, id }) });
    }
    if (body.action === 'slots') {
      const slots = await changeSlots(sql, schedule, { ...booking, id }, body.date);
      return json({ slots: slots.filter(time => body.date !== booking.date || time !== booking.time) });
    }
    if (body.action !== 'request') return json({ error: 'Invalid change request.' }, 400);
    const { date = '', time = '', photoData = '', photoName = '' } = body;
    if (![date, time, photoData, photoName].every(value => typeof value === 'string') || !!date !== !!time ||
        (!date && !photoData) || photoData.length > 3_500_000 ||
        (photoData && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photoData))) {
      return json({ error: 'Choose a new appointment time, a replacement photo, or both.' }, 400);
    }
    if (date && ((date === booking.date && time === booking.time) ||
        !(await changeSlots(sql, schedule, { ...booking, id }, date)).includes(time))) {
      return json({ error: 'That time is unavailable. Choose another time.' }, 409);
    }
    const save = () => sql`INSERT INTO booking_changes (appointment_id, original_date, original_time, requested_date, requested_time, photo_name, photo_data)
      SELECT id, appointment_date, start_time, ${date || null}::date, ${time || null}::time,
        ${photoData ? photoName.slice(0, 180) : ''}, ${photoData}
      FROM appointments WHERE id=${id}::uuid AND status IN ('pending','confirmed')
        AND appointment_date=${booking.date}::date AND start_time=${booking.time}::time
        AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila' > now()
      ON CONFLICT (appointment_id) DO NOTHING RETURNING id`;
    let rows;
    try { rows = await save(); }
    catch (error) {
      if (error?.code !== '42P01') throw error;
      await ensureBookingChanges(sql);
      rows = await save();
    }
    if (!rows.length) return json({ error: 'A change is already pending or the booking was updated. Refresh the page.' }, 409);
    await sendEmail(env, env.JULIA_EMAIL || 'diegajuliamay@gmail.com', 'Jules Nail Studio booking change request',
      `A client requested a change for ${booking.date} at ${formatTime(booking.time)}. Open Booking requests in the owner dashboard to review it.`);
    return json({ pending: true }, 201);
  } catch {
    return json({ error: 'Booking status is temporarily unavailable.' }, 503);
  }
}
