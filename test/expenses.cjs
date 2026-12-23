// Browser test of the expenses app. Gmail and Google sign-in are played by this file; every email is made up.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8787', SHOTS = process.env.SHOTS;

// The app works by month, so the made-up payments fall in the current one, whatever day the test runs.
const now = new Date(), two = n => String(n).padStart(2, '0'), Y = now.getFullYear(), M = now.getMonth(), MM = two(M + 1);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][M], yy = String(Y).slice(2);
const at = (d, h = 12, m = 0) => Date.UTC(Y, M, d, h, m) - 5.5 * 36e5;
const icici = (amt, shop, d, t) => ['credit_cards@icici.bank.in', 'Transaction alert for your ICICI Bank Credit Card', `<td>Dear Customer,<br>Your ICICI Bank Credit Card XX1111 has been used for a transaction of INR ${amt} on ${MON} ${two(d)}, ${Y} at ${t}. Info: ${shop}. The Available Credit Limit on your card is INR 1,00,000.00</td>`, at(d)];
const hsbc = (amt, shop, d, h, m) => ['hsbc@hsbc.bank.in', 'Credit Card Transaction Alert', `<td>We’re writing to confirm that your HSBC Credit Card xx2222 was used for a transaction of ${amt} at ${shop} on ${two(d)}/${MM}/${yy}. Available limit: INR 90,000.00</td>`, at(d, h, m)];
const hdfc = (amt, shop, d, t) => ['alerts@hdfcbank.bank.in', 'A payment was made using your Credit Card', `<p>We would like to inform you that <b>Rs. ${amt}</b> has been debited from your HDFC Bank Credit Card ending <b>3333</b> towards <b>${shop}</b> on <b>${two(d)} ${MON}, ${Y} at ${t}</b>.</p>`, at(d)];
const dcb = (amt, shop, d, t, ref) => ['alerts@dcb.bank.in', 'DCB Bank email alert: Account debit intimation', `Your DCB Account Number ***4444 was debited with INR ${amt} on ${two(d)}-${MM}-${Y} ${t} IST at VS/${ref}/15:14:15/${shop}/SOME CITY . Available Bal is INR 5000.00`, at(d), 'text/plain'];
const ONE = [
  icici('1,820.00', 'AMAZON PAY IN E COMMERCE', 1, '10:11:12'),
  icici('249.00', 'YOUTUBE CYBS SI', 1, '11:22:33'),
  icici('249.00', 'YOUTUBE CYBS SI', 1, '11:22:33'),                       // the bank sent this one twice
  hsbc('INR 1210.00', 'MOONLIGHT ASIAN KITCHE', 1, 20, 0),
  hsbc('INR 20.00', 'CORNER TEA', 1, 9, 0), hsbc('INR 20.00', 'CORNER TEA', 1, 16, 0),   // two real teas
  hsbc('INR 640.00', 'GREEN BASKET', 1, 18, 0), hsbc('INR 640.00', 'GREEN BASKET', 1, 18, 2), // maybe one payment
  hsbc('USD 12.50', 'CLOUD THING', 1, 11, 0),
  ['alerts@axis.bank.in', 'INR 415 spent', `<tr><td>Transaction Amount:</td><td>INR 415</td></tr><tr><td>Merchant Name:</td><td>SUNRISE PHARM</td></tr><tr><td>Axis Bank Credit Card No.</td><td>XX5555</td></tr><tr><td>Date &amp; Time:</td><td>01-${MM}-${Y}, 05:06:07 IST</td></tr>`, at(1)],
  ['alerts@axis.bank.in', 'Scheduled maintenance intimation', 'Our systems will undergo scheduled maintenance.', at(1)],
  ['cbsalerts.sbi@alerts.sbi.bank.in', 'CBSSBI ALERT', `Dear Customer, Your A/C XXXXX996666 has a debit by NACH of Rs 2,500.00 on 01/${MM}/${yy}. Avl Bal Rs 25,000.00.`, at(1)],
];
const TWO = [
  hdfc('412.00', 'RSP*SWIGGY PVT LTD FOO', 1, '20:10:30'), hdfc('386.40', 'UBER INDIA SYSTEMS', 1, '15:20:40'), hdfc('6,150.00', 'AIR INDIA LTD', 1, '13:30:50'),
  ['alerts@hdfcbank.bank.in', 'Declined Transaction', 'We regret to inform you that the transaction of Rs. 45,600.00 on your HDFC Bank Credit Card ending with 3333 has declined.', at(1)],
  ['alerts@hdfcbank.bank.in', 'A new kind of alert', 'Rs. 75.00 has been debited using a wording nobody has seen.', at(1)],
  ['onlinesbicard@sbicard.com', 'Transaction Alert', `<td>This is to inform you that,</td><td>Rs.9,840.50 spent on your SBI Credit Card ending 7777 at SAMPLE INSURANCE on 01/${MM}/${yy}. Trxn. not done by you?</td>`, at(1)],
  ['onlinesbicard@sbicard.com', 'Recurring E-mandate processed', `successfully processed on your SBI Credit Card XX ending with 7777. Please find below details of the transaction:<br>Amount: Rs.2,275.00<br>Merchant: POLICYBAZAAR<br>SiHub ID: AbC<br>Trxn. Ref. No.: 121500000001<br>Date: 01-${MON}-${Y}<br>Time: 19:18:17`, at(1)],
  ['scapiacards@federalbank.co.in', 'Your transaction was successful', `<td>Your payment on 01-${MM}-${Y} at 07:07 PM using your Scapia Federal Visa Credit Card ending in 8888 has been successfully processed.</td><td>Amount</td><td>₹318.60</td><td>Merchant</td><td>7 11somewhere</td><td>Not you? Head to Support</td>`, at(1)],
  ['scapiacards@federalbank.co.in', 'Your transaction has been reversed', '<td>A transaction on your Scapia Federal Visa Credit Card ending in 8888 has been reversed.</td><td>Amount</td><td>₹22.10</td><td>Merchant</td><td>Grab</td><td>Need help? Head to Support</td>', at(1)],
  dcb('940.75', 'DUTY FREE ', 1, '03:14:15 PM', '634000000001'), dcb('152.30', 'WWW.GRAB.CO', 1, '12:05:00 AM', '634000000002'),
  ['alerts@dcb.bank.in', 'Account credit intimation', `Your account number ***4444 is credited by INR 1500.00 on 01-${MM}-${Y} 10:20:30 AM IST on account of inward fund transfer. Available Bal is INR 6500.00`, at(1), 'text/plain'],
];
module.exports = { ONE, TWO };
const b64 = s => Buffer.from(s).toString('base64url');
const mail = ([from, subject, body, got, type = 'text/html'], id) => ({ id, internalDate: String(got), payload: { mimeType: 'multipart/mixed', headers: [{ name: 'From', value: `Alerts <${from}>` }, { name: 'Subject', value: subject }, { name: 'Message-ID', value: `<${id}@bank.example>` }], parts: [{ mimeType: type, body: { data: b64(body) } }] } });
const boxes = { 'one@example.com': ONE.map((m, i) => mail(m, 'a' + i)), 'two@example.com': TWO.map((m, i) => mail(m, 'b' + i)) };
boxes['two@example.com'].push({ ...boxes['one@example.com'][3], id: 'forwarded' });   // sent on by a Gmail filter: still one payment

(async () => {
  const browser = await chromium.launch(), problems = [], reads = [], asked = [];
  let pick = 'one@example.com', deny = false, stale = '';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: 'dark', serviceWorkers: 'block' });
  await ctx.route('https://accounts.google.com/**', r => {
    const q = new URL(r.request().url()).searchParams; asked.push(q);
    const who = q.get('login_hint') || pick;
    const back = new URLSearchParams(deny ? { error: 'access_denied', state: q.get('state') } : { access_token: who, expires_in: 3600, scope: q.get('scope'), state: q.get('state') });
    r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(q.get('redirect_uri') + '#' + back)})</script>` });
  });
  await ctx.route('https://gmail.googleapis.com/**', r => {
    const url = new URL(r.request().url()), who = r.request().headers().authorization?.slice(7), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    const json = o => r.fulfill({ headers, json: o });
    if (who === stale) return r.fulfill({ status: 401, headers, json: {} });
    if (url.pathname.endsWith('/profile')) return json({ emailAddress: who });
    const id = url.pathname.match(/messages\/(\w+)$/)?.[1];
    if (id) { reads.push(id); return json(boxes[who].find(m => m.id === id)); }
    // Two pages, so the paging is used.
    const all = boxes[who].map(m => ({ id: m.id })), second = url.searchParams.has('pageToken');
    json(second ? { messages: all.slice(5) } : { messages: all.slice(0, 5), nextPageToken: 'more' });
  });
  // Google Sheets and Drive, with one sheet kept here. `sheet.rows` is what Claude would see and change.
  const sheet = { made: 0, rows: null, help: '', writes: 0 };
  await ctx.route(/https:\/\/(sheets|www)\.googleapis\.com\/(v4|drive)/, r => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, q = r.request(), url = new URL(q.url());
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers });
    const json = o => r.fulfill({ headers, json: o }), body = q.postDataJSON(), path = decodeURIComponent(url.pathname);
    if (path.includes('/drive/')) return json({ files: sheet.rows ? [{ id: 'sheet1' }] : [] });
    if (path.endsWith('/spreadsheets')) {
      const cells = t => t.data[0].rowData.map(x => x.values.map(v => v.userEnteredValue.stringValue));
      sheet.made++; sheet.rows = cells(body.sheets[0]); sheet.help = cells(body.sheets[1]).join('\n');
      return json({ spreadsheetId: 'sheet1' });
    }
    if (!path.includes('/sheet1/')) return r.fulfill({ status: 404, headers, json: {} });
    if (q.method() === 'GET') return json({ values: sheet.rows });
    sheet.writes++;
    if (path.endsWith(':append')) sheet.rows.push(...body.values);
    else for (const d of body.data) { const [, c, n] = d.range.match(/!([A-Z])(\d+)$/); sheet.rows[n - 1][c.charCodeAt(0) - 65] = d.values[0][0]; }
    assert.equal(url.searchParams.get('valueInputOption') || body.valueInputOption, 'RAW');
    json({});
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => problems.push(String(e)));
  page.on('console', m => m.type() === 'error' && !/401/.test(m.text()) && problems.push(m.text()));
  const idle = () => page.waitForFunction(() => /^Checked/.test(document.getElementById('status').textContent));
  const shot = async name => { if (SHOTS) { await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
  const row = name => page.locator('#days .rows button', { hasText: name });
  const total = async () => (await page.textContent('#msum')).replace(/[^\d.]/g, '');

  const list = () => page.click('#hero'), away = () => page.locator('#mdlg .close').click();
  // The list is redrawn a moment after a tap.
  const totalIs = async n => { for (let i = 0; i < 40 && +await total() !== +n.toFixed(2); i++) await page.waitForTimeout(50); assert.equal(+await total(), +n.toFixed(2)); };

  // First use: nothing to see but one button.
  await page.goto(BASE + '/expenses');
  await shot('1-first');
  await page.click('#start'); await idle();
  assert.match(asked[0].get('client_id'), /^[\w-]+\.apps\.googleusercontent\.com$/);
  assert.equal(new URL(page.url()).hash, '', 'the key must not stay in the address');
  assert.equal(asked[0].get('scope'), 'https://www.googleapis.com/auth/gmail.readonly');
  assert.equal(await row('YouTube').count(), 1, 'the same alert sent twice is one payment');
  assert.equal(await row('Corner Tea').count(), 2, 'two real payments stay two');
  assert.equal(await row('Twice?').count(), 2);

  // A second account joins the first.
  pick = 'two@example.com';
  await page.click('#settings'); await page.click('#add'); await idle();
  assert.equal(await row('45,600').count(), 0, 'a declined payment is not a payment');
  assert.match(await row('Grab').filter({ hasText: 'Scapia' }).textContent(), /\+₹22\.10/);
  assert.match(await row('7-Eleven').textContent(), /₹318\.60.*Groceries.*Scapia card 8888/);
  assert.match(await row('Air India').textContent(), /₹6,150.*Travel.*HDFC card 3333/);
  assert.match(await row('SIP').textContent(), /To sort.*SBI account 6666/);
  // Everything in rupees, less the reversal; without the dollars and the money that came in.
  const sum = 1820 + 249 + 1210 + 40 + 1280 + 415 + 2500 + 412 + 386.4 + 6150 + 9840.5 + 2275 + 318.6 - 22.1 + 940.75 + 152.3;
  await totalIs(sum);
  // The home screen: the total in whole rupees, a bar for each day so far, what isn't sorted, the two
  // biggest categories, each card, and every payment this month.
  assert.equal((await page.textContent('#sum')).replace(/\D/g, ''), String(Math.round(sum)));
  assert.equal(await page.locator('#bars i').count(), Number(new Date(Date.now() + 5.5 * 36e5).toISOString().slice(8, 10)));
  assert.deepEqual(await page.locator('.tile small').allTextContents(), ['To sort', 'Insurance', 'Travel']);
  assert.equal(await page.locator('#latest .rows button').count(), await page.locator('#days .rows button').count());
  assert.equal(await page.locator('#cards button').count(), 8);
  assert(await page.isHidden('#older'));
  // Every bank the app reads has a logo, and cards look different from accounts.
  assert.deepEqual(await page.evaluate(() => BANKS.filter(b => !LOGOS[b.card.split(' ')[0]] || !KINDS[b.card.split(' ')[1]])), []);
  assert.equal(await page.locator('#latest .badge .logo').count(), await page.locator('#latest .rows button').count());
  await shot('2-home');
  if (SHOTS) { await page.setViewportSize({ width: 390, height: 2000 }); await shot('2-home-all'); await page.setViewportSize({ width: 390, height: 844 }); }
  // Names that banks write in their own way.
  assert.deepEqual(await page.evaluate(() => ['APPLESERVICES', 'TATA 1MG'].map(raw => { const s = shopOf({ raw }); return s.name + '/' + s.cat; })), ['Apple/Bills', 'Tata 1mg/Health']);

  // Reading again fetches no email twice and adds nothing.
  const before = reads.length, rows = await page.locator('#days .rows button').count();
  assert.equal(new Set(reads).size, before);
  await page.click('#refresh'); await page.waitForTimeout(500); await idle();
  assert.equal(reads.length, before);
  assert.equal(await page.locator('#days .rows button').count(), rows);

  // The sheet: every payment once, without card numbers, addresses or money that came in.
  const settings = async () => { await page.click('#settings'); await page.locator('#sdlg[open]').waitFor(); };
  const until = async (what, why) => { for (let i = 0; i < 80 && !what(); i++) await page.waitForTimeout(50); assert(what(), why); };
  const cell = (shop, col, nth = 0) => { const at = sheet.rows[0].indexOf(col), line = sheet.rows.filter(x => x[sheet.rows[0].indexOf('Shop')] === shop)[nth]; return { get: () => line[at], set: v => { line[at] = v; } }; };
  const again = async () => { await page.click('#refresh'); await page.waitForTimeout(500); await idle(); await page.waitForTimeout(200); };
  await settings(); await page.click('#sheeton'); await until(() => asked.length === 3); await idle();
  assert.match(asked.at(-1).get('scope'), /gmail\.readonly .*drive\.file/);
  await until(() => sheet.rows?.length === rows, 'all but the money that came in, plus the headings');
  assert.match(sheet.help, /To sort/);
  assert(!/1111|2222|3333|4444|5555|6666|7777|8888|example\.com/.test(JSON.stringify(sheet.rows)));
  assert.equal(cell('Air India', 'Paid with').get(), 'HDFC card'); assert.equal(cell('Air India', 'Amount').get(), 6150);

  // Claude sorts one of two teas and adds a note: both teas are sorted, the note stays with its own.
  cell('Corner Tea', 'Category').set('food'); cell('Corner Tea', 'Note').set('Probably a tea stall');
  cell('Uber', 'Category').set('Snacks');   // not a category: put back
  cell('Green Basket', 'Left out').set(true);
  await again();
  assert.equal(await row('Corner Tea').filter({ hasText: 'Food' }).count(), 2);
  assert.equal(await row('Probably a tea stall').count(), 1);
  assert.equal(cell('Corner Tea', 'Category', 1).get(), 'Food'); assert.equal(cell('Uber', 'Category').get(), 'Travel');
  await totalIs(sum - 640);
  cell('Green Basket', 'Left out').set(false); await again(); await totalIs(sum);
  // Nothing new: nothing is written. A deleted row comes back. Moved columns are found.
  let writes = sheet.writes; await again(); assert.equal(sheet.writes, writes); assert.equal(sheet.rows.length, rows);
  sheet.rows.splice(3, 1); await again(); assert.equal(sheet.rows.length, rows);
  sheet.rows = sheet.rows.map(x => [...x].reverse()); cell('Swiggy', 'Note').set('Dinner'); await again();
  assert.equal(await row('Dinner').filter({ hasText: 'Swiggy' }).count(), 1); assert.equal(sheet.rows.length, rows);
  await settings(); await shot('8-sheet'); await page.locator('#sdlg .close').click();

  // A note written here reaches the sheet; if both sides changed it, the owner's stays.
  await list(); await shot('5-list');
  await row('Probably a tea stall').click(); assert.match(await page.textContent('#dinfo'), /Sorted by Claude/);
  cell('Corner Tea', 'Note').set('Something else'); cell('Corner Tea', 'Note', 1).set('Something else');
  await page.fill('#dnote', 'Tea with a friend'); await page.locator('#ddlg .close').click();
  const notes = () => [0, 1].map(n => cell('Corner Tea', 'Note', n).get()).sort().join();
  await until(() => notes() === 'Something else,Tea with a friend', 'the owner wins, ' + notes());
  await row('Tea with a friend').waitFor();

  // A category belongs to the shop, and stays.
  await row('SIP').click(); assert.match(await page.textContent('#dsip'), /not known yet/); await shot('3-payment');
  await page.locator('#dcats').getByText('Not spending').click();
  await totalIs((sum - 2500));
  await row('Corner Tea').first().click(); await page.locator('#dcats').getByText('Groceries', { exact: true }).click();
  await row('Corner Tea').filter({ hasText: 'Groceries' }).nth(1).waitFor();   // the owner's choice beats Claude's
  await until(() => cell('Corner Tea', 'Category', 1).get() === 'Groceries' && cell('Corner Tea', 'Category').get() === 'Groceries');
  // Leaving one out, and still out after a reload.
  await row('Green Basket').first().click(); await page.click('#dout');
  await totalIs((sum - 3140));
  await page.reload(); await idle();
  await totalIs((sum - 3140));
  assert.equal(await row('Left out').count(), 1);
  assert.equal(await row('Tea with a friend').count(), 1);
  await list();

  // Tapping a category shows only its payments, right at the top.
  const shown = () => page.locator('#days .rows button').count();
  await page.locator('#cats button', { hasText: 'Insurance' }).click();
  assert.equal(await shown(), 2); await totalIs(9840.5 + 2275);
  assert.equal(await page.locator('#cats button').count(), 1);
  await page.locator('#cats').getByText('Show all').click();
  assert.equal(await shown(), rows);

  await away();
  // The app and the transaction ID are shown when the bank gives them, and only then.
  assert.deepEqual(await page.evaluate(() => ['PHONEPE*SHOP', 'GOOGLE PAY', 'PAYTM BUS', 'AMAZON PAY'].map(raw => appOf({ raw }) || '')), ['PhonePe', 'Google Pay', 'Paytm', '']);
  await list(); await row('Duty Free').click(); assert.equal(await page.textContent('#dref'), 'Transaction ID 634000000001'); await shot('10-id'); await page.locator('#ddlg .close').click();
  await row('Swiggy').click(); assert.equal(await page.textContent('#dref'), ''); await page.locator('#ddlg .close').click(); await away();
  // Light and dark: one tap at the top, and it stays.
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme + localStorage.theme);
  await page.click('#theme'); assert.equal(await theme(), 'lightlight'); await page.click('#theme'); assert.equal(await theme(), 'darkdark');
  // A tile opens the list at its category.
  await page.locator('.tile', { hasText: 'Insurance' }).click();
  assert.equal(await shown(), 2);
  await shot('9-category'); await away();
  // A card shows only what was paid with it.
  await page.locator('#cards button', { hasText: 'HDFC card' }).click();
  assert.equal(await shown(), 3); await totalIs(412 + 386.4 + 6150); await shot('9-card');
  assert.equal(await page.locator('#days .badge', { hasNotText: 'HDFC card' }).count(), 0);
  await away(); await list(); assert.equal(await shown(), rows); await away();

  // An alert in unknown words is listed, not lost.
  await page.click('#settings'); await page.locator('#sdlg[open]').waitFor();
  assert.match(await page.textContent('#missed'), /A new kind of alert/);
  assert.equal(await page.locator('#missed li').count(), 1);
  await shot('4-accounts');
  await page.locator('#sdlg .close').click();

  if (SHOTS) {
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await shot('6-light');
    await list(); await shot('7-light-list'); await away();
  }

  // The hour is over: both accounts sign in again from one tap.
  stale = 'one@example.com';
  await page.click('#refresh');
  await page.locator('#again').waitFor();
  stale = ''; const n = asked.length;
  await page.click('#again'); await idle();
  assert.equal(asked.length, n + 1); assert.equal(asked.at(-1).get('login_hint'), 'one@example.com');

  // Saying no at Google changes nothing.
  deny = true; await page.click('#settings'); await page.click('#add');
  await page.getByText('Gmail was not connected.').waitFor();
  assert.equal(await page.locator('#days .rows button').count(), rows);

  // Months: nothing before, nothing after.
  assert(await page.isDisabled('#next')); assert(await page.isDisabled('#prev'));
  // Erase leaves an empty app.
  page.on('dialog', d => d.accept());
  await page.click('#settings'); await page.click('#erase');
  await page.locator('#start').waitFor();
  // Starting again finds the same sheet and gets the notes and choices back from it.
  deny = false; pick = 'two@example.com';
  await page.click('#start'); await idle(); await page.click('#settings'); await page.click('#sheeton'); await until(() => asked.at(-1).get('scope').includes('drive.file')); await idle();
  await row('Dinner').waitFor({ state: 'attached' });
  assert.equal(sheet.made, 1); assert.equal(sheet.rows.length, rows);
  // SIPs: the bank says only NACH, Groww's email has the name. A month without reminders uses the nearest one that has them.
  const sip = await page.evaluate(() => {
    const mail = (mid, fund, amt, due, acct = '10000006666') => readSip({ mid, from: 'noreply@groww.in', text: `| Upcoming SIP instalment | SCHEME NAME | ${fund} | | SIP AMOUNT | ₹${amt} | | DUE DATE | ${due} | | BANK | STATE BANK | | BANK ACCOUNT NO. | ${acct} | For smooth investment` });
    const pay = (day, paise, got, from = 'SBI account 6666') => ({ raw: 'NACH', from, day, paise, got });
    const sips = [mail('a', 'Sample Flexi Cap Fund Direct Growth', '5,000.00', "14 Dec'26"), mail('b', 'Made Up Index Direct Plan Growth', '5,000.00', "14 Dec'26"), mail('b', 'Made Up Index Direct Plan Growth', '5,000.00', "14 Dec'26"), mail('c', 'Sample Small Cap Fund Direct Growth', '3,000.00', "07 Dec'26")];
    const list = [pay('2026-12-14', 500000, 1), pay('2026-12-14', 500000, 2), pay('2026-12-14', 500000, 3), pay('2026-12-08', 300000, 1), pay('2026-12-20', 300000, 1), pay('2026-12-07', 300000, 1, 'SBI account 1234'), pay('2026-11-16', 500000, 1), pay('2026-11-16', 500000, 2)];
    nameSips(list, sips);
    return { sip: sips[0], names: list.map(p => p.sip || ''), name: shopOf(list[2]).name, cats: [shopOf(list[0]).cat, shopOf(list[2]).cat], other: readSip({ from: 'someone@example.com', subject: 'Hello', text: '' }),
      copies: (() => { const q = [pay('2026-12-14', 500000, 1), pay('2026-12-14', 500000, 2)]; nameSips(q, [...sips, { ...sips[0], mid: 'f', fwd: true }, { ...sips[1], mid: 'g', fwd: true }]); return q.map(p => p.sip); })() };
  });
  assert.deepEqual(sip.sip, { mid: 'a', name: 'Sample Flexi Cap Fund Direct Growth', paise: 500000, day: '2026-12-14', last: '6666' }); assert.equal(sip.other, null);
  const [flexi, index] = ['Sample Flexi Cap Fund Direct Growth', 'Made Up Index Direct Plan Growth'];
  assert.deepEqual(sip.names, [index, flexi, '', 'Sample Small Cap Fund Direct Growth', '', '', index, flexi]); assert.equal(sip.name, 'SIP');
  assert.deepEqual(sip.copies, [index, flexi], 'an original and its forwarded copy are one SIP');
  assert.deepEqual(sip.cats, ['Not spending', 'To sort']);
  // And from the mailbox to the screen, kept after the mailbox is removed.
  boxes['two@example.com'].push(mail(['one@example.com', 'Fwd: SIP: Instalment due in 2 days', `<p>---------- Forwarded message ---------</p><td>SCHEME NAME</td><td>Sample Flexi Cap Fund Direct Growth</td><td>SIP AMOUNT</td><td>₹2,500.00</td><td>DUE DATE</td><td>01 ${MON}'${yy}</td><td>BANK</td><td>STATE BANK</td><td>BANK ACCOUNT NO.</td><td>10000006666</td><td>For smooth investment</td>`, at(1)], 'sip1'));
  boxes['two@example.com'].push(mail(ONE.at(-1), 'nach2'));
  const named = () => page.waitForFunction(() => pays.some(p => p.sip));
  await page.click('#refresh'); await named(); await idle();
  await page.click('#settings'); await page.getByRole('button', { name: 'Remove two@example.com' }).click(); await page.locator('#sdlg .close').click(); await page.reload(); await named();
  // The list says only SIP; a tap says which one.
  const sips = page.locator('#latest button', { hasText: 'SIP' }).filter({ hasText: '2,500' });
  assert.equal(await sips.count(), 1); assert.match(await sips.textContent(), /^SIP₹2,500Not spending/);
  await sips.click(); assert.equal(await page.textContent('#dname'), 'SIP'); assert.equal(await page.textContent('#dsip'), flexi);
  await shot('11-sip'); await page.locator('#ddlg .close').click();
  // A payment from last month: a button for earlier months, and a card stays chosen while moving between months.
  await page.evaluate(async () => {
    const old = { ...pays.find(p => p.name === 'Uber'), id: 'old', day: step(thisMonth(), -1) + '-05' };
    await done((await store('pay', 'readwrite')).put(old)); await show();
  });
  await page.click('#older');
  assert.equal(await page.locator('#days .rows button').count(), 1); await away();
  await page.locator('#cards button', { hasText: 'HDFC card' }).click(); await page.click('#prev');
  assert.equal(await page.locator('#days .rows button').count(), 1);
  await page.click('#next'); assert.equal(await page.locator('#days .rows button').count(), 3);
  assert.deepEqual(problems, []);
  await browser.close();
  console.log('Expenses: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
