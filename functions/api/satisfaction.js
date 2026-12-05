import { getSql, json, methodNotAllowed, requireAdmin } from '../../lib/shared.js';
import { privateBookingId } from '../../lib/booking-changes.js';
import { createLoveNoteInvitation } from '../../lib/love-note-invitations.js';

const pageSize = 8;
const papers = ['blush', 'cream', 'lavender'];
const invitePrefix = 'invite-';

async function readReviews(sql, owner, page) {
  const bookings = owner
    ? sql`SELECT f.appointment_id AS id, a.customer_name AS name, f.rating, f.note, f.paper,
        f.consent, f.approved, f.photo<>'' AS "hasPhoto", 'booking' AS source, NULL::text AS token,
        f.submitted_at AS listed_at
        FROM appointment_feedback f JOIN appointments a ON a.id=f.appointment_id
        WHERE f.submitted_at IS NOT NULL`
    : sql`SELECT public_id AS id, rating, note, paper, photo<>'' AS "hasPhoto", 'booking' AS source,
        submitted_at AS listed_at
        FROM appointment_feedback WHERE approved AND consent AND submitted_at IS NOT NULL`;
  const invitations = owner
    ? sql`SELECT public_id AS id, recipient AS name, rating, note, paper, consent, approved,
        photo<>'' AS "hasPhoto", 'invitation' AS source,
        CASE WHEN submitted_at IS NULL THEN ${invitePrefix} || token::text END AS token,
        COALESCE(submitted_at, created_at) AS listed_at
        FROM love_note_invitations`
    : sql`SELECT public_id AS id, rating, note, paper, photo<>'' AS "hasPhoto", 'invitation' AS source,
        submitted_at AS listed_at
        FROM love_note_invitations WHERE approved AND consent AND submitted_at IS NOT NULL`;
  const read = source => sql`SELECT * FROM (${source}) AS notes
    ORDER BY listed_at DESC, id DESC LIMIT ${pageSize + 1} OFFSET ${page * pageSize}`;
  try {
    return await read(sql`${bookings} UNION ALL ${invitations}`);
  } catch (error) {
    if (error?.code !== '42P01') throw error;
    const [tables] = await sql`SELECT to_regclass('appointment_feedback') IS NOT NULL AS bookings,
      to_regclass('love_note_invitations') IS NOT NULL AS invitations`;
    if (!tables.bookings && !tables.invitations) return [];
    if (tables.bookings && tables.invitations) return read(sql`${bookings} UNION ALL ${invitations}`);
    return read(tables.bookings ? bookings : invitations);
  }
}

function reviewTable(sql, invited) {
  return invited ? sql`love_note_invitations` : sql`appointment_feedback`;
}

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
        const invited = url.searchParams.get('source') === 'invitation';
        const key = owner && !invited ? sql`appointment_id` : sql`public_id`;
        const visibility = owner ? sql`` : sql`AND approved AND consent`;
        const [row] = await sql`SELECT photo FROM ${reviewTable(sql, invited)}
          WHERE ${key}=${photoId}::uuid AND photo<>'' AND submitted_at IS NOT NULL ${visibility}`;
        if (!row) return json({ error: 'Photo not found.' }, 404);
        const image = Uint8Array.from(atob(row.photo.split(',')[1]), byte => byte.charCodeAt(0));
        return new Response(image, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff' } });
      }
      const page = Number(url.searchParams.get('page') ?? 0);
      if (!Number.isInteger(page) || page < 0 || page > 10000) return json({ error: 'Invalid page.' }, 400);
      const rows = await readReviews(sql, owner, page);
      return json({ reviews: rows.slice(0, pageSize).map(({ listed_at, ...review }) => review), hasMore: rows.length > pageSize });
    }
    if (request.method !== 'POST') return methodNotAllowed('GET, POST');
    const body = await request.json().catch(() => null);
    if (owner) {
      if (body?.action === 'create-invite') {
        const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
        if (!name || name.length > 100) return json({ error: 'Enter a client name of up to 100 characters.' }, 400);
        const invitation = await createLoveNoteInvitation(sql, name);
        return json({ token: invitePrefix + invitation.token }, 201);
      }
      if (typeof body?.id !== 'string' || !privateBookingId.test(body.id) || typeof body.approved !== 'boolean') {
        return json({ error: 'Invalid review update.' }, 400);
      }
      const invited = body.source === 'invitation';
      const key = invited ? sql`public_id` : sql`appointment_id`;
      const [updated] = await sql`UPDATE ${reviewTable(sql, invited)} SET approved=${body.approved}
        WHERE ${key}=${body.id}::uuid AND submitted_at IS NOT NULL AND (consent OR ${!body.approved}) RETURNING 1`;
      return updated ? json({ approved: body.approved }) : json({ error: 'This review cannot be published.' }, 409);
    }
    const link = typeof body?.token === 'string' ? body.token : '';
    const invited = link.startsWith(invitePrefix);
    const token = invited ? link.slice(invitePrefix.length) : link;
    if (!privateBookingId.test(token)) return json({ error: 'This feedback link is invalid.' }, 404);
    const [feedback] = invited
      ? await sql`SELECT submitted_at IS NOT NULL AS submitted FROM love_note_invitations WHERE token=${token}::uuid`
      : await sql`SELECT f.submitted_at IS NOT NULL AS submitted FROM appointment_feedback f
          JOIN appointments a ON a.id=f.appointment_id WHERE f.token=${token}::uuid AND a.status='completed'`;
    if (!feedback) return json({ error: 'This feedback link is invalid.' }, 404);
    if (body.action === 'verify') return json(feedback);
    const alreadySubmitted = invited ? 'This invitation has already been used.' : 'Feedback has already been submitted for this appointment.';
    if (feedback.submitted) return json({ error: alreadySubmitted }, 409);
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
    const [saved] = await sql`UPDATE ${reviewTable(sql, invited)} SET rating=${rating}, note=${signedNote}, paper=${paper},
      consent=${consent}, photo=${photo}, submitted_at=now()
      WHERE token=${token}::uuid AND submitted_at IS NULL RETURNING 1`;
    return saved ? json({ submitted: true }, 201) : json({ error: alreadySubmitted }, 409);
  } catch (error) {
    if (error?.code === '42P01') {
      if (url.searchParams.has('photo')) return json({ error: 'Photo not found.' }, 404);
      if (!owner && request.method === 'POST') return json({ error: 'This feedback link is invalid.' }, 404);
    }
    if (owner && error?.code === '42501') {
      return json({ error: 'Love Note invitations need database setup. Run the invitations block in schema.sql.' }, 503);
    }
    return json({ error: 'The Love Notes Wall is temporarily unavailable.' }, 503);
  }
}
