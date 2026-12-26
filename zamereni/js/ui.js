// Společné stavební kameny rozhraní: tvorba prvků, ikony, dialogy, spodní list, hlášky, gesta, formáty čísel.
const SVG = new Set('svg path g line circle rect polyline polygon text tspan defs pattern clipPath use ellipse marker image title'.split(' '));

export function h(tag, atr, ...deti) {
  const svg = SVG.has(tag), el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(atr || {})) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (!svg && k in el && k !== 'list' && k !== 'form' && typeof v !== 'object') el[k] = v;
    else el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v);
  }
  pridej(el, deti); return el;
}
export function pridej(el, deti) { for (const d of [deti].flat(Infinity)) if (d != null && d !== false) el.append(d.nodeType ? d : document.createTextNode(String(d))); return el; }
export function vyprazdni(el, ...deti) { el.replaceChildren(); return pridej(el, deti); }

const IKONY = {
  zpet: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', znovu: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', plus: 'M12 5v14M5 12h14', krizek: 'M6 6l12 12M18 6 6 18', ok: 'm5 12 5 5 9-10',
  kos: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', tuzka: 'M4 20l1-5L16 4l4 4L9 19l-5 1zM14 6l4 4', stahnout: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14', sdilet: 'M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6',
  video: 'M4 7h11v10H4zM15 10l5-3v10l-5-3', kamera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8', cil: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 12h.01M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12',
  dvere: 'M6 21V4h9v17M4 21h16M12 12h.01', okno: 'M5 4h14v16H5zM12 4v16M5 12h14', kostka: 'M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9', vykres: 'M5 3h10l4 4v14H5zM15 3v4h4M8 12h8M8 16h8', slozka: 'M3 6h6l2 3h10v10H3z',
  pravitko: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2', nastaveni: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
  vlevo: 'm14 6-6 6 6 6', vpravo: 'm10 6 6 6-6 6', nahoru: 'm6 14 6-6 6 6', dolu: 'm6 10 6 6 6-6', info: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18', otocit: 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5',
  posun: 'M12 3v18M3 12h18M12 3 9 6M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3', pudorys: 'M4 4h16v16H4zM4 12h7M11 4v5M11 15v5M15 12h5', celek: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  priblizit: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4M11 8v6M8 11h6', oddalit: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20 20l-4-4M8 11h6', vice: 'M5 12h.01M12 12h.01M19 12h.01', kopie: 'M8 8h12v12H8zM4 16V4h12',
  nahrat: 'M12 20V9m0 0-4 4m4-4 4 4M5 4h14', prehrat: 'M7 4v16l13-8z', stop: 'M6 6h12v12H6z', mistnost: 'M4 20V6l8-3 8 3v14M4 20h16M9 20v-6h6v6', vrstvy: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5', zamek: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
};
export function ikona(nazev, velikost = 22) {
  return h('svg', { viewBox: '0 0 24 24', width: velikost, height: velikost, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('path', { d: IKONY[nazev] || IKONY.info }));
}
// Tlačítko: tl('Uložit', { ikona:'ok', typ:'hlavni', naKlik })
export function tl(text, { ikona: ik, typ = '', naKlik, popis, ...dalsi } = {}) {
  return h('button', { type: 'button', class: `tl ${typ}${text ? '' : ' ikona'}`, 'aria-label': popis || (text ? null : ik), title: popis, onclick: naKlik, ...dalsi }, ik && ikona(ik), text);
}

const vrstvy = () => document.getElementById('vrstvy') || document.body.appendChild(h('div', { id: 'vrstvy' }));

export function toast(text, { ms = 2800, chyba = false } = {}) {
  let box = vrstvy().querySelector('.hlasky'); if (!box) box = vrstvy().appendChild(h('div', { class: 'hlasky', role: 'status', 'aria-live': 'polite' }));
  const el = box.appendChild(h('div', { class: 'hlaska' + (chyba ? ' chyba' : '') }, text));
  setTimeout(() => el.remove(), ms);
}

// Dialog (náhrada alert/confirm/prompt – ty tu nefungují). Vrací Promise s hodnotou tlačítka, nebo null.
export function dialog({ titul, text, obsah, tlacitka = [{ text: 'OK', hodnota: true, typ: 'hlavni' }], zavritelny = true }) {
  return new Promise(hotovo => {
    const predtim = document.activeElement;
    const konec = v => { poz.remove(); document.removeEventListener('keydown', klav, true); predtim?.focus?.(); hotovo(v); };
    const klav = e => { if (e.key === 'Escape' && zavritelny) { e.stopPropagation(); konec(null); } };
    const d = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': titul },
      titul && h('h2', null, titul), text && h('p', { style: { margin: 0, whiteSpace: 'pre-line' } }, text), obsah,
      h('div', { class: 'rada konec' }, tlacitka.map(t => tl(t.text, { typ: t.typ || '', ikona: t.ikona, naKlik: () => { const v = typeof t.hodnota === 'function' ? t.hodnota() : t.hodnota; if (v !== undefined) konec(v); } }))));
    const poz = h('div', { class: 'dialog-pozadi', onpointerdown: e => { if (e.target === poz && zavritelny) konec(null); } }, d);
    vrstvy().append(poz); document.addEventListener('keydown', klav, true);
    (d.querySelector('input,select,textarea') || d.querySelector('.tl.hlavni') || d.querySelector('button'))?.focus();
  });
}
export const potvrd = (text, { titul, ano = 'Ano', ne = 'Zrušit', nebezpecne = false } = {}) => dialog({ titul, text, tlacitka: [{ text: ne, hodnota: false, typ: 'duch' }, { text: ano, hodnota: true, typ: nebezpecne ? 'nebezpeci obrys' : 'hlavni' }] }).then(v => v === true);

// Zadání hodnoty. typ: 'text' | 'delka' (vrací metry) | 'cislo'
export function zadej({ titul, popis, hodnota = '', typ = 'text', potvrzeni = 'Použít', napoveda } = {}) {
  const pole = typ === 'delka' ? poleDelky({ hodnota: hodnota === '' ? null : hodnota }) : h('input', { class: 'pole', type: 'text', inputMode: typ === 'cislo' ? 'decimal' : 'text', value: hodnota ?? '', enterKeyHint: 'done' });
  const vstup = pole.matches?.('input') ? pole : pole.querySelector('input');
  const cti = () => { if (typ === 'delka') { const v = parseDelka(vstup.value); if (!(v > 0)) { vstup.focus(); return undefined; } return v; } if (typ === 'cislo') { const v = parseFloat(vstup.value.replace(',', '.')); return Number.isFinite(v) ? v : undefined; } return vstup.value.trim(); };
  const p = dialog({ titul, obsah: h('div', { class: 'pole-rada' }, popis && h('label', { class: 'popisek' }, popis), pole, (napoveda || typ === 'delka') && h('div', { class: 'male tlum' }, napoveda || 'V milimetrech (5200), nebo v metrech s čárkou (5,2).')), tlacitka: [{ text: 'Zrušit', hodnota: null, typ: 'duch' }, { text: potvrzeni, hodnota: cti, typ: 'hlavni' }] });
  vstup.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); vstup.closest('.dialog').querySelector('.tl.hlavni').click(); } });
  setTimeout(() => vstup.select(), 0);
  return p;
}

// Spodní list (na širokém displeji panel vpravo). Vždy jen jeden. Vrací { el, telo, zavri(), nastav(titul, obsah) }
let otevrenyList = null;
export function list({ titul, obsah, naZavreni } = {}) {
  otevrenyList?.zavri();
  const nadpis = h('h3', null, titul), telo = h('div', { class: 'list-telo' }, obsah);
  const el = h('section', { class: 'list', 'aria-label': titul }, h('div', { class: 'list-hlava' }, nadpis, tl('', { ikona: 'krizek', typ: 'duch', popis: 'Zavřít', naKlik: () => api.zavri() })), telo);
  const api = { el, telo, zavri() { if (otevrenyList !== api) return; otevrenyList = null; el.remove(); naZavreni?.(); }, nastav(t, o) { if (t != null) nadpis.textContent = t; if (o !== undefined) vyprazdni(telo, o); } };
  vrstvy().prepend(el); otevrenyList = api; return api;
}
export const zavriList = () => otevrenyList?.zavri();

// ---------- čísla a délky ----------
const TEN = '\u202f';
export const fmt = {
  mm: m => Math.round(m * 1000).toString().replace(/\B(?=(\d{3})+(?!\d))/g, TEN),          // 5.2 → "5 200"
  mmHole: m => String(Math.round(m * 1000)),                                                  // 5.2 → "5200"
  m: (m, des = 2) => m.toFixed(des).replace('.', ','),                                        // 5.2 → "5,20"
  m2: a => a.toFixed(2).replace('.', ','),
  datum: t => new Date(t).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' }),
};
// Text → metry. Bez jednotky: číslo pod 30 jsou metry ("5,2"), jinak milimetry ("5200").
export function parseDelka(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(/\s|\u202f|\u00a0/g, '').replace(',', '.'), m = s.match(/^(-?\d*\.?\d+)(mm|cm|m)?$/);
  if (!m) return NaN; const v = parseFloat(m[1]);
  return m[2] === 'mm' ? v / 1000 : m[2] === 'cm' ? v / 100 : m[2] === 'm' ? v : Math.abs(v) < 30 ? v : v / 1000;
}
// Pole pro délku v mm. naZmenu(metry) se volá po potvrzení platné hodnoty.
export function poleDelky({ hodnota = null, naZmenu, id, min = 0, popis } = {}) {
  const vstup = h('input', { class: 'pole cislo', type: 'text', inputMode: 'decimal', id, value: hodnota == null ? '' : fmt.mmHole(hodnota), autocomplete: 'off', enterKeyHint: 'done', 'aria-label': popis });
  let posledni = hodnota;
  const potvrd = () => { const v = parseDelka(vstup.value); if (Number.isFinite(v) && v >= min) { vstup.value = fmt.mmHole(v); vstup.classList.remove('chyba-text'); if (v !== posledni) { posledni = v; naZmenu?.(v); } } else if (vstup.value.trim()) vstup.classList.add('chyba-text'); };
  vstup.addEventListener('change', potvrd); vstup.addEventListener('keydown', e => { if (e.key === 'Enter') vstup.blur(); }); vstup.addEventListener('focus', () => vstup.select());
  const obal = h('div', { class: 's-jednotkou' }, vstup, h('span', null, 'mm'));
  obal.nastav = v => { posledni = v; vstup.value = v == null ? '' : fmt.mmHole(v); };
  return obal;
}
// Řádek formuláře: popisek + prvek
export const radek = (popisek, prvek) => h('label', { class: 'pole-rada' }, h('span', { class: 'popisek' }, popisek), prvek);
// Přepínač z možností [[hodnota, text], …]
export function prepinac(moznosti, hodnota, naZmenu) {
  const el = h('div', { class: 'prepinac', role: 'group' }, moznosti.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === hodnota), onclick: e => { for (const b of el.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); naZmenu(v); } }, t)));
  return el;
}

// ---------- gesta na plátně (myš, prst, dva prsty, kolečko) ----------
// obsluha: { zacatek(x,y,e) → cokoli (kontext tahu), tah(dx,dy,x,y,ctx,e), konec(ctx,e), zoom(k,x,y), klep(x,y,e), dvojklep(x,y,e) }
export function gesta(el, o) {
  const P = new Map(); let ctx, pohyb = false, t0 = 0, posledniKlep = 0, kx = 0, ky = 0, vzd = 0, stred = null;
  const kde = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const dva = () => { const [a, b] = [...P.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), s: [(a.x + b.x) / 2, (a.y + b.y) / 2] }; };
  const dolu = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [x, y] = kde(e); P.set(e.pointerId, { x, y, x0: x, y0: y }); try { el.setPointerCapture(e.pointerId); } catch { /* starší prohlížeče */ }
    if (P.size === 1) { pohyb = false; t0 = performance.now(); ctx = o.zacatek?.(x, y, e); }
    else if (P.size === 2) { if (pohyb) o.konec?.(ctx, e); pohyb = true; ctx = undefined; ({ d: vzd, s: stred } = dva()); }
  };
  const hni = e => {
    const p = P.get(e.pointerId); if (!p) return; const [x, y] = kde(e), dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
    if (P.size === 1) { if (!pohyb && Math.hypot(x - p.x0, y - p.y0) < (e.pointerType === 'mouse' ? 3 : 8)) { p.x -= dx; p.y -= dy; return; } const prvni = !pohyb; pohyb = true; o.tah?.(prvni ? x - p.x0 : dx, prvni ? y - p.y0 : dy, x, y, ctx, e); }
    else if (P.size === 2) { const n = dva(); if (vzd > 0 && n.d > 0) o.zoom?.(n.d / vzd, n.s[0], n.s[1]); o.tah?.(n.s[0] - stred[0], n.s[1] - stred[1], n.s[0], n.s[1], undefined, e); vzd = n.d; stred = n.s; }
    e.preventDefault();
  };
  const nahoru = e => {
    const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId);
    if (P.size === 0) {
      if (!pohyb && e.type === 'pointerup' && performance.now() - t0 < 600) {
        const ted = performance.now();
        if (o.dvojklep && ted - posledniKlep < 320 && Math.hypot(p.x - kx, p.y - ky) < 30) { posledniKlep = 0; o.dvojklep(p.x, p.y, e); } else { posledniKlep = ted; kx = p.x; ky = p.y; o.klep?.(p.x, p.y, e); }
      } else if (pohyb) o.konec?.(ctx, e);
      pohyb = false; ctx = undefined;
    } else if (P.size === 1) { const z = [...P.values()][0]; z.x0 = z.x; z.y0 = z.y; }
  };
  const kolo = e => { e.preventDefault(); const [x, y] = kde(e); o.zoom?.(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), x, y); };
  el.addEventListener('pointerdown', dolu); el.addEventListener('pointermove', hni); el.addEventListener('pointerup', nahoru); el.addEventListener('pointercancel', nahoru); el.addEventListener('wheel', kolo, { passive: false });
  return () => { el.removeEventListener('pointerdown', dolu); el.removeEventListener('pointermove', hni); el.removeEventListener('pointerup', nahoru); el.removeEventListener('pointercancel', nahoru); el.removeEventListener('wheel', kolo); };
}

// Pohled na plátno s posunem a zvětšením: svět (metry / mm) ↔ obrazovka (px). y světa roste nahoru, pokud osaYNahoru.
export class Pohled {
  constructor({ osaYNahoru = true } = {}) { this.k = 60; this.x = 0; this.y = 0; this.s = osaYNahoru ? -1 : 1; }
  naObr([x, y]) { return [this.x + x * this.k, this.y + this.s * y * this.k]; }
  doSveta([x, y]) { return [(x - this.x) / this.k, this.s * (y - this.y) / this.k]; }
  posun(dx, dy) { this.x += dx; this.y += dy; }
  zoom(f, cx, cy, min = 4, max = 3000) { const k = Math.max(min, Math.min(max, this.k * f)); f = k / this.k; this.x = cx - (cx - this.x) * f; this.y = cy - (cy - this.y) * f; this.k = k; }
  // vejde rámec {x0,y0,x1,y1} světa do plátna w×h s okrajem
  vejdi(r, w, h, okraj = 40) { const sw = Math.max(1e-6, r.x1 - r.x0), sh = Math.max(1e-6, r.y1 - r.y0); this.k = Math.min((w - 2 * okraj) / sw, (h - 2 * okraj) / sh); const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; this.x = w / 2 - cx * this.k; this.y = h / 2 - this.s * cy * this.k; }
}

export const nactiSkript = src => new Promise((ok, zle) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => zle(new Error('Nepodařilo se načíst ' + src)); document.head.append(s); });
// Styl modulu: nactiStyl('css/editor.css') – načte se jen jednou
export function nactiStyl(href) { if (!document.querySelector(`link[data-styl="${href}"]`)) document.head.append(h('link', { rel: 'stylesheet', href, 'data-styl': href })); }
// Barva z proměnné vzhledu, např. barva('--ink') – pro kreslení na plátno
export const barva = (nazev, el = document.documentElement) => getComputedStyle(el).getPropertyValue(nazev).trim();
// naVzhled(fn): fn se zavolá při přepnutí světlého a tmavého režimu (překreslení pláten)
export function naVzhled(fn) { const m = matchMedia('(prefers-color-scheme: dark)'); m.addEventListener('change', fn); const o = new MutationObserver(fn); o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => { m.removeEventListener('change', fn); o.disconnect(); }; }
export const pockej = ms => new Promise(r => setTimeout(r, ms));
