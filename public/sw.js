// Service worker MIMOUNI INDUSTRIEL ÉLECTRICITÉ : application disponible hors ligne.
const VERSION = 'mimouni-v1.8.57';
const SHELL = ['/', '/index.html', '/app.css?v=42', '/app.js?v=121', '/manifest.webmanifest', '/vendor/qrcode.js', '/vendor/jsQR.js', '/vendor/jspdf.umd.min.js', '/vendor/jszip.min.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-180.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // données : gérées par l'application (IndexedDB)
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put('/index.html', copy)); return r; })
      .catch(() => caches.match('/index.html')));
    return;
  }
  // Réseau d'abord : une nouvelle version du site est prise en compte dès qu'on est en ligne.
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('/index.html'))));
});
