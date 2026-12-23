import { getSql, sendEmail } from '../lib/shared.js';
import { bookingEmail } from '../lib/booking-email.js';
import { bookingSchedule } from '../lib/booking-schedule.js';

import { missed } from '../lib/chat-mail.js';
export default {
  async scheduled(_controller, env) {
    const sql = getSql(env);
    if (!sql) throw new Error('DATABASE_URL is required for booking reminders.');
    if (_controller.cron === '* * * * *') return missed(sql, env);
    const schedule = await bookingSchedule(sql, env);
    const candidates = await sql`SELECT id FROM appointments
      WHERE status = 'confirmed'
        AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila' > now()
        AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila' <= now() + interval '24 hours'
        AND NOT EXISTS (SELECT 1 FROM booking_reminders WHERE appointment_id = appointments.id)
      ORDER BY appointment_date, start_time LIMIT 25`;

    for (const { id } of candidates) {
      const [booking] = await sql`WITH claimed AS (
        INSERT INTO booking_reminders (appointment_id)
        SELECT id FROM appointments WHERE id = ${id}::uuid AND status = 'confirmed'
          AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila' > now()
          AND (appointment_date + start_time) AT TIME ZONE 'Asia/Manila' <= now() + interval '24 hours'
        ON CONFLICT DO NOTHING RETURNING appointment_id
      )
      SELECT a.id, a.customer_name AS name, a.customer_email AS email,
        to_char(a.appointment_date,'YYYY-MM-DD') AS date, to_char(a.start_time,'HH24:MI') AS time,
        ${schedule.duration('a')} AS duration
      FROM appointments a JOIN claimed ON a.id = claimed.appointment_id`;
      if (!booking) continue;

      // Keep the claim if delivery is uncertain so a later cron run cannot send a duplicate.
      const message = bookingEmail(booking, true, true);
      const result = await sendEmail(env, booking.email, 'Reminder: Your Jules Nail Studio appointment', message.text, message.html);
      if (result.emailSent) {
        await sql`UPDATE booking_reminders SET sent_at = now() WHERE appointment_id = ${id}::uuid`;
      } else {
        console.error('An appointment reminder could not be verified.');
      }
    }
  },
};
