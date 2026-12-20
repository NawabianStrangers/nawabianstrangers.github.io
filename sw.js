// Nawabian Strangers service worker.
// HTML is network-first and never served stale when online, so the
// version handshake / auto-reload keeps working exactly as before.
// Only icon + manifest are cached; offline shows a simple message.
const CACHE = 'ns-pwa-v1';
const ASSETS = ['./manifest.webmanifest', './icon.svg'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isAsset = ASSETS.some((a) => url.pathname.endsWith(a.slice(1)));
  if (isAsset) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => new Response(
      '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Nawabian Strangers</title></head>' +
      '<body style="font-family:sans-serif;background:#0b1512;color:#e8f2ed;' +
      'display:flex;align-items:center;justify-content:center;min-height:100dvh;margin:0">' +
      '<p style="text-align:center;padding:24px">You are offline.<br>' +
      'Reconnect and reopen Nawabian Strangers.</p></body></html>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
  }
  // Everything else: network only (no caching of pages or API).
});
