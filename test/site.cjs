// Browser test of what the apps share. Checks that they don't affect each other.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8787';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const seen = [], problems = [];
  ctx.on('request', r => seen.push(r.url().slice(BASE.length + 1)));
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', e => problems.push(String(e)));
  const saved = (p = page) => p.evaluate(async base => (await (await caches.open('tiny-v2')).keys()).map(r => r.url.slice(base.length + 1)).sort(), BASE);
  // Polled from here: waitForFunction doesn't wait for a promise's answer.
  const savedWith = async (file, p = page) => {
    for (let i = 0; i < 100; i++) { if ((await saved(p)).includes(file)) return; await p.waitForTimeout(100); }
    assert.fail(file + ' was not saved');
  };

  // The homepage downloads and saves nothing that belongs to an app.
  await page.goto(BASE + '/');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await savedWith('update.js');
  await page.waitForTimeout(1000);
  const apps = /^(pdf|engine|movies|tend)|vendor\/(qpdf|pdfjs)/;
  assert.deepEqual(seen.filter(u => apps.test(u)), []);
  assert.deepEqual((await saved()).filter(u => apps.test(u)), []);

  // Opening an app once is enough to have it offline.
  await page.click('a[href=pdf]');
  await page.getByRole('heading', { name: 'PDF tools' }).waitFor();
  await savedWith('engine.js');
  await savedWith('pdf');
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('heading', { name: 'PDF tools' }).waitFor();
  await page.goto(BASE + '/');
  await page.locator('a[href=pdf]').waitFor();
  await ctx.setOffline(false);

  // A page that doesn't exist isn't kept.
  await page.goto(BASE + '/no-such-app');
  assert(!(await saved()).includes('no-such-app'));

  // The first page someone opens may be an app rather than the homepage.
  const direct = await (await browser.newContext()).newPage();
  await direct.goto(BASE + '/pdf');
  await direct.waitForFunction(() => navigator.serviceWorker.controller);
  await savedWith('pdf', direct);
  await savedWith('engine.js', direct);
  await direct.context().setOffline(true);
  await direct.reload();
  await direct.getByRole('heading', { name: 'PDF tools' }).waitFor();

  assert.deepEqual(problems, []);
  await browser.close();
  console.log('Site: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
