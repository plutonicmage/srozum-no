# Widget baterie

Widget pro iPhone a iPad. Každé zařízení se plní podle nabití a procenta má napsaná přímo v sobě.

![Ukázka widgetu v různých velikostech a barvách, vlevo ve světlém a vpravo v tmavém režimu](nahled.png)

Skript `Baterie.js` běží v aplikaci [Scriptable](https://apps.apple.com/cz/app/scriptable/id1405459188) (zdarma, iOS 17 a novější). Aplikace není v češtině, takže některá tlačítka uvidíš anglicky.

## Na iPhone

1. Nainstaluj Scriptable.
2. Otevři soubor `Baterie.js` a zkopíruj celý jeho obsah. Ve Scriptable pak klepni dole na **+**, podrž prst v prázdném editoru a zvol **Paste** (Vložit).
3. Klepni nahoře na název skriptu a přepiš ho na **Baterie**.
4. Spusť ho trojúhelníkem vpravo dole. Otevře se nabídka, klepni v ní na některou velikost a uvidíš náhled. Skript si zároveň připraví složku, do které ostatní zařízení ukládají svoje nabití.
5. Na ploše podrž prst na prázdném místě, klepni na **Upravit** (nebo na štětec), pak na **Přidat widget** a najdi Scriptable. Vyber velikost, klepni na **Přidat widget** a nakonec na **Hotovo** (nebo na fajfku).
6. Podrž prst na widgetu a klepni na **Upravit widget**. U položky *Script* vyber *Baterie*, u *When Interacting* vyber *Run Script* a klepni mimo. Klepnutím na widget ho pak kdykoli hned obnovíš.

Zatím ukáže jen iPhone, ostatní zařízení se přidávají zvlášť.

## iPad

Nainstaluj na něj Scriptable (stejný účet Apple, zapnutý iCloud Drive) a dej na plochu stejný widget, skript se tam objeví sám. iPhone a iPad si pak nabití předávají navzájem. Číslo iPadu se změní, až když se obnoví widget na iPadu.

## Mac

Potřebuješ MacBook s macOS 26 nebo novějším, stejný účet Apple jako na iPhonu a zapnutý iCloud Drive. Postup vychází z dokumentace, na skutečném Macu ho zatím nikdo nevyzkoušel. Krok 3 proto nepřeskakuj.

1. Na Macu otevři aplikaci Zkratky, klikni nahoře na **+** a do pole *Název zkratky* napiš **Baterie Mac**. Ve vyhledávacím poli vpravo najdi postupně tyhle dvě akce a každou přidej dvojklikem:
   - **Načíst stav baterie**: *Nabití baterie*.
   - **Uložit soubor**, klikni u ní na *Zobrazit více* a nastav:
     - uložit *Stav baterie* do složky na iCloud Drive: Scriptable › Baterie
     - *Zeptat se na místo uložení*: vypnuto
     - *Přepsat soubor, pokud existuje*: zapnuto
     - *Dílčí cesta*: napiš `MacBook =` a za to mezeru, se stisknutou klávesou Ctrl klikni hned za ni, zvol *Vložit proměnnou* › *Vybrat proměnnou* a klikni na modrý štítek *Stav baterie* pod první akcí. Za vložený štítek dopiš `.txt`.

   Když složku Scriptable ve výběru nevidíš, stiskni v něm ⇧⌘G a vlož tuhle cestu:

   ```
   ~/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents/Baterie
   ```

   Samotný iCloud Drive nevybírej, soubor by skončil mimo složku, kterou widget čte.
2. Klikni nahoře na trojúhelník a na dotaz odpověz **Povolit vždy**.
3. Ve složce iCloud Drive › Scriptable › Baterie má být například `MacBook = 88.txt` a číslo má souhlasit s baterií v řádku nabídek. Když tam soubor není nebo se jmenuje jinak, vrať se ke kroku 1 a zkontroluj složku a *Dílčí cestu*.
4. Přidej zkratce spouštěč *Nabíječka* a několikrát *Denní dobu*, třeba 8, 11, 14, 17 a 20 hodin.
   - macOS 27: spouštěče jsou přímo ve zkratce pod Upravit › Automatizace. Zkontroluj, že u nich není zapnuté *Před spuštěním potvrdit*, a pod tlačítkem ⓘ › Soukromí zapni *Povolit spouštění při uzamčení*.
   - macOS 26: pro každý spouštěč zvlášť klikni v postranním panelu na Automatizace › **+**, vyber ho, zvol *Spustit okamžitě* a nakonec zkratku Baterie Mac.

Zkratku nespouštěj na iPhonu, jinak by pod jménem MacBook uložila nabití telefonu.

## Apple Watch a AirPods

Scriptable se na iPhonu k jejich nabití nedostane, takže je widget sám neukáže. Nakreslit je umí, jen mu číslo musí někdo poslat v názvu souboru, třeba `Apple Watch = 64.txt` nebo `AirPods Pro = 80.txt`.

## Co widget říká

- Blesk znamená, že se iPhone nebo iPad nabíjí. Mac posílá jen procenta, blesk u něj nebude.
- Od 20 % dolů se zařízení přebarví, pokud se zrovna nenabíjí.
- Když se zařízení čtyři hodiny neozve, vybledne a widget pod něj napíše, jak je číslo staré. Kde na to není místo, třeba na zamčené obrazovce, jen vybledne.
- Kdy se widget obnoví, určuje iOS. Bývá to jednou za 15 až 60 minut, po klepnutí na widget hned.
- Číslo iPhonu a iPadu se mění po 5 %. Přesnější Scriptable od Applu nedostane.

## Úpravy

- **Barvy:** spusť skript ve Scriptable a zvol Barvy, nebo přepiš `barvy` nahoře v kódu na `soumrak`, `kobalt`, `inkoust`, `salvej`, `vino` nebo `slunce`.
- **Každý widget jinak:** podrž na něm prst, klepni na Upravit widget a do pole *Parameter* napiš třeba **víno**, **jména** nebo **iPhone, Mac**.
- **Zamčená obrazovka:** podrž na ní prst, klepni na Přizpůsobit a na Přidat widgety, najdi Scriptable a klepnutím přidej kulatý nebo obdélníkový widget. Pak klepni na ten přidaný a u položky *Script* vyber *Baterie*. Nakonec zavři seznam widgetů a klepni na Hotovo.

Vyzkoušené v simulátoru, na skutečném iPhonu zatím ne.

Číslice jsou z písma Open Runde, Copyright (c) 2016 The Inter Project Authors, licence [SIL Open Font License 1.1](https://openfontlicense.org).
