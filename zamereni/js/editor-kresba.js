// Kreslení půdorysu v editoru. Čisté funkce nad 2D kontextem plátna: dostanou Pohled (svět → obrazovka),
// barvy vzhledu a hotovou geometrii z pudorys(). Nic nepočítají dopředu a nic si nepamatují (jen šířky textů).
// Všechny rozměry čar a písma jsou v CSS pixelech – plátno si měřítko displeje nastavuje samo.
import { barva, fmt } from './ui.js';
import { cisloMistnosti } from './model.js';

export const nactiBarvy = () => ({ papir: barva('--papir'), ink: barva('--ink'), tlum: barva('--tlum'), plocha: barva('--plocha'), linka: barva('--linka'), akcent: barva('--akcent'), naAkcentu: barva('--na-akcentu'), pozor: barva('--pozor') });

// ---------- texty ----------
const sirky = new Map(); let merici = null;
export const vymazSirky = () => sirky.clear();   // po načtení písma se šířky změří znovu
// šířka textu při velikosti 100 px; skutečná se z ní dopočítá, takže se při zoomu neměří znovu
function sirka100(text, vaha, pismo) {
  const klic = vaha + text; let s = sirky.get(klic);
  if (s == null) { if (sirky.size > 3000) sirky.clear(); merici ||= document.createElement('canvas').getContext('2d'); merici.font = `${vaha} 100px ${pismo}`; s = merici.measureText(text).width; sirky.set(klic, s); }
  return s;
}
export const sirkaTextu = (text, vel, pismo, vaha = 600) => sirka100(text, vaha, pismo) * vel / 100;
const pis = (c, vel, pismo, vaha = 600) => { c.font = `${vaha} ${vel}px ${pismo}`; c.textAlign = 'center'; c.textBaseline = 'middle'; };
// text se čte zleva doprava nebo zdola nahoru, nikdy vzhůru nohama
const citelny = u => u >= Math.PI / 2 - 1e-6 ? u - Math.PI : u < -Math.PI / 2 - 1e-6 ? u + Math.PI : u;
function oblouk(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
// Štítek s číslem natočený podél stěny; vrací polovinu šířky a výšky (pro zásah prstem)
function stitek(c, text, x, y, uhel, B, pismo, { vel = 12.5, ramecek = B.akcent, vypln = B.papir, pero = B.ink } = {}) {
  const tw = sirkaTextu(text, vel, pismo), pw = tw / 2 + 6, ph = vel / 2 + 3.5;
  c.save(); c.translate(x, y); c.rotate(citelny(uhel));
  oblouk(c, -pw, -ph, 2 * pw, 2 * ph, ph); c.fillStyle = vypln; c.fill();
  if (ramecek) { c.strokeStyle = ramecek; c.lineWidth = 1.25; c.stroke(); }
  pis(c, vel, pismo); c.fillStyle = pero; c.fillText(text, 0, 0.5); c.restore();
  return { pw, ph };
}

// ---------- podklad ----------
// Metrová síť: při oddálení slábne, až zmizí; každá pátá čára je výraznější
export function kresliMrizku(c, P, w, h, B) {
  const k = P.k; if (k < 9) return;
  const sila = Math.min(1, (k - 9) / 30), i0 = Math.floor(-P.x / k), i1 = Math.ceil((w - P.x) / k), j0 = Math.floor(-P.y / k), j1 = Math.ceil((h - P.y) / k);
  c.lineWidth = 1; c.strokeStyle = B.linka;
  for (const hlavni of [false, true]) {
    c.globalAlpha = hlavni ? 0.45 + 0.4 * sila : 0.6 * sila; if (!hlavni && k < 16) continue;
    c.beginPath();
    for (let i = i0; i <= i1; i++) if ((i % 5 === 0) === hlavni) { const X = Math.round(P.x + i * k) + 0.5; c.moveTo(X, 0); c.lineTo(X, h); }
    for (let j = j0; j <= j1; j++) if ((j % 5 === 0) === hlavni) { const Y = Math.round(P.y + j * k) + 0.5; c.moveTo(0, Y); c.lineTo(w, Y); }
    c.stroke();
  }
  c.globalAlpha = 1;
}

// cesta z MultiPolygonu (obrysy jsou uzavřené, poslední bod se neopakuje)
function cestaMP(c, P, mp) {
  const { x: ox, y: oy, k, s } = P;
  for (const poly of mp) for (const r of poly) { for (let i = 0; i < r.length - 1; i++) { const X = ox + r[i][0] * k, Y = oy + s * r[i][1] * k; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); } c.closePath(); }
}
function cestaObrysu(c, P, B) { const { x: ox, y: oy, k, s } = P; for (let i = 0; i < B.length; i++) { const X = ox + B[i][0] * k, Y = oy + s * B[i][1] * k; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); } c.closePath(); }

// Podlaží pod námi: jen čárkovaný obrys zdiva, aby šla podlaží srovnat nad sebe
export function kresliDuch(c, P, pud, B) {
  if (!pud?.plna?.length) return;
  c.save(); c.beginPath(); cestaMP(c, P, pud.plna); c.setLineDash([5, 4]); c.lineWidth = 1; c.strokeStyle = B.tlum; c.globalAlpha = 0.55; c.stroke(); c.restore();
}

// Zdivo v rovině řezu: plná výplň; tenký obrys stejnou barvou zakryje vlasové spáry mezi díly
export function kresliZdivo(c, P, mp, B) {
  if (!mp?.length) return;
  c.beginPath(); cestaMP(c, P, mp); c.fillStyle = B.ink; c.fill('evenodd'); c.lineWidth = 0.6; c.lineJoin = 'miter'; c.strokeStyle = B.ink; c.stroke();
}

// ---------- otvory ----------
// Dveře: křídlo otevřené do pravého úhlu a čtvrtkruh; okno: tři tenké čáry přes stěnu; průchod: čárkované prahy.
// Panty 'L'/'P' se berou při pohledu z místnosti, které otvor patří: vlevo je konec stěny (b), vpravo začátek (a).
export function kresliOtvory(c, P, otvory, B) {
  const { x: ox, y: oy, k, s } = P, X = b => ox + b[0] * k, Y = b => oy + s * b[1] * k;
  const usecka = (a, b) => { c.moveTo(X(a), Y(a)); c.lineTo(X(b), Y(b)); };
  c.lineCap = 'butt';
  for (const q of otvory) {
    const o = q.otvor, { a, b, a2, b2, n, e, t } = q;
    if (o.typ === 'okno') {
      const v = q.vRezu, poz = v ? [0, 0.5, 1] : [0.2, 0.5, 0.8];   // okno mimo rovinu řezu se kreslí čárkovaně přes plné zdivo
      c.beginPath(); for (const f of poz) { const d = t * f; usecka([a[0] + n[0] * d, a[1] + n[1] * d], [b[0] + n[0] * d, b[1] + n[1] * d]); }
      c.setLineDash(v ? [] : [5, 3]); c.strokeStyle = v ? B.ink : B.papir; c.lineWidth = v ? 1 : 1.25; c.stroke(); c.setLineDash([]);
    } else if (o.typ === 'pruchod' || !q.vRezu) {
      c.beginPath(); usecka(a, b); usecka(a2, b2); c.setLineDash([4, 3]); c.strokeStyle = q.vRezu ? B.ink : B.papir; c.lineWidth = 1; c.stroke(); c.setLineDash([]);
    } else {
      const vlevo = o.panty !== 'P', dovnitr = o.dovnitr !== false, H = dovnitr ? (vlevo ? b : a) : (vlevo ? b2 : a2), z = dovnitr ? -1 : 1, r = o.sirka * k;
      const hx = X(H), hy = Y(H), kx = n[0] * z, ky = s * n[1] * z, zx = (vlevo ? -1 : 1) * e[0], zy = (vlevo ? -1 : 1) * s * e[1];   // směr křídla a směr k protější zárubni (na obrazovce)
      const u1 = Math.atan2(ky, kx), u2 = Math.atan2(zy, zx); let d = u2 - u1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      c.strokeStyle = B.ink; c.beginPath(); c.arc(hx, hy, r, u1, u2, d < 0); c.lineWidth = 1; c.globalAlpha = 0.75; c.stroke(); c.globalAlpha = 1;
      c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + kx * r, hy + ky * r); c.lineWidth = Math.max(1.5, Math.min(4, 0.04 * k)); c.stroke();
    }
  }
}

// ---------- schodiště ----------
// Stupně, výstupní čára s kroužkem u nástupu a šipkou nahoru. Schody přicházející zdola jsou světlejší;
// na podlaží, kde schodiště začíná, jsou stupně nad rovinou řezu čárkované.
export function kresliSchody(c, P, schody, B, kv) {
  const { x: ox, y: oy, k, s } = P, X = b => ox + b[0] * k, Y = b => oy + s * b[1] * k;
  for (const sch of schody) {
    const g = sch.g, hv = (kv || 2.9) / g.n;
    c.save(); c.globalAlpha = sch.dolni ? 1 : 0.5; c.strokeStyle = sch.dolni ? B.ink : B.tlum; c.fillStyle = c.strokeStyle; c.lineWidth = 1; c.lineJoin = 'round';
    for (const carkovane of [false, true]) {
      c.beginPath(); let neco = false;
      for (const st of g.stupne) if ((sch.dolni && (st.i - 1) * hv >= 1) === carkovane) { neco = true; const q = st.obrys; c.moveTo(X(q[0]), Y(q[0])); for (let i = 1; i < q.length; i++) c.lineTo(X(q[i]), Y(q[i])); c.closePath(); }
      if (!neco) continue;
      c.setLineDash(carkovane ? [4, 3] : []); c.stroke();
    }
    c.setLineDash([]);
    const L = g.cara, m = L.length;
    if (m >= 2) {
      c.beginPath(); c.moveTo(X(L[0]), Y(L[0])); for (let i = 1; i < m; i++) c.lineTo(X(L[i]), Y(L[i])); c.stroke();
      c.beginPath(); c.arc(X(L[0]), Y(L[0]), 3, 0, 2 * Math.PI); c.fillStyle = B.papir; c.fill(); c.stroke();
      const tx = X(L[m - 1]), ty = Y(L[m - 1]), dx = tx - X(L[m - 2]), dy = ty - Y(L[m - 2]), l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, v = Math.max(6, Math.min(10, 0.14 * k));
      c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx - ux * v - uy * v * 0.45, ty - uy * v + ux * v * 0.45); c.lineTo(tx - ux * v + uy * v * 0.45, ty - uy * v - ux * v * 0.45); c.closePath(); c.fillStyle = c.strokeStyle; c.fill();
    }
    c.restore();
  }
}

// ---------- popisy místností ----------
// Připraví texty a volné místo kolem středu popisu (jednou po změně modelu, ne při každém snímku)
export function pripravPopisy(p, pud) {
  return pud.mistnosti.map(q => {
    const m = q.mistnost, B = q.obrys, [x, y] = q.stred; let vl = 1e9, vp = 1e9, nh = 1e9, dl = 1e9;
    for (let i = 0; i < B.length; i++) {   // kam až je od středu volno vodorovně a svisle
      const a = B[i], b = B[(i + 1) % B.length];
      if ((a[1] > y) !== (b[1] > y)) { const X = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); if (X < x) vl = Math.min(vl, x - X); else vp = Math.min(vp, X - x); }
      if ((a[0] > x) !== (b[0] > x)) { const Y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); if (Y < y) dl = Math.min(dl, y - Y); else nh = Math.min(nh, Y - y); }
    }
    const nazev = (m.nazev || '').trim(), mez = nazev.split(' '); let dve = null;
    if (mez.length > 1) { let nej = 1e9; for (let i = 1; i < mez.length; i++) { const l = mez.slice(0, i).join(' '), r = mez.slice(i).join(' '), d = Math.abs(l.length - r.length); if (d < nej) { nej = d; dve = [l, r]; } } }
    return { id: m.id, x, y, pul: Math.min(vl, vp), vys: Math.min(nh, dl), cislo: cisloMistnosti(p, m), nazev, dve, plocha: fmt.m2(q.plocha) + ' m²' };
  });
}
// Číslo, název a plocha; když se nevejdou, ubírá se odspodu důležitosti (název na dva řádky → bez názvu → jen číslo → nic)
export function kresliPopisy(c, P, popisy, B, pismo) {
  const k = P.k, vel = Math.max(9.5, Math.min(15, k * 0.27)), rad = vel * 1.22;
  for (const t of popisy) {
    const sx = P.x + t.x * k, sy = P.y + P.s * t.y * k, mw = 2 * t.pul * k - 8, mh = 2 * t.vys * k - 6;
    const wc = sirkaTextu(t.cislo, vel, pismo, 700), wn = sirkaTextu(t.nazev, vel, pismo, 600), wp = sirkaTextu(t.plocha, vel * 0.92, pismo, 400);
    let radky;
    if (t.nazev && Math.max(wc, wn, wp) <= mw && 3 * rad <= mh) radky = [[t.cislo, 700], [t.nazev, 600], [t.plocha, 400]];
    else if (t.dve && Math.max(wc, wp, sirkaTextu(t.dve[0], vel, pismo, 600), sirkaTextu(t.dve[1], vel, pismo, 600)) <= mw && 4 * rad <= mh) radky = [[t.cislo, 700], [t.dve[0], 600], [t.dve[1], 600], [t.plocha, 400]];
    else if (Math.max(wc, wp) <= mw && 2 * rad <= mh) radky = [[t.cislo, 700], [t.plocha, 400]];
    else if (wc <= mw && rad <= mh) radky = [[t.cislo, 700]];
    else continue;
    let y = sy - (radky.length - 1) * rad / 2;
    for (const [text, vaha] of radky) { pis(c, vaha === 400 ? vel * 0.92 : vel, pismo, vaha); c.fillStyle = vaha === 400 ? B.tlum : B.ink; c.fillText(text, sx, y); y += rad; }
  }
}

// ---------- měřítko ----------
export function kresliMeritko(c, P, x, y, B, pismo) {
  let d = 0.1; for (const v of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]) { d = v; if (v * P.k >= 56) break; }
  const l = d * P.k, text = fmt.mm(d) + ' mm';
  c.save(); c.strokeStyle = B.tlum; c.fillStyle = B.tlum; c.lineWidth = 1.5; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(x + 0.5, y - 5); c.lineTo(x + 0.5, y); c.lineTo(x + l + 0.5, y); c.lineTo(x + l + 0.5, y - 5); c.stroke();
  c.font = `600 12px ${pismo}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineWidth = 3; c.strokeStyle = B.papir; c.lineJoin = 'round'; c.strokeText(text, x + 5, y - 5); c.fillText(text, x + 5, y - 5);
  c.restore();
}

// ---------- výběr ----------
// Poloměr citlivé plochy úchytu podle délky stěny na obrazovce: u krátkých stěn menší, ať zbude místo na posun místnosti
export const dosahUchytu = delkaPx => Math.max(11, Math.min(22, delkaPx * 0.3));
export const UCHYT_OD = 40;   // úchyt uprostřed stěny se kreslí, jen když je stěna na obrazovce aspoň takhle dlouhá

/* v = { body, stena?, zvyraznena?, otvor? (položka pudorys().otvory), schody? (obrys schodiště), jenObrys? }
   Do pole oblasti přidá citlivé plochy štítků s délkami stěn: { i, x, y, pw, ph, uhel }. */
export function kresliVyber(c, P, v, B, pismo, oblasti) {
  const { x: ox, y: oy, k, s } = P, X = b => ox + b[0] * k, Y = b => oy + s * b[1] * k;
  c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
  if (v.schody) { c.beginPath(); cestaObrysu(c, P, v.schody); c.fillStyle = B.akcent; c.globalAlpha = 0.14; c.fill(); c.globalAlpha = 1; c.strokeStyle = B.akcent; c.lineWidth = 2; c.stroke(); c.restore(); return; }
  const body = v.body, n = body.length, q = v.otvor;
  c.beginPath(); cestaObrysu(c, P, body);
  if (!q) { c.fillStyle = B.akcent; c.globalAlpha = 0.1; c.fill(); }
  c.globalAlpha = q ? 0.55 : 1; c.strokeStyle = B.akcent; c.lineWidth = q ? 1.5 : 2; c.stroke(); c.globalAlpha = 1;

  const stena = i => { const a = body[i], b = body[(i + 1) % n], ax = X(a), ay = Y(a), bx = X(b), by = Y(b), l = Math.hypot(bx - ax, by - ay) || 1e-9, ex = (bx - ax) / l, ey = (by - ay) / l; return { ax, ay, bx, by, l, ex, ey, ix: -s * ey, iy: s * ex, m: Math.hypot(b[0] - a[0], b[1] - a[1]) }; };
  // písmena L a P v rozích stěny: vlevo a vpravo se bere při pohledu z místnosti
  const strany = i => { const w = stena(i); if (w.l < 70) return; pis(c, 11.5, pismo, 700); for (const [t, px, py, z] of [['P', w.ax, w.ay, 1], ['L', w.bx, w.by, -1]]) { const x = px + z * w.ex * 13 + w.ix * 13, y = py + z * w.ey * 13 + w.iy * 13; c.lineWidth = 3; c.strokeStyle = B.papir; c.strokeText(t, x, y); c.fillStyle = B.akcent; c.fillText(t, x, y); } };
  const tlusta = (i, sirka, pruhl) => { const w = stena(i); c.beginPath(); c.moveTo(w.ax, w.ay); c.lineTo(w.bx, w.by); c.strokeStyle = B.akcent; c.lineWidth = sirka; c.globalAlpha = pruhl; c.stroke(); c.globalAlpha = 1; };

  if (q) {   // vybraný otvor: zvýrazněný výřez, úchyt uprostřed, šířka a vzdálenosti od rohů
    const o = q.otvor, w = stena(q.stena), stred = [(q.a[0] + q.b2[0]) / 2, (q.a[1] + q.b2[1]) / 2];
    c.beginPath(); cestaObrysu(c, P, [q.a, q.b, q.b2, q.a2]); c.fillStyle = B.akcent; c.globalAlpha = 0.3; c.fill(); c.globalAlpha = 1; c.strokeStyle = B.akcent; c.lineWidth = 2; c.stroke();
    strany(q.stena);
    const uhel = Math.atan2(w.ey, w.ex), od = (o.typ === 'dvere' && o.dovnitr !== false) ? -1 : 1, tl = q.t * k;   // štítek šířky na straně, kam se dveře neotevírají
    const mx = (X(q.a) + X(q.b)) / 2, my = (Y(q.a) + Y(q.b)) / 2;
    stitek(c, fmt.mm(o.sirka), mx + w.ix * (od > 0 ? 17 : -(tl + 17)), my + w.iy * (od > 0 ? 17 : -(tl + 17)), uhel, B, pismo, { vypln: B.akcent, ramecek: null, pero: B.naAkcentu });
    for (const [od0, do0, delka] of [[body[q.stena], q.a, o.s], [q.b, body[(q.stena + 1) % n], w.m - o.s - o.sirka]]) {   // vzdálenosti od rohů, pokud se vejdou
      const text = fmt.mm(Math.max(0, delka)), l = Math.hypot(X(do0) - X(od0), Y(do0) - Y(od0));
      if (l < sirkaTextu(text, 11.5, pismo) + 10) continue;
      const x = (X(od0) + X(do0)) / 2 + w.ix * 11, y = (Y(od0) + Y(do0)) / 2 + w.iy * 11;
      c.save(); c.translate(x, y); c.rotate(citelny(uhel)); pis(c, 11.5, pismo); c.lineWidth = 3; c.strokeStyle = B.papir; c.strokeText(text, 0, 0); c.fillStyle = B.akcent; c.fillText(text, 0, 0); c.restore();
    }
    c.beginPath(); c.arc(X(stred), Y(stred), 7.5, 0, 2 * Math.PI); c.fillStyle = B.akcent; c.fill(); c.strokeStyle = B.papir; c.lineWidth = 2; c.stroke();
    c.restore(); return;
  }

  if (v.zvyraznena != null && v.zvyraznena < n && v.zvyraznena !== v.stena) tlusta(v.zvyraznena, 5, 0.55);
  if (v.stena != null && v.stena < n) { tlusta(v.stena, 5, 1); strany(v.stena); }
  if (v.jenObrys) { c.restore(); return; }
  for (let i = 0; i < n; i++) {   // délky stěn (dá se na ně klepnout) a úchyty uprostřed stěn
    const w = stena(i), text = fmt.mm(w.m), tw = sirkaTextu(text, 12.5, pismo), uhel = Math.atan2(w.ey, w.ex), mx = (w.ax + w.bx) / 2, my = (w.ay + w.by) / 2;
    if (w.l >= tw + 30) { const x = mx + w.ix * 17, y = my + w.iy * 17, r = stitek(c, text, x, y, uhel, B, pismo, { ramecek: i === v.stena ? B.akcent : B.linka }); oblasti?.push({ i, x, y, pw: r.pw + 8, ph: Math.max(r.ph + 5, 15), uhel: citelny(uhel) }); }
    if (w.l >= UCHYT_OD) { c.save(); c.translate(mx, my); c.rotate(uhel); oblouk(c, -11, -4.5, 22, 9, 4.5); c.fillStyle = B.akcent; c.fill(); c.strokeStyle = B.papir; c.lineWidth = 1.5; c.stroke(); c.restore(); }
  }
  for (let i = 0; i < n; i++) { c.beginPath(); c.arc(X(body[i]), Y(body[i]), 5.5, 0, 2 * Math.PI); c.fillStyle = B.papir; c.fill(); c.strokeStyle = B.akcent; c.lineWidth = 2; c.stroke(); }
  c.restore();
}

// ---------- vodítka přichycení ----------
// voditka: [{ a, b, text? }] úsečky ve světě, nebo { bod } pro přichycení rohu na roh
export function kresliVoditka(c, P, voditka, B, pismo) {
  if (!voditka?.length) return;
  const { x: ox, y: oy, k, s } = P, X = b => ox + b[0] * k, Y = b => oy + s * b[1] * k;
  c.save(); c.strokeStyle = B.akcent; c.lineWidth = 1.25; c.lineCap = 'butt';
  for (const v of voditka) {
    if (v.bod) { c.setLineDash([]); c.beginPath(); c.arc(X(v.bod), Y(v.bod), 9, 0, 2 * Math.PI); c.stroke(); continue; }
    c.setLineDash(v.text ? [] : [7, 4]); c.beginPath(); c.moveTo(X(v.a), Y(v.a)); c.lineTo(X(v.b), Y(v.b)); c.stroke();
    if (v.text) { const dx = X(v.b) - X(v.a), dy = Y(v.b) - Y(v.a), l = Math.hypot(dx, dy) || 1; c.setLineDash([]); stitek(c, v.text, (X(v.a) + X(v.b)) / 2 - dy / l * 16, (Y(v.a) + Y(v.b)) / 2 + dx / l * 16, 0, B, pismo, { vel: 11.5, vypln: B.akcent, ramecek: null, pero: B.naAkcentu }); }
  }
  c.restore();
}
