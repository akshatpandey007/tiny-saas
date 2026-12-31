// Browser test of the expenses app. Firebase sign-in and Firestore are played by this file; every payment is made up.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8787', SHOTS = process.env.SHOTS;

// The app works by month, so the made-up payments fall in the current one, whatever day the test runs.
const now = new Date(), two = n => String(n).padStart(2, '0'), month = `${now.getFullYear()}-${two(now.getMonth() + 1)}`;
const day = d => `${month}-${two(Math.min(d, now.getDate()))}`;
const pay = (id, d, time, rupees, raw, from, more = {}) => ({ id, day: day(d), time, paise: Math.round(rupees * 100), cur: 'INR', raw, from, exact: !!time, got: Date.now(), ...more });
const PAYS = [
  pay('m1', 1, '10:11', 1820, 'AMAZON PAY IN E COMMERCE', 'ICICI card 1111'),
  pay('m2', 1, '20:00', 1210, 'MOONLIGHT ASIAN KITCHE', 'HSBC card 2222', { cat: 'Food' }),   // sorted by Claude
  pay('m3', 1, '', 640, 'GREEN BASKET', 'HSBC card 2222'),                                  // a shop nobody knows
  pay('m4', 1, '19:07', 318.6, '7 11somewhere', 'Scapia card 8888'),
  pay('m5', 1, '', -22.1, 'Grab', 'Scapia card 8888', { cat: 'Travel' }),                     // money back
];

const typed = v => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typed(x)])) } } : { stringValue: String(v) };
const plain = v => 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'integerValue' in v ? Number(v.integerValue) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, plain(x)])) : null;
const doc = (path, data) => ({ name: 'projects/p/databases/(default)/documents/' + path, fields: Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'id').map(([k, v]) => [k, typed(v)])) });

(async () => {
  const browser = await chromium.launch(), problems = [];
  const db = { pays: new Map(PAYS.map(p => [p.id, { ...p }])), meta: { sync: { checked: Date.now() - 3 * 36e5 } }, owner: 'u1', deny: false, writes: [] };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: 'dark', serviceWorkers: 'block' });
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (r, o, status = 200) => r.fulfill({ status, headers, json: o });
  // Firebase's sign-in code, played here: Continue with Google signs in at once, and the account stays signed in.
  await ctx.route('**/__/firebase/**', r => r.fulfill({ contentType: 'text/javascript', body: r.request().url().includes('auth') ? '' : `
    (() => {
      let me = JSON.parse(localStorage.fakeUser || 'null'), watchers = [];
      const auth = () => ({
        get currentUser() { return me && { email: me.email, getIdToken: async () => 'id1' }; },
        getRedirectResult: async () => null,
        onAuthStateChanged: f => { setTimeout(() => f(auth().currentUser)); return () => {}; },
        signInWithRedirect: async () => { localStorage.fakeUser = JSON.stringify({ email: 'me@example.com' }); location.reload(); },
        signOut: async () => { me = null; delete localStorage.fakeUser; },
      });
      auth.GoogleAuthProvider = function () { this.setCustomParameters = () => {}; };
      window.firebase = { initializeApp() {}, auth };
    })();` }));
  await ctx.route('https://firestore.googleapis.com/**', r => {
    const q = r.request(), url = new URL(q.url()), path = decodeURIComponent(url.pathname).split('/documents/')[1];
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    if (db.deny || !/^Bearer id\d$/.test(q.headers().authorization || '')) return json(r, { error: {} }, 403);
    if (path === 'pays') return json(r, { documents: [...db.pays.values()].map(p => doc('pays/' + p.id, p)) });
    const [col, id] = path.split('/'), here = col === 'pays' ? db.pays.get(id) : db.meta[id];
    if (q.method() === 'GET') return here ? json(r, doc(path, here)) : json(r, { error: {} }, 404);
    // PATCH with an update mask: only those fields change, and a masked field with no value is removed.
    const mask = url.searchParams.getAll('updateMask.fieldPaths'), body = q.postDataJSON().fields || {};
    if (col === 'pays' && !mask.every(k => ['one', 'note', 'out'].includes(k))) return json(r, { error: {} }, 403);
    const target = here || (db.meta[id] = {});
    for (const k of mask) if (k in body) target[k] = plain(body[k]); else delete target[k];
    db.writes.push(path + ' ' + mask.join(','));
    json(r, doc(path, target));
  });
  // The owner's vault Worker, played here: it starts the reader, which adds a payment and says when it checked.
  const vaultCalls = [];
  await ctx.route('https://expenses-vault.akshat-expenses.workers.dev/**', r => {
    const q = r.request(), path = new URL(q.url()).pathname;
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    vaultCalls.push(q.method() + ' ' + path + (q.postData() ? ' ' + q.postData() : ''));
    if (path === '/refresh') { setTimeout(() => { db.pays.set('m6', pay('m6', 1, '09:00', 100, 'SWIGGY', 'HDFC card 3333')); db.meta.sync.checked = Date.now(); }, 500); return json(r, { ok: true }); }
    if (path === '/status') return json(r, { secrets: { pdf_hsbc: Date.now() }, gmail: [{ email: 'mail@example.com', at: Date.now(), ok: true }], clientReady: true });
    if (path === '/secret') return json(r, { ok: true });
    json(r, { error: 'not found' }, 404);
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => problems.push(e.message));
  const shot = async name => { if (SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };

  await page.goto(BASE + '/expenses');
  await page.waitForSelector('#welcome:not([hidden])');
  await shot('1-sign-in');
  await page.click('#start');
  await page.waitForSelector('#app:not([hidden])');
  await page.waitForFunction(() => /Checked 3 h ago/.test(document.querySelector('#status').textContent));
  // Spent: 1820 + 1210 + 640 + 318.60 - 22.10 = 3966.50, rounded on the home screen.
  assert.equal(await page.textContent('#sum'), '₹3,967');
  assert.match(await page.textContent('#tiles'), /To sort/);
  assert.match(await page.textContent('#cards'), /2222/);
  assert.equal(await page.isHidden('#again'), false, 'the white button stays, as in the design');
  await shot('2-home');

  // Sorting a shop goes to the database, for that shop from then on.
  await page.click('#latest button:has-text("Green Basket")');
  await page.click('#dcats button:has-text("Groceries")');
  await page.waitForFunction(() => !document.querySelector('#ddlg').open);
  await page.waitForTimeout(200);
  assert.deepEqual(db.meta.prefs.rules, { 'green basket': 'Groceries' });
  // A note and leaving one out change only those fields.
  await page.click('#latest button:has-text("Amazon")');
  await page.fill('#dnote', 'Headphones'); await page.press('#dnote', 'Tab');
  await page.waitForTimeout(200);
  assert.equal(db.pays.get('m1').note, 'Headphones');
  await page.click('#dout');
  await page.waitForTimeout(200);
  assert.equal(db.pays.get('m1').out, true);
  assert.equal(await page.textContent('#sum'), '₹2,147');

  // Opening again: the saved key is used, nothing to type, and the copy on the device shows at once.
  const again = await ctx.newPage();
  await again.goto(BASE + '/expenses');
  await again.waitForSelector('#app:not([hidden])');
  assert.equal(await again.textContent('#sum'), '₹2,147');
  // Check for new payments starts the reader through the vault, waits for it, then shows what it added.
  await again.click('#again');
  await again.waitForFunction(() => /Reading your bank mails/.test(document.querySelector('#status').textContent));
  await again.waitForFunction(() => document.querySelector('#sum').textContent === '₹2,247', null, { timeout: 30000 });
  assert.ok(vaultCalls.includes('POST /refresh {}'));
  // Settings: a statement password can be saved, and is never shown again. The field empties once it is saved.
  await again.click('#settings');
  await again.waitForSelector('#pdfs .acct');
  assert.match(await again.textContent('#pdfs'), /HSBC card\s*Saved/);
  assert.match(await again.textContent('#inboxes'), /mail@example.com/);
  await again.click('#pdfs > div:nth-child(2) .info');
  assert.match(await again.textContent('#pdfs > div:nth-child(2) .how'), /DDMM/);
  await again.click('#pdfs > div:nth-child(2) .acct button:last-child');
  await again.fill('#pdfs > div:nth-child(2) input', 'made-up');
  await again.click('#pdfs > div:nth-child(2) .put button');
  await again.waitForFunction(() => document.querySelector('#pdfs > div:nth-child(2) small').textContent.startsWith('Saved'));
  assert.equal(await again.inputValue('#pdfs > div:nth-child(2) input'), '');
  assert.ok(vaultCalls.includes('POST /secret {"name":"pdf_icici","value":"made-up"}'));
  await again.click('#sdlg .close');
  // An account that isn't an owner sees a plain message, not an error.
  db.deny = true;
  await again.evaluate(() => document.querySelector('#refresh').click());
  await again.waitForFunction(() => /can.t see the payments/.test(document.querySelector('#status').textContent));
  db.deny = false;
  // Sign out clears the device.
  again.on('dialog', d => d.accept());
  await again.click('#settings'); await again.click('#erase');
  await again.waitForSelector('#welcome:not([hidden])');

  assert.deepEqual(problems, []);
  await browser.close();
  console.log('expenses: ok');
})().catch(e => { console.error(e); process.exit(1); });
