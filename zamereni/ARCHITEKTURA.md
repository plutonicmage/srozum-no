# Zaměření – jak je aplikace postavená

Aplikace pro zaměření **celého rodinného domu** telefonem: z videa (nebo kamerou a čidly telefonu) vzniknou rozměry místností, z místností model domu po podlažích se schodištěm a střechou, a z modelu výkresy – půdorysy všech podlaží, řezy a pohledy – ke stažení v PDF, DXF, SVG a PNG.

Co uživatel chce (závazné):

- měřit jen videem nebo kamerou iPhonu, bez dalších přístrojů; ruční zadání a oprava čísel musí jít vždy,
- celý dům se vším: podlaží, místnosti, stěny, dveře, okna, schodiště, střecha, výšky,
- přesné hodnoty nejsou nutné: **stěny se zaokrouhlují na 10 mm, otvory (dveře, okna) na 50 mm** (`projekt.nast.stena`, `projekt.nast.otvor`),
- výstupem jsou výkresy podle zvyklostí ČSN 01 3420.

## Zásady

- **Žádné sestavování.** Čistý HTML, CSS a JavaScript v modulech (`<script type="module">`). Knihovny jsou přibalené v `knihovny/` (three, polygon-clipping, earcut, jsPDF); nic se nestahuje z internetu – stránka běží i jako Claude artefakt, kde jsou cizí adresy zakázané. Žádné `fetch` na cizí servery, žádné CDN, žádná analytika.
- **Cílové zařízení je iPhone (Safari 15 a novější)**, pak tablet a počítač. Nepoužívat `light-dark()`, `OffscreenCanvas` ve workeru, `structuredClone` u dat s typovanými poli přes hranici verzí; `requestVideoFrameCallback` jen s náhradou. Dotykové cíle aspoň 44 px, respektovat `env(safe-area-inset-*)`.
- **Čeština.** Názvy v kódu česky bez diakritiky (`mistnost`, `otvor`, `podlazi`), komentáře česky, texty v rozhraní česky a lidsky – bez programátorských výrazů, chyba vždy řekne, co se stalo a co s tím.
- **Žádné `alert`, `confirm`, `prompt`** – nefungují; používat `dialog`, `potvrd`, `zadej`, `toast` z `ui.js`.
- **Vzhled jen přes proměnné** z `css/app.css` (`--papir`, `--ink`, `--tlum`, `--plocha`, `--plocha2`, `--linka`, `--modra`, `--na-modre`, `--akcent`, `--na-akcentu`, `--ok`, `--pozor`, `--chyba`). Světlý režim = výkres na bílém papíře, tmavý = modrotisk. Plátna (`<canvas>`) si barvy čtou funkcí `barva('--ink')` a překreslí se při změně (`naVzhled`). Žádné napevno zadané barvy mimo výkresy určené k tisku (ty jsou vždy černé na bílém).
- **Jednotky:** model v metrech, osa Z nahoru, půdorys x doprava a y nahoru (na obrazovce se y obrací). Uživatel vidí a zadává **milimetry** (`fmt.mm`, `poleDelky`, `parseDelka`). Výšky se na výkresech píší v metrech na tři desetinná místa (±0,000).
- **Každá úprava projektu** končí voláním `zmena()` ze `stav.js` (historie zpět/znovu, uložení, překreslení). Projekt je obyčejný JSON – žádné třídy, žádné odkazy mezi objekty, jen `id`.
- **Poctivost k uživateli:** aplikace nikdy nepředstírá přesnost, kterou nemá. U měření z videa ukazuje odhad nejistoty a vždy chce aspoň jednu skutečnou délku (metr, laser) pro měřítko.

## Soubory

```
index.html            kostra stránky, hlavička, spodní lišta (vstup pro Claude artefakt)
app.html              totožná kopie index.html – adresa aplikace na vlastním webu (/zamereni/app), kvůli offline režimu
sw.js                 offline režim (service worker), jen mimo Claude
manifest.webmanifest  údaje pro přidání na plochu telefonu
css/app.css           společný vzhled (proměnné, tlačítka, pole, dialogy, listy)
css/<modul>.css       vzhled jednoho modulu, načítá si ho modul sám: nactiStyl('css/editor.css')
js/app.js             spouštěč, navigace #mereni #pudorys #model #vykresy #projekty
js/ui.js              stavebnice rozhraní
js/stav.js            otevřený projekt, výběr, aktivní podlaží, zpět/znovu, ukládání
js/uloziste.js        IndexedDB (sklady 'projekty', 'skeny'), náhrada v paměti
js/soubory.js         ulozSoubor(nazev, data), zip([{nazev, data}])
js/model.js           datový model domu a operace nad ním
js/geometrie.js       zdivo, otvory, stropy, schody, střecha → půdorys, 3D tělesa, síť, řez, fasády, STL
js/projekty.js        pohled Projekt (razítko, nastavení, seznam projektů)
js/instalace.js       aplikace na ploše telefonu: zapnutí offline režimu, návod k přidání na plochu
js/mereni.js          rozcestník měření
js/editor*.js         pohled Půdorys – editor domu po podlažích
js/pohled3d.js        pohled 3D
js/vykres*.js         skladba výkresů (půdorys, řez, pohledy, tabulky) z prvků
js/export.js          PDF, DXF, PNG, SVG
js/pohled-vykresy.js  pohled Výkresy
js/video.js           čtení snímků z videa
js/pracovnik.js       Web Worker: sledování bodů, 3D rekonstrukce, hledání bodů
js/sken*.js           měření z videa (rozhraní a výpočty)
js/zivak.js           měření z jednoho místa kamerou a čidly
js/matika.js sledovani.js sfm.js fotobod.js mistnost.js   výpočetní jádro (počítačové vidění)
knihovny/ pismo/      přibalené knihovny a písmo Barlow (woff2 pro stránku, ttf pro PDF)
test/                 server pro zkoušení, testy
```

## Datový model (`model.js`)

```js
projekt = {
  id, nazev, misto, vypracoval, datum, stupen, zmeneno,
  nast: { stena: 10, otvor: 50,           // zaokrouhlení v mm
          dvere1970: false,               // psát výšku dveří 1970 místo zaokrouhlení
          tlObvod: 0.45, tlPricka: 0.15, tlStrop: 0.3,   // výchozí tloušťky v metrech
          format: 'A3', meritko: 0 },     // meritko 0 = zvolit samo
  podlazi: [{ id, nazev: '1.NP', z: 0, kv: 2.9, kvRucne?, obrys? }],   // odspodu nahoru; z = úroveň podlahy, kv = konstrukční výška (podlaha–podlaha)
  zakladni: id,                           // podlaží s podlahou ±0,000
  mistnosti: [{ id, podlazi, nazev, cislo?, body: [[x, y], …], vyska: 2.6, tl?: [..], otvory: [otvor] }],
  schodiste: [{ id, podlazi, typ: 'prime'|'L'|'U', x, y, uhel, sirka, stupnu, hloubka, mezera, zrcadlit, prvniRameno? }],
  strecha: { typ: 'zadna'|'plocha'|'pultova'|'sedlova'|'valbova', sklon, hreben: 'podel'|'napric', obracene, presah, tl, podkrovi, nadezdivka },
  teren: -0.3,                            // výška terénu vůči ±0,000
  sever: null,                            // azimut osy +y ve stupních (0 = +y míří na sever), null = neznámý
  rezy: [{ id, nazev: 'A', a: [x, y], b: [x, y] }],   // čáry svislých řezů; prázdné = zvolí se samy
}
otvor = { id, typ: 'dvere'|'okno'|'pruchod', stena, s, sirka, z, vyska, panty: 'L'|'P', dovnitr: true }
```

- **Místnost** je mnohoúhelník vnitřního líce stěn, body proti směru hodin (`orientuj` to zajistí). Stěna `i` vede z bodu `i` do bodu `i+1`. `vyska` je světlá výška.
- **Stěny se nezadávají zvlášť.** Zdivo podlaží = sjednocení místností zvětšených o tloušťku obvodové stěny (`m.tl[i]`, jinak `nast.tlObvod`) minus vnitřky místností. Příčka mezi dvěma místnostmi je tedy prostě mezera mezi nimi (`nast.tlPricka` je výchozí mezera při skládání místností vedle sebe). Má-li podlaží `obrys` (venkovní obrys změřený zvenku), zdivo = obrys minus místnosti.
- **Otvor** patří jedné místnosti a jedné její stěně: `s` je vzdálenost od začátku stěny k otvoru, `z` výška parapetu nad podlahou. Otvor prořízne zdivo v celé tloušťce, takže dveře mezi dvěma místnostmi se zadávají **jen jednou**. `dovnitr` = dveře se otevírají do místnosti, které otvor patří; `panty` = na které straně jsou panty při pohledu z té místnosti.
- **Podlaží:** `prepocitejUrovne(p)` po každé změně `kv` nebo pořadí. Názvy `nazvyPodlazi(p)` (1.PP, 1.NP, 2.NP…). Číslo místnosti `cisloMistnosti(p, m)` → `1.03`.
- **Schodiště** patří podlaží, na kterém začíná, a vede o podlaží výš. `schodyGeometrie(s)` → `{ n, obrys, stupne: [{ obrys, i, podesta }], cara }`. Výška stupně = `kv / stupnu`.
- **Střecha** leží na nejvyšším podlaží s místnostmi (`horniPodlazi`). `podkrovi: true` = poslední podlaží je pod šikminou a střecha začíná `nadezdivka` metrů nad jeho podlahou; jinak začíná nad stropem posledního podlaží.
- Zaokrouhlení: `zaokrouhliMistnost(m, p)`, `zaokrouhliOtvor(o, delkaSteny, p, vyska)`. Srovnání do pravých úhlů `srovnej(body)`, natočení do os `doOs(body)`, přesná délka stěny `nastavDelku(m, i, delka)`.
- Tvorba: `novaMistnost(p, { nazev, body, vyska, podlazi })`, `obdelnik(sirka, delka, x, y)`, `poStenach(delky, otoceni)`, `novyOtvor(m, typ, stena, s, { sirka, vyska, z, panty, dovnitr })`, `noveSchodiste(p, podlaziId, {...})`, `pridejPodlazi(p, 'nad'|'pod', { kv })`, `smazPodlazi(p, id)`.
- Kontrola: `zkontroluj(p)` → `[{ mistnost?, otvor?, podlazi?, text }]` – srozumitelná upozornění.
- Ukázka: `ukazka()` – rodinný dům, dvě podlaží, schodiště do U, sedlová střecha.

## Stav (`stav.js`)

```js
stav = { projekt, seznam, podlazi /* id zobrazeného podlaží */, vyber /* {mistnost, stena?, otvor?} | {schodiste} | null */, sken }
odebirej(fn)          // fn(co): 'model' | 'vyber' | 'podlazi' | 'projekt' | 'seznam'; vrací funkci pro odhlášení
zmena()               // po KAŽDÉ úpravě stav.projekt; zmena('model', { doHistorie: false }) během tažení prstem, na konci tahu zmena()
vyber(v), nastavPodlazi(id), aktivniPodlazi(), vybranaMistnost(), zpet(), znovu()
```

## Pohledy (`app.js`)

Každá část aplikace je modul s funkcí `vytvor(koren, app)`, která do prvku `koren` (má třídu `pohled`, zabírá celou plochu mezi hlavičkou a lištou) postaví své rozhraní a vrátí `{ zobraz?(), skryj?(), …vlastní funkce }`. `zobraz` se volá při každém přepnutí na pohled, `skryj` při odchodu (zastavit kameru, animace). `app` nabízí `stav, zmena, oznam, vyber, odebirej, nastavPodlazi, aktivniPodlazi, toast, jdi(nazev), pohled(nazev)` – `await app.pohled('pudorys')` vrátí rozhraní jiného pohledu.

Smluvené funkce pohledů:

- `pudorys` (editor): `pridejMistnost()` otevře zadání nové místnosti; `ukaz(mistnostId)` přepne na její podlaží, vybere ji a vystředí.
- `vykresy`: `ukaz(vykresId)`.

## Stavebnice rozhraní (`ui.js`, `css/app.css`)

`h(tag, atributy, ...deti)` tvoří prvky (i SVG), `tl(text, { ikona, typ, naKlik, popis })` tlačítko (`typ`: `hlavni`, `modra`, `duch`, `obrys`, `nebezpeci`, `velke`, `blok`), `ikona(nazev)`, `toast`, `dialog`, `potvrd`, `zadej({ typ: 'delka' })`, `list({ titul, obsah })` – spodní list (na širokém displeji panel vpravo), `poleDelky({ hodnota, naZmenu })` pole v mm, `radek(popisek, prvek)`, `prepinac(moznosti, hodnota, naZmenu)`, `gesta(el, { zacatek, tah, konec, zoom, klep, dvojklep })` – myš, prst i dva prsty, `Pohled` – posun a zvětšení plátna, `fmt.mm/m/m2`, `parseDelka`, `barva`, `naVzhled`, `nactiStyl`.

Třídy: `.tl`, `.pole`, `.popisek`, `.pole-rada`, `.s-jednotkou`, `.rada` (+ `.mezi`, `.konec`, `.roztah`), `.sloupec`, `.mrizka2`, `.mrizka3`, `.okraj`, `.uzky`, `.karta`, `.stitek`, `.prepinac`, `.seznam`, `.prubeh`, `.napoveda`, `.platno`, `.nastroje`, `.prazdno`, `.tlum`, `.male`, `.tucne`.

## Geometrie (`geometrie.js`)

Mnohoúhelníky jsou ve formátu knihovny polygon-clipping: `MultiPolygon = [Polygon]`, `Polygon = [obrys, ...díry]`, obrys je uzavřený (první bod = poslední).

- `pudorys(p, podlazi)` → `{ podlazi, obrys, plna, hmota, hmotaRez, otvory, mistnosti, schody, diry }` – vše pro půdorys jednoho podlaží. `hmotaRez` je zdivo v rovině vodorovného řezu (1 m nad podlahou), `otvory[i]` má líce `a, b, a2, b2`, směry `e, n`, tloušťku `t`, příznaky `vRezu`, `ven` (vede ven z domu) a `soused` (místnost za otvorem).
- `strecha(p)` → `null` nebo `{ typ, podlazi, podkrovi, zPata, regiony: [{ obrys, rovina }], tv, plan, hreben, zMax, vyska(x, y), telesa }`.
- `dum(p)` → `{ projekt, podlazi: [{ pod, pud }], strecha, telesa, rozsah }` – celý dům najednou. `telesa` jsou hranoly `{ druh, podlazi, polygony, z0, z1 }` (šikmá mají `rovina0`/`rovina1 = [c, gx, gy]`), druhy: `deska`, `stena`, `parapet`, `nadprazi`, `strop`, `podlaha`, `schody`, `strecha`, `stit`.
- `sit(d)` → `[{ druh, podlazi, pozice, normaly }]` trojúhelníky pro 3D (jedna skupina na druh a podlaží).
- `rez(d, A, B)` → `{ delka, rozsah, rezane, mistnosti, zaRezem, teren }` – svislý řez, díváme se doleva od směru A→B.
- `fasady(d)` → rovinné plochy `{ druh, body: [[x, y, z]], n }` pro pohledy.
- `stl(d)` → binární STL v milimetrech.

`d` je výsledek `dum(p)`; funkce si ho umí spočítat i z projektu, ale kdo jich volá víc, ať `dum(p)` spočítá jednou.

## Výkresy – zvyklosti

- Formáty A4–A1 na šířku, okraj 20 mm vlevo a 10 mm jinde, rámeček čarou 0,7 mm, razítko vpravo dole (název akce, místo, obsah výkresu, měřítko, datum, vypracoval, číslo výkresu).
- Tloušťky čar 4 : 2 : 1 – velmi tlustá 0,7 (obrysy řezaných konstrukcí), tlustá 0,35 (viditelné hrany), tenká 0,18 (kóty, šrafy, osy). Řezané zdivo se šrafuje nebo vyplní.
- Půdorys je vodorovný řez 1 m nad podlahou, pohled dolů. Okna nad rovinou řezu čárkovaně.
- Kóty v milimetrech bez jednotky, výškové kóty v metrech na tři místa se znaménkem (±0,000). Kótovací řetězce vně půdorysu: otvory a pilíře, osy/místnosti, celkový rozměr.
- Dveře: šířka/výška (800/1970), oblouk otevírání. Okna: šířka/výška a v závorce výška parapetu, např. 1500/1500 (900).
- Místnosti: číslo v kroužku nebo rámečku, název, plocha na dvě desetinná místa; tabulka místností u půdorysu.
- Schodiště v půdorysu: stupně, výstupní čára se šipkou nahoru a kroužkem u nástupu, počet × výška × šířka stupně; u spodního podlaží přerušení šikmou čarou.
- Řez: řezané konstrukce tlustě s výplní, za řezem tence; výškové kóty podlah, stropů, hřebene, terén.

## Aplikace na iPhonu

Na vlastní adrese (Vercel, `https://…/zamereni`) je to běžná webová aplikace pro iPhone: v Safari se přidá na plochu (Sdílet → Přidat na plochu), dostane vlastní ikonu, běží přes celou obrazovku, funguje bez signálu (`sw.js`) a smí používat kameru naživo i čidla pohybu.

- `index.html` a `app.html` musí zůstat **totožné** (po úpravě jednoho zkopírovat do druhého). `/zamereni` se přesměruje na `/zamereni/app`: ta adresa leží uvnitř složky aplikace, takže fungují poměrné cesty a offline režim má správný dosah.
- Uvnitř Claude (artefakt) nejde service worker, přidání na plochu ani kamera naživo – tam se měří z nahraného videa a soubory se ukládají přes `ulozSoubor`. Rozlišení: `vClaude()` z `instalace.js`.
- Po změně seznamu základních souborů nebo při větší změně zvyšte `VERZE` v `sw.js`.

## Zkoušení

- `node test/server.mjs <port>` spustí stránku na `http://127.0.0.1:<port>/` (vypíše `bezi <port>`).
- Prohlížeč: `const { chromium } = createRequire(import.meta.url)('playwright')` (Playwright je nainstalovaný globálně, Chromium také; nic neinstalovat). Chromium tu neumí H.264 – zkušební videa jsou v AV1 (`.mp4`).
- Výpočty bez prohlížeče se zkouší v Node (`node --test test/`); moduly `model.js`, `geometrie.js`, `matika.js`, `sledovani.js`, `sfm.js`, `fotobod.js`, `mistnost.js` nesmí sahat na `document` ani `window`.
