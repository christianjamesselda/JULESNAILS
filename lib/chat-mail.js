import { sendEmail } from './shared.js';
const site = 'https://julesnails.shop';
export async function chatMail(env, email, name, mode, token) {
  const owner = mode === 'owner',
    verify = mode === 'verify';
  const subject = verify
    ? 'Open your private Jules Nail Studio chat'
    : owner
      ? 'Unread client messages'
      : 'You have a new message from Jules Nail Studio 💌';
  const url =
    site +
    (verify
      ? '/#verify=' + token
      : owner
        ? '/#inbox'
        : token
          ? '/booking-status.html#' + token + '/chat'
          : '/#chat');
  const action = verify ? 'Verify email and chat' : 'View Message';
  const body = verify
    ? 'Use this private link within 15 minutes. If you did not request it, ignore this email.'
    : owner
      ? 'A client is waiting for your reply. Sign in to Messages to continue.'
      : 'Jules sent you a new message' +
        (mode === 'booking' ? ' regarding your nail appointment.' : ' about your inquiry.') +
        ' You can continue your conversation, send nail inspiration' +
        (mode === 'booking' ? ', or check your latest appointment updates.' : ' or ask about designs.') +
        ' We can’t wait to create something beautiful for you!';
  const hello = 'Hi ' + name + ',';
  return sendEmail(
    env,
    email,
    subject,
    [hello, body, action + ' ' + url, 'With love, Jules Nail Studio'].join('\n\n'),
    `<div style="max-width:510px;margin:auto;background:#fff5f7;color:#573943;padding:26px;font:16px/1.6 Georgia"><h2>Jules Nail Studio</h2>${hello.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}<p>${body}</p><a style="display:inline-block;background:#88435c;color:white;padding:12px 20px;border-radius:26px" href="${url}">${action}</a><p>With love,<br>Jules Nail Studio</p></div>`,
  );
}
export async function missed(sql, env) {
  await sql.transaction([
    sql`DELETE FROM chat_keys WHERE expires<now()`,
    sql`DELETE FROM chat_limits WHERE expires<now()`,
    sql`DELETE FROM chat_images WHERE message IS NULL AND created<now()-interval '24 hours'`,
  ]);
  // Expire unbooked browser-only chats in small batches. Booking identities never match.
  const stale = await sql`SELECT t.id FROM chat_threads t WHERE t.email LIKE 'guest:%' AND t.email NOT LIKE '%@%'
    AND t.updated<now()-interval '7 days' AND NOT EXISTS(SELECT FROM chat_keys k WHERE k.email=t.email)
    ORDER BY updated LIMIT 20`;
  if (stale.length) {
    const ids = stale.map((t) => t.id);
    const guests = sql`SELECT id FROM chat_threads WHERE id=ANY(${ids}::uuid[]) AND email LIKE 'guest:%' AND email NOT LIKE '%@%'`;
    await sql.transaction([
      sql`${guests} FOR UPDATE`,
      sql`DELETE FROM chat_images WHERE thread IN (${guests})`,
      sql`DELETE FROM chat_messages WHERE thread IN (${guests})`,
      sql`DELETE FROM chat_threads WHERE id IN (${guests})`,
    ]);
  }
  const rows =
    await sql`WITH batch AS (SELECT thread,studio FROM chat_participants WHERE due<=now() ORDER BY due LIMIT 10 FOR UPDATE SKIP LOCKED)
 UPDATE chat_participants p SET due=now()+interval '10 minutes' FROM batch b, chat_threads t
 WHERE p.thread=b.thread AND p.studio=b.studio AND t.id=b.thread
 RETURNING p.thread,p.studio,t.email,t.name,exists(select from chat_bookings c where c.thread=p.thread) booked,p.seen`;
  for (const r of rows) {
    const [pending] =
      await sql`SELECT due FROM chat_participants WHERE thread=${r.thread} AND studio=${r.studio} AND seen=${r.seen} AND due IS NOT NULL`;
    if (!pending) continue;
    const booking = !r.email.includes('@') && r.email.startsWith('booking:') ? r.email.slice(8) : null;
    if (!r.studio && booking) {
      const [contact] = await sql`SELECT customer_email FROM appointments WHERE id=${booking}`;
      r.email = contact?.customer_email;
    }
    if (!r.studio && (!r.email || !r.email.includes('@'))) {
      await sql`UPDATE chat_participants SET due=null WHERE thread=${r.thread} AND NOT studio`;
      continue;
    }
    const result = r.studio
      ? await chatMail(env, env.JULIA_EMAIL, 'Jules', 'owner')
      : await chatMail(env, r.email, r.name, r.booked || booking ? 'booking' : 'inquiry', booking);
    if (result.emailSent)
      await sql`UPDATE chat_participants SET notified=true,due=null WHERE thread=${r.thread} AND studio=${r.studio} AND seen=${r.seen}`;
  }
}
