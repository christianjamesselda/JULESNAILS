import { completionEmail } from './booking-email.js';
import { json, sendEmail } from './shared.js';

export async function ensureFeedbackTable(sql) {
  const [result] = await sql`SELECT to_regclass('appointment_feedback') IS NOT NULL AS ready`;
  if (result.ready) return;
  await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(764222)`,
    sql`CREATE TABLE IF NOT EXISTS appointment_feedback (
      appointment_id uuid PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
      token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
      public_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
      email_attempted_at timestamptz NOT NULL DEFAULT now(),
      email_sent_at timestamptz,
      email_error text,
      rating smallint CHECK (rating BETWEEN 1 AND 5),
      note text,
      paper text CHECK (paper IN ('blush','cream','lavender')),
      photo text NOT NULL DEFAULT '',
      consent boolean NOT NULL DEFAULT false,
      approved boolean NOT NULL DEFAULT false,
      submitted_at timestamptz
    )`,
    sql`DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conrelid='appointments'::regclass
            AND conname='appointments_status_check' AND pg_get_constraintdef(oid) LIKE '%completed%'
        ) THEN
          ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
          ALTER TABLE appointments ADD CONSTRAINT appointments_status_check
            CHECK (status IN ('pending','confirmed','cancelled','completed'));
        END IF;
      END $$`,
    sql`CREATE INDEX IF NOT EXISTS appointment_feedback_published
      ON appointment_feedback (submitted_at DESC, appointment_id DESC) WHERE approved AND consent`,
  ]);
}

export async function completeAppointment(sql, env, id, resend) {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: 'Invalid booking ID.' }, 400);
  }
  try { await ensureFeedbackTable(sql); }
  catch (error) {
    if (error?.code !== '42501') throw error;
    return json({ error: 'Completion setup is required. Run the Love Notes Wall section of schema.sql in Neon.' }, 503);
  }
  const [booking] = resend
    ? await sql`UPDATE appointment_feedback f SET email_attempted_at=now(), email_error=NULL
        FROM appointments a WHERE f.appointment_id=a.id AND a.id=${id}::uuid AND a.status='completed'
        AND f.email_attempted_at < now() - interval '2 minutes'
        RETURNING f.token, a.customer_name AS name, a.customer_email AS email,
          to_char(a.appointment_date,'YYYY-MM-DD') AS date, to_char(a.start_time,'HH24:MI') AS time`
    : await sql`WITH completed AS (
        UPDATE appointments SET status='completed'
        WHERE id=${id}::uuid AND status='confirmed'
          AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila' <= now()
        RETURNING id, customer_name, customer_email, appointment_date, start_time
      ), claimed AS (
        INSERT INTO appointment_feedback (appointment_id) SELECT id FROM completed
        RETURNING appointment_id, token
      )
      SELECT token, customer_name AS name, customer_email AS email,
        to_char(appointment_date,'YYYY-MM-DD') AS date, to_char(start_time,'HH24:MI') AS time
      FROM completed JOIN claimed ON completed.id=claimed.appointment_id`;
  if (!booking) return json({ error: resend
    ? 'This email cannot be retried yet. Wait two minutes before trying again.'
    : 'Only confirmed appointments that have started can be completed.' }, 409);
  return json({ status: 'completed', ...await deliverCompletion(sql, env, id, booking) });
}

export async function deliverCompletion(sql, env, id, booking) {
  const message = completionEmail(booking);
  let delivery;
  try {
    delivery = await sendEmail(env, booking.email, 'Appointment Completed — Thank You for Choosing Jules Nail Studio!', message.text, message.html);
  } catch {
    delivery = { emailSent: false, emailError: 'Email delivery could not be verified.' };
  }
  await sql`UPDATE appointment_feedback
    SET email_sent_at=CASE WHEN ${delivery.emailSent} THEN now() ELSE email_sent_at END,
      email_error=${delivery.emailSent ? null : delivery.emailError || 'Email delivery could not be verified.'}
    WHERE appointment_id=${id}::uuid`;
  return delivery;
}

export async function readCompletedFeedback(sql) {
  return sql`SELECT appointment_id AS "appointmentId", email_sent_at AS "sentAt", email_error AS "emailError",
    rating, note, consent, approved FROM appointment_feedback`;
}
