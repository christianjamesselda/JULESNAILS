// Activate updated notification behavior even while the original chat tab is open.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  const type = event.data?.text() || 'client';
  const owner = type === 'owner';
  const destination = owner ? 'inbox' : 'chat';
  event.waitUntil(self.registration.showNotification('Jules Nail Studio', {
    body: owner ? 'New client message' : 'Jules sent you a message',
    tag: 'jules-' + destination,
    renotify: true,
    data: destination,
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const page = event.notification.data === 'inbox' ? 'inbox' : 'chat';
  event.waitUntil(self.clients.openWindow('/#' + page));
});
