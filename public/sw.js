// Offline copy: the checker runs from the browser, so once visited it also works with no internet (blackouts, bad data).
// Network first, so a connected visitor always gets the newest tariff; the saved copy is used only when the network fails.
const CACHE = 'kahraba-v3';
const SHELL = ['/', '/engine.mjs', '/owner.mjs', '/tariffs.json', '/favicon.png', '/icon-192.png', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/backend.json') return; // the database is never served from the saved copy
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match('/'))));
});
