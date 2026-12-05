// Service worker: tallentaa sovelluksen tiedostot laitteelle, jotta se toimii ilman verkkoa.
// Kun julkaiset muutoksia, nosta VERSION-numeroa: puhelin hakee silloin uudet tiedostot.
// Tämä koskee vain sovelluksen koodia. Käyttäjän tiedot ovat IndexedDB:ssä, eikä tämä tiedosto koske niihin.
const VERSION = 'v2.3.1';
const CACHE = 'tyoaika-' + VERSION;
const FILES = [
  './', 'index.html', 'app.js', 'calc.js', 'store.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'fonts/inter-latin.woff2', 'fonts/space-grotesk-latin.woff2',
  'vendor/xlsx.full.min.js', 'vendor/jspdf.umd.min.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tyoaika-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error());
    })
  );
});
