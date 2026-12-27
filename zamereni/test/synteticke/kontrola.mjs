#!/usr/bin/env node
// Kontrola pravdy k syntetickému videu: do snímků vytažených z hotového videa zakreslí rohy místností, hrany a otvory
// promítnuté skutečnou polohou kamery (stejným promítáním, jaké používá aplikace). Sedí-li značky na nakreslených rozích,
// souhlasí ohnisko, polohy, pořadí snímků i přepočet souřadnic.
//
//   node test/synteticke/kontrola.mjs SLOZKA PRIPAD [snimek,snimek,…]   → SLOZKA/kontrola/PRIPAD-<snimek>.png a -lupa.png
import { spawnSync } from 'child_process'; import fs from 'fs'; import path from 'path';
import { promitni } from '../../js/sfm.js';

const [slozka, pripad, ktere] = process.argv.slice(2);
if (!slozka || !pripad) { console.error('Použití: node test/synteticke/kontrola.mjs SLOZKA PRIPAD [snimek,snimek,…]'); process.exit(1); }
const P = JSON.parse(fs.readFileSync(path.join(slozka, pripad + '.json'), 'utf8')), { K } = P, W = K.w, H = K.h;
const snimky = ktere ? ktere.split(',').map(Number) : [0.08, 0.3, 0.52, 0.74, 0.96].map(q => Math.round(q * (P.snimku - 1)));
fs.mkdirSync(path.join(slozka, 'kontrola'), { recursive: true });

const ff = (args, vstup) => { const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { input: vstup, maxBuffer: 1 << 30 }); if (r.status !== 0) throw new Error('ffmpeg: ' + r.stderr); return r.stdout; };
const kam = i => ({ R: P.kamery[i].slice(0, 9), t: P.kamery[i].slice(9) });
const videt = (b, i) => b.videt.some(([a, z]) => i >= a && i <= z);
const BARVY = { roh: [255, 40, 40], strop: [255, 140, 0], pata: [0, 200, 0], koruna: [0, 170, 255], otvor: [255, 0, 255], rimsa: [255, 140, 0], detail: [255, 255, 0] };

class Obraz {
  constructor(w, h, data) { this.w = w; this.h = h; this.d = data || Buffer.alloc(w * h * 3); }
  bod(x, y, c) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y * this.w + x) * 3; this.d[i] = c[0]; this.d[i + 1] = c[1]; this.d[i + 2] = c[2]; }
  cara(x0, y0, x1, y1, c, carky = 0) { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let k = 0; k <= n; k++) if (!carky || Math.floor(k / carky) % 2 === 0) this.bod(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n, c); }
  // zamerovaci kriz s mezerou uprostred (aby byl videt roh pod nim); neviditelny bod = krizek ×
  znacka(x, y, c, r = 7, mezera = 2, skryty = false) {
    if (skryty) { this.cara(x - r, y - r, x - mezera, y - mezera, c); this.cara(x + mezera, y + mezera, x + r, y + r, c); this.cara(x - r, y + r, x - mezera, y + mezera, c); this.cara(x + mezera, y - mezera, x + r, y - r, c); return; }
    this.cara(x - r, y, x - mezera, y, c); this.cara(x + mezera, y, x + r, y, c); this.cara(x, y - r, x, y - mezera, c); this.cara(x, y + mezera, x, y + r, c);
  }
  vyrez(cx, cy, pul, zv) { // zvetseny vyrez kolem (cx, cy), nejblizsi soused
    const n = (2 * pul + 1) * zv, o = new Obraz(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const sx = Math.round(cx) - pul + Math.floor(x / zv), sy = Math.round(cy) - pul + Math.floor(y / zv); if (sx < 0 || sy < 0 || sx >= this.w || sy >= this.h) continue; const i = (sy * this.w + sx) * 3, j = (y * n + x) * 3; o.d[j] = this.d[i]; o.d[j + 1] = this.d[i + 1]; o.d[j + 2] = this.d[i + 2]; }
    return o;
  }
  vloz(o, x0, y0) { for (let y = 0; y < o.h; y++) o.d.copy(this.d, ((y0 + y) * this.w + x0) * 3, y * o.w * 3, (y + 1) * o.w * 3); }
  uloz(soubor) { ff(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${this.w}x${this.h}`, '-i', '-', '-frames:v', '1', soubor], this.d); }
}

const raw = ff(['-i', path.join(slozka, P.video), '-vf', `select='${snimky.map(i => `eq(n\\,${i})`).join('+')}'`, '-vsync', '0', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
if (raw.length !== snimky.length * W * H * 3) throw new Error(`Z videa přišlo ${raw.length / (W * H * 3)} snímků místo ${snimky.length} – nesouhlasí rozměr nebo počet snímků.`);
const hrany = []; // usecky podlahy, stropu a svisle hrany v rozich; obrysy otvoru
for (const m of P.mistnosti) { const n = m.body.length; for (let i = 0; i < n; i++) { const a = m.body[i], b = m.body[(i + 1) % n]; hrany.push([[...a, 0], [...b, 0]], [[...a, m.vyska], [...b, m.vyska]], [[...a, 0], [...a, m.vyska]]); } for (const o of m.otvory) for (let r = 0; r < 4; r++) hrany.push([o.rohy[r], o.rohy[(r + 1) % 4]]); }
if (P.fasada) { const f = P.fasada; hrany.push([f.a, f.b], [[f.a[0], f.a[1], f.vyska], [f.b[0], f.b[1], f.vyska]]); for (const o of f.otvory) for (let r = 0; r < 4; r++) hrany.push([o.rohy[r], o.rohy[(r + 1) % 4]]); }

snimky.forEach((si, q) => {
  const cisty = new Obraz(W, H, Buffer.from(raw.subarray(q * W * H * 3, (q + 1) * W * H * 3))), ob = new Obraz(W, H, Buffer.from(cisty.d)), k = kam(si);
  for (const [A, B] of hrany) { // hranu rozdelit na kousky, at se kresli jen cast pred kamerou
    let pred = null;
    for (let j = 0; j <= 40; j++) { const X = A.map((a, i) => a + (B[i] - a) * j / 40), p = promitni(K, k, X), ok = p && p[2] > 0.1; if (ok && pred) ob.cara(pred[0], pred[1], p[0], p[1], [255, 255, 0], 3); pred = ok ? p : null; }
  }
  const lupy = [];
  for (const b of P.body) {
    const p = promitni(K, k, b.X); if (!p || p[2] < 0.1 || p[0] < 0 || p[1] < 0 || p[0] > W - 1 || p[1] > H - 1) continue;
    const v = videt(b, si), c = BARVY[b.druh] || [255, 255, 255];
    ob.znacka(p[0], p[1], c, b.druh === 'roh' || b.druh === 'strop' ? 9 : 6, 3, !v);
    if (v && ['roh', 'strop', 'otvor', 'rimsa'].includes(b.druh) && p[0] > 12 && p[1] > 12 && p[0] < W - 13 && p[1] < H - 13) lupy.push({ p, c, b });
  }
  ob.uloz(path.join(slozka, 'kontrola', `${pripad}-${String(si).padStart(4, '0')}.png`));
  if (lupy.length) { // zvetsene vyrezy 25×25 px, 8× – znacka je zakreslena s presnosti na osminu pixelu
    const pul = 12, zv = 8, n = (2 * pul + 1) * zv, sl = Math.min(lupy.length, 5), rad = Math.ceil(Math.min(lupy.length, 15) / sl), list = new Obraz(sl * (n + 4), rad * (n + 4));
    lupy.slice(0, 15).forEach(({ p, c }, j) => {
      const o = cisty.vyrez(p[0], p[1], pul, zv), x = (p[0] - (Math.round(p[0]) - pul) + 0.5) * zv - 0.5, y = (p[1] - (Math.round(p[1]) - pul) + 0.5) * zv - 0.5;
      o.znacka(x, y, c, 40, 14); list.vloz(o, (j % sl) * (n + 4) + 2, Math.floor(j / sl) * (n + 4) + 2);
    });
    list.uloz(path.join(slozka, 'kontrola', `${pripad}-${String(si).padStart(4, '0')}-lupa.png`));
  }
  console.log(`snímek ${si}: ${lupy.length} viditelných rohů`);
});
