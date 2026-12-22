// The PDF engine, in a background thread so the page never freezes. Stopping it frees all its memory.
// Messages in: { id, load } | { id, args, files } | { id, compress, enc }. Out: { id, tell } | { id, result } | { id, error }.
const QPDF = 'vendor/qpdf-0.3.1/';
const LOAD_ERROR = 'Couldn\u2019t load the PDF engine. Check your connection and try again.';

let loading = null;
const load = () => loading ??= (async () => {
  try {
    importScripts(QPDF + 'qpdf.js');
    // Fetch the engine here too: a failed download then gives a clear message, and later runs use the cached copy.
    const res = await fetch(QPDF + 'qpdf.wasm');
    if (!res.ok) throw 0;
    await res.arrayBuffer();
  } catch { loading = null; throw new Error(LOAD_ERROR); }
})();

// A fresh qpdf. This build writes through console.log/console.error, bound when it is created.
async function start() {
  await load();
  const outs = [], errs = [], cl = console.log, ce = console.error;
  let pending;
  console.log = (...a) => outs.push(a.join(' '));
  console.error = (...a) => errs.push(a.join(' '));
  try { pending = self.Module({ locateFile: () => QPDF + 'qpdf.wasm', thisProgram: 'qpdf' }); }
  finally { console.log = cl; console.error = ce; }
  const m = await pending;
  const call = args => { try { return m.callMain(args); } catch (e) { if (typeof e?.status === 'number') return e.status; throw e; } };
  // canOwn: use the bytes as they are instead of keeping a second copy.
  const put = (path, bytes) => m.FS.writeFile(path, bytes, { canOwn: true });
  return { FS: m.FS, call, put, outs, errs };
}
const worked = code => code === 0 || code === 3; // 3: finished with warnings

async function run(args, files) {
  const q = await start();
  for (const [p, b] of Object.entries(files)) q.put(p, b);
  const code = q.call(args);
  let out = null;
  if (worked(code)) { try { out = q.FS.readFile('/out.pdf'); } catch { /* this command writes no file */ } }
  return { code, err: q.errs.join(' '), stdout: q.outs.join(' '), out };
}

// ---------- compress ----------
// Shrinks the pictures inside a PDF and packs the rest tighter. Text and drawings are untouched.
// SHORT_SIDE is about 150 dpi for a picture that fills an A4 page.
const SHORT_SIDE = 1240, MAX_AREA = 12e6, QUALITY = 0.65, SKIP_BELOW = 10240;

async function compress(bytes, enc, tell) {
  const q = await start();
  // Some files have stray text before the PDF begins, which would shift every position.
  const lead = latin.decode(bytes.subarray(0, 1024)).indexOf('%PDF-');
  if (lead > 0) bytes = bytes.subarray(lead);
  let list = readList(q, bytes);
  if (list.objs.trailer?.value?.['/Encrypt']) {
    // Opens without a password but its data is still scrambled: unscramble it first.
    if (!worked(q.call(['--decrypt', '/in.pdf', '/plain.pdf']))) throw new Error('Couldn\u2019t compress this file.');
    bytes = q.FS.readFile('/plain.pdf'); q.FS.unlink('/plain.pdf');
    list = readList(q, bytes);
  }
  const { head, objs, where } = list, changed = {};
  const pics = findPictures(objs);
  for (let i = 0; i < pics.length; i++) {
    tell('Picture ' + (i + 1) + ' of ' + pics.length);
    const { key, dict: d, w, h, n, get } = pics[i];
    try {
      const data = rawStream(bytes, where, key, objs);
      if (!data || data.length < SKIP_BELOW) continue;
      let filter = get(d['/Filter']);
      if (Array.isArray(filter)) filter = filter.length === 1 ? filter[0] : 'several';
      const isJpeg = filter === '/DCTDecode';
      // Already as light as we would make it.
      if (isJpeg && Math.min(w, h) <= SHORT_SIDE && data.length < w * h * 0.12) continue;
      let src;
      if (isJpeg) src = await createImageBitmap(bareJpeg(data));
      else if (filter === '/FlateDecode') src = await fromPixels(await inflate(data), get(d['/DecodeParms']), w, h, n, get);
      if (!src) continue;
      const jpg = await shrink(src, w, h);
      if (!jpg || jpg.data.length > data.length * 0.9) continue;
      const file = '/new' + i;
      q.put(file, jpg.data);
      const dict = { ...d, '/Width': jpg.w, '/Height': jpg.h, '/Filter': '/DCTDecode' };
      if (n === 1) dict['/ColorSpace'] = '/DeviceRGB';
      delete dict['/DecodeParms']; delete dict['/Length'];
      changed[key] = { stream: { datafile: file, dict } };
    } catch { /* leave this picture as it is */ }
  }
  tell('Finishing\u2026');
  const extra = [];
  if (Object.keys(changed).length) {
    q.FS.writeFile('/new.json', JSON.stringify({ qpdf: [head, changed] }));
    extra.push('--update-from-json=/new.json');
  }
  const code = q.call(['/in.pdf', ...extra, '--object-streams=generate', ...enc, '/out.pdf']);
  if (!worked(code)) throw new Error('Couldn\u2019t compress this file.');
  const out = q.FS.readFile('/out.pdf'), before = bytes.length, worth = out.length < before * 0.98;
  return { out: worth || enc.length ? out : bytes, before, after: worth ? out.length : 0 };
}

// Reads the PDF's structure once: every object, and where each one starts in the file.
function readList(q, bytes) {
  q.put('/in.pdf', bytes);
  if (!worked(q.call(['--json=2', '--json-key=qpdf', '--json-stream-data=none', '/in.pdf', '/all.json']))) throw new Error('Couldn\u2019t compress this file.');
  const [head, objs] = JSON.parse(new TextDecoder().decode(q.FS.readFile('/all.json'))).qpdf;
  q.FS.unlink('/all.json');
  q.outs.length = 0;
  q.call(['--show-xref', '/in.pdf']);
  const where = new Map();
  for (const line of q.outs) { const m = /^(\d+)\/(\d+): uncompressed; offset = (\d+)/.exec(line); if (m) where.set('obj:' + m[1] + ' ' + m[2] + ' R', +m[3]); }
  return { head, objs, where };
}

function findPictures(objs) {
  const dictOf = ref => objs['obj:' + ref]?.stream?.dict;
  const get = v => typeof v === 'string' && /^\d+ \d+ R$/.test(v) ? objs['obj:' + v]?.value ?? v : v;
  const channels = cs => {
    cs = get(cs);
    if (Array.isArray(cs) && cs.length === 1) cs = cs[0];
    if (cs === '/DeviceRGB') return 3;
    if (cs === '/DeviceGray') return 1;
    return Array.isArray(cs) && cs[0] === '/ICCBased' ? get(dictOf(cs[1])?.['/N']) : 0;
  };
  // Transparency masks hold exact values, so leave them alone.
  const masks = new Set();
  for (const o of Object.values(objs)) for (const k of ['/SMask', '/Mask']) { const v = o.stream?.dict?.[k]; if (typeof v === 'string') masks.add(v); }
  const pics = [];
  for (const key of Object.keys(objs)) {
    const d = objs[key].stream?.dict;
    if (!d || d['/Subtype'] !== '/Image' || masks.has(key.slice(4)) || get(d['/ImageMask']) || d['/Decode'] || d['/SMaskInData']
      || Array.isArray(get(d['/Mask'])) || dictOf(d['/SMask'])?.['/Matte'] || get(d['/BitsPerComponent']) !== 8) continue;
    const n = channels(d['/ColorSpace']), w = get(d['/Width']), h = get(d['/Height']);
    if ((n === 1 || n === 3) && w > 0 && h > 0 && w * h < 1e8) pics.push({ key, dict: d, w, h, n, get });
  }
  return pics;
}

// One stream's bytes straight from the file, without copying. Null if anything looks unusual.
const latin = new TextDecoder('latin1');
function rawStream(bytes, where, key, objs) {
  const at = where.get(key);
  if (at == null) return null;
  const text = latin.decode(bytes.subarray(at, at + 4096));
  if (!text.startsWith(key.slice(4, -1) + 'obj')) return null;
  const m = />>\s*stream\r?\n/.exec(text), len = m && /\/Length\s+(\d+)(\s+\d+\s+R)?/.exec(text.slice(0, m.index));
  if (!len) return null;
  const size = len[2] ? objs['obj:' + len[1] + len[2].replace(/\s+/g, ' ')]?.value : +len[1];
  const from = at + m.index + m[0].length;
  if (!(size > 0) || !/^\s*endstream/.test(latin.decode(bytes.subarray(from + size, from + size + 16)))) return null;
  return bytes.subarray(from, from + size);
}

const inflate = async data => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());

function fromPixels(data, parms, w, h, n, get) {
  if (Array.isArray(parms)) parms = get(parms[0]);
  const predictor = get(parms?.['/Predictor']) ?? 1, row = w * n;
  if (predictor >= 10) { // PNG style: each row starts with the method used for it
    if (get(parms['/Colors'] ?? 1) !== n || get(parms['/Columns'] ?? 1) !== w || get(parms['/BitsPerComponent'] ?? 8) !== 8 || data.length < (row + 1) * h) return null;
    const out = new Uint8Array(row * h);
    for (let y = 0; y < h; y++) {
      const kind = data[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
      for (let i = 0; i < row; i++) {
        const a = i >= n ? out[to + i - n] : 0, b = y ? out[to + i - row] : 0;
        let add = 0;
        if (kind === 1) add = a;
        else if (kind === 2) add = b;
        else if (kind === 3) add = (a + b) >> 1;
        else if (kind === 4) { const c = y && i >= n ? out[to + i - row - n] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        out[to + i] = data[from + i] + add;
      }
    }
    data = out;
  } else if (predictor !== 1 || data.length < row * h) return null;
  const px = new ImageData(w, h), o = px.data;
  for (let i = 0, j = 0; j < o.length; i += n, j += 4) { o[j] = data[i]; o[j + 1] = data[n === 3 ? i + 1 : i]; o[j + 2] = data[n === 3 ? i + 2 : i]; o[j + 3] = 255; }
  return createImageBitmap(px);
}

let canvas = null;
async function shrink(src, w, h) {
  try {
    if (src.width !== w || src.height !== h) return null;
    const k = Math.min(1, SHORT_SIDE / Math.min(w, h), Math.sqrt(MAX_AREA / (w * h)));
    canvas ??= new OffscreenCanvas(1, 1);
    canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
    const x = canvas.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, canvas.width, canvas.height);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: QUALITY });
    return blob.type === 'image/jpeg' ? { data: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height } : null;
  } finally { src.close(); }
}

// PDF viewers ignore a photo's own rotation tag and colour profile, but browsers apply them. Drop both.
function bareJpeg(b) {
  const keep = [b.subarray(0, 2)];
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff && b[p + 1] !== 0xda) {
    const end = p + 2 + (b[p + 2] << 8 | b[p + 3]);
    if (b[p + 1] !== 0xe1 && b[p + 1] !== 0xe2) keep.push(b.subarray(p, end));
    p = end;
  }
  keep.push(b.subarray(p));
  return new Blob(keep, { type: 'image/jpeg' });
}

// One job at a time, in order.
let queue = Promise.resolve();
onmessage = ({ data: job }) => {
  queue = queue.then(async () => {
    try {
      const result = job.load ? await load() : job.compress ? await compress(job.compress, job.enc, tell => postMessage({ id: job.id, tell })) : await run(job.args, job.files);
      postMessage({ id: job.id, result }, result?.out ? [result.out.buffer] : []);
    } catch (e) { postMessage({ id: job.id, error: String(e?.message || e), memory: e instanceof RangeError || /memory|abort/i.test(String(e)) }); }
  });
};
