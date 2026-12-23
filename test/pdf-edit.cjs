// Browser test of editing pages in the PDF tool: text styles, handwriting, images and photographed signatures.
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
  const q = await createEngine({ noInitialRun: true }), browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(), problems = [];
  page.setDefaultTimeout(8000);
  page.on('console', m => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', e => problems.push(String(e)));
  const pdf = (name, buffer) => ({ name, mimeType: 'application/pdf', buffer });
  const plain = data => { q.FS.writeFile('/r', data); assert.equal(q.callMain(['--qdf', '--object-streams=disable', '/r', '/t']), 0); return Buffer.from(q.FS.readFile('/t')).toString('latin1'); };
  const openText = async n => {
    await page.locator('#strip .pg').nth(n).press('Enter');
    await page.locator('#pvstage [data-sharp]').waitFor();
    await page.press('#pvstage', 'Enter');
  };
  const keep = async () => { await page.click('#pvedit'); await page.locator('#pvsub').getByText('Hold to edit').waitFor(); await page.click('#pvclose'); }; // the tick, then Close
  const tap = async (x, y) => { const b = await page.locator('.pvpage').boundingBox(); await page.mouse.click(b.x + b.width * x, b.y + b.height * y); };
  const signature = page.getByRole('button', { name: 'Signature', exact: true });
  await page.goto(BASE + '/pdf');

  // Styles: bold, italic, ink and fonts, for the page's own text and for added text. Handwriting is fetched only when picked.
  const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').filter(r => r.name.includes('/handwriting-')).length);
  const pressed = name => page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
  await page.setInputFiles('#pick', pdf('style.pdf', makePdf('Plain')));
  await page.locator('#list .info').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 1);
  await openText(0);
  await page.getByRole('button', { name: 'Change: Plain', exact: true }).press('Enter');
  await page.click('#pvbold'); await page.click('[aria-label=Red]');
  assert.equal(await pressed('Bold'), 'true');
  await page.press('#pvtext', 'Escape'); // puts the style back too
  await page.getByRole('button', { name: 'Change: Plain', exact: true }).press('Enter');
  assert.equal(await pressed('Bold'), 'false');
  await page.click('#pvbold'); await page.click('[aria-label=Red]');
  await page.press('#pvtext', 'Enter');
  assert.equal(await fetched(), 0);
  await tap(0.2, 0.3);
  await page.fill('#pvtext', 'By hand');
  await page.click('[data-font=caveat]');
  await page.locator('[data-font=caveat][aria-pressed=true]').waitFor();
  assert(await page.locator('#pvtext').evaluate(i => i === document.activeElement));
  await page.click('#pvital'); await page.click('[aria-label=Blue]');
  await page.press('#pvtext', 'Enter');
  await page.waitForTimeout(300);
  await tap(0.2, 0.7); // the next one starts in the same style
  assert.equal(await page.locator('[data-font=caveat]').getAttribute('aria-pressed'), 'true');
  await page.press('#pvtext', 'Enter');
  // Images: a photo, and a see-through one. Then a signature photographed on paper.
  const shots = await page.evaluate(() => {
    const cv = document.createElement('canvas'), c = cv.getContext('2d'), out = [];
    cv.width = 800; cv.height = 600;
    c.fillStyle = '#403020'; c.fillRect(0, 0, 800, 600); // a dark table, and paper that is darker on one side
    const g = c.createLinearGradient(60, 0, 740, 0); g.addColorStop(0, '#f4f0e6'); g.addColorStop(1, '#a09a8c');
    c.fillStyle = g; c.fillRect(60, 50, 680, 500);
    out.push(cv.toDataURL('image/jpeg'));
    c.strokeStyle = '#203070'; c.lineWidth = 6; c.beginPath(); c.moveTo(250, 340); c.bezierCurveTo(300, 150, 350, 420, 400, 300); c.bezierCurveTo(450, 220, 500, 400, 550, 300); c.stroke();
    out.push(cv.toDataURL('image/jpeg'));
    cv.width = cv.height = 100; c.fillStyle = '#c00'; c.fillRect(20, 20, 60, 60);
    out.push(cv.toDataURL('image/png'));
    return out;
  });
  const shot = (i, name, mimeType) => ({ name, mimeType, buffer: Buffer.from(shots[i].split(',')[1], 'base64') });
  const images = page.locator('.line[aria-label=Image]');
  await page.setInputFiles('#pvfile', shot(1, 'photo.jpg', 'image/jpeg'));
  await images.waitFor();
  const wide = (await images.boundingBox()).width;
  await page.click('#pvless');
  assert((await images.boundingBox()).width < wide * 0.95);
  await page.setInputFiles('#pvfile', shot(2, 'stamp.png', 'image/png'));
  await page.waitForFunction(() => document.querySelectorAll('.line[aria-label=Image]').length === 2);
  await page.locator('#pvstage').click({ position: { x: 2, y: 2 } });
  await page.setInputFiles('#pvfile', { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('nothing') });
  await page.locator('#pvsub').getByText('can\u2019t be opened').waitFor();
  await page.click('#pvsign');
  await page.click('#sgclear');
  await page.setInputFiles('#sgfile', shot(0, 'paper.jpg', 'image/jpeg'));
  await page.locator('#sgsay').getByText('No signature found').waitFor();
  assert(await page.locator('#sgadd').isDisabled());
  await page.setInputFiles('#sgfile', shot(1, 'signed.jpg', 'image/jpeg'));
  await page.locator('#sgadd:enabled').waitFor();
  assert(await page.locator('#sgsay').isHidden());
  await page.click('#sgadd');
  await page.locator('#pvsub').getByText('Tap text').waitFor(); // the message about the bad image is gone
  const signed = await signature.boundingBox(); // only the ink: neither the paper nor the table
  assert(signed.width / signed.height > 3.5 && signed.width / signed.height < 4.7);
  await keep();
  await page.click('#eddone');
  await page.locator('#msg').getByText('text changed, image added, signed.').waitFor();
  // Opened again, the handwriting is still handwriting.
  await page.locator('#list .info').press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('#strip canvas').length === 1);
  await openText(0);
  await page.getByRole('button', { name: 'Change: By hand', exact: true }).press('Enter');
  assert.equal(await page.locator('[data-font=caveat]').getAttribute('aria-pressed'), 'true');
  await page.press('#pvtext', 'Escape');
  await page.click('#pvclose'); await page.click('#pvclose'); await page.click('#edcancel');
  await page.click('#savebtn');
  const [styled] = await Promise.all([page.waitForEvent('download'), page.click('#svok')]);
  const look = plain(fs.readFileSync(await styled.path()));
  assert(look.includes('/BaseFont /TINYAP+Caveat') && look.includes('/BaseFont /Helvetica-Bold') && look.includes('(By hand) Tj'));
  assert(/1 0 0\.2 1 0 0 Tm/.test(look) && look.includes('0.7843 0.1176 0.1176 rg'));
  assert.equal(look.match(/\/TinyP\d+ Do/g).length, 3);
  assert(look.includes('/DCTDecode') && look.includes('/SMask'));
  await page.locator('#list .rm').waitFor({ state: 'detached' });

  assert.deepEqual(problems, []);
  await browser.close();
  console.log('PDF editing: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
