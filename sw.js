/*
 * sw.js — Recibe las notificaciones al celu (noticias, goles, mensajes) aunque la app esté cerrada.
 * No guarda nada en caché: la app siempre se baja fresca de internet.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  const titulo = d.title || 'Central al Día';
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.body || '',
    icon: d.icon || 'icono-192.png?v=3',
    badge: 'icono-192.png?v=3',
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find((v) => v.url.startsWith(self.registration.scope));
    if (abierta) {
      await abierta.focus();
      return abierta.navigate ? abierta.navigate(url).catch(() => abierta.postMessage({ ir: url })) : abierta.postMessage({ ir: url });
    }
    return self.clients.openWindow(url);
  })());
});
