// Local server that behaves like GitHub Pages: /pdf serves pdf.html.
// The site is available at / (as on the custom domain) and at /tiny-saas/ (as on github.io).
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '../public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  const url = path.posix.normalize(decodeURIComponent(req.url.split('?')[0]).replace(/^\/tiny-saas\//, '/'));
  const file = [url.endsWith('/') ? url + 'index.html' : url, url + '.html']
    .map(f => path.join(root, f)).find(f => f.startsWith(root + path.sep) && fs.statSync(f, { throwIfNoEntry: false })?.isFile());
  res.writeHead(file ? 200 : 404, { 'Content-Type': types[path.extname(file || '.html')] || 'text/plain', 'Cache-Control': 'max-age=600' });
  fs.createReadStream(file || path.join(root, '404.html')).pipe(res);
}).listen(8787, '127.0.0.1', () => console.log('http://localhost:8787'));
