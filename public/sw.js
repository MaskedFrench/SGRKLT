/* SGRK platform service worker — offline app shell. So Others May Live. */
const VERSION = "sgrk-v6";
const SHELL = [
  "./",
  "index.html",
  "manifest.json",
  "icon.svg",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/leaflet.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;                    // never intercept writes
  const url = new URL(req.url);

  // Tactical offline maps: serve tiles cache-first from any tile host.
  if (/tile\.openstreetmap|tile\.opentopomap|server\.arcgisonline/.test(url.host + url.pathname)) {
    e.respondWith(
      caches.open("sgrk-tiles").then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((r) => {
          if (r && (r.ok || r.type === "opaque")) c.put(req, r.clone());
          return r;
        }).catch(() => hit))
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;     // other cross-origin: leave alone
  if (url.pathname.startsWith("/api/")) return;        // live data stays live

  // Navigations: network first, fall back to the cached shell when offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put("index.html", copy));
          return res;
        })
        .catch(() => caches.match("index.html"))
    );
    return;
  }

  // Static assets: cache first, refresh in the background.
  e.respondWith(
    caches.match(req).then((hit) => {
      const refresh = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || refresh;
    })
  );
});
