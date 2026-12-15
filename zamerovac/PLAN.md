# Zaměřovač – plán aplikace

Aplikace pro iPad na zaměřování půdorysů: rukou (Apple Pencil) nakreslíš
náčrt, aplikace z tahů udělá rovné čáry, a jakmile změříš stěny laserovým
dálkoměrem Bosch (přes Bluetooth), výkres se sám přepočítá do skutečného
měřítka.

## 1. Cíl a hlavní scénář práce

1. Na místě založíš projekt (např. „RD Novák – 1. NP“).
2. Tužkou nahrubo nakreslíš místnost – klidně jedním tahem celý obdélník.
   Aplikace tah rozpozná jako rovné úseky, zarovná je na vodorovně/svisle
   (případně 45°) a uzavře obrys.
3. Klepneš na první stěnu a zmáčkneš tlačítko na měřáku Bosch.
   Hodnota přijde přes Bluetooth, zapíše se ke stěně a celý náčrt se
   přepočítá do skutečného měřítka.
4. Výběr sám přeskočí na další stěnu → měříš dál, jen mačkáš tlačítko na
   měřáku. Nezměřené stěny ukazují odhad „≈ 3,85“.
5. Když jsou míry v rozporu (např. protilehlé stěny se liší), čára zčervená
   a ukáže rozdíl – hned víš, co přeměřit.
6. Aplikace spočítá plochy místností (m²).
7. Export do PDF (v měřítku 1:50 / 1:100 …), DWG pro AutoCAD a DXF (pro ostatní CAD, v mm).

Funguje i obrácené pořadí: nejdřív změříš, pak klepneš na stěnu, ke které
míra patří. Míru jde zadat i ručně.

## 2. Technologie (rozhodnutí)

| Otázka | Rozhodnutí | Proč |
|---|---|---|
| Nativní aplikace, nebo web? | **Nativní (Swift, SwiftUI + UIKit)** | Safari na iPadu **neumí Web Bluetooth**, takže webová aplikace by se k měřáku nepřipojila. |
| Jak dostat aplikaci na iPad bez Macu? | **Balíček Swift Playgrounds (`.swiftpm`)** | Swift Playgrounds (zdarma z App Store) umí aplikaci sestavit a spustit přímo na iPadu. Stejný balíček jde otevřít i v Xcode na Macu. |
| Kreslení | Vlastní kreslicí plocha (UIKit) | Plná kontrola: tužka kreslí, prst posouvá/zoomuje, tah tužkou se hned převádí na čáry. |
| Bluetooth | CoreBluetooth, BLE protokol Bosch | Služba `02A6C0D0-0451-4000-B000-FB3210111989`, charakteristika `02A6C0D1-…`, zapnutí synchronizace `C0 55 02 01 00 1A`, měření chodí jako `C0 55 10 06 …` s délkou (float32, metry) na bajtech 7–10. |
| Měřítko | Výkres je vnitřně vždy v metrech | První změřená stěna „zkalibruje“ celý náčrt (rovnoměrné zvětšení/zmenšení), další míry dopočítává řešič vazeb. |
| Data | JSON soubory v aplikaci | Jednoduché, zálohovatelné, export přes sdílení. |

### Které měřáky Bosch
Protokol výše je ověřený u řady **GLM 50 C / GLM 50-27 C(G) / GLM 120 C (GLM 400 C)**
a příbuzných BLE modelů. Starší **GLM 100 C** používá jiný („MT“) protokol –
pokud máš ten, aplikace ho najde, ukáže jeho služby v protokolu (logu)
a podporu doplníme. Proto má aplikace obrazovku s „surovými“ daty z měřáku.

## 3. Architektura

```
Zamerovac.swiftpm/
├── Package.swift            – definice aplikace (ikona, Bluetooth oprávnění)
├── App/                     – vstup aplikace, nastavení
├── Core/                    – čistá logika bez UI (testovaná na počítači)
│   ├── Vec2.swift           – 2D vektory
│   ├── PlanModel.swift      – body, čáry (stěny/pomocné), míry, zámky směru
│   ├── StrokeRecognizer.swift – tah tužkou → rovné úseky, přichytávání úhlů
│   ├── ConstraintSolver.swift – přepočet tvaru podle naměřených délek
│   ├── PlanAnalysis.swift   – délky, rozpory, místnosti a plochy
│   ├── Units.swift          – formát délek (m / cm / mm), čtení vstupu
│   ├── BoschProtocol.swift  – dekódování paketů z měřáku
│   ├── CADDrawing.swift     – výkres pro CAD (hladiny, čáry, oblouky, texty), kódování Windows-1250
│   ├── DXFExporter.swift    – export DXF (R12)
│   └── DWGExporter.swift    – export DWG (AutoCAD 2000), zapsaný přímo podle specifikace ODA
├── Bluetooth/BoschMeter.swift – připojení k měřáku (CoreBluetooth)
├── Editor/                  – kreslicí plocha, panel vlastností, nástroje
├── Projects/                – seznam projektů, ukládání
└── Export/                  – PDF výkres, sdílení souborů
```

### Řešič vazeb (jak se výkres „přizpůsobí“)
Každá čára může mít:
- **naměřenou délku** (z měřáku nebo ručně),
- **zámek směru** (vodorovně / svisle / 45° – nastaví se sám při kreslení).

Řešič opakovaně posouvá body tak, aby platily všechny délky a směry
(iterativní metoda, stovky kroků za zlomek sekundy). Nezměřené čáry se
„natáhnou“ podle potřeby. Uzavřený obrys s nesouhlasnými mírami rozdělí
chybu a čáry s rozporem nad 5 mm se zbarví červeně.

### Rozpoznání tahu
1. Zjednodušení tahu (Ramer–Douglas–Peucker) → lomená čára.
2. Odstranění krátkých „zákmitů“ a sloučení téměř rovných úseků.
3. Přichycení směru na násobky 45° (tolerance 8°) → zámek směru.
4. Rohy = průsečíky sousedních přímek (ostré rohy i z ledabylého tahu).
5. Konec u začátku → uzavřený obrys. Konce u existujícího bodu/čáry →
   napojení (u čáry se rozdělí).

## 4. Etapy vývoje

| # | Etapa | Stav |
|---|---|---|
| 1 | Plán, kostra projektu Swift Playgrounds | ✅ |
| 2 | Jádro: model, rozpoznání tahu, řešič, místnosti, jednotky (+ testy) | ✅ |
| 3 | Bluetooth Bosch: hledání, připojení, příjem měření, log | ✅ |
| 4 | Editor: kreslení tužkou, posun/zoom prsty, výběr, panel stěny, zpět/vpřed, guma | ✅ |
| 5 | Projekty (ukládání), export PDF v měřítku a DXF, sdílení | ✅ |
| 6 | Místnosti (číslo, název, světlá výška, objem), dveře / okna / průchody měřené laserem, výkaz místností a výpis otvorů v PDF, otvory v DXF | ✅ |
| 7 | **Test na iPadu s tvým měřákem** – doladění protokolu a ovládání | ⏳ čeká na tebe |
| 7a | Export DWG (AutoCAD 2000) – ověřeno převodníkem ODA, knihovnou LibreDWG a auditem ezdxf | ✅ |
| 8 | Další nápady: tloušťka zdí, fotky k místnostem, více podlaží v jednom projektu | 💡 |

### Místnosti a otvory (etapa 6)
- **Místnosti** vznikají samy z uzavřených obrysů stěn. Jejich údaje (číslo,
  název, světlá výška) jsou uložené zvlášť a k místnosti se váží bodem uvnitř
  a body obrysu – když dokreslíš příčku, název zůstane té části, kde byl,
  a druhá část dostane nové číslo.
- **Otvory** (dveře, okno, průchod) leží na stěně: šířka, odsazení od rohu
  (od začátku nebo od konce stěny), výška a u oken parapet. Při rozdělení
  stěny se otvor přesune na správnou polovinu.
- **Laser zapisuje podle výběru:** stěna → délka; otvor → postupně šířka,
  odsazení, výška, parapet; místnost → světlá výška.

## 5. Rizika a otevřené otázky
- **Model měřáku** – potřebuju vědět přesný typ (štítek na zadní straně),
  hlavně jestli nejde o starší GLM 100 C.
- Kód jsem psal bez Macu: logika je otestovaná na počítači, uživatelské
  rozhraní poprvé sestaví až Swift Playgrounds/Xcode. Pokud Playgrounds
  nahlásí chybu, pošli mi screenshot – opravím.
- Na měřáku musí být zapnutý Bluetooth (u některých modelů po každém
  zapnutí) a nesmí být zároveň připojený k aplikaci Bosch MeasureOn.
