import { json, requireAdmin, methodNotAllowed } from './shared.js';
import { privateBookingId } from './booking-changes.js';

const cookieName = '__Host-jules-visits';
function deviceKey(request) {
  const key = request.headers.get('cookie')?.match(/(?:^|; *)__Host-jules-visits=([^;]+)/)?.[1];
  return privateBookingId.test(key || '') ? key : null;
}

function cookie(key) {
  return cookieName + '=' + key + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + (key ? 31536000 : 0);
}

export async function withHistoryTable(sql, operation) {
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

export async function deviceBookings(sql, request, env) {
  const key = deviceKey(request);
  if (request.method === 'DELETE') {
    if (!requireAdmin(request, env)) return json({error:'Owner sign-in required.'},401);
    const {id} = await request.json().catch(()=>null) || {};
    if (!privateBookingId.test(id)) return json({error:'Invalid booking.'},400);
    await sql`DELETE FROM device_bookings WHERE appointment_id=${id}`;
    return json({ok:true});
  }
  if (request.method === 'POST') {
    if (request.headers.get('content-type') !== 'application/json' ||
        (await request.json().catch(()=>null))?.action !== 'forget') return json({error:'Invalid request.'},400);
    if (key) await sql`DELETE FROM device_bookings WHERE device_hash=encode(sha256(convert_to(${key},'UTF8')),'hex')`;
    const response = json({ok:true});
    response.headers.append('Set-Cookie', cookie(''));
    return response;
  }
  if (request.method !== 'GET') return methodNotAllowed('GET, POST, DELETE');
  if (!key) return json([]);
  // Never return the private appointment link, contact details or notes.
  return json(await sql`SELECT to_char(a.appointment_date,'YYYY-MM-DD') AS date,
    to_char(a.start_time,'HH24:MI') AS time, a.status
    FROM device_bookings d JOIN appointments a ON a.id=d.appointment_id
    WHERE d.device_hash=encode(sha256(convert_to(${key},'UTF8')),'hex')
    ORDER BY a.created_at DESC, a.id DESC LIMIT 30`);
}
