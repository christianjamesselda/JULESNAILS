// Activate updated notification behavior even while the original chat tab is open.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let type = event.data?.text() || 'client';
  let preview = '';
  if (type.startsWith('{')) {
    try {
      const payload = JSON.parse(type);
      type = payload.type;
      if (typeof payload.preview === 'string') preview = payload.preview;
    } catch { type = 'client'; }
  }
  const owner = type === 'owner';
  const destination = type === 'appointment' ? 'booking' : owner ? 'inbox' : 'chat';
  event.waitUntil(self.registration.showNotification('Jules Nail Studio', {
    icon: '/assets/icon-192.png',
    badge: '/assets/alert-badge.png',
    body: preview ? (owner ? 'Client: ' : 'Jules: ') + preview : type === 'appointment' ? 'Appointment updated. Check your email or private booking link.' : owner ? 'New client message' : 'Jules sent you a message',
    tag: 'jules-' + destination,
    renotify: true,
    data: destination,
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const page = event.notification.data === 'booking' ? 'bookings' : event.notification.data === 'inbox' ? 'inbox' : 'chat';
  event.waitUntil(self.clients.openWindow('/#' + page));
});
