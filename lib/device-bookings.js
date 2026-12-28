import { json, methodNotAllowed } from './shared.js';
import { privateBookingId } from './booking-changes.js';

const cookieName = '__Host-jules-visits';
function deviceKey(request) {
  const key = request.headers.get('cookie')?.match(/(?:^|; *)__Host-jules-visits=([^;]+)/)?.[1];
  return privateBookingId.test(key || '') ? key : null;
}

function cookie(key) {
  return cookieName + '=' + key + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=31536000';
}

async function withHistoryTable(sql, operation) {
  try {
    return await operation();
  } catch (error) {
    if (error.code !== '42P01') throw error;
  }
  await sql`CREATE TABLE IF NOT EXISTS device_bookings (
    appointment_id uuid PRIMARY KEY REFERENCES appointments(id) ON DELETE CASCADE,
    device_hash text NOT NULL
  )`;
  await sql`CREATE INDEX IF NOT EXISTS device_bookings_by_device ON device_bookings(device_hash)`;
  return operation();
}

export async function rememberBooking(sql, request, id, response) {
  const key = deviceKey(request) || crypto.randomUUID();
  await withHistoryTable(sql, () => sql`INSERT INTO device_bookings(appointment_id, device_hash)
    VALUES (${id},encode(sha256(convert_to(${key},'UTF8')),'hex'))`);
  response.headers.append('Set-Cookie', cookie(key));
}

export async function deviceBookings(sql, request) {
  if (request.method !== 'GET') return methodNotAllowed('GET');
  const key = deviceKey(request);
  if (!key) return json([]);
  // Only the device that submitted the booking may retrieve its private ID.
  return json(await sql`SELECT a.id, to_char(a.appointment_date,'YYYY-MM-DD') AS date,
    to_char(a.start_time,'HH24:MI') AS time, a.status
    FROM device_bookings d JOIN appointments a ON a.id=d.appointment_id
    WHERE d.device_hash=encode(sha256(convert_to(${key},'UTF8')),'hex')
    ORDER BY a.created_at DESC, a.id DESC`);
}
