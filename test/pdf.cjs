// Browser test of the PDF tool. Start `npm run dev` first, then `npm test`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const createEngine = require('../public/vendor/qpdf-0.3.1/qpdf.js');
const BASE = process.env.BASE_URL || 'http://localhost:8787';

function makePdf(text) {
  const s = `BT /F 20 Tf 20 100 Td (${text}) Tj ET`;
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>',
    `<</Length ${s.length}>>stream\n${s}\nendstream`];
  let b = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(b.length); b += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = b.length;
  return Buffer.from(b + `xref\n0 5\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
}

(async () => {
  const q = await createEngine({ noInitialRun: true });
  const encrypt = (text, ...enc) => {
    q.FS.writeFile('/i', makePdf(text));
    assert.equal(q.callMain(['/i', '--allow-weak-crypto', '--encrypt', ...enc, '--', '/o']), 0);
    return Buffer.from(q.FS.readFile('/o'));
  };
  // Page texts in order, read from the output with no password.
  const texts = buf => {
    q.FS.writeFile('/r', buf);
    assert(!Buffer.from(buf).includes('/Encrypt'), 'output must not be encrypted');
    assert.equal(q.callMain(['--qdf', '--object-streams=disable', '/r', '/t']), 0);
    return [...Buffer.from(q.FS.readFile('/t')).toString('latin1').matchAll(/\((\w+)\) Tj/g)].map(m => m[1]);
  };
  const pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const problems = [], requests = [];
  page.on('console', m => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', e => problems.push(String(e)));
  ctx.on('request', r => requests.push(new URL(r.url(), BASE).pathname));
  const row = n => page.locator('#list > li').nth(n);
  const download = async click => {
    const [d] = await Promise.all([page.waitForEvent('download'), click()]);
    return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) };
  };

  await page.goto(BASE + '/pdf');
  assert(page.url().endsWith('/pdf'));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert(!requests.some(r => r.includes('vendor')), 'engine must not load before a file is added');

  // Theme follows the device until switched, then the choice survives a reload and applies to every page.
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(await theme(), 'light');
  await page.locator('#theme').click();
  await page.reload();
  assert.equal(await theme(), 'dark');
  await page.goto(BASE + '/');
  assert.equal(await theme(), 'dark');
  await page.getByRole('link', { name: 'PDF' }).click();
  await page.waitForURL(BASE + '/pdf');

  // Rename an ordinary PDF: bytes unchanged.
  const plain = makePdf('AAA');
  await page.setInputFiles('#file', pdf('a.pdf', plain));
  await row(0).getByText('1 page').waitFor();
  await row(0).locator('.name').fill('My: file.pdf');
  let d = await download(() => row(0).locator('.save').click());
  assert.equal(d.name, 'My- file.pdf');
  assert(d.data.equals(plain));

  // Wrong, then right password, on modern and old encryption.
  await page.setInputFiles('#file', [pdf('b.pdf', encrypt('BBB', 'pässwörd', 'own', '256')), pdf('c.pdf', encrypt('CCC', 'u', 'own', '40'))]);
  await row(1).getByPlaceholder('Password', { exact: true }).waitFor();
  assert(await page.locator('#mgo').isDisabled());
  await row(1).locator('form input').fill('nope');
  await row(1).getByLabel('Unlock').click();
  await row(1).getByPlaceholder('Wrong password').waitFor();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-locked.png', fullPage: true });
  await row(1).locator('form input').fill('pässwörd');
  await row(1).locator('form input').press('Enter');
  await row(1).getByLabel('Save without password').waitFor();
  await row(2).locator('form input').fill('u');
  await row(2).locator('form input').press('Enter');
  await row(2).getByLabel('Save without password').waitFor();
  d = await download(() => row(1).locator('.save').click());
  assert.equal(d.name, 'b.pdf');
  assert.deepEqual(texts(d.data), ['BBB']);

  // Opens without a password but has restrictions: saved copy is unrestricted.
  await page.setInputFiles('#file', pdf('r.pdf', encrypt('RRR', '', 'own', '256', '--print=none')));
  await row(3).getByLabel('Save without password').waitFor();
  d = await download(() => row(3).locator('.save').click());
  assert.deepEqual(texts(d.data), ['RRR']);
  await row(3).locator('.del').click();

  // Merge follows the on-screen order.
  // Drag c above b, then use the keyboard to go up and back down.
  const grip = await row(2).locator('.grip').boundingBox(), target = await row(1).boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 20);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, target.y + 10, { steps: 5 });
  await page.mouse.up();
  assert.equal(await row(1).locator('.name').inputValue(), 'c');
  await row(1).locator('.grip').press('ArrowUp');
  assert.equal(await row(0).locator('.name').inputValue(), 'c');
  await row(0).locator('.grip').press('ArrowDown');
  await page.locator('#mname').fill('all');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-ready.png', fullPage: true });
  d = await download(() => page.locator('#mgo').click());
  assert.equal(d.name, 'all.pdf');
  assert.deepEqual(texts(d.data), ['AAA', 'CCC', 'BBB']);

  // A non-PDF is reported and blocks merging until removed.
  await page.setInputFiles('#file', pdf('junk.pdf', Buffer.from('junk')));
  await row(3).getByText('Can’t read').waitFor();
  assert(await page.locator('#mgo').isDisabled());
  await row(3).locator('.del').click();
  assert(await page.locator('#mgo').isEnabled());

  // Works with no network after first use.
  await ctx.setOffline(true);
  await page.reload();
  await page.setInputFiles('#file', pdf('off.pdf', encrypt('DDD', 'x', 'y', '256')));
  await row(0).locator('form input').fill('x');
  await row(0).getByLabel('Unlock').click();
  await row(0).getByLabel('Save without password').waitFor();
  d = await download(() => row(0).locator('.save').click());
  assert.deepEqual(texts(d.data), ['DDD']);

  assert.deepEqual(problems.filter(p => !/ERR_INTERNET_DISCONNECTED/.test(p)), []);
  await browser.close();
  console.log('PDF tool: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
