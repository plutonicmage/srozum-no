// Měření z videa – část na hlavním vlákně: čte snímky z videa, předává je pracovníkovi (pracovnik.js),
// hlásí průběh a vrací „měření": objekt, na kterém se ťukáním do snímků zjišťují 3D body.
//
//   import { zpracujVideo, obnovMereni, seznamMereni, smazMereni, infoVidea } from './video.js';
//
// zpracujVideo(soubor, volby) → Promise<mereni>
//   soubor   File nebo Blob s videem (pro zkoušky i adresa jako text)
//   volby    naPrubeh({ faze, podil, text, … })  faze: 'otevirani' | 'cteni' | 'polohy' | 'zpresneni' | 'hotovo';
//                                              podil 0..1 za celé zpracování (jen roste), text česky pro uživatele;
//                                              při čtení navíc cas, delka (s), snimku, klicu, bodu
//            naSnimek({ platno, body, w, h, klic, cas, klicu, bodu })   živý náhled: právě vyhodnocený snímek (canvas)
//                                              a sledované body [x, y, …] v bodech w×h. Plátno se hned znovu použije –
//                                              co z něj chcete, překreslete si rovnou v této funkci.
//            signal       AbortSignal – zrušení. Čtení i výpočet skončí okamžitě, paměť se uvolní, Promise skončí { kod: 'zruseno' }.
//            maxStrana    delší strana snímku pro výpočet v bodech (640)
//            fps          kolik snímků na vteřinu videa se čte (10)
//            f0           odhad ohniska jako násobek delší strany snímku: hlavní fotoaparát iPhonu 0,8 (výchozí),
//                         širokoúhlý 0,5× asi 0,36. Přesná hodnota se dopočítá z videa.
//            maxObraz     delší strana uložených obrázků klíčových snímků (1280)
//            maxDelka     nejvýš tolik vteřin videa se zpracuje (120); zbytek se vynechá a mereni.upozorneni to řekne
//            od           od které vteřiny videa začít (0) – pro další část dlouhého videa
//            zpusob       'prehravani' | 'skoky' – jinak se zvolí sám (viz níže)
//   Chyba: Error s vlastnostmi { kod, text }; text je česká věta pro uživatele, co se stalo a co s tím.
//   kod: 'zruseno' | 'nejde-prehrat' | 'cteni' | 'male' | 'kratke' | 'malo-bodu' | 'malo-pohybu' | 'jen-otaceni' | 'nesestaveno' | 'vypocet'
//
// mereni = {
//   id, vytvoreno,
//   w, h                    rozměr snímku, ze kterého se počítalo. „Body snímku" u, v níže jsou v něm; střed levého horního bodu je (0, 0).
//   K                       { f, k1, cx, cy, w, h } – ohnisko, zkreslení a střed objektivu v bodech snímku
//   kamery                  [{ R: [9 čísel po řádcích], t: [3] } | null] pro každý klíčový snímek; Xkamera = R·X + t, null = nezařazen
//   klice                   [{ obraz: Blob (JPEG), w, h (rozměr obrázku), meritko (bodů obrázku na bod snímku),
//                              cas (s ve videu), snimek, registrovan, usek, bodu (kolik bodů mračna je na něm vidět) }]
//   body                    Float32Array [x, y, z, …] – řídké mračno bodů
//   poz                     Float32Array [klic, bod, u, v, …] – kde je který bod mračna na kterém snímku vidět
//   kvalita                 { rmse (odchylka v bodech snímku), registrovano, celkem, bodu, f, f0 }
//   useky, mosty            souvislé úseky sledování a místa, kde se podařilo navázat přes přerušení (viz pracovnik.js)
//   zdroj                   { nazev, delka, sirka, vyska, od, zpracovano (do které vteřiny), snimku, zkraceno, nedocteno, zpusob, vlakno }
//   casy                    { cteni, sledovani, rekonstrukce, celkem } v ms
//   upozorneni              [česká věta, …] – co uživatel potřebuje vědět (zkrácené video, přerušené sledování, nezařazené snímky)
//   data                    cokoli, co jste si k měření uložili přes uloz(id, { data })
//   zive                    false po zrus() nebo když výpočetní část spadla
//   bod(klic, u, v)         → Promise<{ X: [x, y, z], sigma, skore, uhel, chyba_px, poz } | { chyba, text }>
//                             3D poloha místa, na které uživatel ťukl ve snímku `klic`. sigma = odhad nejistoty polohy
//                             v jednotkách modelu. Nikdy neskončí chybou – když bod najít nejde, vrátí { chyba, text }.
//   bodNaObrazu(klic, x, y) totéž, ale x, y jsou v bodech obrázku klice[klic].obraz měřené od jeho levého horního ROHU
//   bod2(poz)               → stejný výsledek; bod označený ručně ve dvou a více snímcích, poz = [[klic, u, v], …]
//   smery(gravitace?)       → Promise<{ z: [3] svislice, x: [3] | null směr stěn, jistota } | { chyba, text }>
//   promitni(X, klic)       → [u, v] | null   kde je bod X vidět na snímku (null = snímek nezařazen nebo bod za kamerou)
//   promitniNaObraz(X, klic)→ [x, y] | null   totéž v bodech obrázku od levého horního rohu (pro kreslení přes obrázek)
//   naAnalyzu(klic, x, y)   → [u, v],  naObraz(klic, u, v) → [x, y]    převody mezi obrázkem a snímkem pro výpočet
//   uloz(id?, { nazev, data, naPrubeh }) → Promise<{ id, trvale, velikost }>   uloží do skladu 'skeny' (K, kamery, mračno, obrázky).
//                             trvale = false: prohlížeč trvalé úložiště nedovolil, vydrží jen do zavření stránky.
//                             Opakované uložení pod stejným id přepíše jen údaje (nazev, data), obrázky už ne.
//   zrus()                  zavře měření a uvolní výpočetní část; další dotazy vrací { chyba: 'zavreno' }
// }
// POZOR: model nemá měřítko. Souřadnice X i sigma jsou v jednotkách, které s metry nesouvisí – délky z něj dostanete,
// až když uživatel zadá aspoň jednu skutečně změřenou vzdálenost mezi dvěma body (metr, laser).
//
// obnovMereni(id, { naPrubeh, signal }) → Promise<mereni>   načte uložené měření; pyramidy pro hledání bodů se znovu
//                             postaví z uložených obrázků, video už není potřeba. Také jako zpracujVideo.obnov(id).
// seznamMereni() → Promise<[{ id, nazev, vytvoreno, ulozeno, klicu, registrovano, delka, velikost }]>   bez načítání obrázků
// smazMereni(id) → Promise
// infoVidea(soubor) → Promise<{ delka (s, null = neznámá), sirka, vyska, naVysku }>   než se uživateli nabídne zpracování
//
// Čtení snímků. A) přehrávání: video běží zrychleně a každý zobrazený snímek ohlásí requestVideoFrameCallback;
// rychlost se řídí tím, co stíhá výpočet, a když nestíhá, video se pozastaví. B) skoky: nastavuje se currentTime
// a čeká se na 'seeked' (s hlídáním a opakováním). B se použije, když prohlížeč A neumí (Safari před 15.4),
// když se video nesmí samo spustit (úsporný režim iPhonu) nebo když přehrávání přestane dodávat snímky.
// V obou případech na výpočet čekají nejvýš tři snímky najednou.
import { sedaZRGBA } from './sledovani.js';
import { promitni as promitniBod } from './sfm.js';
import * as ulo from './uloziste.js';

const SKLAD = 'skeny', SEZNAM = '#mereni-z-videa', TYP = 'mereni-z-videa';
const MAX_CEKA = 3;    // tolik snímků smí nejvýš čekat na pracovníka
const TOL = 0.004;     // s – o tolik smí být snímek dřív, než na něj podle rozpisu přijde řada

const T = {
  'zruseno': 'Zpracování videa bylo zrušeno.',
  'nejde-prehrat': 'Tohle video se tady nedá přehrát. Zkuste ho zpracovat přímo v iPhonu v Safari, nebo ho převeďte do formátu MP4 (H.264).',
  'cteni': 'Video se nepodařilo přečíst. Zkuste to znovu; když to nepomůže, natočte ho prosím ještě jednou.',
  'cteni-sporic': 'Video se nepodařilo přečíst. Máte-li v telefonu zapnutý úsporný režim baterie, vypněte ho a zkuste to znovu.',
  'male': 'Video má moc malé rozlišení. Natočte ho prosím v běžné kvalitě.',
  'kratke': 'Video je moc krátké. Natočte aspoň deset vteřin pomalé chůze po místnosti.',
  'vypocet': 'Výpočet se nepovedl. Zkuste to prosím znovu, případně s kratším videem.',
  'pad': 'Výpočetní část přestala odpovídat. Otevřete měření znovu.',
  'zavreno': 'Toto měření už je zavřené.',
  'nenalezeno': 'Uložené měření se nenašlo.',
  'neuplne': 'Uložené měření je poškozené a nejde otevřít. Zpracujte prosím video znovu.',
  'malo-mista': 'V úložišti prohlížeče není dost místa, měření se neuložilo. Smažte stará měření nebo uvolněte místo v telefonu.',
  'neulozeno': 'Měření se nepodařilo uložit – v úložišti prohlížeče nejspíš došlo místo.',
};
const chyba = (kod, text = T[kod] || T.vypocet, dalsi) => Object.assign(new Error(text), { kod, text }, dalsi);
const pockej = ms => new Promise(ok => setTimeout(ok, ms));
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const noveId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- pracovník ----------
// Vrací hned rozhraní { posli(z, prenos), ukonci(), naZpravu, naPad, vlakno, pripraven: Promise }.
// vlakno = false: worker nejde spustit a stejné jádro běží ve stránce (funguje, ale stránka při výpočtu tuhne).
function spustPracovnika() {
  const p = { vlakno: true, naZpravu: null, naPad: null, posli() { }, ukonci() { } };
  let w = null, konec = false, rozhodnuto = false, cas = 0;
  p.ukonci = () => { konec = true; clearTimeout(cas); try { w?.terminate(); } catch { /* už neběží */ } w = null; p.posli = () => { }; };
  p.pripraven = new Promise((hotovo, zle) => {
    const veStrance = async () => {
      if (rozhodnuto) return; rozhodnuto = true; clearTimeout(cas);
      try { w?.terminate(); } catch { /* nenaběhl */ } w = null; p.vlakno = false;
      try {
        const { vytvorJadro } = await import('./pracovnik.js'), tam = new MessageChannel(), zpet = new MessageChannel();
        // zprávy jdou přes kanály, aby se chovaly stejně jako u workeru (předání bufferů, doručení až po návratu)
        const prijmi = vytvorJadro((z, prenos) => { if (!konec) zpet.port1.postMessage(z, prenos || []); });
        tam.port2.onmessage = e => { if (!konec) prijmi(e.data); };
        zpet.port2.onmessage = e => { if (!konec) p.naZpravu?.(e.data); };
        p.posli = (z, prenos) => tam.port1.postMessage(z, prenos || []);
        p.ukonci = () => { if (konec) return; konec = true; try { prijmi({ typ: 'zrus' }); } catch { /* nic neběželo */ } for (const k of [tam.port1, tam.port2, zpet.port1, zpet.port2]) k.close(); p.posli = () => { }; };
        if (konec) { konec = false; p.ukonci(); }
        hotovo();
      } catch (e) { zle(chyba('vypocet', T.vypocet, { podrobnosti: String(e?.message || e) })); }
    };
    try {
      w = new Worker(new URL('./pracovnik.js', import.meta.url), { type: 'module' });
      w.onmessage = e => {
        if (rozhodnuto) { if (!konec) p.naZpravu?.(e.data); return; }
        if (e.data?.typ !== 'pripraven') return;
        rozhodnuto = true; clearTimeout(cas);
        const ww = w; p.posli = (z, prenos) => ww.postMessage(z, prenos || []);
        hotovo();
      };
      w.onerror = e => { e.preventDefault?.(); if (!rozhodnuto) veStrance(); else if (!konec) p.naPad?.(e); };
      cas = setTimeout(veStrance, 8000);   // worker se neozval (nepodporované moduly ve workeru apod.)
    } catch { veStrance(); }
  });
  p.pripraven.catch(() => { });
  return p;
}

// ---------- video ----------
// Vrací hned { v, zavri(), pripraveno: Promise } – zavřít jde i během načítání. Po načtení je známá delka (s) nebo null.
function otevriVideo(zdroj) {
  const v = document.createElement('video'), o = { v, delka: null, zavri() { }, pripraveno: null };
  let url = null, zavreno = false;
  try { url = typeof zdroj === 'string' ? zdroj : URL.createObjectURL(zdroj); }
  catch { o.pripraveno = Promise.reject(chyba('nejde-prehrat')); o.pripraveno.catch(() => { }); return o; }
  v.muted = v.defaultMuted = true; v.playsInline = true; v.preload = 'auto'; v.disableRemotePlayback = true; v.tabIndex = -1;
  for (const a of ['muted', 'playsinline', 'webkit-playsinline']) v.setAttribute(a, '');
  v.setAttribute('aria-hidden', 'true');
  // ne display:none a ne mimo obrazovku – neviditelnému videu Safari snímky nedodává a samo ho zastavuje
  v.style.cssText = 'position:fixed;left:0;top:0;width:8px;height:8px;opacity:.01;pointer-events:none;z-index:-1';
  o.zavri = () => {
    if (zavreno) return; zavreno = true;
    try { v.pause(); } catch { /* nehrálo */ }
    v.removeAttribute('src'); try { v.load(); } catch { /* už je pryč */ }
    v.remove(); if (typeof zdroj !== 'string') URL.revokeObjectURL(url);
  };
  o.pripraveno = (async () => {
    await new Promise((ok, zle) => {
      const cas = setTimeout(() => zle(chyba('nejde-prehrat')), 20000);
      v.addEventListener('loadedmetadata', () => { clearTimeout(cas); ok(); }, { once: true });
      v.addEventListener('error', () => { clearTimeout(cas); zle(chyba('nejde-prehrat', T['nejde-prehrat'], { podrobnosti: v.error?.message || '' })); }, { once: true });
      document.body.append(v); v.src = url;
    });
    if (!v.videoWidth || !v.videoHeight) throw chyba('nejde-prehrat');
    o.delka = await zjistiDelku(v, () => zavreno);
  })();
  o.pripraveno.catch(() => { });
  return o;
}

// Některá videa (záznam z prohlížeče, přenos) neznají svou délku, dokud se nepřeskočí na konec
async function zjistiDelku(v, zavreno) {
  const zname = () => Number.isFinite(v.duration) && v.duration > 0;
  if (zname()) return v.duration;
  try { v.currentTime = 1e8; } catch { return null; }
  for (const t0 = performance.now(); !zname() && !zavreno() && performance.now() - t0 < 4000;) await pockej(80);
  await new Promise(ok => {
    const k = () => { clearTimeout(c); v.removeEventListener('seeked', k); ok(); }, c = setTimeout(k, 3000);
    v.addEventListener('seeked', k);
    try { v.currentTime = 0; } catch { k(); }
  });
  return zname() ? v.duration : null;
}

export async function infoVidea(soubor) {
  const vid = otevriVideo(soubor);
  try { await vid.pripraveno; const { videoWidth: sirka, videoHeight: vyska } = vid.v; return { delka: vid.delka, sirka, vyska, naVysku: vyska > sirka }; }
  finally { vid.zavri(); }
}

// Rozměr snímku pro výpočet (w, h) a obrázku pro uživatele (dw, dh); video se nikdy nezvětšuje
function rozmery(vw, vh, maxStrana, maxObraz) {
  const delsi = Math.max(vw, vh), ka = Math.min(1, maxStrana / delsi), ko = Math.min(1, Math.max(maxObraz, maxStrana) / delsi);
  return { w: Math.round(vw * ka), h: Math.round(vh * ka), dw: Math.round(vw * ko), dh: Math.round(vh * ko) };
}

// ---------- zpracování videa ----------
export async function zpracujVideo(soubor, volby = {}) {
  const o = { maxStrana: 640, fps: 10, maxObraz: 1280, maxDelka: 120, maxKlicu: 300, od: 0, kvalita: 0.85 };
  for (const [k, v] of Object.entries(volby || {})) if (v != null) o[k] = v;
  o.fps = Math.min(30, Math.max(2, +o.fps || 10)); o.maxStrana = Math.min(1280, Math.max(240, Math.round(+o.maxStrana || 640)));
  o.maxObraz = Math.min(2560, Math.max(o.maxStrana, Math.round(+o.maxObraz || 1280))); o.maxDelka = +o.maxDelka > 0 ? +o.maxDelka : 120;
  const t0 = performance.now(), casy = { cteni: 0, sledovani: 0, rekonstrukce: 0, celkem: 0 }, platna = [];
  let zije = true, odmitni, podil = 0, posledniHlaseni = 0;
  const konec = new Promise((_, zle) => { odmitni = zle; }); konec.catch(() => { });
  const cekej = p => Promise.race([p, konec]);          // každé čekání skončí hned, jakmile přijde zrušení nebo chyba
  const naZruseni = () => odmitni(chyba('zruseno'));
  const hlas = (faze, kolik, text, dalsi, hned = true) => {
    const ted = performance.now(); if (!zije || !o.naPrubeh || (!hned && ted - posledniHlaseni < 90)) return;
    posledniHlaseni = ted; podil = Math.max(podil, Math.min(1, kolik));
    try { o.naPrubeh({ faze, podil, text, ...dalsi }); } catch (e) { console.error(e); }
  };
  if (o.signal?.aborted) throw chyba('zruseno');
  o.signal?.addEventListener('abort', naZruseni, { once: true });
  const prac = spustPracovnika(), vid = otevriVideo(soubor);
  try {
    hlas('otevirani', 0, 'Otevírám video');
    await cekej(Promise.all([prac.pripraven, vid.pripraveno]));
    const v = vid.v, delka = vid.delka, R = rozmery(v.videoWidth, v.videoHeight, o.maxStrana, o.maxObraz);
    if (Math.min(R.w, R.h) < 120) throw chyba('male');
    const od = Math.max(0, +o.od || 0), limit = Math.min(delka ?? Infinity, od + o.maxDelka);
    if (delka != null && delka - od < 1) throw chyba('kratke');
    const platno = (w, h, hladke) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { alpha: false, willReadFrequently: true }); if (!x) throw chyba('vypocet');
      if (hladke) x.imageSmoothingQuality = 'high';
      const p = { c, x }; platna.push(p); return p;
    };
    const maly = platno(R.w, R.h), volna = Array.from({ length: MAX_CEKA + 1 }, () => platno(R.dw, R.dh, true));
    const ceka = new Map(), klice = [];
    let snimku = 0, klicu = 0, bodu = 0, kodovani = 0, vynechano = 0, zpracovano = od, dalsi = od, dost = false, nedocteno = false, sporic = false;
    let msSled = 60, msVezmi = 4, posledniPotvrzeni = performance.now(), naUvolneni = null, naDost = null, uvolneno = null, vseHotovo = null, naHotovo = null;
    const muzu = () => volna.length > 0 && ceka.size < MAX_CEKA;
    const uvolni = pl => {
      volna.push(pl);
      if (uvolneno && muzu()) { const f = uvolneno; uvolneno = null; f(); }
      if (vseHotovo && !ceka.size && !kodovani) { const f = vseHotovo; vseHotovo = null; f(); }
      naUvolneni?.();
    };
    const hlasCteni = hned => {
      const cast = Number.isFinite(limit) ? (zpracovano - od) / Math.max(1e-3, limit - od) : 1 - Math.exp(-(zpracovano - od) / 60);
      hlas('cteni', 0.5 * cast, Number.isFinite(limit) ? `Čtu video (${mmss(zpracovano)} z ${mmss(limit)})` : `Čtu video (${mmss(zpracovano)})`, { cas: zpracovano, delka: Number.isFinite(limit) ? limit : null, snimku, klicu, bodu }, hned);
    };

    // Sejme právě zobrazený snímek videa: velký obrázek si nechá pro případ, že z něj bude klíčový snímek, zmenšený pošle ke sledování
    function vezmi(cas) {
      const t = performance.now(), pl = volna.pop();
      pl.x.drawImage(v, 0, 0, R.dw, R.dh);
      maly.x.drawImage(pl.c, 0, 0, R.dw, R.dh, 0, 0, R.w, R.h);
      const seda = sedaZRGBA(maly.x.getImageData(0, 0, R.w, R.h).data, R.w, R.h), i = snimku++;
      ceka.set(i, { pl, cas }); zpracovano = cas;
      prac.posli({ typ: 'snimek', i, cas, seda }, [seda.buffer]);
      msVezmi += 0.2 * (performance.now() - t - msVezmi);
    }
    function potvrzeno(z) {
      const p = ceka.get(z.i); if (!p) return;
      ceka.delete(z.i); posledniPotvrzeni = performance.now();
      klicu = z.klicu; bodu = z.bodu; casy.sledovani += z.ms; msSled += 0.2 * (z.ms - msSled);
      if (z.klic) {
        const zaznam = klice[z.cislo] = { obraz: null, w: R.dw, h: R.dh };
        kodovani++;
        p.pl.c.toBlob(b => {
          kodovani--; if (!zije) return;
          if (!b) return odmitni(chyba('vypocet', T.vypocet, { podrobnosti: 'obrázek klíčového snímku se nepodařilo vytvořit' }));
          zaznam.obraz = b; uvolni(p.pl);
        }, 'image/jpeg', o.kvalita);
      }
      if (o.naSnimek) try { o.naSnimek({ platno: p.pl.c, body: z.body, w: R.w, h: R.h, klic: z.klic, cas: p.cas, klicu, bodu }); } catch (e) { console.error(e); }
      if (!z.klic) uvolni(p.pl);
      hlasCteni(false);
      if (klicu >= o.maxKlicu && !dost) { dost = true; naDost?.(); }
    }
    prac.naZpravu = z => {
      if (!zije) return;
      if (z.typ === 'sledovani') potvrzeno(z);
      else if (z.typ === 'prubeh') hlasVypocet(z);
      else if (z.typ === 'hotovo') naHotovo?.(z);
      else if (z.typ === 'chyba') odmitni(chyba(z.kod, z.text, { podrobnosti: z.podrobnosti }));
    };
    prac.naPad = e => odmitni(chyba('vypocet', T.vypocet, { podrobnosti: String(e?.message || 'pracovník spadl') }));
    const hlasVypocet = z => {
      if (z.faze === 'polohy') hlas('polohy', 0.5 + 0.3 * z.podil, z.registrovano ? `Hledám polohy kamery (${z.registrovano} z ${klicu})` : 'Hledám polohy kamery');
      else if (z.faze === 'vyrovnani') hlas('zpresneni', 0.8, 'Zpřesňuji');
      else if (z.faze === 'smycky') hlas('zpresneni', 0.9 + 0.09 * z.podil, 'Zpřesňuji');
    };
    // výpočet, který se zasekl, nesmí čtení držet donekonečna
    const pojistka = setInterval(() => { if (ceka.size && performance.now() - posledniPotvrzeni > 60000) odmitni(chyba('vypocet')); }, 5000);

    // Skok na čas t. Safari občas 'seeked' nepošle nebo skok tiše zahodí – proto hlídání a opakování.
    const skoc = t => new Promise(ok => {
      let pokus = 0, cil = t, zacatek = 0, hotovo = false;
      const dokonci = vysl => { if (hotovo) return; hotovo = true; clearInterval(hlidac); v.removeEventListener('seeked', naSeeked); ok(vysl); };
      const naSeeked = () => dokonci(true);
      const zkus = () => { zacatek = performance.now(); cil = t + pokus * 0.0004; try { v.currentTime = cil; } catch { dokonci(false); } };
      const hlidac = setInterval(() => {
        if (!zije) return dokonci(false);
        const trva = performance.now() - zacatek;
        if (!v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - cil) < 0.05 && trva > 250) return dokonci(true);
        if (trva > (v.seeking ? 8000 : 1500)) { if (++pokus > 2) dokonci(false); else zkus(); }
      }, 125);
      v.addEventListener('seeked', naSeeked); zkus();
    });
    // po skoku ještě chvilku počkat, než prohlížeč nový snímek opravdu vykreslí
    const vykresleno = () => new Promise(ok => { let h = false; const k = () => { if (!h) { h = true; ok(); } }; requestAnimationFrame(k); setTimeout(k, 50); });

    // A) přehrávání. Skončí 'konec' (video došlo), nebo 'skoky' (přehrávání nejde, pokračovat způsobem B od času `dalsi`).
    const ctiPrehravanim = () => new Promise((ok, zle) => {
      let hotovo = false, stoji = false, posledni = performance.now(), probuzeno = false, rychlost = 1, strop = Math.min(4, 40 / o.fps), mezer = 0, predchozi = -1, odZmeny = 0;
      const dokonci = (vysl, e) => {
        if (hotovo) return; hotovo = true; clearInterval(hlidac); naUvolneni = naDost = null;
        v.removeEventListener('ended', naKonec); v.removeEventListener('error', naChybu); document.removeEventListener('visibilitychange', naViditelnost);
        try { v.pause(); } catch { /* nehrálo */ }
        e ? zle(e) : ok(vysl);
      };
      const hraj = () => {
        try { v.play()?.catch(e => { if (hotovo || e?.name === 'AbortError') return; if (e?.name === 'NotAllowedError') sporic = true; dokonci('skoky'); }); }
        catch { dokonci('skoky'); }
      };
      const naKonec = () => dokonci('konec');
      const naChybu = () => { if (snimku >= 30) { nedocteno = true; dokonci('konec'); } else dokonci(null, chyba('cteni')); };
      const naViditelnost = () => { posledni = performance.now(); if (!document.hidden && !stoji && !hotovo && v.paused) hraj(); };
      const snimek = (_, meta) => {
        if (hotovo || !zije) return;
        const t = meta.mediaTime; posledni = performance.now(); probuzeno = false;
        if (t >= limit - 1e-3 || dost) return dokonci('konec');
        if (!stoji && predchozi >= 0 && t - predchozi > 1.5 / o.fps) mezer++;   // prohlížeč snímky přeskakuje – hraje se moc rychle
        predchozi = t;
        if (t + TOL >= dalsi) {
          if (muzu()) {
            try { vezmi(t); } catch (e) { return dokonci(null, chyba('cteni', T.cteni, { podrobnosti: String(e?.message || e) })); }
            dalsi = (Math.floor((t + TOL) * o.fps + 1e-6) + 1) / o.fps; odZmeny++;
          } else vynechano++;
          if ((ceka.size >= 2 || !volna.length) && !stoji) { stoji = true; v.pause(); }   // brzdit dřív, než dojde místo
        }
        if (odZmeny >= 8) {   // rychlost podle toho, kolik snímků za vteřinu výpočet zvládá
          odZmeny = 0; if (mezer >= 3) strop = Math.max(1, rychlost - 0.5); mezer = 0;
          const chci = Math.max(0.5, Math.min(strop, Math.floor(0.85 * 1000 / ((msSled + msVezmi) * o.fps) * 4) / 4));
          if (chci !== rychlost) { rychlost = chci; try { v.playbackRate = chci; } catch { /* prohlížeč tu rychlost neumí */ } }
        }
        v.requestVideoFrameCallback(snimek);
      };
      naUvolneni = () => { if (stoji && !hotovo && ceka.size <= 1 && volna.length >= 2) { stoji = false; posledni = performance.now(); hraj(); } };
      naDost = () => dokonci('konec');
      const hlidac = setInterval(() => {
        if (hotovo) return;
        if (v.ended) return dokonci('konec');
        if (stoji || document.hidden) { posledni = performance.now(); return; }   // stojí schválně, nebo je stránka na pozadí
        const ticho = performance.now() - posledni;
        if (ticho > 6000) dokonci('skoky');
        else if (ticho > 2500 && !probuzeno) { probuzeno = true; hraj(); }
      }, 500);
      v.addEventListener('ended', naKonec); v.addEventListener('error', naChybu); document.addEventListener('visibilitychange', naViditelnost);
      const zacni = () => { if (hotovo) return; try { v.playbackRate = rychlost; } catch { /* zůstane 1 */ } v.requestVideoFrameCallback(snimek); hraj(); };
      if (od > 0.01) skoc(od).then(zacni); else zacni();
    });

    // B) skoky po 1/fps
    const ctiSkoky = async () => {
      let spatne = 0;
      try { v.pause(); } catch { /* nehrálo */ }
      // iPhone po skoku nic nevykreslí, dokud se video aspoň jednou nerozběhlo
      try { await cekej(Promise.race([v.play().then(() => v.pause()), pockej(1500)])); } catch (e) { if (e?.kod) throw e; if (e?.name === 'NotAllowedError') sporic = true; }
      for (let k = Math.ceil(dalsi * o.fps - 1e-6); ; k++) {
        const t = k / o.fps;
        if (t >= limit - 1e-3 || dost) break;
        if (!muzu()) await cekej(new Promise(ok => { uvolneno = ok; }));
        const ok = await cekej(skoc(t + 0.001));
        if (delka == null && (v.ended || v.currentTime < t - 0.2)) break;   // u videa bez známé délky se konec pozná tak, že skok nedoskočí
        if (!ok || v.error) {
          if (++spatne < 4 && !v.error) continue;
          if (snimku >= 30) { nedocteno = true; break; }
          throw chyba(sporic ? 'cteni-sporic' : 'cteni', undefined, { kod: 'cteni' });
        }
        spatne = 0;
        await cekej(vykresleno());
        vezmi(t); dalsi = (k + 1) / o.fps;
      }
    };

    const tCteni = performance.now();
    prac.posli({ typ: 'start', w: R.w, h: R.h, f0: !(o.f0 > 0) ? undefined : o.f0 < 10 ? o.f0 * Math.max(R.w, R.h) : +o.f0 });
    hlasCteni(true);
    let zpusob = o.zpusob === 'skoky' || typeof v.requestVideoFrameCallback !== 'function' ? 'skoky' : 'prehravani', prepnuto = false;
    if (zpusob === 'prehravani' && await cekej(ctiPrehravanim()) === 'skoky') { zpusob = 'skoky'; prepnuto = true; }
    if (zpusob === 'skoky' && !dost) await ctiSkoky();
    if (ceka.size || kodovani) await cekej(new Promise(ok => { vseHotovo = ok; }));
    clearInterval(pojistka);
    casy.cteni = performance.now() - tCteni;
    const sirka = v.videoWidth, vyska = v.videoHeight;
    vid.zavri(); for (const p of platna) p.c.width = p.c.height = 0;   // paměť pláten vrátit hned, iPhone jí má málo

    hlas('polohy', 0.5, 'Hledám polohy kamery');
    const tRek = performance.now();
    const d = await cekej(new Promise(ok => { naHotovo = ok; prac.posli({ typ: 'konec' }); }));
    casy.rekonstrukce = performance.now() - tRek; casy.celkem = performance.now() - t0;
    if (klice.length !== d.klice.length || klice.some(k => !k?.obraz)) throw chyba('vypocet', T.vypocet, { podrobnosti: 'obrázky klíčových snímků nesouhlasí s výpočtem' });

    const zkraceno = dost || (delka != null && limit < delka - 0.5);
    const zdroj = { nazev: typeof soubor === 'string' ? soubor.split('/').pop() : soubor?.name || null, delka, sirka, vyska, od, zpracovano, snimku, vynechano, zkraceno, nedocteno, zpusob, prepnuto, vlakno: prac.vlakno };
    const m = vytvorMereni(prac, d, klice, { id: noveId(), vytvoreno: Date.now(), zdroj, casy, upozorneni: upozorneni(d, zdroj, dost), data: null });
    hlas('hotovo', 1, 'Hotovo');
    return m;
  } catch (e) {
    prac.ukonci();
    throw e?.kod ? e : chyba('vypocet', T.vypocet, { podrobnosti: String(e?.stack || e) });
  } finally {
    zije = false; o.signal?.removeEventListener('abort', naZruseni);
    vid.zavri(); for (const p of platna) p.c.width = p.c.height = 0;
  }
}

// Věty pro uživatele o tom, co se při zpracování stalo jinak, než čeká
function upozorneni(d, zdroj, mocKlicu) {
  const u = [], { useky, mosty, kvalita } = d;
  if (mocKlicu) u.push(`Video je na jedno měření moc dlouhé. Zpracovalo se jen do času ${mmss(zdroj.zpracovano)}; zbytek natočte a zpracujte zvlášť.`);
  else if (zdroj.zkraceno) u.push(`Video je dlouhé ${mmss(zdroj.delka)}, zpracovala se jen část do času ${mmss(zdroj.zpracovano)}. Delší video natočte nadvakrát – třeba po místnostech.`);
  if (zdroj.nedocteno) u.push(`Video se podařilo přečíst jen do času ${mmss(zdroj.zpracovano)}.`);
  const velke = useky.filter(q => q.klicu >= 3);
  if (velke.length > 1) {
    const mimo = velke.filter(q => !q.pouzit), kde = velke.slice(1).map(q => mmss(q.casOd)).join(', ');
    u.push(`Sledování se ve videu přerušilo (v čase ${kde}) – nejspíš prudký pohyb, holá stěna nebo někdo před kamerou.`
      + (mimo.length ? ` Část videa (${mimo.map(q => mmss(q.casOd) + '–' + mmss(q.casDo)).join(', ')}) se nepodařilo navázat na zbytek a k měření se nepoužije.`
        : ' Části se podařilo navázat na sebe; rozměry, které vedou přes místo přerušení, si raději ověřte.'));
  }
  if (kvalita.registrovano < 0.9 * kvalita.celkem && !(velke.length > 1 && velke.some(q => !q.pouzit)))
    u.push(`Do modelu se podařilo zařadit jen ${kvalita.registrovano} z ${kvalita.celkem} snímků. Na ostatních měřit nejde.`);
  if (kvalita.rmse > 1.5) u.push('Model z videa vyšel méně přesně než obvykle (roztřesené nebo rozmazané video). Počítejte s větší nejistotou rozměrů.');
  return u;
}

// ---------- měření ----------
function vytvorMereni(prac, d, obrazy, dalsi) {
  const { w, h, K, kamery, body, poz, kvalita, useky = [], mosty = [] } = d;
  const klice = d.klice.map((k, i) => ({ obraz: obrazy[i].obraz, w: obrazy[i].w, h: obrazy[i].h, meritko: obrazy[i].w / w, cas: k.cas, snimek: k.snimek, registrovan: !!k.registrovan, usek: k.usek, bodu: k.bodu }));
  const cekajici = new Map(); let cislo = 0, zive = true, ulozeno = dalsi.ulozeno || null;
  const vyrid = (id, vysl) => { const c = cekajici.get(id); if (!c) return; cekajici.delete(id); clearTimeout(c.cas); c.ok(vysl); };
  const zavriVse = (kod, text) => { zive = false; for (const id of [...cekajici.keys()]) vyrid(id, { chyba: kod, text }); };
  prac.naZpravu = z => { if (z.typ === 'bodVysl' || z.typ === 'smeryVysl') { const { typ, id, ...vysl } = z; vyrid(id, vysl); } };
  prac.naPad = () => zavriVse('vypocet', T.pad);
  const dotaz = (z, ms) => new Promise(ok => {
    if (!zive) return ok({ chyba: 'zavreno', text: T.zavreno });
    const id = ++cislo; cekajici.set(id, { ok, cas: setTimeout(() => vyrid(id, { chyba: 'vypocet', text: T.vypocet }), ms) });
    prac.posli({ ...z, id });
  });
  const m = {
    id: dalsi.id, vytvoreno: dalsi.vytvoreno, w, h, K, kamery, klice, body, poz, kvalita, useky, mosty,
    zdroj: dalsi.zdroj, casy: dalsi.casy, upozorneni: dalsi.upozorneni || [], data: dalsi.data ?? null,
    get zive() { return zive; },
    bod: (klic, u, v) => dotaz({ typ: 'bod', klic, u, v }, 20000),
    bodNaObrazu: (klic, x, y) => klice[klic] ? m.bod(klic, ...m.naAnalyzu(klic, x, y)) : m.bod(klic, NaN, NaN),
    bod2: p => dotaz({ typ: 'bod2', poz: p }, 20000),
    smery: gravitace => dotaz({ typ: 'smery', gravitace: gravitace || null }, 60000),
    promitni(X, klic) { const k = kamery[klic], p = k && promitniBod(K, k, X); return p ? [p[0], p[1]] : null; },
    promitniNaObraz(X, klic) { const p = m.promitni(X, klic); return p && m.naObraz(klic, p[0], p[1]); },
    // obrázek: bod (0, 0) je levý horní roh; snímek pro výpočet: (0, 0) je střed levého horního bodu
    naAnalyzu(klic, x, y) { const k = klice[klic]; return [x * w / k.w - 0.5, y * h / k.h - 0.5]; },
    naObraz(klic, u, v) { const k = klice[klic]; return [(u + 0.5) * k.w / w, (v + 0.5) * k.h / h]; },
    async uloz(id = ulozeno?.id || m.id, { nazev, data, naPrubeh } = {}) {
      if (data !== undefined) m.data = data;
      const vysl = await ulozMereni(m, id, nazev ?? ulozeno?.nazev ?? m.zdroj?.nazev ?? null, ulozeno?.id === id, naPrubeh);
      ulozeno = { id, nazev: vysl.nazev }; return { id, trvale: vysl.trvale, velikost: vysl.velikost };
    },
    zrus() { if (!zive) return; zavriVse('zavreno', T.zavreno); prac.ukonci(); },
  };
  return m;
}

// ---------- ukládání ----------
// Sklad 'skeny': hlavička { id, typ: 'mereni-z-videa', … }, obrázky zvlášť pod id + '/o' + číslo (načítají se po jednom)
// a přehled všech měření pod id '#mereni-z-videa' (aby se seznam nemusel skládat čtením celého skladu).
const idObrazu = (id, k) => `${id}/o${k}`;
async function upravSeznam(f) {
  const s = (await ulo.nacti(SEZNAM, SKLAD)) || { id: SEZNAM, typ: 'seznam-mereni', polozky: [] };
  s.polozky = f(s.polozky || []); await ulo.uloz(s, SKLAD);
}
async function ulozMereni(m, id, nazev, jenUdaje, naPrubeh) {
  const trvale = await ulo.trvale(), n = m.klice.length;
  const velikost = m.klice.reduce((s, k) => s + k.obraz.size, 0) + m.body.byteLength + m.poz.byteLength;
  if (!jenUdaje) {
    // když místo nestačí, nezkoušet to: nepovedený zápis by přepnul celé ukládání aplikace jen do paměti
    if (trvale && navigator.storage?.estimate) {
      const { quota, usage } = await navigator.storage.estimate().catch(() => ({}));
      if (quota > 0 && quota - (usage || 0) < 1.3 * velikost + 2e6) throw chyba('malo-mista', undefined, { kod: 'uloziste' });
    }
    const stare = await ulo.nacti(id, SKLAD);   // jiné měření pod stejným id: jeho obrázky pryč
    if (stare?.typ === TYP && stare.uid !== m.id) for (let k = 0; k < (stare.klice?.length || 0); k++) await ulo.smaz(idObrazu(id, k), SKLAD);
    await upravSeznam(p => [...p.filter(q => q.id !== id), { id, nazev, vytvoreno: m.vytvoreno, ulozeno: Date.now(), klicu: n, registrovano: m.kvalita.registrovano, delka: m.zdroj ? m.zdroj.zpracovano - m.zdroj.od : null, velikost, hotovo: false }]);
    for (let k = 0; k < n; k++) {
      const o = m.klice[k].obraz;
      await ulo.uloz({ id: idObrazu(id, k), typ: 'obraz-mereni', mereni: id, mime: o.type || 'image/jpeg', data: await o.arrayBuffer() }, SKLAD);
      try { naPrubeh?.({ faze: 'ukladani', podil: (k + 1) / (n + 1), text: 'Ukládám měření' }); } catch (e) { console.error(e); }
    }
  }
  const prosty = x => JSON.parse(JSON.stringify(x ?? null));
  await ulo.uloz({
    id, typ: TYP, verze: 1, uid: m.id, nazev, vytvoreno: m.vytvoreno, ulozeno: Date.now(), w: m.w, h: m.h, K: prosty(m.K), kamery: prosty(m.kamery),
    klice: m.klice.map(({ obraz, ...k }) => k), body: m.body.buffer.slice(m.body.byteOffset, m.body.byteOffset + m.body.byteLength), poz: m.poz.buffer.slice(m.poz.byteOffset, m.poz.byteOffset + m.poz.byteLength),
    kvalita: prosty(m.kvalita), useky: prosty(m.useky), mosty: prosty(m.mosty), zdroj: prosty(m.zdroj), casy: prosty(m.casy), upozorneni: prosty(m.upozorneni), data: prosty(m.data),
  }, SKLAD);
  await upravSeznam(p => p.map(q => q.id === id ? { ...q, nazev, ulozeno: Date.now(), hotovo: true } : q));
  try { naPrubeh?.({ faze: 'ukladani', podil: 1, text: 'Uloženo' }); } catch (e) { console.error(e); }
  if (trvale && !(await ulo.trvale())) throw chyba('neulozeno', undefined, { kod: 'uloziste' });
  return { trvale, velikost, nazev };
}

export async function seznamMereni() {
  const s = await ulo.nacti(SEZNAM, SKLAD);
  return (s?.polozky || []).filter(p => p.hotovo).map(({ hotovo, ...p }) => p).sort((a, b) => b.ulozeno - a.ulozeno);
}

export async function smazMereni(id) {
  const hl = await ulo.nacti(id, SKLAD), s = await ulo.nacti(SEZNAM, SKLAD), n = hl?.klice?.length ?? s?.polozky?.find(p => p.id === id)?.klicu ?? 0;
  for (let k = 0; k < n; k++) await ulo.smaz(idObrazu(id, k), SKLAD);
  if (hl?.typ === TYP) await ulo.smaz(id, SKLAD);
  await upravSeznam(p => p.filter(q => q.id !== id));
}

export async function obnovMereni(id, { naPrubeh, signal } = {}) {
  const hl = await ulo.nacti(id, SKLAD);
  if (!hl || hl.typ !== TYP) throw chyba('nenalezeno');
  let odmitni; const konec = new Promise((_, zle) => { odmitni = zle; }); konec.catch(() => { });
  const cekej = p => Promise.race([p, konec]), naZruseni = () => odmitni(chyba('zruseno'));
  if (signal?.aborted) throw chyba('zruseno');
  signal?.addEventListener('abort', naZruseni, { once: true });
  const hlas = (podil, text) => { try { naPrubeh?.({ faze: 'obnova', podil, text }); } catch (e) { console.error(e); } };
  const prac = spustPracovnika(), c = document.createElement('canvas');
  try {
    hlas(0, 'Otevírám uložené měření');
    await cekej(prac.pripraven);
    const { w, h, K, kamery } = hl, body = new Float32Array(hl.body), poz = new Float32Array(hl.poz), n = hl.klice.length, obrazy = [];
    c.width = w; c.height = h;
    const x = c.getContext('2d', { alpha: false, willReadFrequently: true }); if (!x) throw chyba('vypocet');
    let naOdpoved = null;
    prac.naZpravu = z => { if (z.typ === 'chyba') odmitni(chyba('neuplne', undefined, { podrobnosti: z.podrobnosti })); else naOdpoved?.(z); };
    prac.naPad = e => odmitni(chyba('vypocet', T.vypocet, { podrobnosti: String(e?.message || '') }));
    const odpoved = typ => new Promise(ok => { naOdpoved = z => { if (z.typ === typ) { naOdpoved = null; ok(z); } }; });
    prac.posli({ typ: 'obnov', w, h, K, kamery, body });
    for (let k = 0; k < n; k++) {
      const z = await cekej(ulo.nacti(idObrazu(id, k), SKLAD));
      if (!z?.data) throw chyba('neuplne');
      const obraz = new Blob([z.data], { type: z.mime || 'image/jpeg' });
      obrazy.push({ obraz, w: hl.klice[k].w, h: hl.klice[k].h });
      if (kamery[k]) {   // zmenšený šedý obraz pro hledání bodů se znovu udělá z uloženého obrázku
        const obr = await cekej(dekoduj(obraz));
        x.drawImage(obr, 0, 0, obr.width, obr.height, 0, 0, w, h); obr.close?.();
        const seda = sedaZRGBA(x.getImageData(0, 0, w, h).data, w, h), p = odpoved('obrazOk');
        prac.posli({ typ: 'obraz', klic: k, seda }, [seda.buffer]);
        await cekej(p);
      }
      hlas((k + 1) / (n + 1), 'Otevírám uložené měření');
    }
    const p = odpoved('obnoveno'); prac.posli({ typ: 'obnovKonec' }); await cekej(p);
    const m = vytvorMereni(prac, { w, h, K, kamery, klice: hl.klice, body, poz, kvalita: hl.kvalita, useky: hl.useky || [], mosty: hl.mosty || [] }, obrazy,
      { id: hl.uid || id, vytvoreno: hl.vytvoreno, zdroj: hl.zdroj, casy: hl.casy, upozorneni: hl.upozorneni, data: hl.data, ulozeno: { id, nazev: hl.nazev } });
    hlas(1, 'Hotovo');
    return m;
  } catch (e) {
    prac.ukonci();
    throw e?.kod ? e : chyba('neuplne', undefined, { podrobnosti: String(e?.stack || e) });
  } finally { signal?.removeEventListener('abort', naZruseni); c.width = c.height = 0; }
}
zpracujVideo.obnov = obnovMereni;

// Obrázek z Blobu: createImageBitmap, ve starších prohlížečích přes <img>
async function dekoduj(blob) {
  if (typeof createImageBitmap === 'function') try { return await createImageBitmap(blob); } catch { /* zkusí se <img> */ }
  const url = URL.createObjectURL(blob), img = new Image();
  try { await new Promise((ok, zle) => { img.onload = ok; img.onerror = () => zle(chyba('neuplne')); img.src = url; }); return img; }
  finally { URL.revokeObjectURL(url); }
}
