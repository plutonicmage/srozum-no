// Z jednoho ťuknutí do snímku najde 3D polohu bodu; z hran v obraze určí svislici a hlavní směry stavby.
import { v3, m3, jacobi, median } from './matika.js';
import { promitni, paprsek, stred, trianguluj, odzkresli } from './sfm.js';
import { klt, vzorek } from './sledovani.js';

// d = { K, kam:[{R,t}|null], pyr:[pyramida], body:[[x,y,z]] }
export function najdiBod(d, i, u, v) {
  const { K, kam, pyr, body } = d, ki = kam[i], Ci = stred(ki), r = paprsek(K, ki, u, v), osa = [ki.R[6], ki.R[7], ki.R[8]], kos = v3.skal(r, osa);
  // hloubky známých bodů kolem ťuknutí
  const okoli = [];
  for (const X of body) { const p = promitni(K, ki, X); if (p && p[0] > 0 && p[1] > 0 && p[0] < K.w && p[1] < K.h) okoli.push([Math.hypot(p[0] - u, p[1] - v), p[2]]); }
  if (okoli.length < 5) return { chyba: 'okoli' };
  okoli.sort((a, b) => a[0] - b[0]);
  const bl = okoli.slice(0, 25).map(o => o[1]).sort((a, b) => a - b);
  let zMin = bl[0] * 0.6, zMax = bl[bl.length - 1] * 1.7;
  const vse = okoli.map(o => o[1]).sort((a, b) => a - b);
  zMin = Math.max(zMin, vse[0] * 0.3); zMax = Math.min(zMax, vse[vse.length - 1] * 2.5);
  const zStr = median(bl), X0 = v3.plus(Ci, v3.krat(r, zStr / kos));
  // vhodné snímky: vidí bod pod úhlem 2–38°
  let sn = [];
  for (let j = 0; j < kam.length; j++) {
    if (j === i || !kam[j] || !pyr[j]) continue;
    const p = promitni(K, kam[j], X0); if (!p || p[0] < 15 || p[1] < 15 || p[0] > K.w - 15 || p[1] > K.h - 15) continue;
    const uh = Math.acos(Math.min(1, v3.skal(v3.jedn(v3.minus(X0, Ci)), v3.jedn(v3.minus(X0, stred(kam[j])))))) * 57.3, m = zStr / p[2];
    if (uh < 1.5 || uh > 38 || m > 2 || m < 0.5) continue;
    sn.push({ j, uh });
  }
  if (sn.length < 2) return { chyba: 'zaber' };
  sn.sort((a, b) => a.uh - b.uh);
  if (sn.length > 12) { const n = sn.length; sn = Array.from({ length: 12 }, (_, k) => sn[Math.round(k * (n - 1) / 11)]); }
  // vektory v rovině snímku i pro afinní tvar okna
  const ru = paprsek(K, ki, u + 6, v), rv = paprsek(K, ki, u, v + 6);
  const naHl = (q, z) => v3.plus(Ci, v3.krat(q, z / v3.skal(q, osa)));
  const tvar = (kj, z) => {
    const X = naHl(r, z), p = promitni(K, kj, X), a = promitni(K, kj, naHl(ru, z)), b = promitni(K, kj, naHl(rv, z));
    return p && a && b ? { X, p, A: [(a[0] - p[0]) / 6, (b[0] - p[0]) / 6, (a[1] - p[1]) / 6, (b[1] - p[1]) / 6] } : null;
  };
  const l = Math.min(1, pyr[i].length - 1), kk = 1 / (1 << l), R = 5, N = (2 * R + 1) ** 2, T = new Float64Array(N), I = pyr[i][l];
  const sab = (R) => { let m = 0, k = 0; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) m += T[k++] = vzorek(I, (u + 0.5) * kk - 0.5 + a, (v + 0.5) * kk - 0.5 + b); m /= N; let s = 0; for (k = 0; k < N; k++) { T[k] -= m; s += T[k] * T[k]; } return Math.sqrt(s); };
  const sT = sab(R); if (sT / Math.sqrt(N) < 1) return { chyba: 'hladke' };
  const nccV = (j, p, A) => {
    const J = pyr[j][l], cx = (p[0] + 0.5) * kk - 0.5, cy = (p[1] + 0.5) * kk - 0.5; if (cx < 1 || cy < 1 || cx > J.w - 2 || cy > J.h - 2) return null;
    let m = 0, s = 0, c = 0, k = 0;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const q = vzorek(J, cx + A[0] * a + A[1] * b, cy + A[2] * a + A[3] * b); m += q; s += q * q; c += q * T[k++]; }
    s = s - m * m / N; return s > 1e-6 ? c / (Math.sqrt(s) * sT) : 0;
  };
  // krok hloubky ≈ 0,8 px v nejvzdálenějším snímku
  let delka = 0; for (const { j } of sn) { const a = promitni(K, kam[j], naHl(r, zMin)), b = promitni(K, kam[j], naHl(r, zMax)); if (a && b) delka = Math.max(delka, Math.hypot(a[0] - b[0], a[1] - b[1])); }
  const n = Math.max(40, Math.min(420, Math.ceil(delka / 0.8))), sk = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const z = 1 / (1 / zMin + (1 / zMax - 1 / zMin) * k / (n - 1)), q = [];
    for (const { j } of sn) { const t = tvar(kam[j], z); if (!t) continue; const c = nccV(j, t.p, t.A); if (c !== null) q.push(c); }
    if (q.length < 2) { sk[k] = -1; continue; }
    q.sort((a, b) => b - a); const m = Math.max(2, Math.ceil(q.length * 0.6)); let s = 0; for (let e = 0; e < m; e++) s += q[e]; sk[k] = s / m;
  }
  const vrch = []; for (let k = 0; k < n; k++) if (sk[k] > 0.45 && sk[k] >= (sk[k - 1] ?? -1) && sk[k] > (sk[k + 1] ?? -1)) vrch.push(k);
  vrch.sort((a, b) => sk[b] - sk[a]);
  let nej = null;
  for (const k of vrch.slice(0, 4)) {
    const z = 1 / (1 / zMin + (1 / zMax - 1 / zMin) * k / (n - 1)), poz = [];
    for (const { j } of sn) {
      const t = tvar(kam[j], z); if (!t) continue;
      const c = nccV(j, t.p, t.A); if (c === null || c < 0.5) continue;
      const q = klt(pyr[i], pyr[j], u, v, t.p[0], t.p[1], { odUrovne: 1, pul: 8, iter: 15, A: t.A });
      if (q && q.ncc > 0.6 && Math.hypot(q.x - t.p[0], q.y - t.p[1]) < 6) poz.push([j, q.x, q.y]);
    }
    let ok = poz;
    for (let e = 0; e < 4 && ok.length >= 2; e++) {
      const t = trianguluj(K, [{ kam: ki, u, v }, { kam: ki, u, v }, ...ok.map(o => ({ kam: kam[o[0]], u: o[1], v: o[2] }))]); if (!t) break;
      const ch = ok.map(o => { const p = promitni(K, kam[o[0]], t.X); return p ? Math.hypot(p[0] - o[1], p[1] - o[2]) : 99; });
      const max = Math.max(...ch), pi = promitni(K, ki, t.X), vlastni = pi ? Math.hypot(pi[0] - u, pi[1] - v) : 99;
      if (max < 1.6 && vlastni < 2) {
        const H = m3.inv(t.H); const sig = H ? Math.sqrt(Math.max(0, H[0] + H[4] + H[8])) * Math.max(0.5, t.chyba) : 1;
        const s = sk[k] + 0.03 * Math.min(8, ok.length) - 0.05 * t.chyba;
        if (!nej || s > nej.s) nej = { X: t.X, s, skore: sk[k], sigma: sig, uhel: t.uhel * 57.3, poz: ok, chyba_px: t.chyba };
        break;
      }
      ok = ok.filter((_, k) => ch[k] < max);
    }
  }
  return nej || { chyba: 'nenalezeno' };
}

// Ruční bod: ťuknutí ve dvou a více snímcích
export function bodZeSnimku(d, poz) {
  const t = trianguluj(d.K, poz.map(([j, u, v]) => ({ kam: d.kam[j], u, v })));
  if (!t) return { chyba: 'nenalezeno' };
  const H = m3.inv(t.H);
  return { X: t.X, sigma: H ? Math.sqrt(Math.max(0, H[0] + H[4] + H[8])) * Math.max(0.7, t.chyba) : 1, uhel: t.uhel * 57.3, chyba_px: t.chyba, poz };
}

// Svislice a natočení stavby z hran v obraze. `gravitace` (z čidel) má přednost, je-li k dispozici.
export function smery(d, gravitace = null) {
  const { K, kam, pyr } = d, N = [];
  let nahoru = [0, 0, 0]; for (const k of kam) if (k) nahoru = v3.minus(nahoru, [k.R[3], k.R[4], k.R[5]]);
  nahoru = v3.jedn(gravitace || nahoru);
  const L = kam.map((k, i) => k && pyr[i] ? i : -1).filter(i => i >= 0), krok = Math.max(1, Math.floor(L.length / 40));
  for (let q = 0; q < L.length; q += krok) {
    const i = L[q], P = pyr[i][Math.min(1, pyr[i].length - 1)], sc = K.w / P.w, { g, w, h } = P, kand = [];
    for (let y = 2; y < h - 2; y += 2) for (let x = 2; x < w - 2; x += 2) {
      const o = y * w + x, gx = (g[o + 1] - g[o - 1]) * 2 + g[o + 1 - w] - g[o - 1 - w] + g[o + 1 + w] - g[o - 1 + w], gy = (g[o + w] - g[o - w]) * 2 + g[o + w - 1] - g[o - w - 1] + g[o + w + 1] - g[o - w + 1], m = gx * gx + gy * gy;
      if (m > 6000) kand.push([m, x, y, gx, gy]);
    }
    kand.sort((a, b) => b[0] - a[0]);
    for (const [m, x, y, gx, gy] of kand.slice(0, 1500)) {
      const u = (x + 0.5) * sc - 0.5, v = (y + 0.5) * sc - 0.5, s = 12 / Math.sqrt(m), a = odzkresli(K, u, v), b = odzkresli(K, u - gy * s, v + gx * s);
      const n = m3.Tv(kam[i].R, v3.jedn(v3.vekt([a[0], a[1], 1], [b[0], b[1], 1])));
      N.push(n);
    }
  }
  if (N.length < 300) return { z: nahoru, x: null, jistota: 0 };
  const hodn = (d, sig) => { let s = 0; const k = 1 / (2 * sig * sig); for (const n of N) { const c = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; if (c < 3 * sig && c > -3 * sig) s += Math.exp(-c * c * k); } return s; };
  const zpresni = (d, omez) => { // iterativně převážené nejmenší čtverce
    for (const sig of [0.05, 0.03, 0.02, 0.015, 0.012, 0.01]) {
      const M = new Float64Array(9), k = 1 / (2 * sig * sig);
      for (const n of N) { const c = v3.skal(n, d); if (Math.abs(c) > 3 * sig) continue; const w = Math.exp(-c * c * k); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a * 3 + b] += w * n[a] * n[b]; }
      if (omez) { // směr držet kolmo k ose `omez`
        const e1 = d, e2 = v3.vekt(omez, d), A = v3.skal(e1, m3.v(M, e2)), B = v3.skal(e2, m3.v(M, e2)); if (B < 1e-9) break;
        d = v3.jedn(v3.minus(e1, v3.krat(e2, A / B)));
      } else { let e = jacobi(M, 3).vektory[0]; if (v3.skal(e, d) < 0) e = v3.krat(e, -1); if (v3.skal(e, d) < 0.9) break; d = e; }
    }
    return d;
  };
  let z = nahoru, jist = 0;
  const a = v3.jedn(v3.vekt(nahoru, Math.abs(nahoru[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])), b = v3.vekt(nahoru, a);
  const roz = gravitace ? 3 : 26, kr = gravitace ? 1 : 2; let nej = -1, prum = 0, poc = 0;
  for (let p = -roz; p <= roz; p += kr) for (let q = -roz; q <= roz; q += kr) {
    if (p * p + q * q > roz * roz) continue;
    const d = v3.jedn(v3.plus(nahoru, v3.plus(v3.krat(a, Math.tan(p / 57.3)), v3.krat(b, Math.tan(q / 57.3))))), s = hodn(d, 0.03) * (1 - 0.0004 * (p * p + q * q));
    prum += s; poc++; if (s > nej) { nej = s; z = d; }
  }
  prum /= poc; jist = nej / (prum || 1);
  if (jist > 1.25) z = zpresni(z); else z = nahoru;
  // vodorovné osy: dva kolmé směry v jedné rovině
  const x0 = v3.jedn(v3.vekt(z, Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])), y0 = v3.vekt(z, x0); let nx = -1, x = x0;
  for (let t = 0; t < 90; t += 1) { const c = Math.cos(t / 57.29578), s = Math.sin(t / 57.29578), d1 = v3.plus(v3.krat(x0, c), v3.krat(y0, s)), d2 = v3.vekt(z, d1), q = hodn(d1, 0.02) + hodn(d2, 0.02); if (q > nx) { nx = q; x = d1; } }
  const y = v3.vekt(z, x), kde = hodn(x, 0.015) >= hodn(y, 0.015) ? x : y;
  x = zpresni(kde, z);
  return { z, x, jistota: jist };
}
