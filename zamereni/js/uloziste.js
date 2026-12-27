// Ukládání v prohlížeči: IndexedDB, a když není k dispozici, jen paměť (do zavření stránky).
const DB = 'zamereni', VERZE = 1, pamet = { projekty: new Map(), skeny: new Map() };
let spojeni = null, bezDb = false;

function otevri() {
  if (bezDb) return Promise.resolve(null);
  return spojeni ||= new Promise(ok => {
    let hotovo = false; const konec = v => { if (!hotovo) { hotovo = true; if (!v) bezDb = true; ok(v); } };
    try {
      const r = indexedDB.open(DB, VERZE);
      r.onupgradeneeded = () => { const d = r.result; for (const s of ['projekty', 'skeny']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' }); };
      r.onsuccess = () => konec(r.result); r.onerror = () => konec(null); r.onblocked = () => konec(null);
      setTimeout(() => konec(null), 4000);
    } catch { konec(null); }
  });
}
async function tx(sklad, rezim, f) {
  for (let pokus = 0; pokus < 2; pokus++) {
    const s = otevri(), d = await s; if (!d) break;
    try { return await new Promise((ok, zle) => { const t = d.transaction(sklad, rezim), q = f(t.objectStore(sklad)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => zle(t.error); }); }
    catch (e) {
      // iPhone po uspání stránky někdy spojení s databází ztratí: napoprvé se jen otevře znovu, teprve pak se pokračuje v paměti
      try { d.close(); } catch { /* už je zavřené */ }
      if (spojeni === s) spojeni = null;
      if (pokus) { console.warn('Úložiště selhalo, pokračuji v paměti', e); bezDb = true; }
    }
  }
  return f(null)?.result;   // náhrada v paměti vrací totéž co databáze (hodnotu, ne obal { result })
}
export const trvale = async () => !!(await otevri());
export async function vse(sklad = 'projekty') { return (await tx(sklad, 'readonly', s => s ? s.getAll() : { result: [...pamet[sklad].values()] })) || []; }
export async function nacti(id, sklad = 'projekty') { return (await tx(sklad, 'readonly', s => s ? s.get(id) : { result: pamet[sklad].get(id) })) || null; }
export async function uloz(zaznam, sklad = 'projekty') { pamet[sklad].set(zaznam.id, zaznam); await tx(sklad, 'readwrite', s => s ? s.put(zaznam) : null); }
export async function smaz(id, sklad = 'projekty') { pamet[sklad].delete(id); await tx(sklad, 'readwrite', s => s ? s.delete(id) : null); }
