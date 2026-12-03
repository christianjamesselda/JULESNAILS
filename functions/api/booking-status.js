import { getSql, json, methodNotAllowed } from '../../lib/shared.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return methodNotAllowed('POST');
  const body = await request.json().catch(() => null);
  const id = body?.id;
  if (typeof id !== 'string' || !/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(id)) {
    return json({ error: 'This booking link is invalid.' }, 404);
  }
  const sql = getSql(env);
  if (!sql) return json({ error: 'Booking status is temporarily unavailable.' }, 503);
  try {
    const [booking] = await sql`SELECT status, to_char(appointment_date,'YYYY-MM-DD') AS date,
      to_char(start_time,'HH24:MI') AS time FROM appointments WHERE id=${id}::uuid`;
    return booking ? json(booking) : json({ error: 'This booking could not be found.' }, 404);
  } catch {
    return json({ error: 'Booking status is temporarily unavailable.' }, 503);
  }
}
