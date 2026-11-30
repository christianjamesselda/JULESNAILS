import { getSql, json, methodNotAllowed, requireAdmin, getSettings } from '../../lib/shared.js';

export async function onRequest({ request, env }) {
  const sql = getSql(env);
  if (!sql) return json({ error: 'Booking service setup is incomplete. Please contact Julia directly.' }, 503);
  try {
    if (request.method === 'GET') return json(await getSettings(sql));
    if (!['PUT', 'PATCH'].includes(request.method)) return methodNotAllowed('GET, PUT, PATCH');
    if (!requireAdmin(request, env)) return json({ error: 'Julia’s studio password is incorrect.' }, 401);
    const body = await request.json();
    if (request.method === 'PATCH') {
      const { action, date, start, end, note } = body;
      const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
      const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`);
      if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date ||
        !timePattern.test(start) || !timePattern.test(end) || start >= end || !['add', 'remove'].includes(action)) {
        return json({ error: 'Choose a valid date and an end time after the start time.' }, 400);
      }
      const range = JSON.stringify({ date, start, end });
      if (action === 'add') {
        const [settings] = await sql`SELECT to_jsonb(jules_settings) ? 'time_blocks' AS has_time_blocks
          FROM jules_settings WHERE id = 1`;
        if (!settings?.has_time_blocks) {
          await sql`ALTER TABLE jules_settings
            ADD COLUMN IF NOT EXISTS time_blocks jsonb NOT NULL DEFAULT '[]'::jsonb`;
        }
        const block = JSON.stringify([{ date, start, end, note: String(note || '').slice(0, 60) }]);
        await sql`UPDATE jules_settings SET time_blocks = time_blocks || ${block}::jsonb
          WHERE id = 1 AND NOT time_blocks @> jsonb_build_array(${range}::jsonb)`;
      } else {
        await sql`UPDATE jules_settings SET time_blocks = COALESCE(
          (SELECT jsonb_agg(block) FROM jsonb_array_elements(time_blocks) AS blocks(block)
            WHERE NOT block @> ${range}::jsonb), '[]'::jsonb)
          WHERE id = 1`;
      }
      return json(await getSettings(sql));
    }
    const { openDays, openingTime, blocked } = body;
    if (!Array.isArray(openDays) || openDays.some(d => !Number.isInteger(d) || d < 0 || d > 6) || !/^([01]\d|2[0-3]):00$/.test(openingTime || '') || !Array.isArray(blocked)) return json({ error: 'Please check the availability settings.' }, 400);
    await sql`UPDATE jules_settings SET open_days=${openDays}, opening_time=${openingTime}::time WHERE id=1`;
    await sql`DELETE FROM blocked_dates`;
    for (const item of blocked) if (/^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) await sql`INSERT INTO blocked_dates(date,note) VALUES (${item.date}::date,${String(item.note || '').slice(0,60)}) ON CONFLICT (date) DO UPDATE SET note=EXCLUDED.note`;
    return json(await getSettings(sql));
  } catch (error) {
    if (['42501', '42703'].includes(error?.code) && request.method === 'PATCH') {
      return json({ error: 'The booking database could not enable time blocks. Apply the time_blocks update in the Neon SQL Editor, then try again.' }, 503);
    }
    return json({ error: 'Could not save availability. Please try again.' }, 500);
  }
}
