/* Service worker: deixa o painel instalável e abre mesmo sem rede (mostra a última edição). */
const VERSION = 'feira-v9';
// Os módulos de /js/ entram no cache conforme são carregados (estratégia abaixo)
const SHELL = ['/', '/index.html', '/styles.css', '/js/main.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname === '/api/stream') return;

  // Dados: rede primeiro, cópia em cache para uso offline
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok && (url.pathname === '/api/feed' || url.pathname === '/api/tags' || url.pathname === '/api/favorites' || url.pathname === '/api/sources')) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then((r) => r || Response.json({ error: 'Sem conexão com o servidor' }, { status: 503 }))),
    );
    return;
  }

  // Interface: responde do cache e atualiza em segundo plano
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const network = fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
