self.onpush = (e) =>
  e.waitUntil(
    (async () => {
      const owner = e.data.text() === 'owner';
      const pages = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (
        pages.some(
          (p) =>
            p.visibilityState === 'visible' &&
            new URL(p.url).pathname.match(/^\/(booking-status.html|index.html)?$/),
        )
      )
        return;
      await self.registration.showNotification('Jules Nail Studio', {
        body: owner ? 'New client message' : 'Jules sent you a message',
        tag: 'jules-' + owner,
        data: owner ? 'inbox' : 'chat',
      });
    })(),
  );
self.onnotificationclick = (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow('/#' + e.notification.data));
};
