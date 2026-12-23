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
  const url = site + (verify ? '/#verify=' + token : owner ? '/#inbox' : '/#chat');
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
  const rows =
    await sql`WITH batch AS (SELECT thread,studio FROM chat_participants WHERE due<=now() ORDER BY due LIMIT 10 FOR UPDATE SKIP LOCKED)
 UPDATE chat_participants p SET due=now()+interval '10 minutes' FROM batch b, chat_threads t
 WHERE p.thread=b.thread AND p.studio=b.studio AND t.id=b.thread
 RETURNING p.thread,p.studio,t.email,t.name,exists(select from chat_bookings c where c.thread=p.thread) booked,p.seen`;
  for (const r of rows) {
    const [pending] =
      await sql`SELECT due FROM chat_participants WHERE thread=${r.thread} AND studio=${r.studio} AND seen=${r.seen} AND due IS NOT NULL`;
    if (!pending) continue;
    const result = r.studio
      ? await chatMail(env, env.JULIA_EMAIL, 'Jules', 'owner')
      : await chatMail(env, r.email, r.name, r.booked ? 'booking' : 'inquiry');
    if (result.emailSent)
      await sql`UPDATE chat_participants SET notified=true,due=null WHERE thread=${r.thread} AND studio=${r.studio} AND seen=${r.seen}`;
  }
}
