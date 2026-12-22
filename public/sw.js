// Offline support and instant repeat loads.
// Pages: answer from cache, refresh in the background (new version shows next visit).
// /vendor/: versioned paths that never change, so cache once and keep.
const CACHE = 'tiny-v1';
const PAGES = ['/', '/pdf'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PAGES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const vendor = url.pathname.startsWith('/vendor/');
  if (!vendor && !PAGES.includes(url.pathname)) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.pathname);
    if (hit && vendor) return hit;
    const fresh = fetch(e.request).then(async res => {
      // Skip redirects: an expired login must not replace a cached page.
      if (res.ok && !res.redirected && res.type === 'basic') await cache.put(url.pathname, res.clone());
      return res;
    });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  })());
});
