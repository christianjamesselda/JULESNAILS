import { getSql, json, methodNotAllowed, requireAdmin, getSettings, slotsForDate, sendEmail } from '../../lib/shared.js';

export async function onRequest({ request, env }) {
  const sql = getSql(env);
  if (!sql) return json({ error: 'Booking service setup is incomplete. Please contact Julia directly.' }, 503);
  try {
    const url = new URL(request.url);
    if (request.method === 'GET') {
      const date = url.searchParams.get('date');
      if (date !== null) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Choose a valid date.' }, 400);
        const settings = await getSettings(sql), dow = new Date(`${date}T12:00:00Z`).getUTCDay();
        if (settings.blocked.some(x => x.date === date) || !settings.openDays.includes(dow)) return json({ slots: [] });
        const taken = await sql`SELECT to_char(start_time,'HH24:MI') AS time FROM appointments WHERE appointment_date=${date}::date AND status IN ('pending','confirmed')`;
        const used = new Set(taken.map(r => r.time));
        return json({ slots: slotsForDate(date,settings.openingTime).filter(t => !used.has(t)) });
      }
      if (!requireAdmin(request,env)) return json({ error: 'Julia’s studio password is incorrect.' }, 401);
      const rows = await sql`SELECT id,customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time,notes,reference_name AS "photoName",reference_data AS "photoData",status,created_at AS created FROM appointments ORDER BY appointment_date DESC,start_time DESC,created_at DESC`;
      return json(rows);
    }
    if (request.method === 'POST') {
      const b = await request.json(), name = String(b.name || '').trim(), email = String(b.email || '').trim(), date = String(b.date || ''), time = String(b.time || ''), notes = String(b.notes || '').trim(), photo = String(b.photoData || '');
      if (name.length < 1 || name.length > 80 || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):00$/.test(time) || notes.length > 700 || photo.length > 3_500_000 || (photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))) return json({ error: 'Please check your details, date, time, and photo size.' }, 400);
      const settings = await getSettings(sql), dow = new Date(`${date}T12:00:00Z`).getUTCDay();
      if (settings.blocked.some(x => x.date === date) || !settings.openDays.includes(dow) || !slotsForDate(date,settings.openingTime).includes(time)) return json({ error: 'That date or time is no longer available. Please choose another.' }, 409);
      if (new Date(`${date}T${time}:00+08:00`) <= new Date()) return json({ error: 'Please choose a future appointment.' }, 400);
      try {
        const rows = await sql`INSERT INTO appointments(customer_name,customer_email,appointment_date,start_time,notes,reference_name,reference_data) VALUES (${name},${email},${date}::date,${time}::time,${notes},${String(b.photoName || '').slice(0,180)},${photo}) RETURNING id`;
        const id = rows[0].id, when = `${date} at ${time} (Philippine time, four hours)`;
        const receipt = `Hi ${name},\n\nThank you for booking with Jules Nail Studio! I’ve received your appointment request for ${when}. I’ll review it and email you once your appointment is confirmed.\n\nIf you’d like to change your nail design, please let me know before your appointment and send any updated reference photos so I have time to prepare.\n\nTalk soon,\nJulia\nJules Nail Studio`;
        const msg = `New nail appointment request\n\n${name} (${email})\n${when}\n\nNotes: ${notes || 'None'}\nReference photo: ${b.photoName || 'None'}\n\nOpen the Jules Nail Studio owner dashboard to confirm or decline.`;
        const [receiptResult, notificationResult] = await Promise.all([
          sendEmail(env, email, 'We received your Jules Nail Studio booking request', receipt),
          sendEmail(env, env.JULIA_EMAIL || 'diegajuliamay@gmail.com', 'New Jules Nail Studio booking request', msg),
        ]);
        return json({ id, receiptSent: receiptResult.emailSent, notificationSent: notificationResult.emailSent }, 201);
      } catch (err) { if (err?.code === '23505') return json({ error: 'Someone just booked that time. Please choose another.' }, 409); throw err; }
    }
    if (request.method === 'PATCH') {
      if (!requireAdmin(request,env)) return json({ error: 'Julia’s studio password is incorrect.' }, 401);
      const { id,status } = await request.json();
      if (!/^[0-9a-f-]{36}$/i.test(String(id)) || !['confirmed','cancelled'].includes(status)) return json({ error: 'Invalid booking update.' }, 400);
      const rows = await sql`UPDATE appointments SET status=${status} WHERE id=${id}::uuid AND status IN ('pending','confirmed') RETURNING customer_name AS name,customer_email AS email,to_char(appointment_date,'YYYY-MM-DD') AS date,to_char(start_time,'HH24:MI') AS time`;
      if (!rows.length) return json({ error: 'Booking not found.' }, 404);
      if (status !== 'confirmed') return json({ status, emailSent: false });
      const b = rows[0];
      const delivery = await sendEmail(env, b.email, 'Your Jules Nail Studio appointment is confirmed', `Hi ${b.name},\n\nYour appointment at Jules Nail Studio is confirmed for ${b.date} at ${b.time} (Philippine time). I’ve set aside four hours for your visit.\n\nIf you’d like to change your nail design, please let me know before your appointment and send any updated reference photos so I have time to prepare.\n\nI look forward to seeing you!\nJulia\nJules Nail Studio`);
      return json({ status, ...delivery });
    }
    return methodNotAllowed('GET, POST, PATCH');
  } catch { return json({ error: 'The booking service could not complete that request. Please try again.' }, 500); }
}
