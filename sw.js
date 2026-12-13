// Minimal service worker så Kontor kan legges på hjemskjermen.
// Den mellomlagrer ingenting: alt hentes fra nettet som før (cache-busting med ?v= virker som vanlig).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* rett til nettet */ });
