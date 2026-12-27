// Kreslené povrchy pro syntetické scény (jen v prohlížeči, plátno 2D). Každá kresba je daná semínkem – stejná při každém běhu.
import { nahoda } from '../../js/matika.js';

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const css = (c, k = 1, a = 1) => `rgba(${c.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')},${a})`;
const mezi = (rnd, a, b) => a + (b - a) * rnd();

// hladky nahodny sum z mrizky (navazuje pres okraje), hodnoty −1..1
function pole(W, H, bunka, rnd) {
  const gw = Math.max(2, Math.round(W / bunka)), gh = Math.max(2, Math.round(H / bunka)), G = new Float32Array(gw * gh), o = new Float32Array(W * H);
  for (let i = 0; i < G.length; i++) G[i] = rnd() * 2 - 1;
  for (let y = 0; y < H; y++) {
    const fy = y / H * gh, y0 = Math.floor(fy), ty = fy - y0, y1 = (y0 + 1) % gh, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < W; x++) {
      const fx = x / W * gw, x0 = Math.floor(fx), tx = fx - x0, x1 = (x0 + 1) % gw, sx = tx * tx * (3 - 2 * tx);
      o[y * W + x] = (G[y0 * gw + x0] * (1 - sx) + G[y0 * gw + x1] * sx) * (1 - sy) + (G[y1 * gw + x0] * (1 - sx) + G[y1 * gw + x1] * sx) * sy;
    }
  }
  return o;
}
// prida do platna sedy sum: vrstvy [[velikost bunky v px (1 = zrno po pixelech), sila ve stupnich sedi]]; barevne = podil nezavisleho sumu v kanalech
function sumDo(ctx, W, H, rnd, vrstvy, barevne = 0) {
  const im = ctx.getImageData(0, 0, W, H), d = im.data, n = W * H, f = new Float32Array(n);
  for (const [b, a] of vrstvy) {
    if (b <= 1) for (let i = 0; i < n; i++) f[i] += a * 2 * (rnd() + rnd() + rnd() - 1.5);
    else { const p = pole(W, H, b, rnd); for (let i = 0; i < n; i++) f[i] += a * 2 * p[i]; }
  }
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const v = f[i];
    if (barevne) { d[j] += v * (1 + barevne * (rnd() - 0.5)); d[j + 1] += v * (1 + barevne * (rnd() - 0.5)); d[j + 2] += v * (1 + barevne * (rnd() - 0.5)); }
    else { d[j] += v; d[j + 1] += v; d[j + 2] += v; }
  }
  ctx.putImageData(im, 0, 0);
}
const vypln = (ctx, W, H, c) => { ctx.fillStyle = css(c); ctx.fillRect(0, 0, W, H); };
function leta(ctx, x, y, w, h, rnd, sila = 1, svisle = false) { // kresba dreva: tenke vlnite cary podel vlaken
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const n = Math.round((svisle ? w : h) / 2.2);
  for (let i = 0; i < n; i++) {
    const p = (svisle ? x : y) + rnd() * (svisle ? w : h), a = mezi(rnd, 0.03, 0.14) * sila, vl = mezi(rnd, 0.5, 3), f = mezi(rnd, 0.004, 0.02), ph = rnd() * 6.28;
    ctx.strokeStyle = rnd() < 0.7 ? `rgba(60,35,10,${a})` : `rgba(255,240,215,${a})`; ctx.lineWidth = mezi(rnd, 0.6, 2.2); ctx.beginPath();
    const L = svisle ? h : w, o = svisle ? y : x;
    for (let s = 0; s <= L; s += 12) { const q = p + vl * Math.sin(f * s + ph); if (svisle) ctx.lineTo(q, o + s); else ctx.lineTo(o + s, q); }
    ctx.stroke();
  }
  ctx.restore();
}
function skvrny(ctx, W, H, rnd, n, sila = 1) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, y = rnd() * H, r = mezi(rnd, 0.02, 0.12) * W, g = ctx.createRadialGradient(x, y, 0, x, y, r), t = rnd() < 0.6;
    g.addColorStop(0, t ? `rgba(70,55,35,${0.16 * sila})` : `rgba(255,255,255,${0.2 * sila})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.save(); ctx.translate(x, y); ctx.scale(1, mezi(rnd, 0.4, 1.6)); ctx.translate(-x, -y); ctx.fillRect(x - r, y - r * 2, 2 * r, 4 * r); ctx.restore();
  }
}

const MALUJ = {
  hladka(ctx, W, H, m) { vypln(ctx, W, H, rgb(m.barva)); },
  omitka(ctx, W, H, m, rnd) {
    const ppm = W / m.vel[0], s = m.sila ?? 2; vypln(ctx, W, H, rgb(m.barva));
    if (m.skvrny) { skvrny(ctx, W, H, rnd, 26); for (let i = 0; i < 9; i++) { ctx.strokeStyle = `rgba(60,50,40,${mezi(rnd, 0.12, 0.3)})`; ctx.lineWidth = mezi(rnd, 0.8, 1.8); ctx.beginPath(); let x = rnd() * W, y = rnd() * H; ctx.moveTo(x, y); for (let k = 0; k < 14; k++) { x += mezi(rnd, -14, 14); y += mezi(rnd, 4, 22); ctx.lineTo(x, y); } ctx.stroke(); } }
    sumDo(ctx, W, H, rnd, [[ppm * 0.5, s * 0.9], [ppm * 0.07, s * 0.5], [3, s * 0.45], [1, s * 0.6]]);
  },
  tapeta(ctx, W, H, m, rnd) { // pruhy a drobny vzor, kazdy ornament trochu jiny
    const ppm = W / m.vel[0], c = rgb(m.barva); vypln(ctx, W, H, c);
    for (let x = 0; x < W; x += 0.24 * ppm) { ctx.fillStyle = css(c, 0.93); ctx.fillRect(x, 0, 0.12 * ppm, H); }
    const r = 0.24 * ppm;
    for (let j = 0; j * r * 0.5 < H; j++) for (let i = 0; i * r < W; i++) {
      const x = (i + (j % 2) * 0.5) * r + mezi(rnd, -0.03, 0.03) * r + 0.06 * ppm, y = j * r * 0.5 + mezi(rnd, -0.03, 0.03) * r, v = mezi(rnd, 0.016, 0.026) * ppm, k = mezi(rnd, 0.55, 0.8);
      ctx.fillStyle = css([c[0] * k, c[1] * k * 0.92, c[2] * k * 0.8]); ctx.beginPath(); ctx.moveTo(x, y - v * 1.5); ctx.lineTo(x + v, y); ctx.lineTo(x, y + v * 1.5); ctx.lineTo(x - v, y); ctx.fill();
      ctx.fillStyle = css(c, 1.08); ctx.beginPath(); ctx.arc(x + mezi(rnd, -1, 1), y, v * 0.35, 0, 6.3); ctx.fill();
    }
    skvrny(ctx, W, H, rnd, 14, 0.6); sumDo(ctx, W, H, rnd, [[ppm * 0.4, 3], [3, 1.5], [1, 2]]);
  },
  drevo(ctx, W, H, m, rnd) { // podlaha z prken (lamel): rady podel x, nahodne delky, sparky, suky
    const ppm = W / m.vel[0], c = rgb(m.barva), sir = (m.prkno || 0.14) * ppm, rad = Math.round(H / sir), h = H / rad;
    for (let r = 0; r < rad; r++) {
      let x = -rnd() * 1.4 * ppm;
      while (x < W) {
        const d = mezi(rnd, 0.9, 1.7) * ppm, k = mezi(rnd, 0.86, 1.1), t = mezi(rnd, -8, 8);
        ctx.fillStyle = css([c[0] * k + t, c[1] * k, c[2] * k - t]); ctx.fillRect(x, r * h, d, h); leta(ctx, x, r * h, d, h, rnd, 1);
        if (rnd() < 0.3) { const sx = x + rnd() * d, sy = r * h + mezi(rnd, 0.25, 0.75) * h, q = mezi(rnd, 0.008, 0.02) * ppm, g = ctx.createRadialGradient(sx, sy, 0, sx, sy, q * 2); g.addColorStop(0, 'rgba(45,25,8,0.75)'); g.addColorStop(0.5, 'rgba(70,40,15,0.35)'); g.addColorStop(1, 'rgba(70,40,15,0)'); ctx.fillStyle = g; ctx.fillRect(sx - q * 3, sy - q * 2, q * 6, q * 4); }
        ctx.fillStyle = 'rgba(35,20,8,0.55)'; ctx.fillRect(x + d - 1.2, r * h, 1.6, h); x += d;
      }
      ctx.fillStyle = 'rgba(35,20,8,0.5)'; ctx.fillRect(0, r * h - 0.8, W, 1.6);
    }
    sumDo(ctx, W, H, rnd, [[ppm * 0.9, 4], [1, 2]]);
  },
  lamino(ctx, W, H, m, rnd) { const z = m.zila ?? 1; vypln(ctx, W, H, rgb(m.barva)); leta(ctx, 0, 0, W, H, rnd, z, !!m.otoc); sumDo(ctx, W, H, rnd, [[W * 0.3, 3 * z], [1, 1.2 * z + 0.4]]); },
  dlazba(ctx, W, H, m, rnd) { // dlazdice se sparou; kostky = zamkova dlazba na vazbu
    const ppm = W / m.vel[0], c = rgb(m.barva), a = m.dlazdice * ppm, b = m.kostky ? a / 2 : a, sp = Math.max(1.5, 0.004 * ppm);
    vypln(ctx, W, H, rgb(m.kostky ? '#6f6b63' : '#8e8a82'));
    for (let j = 0; j * b < H; j++) for (let i = -1; i * a < W; i++) {
      const x = i * a + (m.kostky && j % 2 ? a / 2 : 0), y = j * b, k = mezi(rnd, 0.9, 1.07), t = mezi(rnd, -5, 5);
      ctx.fillStyle = css([c[0] * k + t, c[1] * k, c[2] * k - t]); ctx.fillRect(x + sp / 2, y + sp / 2, a - sp, b - sp);
      for (let q = 0; q < (m.kostky ? 3 : 14); q++) { ctx.fillStyle = `rgba(${rnd() < 0.5 ? '40,35,30' : '255,255,255'},${mezi(rnd, 0.05, 0.22)})`; ctx.beginPath(); ctx.arc(x + rnd() * a, y + rnd() * b, mezi(rnd, 0.6, 2.6), 0, 6.3); ctx.fill(); }
    }
    sumDo(ctx, W, H, rnd, [[ppm * 0.6, 3], [4, 1.5], [1, 2]]);
  },
  latka(ctx, W, H, m, rnd) {
    const c = rgb(m.barva); vypln(ctx, W, H, c);
    if (m.vzor) { for (let y = 0; y < H; y += H / 8) { ctx.fillStyle = css(c, 1.35); ctx.fillRect(0, y, W, H / 40); ctx.fillStyle = css(c, 0.7); ctx.fillRect(0, y + H / 16, W, H / 22); } for (let x = 0; x < W; x += W / 6) { ctx.fillStyle = css(c, 0.8, 0.6); ctx.fillRect(x, 0, W / 34, H); } }
    const im = ctx.getImageData(0, 0, W, H), d = im.data; for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j += 4) { const v = ((x >> 1) + (y >> 1)) % 2 ? 3 : -3; d[j] += v; d[j + 1] += v; d[j + 2] += v; } ctx.putImageData(im, 0, 0);
    sumDo(ctx, W, H, rnd, [[W * 0.22, 7], [W * 0.05, 3], [1, 2.5]]);
  },
  koberec(ctx, W, H, m, rnd) {
    const c = rgb(m.barva); vypln(ctx, W, H, c);
    ctx.strokeStyle = css(c, m.vzor ? 0.45 : 0.82); ctx.lineWidth = W * 0.03; ctx.strokeRect(W * 0.05, H * 0.05, W * 0.9, H * 0.9);
    ctx.strokeStyle = css(c, m.vzor ? 1.5 : 1.1); ctx.lineWidth = W * 0.012; ctx.strokeRect(W * 0.09, H * 0.09, W * 0.82, H * 0.82);
    if (m.vzor) for (let i = 0; i < 46; i++) { // nepravidelne kosoctverce a pruhy
      const x = mezi(rnd, 0.14, 0.86) * W, y = mezi(rnd, 0.14, 0.86) * H, r = mezi(rnd, 0.02, 0.07) * W, k = rnd();
      ctx.fillStyle = k < 0.33 ? css([225, 200, 150]) : k < 0.66 ? css([40, 50, 90]) : css(c, 0.5);
      ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.7, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.7, y); ctx.fill();
    }
    sumDo(ctx, W, H, rnd, [[W * 0.15, 5], [2, 3], [1, 3]]);
  },
  knihy(ctx, W, H, m, rnd) { // hrbety knih v policich
    vypln(ctx, W, H, [38, 28, 20]); const rad = m.rad || (H > W ? 5 : 2), h = H / rad;
    for (let r = 0; r < rad; r++) {
      let x = 2;
      while (x < W - 4) {
        const w = mezi(rnd, 0.012, 0.04) * W * (H > W ? 2 : 1), v = mezi(rnd, 0.62, 0.92) * h, o = mezi(rnd, 0, 360), s = mezi(rnd, 20, 75), l = mezi(rnd, 25, 75);
        if (rnd() < 0.06) { x += w * 1.5; continue; }
        ctx.fillStyle = `hsl(${o},${s}%,${l}%)`; ctx.fillRect(x, (r + 1) * h - v - h * 0.04, w - 1, v);
        ctx.fillStyle = `hsl(${o},${s}%,${l > 50 ? l - 30 : l + 35}%)`; ctx.fillRect(x + w * 0.2, (r + 1) * h - v * mezi(rnd, 0.5, 0.85), w * 0.55, v * mezi(rnd, 0.06, 0.2)); x += w;
      }
      ctx.fillStyle = css([150, 110, 70]); ctx.fillRect(0, (r + 1) * h - h * 0.04, W, h * 0.04);
    }
    sumDo(ctx, W, H, rnd, [[1, 2]]);
  },
  obraz(ctx, W, H, m, rnd) { // plakat / obraz v ramu, obrazovka, cislo popisne
    if (m.cislo) { vypln(ctx, W, H, [245, 245, 240]); ctx.strokeStyle = '#223'; ctx.lineWidth = W * 0.04; ctx.strokeRect(W * 0.03, H * 0.03, W * 0.94, H * 0.94); ctx.fillStyle = '#1a2440'; ctx.font = `bold ${H * 0.7}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('127', W / 2, H * 0.54); return; }
    const tm = m.tmava; vypln(ctx, W, H, tm ? [18, 18, 20] : rnd() < 0.5 ? [40, 32, 26] : [150, 115, 75]);
    const o = tm ? 0.03 : 0.045; ctx.fillStyle = tm ? '#0d1b2a' : '#f3f0e8'; ctx.fillRect(W * o, H * o, W * (1 - 2 * o), H * (1 - 2 * o));
    const x0 = W * (tm ? o : 0.11), y0 = H * (tm ? o : 0.11), w = W - 2 * x0, h = H - 2 * y0, g = ctx.createLinearGradient(0, y0, 0, y0 + h), ton = mezi(rnd, 0, 360);
    g.addColorStop(0, `hsl(${ton},${tm ? 35 : 55}%,${tm ? 22 : 72}%)`); g.addColorStop(1, `hsl(${(ton + 70) % 360},${tm ? 40 : 50}%,${tm ? 12 : 45}%)`); ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h);
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    for (let i = 0; i < 22; i++) {
      const x = x0 + rnd() * w, y = y0 + rnd() * h, r = mezi(rnd, 0.03, 0.2) * w, k = rnd();
      ctx.fillStyle = `hsl(${mezi(rnd, 0, 360)},${mezi(rnd, 40, 90)}%,${mezi(rnd, tm ? 35 : 20, tm ? 85 : 80)}%)`;
      if (k < 0.4) ctx.fillRect(x, y, r * mezi(rnd, 0.5, 2), r * mezi(rnd, 0.3, 1.2)); else if (k < 0.7) { ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, 6.3); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(x, y - r * 0.6); ctx.lineTo(x + r * 0.6, y + r * 0.5); ctx.lineTo(x - r * 0.6, y + r * 0.5); ctx.fill(); }
    }
    for (let i = 0; i < 9; i++) { ctx.strokeStyle = tm ? 'rgba(255,255,255,0.8)' : 'rgba(20,20,30,0.8)'; ctx.lineWidth = mezi(rnd, 1, 4); ctx.beginPath(); ctx.moveTo(x0 + rnd() * w, y0 + rnd() * h); ctx.lineTo(x0 + rnd() * w, y0 + rnd() * h); ctx.stroke(); }
    ctx.restore(); sumDo(ctx, W, H, rnd, [[1, 1.5]]);
  },
  dvere(ctx, W, H, m, rnd) { // kridlo se dvema kazetami; sklenene = vchodove s prosklenim
    const c = rgb(m.barva), sv = (c[0] + c[1] + c[2]) / 3 > 200; vypln(ctx, W, H, c); leta(ctx, 0, 0, W, H, rnd, sv ? 0.15 : 0.8, true);
    for (const [a, b] of [[0.07, 0.5], [0.57, 0.93]]) {
      const x = W * 0.14, y = H * a, w = W * 0.72, h = H * (b - a);
      if (m.sklenene && a < 0.5) { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#5d7286'); g.addColorStop(1, '#27323d'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.strokeStyle = css(c, 0.8); ctx.lineWidth = W * 0.02; ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke(); }
      ctx.lineWidth = Math.max(2, W * 0.008); ctx.strokeStyle = css(c, sv ? 0.8 : 0.62); ctx.strokeRect(x, y, w, h); ctx.strokeStyle = css(c, sv ? 0.93 : 1.25); ctx.strokeRect(x + W * 0.02, y + W * 0.02, w - W * 0.04, h - W * 0.04);
    }
    sumDo(ctx, W, H, rnd, [[W * 0.4, 2.5], [1, 1]]);
  },
  zasuvka(ctx, W, H, m) {
    vypln(ctx, W, H, rgb(m.barva)); ctx.strokeStyle = '#c8c6c0'; ctx.lineWidth = W * 0.03; ctx.strokeRect(W * 0.03, H * 0.03, W * 0.94, H * 0.94);
    ctx.fillStyle = '#e4e2dc'; ctx.beginPath(); ctx.arc(W / 2, H / 2, W * 0.3, 0, 6.3); ctx.fill(); ctx.strokeStyle = '#b9b7b0'; ctx.lineWidth = W * 0.02; ctx.stroke();
    ctx.fillStyle = '#2a2a2a'; for (const x of [0.4, 0.6]) { ctx.beginPath(); ctx.arc(W * x, H / 2, W * 0.035, 0, 6.3); ctx.fill(); }
  },
  vypinac(ctx, W, H, m) {
    vypln(ctx, W, H, rgb(m.barva)); ctx.strokeStyle = '#c8c6c0'; ctx.lineWidth = W * 0.03; ctx.strokeRect(W * 0.03, H * 0.03, W * 0.94, H * 0.94);
    ctx.strokeStyle = '#aeaca6'; ctx.lineWidth = W * 0.025; ctx.strokeRect(W * 0.2, H * 0.2, W * 0.6, H * 0.6); ctx.beginPath(); ctx.moveTo(W * 0.2, H * 0.55); ctx.lineTo(W * 0.8, H * 0.55); ctx.stroke();
  },
  topeni(ctx, W, H, m, rnd) { // zebra po 50 mm
    const c = rgb(m.barva), ppm = W / m.vel[0], k = 0.05 * ppm; vypln(ctx, W, H, c);
    for (let x = 0; x < W; x += k) { const g = ctx.createLinearGradient(x, 0, x + k, 0); g.addColorStop(0, css(c, 0.72)); g.addColorStop(0.25, css(c, 1)); g.addColorStop(0.8, css(c, 0.95)); g.addColorStop(1, css(c, 0.72)); ctx.fillStyle = g; ctx.fillRect(x, 0, k, H); }
    sumDo(ctx, W, H, rnd, [[1, 1]]);
  },
  venku(ctx, W, H, m, rnd) { // vyhled z okna / obloha za domem: nebe s mraky, obzor, domy a stromy v dalce, louka
    const ob = m.obzor ?? 0.6, k = m.meritko ?? 1, g = ctx.createLinearGradient(0, 0, 0, H * ob); g.addColorStop(0, '#6f9fd8'); g.addColorStop(0.75, '#cfe1f3'); g.addColorStop(1, '#e8eef2'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) { const x = rnd() * W, y = mezi(rnd, 0.05, 0.9) * H * ob, r = mezi(rnd, 0.02, 0.07) * W, q = ctx.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,0.8)'); q.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = q; ctx.save(); ctx.translate(x, y); ctx.scale(1.8, 0.5); ctx.translate(-x, -y); ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.restore(); }
    ctx.fillStyle = '#7d927f'; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += W / 80) ctx.lineTo(x, H * (ob - 0.012 * k + 0.02 * k * Math.sin(x * 0.006 + 1) + 0.008 * k * rnd())); ctx.lineTo(W, H); ctx.fill();
    if (!m.jenNebe) for (let i = 0; i < 22; i++) { // domy v dalce
      const x = rnd() * W, w = mezi(rnd, 0.04, 0.09) * W * k, h = mezi(rnd, 0.05, 0.1) * H * k, y = H * ob + rnd() * H * 0.03 * k;
      ctx.fillStyle = `hsl(${mezi(rnd, 20, 50)},${mezi(rnd, 15, 40)}%,${mezi(rnd, 62, 85)}%)`; ctx.fillRect(x, y - h, w, h + H * 0.1);
      ctx.fillStyle = `hsl(${mezi(rnd, 0, 25)},45%,${mezi(rnd, 28, 42)}%)`; ctx.beginPath(); ctx.moveTo(x - w * 0.08, y - h); ctx.lineTo(x + w / 2, y - h * 1.7); ctx.lineTo(x + w * 1.08, y - h); ctx.fill();
      ctx.fillStyle = '#2f3b47'; for (let q = 0; q < 3; q++) ctx.fillRect(x + w * (0.12 + 0.3 * q), y - h * 0.7, w * 0.16, h * 0.35);
    }
    for (let i = 0; i < (m.jenNebe ? 120 : 70); i++) { const x = rnd() * W, y = H * ob + (m.jenNebe ? -0.005 : 0.02 * k) * H + rnd() * H * 0.04 * k, r = mezi(rnd, 0.012, 0.035) * W * k; ctx.fillStyle = `hsl(${mezi(rnd, 90, 135)},${mezi(rnd, 25, 45)}%,${mezi(rnd, 20, 36)}%)`; ctx.beginPath(); ctx.ellipse(x, y, r, r * mezi(rnd, 0.9, 1.5), 0, 0, 6.3); ctx.fill(); }
    ctx.fillStyle = '#5d7a45'; ctx.fillRect(0, H * (ob + 0.07 * k), W, H); sumDo(ctx, W, H, rnd, [[W * 0.05, 4], [1, 2]]);
  },
  sklo(ctx, W, H, m, rnd) { // okno zvenku: tmave sklo, odlesk oblohy, zaclona
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H); g.addColorStop(0, '#6f8597'); g.addColorStop(0.45, '#33424f'); g.addColorStop(1, '#1e2730'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(235,235,225,0.5)'; for (const [a, b] of [[0, 0.16], [0.86, 1]]) for (let x = a * W; x < b * W; x += W * 0.03) ctx.fillRect(x, 0, W * 0.018, H);
    for (let i = 0; i < 5; i++) { ctx.fillStyle = `rgba(255,255,255,${mezi(rnd, 0.05, 0.16)})`; ctx.beginPath(); const x = rnd() * W; ctx.moveTo(x, 0); ctx.lineTo(x + W * mezi(rnd, 0.05, 0.2), 0); ctx.lineTo(x - W * 0.3, H); ctx.lineTo(x - W * 0.45, H); ctx.fill(); }
  },
  cihly(ctx, W, H, m, rnd) {
    const ppm = W / m.vel[0], c = rgb(m.barva), a = 0.26 * ppm, b = 0.085 * ppm, sp = 0.012 * ppm; vypln(ctx, W, H, [196, 190, 178]);
    for (let j = 0; j * b < H; j++) for (let i = -1; i * a < W; i++) { const k = mezi(rnd, 0.78, 1.15), t = mezi(rnd, -10, 10); ctx.fillStyle = css([c[0] * k + t, c[1] * k, c[2] * k - t * 0.5]); ctx.fillRect(i * a + (j % 2 ? a / 2 : 0) + sp / 2, j * b + sp / 2, a - sp, b - sp); }
    skvrny(ctx, W, H, rnd, 10, 0.5); sumDo(ctx, W, H, rnd, [[ppm * 0.5, 4], [2, 3], [1, 3]]);
  },
  tasky(ctx, W, H, m, rnd) {
    const ppm = W / m.vel[0], c = rgb(m.barva), a = 0.22 * ppm, b = 0.33 * ppm; vypln(ctx, W, H, c);
    for (let j = 0; j * b < H; j++) {
      const g = ctx.createLinearGradient(0, j * b, 0, (j + 1) * b); g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,255,255,0.08)');
      for (let i = -1; i * a < W; i++) { const x = i * a + (j % 2 ? a / 2 : 0), k = mezi(rnd, 0.82, 1.12); ctx.fillStyle = css(c, k); ctx.fillRect(x, j * b, a - 1.5, b); ctx.fillStyle = 'rgba(30,10,5,0.5)'; ctx.fillRect(x + a - 1.5, j * b, 1.5, b); }
      ctx.fillStyle = g; ctx.fillRect(0, j * b, W, b);
    }
    sumDo(ctx, W, H, rnd, [[ppm, 5], [1, 3]]);
  },
  trava(ctx, W, H, m, rnd) {
    const c = rgb(m.barva); vypln(ctx, W, H, c);
    for (let i = 0; i < 60; i++) { const x = rnd() * W, y = rnd() * H, r = mezi(rnd, 0.03, 0.12) * W, g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rnd() < 0.5 ? 'rgba(150,160,70,0.3)' : 'rgba(30,60,20,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let i = 0; i < 26000; i++) { const x = rnd() * W, y = rnd() * H, l = mezi(rnd, 3, 9); ctx.strokeStyle = `hsla(${mezi(rnd, 70, 120)},${mezi(rnd, 30, 60)}%,${mezi(rnd, 18, 55)}%,0.6)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + mezi(rnd, -3, 3), y - l); ctx.stroke(); }
    sumDo(ctx, W, H, rnd, [[W * 0.2, 6], [1, 5]], 0.6);
  },
  listi(ctx, W, H, m, rnd) {
    vypln(ctx, W, H, rgb(m.barva).map(v => v * 0.55));
    for (let i = 0; i < 900; i++) { const x = rnd() * W, y = rnd() * H, r = mezi(rnd, 0.02, 0.05) * W; ctx.fillStyle = `hsl(${mezi(rnd, 85, 135)},${mezi(rnd, 30, 60)}%,${mezi(rnd, 16, 48)}%)`; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.45, rnd() * 3.14, 0, 6.3); ctx.fill(); }
    sumDo(ctx, W, H, rnd, [[1, 3]]);
  },
};

// Vrati platno s kresbou materialu (seminko z nazvu, pripadne m.seed)
export function nakresli(nazev, m) {
  const [W, H] = m.px, pl = document.createElement('canvas'); pl.width = W; pl.height = H;
  let seed = m.seed || 0; for (let i = 0; i < nazev.length; i++) seed = (seed * 31 + nazev.charCodeAt(i)) >>> 0;
  const ctx = pl.getContext('2d', { willReadFrequently: true });
  (MALUJ[m.tex] || MALUJ.hladka)(ctx, W, H, m, nahoda(seed + 17));
  return pl;
}
