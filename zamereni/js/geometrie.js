// Geometrie domu: zdivo po podlažích, otvory, stropy, schodiště, střecha; 3D tělesa, síť, řezy a plochy fasád.
// Jednotky metry, Z nahoru. Mnohoúhelníky jsou ve formátu knihovny polygon-clipping: MultiPolygon = [Polygon], Polygon = [obrys, ...díry], obrys = uzavřený seznam bodů [x, y].
import pc from '../knihovny/polygon-clipping.mjs';
import earcut from '../knihovny/earcut.mjs';
import { lice, tloustka, plocha, obvod, teziste, odsad, hlavniSmer, otoc, ramec, uvnitr, vzdUsecka, najdiPodlazi, zakladniPodlazi, horniPodlazi, mistnostiPodlazi, schodistePodlazi, schodyGeometrie, VYCHOZI } from './model.js';

const Z = v => Math.round(v * 1e5) / 1e5; // síť 0,01 mm, ať se shodné hrany opravdu shodují
export const zavri = r => { const q = r.map(([x, y]) => [Z(x), Z(y)]); q.push(q[0].slice()); return q; };
export const otevri = r => r.slice(0, -1);
const bezp = f => { try { return f(); } catch { return null; } };
// sjednocení seznamu polygonů (Polygon[]) → MultiPolygon
export function sjednot(polys) {
  polys = polys.filter(q => q && q.length); if (!polys.length) return [];
  let u = bezp(() => pc.union(polys[0], ...polys.slice(1)));
  if (!u) { u = []; for (const q of polys) u = bezp(() => pc.union(u, q)) || [...u, q]; }
  return u;
}
// A (MultiPolygon) minus všechny B (pole Polygonů nebo MultiPolygonů)
export const odecti = (A, B) => { B = B.filter(q => q && q.length); return !B.length || !A.length ? A : bezp(() => pc.difference(A, ...B)) ?? B.reduce((a, b) => bezp(() => pc.difference(a, b)) ?? a, A); };
export const prunik = (A, B) => !A.length || !B.length ? [] : bezp(() => pc.intersection(A, B)) || [];
export const plochaMP = mp => mp.reduce((s, poly) => s + poly.reduce((q, r, k) => q + (k ? -1 : 1) * Math.abs(plocha(otevri(r))), 0), 0);
export const vMP = (b, mp) => mp.some(poly => uvnitr(b, poly[0]) && !poly.slice(1).some(d => uvnitr(b, d)));
const rov = (r, b) => r[0] + r[1] * b[0] + r[2] * b[1];           // výška roviny [c, gx, gy] nad bodem
const naHranici = (b, kruhy, tol = 2e-4) => kruhy.some(r => r.some((q, i) => i + 1 < r.length && vzdUsecka(b, q, r[i + 1]).d < tol));
const kruhyMP = mp => mp.flatMap(poly => poly);
function hloubka(b, mp) { let d = 1e9; for (const poly of mp) for (const r of poly) for (let i = 0; i + 1 < r.length; i++) d = Math.min(d, vzdUsecka(b, r[i], r[i + 1]).d); return d; }
// bod nejdál od okrajů (pro popis místnosti)
export function stredPopisu(mp) {
  const R = ramec(mp.flatMap(poly => poly[0])); let nej = null;
  for (let i = 1; i < 30; i++) for (let j = 1; j < 30; j++) { const b = [R.x0 + R.w * i / 30, R.y0 + R.h * j / 30]; if (!vMP(b, mp)) continue; const d = hloubka(b, mp); if (!nej || d > nej.d) nej = { d, b }; }
  return nej ? nej.b : mp[0]?.[0]?.[0]?.slice() || [0, 0];
}
// ořízne konvexní obrys polorovinou, kde rovina leží aspoň ve výšce zc
function orizni(B, r, zc) {
  const out = [], f = b => rov(r, b) - zc;
  for (let i = 0; i < B.length; i++) { const a = B[i], b = B[(i + 1) % B.length], fa = f(a), fb = f(b); if (fa >= 0) out.push(a); if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  return out;
}
// vynechá body ležící na přímce mezi sousedy (uzavřený obrys → uzavřený obrys)
function narovnej(ring) {
  let r = otevri(ring), zmena = true;
  while (zmena && r.length > 3) { zmena = false; for (let i = 0; i < r.length; i++) { const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length]; if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-7 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) >= 0) { r.splice(i, 1); zmena = true; break; } } }
  return zavri(r);
}
// vzdálenost, kde paprsek z bodu o směrem d opustí hmotu (nejbližší hrana)
function vystup(hm, o, d, max) {
  let nej = Infinity;
  for (const poly of hm) for (const ring of poly) for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i], b = ring[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], det = d[0] * -ey + d[1] * ex;
    if (Math.abs(det) < 1e-12) continue;
    const wx = a[0] - o[0], wy = a[1] - o[1], t = (wx * -ey + wy * ex) / det, s = (d[0] * wy - d[1] * wx) / det;
    if (t > 1e-4 && s >= -1e-9 && s <= 1 + 1e-9 && t < nej) nej = t;
  }
  return nej <= max ? nej : null;
}

/* Půdorys jednoho podlaží (pod = podlaží nebo jeho id).
   Vrací {
     podlazi,
     obrys      – zastavěná plocha podlaží (vnější obrys zdiva bez děr), MultiPolygon
     plna       – zdivo bez otvorů; hmota – zdivo po odečtení všech otvorů; hmotaRez – zdivo v rovině vodorovného řezu (jen otvory, které řez protíná)
     otvory     – [{ mistnost, otvor, stena, a, b (líc v místnosti), a2, b2 (protější líc), e (směr stěny), n (směr ven z místnosti), t (tloušťka stěny v místě otvoru),
                     obrys (čtyřúhelník výřezu), vRezu (protíná ho vodorovný řez), ven (vede ven z domu), soused (místnost za otvorem nebo null) }]
     mistnosti  – [{ mistnost, obrys, plocha (bez otvoru schodiště), obvod, stred (místo pro popis), podlaha (MultiPolygon podlahy) }]
     schody     – [{ schodiste, g (viz schodyGeometrie), dolni (true = tady schodiště začíná, false = sem ústí zdola) }]
     diry       – otvory ve stropě pod tímto podlažím (kudy sem ústí schodiště), MultiPolygon
   } */
export function pudorys(p, pod, { vyskaRezu = 1.0 } = {}) {
  pod = (typeof pod === 'string' ? najdiPodlazi(p, pod) : pod) || zakladniPodlazi(p);
  const M = mistnostiPodlazi(p, pod.id).filter(m => m.body.length >= 3), vnitrky = M.map(m => [zavri(m.body)]);
  const cela = pod.obrys?.length >= 3 ? sjednot([[zavri(pod.obrys)]]) : sjednot(M.map(m => [zavri(lice(m, p).vnejsi)]));
  const plna = odecti(cela, vnitrky), obrys = sjednot([...cela, ...vnitrky]).map(poly => [narovnej(poly[0])]), otvory = [];
  for (const m of M) {
    const B = m.body, n = B.length;
    for (const o of m.otvory || []) {
      const i = o.stena; if (!(i >= 0 && i < n)) continue;
      const A = B[i], C = B[(i + 1) % n], L = Math.hypot(C[0] - A[0], C[1] - A[1]); if (L < 1e-6) continue;
      const e = [(C[0] - A[0]) / L, (C[1] - A[1]) / L], nn = [e[1], -e[0]];
      const a = [A[0] + e[0] * o.s, A[1] + e[1] * o.s], b = [a[0] + e[0] * o.sirka, a[1] + e[1] * o.sirka];
      const st = [(a[0] + b[0]) / 2 + nn[0] * 0.002, (a[1] + b[1]) / 2 + nn[1] * 0.002];
      const t = (vystup(plna, st, nn, 1.5) ?? tloustka(m, i, p) - 0.002) + 0.002;
      const a2 = [a[0] + nn[0] * t, a[1] + nn[1] * t], b2 = [b[0] + nn[0] * t, b[1] + nn[1] * t], k = 0.003;
      const q = [[a[0] - nn[0] * k, a[1] - nn[1] * k], [b[0] - nn[0] * k, b[1] - nn[1] * k], [b2[0] + nn[0] * k, b2[1] + nn[1] * k], [a2[0] + nn[0] * k, a2[1] + nn[1] * k]];
      const za = [(a2[0] + b2[0]) / 2 + nn[0] * 0.02, (a2[1] + b2[1]) / 2 + nn[1] * 0.02], soused = M.find(r => r !== m && uvnitr(za, r.body)) || null;
      otvory.push({ mistnost: m, otvor: o, stena: i, a, b, a2, b2, e, n: nn, t, obrys: q, soused, ven: !soused && !vMP(za, plna),
        vRezu: o.typ === 'okno' ? o.z < vyskaRezu && o.z + o.vyska > vyskaRezu : o.z < vyskaRezu });
    }
  }
  const i = p.podlazi.indexOf(pod), pod0 = p.podlazi[i - 1];
  const schody = [...schodistePodlazi(p, pod.id).map(s => ({ schodiste: s, g: schodyGeometrie(s), dolni: true })), ...(pod0 ? schodistePodlazi(p, pod0.id).map(s => ({ schodiste: s, g: schodyGeometrie(s), dolni: false })) : [])];
  const diry = sjednot(schody.filter(s => !s.dolni).map(s => [zavri(s.g.obrys)])), vseSchody = sjednot(schody.map(s => [zavri(s.g.obrys)]));
  const mistnosti = M.map(m => {
    const cely = [[zavri(m.body)]], podlaha = diry.length ? odecti(cely, [diry]) : cely, volne = vseSchody.length ? odecti(cely, [vseSchody]) : cely;
    return { mistnost: m, obrys: m.body, plocha: plochaMP(podlaha), obvod: obvod(m.body), stred: volne !== cely && plochaMP(volne) > 0.2 ? stredPopisu(volne) : teziste(m.body), podlaha };
  });
  const dira = q => [zavri(q.obrys)];
  return { podlazi: pod, obrys, plna, hmota: odecti(plna, otvory.map(dira)), hmotaRez: odecti(plna, otvory.filter(q => q.vRezu).map(dira)), otvory, mistnosti, schody, diry };
}

/* Střecha nad nejvyšším podlažím. Počítá se v osách hlavního směru domu nad jeho opsaným obdélníkem a ořízne se obrysem domu zvětšeným o přesah.
   Vrací null (bez střechy) nebo {
     typ, podlazi (na kterém leží), podkrovi (true = poslední podlaží je pod šikminou), zPata (výška spodního líce střechy na vnějším líci zdi),
     regiony – [{ obrys (konvexní mnohoúhelník v půdorysu), rovina [c, gx, gy] spodního líce: z = c + gx·x + gy·y }]; spodní líc = nejnižší z rovin
     tv (svislá tloušťka), plan (půdorys střechy vč. přesahu, MultiPolygon), hreben ({a, b, z} nebo null), zMax, uhel (natočení os), vyska(x, y) → výška spodního líce,
     telesa – hranoly střechy ('strecha') a nadezdívky/štítů ('stit')
   } */
export function strecha(p, pud) {
  const s = p.strecha; if (!s || !s.typ || s.typ === 'zadna') return null;
  const top = horniPodlazi(p); if (!top) return null;
  pud ||= pudorys(p, top); if (!pud.obrys.length) return null;
  const kruhy = pud.obrys.map(poly => { const r = otevri(poly[0]); return plocha(r) < 0 ? r.reverse() : r; });
  let u = hlavniSmer(kruhy.reduce((a, b) => plocha(b) > plocha(a) ? b : a));
  const opsany = () => ramec(kruhy.flatMap(k => otoc(k, -u)));
  let R = opsany(); if ((R.w >= R.h) !== (s.hreben !== 'napric')) { u += Math.PI / 2; R = opsany(); }   // hřeben vždy podél místní osy x
  const plocha0 = s.typ === 'plocha', sk = plocha0 ? 0 : Math.max(1, Math.min(70, s.sklon ?? 35)) * Math.PI / 180, tg = Math.tan(sk), pr = Math.max(0, s.presah ?? 0.5), tv = (s.tl ?? 0.3) / Math.cos(sk);
  const podkrovi = !!s.podkrovi, zPata = podkrovi ? top.z + (s.nadezdivka || 0) : top.z + top.kv + (s.nadezdivka || 0);
  const { x0, y0, x1, y1 } = R, ym = (y0 + y1) / 2, E = pr + 2, h = Math.min(R.w, R.h) / 2, c = Math.cos(u), si = Math.sin(u);
  const J = [zPata - tg * y0, 0, tg], S = [zPata + tg * y1, 0, -tg], Zp = [zPata - tg * x0, tg, 0], V = [zPata + tg * x1, -tg, 0];   // roviny stoupající od jihu, severu, západu, východu (v místních osách)
  let mist, hreben = null, zMax;
  if (s.typ === 'sedlova') { mist = [[[[x0 - E, y0 - E], [x1 + E, y0 - E], [x1 + E, ym], [x0 - E, ym]], J], [[[x0 - E, ym], [x1 + E, ym], [x1 + E, y1 + E], [x0 - E, y1 + E]], S]]; hreben = [[x0 - pr, ym], [x1 + pr, ym], zPata + tg * R.h / 2]; zMax = hreben[2] + tv; }
  else if (s.typ === 'valbova') {
    mist = [[[[x0 - E, y0 - E], [x1 + E, y0 - E], [x1 - h, y0 + h], [x0 + h, y0 + h]], J], [[[x1 + E, y1 + E], [x0 - E, y1 + E], [x0 + h, y1 - h], [x1 - h, y1 - h]], S],
      [[[x0 - E, y1 + E], [x0 - E, y0 - E], [x0 + h, y0 + h], [x0 + h, y1 - h]], Zp], [[[x1 + E, y0 - E], [x1 + E, y1 + E], [x1 - h, y1 - h], [x1 - h, y0 + h]], V]];
    hreben = R.w >= R.h ? [[x0 + h, ym], [x1 - h, ym], zPata + tg * h] : [[(x0 + x1) / 2, y0 + h], [(x0 + x1) / 2, y1 - h], zPata + tg * h]; zMax = hreben[2] + tv;
  } else if (s.typ === 'pultova') { mist = [[[[x0 - E, y0 - E], [x1 + E, y0 - E], [x1 + E, y1 + E], [x0 - E, y1 + E]], s.obracene ? S : J]]; zMax = zPata + tg * (R.h + pr) + tv; }
  else { mist = [[[[x0 - E, y0 - E], [x1 + E, y0 - E], [x1 + E, y1 + E], [x0 - E, y1 + E]], [zPata, 0, 0]]]; zMax = zPata + tv; }
  const G = b => [c * b[0] - si * b[1], si * b[0] + c * b[1]];
  const regiony = mist.map(([B, [c0, lx, ly]]) => { const obrys = B.filter((b, i) => i === 0 || Math.hypot(b[0] - B[i - 1][0], b[1] - B[i - 1][1]) > 1e-9).map(G); return { obrys, poly: [zavri(obrys)], rovina: [c0, lx * c - ly * si, lx * si + ly * c] }; });
  const plan = sjednot(kruhy.map(k => [zavri(pr > 0 ? odsad(k, pr) : k)])), hraPlan = kruhyMP(plan), telesa = [];
  for (const r of regiony) {
    const cast = prunik(plan, r.poly); if (!cast.length) continue;
    telesa.push({ druh: 'strecha', podlazi: null, polygony: cast, rovina0: r.rovina, rovina1: [r.rovina[0] + tv, r.rovina[1], r.rovina[2]], zdroj: plan, hranice: hraPlan });
  }
  if (!podkrovi && (!plocha0 || s.nadezdivka > 0)) {   // pás zdiva mezi korunou stěn a střechou (štíty, nadezdívka)
    const t = p.nast.tlObvod, pas = odecti(pud.obrys, kruhy.map(k => [zavri(odsad(k, -t))]).filter(q => Math.abs(plocha(otevri(q[0]))) > 0.01)), z0 = top.z + top.kv;
    for (const r of regiony) { const cast = prunik(pas, r.poly); if (cast.length) telesa.push({ druh: 'stit', podlazi: null, polygony: cast, z0, rovina1: r.rovina, zdroj: pas, hranice: pud.obrys.map(poly => poly[0]) }); }
  }
  const vyska = (x, y) => Math.min(...regiony.map(r => rov(r.rovina, [x, y])));
  return { typ: s.typ, podlazi: top, podkrovi, zPata, regiony, tv, tg, presah: pr, plan, hreben: hreben && { a: G(hreben[0]), b: G(hreben[1]), z: hreben[2] }, zMax, uhel: u, vyska, telesa };
}

/* Celý dům najednou: { projekt, podlazi: [{ pod, pud }], strecha, telesa, rozsah: {x0, y0, x1, y1, z0, z1} }
   telesa – hranoly { druh, podlazi (id nebo null), polygony (MultiPolygon), z0, z1, mistnost?, otvor?, schodiste? };
            šikmá tělesa mají místo z0/z1 roviny rovina0/rovina1 = [c, gx, gy] (z = c + gx·x + gy·y) a zdroj (nerozdělený obrys, podle něj se poznají vnější hrany).
   druhy: 'deska' (základová/podlahová deska), 'stena', 'parapet', 'nadprazi', 'strop', 'podlaha' (tenká vrstva pro barvu podlahy místnosti), 'schody', 'strecha', 'stit' */
export function dum(p) {
  const pods = p.podlazi, podlazi = pods.map(pod => ({ pod, pud: pudorys(p, pod) })), puds = new Map(podlazi.map(q => [q.pod.id, q.pud]));
  const st = strecha(p, horniPodlazi(p) && puds.get(horniPodlazi(p).id)), T = [];
  podlazi.forEach(({ pod, pud }, i) => {
    if (!pud.obrys.length) return;
    const z = pod.z, zt = z + pod.kv, id = pod.id, podkrovi = !!(st && st.podkrovi && st.podlazi === pod), pod0 = i > 0 ? podlazi[i - 1].pud.obrys : [];
    if (!pod0.length) T.push({ druh: 'deska', podlazi: id, polygony: pud.obrys, z0: z - 0.3, z1: z });
    else { const pres = odecti(pud.obrys, [pod0]); if (plochaMP(pres) > 0.01) T.push({ druh: 'deska', podlazi: id, polygony: pres, z0: z - p.nast.tlStrop, z1: z }); }
    if (!podkrovi) { if (pud.hmota.length) T.push({ druh: 'stena', podlazi: id, polygony: pud.hmota, z0: z, z1: zt }); }
    else for (const r of st.regiony) { const cast = prunik(pud.hmota, r.poly); if (cast.length) T.push({ druh: 'stena', podlazi: id, polygony: cast, z0: z, rovina1: r.rovina, zdroj: pud.hmota, hranice: kruhyMP(pud.hmota) }); }
    for (const q of pud.otvory) {
      const cast = prunik(pud.plna, [zavri(q.obrys)]); if (!cast.length) continue;
      const o = q.otvor, zs = z + Math.max(0, o.z), zh = z + o.z + o.vyska, spol = { podlazi: id, mistnost: q.mistnost, otvor: o };
      if (o.z > 1e-4) T.push({ druh: 'parapet', polygony: cast, z0: z, z1: zs, ...spol });
      if (!podkrovi) { if (zh < zt - 1e-4) T.push({ druh: 'nadprazi', polygony: cast, z0: zh, z1: zt, ...spol }); }
      else for (const r of st.regiony) { const c2 = prunik(cast, r.poly); if (c2.length && rov(r.rovina, stredPopisu(c2)) > zh + 0.01) T.push({ druh: 'nadprazi', polygony: c2, z0: zh, rovina1: r.rovina, zdroj: cast, hranice: kruhyMP(cast), ...spol }); }
    }
    const diryNad = sjednot(pud.schody.filter(s => s.dolni).map(s => [zavri(s.g.obrys)]));
    for (const m of pud.mistnosti) {
      const mm = m.mistnost, h = mm.vyska || VYCHOZI.vyska, cely = [[zavri(m.obrys)]], strop = diryNad.length ? odecti(cely, [diryNad]) : cely;
      if (m.podlaha.length) T.push({ druh: 'podlaha', podlazi: id, polygony: m.podlaha, z0: z, z1: z + 0.01, mistnost: mm });
      if (!strop.length) continue;
      if (!podkrovi) { if (zt - (z + h) > 1e-3) T.push({ druh: 'strop', podlazi: id, polygony: strop, z0: z + h, z1: zt, mistnost: mm }); }
      else for (const r of st.regiony) { const nad = orizni(r.obrys, r.rovina, z + h); if (nad.length < 3) continue; const c2 = prunik(strop, [zavri(nad)]); if (plochaMP(c2) > 1e-3) T.push({ druh: 'strop', podlazi: id, polygony: c2, z0: z + h, z1: z + h + 0.05, mistnost: mm }); }
    }
    for (const s of pud.schody) if (s.dolni) { const hv = pod.kv / s.g.n; for (const k of s.g.stupne) T.push({ druh: 'schody', podlazi: id, polygony: [[zavri(k.obrys)]], z0: z + Math.max(0, (k.i - 1.6) * hv), z1: z + k.i * hv, schodiste: s.schodiste }); }
  });
  if (st) T.push(...st.telesa);
  const R = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, z0: Math.min(p.teren ?? 0, ...pods.map(q => q.z)) - 0.3, z1: st ? st.zMax : Math.max(...pods.map(q => q.z + q.kv)) };
  for (const t of T) for (const poly of t.polygony) for (const b of poly[0]) { R.x0 = Math.min(R.x0, b[0]); R.x1 = Math.max(R.x1, b[0]); R.y0 = Math.min(R.y0, b[1]); R.y1 = Math.max(R.y1, b[1]); }
  if (R.x0 > R.x1) Object.assign(R, { x0: 0, y0: 0, x1: 1, y1: 1 });
  return { projekt: p, podlazi, strecha: st, telesa: T, rozsah: R };
}
const jeDum = d => d && Array.isArray(d.telesa) ? d : dum(d);
const zDole = (t, b) => t.rovina0 ? rov(t.rovina0, b) : t.z0, zHore = (t, b) => t.rovina1 ? rov(t.rovina1, b) : t.z1;

/* Trojúhelníková síť: [{ druh, podlazi, pozice: Float32Array (xyz po trojúhelnících), normaly: Float32Array }] – jedna skupina na druh a podlaží.
   d = výsledek dum(p) nebo přímo projekt. */
export function sit(d) {
  d = jeDum(d); const S = new Map();
  for (const t of d.telesa) {
    const klic = t.druh + '|' + (t.podlazi || ''); let s = S.get(klic); if (!s) S.set(klic, s = { druh: t.druh, podlazi: t.podlazi || null, pozice: [], normaly: [] });
    const troj = (a, b, c, n) => {
      if (!n) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n); if (l < 1e-12) return; n = n.map(q => q / l); }
      s.pozice.push(...a, ...b, ...c); s.normaly.push(...n, ...n, ...n);
    };
    const hore = b => [b[0], b[1], zHore(t, b)], dole = b => [b[0], b[1], zDole(t, b)], sikme = !!(t.rovina0 || t.rovina1);
    for (const poly of t.polygony) {
      const ploche = [], diry = [], krouzky = poly.map(otevri);
      krouzky.forEach((r, k) => { if (k) diry.push(ploche.length / 2); for (const q of r) ploche.push(q[0], q[1]); });
      const tri = earcut(ploche, diry), B = k => [ploche[2 * k], ploche[2 * k + 1]];
      for (let k = 0; k < tri.length; k += 3) {
        let a = B(tri[k]), b = B(tri[k + 1]), c = B(tri[k + 2]);
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
        troj(hore(a), hore(b), hore(c), sikme ? null : [0, 0, 1]); troj(dole(a), dole(c), dole(b), sikme ? null : [0, 0, -1]);
      }
      krouzky.forEach((r, k) => {
        const ven = (plocha(r) > 0 ? 1 : -1) * (k ? -1 : 1);
        for (let i = 0; i < r.length; i++) {
          let a = r[i], b = r[(i + 1) % r.length]; if (ven < 0) [a, b] = [b, a];
          const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-9) continue;
          if (t.hranice && !naHranici([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], t.hranice)) continue;   // vnitřní hrana mezi díly šikmého tělesa
          const n = [dy / l, -dx / l, 0], a0 = dole(a), b0 = dole(b), a1 = hore(a), b1 = hore(b);
          if (b1[2] - b0[2] > 1e-6) troj(a0, b0, b1, n); if (a1[2] - a0[2] > 1e-6) troj(a0, b1, a1, n);
        }
      });
    }
  }
  return [...S.values()].map(s => ({ druh: s.druh, podlazi: s.podlazi, pozice: new Float32Array(s.pozice), normaly: new Float32Array(s.normaly) }));
}

/* Svislý řez domem rovinou A–B, díváme se doleva od směru A→B (osa t roste doprava).
   Vrací {
     delka, rozsah: { z0, z1 },
     rezane   – [{ druh, podlazi, od, do, obrys: [[t, z], …] (čtyřúhelník řezané části), mistnost?, otvor?, schodiste? }] – druhy jako u těles
     mistnosti – [{ podlazi, mistnost, od, do, z0 (podlaha), obrys: [[t, z], …] (světlý prostor; v podkroví ho shora omezuje šikmina) }]
     zaRezem  – [{ druh: 'otvor' | 'schody', od, do, z0, z1, hloubka (vzdálenost za rovinou řezu), otvor?, mistnost?, podlazi }] – co je vidět za řezem
     teren    – výška terénu
   } */
export function rez(d, A, B) {
  d = jeDum(d); const p = d.projekt, L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1e-9, dir = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v = [-dir[1], dir[0]];
  const bod = t => [A[0] + dir[0] * t, A[1] + dir[1] * t], tBodu = b => (b[0] - A[0]) * dir[0] + (b[1] - A[1]) * dir[1], zaRov = b => (b[0] - A[0]) * v[0] + (b[1] - A[1]) * v[1];
  const useky = rings => {   // průsečíky přímky s obrysy → vnitřní intervaly (sudá–lichá)
    const t = [];
    for (const ring of rings) for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i], b = ring[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], det = dir[0] * -ey + dir[1] * ex; if (Math.abs(det) < 1e-12) continue;
      const wx = a[0] - A[0], wy = a[1] - A[1], tt = (wx * -ey + wy * ex) / det, s = (dir[0] * wy - dir[1] * wx) / det;
      if (s >= 0 && s < 1) t.push(tt);
    }
    t.sort((x, y) => x - y); const iv = [];
    for (let i = 0; i + 1 < t.length; i += 2) { const a = Math.max(0, t[i]), b = Math.min(L, t[i + 1]); if (b - a > 1e-4) iv.push([a, b]); }
    return iv;
  };
  const rezane = [], mistnosti = [], zaRezem = [], st = d.strecha;
  for (const t of d.telesa) for (const poly of t.polygony) for (const [a, b] of useky(poly)) {
    const pa = bod(a), pb = bod(b), obrys = [[a, zDole(t, pa)], [b, zDole(t, pb)], [b, zHore(t, pb)], [a, zHore(t, pa)]];
    if (obrys[3][1] - obrys[0][1] < 1e-4 && obrys[2][1] - obrys[1][1] < 1e-4) continue;
    rezane.push({ druh: t.druh, podlazi: t.podlazi, od: a, do: b, obrys, mistnost: t.mistnost, otvor: t.otvor, schodiste: t.schodiste });
  }
  for (const { pod, pud } of d.podlazi) {
    const podkrovi = !!(st && st.podkrovi && st.podlazi === pod);
    for (const m of pud.mistnosti) {
      const mm = m.mistnost, iv = useky([zavri(m.obrys)]), zs = pod.z + (mm.vyska || VYCHOZI.vyska); if (!iv.length) continue;
      for (const [a, b] of iv) {
        let horni = [[b, zs], [a, zs]];
        if (podkrovi) {   // strop sleduje šikminu: zlomy tam, kde se střídají roviny střechy nebo kde šikmina protne rovný strop
          const f = [[zs, 0], ...st.regiony.map(r => { const z0 = rov(r.rovina, bod(0)), z1 = rov(r.rovina, bod(1)); return [z0, z1 - z0]; })], zl = new Set([a, b]);
          for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) { const dk = f[i][1] - f[j][1]; if (Math.abs(dk) > 1e-12) { const t = (f[j][0] - f[i][0]) / dk; if (t > a + 1e-6 && t < b - 1e-6) zl.add(t); } }
          horni = [...zl].sort((x, y) => y - x).map(t => [t, Math.max(pod.z, Math.min(...f.map(q => q[0] + q[1] * t)))]);
        }
        mistnosti.push({ podlazi: pod.id, mistnost: mm, od: a, do: b, z0: pod.z, obrys: [[a, pod.z], [b, pod.z], ...horni] });
      }
      const B2 = mm.body, n = B2.length;
      for (const q of pud.otvory) if (q.mistnost === mm && q.n[0] * v[0] + q.n[1] * v[1] > 0.2) {
        const h = zaRov([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]); if (h < 0.01) continue;
        const t0 = Math.min(tBodu(q.a), tBodu(q.b)), t1 = Math.max(tBodu(q.a), tBodu(q.b));
        for (const [a, b] of iv) { const od = Math.max(a, t0), kam = Math.min(b, t1); if (kam - od > 0.02) zaRezem.push({ druh: 'otvor', podlazi: pod.id, mistnost: mm, otvor: q.otvor, od, do: kam, z0: pod.z + q.otvor.z, z1: pod.z + q.otvor.z + q.otvor.vyska, hloubka: h }); }
      }
      void B2; void n;
    }
    for (const s of pud.schody) if (s.dolni) { const hv = pod.kv / s.g.n; for (const k of s.g.stupne) { const h = Math.min(...k.obrys.map(zaRov)); if (h < 0.01) continue; const tt = k.obrys.map(tBodu), od = Math.max(0, Math.min(...tt)), kam = Math.min(L, Math.max(...tt)); if (kam - od > 0.01) zaRezem.push({ druh: 'schody', podlazi: pod.id, schodiste: s.schodiste, od, do: kam, z0: pod.z + Math.max(0, (k.i - 1.6) * hv), z1: pod.z + k.i * hv, hloubka: h }); } }
  }
  rezane.sort((x, y) => x.od - y.od);
  return { delka: L, rozsah: { z0: d.rozsah.z0, z1: d.rozsah.z1 }, rezane, mistnosti, zaRezem, teren: p.teren ?? null };
}

/* Plochy pro pohledy (fasády): rovinné mnohoúhelníky ve 3D.
   [{ druh: 'stena' | 'okno' | 'dvere' | 'pruchod' | 'strecha' | 'stit', body: [[x, y, z], …], n: [nx, ny, nz] (ven z domu), podlazi?, otvor?, mistnost? }]
   Pohled z některé strany: vezmi plochy s n·směr pohledu < 0, promítni je a kresli odzadu dopředu (bližší zakrývají vzdálenější). */
export function fasady(d) {
  d = jeDum(d); const p = d.projekt, F = [], st = d.strecha;
  d.podlazi.forEach(({ pod, pud }, i) => {
    const podkrovi = !!(st && st.podkrovi && st.podlazi === pod), z0 = i === 0 ? Math.min(pod.z, p.teren ?? pod.z) : pod.z, z1 = pod.z + pod.kv;
    for (const poly of pud.obrys) {
      const r = otevri(poly[0]), ccw = plocha(r) > 0;
      for (let k = 0; k < r.length; k++) {
        let a = r[k], b = r[(k + 1) % r.length]; if (!ccw) [a, b] = [b, a];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue;
        const n = [dy / l, -dx / l, 0], na = t => [a[0] + dx * t, a[1] + dy * t];
        let horni = [[1, z1], [0, z1]];
        if (podkrovi) {
          const f = st.regiony.map(q => { const u0 = rov(q.rovina, a), u1 = rov(q.rovina, b); return [u0, u1 - u0]; }), zl = new Set([0, 1]);
          for (let x = 0; x < f.length; x++) for (let y = x + 1; y < f.length; y++) { const dk = f[x][1] - f[y][1]; if (Math.abs(dk) > 1e-12) { const t = (f[y][0] - f[x][0]) / dk; if (t > 1e-6 && t < 1 - 1e-6) zl.add(t); } }
          horni = [...zl].sort((x, y) => y - x).map(t => [t, Math.max(z0, Math.min(...f.map(q => q[0] + q[1] * t)))]);
        }
        F.push({ druh: 'stena', podlazi: pod.id, n, body: [[...a, z0], [...b, z0], ...horni.map(([t, z]) => [...na(t), z])] });
      }
    }
    for (const q of pud.otvory) if (q.ven) { const o = q.otvor, za = pod.z + o.z, zb = za + o.vyska; F.push({ druh: o.typ, podlazi: pod.id, otvor: o, mistnost: q.mistnost, n: [q.n[0], q.n[1], 0], body: [[...q.a2, za], [...q.b2, za], [...q.b2, zb], [...q.a2, zb]] }); }
  });
  for (const t of st ? st.telesa : []) for (const poly of t.polygony) {
    const r = otevri(poly[0]), ccw = plocha(r) > 0, k = ccw ? r : r.slice().reverse();
    if (t.druh === 'strecha') {
      const h = k.map(b => [b[0], b[1], zHore(t, b)]), g = t.rovina1, l = Math.hypot(g[1], g[2], 1);
      F.push({ druh: 'strecha', n: [-g[1] / l, -g[2] / l, 1 / l], body: h });
      F.push({ druh: 'strecha', spodni: true, n: [g[1] / l, g[2] / l, -1 / l], body: k.map(b => [b[0], b[1], zDole(t, b)]).reverse() });
    }
    for (let i = 0; i < k.length; i++) {
      const a = k[i], b = k[(i + 1) % k.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      if (!naHranici([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], t.hranice)) continue;
      const body = [[...a, zDole(t, a)], [...b, zDole(t, b)], [...b, zHore(t, b)], [...a, zHore(t, a)]].filter((q, j, P) => j === 0 || Math.hypot(q[0] - P[j - 1][0], q[1] - P[j - 1][1], q[2] - P[j - 1][2]) > 1e-6);
      if (body.length >= 3 && Math.hypot(body[0][0] - body[body.length - 1][0], body[0][1] - body[body.length - 1][1], body[0][2] - body[body.length - 1][2]) < 1e-6) body.pop();
      if (body.length >= 3) F.push({ druh: t.druh, n: [dy / l, -dx / l, 0], body });
    }
  }
  return F;
}

// Binární STL (mm) celého domu
export function stl(d) {
  const casti = sit(d), n = casti.reduce((s, c) => s + c.pozice.length / 9, 0), buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
  dv.setUint32(80, n, true); let o = 84;
  for (const c of casti) for (let i = 0; i < c.pozice.length; i += 9) {
    for (let k = 0; k < 3; k++) dv.setFloat32(o + 4 * k, c.normaly[i + k], true);
    for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + 4 * k, c.pozice[i + k] * 1000, true);
    o += 50;
  }
  return buf;
}
