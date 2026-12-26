// Aplikace na ploše telefonu: offline režim, trvalé úložiště a návod, jak si ji přidat na plochu.
import { h, ikona, dialog } from './ui.js';

export const vClaude = () => !!window.claude?.use;                                   // stránka běží uvnitř Claude (tam nejde kamera naživo ani přidání na plochu)
export const naPlose = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const jeIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const jeSafari = () => /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Android/.test(navigator.userAgent);

export function spustInstalaci() {
  if (vClaude()) return;
  const mistni = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || mistni)) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline režim se nepodařilo zapnout', e));
  try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* starší prohlížeče */ }
}
// Má smysl nabízet přidání na plochu? (jen mimo Claude a když už na ploše není)
export const nabidnoutPlochu = () => !vClaude() && !naPlose();

export function navodNaPlochu() {
  const krok = (cislo, obsah) => h('li', { style: { display: 'flex', gap: '12px', alignItems: 'flex-start' } }, h('span', { class: 'stitek akcent', style: { flex: 'none', minWidth: '28px', justifyContent: 'center' } }, cislo), h('span', null, obsah));
  const ios = jeIOS(), kroky = ios
    ? [!jeSafari() && 'Otevřete tuhle stránku v Safari (v jiných prohlížečích to na iPhonu nejde).', ['Dole klepněte na Sdílet ', h('span', { style: { display: 'inline-block', verticalAlign: '-4px' } }, ikona('sdilet', 20)), ' (čtvereček se šipkou nahoru).'], 'V nabídce sjeďte níž a zvolte „Přidat na plochu“.', 'Potvrďte „Přidat“. Na ploše se objeví ikona Zaměření.'].filter(Boolean)
    : ['Otevřete nabídku prohlížeče (tři tečky nebo ikona instalace v adresním řádku).', 'Zvolte „Nainstalovat aplikaci“ nebo „Přidat na plochu“.', 'Potvrďte. Aplikace se pak spouští vlastní ikonou.'];
  return dialog({ titul: 'Aplikace na ploše telefonu', obsah: h('div', { class: 'sloupec' },
    h('p', { style: { margin: 0 } }, 'Zaměření se dá používat jako běžná aplikace: má vlastní ikonu, otevře se přes celou obrazovku a funguje i bez signálu.'),
    h('ol', { class: 'sloupec', style: { listStyle: 'none', margin: 0, padding: 0 } }, kroky.map((k, i) => krok(i + 1, k))),
    h('p', { class: 'male tlum', style: { margin: 0 } }, 'Projekty zůstávají uložené v telefonu. Pro jistotu si je občas uložte do souboru v záložce Projekt.')),
  tlacitka: [{ text: 'Rozumím', hodnota: true, typ: 'hlavni' }] });
}
