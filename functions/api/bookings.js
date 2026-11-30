import { getSql, json, methodNotAllowed, requireAdmin, getSettings, availableStarts, sendEmail } from '../../lib/shared.js';
import { appointmentMinutes, formatTime, timeMinutes } from '../../lib/time.js';
import { bookingEmail } from '../../lib/booking-email.js';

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
    const ownerRequest = ['PATCH', 'DELETE'].includes(request.method) ||
      (request.method === 'GET' && !url.searchParams.has('date') && !url.searchParams.has('month'));
    if (ownerRequest) {
      if (!env.ADMIN_PASSWORD?.trim()) {
        return json({ error: 'Owner sign-in is missing ADMIN_PASSWORD in Cloudflare Pages Production. Add the secret and redeploy.' }, 503);
      }
      if (!requireAdmin(request, env)) return json({ error: 'That password does not match the active Cloudflare Production ADMIN_PASSWORD.' }, 401);
    }
    if (request.method === 'GET') {
      const month = url.searchParams.get('month');
      if (month !== null) {
        if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Choose a valid month.' }, 400);
        return json({ dates: await availableDates(sql, month) });
      }
      const date = url.searchParams.get('date');
      if (date !== null) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Choose a valid date.' }, 400);
        const settings = await getSettings(sql);
        const taken = await sql`SELECT to_char(start_time,'HH24:MI') AS time FROM appointments WHERE appointment_date=${date}::date AND status IN ('pending','confirmed')`;
        return json({ slots: openStarts(date, settings, taken.map(row => timeMinutes(row.time))) });
      }
      const rows = await sql`SELECT id,customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time,notes,reference_name AS "photoName",reference_data AS "photoData",status,created_at AS created FROM appointments ORDER BY appointment_date DESC,start_time DESC,created_at DESC`;
      return json(rows);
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
        const id = rows[0].id, when = `${date} at ${formatTime(time)} (Philippine time, ${appointmentMinutes / 60} hours)`;
        const receipt = bookingEmail({ name, date, time }, false);
        const msg = `New nail appointment request\n\n${name} (${email})\n${when}\n\nNotes: ${notes || 'None'}\nReference photo: ${b.photoName || 'None'}\n\nOpen the Jules Nail Studio owner dashboard to confirm or decline.`;
        const [receiptResult, notificationResult] = await Promise.all([
          sendEmail(env, email, 'We received your Jules Nail Studio booking request', receipt.text, receipt.html),
          sendEmail(env, env.JULIA_EMAIL || 'diegajuliamay@gmail.com', 'New Jules Nail Studio booking request', msg),
        ]);
        return json({ id, receiptSent: receiptResult.emailSent, notificationSent: notificationResult.emailSent }, 201);
      } catch (err) { if (err?.code === '23505') return json({ error: 'Someone just booked that time. Please choose another.' }, 409); throw err; }
    }
    if (request.method === 'PATCH') {
      const { id,status } = await request.json();
      if (!/^[0-9a-f-]{36}$/i.test(String(id)) || !['confirmed','cancelled'].includes(status)) return json({ error: 'Invalid booking update.' }, 400);
      const rows = await sql`UPDATE appointments SET status=${status} WHERE id=${id}::uuid AND status IN ('pending','confirmed') RETURNING customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time`;
      if (!rows.length) return json({ error: 'Booking not found.' }, 404);
      if (status !== 'confirmed') return json({ status, emailSent: false });
      const b = rows[0];
      const confirmation = bookingEmail(b, true);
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
