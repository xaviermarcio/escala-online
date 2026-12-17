// ─────────────────────────────────────────────────────────────
//  Service worker · La Rose Escala
//  • REDE PRIMEIRO: com internet, sempre baixa a versão mais nova do sistema.
//    O cache só serve de reserva quando o celular está sem sinal.
//  • Não guarda dados do Firestore/Firebase (só arquivos do próprio site).
//  • Versão nova: instala em segundo plano e ESPERA. A tela mostra "Nova versão
//    disponível → Atualizar" (js/pwa.js). Assim ninguém perde o que está fazendo.
//  >>> A cada deploy, mude VERSION abaixo (ex.: 2026-12-20.1). <<<
// ─────────────────────────────────────────────────────────────
const VERSION = '2026-12-16.7';
const CACHE = 'larose-escala-' + VERSION;
const SHELL = [
  'index.html', 'admin.html', 'offline.html', 'privacidade.html',
  'css/main.css', 'css/index.css', 'css/admin.css', 'css/admin-mobile.css', 'css/lgpd.css', 'css/print.css',
  'js/app.js', 'js/admin.js', 'js/admin-ui.js', 'js/horario.js', 'js/setores.js', 'js/lgpd.js', 'js/pwa.js', 'js/firebase-config.js',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/icon-192.svg'
];

self.addEventListener('install', e => {
  // addAll falha se UM arquivo falhar; por isso um a um (um arquivo faltando não derruba a instalação)
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))));
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('larose-escala-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;          // Firebase/Google ficam fora
  if (url.pathname.endsWith('/sw.js')) return;                                  // o próprio SW nunca vem do cache
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() =>
      caches.match(req, { ignoreSearch: true }).then(r => r ||
        (req.mode === 'navigate' ? caches.match('offline.html') : undefined) || Response.error())
    )
  );
});
