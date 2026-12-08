// Service worker: static shell + the last complete release only. Map tiles (cross-origin), location,
// and POSTs are never cached. Offline use is best-effort (初回はネット必須).
// v2: drops caches from v1, which could hold an HTML page saved under an image URL (the site answers unknown paths with index.html, 200).
const VERSION = 'v2';
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const PRECACHE = ['/', '/style/ryokuen.json', '/data/greenery.geojson', '/tex/paper.webp', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // immutable, content-hashed files: cache first
  if (/^\/(a|fonts|assets)\//.test(url.pathname) || /^\/releases\/[A-Za-z0-9-]+\/release\.json$/.test(url.pathname)) {
    const usable = (res) => !!res && res.ok && !/^text\/html/i.test(res.headers.get('content-type') || '');
    e.respondWith(caches.match(req).then((hit) => (usable(hit) ? hit : fetch(req).then((res) => {
      // A file that is not deployed yet comes back as index.html: never keep it, and report it as a failure so the page retries.
      if (res.ok && !usable(res)) return new Response('', { status: 404 });
      if (res.ok) { const copy = res.clone(); caches.open(url.pathname.startsWith('/releases/') ? DATA : SHELL).then((c) => c.put(req, copy)); }
      return res;
    }))));
    return;
  }
  // pointer + navigation + style: network first, fall back to the last copy
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && (req.mode === 'navigate' || PRECACHE.includes(url.pathname) || url.pathname === '/releases/current.json')) {
      const copy = res.clone(); caches.open(req.mode === 'navigate' ? SHELL : DATA).then((c) => c.put(req.mode === 'navigate' ? '/' : req, copy));
    }
    return res;
  }).catch(() => caches.match(req.mode === 'navigate' ? '/' : req).then((hit) => hit || Response.error())));
});
