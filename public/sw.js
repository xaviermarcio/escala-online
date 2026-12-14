// Service worker mínimo: rede primeiro (sempre pega a versão nova do sistema),
// cache só como reserva quando o celular está sem internet. Não guarda dados do Firestore.
const CACHE = 'larose-escala-v1';
const SHELL = ['index.html', 'admin.html', 'css/main.css', 'css/index.css', 'css/admin.css', 'css/admin-mobile.css', 'css/lgpd.css', 'assets/icon-192.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;     // Firebase/Google ficam fora
  e.respondWith(fetch(req).then(res => {
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
});
