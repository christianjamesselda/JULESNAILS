self.onpush = (e) =>
  e.waitUntil(
    (async () => {
      const owner = e.data.text() === 'owner';
      await self.registration.showNotification('Jules Nail Studio', {
        body: owner ? 'New client message' : 'Jules sent you a message',
        icon: '/studio-icon.svg',
        renotify: true,
        tag: 'jules-' + owner,
        data: owner ? 'inbox' : 'chat',
      });
    })(),
  );
self.onnotificationclick = (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow('/#' + e.notification.data));
};
