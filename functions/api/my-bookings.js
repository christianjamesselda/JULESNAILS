import { getSql, json } from '../../lib/shared.js';
import { deviceBookings } from '../../lib/device-bookings.js';

export async function onRequest({request,env}) {
  try {
    return await deviceBookings(getSql(env),request,env);
  } catch {
    return json({error:'Could not load your bookings. Try again.'},503);
  }
}
