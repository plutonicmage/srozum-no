// Kreslení syntetických scén v prohlížeči (three.js, softwarové WebGL). Řídí ho generuj.mjs přes Playwright:
// priprav() postaví scénu, jas() změří světlost záběrů pro automatickou expozici, snimek() vrátí hotový snímek videa.
import * as THREE from 'three';
import { scena } from './sceny.mjs';
import { nakresli } from './textury.mjs';

let S = null;
// prevod sRGB ↔ linearni svetlo tabulkou
const LIN = new Float32Array(256), SRGB = new Uint8Array(4097);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i <= 4096; i++) { const l = i / 4096; SRGB[i] = Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)); }
// tabulka nahodnych cisel s normalnim rozdelenim (sum cidla); stejna pri kazdem behu
const GAUSS = new Float32Array(1 << 20);
{ let s = 987654321; const r = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < GAUSS.length; i += 2) { const a = Math.sqrt(-2 * Math.log(r() + 1e-12)), b = 6.283185307 * r(); GAUSS[i] = a * Math.cos(b); GAUSS[i + 1] = a * Math.sin(b); } }

// Steny kvadru: [rohy proti smeru hodin pri pohledu zvenku, normala, osa u (index, znamenko), osa v]
function plochy(q) {
  const [x0, y0, z0] = q.a, [x1, y1, z1] = q.b;
  return [
    [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [0, 1], [2, 1]],
    [[[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]], [0, 1, 0], [0, -1], [2, 1]],
    [[[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], [1, 1], [2, 1]],
    [[[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0], [1, -1], [2, 1]],
    [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [0, 1], [1, 1]],
    [[[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]], [0, 0, -1], [0, 1], [1, -1]],
  ];
}
class Sit { // trojuhelniky jednoho materialu
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }
  ctyruhelnik(P, n, uv) { const b = this.p.length / 3; for (let k = 0; k < 4; k++) { this.p.push(...P[k]); this.n.push(...n); this.uv.push(...uv[k]); } this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  trojuhelnik(P, n, uv) { const b = this.p.length / 3; for (let k = 0; k < 3; k++) { this.p.push(...P[k]); this.n.push(...n); this.uv.push(...uv[k]); } this.i.push(b, b + 1, b + 2); }
  geometrie() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i); return g;
  }
}
function pridejKvadr(sit, q, m) {
  const cx = (q.a[0] + q.b[0]) / 2, cy = (q.a[1] + q.b[1]) / 2, c = Math.cos(q.uhel || 0), s = Math.sin(q.uhel || 0);
  const rot = P => q.uhel ? [cx + c * (P[0] - cx) - s * (P[1] - cy), cy + s * (P[0] - cx) + c * (P[1] - cy), P[2]] : P;
  for (const [P, n, [ui, us], [vi, vs]] of plochy(q)) {
    const uv = P.map(X => m.cela || !m.vel
      ? [us > 0 ? (X[ui] - q.a[ui]) / (q.b[ui] - q.a[ui]) : (q.b[ui] - X[ui]) / (q.b[ui] - q.a[ui]), vs > 0 ? (X[vi] - q.a[vi]) / (q.b[vi] - q.a[vi]) : (q.b[vi] - X[vi]) / (q.b[vi] - q.a[vi])]
      : [us * X[ui] / m.vel[0] + q.uv[0], vs * X[vi] / m.vel[1] + q.uv[1]]);
    sit.ctyruhelnik(P.map(rot), q.uhel ? [c * n[0] - s * n[1], s * n[0] + c * n[1], n[2]] : n, uv);
  }
}
// Hranol s trojuhelnikovym prurezem podel osy x (strecha): profil [[y, z] × 3], mat = materialy tri sten, celo = material stitu
function pridejHranol(site, hr, mat) {
  const { od, po, profil: T } = hr, sit = n => site[n] ??= new Sit(), v3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (let k = 0; k < 3; k++) {
    const A = T[k], B = T[(k + 1) % 3], m = mat[hr.mat[k]], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let P = [[od, A[0], A[1]], [po, A[0], A[1]], [po, B[0], B[1]], [od, B[0], B[1]]], uv = [[od / m.vel[0], 0], [po / m.vel[0], 0], [po / m.vel[0], L / m.vel[1]], [od / m.vel[0], L / m.vel[1]]];
    let n = v3([1, 0, 0], [0, B[0] - A[0], B[1] - A[1]]); const d = Math.hypot(...n); n = n.map(x => x / d);
    const C = T[(k + 2) % 3], ven = n[1] * (A[0] - C[0]) + n[2] * (A[1] - C[1]) > 0; // normala ma mirit od tretiho vrcholu
    if (!ven) { n = n.map(x => -x); P = [P[1], P[0], P[3], P[2]]; uv = [uv[1], uv[0], uv[3], uv[2]]; }
    sit(hr.mat[k]).ctyruhelnik(P, n, uv);
  }
  const m = mat[hr.celo], plocha = (T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) - (T[2][0] - T[0][0]) * (T[1][1] - T[0][1]);
  for (const [x, sm] of [[od, -1], [po, 1]]) { // stit: pri pohledu zvenku proti smeru hodin
    const poradi = (plocha > 0) === (sm > 0) ? [0, 1, 2] : [0, 2, 1];
    sit(hr.celo).trojuhelnik(poradi.map(k => [x, T[k][0], T[k][1]]), [sm, 0, 0], poradi.map(k => [-sm * T[k][0] / m.vel[0], T[k][1] / m.vel[1]]));
  }
}

window.priprav = ({ nazev, obt, w, h, f, vyhlazeni = true, bezStropu = false }) => {
  if (S) { S.renderer.dispose(); S.renderer.forceContextLoss(); S.renderer.domElement.remove(); S = null; }
  const sc = scena(nazev, obt), t0 = performance.now();
  const renderer = new THREE.WebGLRenderer({ antialias: vyhlazeni, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.LinearToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  document.body.append(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(sc.pozadi);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), site = {}, siteBezStinu = {};
  for (const q of sc.kvadry) if (!(bezStropu && q.mat === 'strop')) pridejKvadr((q.stin === false ? siteBezStinu : site)[q.mat] ??= new Sit(), q, sc.materialy[q.mat]);
  for (const hr of sc.hranoly) pridejHranol(site, hr, sc.materialy);
  const material = {};
  const mat = n => material[n] ??= (() => {
    const m = sc.materialy[n], t = new THREE.CanvasTexture(nakresli(n, m));
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    return m.sviti ? new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(m.sviti, m.sviti, m.sviti) }) : new THREE.MeshStandardMaterial({ map: t, roughness: m.drsnost ?? 0.8, metalness: m.kov ?? 0 });
  })();
  for (const [skupina, stin] of [[site, true], [siteBezStinu, false]]) for (const n in skupina) {
    const o = new THREE.Mesh(skupina[n].geometrie(), mat(n)); o.castShadow = stin && !sc.materialy[n].sviti; o.receiveShadow = !sc.materialy[n].sviti; o.matrixAutoUpdate = false; scene.add(o);
  }
  for (const l of sc.svetla) {
    let s;
    if (l.typ === 'okoli') { s = new THREE.HemisphereLight(l.nebe, l.zem, l.sila); s.position.set(0, 0, 1); }
    else if (l.typ === 'bod') { s = new THREE.PointLight(l.barva, l.sila, 0, 2); s.position.set(...l.X); }
    else if (l.typ === 'kuzel') {
      s = new THREE.SpotLight(l.barva, l.sila, 0, l.uhel * Math.PI / 180, l.okraj, 2); s.position.set(...l.X); s.target.position.set(...l.cil); scene.add(s.target);
      if (l.stin) { s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.camera.near = 0.3; s.shadow.camera.far = 25; s.shadow.bias = -0.0015; s.shadow.radius = l.mekkost ?? 4; s.shadow.blurSamples = 16; }
    }
    else if (l.typ === 'slunce') {
      s = new THREE.DirectionalLight(l.barva, l.sila); const [a, b] = l.oblast, c = [0, 1, 2].map(i => (a[i] + b[i]) / 2), d = Math.hypot(...l.smer), r = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2;
      s.position.set(...c.map((v, i) => v - l.smer[i] / d * 40)); s.target.position.set(...c); scene.add(s.target);
      if (l.stin) { s.castShadow = true; s.shadow.mapSize.set(4096, 4096); Object.assign(s.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 90 }); s.shadow.bias = -0.0008; s.shadow.radius = 3; s.shadow.blurSamples = 12; }
    }
    scene.add(s);
  }
  const camera = new THREE.PerspectiveCamera(2 * Math.atan(h / 2 / f) * 180 / Math.PI, w / h, 0.04, 400);
  camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
  S = { renderer, scene, camera, w, h, f, gl: renderer.getContext(), px: new Uint8Array(w * h * 4), soucet: new Float32Array(w * h * 3), ven: new Uint8Array(w * h * 3), maly: new Uint8Array(160 * 90 * 4) };
  kamera({ R: [1, 0, 0, 0, 0, -1, 0, 1, 0], t: [0, 0, 0] }); renderer.render(scene, camera); // prvni kresleni: stiny a preklad shaderu
  const gl = S.gl, e = gl.getExtension('WEBGL_debug_renderer_info');
  return { kvadru: sc.kvadry.length, materialu: Object.keys(material).length, ms: Math.round(performance.now() - t0), gl: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?', vyhlazeni: gl.getContextAttributes().antialias };
};

// Poloha kamery v konvenci aplikace (Xk = R·X + t, x vpravo, y dolu, z dopredu) → kamera three.js (x vpravo, y nahoru, diva se proti z)
function kamera({ R, t }) {
  const C = [-(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]), -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]), -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2])], c = S.camera;
  c.matrixWorld.set(R[0], -R[3], -R[6], C[0], R[1], -R[4], -R[7], C[1], R[2], -R[5], -R[8], C[2], 0, 0, 0, 1); c.matrixWorldInverse.copy(c.matrixWorld).invert();
}

// Prumerna svetlost zaberu (linearne, 0–1) v malem rozliseni – podklad pro automatickou expozici
window.jas = pozy => {
  const { renderer, scene, camera, gl, maly, w, h } = S, out = [];
  renderer.setSize(160, 90, false); renderer.toneMappingExposure = 1;
  for (const p of pozy) {
    kamera(p); renderer.render(scene, camera); gl.readPixels(0, 0, 160, 90, gl.RGBA, gl.UNSIGNED_BYTE, maly);
    let s = 0; for (let i = 0; i < maly.length; i += 4) s += 0.2126 * LIN[maly[i]] + 0.7152 * LIN[maly[i + 1]] + 0.0722 * LIN[maly[i + 2]];
    out.push(s / (160 * 90));
  }
  renderer.setSize(w, h, false);
  return out;
};

// Jeden snimek videa: prumer dilcich zaberu behem osvitu (rozmazani pohybem) v linearnim svetle, sum cidla, prevod na 8 bitu.
// Vraci RGB po radcich shora jako base64. sum = { a, b }: rozptyl = a·jas + b (fotonovy sum + sum cteni), seminko = cislo snimku.
window.snimek = ({ pozy, expozice = 1, sum = null, seminko = 0, format = 'rgb' }) => {
  const { renderer, scene, camera, gl, px, soucet, ven, w, h } = S, n = w * h;
  renderer.toneMappingExposure = expozice; soucet.fill(0);
  for (const p of pozy) {
    kamera(p); renderer.render(scene, camera); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = 0, j = 0; i < n * 3; i += 3, j += 4) { soucet[i] += LIN[px[j]]; soucet[i + 1] += LIN[px[j + 1]]; soucet[i + 2] += LIN[px[j + 2]]; }
  }
  const k = 1 / pozy.length, M = GAUSS.length - 1; let g = (Math.imul(seminko + 1, 2654435761) >>> 0) & M;
  for (let y = 0; y < h; y++) { // readPixels vraci radky odspodu
    let i = (h - 1 - y) * w * 3, o = y * w * 3;
    for (let x = 0; x < w * 3; x++, i++, o++) {
      let v = soucet[i] * k;
      if (sum) { v += Math.sqrt(sum.a * v + sum.b) * GAUSS[g]; g = (g + 1) & M; }
      ven[o] = SRGB[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
    }
    if (sum) g = (g + 7919 * (y + 1)) & M;
  }
  if (format === 'png') { // nahled: PNG jako data URL
    const pl = document.createElement('canvas'); pl.width = w; pl.height = h; const c = pl.getContext('2d'), im = c.createImageData(w, h);
    for (let i = 0, j = 0; i < n * 3; i += 3, j += 4) { im.data[j] = ven[i]; im.data[j + 1] = ven[i + 1]; im.data[j + 2] = ven[i + 2]; im.data[j + 3] = 255; }
    c.putImageData(im, 0, 0); return pl.toDataURL('image/png');
  }
  let s = ''; for (let i = 0; i < ven.length; i += 32768) s += String.fromCharCode.apply(null, ven.subarray(i, i + 32768));
  return btoa(s);
};
window.pripraveno = true;
