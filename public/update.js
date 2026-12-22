// Every page loads this. It keeps the app for offline use, and shows "New update available" with a Reload
// button when this app has changed since it was opened. Other apps' changes don't matter: the deploy workflow
// gives each app its own version, in the page and in versions/<app>.txt.
(() => {
  const app = location.pathname.split('/').pop() || 'index';
  // The app's other files, listed in its page: <meta name="files" content="engine.js">
  const files = (document.querySelector('meta[name=files]')?.content ?? '').split(' ').filter(Boolean);
  const sw = navigator.serviceWorker;
  if (sw) {
    sw.register('sw.js').catch(() => {});
    sw.ready.then(r => r.active.postMessage({ save: ['', 'update.js', ...files].map(f => f ? new URL(f, location.href).pathname : location.pathname) }));
  }

  const mine = document.querySelector('meta[name=version]')?.content;
  if (!mine || mine.startsWith('__')) return;
  let bar = null, skipped = '', last = 0;

  async function check() {
    if (bar || document.hidden || Date.now() - last < 5000) return;
    last = Date.now();
    try {
      const res = await fetch('versions/' + app + '.txt', { cache: 'no-store' });
      const now = res.ok ? (await res.text()).trim() : '';
      if (/^[0-9a-f]{12}$/.test(now) && now !== mine && now !== skipped && !bar) showBar(now);
    } catch { /* offline: try again next time */ }
  }

  function showBar(version) {
    const style = document.createElement('style');
    style.textContent = `
      #update{position:fixed;z-index:10;left:16px;right:16px;bottom:max(16px,env(safe-area-inset-bottom));max-width:440px;margin:auto;display:flex;align-items:center;gap:4px;padding:8px 4px 8px 16px;border-radius:16px;background:var(--card);color:var(--ink);border:1px solid var(--line);box-shadow:0 12px 40px rgb(0 0 0/.3);font-size:15px;line-height:1.35}
      #update p{flex:1;margin:0}
      #update small{display:block;font-size:13px;color:var(--mute)}
      #update button{flex:none;width:auto;min-height:44px;margin:0;padding:0 16px;border:0;border-radius:12px;font:inherit;font-weight:600;cursor:pointer;background:#ff4f00;color:#fff}
      #update .later{width:44px;padding:0;background:none;color:var(--mute)}`;
    bar = document.createElement('div');
    bar.id = 'update'; bar.setAttribute('role', 'status');
    const text = document.createElement('p'), note = document.createElement('small');
    text.append('New update available', note);
    // Reloading empties the PDF tool, so say so while files are open.
    const warn = () => { note.textContent = document.querySelector('#list li') ? 'Reloading clears your open files.' : ''; };
    warn();
    const list = document.querySelector('#list'), watch = new MutationObserver(warn);
    if (list) watch.observe(list, { childList: true });
    const go = document.createElement('button'); go.type = 'button'; go.textContent = 'Reload';
    go.addEventListener('click', async () => {
      go.disabled = true; go.textContent = 'Updating\u2026';
      try {
        // Get the new page first, so a slow connection can't bring the old one back.
        const all = await Promise.all(['', ...files].map(f => fetch(f + '?fresh', { cache: 'no-store' })));
        if (all.some(res => !res.ok)) throw 0;
        location.reload();
      } catch { note.textContent = 'No connection. Try again.'; go.disabled = false; go.textContent = 'Reload'; }
    });
    const later = document.createElement('button'); later.type = 'button'; later.className = 'later';
    later.textContent = '\u2715'; later.setAttribute('aria-label', 'Not now');
    later.addEventListener('click', () => { skipped = version; watch.disconnect(); bar.remove(); style.remove(); bar = null; });
    bar.append(text, go, later);
    document.head.append(style); document.body.append(bar);
  }

  check();
  document.addEventListener('visibilitychange', check);   // coming back to the app
  addEventListener('online', check);
  setInterval(check, 10 * 60 * 1000);
})();
