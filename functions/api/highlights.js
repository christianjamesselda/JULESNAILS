import { getSql, json, methodNotAllowed, requireAdmin } from '../../lib/shared.js';

const initial = {
  includePortfolio: true,
  slides: [{ title: '₱299 Nail Promo', text: '', imageId: '', until: '2026-12-20' }],
};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function sanitize(body) {
  if (typeof body?.includePortfolio !== 'boolean' || !Array.isArray(body.slides) || body.slides.length > 8) return null;
  const slides = [];
  for (const slide of body.slides) {
    if (!slide || !['title', 'text', 'imageId', 'until'].every(field => typeof slide[field] === 'string')) return null;
    const { imageId, until } = slide;
    if ((imageId && !uuid.test(imageId)) || (until && !validDate(until))) return null;
    const title = slide.title.trim().slice(0, 70);
    const text = slide.text.trim().slice(0, 130);
    if (!title && !text && !imageId) return null;
    slides.push({ title, text, imageId, until });
  }
  return { includePortfolio: body.includePortfolio, slides };
}

function publicSettings(settings) {
  const today = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Manila',
  }).format(new Date());
  return { ...settings, slides: settings.slides.filter(slide => !slide.until || slide.until >= today) };
}

async function readSettings(sql) {
  try {
    const [row] = await sql`SELECT settings FROM studio_highlights WHERE id = 1`;
    return row?.settings || initial;
  } catch (error) {
    if (error?.code === '42P01') return initial;
    throw error;
  }
}

async function saveSettings(sql, settings) {
  const write = () => sql`INSERT INTO studio_highlights (id, settings) VALUES (1, ${JSON.stringify(settings)}::jsonb)
    ON CONFLICT (id) DO UPDATE SET settings = EXCLUDED.settings`;
  try {
    await write();
  } catch (error) {
    if (error?.code !== '42P01') throw error;
    await sql`CREATE TABLE IF NOT EXISTS studio_highlights (
      id integer PRIMARY KEY CHECK (id = 1),
      settings jsonb NOT NULL
    )`;
    await write();
  }
}

export async function onRequest({ request, env }) {
  const method = request.method;
  if (!['GET', 'PUT'].includes(method)) return methodNotAllowed('GET, PUT');
  const owner = method === 'PUT' || new URL(request.url).searchParams.get('manage') === '1';
  if (owner && !requireAdmin(request, env)) return json({ error: 'Owner sign-in is required.' }, 401);
  const sql = getSql(env);
  if (!sql) return json({ error: 'Studio highlights are unavailable.' }, 503);

  try {
    if (method === 'GET') {
      const settings = await readSettings(sql);
      return json(owner ? settings : publicSettings(settings));
    }
    const settings = sanitize(await request.json().catch(() => null));
    if (!settings) return json({ error: 'Each slide needs a headline, message, or photo. Check any end dates and keep up to eight slides.' }, 400);
    await saveSettings(sql, settings);
    return json(settings);
  } catch (error) {
    if (error?.code === '42501') return json({ error: 'The studio_highlights table needs to be created in Neon.' }, 503);
    console.error('Studio highlights database request failed.');
    return json({ error: 'Studio highlights could not load or save. Please try again.' }, 500);
  }
}
