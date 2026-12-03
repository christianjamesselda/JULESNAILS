import { getSettings, availableStarts } from './shared.js';
import { appointmentMinutes, timeMinutes } from './time.js';

export function openStarts(date, settings, reserved) {
  return availableStarts(date, settings).filter(time =>
    reserved.every(start => Math.abs(start - timeMinutes(time)) >= appointmentMinutes));
}

export async function availableDates(sql, month, booking = null) {
  const first = `${month}-01`;
  const settings = await getSettings(sql);
  const reservations = await sql`SELECT to_char(appointment_date,'YYYY-MM-DD') AS date,
      to_char(start_time,'HH24:MI') AS time
    FROM appointments WHERE appointment_date >= ${first}::date
      AND appointment_date < ${first}::date + interval '1 month' AND status IN ('pending','confirmed')
      AND id IS DISTINCT FROM ${booking?.id ?? null}::uuid`;
  const reserved = new Map();
  for (const { date, time } of reservations) {
    if (!reserved.has(date)) reserved.set(date, []);
    reserved.get(date).push(timeMinutes(time));
  }
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const dates = [];
  const day = new Date(`${first}T12:00:00Z`);
  while (day.toISOString().slice(0, 7) === month) {
    const date = day.toISOString().slice(0, 10);
    if (date >= today && openStarts(date, settings, reserved.get(date) || []).some(time => date !== booking?.date || time !== booking?.time)) dates.push(date);
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}
