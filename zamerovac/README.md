# Zaměřovač – zaměřování půdorysů na iPadu s Apple Pencil a laserem Bosch

Rukou nakreslíš náčrt místnosti, aplikace z tahů udělá rovné čáry a jakmile
změříš stěny laserovým dálkoměrem Bosch (Bluetooth), výkres se sám přepočítá
do skutečných rozměrů. Spočítá plochy místností a vyexportuje PDF v měřítku,
DWG pro AutoCAD a DXF pro ostatní CAD programy.

Podrobný plán a architektura: [PLAN.md](PLAN.md)

---

## Instalace na iPad (bez Macu)

Podrobný návod krok za krokem včetně prvního testu a řešení potíží:
**[NAVOD-INSTALACE.md](NAVOD-INSTALACE.md)**. Ve zkratce:

Potřebuješ iPad s iPadOS 17 nebo novějším (základní iPad z roku 2025 je v pořádku)
a aplikaci **Swift Playgrounds** (zdarma v App Store, od Apple).

1. Na iPadu nainstaluj **Swift Playgrounds** z App Store.
2. V Safari otevři repozitář na GitHubu (přihlas se), přepni na větev
   `claude/focused-knuth-9o86zd` (po sloučení stačí `main`) a dej
   **Code → Download ZIP**.
3. V aplikaci **Soubory** klepni na stažený ZIP – rozbalí se.
4. Otevři složku `zamerovac` a klepni na **`Zamerovac.swiftpm`** –
   otevře se ve Swift Playgrounds.
5. Klepni na **▶︎ Spustit**. Aplikace se sestaví a poběží přes celou obrazovku.
6. Při prvním otevření obrazovky měřáku iPad požádá o povolení Bluetooth –
   povol ho.

Příště stačí otevřít Swift Playgrounds → projekt Zamerovac → ▶︎.

> Pokud Swift Playgrounds při sestavení nahlásí chybu, udělej screenshot
> a pošli ho – kód jsem psal bez Macu, takže první sestavení je zároveň
> první kontrola uživatelského rozhraní překladačem od Apple.

### Varianta s Macem (Xcode)
Otevři `Zamerovac.swiftpm` v Xcode, nahoře vyber svůj iPad (připojený kabelem)
a dej Run. S bezplatným Apple ID aplikace na iPadu vydrží 7 dní, s placeným
vývojářským účtem (99 USD/rok) rok – a jde ji pak rozeslat i přes TestFlight.

---

## Rychlé ovládání

| Akce | Jak |
|---|---|
| Nakreslit stěnu / celou místnost | tah **tužkou** (obdélník klidně jedním tahem) |
| Vybrat stěnu | ťuknout tužkou nebo prstem |
| Posunout výkres | jeden prst |
| Zoom | dva prsty |
| Přesunout bod | chytit bod prstem a táhnout (na jiný bod = spojení) |
| Smazat čáry | nástroj **Guma** a přejet přes ně |
| Změřit stěnu | vybrat stěnu → zmáčknout tlačítko na měřáku |
| Zadat délku ručně | panel stěny → pole Délka → Zapsat |
| Číslo, název, výška místnosti | klepnout dovnitř místnosti → panel místnosti; výšku změří laser |
| Dveře / okno / průchod | vybrat stěnu → Přidat; laser zapisuje šířku → odsazení → výšku → parapet |
| Kreslit bez tužky | ikona ruky v liště (pak posun/zoom dvěma prsty) |
| Krok zpět / vpřed | šipky vlevo nahoře |
| Export | ikona sdílení → PDF (výkres + výkaz místností a otvorů) / DWG pro AutoCAD / DXF / záloha |

**Měřítko:** první změřená stěna nastaví měřítko celého náčrtu. Další míry tvar
upřesní, nezměřené stěny se dopočítají (zobrazí se s „≈“). Když si míry odporují,
délka zčervená.

---

## Měřák Bosch

- Podporované (protokol ověřený z dostupných zdrojů): **GLM 50 C, GLM 50-27 C / CG,
  GLM 120 C (GLM 400 C)** a další modely Bosch s Bluetooth Low Energy
  stejné řady.
- Starší **GLM 100 C** používá jiný protokol – aplikace ho pozná a řekne to;
  podporu lze doplnit podle protokolu komunikace.
- Na měřáku **zapni Bluetooth** (u některých modelů po každém zapnutí).
- Měřák nesmí být současně připojený k aplikaci **Bosch MeasureOn**.
- Po prvním připojení se aplikace k měřáku připojuje sama.
- Když měření nechodí: obrazovka měřáku → **Pro ladění → Zkopírovat protokol**
  a pošli ho.

---

## Pro vývojáře

```
zamerovac/
├── PLAN.md                 plán a architektura
├── Zamerovac.swiftpm/      aplikace (Swift Playgrounds / Xcode)
│   ├── Core/               logika bez UI – rozpoznání tahu, řešič, místnosti, Bosch, DXF a DWG
│   ├── Bluetooth/          CoreBluetooth + obrazovka měřáku
│   ├── Editor/             kreslicí plocha, panel stěny, model editoru
│   ├── Projects/           seznam a ukládání projektů
│   └── Export/             PDF a sdílení
└── Testy/                  testy jádra, spustitelné i na Linuxu
```

Testy jádra (potřebují Swift – Mac s Xcode nebo Swift pro Linux):

```
./Testy/spust-testy.sh
```
