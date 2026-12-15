# Zaměřovač – pokyny pro Clauda

Úplný kontext projektu (uživatel, stav, architektura, technické detaily DWG a Bluetooth,
další kroky) je v **[PREDANI-PRO-CLAUDE.md](PREDANI-PRO-CLAUDE.md)**. Přečti ho před prací.

Ve zkratce:
- S uživatelem mluv **česky**, jednoduše. Není programátor.
- `Zamerovac.swiftpm/Core/` = čistý Swift + Foundation. Testy: `./Testy/spust-testy.sh`.
- Aplikace musí jít dál otevřít ve **Swift Playgrounds na iPadu** (žádné externí balíčky).
- Uživatel chce export do **DWG** pro AutoCAD. Word nechce.
