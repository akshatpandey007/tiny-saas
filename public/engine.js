// The PDF engine, in a background thread so the page never freezes. Stopping it frees all its memory.
// Messages in: { id, load } | { id, args, files } | { id, compress, enc, level } | { id, retype, pages }. Out: { id, tell } | { id, result } | { id, error }.
const QPDF = 'vendor/qpdf-0.3.1/', PDFJS = 'vendor/pdfjs-3.11.174/';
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
// side: longest allowed short edge (1240 is about 150 dpi on A4). light: bytes per pixel that are not worth redoing.
const LEVELS = { good: { side: 1240, quality: 0.65, light: 0.12 }, smallest: { side: 720, quality: 0.22, light: 0.01, harder: { side: 620, quality: 0.18 } } };
// harder: used for a picture that would otherwise stay above 40% of its size.
const MAX_AREA = 12e6, SKIP_BELOW = 10240;

async function compress(bytes, enc, level, tell) {
  const { side, quality, light, harder } = LEVELS[level];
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
  const { pics, left } = findPictures(objs);
  // What stays as it is, in bytes by cause, to explain a small gain.
  const rest = {}, stays = (why, size) => { rest[why] = (rest[why] ?? 0) + size; };
  for (const [key, why] of left) stays(why, rawStream(bytes, where, key, objs)?.length ?? 0);
  const other = left.filter(([, why]) => why !== LAYER).length;
  let kept = 0, failed = 0, reason = '';
  for (let i = 0; i < pics.length; i++) {
    tell('Picture ' + (i + 1) + ' of ' + pics.length);
    const { key, dict: d, w, h, n, bits, indexed, get } = pics[i];
    let size = 0;
    try {
      const data = rawStream(bytes, where, key, objs);
      if (!data) throw new Error('unusual file layout');
      size = data.length;
      if (size < SKIP_BELOW) continue;
      let filter = get(d['/Filter']);
      if (Array.isArray(filter)) filter = filter.length === 1 ? filter[0] : 'several';
      const easy = n > 0, isJpeg = easy && filter === '/DCTDecode';
      // Already as light as we would make it.
      if ((isJpeg || filter === '/JPXDecode') && Math.min(w, h) <= side && data.length < w * h * light) { kept++; stays(TIGHT, size); continue; }
      // Black and white pages only get blurry at this level, not smaller.
      if (level === 'good' && bits === 1) { kept++; stays(TIGHT, size); continue; }
      let src;
      if (isJpeg) src = await createImageBitmap(bareJpeg(data));
      else if (easy && filter === '/FlateDecode') src = await fromPixels(await inflate(data), get(d['/DecodeParms']), pics[i], indexed && await palette(indexed, bytes, where, objs, get));
      src ??= await drawn(pics[i], bytes, where, objs, side); // every other format
      let jpg;
      try {
        if (easy && !src.drawn && (src.width !== w || src.height !== h)) throw new Error('wrong picture size');
        jpg = await shrink(src, src.width, src.height, side, quality);
        if (harder && jpg?.data.length > data.length * 0.4) jpg = await shrink(src, src.width, src.height, harder.side, harder.quality) ?? jpg;
      } finally { src.close(); }
      if (!jpg) throw new Error('couldn\u2019t be redone');
      // Black and white pages lose the most sharpness, so only for a big gain.
      if (jpg.data.length > size * (bits === 1 ? 0.5 : 0.9)) { kept++; stays(TIGHT, size); continue; }
      const file = '/new' + i;
      q.put(file, jpg.data);
      const dict = { ...d, '/Width': jpg.w, '/Height': jpg.h, '/Filter': '/DCTDecode' };
      if (n !== 3) dict['/ColorSpace'] = '/DeviceRGB';
      dict['/BitsPerComponent'] = 8;
      delete dict['/DecodeParms']; delete dict['/Decode']; delete dict['/Length'];
      changed[key] = { stream: { datafile: file, dict } };
    } catch (e) { const why = String(e?.message || e).slice(0, 80); failed++; reason ||= why; stays(why, size); } // leave this picture as it is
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
  // Name the biggest cause when it is most of what remains.
  const [why, most] = Object.entries(rest).sort((a, b) => b[1] - a[1])[0] ?? [];
  return { out: worth || enc.length ? out : bytes, rest: worth && most > out.length / 2 ? why : '', before, after: worth ? out.length : 0, kept, failed: failed + other, reason };
}

// Reads the PDF's structure once: every object, and where each one starts in the file.
function readList(q, bytes) {
  q.put('/in.pdf', bytes);
  if (!worked(q.call(['--json=2', '--json-key=qpdf', '--json-stream-data=none', '/in.pdf', '/all.json']))) throw new Error('Couldn\u2019t read this file.');
  const [head, objs] = JSON.parse(new TextDecoder().decode(q.FS.readFile('/all.json'))).qpdf;
  q.FS.unlink('/all.json');
  q.outs.length = 0;
  q.call(['--show-xref', '/in.pdf']);
  const where = new Map();
  for (const line of q.outs) { const m = /^(\d+)\/(\d+): uncompressed; offset = (\d+)/.exec(line); if (m) where.set('obj:' + m[1] + ' ' + m[2] + ' R', +m[3]); }
  return { head, objs, where };
}

const TIGHT = 'already tightly packed', LAYER = 'see-through layers';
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
  const left = []; // pictures we can't redo, and why
  for (const key of Object.keys(objs)) {
    const d = objs[key].stream?.dict;
    if (!d || d['/Subtype'] !== '/Image') continue;
    if (masks.has(key.slice(4)) || get(d['/ImageMask'])) { left.push([key, LAYER]); continue; }
    if (d['/SMaskInData'] || Array.isArray(get(d['/Mask'])) || dictOf(d['/SMask'])?.['/Matte']) { left.push([key, 'see-through pictures']); continue; } // see-through in a way a JPEG can't be
    const cs = get(d['/ColorSpace']), indexed = Array.isArray(cs) && cs[0] === '/Indexed' ? { base: channels(cs[1]), lookup: cs[3] } : null;
    const n = indexed ? 1 : channels(cs), w = get(d['/Width']), h = get(d['/Height']), bits = get(d['/BitsPerComponent']);
    if (!(w > 0 && h > 0 && w * h < 1e8)) { left.push([key, 'unusual picture size']); continue; }
    // n is 0 when the picture needs the PDF viewer's decoder.
    const easy = !d['/Decode'] && (n === 1 || n === 3) && (bits === 8 || (n === 1 && (bits === 2 || bits === 4)));
    pics.push({ key, dict: d, w, h, n: easy ? n : 0, bits, indexed: easy && indexed, get });
  }
  return { pics, left };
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

// The colour table of an indexed picture, as red, green, blue for each number.
async function palette({ base, lookup }, bytes, where, objs, get) {
  if (base !== 1 && base !== 3) return null;
  let raw = null;
  const ref = 'obj:' + lookup;
  if (objs[ref]?.stream) {
    raw = rawStream(bytes, where, ref, objs);
    const f = [].concat(get(objs[ref].stream.dict['/Filter']) ?? []);
    if (raw && f.length) raw = f.length === 1 && f[0] === '/FlateDecode' ? await inflate(raw) : null;
  } else {
    const t = get(lookup);
    if (typeof t !== 'string') return null;
    if (t.startsWith('b:')) raw = Uint8Array.from(t.slice(2).match(/../g) ?? [], x => parseInt(x, 16));
    else if (/^u:[\x20-\x7e]*$/.test(t)) raw = Uint8Array.from(t.slice(2), c => c.charCodeAt(0));
  }
  if (!raw) return null;
  const out = new Uint8Array(768);
  for (let i = 0; i < 256; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = raw[base === 3 ? i * 3 + k : i] ?? 0;
  return out;
}

// Any other format (JPEG 2000, JBIG2, fax, CMYK): put the picture alone in a tiny PDF and let the PDF viewer draw it.
let viewer = null;
const loadViewer = () => viewer ??= (async () => {
  try {
    // With a window it doesn't take this thread for its own and answer our messages.
    self.window = self;
    try { importScripts(PDFJS + 'pdf.worker.min.js', PDFJS + 'pdf.min.js'); } finally { delete self.window; }
    return self.pdfjsLib;
  } catch { viewer = null; throw new Error(LOAD_ERROR); }
})();
const canvases = {
  create(width, height) { const canvas = new OffscreenCanvas(width, height); return { canvas, context: canvas.getContext('2d') }; },
  reset(c, width, height) { c.canvas.width = width; c.canvas.height = height; },
  destroy(c) { c.canvas.width = c.canvas.height = 0; c.canvas = c.context = null; },
};

async function drawn({ key, dict, w, h }, bytes, where, objs, side) {
  const lib = await loadViewer();
  const k = Math.min(1, side / Math.min(w, h), Math.sqrt(MAX_AREA / (w * h))), tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k));
  const task = lib.getDocument({ data: alone(key, dict, tw, th, bytes, where, objs), canvasFactory: canvases, disableFontFace: true, isEvalSupported: false, stopAtErrors: true, verbosity: 0 });
  try {
    const page = await (await task.promise).getPage(1), c = canvases.create(tw, th);
    await page.render({ canvasContext: c.context, viewport: page.getViewport({ scale: 1 }), canvasFactory: canvases, intent: 'print', background: 'rgba(0,0,0,0)' }).promise;
    // Nothing drawn means it couldn't be read; never replace a picture with a blank one.
    const dot = c.context.getImageData(tw >> 1, th >> 1, 1, 1).data;
    if (!dot[3]) throw new Error('unreadable ' + [].concat(dict['/Filter'] ?? 'picture').join(' ').replace(/\//g, ''));
    const src = c.canvas.transferToImageBitmap();
    src.drawn = true;
    return src;
  } finally { await task.destroy(); }
}

// A one-page PDF holding just this picture and what it refers to (colour spaces, shared tables).
function alone(key, dict, tw, th, bytes, where, objs) {
  const ids = new Map(), todo = [], parts = [], at = [];
  let size = 0;
  const add = x => { const b = typeof x === 'string' ? Uint8Array.from(x, c => c.charCodeAt(0)) : x; parts.push(b); size += b.length; };
  const id = ref => { if (!ids.has(ref)) { ids.set(ref, ids.size + 4); todo.push(ref); } return ids.get(ref) + ' 0 R'; };
  const hex = b => '<' + b.map(c => c.toString(16).padStart(2, '0')).join('') + '>';
  const write = v => {
    if (Array.isArray(v)) return '[' + v.map(write).join(' ') + ']';
    if (v && typeof v === 'object') return '<<' + Object.entries(v).map(([a, b]) => write(a) + ' ' + write(b)).join(' ') + '>>';
    if (typeof v !== 'string') return String(v);
    if (/^\d+ \d+ R$/.test(v)) return id(v);
    if (v[0] === '/') return '/' + [...new TextEncoder().encode(v.slice(1))].map(c => /[\w.+-]/.test(String.fromCharCode(c)) ? String.fromCharCode(c) : '#' + c.toString(16).padStart(2, '0')).join('');
    if (v.startsWith('b:')) return '<' + v.slice(2) + '>';
    if (/^u:[\x20-\x7e]*$/.test(v)) return hex([...v.slice(2)].map(c => c.charCodeAt(0)));
    throw new Error('unusual picture details');
  };
  const object = (n, text, data) => { at[n] = size; add(n + ' 0 obj\n' + text); if (data) { add('\nstream\n'); add(data); add('\nendstream'); } add('\nendobj\n'); };
  const stream = (n, d, data) => object(n, write({ ...d, '/Length': data.length }), data);
  add('%PDF-1.7\n');
  const pick = { '/Type': '/XObject', '/Subtype': '/Image' };
  for (const k of ['/Width', '/Height', '/ColorSpace', '/BitsPerComponent', '/Filter', '/DecodeParms', '/Decode']) if (dict[k] !== undefined) pick[k] = dict[k];
  const draw = `q ${tw} 0 0 ${th} 0 0 cm /I Do Q`;
  object(1, '<</Type/Catalog/Pages 2 0 R>>');
  object(2, `<</Type/Pages/Count 1/Kids[3 0 R]/MediaBox[0 0 ${tw} ${th}]>>`);
  const pic = id(key.slice(4)), content = id('content');
  object(3, `<</Type/Page/Parent 2 0 R/Contents ${content}/Resources<</XObject<</I ${pic}>>>>>>`);
  while (todo.length) {
    const ref = todo.shift(), n = ids.get(ref), o = objs['obj:' + ref];
    if (ref === 'content') stream(n, {}, Uint8Array.from(draw, c => c.charCodeAt(0)));
    else if (o?.stream) {
      const data = rawStream(bytes, where, 'obj:' + ref, objs);
      if (!data) throw new Error('unusual file layout');
      stream(n, 'obj:' + ref === key ? pick : o.stream.dict, data);
    } else object(n, write(o?.value ?? null));
  }
  const xref = size;
  add('xref\n0 ' + at.length + '\n0000000000 65535 f \n' + at.slice(1).map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(size);
  let p = 0;
  for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}

function fromPixels(data, parms, { w, h, n, bits, indexed, get }, colours) {
  if (indexed && !colours) return null;
  if (Array.isArray(parms)) parms = get(parms[0]);
  const predictor = get(parms?.['/Predictor']) ?? 1, row = Math.ceil(w * n * bits / 8);
  if (predictor >= 10) { // PNG style: each row starts with the method used for it
    if (get(parms['/Colors'] ?? 1) !== n || get(parms['/Columns'] ?? 1) !== w || get(parms['/BitsPerComponent'] ?? 8) !== bits || data.length < (row + 1) * h) return null;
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
  const px = new ImageData(w, h), o = px.data, top = (1 << bits) - 1;
  for (let y = 0, j = 0; y < h; y++) for (let x = 0; x < w; x++, j += 4) {
    if (n === 3) { const i = y * row + x * 3; o[j] = data[i]; o[j + 1] = data[i + 1]; o[j + 2] = data[i + 2]; }
    else {
      const v = bits === 8 ? data[y * row + x] : data[y * row + (x * bits >> 3)] >> (8 - bits - (x * bits & 7)) & top;
      if (indexed) { o[j] = colours[v * 3]; o[j + 1] = colours[v * 3 + 1]; o[j + 2] = colours[v * 3 + 2]; }
      else o[j] = o[j + 1] = o[j + 2] = v * 255 / top;
    }
    o[j + 3] = 255;
  }
  return createImageBitmap(px);
}

let canvas = null;
async function shrink(src, w, h, side, quality) {
  const k = Math.min(1, side / Math.min(w, h), Math.sqrt(MAX_AREA / (w * h)));
  canvas ??= new OffscreenCanvas(1, 1);
  canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
  const x = canvas.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return blob.type === 'image/jpeg' ? { data: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height } : null;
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

// ---------- change text ----------
// Adds drawing commands on top of some pages. pages: [{ page, draw, fonts, pictures }], page counted from 1.
async function retype(bytes, pages) {
  const q = await start();
  const { head, objs } = readList(q, bytes), changed = {};
  const get = v => typeof v === 'string' && /^\d+ \d+ R$/.test(v) ? objs['obj:' + v]?.value ?? null : v;
  // Pages in order, each with the resources it uses or inherits.
  const list = [], seen = new Set();
  const walk = (ref, res) => {
    const d = get(ref);
    if (!d || seen.has(ref)) return;
    seen.add(ref); res = d['/Resources'] ?? res;
    if (d['/Kids']) for (const kid of get(d['/Kids'])) walk(kid, res); else list.push({ ref, d, res });
  };
  walk(get(objs.trailer.value['/Root'])['/Pages'], {});
  let next = Math.max(...Object.keys(objs).map(k => parseInt(k.slice(4)) || 0)) + 1;
  const add = o => { const ref = next++ + ' 0 R'; changed['obj:' + ref] = o; return ref; };
  const stream = (dict, data) => { const file = '/part' + next; q.put(file, data); return add({ stream: { dict, datafile: file } }); };
  const text = t => Uint8Array.from(t, c => c.charCodeAt(0));
  const zip = async data => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const made = {}, before = stream({}, text('q\n'));
  // A font that readers don't have goes into the file.
  const embed = async ({ name, file, box, up, down, widths }) => {
    const data = stream({ '/Filter': '/FlateDecode', '/Length1': file.length }, await zip(file));
    const about = add({ value: { '/Type': '/FontDescriptor', '/FontName': '/' + name, '/Flags': 40, '/FontBBox': box, '/ItalicAngle': 0, '/Ascent': up, '/Descent': down, '/CapHeight': 700, '/StemV': 80, '/FontFile2': data } });
    return add({ value: { '/Type': '/Font', '/Subtype': '/TrueType', '/BaseFont': '/' + name, '/Encoding': '/WinAnsiEncoding', '/FirstChar': 32, '/LastChar': 255, '/Widths': widths, '/FontDescriptor': about } });
  };
  for (const { page, draw, fonts, pictures } of pages) {
    const { ref, d, res } = list[page - 1] ?? {};
    if (!ref) throw new Error('Couldn\u2019t change the text on page ' + page + '.');
    // Edited twice in one go: build on the first change.
    const now = changed['obj:' + ref]?.value ?? d, r = get(changed['obj:' + ref] ? now['/Resources'] : res) ?? {};
    const font = { ...get(r['/Font']) }, picture = { ...get(r['/XObject']) };
    for (const [key, own] of Object.entries(fonts)) font[key] = made[own.name ?? own] ??= own.name ? await embed(own) : add({ value: { '/Type': '/Font', '/Subtype': '/Type1', '/BaseFont': '/' + own, '/Encoding': '/WinAnsiEncoding' } });
    let own = draw;
    for (const [key, { w, h, raw, alpha, jpeg }] of Object.entries(pictures)) {
      const name = '/TinyP' + next; // a name no other change has used
      own = own.replaceAll(key + ' Do', name + ' Do');
      const image = async (data, space, more) => stream({ '/Type': '/XObject', '/Subtype': '/Image', '/Width': w, '/Height': h, '/ColorSpace': space, '/BitsPerComponent': 8, '/Filter': '/FlateDecode', ...more }, more?.['/Filter'] ? data : await zip(data));
      picture[name] = jpeg ? await image(jpeg, '/DeviceRGB', { '/Filter': '/DCTDecode' }) : await image(raw, '/DeviceRGB', { '/SMask': await image(alpha, '/DeviceGray') });
    }
    const old = now['/Contents'], parts = old == null ? [] : Array.isArray(get(old)) ? get(old) : [old];
    changed['obj:' + ref] = { value: { ...now, '/Contents': [before, ...parts, stream({}, text('\nQ\n' + own))], '/Resources': { ...r, '/Font': font, '/XObject': picture } } };
  }
  q.FS.writeFile('/new.json', JSON.stringify({ qpdf: [head, changed] }));
  const code = q.call(['/in.pdf', '--update-from-json=/new.json', '--object-streams=generate', '/out.pdf']);
  if (!worked(code)) throw new Error('Couldn\u2019t change the text. ' + q.errs.join(' ').slice(0, 100));
  return { out: q.FS.readFile('/out.pdf') };
}

// One job at a time, in order.
let queue = Promise.resolve();
onmessage = ({ data: job }) => {
  queue = queue.then(async () => {
    try {
      const result = job.load ? await load() : job.compress ? await compress(job.compress, job.enc, job.level, tell => postMessage({ id: job.id, tell })) : job.retype ? await retype(job.retype, job.pages) : await run(job.args, job.files);
      postMessage({ id: job.id, result }, result?.out ? [result.out.buffer] : []);
    } catch (e) { postMessage({ id: job.id, error: String(e?.message || e), memory: e instanceof RangeError || /memory|abort/i.test(String(e)) }); }
  });
};
