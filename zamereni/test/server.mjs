// Malý statický server pro zkoušení: node test/server.mjs [port] [kořen]. Vypíše "bezi <port>".
import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const port = +process.argv[2] || 8080, koren = path.resolve(process.argv[3] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const TYPY = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', ttf: 'font/ttf', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf', wasm: 'application/wasm' };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(koren, p); if (!f.startsWith(koren)) { res.writeHead(403).end(); return; }
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404).end('nenalezeno'); return; }
    const typ = TYPY[path.extname(f).slice(1)] || 'application/octet-stream', r = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    if (r) { const a = +r[1], b = r[2] ? +r[2] : st.size - 1; res.writeHead(206, { 'Content-Type': typ, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(res); }
    else { res.writeHead(200, { 'Content-Type': typ, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }); fs.createReadStream(f).pipe(res); }
  });
}).listen(port, '127.0.0.1', () => console.log('bezi', port));
