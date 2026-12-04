import { appointmentMinutes } from './time.js';

const initialized = new Map();

async function prepareSchedule(sql) {
  const [ready] = await sql`SELECT to_regclass('appointments_one_reserved_slot') IS NOT NULL AS enabled`;
  if (ready.enabled) return true;
  try {
    await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(764223)`,
      sql`DO $$
        BEGIN
          IF to_regclass('appointments_one_reserved_slot') IS NULL THEN
            ALTER TABLE appointments
              ADD COLUMN IF NOT EXISTS booking_kind text NOT NULL DEFAULT 'standard'
                CHECK (booking_kind IN ('standard','urgent','manual')),
              ADD COLUMN IF NOT EXISTS duration_minutes integer NOT NULL DEFAULT 180
                CHECK (duration_minutes BETWEEN 15 AND 720);
            CREATE UNIQUE INDEX appointments_one_reserved_slot ON appointments (appointment_date, start_time)
              WHERE status='confirmed' OR (status='pending' AND booking_kind<>'urgent');
            DROP INDEX IF EXISTS appointments_one_active_slot;
          END IF;
        END $$`,
    ]);
    return true;
  } catch (error) {
    if (error.code === '42501') return false;
    throw error;
  }
}

export async function bookingSchedule(sql, env) {
  let ready = initialized.get(env.DATABASE_URL);
  if (!ready) {
    ready = prepareSchedule(sql);
    initialized.set(env.DATABASE_URL, ready);
  }
  let enabled;
  try { enabled = await ready; }
  finally { if (!enabled) initialized.delete(env.DATABASE_URL); }

  // Aliases are fixed by the calling queries and never come from request parameters.
  const kind = alias => enabled ? sql.unsafe(`${alias}.booking_kind`) : sql`'standard'::text`;
  const duration = alias => enabled ? sql.unsafe(`${alias}.duration_minutes`) : sql`${appointmentMinutes}::integer`;
  const occupied = alias => sql`(${sql.unsafe(`${alias}.status`)}='confirmed'
    OR (${sql.unsafe(`${alias}.status`)}='pending' AND ${kind(alias)}<>'urgent'))`;
  const slotIsFree = (start, length, skip = sql`NULL::uuid`) => sql`NOT EXISTS (
    SELECT 1 FROM appointments AS other
    WHERE ${occupied('other')}
      AND other.id IS DISTINCT FROM ${skip}
      AND other.appointment_date BETWEEN (${start})::date - 1 AND (${start})::date + 1
      AND other.appointment_date + other.start_time < ${start} + make_interval(mins => ${length})
      AND other.appointment_date + other.start_time + make_interval(mins => ${duration('other')}) > ${start}
  )`;
  return { enabled, kind, duration, occupied, slotIsFree };
}

export async function scheduleWrite(sql, statement) {
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(764224)`,
    statement,
  ], { isolationLevel: 'ReadCommitted' });
  return rows;
}

export function bookingStart(date, time) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const day = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(`${date}T${time}:00+08:00`);
}
