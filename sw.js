// Хранит файлы приложения на телефоне, чтобы оно открывалось без интернета.
// Данные пользователя лежат в localStorage и этого файла не касаются.
const CACHE = 'monetka-1.4m';
const FILES = ['./', 'index.html', 'styles.css', 'icons.js', 'sounds.js', 'pin.js', 'credit.js', 'loans.js', 'app.js', 'icon.webp',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Сначала берём сохранённый файл и тихо обновляем его: новая версия появится при следующем запуске.
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.open(CACHE).then(async cache => {
      const saved = await cache.match(event.request, { ignoreSearch: true });
      const fresh = fetch(event.request).then(response => {
        // Страница входа в Netlify или другой перенаправленный ответ не должна заменять сохранённый файл.
        if (response.ok && !response.redirected && new URL(response.url).origin === location.origin) cache.put(event.request, response.clone());
        return response;
      }).catch(() => saved);
      return saved || fresh;
    })
  );
});
