// Stav aplikace: otevřený projekt, výběr, historie (zpět/znovu) a ukládání.
import * as ulo from './uloziste.js';
import { novyProjekt, ukazka, noveId, VYCHOZI, prepocitejUrovne, najdiPodlazi } from './model.js';

export const stav = {
  projekt: null,      // otevřený projekt (viz model.js)
  seznam: [],         // přehled uložených projektů [{id, nazev, zmeneno, mistnosti}]
  podlazi: null,      // id právě zobrazeného podlaží
  vyber: null,        // { mistnost: id, stena?: index, otvor?: id } nebo { schodiste: id } nebo null
  sken: null,         // rozpracované měření z videa (jen v paměti)
};
const posluchaci = new Set();
let historie = [], kde = -1, casovac = 0;

// odebirej(fn): fn(co) se volá při změnách. co: 'model' (data projektu), 'vyber', 'podlazi' (přepnuto podlaží), 'projekt' (otevřen jiný), 'seznam'
export const odebirej = fn => { posluchaci.add(fn); return () => posluchaci.delete(fn); };
export function oznam(co) { for (const f of [...posluchaci]) { try { f(co); } catch (e) { console.error(e); } } }

// Zavolej PO každé úpravě stav.projekt. Uloží krok do historie, naplánuje uložení a oznámí změnu.
export function zmena(co = 'model', { doHistorie = true } = {}) {
  const p = stav.projekt; if (!p) return;
  p.zmeneno = Date.now();
  if (doHistorie) { historie.length = kde + 1; historie.push(JSON.stringify(p)); if (historie.length > 80) historie.shift(); kde = historie.length - 1; }
  hlidejPodlazi(); naplanujUlozeni(); oznam(co);
}
export const mohuZpet = () => kde > 0, mohuZnovu = () => kde < historie.length - 1;
function obnov() { stav.projekt = JSON.parse(historie[kde]); stav.projekt.zmeneno = Date.now(); stav.vyber = null; hlidejPodlazi(); naplanujUlozeni(); oznam('model'); oznam('vyber'); }
function hlidejPodlazi() { const p = stav.projekt; if (!najdiPodlazi(p, stav.podlazi)) { stav.podlazi = (najdiPodlazi(p, p.zakladni) || p.podlazi[0]).id; oznam('podlazi'); } }
// Přepne zobrazené podlaží (zruší výběr)
export function nastavPodlazi(id) { if (stav.podlazi === id || !najdiPodlazi(stav.projekt, id)) return; stav.podlazi = id; stav.vyber = null; oznam('podlazi'); oznam('vyber'); }
export const aktivniPodlazi = () => najdiPodlazi(stav.projekt, stav.podlazi) || stav.projekt.podlazi[0];
export function zpet() { if (mohuZpet()) { kde--; obnov(); } }
export function znovu() { if (mohuZnovu()) { kde++; obnov(); } }
export function vyber(v) { stav.vyber = v; oznam('vyber'); }
export const vybranaMistnost = () => stav.projekt?.mistnosti.find(m => m.id === stav.vyber?.mistnost) || null;

function naplanujUlozeni() { clearTimeout(casovac); casovac = setTimeout(ulozHned, 500); }
export async function ulozHned() {
  clearTimeout(casovac); const p = stav.projekt; if (!p) return;
  try { await ulo.uloz(JSON.parse(JSON.stringify(p))); } catch (e) { console.warn(e); }
  const z = { id: p.id, nazev: p.nazev, zmeneno: p.zmeneno, mistnosti: p.mistnosti.length, podlazi: p.podlazi.length }, i = stav.seznam.findIndex(s => s.id === p.id);
  if (i >= 0) stav.seznam[i] = z; else stav.seznam.unshift(z);
  try { localStorage.setItem('zamereni.posledni', p.id); } catch { /* bez úložiště */ }
  oznam('seznam');
}
function nastav(p) { stav.projekt = doplnProjekt(p); stav.vyber = null; stav.podlazi = (najdiPodlazi(stav.projekt, stav.projekt.zakladni) || stav.projekt.podlazi[0]).id; historie = [JSON.stringify(stav.projekt)]; kde = 0; oznam('projekt'); oznam('model'); oznam('vyber'); }
// doplní chybějící pole u starších nebo importovaných projektů a zahodí, co by aplikaci shodilo (poškozený nebo cizí soubor)
export function doplnProjekt(p) {
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x), pole = x => Array.isArray(x) ? x : [], bod = b => Array.isArray(b) && Number.isFinite(b[0]) && Number.isFinite(b[1]);
  const cis = (x, vych, min = -Infinity) => typeof x === 'number' && Number.isFinite(x) && x >= min ? x : vych, body = B => pole(B).filter(bod).map(b => [b[0], b[1]]);
  if (!obj(p)) p = {};
  const v = novyProjekt(typeof p.nazev === 'string' && p.nazev.trim() ? p.nazev : 'Zaměření'), q = { ...v, ...p, nazev: v.nazev, nast: { ...v.nast, ...(obj(p.nast) ? p.nast : {}) } };
  if (p.nast?.tl && !p.nast.tlObvod) q.nast.tlObvod = p.nast.tl;
  for (const k of ['stena', 'otvor', 'tlObvod', 'tlPricka', 'tlStrop']) q.nast[k] = cis(q.nast[k], v.nast[k], 1e-3);   // nula nebo text by při zaokrouhlení dělily nulou
  for (const k of ['misto', 'vypracoval', 'datum', 'stupen']) if (typeof q[k] !== 'string') q[k] = q[k] == null ? v[k] : String(q[k]);
  q.zmeneno = cis(q.zmeneno, v.zmeneno);
  q.podlazi = pole(p.podlazi).filter(obj).map(x => ({ nazev: '', z: 0, ...x, ...(x.obrys != null ? { obrys: body(x.obrys) } : {}), kv: cis(x.kv, 2.9, 0.1), id: x.id || noveId() }));
  if (!q.podlazi.length) q.podlazi = v.podlazi;
  if (!q.podlazi.some(x => x.id === q.zakladni)) q.zakladni = q.podlazi[0].id;
  q.mistnosti = pole(p.mistnosti).filter(m => obj(m) && body(m.body).length).map(m => { const B = body(m.body); return { ...m, nazev: typeof m.nazev === 'string' ? m.nazev : 'Místnost', vyska: cis(m.vyska, VYCHOZI.vyska, 1e-3), body: B, tl: Array.isArray(m.tl) ? m.tl.map(t => cis(t, null, 0)) : undefined,
    id: m.id || noveId(), podlazi: q.podlazi.some(x => x.id === m.podlazi) ? m.podlazi : q.zakladni,
    otvory: pole(m.otvory).filter(o => obj(o) && Number.isInteger(o.stena) && o.stena >= 0 && o.stena < B.length && cis(o.s) != null && cis(o.sirka, 0) > 0 && cis(o.vyska, 0) > 0).map(o => ({ panty: 'L', dovnitr: true, ...o, z: cis(o.z, 0), id: o.id || noveId() })) }; });
  q.schodiste = pole(p.schodiste).filter(s => obj(s) && q.podlazi.some(x => x.id === s.podlazi)).map(s => { const r = { ...VYCHOZI.schodiste, ...s, x: cis(s.x, 0), y: cis(s.y, 0), uhel: cis(s.uhel, 0), mezera: cis(s.mezera, VYCHOZI.schodiste.mezera, 0), id: s.id || noveId() };
    for (const k of ['sirka', 'stupnu', 'hloubka']) r[k] = cis(r[k], VYCHOZI.schodiste[k], 1e-3); if (r.prvniRameno != null) r.prvniRameno = cis(r.prvniRameno, undefined, 1); return r; });
  q.strecha = { ...VYCHOZI.strecha, typ: 'zadna', ...(obj(p.strecha) ? p.strecha : {}) };
  for (const [k, min] of [['sklon', 0], ['presah', 0], ['tl', 0.01], ['nadezdivka', -Infinity]]) q.strecha[k] = cis(q.strecha[k], VYCHOZI.strecha[k], min);
  q.teren = cis(q.teren, -0.3); q.sever = q.sever == null ? null : cis(q.sever, null);
  q.rezy = pole(p.rezy).filter(r => obj(r) && bod(r.a) && bod(r.b)).map(r => ({ ...r, id: r.id || noveId() }));
  q.prvky = pole(p.prvky).filter(k => obj(k) && k.typ && (k.typ === 'stresni-okno' || q.podlazi.some(x => x.id === k.podlazi))).map(k => ({ ...k, ...(k.typ === 'terasa' ? { body: body(k.body) } : { x: cis(k.x, 0), y: cis(k.y, 0) }), id: k.id || noveId() }));
  return prepocitejUrovne(q);
}

export async function nactiVse(horke) {
  let vse = []; try { vse = await ulo.vse(); } catch { /* prázdné */ }
  stav.seznam = vse.map(p => ({ id: p.id, nazev: p.nazev, zmeneno: p.zmeneno, mistnosti: (p.mistnosti || []).length, podlazi: (p.podlazi || []).length || 1 })).sort((a, b) => b.zmeneno - a.zmeneno);
  let posledni = null; try { posledni = localStorage.getItem('zamereni.posledni'); } catch { /* bez úložiště */ }
  const p = horke?.projekt || vse.find(q => q.id === posledni) || vse.sort((a, b) => b.zmeneno - a.zmeneno)[0];
  try { nastav(p || ukazka()); }   // ukázka se uloží až po první úpravě
  catch (e) { console.warn('Uložený projekt se nepodařilo otevřít, otevírám ukázku', e); nastav(ukazka()); }   // poškozený záznam nesmí zablokovat spuštění
  oznam('seznam');
}
export async function otevri(id) { await ulozHned(); const p = id === 'ukazka' && !stav.seznam.some(s => s.id === id) ? ukazka() : await ulo.nacti(id); if (!p) return false; nastav(p); try { localStorage.setItem('zamereni.posledni', id); } catch { /* nic */ } return true; }
export async function novy(nazev) { await ulozHned(); nastav(novyProjekt(nazev)); await ulozHned(); return stav.projekt; }
export async function smaz(id) {
  if (stav.projekt?.id === id) clearTimeout(casovac);   // čekající uložení se ruší jen mazanému projektu, ne jinému otevřenému
  await ulo.smaz(id); stav.seznam = stav.seznam.filter(s => s.id !== id);
  if (stav.projekt?.id === id) { const dalsi = stav.seznam[0] && await ulo.nacti(stav.seznam[0].id); nastav(dalsi || ukazka()); try { localStorage.setItem('zamereni.posledni', stav.projekt.id); } catch { /* nic */ } }
  oznam('seznam');
}
export async function duplikuj(id) {
  await ulozHned(); const p = await ulo.nacti(id); if (!p) return null;
  const k = { ...JSON.parse(JSON.stringify(p)), id: noveId(), nazev: p.nazev + ' (kopie)', zmeneno: Date.now() };
  await ulo.uloz(k); stav.seznam.unshift({ id: k.id, nazev: k.nazev, zmeneno: k.zmeneno, mistnosti: k.mistnosti.length, podlazi: (k.podlazi || []).length || 1 }); oznam('seznam'); return k;
}
export async function importuj(text) {
  let d, p; try { d = JSON.parse(text); } catch { throw new Error('Soubor se nepodařilo přečíst. Není to projekt uložený z této aplikace.'); }
  if (!d || !Array.isArray(d.mistnosti)) throw new Error('Soubor neobsahuje projekt zaměření.');
  try { p = doplnProjekt({ ...d, id: noveId(), zmeneno: Date.now() }); } catch { throw new Error('Soubor je poškozený, projekt z něj nejde načíst.'); }   // vadný soubor se pozná dřív, než se sáhne na otevřený projekt
  await ulozHned(); nastav(p); await ulozHned(); return stav.projekt;
}
export const exportuj = () => JSON.stringify(stav.projekt, null, 1);

addEventListener('pagehide', () => { if (stav.projekt && kde > 0) ulozHned(); });
