import { getSql, json, methodNotAllowed, getSettings, sendEmail } from '../../lib/shared.js';
import { timeMinutes, formatTime } from '../../lib/time.js';
import { ensureBookingChanges, readBookingChanges, privateBookingId } from '../../lib/booking-changes.js';
import { availableDates, openStarts } from '../../lib/booking-availability.js';

async function changeSlots(sql, id, date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const day = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date) return [];
  const [settings, occupied] = await Promise.all([
    getSettings(sql),
    sql`SELECT to_char(start_time,'HH24:MI') AS time FROM appointments
      WHERE appointment_date=${date}::date AND id<>${id}::uuid AND status IN ('pending','confirmed')`,
  ]);
  return openStarts(date, settings, occupied.map(row => timeMinutes(row.time)))
    .filter(time => new Date(`${date}T${time}:00+08:00`) > new Date());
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
    const [booking] = await sql`SELECT status, to_char(appointment_date,'YYYY-MM-DD') AS date,
      to_char(start_time,'HH24:MI') AS time, reference_name AS "photoName",
      CASE WHEN ${!body.action} THEN reference_data ELSE '' END AS "photoData"
      FROM appointments WHERE id=${id}::uuid`;
    if (!booking) return json({ error: 'This booking could not be found.' }, 404);
    const canChange = ['pending', 'confirmed'].includes(booking.status) && new Date(`${booking.date}T${booking.time}:00+08:00`) > new Date();
    if (!body.action) {
      const [pending] = canChange ? await readBookingChanges(sql, id) : [];
      return json({ ...booking, canChange, pendingChange: pending ? { date: pending.date, time: pending.time, photoName: pending.photoName } : null });
    }
    if (!canChange) return json({ error: 'This appointment can no longer be changed online.' }, 409);
    if (body.action === 'dates') {
      if (typeof body.month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(body.month)) {
        return json({ error: 'Choose a valid month.' }, 400);
      }
      return json({ dates: await availableDates(sql, body.month, { ...booking, id }) });
    }
    if (body.action === 'slots') {
      const slots = await changeSlots(sql, id, body.date);
      return json({ slots: slots.filter(time => body.date !== booking.date || time !== booking.time) });
    }
    if (body.action !== 'request') return json({ error: 'Invalid change request.' }, 400);
    const { date = '', time = '', photoData = '', photoName = '' } = body;
    if (![date, time, photoData, photoName].every(value => typeof value === 'string') || !!date !== !!time ||
        (!date && !photoData) || photoData.length > 3_500_000 ||
        (photoData && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photoData))) {
      return json({ error: 'Choose a new appointment time, a replacement photo, or both.' }, 400);
    }
    if (date && ((date === booking.date && time === booking.time) || !(await changeSlots(sql, id, date)).includes(time))) {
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
