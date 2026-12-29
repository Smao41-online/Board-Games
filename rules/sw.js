/* Rules coach service worker.

   The shell is served from the cache and refreshed behind it, so opening the
   app costs nothing on mobile data. Everything that matters — the rulebooks —
   is in IndexedDB and never goes near the network, so once a rulebook is read
   the app is fully usable with no signal.

   Translation is deliberately never cached: the text is the user's and a stale
   answer is worse than none. The app keeps its own copies in localStorage. */
const SHELL = 'rc-shell-v1';
const FILES = ['./', './index.html', './pdf.js', './pdf-worker.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(FILES.map(f => c.add(f).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

const keyOf = url => url.split('?')[0];

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;
  if (/mymemory|lingva|translate\.googleapis|allorigins|codetabs|boardgamegeek/.test(url)) return;
  if (new URL(url).origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const key = keyOf(url);
    const hit = await cache.match(key);
    const net = fetch(key, { cache: 'no-cache' }).then(r => {
      if (r && r.status === 200) cache.put(key, r.clone());
      return r;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const fresh = await net;
    return fresh || (await cache.match('./index.html')) || new Response('Offline', { status: 503 });
  })());
});
