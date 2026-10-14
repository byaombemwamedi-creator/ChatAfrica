/* Chat Africa service worker: offline-first, light on data.
   Bump VERSION on every release so phones fetch the new files. */
const VERSION = 'chatafrica-v1';
const MEDIA_CACHE = 'chatafrica-media-v1';
const MEDIA_MAX = 80;                                   // photos/voice kept for offline viewing
const SHELL = ['./', 'index.html', 'discovery.html', 'manifest.json', 'icon-192.png', 'icon-512.png', 'maskable-512.png'];
const CDN = ['cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com', 'cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== MEDIA_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const okToCache = (res) => res && (res.ok || res.type === 'opaque');
function swr(req, cacheName) {                          // answer from cache at once, refresh in the background
  return caches.open(cacheName).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((res) => { if (okToCache(res)) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
}
async function mediaFirst(req) {                        // chat photos/audio: cache first, keep only the last MEDIA_MAX
  const c = await caches.open(MEDIA_CACHE), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (okToCache(res)) {
    await c.put(req, res.clone());
    const keys = await c.keys();
    for (let i = 0; i < keys.length - MEDIA_MAX; i++) await c.delete(keys[i]);
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.hostname.endsWith('supabase.co')) {             // data, login, realtime: always live, never cached...
    if (u.pathname.startsWith('/storage/v1/object/public/')) e.respondWith(mediaFirst(r)); // ...except public chat media
    return;
  }
  if (u.origin === location.origin) {
    if (r.mode === 'navigate') {
      e.respondWith(swr(r, VERSION).then((res) => res || caches.match('index.html')).catch(() => caches.match('index.html')));
    } else e.respondWith(swr(r, VERSION));
    return;
  }
  if (CDN.includes(u.hostname)) e.respondWith(swr(r, VERSION));
});
