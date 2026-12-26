// Homework Saathi service worker: makes the app installable and lets the diary open without a connection.
// Network first (so a new deploy shows at once), the cached copy only when offline. API calls are never cached:
// explanations, checks and voice always come fresh from the server.
const CACHE = 'saathi-shell-v1';
const SHELL = ['/', '/app.css', '/app.js', '/i18n.js', '/md.js', '/manifest.webmanifest', '/assets/icon-192.png', '/assets/hero-gradient.webp', '/assets/motif.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || (e.request.mode === 'navigate' ? caches.match('/') : Response.error()))));
});
