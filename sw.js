const CACHE_VERSION = 'sigma-r2-v2.0.0';

const PRECACHE_URLS = [
  './',
  './index.html',
  './portal.html',
  './sekretaris.html',
  './bendahara.html',
  './pustaka.html',
  './kehadiran.html',
  './pengaturan.html',
  './css/app.css',
  './js/core.js',
  './js/export.js',
  './manifest.json',
  './assets/logo-sigma.png',
  './assets/maskot-sigma.png',
  './assets/logo-pemkab.png',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

const BYPASS_DOMAINS = [
  'script.google.com',
  'script.googleusercontent.com',
  'googleusercontent.com',
  'drive.google.com'
];

function isBypassHost(hostname) {
  const host = (hostname || '').toLowerCase();
  return BYPASS_DOMAINS.some((domain) => host === domain || host.endsWith('.' + domain));
}

function isHtmlRequest(request, url) {
  if (request.mode === 'navigate') return true;
  if (url.pathname.endsWith('/') || url.pathname.endsWith('.html')) return true;
  const accept = request.headers.get('accept') || '';
  return accept.includes('text/html');
}

function isCacheableResponse(response) {
  if (!response) return false;
  if (response.status !== 200) return false;
  return response.type === 'basic' || response.type === 'cors';
}

/* ==========================================================================
   INSTALL: Precache Aset Statis Inti (Resilient per-asset)
   ========================================================================== */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((assetUrl) =>
            cache.add(new Request(assetUrl, { cache: 'reload' })).catch(() => cache.add(assetUrl))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

/* ==========================================================================
   ACTIVATE: Hapus Seluruh Cache Lama !== CACHE_VERSION & Klaim Klien
   ========================================================================== */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_VERSION)
            .map((oldName) => caches.delete(oldName))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* ==========================================================================
   MESSAGE: Dukungan Pembaruan Versi Instan dari Halaman
   ========================================================================== */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/* ==========================================================================
   FETCH: Bypass POST/Non-GET & Google API, Network-First HTML, SWR Aset Lokal
   ========================================================================== */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // WAJIB BYPASS: semua non-GET (POST, PUT, DELETE, dsb.)
  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  // Bypass skema non-http(s) seperti chrome-extension:, blob:, data:
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // WAJIB BYPASS: seluruh domain Google Apps Script & Google Drive
  if (isBypassHost(url.hostname)) {
    return;
  }

  // Strategi 1: Network-First untuk dokumen HTML / Navigasi
  if (isHtmlRequest(request, url)) {
    event.respondWith(networkFirstHtml(request));
    return;
  }

  // Strategi 2: Stale-While-Revalidate untuk CSS, JS, gambar & aset statis lokal
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
});

async function networkFirstHtml(request) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const networkResponse = await fetch(request);
    if (isCacheableResponse(networkResponse)) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (_) {
    const cachedExact = await cache.match(request, { ignoreSearch: true });
    if (cachedExact) return cachedExact;

    if (request.mode === 'navigate') {
      const cachedIndex = await cache.match('./index.html');
      if (cachedIndex) return cachedIndex;
    }

    return new Response(
      '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — SIGMA R-2</title><style>body{font-family:system-ui,sans-serif;background:#FAF7EE;color:#162324;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center}.box{background:#fff;border:1px solid #E6DFCC;border-radius:16px;padding:24px;max-width:360px}h1{color:#04393E;font-size:1.25rem;margin:0 0 8px}p{color:#5B6B6B;font-size:.9rem;margin:0}</style></head><body><div class="box"><h1>SIGMA R-2 Sedang Offline</h1><p>Halaman ini belum tersimpan di cache perangkat. Sambungkan internet lalu muat ulang halaman.</p></div></body></html>',
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }
    );
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cachedResponse = await cache.match(request);

  const networkPromise = fetch(request)
    .then((networkResponse) => {
      if (isCacheableResponse(networkResponse)) {
        cache.put(request, networkResponse.clone());
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cachedResponse) {
    return cachedResponse;
  }

  const freshResponse = await networkPromise;
  if (freshResponse) {
    return freshResponse;
  }

  return new Response('', { status: 504, statusText: 'Gateway Timeout' });
}
