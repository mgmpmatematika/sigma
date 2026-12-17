/**
 * ============================================================================
 * SIGMA R-2 — SERVICE WORKER PWA (OFFLINE-READY, ISOLATED SCOPE & TIMEOUT)
 * File: ./sw.js
 * ============================================================================
 */
const CACHE_PREFIX = "sigma-r2-cache-";
const CACHE_VERSION = "v3";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const NETWORK_TIMEOUT_MS = 5000;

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
  "./assets/logo-pemkab.png",
  "./assets/maskot-sigma-r2.png",
  "./assets/icon-192.png",
  "./assets/icon-512.png"
];

function getScopePath() {
  const path = new URL(self.registration.scope).pathname;
  return path.endsWith("/") ? path : `${path}/`;
}

function resolveAssetUrl(relativePath) {
  return new URL(relativePath, self.registration.scope).href;
}

function isCacheableResponse(res) {
  if (!res || res.status !== 200 || res.type !== "basic" || res.redirected) {
    return false;
  }
  const cacheControl = (res.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store")) {
    return false;
  }
  return true;
}

function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  return fetch(request, { signal: controller.signal }).finally(() => {
    clearTimeout(timerId);
  });
}

async function precacheAssetList(cache, list) {
  const results = await Promise.allSettled(
    list.map(async (asset) => {
      const url = resolveAssetUrl(asset);
      const req = new Request(url, { cache: "reload" });
      const res = await fetch(req);
      if (!isCacheableResponse(res)) {
        throw new Error(`Respons tidak dapat di-cache: ${asset} (${res.status})`);
      }
      await cache.put(url, res);
      return asset;
    })
  );
  return results.filter((r) => r.status === "fulfilled").length;
}

async function revalidateAndCache(req, cacheKey) {
  try {
    const res = await fetch(req);
    if (isCacheableResponse(res)) {
      const clone = res.clone();
      const cache = await caches.open(CACHE_NAME);
      await cache.put(cacheKey, clone).catch(() => {});
    }
    return res;
  } catch (_) {
    return null;
  }
}

function offlineFallbackResponse(req, isNavigate) {
  return caches.match(req).then((exactMatch) => {
    if (exactMatch) return exactMatch;
    return caches.match(req, { ignoreSearch: true }).then((looseMatch) => {
      if (looseMatch) return looseMatch;
      if (isNavigate) {
        return caches.match(resolveAssetUrl("./index.html")).then((indexRes) => {
          if (indexRes) return indexRes;
          return new Response("Offline — Halaman tidak tersedia di cache lokal.", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
        });
      }
      return new Response("Offline — Aset tidak tersedia di cache lokal.", {
        status: 503,
        statusText: "Service Unavailable",
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    });
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const coreOkCount = await precacheAssetList(cache, STATIC_ASSETS);
      if (coreOkCount === 0) {
        throw new Error("Pre-cache aset inti gagal seluruhnya.");
      }
      await precacheAssetList(cache, OPTIONAL_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (data.type === "GET_VERSION" && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ version: CACHE_VERSION, cacheName: CACHE_NAME });
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Abaikan non-GET (seperti POST ke Google Apps Script) dan request Range (206)
  if (req.method !== "GET" || req.headers.has("range")) return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // Hanya tangani http/https di origin & subpath scope milik SIGMA R-2
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== self.location.origin) return;

  const scopePath = getScopePath();
  if (!url.pathname.startsWith(scopePath)) return;

  // Jangan intersep pembaruan skrip Service Worker sendiri
  if (url.pathname === `${scopePath}sw.js`) return;

  const isNavigate = req.mode === "navigate";
  const isImageAsset = url.pathname.startsWith(`${scopePath}assets/`);

  // Stale-While-Revalidate untuk aset gambar lokal agar cepat & hemat kuota
  if (isImageAsset) {
    const updatePromise = revalidateAndCache(req, req.url);
    event.waitUntil(updatePromise.then(() => undefined, () => undefined));
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return updatePromise.then((res) => res || offlineFallbackResponse(req, false));
      })
    );
    return;
  }

  // Network-First dengan timeout untuk HTML, CSS, JS, dan manifest.json
  let cachePutPromise = null;
  const networkPromise = fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
    .then((networkRes) => {
      if (isCacheableResponse(networkRes)) {
        const clone = networkRes.clone();
        cachePutPromise = caches
          .open(CACHE_NAME)
          .then((cache) => cache.put(req, clone))
          .catch(() => {});
        return cachePutPromise.then(() => networkRes);
      }
      return networkRes;
    })
    .catch(() => offlineFallbackResponse(req, isNavigate));

  event.respondWith(networkPromise);
});
