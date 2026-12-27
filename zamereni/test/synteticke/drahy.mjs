// Dráhy kamery: jak člověk s telefonem natáčí místnost. Vše je funkcí času a pevného semínka – stejný vstup dá stejné video.
import { nahoda } from '../../js/matika.js';

const ST = Math.PI / 180;

// hladky sum s jednotkovym rozptylem: soucet sinusovek v pasmu f0–f1 Hz (tres ruky, pomale ujizdeni)
function sum(rnd, f0, f1, n = 7) {
  const s = Array.from({ length: n }, () => ({ f: f0 + (f1 - f0) * rnd(), p: 2 * Math.PI * rnd(), a: 0.5 + rnd() })), k = 1 / Math.sqrt(s.reduce((q, c) => q + c.a * c.a / 2, 0));
  return t => { let v = 0; for (const c of s) v += c.a * Math.sin(2 * Math.PI * c.f * t + c.p); return v * k; };
}

// Poloha a natoceni kamery → matice aplikace: Xk = R·X + t, osy kamery x vpravo, y dolu, z dopredu; svet ma Z nahoru.
// smer = azimut pohledu v pudorysu (rad), sklon = nahoru kladne, naklon = otoceni kolem osy pohledu.
export function matice({ C, smer, sklon, naklon }) {
  const cp = Math.cos(sklon), sp = Math.sin(sklon), cs = Math.cos(smer), ss = Math.sin(smer), cr = Math.cos(naklon), sr = Math.sin(naklon);
  const f = [cp * cs, cp * ss, sp], p0 = [ss, -cs, 0], d0 = [sp * cs, sp * ss, -cp];
  const p = [cr * p0[0] + sr * d0[0], cr * p0[1] + sr * d0[1], cr * p0[2] + sr * d0[2]], d = [-sr * p0[0] + cr * d0[0], -sr * p0[1] + cr * d0[1], -sr * p0[2] + cr * d0[2]];
  const R = [...p, ...d, ...f];
  return { R, t: [0, 1, 2].map(i => -(R[3 * i] * C[0] + R[3 * i + 1] * C[1] + R[3 * i + 2] * C[2])) };
}

// uzavrena hladka krivka body (Catmull–Rom), prochazena stalou rychlosti; vraci { delka, bod(s) } podle delky oblouku
function krivka(body) {
  const n = body.length, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const v = u => { const i = Math.floor(u), t = u - i, P = k => body[((i + k) % n + n) % n]; return [cr(P(-1)[0], P(0)[0], P(1)[0], P(2)[0], t), cr(P(-1)[1], P(0)[1], P(1)[1], P(2)[1], t)]; };
  const K = 400 * n, tab = [0]; let p = v(0);
  for (let k = 1; k <= K; k++) { const q = v(k * n / K); tab.push(tab[k - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q; }
  const delka = tab[K];
  return { delka, bod(s) {
    const kolo = Math.floor(s / delka), z = s - kolo * delka; let a = 0, b = K;
    while (b - a > 1) { const m = (a + b) >> 1; if (tab[m] <= z) a = m; else b = m; }
    return v((a + (z - tab[a]) / (tab[b] - tab[a] || 1)) * n / K);
  } };
}

// Druhy drah. Vraci { typ, delka (s), expozice (s), naVysku, popis, poza(t) → { C, smer, sklon, naklon } }.
//   smycka   chuze dokola (polomer asi 1 m) celem ke stenam, telefon na sirku, pomale kyvani nahoru a dolu
//   dolu     totez, ale telefon sklopeny tak, aby byla pata sten porad v zaberu
//   navysku  totez s telefonem na vysku
//   dovnitr  chuze dokola celem do mistnosti (zaber pres stred na protejsi stenu), telefon na sirku; dovnitrV na vysku
//   rychle   smycka 2,6× dokola za 25 s; otaceni = telefon se otaci na miste; paze = otaceni s telefonem v natazene ruce
//   pruchod  dve mistnosti za sebou skrz dvere; podel = chuze podel pruceli domu
export const DRAHY = ['smycka', 'dolu', 'navysku', 'dovnitr', 'dovnitrV', 'rychle', 'otaceni', 'paze', 'pruchod', 'podel'];
export function draha(typ, s, { seed = 5, sero = false } = {}) {
  const rnd = nahoda(seed * 977 + typ.length * 31 + s.nazev.charCodeAt(0)), D = s.drahy, h0 = D.vyska;
  const tres = typ === 'rychle' ? 2.2 : 1, chuze = typ === 'otaceni' ? 0 : 1, naVysku = typ === 'navysku' || typ === 'dovnitrV', dov = typ.startsWith('dovnitr');
  const nx = sum(rnd, 0.5, 3), ny = sum(rnd, 0.5, 3), nz = sum(rnd, 0.5, 3), ra = sum(rnd, 0.7, 5), rb = sum(rnd, 0.7, 5), rc = sum(rnd, 0.7, 5), pomalu = sum(rnd, 0.08, 0.4), pomalu2 = sum(rnd, 0.08, 0.4), faze = 2 * Math.PI * rnd();
  let delka, rovina, sklon0 = -5 * ST, sklonA = 30 * ST, sklonT = 6.4, popis;
  if (['smycka', 'dolu', 'navysku', 'dovnitr', 'dovnitrV', 'rychle'].includes(typ)) {
    const obehu = typ === 'rychle' ? 2.6 : 1.12;
    if (D.obrys) {
      const k = krivka(dov && D.obrysDovnitr || D.obrys); delka = typ === 'rychle' ? 26 : 38;
      rovina = t => { const u = t / delka * obehu * k.delka, P = k.bod(u), a = k.bod(u - 0.3), b = k.bod(u + 0.3); return [P[0], P[1], Math.atan2(b[1] - a[1], b[0] - a[0]) + (dov ? 1 : -1) * Math.PI / 2]; };
    } else {
      const [cx, cy] = D.stred, [rx, ry] = dov && D.polomerDovnitr || D.polomer; delka = typ === 'rychle' ? 25 : 32;
      rovina = t => { const th = 0.6 + 2 * Math.PI * obehu * t / delka; return [cx + rx * Math.cos(th), cy + ry * Math.sin(th), dov ? th + Math.PI : Math.atan2(Math.sin(th) / ry, Math.cos(th) / rx)]; };
    }
    if (typ === 'dolu') { sklon0 = -25 * ST; sklonA = 9 * ST; } else if (typ === 'navysku') { sklon0 = -13 * ST; sklonA = 13 * ST; } else if (typ === 'dovnitr') { sklon0 = -4 * ST; sklonA = 10 * ST; } else if (typ === 'dovnitrV') { sklon0 = -4 * ST; sklonA = 5 * ST; }
    popis = { smycka: 'chůze dokola čelem ke stěnám, telefon na šířku', dolu: 'chůze dokola čelem ke stěnám, telefon na šířku sklopený k podlaze', navysku: 'chůze dokola čelem ke stěnám, telefon na výšku',
      dovnitr: 'chůze dokola čelem do místnosti, telefon na šířku', dovnitrV: 'chůze dokola čelem do místnosti, telefon na výšku', rychle: 'příliš rychlá chůze dokola' }[typ];
  } else if (typ === 'otaceni' || typ === 'paze') { // otaceni na miste: stred objektivu stoji; paze: telefon v natazene ruce opisuje kruzek
    const [cx, cy] = D.stred, r = typ === 'paze' ? 0.33 : 0; delka = 28;
    rovina = t => { const th = 0.6 + 2 * Math.PI * 1.12 * t / delka; return [cx + r * Math.cos(th), cy + r * Math.sin(th), th]; };
    popis = typ === 'paze' ? 'otáčení na místě s telefonem v natažené ruce' : 'otáčení telefonu na místě';
  } else if (typ === 'pruchod') { // smycka v prvni mistnosti, pruchod dvermi celem dopredu, smycka ve druhe
    const [c1, c2] = D.stredy, r = D.polomer, dv = D.dvere, T1 = 15, T2 = 9, T3 = 15, a0 = 110 * ST, a1 = a0 + 320 * ST, kon1 = [c1[0] + r * Math.cos(a1), c1[1] + r * Math.sin(a1)];
    const mezi = [[0, ...kon1, a1], [2, dv[0] - 0.7, dv[1], 2 * Math.PI], [3.5, dv[0], dv[1], 2 * Math.PI], [5, dv[0] + 0.75, dv[1] - 0.1, 2 * Math.PI], [7, c2[0], c2[1] + 0.45, 2 * Math.PI], [T2, c2[0] + r, c2[1], 2 * Math.PI]];
    delka = T1 + T2 + T3;
    const hrube = t => {
      if (t <= T1) { const a = a0 + (a1 - a0) * Math.max(0, t) / T1; return [c1[0] + r * Math.cos(a), c1[1] + r * Math.sin(a), a]; }
      if (t >= T1 + T2) { const a = 330 * ST * Math.min(1, (t - T1 - T2) / T3); return [c2[0] + r * Math.cos(a), c2[1] + r * Math.sin(a), 2 * Math.PI + a]; }
      const q = t - T1; let i = 0; while (q > mezi[i + 1][0]) i++;
      const A = mezi[i], B = mezi[i + 1], k = (q - A[0]) / (B[0] - A[0]); return [1, 2, 3].map(j => A[j] + (B[j] - A[j]) * k);
    };
    // vyhlazeni v case (clovek neotaci a nezataci skokem)
    const J = [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2], V = J.map(j => Math.exp(-j * j / 2)), sV = V.reduce((a, b) => a + b);
    rovina = t => { const o = [0, 0, 0]; J.forEach((j, i) => { const p = hrube(t + j * 0.4); for (let q = 0; q < 3; q++) o[q] += V[i] * p[q] / sV; }); return o; };
    popis = 'chůze dokola v první místnosti, průchod dveřmi a chůze dokola ve druhé';
  } else if (typ === 'podel') { // chuze po chodniku podel pruceli, telefon miri na dum
    const P = D.podel; delka = 30; sklon0 = 6 * ST; sklonA = 3 * ST; sklonT = 9;
    rovina = t => [P.od + (P.po - P.od) * t / delka, P.y + 0.12 * pomalu2(t), Math.PI / 2 + 7 * ST * pomalu(t * 0.7 + 3)];
    popis = 'chůze po chodníku podél průčelí';
  } else throw new Error('Neznámá dráha: ' + typ);
  const poza = t => {
    const [x, y, smer] = rovina(t), bok = [Math.sin(smer), -Math.cos(smer)];
    const kyv = chuze * 0.008 * Math.sin(2 * Math.PI * 0.85 * t + faze), zdvih = chuze * 0.012 * Math.sin(2 * Math.PI * 1.7 * t + 2 * faze), pos = typ === 'otaceni' ? 0.0025 : 0.004 * tres;
    return {
      C: [x + bok[0] * kyv + pos * nx(t), y + bok[1] * kyv + pos * ny(t), h0 + zdvih + pos * nz(t) + chuze * 0.015 * pomalu2(t)],
      smer: smer + tres * 0.22 * ST * ra(t),
      sklon: sklon0 + sklonA * Math.sin(2 * Math.PI * t / sklonT + faze) + tres * 0.22 * ST * rb(t) + 1.2 * ST * pomalu(t),
      naklon: tres * (0.2 * ST * rc(t) + 1.0 * ST * pomalu2(t + 7)),
    };
  };
  // doba osvitu: za svetla 1/120 s, za sera 1/50 s (rozmazani pohybem)
  return { typ, delka, expozice: sero ? 1 / 50 : typ === 'rychle' ? 1 / 60 : 1 / 120, naVysku, popis, poza };
}
