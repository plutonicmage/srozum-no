// Panely editoru půdorysu. První část: úpravy místností, stěn a otvorů nad modelem (bez rozhraní) – používá je i editor.js.
// Druhá část: spodní listy s vlastnostmi místnosti, stěny, otvoru a schodiště, nabídka Přidat a zadání nové místnosti.
import { h, tl, ikona, toast, potvrd, dialog, radek, poleDelky, prepinac, fmt, vyprazdni } from './ui.js';
import { stav, zmena, vyber } from './stav.js';
import { noveId, VYCHOZI, plocha, obvod, delkaSteny, naKrok, uvnitr, ramec, hlavniSmer, otoc, orientuj, srovnej, lice, tloustka, zaokrouhliMistnost, zaokrouhliOtvor, nastavDelku, novaMistnost, novyOtvor, mistnostiPodlazi, najdiPodlazi, cisloMistnosti, schodyGeometrie } from './model.js';

// ---------- úpravy modelu ----------
const cisti = v => Math.round(v * 1e5) / 1e5;   // setiny milimetru, ať se nehromadí zbytky po počítání
export const uklid = m => { m.body = m.body.map(([x, y]) => [cisti(x), cisti(y)]); return m; };
export const osy = B => { const a = hlavniSmer(B); return Math.abs(a) < 1e-7 ? 0 : a; };   // natočení os místnosti
export const najdiMistnost = id => stav.projekt?.mistnosti.find(m => m.id === id) || null;
export const nazevOtvoru = o => o.typ === 'okno' ? 'Okno' : o.typ === 'pruchod' ? 'Průchod' : 'Dveře';
// stěna i: začátek, konec, délka, směr a normála ven z místnosti
export function smerSteny(B, i) { const a = B[i], b = B[(i + 1) % B.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, e = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { a, b, l, e, n: [e[1], -e[0]] }; }
function krizi(a, b, c, d) { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d); return d1 * d2 < -1e-12 && d3 * d4 < -1e-12; }
// Dává obrys smysl? Proti směru hodin, stěny nejsou nulové a nekříží se.
export function platnyObrys(B, min = 0.02) {
  const n = B.length; if (n < 3 || !(plocha(B) > 0.01)) return false;
  for (let i = 0; i < n; i++) if (delkaSteny(B, i) < min) return false;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (krizi(B[i], B[(i + 1) % n], B[j], B[(j + 1) % n])) return false; }
  return true;
}
// Stěny po úpravě míří stejně jako před ní (žádná se nepřeklopila)
export const stejnySmysl = (A, B) => A.length === B.length && A.every((_, i) => { const u = smerSteny(A, i), v = smerSteny(B, i); return u.e[0] * v.e[0] + u.e[1] * v.e[1] > 0.2; });

// Otvory při změně délky stěny: drží vzdálenost od bližšího rohu; co se nevejde, zkrátí se. Počítá se vždy ze snímku před úpravou.
export const snimekOtvoru = m => ({ delky: m.body.map((_, i) => delkaSteny(m.body, i)), otvory: new Map((m.otvory || []).map(o => [o.id, { s: o.s, sirka: o.sirka, stena: o.stena }])) });
export function prenesOtvory(m, sn) {
  for (const o of m.otvory || []) {
    const q = sn.otvory.get(o.id); if (!q || q.stena !== o.stena) continue;
    const l = delkaSteny(m.body, o.stena), zprava = sn.delky[o.stena] - q.s - q.sirka;
    o.sirka = Math.min(q.sirka, Math.max(0.05, l));
    o.s = Math.max(0, Math.min(l - o.sirka, q.s <= zprava ? q.s : l - o.sirka - zprava));
  }
}
// Posune stěnu i kolmo o d (kladně ven z místnosti); sousední stěny se natáhnou ve svém směru, úhly zůstanou
export function posunSteny(B, i, d) {
  const n = B.length, j = (i + 1) % n, nn = smerSteny(B, i).n, R = B.map(b => b.slice());
  const po = (bod, soused) => { const f = [bod[0] - soused[0], bod[1] - soused[1]], l = Math.hypot(f[0], f[1]) || 1, c = (f[0] * nn[0] + f[1] * nn[1]) / l; return Math.abs(c) < 0.2 ? [bod[0] + nn[0] * d, bod[1] + nn[1] * d] : [bod[0] + f[0] / l * d / c, bod[1] + f[1] / l * d / c]; };
  R[i] = po(B[i], B[(i + n - 1) % n]); R[j] = po(B[j], B[(j + 1) % n]);
  return R;
}
// Zaokrouhlí místnost podle nastavení projektu a nechá na místě bod kotva (jinak by ujely stěny, se kterými se nehýbalo)
export function zaokrouhli(m, p, kotva = 0) {
  const k = m.body[kotva % m.body.length].slice(); zaokrouhliMistnost(m, p);
  const q = m.body[kotva % m.body.length], dx = k[0] - q[0], dy = k[1] - q[1];
  m.body = m.body.map(([x, y]) => [cisti(x + dx), cisti(y + dy)]); return m;
}
// Přesná délka stěny; false, když by se místnost zkřížila (pak se nic nezmění)
export function nastavDelkuSteny(p, m, i, delka) {
  const zaloha = JSON.stringify(m), sn = snimekOtvoru(m);
  nastavDelku(m, i, Math.max(p.nast.stena / 1000, naKrok(delka, p.nast.stena))); prenesOtvory(m, sn);
  if (!platnyObrys(m.body)) { Object.assign(m, JSON.parse(zaloha)); return false; }
  zaokrouhli(m, p, i); return true;
}
// Otočení o 90° doleva kolem středu (střed na síti zaokrouhlení, takže rozměry i poloha zůstanou čisté). Čísla stěn se nemění.
export function otoc90(m, p) { const r = ramec(m.body), cx = naKrok((r.x0 + r.x1) / 2, p.nast.stena), cy = naKrok((r.y0 + r.y1) / 2, p.nast.stena); m.body = m.body.map(([x, y]) => [cx - (y - cy), cy + (x - cx)]); return uklid(m); }
// Zrcadlení zleva doprava v osách místnosti; orientuj() přečísluje stěny, přepočítá polohy otvorů a prohodí strany pantů
export function zrcadli(m) { const a = osy(m.body), L = otoc(m.body, -a), r = ramec(L), osa = r.x0 + r.x1; m.body = otoc(L.map(([x, y]) => [osa - x, y]), a); orientuj(m); return uklid(m); }
export function srovnejUhly(m, p) { const sn = snimekOtvoru(m); m.body = srovnej(m.body); prenesOtvory(m, sn); return zaokrouhli(m, p); }
// Natočí místnost tak, aby stěny vedly v osách výkresu (kolem středu)
export function natocDoOs(m, p) { const r = ramec(m.body); m.body = otoc(m.body, -osy(m.body), [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]); return zaokrouhli(m, p); }

// Posun, kterým se obrys dostane na volné místo vpravo vedle místností podlaží (mezera = výchozí příčka); na prázdném podlaží nad půdorys podlaží pod ním
export function volneMisto(p, podlaziId, body) {
  const r = ramec(body), k = p.nast.stena, M = mistnostiPodlazi(p, podlaziId).filter(q => q.body.length >= 3);
  if (M.length) { const R = ramec(M.flatMap(q => q.body)); return [naKrok(R.x1 + p.nast.tlPricka - r.x0, k), naKrok(R.y0 - r.y0, k)]; }
  const i = p.podlazi.findIndex(q => q.id === podlaziId), D = i > 0 ? mistnostiPodlazi(p, p.podlazi[i - 1].id).filter(q => q.body.length >= 3) : [];
  if (D.length) { const R = ramec(D.flatMap(q => q.body)); return [naKrok(R.x0 - r.x0, k), naKrok(R.y0 - r.y0, k)]; }
  return [naKrok(-r.x0, k), naKrok(-r.y0, k)];
}
export function kopieMistnosti(p, m) {
  const k = JSON.parse(JSON.stringify(m)); k.id = noveId(); delete k.cislo; k.nazev = `${m.nazev} – kopie`; for (const o of k.otvory) o.id = noveId();
  const [dx, dy] = volneMisto(p, m.podlazi, k.body); k.body = k.body.map(([x, y]) => [cisti(x + dx), cisti(y + dy)]);
  p.mistnosti.push(k); return k;
}
// Zkopíruje půdorys z podlaží pod: místnosti s okny, bez dveří a průchodů (ty bývají jinde). Vrací počty.
export function zkopirujPodlazi(p, z, na) {
  let mistnosti = 0, oken = 0;
  for (const m of mistnostiPodlazi(p, z).filter(q => q.body.length >= 3)) {
    const k = novaMistnost(p, { body: m.body, vyska: m.vyska, tl: m.tl ? m.tl.slice() : undefined, podlazi: na }); mistnosti++;
    for (const o of m.otvory) if (o.typ === 'okno') { k.otvory.push({ ...o, id: noveId() }); oken++; }
  }
  return { mistnosti, oken };
}

// ---------- otvory ----------
// Volné místo pro otvor šířky w na stěně co nejblíž žádané poloze; null, když se nikam nevejde
export function volnoNaStene(m, stena, w, chci, vynech) {
  const l = delkaSteny(m.body, stena), O = m.otvory.filter(o => o.stena === stena && o !== vynech).sort((a, b) => a.s - b.s), useky = []; let od = 0, nej = null;
  for (const o of O) { useky.push([od, o.s - 0.1]); od = Math.max(od, o.s + o.sirka + 0.1); }
  useky.push([od, l]);
  for (const [a, b] of useky) if (b - a >= w - 1e-9) { const s = Math.max(a, Math.min(b - w, chci)); if (nej == null || Math.abs(s - chci) < Math.abs(nej - chci)) nej = s; }
  return nej;
}
// Nový otvor na stěně; kde = vzdálenost středu otvoru od začátku stěny (bez ní doprostřed). Null = stěna je moc krátká.
export function pridejOtvor(p, m, stena, typ, kde) {
  const l = delkaSteny(m.body, stena), v = VYCHOZI[typ] || VYCHOZI.dvere, k = p.nast.otvor, w = Math.min(v.sirka, Math.floor((l - 0.1) * 1000 / k + 1e-6) * k / 1000);
  if (!(w >= k / 1000)) return null;
  const chci = (kde ?? l / 2) - w / 2, s = volnoNaStene(m, stena, w, chci) ?? Math.max(0, Math.min(l - w, chci));
  const o = novyOtvor(m, typ, stena, s, { sirka: w }); zaokrouhliOtvor(o, l, p, m.vyska); return o;
}
export function kopieOtvoru(p, m, o) {
  const l = delkaSteny(m.body, o.stena), s = volnoNaStene(m, o.stena, o.sirka, o.s + o.sirka + 0.3); if (s == null) return null;
  const k = { ...o, id: noveId(), s }; m.otvory.push(k); zaokrouhliOtvor(k, l, p, m.vyska); return k;
}
// Změna druhu otvoru: šířka zůstane, výška a parapet se vezmou z obvyklých hodnot
export function zmenTypOtvoru(p, m, o, typ) { const v = VYCHOZI[typ]; o.typ = typ; o.z = v.z; o.vyska = v.vyska; zaokrouhliOtvor(o, delkaSteny(m.body, o.stena), p, m.vyska); }

// ---------- zalomení a rohy ----------
// Zalomí stěnu i: ve vzdálenosti sA od jejího začátku vloží dva rohy a část stěny ('A' = od začátku, 'B' = ke konci) posune kolmo o hl (kladně ven)
export function zalomStenu(m, i, sA, hl, cast = 'B') {
  const B = m.body, n = B.length, j = (i + 1) % n, { a, l, e, n: nn } = smerSteny(B, i);
  if (!(sA > 0.03 && sA < l - 0.03) || Math.abs(hl) < 0.02) return false;
  const P1 = [a[0] + e[0] * sA, a[1] + e[1] * sA], P2 = [P1[0] + nn[0] * hl, P1[1] + nn[1] * hl], pos = posunSteny(B, i, hl), N = [];
  for (let q = 0; q < n; q++) { N.push(q === i && cast === 'A' ? pos[i] : q === j && cast === 'B' ? pos[j] : B[q]); if (q === i) N.push(...(cast === 'B' ? [P1, P2] : [P2, P1])); }
  if (!platnyObrys(N)) return false;
  const sn = { delky: [], otvory: new Map() }, nova = q => q > i ? q + 2 : q;   // snímek v novém číslování stěn
  B.forEach((_, q) => { sn.delky[nova(q)] = delkaSteny(B, q); }); sn.delky[i] = sA; sn.delky[i + 1] = Math.abs(hl); sn.delky[i + 2] = l - sA;
  for (const o of m.otvory) { const druha = o.stena === i && o.s + o.sirka / 2 >= sA; if (druha) o.s -= sA; o.stena = druha ? i + 2 : nova(o.stena); sn.otvory.set(o.id, { s: o.s, sirka: o.sirka, stena: o.stena }); }
  if (m.tl) { const t = m.tl; m.tl = N.map((_, q) => t[q <= i ? q : q <= i + 2 ? i : q - 2] ?? null); }
  m.body = N; prenesOtvory(m, sn); uklid(m); return true;
}
// vypustí body obrysu a přečísluje stěny, tloušťky a otvory (otvory zaniklých stěn musí být předem přesunuté jinam)
function vypustBody(m, pryc) {
  const nove = []; let k = 0; for (let q = 0; q < m.body.length; q++) nove.push(pryc.has(q) ? -1 : k++);
  m.body = m.body.filter((_, q) => !pryc.has(q)); if (m.tl) m.tl = m.tl.filter((_, q) => !pryc.has(q));
  m.otvory = m.otvory.filter(o => nove[o.stena] >= 0); for (const o of m.otvory) o.stena = nove[o.stena];
}
// Může se roh k odebrat? (zbydou aspoň tři rohy a obrys dává smysl)
export const lzeOdebratRoh = (m, k) => m.body.length >= 4 && platnyObrys(m.body.filter((_, q) => q !== k));
// Odebere roh k: dvě stěny u něj se spojí v jednu, otvory se na ni přenesou podle svého středu
export function odeberRoh(m, k) {
  if (!lzeOdebratRoh(m, k)) return false;
  const B = m.body, n = B.length, pred = (k + n - 1) % n, a = B[pred], c = B[(k + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]), e = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
  for (const o of m.otvory) if (o.stena === pred || o.stena === k) {
    const w = smerSteny(B, o.stena), st = o.s + o.sirka / 2, bod = [w.a[0] + w.e[0] * st, w.a[1] + w.e[1] * st];
    o.sirka = Math.min(o.sirka, L); o.s = Math.max(0, Math.min(L - o.sirka, (bod[0] - a[0]) * e[0] + (bod[1] - a[1]) * e[1] - o.sirka / 2)); o.stena = pred;
  }
  if (m.tl && delkaSteny(B, k) > delkaSteny(B, pred)) m.tl[pred] = m.tl[k];
  vypustBody(m, new Set([k])); return true;
}
// Je stěna i zalomení (krátká spojka mezi dvěma rovnoběžnými stěnami)?
export function jeZalomeni(m, i) { const B = m.body, n = B.length; if (n < 6) return false; const u = smerSteny(B, (i + n - 1) % n), v = smerSteny(B, (i + 1) % n); return u.e[0] * v.e[0] + u.e[1] * v.e[1] > 0.999; }
// Zruší zalomení: kratší ze sousedních stěn se posune do přímky s delší a oba rohy zmizí
export function zrusZalomeni(m, i) {
  if (!jeZalomeni(m, i)) return false;
  const B = m.body, n = B.length, p0 = (i + n - 1) % n, p1 = (i + 1) % n, u = smerSteny(B, p0), v = smerSteny(B, p1), zaloha = JSON.stringify(m), sn = snimekOtvoru(m);
  const R = v.l <= u.l ? posunSteny(B, p1, (B[i][0] - B[p1][0]) * v.n[0] + (B[i][1] - B[p1][1]) * v.n[1]) : posunSteny(B, p0, (B[p1][0] - B[i][0]) * u.n[0] + (B[p1][1] - B[i][1]) * u.n[1]);
  m.body = R; prenesOtvory(m, sn);
  const l0 = delkaSteny(R, p0); m.otvory = m.otvory.filter(o => o.stena !== i); for (const o of m.otvory) if (o.stena === p1) { o.stena = p0; o.s += l0; }
  if (m.tl && v.l > u.l) m.tl[p0] = m.tl[p1];
  vypustBody(m, new Set([i, p1]));
  if (!platnyObrys(m.body)) { Object.assign(m, JSON.parse(zaloha)); return false; }
  uklid(m); return true;
}
// Je stěna i místnosti m aspoň zčásti obvodová? Zkouší tři místa těsně za jejím vnějším lícem: nesmí tam být jiná místnost ani její zdivo.
export function jeVenkovni(p, m, i, ostatni) {
  const { a, l, e, n } = smerSteny(m.body, i), t = tloustka(m, i, p) + 0.03;
  ostatni ||= mistnostiPodlazi(p, m.podlazi).filter(q => q !== m && q.body.length >= 3).map(q => lice(q, p).vnejsi);
  return [0.15, 0.5, 0.85].some(f => { const b = [a[0] + e[0] * l * f + n[0] * t, a[1] + e[1] * l * f + n[1] * t]; return !ostatni.some(q => uvnitr(b, q)); });
}
export const venkovniSteny = (p, m) => { const ost = mistnostiPodlazi(p, m.podlazi).filter(q => q !== m && q.body.length >= 3).map(q => lice(q, p).vnejsi); return m.body.map((_, i) => jeVenkovni(p, m, i, ost)); };
