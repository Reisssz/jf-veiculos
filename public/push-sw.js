// Service worker de Web Push: recebe notificações com o site fechado.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }

  event.waitUntil(
    (async () => {
      if (data.skipIfVisible) {
        const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        // O app aberto já mostra o alerta pelo sininho/toast.
        if (wins.some((w) => w.visibilityState === 'visible')) return;
      }
      await self.registration.showNotification(data.title || 'JF Veículos', {
        body: data.body || undefined,
        tag: data.tag,
        data: { link: data.link || '/dashboard' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link || '/dashboard', self.location.origin).href;

  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = wins.find((w) => w.url.startsWith(self.location.origin));
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(url).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
