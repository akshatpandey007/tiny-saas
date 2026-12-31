// Offline support. Each app is saved only once it has been opened, so apps never slow each other down.
// Pages: always the newest version; the saved copy is used only when offline or the network is slow.
// vendor/: versioned paths that never change, so cache once and keep.
const CACHE = 'tiny-v2';
// Relative to this file, so the site works at a domain root or in a subfolder.
const ROOT = new URL('.', location.href).pathname;
const PATIENCE = 1500;   // ms to wait for the network before showing the saved copy
const HOME = ['', 'update.js'];
const vendorFile = path => path.startsWith(ROOT + 'vendor/');
// A page (/pdf) or its script (/engine.js). No list to keep: new apps work without changing this file.
const appFile = path => path.startsWith(ROOT) && /^([\w-]+(\.js)?)?$/.test(path.slice(ROOT.length));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(HOME.map(p => new Request(ROOT + p, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// An app that was just opened asks for its own files to be kept.
self.addEventListener('message', e => {
  if (!Array.isArray(e.data?.save)) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const path of e.data.save) if (appFile(path) && !await cache.match(path)) await cache.add(path).catch(() => {});
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k !== CACHE);
    for (const k of old) await caches.delete(k);
    await self.clients.claim();
    // Replacing an older version: refresh an open homepage. Never the PDF page, which may hold files.
    if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) if (new URL(c.url).pathname === ROOT) c.navigate(c.url).catch(() => {});
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const vendor = vendorFile(url.pathname);
  if (!vendor && !appFile(url.pathname)) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(url.pathname);
    if (hit && vendor) return hit;
    const fresh = fetch(vendor ? e.request : new Request(url.pathname, { cache: 'no-cache' })).then(async res => {
      // Skip redirects: they must not replace a cached page.
      if (res.ok && !res.redirected && res.type === 'basic') await cache.put(url.pathname, res.clone());
      return res;
    });
    // ?fresh: the Reload button on the update message, which must get the new version.
    if (!hit || url.search === '?fresh') return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return Promise.race([fresh.then(r => r.ok ? r : hit), new Promise(r => setTimeout(r, PATIENCE, hit))]).catch(() => hit);
  })());
});

// Expenses: its vault sends a reminder on the morning a card bill or subscription is due. A tap opens Expenses.
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data.json(); } catch { /* not ours */ }
  e.waitUntil(self.registration.showNotification(String(m.title || 'Expenses').slice(0, 80), { body: String(m.body || '').slice(0, 300), icon: ROOT + 'icon-192.png', tag: 'expenses-due' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const page = ROOT + 'expenses';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).pathname.startsWith(page));
    return open ? open.focus() : self.clients.openWindow(page);
  }));
});
