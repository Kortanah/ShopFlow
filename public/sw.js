/* ShopFlow mini-shop service worker — offline app shell for installed shops. */
const CACHE = "shopflow-v3";
const SHELL = ["/logo.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // never cache API traffic, the SW itself, or the per-shop manifest (must stay fresh)
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  // static assets: cache-first (content-hashed, safe)
  if (/\.(png|jpg|jpeg|webp|svg|ico|css|js|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          })
      )
    );
    return;
  }

  // navigations (HTML): network-first, refresh the cached copy on every successful
  // visit, and fall back to the last-seen copy only when offline.
  // HTML is never precached at install time — that caused stale-HTML hydration
  // mismatches (old markup + new JS).
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("/", { ignoreSearch: true }))
        )
    );
  }
});
