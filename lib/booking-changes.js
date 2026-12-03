export const privateBookingId = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

export async function ensureBookingChanges(sql) {
  await sql`CREATE TABLE IF NOT EXISTS booking_changes (
    appointment_id uuid PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
    id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    original_date date NOT NULL,
    original_time time NOT NULL,
    requested_date date,
    requested_time time,
    photo_name text NOT NULL DEFAULT '',
    photo_data text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  )`;
}

export async function readBookingChanges(sql, id = null) {
  try {
    return await sql`SELECT appointment_id AS "appointmentId", id,
        to_char(original_date,'YYYY-MM-DD') AS "originalDate", to_char(original_time,'HH24:MI') AS "originalTime",
        to_char(requested_date,'YYYY-MM-DD') AS date, to_char(requested_time,'HH24:MI') AS time,
        photo_name AS "photoName", photo_data AS "photoData"
      FROM booking_changes WHERE (${id}::uuid IS NULL OR appointment_id=${id}::uuid)`;
  } catch (error) {
    if (error?.code === '42P01') return [];
    throw error;
  }
}
