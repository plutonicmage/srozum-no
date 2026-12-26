// Zaměření místnosti z jednoho místa: každý roh = směr kamery (azimut, sklon). Vyrovnání metodou
// nejmenších čtverců využije pravé úhly, známé míry a opakované zaměření prvního rohu.
import { nejmensiCtverce, inverzeSym } from './matika.js';

const ST = Math.PI / 180;
export const PRESNOST = { azimut: 0.35 * ST, sklon: 0.25 * ST, vyska: 0.02, kruh: 0.32, kruhSig: 0.1, posunSklonu: 0.35 * ST, drift: 0.02 * ST };

// Orientace telefonu (deviceorientation, stupně) → matice telefon→svět (Z nahoru)
export function maticeTelefonu(alpha, beta, gamma) {
  const a = alpha * ST, b = beta * ST, g = gamma * ST;
  const cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  return [cA * cG - sA * sB * sG, -cB * sA, cA * sG + cG * sA * sB, cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB, -cB * sG, sB, cB * cG];
}
// Směr, kam míří zadní kamera (−z telefonu)
export function smerKamery(R) {
  const d = [-R[2], -R[5], -R[8]];
  return { az: Math.atan2(d[1], d[0]), el: Math.asin(Math.max(-1, Math.min(1, d[2]))), d };
}

const uhel = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/* vstup:
   rohy: [{az, el, t, strop:bool, i}]  – i = číslo rohu (první roh může být zaměřen znovu na konci)
   n, vyskaTel (m), vyskaSig, stativ:bool, dvere: [{dole:{az,el}, nahore:{az,el}, vyska}] kalibrace o známou výšku
   prave: true/false/pole, miry: [{i, d}] známá délka stěny i→i+1, svetla: známá světlá výška */
export function vyrovnejMistnost(v) {
  const n = v.n, P = PRESNOST, t0 = Math.min(...v.rohy.map(r => r.t ?? 0));
  const r0 = v.stativ ? 0 : P.kruh, rs = v.stativ ? 0.01 : P.kruhSig, h0 = v.vyskaTel ?? 1.45, hs = v.vyskaSig ?? P.vyska;
  const dv = v.dvere || [];
  // první odhad
  const strop = v.rohy.some(r => r.strop); let H0 = v.svetla ?? 2.6;
  const spodni = new Map(v.rohy.filter(r => !r.strop).map(r => [r.i, r]));
  if (!v.svetla) { const q = []; for (const r of v.rohy) if (r.strop && spodni.has(r.i)) { const d = h0 / Math.tan(-spodni.get(r.i).el); q.push(h0 + d * Math.tan(r.el)); } if (q.length) H0 = q.reduce((a, b) => a + b) / q.length; }
  const dist = r => r.strop ? Math.max(0.2, H0 - h0) / Math.tan(Math.max(0.03, r.el)) : h0 / Math.tan(Math.max(0.03, -r.el));
  const x0 = new Array(2 * n).fill(0), je = new Array(n).fill(0);
  for (const r of v.rohy) { const d = r0 + dist(r); if (je[r.i]) continue; je[r.i] = 1; x0[2 * r.i] = d * Math.cos(r.az); x0[2 * r.i + 1] = d * Math.sin(r.az); }
  if (je.some(j => !j)) return null;
  const G = 2 * n; // globální: H, h, r, δ, drift, pak vzdálenosti dveří
  x0.push(H0, h0, r0, 0, 0, ...dv.map(d => h0 / Math.tan(Math.max(0.03, -d.dole.el))));
  const orient = Math.sign(plochaS(x0, n)) || 1;
  const cleny = (x, kde) => {
    const q = [], H = x[G], h = x[G + 1], r = x[G + 2], de = x[G + 3], dr = x[G + 4];
    for (const m of v.rohy) {
      const az = m.az - dr * ((m.t ?? 0) - t0), cx = r * Math.cos(az), cy = r * Math.sin(az), ex = x[2 * m.i] - cx, ey = x[2 * m.i + 1] - cy, d = Math.hypot(ex, ey);
      q.push(uhel(Math.atan2(ey, ex) - az) / P.azimut, (Math.atan2((m.strop ? H : 0) - h, d) - (m.el + de)) / P.sklon);
    }
    dv.forEach((m, k) => { const d = x[G + 5 + k]; q.push((Math.atan2(-h, d) - (m.dole.el + de)) / P.sklon, (Math.atan2((m.vyska ?? 1.97) - h, d) - (m.nahore.el + de)) / P.sklon); });
    q.push((h - h0) / (dv.length ? 0.15 : hs), (r - r0) / rs, de / P.posunSklonu, dr / P.drift, v.svetla ? (H - v.svetla) / 0.004 : (H - H0) / 1.5);
    for (const m of v.miry || []) { const a = m.i, b = (m.i + 1) % n; q.push((Math.hypot(x[2 * b] - x[2 * a], x[2 * b + 1] - x[2 * a + 1]) - m.d) / 0.004); }
    for (const i of kde) q.push(odchylkaPraveho(x, i, n, orient) / 0.002);
    return q;
  };
  let s = nejmensiCtverce(x => cleny(x, []), x0, { iter: 30 }), pravo = [];
  if (v.prave !== false) {
    pravo = Array.isArray(v.prave) ? v.prave.slice() : [...Array(n).keys()].filter(i => { const o = odchylkaPraveho(s.x, i, n, orient); return Math.abs(o) < 0.24; });
    const zakl = s.cena;
    while (pravo.length) {
      const z = nejmensiCtverce(x => cleny(x, pravo), s.x, { iter: 30 });
      // když pravé úhly měření příliš ohýbají, ten nejhorší se vypustí
      if ((z.cena - zakl) / pravo.length < 9 || Array.isArray(v.prave)) { s = z; break; }
      let nej = -1, mx = 0; pravo.forEach((i, k) => { const o = Math.abs(odchylkaPraveho(s.x, i, n, orient)); if (o > mx) { mx = o; nej = k; } });
      pravo.splice(nej, 1);
    }
  }
  const N = s.x.length, C = inverzeSym(s.H, N), body = []; for (let i = 0; i < n; i++) body.push([s.x[2 * i], s.x[2 * i + 1]]);
  const sig = body.map((a, i) => { // nejistota délky stěny
    if (!C) return 0.05; const j = (i + 1) % n, b = body[j], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, g = [-(b[0] - a[0]) / d, -(b[1] - a[1]) / d, (b[0] - a[0]) / d, (b[1] - a[1]) / d], I = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1];
    let q = 0; for (let p = 0; p < 4; p++) for (let r = 0; r < 4; r++) q += g[p] * g[r] * C[I[p] * N + I[r]]; return Math.sqrt(Math.max(0, q));
  });
  const otoceno = plochaS(s.x, n) < 0;
  return { body, vyska: strop || v.svetla ? s.x[G] : null, h: s.x[G + 1], r: s.x[G + 2], delta: s.x[G + 3], drift: s.x[G + 4], t0, prave: pravo, sig, sigVyska: C && strop ? Math.sqrt(C[G * N + G]) : null, otoceno, chi: Math.sqrt(s.cena / Math.max(1, s.rez.length - N)) };
}
const plochaS = (x, n) => { let a = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += x[2 * i] * x[2 * j + 1] - x[2 * j] * x[2 * i + 1]; } return a / 2; };
function odchylkaPraveho(x, i, n) {
  const p = (i + n - 1) % n, q = (i + 1) % n, ax = x[2 * i] - x[2 * p], ay = x[2 * i + 1] - x[2 * p + 1], bx = x[2 * q] - x[2 * i], by = x[2 * q + 1] - x[2 * i + 1];
  return (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) + 1e-12);
}

// Paprsek z místa měření na stěny: vrátí {stena, s, z} – kde na které stěně zaměřený bod leží
export function naStenu(vysl, m) {
  const az = m.az - vysl.drift * ((m.t ?? vysl.t0) - vysl.t0), el = m.el + vysl.delta, c = [vysl.r * Math.cos(az), vysl.r * Math.sin(az)], d = [Math.cos(az), Math.sin(az)], B = vysl.body, n = B.length;
  let nej = null;
  for (let i = 0; i < n; i++) {
    const a = B[i], b = B[(i + 1) % n], e = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...e), det = d[0] * -e[1] + d[1] * e[0];
    if (Math.abs(det) < 1e-9) continue;
    const w = [a[0] - c[0], a[1] - c[1]], t = (w[0] * -e[1] + w[1] * e[0]) / det, s = (d[0] * w[1] - d[1] * w[0]) / det;
    if (t > 0.05 && s > -0.02 && s < 1.02 && (!nej || t < nej.t)) nej = { stena: i, s: Math.max(0, Math.min(L, s * L)), z: vysl.h + t * Math.tan(el), t };
  }
  return nej;
}
