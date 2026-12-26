// Pohled Projekt: údaje do razítka, nastavení zaokrouhlení, seznam uložených projektů, import a export.
import { h, tl, toast, potvrd, zadej, vyprazdni, radek, poleDelky, fmt, prepinac } from './ui.js';
import { stav, odebirej, zmena, otevri, novy, smaz, duplikuj, importuj, exportuj } from './stav.js';
import { ulozSoubor } from './soubory.js';
import { trvale } from './uloziste.js';
import { nabidnoutPlochu, navodNaPlochu } from './instalace.js';

export function vytvor(koren, app) {
  koren.classList.add('posuvny');
  const telo = h('div', { class: 'okraj uzky sloupec' }); koren.append(telo);
  let videt = false, trva = true; trvale().then(v => { trva = v; if (videt) kresli(); });

  const text = (klic, popisek, napoveda) => radek(popisek, h('input', { class: 'pole', type: 'text', value: stav.projekt[klic] || '', placeholder: napoveda || '', onchange: e => { stav.projekt[klic] = e.target.value.trim(); zmena(); } }));
  const volba = (popisek, klic, moznosti) => radek(popisek, h('select', { class: 'pole', onchange: e => { stav.projekt.nast[klic] = +e.target.value; zmena(); } }, moznosti.map(([v, t]) => h('option', { value: v, selected: stav.projekt.nast[klic] === v }, t))));

  function kresli() {
    const p = stav.projekt;
    vyprazdni(telo,
      h('h1', null, 'Projekt'),
      !trva && h('p', { class: 'napoveda male' }, 'Tento prohlížeč nedovoluje ukládat natrvalo. Projekt si po práci uložte do souboru tlačítkem níže.'),
      h('section', { class: 'sloupec' },
        text('nazev', 'Název akce'), text('misto', 'Místo stavby', 'ulice, obec, parcela'),
        h('div', { class: 'mrizka2' }, text('vypracoval', 'Vypracoval'), text('datum', 'Datum')),
        text('stupen', 'Druh dokumentace')),
      h('section', { class: 'sloupec' }, h('h2', null, 'Zaokrouhlení a výchozí hodnoty'),
        h('div', { class: 'mrizka2' },
          volba('Stěny na', 'stena', [[1, '1 mm'], [5, '5 mm'], [10, '10 mm'], [50, '50 mm']]),
          volba('Otvory na', 'otvor', [[10, '10 mm'], [50, '50 mm'], [100, '100 mm']])),
        h('div', { class: 'mrizka3' },
          radek('Obvodové stěny', poleDelky({ hodnota: p.nast.tlObvod, min: 0.05, naZmenu: v => { p.nast.tlObvod = v; zmena(); } })),
          radek('Příčky', poleDelky({ hodnota: p.nast.tlPricka, min: 0.03, naZmenu: v => { p.nast.tlPricka = v; zmena(); } })),
          radek('Stropy', poleDelky({ hodnota: p.nast.tlStrop, min: 0.05, naZmenu: v => { p.nast.tlStrop = v; zmena(); } }))),
        h('p', { class: 'male tlum', style: { margin: 0 } }, 'Tloušťky platí tam, kde jste je nezměřili: obvodové stěny se dají upravit u každé stěny zvlášť, příčky vznikají z mezery mezi místnostmi.'),
        radek('Výška dveří 1 950–2 050 mm', prepinac([[false, 'zaokrouhlit'], [true, 'psát 1970']], !!p.nast.dvere1970, v => { p.nast.dvere1970 = v; zmena(); }))),
      nabidnoutPlochu() && h('section', { class: 'karta rada mezi' }, h('span', { style: { flex: 1 } }, h('b', null, 'Aplikace na ploše telefonu'), h('span', { class: 'male tlum', style: { display: 'block' } }, 'Vlastní ikona, celá obrazovka, funguje i bez signálu.')), tl('Jak na to', { naKlik: navodNaPlochu })),
      h('section', { class: 'sloupec' }, h('h2', null, 'Soubor projektu'),
        h('div', { class: 'rada roztah' },
          tl('Uložit do souboru', { ikona: 'stahnout', naKlik: () => ulozSoubor(`${p.nazev || 'zamereni'}.json`, exportuj()) }),
          h('label', { class: 'tl' }, 'Načíst ze souboru', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await importuj(await f.text()); toast('Projekt načten'); } catch (err) { toast(err.message || 'Soubor se nepodařilo načíst', { chyba: true }); } } })))),
      h('section', { class: 'sloupec' }, h('div', { class: 'rada mezi' }, h('h2', null, 'Uložené projekty'), tl('Nový', { ikona: 'plus', typ: 'hlavni', naKlik: async () => { const n = await zadej({ titul: 'Nový projekt', popis: 'Název akce', hodnota: 'Zaměření ' + fmt.datum(Date.now()), potvrzeni: 'Založit' }); if (n) { await novy(n); app.jdi('mereni'); } } })),
        h('ul', { class: 'seznam' }, [...stav.seznam, ...(stav.seznam.some(s => s.id === 'ukazka') ? [] : [{ id: 'ukazka', nazev: 'Ukázka: rodinný dům', zmeneno: 0, mistnosti: 10, podlazi: 2 }])].map(s => h('li', null,
          h('button', { type: 'button', class: 'tl duch', style: { flex: 1, justifyContent: 'flex-start', flexDirection: 'column', alignItems: 'flex-start', gap: 0, padding: '4px 0', height: 'auto', whiteSpace: 'normal', textAlign: 'start' }, onclick: async () => { if (await otevri(s.id)) app.jdi('pudorys'); } },
            h('span', { class: 'tucne' }, s.nazev, s.id === p.id && h('span', { class: 'stitek akcent', style: { marginLeft: '8px' } }, 'otevřený')),
            h('span', { class: 'male tlum' }, `${s.podlazi > 1 ? s.podlazi + ' podlaží · ' : ''}${s.mistnosti} ${s.mistnosti === 1 ? 'místnost' : s.mistnosti >= 2 && s.mistnosti <= 4 ? 'místnosti' : 'místností'}${s.zmeneno ? ' · ' + fmt.datum(s.zmeneno) : ''}`)),
          s.zmeneno ? tl('', { ikona: 'kopie', typ: 'duch', popis: 'Vytvořit kopii', naKlik: () => duplikuj(s.id) }) : null,
          s.zmeneno ? tl('', { ikona: 'kos', typ: 'duch nebezpeci', popis: 'Smazat projekt', naKlik: async () => { if (await potvrd(`Smazat projekt „${s.nazev}“? Nejde to vrátit.`, { ano: 'Smazat', nebezpecne: true })) smaz(s.id); } }) : null)))),
      h('p', { class: 'male tlum' }, 'Projekty se ukládají jen v tomto zařízení a prohlížeči. Mezi zařízeními je přenesete souborem.'));
  }
  odebirej(co => { if (videt && (co === 'projekt' || co === 'seznam')) kresli(); });
  return { zobraz() { videt = true; kresli(); }, skryj() { videt = false; } };
}
