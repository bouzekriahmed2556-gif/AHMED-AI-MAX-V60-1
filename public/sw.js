const CACHE = 'ahmed-ai-v60-omega-genesis';
const CORE_ASSETS = [
  './', './index.html', './styles.css', './styles-v40.css', './styles-v41.css', './styles-v42.css', './styles-v50.css', './styles-v53.css', './styles-v54.css', './styles-v55.css', './styles-v57.css', './styles-v60.css', './media-engine.js', './media-studio.js', './styles-v27.css', './styles-command-center.css', './app.js', './avatar-2d.js', './update-manager.js', './pwa-install.js',
  './manifest.webmanifest', './version.json', './icon.svg', './icon-192.png', './icon-512.png',
  './privacy.html', './terms.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE_ASSETS)));
  // Do not force an update while a user may be working. The UI asks before activation.
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'AHMED_AI_SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith('ahmed-ai-') && key !== CACHE).map((key) => caches.delete(key)),
    )).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  // Never cache API responses or version metadata; this protects per-user data and makes releases visible.
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => caches.match('./index.html'));
    }),
  );
});
