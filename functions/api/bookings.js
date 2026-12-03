import { getSql, json, methodNotAllowed, requireAdmin, getSettings, availableStarts, sendEmail } from '../../lib/shared.js';
import { appointmentMinutes, formatTime, timeMinutes } from '../../lib/time.js';
import { bookingEmail } from '../../lib/booking-email.js';
import { readBookingChanges } from '../../lib/booking-changes.js';

const bookingId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

async function reviewChange(sql, env, { id, changeId, action }) {
  if (![id, changeId].every(value => typeof value === 'string' && bookingId.test(value))) {
    return json({ error: 'Invalid change request.' }, 400);
  }
  const [change] = await readBookingChanges(sql, id);
  if (change?.id !== changeId) return json({ error: 'This change request has already been reviewed.' }, 409);
  if (action === 'decline-change') {
    const [booking] = await sql`DELETE FROM booking_changes AS change USING appointments AS booking
      WHERE change.id=${changeId}::uuid AND change.appointment_id=booking.id
      RETURNING booking.customer_email AS email`;
    if (!booking) return json({ error: 'This change request has already been reviewed.' }, 409);
    const delivery = await sendEmail(env, booking.email, 'Jules Nail Studio booking change update',
      'Julia was unable to approve your requested change. Your original appointment details still apply. Check your private booking link for the latest status.');
    return json(delivery);
  }
  if (change.date && (new Date(`${change.date}T${change.time}:00+08:00`) <= new Date() ||
      !availableStarts(change.date, await getSettings(sql)).includes(change.time))) {
    return json({ error: 'The requested time is no longer available. Decline this request or arrange a different time.' }, 409);
  }
  try {
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(764221, ${change.date || change.originalDate}::date - DATE '2000-01-01')`,
      sql`WITH requested AS (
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
            AND NOT EXISTS (
              SELECT 1 FROM appointments AS other WHERE other.appointment_date=requested.requested_date
                AND other.id<>target.id AND other.status IN ('pending','confirmed')
                AND abs(extract(epoch FROM (other.start_time - requested.requested_time))) < ${appointmentMinutes * 60}
            )
          ))
        RETURNING target.id, target.customer_name AS name, target.customer_email AS email, target.status,
          to_char(target.appointment_date,'YYYY-MM-DD') AS date, to_char(target.start_time,'HH24:MI') AS time
      ), reviewed AS (
        DELETE FROM booking_changes USING moved WHERE booking_changes.appointment_id=moved.id RETURNING booking_changes.requested_date, moved.id
      ), reset_reminder AS (
        DELETE FROM booking_reminders USING reviewed WHERE booking_reminders.appointment_id=reviewed.id AND reviewed.requested_date IS NOT NULL
      ) SELECT * FROM moved`,
    ], { isolationLevel: 'ReadCommitted' });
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

async function reschedule(sql, env, { id, date, time, originalDate, originalTime }) {
  if (![id, date, time, originalDate, originalTime].every(value => typeof value === 'string') ||
      !bookingId.test(id) || !isoDate.test(date) || !isoDate.test(originalDate) ||
      !/^([01]\d|2[0-3]):00$/.test(time) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(originalTime)) {
    return json({ error: 'Choose a valid new date and time.' }, 400);
  }
  if (date === originalDate && time === originalTime) return json({ error: 'Choose a different time.' }, 400);
  const start = new Date(`${date}T${time}:00+08:00`);
  const day = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(+start) || !day.toISOString().startsWith(date) || start <= new Date() ||
      !availableStarts(date, await getSettings(sql)).includes(time)) {
    return json({ error: 'That date or time is unavailable. Choose another time.' }, 409);
  }
  try {
    const [, rows] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(764221, ${date}::date - DATE '2000-01-01')`,
      sql`WITH moved AS (
        UPDATE appointments AS target SET appointment_date=${date}::date, start_time=${time}::time
        WHERE target.id=${id}::uuid AND target.status IN ('pending','confirmed')
          AND target.appointment_date=${originalDate}::date AND target.start_time=${originalTime}::time
          AND NOT EXISTS (
            SELECT 1 FROM appointments AS other WHERE other.appointment_date=${date}::date
              AND other.id<>target.id AND other.status IN ('pending','confirmed')
              AND abs(extract(epoch FROM (other.start_time - ${time}::time))) < ${appointmentMinutes * 60}
          )
        RETURNING id, customer_name AS name, customer_email AS email, status
      ), reset_reminder AS (
        DELETE FROM booking_reminders USING moved WHERE booking_reminders.appointment_id=moved.id
      ) SELECT * FROM moved`,
    ], { isolationLevel: 'ReadCommitted' });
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

function openStarts(date, settings, reserved) {
  return availableStarts(date, settings).filter(time =>
    reserved.every(start => Math.abs(start - timeMinutes(time)) >= appointmentMinutes));
}

async function availableDates(sql, month) {
  const first = `${month}-01`;
  const settings = await getSettings(sql);
  const reservations = await sql`SELECT to_char(appointment_date,'YYYY-MM-DD') AS date,
      to_char(start_time,'HH24:MI') AS time
    FROM appointments WHERE appointment_date >= ${first}::date
      AND appointment_date < ${first}::date + interval '1 month' AND status IN ('pending','confirmed')`;
  const reserved = new Map();
  for (const { date, time } of reservations) {
    if (!reserved.has(date)) reserved.set(date, []);
    reserved.get(date).push(timeMinutes(time));
  }
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const dates = [];
  const day = new Date(`${first}T12:00:00Z`);
  while (day.toISOString().slice(0, 7) === month) {
    const date = day.toISOString().slice(0, 10);
    if (date >= today && openStarts(date, settings, reserved.get(date) || []).length) dates.push(date);
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

export async function onRequest({ request, env }) {
  const sql = getSql(env);
  if (!sql) return json({ error: 'Booking service setup is incomplete. Please contact Julia directly.' }, 503);
  try {
    const url = new URL(request.url);
    const rescheduleId = url.searchParams.get('reschedule');
    const ownerRequest = ['PATCH', 'DELETE'].includes(request.method) || rescheduleId !== null ||
      (request.method === 'GET' && !url.searchParams.has('date') && !url.searchParams.has('month'));
    if (ownerRequest) {
      if (!env.ADMIN_PASSWORD?.trim()) {
        return json({ error: 'Owner sign-in is missing ADMIN_PASSWORD in Cloudflare Pages Production. Add the secret and redeploy.' }, 503);
      }
      if (!requireAdmin(request, env)) return json({ error: 'Wrong password. Please try again.' }, 401);
    }
    if (request.method === 'GET') {
      const month = url.searchParams.get('month');
      if (month !== null) {
        if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Choose a valid month.' }, 400);
        return json({ dates: await availableDates(sql, month) });
      }
      const date = url.searchParams.get('date');
      if (date !== null) {
        if (!isoDate.test(date) || (rescheduleId !== null && !bookingId.test(rescheduleId))) return json({ error: 'Choose a valid date.' }, 400);
        const settings = await getSettings(sql);
        const taken = await sql`SELECT to_char(start_time,'HH24:MI') AS time FROM appointments WHERE appointment_date=${date}::date AND status IN ('pending','confirmed') AND id IS DISTINCT FROM ${rescheduleId}::uuid`;
        return json({ slots: openStarts(date, settings, taken.map(row => timeMinutes(row.time))) });
      }
      const rows = await sql`SELECT id,customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time,notes,reference_name AS "photoName",reference_data AS "photoData",status,created_at AS created FROM appointments ORDER BY appointment_date DESC,start_time DESC,created_at DESC`;
      const changes = new Map((await readBookingChanges(sql)).map(change => [change.appointmentId, change]));
      return json(rows.map(row => ({ ...row, change: row.status !== 'cancelled' ? changes.get(row.id) : undefined })));
    }
    if (request.method === 'POST') {
      const b = await request.json(), name = String(b.name || '').trim(), email = String(b.email || '').trim(), date = String(b.date || ''), time = String(b.time || ''), notes = String(b.notes || '').trim(), photo = String(b.photoData || '');
      if (name.length < 1 || name.length > 80 || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):00$/.test(time) || notes.length > 700 || photo.length > 3_500_000 || (photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))) return json({ error: 'Please check your details, date, time, and photo size.' }, 400);
      if (!availableStarts(date, await getSettings(sql)).includes(time)) return json({ error: 'That date or time is no longer available. Please choose another.' }, 409);
      if (new Date(`${date}T${time}:00+08:00`) <= new Date()) return json({ error: 'Please choose a future appointment.' }, 400);
      try {
        const [, rows] = await sql.transaction([
          // Serialize requests for this date before the next statement checks for overlaps.
          sql`SELECT pg_advisory_xact_lock(764221, ${date}::date - DATE '2000-01-01')`,
          sql`INSERT INTO appointments(customer_name, customer_email, appointment_date, start_time, notes, reference_name, reference_data)
            SELECT ${name}, ${email}, ${date}::date, ${time}::time, ${notes}, ${String(b.photoName || '').slice(0, 180)}, ${photo}
            WHERE NOT EXISTS (
              SELECT 1 FROM appointments
              WHERE appointment_date = ${date}::date AND status IN ('pending', 'confirmed')
                AND abs(extract(epoch FROM (start_time - ${time}::time))) < ${appointmentMinutes * 60}
            )
            RETURNING id`,
        ], { isolationLevel: 'ReadCommitted' });
        if (!rows.length) return json({ error: 'That time overlaps an existing booking. Please choose another start time.' }, 409);
        const id = rows[0].id, when = `${date} at ${formatTime(time)} (${appointmentMinutes / 60} hours)`;
        const receipt = bookingEmail({ name, date, time, id }, false);
        const msg = `New nail appointment request\n\n${name} (${email})\n${when}\n\nNotes: ${notes || 'None'}\nReference photo: ${b.photoName || 'None'}\n\nOpen the Jules Nail Studio owner dashboard to confirm or decline.`;
        const [receiptResult, notificationResult] = await Promise.all([
          sendEmail(env, email, 'We received your Jules Nail Studio booking request', receipt.text, receipt.html),
          sendEmail(env, env.JULIA_EMAIL || 'diegajuliamay@gmail.com', 'New Jules Nail Studio booking request', msg),
        ]);
        return json({ id, receiptSent: receiptResult.emailSent, notificationSent: notificationResult.emailSent }, 201);
      } catch (err) { if (err?.code === '23505') return json({ error: 'Someone just booked that time. Please choose another.' }, 409); throw err; }
    }
    if (request.method === 'PATCH') {
      const update = await request.json();
      if (update?.action === 'reschedule') return await reschedule(sql, env, update);
      if (['approve-change', 'decline-change'].includes(update?.action)) return await reviewChange(sql, env, update);
      const { id,status } = update;
      if (!/^[0-9a-f-]{36}$/i.test(String(id)) || !['confirmed','cancelled'].includes(status)) return json({ error: 'Invalid booking update.' }, 400);
      const rows = await sql`UPDATE appointments SET status=${status} WHERE id=${id}::uuid AND status IN ('pending','confirmed') RETURNING customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time`;
      if (!rows.length) return json({ error: 'Booking not found.' }, 404);
      if (status !== 'confirmed') return json({ status, emailSent: false });
      const b = rows[0];
      const confirmation = bookingEmail({ ...b, id }, true);
      const delivery = await sendEmail(env, b.email, 'Your Jules Nail Studio appointment is confirmed', confirmation.text, confirmation.html);
      return json({ status, ...delivery });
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
