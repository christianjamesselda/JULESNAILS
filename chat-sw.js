// Activate updated notification behavior even while the original chat tab is open.
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);

// Both Web Push and a running chat can report the same reply.
const shown = new Set();
async function notify(type) {
  let mid;
  let preview = "";
  if (type.startsWith("{")) {
    try {
      const payload = JSON.parse(type);
      type = payload.type;
      if (type === "client" && /^\d+$/.test(payload.mid))
        mid = String(payload.mid);
      if (typeof payload.preview === "string") preview = payload.preview;
    } catch {
      type = "client";
    }
  }
  const display = async () => {
    if (mid && shown.has(mid)) return;
    if (mid && self.registration.getNotifications) {
      const active = await self.registration.getNotifications({tag: "jules-chat-" + mid}).catch(() => []);
      if (active.length) return;
    }
    if (mid) {
      shown.add(mid);
      if (shown.size > 100) shown.delete(shown.values().next().value);
    }
    const test = type === "check-client" || type === "check-owner";
    const owner = type === "owner" || type === "check-owner";
    const destination =
      type === "appointment" ? "booking" : owner ? "inbox" : "chat";
    try {
      await self.registration.showNotification("Jules Nail Studio", {
        icon: "/assets/icon-192.png",
        badge: "/assets/alert-badge.png",
        body: test
          ? "Phone notifications are working. You can close this alert."
          : preview
            ? (owner ? "Client: " : "Jules: ") + preview
            : type === "appointment"
              ? "Appointment updated. Check your email or private booking link."
              : owner
                ? "New client message"
                : "Jules sent you a message",
        tag: test ? "jules-check-" + destination : "jules-" + destination + (mid ? "-" + mid : ""),
        renotify: true,
        vibrate: [180, 90, 180],
        data: destination,
      });
      if (test) {
        const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const page of pages) page.postMessage({event:"phone-check-received",owner});
      }
    } catch (error) {
      if (mid) shown.delete(mid);
      throw error;
    }
  };
  if (mid && self.navigator?.locks)
    return self.navigator.locks.request("jules-chat-" + mid, display);
  return display();
}

self.addEventListener("push", (event) => {
  event.waitUntil(notify(event.data?.text() || "client"));
});

self.addEventListener("message", (event) => {
  if (
    event.origin !== self.location.origin ||
    event.data?.action !== "reply-alert"
  )
    return;
  const { mid, preview } = event.data;
  if (/^\d+$/.test(mid))
    event.waitUntil(notify(JSON.stringify({ type: "client", mid, preview })));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const page =
    event.notification.data === "booking"
      ? "bookings"
      : event.notification.data === "inbox"
        ? "inbox"
        : "chat";
  event.waitUntil(self.clients.openWindow("/#" + page));
});
