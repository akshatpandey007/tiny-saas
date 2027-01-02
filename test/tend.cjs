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
  // Every buzz and every sound is written down; the app's own code still plays them.
  const page = await phone({}, () => { window.felt = []; navigator.vibrate = v => { felt.push(v); return true; }; addEventListener('DOMContentLoaded', () => { window.heard = []; const p = pluck, m = music; window.pluck = (...a) => { heard.push('note'); p(...a); }; window.music = on => { heard.push(on ? 'pad on' : 'pad off'); m(on); }; }); }), $ = s => page.locator(s), choose = (n, p = page) => p.locator(`.picks [aria-label="${n}"]`).click(), tick = (n, p = page) => p.locator('.habit', { has: p.locator(`[aria-label="${n}"]`) }).locator('.mark'), full = n => tick(n).getAttribute('aria-pressed').then(v => v === 'true'), own = () => text(page.locator('.own .in')), text = async l => (await l.first().innerText()).replace(/\s+/g, ' ').trim();
  const noSideways = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the page slides sideways');

  // A first habit, from an idea and by hand.
  await page.goto(BASE + '/tend');
  await page.getByRole('button', { name: 'Drink water' }).click();
  await $('#sheet .big').click();
  await $('#air').click(); await $('#air').waitFor({ state: 'detached' });   // a tap ends the breath
  await $('#add').click(); await page.getByRole('button', { name: 'Your own' }).click();
  await $('#sheet [aria-label=Name]').fill('Stretch'); await $('#sheet').getByText('More', { exact: true }).click(); await $('#sheet [aria-label^="Tiny version"]').fill('Touch your toes');
  await $('#sheet .big').click();

  // Adding one brings a short breath: a card over the page, gone by itself after five seconds, with the soft pad under it.
  const began = Date.now(); await $('#air').getByText('Breathe in').waitFor(); assert(await page.evaluate(() => !!pad && heard.filter(x => x !== 'note').at(-1) === 'pad on')); await $('#air').getByText('and out').waitFor();
  const card = await $('#air .glass').boundingBox(); assert(card.width < 300 && card.height < 400, 'the breath is a small card');
  await $('#air').waitFor({ state: 'detached', timeout: 7000 }); assert(Date.now() - began > 4000); await page.waitForFunction(() => !pad && heard.filter(x => x !== 'note').at(-1) === 'pad off');
  assert.equal(await $('.habit').count(), 2);

  // Two cards for all habits: they show the new one, and turn into whichever is chosen.
  const chosen = () => $('.habit.on .cover').getAttribute('aria-label'), home = await $('.score').elementHandle();
  assert.equal(await chosen(), 'Stretch'); await choose('Drink water'); assert.equal(await chosen(), 'Drink water');
  assert(await home.evaluate(e => e.isConnected), 'the card is the same one, not redrawn');
  for (let i = 0; i < 3; i++) await tick('Drink water').click();
  assert.match(await own(), /Today 3 of 8/);
  await $('.own [aria-label="One more"]').click(); assert.match(await own(), /4 of 8/); await $('.own [aria-label="One less"]').click(); assert.match(await own(), /3 of 8/);
  assert.equal(await tick('Drink water').evaluate(e => e.style.getPropertyValue('--p')), '0.375');
  // A tick marks its habit without choosing it, and can be heard and felt. Done, it is cleared by another tap, with an Undo.
  await page.evaluate(() => { heard.length = felt.length = 0; });
  await tick('Stretch').click(); assert(await full('Stretch')); assert.equal(await chosen(), 'Drink water');
  assert.deepEqual(await page.evaluate(() => [heard, felt]), [['note'], [[12, 60, 18]]]);
  await choose('Stretch'); assert.equal(await text($('.score .n')), '1'); assert.match(await own(), /Today \d/);
  await tick('Stretch').click(); assert(!await full('Stretch')); await page.getByRole('button', { name: 'Undo' }).click(); assert(await full('Stretch')); await tick('Stretch').click();
  // Its tiny version counts too.
  await $('#toast').waitFor({ state: 'hidden', timeout: 7000 }); await page.getByText('or just: touch your toes').click(); assert(await full('Stretch'));
  assert(await page.evaluate(() => rec(habits().find(x => x.name === 'Stretch'), today()).tiny));
  // The glass breathes when tapped, and a tap ends it and its sound.
  await $('.score [aria-label=Breathe]').click(); assert(await page.evaluate(() => !!pad)); await $('#air').click(); await $('#air').waitFor({ state: 'detached' }); assert(await page.evaluate(() => !pad));
  // Nothing anywhere is drawn as a flower.
  assert(!/petal|bloom|flower/i.test(await page.content()));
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
  await choose('Early'); const score = await text($('.score .orb b')); assert.equal(score, String(await page.evaluate(() => power(habits().find(h => h.id === 'early')))));
  // Only what is due is shown: the run was yesterday, so it is on yesterday's row and not on today's.
  assert.equal(await tick('Run').count(), 0);

  // The calendar opens at today, has no day to come, and goes back as far as it is swiped.
  const days = $('.strip button'), dayAt = n => page.locator(`.strip [data-k="${n}"]`), keys = await page.evaluate(() => [today(), plus(today(), -1), plus(today(), -3)]);
  assert.equal(await days.first().getAttribute('data-k'), keys[0]); assert.equal(await days.first().getAttribute('aria-current'), 'date'); assert.equal(await $('.strip [aria-pressed=true]').getAttribute('data-k'), keys[0]);
  const seen = await days.first().boundingBox(); assert(seen.x > 300 && seen.x + seen.width <= 390, 'today is in view');
  const many = await days.count(); await $('.strip').evaluate(e => { e.scrollLeft = -e.scrollWidth; }); await page.waitForFunction(n => document.querySelectorAll('.strip button').length > n, many);
  // The chosen day rules everything below it: its habits, its tick, its score.
  await dayAt(keys[1]).click(); assert.equal(await text($('#title')), 'Yesterday'); await choose('Run'); assert.notEqual(await text($('.score .orb b')), score);
  await tick('Run').click(); assert(!await page.evaluate(k => isDone(habits().find(h => h.id === 'run'), k), keys[1])); await tick('Run').click(); assert(await page.evaluate(k => isDone(habits().find(h => h.id === 'run'), k), keys[1]));
  await dayAt(keys[2]).click(); await choose('Early'); await tick('Early').click();
  assert.deepEqual(await page.evaluate(k => { const x = habits().find(h => h.id === 'early'); return [isDone(x, k), isDone(x, today())]; }, keys[2]), [true, false]);
  await tick('Early').click(); await $('#now').click(); assert.equal(await text($('#title')), 'Today'); assert(await $('#now').isHidden());
  // Before a habit began there is nothing to have missed.
  await page.evaluate(() => show(plus(today(), -90))); assert.equal(await text($('.free')), 'Nothing yet'); assert(await $('.score').isHidden()); await $('#now').click();

  // A run has its own numbers, and none are made up: not connected, it says so. The shape of a workout is fixed here.
  const seven = () => page.evaluate(() => [...document.querySelectorAll('.own .seven > div')].map(d => [d.dataset.k, d.className !== 'none', Math.round(parseFloat(d.querySelector('i').style.height) || 0)]));
  await dayAt(keys[1]).click(); await choose('Run'); assert.equal((await seven()).length, 0, 'no bars without workouts'); assert.match(await own(), /This week \d times? Apple Fitness isn.t connected yet/); assert(!/km/.test(await own()));
  await page.evaluate(k => { put(k, 'w:t1', { kind: 'run', t: Date.now(), min: 30, km: 6, kcal: 400 }); draw(); }, keys[1]);
  assert.match(await own(), /Distance 6 km .*Time 30 min Pace 5:00 ?\/km This week [\d.]+ km/);
  // Its picture is the seven days that end on the chosen one, with a bar only where there was a run.
  await page.evaluate(k => { put(k, 'w:t2', { kind: 'run', t: Date.now(), min: 15, km: 3, kcal: 200 }); draw(); }, keys[2]);
  let bars = await seven(); assert.equal(bars.length, 7); assert.deepEqual(bars.at(-1), [keys[1], true, 100]); assert.deepEqual(bars.at(-3), [keys[2], true, 50]); assert.equal(bars.filter(b => b[1]).length, 2);
  await page.evaluate(ks => { put(ks[1], 'w:t1', null); put(ks[2], 'w:t2', null); draw(); }, keys); assert.equal((await seven()).length, 0);
  // It follows the chosen habit and the chosen day: today's water against its goal, and none of it yesterday.
  await $('#now').click(); await choose('Drink water'); bars = await seven(); assert.deepEqual(bars.at(-1), [keys[0], true, 38]); assert.match(await $('.own .seven').getAttribute('aria-label'), /3 of 8$/);
  await page.evaluate(k => { put(k, 'h:' + habits().find(x => x.name === 'Drink water').id, { n: 8, t: 0 }); draw(); }, keys[1]);
  await dayAt(keys[1]).click(); bars = await seven(); assert.deepEqual(bars.at(-1), [keys[1], true, 100]);
  await page.evaluate(k => { put(k, 'h:' + habits().find(x => x.name === 'Drink water').id, null); draw(); }, keys[1]); await $('#now').click();

  // The trend of one habit, five ways; its milestones; and its own.
  await choose('Early'); await $('.score > .cover').click();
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
  await choose('Read'); await tick('Read').click(); await $('#sheet').getByText('Start').click(); await $('#sheet [aria-label=Close]').click();
  await page.evaluate(() => { run.end = Date.now(); });
  await page.waitForFunction(() => isDone(habits().find(x => x.name === 'Read'), today())); assert(await full('Read')); assert.match(await own(), /Today 15 of 15 min .*This week 15 min/);

  // Out of your head.
  await more('out of my head');
  await $('#sheet input.field').fill('Buy milk'); await page.keyboard.press('Enter');
  await $('.thought', { hasText: 'Buy milk' }).click(); assert.equal(await $('.thought').count(), 0);
  await $('#sheet [aria-label=Close]').click();
  await noSideways();

  // The mood of the chosen day: every word is there, and it can stop at any of the three levels.
  const words = await page.evaluate(() => Object.fromEntries(Object.entries(FEEL).map(([k, [, m]]) => [k, [Object.keys(m).length, ...Object.values(m).map(v => v.split(' ').length)]])));
  assert.deepEqual(Object.fromEntries(Object.entries(words).map(([k, w]) => [k, w[0]])), { Happy: 9, Surprised: 4, Bad: 4, Fearful: 6, Angry: 8, Disgusted: 4, Sad: 6 }); assert(Object.values(words).every(w => w.slice(1).every(n => n === 2)));
  const mood = $('.mood > .cover'), panel = n => $('#sheet').getByRole('button', { name: n, exact: true });
  assert.equal(await text($('.mood p')), 'How do you feel?'); await mood.click(); assert.equal(await $('.feels button').count(), 7);
  await page.evaluate(() => { heard.length = felt.length = 0; });
  for (const w of ['Sad', 'Lonely', 'Abandoned']) await panel(w).click();
  assert(!await $('#sheet').isVisible()); assert.equal(await text($('.mood p')), 'Abandoned');
  assert.deepEqual(await page.evaluate(() => [heard.length, felt.length]), [3, 3]);
  // Tapped again it can be explained, or changed for another, saved one level up.
  await mood.click(); await $('#sheet textarea').fill('Quiet day'); await panel('Save').click(); assert.equal(await page.evaluate(() => moods(today())[0].note), 'Quiet day');
  await mood.click(); await panel('Change').click(); await panel('Happy').click(); await panel('Back').click(); await panel('Happy').click(); await panel('Save Happy').click();
  assert.equal(await text($('.mood p')), 'Happy'); assert.deepEqual(await page.evaluate(() => moods(today()).map(m => [m.f, m.note])), [['Happy', 'Quiet day']]);
  assert.match(await $('.strip [aria-pressed=true]').getAttribute('aria-label'), /, Happy/);
  // The month: a dot for each day; a day in it can be chosen, seen and filled in.
  await $('.mood [aria-label="Moods this month"]').click(); assert.equal(await $('.moods .has').count(), 1);
  const early = await page.evaluate(() => today().endsWith('-01')); if (early) await panel('Month before').click();
  await $('.moods button:not([disabled]):not(.has)').last().click(); await $('#sheet .line').click(); await panel('Angry').click(); await panel('Save Angry').click();
  assert.equal(await text($('.mood p')), 'Angry'); assert.notEqual(await text($('#title')), 'Today'); await $('#now').click(); assert.equal(await text($('.mood p')), 'Happy');
  await noSideways();

  // Waking up logs the night, with a bedtime that is marked as a guess; both times can be changed, and the habit follows.
  await page.evaluate(() => { put('main', 'h:wake', { ...fresh({ name: 'Wake up early', wake: 420 }), o: 12 }); draw(); });
  await choose('Wake up early'); assert.match(await own(), /Slept \u2013 .*Bedtime \u2013 Up \u2013/);
  await tick('Wake up early').click(); assert(await page.evaluate(() => sleepOf(today()).about)); assert.match(await own(), /Slept ~/);
  await $('.own [aria-label=Bedtime]').fill('23:30'); await $('.own [aria-label="Wake up"]').fill('06:45');
  assert.match(await own(), /Slept 7h 15m .*Bedtime 23:30 Up 0?6:45/); assert.deepEqual((await seven()).map(b => b[1]), [false, false, false, false, false, false, true]); assert.match(await $('.own .seven').getAttribute('aria-label'), /^Nights: .* 7h 15m$/); assert(await full('Wake up early'));
  await $('.own [aria-label="Wake up"]').fill('08:15'); assert(!await full('Wake up early')); assert.match(await own(), /8h 45m/);
  await $('.own [aria-label="Wake up"]').fill(''); assert(await page.evaluate(() => !sleepOf(today()))); await page.getByRole('button', { name: 'Undo' }).click(); assert.match(await own(), /8h 45m/);
  await $('.own > .cover').click({ position: { x: 6, y: 50 } }); assert(await $('#sheet [aria-label^="Nights"]').isVisible()); await $('#sheet [aria-label=Close]').click();
  await noSideways();

  // A habit that isn't due for days can still be found.
  await more('All habits'); await page.locator('#sheet .idea', { hasText: 'Run' }).click(); assert.match(await text($('.top h2')), /Run/); await $('#sheet [aria-label=Close]').click();

  // All of that stayed on the phone. After a reload it is still there.
  assert.deepEqual(outside, []);
  await page.reload(); await choose('Drink water'); assert.match(await own(), /3 of 8/);

  // Signing in backs it up, and another phone gets it. The newer change wins; the rest is left alone.
  const signIn = async p => { await more('Backup', p); await p.getByText('Continue with Google').click(); await p.waitForFunction(() => window.firebase && !busy && !dirty.size && store.get('synced', 0)); };
  await signIn(page); assert(db.main['h:run'] && Object.keys(db).length > 30);
  const other = await phone(); await other.goto(BASE + '/tend'); await signIn(other);
  await choose('Drink water', other); await tick('Drink water', other).click(); await other.evaluate(() => sync());
  await page.evaluate(() => sync()); assert.match(await own(), /4 of 8/);
  // Something deleted there is gone here too.
  await other.evaluate(() => { put('main', 'h:run', null); }); await other.evaluate(() => sync()); await page.evaluate(() => sync()); assert.equal(await page.evaluate(() => habits().filter(x => x.name === 'Run').length), 0);
  // What couldn't be sent is kept, and isn't lost by signing out.
  deny = true; await tick('Drink water').click(); await page.evaluate(() => sync());
  await more('Backup'); await $('#sheet').getByText('Sign out').click(); await $('#toast').waitFor();
  assert(await page.evaluate(() => dirty.size > 0 && !!docs.main)); deny = false;

  // On an iPhone an unseen switch sits over each button; taps must still reach what is under it.
  const ios = await phone({ hasTouch: true }, () => { Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: false, configurable: true }); });
  await ios.goto(BASE + '/tend?demo');
  const onIt = l => l.evaluate(e => !!e.querySelector('.tick'));
  await ios.locator('.picks [aria-label="Drink water"]').tap(); await tick('Drink water', ios).tap(); await ios.locator('.own', { hasText: '6 of 8' }).waitFor();
  assert(await ios.evaluate(() => [...document.querySelectorAll('button')].every(b => b.querySelector(':scope > .tick'))), 'every button ticks');
  await ios.locator('.mood > .cover').tap(); await ios.locator('#sheet [aria-label="Another feeling"]').tap(); await ios.locator('.feels button', { hasText: 'Sad' }).tap(); await ios.locator('.feels button', { hasText: 'Lonely' }).waitFor(); await ios.locator('#sheet [aria-label=Close]').tap();
  // A switch can be dragged, so a finger that swiped a row must not press what it began on.
  const at = await tick('Drink water', ios).boundingBox(), swipe = far => ios.evaluate(([x, y, far]) => { const el = document.elementFromPoint(x, y), to = (type, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y })); to('pointerdown', x); to('pointermove', x - far); to('pointerup', x - far); el.click(); }, [at.x + 22, at.y + 22, far]);
  await swipe(60); assert.match(await text(ios.locator('.own .in')), /6 of 8/); await swipe(3); assert.match(await text(ios.locator('.own .in')), /7 of 8/);
  assert.deepEqual(problems, []);
  await browser.close();
  console.log('Tend: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
