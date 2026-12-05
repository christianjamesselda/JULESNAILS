async function saveWithInvitationSchema(sql, save) {
  try {
    return await save();
  } catch (error) {
    if (error?.code !== '42P01') throw error;
  }
  await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(764223)`,
    sql`CREATE TABLE IF NOT EXISTS love_note_invitations (
      public_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
      recipient text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      rating smallint CHECK (rating BETWEEN 1 AND 5),
      note text,
      paper text CHECK (paper IN ('blush','cream','lavender')),
      photo text NOT NULL DEFAULT '',
      consent boolean NOT NULL DEFAULT false,
      approved boolean NOT NULL DEFAULT false,
      submitted_at timestamptz
    )`,
    sql`CREATE INDEX IF NOT EXISTS love_note_invitations_published
      ON love_note_invitations (submitted_at DESC, public_id DESC) WHERE approved AND consent`,
    sql`CREATE TABLE IF NOT EXISTS love_note_shared_link (
      id integer PRIMARY KEY CHECK (id = 1),
      token uuid NOT NULL DEFAULT gen_random_uuid()
    )`,
  ]);
  return save();
}

export async function createLoveNoteInvitation(sql, name) {
  const [invitation] = await saveWithInvitationSchema(sql, () =>
    sql`INSERT INTO love_note_invitations (recipient) VALUES (${name}) RETURNING token`);
  return invitation;
}

export async function getSharedLoveNoteLink(sql) {
  try {
    const [link] = await sql`SELECT token FROM love_note_shared_link WHERE id=1`;
    return link;
  } catch (error) {
    if (error?.code !== '42P01') throw error;
    return null;
  }
}

export async function createSharedLoveNoteLink(sql) {
  const [link] = await saveWithInvitationSchema(sql, () => sql`INSERT INTO love_note_shared_link (id) VALUES (1)
    ON CONFLICT (id) DO UPDATE SET id=EXCLUDED.id RETURNING token`);
  return link;
}

export async function saveSharedLoveNote(sql, token, submissionId, { rating, note, paper, consent, photo }) {
  // A shared submission has no private recipient name. Lock the link so replacement and submission are ordered.
  const [saved] = await sql`WITH active_link AS (
      SELECT id FROM love_note_shared_link WHERE id=1 AND token=${token}::uuid FOR SHARE
    ) INSERT INTO love_note_invitations (token, recipient, rating, note, paper, consent, photo, submitted_at)
    SELECT ${submissionId}::uuid, '', ${rating}, ${note}, ${paper}, ${consent}, ${photo}, now() FROM active_link
    ON CONFLICT (token) DO UPDATE SET token=EXCLUDED.token WHERE love_note_invitations.recipient=''
    RETURNING 1`;
  return saved;
}
