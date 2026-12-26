// Rozcestník měření: z videa, z jednoho místa (kamera + čidla), ruční zadání.
import { h, tl, ikona, vyprazdni } from './ui.js';

export function vytvor(koren, app) {
  koren.classList.add('posuvny');
  let pod = null, podApi = null;
  const zpet = () => { podApi?.skryj?.(); pod = podApi = null; kresli(); };
  async function otevri(nazev, modul) {
    koren.classList.remove('posuvny');
    const el = h('div', { class: 'pohled' }); vyprazdni(koren, el); pod = nazev;
    try { podApi = (await (await modul()).vytvor(el, { ...app, zpetNaRozcestnik: zpet })) || {}; podApi.zobraz?.(); }
    catch (e) { console.error(e); vyprazdni(el, h('div', { class: 'prazdno' }, h('h2', null, 'Tuhle část se nepodařilo načíst'), h('p', { class: 'tlum' }, String(e?.message || e)), tl('Zpět', { naKlik: zpet }))); }
  }
  const volba = (ik, titul, text, akce, hlavni) => h('button', { type: 'button', class: 'karta' + (hlavni ? '' : ' obrys'), style: { display: 'flex', gap: '14px', alignItems: 'center', textAlign: 'start', border: 0, cursor: 'pointer', width: '100%', minHeight: '88px', ...(hlavni ? { background: 'var(--akcent)', color: 'var(--na-akcentu)' } : {}) }, onclick: akce },
    ikona(ik, 34), h('span', { style: { flex: 1 } }, h('b', { style: { display: 'block', font: '700 22px/1.1 var(--titulky)' } }, titul), h('span', { class: hlavni ? '' : 'tlum' }, text)), ikona('vpravo'));
  function kresli() {
    koren.classList.add('posuvny');
    vyprazdni(koren, h('div', { class: 'okraj uzky sloupec' },
      h('h1', null, 'Nové měření'),
      volba('video', 'Z videa', 'Projděte s telefonem jednu nebo víc místností. Aplikace z videa spočítá 3D body, rohy pak jen označíte.', () => otevri('video', () => import('./sken.js')), true),
      volba('cil', 'Z jednoho místa', 'Stoupněte si doprostřed a zamiřte kamerou na každý roh. Potřebuje kameru a čidla pohybu.', () => otevri('misto', () => import('./zivak.js'))),
      volba('tuzka', 'Zadat rozměry ručně', 'Místnosti, podlaží, schodiště a střechu zadáte čísly, třeba podle laserového metru.', async () => { app.jdi('pudorys'); (await app.pohled('pudorys')).pridejMistnost?.(); }),
      h('p', { class: 'napoveda male' }, 'Dům se skládá po místnostech a podlažích – měření můžete libovolně kombinovat. Ať měříte jakkoli: aspoň jednu délku si ověřte metrem a zadejte ji. Rozměry stěn se zaokrouhlují na 10 mm, otvory na 50 mm (dá se změnit v Projektu).')));
  }
  kresli();
  return { zobraz() { if (pod) podApi?.zobraz?.(); }, skryj() { podApi?.skryj?.(); } };
}
