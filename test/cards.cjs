// Browser test of the Cards app. Start `npm run dev` first, then `npm test`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const createEngine = require('../public/vendor/qpdf-0.3.1/qpdf.js');
const BASE = process.env.BASE_URL || 'http://localhost:8787';

// A one-page statement. Each row: [text, x, text, x, ...]
function makePdf(rows) {
  const s = 'BT /F 9 Tf ' + rows.flatMap((r, i) => r.map((t, k) => k % 2 ? '' : `1 0 0 1 ${r[k + 1]} ${760 - i * 16} Tm (${t.replace(/[()\\]/g, '\\$&')}) Tj`)).join(' ') + ' ET';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>',
    `<</Length ${s.length}>>stream\n${s}\nendstream`];
  let b = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(b.length); b += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = b.length;
  return Buffer.from(b + `xref\n0 5\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
}

(async () => {
  const q = await createEngine({ noInitialRun: true });
  q.FS.writeFile('/i', makePdf([
    ['HDFC Bank Credit Card Statement', 40], ['Card No: 4355 84XX XXXX 1234', 40], ['Statement Date', 40, '10/12/2026', 160],
    ['Payment Due Date', 40, 'Total Dues', 200, 'Minimum Amount Due', 340], ['28/12/2026', 40, '12,500.00', 200, '625.00', 340],
    ['Credit Limit', 40, 'Available Credit Limit', 200], ['1,00,000.00', 40, '87,500.00', 200],
    ['15/11/2026', 40, 'SWIGGY BANGALORE', 130, '500.00', 460], ['05/12/2026', 40, 'AMAZON <b>PAY</b>', 130, '12,000.00', 460], ['01/12/2026', 40, 'NEFT PAYMENT', 130, '3,000.00 Cr', 460]]));
  assert.equal(q.callMain(['/i', '--encrypt', 'TEST1234', 'owner', '256', '--', '/o']), 0);
  const statement = { name: 'dec.pdf', mimeType: 'application/pdf', buffer: Buffer.from(q.FS.readFile('/o')) };

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: process.env.SHOT ? 2 : 1, timezoneId: 'Asia/Kolkata', locale: 'en-IN', colorScheme: process.env.LIGHT ? 'light' : 'dark' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date('2026-12-22T10:00:00+05:30'));
  const problems = [], outside = [];
  page.on('console', m => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', e => problems.push(String(e)));
  ctx.on('request', r => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:')) outside.push(r.url()); });
  const shot = async name => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage: !await page.locator('dialog[open]').count() }); };
  const btn = name => page.getByRole('button', { name, exact: true });
  const add = async name => { await btn('Add').click(); await page.locator('.pick button').filter({ hasText: new RegExp('^' + name) }).click(); };
  const has = text => page.locator('#view').getByText(text).first().waitFor();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.cards));
  const dlg = page.locator('dialog');
  const download = async click => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return fs.readFileSync(await d.path(), 'utf8'); };

  await page.goto(BASE + '/cards');
  await has('All your credit cards in one place'); await shot('empty');

  // An SMS makes its card. The statement then knows that purchase.
  await add('Bank SMS');
  await dlg.locator('textarea').fill('Rs.12000.00 spent on HDFC Bank Card x1234 at AMAZON on 2026-12-04. Not you?\nRs.750.00 spent on HDFC Bank Card x1234 at UBER on 2026-12-15. Not you?');
  await btn('Read').click();
  await dlg.getByText('Found 2 transactions').waitFor();
  await dlg.locator('.acts').getByRole('button', { name: 'Add' }).click();
  await has('HDFC card');

  // A locked statement: wrong password, right password, review, save.
  await page.setInputFiles('#pdfs', statement);
  await dlg.getByLabel('Password').fill('nope'); await btn('Open').click();
  await dlg.getByText('Wrong password').waitFor();
  await dlg.getByLabel('Password').fill('TEST1234'); await btn('Open').click();
  await dlg.getByText('Check this statement').waitFor(); await shot('review');
  assert.equal(await dlg.getByLabel('Total due').inputValue(), '12500');
  assert.equal(await dlg.getByLabel('Due date').inputValue(), '2026-12-28');
  assert.equal(await dlg.getByLabel('Card name').isVisible(), false, 'the card is recognised');
  assert.equal(await dlg.locator('.rev input:checked').count(), 2);
  assert.equal(await dlg.locator('.rev b b').count(), 0, 'text from a file is never HTML');
  await btn('Save').click();
  await has('Due in 6 days'); await shot('card');
  let d = await saved();
  assert.deepEqual([d.cards.length, d.bills.length, d.txs.length, d.cards[0].limit], [1, 1, 4, 10000000]);
  assert.equal(d.txs.filter(t => t.bill).length, 3);
  assert(!JSON.stringify(d).includes('TEST1234'), 'the password is not saved');

  // Reading it again adds nothing, and the password isn't asked twice.
  await page.setInputFiles('#pdfs', statement);
  await dlg.getByText('Check this statement').waitFor();
  assert.equal(await dlg.locator('.rev input:checked').count(), 0);
  await btn('Save').click();
  await page.getByText('Saved the bill and 0 transactions').waitFor();
  assert.equal((await saved()).txs.length, 4);
  assert.equal((await saved()).bills.length, 1);

  // Two more cards by hand; one overdue. The overdue one comes first.
  for (const [name, last4, limit, bill] of [['Axis Ace', '9876', '200000', ['8000.50', '400', '2026-12-20', '2026-12-01']], ['Amex Gold', '1005', '', null]]) {
    await add('Card'); await dlg.getByLabel('Card name').fill(name); await dlg.getByLabel('Last 4 digits').fill(last4); await dlg.getByLabel('Credit limit').fill(limit); await btn('Save').click();
    await has('No bill yet');
    if (!bill) continue;
    await btn('Add bill').click();
    for (const [i, l] of ['Total due', 'Minimum due', 'Due date', 'Statement date'].entries()) await dlg.getByLabel(l).fill(bill[i]);
    await btn('Save').click(); await has('Overdue by 2 days');
  }
  await page.getByRole('link', { name: 'Cards', exact: true }).click();
  await has('1 bill overdue');
  assert.equal(await page.locator('.big').textContent(), '₹20,500.50');
  assert.match(await page.locator('.plastic').first().textContent(), /Axis Ace/); await shot('home');

  // Reminders.
  const ics = await download(() => btn('Add due dates to calendar').click());
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert(ics.includes('DTSTART;VALUE=DATE:20261228\r\nDTEND;VALUE=DATE:20261229'));
  assert(ics.replace(/\r\n /g, '').includes('SUMMARY:Pay HDFC card ••1234: ₹12\\,500'));
  assert(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));

  // Part payment, then the rest.
  await page.locator('.plastic', { hasText: 'HDFC' }).click();
  await btn('Record payment').click(); await dlg.getByLabel('Amount paid').fill('2,500'); await btn('Record').click();
  await page.getByText('Payment recorded').waitFor();
  assert.equal(await page.locator('.sum').textContent(), '₹10,000');
  await btn('Record payment').click(); await btn('Record').click();
  await page.locator('.pill', { hasText: /^Paid$/ }).waitFor();
  assert.equal(await btn('Record payment').count(), 0);

  // Spends: payments don't count. A changed category is kept for the shop.
  await page.getByRole('link', { name: 'Spends', exact: true }).click();
  assert.equal(await page.locator('.big').textContent(), '₹12,750'); await shot('spends');
  await page.locator('.item', { hasText: 'Uber' }).click();
  await dlg.getByLabel('Category').selectOption('Fun'); await btn('Save').click();
  await add('Transaction'); await dlg.getByLabel('Amount').fill('100'); await dlg.getByLabel('Paid to').fill('Uber'); await btn('Save').click();
  await page.getByText('Transaction added').waitFor();
  assert.deepEqual((await saved()).txs.filter(t => t.text === 'Uber').map(t => t.cat), ['Fun', 'Fun']);
  await page.locator('.cat', { hasText: 'Fun' }).click();
  assert.equal(await page.locator('.item').count(), 2);
  await page.getByRole('button', { name: 'November, ₹500' }).click();
  await has('Swiggy');
  await page.getByPlaceholder('Search').pressSequentially('zz'); await has('Nothing matches.');

  await btn('Hide amounts').click();
  assert(!/₹\d/.test(await page.locator('#view').textContent()));
  await btn('Hide amounts').click();

  // Backup, delete, restore, and a file that isn't a backup.
  await page.getByRole('link', { name: 'Cards', exact: true }).click();
  d = await saved();
  await btn('Back up').click();
  const file = await download(() => btn('Download').click());
  assert.deepEqual(JSON.parse(file), d);
  await btn('Delete everything').click(); await btn('Delete').click();
  await has('All your credit cards in one place');
  await page.setInputFiles('#backup', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"v":1}') });
  await page.getByText('That isn’t a Cards backup.').waitFor();
  await page.setInputFiles('#backup', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await page.getByText('Backup restored').waitFor();
  assert.deepEqual(await saved(), d);

  // Works offline, and with the data still there.
  await page.waitForFunction(async () => { const k = (await (await caches.open('tiny-v2')).keys()).map(r => r.url); return navigator.serviceWorker.controller && k.some(u => u.endsWith('/cards')) && k.some(u => u.endsWith('/cards-parse.js')); });
  await ctx.setOffline(true); await page.reload(); await has('Axis Ace'); await ctx.setOffline(false);

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scrolling');
  assert.deepEqual(problems, []); assert.deepEqual(outside, []);
  await browser.close();
  console.log('Cards: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
