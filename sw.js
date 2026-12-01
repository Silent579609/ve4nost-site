// Приложение открывается мгновенно: страница берётся из памяти телефона,
// а свежая версия тихо скачивается в фоне и покажется при следующем запуске.
// Фото и шрифты — тоже из памяти, если уже были загружены.
// build.js подставляет версию и список файлов при каждой сборке; старый кеш удаляется сам.
const CACHE = "app-mx3d5sw8";
const CORE = ["./","index.html","fonts/Manrope-400-cyrillic.woff2","fonts/Manrope-400-latin.woff2","fonts/MarckScript-400-cyrillic.woff2","fonts/MarckScript-400-latin.woff2","fonts/Unbounded-600-cyrillic.woff2","fonts/Unbounded-600-latin.woff2","photos/logo.jpg","photos/hero-banner.jpg","photos/logo.png"];
const CATALOG = "jewelry.json";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const relativePath = url.pathname.slice(scope.pathname.length);
  if (["admin.html", "admin.js", "supabase-config.js", "supabase-client.js"].includes(relativePath)) return;

  // Обновления витрины видны без пересборки. Без сети страницу и каталог подхватит HTML.
  if (CATALOG && req.url === new URL(CATALOG, self.registration.scope).href) {
    e.respondWith(caches.open(CACHE).then(async cache => {
      try {
        const response = await fetch(req);
        if (response.ok) await cache.put(req, response.clone()).catch(() => {});
        return response;
      } catch (error) {
        const saved = await cache.match(req);
        if (saved) return saved;
        throw error;
      }
    }));
    return;
  }

  if (req.mode === "navigate") {
    if (relativePath && relativePath !== "index.html") return;
    const fresh = fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put("index.html", copy));
      }
      return res;
    });
    e.waitUntil(fresh.catch(() => {}));
    e.respondWith(caches.match("index.html").then(hit => hit || fresh).catch(() => fresh));
    return;
  }

  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === "opaque") {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  })));
});
