// The app shell, kept for a start with no connection (the room, Phase 1).
// Network first: online, every file comes fresh from the server and the copy
// here is only refreshed. The app's own files are asked with no-cache, so the
// browser checks with the server every time instead of using its ten-minute
// copy (GitHub Pages sends max-age=600): a new deploy is what opens next.
// Offline, the last copy opens the app so captures waiting on the device can
// be seen and go up later. Only the app's own files are kept: never the
// database, the proxy, or anything about a client.
//
// The drawing engine (/canvaskit/<version>/…) is the exception to network
// first: its address has its version in it, so the copy here is used as it is,
// and a deploy doesn't make her download it again.

const CACHE = 'cue-shell-v3';
const ENGINE = 'cue-engine';
const engineOf = (url) => /^\/canvaskit\/[0-9a-f]{40}\//.exec(url.pathname)?.[0];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name !== CACHE && name !== ENGINE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const engine = engineOf(url);
  if (engine) {
    event.respondWith((async () => {
      const cache = await caches.open(ENGINE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        // Beside the answer, not before it. An older engine goes.
        event.waitUntil((async () => {
          await cache.put(req, copy);
          for (const old of await cache.keys()) {
            if (engineOf(new URL(old.url)) !== engine) await cache.delete(old);
          }
        })().catch(() => {}));
      }
      return res;
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Revalidate: an unchanged file costs a 304.
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) await cache.put(req, res.clone());
      return res;
    } catch (e) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      // A path URL opened offline (/clients/x): the app itself.
      if (req.mode === 'navigate') {
        const shell = await cache.match('/', { ignoreSearch: true }) || await cache.match('/index.html');
        if (shell) return shell;
      }
      throw e;
    }
  })());
});
