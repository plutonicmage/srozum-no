// Offline režim: aplikace se po prvním otevření uloží do telefonu a spustí se i bez signálu.
// Nejdřív zkusí síť (aby se hned projevila nová verze), když do 3 s neodpoví nebo není spojení, vezme uloženou kopii.
const VERZE = 'zamereni-1';
const ZAKLAD = ['app.html', 'index.html', 'manifest.webmanifest', 'ikona.svg', 'ikona-180.png', 'css/app.css', 'js/app.js', 'js/ui.js', 'js/stav.js', 'js/uloziste.js', 'js/model.js', 'js/geometrie.js', 'js/soubory.js', 'js/instalace.js',
  'knihovny/polygon-clipping.mjs', 'knihovny/earcut.mjs', 'pismo/BarlowSemiCondensed-Regular.woff2', 'pismo/BarlowSemiCondensed-SemiBold.woff2', 'pismo/BarlowCondensed-Bold.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERZE).then(c => Promise.all(ZAKLAD.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== VERZE).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range')) return;
  e.respondWith((async () => {
    const sklad = await caches.open(VERZE), ulozena = () => sklad.match(r, { ignoreSearch: true });
    const zeSite = fetch(r).then(o => { if (o.ok && o.status === 200) sklad.put(r, o.clone()).catch(() => {}); return o; });
    try { return await Promise.race([zeSite, new Promise((_, zle) => setTimeout(() => zle(new Error('pomalá síť')), 3000))]); }
    catch { return (await ulozena()) || (r.mode === 'navigate' && (await sklad.match('app.html'))) || zeSite.catch(() => new Response('Bez připojení', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); }
  })());
});
