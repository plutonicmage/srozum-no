# Zaměření – předání práce na Mac

Tenhle soubor je zadání pro Claude spuštěného **na Macu uživatele** (a zároveň přehled pro uživatele, v jakém stavu aplikace je). Práce začala v cloudu, kde nejde sestavit aplikace pro iPhone; pokračuje se na Macu, kde je Xcode.

## Co uživatel chce (jeho slovy)

- „Aplikaci, kde mohu měřit jen pomocí videa nebo mojí kamery na iPhonu, 3D model a udělat z toho výkresy.“
- „Nechci jenom jednu místnost, chci celý rodinný dům se vším.“
- „Nemusíš nikdy mít přesné hodnoty, stačí mi, aby stěny byly na 10 mm a otvory (dveře, okna a podobně) na 50.“
- „Vytvoř mi ji normálně pro iPhone.“ – tedy běžnou aplikaci v telefonu, ne stránku uvnitř Claude.

Uživatel je projektant (zaměření stávajícího stavu, pasporty, dokumentace staveb). Píše česky, odpovídat česky a bez programátorských výrazů.

## Kde co je

- Repozitář `plutonicmage/srozum-no`, větev `claude/quirky-turing-rckru2`. Aplikace je celá ve složce `zamereni/`; zbytek repozitáře je nesouvisející web – nesahat na něj.
- Pravidla a rozhraní modulů: `zamereni/ARCHITEKTURA.md` (závazné, přečíst jako první).
- Pull request do `main` uživatel zatím nechtěl – nevytvářet, dokud o něj výslovně nepožádá. Na `main` je navázané nasazení webu na Vercel.

## Stav k 27. 12. 2026

**Hotové a vyzkoušené** (v Chromiu na rozměrech iPhonu a v Node, nikdy na skutečném iPhonu):

- `js/model.js`, `js/geometrie.js` – model celého domu (podlaží, místnosti, dveře, okna, průchody, schodiště přímé / do L / do U, střecha plochá / pultová / sedlová / valbová, podkroví, terén) a výpočet zdiva, stropů, schodů, střechy, řezů, fasád, 3D sítě a STL. Zkoušeno na sedmi typech domů.
- Kostra aplikace: `index.html` / `app.html`, `js/app.js`, `ui.js`, `stav.js`, `uloziste.js`, `soubory.js`, `projekty.js`, `mereni.js`, `css/app.css` – navigace, ukládání projektů, zpět/znovu, záložka Projekt.
- Webová aplikace na ploše telefonu: `sw.js`, `js/instalace.js`, `manifest.webmanifest` – přidání na plochu ze Safari a provoz bez signálu (zkoušeno na napodobenině Vercelu).
- Výpočetní jádro měření z videa: `js/sledovani.js`, `sfm.js`, `fotobod.js`, `matika.js`. Na veřejných videích natočených z ruky (TUM RGB-D, 640×480): chyba dráhy kamery 1–2,5 cm na 6–9 m, ťuknutý bod se najde asi v 85–90 % případů s chybou kolem 1 cm. Měřítko je z jedné kamery neznámé – vždy je potřeba jedna skutečně změřená délka.
- `js/mistnost.js` – výpočet místnosti z jednoho místa podle čidel telefonu; zkoušeno jen simulací (bez změřené stěny chyba kolem 6–11 cm, s jednou změřenou stěnou do 1–3 cm).

**Rozpracované – napsali je agenti, které přerušil limit využití. Brát jako koncepty: přečíst, vyzkoušet, dokončit nebo přepsat.** Nic z toho není zapojené do aplikace:

- `js/editor-kresba.js`, `js/editor-panely.js` – kreslení půdorysu na plátno a úpravy místností, stěn a otvorů. Chybí hlavní `js/editor.js` (je tam jen výplň).
- `js/video.js`, `js/pracovnik.js` – čtení snímků z videa a worker s 3D rekonstrukcí. V Node dávalo jádro workeru na zkušebním videu stejné výsledky jako původní měření (71 z 71 snímků, chyba dráhy 1 cm); v prohlížeči to nikdo nedokončil ověřovat.
- `test/synteticke/`, `test/presnost.mjs` – generátor umělých videí místností se známými rozměry a zkouška přesnosti. Vzniklo první video, tabulka přesnosti ne.
- `css/pohled3d.css` a rozšířená knihovna `knihovny/three.mjs` (čáry se šířkou) – 3D pohled sám napsaný není.
- Datový model pro komín, sloup, terasu a střešní okno (`novyPrvek` v `model.js`) – geometrie ani výkresy je neznají. Uživatel tuhle část zastavil; pokračovat jen na jeho pokyn.

**Chybí úplně** (v `js/` jsou jen výplně „Připravuje se“): editor domu (`editor.js`, podlaží, schodiště, střecha), výkresy a exporty (`vykres*.js`, `export.js`, `pohled-vykresy.js`), 3D pohled (`pohled3d.js`), rozhraní měření z videa (`sken.js`), měření z jednoho místa (`zivak.js`), automatické testy. Podrobná zadání těchto částí jsou popsaná v `ARCHITEKTURA.md` (rozhraní, zvyklosti výkresů).

## Co udělat na Macu: normální aplikace pro iPhone

Nejdřív zjistit u uživatele (jednou otázkou, výběrem): jaký má iPhone (model – kvůli LiDARu), jestli je na Macu Xcode a jestli má vývojářský účet Apple, nebo jen běžné Apple ID.

Doporučený postup (rozhodnutí je na uživateli):

1. **Projekt v Xcode** (`zamereni/ios/`, SwiftUI, iOS 17+), aplikace „Zaměření“. Podpis osobním týmem jde i s běžným Apple ID (aplikace pak v telefonu vydrží 7 dní, s placeným účtem rok); na iPhonu je potřeba zapnout Režim pro vývojáře.
2. **Měření nativně – je řádově spolehlivější než výpočet z videa:**
   - iPhone s LiDARem (modely Pro od 12 Pro, iPad Pro): **RoomPlan** – sám rozpozná stěny, dveře, okna a otvory s rozměry. Od iOS 17 umí spojit víc místností do jedné stavby (`StructureBuilder` → `CapturedStructure`), když se skenují ve stejné relaci ARKitu. To je cesta k celému domu po podlažích.
   - iPhone bez LiDARu: **ARKit** (sledování polohy s gyroskopem dává skutečné měřítko, takže není potřeba metr): detekce rovin podlahy a stěn, uživatel ťuká na paty stěn a rohy otvorů, body se berou průsečíkem paprsku s rovinou.
   - Výsledek převést do datového modelu z `js/model.js` (místnost = mnohoúhelník vnitřního líce proti směru hodin, otvory na stěnách, výšky), zaokrouhlit funkcemi `zaokrouhliMistnost` / `zaokrouhliOtvor`.
   - Názvy a chování rozhraní RoomPlan a ARKit ověřit v aktuální dokumentaci Applu, ne podle paměti.
3. **Editor, 3D a výkresy** nechat ve webové vrstvě (tenhle kód) zobrazené uvnitř aplikace ve `WKWebView` a propojit mostem: nativní část posílá naměřené místnosti jako JSON, webová vrstva vrací soubory (PDF, DXF, STL) do sdílení a aplikace Soubory. Tím se nepíše editor a výkresy dvakrát. Dokončit je potřeba hlavně `editor.js`, výkresy s exportem do PDF a zapojení do kostry.
4. Výpočet z videa (`sken.js` nad `video.js`) je záložní cesta pro telefony bez LiDARu a pro videa natočená někým jiným – až po bodech 1–3.

Pořadí podle užitku pro uživatele: sestavit a nahrát do iPhonu aplikaci s měřením jedné místnosti → více místností a podlaží → editor a opravy rozměrů → výkresy a PDF → 3D, DXF, zbytek.

## Pravidla, která platí dál

- Stěny na 10 mm, otvory na 50 mm (`projekt.nast.stena`, `projekt.nast.otvor`). Uživatel vidí a zadává milimetry.
- Aplikace nepředstírá přesnost: ukazovat odhad nejistoty, každý rozměr musí jít přepsat ručně (laser, metr).
- Texty česky a lidsky. Výkresy podle zvyklostí ČSN 01 3420 (viz `ARCHITEKTURA.md`).
- `index.html` a `app.html` musí zůstat totožné.
- **Šetřit limitem.** V cloudu běželo 15 agentů najednou, spotřebovali celý pětihodinový limit za půl hodiny a žádný nedokončil. Pracovat po částech, nejvýš pár agentů najednou, hotové části průběžně ukládat do gitu.
- Výsledky hlásit poctivě: co je vyzkoušené na skutečném iPhonu a co jen v simulátoru nebo prohlížeči.

## Jak to spustit a zkoušet

- Webová vrstva: ve složce `zamereni/` spustit `node test/server.mjs 8080` (nebo `python3 -m http.server 8080`) a otevřít `http://localhost:8080/app.html`. Nový prohlížeč otevře ukázkový dům o dvou podlažích.
- Zkouška přesnosti z videa: `test/synteticke/generuj.mjs` a `test/presnost.mjs` (potřebují Node, ffmpeg, Playwright a three.js; návod je v hlavičkách souborů).
- Zkušební videa a data (TUM RGB-D, umělá videa) v repozitáři nejsou – jsou velká; dají se stáhnout nebo vyrobit znovu.
