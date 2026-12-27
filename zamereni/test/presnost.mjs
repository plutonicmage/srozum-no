#!/usr/bin/env node
// Poctivá zkouška přesnosti měření z videa. Syntetická videa se známou geometrií (vyrábí je test/synteticke/generuj.mjs)
// projdou stejným jádrem jako v aplikaci (Sledovac → spocitej → najdiBod) a výsledek se porovná s pravdou.
//
//   node test/presnost.mjs SLOZKA [--pripady A-hole-smycka,…] [--sirka 640] [--krok 3] [--tuk 1] [--ven SOUBOR.json]
//   node test/presnost.mjs SLOZKA --tabulka          jen vypíše tabulku z uložených výsledků
//
// Co se zkouší – jako by měřil uživatel:
//   1. každý třetí snímek videa zmenšený na šířku 640 px → sledování bodů → 3D rekonstrukce; ohnisko se odhaduje samo
//   2. uživatel ťukne na rohy podlahy, paty stěn, strop a rohy otvorů. Místo v obraze se vezme z pravdy (± chyba ťuknutí),
//      3D polohu hledá najdiBod nejvýš ve třech snímcích; když ji nenajde, označí se bod ručně ve 2–3 snímcích (bodZeSnimku)
//   3. podlaha = rovina proložená body u podlahy; stěny = přímky v té rovině; rohy = průsečíky sousedních stěn
//      (volně, nebo s podmínkou pravých úhlů); měřítko z JEDNÉ skutečné délky – nejdelší stěny první místnosti
//   4. chyby ostatních stěn, světlé výšky a rozměrů otvorů v milimetrech: medián, 90 % a nejhorší
// Pravda se nepoužívá k ničemu jinému než k místu ťuknutí, k jedné délce pro měřítko a k vyhodnocení.
import { spawnSync } from 'child_process'; import fs from 'fs'; import path from 'path';
import { Sledovac } from '../js/sledovani.js';
import { spocitej, stred, promitni, paprsek } from '../js/sfm.js';
import { najdiBod, bodZeSnimku } from '../js/fotobod.js';
import { v3, m3, svd3, jacobi, nahoda } from '../js/matika.js';

const OKRAJ = 16; // tak blizko kraje snimku uzivatel bod neoznacuje
const arg = (n, vych) => { const i = process.argv.indexOf('--' + n); return i < 0 ? vych : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const serad = a => [...a].sort((x, y) => x - y), median = a => a.length ? serad(a)[a.length >> 1] : NaN;
export const stat = a => { const s = serad(a.filter(Number.isFinite).map(Math.abs)); return s.length ? { n: s.length, med: s[s.length >> 1], p90: s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)], max: s[s.length - 1] } : { n: 0 }; };
const prumer = P => v3.krat(P.reduce(v3.plus, [0, 0, 0]), 1 / P.length);

// Podobnostni zobrazeni B ≈ s·R·A + t (nejmensi ctverce)
function podobnost(A, B) {
  const ma = prumer(A), mb = prumer(B), H = new Array(9).fill(0); let va = 0;
  A.forEach((a, i) => { const p = v3.minus(a, ma), q = v3.minus(B[i], mb); va += v3.skal(p, p); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) H[r * 3 + c] += q[r] * p[c]; });
  const { U, s: sv, V } = svd3(H), D = m3.det(m3.krat(U, m3.T(V))) < 0 ? -1 : 1, R = m3.krat(m3.krat(U, [1, 0, 0, 0, 1, 0, 0, 0, D]), m3.T(V)), s = (sv[0] + sv[1] + D * sv[2]) / va;
  return { s, R, na: X => v3.plus(v3.krat(m3.v(R, v3.minus(X, ma)), s), mb) };
}
// Rovina body: teziste c, normala n, osy e1, e2 v rovine. Odlehle body (vic nez 3× stredni odchylka) se vynechaji.
function prolozRovinu(P) {
  if (P.length < 3) return null;
  let vyber = P, c, n;
  for (let kolo = 0; kolo < 3; kolo++) {
    c = prumer(vyber); const C = new Float64Array(9);
    for (const X of vyber) { const d = v3.minus(X, c); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] += d[i] * d[j]; }
    const { hodnoty, vektory } = jacobi(C, 3); n = vektory[0];
    if (hodnoty[1] < 1e-4 * hodnoty[2]) return null; // body v primce rovinu neurci
    const o = P.map(X => Math.abs(v3.skal(v3.minus(X, c), n))), mez = 3 * 1.4826 * median(o) + 1e-9, dalsi = P.filter((_, i) => o[i] <= mez);
    if (dalsi.length === vyber.length || dalsi.length < 3) break; vyber = dalsi;
  }
  const e1 = v3.jedn(v3.vekt(n, Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])), e2 = v3.vekt(n, e1);
  return { c, n, e1, e2, pouzito: vyber.length };
}
// Primka ve 2D body (nejmensi ctverce kolmych vzdalenosti): bod c, smer d
function prolozPrimku(p) {
  if (p.length < 2) return null;
  const c = [0, 1].map(i => p.reduce((s, q) => s + q[i], 0) / p.length); let xx = 0, xy = 0, yy = 0;
  for (const q of p) { const a = q[0] - c[0], b = q[1] - c[1]; xx += a * a; xy += a * b; yy += b * b; }
  if (xx + yy < 1e-18) return null;
  const u = 0.5 * Math.atan2(2 * xy, xx - yy); return { c, d: [Math.cos(u), Math.sin(u)] };
}
function prusecik(a, b) {
  const det = a.d[0] * -b.d[1] + b.d[0] * a.d[1]; if (Math.abs(det) < 0.17) return null; // skoro rovnobezne (pod 10°)
  const w = [b.c[0] - a.c[0], b.c[1] - a.c[1]], t = (w[0] * -b.d[1] + b.d[0] * w[1]) / det; return [a.c[0] + t * a.d[0], a.c[1] + t * a.d[1]];
}

function nactiVideo(soubor, K, sirka, krok) {
  const h = 2 * Math.round(sirka * K.h / K.w / 2);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', soubor, '-vf', `select='not(mod(n\\,${krok}))',scale=${sirka}:${h}`, '-vsync', '0', '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 4e9 });
  if (r.status !== 0) throw new Error('Video nejde přečíst: ' + String(r.stderr).slice(0, 300));
  return { w: sirka, h, data: r.stdout, n: Math.floor(r.stdout.length / (sirka * h)) };
}

export function zmer(slozka, nazev, { sirka = 640, krok = 3, tuk = 1 } = {}) {
  const P = JSON.parse(fs.readFileSync(path.join(slozka, nazev + '.json'), 'utf8')), T = [Date.now()], cas = () => { T.push(Date.now()); return (T[T.length - 1] - T[T.length - 2]) / 1000; };
  const V = nactiVideo(path.join(slozka, P.video), P.K, sirka, krok), { w, h } = V, q = w / P.K.w, vys = { nazev, scena: P.scena, obtiznost: P.obtiznost, draha: P.draha, w, h, krok, tuk, snimku: V.n, cas: { cteni: cas() } };
  if (Math.abs(V.n - Math.ceil(P.snimku / krok)) > 1) throw new Error(`${nazev}: z videa přišlo ${V.n} snímků, čekalo se ${Math.ceil(P.snimku / krok)}`);
  // 1. sledovani a rekonstrukce – stejne jako v aplikaci
  const S = new Sledovac(w, h); let minBodu = 1e9;
  for (let i = 0; i < V.n; i++) { const r = S.snimek(Uint8Array.from(V.data.subarray(i * w * h, (i + 1) * w * h))); if (i) minBodu = Math.min(minBodu, r.bodu + r.ztrata); }
  const klicu = S.klice.length, pyr = S.klice.map(k => k.P); Object.assign(vys, { klicu, stop: S.stopy.size, minBodu }); vys.cas.sledovani = cas();
  const it = spocitej({ w, h, stopy: S.stopy, klicu, pyr }); let krokIt; do krokIt = it.next(); while (!krokIt.done);
  const { r, chyba } = krokIt.value; vys.cas.rekonstrukce = cas();
  const fPravda = P.K.f * q; Object.assign(vys, { fPravda, f0: 0.8 * Math.max(w, h) });
  if (chyba) { vys.chyba = chyba; vys.registrovano = r ? r.hotove().length : 0; return vys; }
  const reg = r.hotove(); Object.assign(vys, { registrovano: reg.length, bodu3d: r.pocetBodu(), rmse: r.chyba(), f: r.K.f, k1: r.K.k1 });
  // 2. poloha kamery proti pravde (jen pro posouzeni: draha po zarovnani podobnosti)
  const gtKam = F => ({ R: P.kamery[F].slice(0, 9), t: P.kamery[F].slice(9) }), snimekKlice = k => Math.min(P.snimku - 1, krok * S.klice[k].snimek);
  const A = reg.map(k => stred(r.kam[k])), B = reg.map(k => stred(gtKam(snimekKlice(k)))), zar = podobnost(A, B);
  { let e = 0, mx = 0, len = 0; A.forEach((a, i) => { const d = v3.vzd(zar.na(a), B[i]); e += d * d; mx = Math.max(mx, d); if (i) len += v3.vzd(B[i], B[i - 1]); }); Object.assign(vys, { drahaChyba: 1000 * Math.sqrt(e / A.length), drahaMax: 1000 * mx, drahaDelka: len }); }
  // 3. uzivatel oznacuje body
  const d = { K: r.K, kam: r.kam, pyr, body: r.stopy.filter(s => s.X).map(s => s.X) }, rnd = nahoda(4242), gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.2831853 * rnd());
  const videt = (b, F) => b.videt.some(([a, z]) => F >= a && F <= z);
  const oznac = b => {
    const kand = [];
    for (const k of reg) {
      const F = snimekKlice(k); if (!videt(b, F)) continue;
      const p = promitni(P.K, gtKam(F), b.X); if (!p) continue;
      const u = (p[0] + 0.5) * q - 0.5, v = (p[1] + 0.5) * q - 0.5; if (u < OKRAJ || v < OKRAJ || u > w - 1 - OKRAJ || v > h - 1 - OKRAJ) continue;
      kand.push({ k, u, v, kraj: Math.max(Math.abs(u - w / 2) / (w / 2), Math.abs(v - h / 2) / (h / 2)) });
    }
    if (!kand.length) return { stav: 'nevidet', snimku: 0 };
    // nejdriv snimky, kde je bod nejbliz stredu; dalsi pokus v jinem miste videa
    const poradi = [...kand].sort((a, c) => a.kraj - c.kraj), zkus = [];
    for (const c of poradi) { if (zkus.length < 3 && zkus.every(z => Math.abs(z.k - c.k) >= 2)) zkus.push(c); }
    for (let i = 0; i < zkus.length; i++) {
      const c = zkus[i], m = najdiBod(d, c.k, c.u + tuk * gauss(), c.v + tuk * gauss());
      if (m.X) return { stav: 'auto', X: m.X, sigma: m.sigma, uhel: m.uhel, pokusu: i + 1, snimku: kand.length };
    }
    if (kand.length < 2) return { stav: 'nenalezeno', snimku: 1 };
    // rucne: dva snimky s nejvetsim uhlem mezi paprsky a jeden mezi nimi
    let nej = null; const pap = kand.map(c => paprsek(r.K, r.kam[c.k], c.u, c.v));
    for (let i = 0; i < kand.length; i++) for (let j = i + 1; j < kand.length; j++) { const u = Math.acos(Math.min(1, v3.skal(pap[i], pap[j]))); if (!nej || u > nej.u) nej = { i, j, u }; }
    const vyber = [kand[nej.i], kand[nej.j]], mezi = kand.filter((c, i) => i !== nej.i && i !== nej.j).sort((a, c) => Math.abs(a.k - (vyber[0].k + vyber[1].k) / 2) - Math.abs(c.k - (vyber[0].k + vyber[1].k) / 2))[0]; if (mezi) vyber.push(mezi);
    const m = bodZeSnimku(d, vyber.map(c => [c.k, c.u + 1.5 * tuk * gauss(), c.v + 1.5 * tuk * gauss()]));
    return m.X && nej.u * 57.3 > 1.5 ? { stav: 'rucne', X: m.X, sigma: m.sigma, uhel: m.uhel, snimku: kand.length } : { stav: 'nenalezeno', snimku: kand.length };
  };
  const DRUHY = ['roh', 'pata', 'strop', 'koruna', 'rimsa', 'otvor'], body = P.body.filter(b => DRUHY.includes(b.druh)).map(b => ({ ...b, mer: oznac(b) }));
  vys.cas.body = cas();
  vys.body = {}; for (const b of body) { const s = vys.body[b.druh] ??= { celkem: 0, auto: 0, rucne: 0, nenalezeno: 0, nevidet: 0 }; s.celkem++; s[b.mer.stav]++; }
  // presnost samotnych bodu: podobnost prolozena zmerenymi body (odolne), zbytky v mm
  const zm = body.filter(b => b.mer.X);
  if (zm.length >= 4) {
    let vyber = zm, pod;
    for (let kolo = 0; kolo < 4; kolo++) { pod = podobnost(vyber.map(b => b.mer.X), vyber.map(b => b.X)); const o = zm.map(b => v3.vzd(pod.na(b.mer.X), b.X)), mez = Math.max(3 * median(o), 0.03), dalsi = zm.filter((_, i) => o[i] <= mez); if (dalsi.length === vyber.length || dalsi.length < 4) break; vyber = dalsi; }
    for (const b of zm) b.mer.odchylka = 1000 * v3.vzd(pod.na(b.mer.X), b.X);
    const au = zm.filter(b => b.mer.stav === 'auto'), ru = zm.filter(b => b.mer.stav === 'rucne');
    vys.bodAuto = stat(au.map(b => b.mer.odchylka)); vys.bodRucne = stat(ru.map(b => b.mer.odchylka)); vys.hrube = au.filter(b => b.mer.odchylka > 100).length;
    vys.sigmaPomer = median(au.map(b => b.mer.odchylka / (1000 * pod.s * b.mer.sigma + 1e-9))); vys.meritkoModelu = pod.s;
  }
  // 4. mistnosti
  const mereni = { volne: { steny: [], uhly: [] }, prave: { steny: [] }, vysky: [], otvory: [], parapety: [], nezmereno: { steny: 0, vysky: 0, otvory: 0 } };
  vys.mistnosti = []; let meritko = { volne: null, prave: null };
  const otvor = (o, bo, vyskaNad, s) => { // sirka a vyska otvoru z jeho rohu: 0 vlevo dole, 1 vpravo dole, 2 vpravo nahore, 3 vlevo nahore
    const X = [0, 1, 2, 3].map(i => bo.find(b => b.r === i)?.mer.X), dv = (a, b) => X[a] && X[b] ? v3.vzd(X[a], X[b]) : null, pr = a => { const z = a.filter(x => x != null); return z.length ? z.reduce((p, c) => p + c) / z.length : null; };
    let sirka = pr([dv(0, 1), dv(3, 2)]), vyska = pr([dv(0, 3), dv(1, 2)]);
    const nad = i => X[i] && vyskaNad ? vyskaNad(X[i]) : null, horni = pr([nad(2), nad(3)]), dolni = pr([nad(0), nad(1)]);
    if (vyska == null && horni != null) vyska = o.typ === 'okno' ? (dolni != null ? horni - dolni : null) : horni - o.z / s; // dvere: vyska nad podlahou
    return { typ: o.typ, sirka: sirka != null ? { pravda: o.sirka, mereno: s * sirka, chyba: 1000 * (s * sirka - o.sirka) } : null, vyska: vyska != null ? { pravda: o.vyska, mereno: s * vyska, chyba: 1000 * (s * vyska - o.vyska) } : null,
      parapet: o.typ === 'okno' && dolni != null ? { pravda: o.z, mereno: s * dolni, chyba: 1000 * (s * dolni - o.z) } : null };
  };
  P.mistnosti.forEach((m, mi) => {
    const n = m.body.length, moje = body.filter(b => b.mistnost === mi), M = { nazev: m.nazev }; vys.mistnosti.push(M);
    const podl = moje.filter(b => (b.druh === 'roh' || b.druh === 'pata') && b.mer.X), rov = prolozRovinu(podl.map(b => b.mer.X));
    if (!rov) { M.chyba = 'podlaha'; mereni.nezmereno.steny += n; mereni.nezmereno.vysky++; mereni.nezmereno.otvory += m.otvory.length; return; }
    if (v3.skal(v3.minus(prumer(A), rov.c), rov.n) < 0) rov.n = v3.krat(rov.n, -1); // normala nahoru – ke kamere
    const do2 = X => { const e = v3.minus(X, rov.c); return [v3.skal(e, rov.e1), v3.skal(e, rov.e2)]; }, nad = X => v3.skal(v3.minus(X, rov.c), rov.n);
    const roh = i => moje.find(b => b.druh === 'roh' && b.i === i)?.mer, delka = i => Math.hypot(m.body[(i + 1) % n][0] - m.body[i][0], m.body[(i + 1) % n][1] - m.body[i][1]);
    // body kazde steny: oba rohy (jsou-li zmerene) a nejvys tri paty – krajni a prostredni ze zmerenych
    const stenaBody = Array.from({ length: n }, (_, i) => {
      const paty = moje.filter(b => b.druh === 'pata' && b.stena === i && b.mer.X).sort((a, b) => a.s - b.s), vyb = paty.length <= 3 ? paty : [paty[0], paty[paty.length >> 1], paty[paty.length - 1]];
      return [roh(i)?.X, roh((i + 1) % n)?.X, ...vyb.map(b => b.mer.X)].filter(Boolean).map(do2);
    });
    M.rohy = { auto: 0, rucne: 0, dopocitane: 0, neurcene: 0 }; for (let i = 0; i < n; i++) { const s = roh(i)?.stav; if (s === 'auto' || s === 'rucne') M.rohy[s]++; }
    // a) volne: kazda stena vlastni primka, rohy = pruseciky
    { const primky = stenaBody.map(prolozPrimku), R = Array.from({ length: n }, (_, i) => { const a = primky[(i + n - 1) % n], b = primky[i]; return (a && b && prusecik(a, b)) || (roh(i)?.X ? do2(roh(i).X) : null); });
      M.volne = { rohy: R, steny: R.map((a, i) => { const b = R[(i + 1) % n]; return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : null; }) };
      M.volne.uhly = R.map((b, i) => { const a = R[(i + n - 1) % n], c = R[(i + 1) % n]; if (!a || !b || !c) return null; const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v))))) * 57.29578; });
      R.forEach((x, i) => { if (!roh(i)?.X) M.rohy[x ? 'dopocitane' : 'neurcene']++; }); }
    // b) prave uhly: steny stridave ve dvou kolmych smerech, hleda se jen natoceni a posun kazde steny
    { const cena = t => { const c = Math.cos(t), s = Math.sin(t); let e = 0; const o = stenaBody.map((p, i) => { if (!p.length) return null; const k = p.map(x => i % 2 ? c * x[0] + s * x[1] : -s * x[0] + c * x[1]), m0 = p.length > 2 ? median(k) : k.reduce((a, b) => a + b) / k.length; for (const x of k) e += Math.min((x - m0) ** 2, 1e6); return m0; }); return { e, o, c, s }; };
      let nej = null; for (let t = 0; t < Math.PI / 2; t += Math.PI / 360) { const z = cena(t); if (!nej || z.e < nej.e) nej = { ...z, t }; }
      for (let kr = Math.PI / 720; kr > 1e-6; kr /= 2) for (const t of [nej.t - kr, nej.t + kr]) { const z = cena(t); if (z.e < nej.e) nej = { ...z, t }; }
      // smer sten urci jen stena se dvema a vice body; jinak se uhel neda zjistit
      const urceno = stenaBody.some(p => p.length >= 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 0);
      M.prave = { steny: stenaBody.map((_, i) => { const a = nej.o[(i + n - 1) % n], b = nej.o[(i + 1) % n]; return urceno && a != null && b != null ? Math.abs(b - a) : null; }) }; }
    // meritko: nejdelsi zmerena stena prvni mistnosti (jedna delka pro cele video)
    for (const zp of ['volne', 'prave']) {
      if (mi === 0) { let nej = -1; for (let i = 0; i < n; i++) if (M[zp].steny[i] != null && (nej < 0 || delka(i) > delka(nej))) nej = i; if (nej >= 0) meritko[zp] = { stena: nej, s: delka(nej) / M[zp].steny[nej] }; }
      const s = meritko[zp]?.s; M[zp].mm = M[zp].steny.map((L, i) => L != null && s ? { pravda: delka(i), mereno: s * L, chyba: 1000 * (s * L - delka(i)), ref: mi === 0 && i === meritko[zp].stena } : null);
      for (const x of M[zp].mm) if (x && !x.ref) mereni[zp].steny.push(x.chyba);
      if (zp === 'volne') { for (const x of M.volne.mm) if (!x) mereni.nezmereno.steny++; for (const u of M.volne.uhly) if (u != null) mereni.volne.uhly.push(u - 90 * Math.round(u / 90)); }
    }
    const s = meritko.volne?.s ?? meritko.prave?.s; if (!s) { mereni.nezmereno.vysky++; mereni.nezmereno.otvory += m.otvory.length; return; }
    // svetla vyska: rohy u stropu a z kazde steny prostredni zmereny bod u stropu
    { const st = moje.filter(b => b.druh === 'strop' && b.mer.X), kor = Array.from({ length: n }, (_, i) => { const k = moje.filter(b => b.druh === 'koruna' && b.stena === i && b.mer.X); return k[k.length >> 1]; }).filter(Boolean), vse = [...st, ...kor].map(b => s * nad(b.mer.X));
      if (vse.length) { M.vyska = { pravda: m.vyska, mereno: median(vse), chyba: 1000 * (median(vse) - m.vyska), bodu: vse.length, rozptyl: 1000 * (Math.max(...vse) - Math.min(...vse)) }; mereni.vysky.push(M.vyska.chyba); } else mereni.nezmereno.vysky++; }
    M.otvory = m.otvory.map((o, oi) => otvor(o, moje.filter(b => b.druh === 'otvor' && b.otvor === oi), nad, s));
    for (const o of M.otvory) { if (o.sirka) mereni.otvory.push(o.sirka.chyba); if (o.vyska) mereni.otvory.push(o.vyska.chyba); if (o.parapet) mereni.parapety.push(o.parapet.chyba); if (!o.sirka && !o.vyska) mereni.nezmereno.otvory++; }
  });
  // 5. pruceli: rovina steny, vodorovny smer = pata steny; meritko z delky pruceli (neni-li, ze dvou nejvzdalenejsich bodu paty)
  if (P.fasada) {
    const F = { }, f = P.fasada, pata = body.filter(b => (b.druh === 'roh' || b.druh === 'pata') && b.mer.X), a = pata.find(b => b.druh === 'roh' && b.i === 0), bb = pata.find(b => b.druh === 'roh' && b.i === 1);
    vys.fasada = F; M_rohy: { F.rohy = { auto: 0, rucne: 0, dopocitane: 0, neurcene: 0 }; for (const b of body.filter(b => b.druh === 'roh')) F.rohy[b.mer.X ? b.mer.stav : 'neurcene']++; }
    let kraj = a && bb ? [a, bb] : null; if (!kraj && pata.length >= 2) { const s = [...pata].sort((p, c) => p.X[0] - c.X[0]); kraj = [s[0], s[s.length - 1]]; }
    if (kraj && v3.vzd(kraj[0].X, kraj[1].X) > 1) {
      const s = v3.vzd(kraj[0].X, kraj[1].X) / v3.vzd(kraj[0].mer.X, kraj[1].mer.X), e1 = v3.jedn(v3.minus(kraj[1].mer.X, kraj[0].mer.X)); F.meritkoZ = a && bb ? 'délka průčelí' : 'dva body paty stěny';
      // svisly smer v rovine steny: kolmo k pate, z bodu u rimsy
      const hor = body.filter(b => (b.druh === 'rimsa' || b.druh === 'koruna') && b.mer.X), nadPatou = X => { const e = v3.minus(X, kraj[0].mer.X); return v3.delka(v3.minus(e, v3.krat(e1, v3.skal(e, e1)))); };
      if (hor.length) { const vse = hor.map(b => s * nadPatou(b.mer.X)); F.vyska = { pravda: f.vyska, mereno: median(vse), chyba: 1000 * (median(vse) - f.vyska), bodu: vse.length }; mereni.vysky.push(F.vyska.chyba); } else mereni.nezmereno.vysky++;
      F.otvory = f.otvory.map((o, oi) => otvor(o, body.filter(b => b.druh === 'otvor' && b.otvor === oi), nadPatou, s));
      for (const o of F.otvory) { if (o.sirka) mereni.otvory.push(o.sirka.chyba); if (o.vyska) mereni.otvory.push(o.vyska.chyba); if (o.parapet) mereni.parapety.push(o.parapet.chyba); if (!o.sirka && !o.vyska) mereni.nezmereno.otvory++; }
      // polohy otvoru podel pruceli (vzdalenost leveho spodniho rohu od leveho kraje) jako "steny"
      if (a) for (const [oi, o] of f.otvory.entries()) { const b = body.find(b => b.druh === 'otvor' && b.otvor === oi && b.r === 0 && b.mer.X); if (b) { const x = s * v3.skal(v3.minus(b.mer.X, a.mer.X), e1); mereni.volne.steny.push(1000 * (x - o.s)); mereni.prave.steny.push(1000 * (x - o.s)); } else mereni.nezmereno.steny++; }
    } else { F.chyba = 'pata'; mereni.nezmereno.vysky++; mereni.nezmereno.otvory += f.otvory.length; }
  }
  vys.meritko = meritko;
  vys.souhrn = { volne: stat(mereni.volne.steny), prave: stat(mereni.prave.steny), posunVolne: mereni.volne.steny.length ? mereni.volne.steny.reduce((a, b) => a + b) / mereni.volne.steny.length : null, uhly: stat(mereni.volne.uhly), vysky: stat(mereni.vysky), otvory: stat(mereni.otvory), parapety: stat(mereni.parapety), nezmereno: mereni.nezmereno,
    chyby: { volne: mereni.volne.steny, prave: mereni.prave.steny, vysky: mereni.vysky, otvory: mereni.otvory } };
  vys.cas.celkem = (Date.now() - T[0]) / 1000;
  return vys;
}

// ---------- tabulka ----------
const TEXT_CHYBY = { 'malo-bodu': 'málo bodů k sledování', 'jen-otaceni': 'jen otáčení na místě – odmítnuto', nesestaveno: 'nepodařilo se sestavit' };
const c0 = x => x == null || !Number.isFinite(x) ? '–' : String(Math.round(x)), tri = s => s?.n ? `${c0(s.med)}/${c0(s.p90)}/${c0(s.max)}` : '–';
export function tabulka(vysledky) {
  const hl = ['případ', 'klíč.', 'zařaz.', 'px', 'ohnisko', 'dráha', 'rohy a/r/d/n', 'body auto', 'stěny volně', 'stěny ⟂', 'výška', 'otvory', 'nezm.', 's'];
  const radky = vysledky.map(v => {
    if (v.chyba) return [v.nazev, c0(v.klicu), `${v.registrovano ?? 0}`, '', '', '', '', '', TEXT_CHYBY[v.chyba] || v.chyba, '', '', '', '', c0(v.cas?.celkem ?? v.cas?.rekonstrukce)];
    const rohy = [...(v.mistnosti || []), ...(v.fasada ? [v.fasada] : [])].reduce((a, m) => { for (const k in a) a[k] += m.rohy?.[k] ?? 0; return a; }, { auto: 0, rucne: 0, dopocitane: 0, neurcene: 0 });
    const vse = Object.values(v.body).reduce((a, b) => ({ celkem: a.celkem + b.celkem, auto: a.auto + b.auto }), { celkem: 0, auto: 0 }), s = v.souhrn, nz = s.nezmereno;
    return [v.nazev, c0(v.klicu), `${Math.round(100 * v.registrovano / v.klicu)} %`, v.rmse.toFixed(2), `${(100 * (v.f / v.fPravda - 1)).toFixed(1).replace('-', '−')} %`, `${c0(v.drahaChyba)} mm`,
      `${rohy.auto}/${rohy.rucne}/${rohy.dopocitane}/${rohy.neurcene}`, `${Math.round(100 * vse.auto / vse.celkem)} % ${c0(v.bodAuto?.med)}/${c0(v.bodAuto?.p90)}`, tri(s.volne), tri(s.prave), s.vysky.n ? serad(s.chyby.vysky.map(Math.abs)).map(c0).join(',') : '–', tri(s.otvory), `${nz.steny}/${nz.vysky}/${nz.otvory}`, c0(v.cas.celkem)];
  });
  const sir = hl.map((x, i) => Math.max(x.length, ...radky.map(r => r[i].length)));
  const radek = r => r.map((x, i) => i ? x.padStart(sir[i]) : x.padEnd(sir[i])).join('  ');
  return [radek(hl), sir.map(n => '─'.repeat(n)).join('  '), ...radky.map(radek),
    '', 'klíč. = klíčových snímků, zařaz. = kolik z nich má spočtenou polohu, px = střední chyba promítnutí, ohnisko = odhad proti skutečnosti,',
    'dráha = chyba polohy kamery po zarovnání, rohy a/r/d/n = rohy podlahy nalezené automaticky / označené ručně / dopočtené z přímek stěn / neurčené,',
    'body auto = podíl všech ťuknutí vyřešených automaticky a jejich chyba v mm (medián/90 %), stěny, otvory = chyba v mm medián/90 %/nejhorší',
    '(stěny volně = rohy jako průsečíky přímek, stěny ⟂ = s podmínkou pravých úhlů), výška = chyba světlé výšky každé místnosti v mm, nezm. = nezměřené stěny/výšky/otvory.'].join('\n');
}

const jeHlavni = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (jeHlavni) {
  const slozka = process.argv[2];
  if (!slozka || slozka.startsWith('--')) { console.error('Použití: node test/presnost.mjs SLOZKA [--pripady A-hole-smycka,…] [--sirka 640] [--krok 3] [--tuk 1] [--ven SOUBOR.json] [--tabulka]'); process.exit(1); }
  const ven = arg('ven', path.join(slozka, 'presnost.json')), ulozene = fs.existsSync(ven) ? JSON.parse(fs.readFileSync(ven, 'utf8')) : [];
  if (!arg('tabulka')) {
    const pripady = arg('pripady') ? String(arg('pripady')).split(',') : fs.readdirSync(slozka).filter(f => f.endsWith('.json') && fs.existsSync(path.join(slozka, f.replace(/\.json$/, '.mp4')))).map(f => f.replace(/\.json$/, '')).sort();
    for (const nazev of pripady) {
      const v = zmer(slozka, nazev, { sirka: +arg('sirka', 640), krok: +arg('krok', 3), tuk: +arg('tuk', 1) }), i = ulozene.findIndex(x => x.nazev === nazev);
      if (i >= 0) ulozene[i] = v; else ulozene.push(v);
      fs.writeFileSync(ven, JSON.stringify(ulozene));
      console.error(`${nazev}: hotovo za ${Math.round(v.cas.celkem ?? 0)} s`);
    }
  }
  console.log(tabulka(ulozene));
}
