export async function createLoveNoteInvitation(sql, name) {
  const insert = () => sql`INSERT INTO love_note_invitations (recipient) VALUES (${name}) RETURNING token`;
  try {
    const [invitation] = await insert();
    return invitation;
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
  ]);
  const [invitation] = await insert();
  return invitation;
}
