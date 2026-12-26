// Matematika: vektory, matice 3×3 (po řádcích), Cholesky, vlastní čísla, polynomy, malý Gauss–Newton.

export const v3 = {
  plus: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  minus: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  krat: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  skal: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  vekt: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  delka: a => Math.hypot(a[0], a[1], a[2]),
  jedn: a => { const d = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / d, a[1] / d, a[2] / d]; },
  vzd: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};

export const m3 = {
  I: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  krat(A, B) {
    const C = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
    return C;
  },
  T: A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]],
  v: (A, x) => [A[0] * x[0] + A[1] * x[1] + A[2] * x[2], A[3] * x[0] + A[4] * x[1] + A[5] * x[2], A[6] * x[0] + A[7] * x[1] + A[8] * x[2]],
  Tv: (A, x) => [A[0] * x[0] + A[3] * x[1] + A[6] * x[2], A[1] * x[0] + A[4] * x[1] + A[7] * x[2], A[2] * x[0] + A[5] * x[1] + A[8] * x[2]],
  det: A => A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]),
  inv(A) {
    const d = m3.det(A);
    if (Math.abs(d) < 1e-18) return null;
    const k = 1 / d;
    return [
      (A[4] * A[8] - A[5] * A[7]) * k, (A[2] * A[7] - A[1] * A[8]) * k, (A[1] * A[5] - A[2] * A[4]) * k,
      (A[5] * A[6] - A[3] * A[8]) * k, (A[0] * A[8] - A[2] * A[6]) * k, (A[2] * A[3] - A[0] * A[5]) * k,
      (A[3] * A[7] - A[4] * A[6]) * k, (A[1] * A[6] - A[0] * A[7]) * k, (A[0] * A[4] - A[1] * A[3]) * k];
  },
  sloupce: (a, b, c) => [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]],
  radky: (a, b, c) => [...a, ...b, ...c],
};

// Rotační vektor → matice
export function rotace(w) {
  const t = Math.hypot(w[0], w[1], w[2]);
  let a, b;
  if (t < 1e-7) { a = 1 - t * t / 6; b = 0.5 - t * t / 24; }
  else { a = Math.sin(t) / t; b = (1 - Math.cos(t)) / (t * t); }
  const [x, y, z] = w;
  return [
    1 - b * (y * y + z * z), -a * z + b * x * y, a * y + b * x * z,
    a * z + b * x * y, 1 - b * (x * x + z * z), -a * x + b * y * z,
    -a * y + b * x * z, a * x + b * y * z, 1 - b * (x * x + y * y)];
}

export function rotVektor(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)), t = Math.acos(c);
  if (t < 1e-7) return [(R[7] - R[5]) / 2, (R[2] - R[6]) / 2, (R[3] - R[1]) / 2];
  if (Math.PI - t < 1e-4) {
    const x = Math.sqrt(Math.max(0, (R[0] + 1) / 2)), y = Math.sqrt(Math.max(0, (R[4] + 1) / 2)), z = Math.sqrt(Math.max(0, (R[8] + 1) / 2));
    return [t * x, t * (R[1] < 0 ? -y : y), t * (R[2] < 0 ? -z : z)];
  }
  const k = t / (2 * Math.sin(t));
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k];
}

// Zpět na čistou rotaci (Gram–Schmidt)
export function ortho(R) {
  const a = v3.jedn([R[0], R[1], R[2]]);
  let b = [R[3], R[4], R[5]];
  b = v3.jedn(v3.minus(b, v3.krat(a, v3.skal(a, b))));
  return [...a, ...b, ...v3.vekt(a, b)];
}

// Vlastní čísla a vektory symetrické matice n×n (Jacobi). Vrací vzestupně; vektory v řádcích.
export function jacobi(Ain, n) {
  const A = Float64Array.from(Ain), V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;
  for (let s = 0; s < 60; s++) {
    let off = 0, diag = 0;
    for (let i = 0; i < n; i++) { diag += A[i * n + i] ** 2; for (let j = i + 1; j < n; j++) off += A[i * n + j] ** 2; }
    if (off <= 1e-26 * (diag + 1e-300)) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const apq = A[p * n + q];
      if (Math.abs(apq) < 1e-300) continue;
      const th = (A[q * n + q] - A[p * n + p]) / (2 * apq);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), si = t * c;
      for (let k = 0; k < n; k++) { const x = A[k * n + p], y = A[k * n + q]; A[k * n + p] = c * x - si * y; A[k * n + q] = si * x + c * y; }
      for (let k = 0; k < n; k++) { const x = A[p * n + k], y = A[q * n + k]; A[p * n + k] = c * x - si * y; A[q * n + k] = si * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[p * n + k], y = V[q * n + k]; V[p * n + k] = c * x - si * y; V[q * n + k] = si * x + c * y; }
    }
  }
  const idx = [...Array(n).keys()].sort((a, b) => A[a * n + a] - A[b * n + b]);
  return { hodnoty: idx.map(i => A[i * n + i]), vektory: idx.map(i => Array.from(V.subarray(i * n, i * n + n))) };
}

export function svd3(A) {
  const { hodnoty, vektory } = jacobi(m3.krat(m3.T(A), A), 3);
  const v = [vektory[2], vektory[1]], s = [Math.sqrt(Math.max(0, hodnoty[2])), Math.sqrt(Math.max(0, hodnoty[1])), Math.sqrt(Math.max(0, hodnoty[0]))];
  v.push(v3.vekt(v[0], v[1]));
  const u0 = v3.jedn(m3.v(A, v[0]));
  let u1 = m3.v(A, v[1]); u1 = v3.jedn(v3.minus(u1, v3.krat(u0, v3.skal(u0, u1))));
  const u2 = v3.vekt(u0, u1);
  return { U: m3.sloupce(u0, u1, u2), s, V: m3.sloupce(v[0], v[1], v[2]) };
}

// Řešení A x = b, A symetrická pozitivně definitní, n×n (na místě). Vrací x, nebo null.
export function cholesky(A, b, n) {
  for (let j = 0; j < n; j++) {
    const rj = j * n;
    let d = A[rj + j];
    for (let k = 0; k < j; k++) d -= A[rj + k] * A[rj + k];
    if (!(d > 1e-300)) return null;
    d = Math.sqrt(d); A[rj + j] = d;
    const inv = 1 / d;
    for (let i = j + 1; i < n; i++) {
      const ri = i * n;
      let s = A[ri + j];
      for (let k = 0; k < j; k++) s -= A[ri + k] * A[rj + k];
      A[ri + j] = s * inv;
    }
  }
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) { let s = x[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * x[k]; x[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * x[k]; x[i] = s / A[i * n + i]; }
  return x;
}

// Obecná Gaussova eliminace s výběrem pivota
export function gauss(Ain, bin, n) {
  const A = Float64Array.from(Ain), b = Float64Array.from(bin);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]) > Math.abs(A[p * n + i])) p = r;
    if (Math.abs(A[p * n + i]) < 1e-14) return null;
    if (p !== i) { for (let c = i; c < n; c++) { const t = A[i * n + c]; A[i * n + c] = A[p * n + c]; A[p * n + c] = t; } const t = b[i]; b[i] = b[p]; b[p] = t; }
    for (let r = i + 1; r < n; r++) {
      const k = A[r * n + i] / A[i * n + i];
      if (!k) continue;
      for (let c = i; c < n; c++) A[r * n + c] -= k * A[i * n + c];
      b[r] -= k * b[i];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i * n + c] * x[c]; x[i] = s / A[i * n + i]; }
  return x;
}

// Reálné kořeny polynomu (koeficienty od nejvyšší mocniny), Durand–Kerner + Newton
export function koreny(c) {
  let k = c.slice();
  while (k.length > 1 && Math.abs(k[0]) < 1e-14 * Math.max(...k.map(Math.abs))) k.shift();
  const n = k.length - 1;
  if (n < 1) return [];
  k = k.map(x => x / k[0]);
  const R = 1 + Math.max(...k.slice(1).map(Math.abs)), r = Math.min(R, 2 * Math.max(...k.slice(1).map((x, i) => Math.pow(Math.abs(x), 1 / (i + 1)))));
  const re = [], im = [];
  for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n + 0.4; re.push(r * 0.7 * Math.cos(a)); im.push(r * 0.7 * Math.sin(a)); }
  for (let it = 0; it < 120; it++) {
    let zmena = 0;
    for (let i = 0; i < n; i++) {
      let pr = 1, pi = 0;
      for (let j = 1; j <= n; j++) { const t = pr * re[i] - pi * im[i] + k[j]; pi = pr * im[i] + pi * re[i]; pr = t; }
      let dr = 1, di = 0;
      for (let j = 0; j < n; j++) if (j !== i) { const a = re[i] - re[j], b = im[i] - im[j], t = dr * a - di * b; di = dr * b + di * a; dr = t; }
      const q = dr * dr + di * di || 1e-300, er = (pr * dr + pi * di) / q, ei = (pi * dr - pr * di) / q;
      re[i] -= er; im[i] -= ei;
      zmena = Math.max(zmena, Math.hypot(er, ei) / (1 + Math.hypot(re[i], im[i])));
    }
    if (zmena < 1e-13) break;
  }
  const out = [];
  for (let i = 0; i < n; i++) if (Math.abs(im[i]) < 1e-5 * (1 + Math.abs(re[i]))) {
    let x = re[i];
    for (let it = 0; it < 4; it++) { let p = 1, d = 0; for (let j = 1; j <= n; j++) { d = d * x + p; p = p * x + k[j]; } if (Math.abs(d) > 1e-300) x -= p / d; }
    out.push(x);
  }
  return out;
}

// Malý Levenberg–Marquardt s numerickým Jacobiánem: fn(x) → pole reziduí (už vážených)
export function nejmensiCtverce(fn, x0, opt = {}) {
  let x = Float64Array.from(x0), r = fn(x), lam = opt.lam ?? 1e-3;
  const n = x.length, krok = opt.krok ?? 1e-5;
  const cena = q => { let s = 0; for (const v of q) s += v * v; return s; };
  let c = cena(r), H = null;
  for (let it = 0; it < (opt.iter ?? 40); it++) {
    const J = [];
    for (let j = 0; j < n; j++) {
      const y = Float64Array.from(x); y[j] += krok; const a = fn(y); y[j] -= 2 * krok; const b = fn(y);
      J.push(a.map((v, i) => (v - b[i]) / (2 * krok)));
    }
    H = new Float64Array(n * n); const g = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) { let s = 0; for (let k = 0; k < r.length; k++) s += J[i][k] * J[j][k]; H[i * n + j] = H[j * n + i] = s; }
      let s = 0; for (let k = 0; k < r.length; k++) s += J[i][k] * r[k]; g[i] = -s;
    }
    let ok = false;
    for (let p = 0; p < 8; p++) {
      const A = Float64Array.from(H);
      for (let i = 0; i < n; i++) A[i * n + i] += lam * (H[i * n + i] + 1e-9);
      const d = cholesky(A, g, n);
      if (d) {
        const y = x.map((v, i) => v + d[i]), q = fn(y), cq = cena(q);
        if (cq < c) { const zl = (c - cq) / (c + 1e-300); x = y; r = q; c = cq; lam = Math.max(1e-9, lam / 5); ok = zl > 1e-10; break; }
      }
      lam *= 6;
    }
    if (!ok) break;
  }
  return { x: Array.from(x), cena: c, rez: r, H };
}

// Inverze symetrické matice (pro kovariance)
export function inverzeSym(H, n) {
  const out = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    const e = new Float64Array(n); e[j] = 1;
    const A = Float64Array.from(H); for (let i = 0; i < n; i++) A[i * n + i] *= 1 + 1e-12;
    const x = cholesky(A, e, n); if (!x) return null;
    for (let i = 0; i < n; i++) out[i * n + j] = x[i];
  }
  return out;
}

export const median = a => { if (!a.length) return NaN; const b = Float64Array.from(a).sort(); return b[b.length >> 1]; };

// Opakovatelný generátor náhodných čísel: stejné video dá vždy stejný výsledek
export function nahoda(seed = 12345) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
