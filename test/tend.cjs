// Browser test of Tend. Firebase sign-in and Firestore are played by this file; every habit is made up.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8787';
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

(async () => {
  const browser = await chromium.launch(), problems = [], outside = [], db = {};
  let deny = false;
  // One phone: its own storage, a pretend sign-in, and the one pretend database behind them all.
  async function phone(opt = {}, init) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', locale: 'en-GB', reducedMotion: 'reduce', ...opt });
    if (init) await ctx.addInitScript(init);
    ctx.on('request', r => { if (!r.url().startsWith(BASE)) outside.push(r.url()); });
    await ctx.route('**/__/firebase/**', r => r.fulfill({ contentType: 'text/javascript', body: r.request().url().includes('auth') ? '' : `(() => {
      let me = localStorage.fakeUser;
      const auth = () => api, api = { get currentUser() { return me && { uid: 'u1', email: 'me@example.com', getIdToken: async () => 'id1' }; }, getRedirectResult: async () => null,
        onAuthStateChanged: f => { setTimeout(f); return () => {}; }, signInWithRedirect: async () => { localStorage.fakeUser = 1; location.reload(); }, signOut: async () => { me = null; delete localStorage.fakeUser; } };
      auth.GoogleAuthProvider = function () { this.setCustomParameters = () => {}; }; window.firebase = { initializeApp() {}, auth }; })();` }));
    await ctx.route('https://firestore.googleapis.com/**', r => {
      const q = r.request(), url = new URL(q.url()), path = decodeURIComponent(url.pathname).split('/documents/')[1];
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
      if (deny) return r.fulfill({ status: 403, headers, json: {} });
      assert.match(path, /^tend\/u1/);
      if (q.method() === 'POST') { const since = +q.postDataJSON().structuredQuery.where.fieldFilter.value.integerValue; return r.fulfill({ headers, json: [{}, ...Object.entries(db).filter(([, d]) => +d.at.integerValue >= since).map(([n, fields]) => ({ document: { name: 'x/' + n, fields } }))] }); }
      const d = db[path.split('/').pop()] ||= {}, f = q.postDataJSON().fields;
      for (const k of url.searchParams.getAll('updateMask.fieldPaths').map(k => k.replace(/`/g, ''))) d[k] = f[k];
      r.fulfill({ headers, json: {} });
    });
    const page = await ctx.newPage(); page.setDefaultTimeout(5000); page.on('pageerror', e => problems.push(e.message));
    return page;
  }
  const page = await phone(), $ = s => page.locator(s), choose = (n, p = page) => p.locator(`.picks [aria-label="${n}"]`).click(), pill = page.locator('.pill'), full = () => pill.getAttribute('aria-pressed').then(v => v === 'true'), text = async l => (await l.first().innerText()).replace(/\s+/g, ' ').trim();
  const noSideways = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page slides sideways');

  // A first habit, from an idea and by hand.
  await page.goto(BASE + '/tend');
  await page.getByRole('button', { name: 'Drink water' }).click();
  await $('#sheet .big').click();
  await $('#air').click(); await $('#air').waitFor({ state: 'detached' });   // a tap ends the breath
  await $('.add').click(); await page.getByRole('button', { name: 'Your own' }).click();
  await $('#sheet [aria-label=Name]').fill('Stretch'); await $('#sheet').getByText('More', { exact: true }).click(); await $('#sheet [aria-label^="Tiny version"]').fill('Touch your toes');
  await $('#sheet .big').click();

  // Adding one brings a short breath: a card over the page, gone by itself after five seconds.
  const began = Date.now(); await $('#air').getByText('Breathe in').waitFor(); assert(await page.evaluate(() => !!pad)); await $('#air').getByText('and out').waitFor();
  const card = await $('#air .glass').boundingBox(); assert(card.width < 300 && card.height < 400, 'the breath is a small card');
  await $('#air').waitFor({ state: 'detached', timeout: 7000 }); assert(Date.now() - began > 4000); await page.waitForFunction(() => !pad);
  assert.equal(await $('.picks button').count(), 2);

  // One card for all habits: it shows the new one, and turns into whichever is chosen.
  const name = () => text($('.streak h2')), home = await $('#home').elementHandle();
  assert.equal(await name(), 'Stretch'); await choose('Drink water'); assert.equal(await name(), 'Drink water');
  assert(await home.evaluate(e => e.isConnected), 'the card is the same one, not redrawn');
  for (let i = 0; i < 3; i++) await pill.click();
  assert.match(await text(pill), /3 of 8/);
  // The flower has a petal for each day of the week, and it opens as the day gets done.
  assert.equal(await $('.orb .petal').count(), 7);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.orb .petal')[(new Date().getDay() + 6) % 7].style.getPropertyValue('--o')), '0.375');
  // A done habit is cleared by another tap, with an Undo.
  await choose('Stretch'); await pill.click(); assert(await full()); assert.equal(await text($('.streak .n')), '1');
  await pill.click(); assert(!await full()); await page.getByRole('button', { name: 'Undo' }).click(); assert(await full()); await pill.click();
  // Its tiny version counts too.
  await $('.streak').getByText('Or just: touch your toes').click(); assert(await full());
  assert(await page.evaluate(() => rec(habits().find(x => x.name === 'Stretch'), today()).tiny));
  // The flower breathes when tapped, and a tap ends it.
  await $('.orb').click(); await $('#air').click(); await $('#air').waitFor({ state: 'detached' });
  const more = async (n, p = page) => { await p.getByRole('button', { name: 'More', exact: true }).click(); await p.locator('#sheet .idea', { hasText: n }).click(); };

  // Every other day: yesterday's run makes today a rest day. Strength dips after a gap, and doesn't fall to nothing.
  const sums = await page.evaluate(() => {
    const now = today(), run = { ...fresh({ name: 'Run', rep: 'alt', from: plus(now, -40) }), o: 9 }, daily = { ...fresh({ name: 'Early', from: plus(now, -40) }), o: 10 };
    put('main', 'h:run', run); put('main', 'h:early', daily);
    put(plus(now, -1), 'h:run', { n: 1, t: 0 });
    for (let i = 40; i > 5; i--) put(plus(now, -i), 'h:early', { n: 1, t: 0 });
    const x = habits().find(h => h.id === 'early'), r = habits().find(h => h.id === 'run'), l = strength(x);
    draw();
    return { rest: !due(r, now), dueBefore: due(r, plus(now, -1)), top: l[35][1], end: l.at(-1)[1], total: total(x) };
  });
  assert(sums.rest && sums.dueBefore); assert.equal(sums.total, 35);
  assert(sums.top > .8 && sums.end < sums.top && sums.end > .5, JSON.stringify(sums));
  // A streak forgives one miss, and two in a row end it. The score and its line belong to the chosen habit.
  const runs = await page.evaluate(() => { const now = today(), mk = (id, gaps) => { const x = { ...fresh({ name: id, from: plus(now, -9) }), id }; for (let i = 9; i >= 0; i--) if (!gaps.includes(i)) put(plus(now, -i), 'h:' + id, { n: 1, t: 0 }); return streak(x)[0]; }; return [mk('s0', []), mk('s1', [4]), mk('s2', [4, 5]), mk('s3', [0])]; });
  assert.deepEqual(runs, [10, 9, 4, 9]);
  await choose('Early'); const score = await text($('.score b')); assert.equal(score, String(await page.evaluate(() => power(habits().find(h => h.id === 'early'))))); assert.equal(await $('.score .me').count(), 1);
  await choose('Run'); assert.notEqual(await text($('.score b')), score);
  // A day missed in the card can be marked from the week, unless it is still to come.
  await page.evaluate(() => { const r = habits().find(h => h.id === 'run'); window.was = isDone(r, monday(today())); });
  await $('.week button').first().click(); assert(await page.evaluate(() => isDone(habits().find(h => h.id === 'run'), monday(today())) !== was)); await $('.week button').first().click();
  assert(await page.evaluate(() => [...document.querySelectorAll('.week button')].every((b, i) => b.disabled === (plus(monday(today()), i) > today()))));

  // The trend of one habit, five ways; its milestones; and its own.
  await choose('Early'); await $('.score').click();
  for (const v of ['Year', 'Weeks', 'Line', 'Days', 'Month']) { await $('#sheet .seg').getByText(v, { exact: true }).click(); assert(await $('#sheet .view svg, #sheet .view .cal').count()); }
  assert.match(await text($('.sum')), /35 times/);
  await $('.goal').click(); assert.match(await text($('#sheet')), /3 7 21 50 100/);
  await $('#sheet [aria-label="A treat for you"]').fill('New shoes');
  await $('#sheet [aria-label=Less]').click(); await $('#sheet .big').click();
  assert.match(await text($('.goal')), /40, New shoes/);
  await $('#sheet [aria-label=Close]').click();
  // Reaching one is celebrated.
  await page.evaluate(() => { const now = today(); put(plus(now, -3), 'h:run', { n: 1, t: 0 }); setHabit(habits().find(h => h.id === 'run'), now, 1); });
  assert.match(await text($('.won')), /3 Run/); await $('#sheet').getByText('Nice').click();

  // The timer: it runs on a closed sheet, and done it marks the habit.
  await page.evaluate(() => { put('main', 'h:read', { ...fresh({ name: 'Read', unit: 'min', goal: 15 }), o: 11 }); draw(); });
  await choose('Read'); await pill.click(); await $('#sheet').getByText('Start').click(); await $('#sheet [aria-label=Close]').click();
  await page.evaluate(() => { run.end = Date.now(); });
  await page.waitForFunction(() => document.querySelector('.pill').getAttribute('aria-pressed') === 'true');

  // Out of your head.
  await more('out of my head');
  await $('#sheet input.field').fill('Buy milk'); await page.keyboard.press('Enter');
  await $('.thought', { hasText: 'Buy milk' }).click(); assert.equal(await $('.thought').count(), 0);
  await $('#sheet [aria-label=Close]').click();
  await noSideways();

  // The feelings wheel: every word is there, and it can stop at any level.
  const words = await page.evaluate(() => Object.values(FEEL).map(([, m]) => [Object.keys(m).length, ...Object.values(m).map(v => v.split(' ').length)]));
  assert.deepEqual(words.map(w => w[0]), [9, 4, 4, 6, 8, 4, 6]); assert(words.every(w => w.slice(1).every(n => n === 2)));
  assert(await $('nav').isHidden());   // not reachable until their look is agreed
  await page.evaluate(() => go('mood'));
  for (const w of ['Sad', 'Lonely', 'Abandoned']) await page.locator(`.wheel g[aria-label=${w}]`).click();
  await page.locator('.wheel g[aria-label=Happy]').click(); await page.getByRole('button', { name: 'Save Happy' }).click();
  assert.match(await text($('.felt')), /Abandoned Happy/);
  assert.match(await $('.cal .on').getAttribute('aria-label'), /Abandoned, Happy/);
  await $('.felt button').first().click(); await $('#sheet textarea').fill('Quiet day'); await $('#sheet .big').click();
  assert.equal(await page.evaluate(() => moods(today())[0].note), 'Quiet day');
  await noSideways();

  // Sleep: waking up logs the night; both times can be changed, and the wake-up habit follows.
  await page.evaluate(() => { put('main', 'h:wake', { ...fresh({ name: 'Wake up early', wake: 420 }), o: 12 }); });
  await page.evaluate(() => go('sleep'));
  await $('.times [aria-label=Bedtime]').fill('23:30'); await $('.times [aria-label="Wake up"]').fill('06:45');
  assert.match((await $('.dial svg text').textContent()), /7h 15m/);
  assert(await page.evaluate(() => isDone(habits().find(x => x.wake != null), today())));
  await $('.times [aria-label="Wake up"]').fill('08:15');
  assert(!await page.evaluate(() => isDone(habits().find(x => x.wake != null), today())));
  // The knob on the dial drags.
  const knob = await $('.knob[aria-label="Wake up"]').boundingBox(); await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2); await page.mouse.down(); await page.mouse.move(knob.x - 30, knob.y + 60, { steps: 5 }); await page.mouse.up();
  assert((await page.evaluate(() => sleepOf(today()).wake)) > 500);
  await noSideways();

  // All of that stayed on the phone. After a reload it is still there.
  assert.deepEqual(outside, []);
  await page.reload(); await choose('Drink water'); assert.match(await text(pill), /3 of 8/);

  // Signing in backs it up, and another phone gets it. The newer change wins; the rest is left alone.
  const signIn = async p => { await more('Backup', p); await p.getByText('Continue with Google').click(); await p.waitForFunction(() => window.firebase && !busy && !dirty.size && store.get('synced', 0)); };
  await signIn(page); assert(db.main['h:run'] && Object.keys(db).length > 30);
  const other = await phone(); await other.goto(BASE + '/tend'); await signIn(other);
  await choose('Drink water', other); await other.locator('.pill').click(); await other.evaluate(() => sync());
  await page.evaluate(() => sync()); assert.match(await text(pill), /4 of 8/);
  // Something deleted there is gone here too.
  await other.evaluate(() => { put('main', 'h:run', null); }); await other.evaluate(() => sync()); await page.evaluate(() => sync()); assert.equal(await $('.picks [aria-label=Run]').count(), 0);
  // What couldn't be sent is kept, and isn't lost by signing out.
  deny = true; await pill.click(); await page.evaluate(() => sync());
  await more('Backup'); await $('#sheet').getByText('Sign out').click(); await $('#toast').waitFor();
  assert(await page.evaluate(() => dirty.size > 0 && !!docs.main)); deny = false;

  // On an iPhone an unseen switch sits over each button; taps must still reach what is under it.
  const ios = await phone({ hasTouch: true }, () => { Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: false, configurable: true }); });
  await ios.goto(BASE + '/tend?demo');
  await ios.locator('.picks [aria-label="Drink water"]').tap(); await ios.locator('.pill').tap(); await ios.getByText('6 of 8').first().waitFor();
  await ios.evaluate(() => go('mood'));
  const sad = await ios.locator('.wheel g[aria-label=Sad] path').boundingBox(); await ios.touchscreen.tap(sad.x + sad.width / 2, sad.y + sad.height / 2);
  await ios.locator('.wheel g[aria-label=Lonely]').waitFor();
  assert.deepEqual(problems, []);
  await browser.close();
  console.log('Tend: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
