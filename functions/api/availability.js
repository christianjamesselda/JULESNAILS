import { getSql, json, methodNotAllowed, requireAdmin, getSettings } from '../../lib/shared.js';

export async function onRequest({ request, env }) {
  const sql = getSql(env);
  if (!sql) return json({ error: 'Booking service setup is incomplete. Please contact Julia directly.' }, 503);
  try {
    if (request.method === 'GET') return json(await getSettings(sql));
    if (request.method !== 'PUT') return methodNotAllowed('GET, PUT');
    if (!requireAdmin(request, env)) return json({ error: 'Julia’s studio password is incorrect.' }, 401);
    const { openDays, openingTime, blocked } = await request.json();
    if (!Array.isArray(openDays) || openDays.some(d => !Number.isInteger(d) || d < 0 || d > 6) || !/^([01]\d|2[0-3]):00$/.test(openingTime || '') || !Array.isArray(blocked)) return json({ error: 'Please check the availability settings.' }, 400);
    await sql`UPDATE jules_settings SET open_days=${openDays}, opening_time=${openingTime}::time WHERE id=1`;
    await sql`DELETE FROM blocked_dates`;
    for (const item of blocked) if (/^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) await sql`INSERT INTO blocked_dates(date,note) VALUES (${item.date}::date,${String(item.note || '').slice(0,60)}) ON CONFLICT (date) DO UPDATE SET note=EXCLUDED.note`;
    return json(await getSettings(sql));
  } catch { return json({ error: 'Could not save availability. Please try again.' }, 500); }
}
