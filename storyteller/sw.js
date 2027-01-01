/* Story teller service worker.

   The app shell is served from the cache and refreshed behind it, so opening
   it costs nothing on mobile data. The text-recognition engine is the
   interesting part: it is a few megabytes fetched from a CDN the first time a
   card is read, so it is cached too — after one successful read the camera
   side of the app works with no signal at all. Translation never can. */
/* Bumped when index.html and piper-worker.js must land together: the shell is
   served from the cache and refreshed behind it, and a worker from the old
   version paired with a new page speaks the wrong protocol. A new name makes
   install fetch both afresh. The VOICE cache keeps its name, so a voice
   already on the phone is not thrown away. */
const SHELL = 'story-shell-v4';
const LIB = 'story-lib-v1';
const AUDIO = 'story-audio-v1';     /* spoken clauses, written by the page */
const VOICE = 'story-voice-v1';     /* the offline voice model, by the worker */
const SHELL_FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png',
  './icon-512.png', './piper-worker.js'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.all(SHELL_FILES.map(f => c.add(f).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keep = [SHELL, LIB, AUDIO, VOICE];
    for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

const keyOf = url => url.split('?')[0];
/* Everything the two engines download from a CDN: tesseract for reading the
   card, and — far bigger — the onnx runtime and the espeak phonemizer behind
   the offline voice. Cached hard, because the whole point of them is that the
   second evening needs no signal. The voice model itself is not here: the
   worker fetches it with a progress bar and keeps it in VOICE. */
const isLib = url => /cdn\.jsdelivr\.net\/npm\/(tesseract|onnxruntime-web|@diffusionstudio\/piper-wasm)/.test(url)
  || /unpkg\.com\/tesseract/.test(url)
  || /tessdata/.test(url)
  || /\.traineddata(\.gz)?$/.test(url);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  // Never cache a translation: the text is the user's, and a stale answer is
  // worse than none. The app keeps its own copies in localStorage instead.
  if (/mymemory|lingva|translate\.googleapis|allorigins|codetabs/.test(url)) return;

  if (isLib(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(LIB);
      const hit = await cache.match(keyOf(url));
      if (hit) return hit;
      try {
        const fresh = await fetch(req);
        if (fresh && (fresh.status === 200 || fresh.type === 'opaque')) cache.put(keyOf(url), fresh.clone());
        return fresh;
      } catch (err) { return new Response('', { status: 504 }); }
    })());
    return;
  }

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
