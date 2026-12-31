// Permite abrir la app sin internet. Para actualizarla, sube los archivos nuevos y cambia este número.
const V = 'hormiguita-4';
const F = ['./', 'index.html', 'local.js', 'logic.js', 'lector.js', 'importar.js', 'app.js', 'pdf.min.js', 'pdf.worker.min.js', 'xlsx.min.js', 'gabarito.woff2', 'figtree.woff2', 'manifest.webmanifest', 'icono-180.png', 'icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('hormiguita-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
