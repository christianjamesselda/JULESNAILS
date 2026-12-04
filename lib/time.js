export const appointmentMinutes = 180;

export function timeMinutes(time) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function formatTime(time, offset = 0) {
  const minutes = (timeMinutes(time) + offset) % (24 * 60);
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return [hours && `${hours} ${hours === 1 ? 'hour' : 'hours'}`, remaining && `${remaining} min`].filter(Boolean).join(' ');
}
