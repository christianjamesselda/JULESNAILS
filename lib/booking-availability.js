import { getSettings, availableStarts } from './shared.js';
import { appointmentMinutes } from './time.js';

function openStarts(date, settings, reserved, duration = appointmentMinutes) {
  return availableStarts(date, settings, duration).filter(time => {
    const start = Date.parse(`${date}T${time}:00+08:00`);
    return reserved.every(block => start >= block.end || start + duration * 60000 <= block.start);
  });
}

async function readReservations(sql, schedule, first, days, exclude) {
  const rows = await sql`SELECT to_char(a.appointment_date,'YYYY-MM-DD') AS date,
      to_char(a.start_time,'HH24:MI') AS time, ${schedule.duration('a')} AS duration
    FROM appointments a WHERE a.appointment_date >= ${first}::date - 1
      AND a.appointment_date <= ${first}::date + ${days}::interval
      AND ${schedule.occupied('a')} AND a.id IS DISTINCT FROM ${exclude ?? null}::uuid`;
  return rows.map(({ date, time, duration }) => {
    const start = Date.parse(`${date}T${time}:00+08:00`);
    return { start, end: start + duration * 60000 };
  });
}

export async function availableBookingStarts(sql, schedule, date, booking) {
  const [settings, reserved] = await Promise.all([
    getSettings(sql), readReservations(sql, schedule, date, '1 day', booking?.id),
  ]);
  return openStarts(date, settings, reserved, booking?.duration);
}

export async function availableDates(sql, schedule, month, booking = null) {
  const first = `${month}-01`;
  const [settings, reserved] = await Promise.all([
    getSettings(sql), readReservations(sql, schedule, first, '1 month', booking?.id),
  ]);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const dates = [];
  const day = new Date(`${first}T12:00:00Z`);
  while (day.toISOString().slice(0, 7) === month) {
    const date = day.toISOString().slice(0, 10);
    if (date >= today && openStarts(date, settings, reserved, booking?.duration)
      .some(time => date !== booking?.date || time !== booking?.time)) dates.push(date);
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}
