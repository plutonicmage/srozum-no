// Syntetické scény se známou geometrií. Jeden popis slouží kreslení (three.js v prohlížeči) i výpočtu
// skutečných hodnot a zákrytů v Node. Metry, osa Z nahoru, půdorys x doprava a y nahoru – jako model aplikace.
import { nahoda } from '../../js/matika.js';

export const KAMERA = { w: 960, h: 540, f: 768 }; // ohnisko 0,8 × delsi strana jako hlavni fotak iPhonu, stred obrazu uprostred
export const OBTIZNOSTI = ['textury', 'hole', 'sero']; // hodne kresby na stenach | bile steny (bezny byt) | bile steny za sera

// ---------- stavebnice z kvadru ----------
class Stavitel {
  constructor(obt, seed) { this.obt = obt; this.tex = obt === 'textury'; this.kvadry = []; this.hranoly = []; this.detaily = []; this.rnd = nahoda(seed); this.mat = {}; this.n = 0; }
  // kvadr mezi dvema protilehlymi rohy. vol: uhel (otoceni kolem svisle osy stredem), stin: false, pruhledny: true (nezakryva), uv: [du, dv]
  k(x0, y0, z0, x1, y1, z1, mat, vol) {
    const q = { a: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], b: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], mat, uv: [this.rnd() * 3, this.rnd() * 3], ...vol };
    this.kvadry.push(q); return q;
  }
  // svisla zed podel osy x (osa 0) nebo y (osa 1): podel [p0, p1], napric [q0, q1], vyska [z0, z1], diry [{ od, po, z0, z1 }]
  zed(osa, p0, p1, q0, q1, z0, z1, mat, diry = [], vol = {}) {
    const uv = [this.rnd() * 3, this.rnd() * 3];
    const kus = (a, b, c, d) => { if (b - a < 1e-6 || d - c < 1e-6) return; osa === 0 ? this.k(a, q0, c, b, q1, d, mat, { uv, ...vol }) : this.k(q0, a, c, q1, b, d, mat, { uv, ...vol }); };
    let p = p0;
    for (const o of [...diry].sort((a, b) => a.od - b.od)) { kus(p, o.od, z0, z1); kus(o.od, o.po, z0, o.z0); kus(o.od, o.po, o.z1, z1); p = o.po; }
    kus(p, p1, z0, z1);
  }
  // kvadr prilozeny ke stene: podel [p0, p1], vyska [z0, z1], od lice do mistnosti d0..d1 (zaporne = do zdi)
  naZdi(st, p0, p1, z0, z1, d0, d1, mat, vol) {
    const c0 = st.q + st.dov * d0, c1 = st.q + st.dov * d1;
    return st.osa === 0 ? this.k(p0, c0, z0, p1, c1, z1, mat, vol) : this.k(c0, p0, z0, c1, p1, z1, mat, vol);
  }
  bodNaZdi(st, p, z, d = 0) { const c = st.q + st.dov * d; return st.osa === 0 ? [p, c, z] : [c, p, z]; }
  // novy material s vlastnim obrazkem (plakat, obrazovka)
  jedinecny(zaklad, vol) { const nazev = zaklad + (++this.n); this.mat[nazev] = { ...this.mat[zaklad], seed: 100 + this.n * 7, ...vol }; return nazev; }

  // Mistnost z pravouhleho mnohouhelniku (proti smeru hodin): zdi s otvory, podlaha, strop, podlahove listy, zarubne, okna.
  pokoj(m, { tl = 0.3, tlSteny = {}, vynech = [], podlaha = true, strop = true, lista = true } = {}) {
    const n = m.body.length, H = m.vyska, sm = i => { const P = m.body[i], Q = m.body[(i + 1) % n]; return [Math.sign(Q[0] - P[0]), Math.sign(Q[1] - P[1])]; };
    const vypukly = i => { const a = sm((i + n - 1) % n), b = sm(i); return a[0] * b[1] - a[1] * b[0] > 0; }; // roh v bode i
    m.steny = m.body.map((P, i) => {
      const Q = m.body[(i + 1) % n], osa = Math.abs(Q[0] - P[0]) > 1e-9 ? 0 : 1, zn = Math.sign(Q[osa] - P[osa]);
      return { i, osa, q: P[1 - osa], dov: osa === 0 ? zn : -zn, P, Q, zn, L: Math.abs(Q[osa] - P[osa]), tl: tlSteny[i] ?? tl, p: s => P[osa] + zn * s };
    });
    for (const st of m.steny) {
      const { i, osa, P, Q, zn } = st, ot = (m.otvory || []).filter(o => o.stena === i);
      for (const o of ot) { const a = st.p(o.s), b = st.p(o.s + o.sirka); o.od = Math.min(a, b); o.po = Math.max(a, b); o.st = st; }
      if (!vynech.includes(i)) {
        // v vypuklem rohu se zed protahne o tloustku sousedni, aby byl roh zvenku plny
        const dal = vypukly((i + 1) % n) ? m.steny[(i + 1) % n].tl : 0, a = P[osa], b = Q[osa] + zn * dal;
        const diry = ot.map(o => o.typ === 'okno' ? { od: o.od, po: o.po, z0: o.z - 0.02, z1: o.z + o.vyska } : { od: o.od - 0.02, po: o.po + 0.02, z0: -1, z1: o.z + o.vyska + 0.02 });
        this.zed(osa, Math.min(a, b), Math.max(a, b), Math.min(st.q, st.q - st.dov * st.tl), Math.max(st.q, st.q - st.dov * st.tl), 0, H, m.matStena || 'stena', diry);
      }
      for (const o of ot) if (!o.jinde) (o.typ === 'okno' ? this.okno(st, o) : this.dvere(st, o));
      if (lista) { // podlahova lista 10 × 70 mm, prerusena u dveri; v rozich se listy nepretinaji
        const d = 0.01, zac = vypukly(i) ? (osa ? d : 0) : (osa ? 0 : -d), kon = vypukly((i + 1) % n) ? (osa ? d : 0) : (osa ? 0 : -d);
        let useky = [[zac, st.L - kon]];
        for (const o of ot) if (o.typ !== 'okno') useky = useky.flatMap(([a, b]) => [[a, Math.min(b, o.s - 0.07)], [Math.max(a, o.s + o.sirka + 0.07), b]]).filter(([a, b]) => b - a > 0.01);
        for (const [a, b] of useky) this.naZdi(st, Math.min(st.p(a), st.p(b)), Math.max(st.p(a), st.p(b)), 0, 0.07, 0, d, 'lista');
      }
    }
    const xs = m.body.map(b => b[0]), ys = m.body.map(b => b[1]), x0 = Math.min(...xs) - 0.6, x1 = Math.max(...xs) + 0.6, y0 = Math.min(...ys) - 0.6, y1 = Math.max(...ys) + 0.6;
    if (podlaha) this.k(x0, y0, -0.25, x1, y1, 0, m.matPodlaha || 'podlaha', { uv: [0.13, 0.07] });
    if (strop) this.k(x0, y0, H, x1, y1, H + 0.25, 'strop');
    return m;
  }
  // Dvere: oblozkova zarubne (ostejni 20 mm, oblozky 70 × 12 mm z obou stran), prah, kridlo zavrene / otevrene / zadne
  dvere(st, o) {
    const { od, po } = o, z1 = o.z + o.vyska, t = st.tl;
    this.naZdi(st, od - 0.02, od, 0, z1 + 0.02, -t, 0, 'zarubne'); this.naZdi(st, po, po + 0.02, 0, z1 + 0.02, -t, 0, 'zarubne'); this.naZdi(st, od, po, z1, z1 + 0.02, -t, 0, 'zarubne');
    for (const [d0, d1] of [[0, 0.012], [-t - 0.012, -t]]) {
      this.naZdi(st, od - 0.07, od, 0, z1 + 0.07, d0, d1, 'zarubne'); this.naZdi(st, po, po + 0.07, 0, z1 + 0.07, d0, d1, 'zarubne'); this.naZdi(st, od, po, z1, z1 + 0.07, d0, d1, 'zarubne');
    }
    this.naZdi(st, od, po, -0.01, 0.004, -t, 0, 'prah');
    if (o.kridlo === 'zavrene') {
      this.naZdi(st, od, po, 0.006, z1, -0.05, -0.01, 'dvere', { uv: [0, 0] });
      const kl = o.klika === 'L' ? od + 0.09 : po - 0.09; // klika a stitek
      this.naZdi(st, kl - 0.02, kl + 0.02, 0.93, 1.13, -0.01, -0.004, 'kov'); this.naZdi(st, kl - 0.06, kl + 0.06, 1.035, 1.055, -0.004, 0.045, 'kov');
    } else if (o.kridlo === 'otevrene') { // kridlo otevrene skoro do praveho uhlu na druhou stranu zdi
      const u = (o.uhel ?? 95) * Math.PI / 180, zav = o.klika === 'L' ? po : od, s = o.klika === 'L' ? -1 : 1; // pant na strane `zav`
      // stred kridla: od pantu 0,4 m ve smeru otevreni
      const smer = [Math.cos(u) * s, -Math.sin(u)], c = [zav + 0.4 * smer[0], -t - 0.02 + 0.4 * smer[1]], C = this.bodNaZdi(st, c[0], 0, c[1]);
      const podel = st.osa === 0 ? Math.atan2(smer[1] * st.dov, smer[0]) : Math.atan2(smer[0], smer[1] * st.dov);
      this.k(C[0] - 0.4, C[1] - 0.02, 0.006, C[0] + 0.4, C[1] + 0.02, z1, 'dvere', { uhel: podel, uv: [0, 0] });
    }
    o.rohy = [[od, o.z], [po, o.z], [po, z1], [od, z1]].map(([p, z]) => this.bodNaZdi(st, p, z));
  }
  // Okno: vnitrni parapet, ram 70 mm s jednim sloupkem 150 mm za licem, pod oknem topeni
  okno(st, o) {
    const { od, po } = o, z0 = o.z, z1 = o.z + o.vyska, t = st.tl, r0 = -Math.min(0.22, t - 0.03), r1 = r0 + 0.07;
    this.naZdi(st, od - 0.03, po + 0.03, z0 - 0.02, z0, r1 - 0.001, 0.03, 'parapet');
    for (const [a, b, c, d] of [[od, od + 0.06, z0, z1], [po - 0.06, po, z0, z1], [od + 0.06, po - 0.06, z0, z0 + 0.06], [od + 0.06, po - 0.06, z1 - 0.06, z1]]) this.naZdi(st, a, b, c, d, r0, r1, 'ram');
    if (o.sirka > 1) { const s = (od + po) / 2; this.naZdi(st, s - 0.035, s + 0.035, z0 + 0.06, z1 - 0.06, r0, r1, 'ram'); }
    if (o.topeni !== false && o.z > 0.7) this.naZdi(st, od + 0.12, po - 0.12, 0.14, 0.74, 0.03, 0.12, 'topeni', { uv: [0, 0] });
    o.rohy = [[od, z0], [po, z0], [po, z1], [od, z1]].map(([p, z]) => this.bodNaZdi(st, p, z));
  }
  zasuvka(st, p, z = 0.3, mat = 'zasuvka', dvoj = false) {
    for (const q of dvoj ? [p - 0.04, p + 0.04] : [p]) this.naZdi(st, q - 0.04, q + 0.04, z - 0.04, z + 0.04, 0, 0.008, mat, { uv: [0, 0], stin: false });
    this.detaily.push({ druh: 'detail', nazev: mat, X: this.bodNaZdi(st, p, z, 0.008) });
  }
  obraz(st, p0, p1, z0, z1, vol) { if (this.tex || vol?.vzdy) this.naZdi(st, p0, p1, z0, z1, 0, 0.02, this.jedinecny('obraz', vol), { uv: [0, 0] }); }
  detail(nazev, X) { this.detaily.push({ druh: 'detail', nazev, X }); }
}

// ---------- materialy ----------
// tex = druh kresby (viz textury.mjs), vel = kolik metru platno pokryva, px = velikost platna, cela = roztahnout na celou plochu
function materialy(obt) {
  const t = obt === 'textury';
  return {
    podlaha: { tex: 'drevo', vel: [5.8, 5.8], px: [4096, 4096], drsnost: 0.62, barva: '#b88a5a', prkno: 0.14 },
    dlazba: { tex: 'dlazba', vel: [4.8, 4.8], px: [2048, 2048], drsnost: 0.5, barva: '#c9c3b8', dlazdice: 0.3 },
    stena: t ? { tex: 'tapeta', vel: [5.6, 2.8], px: [2048, 1024], drsnost: 0.95, barva: '#e3d6b8' } : { tex: 'omitka', vel: [5.6, 2.8], px: [2048, 1024], drsnost: 0.95, barva: '#f1efe9', sila: 1.3 },
    stena2: t ? { tex: 'omitka', vel: [5.6, 2.8], px: [2048, 1024], drsnost: 0.95, barva: '#cfdccb', sila: 7, skvrny: 1 } : { tex: 'omitka', vel: [5.6, 2.8], px: [2048, 1024], drsnost: 0.95, barva: '#f1efe9', sila: 1.3 },
    strop: { tex: 'omitka', vel: [5.8, 5.8], px: [1024, 1024], drsnost: 0.97, barva: '#f5f4f0', sila: t ? 3.5 : 1.2 },
    lista: t ? { tex: 'lamino', vel: [2, 2], px: [512, 512], drsnost: 0.6, barva: '#8a5f3a' } : { tex: 'lamino', vel: [2, 2], px: [512, 512], drsnost: 0.6, barva: '#e9e7e2', zila: 0.25 },
    zarubne: t ? { tex: 'lamino', vel: [2, 2], px: [512, 512], drsnost: 0.55, barva: '#7b5433', otoc: true } : { tex: 'lamino', vel: [2, 2], px: [512, 512], drsnost: 0.55, barva: '#ecebe7', zila: 0.2, otoc: true },
    dvere: { tex: 'dvere', cela: true, px: [512, 1024], drsnost: 0.5, barva: t ? '#9a6b40' : '#eeede9' },
    prah: { tex: 'lamino', vel: [1, 1], px: [256, 256], drsnost: 0.4, barva: '#9d9a94', zila: 0.3 },
    kov: { tex: 'hladka', px: [8, 8], drsnost: 0.35, kov: 0.8, barva: '#a9abb0' },
    parapet: { tex: 'hladka', px: [8, 8], drsnost: 0.4, barva: '#f4f3f0' },
    ram: { tex: 'hladka', px: [8, 8], drsnost: 0.45, barva: '#f6f6f4' },
    topeni: { tex: 'topeni', vel: [0.4, 0.4], px: [256, 256], drsnost: 0.5, barva: '#f2f1ee' },
    zasuvka: { tex: 'zasuvka', cela: true, px: [128, 128], drsnost: 0.45, barva: '#f7f6f3' },
    vypinac: { tex: 'vypinac', cela: true, px: [128, 128], drsnost: 0.45, barva: '#f7f6f3' },
    obraz: { tex: 'obraz', cela: true, px: [512, 512], drsnost: 0.7 },
    obrazovka: { tex: 'obraz', cela: true, px: [512, 512], drsnost: 0.25, tmava: true },
    drevo: { tex: 'lamino', vel: [2.4, 2.4], px: [1024, 1024], drsnost: 0.6, barva: t ? '#a8793f' : '#c8a878' },
    drevoTm: { tex: 'lamino', vel: [2.4, 2.4], px: [1024, 1024], drsnost: 0.6, barva: '#6b4a2e' },
    bila: { tex: 'lamino', vel: [2.4, 2.4], px: [1024, 1024], drsnost: 0.55, barva: '#eceae5', zila: 0.15 },
    spara: { tex: 'hladka', px: [8, 8], drsnost: 0.9, barva: '#3b3a38' },
    cerna: { tex: 'hladka', px: [8, 8], drsnost: 0.4, barva: '#1d1d20' },
    latka: { tex: 'latka', vel: [1.2, 1.2], px: [1024, 1024], drsnost: 0.95, barva: t ? '#4f6d8f' : '#9a9da3', vzor: t },
    latka2: { tex: 'latka', vel: [1.2, 1.2], px: [1024, 1024], drsnost: 0.95, barva: '#efeeea' },
    latka3: { tex: 'latka', vel: [1.2, 1.2], px: [1024, 1024], drsnost: 0.95, barva: t ? '#a4553f' : '#77706a', vzor: t },
    koberec: { tex: 'koberec', cela: true, px: [1024, 1024], drsnost: 0.98, barva: t ? '#8c3b32' : '#b9b3a6', vzor: t },
    knihy: { tex: 'knihy', cela: true, px: [1024, 512], drsnost: 0.8 },
    kvet: { tex: 'listi', vel: [0.8, 0.8], px: [512, 512], drsnost: 0.9, barva: '#3f6b3a' },
    kvetinac: { tex: 'hladka', px: [8, 8], drsnost: 0.8, barva: '#a55f3f' },
    svitidlo: { tex: 'hladka', px: [8, 8], sviti: obt === 'sero' ? 0.6 : 0.9, barva: '#fff6df' },
    venku: { tex: 'venku', cela: true, px: [2048, 1024], sviti: obt === 'sero' ? 0.03 : 1.6, obzor: 0.86, meritko: 0.45 },
    // venkovni materialy (fasada domu)
    fasada: t ? { tex: 'cihly', vel: [6, 3], px: [2048, 1024], drsnost: 0.9, barva: '#a8563c' } : { tex: 'omitka', vel: [6, 3], px: [2048, 1024], drsnost: 0.95, barva: '#f0eee6', sila: 1.6 },
    sokl: { tex: 'omitka', vel: [6, 3], px: [1024, 512], drsnost: 0.9, barva: '#8b8a86', sila: t ? 9 : 4 },
    strecha: { tex: 'tasky', vel: [6, 6], px: [2048, 2048], drsnost: 0.8, barva: '#8a3f31' },
    podhled: { tex: 'lamino', vel: [2.4, 2.4], px: [512, 512], drsnost: 0.7, barva: '#d9d2c4' },
    sklo: { tex: 'sklo', cela: true, px: [512, 512], drsnost: 0.15, barva: '#2c3a47' },
    okap: { tex: 'hladka', px: [8, 8], drsnost: 0.5, kov: 0.5, barva: '#54575c' },
    trava: { tex: 'trava', vel: [12, 12], px: [2048, 2048], drsnost: 1, barva: '#55793c' },
    chodnik: { tex: 'dlazba', vel: [6, 6], px: [2048, 2048], drsnost: 0.85, barva: '#aaa59b', dlazdice: 0.2, kostky: true },
    schod: { tex: 'omitka', vel: [3, 3], px: [512, 512], drsnost: 0.85, barva: '#b8b5ae', sila: 6 },
    vchod: { tex: 'dvere', cela: true, px: [512, 1024], drsnost: 0.45, barva: '#3d5a48', sklenene: true },
    kmen: { tex: 'lamino', vel: [1, 1], px: [512, 512], drsnost: 0.95, barva: '#5a4632', otoc: true },
    nebe: { tex: 'venku', cela: true, px: [2048, 1024], sviti: obt === 'sero' ? 0.08 : 1.3, jenNebe: true, obzor: 0.76, meritko: 0.5 },
    soused: { tex: 'omitka', vel: [6, 3], px: [1024, 512], drsnost: 0.95, barva: '#d9c9a3', sila: 5 },
  };
}

// ---------- skutecne body k mereni ----------
function bodyMistnosti(m, mi) {
  const B = [], n = m.body.length;
  m.body.forEach((P, i) => { B.push({ druh: 'roh', mistnost: mi, i, X: [P[0], P[1], 0] }, { druh: 'strop', mistnost: mi, i, X: [P[0], P[1], m.vyska] }); });
  for (const st of m.steny) { // paty sten a hrany u stropu po zhruba 0,4 m, ne bliz nez 0,3 m k rohu, ne ve dverich
    const k = Math.max(1, Math.round((st.L - 0.6) / 0.4)), dv = (m.otvory || []).filter(o => o.stena === st.i && o.typ !== 'okno');
    for (let j = 0; j <= k; j++) {
      const s = 0.3 + (st.L - 0.6) * j / k, X = [st.osa === 0 ? st.p(s) : st.q, st.osa === 0 ? st.q : st.p(s)];
      if (!dv.some(o => s > o.s - 0.1 && s < o.s + o.sirka + 0.1)) B.push({ druh: 'pata', mistnost: mi, stena: st.i, s, X: [...X, 0] });
      B.push({ druh: 'koruna', mistnost: mi, stena: st.i, s, X: [...X, m.vyska] });
    }
  }
  (m.otvory || []).forEach((o, oi) => o.rohy.forEach((X, r) => B.push({ druh: 'otvor', mistnost: mi, otvor: oi, r, X })));
  return B;
}
const ven = m => ({ nazev: m.nazev, body: m.body, vyska: m.vyska, otvory: (m.otvory || []).map(o => ({ typ: o.typ, stena: o.stena, s: o.s, sirka: o.sirka, z: o.z, vyska: o.vyska, rohy: o.rohy })) });
function hotovo(S, s) {
  s.kvadry = S.kvadry; s.hranoly = S.hranoly; s.materialy = S.mat;
  s.body = [...(s.mistnostiPlne || []).flatMap(bodyMistnosti), ...(s.bodyNavic || []), ...S.detaily].map((b, id) => ({ id, ...b }));
  s.mistnosti = (s.mistnostiPlne || []).map(ven); delete s.mistnostiPlne; delete s.bodyNavic;
  return s;
}
// Svetlo v mistnosti: rozptylene (okoli) + kazde okno jako zdroj venku pred sklem (sviti dovnitr jen otvorem, stena s oknem
// zustava tmavsi, nabytek vrha mekke stiny) + slabe svetlo odrazene od stropu uprostred, aby mel jas sten plynuly prechod.
// Verze s texturami ma navic slunce oknem (ostrejsi svetla skvrna na podlaze). Za sera sviti stropni svitidla dolu a z oken jde zbytek svetla.
const denni = (obt, okna, lampy) => {
  const s = obt === 'sero';
  return [{ typ: 'okoli', nebe: '#ffffff', zem: '#cdb89a', sila: s ? 0.1 : 0.75 },
    ...okna.map(o => ({ typ: 'kuzel', X: o.X, cil: o.cil, uhel: 72, okraj: 0.35, sila: (o.sila ?? 40) * (s ? 0.025 : 1), barva: s ? '#9db4e0' : '#fffaf0', stin: true, mekkost: 9 })),
    ...lampy.map(X => s ? { typ: 'kuzel', X, cil: [X[0], X[1], 0], uhel: 76, okraj: 0.25, sila: 1.9, barva: '#ffd9a8', stin: true, mekkost: 5 } : { typ: 'bod', X: [X[0], X[1], X[2] - 0.35], sila: 1.3, barva: '#fff3e0' }),
    ...(obt === 'textury' ? okna.filter(o => o.slunce).map(o => ({ typ: 'kuzel', X: o.slunce, cil: o.slunceCil, uhel: 20, okraj: 0.3, sila: 260, barva: '#fff1d6', stin: true, mekkost: 2.5 })) : [])];
};

// ---------- A: zarizeny pokoj 4,20 × 3,60 × 2,60 m, dvere 800/1970, okno 1500/1500 s parapetem 900 ----------
function scenaA(obt) {
  const S = new Stavitel(obt, 11); S.mat = materialy(obt);
  const m = S.pokoj({ nazev: 'Pokoj', body: [[0, 0], [4.2, 0], [4.2, 3.6], [0, 3.6]], vyska: 2.6, otvory: [
    { typ: 'okno', stena: 0, s: 1.35, sirka: 1.5, z: 0.9, vyska: 1.5 },
    { typ: 'dvere', stena: 2, s: 2.95, sirka: 0.8, z: 0, vyska: 1.97, kridlo: 'zavrene', klika: 'P' }] }, { tlSteny: { 1: 0.15, 2: 0.15, 3: 0.15 } });
  const [jih, vychod, sever, zapad] = m.steny;
  // postel v jihovychodnim rohu (schova roh podlahy), nocni stolek, skrin v severovychodnim rohu (schova druhy roh)
  S.k(3.27, 0.03, 0, 4.17, 0.08, 0.95, 'drevo'); S.k(3.27, 0.08, 0, 4.17, 2.05, 0.3, 'drevo'); S.k(3.29, 0.08, 0.3, 4.15, 2.03, 0.5, 'latka2');
  S.k(3.29, 0.6, 0.5, 4.15, 2.03, 0.57, 'latka'); S.k(3.42, 0.12, 0.5, 4.02, 0.52, 0.62, 'latka2');
  S.k(3.75, 2.1, 0, 4.17, 2.5, 0.5, 'drevo'); S.k(3.9, 2.22, 0.5, 4.04, 2.36, 0.78, 'svitidlo', { stin: false });
  S.k(3.0, 2.98, 0, 4.18, 3.58, 2.0, 'bila'); S.k(3.588, 2.976, 0.04, 3.592, 2.98, 1.97, 'spara'); S.k(3.0, 2.976, 0.08, 4.18, 2.98, 0.085, 'spara');
  S.k(3.535, 2.95, 0.95, 3.555, 2.98, 1.12, 'kov'); S.k(3.625, 2.95, 0.95, 3.645, 2.98, 1.12, 'kov');
  // psaci stul u zapadni steny, monitor, zidle, police s knihami
  S.k(0.02, 1.25, 0.72, 0.62, 2.45, 0.75, 'drevo'); S.k(0.02, 1.25, 0, 0.62, 1.27, 0.72, 'drevo'); S.k(0.02, 2.43, 0, 0.62, 2.45, 0.72, 'drevo'); S.k(0.02, 1.27, 0.3, 0.04, 2.43, 0.72, 'drevo');
  S.k(0.1, 1.62, 0.84, 0.13, 2.14, 1.16, S.jedinecny('obrazovka')); S.k(0.08, 1.84, 0.75, 0.2, 1.92, 0.84, 'cerna'); S.k(0.3, 1.38, 0.75, 0.52, 1.56, 0.8, S.jedinecny('obraz', { vzdy: 1 }));
  S.k(0.52, 1.62, 0.42, 0.95, 2.05, 0.47, 'latka3'); S.k(0.92, 1.62, 0.47, 0.96, 2.05, 0.9, 'latka3');
  for (const [x, y] of [[0.53, 1.63], [0.92, 1.63], [0.53, 2.01], [0.92, 2.01]]) S.k(x, y, 0, x + 0.03, y + 0.03, 0.42, 'cerna');
  S.k(0.0, 1.3, 1.5, 0.24, 2.4, 1.78, 'knihy'); S.k(0.0, 1.28, 1.47, 0.26, 2.42, 1.5, 'drevo');
  S.k(1.25, 1.0, 0, 2.95, 2.5, 0.008, 'koberec', { pruhledny: true, uv: [0, 0] });
  S.k(2.0, 1.7, 2.5, 2.2, 1.9, 2.6, 'svitidlo', { stin: false });
  // zasuvky, vypinac, obrazy (jen ve verzi s texturami)
  S.zasuvka(jih, 0.5); S.zasuvka(zapad, 0.6, 0.3, 'zasuvka', true); S.zasuvka(zapad, 3.1); S.zasuvka(sever, 2.3, 0.3, 'zasuvka', true); S.zasuvka(vychod, 2.74); S.zasuvka(sever, 1.42, 1.1, 'vypinac');
  S.obraz(zapad, 2.65, 3.3, 1.15, 2.0); S.obraz(sever, 1.7, 2.8, 1.1, 1.9); S.obraz(vychod, 0.45, 1.75, 1.2, 1.95); S.obraz(jih, 0.35, 0.95, 1.25, 1.85); S.obraz(jih, 3.2, 3.85, 1.2, 1.9); S.obraz(zapad, 0.25, 0.95, 1.3, 2.05);
  for (const X of [[3.0, 2.98, 2.0], [3.27, 2.05, 0.3], [0.62, 1.25, 0.75], [0.62, 2.45, 0.75], [3.75, 2.1, 0.5], [1.25, 1.0, 0.008], [2.95, 2.5, 0.008]]) S.detail('nabytek', X);
  // vyhled z okna: daleka kulisa
  S.k(-45, -16.2, -3, 50, -16, 32, 'venku', { stin: false, uv: [0, 0] }); S.k(-45, -16, -0.6, 50, -0.31, -0.3, 'trava', { stin: false, uv: [0, 0] });
  return hotovo(S, { nazev: 'A', popis: 'zařízený pokoj 4,20 × 3,60 m, výška 2,60 m', mistnostiPlne: [m],
    svetla: denni(obt, [{ X: [2.1, -1.2, 2.5], cil: [2.1, 2.6, 0.6], slunce: [3.4, -3.2, 4.2], slunceCil: [1.6, 1.5, 0] }], [[2.1, 1.8, 2.42]]), pozadi: '#6f9fd8',
    drahy: { stred: [2.0, 1.8], polomer: [0.95, 0.9], polomerDovnitr: [0.8, 1.0], vyska: 1.4 } });
}

// ---------- B: pokoj do L ----------
function scenaB(obt) {
  const S = new Stavitel(obt, 23); S.mat = materialy(obt);
  const m = S.pokoj({ nazev: 'Obývací pokoj', body: [[0, 0], [5.4, 0], [5.4, 2.8], [3.0, 2.8], [3.0, 4.6], [0, 4.6]], vyska: 2.5, otvory: [
    { typ: 'okno', stena: 0, s: 1.3, sirka: 1.8, z: 0.9, vyska: 1.4 },
    { typ: 'okno', stena: 4, s: 1.0, sirka: 0.9, z: 0.95, vyska: 1.35 },
    { typ: 'dvere', stena: 5, s: 2.5, sirka: 0.8, z: 0, vyska: 1.97, kridlo: 'zavrene', klika: 'P' }] }, { tlSteny: { 2: 0.15, 3: 0.15, 5: 0.15 } });
  const [jih, vychod, zalom, zalom2, sever, zapad] = m.steny;
  // pohovka v jihovychodnim rohu, konferencni stolek, skrinka s televizi u zalomene steny, knihovna u vychodni steny
  S.k(3.45, 0.05, 0, 5.35, 0.95, 0.42, 'latka'); S.k(3.45, 0.05, 0.42, 5.35, 0.3, 0.82, 'latka'); S.k(3.45, 0.05, 0.42, 3.63, 0.95, 0.6, 'latka'); S.k(5.17, 0.05, 0.42, 5.35, 0.95, 0.6, 'latka');
  S.k(3.8, 0.33, 0.42, 4.25, 0.72, 0.52, 'latka3'); S.k(4.5, 0.33, 0.42, 4.95, 0.72, 0.52, 'latka2');
  S.k(3.95, 1.4, 0.38, 4.85, 1.9, 0.42, 'drevoTm'); for (const [x, y] of [[3.97, 1.42], [4.79, 1.42], [3.97, 1.84], [4.79, 1.84]]) S.k(x, y, 0, x + 0.04, y + 0.04, 0.38, 'drevoTm');
  S.k(4.2, 1.55, 0.42, 4.45, 1.75, 0.45, S.jedinecny('obraz', { vzdy: 1 }));
  S.k(3.5, 2.36, 0, 5.0, 2.78, 0.5, 'drevo'); S.k(3.75, 2.62, 0.52, 4.75, 2.66, 1.12, S.jedinecny('obrazovka')); S.k(4.15, 2.55, 0.5, 4.35, 2.72, 0.52, 'cerna');
  S.k(5.04, 1.25, 0, 5.38, 2.3, 1.9, 'drevo'); S.k(5.03, 1.28, 0.1, 5.04, 2.27, 1.86, 'knihy');
  S.k(3.6, 1.05, 0, 5.2, 2.25, 0.008, 'koberec', { pruhledny: true, uv: [0, 0] });
  // jidelni stul se zidlemi v severni casti, komoda u zapadni steny, kvetina v rohu
  S.k(0.35, 3.15, 0.72, 1.25, 4.25, 0.75, 'drevo'); for (const [x, y] of [[0.38, 3.18], [1.17, 3.18], [0.38, 4.17], [1.17, 4.17]]) S.k(x, y, 0, x + 0.05, y + 0.05, 0.72, 'drevo');
  for (const y of [3.3, 3.85]) { S.k(1.2, y, 0.43, 1.6, y + 0.4, 0.47, 'latka3'); S.k(1.57, y, 0.47, 1.6, y + 0.4, 0.92, 'drevoTm'); for (const [dx, dy] of [[0, 0], [0.37, 0], [0, 0.37], [0.37, 0.37]]) S.k(1.2 + dx, y + dy, 0, 1.23 + dx, y + dy + 0.03, 0.43, 'drevoTm'); }
  S.k(0.02, 0.15, 0, 0.47, 1.15, 0.85, 'bila'); S.k(0.47, 0.15, 0.28, 0.474, 1.15, 0.285, 'spara'); S.k(0.47, 0.15, 0.56, 0.474, 1.15, 0.565, 'spara'); S.k(0.47, 0.648, 0.02, 0.474, 0.652, 0.85, 'spara');
  S.k(0.12, 0.35, 0.85, 0.3, 0.53, 1.1, 'kvetinac'); S.k(0.03, 0.25, 1.1, 0.4, 0.63, 1.5, 'kvet');
  S.k(2.55, 4.15, 0, 2.93, 4.53, 0.4, 'kvetinac'); S.k(2.4, 4.0, 0.4, 2.98, 4.58, 1.5, 'kvet');
  S.k(1.4, 1.3, 2.4, 1.6, 1.6, 2.5, 'svitidlo', { stin: false }); S.k(1.35, 3.6, 2.4, 1.65, 3.9, 2.5, 'svitidlo', { stin: false });
  S.zasuvka(jih, 0.6, 0.3, 'zasuvka', true); S.zasuvka(jih, 3.3); S.zasuvka(vychod, 1.0); S.zasuvka(zalom, 3.25); S.zasuvka(zalom2, 3.6); S.zasuvka(sever, 2.3); S.zasuvka(zapad, 2.9); S.zasuvka(zapad, 2.3, 1.1, 'vypinac'); S.zasuvka(zapad, 4.3, 0.3, 'zasuvka', true);
  S.obraz(jih, 3.7, 5.1, 1.15, 1.95); S.obraz(vychod, 0.25, 1.1, 1.1, 1.9); S.obraz(zalom, 3.4, 5.1, 1.3, 2.1); S.obraz(zalom2, 3.0, 4.3, 1.0, 2.0); S.obraz(sever, 2.05, 2.85, 1.1, 2.0); S.obraz(zapad, 3.2, 4.3, 1.2, 2.0); S.obraz(zapad, 0.75, 1.15, 1.25, 1.95); S.obraz(jih, 0.3, 1.1, 1.2, 1.9);
  for (const X of [[3.45, 0.95, 0.42], [3.95, 1.4, 0.42], [4.85, 1.9, 0.42], [3.5, 2.36, 0.5], [0.47, 0.15, 0.85], [0.47, 1.15, 0.85], [1.25, 3.15, 0.75], [1.25, 4.25, 0.75], [5.04, 1.25, 1.9]]) S.detail('nabytek', X);
  S.k(-45, -16.2, -3, 50, -16, 32, 'venku', { stin: false, uv: [0, 0] }); S.k(-45, 20.8, -3, 50, 21, 32, S.jedinecny('venku'), { stin: false, uv: [0, 0] });
  S.k(-45, -16, -0.6, 50, -0.31, -0.3, 'trava', { stin: false, uv: [0, 0] }); S.k(-45, 4.91, -0.6, 50, 20.8, -0.3, 'trava', { stin: false, uv: [0.3, 0.2] });
  return hotovo(S, { nazev: 'B', popis: 'obývací pokoj do L 5,40 × 4,60 m, výška 2,50 m', mistnostiPlne: [m],
    svetla: denni(obt, [{ X: [2.2, -1.2, 2.4], cil: [2.2, 2.6, 0.6], sila: 45, slunce: [3.6, -3.4, 4.3], slunceCil: [1.7, 1.6, 0] }, { X: [1.55, 5.8, 2.4], cil: [1.55, 2.2, 0.6], sila: 25 }], [[1.5, 1.45, 2.32], [1.5, 3.75, 2.32]]), pozadi: '#6f9fd8',
    drahy: { vyska: 1.4, obrys: [[0.95, 1.2], [2.2, 0.95], [3.15, 1.1], [3.4, 1.75], [2.75, 2.2], [2.3, 2.9], [2.3, 3.55], [1.95, 3.8], [1.75, 3.2], [1.35, 2.5], [0.9, 2.0]], stred: [1.9, 1.7] } });
}

// ---------- C: dva pokoje spojene dvermi ----------
function scenaC(obt) {
  const S = new Stavitel(obt, 37); S.mat = materialy(obt);
  const dv = { typ: 'dvere', stena: 1, s: 1.9, sirka: 0.8, z: 0, vyska: 1.97, kridlo: 'otevrene', klika: 'L', uhel: 97 };
  const m1 = S.pokoj({ nazev: 'Ložnice', body: [[0, 0], [3.6, 0], [3.6, 3.2], [0, 3.2]], vyska: 2.6, otvory: [{ typ: 'okno', stena: 0, s: 1.1, sirka: 1.2, z: 0.9, vyska: 1.5 }, dv] }, { tlSteny: { 1: 0.15, 2: 0.15 }, podlaha: false, strop: false });
  // druha mistnost sdili pricku s prvni: jeji zapadni stena se nestavi znovu, dvere uz stoji
  const m2 = S.pokoj({ nazev: 'Pracovna', body: [[3.75, 0], [6.95, 0], [6.95, 3.2], [3.75, 3.2]], vyska: 2.6, matPodlaha: 'dlazba', otvory: [
    { typ: 'okno', stena: 1, s: 0.85, sirka: 1.5, z: 0.9, vyska: 1.5 }, { typ: 'dvere', stena: 3, s: 0.5, sirka: 0.8, z: 0, vyska: 1.97, jinde: true }] }, { tlSteny: { 2: 0.15, 3: 0.15 }, vynech: [3], podlaha: false, strop: false });
  { const o = m2.otvory[1], st = m2.steny[3]; o.rohy = [[o.od, 0], [o.po, 0], [o.po, 1.97], [o.od, 1.97]].map(([p, z]) => S.bodNaZdi(st, p, z)); }
  S.k(-0.6, -0.6, -0.25, 3.675, 3.8, 0, 'podlaha', { uv: [0.13, 0.07] }); S.k(3.675, -0.6, -0.25, 7.55, 3.8, 0, 'dlazba', { uv: [0.21, 0.4] }); S.k(-0.6, -0.6, 2.6, 7.55, 3.8, 2.85, 'strop');
  const [j1, v1, s1, z1] = m1.steny, [j2, v2, s2, z2] = m2.steny;
  // loznice: postel v severozapadnim rohu, skrin v jihovychodnim rohu, komoda
  S.k(0.03, 2.25, 0, 0.08, 3.17, 0.9, 'drevo'); S.k(0.08, 2.25, 0, 2.05, 3.17, 0.28, 'drevo'); S.k(0.08, 2.27, 0.28, 2.03, 3.15, 0.48, 'latka2'); S.k(0.55, 2.27, 0.48, 2.03, 3.15, 0.55, 'latka'); S.k(0.12, 2.4, 0.48, 0.5, 3.05, 0.6, 'latka2');
  S.k(2.5, 0.02, 0, 3.58, 0.62, 2.05, 'bila'); S.k(3.038, 0.62, 0.04, 3.042, 0.624, 2.02, 'spara'); S.k(2.99, 0.62, 0.95, 3.01, 0.65, 1.12, 'kov'); S.k(3.07, 0.62, 0.95, 3.09, 0.65, 1.12, 'kov');
  S.k(0.02, 0.15, 0, 0.45, 1.05, 0.8, 'drevo'); S.k(0.45, 0.15, 0.26, 0.454, 1.05, 0.265, 'spara'); S.k(0.45, 0.15, 0.53, 0.454, 1.05, 0.535, 'spara'); S.k(0.12, 0.4, 0.8, 0.3, 0.6, 1.1, 'svitidlo', { stin: false });
  S.k(2.2, 1.2, 0, 3.4, 2.1, 0.008, 'koberec', { pruhledny: true, uv: [0, 0] });
  S.k(1.7, 1.5, 2.5, 1.9, 1.7, 2.6, 'svitidlo', { stin: false });
  S.zasuvka(j1, 0.7); S.zasuvka(z1, 0.35, 0.3, 'zasuvka', true); S.zasuvka(s1, 1.1); S.zasuvka(v1, 1.2); S.zasuvka(v1, 1.75, 1.1, 'vypinac');
  S.obraz(j1, 0.2, 0.9, 1.2, 1.95); S.obraz(z1, 2.2, 3.0, 1.15, 1.95); S.obraz(s1, 0.4, 1.7, 1.2, 2.0); S.obraz(s1, 2.2, 3.3, 1.1, 1.9); S.obraz(v1, 0.75, 1.6, 1.2, 2.0); S.obraz(z1, 0.3, 1.0, 1.3, 2.0);
  // pracovna: stul u severni steny, zidle, knihovna u jizni steny, kvetina v rohu
  S.k(4.6, 2.55, 0.72, 6.2, 3.17, 0.75, 'drevo'); S.k(4.6, 2.55, 0, 4.63, 3.17, 0.72, 'drevo'); S.k(6.17, 2.55, 0, 6.2, 3.17, 0.72, 'drevo'); S.k(4.63, 3.14, 0.25, 6.17, 3.17, 0.72, 'drevo');
  S.k(5.05, 3.0, 0.84, 5.75, 3.03, 1.24, S.jedinecny('obrazovka')); S.k(5.36, 2.95, 0.75, 5.44, 3.08, 0.84, 'cerna'); S.k(4.75, 2.65, 0.75, 4.98, 2.95, 0.79, S.jedinecny('obraz', { vzdy: 1 }));
  S.k(5.15, 2.25, 0.42, 5.6, 2.7, 0.47, 'latka3'); S.k(5.15, 2.22, 0.47, 5.6, 2.26, 0.9, 'latka3'); for (const [x, y] of [[5.16, 2.26], [5.56, 2.26], [5.16, 2.66], [5.56, 2.66]]) S.k(x, y, 0, x + 0.03, y + 0.03, 0.42, 'cerna');
  S.k(4.35, 0.02, 0, 5.45, 0.36, 2.0, 'drevoTm'); S.k(4.39, 0.36, 0.1, 5.41, 0.37, 1.95, 'knihy');
  S.k(6.55, 2.75, 0, 6.9, 3.1, 0.35, 'kvetinac'); S.k(6.4, 2.6, 0.35, 6.93, 3.17, 1.4, 'kvet');
  S.k(5.25, 1.5, 2.5, 5.45, 1.7, 2.6, 'svitidlo', { stin: false });
  S.zasuvka(j2, 5.9, 0.3, 'zasuvka', true); S.zasuvka(v2, 0.45); S.zasuvka(v2, 2.75); S.zasuvka(s2, 6.5); S.zasuvka(s2, 4.2); S.zasuvka(z2, 1.75, 1.1, 'vypinac'); S.zasuvka(z2, 0.9);
  S.obraz(j2, 5.7, 6.6, 1.2, 2.0); S.obraz(v2, 0.15, 0.7, 1.2, 1.9); S.obraz(s2, 3.95, 4.5, 1.2, 2.0); S.obraz(s2, 6.3, 6.85, 1.3, 2.0); S.obraz(z2, 0.5, 1.6, 1.15, 2.0); S.obraz(v2, 2.5, 3.05, 1.2, 1.9);
  for (const X of [[2.05, 2.25, 0.28], [2.5, 0.62, 2.05], [0.45, 1.05, 0.8], [4.6, 2.55, 0.75], [6.2, 2.55, 0.75], [5.45, 0.36, 2.0], [4.35, 0.36, 2.0]]) S.detail('nabytek', X);
  S.k(-45, -16.2, -3, 50, -16, 32, 'venku', { stin: false, uv: [0, 0] }); S.k(22.8, -45, -3, 23, 50, 32, S.jedinecny('venku'), { stin: false, uv: [0, 0] });
  S.k(-45, -16, -0.6, 50, -0.31, -0.3, 'trava', { stin: false, uv: [0, 0] }); S.k(7.26, -0.31, -0.6, 22.8, 50, -0.3, 'trava', { stin: false, uv: [0.3, 0.2] });
  return hotovo(S, { nazev: 'C', popis: 'dva pokoje 3,60 × 3,20 a 3,20 × 3,20 m spojené dveřmi, výška 2,60 m', mistnostiPlne: [m1, m2],
    svetla: denni(obt, [{ X: [1.7, -1.2, 2.5], cil: [1.7, 2.4, 0.6], slunce: [3.0, -3.2, 4.2], slunceCil: [1.3, 1.4, 0] }, { X: [8.15, 1.6, 2.5], cil: [4.6, 1.6, 0.6] }], [[1.8, 1.6, 2.42], [5.35, 1.6, 2.42]]), pozadi: '#6f9fd8',
    drahy: { vyska: 1.4, stredy: [[1.8, 1.25], [5.3, 1.3]], polomer: 0.75, dvere: [3.675, 2.3] } });
}

// ---------- D: pruceli maleho domu zvenku ----------
function scenaD(obt) {
  const S = new Stavitel(obt, 53); S.mat = materialy(obt);
  const W = 9, Hr = 2.9, tl = 0.4;
  const otvory = [{ typ: 'okno', s: 0.9, sirka: 1.5, z: 1.2, vyska: 1.5 }, { typ: 'dvere', s: 3.9, sirka: 1.0, z: 0.3, vyska: 2.1 }, { typ: 'okno', s: 5.6, sirka: 0.6, z: 1.8, vyska: 0.9 }, { typ: 'okno', s: 6.7, sirka: 1.5, z: 1.2, vyska: 1.5 }];
  // celni stena s otvory, sokl, telo domu, strecha se stity, okap a svody
  S.zed(0, 0, W, 0, tl, 0.45, Hr, 'fasada', otvory.map(o => ({ od: o.s, po: o.s + o.sirka, z0: o.z, z1: o.z + o.vyska })));
  S.zed(0, 0, W, 0, tl, 0, 0.45, 'sokl', otvory.filter(o => o.z < 0.45).map(o => ({ od: o.s, po: o.s + o.sirka, z0: o.z, z1: 1 })));
  S.k(0, tl, 0, W, 7, Hr, 'fasada');
  for (const o of otvory) {
    const a = o.s, b = o.s + o.sirka, z0 = o.z, z1 = o.z + o.vyska;
    if (o.typ === 'okno') {
      S.k(a, 0.12, z0, b, 0.2, z1, 'sklo', { uv: [0, 0], stin: false });
      for (const [p, q, c, d] of [[a, a + 0.07, z0, z1], [b - 0.07, b, z0, z1], [a, b, z0, z0 + 0.07], [a, b, z1 - 0.07, z1]]) S.k(p, 0.1, c, q, 0.2, d, 'ram');
      if (o.sirka > 1) S.k((a + b) / 2 - 0.04, 0.1, z0, (a + b) / 2 + 0.04, 0.2, z1, 'ram');
      S.k(a - 0.04, -0.04, z0 - 0.03, b + 0.04, 0.12, z0, 'okap');
    } else {
      S.k(a, 0.1, z0, b, 0.16, z1, 'vchod', { uv: [0, 0] }); S.k(b - 0.14, 0.06, z0 + 1.0, b - 0.1, 0.1, z0 + 1.2, 'kov');
      S.k(a - 0.25, -0.35, 0, b + 0.25, 0, 0.3, 'schod'); S.k(a - 0.45, -0.7, 0, b + 0.45, -0.35, 0.15, 'schod');
      S.k(a + 0.3, -0.03, z1 + 0.15, b - 0.3, 0.0, z1 + 0.33, 'svitidlo', { stin: false });
    }
    o.rohy = [[a, z0], [b, z0], [b, z1], [a, z1]].map(([p, z]) => [p, 0, z]);
  }
  S.hranoly.push({ osa: 'x', od: -0.45, po: W + 0.45, profil: [[-0.55, Hr], [7.55, Hr], [3.5, Hr + 4.05 * Math.tan(34 * Math.PI / 180)]], mat: ['podhled', 'strecha', 'strecha'], celo: 'fasada' });
  S.k(-0.45, -0.57, Hr - 0.05, W + 0.45, -0.54, Hr + 0.09, 'podhled'); S.k(-0.45, -0.68, Hr - 0.03, W + 0.45, -0.57, Hr + 0.05, 'okap');
  for (const x of [0.12, W - 0.2]) { S.k(x, -0.09, 0.3, x + 0.08, -0.01, Hr - 0.25, 'okap'); S.k(x, -0.62, Hr - 0.25, x + 0.08, -0.01, Hr - 0.17, 'okap'); }
  S.k(5.15, -0.015, 1.65, 5.37, 0, 1.8, S.jedinecny('obraz', { vzdy: 1, cislo: true })); // cislo popisne
  // teren: travnik, okapovy chodnik, chodnik ke dverim a chodnik, po kterem se jde; strom, plot souseda, sousedni dum, obloha
  S.k(-40, -40, -0.6, 50, 40, -0.03, 'trava', { uv: [0, 0] });
  S.k(-0.6, -0.6, -0.5, W + 0.6, 0.2, 0, 'chodnik', { uv: [0.3, 0.1] }); S.k(3.7, -6.2, -0.5, 5.1, -0.6, 0, 'chodnik', { uv: [0.7, 0.2] }); S.k(-12, -8.2, -0.5, 22, -6.2, 0, 'chodnik', { uv: [0.1, 0.6] });
  S.k(-2.3, -1.9, 0, -2.0, -1.6, 2.2, 'kmen'); S.k(-3.3, -2.9, 2.0, -1.0, -0.6, 4.3, 'kvet'); S.k(-2.9, -2.4, 4.2, -1.5, -1.1, 5.1, 'kvet');
  S.k(11.2, -3.2, 0, 11.9, -2.5, 0.9, 'kvet'); S.k(10.6, -5.9, 0, 21, -5.8, 1.1, 'drevoTm'); S.k(-12, -5.9, 0, -4.5, -5.8, 1.1, 'drevoTm');
  S.k(15, 3, 0, 24, 11, 3.2, 'soused'); S.hranoly.push({ osa: 'x', od: 14.6, po: 24.4, profil: [[2.6, 3.2], [11.4, 3.2], [7, 6.3]], mat: ['podhled', 'strecha', 'strecha'], celo: 'soused' });
  S.k(-22, 9, 0, -13, 16, 3.0, 'soused'); S.hranoly.push({ osa: 'x', od: -22.4, po: -12.6, profil: [[8.6, 3.0], [16.4, 3.0], [12.5, 5.8]], mat: ['podhled', 'strecha', 'strecha'], celo: 'soused' });
  S.k(-150, 90, -20, 160, 90.2, 70, 'nebe', { stin: false, uv: [0, 0] });
  const body = [{ druh: 'roh', i: 0, X: [0, 0, 0] }, { druh: 'roh', i: 1, X: [W, 0, 0] }, { druh: 'rimsa', i: 0, X: [0, 0, Hr] }, { druh: 'rimsa', i: 1, X: [W, 0, Hr] },
    ...[1.5, 3, 5.4, 7.5].map(x => ({ druh: 'pata', s: x, X: [x, 0, 0] })), ...[1.5, 3, 4.5, 6, 7.5].map(x => ({ druh: 'koruna', s: x, X: [x, 0, Hr] })),
    ...otvory.flatMap((o, oi) => o.rohy.map((X, r) => ({ druh: 'otvor', otvor: oi, r, X })))];
  return hotovo(S, { nazev: 'D', popis: 'průčelí domu 9,00 m, římsa 2,90 m nad terénem', bodyNavic: body,
    fasada: { a: [0, 0, 0], b: [W, 0, 0], delka: W, vyska: Hr, otvory: otvory.map(o => ({ typ: o.typ, s: o.s, sirka: o.sirka, z: o.z, vyska: o.vyska, rohy: o.rohy })) },
    svetla: [{ typ: 'okoli', nebe: '#dfeaff', zem: '#8a8f7a', sila: obt === 'sero' ? 0.12 : 1.2 }, { typ: 'slunce', smer: [0.45, 0.55, -0.72], sila: obt === 'sero' ? 0.02 : 2.2, barva: '#fff4e0', stin: true, oblast: [[-14, -10, -1], [24, 12, 8]] }],
    pozadi: '#6f9fd8', drahy: { vyska: 1.5, podel: { y: -7.2, od: -1.6, po: 10.6 } } });
}

export function scena(nazev, obt = 'hole') {
  const f = { A: scenaA, B: scenaB, C: scenaC, D: scenaD }[nazev];
  if (!f || !OBTIZNOSTI.includes(obt)) throw new Error(`Neznámá scéna nebo obtížnost: ${nazev} ${obt}`);
  return { obtiznost: obt, ...f(obt) };
}

// ---------- zakryty ----------
// Je bod X z mista C zakryty nejakym kvadrem? Prekazky bliz nez `tol` k bodu se nepocitaji (lista pred rohem, zarubne).
export function zakryto(kvadry, C, X, tol = 0.035) {
  const d = [X[0] - C[0], X[1] - C[1], X[2] - C[2]], L = Math.hypot(d[0], d[1], d[2]), tMax = 1 - tol / L;
  for (const q of kvadry) {
    if (q.pruhledny) continue;
    let o = C, s = d;
    if (q.uhel) { // paprsek do souradnic otoceneho kvadru
      const cx = (q.a[0] + q.b[0]) / 2, cy = (q.a[1] + q.b[1]) / 2, c = Math.cos(-q.uhel), si = Math.sin(-q.uhel), rot = (x, y) => [c * x - si * y, si * x + c * y];
      const p = rot(C[0] - cx, C[1] - cy), r = rot(d[0], d[1]); o = [p[0] + cx, p[1] + cy, C[2]]; s = [r[0], r[1], d[2]];
    }
    let t0 = 0, t1 = tMax, ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      if (Math.abs(s[k]) < 1e-12) { if (o[k] < q.a[k] || o[k] > q.b[k]) ok = false; continue; }
      let a = (q.a[k] - o[k]) / s[k], b = (q.b[k] - o[k]) / s[k]; if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) ok = false;
    }
    if (ok) return true;
  }
  return false;
}
// Prvni plocha, na kterou dopadne paprsek z C smerem d (jednotkovy): vzdalenost, nebo Infinity
export function dopad(kvadry, C, d) {
  let nej = Infinity;
  for (const q of kvadry) {
    if (q.pruhledny) continue;
    let o = C, s = d;
    if (q.uhel) {
      const cx = (q.a[0] + q.b[0]) / 2, cy = (q.a[1] + q.b[1]) / 2, c = Math.cos(-q.uhel), si = Math.sin(-q.uhel), rot = (x, y) => [c * x - si * y, si * x + c * y];
      const p = rot(C[0] - cx, C[1] - cy), r = rot(d[0], d[1]); o = [p[0] + cx, p[1] + cy, C[2]]; s = [r[0], r[1], d[2]];
    }
    let t0 = 1e-6, t1 = nej, ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      if (Math.abs(s[k]) < 1e-12) { if (o[k] < q.a[k] || o[k] > q.b[k]) ok = false; continue; }
      let a = (q.a[k] - o[k]) / s[k], b = (q.b[k] - o[k]) / s[k]; if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) ok = false;
    }
    if (ok) nej = t0;
  }
  return nej;
}
