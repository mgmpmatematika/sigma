/**
 * ============================================================================
 * SIGMA R-2 — SERVICE WORKER PWA (OFFLINE-READY & AUTO-REFRESH CACHE)
 * File: ./sw.js
 * ============================================================================
 */
const CACHE_NAME = "sigma-r2-cache-v2";

const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./portal.html",
  "./sekretaris.html",
  "./bendahara.html",
  "./pustaka.html",
  "./kehadiran.html",
  "./css/style.css",
  "./js/core.js",
  "./js/doc-engine.js",
  "./js/sekretaris-surat.js",
  "./js/sekretaris-dokumen.js",
  "./js/bendahara-recap.js",
  "./js/kehadiran-media.js",
  "./manifest.json"
];

const OPTIONAL_ASSETS = [
  "./assets/logo-sigma-r2.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(STATIC_ASSETS);
      await Promise.allSettled(
        OPTIONAL_ASSETS.map((asset) => cache.add(asset))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Abaikan request non-GET (seperti POST ke Google Apps Script)
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Biarkan request eksternal (GAS API, Google Drive, CDN) langsung ke jaringan
  if (url.origin !== self.location.origin) return;

  // Strategi Network-First untuk halaman HTML, JS, dan CSS agar update langsung masuk
  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200 && networkRes.type === "basic") {
          const cloned = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, cloned));
        }
        return networkRes;
      })
      .catch(() =>
        caches.match(req).then((cachedRes) => {
          if (cachedRes) return cachedRes;
          if (req.mode === "navigate") {
            return caches.match("./index.html");
          }
          return new Response("Offline — Aset tidak tersedia di cache lokal.", {
            status: 503,
            statusText: "Service Unavailable"
          });
        })
      )
  );
});