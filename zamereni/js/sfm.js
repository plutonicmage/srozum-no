// Fotogrammetrie: ze stop bodů spočítá polohy kamery, ohnisko objektivu a 3D body.
// Kamera: x doprava, y dolů, z dopředu. Xk = R·X + t. Zkreslení jedním koeficientem k1.
import { v3, m3, rotace, ortho, svd3, jacobi, cholesky, koreny, median, nahoda } from './matika.js';
import { klt } from './sledovani.js';

// ---------- promítání ----------
export function promitni(K, kam, X) {
  const { R, t } = kam;
  const z = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
  if (z <= 1e-9) return null;
  const x = (R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + t[0]) / z, y = (R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + t[1]) / z;
  const d = K.f * (1 + K.k1 * (x * x + y * y));
  return [K.cx + d * x, K.cy + d * y, z];
}
export function odzkresli(K, u, v) {
  const x0 = (u - K.cx) / K.f, y0 = (v - K.cy) / K.f;
  let x = x0, y = y0;
  if (K.k1) for (let i = 0; i < 12; i++) { const d = 1 + K.k1 * (x * x + y * y); x = x0 / d; y = y0 / d; }
  return [x, y];
}
export const stred = k => v3.krat(m3.Tv(k.R, k.t), -1);
export function paprsek(K, kam, u, v) { const [x, y] = odzkresli(K, u, v); return v3.jedn(m3.Tv(kam.R, [x, y, 1])); }

// ---------- esenciální matice z 5 bodů (Nistér / Stewénius) ----------
const M2 = [[0, 1, 3, 6], [1, 2, 4, 7], [3, 4, 5, 8], [6, 7, 8, 9]]; // x²,xy,y²,xz,yz,z²,x,y,z,1
const EXP2 = [[2, 0, 0], [1, 1, 0], [0, 2, 0], [1, 0, 1], [0, 1, 1], [0, 0, 2], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
const EXP3 = [[3, 0, 0], [2, 1, 0], [1, 2, 0], [0, 3, 0], [2, 0, 1], [1, 1, 1], [0, 2, 1], [1, 0, 2], [0, 1, 2], [0, 0, 3], ...EXP2];
const EXP1 = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
const M3 = EXP2.map(a => EXP1.map(b => EXP3.findIndex(c => c.every((v, i) => v === a[i] + b[i]))));
const p11 = (a, b, o = new Float64Array(10), k = 1) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[M2[i][j]] += k * a[i] * b[j]; return o; };
const p21 = (a, b, o = new Float64Array(20), k = 1) => { for (let i = 0; i < 10; i++) for (let j = 0; j < 4; j++) o[M3[i][j]] += k * a[i] * b[j]; return o; };

export function petBodu(a, b) { // a[i], b[i] = normalizované [x,y]; bᵀ E a = 0
  const Q = new Float64Array(81);
  for (let i = 0; i < 5; i++) {
    const [x, y] = a[i], [u, v] = b[i], r = [u * x, u * y, u, v * x, v * y, v, x, y, 1];
    for (let p = 0; p < 9; p++) for (let q = 0; q < 9; q++) Q[p * 9 + q] += r[p] * r[q];
  }
  const N = jacobi(Q, 9).vektory.slice(0, 4);
  const E = Array.from({ length: 9 }, (_, i) => [N[0][i], N[1][i], N[2][i], N[3][i]]);
  const rov = [];
  const det = new Float64Array(20);
  const mm = (i, j, k, l) => { const o = p11(E[i], E[j]); return p11(E[k], E[l], o, -1); };
  p21(mm(4, 8, 5, 7), E[0], det); p21(mm(5, 6, 3, 8), E[1], det); p21(mm(3, 7, 4, 6), E[2], det);
  rov.push(det);
  const EE = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const o = new Float64Array(10); for (let k = 0; k < 3; k++) p11(E[i * 3 + k], E[j * 3 + k], o); EE.push(o); }
  const tr = EE[0].map((v, i) => (v + EE[4][i] + EE[8][i]) / 2);
  for (const i of [0, 4, 8]) for (let k = 0; k < 10; k++) EE[i][k] -= tr[k];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const o = new Float64Array(20); for (let k = 0; k < 3; k++) p21(EE[i * 3 + k], E[k * 3 + j], o); rov.push(o); }
  // Gauss–Jordan 10×20
  for (let c = 0; c < 10; c++) {
    let p = c; for (let r = c + 1; r < 10; r++) if (Math.abs(rov[r][c]) > Math.abs(rov[p][c])) p = r;
    if (Math.abs(rov[p][c]) < 1e-14) return [];
    [rov[c], rov[p]] = [rov[p], rov[c]];
    const k = 1 / rov[c][c]; for (let j = c; j < 20; j++) rov[c][j] *= k;
    for (let r = 0; r < 10; r++) if (r !== c) { const m = rov[r][c]; if (m) for (let j = c; j < 20; j++) rov[r][j] -= m * rov[c][j]; }
  }
  const M = new Float64Array(100);
  [0, 1, 2, 4, 5, 7].forEach((r, i) => { for (let j = 0; j < 10; j++) M[i * 10 + j] = -rov[r][10 + j]; });
  M[60] = 1; M[71] = 1; M[83] = 1; M[96] = 1;
  // charakteristický polynom (Faddějev–LeVerrier)
  const c = [1]; let B = new Float64Array(100);
  for (let k = 1; k <= 10; k++) {
    const T = new Float64Array(100);
    for (let i = 0; i < 10; i++) B[i * 11] += c[k - 1];
    for (let i = 0; i < 10; i++) for (let l = 0; l < 10; l++) { const m = M[i * 10 + l]; if (m) for (let j = 0; j < 10; j++) T[i * 10 + j] += m * B[l * 10 + j]; }
    let s = 0; for (let i = 0; i < 10; i++) s += T[i * 11];
    c.push(-s / k); B = T;
  }
  const out = [];
  for (const x of koreny(c)) {
    // y, z z nulového prostoru (M − xI) s poslední složkou 1
    const A = new Float64Array(81), r = new Float64Array(9);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      let s = 0; for (let k = 0; k < 10; k++) s += (M[k * 10 + i] - (k === i ? x : 0)) * (M[k * 10 + j] - (k === j ? x : 0));
      A[i * 9 + j] = s;
    }
    for (let i = 0; i < 9; i++) { let s = 0; for (let k = 0; k < 10; k++) s += (M[k * 10 + i] - (k === i ? x : 0)) * (M[k * 10 + 9] - (k === 9 ? x : 0)); r[i] = -s; A[i * 10] *= 1 + 1e-13; }
    const v = cholesky(A, r, 9); if (!v) continue;
    const y = v[7], z = v[8], e = E.map(q => q[0] * x + q[1] * y + q[2] * z + q[3]);
    const d = Math.hypot(...e); if (!(d > 0) || !isFinite(d)) continue;
    out.push(e.map(q => q / d));
  }
  return out;
}

function sampson(E, a, b) {
  const l0 = E[0] * a[0] + E[1] * a[1] + E[2], l1 = E[3] * a[0] + E[4] * a[1] + E[5], l2 = E[6] * a[0] + E[7] * a[1] + E[8];
  const m0 = E[0] * b[0] + E[3] * b[1] + E[6], m1 = E[1] * b[0] + E[4] * b[1] + E[7];
  const e = b[0] * l0 + b[1] * l1 + l2;
  return e * e / (l0 * l0 + l1 * l1 + m0 * m0 + m1 * m1 + 1e-300);
}

export function esencialni(a, b, prah, rnd, pokusu = 250) {
  const n = a.length; if (n < 8) return null;
  const p2 = prah * prah; let nej = null;
  const vyb = n > 400 ? Array.from({ length: 400 }, () => Math.floor(rnd() * n)) : [...Array(n).keys()];
  for (let it = 0; it < pokusu; it++) {
    const s = new Set(); while (s.size < 5) s.add(Math.floor(rnd() * n));
    const I = [...s];
    for (const E of petBodu(I.map(i => a[i]), I.map(i => b[i]))) {
      let c = 0; for (const i of vyb) c += Math.min(sampson(E, a[i], b[i]), p2);
      if (!nej || c < nej.c) nej = { E, c };
    }
    if (nej && it > 60 && nej.c < 0.12 * p2 * vyb.length) break;
  }
  if (!nej) return null;
  const inl = []; for (let i = 0; i < n; i++) if (sampson(nej.E, a[i], b[i]) < p2) inl.push(i);
  return { E: nej.E, inl };
}

function rozlozE(E, a, b, inl) {
  const { U, V } = svd3(E), W = [0, -1, 0, 1, 0, 0, 0, 0, 1], Vt = m3.T(V);
  const R1 = m3.krat(m3.krat(U, W), Vt), R2 = m3.krat(m3.krat(U, m3.T(W)), Vt), t = [U[2], U[5], U[8]];
  let nej = null;
  for (let R of [R1, R2]) {
    if (m3.det(R) < 0) R = R.map(v => -v);
    for (const s of [1, -1]) {
      const tt = v3.krat(t, s), uhly = []; let k = 0;
      for (const i of inl) {
        const r = dvaPaprsky(R, tt, a[i], b[i]);
        if (r && r.z1 > 0 && r.z2 > 0) { k++; uhly.push(r.uhel); }
      }
      if (!nej || k > nej.k) nej = { R, t: tt, k, uhel: median(uhly) };
    }
  }
  return nej;
}
function dvaPaprsky(R, t, a, b) {
  const d1 = [a[0], a[1], 1], d2 = m3.Tv(R, [b[0], b[1], 1]), C = v3.krat(m3.Tv(R, t), -1);
  const aa = v3.skal(d1, d1), bb = v3.skal(d2, d2), ab = v3.skal(d1, d2), q = aa * bb - ab * ab;
  if (q < 1e-12) return null;
  const c1 = v3.skal(d1, C), c2 = v3.skal(d2, C), s1 = (bb * c1 - ab * c2) / q, s2 = (ab * c1 - aa * c2) / q;
  return { z1: s1, z2: s2, uhel: Math.acos(Math.min(1, ab / Math.sqrt(aa * bb))) };
}

// ---------- triangulace z více snímků ----------
export function trianguluj(K, poz) { // poz: [{kam, u, v}]
  const A = new Float64Array(9), b = [0, 0, 0], smery = [];
  for (const { kam, u, v } of poz) {
    const d = paprsek(K, kam, u, v), C = stred(kam); smery.push(d);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const m = (i === j ? 1 : 0) - d[i] * d[j]; A[i * 3 + j] += m; b[i] += m * C[j]; }
  }
  const inv = m3.inv(A); if (!inv) return null;
  let X = m3.v(inv, b), uhel = 0;
  for (let i = 0; i < smery.length; i++) for (let j = i + 1; j < smery.length; j++) uhel = Math.max(uhel, Math.acos(Math.min(1, v3.skal(smery[i], smery[j]))));
  // zpřesnění na reprojekční chybu
  let chyba = Infinity, H = null;
  for (let it = 0; it < 6; it++) {
    H = new Float64Array(9); const g = [0, 0, 0]; let s = 0;
    for (const { kam, u, v } of poz) {
      const J = jacBod(K, kam, X); if (!J) return null;
      const eu = u - J.u, ev = v - J.v, e = Math.hypot(eu, ev), w = 1 / (1 + (e / 2) ** 2); s += e * e;
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) H[i * 3 + j] += w * (J.Ju[i] * J.Ju[j] + J.Jv[i] * J.Jv[j]); g[i] += w * (J.Ju[i] * eu + J.Jv[i] * ev); }
    }
    chyba = Math.sqrt(s / poz.length);
    const Hi = m3.inv(H.map((v, i) => i % 4 === 0 ? v * (1 + 1e-6) : v)); if (!Hi) break;
    const d = m3.v(Hi, g); X = v3.plus(X, d);
    if (v3.delka(d) < 1e-9 * (1 + v3.delka(X))) break;
  }
  return { X, uhel, chyba, H };
}
function jacBod(K, { R, t }, X) {
  const a = R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + t[0], b = R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + t[1], z = R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
  if (z <= 1e-9) return null;
  const x = a / z, y = b / z, r2 = x * x + y * y, d = 1 + K.k1 * r2, f = K.f;
  // derivace (u,v) podle (x,y), pak podle Xk
  const uxx = f * (d + 2 * K.k1 * x * x), uxy = f * 2 * K.k1 * x * y, vyy = f * (d + 2 * K.k1 * y * y);
  const Cu = [uxx / z, uxy / z, -(uxx * x + uxy * y) / z], Cv = [uxy / z, vyy / z, -(uxy * x + vyy * y) / z];
  const Ju = [Cu[0] * R[0] + Cu[1] * R[3] + Cu[2] * R[6], Cu[0] * R[1] + Cu[1] * R[4] + Cu[2] * R[7], Cu[0] * R[2] + Cu[1] * R[5] + Cu[2] * R[8]];
  const Jv = [Cv[0] * R[0] + Cv[1] * R[3] + Cv[2] * R[6], Cv[0] * R[1] + Cv[1] * R[4] + Cv[2] * R[7], Cv[0] * R[2] + Cv[1] * R[5] + Cv[2] * R[8]];
  return { u: K.cx + f * d * x, v: K.cy + f * d * y, Ju, Jv, Cu, Cv, x, y, r2, d, z, p: [a - t[0], b - t[1], z - t[2]] };
}
// sloupce pro kameru: rotace zleva (w), posun t
function jacKam(J) {
  const { Cu, Cv, p } = J;
  // dXk/dw = −[p]×
  const rot = C => [C[2] * p[1] - C[1] * p[2], C[0] * p[2] - C[2] * p[0], C[1] * p[0] - C[0] * p[1]];
  const a = rot(Cu), b = rot(Cv);
  return [[a[0], a[1], a[2], Cu[0], Cu[1], Cu[2]], [b[0], b[1], b[2], Cv[0], Cv[1], Cv[2]]];
}

// ---------- poloha jednoho snímku ze známých 3D bodů ----------
export function poloha(K, kam0, X, uv, { iter = 40, sig = 2 } = {}) {
  let kam = { R: kam0.R.slice(), t: kam0.t.slice() }, lam = 1e-3;
  const cena = k => { let s = 0; for (let i = 0; i < X.length; i++) { const p = promitni(K, k, X[i]); s += p ? Math.log(1 + ((p[0] - uv[i][0]) ** 2 + (p[1] - uv[i][1]) ** 2) / (sig * sig)) : 12; } return s; };
  let c = cena(kam);
  for (let it = 0; it < iter; it++) {
    const H = new Float64Array(36), g = new Float64Array(6);
    for (let i = 0; i < X.length; i++) {
      const J = jacBod(K, kam, X[i]); if (!J) continue;
      const eu = uv[i][0] - J.u, ev = uv[i][1] - J.v, w = 1 / (1 + (eu * eu + ev * ev) / (sig * sig)), [a, b] = jacKam(J);
      for (let p = 0; p < 6; p++) { for (let q = 0; q <= p; q++) H[p * 6 + q] += w * (a[p] * a[q] + b[p] * b[q]); g[p] += w * (a[p] * eu + b[p] * ev); }
    }
    let ok = false;
    for (let k = 0; k < 7; k++) {
      const A = H.slice(); for (let p = 0; p < 6; p++) A[p * 7] += lam * (H[p * 7] + 1e-9);
      const d = cholesky(A, g, 6);
      if (d) {
        const n = { R: ortho(m3.krat(rotace([d[0], d[1], d[2]]), kam.R)), t: [kam.t[0] + d[3], kam.t[1] + d[4], kam.t[2] + d[5]] }, cn = cena(n);
        if (cn < c) { ok = (c - cn) > 1e-7 * c; kam = n; c = cn; lam = Math.max(lam / 8, 1e-9); break; }
      }
      lam *= 8;
    }
    if (!ok) break;
  }
  let inl = 0, s = 0;
  for (let i = 0; i < X.length; i++) { const p = promitni(K, kam, X[i]); if (!p) continue; const e = (p[0] - uv[i][0]) ** 2 + (p[1] - uv[i][1]) ** 2; if (e < 9 * sig) { inl++; s += e; } }
  return { ...kam, inl, chyba: Math.sqrt(s / Math.max(1, inl)), cena: c };
}

// ---------- vyrovnání svazku (bundle adjustment) ----------
// kamery: [{R,t}], body: [{X, poz:[[kamera,u,v,(váha)]]}]. Vše v plochých polích, ať to telefon stíhá.
export function vyrovnej(K, kamery, body, { iter = 20, ohnisko = true, zkresleni = false, sig = 1.0, f0 = K.f, pevne = [], prubeh } = {}) {
  const N = kamery.length, nG = 2, n = nG + 6 * N, nB = body.length, pevna = new Set(pevne), s4 = 4 * sig * sig;
  let nO = 0; for (const b of body) nO += b.poz.length;
  const oc = new Int32Array(nO), od = new Int32Array(nB + 1), W = new Float64Array(18 * nO), Wg = new Float64Array(6 * nB), Vm = new Float64Array(6 * nB), Vi = new Float64Array(6 * nB), gb = new Float64Array(3 * nB);
  { let k = 0; body.forEach((b, i) => { od[i] = k; for (const o of b.poz) oc[k++] = o[0]; }); od[nB] = k; }
  const cena = (K, kam, X) => {
    let s = 0;
    for (let i = 0; i < nB; i++) for (const o of body[i].poz) {
      const p = promitni(K, kam[o[0]], X[i]);
      s += p ? (o[3] || 1) * Math.log(1 + ((p[0] - o[1]) ** 2 + (p[1] - o[2]) ** 2) / s4) * s4 : 60;
    }
    return s + ((K.f - f0) / (0.12 * f0)) ** 2 + (K.k1 / 0.08) ** 2;
  };
  let lam = 1e-4, X = body.map(b => b.X), c = cena(K, kamery, X); const c0 = c;
  const S0 = new Float64Array(n * n), S = new Float64Array(n * n), g0 = new Float64Array(n), Y = new Float64Array(18), Yg = new Float64Array(6);
  for (let it = 0; it < iter; it++) {
    S0.fill(0); g0.fill(0); W.fill(0); Wg.fill(0); Vm.fill(0); gb.fill(0);
    for (let i = 0; i < nB; i++) {
      const poz = body[i].poz;
      for (let m = 0; m < poz.length; m++) {
        const o = poz[m], J = jacBod(K, kamery[o[0]], X[i]); if (!J) continue;
        const eu = o[1] - J.u, ev = o[2] - J.v, w = (o[3] || 1) / (1 + (eu * eu + ev * ev) / s4), [a, d] = jacKam(J), i0 = nG + 6 * o[0], P = J.Ju, Q = J.Jv, ow = 18 * (od[i] + m);
        const g1u = J.d * J.x, g2u = K.f * J.r2 * J.x, g1v = J.d * J.y, g2v = K.f * J.r2 * J.y;
        S0[0] += w * (g1u * g1u + g1v * g1v); S0[n] += w * (g2u * g1u + g2v * g1v); S0[n + 1] += w * (g2u * g2u + g2v * g2v);
        g0[0] += w * (g1u * eu + g1v * ev); g0[1] += w * (g2u * eu + g2v * ev);
        for (let q = 0; q < 3; q++) { Wg[6 * i + q] += w * (g1u * P[q] + g1v * Q[q]); Wg[6 * i + 3 + q] += w * (g2u * P[q] + g2v * Q[q]); gb[3 * i + q] += w * (P[q] * eu + Q[q] * ev); }
        for (let p = 0; p < 6; p++) {
          const r = (i0 + p) * n, ap = w * a[p], dp = w * d[p];
          for (let q = 0; q <= p; q++) S0[r + i0 + q] += ap * a[q] + dp * d[q];
          S0[r] += ap * g1u + dp * g1v; S0[r + 1] += ap * g2u + dp * g2v;
          g0[i0 + p] += ap * eu + dp * ev;
          W[ow + p * 3] = ap * P[0] + dp * Q[0]; W[ow + p * 3 + 1] = ap * P[1] + dp * Q[1]; W[ow + p * 3 + 2] = ap * P[2] + dp * Q[2];
        }
        const v = 6 * i;
        Vm[v] += w * (P[0] * P[0] + Q[0] * Q[0]); Vm[v + 1] += w * (P[0] * P[1] + Q[0] * Q[1]); Vm[v + 2] += w * (P[0] * P[2] + Q[0] * Q[2]);
        Vm[v + 3] += w * (P[1] * P[1] + Q[1] * Q[1]); Vm[v + 4] += w * (P[1] * P[2] + Q[1] * Q[2]); Vm[v + 5] += w * (P[2] * P[2] + Q[2] * Q[2]);
      }
    }
    S0[0] += 1 / (0.12 * f0) ** 2; g0[0] -= (K.f - f0) / (0.12 * f0) ** 2;
    S0[n + 1] += 1 / 0.08 ** 2; g0[1] -= K.k1 / 0.08 ** 2;
    let ok = false;
    for (let pokus = 0; pokus < 6; pokus++) {
      S.set(S0); const g = g0.slice();
      for (let i = 0; i < n; i++) S[i * n + i] += lam * S0[i * n + i] + 1e-9;
      for (let k = 0; k < nB; k++) {
        const v = 6 * k, A = Vm[v] * (1 + lam) + 1e-12, B = Vm[v + 1], C = Vm[v + 2], D = Vm[v + 3] * (1 + lam) + 1e-12, E = Vm[v + 4], F = Vm[v + 5] * (1 + lam) + 1e-12;
        const c0 = D * F - E * E, c1 = C * E - B * F, c2 = B * E - C * D, det = A * c0 + B * c1 + C * c2, q = det > 1e-300 ? 1 / det : 0;
        const a = c0 * q, b = c1 * q, cc = c2 * q, d = (A * F - C * C) * q, e = (B * C - A * E) * q, f = (A * D - B * B) * q;
        Vi[v] = a; Vi[v + 1] = b; Vi[v + 2] = cc; Vi[v + 3] = d; Vi[v + 4] = e; Vi[v + 5] = f;
        const b0 = gb[3 * k], b1 = gb[3 * k + 1], b2 = gb[3 * k + 2];
        for (let p = 0; p < 2; p++) {
          const x = Wg[v + p * 3], y = Wg[v + p * 3 + 1], z = Wg[v + p * 3 + 2];
          const y0 = x * a + y * b + z * cc, y1 = x * b + y * d + z * e, y2 = x * cc + y * e + z * f;
          g[p] -= y0 * b0 + y1 * b1 + y2 * b2;
          for (let q = 0; q <= p; q++) S[p * n + q] -= y0 * Wg[v + q * 3] + y1 * Wg[v + q * 3 + 1] + y2 * Wg[v + q * 3 + 2];
        }
        for (let m = od[k]; m < od[k + 1]; m++) {
          const ki = oc[m], ri = nG + 6 * ki, w = 18 * m;
          for (let p = 0; p < 6; p++) {
            const x = W[w + p * 3], y = W[w + p * 3 + 1], z = W[w + p * 3 + 2];
            const y0 = x * a + y * b + z * cc, y1 = x * b + y * d + z * e, y2 = x * cc + y * e + z * f, r = (ri + p) * n;
            g[ri + p] -= y0 * b0 + y1 * b1 + y2 * b2;
            S[r] -= y0 * Wg[v] + y1 * Wg[v + 1] + y2 * Wg[v + 2]; S[r + 1] -= y0 * Wg[v + 3] + y1 * Wg[v + 4] + y2 * Wg[v + 5];
            for (let l = od[k]; l < od[k + 1]; l++) {
              const kj = oc[l]; if (kj > ki) continue;
              const rj = r + nG + 6 * kj, w2 = 18 * l, qm = ki === kj ? p + 1 : 6;
              for (let q = 0, u = w2; q < qm; q++, u += 3) S[rj + q] -= y0 * W[u] + y1 * W[u + 1] + y2 * W[u + 2];
            }
          }
        }
      }
      const zamkni = i => { for (let j = 0; j < n; j++) { S[i * n + j] = 0; S[j * n + i] = 0; } S[i * n + i] = 1; g[i] = 0; };
      if (!ohnisko) zamkni(0); if (!zkresleni) zamkni(1);
      for (const k of pevna) if (k >= 0) for (let p = 0; p < 6; p++) zamkni(nG + 6 * k + p);
      const d = cholesky(S, g, n);
      if (d) {
        const Kn = { ...K, f: K.f + d[0], k1: K.k1 + d[1] };
        const kn = kamery.map((k, i) => { const r = nG + 6 * i; return { R: ortho(m3.krat(rotace([d[r], d[r + 1], d[r + 2]]), k.R)), t: [k.t[0] + d[r + 3], k.t[1] + d[r + 4], k.t[2] + d[r + 5]] }; });
        const Xn = X.map((x, k) => {
          const v = 6 * k, e = [0, 0, 0];
          for (let q = 0; q < 3; q++) {
            let s = gb[3 * k + q] - Wg[v + q] * d[0] - Wg[v + 3 + q] * d[1];
            for (let m = od[k]; m < od[k + 1]; m++) { const r = nG + 6 * oc[m], w = 18 * m + q; s -= W[w] * d[r] + W[w + 3] * d[r + 1] + W[w + 6] * d[r + 2] + W[w + 9] * d[r + 3] + W[w + 12] * d[r + 4] + W[w + 15] * d[r + 5]; }
            e[q] = s;
          }
          return [x[0] + Vi[v] * e[0] + Vi[v + 1] * e[1] + Vi[v + 2] * e[2], x[1] + Vi[v + 1] * e[0] + Vi[v + 3] * e[1] + Vi[v + 4] * e[2], x[2] + Vi[v + 2] * e[0] + Vi[v + 4] * e[1] + Vi[v + 5] * e[2]];
        });
        const cn = Kn.f > 0 ? cena(Kn, kn, Xn) : Infinity;
        if (cn < c) {
          const zl = (c - cn) / c; Object.assign(K, Kn);
          for (let i = 0; i < N; i++) { kamery[i].R = kn[i].R; kamery[i].t = kn[i].t; }
          X = Xn; c = cn; lam = Math.max(lam / 6, 1e-10); ok = zl > 5e-5; break;
        }
      }
      lam *= 8;
    }
    prubeh?.(it, c);
    if (!ok) break;
  }
  body.forEach((b, i) => { b.X = X[i]; });
  return { c0, c };
}

// ---------- celá rekonstrukce ----------
export class Rekonstrukce {
  constructor({ w, h, stopy, klicu, f0, seed = 7 }) {
    this.w = w; this.h = h; this.klicu = klicu; this.f0 = f0 || 0.8 * Math.max(w, h);
    this.K = { f: this.f0, k1: 0, cx: w / 2, cy: h / 2, w, h };
    this.stopy = [...stopy.values()].filter(s => s.length >= 2).map((poz, id) => ({ id, poz, X: null }));
    this.kam = new Array(klicu).fill(null); this.rnd = nahoda(seed);
    this.poSnimku = Array.from({ length: klicu }, () => []);
    this.stopy.forEach(s => s.poz.forEach(p => this.poSnimku[p[0]].push([s, p])));
  }
  spolecne(i, j) {
    const a = [], b = [], st = [];
    for (const [s, p] of this.poSnimku[i]) { const q = s.poz.find(o => o[0] === j); if (q) { a.push([p[1], p[2]]); b.push([q[1], q[2]]); st.push(s); } }
    return { a, b, st };
  }
  #pokusStart(i, j, f) {
    const { a, b, st } = this.spolecne(i, j); if (a.length < 40) return null;
    const n = p => [(p[0] - this.K.cx) / f, (p[1] - this.K.cy) / f], A = a.map(n), B = b.map(n);
    const e = esencialni(A, B, 1.2 / f, this.rnd); if (!e || e.inl.length < 35) return null;
    const r = rozlozE(e.E, A, B, e.inl); if (!r) return null;
    return { i, j, ...r, inl: e.inl.length, podil: e.inl.length / a.length, st, A, B, idx: e.inl };
  }
  start() {
    const kand = [];
    const krok = Math.max(1, Math.floor(this.klicu / 14));
    for (let i = 0; i < this.klicu - 1; i += krok) for (const d of [2, 3, 4, 6, 8, 11]) {
      if (i + d >= this.klicu) continue;
      const r = this.#pokusStart(i, i + d, this.f0); if (!r) continue;
      const u = r.uhel * 180 / Math.PI;
      r.skore = Math.min(u, 12) / 12 * Math.min(1, r.k / 150) * r.podil * (r.k / r.inl);
      kand.push(r);
    }
    if (!kand.length) for (let i = 0; i < this.klicu - 1; i++) { const r = this.#pokusStart(i, i + 1, this.f0); if (r) { r.skore = r.uhel; kand.push(r); } }
    kand.sort((a, b) => b.skore - a.skore);
    this.kandidati = kand;
    return kand.length;
  }
  zaloz(k) {
    const r = this.kandidati[k]; if (!r) return false;
    this.kam.fill(null); this.stopy.forEach(s => s.X = null); this.K.f = this.f0; this.K.k1 = 0;
    this.kam[r.i] = { R: m3.I(), t: [0, 0, 0] }; this.kam[r.j] = { R: r.R, t: r.t };
    this.#doplnBody(0.6); this.ba({ ohnisko: false, iter: 15 });
    this.zaklad = r;
    return this.pocetBodu() > 25;
  }
  pocetBodu() { let n = 0; for (const s of this.stopy) if (s.X) n++; return n; }
  hotove() { return this.kam.map((k, i) => k ? i : -1).filter(i => i >= 0); }
  #doplnBody(minUhel = 1.5) {
    let n = 0;
    for (const s of this.stopy) {
      if (s.X) continue;
      const poz = s.poz.filter(p => this.kam[p[0]]).map(p => ({ kam: this.kam[p[0]], u: p[1], v: p[2] }));
      if (poz.length < 2) continue;
      const r = trianguluj(this.K, poz);
      if (!r || r.uhel * 57.3 < minUhel || r.chyba > 2) continue;
      s.X = r.X; n++;
    }
    return n;
  }
  #procisti(px = 2.5) {
    let n = 0;
    for (const s of this.stopy) {
      if (!s.X) continue;
      const poz = s.poz.filter(p => this.kam[p[0]]); let spatne = 0, max = 0;
      const dobre = [];
      for (const p of poz) { const q = promitni(this.K, this.kam[p[0]], s.X), e = q ? Math.hypot(q[0] - p[1], q[1] - p[2]) : 99; if (e > px) spatne++; else dobre.push(p); max = Math.max(max, e); }
      if (dobre.length < 2 || spatne > poz.length * 0.4) { s.X = null; n++; s.vadna = (s.vadna || 0) + 1; }
      else if (spatne) { const zle = new Set(poz.filter(p => !dobre.includes(p))); s.poz = s.poz.filter(p => !zle.has(p)); }
      if (s.X) {
        let u = 0; const c0 = v3.jedn(v3.minus(stred(this.kam[dobre[0][0]]), s.X));
        for (const p of dobre) u = Math.max(u, Math.acos(Math.min(1, v3.skal(c0, v3.jedn(v3.minus(stred(this.kam[p[0]]), s.X))))));
        if (u * 57.3 < 0.7) { s.X = null; n++; }
      }
    }
    return n;
  }
  // vyrovnání na výběru bodů (každý snímek jich má dost), ostatní body se dopočítají
  ba({ naSnimek = 110, ...opt } = {}) {
    const h = this.hotove(), idx = new Map(h.map((k, i) => [k, i])), kam = h.map(k => this.kam[k]);
    const vse = [], poc = new Int32Array(h.length);
    for (const s of this.stopy) if (s.X) { const poz = s.poz.filter(p => idx.has(p[0])).map(p => [idx.get(p[0]), p[1], p[2], p[3]]); if (poz.length >= 2) vse.push({ X: s.X, poz, s }); }
    vse.sort((a, b) => b.poz.length - a.poz.length || a.s.id - b.s.id);
    const body = [], zbyt = [];
    for (const b of vse) { let m = 1e9; for (const p of b.poz) m = Math.min(m, poc[p[0]]); if (m < naSnimek || b.s.rucni) { body.push(b); for (const p of b.poz) poc[p[0]]++; } else zbyt.push(b); }
    const r = vyrovnej(this.K, kam, body, { f0: this.f0, ...opt });
    for (const b of body) b.s.X = b.X;
    for (const b of zbyt) { const q = trianguluj(this.K, b.poz.map(p => ({ kam: kam[p[0]], u: p[1], v: p[2] }))); b.s.X = q && q.chyba < 4 ? q.X : null; }
    return r;
  }
  // místní vyrovnání: mění se jen posledních pár snímků, ostatní drží
  #mistniBa(okno) {
    const h = this.hotove(), set = new Set(okno), body = [], pouz = new Set(okno);
    for (const s of this.stopy) if (s.X && s.poz.some(p => set.has(p[0]))) { for (const p of s.poz) if (this.kam[p[0]]) pouz.add(p[0]); body.push(s); }
    const L = h.filter(k => pouz.has(k)), idx = new Map(L.map((k, i) => [k, i]));
    const B = body.sort((a, b) => b.poz.length - a.poz.length).slice(0, 500).map(s => ({ X: s.X, s, poz: s.poz.filter(p => idx.has(p[0])).map(p => [idx.get(p[0]), p[1], p[2]]) })).filter(b => b.poz.length >= 2);
    vyrovnej(this.K, L.map(k => this.kam[k]), B, { iter: 6, ohnisko: false, f0: this.f0, pevne: L.map((k, i) => set.has(k) ? -1 : i).filter(i => i >= 0) });
    for (const b of B) b.s.X = b.X;
  }
  // přidá další snímek vedle hotových; vrací číslo snímku, nebo −1
  krok() {
    const h = this.hotove(); let nej = null;
    for (let i = 0; i < this.klicu; i++) {
      if (this.kam[i] || this.vynech?.has(i)) continue;
      let n = 0; for (const [s] of this.poSnimku[i]) if (s.X) n++;
      if (!nej || n > nej.n) nej = { i, n };
    }
    if (!nej || nej.n < 15) return -1;
    const i = nej.i, X = [], uv = [];
    for (const [s, p] of this.poSnimku[i]) if (s.X && s.poz.includes(p)) { X.push(s.X); uv.push([p[1], p[2]]); }
    const blizko = [...h].sort((a, b) => Math.abs(a - i) - Math.abs(b - i)).slice(0, 3).map(k => this.kam[k]);
    let r = null;
    const zkus = (k, X, uv, o) => poloha(this.K, k, X, uv, o);
    for (const k of blizko) { let q = zkus(k, X, uv, { sig: 8 }); q = zkus(q, X, uv, {}); if (!r || q.inl > r.inl) r = q; if (r.inl > 0.8 * X.length) break; }
    if (r.inl < 0.6 * X.length) for (let p = 0; p < 60; p++) { // náhodné malé výběry
      const I = Array.from({ length: 6 }, () => Math.floor(this.rnd() * X.length));
      let q = zkus(blizko[p % blizko.length], I.map(k => X[k]), I.map(k => uv[k]), { sig: 30, iter: 15 }); q = zkus(q, X, uv, { iter: 15 });
      if (q.inl > r.inl) r = q; if (r.inl > 0.7 * X.length) break;
    }
    if (r.inl < Math.max(12, 0.35 * X.length)) { (this.vynech ??= new Set()).add(i); return -2; }
    this.kam[i] = { R: r.R, t: r.t };
    this.vynech = null;
    this.#doplnBody(1.5);
    const n = h.length + 1, okno = [...h, i].sort((a, b) => Math.abs(a - i) - Math.abs(b - i)).slice(0, 5);
    if (n < 8 || n % 5 === 0) { this.ba({ iter: n < 8 ? 10 : 5, ohnisko: n >= 6, zkresleni: n >= 14 }); this.#procisti(3); this.#doplnBody(1.5); }
    else this.#mistniBa(okno);
    return i;
  }
  dokonci() {
    for (let k = 0; k < 3; k++) { this.ba({ iter: 15, zkresleni: this.hotove().length >= 10 }); const n = this.#procisti(k ? 1.8 : 2.5); this.#doplnBody(1.5); if (!n && k) break; }
    this.ba({ iter: 25, naSnimek: 220, zkresleni: this.hotove().length >= 10 }); this.#procisti(1.8);
  }
  // Uzavření smyček: body z jednoho snímku hledá ve vzdálených snímcích, které vidí totéž místo.
  smycky(pyr, rozdil = 4) {
    const h = this.hotove(); let pridano = 0;
    const osa = k => { const R = this.kam[k].R; return [R[6], R[7], R[8]]; };
    for (const i of h) {
      const L = this.poSnimku[i].filter(([s, p]) => s.X && s.poz.includes(p)); if (L.length < 30) continue;
      const kand = [];
      for (const j of h) {
        if (Math.abs(i - j) < rozdil || v3.skal(osa(i), osa(j)) < 0.8) continue;
        let n = 0, jiz = 0;
        for (const [s] of L) { const q = promitni(this.K, this.kam[j], s.X); if (q && q[0] > 12 && q[1] > 12 && q[0] < this.w - 12 && q[1] < this.h - 12) n++; if (s.poz.some(o => o[0] === j)) jiz++; }
        if (n > 0.35 * L.length && jiz < 0.25 * L.length) kand.push([n - jiz + Math.min(40, Math.abs(i - j)), j]);
      }
      kand.sort((a, b) => b[0] - a[0]);
      const vzato = [];
      for (const [, j] of kand) {
        if (vzato.length >= 2) break;
        if (vzato.some(v => Math.abs(v - j) < 3)) continue;
        vzato.push(j);
        const nal = [], ki = this.kam[i], kj = this.kam[j], Rr = m3.krat(kj.R, m3.T(ki.R)), rot = Math.atan2(Rr[3], Rr[0]);
        const zbyva = L.filter(([s]) => !s.poz.some(o => o[0] === j)), poradi = zbyva.map((_, k) => (k * 37) % zbyva.length);
        const jedinecne = new Set(poradi).size === zbyva.length ? poradi : zbyva.map((_, k) => k);
        let zkouseno = 0;
        for (const k of jedinecne) {
          const [s, p] = zbyva[k];
          if (zkouseno === 30 && nal.length < 7) break; // místo se nepoznává, nemá smysl pokračovat
          const q = promitni(this.K, kj, s.X), q0 = promitni(this.K, ki, s.X); if (!q || !q0 || q[0] < 8 || q[1] < 8 || q[0] > this.w - 8 || q[1] > this.h - 8) continue;
          const m = q0[2] / q[2]; if (m > 1.8 || m < 0.55) continue;
          zkouseno++;
          const c = Math.cos(rot) * m, si = Math.sin(rot) * m;
          const r = klt(pyr[i], pyr[j], p[1], p[2], q[0], q[1], { odUrovne: 3, A: [c, -si, si, c] });
          if (!r || r.ncc < 0.86) continue;
          const z = klt(pyr[j], pyr[i], r.x, r.y, p[1], p[2], { odUrovne: 1, iter: 6, A: [c / m / m, si / m / m, -si / m / m, c / m / m] });
          if (!z || Math.hypot(z.x - p[1], z.y - p[2]) > 1) continue;
          nal.push([s, p, r]);
        }
        if (nal.length < 18) continue;
        const e = esencialni(nal.map(([, p]) => odzkresli(this.K, p[1], p[2])), nal.map(([, , r]) => odzkresli(this.K, r.x, r.y)), 1.5 / this.K.f, this.rnd, 200);
        if (!e || e.inl.length < 15 || e.inl.length < 0.5 * nal.length) continue;
        for (const k of e.inl) { const [s, , r] = nal[k]; const o = [j, r.x, r.y]; s.poz.push(o); this.poSnimku[j].push([s, o]); pridano++; }
      }
    }
    return pridano;
  }
  chyba() { let s = 0, n = 0; for (const b of this.stopy) if (b.X) for (const p of b.poz) if (this.kam[p[0]]) { const q = promitni(this.K, this.kam[p[0]], b.X); if (q) { s += (q[0] - p[1]) ** 2 + (q[1] - p[2]) ** 2; n++; } } return Math.sqrt(s / Math.max(1, n)); }
}

// Celý postup jako generátor: průběžně hlásí stav, aby šel ukazovat a případně zrušit.
export function* spocitej({ w, h, stopy, klicu, pyr, f0 }) {
  const r = new Rekonstrukce({ w, h, stopy, klicu, f0 });
  yield { faze: 'start', podil: 0 };
  const n = r.start();
  if (!n) return { chyba: 'malo-bodu', r };
  const uhel = Math.max(...r.kandidati.map(k => k.uhel || 0)) * 57.3;
  if (uhel < 1.2) return { chyba: 'jen-otaceni', r };
  let nej = null;
  for (let k = 0; k < Math.min(3, r.kandidati.length); k++) {
    if (!r.zaloz(k)) continue;
    let zle = 0;
    for (;;) {
      const i = r.krok();
      if (i === -1) break;
      if (i === -2) { if (++zle > 6) break; continue; }
      zle = 0;
      yield { faze: 'polohy', podil: r.hotove().length / klicu, bodu: r.pocetBodu() };
    }
    const snim = r.hotove().length;
    if (!nej || snim > nej.snim) nej = { k, snim };
    if (snim > 0.85 * klicu) break;
    if (k + 1 < Math.min(3, r.kandidati.length)) r.vynech = null;
  }
  if (!nej) return { chyba: 'nesestaveno', r };
  if (r.kandidati[nej.k] !== r.zaklad) { r.vynech = null; r.zaloz(nej.k); while (r.krok() !== -1); }
  yield { faze: 'vyrovnani', podil: 0.2 };
  r.dokonci();
  if (pyr) for (let k = 0; k < 3; k++) {
    const p = r.smycky(pyr); yield { faze: 'smycky', podil: (k + 1) / 3, pridano: p };
    if (p < 20) break;
    r.dokonci();
  }
  yield { faze: 'hotovo', podil: 1 };
  return { r };
}
