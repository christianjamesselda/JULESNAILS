// Activate updated notification behavior even while the original chat tab is open.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  const type = event.data?.text() || 'client';
  const test = type.startsWith('test-');
  const owner = type === 'owner' || type === 'test-owner';
  const destination = owner ? 'inbox' : 'chat';
  event.waitUntil(self.registration.showNotification('Jules Nail Studio', {
    body: test ? 'Test received. Your message alerts are working.' :
      owner ? 'New client message' : 'Jules sent you a message',
    tag: 'jules-' + (test ? 'test-' : '') + destination,
    renotify: true,
    data: destination,
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const page = event.notification.data === 'inbox' ? 'inbox' : 'chat';
  event.waitUntil(self.clients.openWindow('/#' + page));
});
