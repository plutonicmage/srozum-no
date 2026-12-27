// Model domu: podlaží, místnosti (půdorys vnitřního líce + světlá výška + otvory), schodiště, střecha.
// Jednotky metry, Z nahoru. Body místnosti jdou proti směru hodin; stěna i vede z bodu i do bodu i+1.
export const noveId = () => Math.random().toString(36).slice(2, 9);

export const VYCHOZI = {
  dvere: { sirka: 0.8, vyska: 2.0, z: 0 }, okno: { sirka: 1.2, vyska: 1.5, z: 0.9 }, pruchod: { sirka: 1.2, vyska: 2.1, z: 0 },
  vyska: 2.6,                                   // světlá výška místnosti
  schodiste: { typ: 'prime', sirka: 0.9, stupnu: 17, hloubka: 0.27, mezera: 0.1, uhel: 0, zrcadlit: false },
  komin: { sirka: 0.45, delka: 0.45, uhel: 0, nad: 1.0, pruduchu: 1 },   // nad = o kolik komín přesahuje střechu v místě, kde jí prochází
  sloup: { sirka: 0.3, delka: 0.3, uhel: 0 },
  terasa: { druh: 'terasa', tl: 0.15, dz: -0.02, zabradli: false },       // druh: 'terasa' | 'balkon' | 'plocha' (zpevněná plocha); dz = úroveň povrchu vůči podlaze podlaží
  stresniOkno: { sirka: 0.78, delka: 1.18 },                              // delka se měří po spádu střechy
  vrata: { sirka: 2.5, vyska: 2.1, z: 0 },
  strecha: { typ: 'sedlova', sklon: 35, hreben: 'podel', obracene: false, presah: 0.5, tl: 0.3, podkrovi: false, nadezdivka: 0 },
};

export function novyProjekt(nazev = 'Nové zaměření') {
  const pod = { id: noveId(), nazev: '1.NP', z: 0, kv: 2.9 };
  return { id: noveId(), nazev, misto: '', vypracoval: '', datum: new Date().toLocaleDateString('cs-CZ'), stupen: 'Zaměření stávajícího stavu', zmeneno: Date.now(),
    nast: { stena: 10, otvor: 50, dvere1970: false, tlObvod: 0.45, tlPricka: 0.15, tlStrop: 0.3, format: 'A3', meritko: 0 },
    podlazi: [pod], zakladni: pod.id, mistnosti: [], schodiste: [], strecha: { ...VYCHOZI.strecha, typ: 'zadna' }, teren: -0.3, sever: null, rezy: [], prvky: [] };
}

// ---------- mnohoúhelníky ----------
export const plocha = B => { let a = 0; for (let i = 0; i < B.length; i++) { const p = B[i], q = B[(i + 1) % B.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
export const obvod = B => B.reduce((s, p, i) => { const q = B[(i + 1) % B.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
export const delkaSteny = (B, i) => { const a = B[i], b = B[(i + 1) % B.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
export const naKrok = (m, mm) => Math.round(m * 1000 / mm) * mm / 1000;
export function uvnitr([x, y], B) { let r = false; for (let i = 0, j = B.length - 1; i < B.length; j = i++) { const a = B[i], b = B[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; }
export function vzdUsecka(p, a, b) { const ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L)); return { d: Math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ey), t }; }
export function ramec(B) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of B) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; }
export function teziste(B) {
  let a = 0, x = 0, y = 0; for (let i = 0; i < B.length; i++) { const p = B[i], q = B[(i + 1) % B.length], k = p[0] * q[1] - q[0] * p[1]; a += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k; }
  if (Math.abs(a) < 1e-9) return B[0].slice(); const t = [x / (3 * a), y / (3 * a)];
  return uvnitr(t, B) ? t : nejhlubsi(B);
}
function nejhlubsi(B) { const r = ramec(B); let n = null; for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) { const p = [r.x0 + r.w * i / 24, r.y0 + r.h * j / 24]; if (!uvnitr(p, B)) continue; let d = 1e9; for (let k = 0; k < B.length; k++) d = Math.min(d, vzdUsecka(p, B[k], B[(k + 1) % B.length]).d); if (!n || d > n.d) n = { d, p }; } return n ? n.p : B[0].slice(); }

// Rovnoběžné odsazení mnohoúhelníku; d (číslo nebo pole po stěnách) > 0 = ven (pro body proti směru hodin)
export function odsad(B, d) {
  const n = B.length, L = [];
  for (let i = 0; i < n; i++) { const a = B[i], b = B[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, ex = (b[0] - a[0]) / l, ey = (b[1] - a[1]) / l, q = Array.isArray(d) ? d[i] : d; L.push({ p: [a[0] + ey * q, a[1] - ex * q], e: [ex, ey] }); }
  return B.map((b, i) => {
    const u = L[(i + n - 1) % n], v = L[i], det = u.e[0] * v.e[1] - u.e[1] * v.e[0];
    if (Math.abs(det) < 0.02) return v.p.slice();
    const w = [v.p[0] - u.p[0], v.p[1] - u.p[1]], t = (w[0] * v.e[1] - w[1] * v.e[0]) / det;
    return [u.p[0] + u.e[0] * t, u.p[1] + u.e[1] * t];
  });
}
// Hlavní směr stěn (radiány, −π/4…π/4) a natočení. Šikmé stěny (zkosený roh, arkýř) ho nesmí vychýlit: po prvním odhadu se počítají už jen stěny do 15° od nalezených os.
export function hlavniSmer(B) {
  const H = B.map((a, i) => { const b = B[(i + 1) % B.length], x = b[0] - a[0], y = b[1] - a[1]; return [x * x + y * y, 4 * Math.atan2(y, x)]; });
  const soucet = u => { let c = 0, s = 0; for (const [w, t] of H) if (u == null || Math.cos(t - u) > 0.5) { c += w * Math.cos(t); s += w * Math.sin(t); } return [c, s]; };
  let [c, s] = soucet(null);
  for (let k = 0; k < 3; k++) { const [c2, s2] = soucet(Math.atan2(s, c)); if (!c2 && !s2) break; [c, s] = [c2, s2]; }
  return Math.atan2(s, c) / 4;
}
export const otoc = (B, a, o = [0, 0]) => { const c = Math.cos(a), s = Math.sin(a); return B.map(([x, y]) => [o[0] + c * (x - o[0]) - s * (y - o[1]), o[1] + s * (x - o[0]) + c * (y - o[1])]); };
// Natočí obrys tak, aby hlavní směr stěn ležel v osách (kolem prvního bodu)
export const doOs = B => otoc(B, -hlavniSmer(B), B[0]);

// ---------- podlaží ----------
export const najdiPodlazi = (p, id) => p.podlazi.find(q => q.id === id) || null;
export const mistnostiPodlazi = (p, id) => p.mistnosti.filter(m => m.podlazi === id);
export const schodistePodlazi = (p, id) => (p.schodiste || []).filter(s => s.podlazi === id);
export const zakladniPodlazi = p => najdiPodlazi(p, p.zakladni) || p.podlazi[0];
// Nejvyšší podlaží, které má místnosti nebo zadaný obrys (na něm leží střecha)
export const horniPodlazi = p => [...p.podlazi].reverse().find(q => q.obrys?.length >= 3 || p.mistnosti.some(m => m.podlazi === q.id && m.body.length >= 3)) || null;
// Největší světlá výška místností podlaží
export function svetlaVyska(p, pod) { const v = mistnostiPodlazi(p, pod.id).map(m => m.vyska || VYCHOZI.vyska); return v.length ? Math.max(...v) : Math.max(1, (pod.kv || 2.9) - p.nast.tlStrop); }
// Úrovně podlah: základní podlaží má ±0,000, ostatní se skládají podle konstrukčních výšek
export function prepocitejUrovne(p) {
  const k = Math.max(0, p.podlazi.findIndex(q => q.id === p.zakladni));
  p.podlazi[k].z = 0;
  for (let i = k + 1; i < p.podlazi.length; i++) p.podlazi[i].z = p.podlazi[i - 1].z + p.podlazi[i - 1].kv;
  for (let i = k - 1; i >= 0; i--) p.podlazi[i].z = p.podlazi[i + 1].z - p.podlazi[i].kv;
  return p;
}
export function nazvyPodlazi(p) { const k = Math.max(0, p.podlazi.findIndex(q => q.id === p.zakladni)); return p.podlazi.map((_, i) => i >= k ? `${i - k + 1}.NP` : `${k - i}.PP`); }
// kde: 'nad' (nad nejvyšší) | 'pod' (pod nejnižší)
export function pridejPodlazi(p, kde = 'nad', vlast = {}) {
  const pod = { id: noveId(), nazev: '', z: 0, ...vlast, kv: vlast.kv ?? 2.9 };   // kv až za vlast: předané kv: undefined nesmí výchozí výšku přepsat
  if (kde === 'pod') p.podlazi.unshift(pod); else p.podlazi.push(pod);
  if (!vlast.nazev) pod.nazev = nazvyPodlazi(p)[p.podlazi.indexOf(pod)];
  prepocitejUrovne(p); return pod;
}
export function smazPodlazi(p, id) {
  if (p.podlazi.length < 2 || !najdiPodlazi(p, id)) return false;
  const stare = new Map(nazvyPodlazi(p).map((n, i) => [p.podlazi[i].id, n]));
  p.podlazi = p.podlazi.filter(q => q.id !== id); p.mistnosti = p.mistnosti.filter(m => m.podlazi !== id); p.schodiste = (p.schodiste || []).filter(s => s.podlazi !== id); p.prvky = (p.prvky || []).filter(k => k.podlazi !== id);
  if (p.zakladni === id) p.zakladni = p.podlazi[0].id;
  const nove = nazvyPodlazi(p); p.podlazi.forEach((q, i) => { if (!q.nazev || q.nazev === stare.get(q.id)) q.nazev = nove[i]; });   // podlaží, která uživatel nepřejmenoval, se přečíslují (jinak by po smazání 2.NP zůstalo 1.NP a 3.NP)
  prepocitejUrovne(p); return true;
}
// Po zaměření výšek: konstrukční výška = světlá výška + tloušťka stropu (dokud ji uživatel nezadal sám)
export function dopocitejKv(p, pod) { if (!pod.kvRucne) { pod.kv = naKrok(svetlaVyska(p, pod) + p.nast.tlStrop, p.nast.stena); prepocitejUrovne(p); } return pod.kv; }

// ---------- stěny místnosti ----------
// Tloušťka stěny místnosti směrem ven. Příčky mezi místnostmi vznikají samy z mezery mezi nimi; tahle hodnota platí pro obvodové stěny.
export const tloustka = (m, i, p) => m.tl?.[i] ?? p.nast.tlObvod;
export function lice(m, p) { return { vnitrni: m.body, vnejsi: odsad(m.body, m.body.map((_, i) => tloustka(m, i, p))) }; }

export function orientuj(m) {
  if (plocha(m.body) >= 0) return m;
  const n = m.body.length, stare = m.body.map((_, i) => delkaSteny(m.body, i));
  m.body = m.body.slice().reverse();
  const nova = i => n - 2 - i < 0 ? n - 1 : n - 2 - i; // stará stěna i → nová stěna
  if (m.tl) { const t = new Array(n).fill(null); m.tl.forEach((v, i) => { t[nova(i)] = v ?? null; }); m.tl = t; }
  for (const o of m.otvory || []) { o.s = stare[o.stena] - o.s - o.sirka; o.stena = nova(o.stena); if (o.panty) o.panty = o.panty === 'L' ? 'P' : 'L'; }
  return m;
}

// Srovná téměř pravé úhly na přesně pravé: hrany blízké osám místnosti se zarovnají do os.
export function srovnej(body, tolStupnu = 8) {
  const n = body.length, a = hlavniSmer(body), L = otoc(body, -a), tol = Math.tan(tolStupnu * Math.PI / 180);
  const rx = [...Array(n).keys()], ry = [...Array(n).keys()];
  const najdi = (r, i) => { while (r[i] !== i) i = r[i] = r[r[i]]; return i; };
  let zmen = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = Math.abs(L[j][0] - L[i][0]), dy = Math.abs(L[j][1] - L[i][1]);
    if (dx <= dy * tol) { rx[najdi(rx, i)] = najdi(rx, j); zmen++; } else if (dy <= dx * tol) { ry[najdi(ry, i)] = najdi(ry, j); zmen++; }
  }
  if (!zmen) return body.map(b => b.slice());
  const prum = (r, k) => { const s = new Map(); for (let i = 0; i < n; i++) { const g = najdi(r, i), q = s.get(g) || [0, 0]; q[0] += L[i][k]; q[1]++; s.set(g, q); } return i => { const q = s.get(najdi(r, i)); return q[0] / q[1]; }; };
  const fx = prum(rx, 0), fy = prum(ry, 1);
  return otoc(L.map((_, i) => [fx(i), fy(i)]), a);
}

// Zaokrouhlení: stěny na p.nast.stena mm, otvory na p.nast.otvor mm. Souřadnice se zaokrouhlí v osách místnosti, takže se obvod vždy uzavře.
export function zaokrouhliMistnost(m, p) {
  const k = p.nast.stena, a = hlavniSmer(m.body), o = m.body[0].slice(), stare = m.body.map((_, i) => delkaSteny(m.body, i));
  let L = otoc(m.body, -a, o).map(([x, y]) => [x - o[0], y - o[1]]);
  for (let i = 0; i < L.length; i++) { const j = (i + 1) % L.length, dx = Math.abs(L[j][0] - L[i][0]), dy = Math.abs(L[j][1] - L[i][1]); if (dx < dy * 0.012 && dx < 0.03) { const s = (L[i][0] + L[j][0]) / 2; L[i][0] = L[j][0] = s; } else if (dy < dx * 0.012 && dy < 0.03) { const s = (L[i][1] + L[j][1]) / 2; L[i][1] = L[j][1] = s; } }
  const r0 = L[0].slice(); L = L.map(([x, y]) => [naKrok(x - r0[0], k), naKrok(y - r0[1], k)]);
  m.body = otoc(L, a).map(([x, y]) => [x + o[0], y + o[1]]);
  if (m.vyska) m.vyska = naKrok(m.vyska, k);
  for (const q of m.otvory || []) { const l = delkaSteny(m.body, q.stena), f = l / (stare[q.stena] || l); q.s *= f; zaokrouhliOtvor(q, l, p, m.vyska); }
  return m;
}
export function zaokrouhliOtvor(q, l, p, vyska) {
  const k = p.nast.otvor, ks = p.nast.stena, stred = q.s + q.sirka / 2;
  q.sirka = Math.max(k / 1000, naKrok(q.sirka, k)); if (q.sirka > l) q.sirka = Math.floor(l * 1000 / k) * k / 1000 || l;
  q.z = q.typ === 'okno' ? naKrok(q.z, k) : (q.z < 0.12 ? 0 : naKrok(q.z, k));
  q.vyska = Math.max(k / 1000, naKrok(q.vyska, k));
  if (q.typ === 'dvere' && p.nast.dvere1970 && q.vyska > 1.94 && q.vyska < 2.06) q.vyska = 1.97;
  if (vyska && q.z + q.vyska > vyska) q.vyska = Math.max(k / 1000, vyska - q.z);
  let s = stred - q.sirka / 2; s = s < l - s - q.sirka ? naKrok(s, ks) : l - q.sirka - naKrok(l - q.sirka - s, ks);
  q.s = Math.max(0, Math.min(l - q.sirka, s));
}

// Nastaví přesnou délku stěny: posune navazující část obrysu ve směru stěny (pravé úhly zůstanou)
export function nastavDelku(m, i, nova) {
  const B = m.body, n = B.length, j = (i + 1) % n, a = B[i], b = B[j], l = delkaSteny(B, i), d = nova - l, e = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const zmen = new Set(); let k = j, nal = false;
  for (let q = 0; q < n - 2; q++) { zmen.add(k); const r = (k + 1) % n, f = [B[r][0] - B[k][0], B[r][1] - B[k][1]], L = Math.hypot(...f) || 1, c = (f[0] * e[0] + f[1] * e[1]) / L; if (c < -0.98 && L > -d + 0.05) { nal = true; break; } k = r; if (k === i) break; }
  if (!nal) { zmen.clear(); zmen.add(j); }
  m.body = B.map((p, q) => zmen.has(q) ? [p[0] + e[0] * d, p[1] + e[1] * d] : p);
  return m;
}

// ---------- tvorba ----------
export function novaMistnost(p, { nazev, body, vyska = VYCHOZI.vyska, tl, podlazi } = {}) {
  const pod = najdiPodlazi(p, podlazi) || zakladniPodlazi(p);
  const m = orientuj({ id: noveId(), podlazi: pod.id, nazev: nazev || `Místnost ${mistnostiPodlazi(p, pod.id).length + 1}`, body: body.map(b => [b[0], b[1]]), vyska, tl, otvory: [] });
  p.mistnosti.push(m); return m;
}
export const obdelnik = (sirka, delka, x = 0, y = 0) => [[x, y], [x + sirka, y], [x + sirka, y + delka], [x, y + delka]];
// Obcházení po stěnách: délky a otočení na konci každé stěny ('L' = vlevo 90°, 'P' = vpravo 90°, nebo úhel ve stupních, kladný vlevo)
export function poStenach(delky, otoceni = []) {
  let x = 0, y = 0, u = 0; const body = [[0, 0]];
  for (let i = 0; i < delky.length; i++) {
    x += delky[i] * Math.cos(u); y += delky[i] * Math.sin(u);
    if (i < delky.length - 1) body.push([x, y]);
    const o = otoceni[i] ?? 'L'; u += (o === 'L' ? 90 : o === 'P' ? -90 : +o) * Math.PI / 180;
  }
  return { body, odchylka: Math.hypot(x, y) };
}
// typ: 'dvere' | 'okno' | 'pruchod' (otvor bez dveří) | 'vrata' (garážová vrata)
export function novyOtvor(m, typ, stena, s, vlast = {}) {
  const v = VYCHOZI[typ] || VYCHOZI.dvere, l = delkaSteny(m.body, stena), sirka = Math.min(vlast.sirka ?? v.sirka, Math.max(0.1, l - 0.1));
  const o = { id: noveId(), typ, stena, s: Math.max(0, Math.min(l - sirka, s ?? (l - sirka) / 2)), sirka, z: vlast.z ?? v.z, vyska: vlast.vyska ?? v.vyska, panty: vlast.panty || 'L', dovnitr: vlast.dovnitr ?? true };
  m.otvory.push(o); return o;
}
export function posunMistnost(m, dx, dy) { m.body = m.body.map(([x, y]) => [x + dx, y + dy]); return m; }
export function otocMistnost(m, uhel, kolem = teziste(m.body)) { m.body = otoc(m.body, uhel, kolem); return m; }
export function noveSchodiste(p, podlazi, vlast = {}) { const s = { id: noveId(), podlazi, x: 0, y: 0, ...VYCHOZI.schodiste, ...vlast }; (p.schodiste ||= []).push(s); return s; }

// Číslo místnosti: podlaží.pořadí, např. 1.03 (podzemní podlaží mají 0.xx)
export function cisloMistnosti(p, m) {
  if (m.cislo) return m.cislo;
  const k = Math.max(0, p.podlazi.findIndex(q => q.id === p.zakladni)), i = p.podlazi.findIndex(q => q.id === m.podlazi), poradi = mistnostiPodlazi(p, m.podlazi).indexOf(m) + 1;
  return `${i >= k ? i - k + 1 : 0}.${String(poradi).padStart(2, '0')}`;
}

// ---------- schodiště ----------
/* s = { typ:'prime'|'L'|'U', x, y, uhel (stupně, proti směru hodin), sirka (ramene), stupnu (počet výšek), hloubka (šířka stupně), mezera (zrcadlo u U), zrcadlit, prvniRameno? }
   Počátek (x,y) je levý dolní roh nástupu, první rameno stoupá ve směru místní osy +y (při uhel 0 na „sever“).
   Vrací { n, obrys (půdorys celého schodiště), stupne:[{obrys, i (kolikátá výška, 1…n−1), podesta}], cara (výstupní čára od nástupu nahoru) } ve světových souřadnicích. */
export function schodyGeometrie(s) {
  const n = Math.max(3, Math.round(s.stupnu || 17)), b = s.hloubka || 0.27, w = s.sirka || 0.9, g = s.mezera ?? 0.1;
  const n1 = s.typ === 'prime' ? n : Math.max(2, Math.min(n - 2, s.prvniRameno ?? Math.floor(n / 2)));
  const K = [], k1 = n1 - 1, k2 = n - 1 - n1; let obrys, cara, W;
  if (s.typ === 'U') {
    const Lf = Math.max(k1, k2) * b; W = 2 * w + g;
    for (let j = 1; j <= k1; j++) K.push([0, Lf - (k1 - j + 1) * b, w, Lf - (k1 - j) * b, j]);
    K.push([0, Lf, W, Lf + w, n1, true]);
    for (let k = 1; k <= k2; k++) K.push([w + g, Lf - k * b, W, Lf - (k - 1) * b, n1 + k]);
    obrys = [[0, 0], [W, 0], [W, Lf + w], [0, Lf + w]];
    cara = [[w / 2, Lf - k1 * b], [w / 2, Lf + w / 2], [w + g + w / 2, Lf + w / 2], [w + g + w / 2, Lf - k2 * b]];
  } else if (s.typ === 'L') {
    W = w;
    for (let j = 1; j <= k1; j++) K.push([0, (j - 1) * b, w, j * b, j]);
    K.push([0, k1 * b, w, k1 * b + w, n1, true]);
    for (let k = 1; k <= k2; k++) K.push([w + (k - 1) * b, k1 * b, w + k * b, k1 * b + w, n1 + k]);
    obrys = [[0, 0], [w, 0], [w, k1 * b], [w + k2 * b, k1 * b], [w + k2 * b, k1 * b + w], [0, k1 * b + w]];
    cara = [[w / 2, 0], [w / 2, k1 * b + w / 2], [w + k2 * b, k1 * b + w / 2]];
  } else {
    W = w;
    for (let j = 1; j <= n - 1; j++) K.push([0, (j - 1) * b, w, j * b, j]);
    obrys = [[0, 0], [w, 0], [w, (n - 1) * b], [0, (n - 1) * b]]; cara = [[w / 2, 0], [w / 2, (n - 1) * b]];
  }
  const u = (s.uhel || 0) * Math.PI / 180, c = Math.cos(u), si = Math.sin(u), zr = !!s.zrcadlit;
  const T = ([x, y]) => { if (zr) x = W - x; return [s.x + c * x - si * y, s.y + si * x + c * y]; };
  const kruh = B => { const q = B.map(T); return zr ? q.reverse() : q; };
  return { n, obrys: kruh(obrys), cara: cara.map(T), stupne: K.map(([x0, y0, x1, y1, i, podesta]) => ({ i, podesta: !!podesta, obrys: kruh([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) })) };
}

// ---------- ostatní části domu: komín, sloup, terasa/balkon, střešní okno ----------
// Zatím jen datový model: geometrie, 3D ani výkresy tyhle prvky ještě neznají.
/* projekt.prvky = [
     { id, typ: 'komin',  podlazi (kde začíná), x, y (střed), sirka, delka, uhel (stupně), nad, pruduchu },   // jde všemi podlažími nahoru a nad střechu
     { id, typ: 'sloup',  podlazi, x, y, sirka, delka, uhel },                                              // zděný pilíř na jednom podlaží
     { id, typ: 'terasa', podlazi, druh: 'terasa'|'balkon'|'plocha', body: [[x, y], …], dz, tl, zabradli, nazev? },  // deska vně místností
     { id, typ: 'stresni-okno', x, y (střed v půdorysu), sirka, delka (po spádu) },
   ] */
export function novyPrvek(p, typ, podlazi, vlast = {}) {
  const v = typ === 'komin' ? VYCHOZI.komin : typ === 'sloup' ? VYCHOZI.sloup : typ === 'terasa' ? VYCHOZI.terasa : typ === 'stresni-okno' ? VYCHOZI.stresniOkno : {};
  const k = { id: noveId(), typ, ...(typ === 'stresni-okno' ? {} : { podlazi: podlazi || zakladniPodlazi(p).id }), ...(typ === 'terasa' ? { body: [] } : { x: 0, y: 0 }), ...v, ...vlast };
  (p.prvky ||= []).push(k); return k;
}
// Půdorysný obrys prvku (proti směru hodin): obdélník kolem středu, u terasy její body
export function obrysPrvku(k) {
  if (k.typ === 'terasa') return plocha(k.body) < 0 ? k.body.slice().reverse() : k.body;
  const a = (k.sirka || 0.3) / 2, b = (k.delka || 0.3) / 2;
  return otoc([[-a, -b], [a, -b], [a, b], [-a, b]], (k.uhel || 0) * Math.PI / 180).map(([x, y]) => [x + k.x, y + k.y]);
}
// Prvky, které se týkají podlaží: sloupy a terasy na něm, komíny od svého podlaží výš. Střešní okna patří střeše.
export function prvkyPodlazi(p, id) {
  const i = p.podlazi.findIndex(q => q.id === id);
  return (p.prvky || []).filter(k => k.typ === 'komin' ? (j => j >= 0 && j <= i)(p.podlazi.findIndex(q => q.id === k.podlazi)) : k.typ !== 'stresni-okno' && k.podlazi === id);
}

// ---------- kontrola ----------
// Vrací srozumitelná upozornění [{mistnost?, otvor?, podlazi?, text}]
export function zkontroluj(p) {
  const u = [];
  for (const m of p.mistnosti) {
    const n = m.body.length;
    if (n < 3) { u.push({ mistnost: m, text: `${m.nazev}: místnost nemá aspoň tři rohy.` }); continue; }
    for (let i = 0; i < n; i++) if (delkaSteny(m.body, i) < 0.02) u.push({ mistnost: m, text: `${m.nazev}: stěna ${i + 1} je kratší než 20 mm.` });
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (protinaji(m.body[i], m.body[(i + 1) % n], m.body[j], m.body[(j + 1) % n])) u.push({ mistnost: m, text: `${m.nazev}: stěny ${i + 1} a ${j + 1} se kříží.` }); }
    for (const o of m.otvory) {
      const l = delkaSteny(m.body, o.stena), co = o.typ === 'okno' ? 'okno' : o.typ === 'pruchod' ? 'průchod' : o.typ === 'vrata' ? 'vrata' : 'dveře';
      if (o.s < -1e-6 || o.s + o.sirka > l + 1e-6) u.push({ mistnost: m, otvor: o, text: `${m.nazev}: ${co} přesahuje stěnu ${o.stena + 1}.` });
      if (m.vyska && o.z + o.vyska > m.vyska + 1e-6) u.push({ mistnost: m, otvor: o, text: `${m.nazev}: ${co} je vyšší než místnost.` });
      for (const q of m.otvory) if (q !== o && q.stena === o.stena && q.id > o.id && o.s < q.s + q.sirka - 1e-6 && q.s < o.s + o.sirka - 1e-6 && o.z < q.z + q.vyska && q.z < o.z + o.vyska) u.push({ mistnost: m, otvor: o, text: `${m.nazev}: otvory na stěně ${o.stena + 1} se překrývají.` });
    }
  }
  for (const pod of p.podlazi) {
    const M = mistnostiPodlazi(p, pod.id).filter(m => m.body.length >= 3);
    for (let a = 0; a < M.length; a++) for (let b = a + 1; b < M.length; b++) {
      const A = M[a], B = M[b], iA = odsad(A.body, -0.01), iB = odsad(B.body, -0.01);
      if (iA.some(q => uvnitr(q, B.body)) || iB.some(q => uvnitr(q, A.body)) || iA.some((q, i) => iB.some((r, j) => protinaji(q, iA[(i + 1) % iA.length], r, iB[(j + 1) % iB.length])))) u.push({ mistnost: A, podlazi: pod, text: `${pod.nazev}: místnosti „${A.nazev}“ a „${B.nazev}“ se překrývají.` });
    }
    if (pod.obrys?.length >= 3) for (const m of M) if (m.body.some(q => !uvnitr(q, odsad(pod.obrys, 0.01)))) u.push({ mistnost: m, podlazi: pod, text: `${pod.nazev}: místnost „${m.nazev}“ přesahuje venkovní obrys domu.` });
    const hs = svetlaVyska(p, pod); if (pod.kv < hs + 0.05) u.push({ podlazi: pod, text: `${pod.nazev}: konstrukční výška je menší než světlá výška místností.` });
  }
  return u;
}
function protinaji(a, b, c, d) { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d); return d1 * d2 < -1e-12 && d3 * d4 < -1e-12; }

// ---------- ukázka: malý rodinný dům, dvě podlaží, sedlová střecha ----------
export function ukazka() {
  const p = novyProjekt('Ukázka: rodinný dům'); p.id = 'ukazka'; p.misto = 'ukázkový projekt';
  const np1 = p.podlazi[0]; np1.kv = 2.95; const np2 = pridejPodlazi(p, 'nad', { kv: 2.8 });
  const m = (pod, nazev, sirka, delka, x, y, vyska, otvory) => { const q = novaMistnost(p, { podlazi: pod.id, nazev, body: obdelnik(sirka, delka, x, y), vyska }); for (const [typ, stena, s, w, h, z, dalsi] of otvory) novyOtvor(q, typ, stena, s, { sirka: w, vyska: h, z, ...dalsi }); return q; };
  // stěny obdélníku: 0 jih (zleva doprava), 1 východ (zdola nahoru), 2 sever (zprava doleva), 3 západ (shora dolů)
  m(np1, 'Obývací pokoj', 5.4, 4.5, 0, 0, 2.6, [['okno', 0, 1.5, 2.4, 1.5, 0.9], ['okno', 3, 1.5, 1.5, 1.5, 0.9], ['dvere', 1, 2.6, 0.8, 2.0, 0, { panty: 'P' }], ['pruchod', 2, 1.2, 2.4, 2.2, 0]]);
  m(np1, 'Kuchyň', 5.4, 2.85, 0, 4.65, 2.6, [['okno', 2, 1.8, 1.5, 1.2, 1.05], ['okno', 3, 0.9, 0.9, 1.2, 1.05]]);
  m(np1, 'Zádveří', 3.75, 1.95, 5.55, 0, 2.6, [['dvere', 0, 1.2, 1.0, 2.1, 0], ['okno', 1, 0.6, 0.6, 1.2, 0.9], ['dvere', 2, 2.6, 0.8, 2.0, 0, { dovnitr: false }]]);
  m(np1, 'Chodba se schodištěm', 3.75, 3.15, 5.55, 2.1, 2.6, [['okno', 1, 0.2, 0.9, 0.9, 1.5], ['dvere', 2, 2.85, 0.7, 2.0, 0, { dovnitr: false }]]);
  m(np1, 'Koupelna', 3.75, 2.1, 5.55, 5.4, 2.6, [['okno', 2, 1.4, 0.9, 0.6, 1.5]]);
  m(np2, 'Ložnice', 5.4, 3.6, 0, 0, 2.5, [['okno', 0, 1.8, 1.8, 1.3, 0.9], ['dvere', 1, 2.5, 0.8, 2.0, 0, { panty: 'P' }]]);
  m(np2, 'Dětský pokoj', 5.4, 3.75, 0, 3.75, 2.5, [['okno', 2, 1.8, 1.8, 1.3, 0.9], ['okno', 3, 1.2, 1.2, 1.3, 0.9], ['dvere', 1, 0.45, 0.8, 2.0, 0]]);
  m(np2, 'Pracovna', 3.75, 1.95, 5.55, 0, 2.5, [['okno', 0, 1.2, 1.2, 1.3, 0.9], ['dvere', 2, 2.6, 0.8, 2.0, 0]]);
  m(np2, 'Chodba', 3.75, 3.15, 5.55, 2.1, 2.5, [['okno', 1, 0.2, 0.9, 0.9, 1.2], ['dvere', 2, 2.95, 0.7, 2.0, 0, { dovnitr: false }]]);
  m(np2, 'Koupelna', 3.75, 2.1, 5.55, 5.4, 2.5, [['okno', 2, 1.4, 0.9, 0.6, 1.5]]);
  // schodiště do U v severovýchodním rohu chodby: ramena vedou k východní stěně, nástup i výstup jsou od západu
  noveSchodiste(p, np1.id, { typ: 'U', x: 6.4, y: 5.25, uhel: -90, sirka: 0.9, stupnu: 17, hloubka: 0.25, mezera: 0.1, prvniRameno: 8 });
  p.strecha = { ...VYCHOZI.strecha, typ: 'sedlova', sklon: 38, presah: 0.6 };
  return p;
}
