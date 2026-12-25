// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: purple; icon-glyph: battery-half;

// ═══════════════════════════════════════════════════════════════════
//  BATERIE · každé zařízení je samo sobě baterkou
// ═══════════════════════════════════════════════════════════════════

const NASTAVENI = {
  // Barvy: soumrak, kobalt, inkoust, salvej, vino, slunce
  barvy: "soumrak",
  // true = jméno pod každým zařízením, false = jen tam, kde obrázek nestačí
  jmena: false,
  // Jak se má zařízení ve widgetu jmenovat. Příklad: { "MacBook Air": "Mac", "iPhone": "Mobil" }
  popisky: {},
  // Co ve widgetu nechceš vidět. Příklad: ["Magic Mouse"]
  skryt: [],
  // Od kolika procent dolů je baterie slabá (změní barvu)
  malo: 20,
  // Po kolika hodinách bez zprávy údaj vybledne a dostane popisek, jak je starý
  stareHodin: 4,
  // Po kolika dnech bez zprávy zařízení z widgetu zmizí
  zapomenoutDnu: 14,
};

// ── Data ───────────────────────────────────────────────────────────
// Tohle zařízení si nabití zjistí samo. Ostatní nechávají ve složce
// iCloud Drive/Scriptable/Baterie soubor, který má všechno v NÁZVU:
//     iPad = 72.txt        MacBook = 88 Ano.txt   (Ano = právě se nabíjí)
// Obsah je jedno. Názvy jsou v telefonu čerstvé i u souborů, které se ještě nestáhly.

const SLOZKA = "Baterie";
const DRUHY = [
  { druh: "iphone", kratce: "iPhone", vzor: /iphone|mobil|telefon/i },
  { druh: "watch", kratce: "Watch", vzor: /watch|hodink/i },
  { druh: "sluchatka", kratce: "Sluchátka", vzor: /airpods max|beats|headphone|sluch[aá]tka|sony|bose|jbl/i },
  { druh: "airpods", kratce: "AirPods", vzor: /airpods|pecky|buds/i },
  { druh: "ipad", kratce: "iPad", vzor: /ipad|tablet/i },
  { druh: "mys", kratce: "Myš", vzor: /mouse|my[sš]/i },
  { druh: "klavesnice", kratce: "Klávesnice", vzor: /keyboard|kl[aá]vesnic/i },
  { druh: "trackpad", kratce: "Trackpad", vzor: /trackpad/i },
  { druh: "tuzka", kratce: "Pencil", vzor: /pencil|tu[zž]ka/i },
  { druh: "mac", kratce: "Mac", vzor: /mac|notebook|laptop|po[cč][ií]ta[cč]/i },
];
const PORADI = ["iphone", "watch", "airpods", "sluchatka", "ipad", "mac", "tuzka", "mys", "klavesnice", "trackpad", "jine"];

function rozeber(soubor) {
  const nazev = soubor.replace(/^\.(.+)\.icloud$/, "$1").replace(/\.txt/gi, " ").replace(/\.[a-z]+$/i, "").normalize("NFC");
  const m = /^\s*(.+?)\s*=\s*[.,]?\s*(\d{1,3}(?:[.,]\d+)?)\s*%?\s*(\p{L}*)/u.exec(nazev); // projde i číslo, které se dostalo až za tečku nebo za příponu
  if (!m) return null;
  let u = parseFloat(m[2].replace(",", "."));
  if (u <= 1 && /[.,]/.test(m[2])) u *= 100; // 0,87 → 87
  return u > 100 ? null : { jmeno: m[1], uroven: Math.round(u), nabiji: /^(ano|yes|true|nab)/i.test(m[3]) };
}

function otevriSlozku() {
  for (const kde of ["iCloud", "local"]) {
    try {
      const fm = kde === "iCloud" ? FileManager.iCloud() : FileManager.local(), cesta = fm.joinPath(fm.documentsDirectory(), SLOZKA);
      if (!fm.fileExists(cesta)) fm.createDirectory(cesta, true);
      return { fm, cesta, soubory: fm.listContents(cesta), sdilena: kde === "iCloud" };
    } catch (e) { /* iCloud je vypnutý: zkus úložiště v telefonu */ }
  }
  return null;
}

function nactiZarizeni() {
  const ted = Date.now(), toto = Device.isPad() ? "iPad" : "iPhone", podle = new Map();
  const uroven = Device.batteryLevel(), nabiji = Device.isCharging() || Device.isFullyCharged();
  const ja = uroven >= 0 ? { jmeno: toto, uroven: Math.round(uroven * 100), nabiji, cas: ted, zive: true } : null;

  const s = otevriSlozku();
  if (s) {
    const vzkaz = ja ? `${toto} = ${ja.uroven} ${nabiji ? "Ano" : "Ne"}.txt` : null;
    const smaz = (z) => { if (z.soubor !== vzkaz) try { s.fm.remove(s.fm.joinPath(s.cesta, z.soubor)); } catch (e) { /* zkusí to příště */ } };
    for (const soubor of s.soubory) {
      const z = rozeber(soubor);
      if (!z) continue;
      const cesta = s.fm.joinPath(s.cesta, soubor);
      let cas = 0;
      try { cas = (s.fm.modificationDate(cesta) ?? s.fm.creationDate(cesta))?.getTime() ?? 0; } catch (e) { /* čas neznáme */ }
      if (cas > ted + 864e5) cas = 1; // datum z budoucnosti (špatně jdoucí hodiny) prohraje s každým jiným
      const nove = { ...z, soubor, cas, zive: false }, stare = podle.get(z.jmeno);
      if (!cas || stare?.cas === cas) continue; // není poznat, co je novější, tak radši nic nemazat
      if (stare && stare.cas > cas) { smaz(nove); continue; } // od každého zařízení stačí nejnovější
      if (stare) smaz(stare);
      podle.set(z.jmeno, nove);
    }
    // Vzkaz pro stejný widget na druhém zařízení: iPad tak uvidí iPhone a naopak. Předchozí vzkaz zůstane
    // ležet do příštího běhu, aby tam druhé zařízení vždycky něco našlo, i když se složka zrovna přenáší.
    if (vzkaz) try { s.fm.writeString(s.fm.joinPath(s.cesta, vzkaz), String(ja.uroven)); } catch (e) { /* nevadí */ }
  }
  if (ja) podle.set(toto, ja); // co je vidět přímo tady, platí víc než vzkaz
  return uprav([...podle.values()], ted);
}

function uprav(seznam, ted) {
  return seznam
    .filter((z) => !NASTAVENI.skryt.includes(z.jmeno) && ted - z.cas < NASTAVENI.zapomenoutDnu * 864e5)
    .map((z) => {
      const d = DRUHY.find((x) => x.vzor.test(z.jmeno)) ?? { druh: "jine", kratce: z.jmeno }, popis = NASTAVENI.popisky[z.jmeno];
      const minut = z.zive ? 0 : Math.max(0, Math.round((ted - z.cas) / 60000)), stara = minut >= NASTAVENI.stareHodin * 60, nabiji = z.nabiji && !stara;
      return { ...z, druh: d.druh, kratce: popis ?? d.kratce, popisek: popis ?? z.jmeno, minut, stara, nabiji, slaba: z.uroven <= NASTAVENI.malo && !nabiji };
    })
    .sort((a, b) => PORADI.indexOf(a.druh) - PORADI.indexOf(b.druh) || a.jmeno.localeCompare(b.jmeno, "cs"));
}

// Jak je údaj starý. Prvních 24 hodin se počítají hodiny, pak dny podle kalendáře.
function stari(minut) {
  if (minut < 1440) return `před ${Math.max(1, Math.round(minut / 60))} h`;
  const ted = Date.now(), dnu = Math.ceil((new Date(ted).setHours(0, 0, 0, 0) - (ted - minut * 60000)) / 864e5);
  return dnu < 2 ? "včera" : `před ${dnu} d`;
}

// Nejmenší velikost, jakou widget na téhle obrazovce může mít (v bodech). Skutečná bývá o pár bodů větší.
function misto(rodina) {
  const s = Device.screenSize(), w = Math.min(s.width, s.height), h = Math.max(s.width, s.height);
  const [maly, sirka, velky, obri] = Device.isPad()
    ? (w >= 1000 ? [170, 378, 378, 795] : w >= 820 ? [150, 327, 327, 682] : [141, 305, 305, 634])
    : w >= 460 ? [155, 332, 350] : w >= 420 ? [170, 360, 376] : w >= 412 ? [159, 348, 350] : w >= 400 ? [162, 344, 345]
    : w >= 390 ? [158, 338, 348] : w >= 375 ? (h >= 780 ? [155, 329, 340] : [146, 319, 318]) : w >= 360 ? [155, 329, 340] : [137, 286, 290];
  return { small: { w: maly, h: maly }, medium: { w: sirka, h: maly }, extraLarge: { w: obri ?? sirka, h: velky }, extraLargePortrait: { w: sirka, h: 2 * velky - maly } }[rodina] ?? { w: sirka, h: velky };
}

// ── Kresba zařízení ────────────────────────────────────────────────
// Každé zařízení je nádoba, která se plní odspodu podle nabití, a číslo je její součást:
// v náplni je vykrojené, v prázdné části plné.
const PX = Device.screenScale(); // kolik bodů displeje je v jednom bodu rozměrů

// Obdélník s plynulými rohy jako řada bodů. r je číslo nebo [levý horní, pravý horní, pravý dolní, levý dolní]
function ram(x, y, w, h, r, plynulost = 2.35) {
  const body = [], K = 14;
  const roh = (sx, sy, rr, od) => {
    for (let i = 0; i <= (rr > 0 ? K : 0); i++) {
      const c = Math.cos(od + (i / K) * Math.PI / 2), s = Math.sin(od + (i / K) * Math.PI / 2);
      body.push([sx + rr * Math.sign(c) * Math.abs(c) ** (2 / plynulost), sy + rr * Math.sign(s) * Math.abs(s) ** (2 / plynulost)]);
    }
  };
  const [a, b, c, d] = Array.isArray(r) ? r : [r, r, r, r];
  roh(x + a, y + a, a, Math.PI);
  roh(x + w - b, y + b, b, Math.PI * 1.5);
  roh(x + w - c, y + h - c, c, 0);
  roh(x + d, y + h - d, d, Math.PI / 2);
  return body;
}

// Část tvaru nad vodorovnou čarou y, nebo pod ní
function rez(tvar, y, nad) {
  const ven = [], sem = (b) => (nad ? b[1] <= y : b[1] >= y);
  tvar.forEach((a, i) => {
    const b = tvar[(i + 1) % tvar.length];
    if (sem(a)) ven.push(a);
    if (sem(a) !== sem(b)) ven.push([a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]), y]);
  });
  return ven;
}

// Vyplní tvary jednou plochou. Díry se obkreslí opačným směrem, takže zůstanou prázdné.
const obsah = (tvar) => tvar.reduce((s, [x, y], i) => { const [u, v] = tvar[(i + 1) % tvar.length]; return s + x * v - u * y; }, 0);
function vypln(dc, tvary, diry, kryti, barva = "#000000") {
  const p = new Path(), plne = tvary.filter((t) => t.length > 2);
  if (!plne.length) return;
  const obkresli = (tvar, kladne) => { (obsah(tvar) > 0 === kladne ? tvar : [...tvar].reverse()).forEach(([x, y], i) => (i ? p.addLine(new Point(x, y)) : p.move(new Point(x, y)))); p.closeSubpath(); };
  plne.forEach((t) => obkresli(t, true));
  diry.filter((t) => t.length > 2).forEach((t) => obkresli(t, false));
  dc.setFillColor(new Color(barva, kryti));
  dc.addPath(p);
  dc.fillPath();
}

// Mnohoúhelník se zaoblenými rohy z bodů [x, y, jak daleko od rohu začne oblouk]
const oble = (body) => body.flatMap(([x, y, r], i) => {
  const k = ([a, b]) => { const d = Math.hypot(a - x, b - y); return [x + (a - x) / d * r, y + (b - y) / d * r]; }, od = k(body.at(i - 1)), kam = k(body[(i + 1) % body.length]);
  return [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map((t) => [0, 1].map((o) => (1 - t) ** 2 * od[o] + 2 * t * (1 - t) * [x, y][o] + t * t * kam[o]));
});
const blesk = (x, y, v) => oble([[0.62, 0, 0.1], [0.04, 0.59, 0.09], [0.43, 0.59, 0.03], [0.35, 1, 0.1], [0.96, 0.4, 0.09], [0.56, 0.4, 0.03]].map(([a, b, r]) => [x + (a - 0.5) * v * 0.74, y + (b - 0.5) * v, r * v]));
const oblouk = (x, y, r, v, tl) => { const ven = [], dovnitr = []; for (let i = 0; i <= 28; i++) { const c = Math.cos(Math.PI * (1 + i / 28)), s = Math.sin(Math.PI * (1 + i / 28)); ven.push([x + r * c, y + v * s]); dovnitr.unshift([x + (r - tl) * c, y + (v - tl) * s]); } return [...ven, ...dovnitr]; };

// Číslice 0 až 9 z písma Open Runde Bold (© The Inter Project Authors, licence SIL OFL 1.1).
// Každá: [místo vlevo, šířka, místo vpravo, obrys], výška je 400 dílků.
/** @type {[number, number, number, string][]} */
const CISLICE = [
  [28, 323, 28, "M162 409C262 409 323 332 323 200C323 70 262-6 162-6C61-6 0 69 0 200C0 332 61 408 162 409ZM86 200C86 110 116 64 162 64C207 64 237 110 237 200C237 292 207 339 162 339C116 339 86 292 86 200Z"],
  [28, 178, 63, "M178 376L178 24C178 8 170 0 155 0L115 0C104 0 95 2 86 8L16 53C5 60 0 68 0 81L0 104C0 123 12 130 28 120L92 80L94 80L94 376C94 392 102 400 117 400L155 400C170 400 178 392 178 376Z"],
  [30, 288, 29, "M2 356L2 376C2 392 10 400 26 400L264 400C279 400 288 392 288 376L288 354C288 339 279 331 264 331L120 331L120 328L178 271C260 196 282 158 282 113C282 44 226-6 140-6C65-6 11 34 0 99C-2 114 7 123 23 123L57 123C71 123 78 116 82 102C89 76 110 62 139 62C174 62 201 83 201 118C201 150 181 172 145 207L15 327C6 336 2 344 2 356Z"],
  [31, 303, 28, "M150 406C239 406 304 356 303 288C304 238 272 202 213 195L213 192C258 184 289 152 288 107C289 44 234-6 150-6C79-6 22 32 9 87C5 102 15 112 31 112L66 112C80 112 85 105 92 92C101 73 124 62 150 62C184 62 207 82 207 112C207 144 180 165 142 165L128 165C113 165 105 173 105 188L105 204C105 219 113 227 128 227L142 227C187 227 216 250 216 282C216 314 188 336 150 336C121 336 98 324 88 306C82 294 76 287 62 287L23 287C7 287-3 296 1 312C15 368 72 406 150 406Z"],
  [26, 322, 24, "M0 279L0 306C0 322 8 330 24 330L192 330L192 376C192 392 200 400 216 400L250 400C265 400 273 392 273 376L273 330L299 330C314 330 322 322 322 306L322 285C322 270 314 262 299 262L273 262L273 24C273 8 265 0 250 0L185 0C173 0 164 4 157 16L8 250C2 260 0 268 0 279ZM85 262L85 259L190 92L194 92L194 262Z"],
  [36, 292, 26, "M142 406C232 406 292 348 292 267C292 190 238 135 166 135C131 135 101 150 87 169L84 169L95 69L246 69C262 69 270 61 270 46L270 24C270 8 262 0 246 0L48 0C33 0 25 8 23 22L8 189C7 204 14 212 28 215L64 221C76 224 84 220 94 212C107 203 124 198 141 198C182 198 210 227 210 269C210 310 182 339 142 339C117 339 94 326 85 307C79 294 73 287 59 287L23 287C7 287-3 296 1 312C14 368 70 406 142 406Z"],
  [26, 309, 28, "M160 406C249 406 310 348 309 266C310 191 257 137 186 137C142 137 104 158 86 193L83 193C83 116 110 67 163 67C186 67 204 76 214 93C222 105 228 112 242 112L279 112C295 112 305 102 300 86C282 33 232-6 163-6C64-6 0 75 0 209C0 356 78 405 160 406ZM92 268C92 230 121 198 160 198C199 198 228 229 227 268C228 308 198 339 159 339C120 339 92 308 92 268Z"],
  [21, 281, 26, "M193 72L42 372C33 389 40 400 58 400L96 400C109 400 117 395 123 383L274 84C279 74 281 66 281 55L281 24C281 8 272 0 257 0L24 0C8 0 0 8 0 24L0 46C0 61 8 69 24 69L193 69Z"],
  [26, 310, 26, "M155 406C245 406 310 357 310 292C310 242 272 202 224 194L224 191C266 182 295 146 296 102C295 40 236-6 155-6C74-6 15 40 15 102C15 146 44 182 87 191L87 194C38 202 0 242 0 292C0 357 65 406 155 406ZM88 286C88 251 116 226 155 226C194 226 222 251 222 286C222 320 195 343 155 343C115 343 88 320 88 286ZM97 111C97 80 121 58 155 58C189 58 213 80 213 111C213 142 189 165 155 165C121 165 97 142 97 111Z"],
  [28, 309, 26, "M150-6C60-6 0 53 0 133C0 208 52 262 123 262C167 262 206 241 224 206L226 206C226 285 199 333 146 333C123 333 105 323 94 306C88 294 81 287 67 287L30 287C14 287 4 297 9 313C26 367 77 406 146 406C246 406 309 325 309 190C309 45 232-5 150-6ZM82 131C82 92 111 61 150 61C189 61 218 92 218 131C218 169 188 200 149 200C110 200 82 170 82 131Z"],
];

// Číslo se středem v [x, y], vysoké nejvýš v a široké nejvýš max. V náplni jsou `plne` tvary dírami a naopak.
function cislice(uroven, x, y, max, v) {
  const z = [...String(uroven)].map((c) => CISLICE[+c]), mezery = z.map((c, i) => (i ? z[i - 1][2] + c[0] : 0)), sirka = z.reduce((s, c, i) => s + mezery[i] + c[1], 0), k = Math.min(v / 400, max / sirka), plne = [], diry = [];
  let kde = x - sirka * k / 2;
  z.forEach((c, i) => {
    kde += mezery[i] * k;
    const obrysy = []; let b = [], px = 0, py = 0;
    for (const [, znak, cisla] of c[3].matchAll(/([MLCZ])([^MLCZ]*)/g)) {
      const n = (cisla.match(/-?\d+/g) ?? []).map(Number);
      if (znak === "Z") { obrysy.push(b); continue; }
      if (znak === "M") b = [];
      if (znak === "C") for (let t = 0.1; t < 0.95; t += 0.1) { const u = 1 - t, m = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; b.push([0, 1].map((o) => m[0] * [px, py][o] + m[1] * n[o] + m[2] * n[2 + o] + m[3] * n[4 + o])); }
      [px, py] = n.slice(-2); b.push([px, py]);
    }
    for (const o of obrysy) (obsah(o) > 0 === obsah(obrysy[0]) > 0 ? plne : diry).push(o.map(([a, d]) => [kde + a * k, y + (d - 200) * k]));
    kde += c[1] * k;
  });
  return { plne, diry, sirka: sirka * k, vyska: 400 * k };
}

// Rozměry v jednotkách, telefon je vysoký 60:
//   nadoby   co se plní: [x, y, šířka, výška, rohy, jejich plynulost]
//   detaily  drobnosti uvnitř nádoby: výřez, kamera, klávesy
//   casti    pevné kousky kolem: řemínek, základna; vykroj = díra v nich
//   spara    mezera mezi víčkem a krabičkou [od, do]
//   cislo    střed čísla, jeho nejvyšší šířka a výška; nahore = kam nejvýš smí, dole = o kolik ho oblý spodek zvedne
//   blesk    [x, y, výška] pod číslem, nebo "vedle" = hned za číslem
const TVARY = {
  iphone: { w: 31, h: 60, nadoby: [[0, 0, 31, 60, 7.9, 3]], detaily: [ram(11, 4.4, 9, 2.7, 1.35, 2)], cislo: [15.5, 32, 23.4, 14.4], nahore: 9.6, blesk: [15.5, 49, 10] },
  watch: { w: 36.7, h: 60, nadoby: [[0, 11, 33, 38, 11.2]], casti: [oble([[6.4, 9.2, 0.8], [8.4, 0, 3.4], [24.6, 0, 3.4], [26.6, 9.2, 0.8]]), oble([[6.4, 50.8, 0.8], [26.6, 50.8, 0.8], [24.6, 60, 3.4], [8.4, 60, 3.4]]), ram(34.4, 20.5, 2.3, 8.2, 1.1, 2)], cislo: [16.5, 30, 24.6, 14.4], nahore: 13.8, dole: 1.2, blesk: [16.5, 42.6, 7.2] },
  airpods: { w: 47, h: 37, nadoby: [[0, 0, 47, 37, 14.8]], spara: [10.2, 11.9], cislo: [23.5, 23.6, 36, 14.4], nahore: 3, blesk: "vedle" },
  sluchatka: { w: 50, h: 55, nadoby: [[0, 27, 16, 28, 6.6], [34, 27, 16, 28, 6.6]], casti: [oblouk(25, 25.4, 20.2, 25.4, 2.6)], cislo: [25, 18.2, 23, 13.6], blesk: [25, 42, 15] },
  ipad: { w: 45, h: 60, nadoby: [[0, 0, 45, 60, 5.8]], detaily: [ram(21.4, 4.2, 2.2, 2.2, 1.1, 2)], cislo: [22.5, 32, 33, 15.4], nahore: 9, blesk: [22.5, 50.4, 11] },
  mac: { w: 75, h: 52, nadoby: [[4.5, 0, 66, 45, [4.8, 4.8, 1.8, 1.8]]], detaily: [ram(33, 0, 9, 3.2, [0, 0, 1.4, 1.4], 2)], casti: [ram(0, 46.6, 75, 5.4, [0.8, 0.8, 4.4, 4.4], 2)], vykroj: [ram(30.5, 46.6, 14, 1.7, [0, 0, 1.5, 1.5], 2)], cislo: [37.5, 24.4, 54, 16.4], nahore: 5.4, blesk: "vedle" },
  tuzka: { w: 38, h: 60, nadoby: [[0, 0, 11, 49.5, [5, 5, 1, 1]]], casti: [[[0.6, 51], [10.4, 51], [6.7, 59.2], [5.5, 60], [4.3, 59.2]]], cislo: [26.5, 42, 23, 14.4], blesk: [26.5, 25, 12] },
  mys: { w: 28, h: 46, nadoby: [[0, 0, 28, 46, 13.4]], detaily: [ram(13, 4.6, 2, 6, 1, 2)], cislo: [14, 25, 20, 13], nahore: 12.6, dole: 3.4, blesk: [14, 38, 7.6] },
  klavesnice: { w: 77, h: 29, nadoby: [[0, 0, 77, 29, 5]], detaily: [6.4, 13.6, 58.4, 65.6].flatMap((x) => [6.6, 12.8, 19].map((y) => ram(x, y, 5, 3.4, 0.9, 2))), cislo: [38.5, 14.5, 34, 15], blesk: "vedle" },
  trackpad: { w: 54, h: 40, nadoby: [[0, 0, 54, 40, 6]], cislo: [27, 20, 42, 18], nahore: 3, blesk: "vedle" },
  jine: { w: 32, h: 56, nadoby: [[0, 5, 32, 51, 7]], casti: [ram(10.5, 0, 11, 3.6, [2, 2, 0.6, 0.6], 2)], cislo: [16, 30.5, 24, 15], nahore: 8, blesk: [16, 46, 10] },
};
const tvar = (d) => TVARY[d.druh] ?? TVARY.jine;
// Jak velkou část zařízení náplň zabere. Proužek tenčí než pár procent by vypadal jako chyba v kresbě, plné je jen 100 %.
const plno = (uroven) => (uroven >= 100 ? 1 : Math.min(Math.max(uroven, 4), 95) / 100);

// Kam přijde číslo a blesk: doprostřed větší z obou částí, náplně, nebo prázdna. Blesk stojí pod číslem, a když se tam
// spolu nevejdou, dostane tu druhou část. Číslo se podle potřeby zmenší. Když nepomůže ani to, na hladině se jen
// barevně prohodí.
function umisti(T, uroven, nabiji, hladina) {
  const [x, y, max, v] = T.cislo, [, ny, , nv] = T.nadoby[0], vedle = nabiji && T.blesk === "vedle", vb = nabiji && !vedle ? T.blesk[2] : 0, mezera = 2.4;
  let nej = null;
  if (T.nahore) {
    const strop = T.nahore, dno = ny + nv - 3, od = Math.max(strop - 2, T.spara?.[1] ?? 0), napln = [Math.max(hladina, od), ny + nv - (T.dole ?? 0)];
    const casti = [napln, [od, hladina]].sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
    if (T.spara && casti[0][1] - casti[0][0] < v * (casti[0] === napln ? 1.28 : 1.09)) casti.splice(0, 2, [strop - 2, hladina], napln); // jen když by pod víčkem bylo namáčknuté, smí i přes něj
    const vejde = (c, vyska, okraj) => c[1] - c[0] >= vyska + 2 * okraj, pul = (c) => (c[0] + c[1]) / 2;
    const uvnitr = (s, vyska) => Math.min(Math.max(s, strop + vyska / 2), dno - vyska / 2);
    for (const c of [v, v * 0.92, v * 0.85, v * 0.78, v * 0.72]) {
      const spolu = c + mezera + vb;
      if (vb && vejde(casti[0], spolu, c * 0.2)) { const s = uvnitr(pul(casti[0]), spolu) - spolu / 2; nej = { stred: s + c / 2, znak: s + c + mezera + vb / 2, vyska: c }; }
      else if (vejde(casti[0], c, c * (T.spara ? 0.14 : 0.2)) && (!vb || vejde(casti[1], vb, 1))) nej = { stred: uvnitr(pul(casti[0]), c), znak: vb ? pul(casti[1]) : 0, vyska: c };
      if (nej) break;
    }
  }
  const { stred, znak, vyska } = nej ?? { stred: vb && T.nahore ? T.blesk[1] - vb / 2 - mezera - v / 2 : y, znak: vb ? T.blesk[1] : 0, vyska: v };
  const c = cislice(uroven, x, stred, max - (vedle ? vyska * 0.82 : 0), vyska), blesky = vb ? [blesk(T.blesk[0], znak, vb)] : [];
  let posun = 0;
  if (vedle) { const w = c.vyska * 0.62, m = c.vyska * 0.2; posun = -(w + m) / 2; blesky.push(blesk(x + (c.sirka + m) / 2, stred, w / 0.72)); }
  const plne = c.plne.map((t) => t.map(([a, b]) => [a + posun, b])), diry = c.diry.map((t) => t.map(([a, b]) => [a + posun, b]));
  // Když číslo přece leží přes mezeru pod víčkem, mezera se kolem něj přeruší, aby nevypadalo přeškrtnuté
  const sirka = c.sirka - 2 * posun + 4, most = T.spara && stred - c.vyska / 2 < T.spara[1] && stred + c.vyska / 2 > T.spara[0] ? ram(x - sirka / 2, T.spara[0], sirka, T.spara[1] - T.spara[0], 0) : [];
  return { plne: [...plne, ...blesky], diry, most };
}

// Totéž pro zařízení, které leží a plní se zleva. Blesk je hned za číslem, nebo v druhé části. Vrací středy na délku zařízení.
function umistiLezici(T, uroven, nabiji) {
  const [, ny, ns, delka] = T.nadoby[0], hladina = delka * plno(uroven), konec = delka + ny - (T.nahore ?? 4) + 1.4, okraj = 2.6;
  const [cast, jina] = [[0, Math.min(hladina, konec)], [hladina, konec]].sort((a, b) => b[1] - b[0] - (a[1] - a[0])), delkaCasti = (c) => c[1] - c[0], pul = (c) => (c[0] + c[1]) / 2;
  for (let v = ns * 0.52; v > 8; v *= 0.95) {
    const w = cislice(uroven, 0, 0, 99, v).sirka, b = v * 0.62, spolu = w + v * 0.2 + b, s = pul(cast);
    if (delkaCasti(cast) >= (nabiji ? spolu : w) + 2 * okraj) return { v, cislo: nabiji ? s - (spolu - w) / 2 : s, znak: nabiji ? s + (spolu - b) / 2 : null };
    if (nabiji && delkaCasti(cast) >= w + 2 * okraj && delkaCasti(jina) >= b + 3) return { v, cislo: s, znak: pul(jina) };
  }
}

// Obrázky jednoho zařízení na plátně `sirka` x `vyska` bodů. Stojí dole uprostřed, k = kolik bodů má jednotka.
// lezi = leží na boku a plní se zleva, jako ikona baterie
// Vrací [náplň a číslo, prázdná část]. Náplň je černá a barví se až ve widgetu (tintColor), takže se sama přepne mezi
// světlým a tmavým režimem. Prázdná část má svou průsvitnou barvu `prazdne` = [barva, krytí] a leží pod ní.
// Bez `prazdne` je všechno v jednom obrázku, to chce zamčená obrazovka.
function silueta(druh, uroven, nabiji, { sirka, vyska, k, lezi = false, prazdne = null }) {
  const T = tvar({ druh }), [ts, tv] = lezi ? [T.h, T.w] : [T.w, T.h], [nx, ny, ns, nv] = T.nadoby[0];
  // Velikost obrázku je zaokrouhlená na celé body displeje. O ten zlomek se kresba stáhne, ať má ostré i vnější hrany.
  const natahni = (misto, tvar) => (Math.abs(misto - tvar * k) < 1 / PX + 0.01 ? misto / tvar : k), kx = natahni(sirka, ts), ky = natahni(vyska, tv);
  const bod = (v) => Math.round(v * PX) / PX, X = bod((sirka - ts * kx) / 2), Y = vyska - tv * ky;
  let hladina = ny + nv * (1 - plno(uroven));
  if (T.spara && hladina > T.spara[0] - 3 && hladina < T.spara[1] + 1.5) hladina = T.spara[1]; // těsně u víčka by zbyl jen proužek
  hladina = lezi ? T.h - (bod(X + (T.h - hladina) * kx) - X) / kx : (bod(Y + hladina * ky) - Y) / ky;
  // Kdyby hladina protínala výřez nebo kameru (90 %), posune se výřez kousek nad ni
  const detaily = (T.detaily ?? []).map((t) => {
    const y = t.map((b) => b[1]), shora = Math.min(...y), o = Math.max(...y) + 1 - hladina;
    return T.nahore < 10 && shora < hladina + 1 && o > 0 && shora - o > 1.5 ? t.map(([x, v]) => [x, v - o]) : t;
  });
  const na = (t) => t.map(([x, y]) => (lezi ? [X + (T.h - y) * kx, Y + x * ky] : [X + x * kx, Y + y * ky]));

  // U ležícího zařízení leží jen nádoba, číslo zůstává vzpřímené
  let c;
  if (lezi) {
    const m = umistiLezici(T, uroven, nabiji), z = cislice(uroven, m.cislo, nx + ns / 2, 99, m.v);
    c = { plne: m.znak === null ? z.plne : [...z.plne, blesk(m.znak, nx + ns / 2, m.v * 0.86)], diry: z.diry };
  } else c = umisti(T, uroven, nabiji, hladina);
  const vzpr = (t) => (lezi ? t.map(([x, y]) => [y, ny + nv - x]) : t), plne = c.plne.map(vzpr), diry = c.diry.map(vzpr), uvnitr = T.cislo[0] < nx + ns;
  const dily = (t) => (T.spara ? [rez(t, T.spara[0], true), rez(t, T.spara[1], false)] : [t]); // víčko a krabička
  const cast = (nad) => (t) => na(rez(t, hladina, nad)), nad = cast(true), pod = cast(false);

  const obrazek = (kresba) => { const dc = new DrawContext(); dc.size = new Size(sirka, vyska); dc.opaque = false; dc.respectScreenScale = true; kresba(dc); return dc.getImage(); };
  const prazdno = (dc, barva, kryti, krytiCasti) => {
    for (const n of T.nadoby) vypln(dc, [...dily(ram(...n)), c.most ?? []].map(nad), detaily.map(nad), kryti, barva);
    vypln(dc, (T.casti ?? []).map(na), (T.vykroj ?? []).map(na), krytiCasti, barva);
  };
  const napln = (dc) => {
    for (const n of T.nadoby) vypln(dc, [...dily(ram(...n)), c.most ?? [], ...(uvnitr ? diry.flatMap(dily) : [])].map(pod), [...detaily, ...(uvnitr ? plne.flatMap(dily) : [])].map(pod), 1);
    vypln(dc, plne.map(uvnitr ? nad : na), diry.map(uvnitr ? nad : na), 1);
  };
  if (!prazdne) return [obrazek((dc) => { prazdno(dc, "#000000", 0.2, 0.5); napln(dc); })];
  return [obrazek(napln), obrazek((dc) => prazdno(dc, ...prazdne))];
}

// ── Vzhled ─────────────────────────────────────────────────────────

// barvy: podklad, zařízení, popisek, slabá baterie, starý údaj. Vždy [světlý režim, tmavý režim].
// prazdne: barva prázdné části zařízení, její krytí a krytí řemínku nebo podstavy; slabá baterie má svou. Je průsvitná
// a pro oba režimy stejná, protože obrázek se na rozdíl od barev sám nepřepíná.
const PALETY = {
  soumrak: { nazev: "Soumrak", barvy: [["#FCE3CD", "#16112A"], ["#2A1C4C", "#FFDDB8"], ["#6A4F69", "#A79EE0"], ["#780F06", "#FFC0AC"], ["#67507A", "#A598F0"]], prazdne: ["#8A5CFF", 0.34, 0.58], slabePrazdne: ["#FF2A12", 0.5, 0.7] },
  kobalt: { nazev: "Kobalt", barvy: [["#EAF1FD", "#0B1230"], ["#1B3FBF", "#CFE0FF"], ["#53638C", "#9FB1DE"], ["#780F06", "#FFC0AC"], ["#54638E", "#8B9FDB"]], prazdne: ["#19A7E8", 0.34, 0.58], slabePrazdne: ["#FF2A12", 0.5, 0.7] },
  inkoust: { nazev: "Inkoust", barvy: [["#F5F4F1", "#121316"], ["#17191D", "#F4F4F2"], ["#66686D", "#9C9EA3"], ["#780F06", "#FFC0AC"], ["#616367", "#93959B"]], prazdne: ["#85878C", 0.34, 0.58], slabePrazdne: ["#FF2A12", 0.5, 0.7] },
  salvej: { nazev: "Šalvěj", barvy: [["#DDEBDD", "#0D1A14"], ["#0F3B2C", "#D6F0DC"], ["#4B6657", "#8FB3A0"], ["#730E06", "#FFC0AC"], ["#4A6658", "#83B096"]], prazdne: ["#2FB36B", 0.34, 0.58], slabePrazdne: ["#FF2A12", 0.5, 0.7] },
  vino: { nazev: "Víno", barvy: [["#FBD9DC", "#1E0A12"], ["#5E0B2B", "#FFC9CF"], ["#85495C", "#C58C99"], ["#6E2600", "#FFD9A8"], ["#7C475C", "#C98299"]], prazdne: ["#E8418B", 0.32, 0.56], slabePrazdne: ["#FF6E00", 0.55, 0.75] },
  slunce: { nazev: "Slunce", barvy: [["#FFE08A", "#1B1505"], ["#33230A", "#FFE29A"], ["#6F5712", "#B8A05C"], ["#700D05", "#FFC4B0"], ["#755D24", "#BC9D4C"]], prazdne: ["#FF9500", 0.36, 0.62], slabePrazdne: ["#FF2A12", 0.55, 0.75] },
};

const PISMO = 11, RADEK = 19; // velikost popisku a místo, které pod řadou zabere
// Kolik bodů popisek zabere, odhadem podle šířek písmen
const sirkaTextu = (t) => [...t].reduce((s, c) => s + (/[ .,·iíjlI]/.test(c) ? 0.28 : /[tťfrř1]/.test(c) ? 0.39 : /[mwMW%]/.test(c) ? 0.89 : /\p{Lu}/u.test(c) ? 0.68 : /[aáceéěksšvxyýzžč]/.test(c) ? 0.575 : 0.625), 0) * PISMO;

// Popisek má jen zařízení, u kterého obrázek nestačí: starý údaj, dvě zařízení stejného druhu, neznámý druh.
// Vrací možnosti od nejdelší; použije se první, která se vejde.
function popisek(d, z, vzdy, vek = true) {
  const vic = z.filter((x) => x.druh === d.druh).length > 1, nutne = vic || d.druh === "jine", stare = d.stara && vek ? stari(d.minut) : "";
  const bezZnacky = d.popisek.replace(/^(Apple|Magic) /, ""), bezDruhu = bezZnacky.replace(/\s*\b(iPhone|iPad|MacBook|AirPods|Watch)\b\s*/, " ").trim() || d.kratce;
  const jmena = vzdy || nutne ? [d.popisek, bezZnacky, ...(vic ? [bezDruhu, bezDruhu.split(" ")[0]] : [d.druh === "jine" ? bezZnacky.split(" ")[0] : d.kratce])] : [];
  return stare ? [...jmena.map((j) => `${j}, ${stare}`), ...(nutne ? jmena : [stare])] : jmena;
}
const dolu = (x) => Math.floor(x * PX + 0.01) / PX; // na celé body displeje
const chce = (moznosti, strop) => (moznosti.length ? Math.min(sirkaTextu(moznosti.at(-1)) + 1, strop) : 0); // šířka nejkratší možnosti, delší než strop se ořízne

// ── Rozvržení ──
// Zařízení se skládají do mozaiky tak, aby její vnější hrany lícovaly. Skupina je vždycky jedna z těchto:
//   rada    vedle sebe ve stejném měřítku, stojí na společné lince
//   vedle   vedle sebe a všechno stejně vysoké
//   pod     pod sebou a všechno stejně široké
// Šířka každé skupiny roste přímo úměrně s výškou (šířka = a · výška + b), takže se velikosti spočítají přesně.
// Vyzkouší se všechna složení a vyhraje to, ve kterém jsou čísla největší a zařízení zakryjí nejvíc místa.
const HLAVNI = ["iphone", "ipad", "mac"], soucet = (l, f) => l.reduce((s, x) => s + f(x), 0);

function kus(d, popis, lezi = false, misto = 0) { // misto = šířka sloupce, když je popisek širší než zařízení
  const { w, h } = tvar(d), a = misto ? 0 : lezi ? h / w : w / h;
  return { d, popis, lezi, misto, a, b: misto || (popis ? -RADEK * a : 0) };
}
function skupina(jak, deti, mezera) {
  const mezery = mezera * (deti.length - 1), popis = deti.some((x) => x.popis);
  if (jak === "vedle") return { jak, deti, a: soucet(deti, (x) => x.a), b: soucet(deti, (x) => x.b) + mezery };
  if (jak === "rada") {
    const a = soucet(deti, (x) => (x.misto ? 0 : tvar(x.d).w)) / Math.max(...deti.map((x) => tvar(x.d).h));
    return { jak, deti, popis, a, b: mezery + soucet(deti, (x) => x.misto) - (popis ? a * RADEK : 0) };
  }
  const a = 1 / soucet(deti, (x) => 1 / x.a);
  return { jak, deti, a, b: a * (soucet(deti, (x) => x.b / x.a) - mezery) };
}

// Všechna složení kusů v daném pořadí, nejvýš tři úrovně skupin v sobě (víc by dělalo jen drobky).
// Od devíti zařízení jen řady pod sebou, složení by bylo moc.
function slozeni(kusy, [mx, my]) {
  if (kusy.length === 1) return kusy;
  const pamet = new Map(), n = kusy.length;
  const moznosti = (od, kam, vedle, uroven = 1) => {
    const klic = [od, kam, vedle, uroven].join();
    if (pamet.has(klic)) return pamet.get(klic);
    const ven = vedle ? [skupina("rada", kusy.slice(od, kam), mx)] : [];
    const pridej = (i, deti) => {
      if (i === kam) { if (deti.length > 1) ven.push(skupina(vedle ? "vedle" : "pod", deti, vedle ? mx : my)); return; }
      for (let j = i + 1; j <= kam; j++) {
        if (j === i + 1) pridej(j, [...deti, kusy[i]]);
        else if (j - i < kam - od && uroven < 3) for (const cast of n > 8 ? [skupina("rada", kusy.slice(i, j), mx)] : moznosti(i, j, !vedle, uroven + 1)) pridej(j, [...deti, cast]);
      }
    };
    if (n < 9 || !vedle) pridej(od, []);
    pamet.set(klic, ven);
    return ven;
  };
  return [...moznosti(0, n, true), ...moznosti(0, n, false)];
}

// Rozepíše velikost skupiny na jednotlivá zařízení. k = kolik bodů má jednotka kresby
function rozmer(u, w, h) {
  if (!u.deti) {
    const T = tvar(u.d), [ts, tv] = u.lezi ? [T.h, T.w] : [T.w, T.h], k = u.misto ? (h - (u.popis ? RADEK : 0)) / tv : w / ts;
    return [Object.assign(u, { sirka: ts * k, k, rezerva: false })];
  }
  if (u.jak === "rada") {
    const k = (h - (u.popis ? RADEK : 0)) / Math.max(...u.deti.map((x) => tvar(x.d).h));
    return u.deti.map((x) => Object.assign(x, { sirka: tvar(x.d).w * k, k, rezerva: u.popis && !x.popis }));
  }
  return u.deti.flatMap((x) => (u.jak === "vedle" ? rozmer(x, x.a * h + x.b, h) : rozmer(x, w, (w - x.b) / x.a)));
}

// Zvětší složení, dokud se vejde do W x H, a ohodnotí ho. Žádné zařízení nemá být o moc větší než to, na kterém
// widget běží, a doplňky nemají být větší než iPhone, iPad a Mac.
function ohodnot(uzel, z, W, H, popisky) {
  let h = Math.min(H, (W - uzel.b) / uzel.a), w = uzel.a * h + uzel.b;
  if (!(h > 0 && w > 0)) return null;
  if (!uzel.deti) { const m = Math.min(1, Math.sqrt(66000 / (w * h))); h *= m; w = uzel.a * h + uzel.b; } // větší obrázek by iOS mohl odmítnout
  const kusy = rozmer(uzel, w, h);
  if (kusy.some((u) => !(u.k > 0) || (u.misto && u.sirka > u.misto))) return null; // na některé zařízení nezbylo místo

  const jeHlavni = (u) => HLAVNI.includes(u.d.druh), vyskaCisla = (u) => u.k * tvar(u.d).cislo[3];
  const hrdina = z.find((d) => d.zive) ?? z.find((d) => HLAVNI.includes(d.druh)) ?? z[0];
  const prvni = kusy.find((u) => u.d === hrdina).k, hlavni = Math.min(...kusy.filter(jeHlavni).map((u) => u.k));
  const srazka = (k, vzor) => Math.min(1, vzor * 1.1 / k); // do desetiny navíc nic, pak tím víc, čím je zařízení větší
  const cisla = kusy.map((u) => Math.min(40, vyskaCisla(u)) * srazka(u.k, prvni) ** 2 * (jeHlavni(u) ? 1 : srazka(u.k, hlavni) ** 0.6));

  const nejmensi = Math.min(...cisla), plocha = soucet(kusy, (u) => u.sirka * u.k * (u.lezi ? tvar(u.d).w : tvar(u.d).h)) / (W * H);
  const nejvic = soucet(cisla, (c) => Math.log(c)) / z.length // průměrné číslo
    + 0.5 * Math.log(nejmensi) - 0.15 * Math.max(0, 11 - nejmensi) // nejmenší číslo
    + 0.5 * Math.log(plocha) // zakryté místo
    - (kusy.every((u, i) => u.d === z[i]) ? 0 : 0.01); // při shodě vyhraje obvyklé pořadí

  // Oříznutý popisek stojí body. sedi = z každého zbude aspoň kus, podle kterého se zařízení pozná
  const proPopisek = (u) => Math.max(u.sirka, u.misto), uzke = kusy.filter((u) => u.popis && proPopisek(u) < chce(popisky.get(u.d), 99));
  const sedi = uzke.every((u) => proPopisek(u) >= chce(popisky.get(u.d), 56));
  return { uzel, w, h, nejmensi: Math.min(...kusy.map(vyskaCisla)), uzke: uzke.map((u) => u.d), sedi, nejvic, body: nejvic - (sedi ? 0.3 : 0.6) * uzke.length };
}

function rozvrzeni(z, W, H, mezery, popisky) {
  const poradi = (hotovo, zbyva) => (zbyva.length ? zbyva.flatMap((x, i) => poradi([...hotovo, x], zbyva.filter((_, j) => j !== i))) : [hotovo]);
  const rady = z.length < 6 ? poradi([z[0]], z.slice(1)) : [z], naSirku = W > H * 1.5, polozit = ["iphone", "ipad", "jine"].includes(z[0].druh);
  const spopisky = (d) => popisky.get(d).length > 0, lepsi = (a, b) => (b && b.body > a.body ? b : a);
  const prestav = (u, misto) => (u.deti ? skupina(u.jak, u.deti.map((x) => prestav(x, misto)), u.jak === "pod" ? mezery[1] : mezery[0]) : kus(u.d, spopisky(u.d), u.lezi, misto?.(u.d)));
  // Popisek širší než zařízení: zkusí se sloupec na celý popisek, nebo aspoň na jeho začátek
  const rozsir = (nej, x) => (x.uzke.length ? [99, 56] : []).map((strop) => ohodnot(prestav(x.uzel, (d) => (x.uzke.includes(d) ? chce(popisky.get(d), strop) : 0)), z, W, H, popisky)).reduce(lepsi, nej);
  const najdi = (popis) => {
    const co = rady.flatMap((r) => slozeni(r.map((d) => kus(d, popis(d))), mezery));
    // Telefon nebo tablet, na kterém widget běží, si může lehnout: v širokém widgetu sám nebo vedle druhého zařízení,
    // ve čtvercovém nad ostatní
    const lezici = () => kus(z[0], popis(z[0]), true), stojici = (r) => slozeni(r.slice(1).map((d) => kus(d, popis(d))), mezery);
    if (polozit && z.length === 1 && naSirku) co.unshift(lezici());
    if (polozit && z.length > 1 && z.length < (naSirku ? 3 : 6)) for (const r of rady) for (const x of stojici(r)) co.push(naSirku ? skupina("vedle", [lezici(), x], mezery[0]) : skupina("pod", [lezici(), x], mezery[1]));
    const vse = co.map((u) => ohodnot(u, z, W, H, popisky)).filter(Boolean).sort((a, b) => b.nejvic - a.nejvic);
    return vse.reduce((nej, x) => (x.nejvic > nej.body ? rozsir(nej, x) : nej), vse.reduce(lepsi));
  };
  let nej = najdi(spopisky);
  if (z.some(spopisky)) { // když přibude popisek, mají zařízení zůstat na svých místech, pokud tím moc neutrpí
    const s = ohodnot(prestav(najdi(() => false).uzel), z, W, H, popisky), stejne = s && rozsir(s, s);
    if (stejne?.sedi && stejne.body > nej.body - 0.2) nej = stejne;
  }
  rozmer(nej.uzel, nej.w, nej.h); // velikosti přepsalo zkoušení dalších složení
  return nej;
}

// Když je zařízení moc, přednost mají slabá a čerstvá; pořadí zůstává
const nejdulezitejsi = (z, n) => (z.length <= n ? z : [...z].sort((a, b) => b.slaba - a.slaba || a.stara - b.stara).slice(0, n).sort((a, b) => z.indexOf(a) - z.indexOf(b)));

function postav(rodina, vsechna, { barvy, jmena, jen = [] }) {
  const w = new ListWidget(), M = misto(rodina), W = M.w - 32, H = M.h - 32;
  const P = PALETY[barvy], [podklad, barva, barvaPopisku, slaba, stara] = P.barvy.map(([svetla, tmava]) => Color.dynamic(new Color(svetla), new Color(tmava)));
  w.backgroundColor = podklad;
  w.setPadding(0, 0, 0, 0);
  w.addSpacer();
  const pas = w.addStack(); pas.addSpacer();
  const vse = pas.addStack(); pas.addSpacer();
  w.addSpacer();
  vse.layoutVertically(); vse.size = new Size(W + 16, H + 16); // pružné mezery kolem mají v systému nejmenší délku 8
  // Klepnutím se widget obnoví na místě. Klepací plocha potřebuje podklad, proto je skoro průhledný.
  // Náhled v aplikaci ji nemá: po klepnutí by se překreslil v jiné velikosti.
  if (!config.runsInApp && typeof vse.setAction === "function") {
    vse.backgroundColor = Color.dynamic(new Color(PALETY[barvy].barvy[0][0], 0.01), new Color(PALETY[barvy].barvy[0][1], 0.01));
    vse.setAction([...vsechna.map((d) => `${d.popisek} ${d.uroven} %${d.nabiji ? ", nabíjí se" : ""}${d.stara ? `, ${stari(d.minut)}` : ""}`), "Obnovit"].join(". "), { id: "obnovit" });
  }

  if (!vsechna.length) {
    vse.addSpacer();
    const r = vse.addStack(); r.addSpacer(); const t = r.addText(jen.length ? "Vybrané zařízení\nse zatím neozvalo" : "Nabití teď\nnejde zjistit"); r.addSpacer();
    t.font = Font.mediumSystemFont(13); t.textColor = barvaPopisku; t.centerAlignText();
    vse.addSpacer();
    return w;
  }

  const z = nejdulezitejsi(vsechna, { small: 6, medium: 8 }[rodina] ?? 10), mezery = { small: [9, 9], medium: [14, 12] }[rodina] ?? [20, 20];
  const zkus = (vzdy, vek) => { const popisky = new Map(z.map((d) => [d, popisek(d, z, vzdy, vek)])); return { popisky, ...rozvrzeni(z, W, H, mezery, popisky) }; };
  // Popisky ustoupí, když by z čísel udělaly drobky: jména úplně, u starého údaje zbude jen vyblednutí
  let R = zkus(jmena, true), sJmeny = jmena;
  if (jmena) { const bez = zkus(false, true); if (!R.sedi || R.nejmensi < 10 || bez.body > R.body + 0.9) { sJmeny = false; R = bez; } }
  if (!sJmeny && z.some((d) => d.stara)) { const bez = zkus(false, false); if (!R.sedi || bez.body > R.body + 0.35) R = bez; }

  const kresli = (s, u) => {
    if (u.deti) {
      if (u.jak === "pod") s.layoutVertically(); else if (u.jak === "rada") s.bottomAlignContent();
      u.deti.forEach((x, i) => { if (i) s.addSpacer(mezery[u.jak === "pod" ? 1 : 0]); kresli(s.addStack(), x); });
      return;
    }
    const { d, k, lezi } = u, sirka = dolu(u.sirka), vyska = dolu((lezi ? tvar(d).w : tvar(d).h) * k);
    const misto = Math.max(sirka, dolu(u.misto)), kraj = dolu((misto - sirka) / 2); // popisek může být širší než zařízení
    s.layoutVertically(); s.size = new Size(misto, 0);
    const radek = misto > sirka ? s.addStack() : s;
    if (kraj) radek.addSpacer(kraj);
    const [plna, prazdna] = silueta(d.druh, d.uroven, d.nabiji, { sirka, vyska, k, lezi, prazdne: d.slaba && !d.stara ? P.slabePrazdne : P.prazdne }), telo = radek.addStack();
    if (misto > sirka) radek.addSpacer(misto - sirka - kraj);
    telo.size = new Size(sirka, vyska); telo.backgroundImage = prazdna;
    const o = telo.addImage(plna);
    o.imageSize = new Size(sirka, vyska); o.tintColor = d.stara ? stara : d.slaba ? slaba : barva; o.imageOpacity = d.stara ? 0.8 : 1;
    const moznosti = u.popis ? R.popisky.get(d) : [], text = moznosti.find((t) => sirkaTextu(t) <= misto) ?? moznosti.at(-1);
    if (!text || sirkaTextu(text) > misto * 1.5) { if (u.popis || u.rezerva) s.addSpacer(RADEK); return; } // z popisku by zbylo jen písmeno
    const volno = misto - sirkaTextu(text) - 1, okraj = volno < 16 ? Math.max(0.1, volno / 2) : null; // pružná mezera zabere aspoň 8 bodů
    s.addSpacer(RADEK - 14);
    const p = s.addStack(); p.size = new Size(misto, 14); p.addSpacer(okraj); const t = p.addText(text); p.addSpacer(okraj);
    t.font = Font.mediumSystemFont(PISMO); t.textColor = barvaPopisku; t.lineLimit = 1; t.minimumScaleFactor = 0.8;
  };
  vse.addSpacer();
  const r = vse.addStack(); r.addSpacer(); kresli(r.addStack(), R.uzel); r.addSpacer();
  vse.addSpacer();
  return w;
}

// ── Zamčená obrazovka ──────────────────────────────────────────────
// Systém ji kreslí jednou barvou a řídí se jen průhledností, což je přesně to, co kresba umí.

function zamek(rodina, z) {
  const w = new ListWidget(), kruh = rodina === "accessoryCircular";
  w.setPadding(0, 0, 0, 0);
  if (rodina === "accessoryInline" || !z.length) {
    const cerstva = z.filter((d) => !d.stara), radek = nejdulezitejsi(cerstva.length ? cerstva : z.slice(0, 1), 2); // starý údaj, jen když není nic čerstvého
    w.addText(radek.map((d) => `${d.kratce} ${d.uroven} %${d.stara ? ` ${stari(d.minut)}` : ""}`).join(" · ") || "Baterie –").font = Font.mediumSystemFont(12);
    return w;
  }
  if (kruh) w.addAccessoryWidgetBackground = true;
  // Do kruhu patří zařízení, které bude potřebovat nabíječku nejdřív
  const v = kruh ? [...z].sort((a, b) => a.stara - b.stara || a.nabiji - b.nabiji || a.uroven - b.uroven).slice(0, 1) : nejdulezitejsi(z, 4), T = tvar(v[0]);
  const lezi = !kruh && v.length === 1 && ["iphone", "ipad", "jine"].includes(v[0].druh);
  const k = kruh ? Math.min(28 / Math.hypot(T.w / 2, T.h / 2), 42 / T.w) : lezi ? Math.min(146 / T.h, 54 / T.w) : Math.min((154 - 9 * v.length) / v.reduce((s, d) => s + tvar(d).w, 0), 0.9);
  // Svisle doprostřed. Pružná mezera zabere aspoň 8 bodů, vyšší obrázek proto dostane pevnou.
  const vyska = dolu((lezi ? T.w : Math.max(...v.map((d) => tvar(d).h))) * k), mezera = vyska > 42 ? (58 - vyska) / 2 : null;
  w.addSpacer(mezera);
  const r = w.addStack();
  if (kruh) r.addSpacer();
  v.forEach((d, i) => {
    if (i) r.addSpacer(8);
    const sirka = dolu((lezi ? T.h : tvar(d).w) * k), o = r.addImage(silueta(d.druh, d.uroven, d.nabiji, { sirka, vyska, k, lezi })[0]);
    o.imageSize = new Size(sirka, vyska); o.tintColor = Color.white(); o.imageOpacity = d.stara ? 0.66 : 1;
  });
  if (kruh) r.addSpacer();
  w.addSpacer(mezera);
  return w;
}

// ── Spuštění ───────────────────────────────────────────────────────
// Do pole Parameter ve widgetu můžeš napsat (i víc věcí, oddělených čárkou):
//     víno         jiné barvy jen pro tenhle widget
//     jména        jméno pod každým zařízením
//     iPhone       jen vybraná zařízení (třeba i „iPhone, Mac“)
//     ukázka       vymyšlená data

const holy = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ""); // bez háčků, mezer a uvozovek na krajích
NASTAVENI.barvy = Object.keys(PALETY).find((k) => k === holy(String(NASTAVENI.barvy))) ?? "soumrak"; // projde i „Víno“

// Barvy vybrané v aplikaci si pamatuje název souboru „Barvy = vino (soumrak).txt“. V závorce je, co v tu
// chvíli stálo v nastavení nahoře: když si pak vložíš skript s jinými barvami, platí ty nové.
function vybraneBarvy(s) {
  for (const n of s?.soubory ?? []) { const m = /^\.?Barvy = (\w+) \((\w+)\)/.exec(n); if (m && PALETY[m[1]] && m[2] === NASTAVENI.barvy) return m[1]; }
  return NASTAVENI.barvy;
}
function ulozBarvy(barvy) {
  const s = otevriSlozku();
  if (!s) return;
  for (const n of s.soubory) if (/^\.?Barvy = /.test(n)) try { s.fm.remove(s.fm.joinPath(s.cesta, n)); } catch (e) { /* nevadí */ }
  if (barvy !== NASTAVENI.barvy) try { s.fm.writeString(s.fm.joinPath(s.cesta, `Barvy = ${barvy} (${NASTAVENI.barvy}).txt`), barvy); } catch (e) { /* nevadí */ }
}

function volby(text) {
  const v = { barvy: vybraneBarvy(otevriSlozku()), jmena: NASTAVENI.jmena, jen: [], ukazka: false };
  // Bez čárky projde i „víno jména“, ale „MacBook Air“ zůstane vcelku
  const znama = [...Object.keys(PALETY), "jmena", "ukazka"], rozdel = (s) => {
    const slova = s.split(/\s+/).map(holy), nase = slova.filter((x) => znama.includes(x));
    return nase.length ? [...nase, slova.filter((x) => !znama.includes(x) && !/^[ai]$/.test(x)).join(" ")] : [holy(s)];
  };
  for (const s of String(text ?? "").split(/[,;]/).flatMap(rozdel).filter(Boolean)) {
    if (Object.keys(PALETY).includes(s)) v.barvy = s;
    else if (s === "jmena") v.jmena = true;
    else if (s === "ukazka") v.ukazka = true;
    else v.jen.push(s);
  }
  return v;
}

// Jen vybraná zařízení, podle jména nebo druhu (hodinky, počítač). Zařízení, které teď chybí, nesmí zastoupit
// jiné, aby si je nikdo nespletl. Všechno se ukáže jen při překlepu.
function vyber(z, jen) {
  const druhy = (j) => DRUHY.filter((x) => x.vzor.test(j)).map((x) => x.druh);
  const vybrane = jen.flatMap((j) => { const jmenem = z.filter((d) => [d.jmeno, d.popisek, d.kratce].some((n) => holy(n).includes(j))); return jmenem.length ? jmenem : z.filter((d) => druhy(j).includes(d.druh)); });
  return vybrane.length || jen.some((j) => druhy(j).length) ? z.filter((d) => vybrane.includes(d)) : z;
}

function ukazka() {
  const ted = Date.now(), d = (jmeno, uroven, nabiji = false) => ({ jmeno, uroven, nabiji, cas: ted, zive: true });
  return uprav([d("iPhone", 85), d("Apple Watch", 64), d("AirPods Pro", 100), d("iPad", 40, true), d("MacBook Air", 72)], ted);
}

function sestav(rodina, z, v) {
  const w = /^accessory/.test(rodina) ? zamek(rodina, z) : postav(rodina, z, v);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000); // je to jen přání, konečné slovo má iOS
  return w;
}

async function vAplikaci() {
  const NAVOD = "iPad: dej si na něj Scriptable a stejný widget. iPhone a iPad si pak nabití předávají samy.\n\nMac: ve Zkratkách na Macu ulož soubor „MacBook = 88.txt“ (číslo je proměnná Stav baterie) do iCloud Drive/Scriptable/Baterie. Přesný postup je na stránce, ze které máš tenhle kód.";
  let v = volby("");
  if (v.barvy === NASTAVENI.barvy) ulozBarvy(v.barvy); // uklidí volbu z doby, kdy bylo nahoře nastaveno něco jiného
  for (;;) {
    const z = v.ukazka ? ukazka() : nactiZarizeni(), a = new Alert();
    a.title = v.ukazka ? "Baterie · ukázka" : "Baterie";
    a.message = z.map((d) => `${d.popisek} ${d.uroven} %${d.nabiji ? ", nabíjí se" : d.stara ? `, ${stari(d.minut)}` : ""}`).join("\n") || "Nabití teď nejde zjistit.";
    if (!v.ukazka && !otevriSlozku()?.sdilena) a.message += "\n\nScriptable nemá přístup k iCloud Drive, proto widget uvidí jen tohle zařízení.";
    ["Malý widget", "Střední widget", "Velký widget", `Barvy: ${PALETY[v.barvy].nazev}`, v.ukazka ? "Moje zařízení" : "Ukázka s pěti zařízeními", "Jak přidat další zařízení"].forEach((t) => a.addAction(t));
    a.addCancelAction("Zavřít");
    const i = await a.presentSheet();
    if (i === 0) await sestav("small", z, v).presentSmall();
    else if (i === 1) await sestav("medium", z, v).presentMedium();
    else if (i === 2) await sestav("large", z, v).presentLarge();
    else if (i === 3) {
      const b = new Alert(), klice = Object.keys(PALETY);
      b.title = "Barvy"; b.message = "Widget se přebarví, až ho iOS příště obnoví. Hned to jde klepnutím na widget.";
      klice.forEach((n) => b.addAction(PALETY[n].nazev)); b.addCancelAction("Zpět");
      const n = await b.presentSheet();
      if (n >= 0) { v = { ...v, barvy: klice[n] }; ulozBarvy(v.barvy); await sestav("medium", z, v).presentMedium(); }
    } else if (i === 4) v = { ...v, ukazka: !v.ukazka };
    else if (i === 5) { const n = new Alert(); n.title = "Další zařízení"; n.message = NAVOD; n.addCancelAction("Rozumím"); await n.presentAlert(); }
    else return;
  }
}

if (config.runsInApp) await vAplikaci();
else {
  const v = volby(args.widgetParameter), z = v.ukazka ? ukazka() : nactiZarizeni();
  Script.setWidget(sestav(config.widgetFamily ?? "medium", v.jen.length ? vyber(z, v.jen) : z, v));
}
Script.complete();
