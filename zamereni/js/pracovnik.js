// Pracovník (Web Worker): sledování bodů ve snímcích, 3D rekonstrukce a hledání bodů – těžké výpočty
// mimo hlavní vlákno, aby stránka zůstala svižná. Spouští ho video.js:
//   new Worker(new URL('./pracovnik.js', import.meta.url), { type: 'module' })
// Když prohlížeč worker nedovolí, video.js si stejné jádro pustí přímo ve stránce (vytvorJadro).
//
// Zprávy jsou obyčejné objekty { typ, … }. Souřadnice u, v jsou v bodech zmenšeného snímku w×h,
// ze kterého se počítá (střed levého horního bodu = 0, 0). Čísla klíčových snímků (`cislo`, `klic`)
// jsou pořadí snímků ohlášených jako klíčové, od nuly.
//
// STRÁNKA → PRACOVNÍK
//   start      { w, h, f0?, bodu?, posun? }          nové video; f0 = odhad ohniska v bodech snímku (výchozí 0,8 × delší strana)
//   snimek     { i, cas, seda: Uint8Array(w·h) }      další snímek v odstínech šedi (buffer se předává, ne kopíruje);
//                                                    na každý přijde `sledovani` – další posílat, až přijde (nejvýš pár napřed)
//   konec      {}                                    snímky došly → rekonstrukce: chodí `prubeh`, nakonec `hotovo` nebo `chyba`
//   obnov      { w, h, K, kamery, body }             uložená rekonstrukce (tvary jako v `hotovo`); pak pro každý zařazený klíčový snímek
//   obraz      { klic, seda: Uint8Array(w·h) }         jeho zmenšený šedý obraz → `obrazOk { klic }`
//   obnovKonec {}                                    → `obnoveno { klicu }`, od té chvíle jde hledat body
//   bod        { id, klic, u, v }                    3D poloha místa, na které uživatel ťukl → `bodVysl`
//   bod2       { id, poz: [[klic, u, v], …] }        bod označený ručně ve dvou a více snímcích → `bodVysl`
//   smery      { id, gravitace? }                    svislice a směry stěn → `smeryVysl`
//   zrus       {}                                    přestaň a všechno zahoď → `zruseno`. Vyřídí se mezi dvěma kroky výpočtu;
//                                                    nejdelší krok (závěrečné zpřesnění) trvá vteřiny, proto stránka worker
//                                                    při zrušení rovnou ukončí (terminate) a na odpověď nečeká
//
// PRACOVNÍK → STRÁNKA
//   pripraven  {}                                    jen ve workeru, hned po spuštění
//   sledovani  { i, klic, cislo, klicu, bodu, ztrata, ms, body: Float32Array[x, y, …] }
//                klic = snímek se stal klíčovým (jeho číslo je `cislo`, jinak −1), klicu = kolik jich už je,
//                bodu = kolik bodů se drží, ztrata = kolik se jich na tomhle snímku ztratilo, ms = čas výpočtu
//   prubeh     { faze: 'priprava'|'polohy'|'vyrovnani'|'smycky', podil: 0..1, registrovano?, bodu? }
//   hotovo     { w, h, K: { f, k1, cx, cy, w, h },
//                kamery: [{ R: [9 čísel po řádcích], t: [3] } | null],   pro každý klíčový snímek; Xkamera = R·X + t; null = nezařazen
//                klice: [{ snimek, cas, registrovan, usek, bodu }],      snimek = `i` snímku, usek = číslo souvislého úseku, bodu = kolik bodů mračna vidí
//                body: Float32Array[x, y, z, …],                         řídké mračno bodů (jednotky modelu – měřítko není známé!)
//                poz: Float32Array[klic, bod, u, v, …],                  kde je který bod mračna vidět
//                kvalita: { rmse (px), registrovano, celkem, bodu, f, f0 },
//                useky: [{ od, po, casOd, casDo, klicu, pouzit }],       souvislé úseky sledování (čísla klíčových snímků včetně)
//                mosty: [{ z, do, bodu, sousedni }],                     kde se podařilo navázat přes přerušení (čísla klíčových snímků)
//                ms: { sledovani, mosty, rekonstrukce } }
//   chyba      { kod, text, podrobnosti? }           kod: 'malo-bodu' | 'jen-otaceni' | 'nesestaveno' | 'malo-pohybu' | 'kratke' | 'vypocet'
//   bodVysl    { id, X: [x, y, z], sigma, uhel, chyba_px, poz, skore?, pozor? }  nebo  { id, chyba, text }
//                sigma = odhad nejistoty polohy v jednotkách modelu, uhel = největší úhel mezi paprsky ve stupních,
//                poz = [[klic, u, v], …] snímky, ze kterých bod vyšel; pozor = věta, když je výsledek nejistý
//                chyba: 'okoli' | 'zaber' | 'hladke' | 'nenalezeno' | 'neregistrovan' | 'okraj' | 'malo-snimku' | 'neni-hotovo' | 'vypocet'
//   smeryVysl  { id, z: [3], x: [3] | null, jistota }  nebo  { id, chyba, text }
//   obrazOk, obnoveno, zruseno                       viz výše
//
// Přerušené sledování (prudká otočka, holá stěna, někdo projde před kamerou) nezahodí celé video. Klíčové snímky se
// rozdělí na souvislé úseky (mezi sousedními je aspoň 30 společných bodů) a přes přerušení se zkouší navázat:
//   1. sousední úseky – body z posledních snímků před přerušením se hledají přímo v prvních snímcích za ním;
//   2. ostatní – pro začátek a konec každého úseku se podle zmenšenin najdou nejpodobnější snímky jiných úseků
//      (kamera se vrátila na místo, které už natočila) a zkusí se totéž s přísnější kontrolou.
// Navázání platí, jen když nalezené body sedí na jednu vzájemnou polohu obou kamer. Sestaví se největší skupina
// navázaných úseků; snímky ostatních mají registrovan = false a useky[].pouzit = false.
import { Sledovac, pyramida, klt } from './sledovani.js';
import { spocitej, promitni, esencialni } from './sfm.js';
import { najdiBod, bodZeSnimku, smery } from './fotobod.js';
import { nahoda } from './matika.js';

const MIN_BODU = 20;   // klíčový snímek s méně body se nedá zařadit – navenek se vůbec nehlásí (černý nebo rozmazaný záběr)
const MIN_SPOJ = 30;   // méně společných bodů mezi sousedními klíčovými snímky = přerušené sledování
const MIN_USEK = 3;    // kratší úsek nemá smysl sestavovat
const OKRAJ = 8;       // tak blízko kraje snímku se bod hledat nedá

export const TEXTY = {
  'malo-bodu': 'Ve videu je málo výrazných míst, kterých se dá chytit. Přisviťte si, natáčejte pomaleji a mějte v záběru nábytek, zárubně a rohy – ne jen holou stěnu.',
  'jen-otaceni': 'Kamera se ve videu jen otáčela na místě a z toho se vzdálenosti spočítat nedají. Natočte to znovu: jděte pomalu bokem podél stěn a kameru držte namířenou do místnosti.',
  'nesestaveno': 'Z videa se nepodařilo poskládat, kudy kamera šla. Natočte místnost znovu pomalu a plynule, bez prudkých otoček, a ať je v záběru pořád něco výrazného.',
  'malo-pohybu': 'Kamera se ve videu skoro nepohnula. Při natáčení místnost pomalu obejděte – stačí pár kroků bokem.',
  'kratke': 'Video je moc krátké. Natočte aspoň deset vteřin pomalé chůze po místnosti.',
  'vypocet': 'Výpočet se nepovedl. Zkuste to prosím znovu, případně s kratším videem.',
  'okoli': 'Kolem tohoto místa nejsou ve videu žádné změřené body. Zkuste stejné místo na jiném snímku.',
  'zaber': 'Tohle místo je vidět jen z jednoho směru, takže se nedá zaměřit. Vyberte snímek, kde je vidět i odjinud, nebo ho označte ručně ve dvou snímcích.',
  'hladke': 'Místo je jednolité a v ostatních snímcích se nedá poznat. Ťukněte na roh, hranu nebo jiný výrazný detail.',
  'nenalezeno': 'Bod se v ostatních snímcích nepodařilo spolehlivě najít. Zkuste ho označit ručně ve dvou snímcích.',
  'neregistrovan': 'Tento snímek se nepodařilo zařadit do modelu, měřit na něm nejde. Vyberte jiný snímek.',
  'okraj': 'Bod je moc blízko okraje snímku. Vyberte snímek, kde je dál od kraje.',
  'malo-snimku': 'Bod je potřeba označit aspoň ve dvou různých snímcích.',
  'neni-hotovo': 'Model z videa ještě není spočítaný.',
  'maly-uhel': 'Snímky jsou pořízené skoro ze stejného místa, takže je poloha bodu nejistá. Označte bod ještě na snímku z jiné strany.',
};

// Malý náhled snímku (delší strana nejvýš 40 bodů) pro hrubé porovnání dvou záběrů
function nahled(P) {
  const a = P[P.length - 1], k = Math.max(1, Math.ceil(Math.max(a.w, a.h) / 40)), w = Math.floor(a.w / k), h = Math.floor(a.h / k), g = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += a.g[(y * k + j) * a.w + x * k + i];
    g[y * w + x] = s / (k * k);
  }
  return { g, w, h, k: k << (P.length - 1) };   // k = kolik bodů snímku připadá na jeden bod náhledu
}

// Jak moc si dva náhledy odpovídají a o kolik je obraz B posunutý proti A: { c: −1..1, dx, dy v bodech snímku }
function porovnej(A, B) {
  const { w, h } = A, mx = Math.floor(w * 0.4), my = Math.floor(h * 0.4), nej = { c: -1, dx: 0, dy: 0 };
  if (B.w !== w || B.h !== h) return nej;
  for (let dy = -my; dy <= my; dy++) for (let dx = -mx; dx <= mx; dx++) {
    const x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx), y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy), n = (x1 - x0) * (y1 - y0);
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = y0; y < y1; y++) {
      let i = y * w + x0, j = (y + dy) * w + x0 + dx;
      for (let x = x0; x < x1; x++, i++, j++) { const p = A.g[i], q = B.g[j]; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; }
    }
    const va = saa - sa * sa / n, vb = sbb - sb * sb / n; if (va < 4 * n || vb < 4 * n) continue;   // jednolitá plocha nic neříká
    const c = (sab - sa * sb / n) / Math.sqrt(va * vb);
    if (c > nej.c) { nej.c = c; nej.dx = dx * A.k; nej.dy = dy * A.k; }
  }
  return nej;
}

// Posun bodů mezi dvěma sousedními klíčovými snímky podle bodů, které mají společné: (x, y) → [dx, dy]
function tokMezi(A, B) {
  const m = new Map(B.map(o => [o[0], o])), vz = [];
  for (const o of A) { const q = m.get(o[0]); if (q) vz.push([o[1], o[2], q[1] - o[1], q[2] - o[2]]); }
  if (vz.length < 8) return null;
  const med = k => { const a = vz.map(v => v[k]).sort((p, q) => p - q); return a[a.length >> 1]; }, mx = med(2), my = med(3), D = 64, bunky = new Map();
  for (const v of vz) { const k = Math.floor(v[1] / D) * 4096 + Math.floor(v[0] / D); let c = bunky.get(k); if (!c) bunky.set(k, c = [0, 0, 0]); c[0] += v[2]; c[1] += v[3]; c[2]++; }
  return (x, y) => { const c = bunky.get(Math.floor(y / D) * 4096 + Math.floor(x / D)); return c && c[2] >= 2 ? [c[0] / c[2], c[1] / c[2]] : [mx, my]; };
}

// Most přes přerušení: body z klíčového snímku a se hledají přímo ve snímku b jiného úseku a pak ještě ve snímcích
// `dalsi` (sousedé b ve směru od místa navázání) – jediné společné pozorování by obě části k sobě nepřipoutalo.
// Čísla jsou pořadí ve sledovači. Vrací počet navázaných bodů, 0 = nepovedlo se (a nic se nezměnilo).
function most(s, naKlici, a, b, dalsi, prisne) {
  const K = s.S.klice, Pa = K[a].P, Pb = K[b].P; if (!Pa || !Pb) return 0;
  const uzTam = new Set(naKlici[b].map(o => o[0])), zdroj = naKlici[a].filter(o => !uzTam.has(o[0]));
  const nejmene = prisne ? Math.max(40, 0.2 * zdroj.length) : Math.max(30, 0.08 * zdroj.length);
  if (zdroj.length < nejmene) return 0;
  const p = porovnej(K[a].nahled ||= nahled(Pa), K[b].nahled ||= nahled(Pb)), gx = p.c > 0.3 ? p.dx : 0, gy = p.c > 0.3 ? p.dy : 0, nal = [];
  for (const [id, x, y] of zdroj) {
    const r = klt(Pa, Pb, x, y, x + gx, y + gy, { odUrovne: 3 });
    if (!r || r.ncc < 0.8) continue;
    const z = klt(Pb, Pa, r.x, r.y, x, y, { odUrovne: 1, iter: 6 });
    if (z && Math.hypot(z.x - x, z.y - y) < 1) nal.push([id, x, y, r.x, r.y]);
  }
  if (nal.length < nejmene) return 0;
  // nahodilé shody vyřadí podmínka, že všechny body musí sedět na jednu vzájemnou polohu kamer
  const f = s.f0, cx = s.w / 2, cy = s.h / 2, e = esencialni(nal.map(q => [(q[1] - cx) / f, (q[2] - cy) / f]), nal.map(q => [(q[3] - cx) / f, (q[4] - cy) / f]), 2.5 / f, s.rnd, 200);
  if (!e || e.inl.length < nejmene || e.inl.length < 0.6 * nal.length) return 0;
  const zapis = (k, q) => { s.S.stopy.get(q.id).push([k, q.x, q.y]); naKlici[k].push([q.id, q.x, q.y]); };
  let akt = e.inl.map(i => ({ id: nal[i][0], x: nal[i][3], y: nal[i][4] })), pred = b;
  for (const q of akt) zapis(b, q);
  for (const c of dalsi) {
    const tok = K[c].P && tokMezi(naKlici[pred], naKlici[c]); if (!tok) break;
    const uz = new Set(naKlici[c].map(o => o[0])), dal = [];
    for (const q of akt) {
      if (uz.has(q.id)) continue;
      const [dx, dy] = tok(q.x, q.y), r = klt(K[pred].P, K[c].P, q.x, q.y, q.x + dx, q.y + dy, { odUrovne: 2 });
      if (!r || r.ncc < 0.8) continue;
      const z = klt(K[c].P, K[pred].P, r.x, r.y, q.x, q.y, { odUrovne: 1, iter: 6 });
      if (z && Math.hypot(z.x - q.x, z.y - q.y) < 0.8) dal.push({ id: q.id, x: r.x, y: r.y });
    }
    for (const q of dal) zapis(c, q);
    akt = dal; pred = c; if (akt.length < 15) break;
  }
  return e.inl.length;
}

// Jádro pracovníka. `posli(zprava, prenos)` odesílá odpovědi; vrácená funkce přijímá zprávy.
export function vytvorJadro(posli) {
  let st = null, d = null, beh = 0;   // st = rozpracované video, d = hotová rekonstrukce pro hledání bodů, beh = pořadí běhu (zrušení ho zvýší)
  const ted = () => performance.now();
  // krátké přerušení výpočtu, aby se dostala na řadu zpráva `zrus` (a ve stránce i překreslení)
  const kanal = new MessageChannel(); let probud = null;
  kanal.port1.onmessage = () => { const f = probud; probud = null; f?.(); };
  const pauza = () => new Promise(ok => { probud = ok; kanal.port2.postMessage(0); });
  const chyba = (kod, dalsi) => posli({ typ: 'chyba', kod, text: TEXTY[kod] || TEXTY.vypocet, ...dalsi });

  function start(z) {
    beh++; d = null;
    const w = z.w | 0, h = z.h | 0, volby = {}; if (z.bodu) volby.bodu = z.bodu; if (z.posun) volby.posun = z.posun;
    st = { w, h, f0: z.f0 > 0 ? z.f0 : 0.8 * Math.max(w, h), S: new Sledovac(w, h, volby), verejne: [], snimku: 0, msSled: 0, rnd: nahoda(11), konec: false };
  }

  function snimek(z) {
    const s = st; if (!s || s.konec) return;   // opozdilec po zrušení
    if (!(z.seda instanceof Uint8Array) || z.seda.length !== s.w * s.h) return chyba('vypocet', { podrobnosti: 'snímek má jiný rozměr, než byl ohlášen' });
    const t0 = ted(), S = s.S, r = S.snimek(z.seda);
    let klic = false, cislo = -1;
    if (r.klic) {
      const k = S.klice.length - 1, kl = S.klice[k];
      kl.cas = z.cas; kl.i = z.i; kl.cislo = -1;
      if (r.bodu >= MIN_BODU) { klic = true; cislo = kl.cislo = s.verejne.length; s.verejne.push(k); }
      // obraz nepoužitelného snímku sledovač nepotřebuje, jakmile přišel další klíčový
      if (k > 0 && S.klice[k - 1].cislo < 0) S.klice[k - 1].P = null;
    }
    s.snimku++;
    const body = new Float32Array(r.body.length * 2); for (let j = 0; j < r.body.length; j++) { body[2 * j] = r.body[j][0]; body[2 * j + 1] = r.body[j][1]; }
    const ms = ted() - t0; s.msSled += ms;
    posli({ typ: 'sledovani', i: z.i, klic, cislo, klicu: s.verejne.length, bodu: r.bodu, ztrata: r.ztrata, ms, body }, [body.buffer]);
  }

  // Souvislé úseky, mosty přes přerušení a rekonstrukce největší navázané části
  async function sestav() {
    const s = st, moje = beh; if (!s || s.konec) return;
    s.konec = true;
    const S = s.S, ver = s.verejne, m = ver.length, t0 = ted();
    const selhani = kod => { if (moje === beh) { st = null; chyba(kod); } };   // po neúspěchu se video hned zahodí
    posli({ typ: 'prubeh', faze: 'priprava', podil: 0 });
    if (s.snimku < 5) return selhani('kratke');
    if (m < MIN_USEK) return selhani(S.klice.length - m > m ? 'malo-bodu' : 'malo-pohybu');
    const naKlici = Array.from({ length: S.klice.length }, () => []);
    for (const [id, poz] of S.stopy) for (const o of poz) naKlici[o[0]].push([id, o[1], o[2]]);
    const spolecnych = (a, b) => { const q = new Set(naKlici[a].map(o => o[0])); let n = 0; for (const o of naKlici[b]) if (q.has(o[0])) n++; return n; };
    const useky = []; let zac = 0;
    for (let p = 1; p <= m; p++) if (p === m || spolecnych(ver[p - 1], ver[p]) < MIN_SPOJ) { useky.push({ od: zac, po: p - 1 }); zac = p; }
    const pevne = useky.filter(u => u.po - u.od + 1 >= MIN_USEK);
    if (!pevne.length) return selhani('malo-bodu');
    const rodic = pevne.map((_, i) => i), koren = i => { while (rodic[i] !== i) i = rodic[i] = rodic[rodic[i]]; return i; }, mosty = [];
    const zkus = async (i, j, a, b, dalsi, prisne) => {   // most z úseku i (snímek a) do úseku j (snímek b), čísla klíčových snímků
      const n = most(s, naKlici, ver[a], ver[b], dalsi.map(c => ver[c]), prisne);
      if (n) { mosty.push({ z: a, do: b, bodu: n, sousedni: !prisne }); rodic[koren(i)] = koren(j); }
      await pauza(); return n > 0;
    };
    // 1. sousední úseky: z konce jednoho na začátek dalšího
    for (let i = 0; i + 1 < pevne.length; i++) {
      const A = pevne[i], B = pevne[i + 1];
      vedle: for (const a of [A.po, A.po - 1]) for (const b of [B.od, B.od + 1]) {
        if (await zkus(i, i + 1, a, b, [b + 1, b + 2].filter(c => c <= B.po), false)) break vedle;
        if (moje !== beh) return;
      }
    }
    // 2. kamera se vrátila na místo, které už je v jiném úseku: začátek a konec každého úseku proti nejpodobnějším snímkům ostatních
    if (pevne.length > 1) {
      const nahl = p => S.klice[ver[p]].nahled ||= nahled(S.klice[ver[p]].P);
      for (let j = 0; j < pevne.length && j < 8; j++) {
        const B = pevne[j];
        for (const [b, dalsi] of [[B.od, [B.od + 1, B.od + 2]], [B.po, [B.po - 1, B.po - 2]]]) {
          const kand = [];
          pevne.forEach((A, i) => { if (koren(i) !== koren(j)) for (let a = A.od; a <= A.po; a++) { const c = porovnej(nahl(a), nahl(b)).c; if (c > 0.5) kand.push([c, a, i]); } });
          kand.sort((p, q) => q[0] - p[0]);
          const zkousene = [];
          for (const [, a, i] of kand) {
            if (zkousene.length >= 3 || koren(i) === koren(j)) break;
            if (zkousene.some(q => Math.abs(q - a) < 3)) continue;
            zkousene.push(a);
            if (await zkus(i, j, a, b, dalsi.filter(c => c >= B.od && c <= B.po), true)) break;
            if (moje !== beh) return;
          }
          if (moje !== beh) return;
        }
      }
    }
    // části = skupiny úseků spojené mosty; zkouší se od největší
    const casti = new Map();
    pevne.forEach((u, i) => { const k = koren(i); if (!casti.has(k)) casti.set(k, []); for (let p = u.od; p <= u.po; p++) casti.get(k).push(p); });
    const poradi = [...casti.values()].sort((a, b) => b.length - a.length).slice(0, 3), tMosty = ted() - t0;
    let vysl = null, prvniChyba = null;
    for (const cast of poradi) {
      const v = await sestavCast(s, cast, moje); if (moje !== beh) return;
      if (!v.chyba && v.r.hotove().length >= MIN_USEK) { vysl = { cast, r: v.r }; break; }
      prvniChyba ||= v.chyba || 'nesestaveno';
    }
    if (!vysl) return selhani(prvniChyba);
    // výsledek po klíčových snímcích tak, jak je zná stránka
    const { cast, r } = vysl, kamery = new Array(m).fill(null), pyr = new Array(m).fill(null), vidi = new Int32Array(m), usekKlice = new Int32Array(m).fill(-1);
    cast.forEach((p, q) => { const k = r.kam[q]; if (k) { kamery[p] = { R: Array.from(k.R), t: Array.from(k.t) }; pyr[p] = S.klice[ver[p]].P; } });
    const xyz = [], poz = [], seznam = [];
    for (const b of r.stopy) {
      if (!b.X || !b.X.every(Number.isFinite)) continue;
      const vid = [];
      for (const o of b.poz) { const k = r.kam[o[0]], q = k && promitni(r.K, k, b.X); if (q && Math.hypot(q[0] - o[1], q[1] - o[2]) < 3) vid.push(o); }
      if (vid.length < 2) continue;
      const i = seznam.length; seznam.push(b.X); xyz.push(b.X[0], b.X[1], b.X[2]);
      for (const o of vid) { const p = cast[o[0]]; poz.push(p, i, o[1], o[2]); vidi[p]++; }
    }
    useky.forEach((u, i) => { for (let p = u.od; p <= u.po; p++) usekKlice[p] = i; });
    const pouzite = new Set(cast), K = { f: r.K.f, k1: r.K.k1, cx: r.K.cx, cy: r.K.cy, w: s.w, h: s.h };
    const klice = ver.map((k, p) => ({ snimek: S.klice[k].i, cas: S.klice[k].cas, registrovan: !!kamery[p], usek: usekKlice[p], bodu: vidi[p] }));
    const body = Float32Array.from(xyz), pozorovani = Float32Array.from(poz), registrovano = kamery.filter(Boolean).length;
    d = { K, kam: kamery, pyr, body: seznam, w: s.w, h: s.h };
    st = null;   // sledovač a stopy už nejsou potřeba
    posli({
      typ: 'hotovo', w: s.w, h: s.h, K, kamery, klice, body, poz: pozorovani,
      kvalita: { rmse: r.chyba(), registrovano, celkem: m, bodu: seznam.length, f: K.f, f0: s.f0 },
      useky: useky.map(u => ({ od: u.od, po: u.po, casOd: klice[u.od].cas, casDo: klice[u.po].cas, klicu: u.po - u.od + 1, pouzit: pouzite.has(u.od) })),
      mosty, ms: { sledovani: s.msSled, mosty: tMosty, rekonstrukce: ted() - t0 - tMosty },
    }, [body.buffer, pozorovani.buffer]);
  }

  // Rekonstrukce jedné části (čísla klíčových snímků vzestupně). Mezi kroky pouští ke slovu zprávy.
  async function sestavCast(s, cast, moje) {
    const S = s.S, cislo = new Int32Array(S.klice.length).fill(-1), stopy = new Map();
    cast.forEach((p, q) => { cislo[s.verejne[p]] = q; });
    for (const poz of S.stopy.values()) { const q = []; for (const o of poz) if (cislo[o[0]] >= 0) q.push([cislo[o[0]], o[1], o[2]]); if (q.length >= 2) stopy.set(stopy.size, q); }
    const it = spocitej({ w: s.w, h: s.h, stopy, klicu: cast.length, pyr: cast.map(p => S.klice[s.verejne[p]].P), f0: s.f0 });
    for (;;) {
      const v = it.next(); if (v.done) return v.value;
      const { faze, podil, bodu } = v.value;
      if (faze !== 'start' && faze !== 'hotovo') posli({ typ: 'prubeh', faze, podil, bodu, registrovano: faze === 'polohy' ? Math.round(podil * cast.length) : undefined });
      await pauza(); if (moje !== beh) return { chyba: 'zruseno' };
    }
  }

  function obnov(z) {
    beh++; st = null;
    const body = []; for (let i = 0; i + 2 < z.body.length; i += 3) body.push([z.body[i], z.body[i + 1], z.body[i + 2]]);
    d = { K: { ...z.K, w: z.w, h: z.h }, kam: z.kamery.map(k => k ? { R: Array.from(k.R), t: Array.from(k.t) } : null), pyr: new Array(z.kamery.length).fill(null), body, w: z.w, h: z.h, obnova: true };
  }
  function obraz(z) {
    if (!d?.obnova || !(z.seda instanceof Uint8Array) || z.seda.length !== d.w * d.h || !d.kam[z.klic]) return chyba('vypocet', { podrobnosti: 'obraz klíčového snímku nesedí k uložené rekonstrukci' });
    d.pyr[z.klic] = pyramida(z.seda, d.w, d.h, 5);
    posli({ typ: 'obrazOk', klic: z.klic });
  }

  const neni = (id, kod) => posli({ typ: 'bodVysl', id, chyba: kod, text: TEXTY[kod] });
  const pouzitelny = k => Number.isInteger(k) && k >= 0 && k < d.kam.length && d.kam[k] && d.pyr[k];
  const uvnitr = (u, v) => Number.isFinite(u) && Number.isFinite(v) && u >= OKRAJ && v >= OKRAJ && u <= d.w - 1 - OKRAJ && v <= d.h - 1 - OKRAJ;
  function bod(z) {
    if (!d || d.obnova) return neni(z.id, 'neni-hotovo');
    if (!pouzitelny(z.klic)) return neni(z.id, 'neregistrovan');
    if (!uvnitr(z.u, z.v)) return neni(z.id, 'okraj');
    const r = najdiBod(d, z.klic, z.u, z.v);
    if (r.chyba || !r.X.every(Number.isFinite)) return neni(z.id, r.chyba || 'nenalezeno');
    posli({ typ: 'bodVysl', id: z.id, X: r.X, sigma: r.sigma, skore: r.skore, uhel: r.uhel, chyba_px: r.chyba_px, poz: [[z.klic, z.u, z.v], ...r.poz] });
  }
  function bod2(z) {
    if (!d || d.obnova) return neni(z.id, 'neni-hotovo');
    const vse = Array.isArray(z.poz) ? z.poz : [], poz = vse.filter(p => Array.isArray(p) && d.kam[p[0]] && Number.isFinite(p[1]) && Number.isFinite(p[2]));
    if (poz.length < vse.length) return neni(z.id, 'neregistrovan');
    if (new Set(poz.map(p => p[0])).size < 2) return neni(z.id, 'malo-snimku');
    const r = bodZeSnimku(d, poz);
    if (r.chyba || !r.X.every(Number.isFinite)) return neni(z.id, r.chyba || 'nenalezeno');
    // bod za některou z kamer = označená místa si neodpovídají
    if (poz.some(p => !promitni(d.K, d.kam[p[0]], r.X))) return neni(z.id, 'nenalezeno');
    posli({ typ: 'bodVysl', id: z.id, X: r.X, sigma: r.sigma, uhel: r.uhel, chyba_px: r.chyba_px, poz, pozor: r.uhel < 2 ? TEXTY['maly-uhel'] : undefined });
  }
  function hlavniSmery(z) {
    if (!d || d.obnova) return posli({ typ: 'smeryVysl', id: z.id, chyba: 'neni-hotovo', text: TEXTY['neni-hotovo'] });
    const r = smery(d, z.gravitace || null);
    posli({ typ: 'smeryVysl', id: z.id, z: r.z, x: r.x, jistota: r.jistota });
  }

  return function prijmi(z) {
    try {
      switch (z?.typ) {
        case 'start': return start(z);
        case 'snimek': return snimek(z);
        case 'konec': sestav().catch(e => { console.error(e); st = null; chyba('vypocet', { podrobnosti: String(e?.stack || e) }); }); return;
        case 'obnov': return obnov(z);
        case 'obraz': return obraz(z);
        case 'obnovKonec': if (d) d.obnova = false; return posli({ typ: 'obnoveno', klicu: d ? d.pyr.filter(Boolean).length : 0 });
        case 'bod': return bod(z);
        case 'bod2': return bod2(z);
        case 'smery': return hlavniSmery(z);
        case 'zrus': beh++; st = null; d = null; return posli({ typ: 'zruseno' });
      }
    } catch (e) {
      console.error(e);
      if (z?.typ === 'bod' || z?.typ === 'bod2') neni(z.id, 'vypocet');
      else if (z?.typ === 'smery') posli({ typ: 'smeryVysl', id: z.id, chyba: 'vypocet', text: TEXTY.vypocet });
      else chyba('vypocet', { podrobnosti: String(e?.stack || e) });
    }
  };
}

// Ve workeru se jádro rovnou napojí na zprávy; při importu do stránky se nestane nic.
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const prijmi = vytvorJadro((z, prenos) => self.postMessage(z, prenos || []));
  self.onmessage = e => prijmi(e.data);
  self.postMessage({ typ: 'pripraven' });
}
