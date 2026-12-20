/* Rappels : affiche les notifications envoyées par le serveur, et ouvre l'app quand on touche. */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: 'Ménage', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Ménage';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag || 'menage',
      renotify: true,
      icon: './icon-192.png',
      badge: './notif-badge.png',
      // Le foyer d'où vient la notification : en la touchant, l'app ouvre ce foyer-là
      data: { url: data.foyer ? './?foyer=' + encodeURIComponent(data.foyer) : './', foyer: data.foyer || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const foyer = event.notification.data && event.notification.data.foyer;
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
          if (foyer) c.postMessage({ type: 'foyer', id: foyer });
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
