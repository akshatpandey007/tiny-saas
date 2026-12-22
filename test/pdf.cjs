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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 });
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
  assert(!requests.some(r => r.includes('qpdf')), 'engine must not load before a file is added');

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

  const next = page.locator('#next'), pw = page.locator('#pw'), name = page.locator('#name'), title = page.locator('#title');
  const names = () => page.locator('#list .t span').allTextContents();
  const add = (...files) => page.setInputFiles('#file', files);
  const shot = async n => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${n}.png` }); };
  const press = async text => { await page.waitForFunction(t => { const b = document.querySelector('#next'); return b.textContent === t && !b.disabled; }, text); await next.click(); };
  const finish = async as => {
    await name.waitFor();
    if (as) await name.fill(as);
    const d = await download(() => page.locator('#get').click());
    assert.equal(await page.locator('#get').textContent(), 'Done');
    await page.locator('#get').click();
    await page.locator('#pick').waitFor();
    return d;
  };
  await shot('empty');

  // Rename an ordinary PDF: bytes unchanged.
  const plain = makePdf('AAA');
  await add(pdf('a.pdf', plain));
  await press('Save');
  await name.waitFor();
  assert.equal(await name.inputValue(), 'a');
  await shot('name');
  let d = await finish('My: file.pdf');
  assert.equal(d.name, 'My- file.pdf');
  assert(d.data.equals(plain));

  // Wrong, then right password; the back gesture returns to the file without losing it.
  await add(pdf('b.pdf', encrypt('BBB', 'pässwörd', 'own', '256')));
  await pw.waitFor();
  await shot('locked');
  await pw.fill('nope');
  await press('Unlock');
  await page.getByPlaceholder('Wrong password').waitFor();
  await page.waitForTimeout(400);
  await shot('wrong');
  await pw.fill('pässwörd');
  await pw.press('Enter');
  await press('Save');
  await name.waitFor();
  await page.goBack();
  assert.equal(await title.textContent(), 'PDF');
  await shot('unlocked');
  await press('Save');
  d = await finish();
  assert.equal(d.name, 'b.pdf');
  assert.deepEqual(texts(d.data), ['BBB']);

  // Opens without a password but has restrictions: saved copy is unrestricted.
  await add(pdf('r.pdf', encrypt('RRR', '', 'own', '256', '--print=none')));
  await press('Save');
  assert.deepEqual(texts((await finish()).data), ['RRR']);

  // Merge: one password opens every file that shares it, and each other locked file is asked for in turn.
  await add(pdf('a.pdf', plain), pdf('b.pdf', encrypt('BBB', 'same', 'own', '256')), pdf('c.pdf', encrypt('CCC', 'u', 'own', '40')), pdf('d.pdf', encrypt('DDD', 'same', 'own', '128')));
  await page.getByPlaceholder('Password for b').waitFor();
  await page.waitForFunction(() => !document.querySelector('#next').disabled);
  await shot('merge-locked');
  await pw.fill('same');
  await press('Unlock');
  await page.getByPlaceholder('Password for c').waitFor();
  await pw.fill('u');
  await press('Unlock');
  await page.waitForFunction(() => document.querySelector('#next').textContent === 'Merge');
  // Drag d above b, then use the keyboard to go up and back down.
  const grip = await row(3).locator('.grip').boundingBox(), target = await row(1).boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 20);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, target.y + 10, { steps: 8 });
  await page.mouse.up();
  assert.deepEqual(await names(), ['a', 'd', 'b', 'c']);
  await row(1).locator('.grip').press('ArrowUp');
  assert.deepEqual(await names(), ['d', 'a', 'b', 'c']);
  await row(0).locator('.grip').press('ArrowDown');
  await shot('merge');

  // A non-PDF is reported and blocks merging until removed.
  await add(pdf('junk.pdf', Buffer.from('junk')));
  await row(4).getByText('Can’t read').waitFor();
  assert(await next.isDisabled());
  await shot('broken');
  await row(4).locator('.del').click();
  await press('Merge');
  d = await finish('all');
  assert.equal(d.name, 'all.pdf');
  assert.deepEqual(texts(d.data), ['AAA', 'DDD', 'BBB', 'CCC']);

  // Works with no network after first use.
  await ctx.setOffline(true);
  await page.reload();
  await add(pdf('off.pdf', encrypt('EEE', 'x', 'y', '256')));
  await pw.waitFor();
  await pw.fill('x');
  await press('Unlock');
  await press('Save');
  assert.deepEqual(texts((await finish()).data), ['EEE']);

  assert.deepEqual(problems.filter(p => !/ERR_INTERNET_DISCONNECTED/.test(p)), []);
  await browser.close();
  console.log('PDF tool: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
