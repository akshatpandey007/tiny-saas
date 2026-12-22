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

  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 });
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
  assert(!requests.some(r => /qpdf|pdfjs/.test(r)), 'engine must not load before a file is added');

  // Chrome accepts the site as one installable app, from either page.
  const cdp = await ctx.newCDPSession(page);
  for (const p of ['/', '/pdf']) {
    await page.goto(BASE + p);
    const m = await cdp.send('Page.getAppManifest');
    assert.equal(m.url, BASE + '/manifest.webmanifest');
    assert.deepEqual(m.errors, []);
    assert.equal(new URL(JSON.parse(m.data).start_url, m.url).href, BASE + '/');
    // Private test windows can never install, so ignore only that reason.
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    assert.deepEqual(installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'), []);
  }

  // The homepage theme follows the device until switched, then the choice survives a reload.
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  await page.goto(BASE + '/');
  assert.equal(await theme(), 'light');
  await page.locator('#theme').click();
  await page.reload();
  assert.equal(await theme(), 'dark');
  await page.getByRole('link', { name: 'PDF tools' }).click();
  await page.waitForURL(BASE + '/pdf');

  const status = page.locator('#msg'), saveBtn = page.locator('#savebtn');
  const names = () => page.locator('#list .fname').allTextContents();
  const add = (...files) => page.setInputFiles('#pick', files);
  const shot = async n => { if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}-${n}.png` }); } };
  const unlock = async (n, password) => { await row(n).locator('.lock').click(); await page.fill('#pwin', password); await page.click('#pwok'); };
  const save = async (name, password, small) => {
    await saveBtn.click();
    assert.match(await page.locator('#svsub').textContent(), /^(.+\.pdf|\d+ files) \([\d.]+\s(KB|MB)\)/);
    if (name) await page.fill('#svname', name);
    if (password) { await page.check('#addpw'); await page.fill('#newpw', password); }
    if (small) await page.check('#svsmall');
    await shot('save');
    const d = await download(() => page.click('#svok'));
    await page.locator('#svdlg').waitFor({ state: 'hidden' });
    return d;
  };
  const clear = async () => { while (await page.locator('.rm').count()) await page.locator('.rm').first().click(); };
  await shot('empty');

  // Rename an ordinary PDF.
  await add(pdf('a.pdf', makePdf('AAA')));
  await status.getByText('1 page.').waitFor();
  let d = await save('My: file.pdf');
  assert.equal(d.name, 'My- file.pdf');
  assert.deepEqual(texts(d.data), ['AAA']);
  // Saving empties the list and says so.
  await page.locator('.toast').getByText('File saved').waitFor();
  assert.equal(await page.locator('#list > li').count(), 0);
  await add(pdf('a.pdf', makePdf('AAA')));
  await status.getByText('1 page.').waitFor();

  // Wrong, then right password, on modern and old encryption.
  await add(pdf('b.pdf', encrypt('BBB', 'pässwörd', 'own', '256')), pdf('c.pdf', encrypt('CCC', 'u', 'own', '40')));
  await status.getByText('2 files are locked').waitFor();
  assert(await saveBtn.isDisabled());
  await shot('locked');
  await unlock(1, 'nope');
  await page.locator('#pwerr').getByText('didn’t work').waitFor();
  await page.fill('#pwin', 'pässwörd');
  await page.press('#pwin', 'Enter');
  await status.getByText('unlock that file').waitFor();
  await unlock(2, 'u');
  await status.getByText('3 files, 3 pages').waitFor();

  // Drag c above b, then merge in the order shown.
  const grip = await row(2).locator('.handle').boundingBox(), target = await row(1).boundingBox();
  await page.mouse.move(grip.x + 10, grip.y + 20);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, target.y + 5, { steps: 8 });
  await page.mouse.up();
  assert.deepEqual(await names(), ['a.pdf', 'c.pdf', 'b.pdf']);
  await shot('merge');
  d = await save('all');
  assert.equal(d.name, 'all.pdf');
  assert.deepEqual(texts(d.data), ['AAA', 'CCC', 'BBB']);
  const merged = d.data;

  // Save with a new password: it opens only with that password.
  await add(pdf('m0.pdf', merged));
  await status.getByText('3 pages.').waitFor();
  d = await save('secret', 'new pw');
  q.FS.writeFile('/r', d.data);
  assert.notEqual(q.callMain(['--decrypt', '/r', '/t']), 0);
  assert.equal(q.callMain(['--decrypt', '--password=new pw', '/r', '/t']), 0);
  assert.deepEqual(texts(Buffer.from(q.FS.readFile('/t'))), ['AAA', 'CCC', 'BBB']);
  await clear();

  // Compress and save: pictures shrink, text stays text, and a password can be added too.
  const big = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 2000; c.height = 2600;
    const x = c.getContext('2d');
    for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i * 7} 70% 50%)`; x.fillRect((i * 131) % 2000, (i * 373) % 2600, 60, 60); }
    const jpeg = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .98))).arrayBuffer());
    const out = Scan.jpegsToPdf([{ jpeg, w: 2000, h: 2600 }]);
    let s = ''; for (const b of out) s += String.fromCharCode(b);
    return btoa(s);
  }), 'base64');
  await add(pdf('big.pdf', big), pdf('t.pdf', makePdf('TTT')));
  await status.getByText('2 files, 2 pages').waitFor();
  d = await save('small', '', true);
  await status.getByText('Final size: ').waitFor();
  assert(d.data.length < big.length / 2, `${big.length} to ${d.data.length}`);
  assert.deepEqual(texts(d.data), ['TTT']);
  const light = d.data;
  await add(pdf('big.pdf', big), pdf('t.pdf', makePdf('TTT')));
  await status.getByText('2 files, 2 pages').waitFor();
  d = await save('small', 'pw', true);
  q.FS.writeFile('/r', d.data);
  assert.notEqual(q.callMain(['--decrypt', '/r', '/t']), 0);
  assert.equal(q.callMain(['--decrypt', '--password=pw', '/r', '/t']), 0);
  // Pictures that are already light: the stronger setting is offered, and it helps.
  await clear();
  await add(pdf('light.pdf', light));
  await status.getByText('2 pages').waitFor();
  await saveBtn.click();
  await page.check('#svsmall');
  // Nothing runs until Save or Preview is pressed.
  await page.waitForTimeout(300);
  assert(!await page.locator('#svsize').isVisible());
  await page.click('#svok');
  await page.locator('#sverr').getByText('Tap Save again').waitFor();
  await page.locator('#svsize').getByText('Try Smallest size').waitFor();
  assert.match(await page.locator('#svsize').textContent(), /^\d+ KB/);
  await page.getByLabel('Smallest size').check();
  await page.click('#svview');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 2);
  await page.click('#edcancel');
  await page.locator('#svsize').getByText(/^Final size: \d+ KB$/).waitFor();
  const shown = await page.locator('#svsize').textContent();
  const smaller = await download(() => page.click('#svok'));
  assert.equal(shown, `Final size: ${Math.round(smaller.data.length / 1000)} KB`);
  assert(smaller.data.length < light.length * .8, `${light.length} to ${smaller.data.length}`);
  assert.deepEqual(texts(smaller.data), ['TTT']);
  await page.locator('#svdlg').waitFor({ state: 'hidden' });
  await clear();

  // iPhone: Save opens the share screen with the finished file. Closing it keeps the dialog open.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOT ? 2 : 1, colorScheme: 'dark', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  await phone.addInitScript(() => {
    window.shared = []; window.answers = []; window.builds = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, t) { if (m.compress) window.builds++; return post.call(this, m, t); };
    Object.defineProperty(navigator, 'standalone', { value: !location.search });
    navigator.canShare = () => true;
    navigator.share = async d => { const a = window.answers.shift(); if (a) throw new DOMException('', a); const b = new Uint8Array(await d.files[0].arrayBuffer()); let t = ''; for (const c of b) t += String.fromCharCode(c); window.last = btoa(t); window.shared.push([d.files[0].name, d.files[0].type, d.files[0].size]); };
  });
  const ph = await phone.newPage();
  ph.setDefaultTimeout(8000);
  ph.on('pageerror', e => problems.push(String(e)));
  await ph.goto(BASE + '/pdf');
  await ph.setInputFiles('#pick', pdf('i.pdf', makePdf('III')));
  await ph.locator('#msg').getByText('1 page.').waitFor();
  await ph.click('#savebtn');
  if (process.env.SHOT) await ph.screenshot({ path: process.env.SHOT + '-phone.png' });
  await ph.evaluate(() => { answers = ['NotAllowedError', 'AbortError']; });
  await ph.click('#svok');
  await ph.locator('.toast').getByText('Tap Save once more').waitFor();
  if (process.env.SHOT) { await ph.check('#svsmall'); await ph.check('#addpw'); await ph.screenshot({ path: process.env.SHOT + '-phone2.png' }); await ph.uncheck('#svsmall'); await ph.uncheck('#addpw'); }
  await ph.click('#svok');
  await ph.waitForFunction(() => !answers.length && !document.querySelector('#svok').disabled);
  assert(await ph.locator('#svdlg').isVisible());
  await ph.click('#svok');
  await ph.locator('.toast').getByText('File saved').waitFor();
  assert.equal(await ph.locator('#list > li').count(), 0);
  const [sent] = await ph.evaluate(() => shared);
  assert.deepEqual(sent.slice(0, 2), ['i.pdf', 'application/pdf']);
  assert(sent[2] > 300);
  // Images become one-page PDFs as they are added, and merge with PDFs.
  await page.bringToFront();
  while (await page.locator('#list .rm').count()) await page.locator('#list .rm').first().click();
  const image = async (type, w, h) => Buffer.from((await page.evaluate(([type, w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').fillRect(0, 0, w / 2, h / 2); return c.toDataURL(type); }, [type, w, h])).split(',')[1], 'base64');
  await page.setInputFiles('#pick', [
    { name: 'photo.one.jpg', mimeType: 'image/jpeg', buffer: await image('image/jpeg', 400, 300) },
    pdf('mid.pdf', makePdf('MID')),
    { name: 'shot.PNG', mimeType: '', buffer: await image('image/png', 300, 600) },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
  ]);
  await page.locator('#msg').getByText('broken.png').waitFor();
  assert.deepEqual(await page.locator('#list .fname').allTextContents(), ['photo.one.pdf', 'mid.pdf', 'shot.pdf']);
  await page.click('#savebtn');
  const [mixed] = await Promise.all([page.waitForEvent('download'), page.click('#svok')]);
  const mixedPdf = require('fs').readFileSync(await mixed.path());
  assert(texts(mixedPdf).includes('MID'));
  assert.equal(mixedPdf.toString('latin1').split('/DCTDecode').length - 1, 2);

  // Like a phone: no type, no extension, and an image opener that refuses. All three must arrive, in order.
  await page.evaluate(() => { window.realSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, set() { setTimeout(() => this.onerror?.(new Event('error'))); } }); });
  await page.setInputFiles('#pick', [
    { name: 'IMG_1', mimeType: '', buffer: await image('image/jpeg', 400, 300) },
    { name: 'IMG_2', mimeType: 'application/octet-stream', buffer: await image('image/png', 300, 400) },
    pdf('last.pdf', makePdf('LAST')),
  ]);
  await page.locator('#msg').getByText('3 files, 3 pages').waitFor();
  assert.deepEqual(await page.locator('#list .fname').allTextContents(), ['IMG_1.pdf', 'IMG_2.pdf', 'last.pdf']);
  await page.evaluate(() => Object.defineProperty(HTMLImageElement.prototype, 'src', window.realSrc));
  while (await page.locator('#list .rm').count()) await page.locator('#list .rm').first().click();

  // Turning pages: in a file, then again in the final preview, with a delete and a change of setting on top.
  const turnsOf = data => { q.FS.writeFile('/r', data); q.callMain(['--qdf', '--object-streams=disable', '/r', '/t']); return [...Buffer.from(q.FS.readFile('/t')).toString('latin1').matchAll(/\/Rotate (\d+)/g)].map(m => +m[1]); };
  const tall = text => Buffer.from(makePdf(text).toString('latin1').replace('[0 0 200 200]', '[0 0 200 300]'), 'latin1');
  q.FS.writeFile('/a', tall('R1')); q.FS.writeFile('/b', tall('R2'));
  assert.equal(q.callMain(['--empty', '--pages', '/a', '1', '/b', '1', '--', '/ab']), 0);
  const turn = n => page.locator('#strip .pg').nth(n).locator('.turn');
  await page.setInputFiles('#pick', [pdf('r1.pdf', Buffer.from(q.FS.readFile('/ab'))), pdf('r2.pdf', makePdf('R3'))]);
  await page.locator('#msg').getByText('2 files, 3 pages').waitFor();
  await page.locator('#list .info').first().press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 2);
  const shape = () => page.locator('#strip canvas').nth(1).evaluate(c => c.width / c.height);
  const upright = await shape();
  await turn(1).click();
  assert(Math.abs(await shape() * upright - 1) < 0.05);
  await page.click('#eddone');
  await page.locator('#msg').getByText('1 page turned.').waitFor();
  await page.click('#savebtn');
  await page.click('#svview');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 3);
  await turn(1).click(); await turn(2).click(); await turn(2).click(); await turn(2).click();
  await page.locator('#strip .pg').nth(0).locator('.x').click();
  await page.click('#eddone');
  await page.locator('#svsub').getByText('1 page deleted, 2 pages turned').waitFor();
  await page.check('#svsmall');
  const [turnedFile] = await Promise.all([page.waitForEvent('download'), page.click('#svok')]);
  assert.deepEqual(turnsOf(require('fs').readFileSync(await turnedFile.path())), [180, 270]);

  // Changing text: in a file, again in the saved result, then in the final preview with a later change of setting.
  const plain = data => { q.FS.writeFile('/r', data); assert.equal(q.callMain(['--qdf', '--object-streams=disable', '/r', '/t']), 0); return Buffer.from(q.FS.readFile('/t')).toString('latin1'); };
  const openText = async n => {
    await page.locator('#strip .pg').nth(n).press('Enter');
    await page.locator('#pvstage [data-sharp]').waitFor();
    await page.press('#pvstage', 'Enter');
  };
  const keep = async () => { await page.click('#pvedit'); await page.locator('#pvsub').getByText('Hold to edit').waitFor(); await page.click('#pvclose'); }; // the tick, then Close
  const lines = () => page.locator('.line').evaluateAll(a => a.map(b => b.getAttribute('aria-label').slice(8)));
  const change = async (from, to) => { await page.getByRole('button', { name: 'Change: ' + from, exact: true }).press('Enter'); assert.equal(await page.inputValue('#pvtext'), from); await page.fill('#pvtext', to); };
  await page.setInputFiles('#pick', pdf('letter.pdf', makePdf('Before')));
  await page.locator('#msg').getByText('1 page.').waitFor();
  await page.locator('#list .info').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 1);
  // Holding the page starts the editing; Cancel puts it back; Copy takes a line or the whole page.
  await page.locator('#strip .pg').nth(0).press('Enter');
  await page.locator('#pvstage [data-sharp]').waitFor();
  assert(await page.locator('#pvedit').isHidden());
  const picked = () => page.evaluate(() => getSelection().toString().trim()), copied = () => page.evaluate(() => navigator.clipboard.readText());
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const sheet = await page.locator('.pvpage').boundingBox();
  // While not editing, text can be selected and copied, and nothing else on the screen.
  await page.locator('.words p').waitFor();
  const word = await page.locator('.words p').boundingBox(), onWord = [word.x + word.width / 2, word.y + word.height / 2];
  await page.mouse.dblclick(...onWord);
  await page.click('#pvcopy');
  assert.equal(await copied(), 'Before');
  await page.evaluate(() => { getSelection().removeAllRanges(); return navigator.clipboard.writeText(''); });
  await page.locator('#pvbar').waitFor({ state: 'hidden' });
  await page.mouse.move(...onWord); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); // holding it selects, and doesn't edit
  assert.equal(await picked(), 'Before');
  assert(await page.locator('#pvedit').isHidden());
  await page.click('#pvcopy');
  assert.equal(await copied(), 'Before');
  await page.click('#pvgo'); // edits that line
  assert.equal(await page.inputValue('#pvtext'), 'Before');
  await page.click('#pvclose');
  await page.locator('.words p').waitFor();
  await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('pvdlg')));
  assert.equal(await picked(), 'Before');
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.mouse.move(sheet.x + 50, sheet.y + 50); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(500);
  assert(await page.locator('#pvedit').isHidden()); // a tap does nothing
  await page.mouse.down(); await page.locator('#pvedit').waitFor(); await page.mouse.up();
  assert.equal(await page.locator('#pvtext').count(), 0);
  assert.equal(await picked(), '');
  await page.locator('.line').first().waitFor();
  await change('Before', 'Gone');
  await page.click('#pvcopy');
  assert.equal(await copied(), 'Gone');
  await page.press('#pvtext', 'Enter');
  await page.getByRole('button', { name: 'Change: Gone', exact: true }).waitFor();
  await page.click('#pvclose'); // Cancel
  await page.locator('#pvsub').getByText('Hold to edit').waitFor();
  await page.focus('#pvstage'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Change: Before', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Copy all' }).click();
  assert.equal(await copied(), 'Before');
  await change('Before', 'Caf\u00e9');
  await page.press('#pvtext', 'Enter');
  await page.getByRole('button', { name: 'Change: Caf\u00e9', exact: true }).waitFor();
  await change('Caf\u00e9', 'Again');
  await keep(); // Done also takes what was typed
  await page.click('#eddone');
  await page.locator('#msg').getByText('text changed.').waitFor();
  await page.locator('#list .info').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 1);
  await openText(0);
  await page.locator('.line').first().waitFor();
  assert.deepEqual(await lines(), ['Again']); // not the covered text
  await keep();
  await page.click('#edcancel');
  await page.setInputFiles('#pick', pdf('two.pdf', makePdf('Second')));
  await page.locator('#msg').getByText('2 files, 2 pages').waitFor();
  await page.click('#savebtn');
  await page.click('#svview');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 2);
  await openText(1);
  await change('Second', '\u20b9500');
  await page.press('#pvtext', 'Enter');
  await page.getByRole('button', { name: 'Change: \u20b9500', exact: true }).waitFor();
  // Tapping an empty place adds text there. It can be resized and dragged, and an empty one leaves nothing.
  const tap = async (x, y) => { const b = await page.locator('.pvpage').boundingBox(); await page.mouse.click(b.x + b.width * x, b.y + b.height * y); };
  await tap(0.3, 0.2);
  await page.fill('#pvtext', 'Added');
  await page.click('#pvmore'); // the typing goes on
  assert(await page.locator('#pvtext').evaluate(i => i === document.activeElement));
  await tap(0.9, 0.9); // a tap elsewhere takes the text, and adds nothing there
  const added = page.getByRole('button', { name: 'Change: Added', exact: true });
  await added.waitFor();
  assert.equal(await page.locator('#pvtext').count(), 0);
  assert.equal((await lines()).length, 2);
  await page.waitForTimeout(300); // zooming back out
  const was = await added.boundingBox();
  await page.mouse.move(was.x + 5, was.y + 5); await page.mouse.down(); await page.mouse.move(was.x + 45, was.y + 65, { steps: 4 }); await page.mouse.up();
  const is = await added.boundingBox();
  assert(Math.abs(is.x - was.x - 40) < 2 && Math.abs(is.y - was.y - 60) < 2);
  await tap(0.7, 0.95);
  await page.press('#pvtext', 'Enter');
  assert.equal((await lines()).length, 2);
  await page.waitForTimeout(300);
  // Escape leaves a line as it was, and the page open.
  await added.press('Enter');
  await page.fill('#pvtext', 'No');
  await page.press('#pvtext', 'Escape');
  await added.waitFor();
  // Signing: drawn once, kept as lines, added twice, then one removed.
  await page.click('#pvsign');
  assert(await page.locator('#sgadd').isDisabled());
  const pad = await page.locator('#sgpad').boundingBox();
  await page.mouse.move(pad.x + 40, pad.y + 120); await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(pad.x + 40 + i * 10, pad.y + 100 + 40 * Math.sin(i));
  await page.mouse.up();
  await page.getByLabel('Blue ink').check({ force: true });
  await page.click('#sgadd');
  const signature = page.getByRole('button', { name: 'Signature', exact: true });
  const small = await signature.boundingBox();
  await page.click('#pvmore');
  assert((await signature.boundingBox()).width > small.width * 1.1);
  // Holding and dragging it selects nothing.
  const hold = await signature.boundingBox();
  await page.mouse.move(hold.x + 9, hold.y + 9); await page.mouse.down(); await page.waitForTimeout(400); await page.mouse.move(hold.x - 20, hold.y - 30, { steps: 5 }); await page.mouse.up();
  assert.equal(await picked(), '');
  assert(Math.abs((await signature.boundingBox()).x - hold.x + 29) < 2);
  await page.locator('#pvstage').click({ position: { x: 2, y: 2 } }); // done with the first
  await page.click('#pvsign');
  await page.click('#sgadd');
  assert.equal(await signature.count(), 2);
  await page.click('#pvset');
  assert.equal(await signature.count(), 1);
  await keep();
  await page.locator('#strip .pg').nth(1).press('ArrowLeft');
  await page.click('#eddone');
  await page.locator('#svsub').getByText('text changed, signed').waitFor();
  await page.check('#svsmall'); // makes the file again, with the same changes
  const [letter] = await Promise.all([page.waitForEvent('download'), page.click('#svok')]);
  const wrote = plain(fs.readFileSync(await letter.path()));
  assert(wrote.includes('(Added) Tj'));
  assert.equal(wrote.match(/^0\.0784 0\.1961 0\.6275 RG/gm).length, 1);
  assert(wrote.includes('(Again) Tj') && !wrote.includes('(Caf'));
  assert.equal(wrote.match(/\/TinyP\d+ Do/g).length, 1);

  // A file that opens without a password but is locked for changes.
  while (await page.locator('#list .rm').count()) await page.locator('#list .rm').first().click();
  q.FS.writeFile('/i', makePdf('Guarded'));
  assert.equal(q.callMain(['/i', '--encrypt', '', 'owner', '256', '--modify=none', '--', '/o']), 0);
  await page.setInputFiles('#pick', pdf('guarded.pdf', Buffer.from(q.FS.readFile('/o'))));
  await page.locator('#list .info').filter({ hasText: '1 page' }).press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 1);
  await openText(0);
  await change('Guarded', 'Works');
  await keep();
  await page.click('#eddone');
  await page.locator('#msg').getByText('Updated guarded.pdf: text changed.').waitFor();
  await page.click('#savebtn');
  const [got] = await Promise.all([page.waitForEvent('download'), page.click('#svok')]);
  assert(plain(fs.readFileSync(await got.path())).includes('(Works) Tj'));
  await page.locator('#list .rm').waitFor({ state: 'detached' });

  // JPEG 2000 pictures, common in scanned books, are compressed too.
  await page.bringToFront();
  while (await page.locator('#list .rm').count()) await page.locator('#list .rm').first().click();
  await page.setInputFiles('#pick', require('path').join(__dirname, 'jpeg2000.pdf'));
  await page.locator('#msg').getByText('1 page.').waitFor();
  await page.click('#savebtn');
  await page.check('#svsmall');
  await page.getByLabel('Smallest size').check();
  const [scan] = await Promise.all([page.waitForEvent('download'), page.click('#svok')]);
  const scanned = require('fs').readFileSync(await scan.path());
  assert(scanned.includes('/DCTDecode') && !scanned.includes('/JPXDecode'));
  // Preview shows the final file. Pages deleted there are gone from the saved file, which is compressed only once.
  await ph.setInputFiles('#pick', [pdf('big.pdf', big), pdf('i.pdf', makePdf('III')), pdf('j.pdf', makePdf('JJJ'))]);
  await ph.locator('#msg').getByText('3 files, 3 pages').waitFor();
  await ph.click('#savebtn');
  await ph.evaluate(() => { builds = 0; });
  await ph.check('#svsmall');
  assert.equal(await ph.evaluate(() => builds), 0);
  await ph.click('#svview');
  await ph.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 3);
  assert.match(await ph.locator('#edsub').textContent(), /^Final PDF · \d/);
  if (process.env.SHOT) await ph.screenshot({ path: process.env.SHOT + '-final.png' });
  await ph.locator('#strip .pg').nth(1).press('Enter');
  await ph.locator('#pvstage [data-sharp]').waitFor();
  await ph.click('#pvclose');
  await ph.locator('#strip .pg').nth(1).locator('.x').click();
  await ph.click('#eddone');
  await ph.locator('#svsub').getByText('1 page deleted').waitFor();
  // Previewing again shows the edited file, and a second edit adds to the first.
  await ph.click('#svview');
  await ph.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 2);
  await ph.locator('#strip .pg').nth(1).press('ArrowLeft');
  await ph.click('#eddone');
  await ph.locator('#eddlg').waitFor({ state: 'hidden' });
  if (process.env.SHOT) await ph.screenshot({ path: process.env.SHOT + '-after.png' });
  await ph.click('#svok');
  await ph.locator('.toast').getByText('File saved').waitFor();
  assert.equal(await ph.evaluate(() => builds), 1);
  const final = Buffer.from(await ph.evaluate(() => window.last), 'base64');
  assert.deepEqual(texts(final), ['JJJ']);
  q.FS.writeFile('/r', final);
  assert(final.length < big.length / 2);
  await ph.setInputFiles('#pick', pdf('i.pdf', makePdf('III')));
  await ph.locator('#msg').getByText('1 page.').waitFor();
  await ph.click('#savebtn');
  await ph.click('#svclose');
  assert(!await ph.locator('#svdlg').isVisible());
  // The same phone in Safari, not the installed app: Save downloads directly.
  await ph.goto(BASE + '/pdf?safari');
  await ph.setInputFiles('#pick', pdf('s.pdf', makePdf('SSS')));
  await ph.locator('#msg').getByText('1 page.').waitFor();
  await ph.click('#savebtn');
  const [direct] = await Promise.all([ph.waitForEvent('download'), ph.click('#svok')]);
  assert.equal(direct.suggestedFilename(), 's.pdf');
  await phone.close();

  // Page editor: see thumbnails, move a page and delete one.
  await add(pdf('m.pdf', merged));
  await row(0).locator('.info').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 3);
  await page.locator('.pg').nth(2).press('ArrowLeft');
  // Finger: hold and drag moves a page, hold still shows it full screen, a quick tap does nothing.
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const order = () => page.locator('#strip .pg').evaluateAll(a => a.map(c => c.dataset.p).join());
  const preview = page.locator('#pvdlg');
  const at = await page.locator('#strip .pg').nth(0).boundingBox(), tx = at.x + 60, ty = at.y + 60;
  assert.equal(await order(), '1,3,2');
  await touch('touchStart', tx, ty); await touch('touchEnd');
  await touch('touchStart', tx, ty);
  await page.waitForTimeout(400);
  for (let i = 1; i <= 8; i++) await touch('touchMove', tx + i * 20, ty);
  await page.waitForTimeout(500);
  assert(!await preview.isVisible());
  await touch('touchEnd');
  assert.equal(await order(), '3,1,2');
  await touch('touchStart', tx, ty);
  await preview.waitFor();
  await touch('touchEnd');
  await page.locator('#pvstage [data-sharp]').waitFor();
  assert.equal(await page.locator('#pvtitle').textContent(), 'Page 3');
  await shot('preview');
  await page.click('#pvclose');
  assert.equal(await order(), '3,1,2');
  await page.locator('#strip .pg').nth(0).press('ArrowRight');
  // Mouse: hold still.
  await page.mouse.move(tx, ty);
  await page.mouse.down();
  await preview.waitFor();
  await page.mouse.up();
  assert.equal(await page.locator('#pvtitle').textContent(), 'Page 1');
  await page.click('#pvclose');
  assert.equal(await order(), '1,3,2');

  // Deleted pages stay in view, marked, and can be brought back. The last page can't be deleted.
  const labels = () => page.locator('#strip .pnum').allTextContents();
  const cross = n => page.locator('#strip .pg').nth(n).locator('.x');
  await cross(0).click();
  await cross(1).click();
  assert.deepEqual(await labels(), ['Deleted', 'Deleted', '1  (was 2)']);
  assert(await cross(2).isDisabled());
  await cross(1).click();
  assert.deepEqual(await labels(), ['Deleted', '1  (was 3)', '2']);
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 3);
  await shot('pages');
  await page.click('#eddone');
  await status.getByText('1 page deleted').waitFor();
  assert.deepEqual(texts((await save()).data), ['BBB', 'CCC']);
  await clear();

  // A non-PDF is reported and not added.
  await add(pdf('junk.pdf', Buffer.from('junk')));
  await status.getByText('Skipped junk.pdf').waitFor();

  // Scan from a photo: the page is found on a dark table, adjusted and turned into a PDF.
  const photo = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
    const x = c.getContext('2d');
    x.fillStyle = '#333'; x.fillRect(0, 0, 900, 1200);
    x.translate(450, 600); x.rotate(.08); x.fillStyle = '#eee'; x.fillRect(-300, -420, 600, 840);
    x.fillStyle = '#111'; x.font = '60px sans-serif'; x.fillText('Receipt', -200, -300);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  await page.click('#scanbtn');
  await shot('scan');
  await page.setInputFiles('#scimport', { name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo, 'base64') });
  await page.locator('#scstrip .pg').waitFor();
  await page.locator('#scstrip .pg').click();
  await page.click('[data-f=bw]');
  await shot('adjust');
  await page.click('#addone');
  await page.locator('#addlg').waitFor({ state: 'hidden' });
  // The live camera (a fake one in this test) also adds a page.
  await page.click('#sclive');
  await page.waitForFunction(() => document.querySelector('#scvideo').videoWidth > 0);
  await page.click('#shutter');
  await page.waitForFunction(() => document.querySelectorAll('#scstrip .pg').length === 2);
  await page.click('#scsave');
  await status.getByText('with 2 pages').waitFor();
  d = await save('scan');
  assert.equal(d.data.toString('latin1').match(/\/DCTDecode/g).length, 2);

  // Works with no network after first use.
  await ctx.setOffline(true);
  await page.reload();
  await add(pdf('off.pdf', encrypt('EEE', 'x', 'y', '256')));
  await row(0).locator('.lock').waitFor();
  await unlock(0, 'x');
  await status.getByText('1 page.').waitFor();
  assert.deepEqual(texts((await save()).data), ['EEE']);

  assert.deepEqual(problems.filter(p => !/ERR_INTERNET_DISCONNECTED/.test(p)), []);
  await browser.close();
  console.log('PDF tool: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
