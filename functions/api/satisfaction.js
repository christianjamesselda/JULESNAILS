import { getSql, json, methodNotAllowed, requireAdmin } from '../../lib/shared.js';
import { privateBookingId } from '../../lib/booking-changes.js';

const pageSize = 8;
const papers = ['blush', 'cream', 'lavender'];

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const owner = url.searchParams.has('owner');
  if (owner && !requireAdmin(request, env)) return json({ error: 'Owner sign-in required.' }, 401);
  const sql = getSql(env);
  if (!sql) return json({ error: 'The Love Notes Wall is temporarily unavailable.' }, 503);
  try {
    if (request.method === 'GET') {
      const photoId = url.searchParams.get('photo');
      if (photoId !== null) {
        if (!privateBookingId.test(photoId)) return json({ error: 'Photo not found.' }, 404);
        const [row] = owner
          ? await sql`SELECT photo FROM appointment_feedback WHERE appointment_id=${photoId}::uuid AND photo<>''`
          : await sql`SELECT photo FROM appointment_feedback WHERE public_id=${photoId}::uuid AND approved AND consent AND photo<>''`;
        if (!row) return json({ error: 'Photo not found.' }, 404);
        const image = Uint8Array.from(atob(row.photo.split(',')[1]), byte => byte.charCodeAt(0));
        return new Response(image, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff' } });
      }
      const page = Number(url.searchParams.get('page') ?? 0);
      if (!Number.isInteger(page) || page < 0 || page > 10000) return json({ error: 'Invalid page.' }, 400);
      const rows = owner
        ? await sql`SELECT f.appointment_id AS id, a.customer_name AS name, f.rating, f.note, f.paper,
            f.consent, f.approved, f.photo<>'' AS "hasPhoto"
            FROM appointment_feedback f JOIN appointments a ON a.id=f.appointment_id
            WHERE f.submitted_at IS NOT NULL
            ORDER BY f.submitted_at DESC, f.appointment_id DESC LIMIT ${pageSize + 1} OFFSET ${page * pageSize}`
        : await sql`SELECT public_id AS id, rating, note, paper, photo<>'' AS "hasPhoto"
            FROM appointment_feedback WHERE approved AND consent AND submitted_at IS NOT NULL
            ORDER BY submitted_at DESC, appointment_id DESC LIMIT ${pageSize + 1} OFFSET ${page * pageSize}`;
      return json({ reviews: rows.slice(0, pageSize), hasMore: rows.length > pageSize });
    }
    if (request.method !== 'POST') return methodNotAllowed('GET, POST');
    const body = await request.json().catch(() => null);
    if (owner) {
      if (!privateBookingId.test(body?.id ?? '') || typeof body.approved !== 'boolean') {
        return json({ error: 'Invalid review update.' }, 400);
      }
      const [updated] = await sql`UPDATE appointment_feedback SET approved=${body.approved}
        WHERE appointment_id=${body.id}::uuid AND submitted_at IS NOT NULL AND (consent OR ${!body.approved})
        RETURNING appointment_id`;
      return updated ? json({ approved: body.approved }) : json({ error: 'This review cannot be published.' }, 409);
    }
    const token = body?.token;
    if (typeof token !== 'string' || !privateBookingId.test(token)) return json({ error: 'This feedback link is invalid.' }, 404);
    const [booking] = await sql`SELECT f.submitted_at IS NOT NULL AS submitted FROM appointment_feedback f
      JOIN appointments a ON a.id=f.appointment_id WHERE f.token=${token}::uuid AND a.status='completed'`;
    if (!booking) return json({ error: 'This feedback link is invalid.' }, 404);
    if (body.action === 'verify') return json(booking);
    if (booking.submitted) return json({ error: 'Feedback has already been submitted for this appointment.' }, 409);
    const { rating, paper, consent, photo = '', signature = '' } = body;
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (body.action !== 'submit' || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
        !note || note.length > 1200 || typeof signature !== 'string' || signature.length > 40 ||
        !papers.includes(paper) || typeof consent !== 'boolean' ||
        typeof photo !== 'string' || photo.length > 2_000_000 ||
        (photo && (photo.length % 4 !== 3 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(photo)))) {
      return json({ error: 'Check your rating, note, and optional photo.' }, 400);
    }
    const signOff = signature.trim().replace(/\s+/g, ' ');
    const signedNote = signOff ? `${note}\n\n— ${signOff}` : note;
    const [saved] = await sql`UPDATE appointment_feedback SET rating=${rating}, note=${signedNote}, paper=${paper},
      consent=${consent}, photo=${photo}, submitted_at=now()
      WHERE token=${token}::uuid AND submitted_at IS NULL RETURNING appointment_id`;
    return saved ? json({ submitted: true }, 201) : json({ error: 'Feedback has already been submitted for this appointment.' }, 409);
  } catch (error) {
    if (error?.code === '42P01' && request.method === 'GET' && !url.searchParams.has('photo')) {
      return json({ reviews: [], hasMore: false });
    }
    return json({ error: 'The Love Notes Wall is temporarily unavailable.' }, 503);
  }
}
