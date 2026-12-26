import { buildPushPayload } from "@block65/webcrypto-web-push";
async function deliverAlert(sql, env, subscription, recipient) {
  try {
    const payload = await buildPushPayload(
      { data: recipient, options: { ttl: 3600, urgency: "high" } },
      subscription,
      {
        publicKey: env.VAPID_PUBLIC_KEY.trim(),
        privateKey: env.VAPID_PRIVATE_KEY.trim(),
        subject: "mailto:" + env.JULIA_EMAIL.trim(),
      },
    );
    // Pages supports manual redirects without a compatibility flag. Never forward
    // the subscription payload or authorization to a redirect destination.
    const res = await fetch(subscription.endpoint, {
      ...payload,
      redirect: "manual",
    });
    if (res.ok) return true;
    console.warn("Chat push rejected", res.status);
    if ([404, 410].includes(res.status)) {
      await sql`DELETE FROM chat_push WHERE endpoint=${subscription.endpoint}`;
    }
  } catch (error) {
    console.warn("Chat push failed", error.name);
  }
  return false;
}

export function messageAlert(studio, body, showPreview) {
  const type = studio ? "client" : "owner";
  if (!showPreview) return type;
  const chars = Array.from(body.replace(/\s+/g, " ").trim());
  const preview = chars.slice(0, 140).join("") + (chars.length > 140 ? "..." : "");
  return JSON.stringify({ type, preview: preview || "Sent a photo" });
}

export async function push(sql, env, id, studio, body = "") {
  const subs = await sql`SELECT subscription FROM chat_push
    WHERE thread IS NOT DISTINCT FROM ${studio ? id : null}::uuid`;
  for (let i = 0; i < subs.length; i += 5) {
    await Promise.all(
      subs
        .slice(i, i + 5)
        .map(({ subscription }) =>
          deliverAlert(sql, env, subscription, messageAlert(studio, body, subscription.preview === true)),
        ),
    );
  }
}

export async function bookingAlert(sql, env, id) {
  const subs = await sql`SELECT p.subscription FROM chat_push p
    JOIN chat_threads t ON t.id=p.thread
    JOIN appointments a ON a.id=${id}::uuid
    WHERE t.email='booking:'||a.id::text OR t.email=lower(trim(a.customer_email))`;
  for (const { subscription } of subs)
    await deliverAlert(sql, env, subscription, "appointment");
}
