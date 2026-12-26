// Dočasná výplň – modul se teprve píše.
import { h } from './ui.js';
export function vytvor(koren) { koren.append(h('div', { class: 'prazdno' }, h('h2', null, 'Připravuje se'), h('p', { class: 'tlum' }, 'Tahle část aplikace se právě dodělává.'))); return {}; }
