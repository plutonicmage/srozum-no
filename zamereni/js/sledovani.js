// Sledování bodů ve videu: hledání rohů a pyramidový Lucas–Kanade odolný proti změně expozice.

export function sedaZRGBA(px, w, h) {
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (306 * px[j] + 601 * px[j + 1] + 117 * px[j + 2] + 512) >> 10;
  return g;
}

export function pyramida(g, w, h, urovni = 5) {
  const L = [{ g, w, h }];
  for (let l = 1; l < urovni; l++) {
    const a = L[l - 1], W = a.w >> 1, H = a.h >> 1;
    if (Math.min(W, H) < 24) break;
    // rozmazání [1 2 1]/4 v obou směrech a zmenšení na polovinu
    const t = new Float32Array(W * a.h), o = new Uint8Array(W * H);
    for (let y = 0; y < a.h; y++) {
      const r = y * a.w;
      for (let x = 0; x < W; x++) {
        const c = 2 * x, m = c > 0 ? c - 1 : 0, p = c + 1 < a.w ? c + 1 : c, p2 = c + 2 < a.w ? c + 2 : p;
        t[y * W + x] = 0.125 * (a.g[r + m] + a.g[r + p2]) + 0.375 * (a.g[r + c] + a.g[r + p]);
      }
    }
    for (let y = 0; y < H; y++) {
      const c = 2 * y, m = c > 0 ? c - 1 : 0, p = c + 1 < a.h ? c + 1 : c, p2 = c + 2 < a.h ? c + 2 : p;
      for (let x = 0; x < W; x++) o[y * W + x] = 0.125 * (t[m * W + x] + t[p2 * W + x]) + 0.375 * (t[c * W + x] + t[p * W + x]) + 0.5;
    }
    L.push({ g: o, w: W, h: H });
  }
  return L;
}

// Rohy podle Shi–Tomasi, rovnoměrně po mřížce. `obsazeno` = body, v jejichž okolí se nové nehledají.
export function rohy(im, kolik, obsazeno = [], minVzd = 9) {
  const { g, w, h } = im, n = w * h, okraj = 10;
  const xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const dx = (g[i + 1] - g[i - 1]) * 2 + g[i + 1 - w] - g[i - 1 - w] + g[i + 1 + w] - g[i - 1 + w];
    const dy = (g[i + w] - g[i - w]) * 2 + g[i + w - 1] - g[i - w - 1] + g[i + w + 1] - g[i - w + 1];
    xx[i] = dx * dx; yy[i] = dy * dy; xy[i] = dx * dy;
  }
  const box = src => { // součet 5×5 oddělitelně
    const t = new Float32Array(n), o = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; t[i] = src[i - 2] + src[i - 1] + src[i] + src[i + 1] + src[i + 2]; }
    for (let y = 2; y < h - 2; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = t[i - 2 * w] + t[i - w] + t[i] + t[i + w] + t[i + 2 * w]; }
    return o;
  };
  const A = box(xx), B = box(yy), C = box(xy), S = new Float32Array(n);
  let max = 0;
  for (let y = okraj; y < h - okraj; y++) for (let x = okraj; x < w - okraj; x++) {
    const i = y * w + x, d = (A[i] - B[i]) / 2, v = (A[i] + B[i]) / 2 - Math.sqrt(d * d + C[i] * C[i]);
    S[i] = v; if (v > max) max = v;
  }
  const bun = Math.max(24, Math.sqrt(n / kolik) * 1.5), nx = Math.ceil(w / bun), ny = Math.ceil(h / bun);
  const naBunku = Math.ceil(kolik / (nx * ny)) + 1, bunky = Array.from({ length: nx * ny }, () => []);
  const prah = Math.max(max * 0.0008, 900);
  for (let y = okraj; y < h - okraj; y++) for (let x = okraj; x < w - okraj; x++) {
    const i = y * w + x, v = S[i];
    if (v < prah || v < S[i - 1] || v < S[i + 1] || v < S[i - w] || v < S[i + w] || v < S[i - w - 1] || v < S[i - w + 1] || v < S[i + w - 1] || v < S[i + w + 1]) continue;
    bunky[Math.floor(y / bun) * nx + Math.floor(x / bun)].push([v, x, y]);
  }
  const mv = minVzd, gw = Math.ceil(w / mv), gh = Math.ceil(h / mv), plno = new Uint8Array(gw * gh);
  const zaber = (x, y) => { const a = Math.floor(x / mv), b = Math.floor(y / mv); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (a + i >= 0 && a + i < gw && b + j >= 0 && b + j < gh) plno[(b + j) * gw + a + i] = 1; };
  const pocet = new Int32Array(nx * ny);
  for (const [x, y] of obsazeno) { zaber(x, y); const k = Math.floor(y / bun) * nx + Math.floor(x / bun); if (k >= 0 && k < pocet.length) pocet[k]++; }
  const out = [];
  for (let b = 0; b < bunky.length; b++) {
    const s = bunky[b].sort((p, q) => q[0] - p[0]);
    for (const [v, x, y] of s) {
      if (pocet[b] >= naBunku) break;
      if (plno[Math.floor(y / mv) * gw + Math.floor(x / mv)]) continue;
      zaber(x, y); pocet[b]++; out.push([x, y, v]);
    }
  }
  return out;
}

const MAXH = 10, VEL = (2 * MAXH + 3) ** 2;
const sT = new Float64Array(VEL), sX = new Float64Array(VEL), sY = new Float64Array(VEL), sJ = new Float64Array(VEL), sV = new Float64Array(VEL);

export function vzorek(im, x, y) {
  const { g, w, h } = im;
  if (x < 0) x = 0; else if (x > w - 1.001) x = w - 1.001;
  if (y < 0) y = 0; else if (y > h - 1.001) y = h - 1.001;
  const a = x | 0, b = y | 0, u = x - a, v = y - b, i = b * w + a;
  return (1 - v) * ((1 - u) * g[i] + u * g[i + 1]) + v * ((1 - u) * g[i + w] + u * g[i + w + 1]);
}

// Okno (2r+1)² kolem (x,y) s neceločíselným posunem do pole o
function okno(im, x, y, r, o) {
  const { g, w, h } = im, x0 = Math.floor(x - r), y0 = Math.floor(y - r), n = 2 * r + 1;
  if (x0 < 0 || y0 < 0 || x0 + n >= w || y0 + n >= h) {
    let i = 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) o[i++] = vzorek(im, x + a, y + b);
    return;
  }
  const u = x - r - x0, v = y - r - y0, w00 = (1 - u) * (1 - v), w01 = u * (1 - v), w10 = (1 - u) * v, w11 = u * v;
  let k = 0;
  for (let b = 0; b < n; b++) {
    let i = (y0 + b) * w + x0, p = g[i], q = g[i + w];
    for (let a = 0; a < n; a++) { i++; const p1 = g[i], q1 = g[i + w]; o[k++] = w00 * p + w01 * p1 + w10 * q + w11 * q1; p = p1; q = q1; }
  }
}
function oknoA(im, x, y, r, A, o) {
  const { g, w, h } = im, mw = w - 1.001, mh = h - 1.001; let k = 0;
  for (let b = -r; b <= r; b++) {
    let X = x - A[0] * r + A[1] * b, Y = y - A[2] * r + A[3] * b;
    for (let a = -r; a <= r; a++, X += A[0], Y += A[2]) {
      const cx = X < 0 ? 0 : X > mw ? mw : X, cy = Y < 0 ? 0 : Y > mh ? mh : Y, i0 = cx | 0, j0 = cy | 0, u = cx - i0, v = cy - j0, i = j0 * w + i0;
      o[k++] = (1 - v) * ((1 - u) * g[i] + u * g[i + 1]) + v * ((1 - u) * g[i + w] + u * g[i + w + 1]);
    }
  }
}

// Najde bod (x,y) z pyramidy P0 v pyramidě P1. Odhad (gx,gy). `A` = afinní tvar okna (2×2) z P0 do P1.
export function klt(P0, P1, x, y, gx, gy, { pul = 7, odUrovne = 4, iter = 10, A = null } = {}) {
  const L0 = Math.min(odUrovne, P0.length - 1, P1.length - 1), n = 2 * pul + 1, N = n * n, m = n + 2;
  let dx = gx - x, dy = gy - y, ncc = 0;
  for (let l = L0; l >= 0; l--) {
    const I = P0[l], J = P1[l], k = 1 / (1 << l), px = (x + 0.5) * k - 0.5, py = (y + 0.5) * k - 0.5;
    if (px < 1 || py < 1 || px > I.w - 2 || py > I.h - 2) { if (l === 0) return null; continue; }
    okno(I, px, py, pul + 1, sV);
    let prum = 0;
    for (let b = 0, i = 0; b < n; b++) for (let a = 0; a < n; a++, i++) {
      const c = (b + 1) * m + a + 1; prum += sT[i] = sV[c];
      sX[i] = (sV[c + 1] - sV[c - 1]) / 2; sY[i] = (sV[c + m] - sV[c - m]) / 2;
    }
    prum /= N;
    let s2 = 0, gxx = 0, gxy = 0, gyy = 0;
    for (let i = 0; i < N; i++) { const t = sT[i] -= prum, a = sX[i], b = sY[i]; s2 += t * t; gxx += a * a; gxy += a * b; gyy += b * b; }
    const s = Math.sqrt(s2 / N), det = gxx * gyy - gxy * gxy;
    const minE = (gxx + gyy) / 2 - Math.sqrt(((gxx - gyy) / 2) ** 2 + gxy * gxy);
    if (s < 0.8 || minE / N < 0.02 || det <= 0) { if (l === 0) return null; continue; }
    let ux = dx * k, uy = dy * k;
    for (let it = 0; it < iter; it++) {
      const cx = px + ux, cy = py + uy;
      if (cx < -pul / 2 || cy < -pul / 2 || cx > J.w + pul / 2 || cy > J.h + pul / 2) return null;
      if (A) oknoA(J, cx, cy, pul, A, sJ); else okno(J, cx, cy, pul, sJ);
      let mj = 0; for (let i = 0; i < N; i++) mj += sJ[i]; mj /= N;
      let sj = 0, kor = 0, ax = 0, ay = 0;
      for (let i = 0; i < N; i++) { const v = sJ[i] - mj; sj += v * v; kor += v * sT[i]; ax += v * sX[i]; ay += v * sY[i]; }
      sj = Math.sqrt(sj / N) || 1e-6; ncc = kor / (N * s * sj);
      const g = Math.max(0.4, Math.min(2.5, s / sj));
      let ex = -g * ax, ey = -g * ay;
      for (let i = 0; i < N; i++) { ex += sT[i] * sX[i]; ey += sT[i] * sY[i]; }
      let vx = (gyy * ex - gxy * ey) / det, vy = (gxx * ey - gxy * ex) / det;
      if (A) { const p = A[0] * vx + A[1] * vy, q = A[2] * vx + A[3] * vy; vx = p; vy = q; }
      const d = Math.hypot(vx, vy); if (d > pul) { vx *= pul / d; vy *= pul / d; }
      ux += vx; uy += vy;
      if (d < (l ? 0.04 : 0.015)) break;
    }
    dx = ux / k; dy = uy / k;
  }
  const X = x + dx, Y = y + dy;
  if (X < 2 || Y < 2 || X > P1[0].w - 3 || Y > P1[0].h - 3) return null;
  return { x: X, y: Y, ncc };
}

// Sledovač: krmí se snímky po sobě, drží stopy bodů a vybírá klíčové snímky.
export class Sledovac {
  constructor(w, h, { bodu = 650, urovni = 5, posun = 0.06 } = {}) {
    Object.assign(this, { w, h, bodu, urovni, posun });
    this.akt = []; // {id, x, y, vx, vy, kx, ky, kl}
    this.dalsi = 0; this.pred = null; this.klice = []; this.stopy = new Map(); this.poradi = -1;
  }
  snimek(g) {
    const P = pyramida(g, this.w, this.h, this.urovni);
    this.poradi++;
    let ztrata = 0;
    if (this.pred) {
      const zbylo = [];
      // společný posun obrazu jako první odhad (medián rychlostí z minula)
      for (const b of this.akt) {
        const r = klt(this.pred, P, b.x, b.y, b.x + b.vx, b.y + b.vy);
        let ok = r && r.ncc > 0.8;
        if (ok) {
          const z = klt(P, this.pred, r.x, r.y, b.x, b.y, { odUrovne: 1, iter: 6 });
          ok = z && Math.hypot(z.x - b.x, z.y - b.y) < 0.8;
        }
        if (ok) zbylo.push({ ...b, vx: (r.x - b.x), vy: (r.y - b.y), x: r.x, y: r.y });
        else ztrata++;
      }
      this.akt = zbylo;
    }
    const klic = this.#jeKlic();
    if (klic) this.#novyKlic(P);
    this.pred = P;
    return { klic, bodu: this.akt.length, ztrata, body: this.akt.map(b => [b.x, b.y]) };
  }
  #jeKlic() {
    if (!this.klice.length) return true;
    const spol = this.akt.filter(b => b.kl === this.klice.length - 1);
    if (spol.length < 0.5 * this.posledniPocet || spol.length < 90) return true;
    const d = spol.map(b => Math.hypot(b.x - b.kx, b.y - b.ky)).sort((a, b) => a - b);
    return d[d.length >> 1] > this.posun * Math.max(this.w, this.h);
  }
  #novyKlic(P) {
    const k = this.klice.length;
    // zpřesnění proti předchozímu klíčovému snímku, aby se nehromadil drift
    const p = this.klice[k - 1];
    if (p) for (const b of this.akt) {
      if (b.kl !== k - 1) continue;
      const r = klt(p.P, P, b.kx, b.ky, b.x, b.y, { odUrovne: 0, pul: 7 });
      if (r && r.ncc > 0.85 && Math.hypot(r.x - b.x, r.y - b.y) < 1.5) { b.x = r.x; b.y = r.y; }
    }
    const nove = rohy(P[0], this.bodu, this.akt.map(b => [b.x, b.y]));
    nove.sort((a, b) => b[2] - a[2]);
    for (const [x, y] of nove.slice(0, Math.max(0, this.bodu * 1.3 - this.akt.length))) this.akt.push({ id: this.dalsi++, x, y, vx: 0, vy: 0 });
    for (const b of this.akt) {
      b.kx = b.x; b.ky = b.y; b.kl = k;
      if (!this.stopy.has(b.id)) this.stopy.set(b.id, []);
      this.stopy.get(b.id).push([k, b.x, b.y]);
    }
    this.posledniPocet = this.akt.length;
    this.klice.push({ P, snimek: this.poradi });
  }
}
