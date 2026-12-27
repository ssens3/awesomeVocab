// Service worker: lets the app start without a connection.
//   data/   bundled dictionary, never changes between releases: cache first
//   rest    your app files: network first, so an update on GitHub shows up at the next visit
// Requests to other sites (Wiktionary, Firebase) are left alone.

const APP = 'av-app-2'; // raised with each release, so files of the old one are cleared away
const DATA = 'av-data-1'; // raise this number if you ever replace the files in data/

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('av-') && k !== APP && k !== DATA) await caches.delete(k);
  await self.clients.claim();
})()));

const isData = (url) => /\/data\/[^/]+\.json$/.test(new URL(url).pathname);

self.addEventListener('message', (e) => {
  if (!Array.isArray(e.data?.keep)) return;
  e.waitUntil((async () => {
    for (const u of new Set(e.data.keep)) {
      if (!u.startsWith(self.location.origin)) continue;
      const c = await caches.open(isData(u) ? DATA : APP);
      if (!await c.match(u)) { try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch { /* try again next time */ } }
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.location.origin)) return;
  if (isData(request.url)) {
    e.respondWith((async () => {
      const c = await caches.open(DATA);
      const hit = await c.match(request.url);
      if (hit) return hit;
      const r = await fetch(request);
      if (r.ok) c.put(request.url, r.clone());
      return r;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(APP);
    const key = request.mode === 'navigate' ? request.url.split(/[?#]/)[0] : request.url;
    try {
      // ask the server whether the file changed, so old and new files never mix after an update
      const r = await fetch(request.mode === 'navigate' ? request.url : request, { cache: 'no-cache' });
      if (r.ok) c.put(key, r.clone());
      return r;
    } catch (err) {
      const hit = await c.match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});
