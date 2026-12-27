#!/usr/bin/env node
// Vyrobí syntetická videa místností se známou geometrií a ke každému pravdu (JSON): ohnisko, polohu kamery
// v každém snímku, rohy místností, otvory a seznam bodů, které stojí za to měřit, i s tím, kdy jsou vidět.
//
//   node test/synteticke/generuj.mjs --three CESTA/node_modules/three --kam SLOZKA [--pripady A-hole-smycka,…] [--nahled 6] [--prehled] [--znovu]
//   --nahled N = jen N obrázků z videa (PNG), --prehled = jen pohledy na scénu shora a z rohů (kontrola zařízení)
//
// Kreslí bezhlavé Chromium (three.js, softwarové WebGL), video skládá ffmpeg (AV1). Videa nepatří do repozitáře.
import { spawn } from 'child_process'; import { once } from 'events'; import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url'; import { createRequire } from 'module';
import { scena, KAMERA, zakryto } from './sceny.mjs';
import { draha, matice } from './drahy.mjs';
import { promitni } from '../../js/sfm.js';

export const FPS = 30; // snimku za sekundu; --fps 10 vyrobi jen kazdy treti (rychla zkouska, pak presnost.mjs --krok 1)
// Zakladni sada: dobre natoceni ve vsech scenach a obtiznostech + spatne natoceni v pokoji A
export const PRIPADY = [
  ...['A', 'B'].flatMap(s => ['textury', 'hole', 'sero'].map(o => `${s}-${o}-smycka`)),
  ...['textury', 'hole', 'sero'].map(o => `C-${o}-pruchod`), ...['textury', 'hole', 'sero'].map(o => `D-${o}-podel`),
  'A-hole-otaceni', 'A-textury-otaceni', 'A-hole-paze', 'A-hole-rychle', 'A-textury-rychle',
];
// sum cidla: rozptyl = a·jas + b v linearnim svetle; za sera je zesileni cidla velke
const SUM = { textury: { a: 2.5e-5, b: 1.5e-6 }, hole: { a: 2.5e-5, b: 1.5e-6 }, sero: { a: 9e-4, b: 6e-5 } };
const CIL_JASU = { textury: 0.4, hole: 0.42, sero: 0.16 };

const tady = path.dirname(fileURLToPath(import.meta.url)), koren = path.resolve(tady, '../..');
const arg = (n, vych) => { const i = process.argv.indexOf('--' + n); return i < 0 ? vych : process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true; };
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];

export const Kpravda = naVysku => { const w = naVysku ? KAMERA.h : KAMERA.w, h = naVysku ? KAMERA.w : KAMERA.h; return { f: KAMERA.f, k1: 0, cx: (w - 1) / 2, cy: (h - 1) / 2, w, h }; };

// Vse, co jde spocitat bez kresleni: scena, polohy kamery ve vsech snimcich a kdy je ktery bod videt
export function pravda(nazev, fps = FPS) {
  const [sn, obt, typ] = nazev.split('-'), sc = scena(sn, obt), dr = draha(typ, sc, { sero: obt === 'sero' }), n = Math.round(dr.delka * fps), K = Kpravda(dr.naVysku);
  const kamery = Array.from({ length: n }, (_, i) => matice(dr.poza(i / fps)));
  const stredy = kamery.map(({ R, t }) => [-(R[0] * t[0] + R[3] * t[1] + R[6] * t[2]), -(R[1] * t[0] + R[4] * t[1] + R[7] * t[2]), -(R[2] * t[0] + R[5] * t[1] + R[8] * t[2])]);
  const body = sc.body.map(b => {
    const videt = []; let od = -1;
    for (let i = 0; i <= n; i++) {
      let v = false;
      if (i < n) { const p = promitni(K, kamery[i], b.X); v = !!p && p[2] > 0.25 && p[0] > 6 && p[1] > 6 && p[0] < K.w - 7 && p[1] < K.h - 7 && !zakryto(sc.kvadry, stredy[i], b.X); }
      if (v && od < 0) od = i; else if (!v && od >= 0) { videt.push([od, i - 1]); od = -1; }
    }
    return { ...b, X: b.X.map(z => +z.toFixed(6)), videt };
  });
  return { sc, dr, n, K, kamery, stredy, body, fps };
}

function soubor(nazev, p) {
  const { sc, dr, n, K, kamery, body, fps } = p, z = x => +x.toFixed(7);
  return {
    nazev, scena: sc.nazev, obtiznost: sc.obtiznost, draha: dr.typ, popis: `${sc.popis}; ${dr.popis}`, video: nazev + '.mp4', fps, snimku: n, expozice: dr.expozice,
    souradnice: 'Svět: metry, osa Z nahoru. Kamera: x doprava, y dolů, z dopředu, Xk = R·X + t (R po řádcích). Obraz: střed levého horního pixelu je (0, 0). Poloha platí pro střed osvitu snímku.',
    K, kamery: kamery.map(k => [...k.R.map(z), ...k.t.map(z)]),
    mistnosti: sc.mistnosti.map(m => ({ ...m, rohyPodlahy: m.body.map(b => [b[0], b[1], 0]), rohyStropu: m.body.map(b => [b[0], b[1], m.vyska]) })),
    ...(sc.fasada ? { fasada: sc.fasada } : {}), body,
  };
}

async function hlavni() {
  const kam = path.resolve(arg('kam', process.env.ZAMERENI_SYNT || path.join(os.tmpdir(), 'zamereni-synt'))), port = +arg('port', 8151), nahled = +arg('nahled', 0), znovu = !!arg('znovu', false), prehled = !!arg('prehled', false), fps = +arg('fps', FPS);
  if (kam.startsWith(koren + path.sep)) throw new Error('Videa nepatří do repozitáře – zvolte složku mimo něj (--kam).');
  let three = arg('three', process.env.ZAMERENI_THREE);
  if (!three) try { three = path.dirname(createRequire(path.join(process.cwd(), 'x.js')).resolve('three/package.json')); } catch { /* neni po ruce */ }
  if (!three || !fs.existsSync(path.join(three, 'build/three.module.js'))) throw new Error('Nenašlo se plné three.js. Nainstalujte ho mimo repozitář (npm i three) a předejte cestu: --three …/node_modules/three');
  const pripady = arg('pripady') ? String(arg('pripady')).split(',') : PRIPADY;
  fs.mkdirSync(path.join(kam, 'nahledy'), { recursive: true });
  const srv = spawn(process.execPath, [path.join(koren, 'test/server.mjs'), String(port), koren], { stdio: ['ignore', 'pipe', 'inherit'] });
  let prohlizec;
  const uklid = () => { try { srv.kill(); } catch { /* uz nebezi */ } return prohlizec?.close().catch(() => {}); };
  process.on('SIGTERM', () => uklid()?.then(() => process.exit(1))); process.on('SIGINT', () => uklid()?.then(() => process.exit(1)));
  try {
    await new Promise((ok, zle) => { srv.stdout.on('data', d => String(d).includes('bezi') && ok()); srv.on('exit', k => zle(new Error('Server se nespustil (kód ' + k + ') – není port ' + port + ' obsazený?'))); });
    const { chromium } = createRequire(import.meta.url)('playwright');
    prohlizec = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await prohlizec.newPage({ viewport: { width: 1000, height: 600 } }), chyby = [];
    page.on('pageerror', e => chyby.push(String(e))); page.on('console', m => { if (m.type() === 'error') chyby.push(m.text()); });
    await page.route('**/__three/*', r => r.fulfill({ path: path.join(three, 'build', path.basename(new URL(r.request().url()).pathname)), contentType: 'text/javascript' }));
    await page.goto(`http://127.0.0.1:${port}/test/synteticke/kresli.html`); await page.waitForFunction('window.pripraveno === true');
    for (const nazev of pripady) {
      const cil = path.join(kam, nazev + '.mp4'), cilJ = path.join(kam, nazev + '.json');
      if (prehled) { // pohled shora bez stropu a dva sirokouhle pohledy z protilehlych rohu
        const sc = scena(...nazev.split('-')), xs = sc.kvadry.filter(q => q.mat === 'lista' || q.mat === 'sokl').flatMap(q => [q.a, q.b]), stred = [0, 1].map(i => (Math.min(...xs.map(x => x[i])) + Math.max(...xs.map(x => x[i]))) / 2), roz = Math.max(...[0, 1].map(i => Math.max(...xs.map(x => x[i])) - Math.min(...xs.map(x => x[i]))));
        const H = sc.mistnosti[0]?.vyska ?? 3, a = [Math.min(...xs.map(x => x[0])) + 0.25, Math.min(...xs.map(x => x[1])) + 0.25], b = [Math.max(...xs.map(x => x[0])) - 0.25, Math.max(...xs.map(x => x[1])) - 0.25];
        const pohledy = [['shora', { C: [...stred, 1.1 * roz + 2], smer: Math.PI / 2, sklon: -Math.PI / 2 + 1e-4, naklon: 0 }, true, 500], ['rohJZ', { C: [...a, H - 0.2], smer: Math.atan2(b[1] - a[1], b[0] - a[0]), sklon: -0.45, naklon: 0 }, false, 330], ['rohSV', { C: [...b, H - 0.2], smer: Math.atan2(a[1] - b[1], a[0] - b[0]), sklon: -0.45, naklon: 0 }, false, 330]];
        for (const [jm, poza, bezStropu, f] of pohledy) {
          await page.evaluate(q => window.priprav(q), { nazev: sc.nazev, obt: sc.obtiznost, w: 960, h: 720, f, bezStropu });
          const url = await page.evaluate(q => window.snimek(q), { pozy: [matice(poza)], expozice: 1.1, format: 'png' }); fs.writeFileSync(path.join(kam, 'nahledy', `${sc.nazev}-${sc.obtiznost}-${jm}.png`), Buffer.from(url.split(',')[1], 'base64'));
        }
        if (chyby.length) throw new Error('Chyba při kreslení: ' + chyby.join(' | '));
        console.log(nazev, 'přehled hotov'); continue;
      }
      if (!nahled && !znovu && fs.existsSync(cil) && fs.existsSync(cilJ)) { console.log(nazev, 'už je hotové'); continue; }
      const T0 = Date.now(), p = pravda(nazev, fps), { sc, dr, n, K } = p, obt = sc.obtiznost;
      const info = await page.evaluate(a => window.priprav(a), { nazev: sc.nazev, obt, w: K.w, h: K.h, f: K.f });
      if (chyby.length) throw new Error('Chyba při kreslení: ' + chyby.join(' | '));
      // automaticka expozice: svetlost kazdeho tretiho snimku → zakladni expozice podle medianu + pomale dorovnavani
      const po = Math.max(1, Math.round(fps / 10)), kroky = []; for (let i = 0; i < n; i += po) kroky.push(i);
      const jasy = await page.evaluate(q => window.jas(q), kroky.map(i => p.kamery[i])), med = median(jasy), E0 = CIL_JASU[obt] / med;
      let vyhl = jasy[0]; const zisk = new Float64Array(n);
      for (let i = 0; i < n; i++) { const j = Math.min(jasy.length - 1, i / po), a = Math.floor(j), b = Math.min(jasy.length - 1, a + 1), v = jasy[a] + (jasy[b] - jasy[a]) * (j - a); vyhl += (v - vyhl) * (1 - Math.exp(-1 / (0.5 * fps))); zisk[i] = E0 * Math.max(0.72, Math.min(1.35, (med / vyhl) ** 0.6)); }
      // dilci zabery behem osvitu: tolik, aby rozmazani bylo hladke (zhruba jeden na 1,3 px pohybu)
      const dilci = i => {
        const a = matice(dr.poza(i / fps - dr.expozice / 2)), b = matice(dr.poza(i / fps + dr.expozice / 2)); let tr = 0; for (let q = 0; q < 9; q++) tr += a.R[q] * b.R[q];
        const m = Math.max(1, Math.min(8, 1 + Math.round(Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * K.f / 1.3)));
        return m === 1 ? [p.kamery[i]] : Array.from({ length: m }, (_, q) => matice(dr.poza(i / fps + (q / (m - 1) - 0.5) * dr.expozice)));
      };
      if (nahled) {
        for (let q = 0; q < nahled; q++) { const i = Math.round((q + 0.5) * n / nahled), url = await page.evaluate(a => window.snimek(a), { pozy: dilci(i), expozice: zisk[i], sum: SUM[obt], seminko: i, format: 'png' }); fs.writeFileSync(path.join(kam, 'nahledy', `${nazev}-${String(i).padStart(4, '0')}.png`), Buffer.from(url.split(',')[1], 'base64')); }
        console.log(nazev, 'náhledy', nahled, JSON.stringify(info), 'expozice', E0.toFixed(2), 'ms', Date.now() - T0); continue;
      }
      const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${K.w}x${K.h}`, '-r', String(fps), '-i', '-',
        '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libsvtav1', '-crf', '30', '-preset', '8', '-g', String(fps),
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', cil + '.cast.mp4'], { stdio: ['pipe', 'inherit', 'inherit'] });
      const konecFf = once(ff, 'exit'); let zaberu = 0;
      for (let i = 0; i < n; i++) {
        const pozy = dilci(i); zaberu += pozy.length;
        const b64 = await page.evaluate(a => window.snimek(a), { pozy, expozice: zisk[i], sum: SUM[obt], seminko: i });
        if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await once(ff.stdin, 'drain');
        if (i % 150 === 149) { const s = (Date.now() - T0) / 1000; fs.writeFileSync(path.join(kam, 'prubeh.txt'), `${nazev} ${i + 1}/${n} ${s.toFixed(0)} s\n`); console.log(nazev, `${i + 1}/${n}`, s.toFixed(0) + ' s', (zaberu / (i + 1)).toFixed(1) + ' záběru na snímek'); }
      }
      ff.stdin.end(); const [kod] = await konecFf;
      if (kod !== 0) throw new Error('ffmpeg skončil s chybou ' + kod);
      if (chyby.length) throw new Error('Chyba při kreslení: ' + chyby.join(' | '));
      fs.writeFileSync(cilJ, JSON.stringify(soubor(nazev, p))); fs.renameSync(cil + '.cast.mp4', cil);
      console.log(nazev, 'hotovo:', n, 'snímků,', (fs.statSync(cil).size / 1e6).toFixed(1), 'MB,', ((Date.now() - T0) / 1000).toFixed(0), 's, expozice', E0.toFixed(2));
    }
  } finally { await uklid(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) hlavni().catch(e => { console.error(e.message || e); process.exit(1); });
