import { withHistoryTable } from '../../lib/device-bookings.js';
import { bookingAlert } from '../../lib/phone-alerts.js';
import { getSql, json, methodNotAllowed, requireAdmin, getSettings, availableStarts, sendEmail } from '../../lib/shared.js';
import { bookingEmail, cancellationEmail } from '../../lib/booking-email.js';
import { completeAppointment, readCompletedFeedback } from '../../lib/appointment-feedback.js';
import { readBookingChanges } from '../../lib/booking-changes.js';
import { availableBookingStarts, availableDates } from '../../lib/booking-availability.js';
import { bookingSchedule, bookingStart, scheduleWrite } from '../../lib/booking-schedule.js';
import { createBooking } from '../../lib/create-booking.js';

const bookingId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

async function reviewChange(sql, schedule, env, { id, changeId, action }) {
  if (![id, changeId].every(value => typeof value === 'string' && bookingId.test(value))) {
    return json({ error: 'Invalid change request.' }, 400);
  }
  const [change] = await readBookingChanges(sql, id);
  if (change?.id !== changeId) return json({ error: 'This change request has already been reviewed.' }, 409);
  if (action === 'decline-change') {
    const [booking] = await sql`DELETE FROM booking_changes AS change USING appointments AS booking
      WHERE change.id=${changeId}::uuid AND change.appointment_id=booking.id AND booking.status IN ('pending','confirmed')
      RETURNING booking.customer_email AS email`;
    if (!booking) return json({ error: 'This change request has already been reviewed.' }, 409);
    const delivery = await sendEmail(env, booking.email, 'Jules Nail Studio booking change update',
      'Jules was unable to approve your requested change. Your original appointment details still apply. Check your private booking link for the latest status. Message Jules: https://julesnails.shop/#chat');
    return json(delivery);
  }
  if (change.date) {
    const [target] = await sql`SELECT ${schedule.duration('a')} AS duration FROM appointments a WHERE id=${id}::uuid`;
    if (!target || bookingStart(change.date, change.time) <= Date.now() ||
        !availableStarts(change.date, await getSettings(sql), target.duration).includes(change.time)) {
      return json({ error: 'The requested time is no longer available. Decline this request or arrange a different time.' }, 409);
    }
  }
  try {
    const rows = await scheduleWrite(sql, sql`WITH requested AS (
        SELECT * FROM booking_changes WHERE id=${changeId}::uuid AND appointment_id=${id}::uuid FOR UPDATE
      ), moved AS (
        UPDATE appointments AS target SET
          appointment_date=coalesce(requested.requested_date,target.appointment_date),
          start_time=coalesce(requested.requested_time,target.start_time),
          reference_name=CASE WHEN requested.photo_data<>'' THEN requested.photo_name ELSE target.reference_name END,
          reference_data=CASE WHEN requested.photo_data<>'' THEN requested.photo_data ELSE target.reference_data END
        FROM requested WHERE target.id=requested.appointment_id AND target.status IN ('pending','confirmed')
          AND (target.appointment_date + target.start_time) AT TIME ZONE 'Asia/Manila' > now()
          AND target.appointment_date=requested.original_date AND target.start_time=requested.original_time
          AND (requested.requested_date IS NULL OR (
            (requested.requested_date + requested.requested_time) AT TIME ZONE 'Asia/Manila' > now()
            AND ${schedule.slotIsFree(sql`(requested.requested_date + requested.requested_time)`, schedule.duration('target'), sql`target.id`)}
          ))
        RETURNING target.id, target.customer_name AS name, target.customer_email AS email, target.status,
          to_char(target.appointment_date,'YYYY-MM-DD') AS date, to_char(target.start_time,'HH24:MI') AS time,
          ${schedule.duration('target')} AS duration, ${schedule.kind('target')} AS kind
      ), reviewed AS (
        DELETE FROM booking_changes USING moved WHERE booking_changes.appointment_id=moved.id RETURNING booking_changes.requested_date, moved.id
      ), reset_reminder AS (
        DELETE FROM booking_reminders USING reviewed WHERE booking_reminders.appointment_id=reviewed.id AND reviewed.requested_date IS NOT NULL
      ) SELECT * FROM moved`);
    if (!rows.length) return json({ error: 'The requested slot or original booking changed. No changes were applied.' }, 409);
    const booking = rows[0];
    const message = bookingEmail(booking, booking.status === 'confirmed', false, change.date ? 'schedule' : 'photo');
    const delivery = await sendEmail(env, booking.email, 'Your Jules Nail Studio booking change was approved', message.text, message.html);
    return json(delivery);
  } catch (error) {
    if (error?.code === '23505') return json({ error: 'The requested slot is already booked. No changes were applied.' }, 409);
    throw error;
  }
}

async function reschedule(sql, schedule, env, { id, date, time, originalDate, originalTime }) {
  const start = bookingStart(date, time);
  if (typeof id !== 'string' || !bookingId.test(id) || !Number.isFinite(start) ||
      !Number.isFinite(bookingStart(originalDate, originalTime))) {
    return json({ error: 'Choose a valid new date and time.' }, 400);
  }
  if (date === originalDate && time === originalTime) return json({ error: 'Choose a different time.' }, 400);
  const [target] = await sql`SELECT ${schedule.duration('a')} AS duration, ${schedule.kind('a')} AS kind
    FROM appointments a WHERE id=${id}::uuid`;
  if (!target || start <= Date.now() ||
      (target.kind === 'standard' && !availableStarts(date, await getSettings(sql), target.duration).includes(time))) {
    return json({ error: 'That date or time is unavailable. Choose another time.' }, 409);
  }
  try {
    const rows = await scheduleWrite(sql, sql`WITH moved AS (
        UPDATE appointments AS target SET appointment_date=${date}::date, start_time=${time}::time
        WHERE target.id=${id}::uuid AND target.status IN ('pending','confirmed')
          AND target.appointment_date=${originalDate}::date AND target.start_time=${originalTime}::time
          AND ${schedule.slotIsFree(sql`(${date}::date + ${time}::time)`, schedule.duration('target'), sql`target.id`)}
        RETURNING id, customer_name AS name, customer_email AS email, status,
          ${schedule.duration('target')} AS duration, ${schedule.kind('target')} AS kind
      ), reset_reminder AS (
        DELETE FROM booking_reminders USING moved WHERE booking_reminders.appointment_id=moved.id
      ) SELECT * FROM moved`);
    if (!rows.length) return json({ error: 'The slot was taken or the booking changed. Close this window and refresh booking requests.' }, 409);
    const booking = rows[0];
    const email = bookingEmail({ ...booking, date, time }, booking.status === 'confirmed', false, true);
    const delivery = await sendEmail(env, booking.email, 'Your Jules Nail Studio booking time has changed', email.text, email.html);
    return json({ status: booking.status, ...delivery });
  } catch (error) {
    if (error?.code === '23505') return json({ error: 'That slot was just booked. Choose another time.' }, 409);
    throw error;
  }
}

export async function onRequest({ request, env, waitUntil }) {
  try {
    const url = new URL(request.url);
    const verifyOwner = request.method === 'GET' && url.searchParams.get('verify-owner') === '1';
    const rescheduleId = url.searchParams.get('reschedule');
    const ownerRequest = verifyOwner || ['PATCH', 'DELETE'].includes(request.method) || rescheduleId !== null ||
      (request.method === 'GET' && !url.searchParams.has('date') && !url.searchParams.has('month'));
    if (ownerRequest) {
      if (!env.ADMIN_PASSWORD?.trim()) {
        return json({ error: 'Owner sign-in is missing ADMIN_PASSWORD in Cloudflare Pages Production. Add the secret and redeploy.' }, 503);
      }
      if (!requireAdmin(request, env)) return json({ error: 'Wrong password. Please try again.' }, 401);
    }
    if (verifyOwner) return json({ ok: true });
    const sql = getSql(env);
    if (!sql) return json({ error: 'Booking service setup is incomplete. Please contact Jules directly.' }, 503);
    const schedule = await bookingSchedule(sql, env);
    if (request.method === 'GET') {
      const month = url.searchParams.get('month');
      if (month !== null) {
        if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Choose a valid month.' }, 400);
        return json({ dates: await availableDates(sql, schedule, month) });
      }
      const date = url.searchParams.get('date');
      if (date !== null) {
        if (!Number.isFinite(bookingStart(date, '00:00')) || (rescheduleId !== null && !bookingId.test(rescheduleId))) {
          return json({ error: 'Choose a valid date.' }, 400);
        }
        let booking;
        if (rescheduleId) [booking] = await sql`SELECT id, ${schedule.duration('a')} AS duration FROM appointments a WHERE id=${rescheduleId}::uuid`;
        return json({ slots: await availableBookingStarts(sql, schedule, date, booking), flexibleBookings: schedule.enabled });
      }
      const visible = new Set();
      try {
        const links = await withHistoryTable(sql, () => sql`SELECT appointment_id FROM device_bookings`);
        for (const link of links) visible.add(link.appointment_id);
      } catch (error) { console.warn('Device history unavailable', error.name); }
      const rows = await sql`SELECT id,customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,
        to_char(start_time,'HH24:MI') AS time,notes,reference_name AS "photoName",reference_data AS "photoData",status,created_at AS created,
        ${schedule.duration('a')} AS duration, ${schedule.kind('a')} AS kind,
        to_jsonb(a)->>'customer_cancellation_reason' AS "customerCancellationReason"
        FROM appointments a ORDER BY appointment_date DESC,start_time DESC,created_at DESC`;
      const changes = new Map((await readBookingChanges(sql)).map(change => [change.appointmentId, change]));
      const feedback = new Map((rows.some(row => row.status === 'completed') ? await readCompletedFeedback(sql) : [])
        .map(review => [review.appointmentId, review]));
      return json(rows.map(row => ({ ...row, onDevice: visible.has(row.id), change: ['pending', 'confirmed'].includes(row.status) ? changes.get(row.id) : undefined,
        feedback: feedback.get(row.id) })));
    }
    if (request.method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') return json({ error: 'Enter your appointment details.' }, 400);
      try {
        return await createBooking(sql, schedule, env, request, body);
      } catch (err) { if (err?.code === '23505') return json({ error: 'Someone just booked that time. Please choose another.' }, 409); throw err; }
    }
    if (request.method === 'PATCH') {
      const update = await request.json();
      const notify = response => {
        if (response.ok && env.VAPID_PRIVATE_KEY && waitUntil)
          waitUntil(bookingAlert(sql, env, update.id).catch(e => console.warn('Booking alert failed', e.name)));
        return response;
      };
      if (['complete', 'resend-completion'].includes(update?.action)) {
        return notify(await completeAppointment(sql, env, update.id, update.action === 'resend-completion'));
      }
      if (update?.action === 'reschedule') return notify(await reschedule(sql, schedule, env, update));
      if (['approve-change', 'decline-change'].includes(update?.action)) return notify(await reviewChange(sql, schedule, env, update));
      const { id,status } = update;
      if (!/^[0-9a-f-]{36}$/i.test(String(id)) || !['confirmed','cancelled'].includes(status)) return json({ error: 'Invalid booking update.' }, 400);
      const rows = await scheduleWrite(sql, sql`UPDATE appointments a SET status=${status}
        WHERE id=${id}::uuid AND status IN ('pending','confirmed')
          AND (${status === 'cancelled'} OR a.status='confirmed' OR (
            (${schedule.kind('a')}<>'urgent' OR (a.appointment_date + a.start_time) AT TIME ZONE 'Asia/Manila' > now())
            AND ${schedule.slotIsFree(sql`(a.appointment_date + a.start_time)`, schedule.duration('a'), sql`a.id`)}
          ))
        RETURNING customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,
          to_char(start_time,'HH24:MI') AS time, ${schedule.duration('a')} AS duration, ${schedule.kind('a')} AS kind`);
      if (!rows.length) return json({ error: status === 'confirmed'
        ? 'This booking changed, the urgent time has passed, or the time overlaps another booking. Refresh or reschedule it.'
        : 'Booking not found.' }, status === 'confirmed' ? 409 : 404);
      const b = rows[0];
      const cancelled = status === 'cancelled';
      const email = cancelled ? cancellationEmail(b) : bookingEmail({ ...b, id }, true);
      const subject = cancelled ? 'Your Jules Nail Studio booking was cancelled' : 'Your Jules Nail Studio appointment is confirmed';
      const delivery = await sendEmail(env, b.email, subject, email.text, email.html);
      return notify(json({ status, ...delivery }));
    }
    if (request.method === 'DELETE') {
      const body = await request.json().catch(() => null);
      const id = body?.id;
      if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
        return json({ error: 'Invalid booking ID.' }, 400);
      }
      const rows = await sql`DELETE FROM appointments WHERE id = ${id}::uuid RETURNING id`;
      return rows.length ? json({ deleted: true }) : json({ error: 'Booking not found.' }, 404);
    }
    return methodNotAllowed('GET, POST, PATCH, DELETE');
  } catch { return json({ error: 'The booking service could not complete that request. Please try again.' }, 500); }
}
