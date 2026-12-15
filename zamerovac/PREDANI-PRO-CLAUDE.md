# Předání projektu „Zaměřovač“ – kontext pro Clauda

> **Pro uživatele:** Tento soubor přetáhni do okna Clauda (Claude Code nebo Claude
> v aplikaci na Macu). Nejlépe spolu se složkou `zamerovac` z rozbaleného ZIPu
> `Zamerovac-v0.3.zip`. Pak napiš třeba: *„Přečti si předání a pokračuj na Zaměřovači.“*
> Claude v něm najde všechno: co aplikace dělá, jak je postavená, co je hotové
> a ověřené a co je potřeba udělat dál.
>
> **Pro Clauda:** Toto je předávací dokument z předchozí relace (Claude Code v cloudu,
> Linux, bez Macu a bez iPadu). Přečti ho celý, než začneš měnit kód. Údaje o stavu
> platí k 15. 12. 2026. Ověř je v kódu a v `git log`, než se o ně opřeš.

---

## 1. Uživatel a jak s ním mluvit

- Česky mluvící uživatel, vede projekční kancelář (zaměření staveb, pasporty,
  projektová dokumentace). **Není programátor.**
- Píše česky, často bez diakritiky. **Odpovídej česky**, srozumitelně, bez žargonu.
  Kroky na iPadu a Macu popisuj jako návod klepnutí po klepnutí.
- Má **nový základní iPad** s Apple Pencil a **laserový dálkoměr Bosch s Bluetooth**
  (přesný model zatím neuvedl; řada GLM … C).
- Výkresy dál zpracovává v **AutoCADu**. Proto výslovně chtěl **export do DWG**.
  **Export do Wordu výslovně nechce.**

### Co uživatel postupně zadal (shrnutí jeho zpráv)
1. Aplikace na zaměřování: kreslit na tabletu tužkou, nejlépe rovnou rovné čáry,
   výkres se přizpůsobí skutečným rozměrům a měřítku. iPad (základní model)
   s Apple Pencil, propojení s měřákem Bosch přes Bluetooth. Nejdřív plán,
   pak postupně vytvořit.
2. Pokračovat a všechno někam uložit (Google Drive nebo jinam). Výsledek: GitHub,
   ZIP a koncept e-mailu v jeho Gmailu s přílohou.
3. Žádný Word, ale **export do DWG**. Pokračovat. Odpoledne aplikaci vyzkouší.
   Chce **návod k instalaci na iPad** (je v `NAVOD-INSTALACE.md`).
4. Chce tento soubor, aby mohl práci předat Claudovi na svém Macu.

---

## 2. Co aplikace umí

**Zaměřovač** je nativní aplikace pro iPad (SwiftUI + UIKit), balíček Swift Playgrounds:

- **Kreslení tužkou:** tah se rozpozná jako rovné úseky. Směry se přichytí na 90°
  (volitelně na 45°) a zamknou. Rohy vzniknou z průsečíků přímek. Uzavřený tah vytvoří
  uzavřený obrys. Konec tahu na existujícím bodu nebo stěně se napojí (stěnu rozdělí).
- **Prsty:** jeden prst posouvá, ťuká (výběr) a táhne body. Dva prsty posouvají a zoomují.
  Volitelný režim kreslení prstem. Guma. Zpět/vpřed (200 kroků).
- **Měření laserem Bosch:** vybraná stěna dostane naměřenou délku. **První měření
  kalibruje celý náčrt** (rovnoměrné přeškálování, pohled se kompenzuje, aby nic
  neskočilo). Další míry tvar upřesní řešičem vazeb. Nezměřené délky se zobrazí
  s „≈“, rozpory červeně. Volitelně automatický posun na další stěnu.
- **Místnosti** vznikají samy z uzavřených obrysů. Mají číslo, název, světlou výšku
  (měřitelnou laserem), plochu, obvod a objem.
- **Otvory** (dveře, okna, průchody) leží na stěně. Šířka, odsazení od začátku nebo
  konce, výška a parapet se dají měřit laserem postupně. Dveře mají 4 směry otevírání.
- **Projekty** se ukládají jako JSON v Documents/Projekty. Je i záloha a import JSON.
- **Exporty:**
  - PDF A4 naležato v automaticky zvoleném měřítku 1:20–1:1000, s rohovým razítkem,
    výkazem místností a výpisem otvorů.
  - **DWG (AutoCAD 2000)**.
  - DXF R12.
  - JSON záloha.

---

## 3. Stav k předání

| Oblast | Stav |
|---|---|
| Jádro (`Core/`, čistý Swift + Foundation) | hotové, **117 automatických kontrol prochází** (`Testy/spust-testy.sh`) |
| DWG export | hotový. Ověřený převodníkem **ODA File Converter 27.11** (DWG→DXF, audit bez chyb), knihovnou **LibreDWG 0.13.3** (všech 85 CRC sedí) a auditem **ezdxf** (0 chyb). Prošel prázdný výkres i výkres s 1 859 prvky. **Ve skutečném AutoCADu zatím neotevřený.** |
| DXF export | hotový, ověřený ezdxf (0 chyb) |
| UI (SwiftUI/UIKit), Bluetooth, PDF | napsané, prošlo `swiftc -parse` a částečná typová kontrola se stuby. **Nikdy nebylo přeloženo Apple překladačem** (předchozí relace neměla Mac). |
| Protokol měřáku Bosch | podle veřejných zdrojů (open-source projekty). **Na skutečném měřáku neověřený.** |
| Test na iPadu | **čeká na uživatele** (chystal se odpoledne 15. 12. 2026) |

**Nejpravděpodobnější první problémy:**
1. chyby překladu v UI souborech (`Editor/`, `Projects/`, `Bluetooth/MeterView.swift`,
   `Export/PDFExporter.swift`, `App/`),
2. Bluetooth: konkrétní model měřáku může posílat jiné pakety (viz log v aplikaci),
3. drobnosti v ovládání tužkou a prsty.

---

## 4. Kde je kód

- **GitHub:** `plutonicmage/srozum-no`, větev **`claude/focused-knuth-9o86zd`**,
  složka **`zamerovac/`**. Bez pull requestu, nic není sloučené do `main`.
  - Zbytek repozitáře je **nesouvisející webová stránka** (Vercel, „Srozuměno“).
    Nesahej na ni. `/.vercelignore` obsahuje `zamerovac`, aby se aplikace
    nenasazovala na web.
- **ZIP:** `Zamerovac-v0.3.zip` (uživatel ho má v konverzaci i v konceptu e-mailu).
  Obsahuje složku `zamerovac/` (kód je stejný jako na GitHubu) a navíc
  `zamerovac/Ukazky/vzor.dwg` a `vzor.dxf`. Tento soubor a `CLAUDE.md` vznikly po ZIPu,
  jsou jen na GitHubu a zvlášť.
- Hlavní commity: `827e3a8` (základ), `a307bab` (místnosti a otvory),
  `fba425c` (DWG), `10f4085` (návod k instalaci), poté commit s tímto předáním.

---

## 5. Struktura projektu

```
zamerovac/
├── README.md                 přehled pro uživatele, ovládání, měřák Bosch
├── PLAN.md                   plán, rozhodnutí, etapy vývoje
├── NAVOD-INSTALACE.md        instalace na iPad krok za krokem + první test
├── PREDANI-PRO-CLAUDE.md     tento soubor (na GitHubu; v ZIPu v0.3 není, uživatel ho má zvlášť)
├── CLAUDE.md                 odkaz na tento soubor (na GitHubu; v ZIPu v0.3 není)
├── Testy/
│   ├── main.swift            testy jádra (vlastní mini-harness, bez XCTest)
│   ├── spust-testy.sh        swiftc Core/*.swift + Testy/main.swift → spustit
│   ├── Vzor/main.swift       ukázkový byt 2+kk → vzor.dxf + vzor.dwg
│   └── vzorove-exporty.sh    ./Testy/vzorove-exporty.sh <složka>
└── Zamerovac.swiftpm/        balíček aplikace (Swift Playgrounds i Xcode)
    ├── Package.swift         tools 5.9, iOS 17, .iOSApplication, bundle cz.zamerovac.app,
    │                         capability .bluetoothAlways, ikona .placeholder(icon: .pencil)
    ├── App/
    │   ├── ZamerovacApp.swift     @main; ProjectStore, BoschMeter, AppSettings jako EnvironmentObject
    │   └── AppSettings.swift      nastavení (UserDefaults: unit, autoAdvance, fingerDraws,
    │                              snap45, showGrid, autoConnect) + SettingsView
    ├── Core/                 ČISTÝ Swift + Foundation (žádné UIKit/SwiftUI) – testovatelné všude
    │   ├── Vec2.swift             vektor + geometrie (průsečíky, vzdálenosti, plocha, těžiště, contains)
    │   ├── PlanModel.swift        Plan: uzly, hrany (stěna/pomocná, měřená délka, zámek úhlu),
    │   │                          otvory, údaje místností; addPolyline (přichycení, dělení hran),
    │   │                          splitEdge, mergeNode, scale…; Codable s formatVersion 2
    │   ├── StrokeRecognizer.swift tah → rovné úseky (RDP, slučování, PCA přímky, přichycení úhlů)
    │   ├── ConstraintSolver.swift Gauss-Seidel/PBD: délky + zámky směru; fixed/onlyMove
    │   ├── MeasurementWorkflow.swift přiřazení měření stěně, kalibrace prvním měřením, další stěna
    │   ├── PlanAnalysis.swift     délky, rozpory (tolerance 5 mm), místnosti (rovinné stěny), otvory
    │   ├── Rooms.swift            párování údajů místností s obrysy, číslování, geometrie dveří
    │   ├── Units.swift            m/cm/mm, desetinná čárka, čtení vstupu
    │   ├── BoschProtocol.swift    UUID, příkazy, dekódování paketů
    │   ├── CADDrawing.swift       společný výkres pro DXF/DWG (hladiny, čáry, oblouky, texty)
    │   │                          + vlastní kódování Windows-1250 (CP1250.encode)
    │   ├── DXFExporter.swift      DXF R12 (ASCII, mm, ANSI_1250)
    │   └── DWGExporter.swift      DWG R2000/AC1015 psaný bit po bitu (viz kap. 7.6)
    ├── Bluetooth/
    │   ├── BoschMeter.swift       CoreBluetooth: hledání, připojení, indikace, auto-reconnect,
    │   │                          log, zapamatované zařízení (bosch.lastDeviceID/Name)
    │   └── MeterView.swift        obrazovka měřáku (stav, seznam, log „Pro ladění“)
    ├── Editor/
    │   ├── EditorModel.swift      stav editoru: výběr (stěna/otvor/místnost), nástroje, undo/redo,
    │   │                          zpracování tahů a ťuknutí, směrování měření, otvory, místnosti
    │   ├── PlanCanvas.swift       UIView: dotyky tužky/prstů, pinch/pan, živá stopa (CAShapeLayer)
    │   ├── PlanRenderer.swift     kreslení výkresu (Core Graphics) – obrazovka i tisk do PDF
    │   └── EditorScreen.swift     SwiftUI obrazovka, lišta, inspektory (Edge/Opening/Room), exporty
    ├── Export/PDFExporter.swift   PDF A4 + tabulky; Exports.write, ShareItem, ActivityView
    └── Projects/
        ├── ProjectStore.swift     ukládání projektů (JSON, ISO 8601)
        └── ProjectListView.swift  seznam projektů, import zálohy, HelpView (nápověda)
```

---

## 6. Hlavní rozhodnutí (a proč)

| Rozhodnutí | Proč |
|---|---|
| Nativní iOS aplikace, ne web | Safari na iPadu nemá Web Bluetooth, bez něj se k měřáku nepřipojíš. |
| Balíček **Swift Playgrounds** (`.swiftpm`) | Uživatel nemá jistě Mac. Playgrounds na iPadu umí aplikaci přeložit a spustit zdarma. V Xcode na Macu jde otevřít taky. |
| `Core/` bez UI frameworků | Logika jde testovat překladačem `swiftc` kdekoli (Linux, Mac) bez simulátoru. |
| Žádné externí balíčky | Jednodušší sestavení ve Swift Playgrounds, nic se nestahuje. |
| DWG zapsaný vlastním kódem | Na iOS není použitelná knihovna pro zápis DWG (ODA SDK je placené). Formát R2000 je nekomprimovaný a popsaný. |
| DWG verze **AutoCAD 2000** | Nejnovější verze bez komprese a šifrování sekcí. Otevřou ji všechny AutoCADy od 2000 a klony (BricsCAD, ZWCAD, ProgeCAD, DraftSight). |
| Jednotky výkresu **mm**, osa y nahoru | Standard v české stavařině. V aplikaci je y dolů, při exportu se převrací. |
| Texty v **Windows-1250** (`$DWGCODEPAGE ANSI_1250`) | Česká diakritika v AutoCADu. Vlastní převodní tabulka, protože Linux Foundation CP1250 neumí. Znaky mimo kódovou stránku → „?“. |

---

## 7. Technické detaily, které nejsou vidět na první pohled

### 7.1 Rozpoznání tahu (`StrokeRecognizer`)
- Prahy se škálují podle zoomu: `forScreen(pixelsPerMeter: s, …)`. Zjednodušení (RDP) 9/s,
  minimální úsek 22/s, uzavření 30/s (případně 6 % délky tahu).
- Každý úsek je proložený přímkou (PCA) přes **prostředních 20–80 % surových bodů**.
  Zaoblené rohy pak nezkracují stěny (dřív posouvaly stěny o ~7,5 cm dovnitř).
- Přichycení na násobek 90° (nebo 45°) v toleranci 8° nastaví **zámek směru**.

### 7.2 Řešič (`ConstraintSolver`)
- Gauss-Seidel / position-based: měřené délky + zámky směru (projekce na normálu).
- Max. 4 000 iterací, tolerance 1e-5 m. 60 místností se vyřeší za zlomek ms.
- `fixed` = pevné uzly, `onlyMove` = hýbe se jen danými uzly (u nových tahů).

### 7.3 Měření a kalibrace (`MeasurementWorkflow.assign`)
- První měření v náčrtu přeškáluje celý výkres kolem kotevního uzlu. `EditorModel`
  pak upraví pohled, aby obraz neposkočil.
- Další měření řešičem drží konec s víc změřenými sousedy.

### 7.4 Místnosti a otvory
- Místnosti = ohraničené stěny rovinného grafu z hran typu stěna (kladná orientovaná
  plocha při y dolů). Pomocné čáry místnosti netvoří.
- `RoomInfo` (číslo, název, výška) se k obrysu páruje kotvou uvnitř polygonu
  a překryvem uzlů (`RoomMatcher`). Po každé změně se volá `Plan.syncRoomInfos()`.
- Otvor: `edgeID`, `offset` (od začátku nebo `fromEnd`), šířka, výška, parapet, `swing` 0–3
  (bit 0 = závěs u p2, bit 1 = opačná strana). Při `splitEdge` otvor přejde na správnou půlku.

### 7.5 Bosch BLE (`BoschProtocol`, `BoschMeter`)
- Služba `02A6C0D0-0451-4000-B000-FB3210111989`, charakteristika `02A6C0D1-…` (indikace + zápis).
- Po připojení se zapíše `C0 55 02 01 00 1A` (auto sync). Měřák pak posílá každé měření.
- Paket s měřením: `C0 55 10 06 …`, **float32 LE v metrech na bajtech 7–10**.
  Bajt 3 ≠ 0x06 → data nejsou připravená.
- Dálkové spuštění `C0 56 01 00 1E` je experimentální.
- Starý **GLM 100 C** používá jiný protokol (služba `00005301-0000-0041-5253-534F46540000`).
  Aplikace ho jen rozpozná. Podpora by se musela doplnit.
- Hledá se bez filtru služby. Jména GLM/PLR/GLR/BOSCH/ZAMO se označí jako Bosch.
  Přepínač „Zobrazit i jiná zařízení“.
- Stejná hodnota do 1 s se ignoruje (duplicitní indikace). V logu je posledních 300 řádků,
  v aplikaci je tlačítko „Zkopírovat protokol“.

### 7.6 DWG (`DWGExporter.swift`) – jak je soubor postavený
Podle *ODA Open Design Specification for .dwg files* a zdrojů LibreDWG 0.13.3.
Rozložení napodobuje to, co zapisuje převodník ODA.

- Hlavička „AC1015“, 6 záznamů sekcí. CRC hlavičky = CRC-16 (seed 0) ^ **0x8461**
  (konstanta pro 6 sekcí). Sentinel.
- Pořadí v souboru: hlavička (97 B) → AuxHeader (123 B) → prázdný náhled (37 B) →
  proměnné výkresu → třídy → objekty (v pořadí handlů) → mapa objektů → ObjFreeSpace (53 B)
  → druhá hlavička → šablona (MEASUREMENT = 1, metrické).
- Bitové typy B, BB, BS, BL, BD, DD (zapisuje jen 00 nebo 11), RC, RS, RL, RD, TV
  (délka včetně koncové nuly), H (kód<<4 | délka, bajty big-endian), CMC = BS index barvy.
- Objekt: MS velikost | BS typ | RL bitsize (bity od typu po konec dat, bez handlů) |
  H vlastní handle | BS 0 (EED) | data | handly | zarovnání | CRC (seed 0xC0C1 přes MS + data).
- Prvky mají `nolinks = 0` a explicitní předchozí/další handle, entmode 2 (model) nebo 1 (papír).
- Pevné handly 0x01–0x24 (bez 0x04 a 0x13) jako v prázdném výkresu AutoCADu.
  Hladiny od 0x25, prvky od 0x30. HANDSEED = poslední + 1. Celkem 34 pevných objektů.
- Třídy: 500 ACDBDICTIONARYWDFLT, 501 ACDBPLACEHOLDER, 502 LAYOUT.
- Mapa objektů: stránky ≤ ~2 000 B, velikost a CRC **big-endian**, dvojice modulárních znaků
  (přírůstek handlu, přírůstek adresy). Na konci prázdná stránka (velikost 2).
- Text: střed účaří (halign 1). Vkládací bod = bod zarovnání, stejně jako u ODA.
  AutoCAD si polohu dopočítá.
- `Testy/main.swift` → `verifyDWG()` kontroluje CRC hlavičky, sekcí, mapy a **každého objektu**.

**Ověření mimo Swift** (předchozí relace na Linuxu):
```
ODAFileConverter <vstup> <výstup> ACAD2018 DXF 0 1 "*.dwg"   # bez .err = bez chyb auditu
dwgread -v3 soubor.dwg -o /dev/null | grep check_CRC         # LibreDWG, všechna CRC „==“
python: ezdxf.readfile(...).audit()                           # na DXF z převodníku ODA
```
Varování LibreDWG „Object handle not found 0x…“ u HANDSEED je normální, odkazuje na další volný handle.

### 7.7 PDF (`PDFExporter`)
A4 naležato. Měřítko se volí z řady 1:20 … 1:1000. Rohové razítko, měřítko, grafické měřítko.
Na dalších stranách „Výkaz místností“ a „Výpis otvorů“ se stránkováním (`drawTable`).

---

## 8. Jak pracovat na Macu

### Testy jádra (stačí Xcode nebo Command Line Tools)
```bash
cd zamerovac
./Testy/spust-testy.sh                 # očekávej: „117 kontrol prošlo, 0 selhalo“
./Testy/vzorove-exporty.sh /tmp        # vytvoří /tmp/vzor.dxf a /tmp/vzor.dwg
```

### Přeložit celou aplikaci (to předchozí relace nemohla)
1. `open zamerovac/Zamerovac.swiftpm` → otevře se v Xcode.
2. Cíl: iPad simulátor (Bluetooth v simulátoru nefunguje, kreslení a exporty ano)
   nebo připojený iPad (podepsání Apple ID uživatele, Signing & Capabilities).
3. Z příkazové řádky (název schématu ověř přes `xcodebuild -list`):
   ```bash
   cd zamerovac/Zamerovac.swiftpm
   xcodebuild -list
   xcodebuild -scheme Zamerovac -destination 'generic/platform=iOS Simulator' build
   ```

### Zásady pro úpravy
- `Core/` musí zůstat **jen Foundation**. Nové funkce jádra pokryj testem v `Testy/main.swift`.
- Kompatibilita se **Swift Playgrounds**:
  - žádné externí balíčky ani zdroje mimo Swift soubory,
  - `Package.swift` drž ve stylu `AppleProductTypes`,
  - Playgrounds ho může přepsat,
  - jazykový režim Swift 5 (tools 5.9).
- Texty v UI jsou **česky**.
- Po změně uživateli vždy řekni, jak novou verzi dostane na iPad. Postup je
  v `NAVOD-INSTALACE.md`: nový ZIP → Soubory → otevřít `.swiftpm` → ▶︎. Projekty
  předtím zálohovat přes „Záloha projektu (.json)“.
- Git: uživatel rozhodne, do které větve se pracuje. Dosud se pracovalo ve větvi
  `claude/focused-knuth-9o86zd`.

---

## 9. Co dělat dál (podle priority)

1. **Přeložit aplikaci v Xcode a opravit chyby překladu** v UI souborech. To je nejpravděpodobnější
   překážka první zkoušky. Pak spustit v iPad simulátoru a projít kreslení, výběr, otvory,
   místnosti, exporty.
2. **Zapracovat výsledky zkoušky uživatele na iPadu.** Zeptej se na model měřáku a na log
   z obrazovky měřáku („Pro ladění → Zkopírovat protokol“), pokud měření nechodí.
3. **Ověřit DWG v AutoCADu.** Uživatel má AutoCAD. Ať otevře `Ukazky/vzor.dwg` a export
   z aplikace a zkusí AUDIT. Kdyby AutoCAD něco hlásil, porovnej s výstupem převodníku ODA.
4. Nápady (zatím neschválené uživatelem):
   - tloušťka zdí (dvojčára),
   - fotky k místnostem,
   - víc podlaží v projektu,
   - kóty jako skutečné kótovací objekty v DWG,
   - podpora GLM 100 C (MT protokol),
   - TestFlight pro trvalou instalaci.

---

## 10. Známá rizika a otevřené otázky

- UI kód zatím neviděl Apple překladač. Čekej drobné chyby typů nebo API.
- Oprávnění Bluetooth u aplikací spuštěných ve Swift Playgrounds se může v Nastavení
  zobrazovat u „Swift Playgrounds“.
- `ProjectStore` používá `startAccessingSecurityScopedResource` (jen iOS) při importu.
- Text v DWG: vkládací bod = bod zarovnání. AutoCAD by měl polohu přepočítat.
  Kdyby texty po otevření byly posunuté, je potřeba spočítat skutečný vkládací bod
  podle šířky písma.
- Měřák: konkrétní model uživatele zatím není znám.
