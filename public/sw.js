// Offline support and instant repeat loads.
// Pages: answer from cache, refresh in the background (new version shows next visit).
// vendor/: versioned paths that never change, so cache once and keep.
const CACHE = 'tiny-v1';
// Relative to this file, so the site works at a domain root or in a subfolder.
const ROOT = new URL('.', location.href).pathname;
const PAGES = ['', 'pdf'].map(p => ROOT + p);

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
  const vendor = url.pathname.startsWith(ROOT + 'vendor/');
  if (!vendor && !PAGES.includes(url.pathname)) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.pathname);
    if (hit && vendor) return hit;
    const fresh = fetch(e.request).then(async res => {
      // Skip redirects: they must not replace a cached page.
      if (res.ok && !res.redirected && res.type === 'basic') await cache.put(url.pathname, res.clone());
      return res;
    });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  })());
});
