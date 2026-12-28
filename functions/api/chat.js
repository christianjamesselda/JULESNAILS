import { getSql, json, requireAdmin } from '../../lib/shared.js';
import { chatMail } from '../../lib/chat-mail.js';
import { push, deliverAlert } from '../../lib/phone-alerts.js';

// Use the shorter greeting on existing installations without changing custom copy.
function chatConfig(config) {
  const original = "Hi, lovely! ♡ Welcome to Jules Nail Studio! Have a nail design in mind? Feel free to send your inspiration photos or ask me anything about your appointment. I'll get back to you as soon as I can.";
  if (config?.welcome?.trim().replace(/\s+/g, ' ') === original)
    return { ...config, welcome: 'Hi, lovely! ♡ How can I help you today?' };
  return config;
}

const hash = async (s) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');
const invalid = () => json({ error: 'Check your message, photos or booking details.' }, 400);
const denied = () => json({ error: 'Verify your email or sign in again.' }, 401);
const busy = () => json({ error: 'Please wait before trying again.' }, 429);
async function limit(sql, key, max, seconds = 60) {
  const bucket = await hash(key + ':' + Math.floor(Date.now() / 1000 / seconds));
  const [r] =
    await sql`INSERT INTO chat_limits VALUES(${bucket},1,now()+interval '1 hour') ON CONFLICT(bucket) DO UPDATE SET hits=chat_limits.hits+1 RETURNING hits`;
  return r.hits <= max;
}
async function threadFor(sql, email, name) {
  const [r] =
    await sql`INSERT INTO chat_threads(email,name) VALUES(${email},${name}) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING id`;
  await sql`INSERT INTO chat_participants(thread,studio) VALUES(${r.id},true),(${r.id},false) ON CONFLICT DO NOTHING`;
  return r.id;
}
// The media URL also requires the matching client session or owner credential.
async function mediaUrl(secret, id, owner, expires) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode([id, owner, expires].join(':')));
  return (
    '/api/chat?expires=' +
    expires +
    '&signature=' +
    encodeURIComponent(btoa(String.fromCharCode(...new Uint8Array(mac))))
  );
}
// Canvas normalizes all inputs to baseline JPEG. Check segment boundaries and dimensions.
function jpeg(s, max, edge) {
  if (typeof s !== 'string' || s.length > max || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s))
    return false;
  const b = atob(s.slice(23)),
    u = (i) => b.charCodeAt(i),
    word = (i) => u(i) * 256 + u(i + 1);
  if (word(0) !== 65496 || word(b.length - 2) !== 65497) return false;
  let frame = false;
  for (let i = 2; i < b.length - 2;) {
    if (u(i++) !== 255) return false;
    const marker = u(i++),
      size = word(i);
    if (!size || size < 2 || i + size > b.length - 2) return false;
    if (marker === 192)
      frame =
        size >= 11 &&
        u(i + 2) === 8 &&
        word(i + 3) > 0 &&
        word(i + 5) > 0 &&
        Math.max(word(i + 3), word(i + 5)) <= edge;
    if (marker === 218) return frame && i + size < b.length - 2;
    i += size;
  }
  return false;
}
export async function onRequest(ctx) {
  try {
    return await handle(ctx, getSql(ctx.env));
  } catch (e) {
    console.error('Chat request failed', e.code || e.name);
    return json({ error: 'Chat unavailable. Please retry.' }, 503);
  }
}
export async function handle({ request: req, env, waitUntil }, sql) {
  if (req.method !== 'POST' || req.headers.get('content-type') !== 'application/json' || !sql)
    return invalid();
  if (Number(req.headers.get('content-length')) > 4500000) return invalid();
  const b = await req.json(),
    a = b.action,
    owner = requireAdmin(req, env);
  if (req.headers.has('x-admin-key') && !owner) return denied();
  if (a === 'guest' && !owner) {
    const old = req.headers.get('cookie')?.match(/(?:^|; )__Host-jules=([^;]+)/)?.[1];
    if (old && !b.fresh) {
      const [known] =
        await sql`SELECT 1 FROM chat_keys WHERE hash=${await hash(old)} AND session AND expires>now()`;
      if (known) return json({ ok: true });
    }
    if (!(await limit(sql, 'guest:' + req.headers.get('cf-connecting-ip'), 12, 3600))) return busy();
    const key = crypto.randomUUID(),
      email = 'guest:' + crypto.randomUUID(),
      name = 'Guest ' + email.slice(6, 10).toUpperCase();
    await threadFor(sql, email, name);
    await sql`INSERT INTO chat_keys(hash,email,name,session,expires) VALUES(${await hash(key)},${email},${name},true,now()+interval '7 days')`;
    const res = json({ ok: true });
    res.headers.set(
      'Set-Cookie',
      '__Host-jules=' + key + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000',
    );
    return res;
  }
  if (a === 'verify') {
    const key = crypto.randomUUID();
    const [r] =
      await sql`UPDATE chat_keys SET hash=${await hash(key)},session=true,expires=now()+interval '30 days' WHERE hash=${await hash(b.token)} AND NOT session AND expires>now() RETURNING email,name`;
    if (!r) return denied();
    await threadFor(sql, r.email, r.name);
    const res = json({ ok: true });
    res.headers.set(
      'Set-Cookie',
      '__Host-jules=' + key + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000',
    );
    return res;
  }
  if (a === 'login') {
    const email = String(b.email || '')
        .trim()
        .toLowerCase(),
      name = String(b.name || '').trim();
    if (
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
      email.length > 120 ||
      !name ||
      name.length > 80
    )
      return invalid();
    if (
      !(await limit(sql, 'ip' + req.headers.get('cf-connecting-ip'), 12, 900)) ||
      !(await limit(sql, 'email' + email, 3, 900))
    )
      return busy();
    const token = crypto.randomUUID();
    await sql`INSERT INTO chat_keys(hash,email,name,expires) VALUES(${await hash(token)},${email},${name},now()+interval '15 minutes')`;
    return (await chatMail(env, email, name, 'verify', token)).emailSent
      ? json({ ok: true })
      : json({ error: 'Unable to send verification email. Try again later.' }, 503);
  }
  let id = b.id || null;
  if (a === 'delete-thread') {
    if (!owner) return denied();
    if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) || b.confirm !== id)
      return invalid();
    // chat_send takes the same lock. Delete dependent images before messages,
    // and revoke the chat sessions without touching appointments or feedback.
    const results = await sql.transaction([
      sql`SELECT id FROM chat_threads WHERE id=${id} FOR UPDATE`,
      sql`DELETE FROM chat_images WHERE thread=${id}`,
      sql`DELETE FROM chat_messages WHERE thread=${id}`,
      sql`DELETE FROM chat_keys WHERE email=(SELECT email FROM chat_threads WHERE id=${id})`,
      sql`DELETE FROM chat_threads WHERE id=${id} RETURNING id`,
    ]);
    return json({deleted: results[4].length > 0});
  }
  // A private appointment link only grants its isolated thread, never an email history.
  let scoped = null;
  if (b.booking && (!owner || a === 'open')) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.booking)) return invalid();
    const [appt] = await sql`SELECT a.id,a.customer_name,t.id linked,v.id verified FROM appointments a
      LEFT JOIN chat_threads t ON t.email='booking:'||a.id::text
      LEFT JOIN chat_threads v ON v.email=lower(trim(a.customer_email)) WHERE a.id=${b.booking}`;
    if (!appt) return denied();
    scoped = appt.linked;
    if (!scoped && !appt.verified && (a === 'open' || (a === 'sync' && b.start && !id)))
      scoped = await threadFor(sql, 'booking:' + appt.id, appt.customer_name);
    if (scoped) {
      if (owner) return json({ id: scoped });
      if (id && id !== scoped) return denied();
      id = scoped;
      if (a === 'logout') return denied();
    }
  }
  if (!owner && !scoped) {
    const key = req.headers.get('cookie')?.match(/(?:^|; )__Host-jules=([^;]+)/)?.[1];
    if (!key) return denied();
    const [r] =
      await sql`SELECT t.id,t.email FROM chat_keys k JOIN chat_threads t USING(email) WHERE k.hash=${await hash(key)} AND session AND expires>now()`;
    if (!r || (id && id !== r.id)) return denied();
    id = r.id;
    if (a === 'logout') {
      await sql.transaction([
        sql`DELETE FROM chat_keys WHERE email=${r.email}`,
        sql`DELETE FROM chat_push WHERE thread=${id}`,
      ]);
      return json({});
    }
    if (b.booking) {
      const [match] = await sql`SELECT 1 FROM chat_bookings WHERE thread=${id} AND id=${b.booking}`;
      if (!match) return denied();
    }
  }
  if (owner && a === 'open') {
    const [r] =
      await sql`SELECT customer_name,lower(trim(customer_email)) email FROM appointments WHERE id=${b.booking}`;
    return r ? json({ id: await threadFor(sql, r.email, r.customer_name) }) : invalid();
  }
  if (a === 'phone-check') {
    if (typeof b.endpoint !== 'string' || b.endpoint.length > 3000) return invalid();
    const [row] = await sql`SELECT subscription FROM chat_push WHERE endpoint=${b.endpoint}
      AND thread IS NOT DISTINCT FROM ${owner ? null : id}::uuid`;
    if (!row) return json({result:'expired'});
    if (!(await limit(sql, 'phone-check:' + b.endpoint, 3, 300))) return busy();
    const result = await deliverAlert(sql,env,row.subscription,owner ? 'check-owner' : 'check-client');
    return json({result});
  }
  if (a === 'unsubscribe') {
    if (typeof b.endpoint !== 'string' || b.endpoint.length > 3000) return invalid();
    await sql`DELETE FROM chat_push WHERE endpoint=${b.endpoint}
      AND thread IS NOT DISTINCT FROM ${owner ? null : id}::uuid`;
    return json({ok:true});
  }
  if (a === 'subscribe') {
    const s = b.subscription;
    if (!s?.keys?.auth || !s.keys.p256dh || typeof s.endpoint !== 'string') return invalid();
    let url;
    try { url = new URL(s.endpoint); } catch { return invalid(); }
    if (
      !/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/.test(
        url.origin,
      ) ||
      url.username ||
      url.password ||
      JSON.stringify(s).length > 3000
    )
      return invalid();
    const saved = await sql`INSERT INTO chat_push VALUES(${s.endpoint},${JSON.stringify({...s, preview:b.preview === true})}::jsonb,${owner ? null : id})
      ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription
      WHERE chat_push.thread IS NOT DISTINCT FROM excluded.thread RETURNING endpoint`;
    if (!saved.length) return json({error:'This subscription belongs to a different conversation.'},409);
    return json({});
  }
  if (owner && a === 'config') return json(chatConfig((await sql`SELECT * FROM chat_config`)[0]));
  if (owner && a === 'settings') {
    if (
      typeof b.welcome !== 'string' ||
      !b.welcome.trim() ||
      JSON.stringify(b).length > 30000 ||
      ![b.quick, b.starters].every(
        (x) => Array.isArray(x) && x.every((s) => typeof s === 'string' && s.length <= 3000),
      )
    )
      return invalid();
    await sql`UPDATE chat_config SET welcome=${b.welcome},quick=${JSON.stringify(b.quick)}::jsonb,starters=${JSON.stringify(b.starters)}::jsonb`;
    return json({});
  }
  const associations = sql`(SELECT c.* FROM chat_bookings c WHERE NOT EXISTS
    (SELECT FROM chat_threads s WHERE s.email='booking:'||c.id::text)
    UNION ALL SELECT t.id,a.id,a.booking_kind,a.status,to_char(a.appointment_date,'Mon DD, YYYY'),
    to_char(a.start_time,'FMHH12:MI AM'),a.created_at FROM appointments a
    JOIN chat_threads t ON t.email='booking:'||a.id::text)`;
  const contact = sql`CASE WHEN t.email LIKE 'guest:%' THEN '' WHEN t.email LIKE 'booking:%' THEN
     (SELECT customer_email FROM appointments WHERE 'booking:'||id::text=t.email) ELSE t.email END`;
  if (owner && a === 'list') {
    return json(
      await sql`SELECT t.id,t.name,${contact} email,t.archived,t.updated,m.body,m.id last,m.studio,
 exists(select from chat_images i where i.thread=t.id and i.message=m.id) photo,
 (select count(*)::int from chat_messages where thread=t.id and not studio and id>p.seen) unread,
 (select json_agg(status order by created_at desc) from ${associations} bookings where thread=t.id) statuses
 FROM chat_threads t JOIN chat_participants p ON p.thread=t.id AND p.studio
 LEFT JOIN LATERAL (select * from chat_messages where thread=t.id order by id desc limit 1)m ON true WHERE m.id IS NOT NULL OR t.email NOT LIKE 'guest:%' ORDER BY t.updated DESC`,
    );
  }
  if (!id) return invalid();
  const maxImages = Math.max(1, Math.min(5, Math.trunc(Number(env.CHAT_MAX_IMAGES) || 5)));
  const maxMB = Math.max(1, Math.min(10, Number(env.CHAT_MAX_MB) || 10));
  if (owner && a === 'notes') {
    await sql`UPDATE chat_threads SET notes=${String(b.notes).slice(0, 5000)},archived=${!!b.archived} WHERE id=${id}`;
    return json({});
  }
  if (owner && a === 'reference') {
    const rows =
      await sql`UPDATE appointments a SET reference_data=i.photo,reference_name='Jules chat.jpg' FROM chat_images i,${associations} c WHERE c.id=a.id AND a.id=${b.booking} AND c.thread=${id} AND i.thread=c.thread AND i.id=${b.image} AND i.message IS NOT NULL RETURNING a.id`;
    return rows.length ? json({}) : invalid();
  }
  if (a === 'typing') {
    if (await limit(sql, 'typing' + id + owner, 40))
      await sql`UPDATE chat_participants SET typing=now() WHERE thread=${id} AND studio=${owner}`;
    return json({});
  }
  if (a === 'upload') {
    if (!owner && !(await limit(sql, 'uploads:' + req.headers.get('cf-connecting-ip'), 40, 3600)))
      return busy();
    if (!(await limit(sql, 'photos' + id + owner, 20))) return busy();
    if (
      !jpeg(b.photo, Math.min(4100000, Math.ceil((maxMB * 1048576 * 4) / 3) + 28), 2200) ||
      !jpeg(b.preview, 180000, 360)
    )
      return invalid();
    const [r] =
      await sql`INSERT INTO chat_images(thread,studio,photo,preview) VALUES(${id},${owner},${b.photo},${b.preview}) RETURNING id`;
    return json(r);
  }
  if (a === 'image') {
    const url = new URL(req.url);
    const expires = Number(url.searchParams.get('expires'));
    if (!Number.isSafeInteger(expires) || expires < Date.now()) return denied();
    const [key] = await sql`SELECT secret FROM chat_signing`;
    if (url.pathname + url.search !== (await mediaUrl(key.secret, id, owner, expires))) return denied();
    const [r] =
      await sql`SELECT CASE WHEN ${!!b.full} THEN photo ELSE preview END src FROM chat_images WHERE thread=${id} AND id=${b.image} AND message IS NOT NULL`;
    return r ? json(r) : denied();
  }
  if (a === 'send') {
    if (!(await limit(sql, 'send' + id + owner, 30))) return busy();
    if (
      typeof b.body !== 'string' ||
      b.body.length > 3000 ||
      !Array.isArray(b.images) ||
      b.images.length > maxImages ||
      (!b.body.trim() && !b.images.length)
    )
      return invalid();
    const [r] =
      await sql`SELECT chat_send(${id},${owner},${b.nonce},${b.body.trim()},${b.reply || null},${b.images}::uuid[],${Number(env.CHAT_DELAY_MINUTES) || 5}) mid`;
    if (r.mid && env.VAPID_PRIVATE_KEY) {
      const sending = push(sql, env, id, owner, b.body.trim(), r.mid).catch(e => {
        console.warn('Chat push lookup failed', e.name);
        return 'failed';
      });
      waitUntil(sending);
      if (owner) {
        // Do not block a saved reply on a slow or unavailable push provider.
        const phone = await Promise.race([sending, new Promise(resolve => setTimeout(() => resolve('pending'), 1500))]);
        return json({ok:true, phone});
      }
    }
    return json({ ok: true });
  }
  if (a !== 'sync') return invalid();
  const cursor = String(b.read || 0),
    received = String(b.delivered || 0);
  const [details, rows, config, bookings, media] = await sql.transaction([
    sql`WITH ack AS (UPDATE chat_participants SET delivered=greatest(delivered,${received}::bigint),seen=greatest(seen,${cursor}::bigint)
 WHERE thread=${id} AND studio=${owner} AND (seen<${cursor} OR delivered<${received}) AND greatest(${received}::bigint,${cursor}::bigint)<=coalesce((select max(id) from chat_messages where thread=${id}),0)
 RETURNING seen)
 SELECT (SELECT secret FROM chat_signing) secret,t.id,t.name,CASE WHEN ${owner} THEN ${contact} ELSE null END email,t.email LIKE 'guest:%' guest,t.email LIKE 'booking:%' scoped,CASE WHEN ${owner} THEN t.notes END notes,CASE WHEN ${owner} THEN t.archived END archived,p.seen,p.delivered,p.typing>now()-interval '4 seconds' typing,
 (select count(*)::int from chat_messages where thread=t.id and studio<>${owner} and id>coalesce((select seen from ack),(select seen from chat_participants where thread=t.id and studio=${owner}))) unread
 FROM chat_threads t JOIN chat_participants p ON p.thread=t.id AND p.studio<>${owner} WHERE t.id=${id}`,
    sql`SELECT m.*,q.body quote FROM chat_messages m LEFT JOIN chat_messages q ON q.thread=m.thread AND q.id=m.reply WHERE m.thread=${id} AND m.id>${b.after || 0} AND m.id<${b.before || '9223372036854775807'} ORDER BY m.id DESC LIMIT 31`,
    sql`SELECT welcome,starters,CASE WHEN ${owner} THEN quick END quick FROM chat_config`,
    sql`SELECT * FROM ${associations} bookings WHERE thread=${id} ORDER BY created_at DESC`,
    sql`SELECT id,message FROM chat_images WHERE thread=${id} AND message IS NOT NULL ORDER BY created`,
  ]);
  if (!details.length) return denied();
  if (b.read && !details[0].unread)
    await sql`UPDATE chat_participants SET due=null,notified=false WHERE thread=${id} AND studio=${owner} AND (due IS NOT NULL OR notified) AND NOT EXISTS(SELECT FROM chat_messages WHERE thread=${id} AND studio<>${owner} AND id>${cursor})`;
  const { secret, ...thread } = details[0];
  return json({
    ...thread,
    maxImages,
    maxMB,
    mediaUrl: await mediaUrl(secret, id, owner, Date.now() + 300000),
    rows: rows.slice(0, 30).reverse(),
    more: rows.length > 30,
    config: chatConfig(config[0]),
    bookings,
    media,
    push: env.VAPID_PRIVATE_KEY && env.JULIA_EMAIL ? env.VAPID_PUBLIC_KEY?.trim() : undefined,
  });
}
