# Jak dostat Zaměřovač na iPad – návod krok za krokem

Aplikace se na iPad dostane přes **Swift Playgrounds**, bezplatnou aplikaci od Apple.
Nepotřebuješ Mac ani vývojářský účet. Celé to zabere asi 10 minut.

---

## Co budeš potřebovat

- **iPad** s iPadOS 17 nebo novějším. Nový základní iPad je v pořádku.
- **Apple Pencil**, který tvůj iPad podporuje (u základního iPadu Apple Pencil USB-C
  nebo 1. generace). Na přítlaku nezáleží, aplikace ho nepotřebuje.
- **Měřák Bosch s Bluetooth** (GLM 50 C, GLM 50-27 C, GLM 120 C…).
- Soubor **`Zamerovac-v0.3.zip`**: máš ho v e-mailu (koncept „Zaměřovač – nová verze“
  v Gmailu) a v této konverzaci.

---

## Krok 1 – Nainstaluj Swift Playgrounds

1. Na iPadu otevři **App Store**.
2. Vyhledej **Swift Playgrounds** (vydavatel Apple) a nainstaluj ho. Je zdarma.
3. Jednou ho otevři, ať se dokončí první spuštění, a zase ho zavři.

## Krok 2 – Ulož projekt do iPadu

Vyber si jednu z cest.

**A) Z e-mailu (nejjednodušší)**
1. Na iPadu otevři Gmail a v **Konceptech** najdi „Zaměřovač – nová verze“.
2. Klepni na přílohu `Zamerovac-v0.3.zip` → ikona sdílení → **Uložit do Souborů**
   → vyber **Na mém iPadu** → **Uložit**.

**B) Z Google Disku**
1. Nahraj ZIP na Google Disk (z počítače nebo z telefonu).
2. Na iPadu v aplikaci Google Disk u souboru klepni na **⋯ → Otevřít v… → Uložit do Souborů**.

**C) Z GitHubu**
1. V Safari otevři repozitář, přepni na větev `claude/focused-knuth-9o86zd`.
2. **Code → Download ZIP**. ZIP se uloží do složky Stažené soubory.

## Krok 3 – Rozbal a otevři projekt

1. Otevři aplikaci **Soubory** a najdi uložený ZIP.
2. **Klepni na ZIP** – vedle něj se objeví rozbalená složka.
3. Otevři ji. U varianty C ještě otevři složku `zamerovac`.
4. Klepni na **`Zamerovac.swiftpm`** (ikona s ptáčkem Swiftu).
   Projekt se otevře ve Swift Playgrounds.
   - Když se místo toho otevře jen náhled složky, podrž na ní prst →
     **Sdílet** → **Swift Playgrounds**.

## Krok 4 – Spusť aplikaci

1. Ve Swift Playgrounds klepni nahoře na **▶︎ (Spustit)**.
2. První sestavení trvá asi 1–2 minuty. Pak se aplikace otevře vpravo v náhledu.
3. Ikonou pro roztažení ji zvětši **přes celou obrazovku**.
4. Příště stačí: Swift Playgrounds → projekt **Zamerovac** → ▶︎.

> **Když sestavení skončí chybou:** udělej screenshot chybového hlášení (nebo víc,
> když jich je víc) a pošli mi ho. Uživatelské rozhraní jsem psal bez Macu, takže
> tohle je jeho první kontrola překladačem od Apple. Oprava bývá rychlá.

## Krok 5 – Připoj měřák Bosch

1. Zapni měřák a **zapni na něm Bluetooth** (u řady GLM tlačítkem nebo v menu;
   u některých modelů se musí zapínat po každém zapnutí měřáku).
2. Měřák **nepáruj v Nastavení iPadu**. Připojuje se přímo v aplikaci.
3. Zavři aplikaci **Bosch MeasureOn**, pokud ji máš. Měřák zvládne jen jedno připojení naráz.
4. V Zaměřovači klepni na **ikonu měřáku** v horní liště.
   - iPad se zeptá na **povolení Bluetooth** → **Povolit**.
   - V seznamu se objeví tvůj měřák (označený „Bosch“) → klepni na něj.
5. Stav se změní na **Připojeno**. Příště se aplikace připojí sama.

Když se měřák v seznamu neobjeví, zapni přepínač **Zobrazit i jiná zařízení**.
Když se pořád nic neděje: obrazovka měřáku → **Pro ladění → Zkopírovat protokol**
a pošli mi ho.

---

## Krok 6 – První zkouška (odpoledne)

Zkus postupně tohle. U každého bodu si poznač, jestli to fungovalo.

1. **Nový projekt** → pojmenuj ho.
2. **Nakresli tužkou místnost** jedním tahem (obdélník, klidně křivě).
   Čáry se mají narovnat a rohy být pravoúhlé.
3. **Ťukni na stěnu** (zvýrazní se) → **změř ji laserem** tlačítkem na měřáku.
   Délka se zapíše a celý náčrt se přeškáluje.
4. Změř **další stěny**. Nezměřené se dopočítají (s „≈“).
5. **Dveře:** vyber stěnu → v panelu dole **Přidat: Dveře** → laserem změř šířku, pak odsazení
   od rohu, pak výšku (pole se přepínají sama).
6. **Místnost:** ťukni doprostřed místnosti → doplň název → laserem změř světlou výšku.
7. **Export:** ikona sdílení vpravo nahoře →
   - **DWG pro AutoCAD** → pošli si ho e-mailem a otevři v AutoCADu na počítači,
   - **PDF výkres** → zkontroluj měřítko a výkaz místností.
8. Zavři Swift Playgrounds, znovu ho otevři a spusť → projekt tam musí zůstat.

Co nefungovalo nebo bylo nepohodlné, mi napiš. Nejlépe se screenshotem.
Bluetooth protokol měřáku jsem psal podle dostupných popisů, takže na
skutečném měřáku je to první zkouška.

---

## Aktualizace na novou verzi

1. **Nejdřív si zálohuj projekty:** v každém projektu ikona sdílení →
   **Záloha projektu (.json)** → **Uložit do Souborů**.
2. Ulož a rozbal nový ZIP (kroky 2–3) a otevři nový `Zamerovac.swiftpm`.
3. Pokud v nové verzi projekty chybí: v seznamu projektů menu **⋯ → Importovat zálohu (.json)** a vyber zálohy.
4. Starý projekt můžeš ve Swift Playgrounds smazat (podržet prst → Smazat).

---

## Časté potíže

| Potíž | Řešení |
|---|---|
| ZIP se nerozbalí | V Souborech podrž na něm prst → **Rozbalit**. |
| `Zamerovac.swiftpm` se neotevře ve Swift Playgrounds | Podrž prst → Sdílet → Swift Playgrounds. Nebo ve Swift Playgrounds dej **Otevřít** / ikona složky a vyber ho. |
| Sestavení hlásí chybu | Screenshot chyby a poslat mi ho. |
| Měřák se nenajde | Bluetooth na měřáku zapnuté? Zavřená aplikace Bosch MeasureOn? Měřák není spárovaný v Nastavení iPadu (když je, odeber ho)? Přepínač „Zobrazit i jiná zařízení“. |
| Aplikace nemá povolené Bluetooth | Nastavení iPadu → Soukromí a zabezpečení → Bluetooth → zapnout u **Swift Playgrounds** (případně **Zamerovac**). |
| Tužka nekreslí | Je spárovaná (v Nastavení → Apple Pencil)? Případně v liště zapni kreslení prstem (ikona ruky). |
| DWG nejde v AutoCADu otevřít | Pošli mi soubor. Zkus mezitím **DXF**, je to stejný výkres. |

---

## Jde to nainstalovat „normálně“ jako aplikaci na plochu?

Ze Swift Playgrounds aplikace běží uvnitř Playgrounds. Pro každodenní práci to stačí.
Samostatná ikona na ploše jde dvěma cestami:

- **Mac + Xcode:** otevřít `Zamerovac.swiftpm`, připojit iPad kabelem, Run.
  S bezplatným Apple ID vydrží aplikace 7 dní, pak se musí nahrát znovu.
- **Apple Developer Program** (99 USD ročně): ze Swift Playgrounds jde aplikace
  rovnou poslat do App Store Connect a instalovat přes **TestFlight**. Vydrží
  90 dní na sestavení a dá se nainstalovat i kolegům.

Až bude aplikace odladěná, doporučuju TestFlight.
