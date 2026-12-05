import { getSql, json, methodNotAllowed, requireAdmin } from '../../lib/shared.js';
import { privateBookingId } from '../../lib/booking-changes.js';
import { createLoveNoteInvitation, createSharedLoveNoteLink, getSharedLoveNoteLink, saveSharedLoveNote } from '../../lib/love-note-invitations.js';

const pageSize = 8;
const papers = ['blush', 'cream', 'lavender'];
const invitePrefix = 'invite-';
const sharedPrefix = 'share-';

async function readReviews(sql, owner, page) {
  const bookings = owner
    ? sql`SELECT f.appointment_id AS id, a.customer_name AS name, f.rating, f.note, f.paper,
        f.consent, f.approved, f.photo<>'' AS "hasPhoto", 'booking' AS source, NULL::text AS token,
        f.submitted_at AS listed_at
        FROM appointment_feedback f JOIN appointments a ON a.id=f.appointment_id
        WHERE f.submitted_at IS NOT NULL AND f.rating IS NOT NULL`
    : sql`SELECT public_id AS id, rating, note, paper, photo<>'' AS "hasPhoto", 'booking' AS source,
        submitted_at AS listed_at
        FROM appointment_feedback WHERE approved AND consent AND submitted_at IS NOT NULL`;
  const invitations = owner
    ? sql`SELECT public_id AS id, COALESCE(NULLIF(recipient, ''), 'Shared link') AS name, rating, note, paper, consent, approved,
        photo<>'' AS "hasPhoto", CASE WHEN recipient='' THEN 'shared' ELSE 'invitation' END AS source,
        CASE WHEN submitted_at IS NULL THEN ${invitePrefix} || token::text END AS token,
        COALESCE(submitted_at, created_at) AS listed_at
        FROM love_note_invitations WHERE submitted_at IS NULL OR rating IS NOT NULL`
    : sql`SELECT public_id AS id, rating, note, paper, photo<>'' AS "hasPhoto",
        CASE WHEN recipient='' THEN 'shared' ELSE 'invitation' END AS source,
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

async function changeLoveNoteLink(sql, body) {
  const shared = body.action.endsWith('shared-link');
  const deleting = body.action.startsWith('delete-');
  const prefix = shared ? sharedPrefix : invitePrefix;
  const token = typeof body.token === 'string' && body.token.startsWith(prefix) ? body.token.slice(prefix.length) : '';
  if (!privateBookingId.test(token)) return json({ error: 'Invalid Love Note link.' }, 400);
  const table = shared ? sql`love_note_shared_link` : sql`love_note_invitations`;
  const active = shared ? sql`id=1` : sql`recipient<>'' AND submitted_at IS NULL`;
  const [link] = deleting
    ? await sql`DELETE FROM ${table} WHERE token=${token}::uuid AND ${active} RETURNING token`
    : await sql`UPDATE ${table} SET token=gen_random_uuid() WHERE token=${token}::uuid AND ${active} RETURNING token`;
  if (!link) return json({ error: 'This link changed or was used. Check the current link and try again.' }, 409);
  return json({ token: deleting ? null : prefix + link.token });
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const owner = url.searchParams.has('owner');
  if (owner && !requireAdmin(request, env)) return json({ error: 'Owner sign-in required.' }, 401);
  const sql = getSql(env);
  if (!sql) return json({ error: 'The Love Notes Wall is temporarily unavailable.' }, 503);
  try {
    if (request.method === 'GET') {
      if (owner && url.searchParams.has('shared-link')) {
        const link = await getSharedLoveNoteLink(sql);
        return json({ token: link ? sharedPrefix + link.token : null });
      }
      const photoId = url.searchParams.get('photo');
      if (photoId !== null) {
        if (!privateBookingId.test(photoId)) return json({ error: 'Photo not found.' }, 404);
        const invited = ['invitation', 'shared'].includes(url.searchParams.get('source'));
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
      if (body?.action === 'create-shared-link') {
        const link = await createSharedLoveNoteLink(sql);
        return json({ token: sharedPrefix + link.token });
      }
      if (['replace-invite', 'replace-shared-link', 'delete-invite', 'delete-shared-link'].includes(body?.action)) {
        return await changeLoveNoteLink(sql, body);
      }
      if (typeof body?.id !== 'string' || !privateBookingId.test(body.id)) {
        return json({ error: 'Invalid review update.' }, 400);
      }
      const invited = ['invitation', 'shared'].includes(body.source);
      const key = invited ? sql`public_id` : sql`appointment_id`;
      const table = reviewTable(sql, invited);
      if (body.action === 'delete-review') {
        if (!invited && body.source !== 'booking') return json({ error: 'Invalid review source.' }, 400);
        // Keep the submission marker so an already used link cannot submit the deleted review again.
        const [deleted] = await sql`UPDATE ${table} SET rating=NULL, note=NULL, paper=NULL, photo='', consent=false, approved=false
          WHERE ${key}=${body.id}::uuid AND submitted_at IS NOT NULL RETURNING 1`;
        return deleted ? json({ deleted: true }) : json({ error: 'Review not found.' }, 404);
      }
      if (typeof body.approved !== 'boolean') return json({ error: 'Invalid review update.' }, 400);
      const [updated] = await sql`UPDATE ${table} SET approved=${body.approved}
        WHERE ${key}=${body.id}::uuid AND submitted_at IS NOT NULL AND rating IS NOT NULL
          AND (consent OR ${!body.approved}) RETURNING 1`;
      return updated ? json({ approved: body.approved }) : json({ error: 'This review cannot be published.' }, 409);
    }
    const link = typeof body?.token === 'string' ? body.token : '';
    const invited = link.startsWith(invitePrefix);
    const shared = link.startsWith(sharedPrefix);
    const token = link.slice(invited ? invitePrefix.length : shared ? sharedPrefix.length : 0);
    const invalidLink = () => json({ error: 'This Love Note link is no longer available. Ask Jules for the current link.' }, 404);
    if (!privateBookingId.test(token)) return invalidLink();
    const alreadySubmitted = invited ? 'This invitation has already been used.' : 'Feedback has already been submitted for this appointment.';
    if (shared && body.action === 'verify') {
      const activeLink = await getSharedLoveNoteLink(sql);
      return activeLink?.token === token ? json({ submitted: false, shared: true }) : invalidLink();
    }
    if (!shared) {
      const [feedback] = invited
        ? await sql`SELECT submitted_at IS NOT NULL AS submitted FROM love_note_invitations
            WHERE token=${token}::uuid AND recipient<>''`
        : await sql`SELECT f.submitted_at IS NOT NULL AS submitted FROM appointment_feedback f
            JOIN appointments a ON a.id=f.appointment_id WHERE f.token=${token}::uuid AND a.status='completed'`;
      if (!feedback) return invalidLink();
      if (body.action === 'verify') return json(feedback);
      if (feedback.submitted) return json({ error: alreadySubmitted }, 409);
    }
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
    if (shared) {
      const { submissionId } = body;
      if (typeof submissionId !== 'string' || !privateBookingId.test(submissionId)) {
        return json({ error: 'Please reopen your Love Note link and try again.' }, 400);
      }
      const saved = await saveSharedLoveNote(sql, token, submissionId, { rating, note: signedNote, paper, consent, photo });
      return saved ? json({ submitted: true }, 201) : invalidLink();
    }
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
      return json({ error: 'Love Note links need database setup. Run the Love Note invitations block in schema.sql.' }, 503);
    }
    return json({ error: 'The Love Notes Wall is temporarily unavailable.' }, 503);
  }
}
