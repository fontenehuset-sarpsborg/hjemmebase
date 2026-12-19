// Minimal service worker så Kontor kan legges på hjemskjermen.
// Den mellomlagrer ingenting: alt hentes fra nettet som før (cache-busting med ?v= virker som vanlig).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* rett til nettet */ });

// PUSHVARSLER (tillegg, se PUSH.md): vis varselet, og åpne riktig side når det trykkes på
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  const opts = { body: d.body || '', icon: 'assets/app/icon-192.png', badge: 'assets/app/icon-192.png', data: { url: d.url || '#/' }, lang: 'nb' };
  if (d.tag) { opts.tag = d.tag; opts.renotify = true; }
  e.waitUntil(self.registration.showNotification(d.title || 'Kontor', opts));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '#/', self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = all.find((c) => c.url.startsWith(self.registration.scope));
    if (w) { await w.focus(); try { await w.navigate(url); } catch (_) { w.postMessage({ hbGo: url }); } return; }
    await self.clients.openWindow(url);
  })());
});
