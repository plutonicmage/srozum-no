// Spouštěč aplikace: navigace mezi pohledy, hlavička, líné načítání modulů.
import { h, tl, toast, vyprazdni, zavriList } from './ui.js';
import { stav, odebirej, nactiVse, zpet, znovu, mohuZpet, mohuZnovu, zmena, oznam, vyber, nastavPodlazi, aktivniPodlazi } from './stav.js';

const MODULY = {
  pudorys: () => import('./editor.js'),
  mereni: () => import('./mereni.js'),
  model: () => import('./pohled3d.js'),
  vykresy: () => import('./pohled-vykresy.js'),
  projekty: () => import('./projekty.js'),
};
const VYCHOZI = 'pudorys', nacteno = {};
let aktivni = null;

// Rozhraní pro pohledy
export const app = {
  stav, zmena, oznam, vyber, odebirej, nastavPodlazi, aktivniPodlazi, toast,
  jdi(nazev) { if (location.hash.slice(1) === nazev) ukaz(nazev); else location.hash = nazev; },
  // API jiného pohledu (načte ho, pokud ještě není): await app.pohled('pudorys')
  pohled: nazev => nacti(nazev),
  aktivni: () => aktivni,
};

function nacti(nazev) {
  return nacteno[nazev] ||= (async () => {
    const koren = document.getElementById('p-' + nazev);
    try {
      const m = await MODULY[nazev]();
      vyprazdni(koren);
      return (await m.vytvor(koren, app)) || {};
    } catch (e) {
      console.error('Pohled ' + nazev, e); delete nacteno[nazev];
      vyprazdni(koren, h('div', { class: 'prazdno' }, h('h2', null, 'Tuhle část se nepodařilo načíst'), h('p', { class: 'tlum' }, String(e?.message || e)), tl('Zkusit znovu', { typ: 'hlavni', naKlik: () => ukaz(nazev) })));
      return {};
    }
  })();
}

async function ukaz(nazev) {
  if (!MODULY[nazev]) nazev = VYCHOZI;
  const predtim = aktivni; aktivni = nazev; zavriList();
  for (const s of document.querySelectorAll('.pohled')) s.hidden = s.id !== 'p-' + nazev;
  for (const a of document.querySelectorAll('#lista a')) a.toggleAttribute('aria-current', false), a.getAttribute('href') === '#' + nazev && a.setAttribute('aria-current', 'page');
  if (predtim && predtim !== nazev) (await nacteno[predtim])?.skryj?.();
  const api = await nacti(nazev);
  if (aktivni === nazev) api.zobraz?.();
}

function hlavicka() {
  const p = stav.projekt; if (!p) return;
  document.getElementById('hl-nazev').textContent = p.nazev;
  document.getElementById('hl-zpet').disabled = !mohuZpet(); document.getElementById('hl-znovu').disabled = !mohuZnovu();
  document.title = p.nazev + ' – Zaměření';
}

async function start(horke = {}) {
  document.getElementById('hl-zpet').addEventListener('click', zpet); document.getElementById('hl-znovu').addEventListener('click', znovu);
  document.getElementById('hl-projekt').addEventListener('click', () => app.jdi('projekty'));
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); e.shiftKey ? znovu() : zpet(); } });
  odebirej(co => { if (co === 'model' || co === 'projekt') hlavicka(); });
  await nactiVse(horke);
  addEventListener('hashchange', () => ukaz(location.hash.slice(1)));
  ukaz(location.hash.slice(1) || horke.pohled || VYCHOZI);
  import('./instalace.js').then(m => m.spustInstalaci()).catch(() => {});   // offline režim a aplikace na ploše (mimo Claude)
  // při nové verzi stránky se rozdělaná práce přenese
  window.claude?.hot?.snapshot?.(() => ({ projekt: stav.projekt, pohled: aktivni }));
}
addEventListener('error', e => { if (e.message && !/ResizeObserver/.test(e.message)) toast('Chyba: ' + e.message, { chyba: true }); });
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
