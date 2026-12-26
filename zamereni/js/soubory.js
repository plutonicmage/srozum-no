// Ukládání souborů k uživateli: v Claude přes schválené stahování, jinde běžné stažení. Přípony, které Claude nepovoluje, se zabalí do ZIPu.
import { toast } from './ui.js';

const POVOLENE = new Set('gif png jpg jpeg webp mp4 webm txt json md csv html svg pdf zip stl step stp 3mf'.split(' '));
const pripona = n => (n.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const naBlob = d => d instanceof Blob ? d : new Blob([d]);
let stahovani; // undefined = nezjištěno, null = není
async function claudeStahovani() { if (stahovani === undefined) { try { stahovani = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]) : null; } catch { stahovani = null; } } return stahovani; }

// ulozSoubor('pudorys.pdf', data) – data: string | Blob | ArrayBuffer | Uint8Array. Volej z obsluhy kliknutí. Vrací true, když se uložilo.
export async function ulozSoubor(nazev, data) {
  nazev = nazev.replace(/[\\/:*?"<>|]+/g, '-');
  const d = await claudeStahovani();
  if (d) {
    try {
      if (!POVOLENE.has(pripona(nazev))) { data = await zip([{ nazev, data }]); nazev = nazev.replace(/\.[^.]+$/, '') + '-' + pripona(nazev) + '.zip'; }
      await d.save({ filename: nazev, data: typeof data === 'string' ? data : naBlob(data) }); return true;
    } catch (e) {
      const k = e?.code; if (k === 'declined') return false;
      toast(k === 'rate_limited' ? 'Chvilku počkejte a zkuste to znovu.' : k === 'host_unavailable' ? 'Tady soubory uložit nejdou. Otevřete stránku v prohlížeči nebo na počítači.' : 'Soubor se nepodařilo uložit.', { chyba: true }); return false;
    }
  }
  try {
    const url = URL.createObjectURL(naBlob(data)), a = document.createElement('a');
    a.href = url; a.download = nazev; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); return true;
  } catch { toast('Soubor se nepodařilo uložit.', { chyba: true }); return false; }
}

// ZIP bez komprese: zip([{nazev, data}]) → Blob
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export async function zip(soubory) {
  const casti = [], adresar = [], kod = new TextEncoder(), ted = new Date(), cas = (ted.getHours() << 11) | (ted.getMinutes() << 5) | (ted.getSeconds() >> 1), den = ((ted.getFullYear() - 1980) << 9) | ((ted.getMonth() + 1) << 5) | ted.getDate();
  let posun = 0;
  for (const s of soubory) {
    const b = typeof s.data === 'string' ? kod.encode(s.data) : new Uint8Array(s.data instanceof Blob ? await s.data.arrayBuffer() : s.data.buffer ? s.data.buffer.slice(s.data.byteOffset, s.data.byteOffset + s.data.byteLength) : s.data);
    const jm = kod.encode(s.nazev), crc = crc32(b), hl = new DataView(new ArrayBuffer(30)), ad = new DataView(new ArrayBuffer(46));
    hl.setUint32(0, 0x04034b50, true); hl.setUint16(4, 20, true); hl.setUint16(6, 0x0800, true); hl.setUint16(10, cas, true); hl.setUint16(12, den, true); hl.setUint32(14, crc, true); hl.setUint32(18, b.length, true); hl.setUint32(22, b.length, true); hl.setUint16(26, jm.length, true);
    ad.setUint32(0, 0x02014b50, true); ad.setUint16(4, 20, true); ad.setUint16(6, 20, true); ad.setUint16(8, 0x0800, true); ad.setUint16(12, cas, true); ad.setUint16(14, den, true); ad.setUint32(16, crc, true); ad.setUint32(20, b.length, true); ad.setUint32(24, b.length, true); ad.setUint16(28, jm.length, true); ad.setUint32(42, posun, true);
    casti.push(hl.buffer, jm, b); adresar.push(ad.buffer, jm); posun += 30 + jm.length + b.length;
  }
  const velAd = adresar.reduce((s, a) => s + (a.byteLength ?? a.length), 0), konec = new DataView(new ArrayBuffer(22));
  konec.setUint32(0, 0x06054b50, true); konec.setUint16(8, soubory.length, true); konec.setUint16(10, soubory.length, true); konec.setUint32(12, velAd, true); konec.setUint32(16, posun, true);
  return new Blob([...casti, ...adresar, konec.buffer], { type: 'application/zip' });
}
