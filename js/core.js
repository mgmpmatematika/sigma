/**
 * ============================================================================
 * SIGMA R-2 — Sistem Integrasi Guru Matematika Rayon 2
 * Mesin Inti Frontend (Offline-First PWA, IndexedDB, Outbox, SmartSync & Auth)
 * Namespace Global Tunggal: window.AppCore
 * ============================================================================
 */
(function (global) {
  'use strict';

  /* ==========================================================================
     1. KONFIGURASI RUNTIME & ASET (CONFIG, ASSETS)
     ========================================================================== */

  const CONFIG = {
    // ========================================================================
    // PENTING UNTUK DEPLOYMENT:
    // Setelah men-deploy Google Apps Script sebagai Web App (Execute as: Me,
    // Who has access: Anyone), salin URL yang berakhiran "/exec" lalu tempel
    // menggantikan teks di bawah ini.
    // Contoh: 'https://script.google.com/macros/s/AKfycbx.../exec'
    // ========================================================================
    GAS_URL: 'https://script.google.com/macros/s/AKfycbwJIaXVHbBYHQK00ZvL6KgjCTkjAdnKL4hhKKUyWWBwy_jHTF8lTdTFa8U6pPh4cFid2g/exec',

    APP_NAME: 'SIGMA R-2',
    APP_SUBTITLE: 'Sistem Integrasi Guru Matematika Rayon 2',
    ORG_NAME: 'MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang',
    CACHE_VERSION: 'sigma-r2-v1.0.0',
    DB_NAME: 'sigma_r2_db',
    DB_VERSION: 1,
    IDLE_TIMEOUT_MS: 300000,   // 5 menit (300.000 ms)
    SYNC_INTERVAL_MS: 300000,  // 5 menit (300.000 ms)
    MAX_UPLOAD_MB: 4,
    TIMEZONE: 'Asia/Jakarta',
    REQUEST_TIMEOUT_MS: 18000, // 18 detik untuk request biasa
    UPLOAD_TIMEOUT_MS: 30000   // 30 detik untuk request upload file/foto
  };

  function encodeSvgDataUri(svgString) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString.trim());
  }

  const FALLBACK_SVG = {
    LOGO_SIGMA: encodeSvgDataUri(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
        '<rect width="128" height="128" rx="28" fill="#04393E"/>' +
        '<rect x="10" y="10" width="108" height="108" rx="22" fill="none" stroke="#C99D4A" stroke-width="3"/>' +
        '<path d="M90 36H42l26 28-26 28h48v-11H60l19-17-19-17h30z" fill="#FAF7EE"/>' +
        '<circle cx="95" cy="95" r="10" fill="#C99D4A"/>' +
        '<text x="95" y="99" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#04393E">R2</text>' +
      '</svg>'
    ),
    MASKOT: encodeSvgDataUri(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140">' +
        '<circle cx="70" cy="70" r="64" fill="#F7EED6" stroke="#C99D4A" stroke-width="3"/>' +
        '<rect x="36" y="42" width="68" height="58" rx="26" fill="#04393E"/>' +
        '<circle cx="56" cy="68" r="7" fill="#FAF7EE"/>' +
        '<circle cx="84" cy="68" r="7" fill="#FAF7EE"/>' +
        '<circle cx="57" cy="68" r="3" fill="#04393E"/>' +
        '<circle cx="85" cy="68" r="3" fill="#04393E"/>' +
        '<path d="M56 84q14 10 28 0" fill="none" stroke="#C99D4A" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M44 42l26-16 26 16" fill="#C99D4A"/>' +
        '<text x="70" y="122" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#04393E">SIGMA R-2</text>' +
      '</svg>'
    ),
    LOGO_PEMKAB: encodeSvgDataUri(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">' +
        '<path d="M64 10L110 26v38c0 28-19 46-46 56C37 110 18 92 18 64V26z" fill="#04393E" stroke="#C99D4A" stroke-width="4"/>' +
        '<circle cx="64" cy="54" r="18" fill="#F7EED6" stroke="#C99D4A" stroke-width="3"/>' +
        '<path d="M64 41l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z" fill="#04393E"/>' +
        '<text x="64" y="92" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#FAF7EE">PANDEGLANG</text>' +
      '</svg>'
    )
  };

  const ASSETS = {
    LOGO_SIGMA: './assets/logo-sigma.png',
    MASKOT: './assets/maskot-sigma.png',
    LOGO_PEMKAB: './assets/logo-pemkab.png',
    ICON_192: './assets/icon-192.png',
    ICON_512: './assets/icon-512.png',
    FALLBACK_SVG: FALLBACK_SVG
  };

  /**
   * Mengikat fallback SVG data URI ke elemen <img> agar tidak pernah tampil pecah.
   * @param {HTMLImageElement|string} imgEl
   * @param {'LOGO_SIGMA'|'MASKOT'|'LOGO_PEMKAB'} fallbackKey
   */
  function bindImgFallback(imgEl, fallbackKey) {
    const el = typeof imgEl === 'string' ? document.querySelector(imgEl) : imgEl;
    if (!el) return;

    const key = fallbackKey && FALLBACK_SVG[fallbackKey] ? fallbackKey : 'LOGO_SIGMA';
    const fallbackSrc = FALLBACK_SVG[key];

    const applyFallback = function () {
      if (el.dataset.fallbackApplied === '1') return;
      el.dataset.fallbackApplied = '1';
      el.src = fallbackSrc;
    };

    el.addEventListener('error', applyFallback);

    if (el.complete && el.naturalWidth === 0) {
      applyFallback();
    }
  }

  /* ==========================================================================
     2. STATE INTERNAL & KONSTANTA STORE
     ========================================================================== */

  const DB_STORES = ['cache', 'sync_queue', 'meta', 'drafts'];

  const CACHE_KEY_ALIAS = Object.freeze({
    settings: 'Settings',
    guru: 'MasterGuru',
    gurus: 'MasterGuru',
    masterguru: 'MasterGuru',
    activities: 'Activities',
    announcements: 'Announcements',
    suggestions: 'Suggestions',
    visits: 'PortalVisits',
    portalvisits: 'PortalVisits',
    letters: 'Letters',
    minutes: 'Minutes',
    documents: 'Documents',
    finance: 'FinTransactions',
    fintransactions: 'FinTransactions',
    attendance: 'Attendance'
  });

  function normalizeCacheKey(store, key) {
    if (store !== 'cache' || typeof key !== 'string') return key;
    const lower = key.trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(CACHE_KEY_ALIAS, lower)
      ? CACHE_KEY_ALIAS[lower]
      : key;
  }

  const SESSION_STORAGE_KEY = 'sigma_r2_session_v1';
  const LOCAL_MIRROR_KEY = 'sigma_r2_session_mirror_v1';
  // Batas percobaan ulang untuk item antrean yang terus ditolak server (error non-jaringan)
  const MAX_POISON_ATTEMPTS = 5;
  const PERMANENT_BUSINESS_ERRORS = [
    'E_VALIDATION',
    'E_OUT_OF_RADIUS',
    'E_DUPLICATE_ATTENDANCE',
    'E_FORBIDDEN',
    'E_NOT_FOUND',
    'E_PAYLOAD_TOO_LARGE',
    'E_CODE_NOT_SET'
  ];

  let _dbPromise = null;
  const _memoryStore = {
    cache: new Map(),
    sync_queue: new Map(),
    meta: new Map(),
    drafts: new Map()
  };

  let _isFlushing = false;
  let _isSyncing = false;
  let _syncTimerId = null;
  let _syncState = 'SYNCED';
  let _pendingCount = 0;

  let _idleTimerId = null;
  let _idleTimeoutMs = CONFIG.IDLE_TIMEOUT_MS;
  let _idleOnLock = null;
  let _idleListenersBound = false;
  let _lastActivityWriteTs = 0;

  let _audioCtx = null;
  let _deferredInstallPrompt = null;
  let _installBtnRef = null;
  let _activePageOptions = {};

  // Tangkap beforeinstallprompt sedini mungkin sebelum DOM selesai init
  global.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    _deferredInstallPrompt = event;
    if (_installBtnRef) {
      _installBtnRef.classList.remove('hidden');
      _installBtnRef.removeAttribute('aria-hidden');
    }
  });

  global.addEventListener('appinstalled', function () {
    _deferredInstallPrompt = null;
    if (_installBtnRef) {
      _installBtnRef.classList.add('hidden');
    }
    toast('SIGMA R-2 berhasil dipasang di perangkat Anda.', 'ok');
  });

  /* ==========================================================================
     3. INDEXEDDB WRAPPER (sigma_r2_db)
     ========================================================================== */

  function openDb() {
    if (_dbPromise) return _dbPromise;

    _dbPromise = new Promise(function (resolve) {
      if (!('indexedDB' in global)) {
        resolve(null);
        return;
      }

      try {
        const req = global.indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION);

        req.onupgradeneeded = function (event) {
          const db = event.target.result;
          for (let i = 0; i < DB_STORES.length; i++) {
            const storeName = DB_STORES[i];
            if (!db.objectStoreNames.contains(storeName)) {
              db.createObjectStore(storeName);
            }
          }
        };

        req.onsuccess = function (event) {
          const db = event.target.result;
          db.onversionchange = function () {
            db.close();
            _dbPromise = null;
          };
          resolve(db);
        };

        req.onerror = function () {
          resolve(null);
        };
      } catch (_err) {
        resolve(null);
      }
    });

    return _dbPromise;
  }

  function ensureStoreName(store) {
    if (DB_STORES.indexOf(store) === -1) {
      throw new Error('Store IndexedDB tidak dikenal: ' + store);
    }
  }

  async function dbGet(store, key) {
    ensureStoreName(store);
    const resolvedKey = normalizeCacheKey(store, key);
    const db = await openDb();
    if (!db) {
      return _memoryStore[store].has(resolvedKey) ? _memoryStore[store].get(resolvedKey) : null;
    }

    return new Promise(function (resolve, reject) {
      try {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).get(resolvedKey);
        req.onsuccess = function () {
          resolve(req.result !== undefined ? req.result : null);
        };
        req.onerror = function () {
          reject(req.error || new Error('Gagal membaca IndexedDB'));
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  async function dbPut(store, key, value) {
    ensureStoreName(store);
    const resolvedKey = normalizeCacheKey(store, key);
    const db = await openDb();
    if (!db) {
      _memoryStore[store].set(resolvedKey, value);
      return value;
    }

    return new Promise(function (resolve, reject) {
      try {
        const tx = db.transaction(store, 'readwrite');
        const req = tx.objectStore(store).put(value, resolvedKey);
        req.onsuccess = function () {
          resolve(value);
        };
        req.onerror = function () {
          reject(req.error || new Error('Gagal menyimpan ke IndexedDB'));
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  async function dbGetAll(store) {
    ensureStoreName(store);
    const db = await openDb();
    if (!db) {
      return Array.from(_memoryStore[store].values());
    }

    return new Promise(function (resolve, reject) {
      try {
        const tx = db.transaction(store, 'readonly');
        const req = tx.objectStore(store).getAll();
        req.onsuccess = function () {
          resolve(Array.isArray(req.result) ? req.result : []);
        };
        req.onerror = function () {
          reject(req.error || new Error('Gagal mengambil semua data IndexedDB'));
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  async function dbDelete(store, key) {
    ensureStoreName(store);
    const resolvedKey = normalizeCacheKey(store, key);
    const db = await openDb();
    if (!db) {
      _memoryStore[store].delete(resolvedKey);
      return true;
    }

    return new Promise(function (resolve, reject) {
      try {
        const tx = db.transaction(store, 'readwrite');
        const req = tx.objectStore(store).delete(resolvedKey);
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function () {
          reject(req.error || new Error('Gagal menghapus item IndexedDB'));
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  async function dbClear(store) {
    ensureStoreName(store);
    const db = await openDb();
    if (!db) {
      _memoryStore[store].clear();
      return true;
    }

    return new Promise(function (resolve, reject) {
      try {
        const tx = db.transaction(store, 'readwrite');
        const req = tx.objectStore(store).clear();
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function () {
          reject(req.error || new Error('Gagal mengosongkan store IndexedDB'));
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  /* ==========================================================================
     4. UUID, CUSTOM EVENTS & KOMUNIKASI API GAS
     ========================================================================== */

  function uuid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }

    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      global.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = [];
      for (let i = 0; i < bytes.length; i++) {
        hex.push(bytes[i].toString(16).padStart(2, '0'));
      }
      return (
        hex.slice(0, 4).join('') + '-' +
        hex.slice(4, 6).join('') + '-' +
        hex.slice(6, 8).join('') + '-' +
        hex.slice(8, 10).join('') + '-' +
        hex.slice(10, 16).join('')
      );
    }

    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function dispatchAppEvent(eventName, detail) {
    try {
      global.dispatchEvent(new CustomEvent(eventName, { detail: detail || {} }));
    } catch (_err) {
      // Abaikan jika browser sangat lama
    }
  }

  function hasUploadPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    return Boolean(
      payload.fileBase64 ||
      payload.imageBase64 ||
      payload.photoBase64 ||
      payload.lampiranBase64
    );
  }

  function createAppError(code, message, extra) {
    const err = new Error(message || 'Terjadi kesalahan pada server.');
    err.code = code || 'E_SERVER';
    err.isNetworkError = Boolean(extra && extra.isNetworkError);
    err.isBusinessError = Boolean(extra && extra.isBusinessError);
    err.meta = (extra && extra.meta) || null;
    return err;
  }

  /**
   * Gerbang tunggal fetch POST text/plain;charset=utf-8 ke Google Apps Script.
   * @param {string} action
   * @param {Object} [payload={}]
   * @param {Object} [opts={}]
   */
  async function request(action, payload, opts) {
    const safePayload = payload || {};
    const options = opts || {};

    if (
      !CONFIG.GAS_URL ||
      CONFIG.GAS_URL.indexOf('PASTE_URL_WEB_APP') !== -1 ||
      CONFIG.GAS_URL.indexOf('http') !== 0
    ) {
      if (!options.silentBadge) updateSyncBadge('ERROR');
      throw createAppError(
        'E_CONFIG_MISSING',
        'URL Web App Google Apps Script belum diisi pada js/core.js (CONFIG.GAS_URL).',
        { isBusinessError: true }
      );
    }

    if (!navigator.onLine) {
      if (!options.silentBadge) updateSyncBadge('OFFLINE');
      throw createAppError(
        'E_OFFLINE',
        'Perangkat sedang offline. Data akan disinkronkan saat internet kembali aktif.',
        { isNetworkError: true }
      );
    }

    const session = getSession({ ignoreIdle: true });
    const token = options.token !== undefined ? options.token : (session ? session.token : '');
    const requestId = options.requestId || uuid();
    const isUpload = Boolean(options.isUpload || hasUploadPayload(safePayload));
    const timeoutMs =
      typeof options.timeoutMs === 'number'
        ? options.timeoutMs
        : isUpload
          ? CONFIG.UPLOAD_TIMEOUT_MS
          : CONFIG.REQUEST_TIMEOUT_MS;

    const envelope = {
      action: action,
      token: token || '',
      requestId: requestId,
      payload: safePayload
    };

    if (!options.silentBadge) {
      updateSyncBadge('SYNCING');
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timerId = null;

    if (controller) {
      timerId = setTimeout(function () {
        controller.abort();
      }, timeoutMs);
    }

    try {
      const response = await fetch(CONFIG.GAS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        redirect: 'follow',
        body: JSON.stringify(envelope),
        signal: controller ? controller.signal : undefined
      });

      if (timerId) clearTimeout(timerId);

      const rawText = await response.text();
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch (_parseErr) {
        if (!options.silentBadge) updateSyncBadge('ERROR');
        throw createAppError(
          'E_BAD_RESPONSE',
          'Respons server tidak valid (bukan JSON). Pastikan Web App Apps Script sudah di-deploy ulang dengan akses Anyone.',
          { isNetworkError: false }
        );
      }

      if (!response.ok || !parsed || parsed.ok !== true) {
        const errCode = (parsed && parsed.error && parsed.error.code) || 'E_SERVER';
        const errMsg =
          (parsed && parsed.error && parsed.error.message) ||
          'Permintaan gagal diproses oleh server (' + response.status + ').';

        if (errCode === 'E_AUTH_EXPIRED') {
          triggerLockScreen('AUTH_EXPIRED', errMsg);
        }

        const isPermBusiness = PERMANENT_BUSINESS_ERRORS.indexOf(errCode) !== -1;
        if (!options.silentBadge) {
          updateSyncBadge(isPermBusiness ? 'SYNCED' : 'ERROR');
        }

        throw createAppError(errCode, errMsg, {
          isBusinessError: isPermBusiness || errCode === 'E_AUTH_INVALID' || errCode === 'E_AUTH_EXPIRED',
          isNetworkError: false,
          meta: parsed ? parsed.meta : null
        });
      }

      if (parsed.meta && parsed.meta.serverTimeWib) {
        dbPut('meta', 'lastServerTimeWib', parsed.meta.serverTimeWib).catch(function () {});
      }

      if (!options.silentBadge) {
        updateSyncBadge(_pendingCount > 0 ? 'SYNCING' : 'SYNCED');
      }

      return parsed;
    } catch (err) {
      if (timerId) clearTimeout(timerId);

      if (err && err.code) {
        throw err;
      }

      const isAbort = err && err.name === 'AbortError';
      const msg = isAbort
        ? 'Koneksi ke server melebihi batas waktu (' + Math.round(timeoutMs / 1000) + ' detik). Coba lagi saat sinyal stabil.'
        : 'Gagal terhubung ke server. Periksa koneksi internet Anda.';

      if (!options.silentBadge) {
        updateSyncBadge(navigator.onLine ? 'ERROR' : 'OFFLINE');
      }

      throw createAppError(isAbort ? 'E_TIMEOUT' : 'E_NETWORK', msg, {
        isNetworkError: true
      });
    }
  }

  /* ==========================================================================
     5. OUTBOX MPA-SAFE & SMART SYNC
     ========================================================================== */

  async function applyOptimisticCache(optimisticSpec, requestId) {
    if (!optimisticSpec) return;

    const rawStoreKey = optimisticSpec.storeKey || optimisticSpec.scope;
    if (!rawStoreKey) return;
    const storeKey = normalizeCacheKey('cache', rawStoreKey);

    try {
      const current = await dbGet('cache', storeKey);
      let nextData = current;

      if (typeof optimisticSpec.transform === 'function') {
        nextData = optimisticSpec.transform(current);
      } else {
        const list = Array.isArray(current) ? current.slice() : [];
        const op = optimisticSpec.op || 'upsert';
        const idField = optimisticSpec.idField || 'id';

        if (op === 'replace') {
          nextData = optimisticSpec.data !== undefined ? optimisticSpec.data : optimisticSpec.record;
        } else if (op === 'delete') {
          const targetId = optimisticSpec.id !== undefined
            ? optimisticSpec.id
            : (optimisticSpec.record ? optimisticSpec.record[idField] : null);
          nextData = list.filter(function (row) {
            return row && row[idField] !== targetId;
          });
        } else if (op === 'patch' && optimisticSpec.record) {
          const targetId = optimisticSpec.id !== undefined ? optimisticSpec.id : optimisticSpec.record[idField];
          nextData = list.map(function (row) {
            if (row && row[idField] === targetId) {
              return Object.assign({}, row, optimisticSpec.record, { _pendingSync: true });
            }
            return row;
          });
        } else if (op === 'upsert' && optimisticSpec.record) {
          const rec = Object.assign({}, optimisticSpec.record, { _pendingSync: true, _requestId: requestId });
          const targetId = rec[idField];
          const idx = targetId !== undefined && targetId !== null
            ? list.findIndex(function (row) { return row && row[idField] === targetId; })
            : -1;
          if (idx >= 0) {
            list[idx] = Object.assign({}, list[idx], rec);
          } else if (optimisticSpec.prepend === false) {
            list.push(rec);
          } else {
            list.unshift(rec);
          }
          nextData = list;
        }
      }

      await dbPut('cache', storeKey, nextData);
      dispatchAppEvent('sigma:data-updated', {
        changedScopes: [storeKey],
        optimistic: true,
        requestId: requestId
      });
    } catch (_err) {
      // Gagal optimis tidak menghentikan antrean outbox
    }
  }

  /**
   * Menyimpan mutasi secara optimis ke cache lokal + antrean sync_queue FIFO,
   * lalu mendorong ke server di latar belakang.
   */
  async function enqueueMutation(action, payload, optimisticSpec) {
    const requestId = uuid();
    const safePayload = payload || {};

    if (optimisticSpec) {
      await applyOptimisticCache(optimisticSpec, requestId);
    }

    const queueItem = {
      requestId: requestId,
      action: action,
      payload: safePayload,
      optimisticSpec: optimisticSpec && typeof optimisticSpec !== 'function' ? {
        storeKey: optimisticSpec.storeKey || optimisticSpec.scope || null,
        op: optimisticSpec.op || 'upsert',
        idField: optimisticSpec.idField || 'id',
        id: optimisticSpec.id !== undefined
          ? optimisticSpec.id
          : (optimisticSpec.record && optimisticSpec.idField ? optimisticSpec.record[optimisticSpec.idField] : null)
      } : null,
      isUpload: hasUploadPayload(safePayload),
      createdAt: Date.now(),
      attempts: 0,
      lastError: null
    };

    await dbPut('sync_queue', requestId, queueItem);

    const allQueued = await dbGetAll('sync_queue');
    _pendingCount = allQueued.length;
    updateSyncBadge(navigator.onLine ? 'SYNCING' : 'OFFLINE');

    // Dorong di latar belakang tanpa memblokir interaksi UI
    setTimeout(function () {
      flushOutbox().catch(function () {});
    }, 30);

    return {
      requestId: requestId,
      queued: true,
      pendingCount: _pendingCount
    };
  }

  /**
   * Mengirim antrean sync_queue secara FIFO dengan pengunci agar tidak paralel ganda.
   */
  async function flushOutbox() {
    if (_isFlushing) {
      return { skipped: true, reason: 'ALREADY_FLUSHING' };
    }

    const items = await dbGetAll('sync_queue');
    _pendingCount = items.length;

    if (items.length === 0) {
      updateSyncBadge(navigator.onLine ? 'SYNCED' : 'OFFLINE');
      return { processed: 0, remaining: 0, rolledBack: 0 };
    }

    if (!navigator.onLine) {
      updateSyncBadge('OFFLINE');
      return { processed: 0, remaining: items.length, rolledBack: 0, offline: true };
    }

    _isFlushing = true;
    updateSyncBadge('SYNCING');

    // Urutkan FIFO berdasarkan waktu masuk
    items.sort(function (a, b) {
      return (a.createdAt || 0) - (b.createdAt || 0);
    });

    let processed = 0;
    let rolledBack = 0;

    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!navigator.onLine) {
          updateSyncBadge('OFFLINE');
          break;
        }

        try {
          const res = await request(item.action, item.payload, {
            requestId: item.requestId,
            isUpload: Boolean(item.isUpload),
            silentBadge: true
          });

          await dbDelete('sync_queue', item.requestId);
          processed++;
          _pendingCount = Math.max(0, _pendingCount - 1);

          dispatchAppEvent('sigma:data-updated', {
            fromOutbox: true,
            action: item.action,
            requestId: item.requestId,
            data: res.data,
            meta: res.meta
          });
        } catch (err) {
          const code = (err && err.code) || 'E_SERVER';

          // Jika sesi habis, hentikan flush agar user login ulang tanpa menghapus antrean
          if (code === 'E_AUTH_EXPIRED' || code === 'E_AUTH_INVALID') {
            updateSyncBadge('ERROR');
            break;
          }

          // Item "racun": gagal berulang kali dengan error NON-jaringan (mis. E_SERVER) tidak boleh
          // memblokir seluruh antrean FIFO selamanya -> perlakukan sebagai penolakan permanen.
          const isTransientErr = Boolean(err && err.isNetworkError) || code === 'E_LOCK_TIMEOUT';
          const isPoisonItem = !isTransientErr && ((item.attempts || 0) + 1) >= MAX_POISON_ATTEMPTS;

          // Jika error bisnis permanen -> hapus dari antrean, tampilkan toast & picu rollback
          if (PERMANENT_BUSINESS_ERRORS.indexOf(code) !== -1 || isPoisonItem) {
            await dbDelete('sync_queue', item.requestId);
            rolledBack++;
            _pendingCount = Math.max(0, _pendingCount - 1);

            const friendlyMsg = err.message || 'Perubahan ditolak oleh server (' + code + ').';
            toast(friendlyMsg, 'err', 5200);
            playSound('err');

            dispatchAppEvent('sigma:sync-rollback', {
              requestId: item.requestId,
              action: item.action,
              code: code,
              message: friendlyMsg,
              optimisticSpec: item.optimisticSpec || null
            });
            continue;
          }

          // Error jaringan / timeout / lock sementara -> simpan kembali dengan backoff counter & stop FIFO
          item.attempts = (item.attempts || 0) + 1;
          item.lastError = err.message || code;
          item.lastAttemptAt = Date.now();
          await dbPut('sync_queue', item.requestId, item);

          updateSyncBadge(navigator.onLine ? 'ERROR' : 'OFFLINE');
          break;
        }
      }
    } finally {
      _isFlushing = false;
    }

    const remainingItems = await dbGetAll('sync_queue');
    _pendingCount = remainingItems.length;

    if (_pendingCount === 0) {
      updateSyncBadge(navigator.onLine ? 'SYNCED' : 'OFFLINE');
    } else if (!navigator.onLine) {
      updateSyncBadge('OFFLINE');
    }

    return {
      processed: processed,
      remaining: _pendingCount,
      rolledBack: rolledBack
    };
  }

  /**
   * Smart Sync: membandingkan versions lokal vs server, menarik hanya tab berubah.
   * @param {string[]} [scopes=[]]
   * @param {boolean} [force=false]
   */
  async function smartSync(scopes, force) {
    if (_isSyncing) {
      return { skipped: true, reason: 'ALREADY_SYNCING' };
    }

    if (!navigator.onLine) {
      updateSyncBadge('OFFLINE');
      return { skipped: true, offline: true };
    }

    const scopeList = Array.isArray(scopes) ? scopes : [];
    const shouldForce = Boolean(force);

    // Nama kanonik tiap scope (alias seperti 'guru' / 'settings' -> nama tab sebenarnya)
    const requestedCanon = [];
    for (let i = 0; i < scopeList.length; i++) {
      const canon = normalizeCacheKey('cache', String(scopeList[i] || '').trim());
      if (canon && requestedCanon.indexOf(canon) === -1) {
        requestedCanon.push(canon);
      }
    }

    _isSyncing = true;
    updateSyncBadge('SYNCING');

    try {
      const savedVersions = (await dbGet('meta', 'versions')) || {};

      // Isi cache bergantung pada PEMILIK sesi (peran + guru): data GURU berbeda dengan data SEKRETARIS.
      const sessionNow = getSession({ ignoreIdle: true });
      const ownerNow = sessionNow
        ? String(sessionNow.role || '').toUpperCase() + ':' + String(sessionNow.guruId || (sessionNow.guru && sessionNow.guru.guru_id) || '')
        : '';
      const cacheOwner = await dbGet('meta', 'cacheOwner');
      const ownerChanged = cacheOwner !== ownerNow;

      // Kirim nomor versi HANYA untuk scope yang cache-nya benar-benar sudah terisi.
      const sinceVersions = {};
      if (!shouldForce && !ownerChanged) {
        for (let i = 0; i < requestedCanon.length; i++) {
          const c = requestedCanon[i];
          if (savedVersions[c] !== undefined && (await dbGet('cache', c)) !== null) {
            sinceVersions[c] = savedVersions[c];
          }
        }
      }

      const res = await request(
        'sync.pull',
        {
          scopes: scopeList,
          sinceVersions: sinceVersions
        },
        { silentBadge: true }
      );

      const data = (res && res.data) || {};
      const changed = data.changed || {};
      const changedScopes = Object.keys(changed);

      for (let i = 0; i < changedScopes.length; i++) {
        const scopeName = changedScopes[i];
        await dbPut('cache', scopeName, changed[scopeName]);
      }

      // Catat nomor versi HANYA untuk scope yang datanya benar-benar sudah dimiliki cache.
      const incomingVersions = data.versions || (res.meta && res.meta.versions) || {};
      const mergedVersions = Object.assign({}, ownerChanged ? {} : savedVersions);
      for (let i = 0; i < requestedCanon.length; i++) {
        const c = requestedCanon[i];
        const gotRows = Object.prototype.hasOwnProperty.call(changed, c);
        const confirmedSame = sinceVersions[c] !== undefined;
        if ((gotRows || confirmedSame) && incomingVersions[c] !== undefined) {
          mergedVersions[c] = incomingVersions[c];
        }
      }
      for (let i = 0; i < changedScopes.length; i++) {
        if (incomingVersions[changedScopes[i]] !== undefined) {
          mergedVersions[changedScopes[i]] = incomingVersions[changedScopes[i]];
        }
      }
      await dbPut('meta', 'versions', mergedVersions);
      await dbPut('meta', 'cacheOwner', ownerNow);

      if (data.computed && Object.keys(data.computed).length > 0) {
        const prevComputed = ownerChanged ? {} : ((await dbGet('meta', 'computed')) || {});
        await dbPut('meta', 'computed', Object.assign({}, prevComputed, data.computed));
      }

      await dbPut('meta', 'lastSyncAt', Date.now());

      updateSyncBadge(_pendingCount > 0 ? 'SYNCING' : 'SYNCED');

      dispatchAppEvent('sigma:data-updated', {
        changedScopes: changedScopes,
        changed: changed,
        computed: data.computed || null,
        versions: mergedVersions,
        force: shouldForce
      });

      return {
        ok: true,
        changedScopes: changedScopes,
        changed: changed,
        computed: data.computed || null,
        versions: mergedVersions
      };
    } catch (err) {
      if (err && err.isNetworkError) {
        updateSyncBadge(navigator.onLine ? 'ERROR' : 'OFFLINE');
      } else {
        updateSyncBadge('ERROR');
      }
      throw err;
    } finally {
      _isSyncing = false;
    }
  }

  /* ==========================================================================
     6. AUTH, SESI MPA & IDLE LOCK 5 MENIT
     ========================================================================== */

  function encodeMirror(obj) {
    try {
      const json = JSON.stringify(obj);
      const bytes = new TextEncoder().encode(json);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        // Obfuskasi XOR ringan agar tidak polos di localStorage
        bin += String.fromCharCode(bytes[i] ^ 0x5a);
      }
      return btoa(bin);
    } catch (_err) {
      return '';
    }
  }

  function decodeMirror(encoded) {
    if (!encoded) return null;
    try {
      const bin = atob(encoded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i) ^ 0x5a;
      }
      const json = new TextDecoder().decode(bytes);
      return JSON.parse(json);
    } catch (_err) {
      return null;
    }
  }

  function saveSession(session) {
    if (!session || typeof session !== 'object') return null;
    const now = Date.now();
    const normalized = Object.assign({}, session, {
      role: String(session.role || '').toUpperCase(),
      savedAt: session.savedAt || now,
      lastActivityAt: now
    });

    try {
      global.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(normalized));
    } catch (_err) {
      // Abaikan jika storage penuh
    }

    try {
      global.localStorage.setItem(LOCAL_MIRROR_KEY, encodeMirror(normalized));
    } catch (_err) {
      // Abaikan jika storage penuh
    }

    return normalized;
  }

  function getSession(opts) {
    const options = opts || {};
    let session = null;

    try {
      const raw = global.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        session = JSON.parse(raw);
      }
    } catch (_err) {
      session = null;
    }

    if (!session) {
      try {
        const mirrored = global.localStorage.getItem(LOCAL_MIRROR_KEY);
        if (mirrored) {
          session = decodeMirror(mirrored);
        }
      } catch (_err) {
        session = null;
      }
    }

    if (!session || !session.token) {
      return null;
    }

    // Validasi batas idle 5 menit lintas navigasi halaman MPA
    if (!options.ignoreIdle) {
      const lastAct = Number(session.lastActivityAt || session.savedAt || 0);
      if (lastAct > 0 && Date.now() - lastAct > _idleTimeoutMs) {
        clearSession();
        return null;
      }
    }

    // Pastikan tersinkron di sessionStorage tab aktif
    try {
      global.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch (_err) {
      // Abaikan
    }

    return session;
  }

  function clearSession() {
    try {
      global.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_err) {
      // Abaikan
    }
    try {
      global.localStorage.removeItem(LOCAL_MIRROR_KEY);
    } catch (_err) {
      // Abaikan
    }
  }

  function touchSessionActivity() {
    const now = Date.now();
    if (now - _lastActivityWriteTs < 5000) return;
    _lastActivityWriteTs = now;

    const session = getSession({ ignoreIdle: true });
    if (!session) return;

    session.lastActivityAt = now;
    try {
      global.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch (_err) {}
    try {
      global.localStorage.setItem(LOCAL_MIRROR_KEY, encodeMirror(session));
    } catch (_err) {}
  }

  function isRoleAllowed(session, allowedRoles) {
    if (!session || !session.token) return false;
    if (!Array.isArray(allowedRoles) || allowedRoles.length === 0) return true;

    const role = String(session.role || '').toUpperCase();
    const normalizedAllowed = allowedRoles.map(function (r) {
      return String(r || '').toUpperCase();
    });

    if (normalizedAllowed.indexOf(role) !== -1) {
      return true;
    }

    // Dukungan izin granular guru (allow_sekretaris / allow_bendahara / allow_pustaka)
    const guru = session.guru || {};
    if (normalizedAllowed.indexOf('SEKRETARIS') !== -1 && guru.allow_sekretaris === true) {
      return true;
    }
    if (normalizedAllowed.indexOf('BENDAHARA') !== -1 && guru.allow_bendahara === true) {
      return true;
    }
    if (
      (normalizedAllowed.indexOf('PUSTAKA') !== -1 || normalizedAllowed.indexOf('PENGURUS') !== -1) &&
      guru.allow_pustaka === true
    ) {
      return true;
    }

    return false;
  }

  function setAuthLockDom(locked) {
    const authGate = document.getElementById('auth-gate');
    if (locked) {
      document.body.classList.add('auth-locked');
      if (authGate) {
        authGate.classList.add('is-open');
        authGate.removeAttribute('aria-hidden');
      }
    } else {
      document.body.classList.remove('auth-locked');
      if (authGate) {
        authGate.classList.remove('is-open');
        authGate.setAttribute('aria-hidden', 'true');
      }
    }
  }

  function triggerLockScreen(reason, customMessage) {
    clearSession();
    stopIdleWatcher();
    setAuthLockDom(true);

    const detail = {
      reason: reason || 'IDLE_TIMEOUT',
      message:
        customMessage ||
        (reason === 'AUTH_EXPIRED'
          ? 'Sesi Anda telah berakhir atau kode akses telah diubah. Silakan masuk kembali.'
          : 'Sesi terkunci otomatis karena tidak ada aktivitas selama 5 menit.')
    };

    dispatchAppEvent('sigma:idle-lock', detail);

    if (typeof _idleOnLock === 'function') {
      try {
        _idleOnLock(detail);
      } catch (_err) {}
    }

    toast(detail.message, 'warn', 4500);
    playSound('warn');
  }

  /**
   * Memeriksa sesi dan peran; membuka UI bila valid atau mengunci bila belum login.
   * @param {string[]} allowedRoles
   * @param {Function} [onUnlocked]
   */
  function requireAuth(allowedRoles, onUnlocked) {
    const session = getSession();
    if (!isRoleAllowed(session, allowedRoles)) {
      setAuthLockDom(true);
      return null;
    }

    setAuthLockDom(false);
    resetIdleTimer();

    if (typeof onUnlocked === 'function') {
      onUnlocked(session);
    }

    return session;
  }

  function onUserActivityEvent() {
    resetIdleTimer();
  }

  function resetIdleTimer() {
    if (!_idleListenersBound) return;

    touchSessionActivity();

    if (_idleTimerId) {
      clearTimeout(_idleTimerId);
    }

    _idleTimerId = setTimeout(function () {
      const activeSession = getSession({ ignoreIdle: true });
      if (activeSession) {
        triggerLockScreen('IDLE_TIMEOUT');
      }
    }, _idleTimeoutMs);
  }

  function startIdleWatcher(timeoutMs, onLock) {
    _idleTimeoutMs =
      typeof timeoutMs === 'number' && timeoutMs >= 10000
        ? timeoutMs
        : CONFIG.IDLE_TIMEOUT_MS;
    if (typeof onLock === 'function') {
      _idleOnLock = onLock;
    }

    if (!_idleListenersBound) {
      document.addEventListener('click', onUserActivityEvent, { passive: true });
      document.addEventListener('touchstart', onUserActivityEvent, { passive: true });
      document.addEventListener('keydown', onUserActivityEvent, { passive: true });
      global.addEventListener('scroll', onUserActivityEvent, { passive: true });
      _idleListenersBound = true;
    }

    resetIdleTimer();
  }

  function stopIdleWatcher() {
    if (_idleTimerId) {
      clearTimeout(_idleTimerId);
      _idleTimerId = null;
    }
    if (_idleListenersBound) {
      document.removeEventListener('click', onUserActivityEvent);
      document.removeEventListener('touchstart', onUserActivityEvent);
      document.removeEventListener('keydown', onUserActivityEvent);
      global.removeEventListener('scroll', onUserActivityEvent);
      _idleListenersBound = false;
    }
  }

  /* ==========================================================================
     7. KEAMANAN DOM (escapeHtml & sanitizeRichHtml)
     ========================================================================== */

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Sanitasi HTML terbatas khusus untuk preview/cetak isi_html surat.
   * Hanya mengizinkan tag aman: p, br, b, strong, i, em, u, ol, ul, li, div, span
   * tanpa atribut berbahaya (on*, javascript:, dll).
   * @param {string} html
   * @returns {string}
   */
  function sanitizeRichHtml(html) {
    if (html === null || html === undefined) return '';
    const input = String(html);
    if (!input.trim()) return '';

    const ALLOWED_TAGS = {
      P: true,
      BR: true,
      B: true,
      STRONG: true,
      I: true,
      EM: true,
      U: true,
      OL: true,
      UL: true,
      LI: true,
      DIV: true,
      SPAN: true
    };

    const DROP_CONTENT_TAGS = {
      SCRIPT: true,
      STYLE: true,
      IFRAME: true,
      OBJECT: true,
      EMBED: true,
      SVG: true,
      MATH: true,
      NOSCRIPT: true,
      TEMPLATE: true
    };

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString('<div>' + input + '</div>', 'text/html');
      const root = doc.body.firstChild;

      function cleanNode(node) {
        if (!node) return '';

        if (node.nodeType === Node.TEXT_NODE) {
          return escapeHtml(node.nodeValue || '');
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
          return '';
        }

        const tag = node.tagName.toUpperCase();
        if (DROP_CONTENT_TAGS[tag]) {
          return '';
        }

        let childrenHtml = '';
        const children = node.childNodes;
        for (let i = 0; i < children.length; i++) {
          childrenHtml += cleanNode(children[i]);
        }

        if (!ALLOWED_TAGS[tag]) {
          return childrenHtml;
        }

        const lowerTag = tag.toLowerCase();
        if (lowerTag === 'br') {
          return '<br>';
        }

        return '<' + lowerTag + '>' + childrenHtml + '</' + lowerTag + '>';
      }

      let output = '';
      if (root) {
        for (let i = 0; i < root.childNodes.length; i++) {
          output += cleanNode(root.childNodes[i]);
        }
      }
      return output;
    } catch (_err) {
      return escapeHtml(input).replace(/\n/g, '<br>');
    }
  }

  /* ==========================================================================
     8. FORMATTER RUPIAH & WAKTU WIB (Asia/Jakarta)
     ========================================================================== */

  function formatRupiah(value) {
    const num = Math.round(Number(value) || 0);
    const isNeg = num < 0;
    const absStr = String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (isNeg ? '-Rp ' : 'Rp ') + absStr;
  }

  function parseDateSafeWib(isoOrYmd) {
    if (!isoOrYmd) return new Date();
    if (isoOrYmd instanceof Date) return isoOrYmd;

    const str = String(isoOrYmd).trim();
    // Jika format murni YYYY-MM-DD, tambahkan tengah hari WIB agar tidak bergeser hari
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return new Date(str + 'T12:00:00+07:00');
    }

    const parsed = new Date(str);
    if (isNaN(parsed.getTime())) {
      return new Date();
    }
    return parsed;
  }

  function formatDateWib(isoOrYmd, includeDay) {
    if (!isoOrYmd) return '-';
    const dt = parseDateSafeWib(isoOrYmd);
    const opts = {
      timeZone: CONFIG.TIMEZONE,
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    };
    if (includeDay) {
      opts.weekday = 'long';
    }
    try {
      return new Intl.DateTimeFormat('id-ID', opts).format(dt);
    } catch (_err) {
      return String(isoOrYmd);
    }
  }

  function nowWib() {
    const now = new Date();
    const partsFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: CONFIG.TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });

    const parts = partsFormatter.formatToParts(now);
    const map = {};
    for (let i = 0; i < parts.length; i++) {
      map[parts[i].type] = parts[i].value;
    }

    const year = map.year || String(now.getFullYear());
    const month = map.month || String(now.getMonth() + 1).padStart(2, '0');
    const day = map.day || String(now.getDate()).padStart(2, '0');
    const hourStr = map.hour === '24' ? '00' : (map.hour || '00');
    const minuteStr = map.minute || '00';
    const secondStr = map.second || '00';

    const dateYmd = year + '-' + month + '-' + day;
    const timeHm = hourStr + ':' + minuteStr;
    const timeHms = hourStr + ':' + minuteStr + ':' + secondStr;
    const iso = dateYmd + 'T' + timeHms + '+07:00';

    const weekday = new Intl.DateTimeFormat('id-ID', {
      timeZone: CONFIG.TIMEZONE,
      weekday: 'long'
    }).format(now);

    return {
      iso: iso,
      dateYmd: dateYmd,
      timeHm: timeHm,
      timeHms: timeHms,
      year: Number(year),
      month: Number(month),
      day: Number(day),
      hour: Number(hourStr),
      minute: Number(minuteStr),
      second: Number(secondStr),
      weekday: weekday,
      formattedDate: formatDateWib(iso, false),
      formattedDateWithDay: formatDateWib(iso, true),
      formattedTime: timeHms + ' WIB'
    };
  }

  /**
   * Menentukan tema papan waktu launcher WIB (MASTER_BLUEPRINT 2.1):
   * 04:00 - 10:59 pagi | 11:00 - 14:59 siang | 15:00 - 17:59 sore | 18:00 - 03:59 malam
   */
  function getTimeThemeWib() {
    const h = nowWib().hour;
    if (h >= 4 && h <= 10) {
      return { theme: 'pagi', greeting: 'Selamat Pagi' };
    }
    if (h >= 11 && h <= 14) {
      return { theme: 'siang', greeting: 'Selamat Siang' };
    }
    if (h >= 15 && h <= 17) {
      return { theme: 'sore', greeting: 'Selamat Sore' };
    }
    return { theme: 'malam', greeting: 'Selamat Malam' };
  }

  /* ==========================================================================
     9. GPS & HAVERSINE METER
     ========================================================================== */

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = function (deg) {
      return (Number(deg) * Math.PI) / 180;
    };

    const p1 = toRad(lat1);
    const p2 = toRad(lat2);
    const dLat = toRad(Number(lat2) - Number(lat1));
    const dLng = toRad(Number(lng2) - Number(lng1));

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 10) / 10;
  }

  function getCurrentGps(timeoutMs) {
    const limit = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 12000;

    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) {
        reject(
          createAppError(
            'GPS_UNSUPPORTED',
            'Browser atau perangkat ini tidak mendukung fitur lokasi GPS.'
          )
        );
        return;
      }

      if (global.isSecureContext === false && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
        reject(
          createAppError(
            'GPS_INSECURE_CONTEXT',
            'Akses GPS wajib dibuka melalui alamat HTTPS agar lokasi perangkat terbaca.'
          )
        );
        return;
      }

      navigator.geolocation.getCurrentPosition(
        function (pos) {
          const coords = pos.coords || {};
          resolve({
            lat: Number(Number(coords.latitude).toFixed(6)),
            lng: Number(Number(coords.longitude).toFixed(6)),
            accuracy: Math.round(Number(coords.accuracy) || 0),
            timestamp: pos.timestamp || Date.now()
          });
        },
        function (err) {
          let code = 'GPS_UNKNOWN';
          let message = 'Gagal membaca lokasi GPS. Silakan coba beberapa saat lagi.';

          if (err) {
            if (err.code === 1) {
              code = 'GPS_PERMISSION_DENIED';
              message =
                'Izin akses lokasi ditolak. Mohon izinkan akses Lokasi/GPS untuk situs ini pada pengaturan browser Anda, lalu muat ulang.';
            } else if (err.code === 2) {
              code = 'GPS_POSITION_UNAVAILABLE';
              message =
                'Sinyal GPS tidak tersedia. Pastikan fitur Lokasi (GPS) di HP sudah aktif dan coba berpindah ke area lebih terbuka.';
            } else if (err.code === 3) {
              code = 'GPS_TIMEOUT';
              message =
                'Waktu pencarian lokasi GPS habis (' +
                Math.round(limit / 1000) +
                ' detik). Pastikan GPS aktif di area terbuka, lalu tekan tombol muat ulang lokasi.';
            }
          }

          reject(createAppError(code, message));
        },
        {
          enableHighAccuracy: true,
          timeout: limit,
          maximumAge: 0
        }
      );
    });
  }

  /* ==========================================================================
     10. MEDIA, KOMPRESI GAMBAR, BASE64 & KAMERA 3:4 / SCANNER SURAT
     ========================================================================== */

  function estimateBase64SizeKb(base64Str) {
    if (!base64Str) return 0;
    const bytes = Math.ceil((base64Str.length * 3) / 4);
    return Math.max(1, Math.round(bytes / 1024));
  }

  function stripDataUrlPrefix(dataUrl) {
    const idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  }

  function fileToBase64Checked(file, maxMb) {
    const limitMb = typeof maxMb === 'number' && maxMb > 0 ? maxMb : CONFIG.MAX_UPLOAD_MB;
    const maxBytes = limitMb * 1024 * 1024;

    return new Promise(function (resolve, reject) {
      if (!file) {
        reject(createAppError('E_VALIDATION', 'Berkas belum dipilih.'));
        return;
      }

      if (file.size > maxBytes) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
        reject(
          createAppError(
            'E_PAYLOAD_TOO_LARGE',
            'Ukuran berkas terlalu besar (' +
              sizeMb +
              ' MB). Batas maksimal unggah langsung adalah ' +
              limitMb +
              ' MB. Silakan perkecil berkas atau gunakan opsi Tautan Google Drive.'
          )
        );
        return;
      }

      const reader = new FileReader();
      reader.onload = function () {
        const dataUrl = String(reader.result || '');
        const base64 = stripDataUrlPrefix(dataUrl);
        resolve({
          base64: base64,
          dataUrl: dataUrl,
          mime: file.type || 'application/octet-stream',
          name: file.name || 'berkas',
          sizeKb: Math.max(1, Math.round(file.size / 1024)),
          sizeBytes: file.size
        });
      };
      reader.onerror = function () {
        reject(createAppError('E_FILE_READ', 'Gagal membaca berkas dari perangkat Anda.'));
      };
      reader.readAsDataURL(file);
    });
  }

  function compressImageFile(file, maxW, quality) {
    const targetMaxW = typeof maxW === 'number' && maxW > 0 ? maxW : 1280;
    const targetQuality = typeof quality === 'number' && quality > 0 && quality <= 1 ? quality : 0.72;

    return new Promise(function (resolve, reject) {
      if (!file) {
        reject(createAppError('E_VALIDATION', 'Berkas gambar belum dipilih.'));
        return;
      }

      if (file.type && file.type.indexOf('image/') !== 0) {
        reject(createAppError('E_VALIDATION', 'Berkas yang dipilih bukan gambar yang valid.'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = function () {
        reject(createAppError('E_FILE_READ', 'Gagal membaca berkas gambar.'));
      };
      reader.onload = function () {
        const img = new Image();
        img.onerror = function () {
          reject(createAppError('E_IMAGE_DECODE', 'Gambar tidak dapat diproses. Pastikan format JPG/PNG/WebP.'));
        };
        img.onload = function () {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;

          if (w > targetMaxW) {
            h = Math.round((h * targetMaxW) / w);
            w = targetMaxW;
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);

          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          let q = targetQuality;
          let dataUrl = canvas.toDataURL('image/jpeg', q);
          let base64 = stripDataUrlPrefix(dataUrl);
          let sizeKb = estimateBase64SizeKb(base64);

          // Jika masih melebihi batas MAX_UPLOAD_MB, turunkan kualitas otomatis
          const maxKb = CONFIG.MAX_UPLOAD_MB * 1024;
          if (sizeKb > maxKb) {
            q = Math.max(0.45, q - 0.22);
            dataUrl = canvas.toDataURL('image/jpeg', q);
            base64 = stripDataUrlPrefix(dataUrl);
            sizeKb = estimateBase64SizeKb(base64);
          }

          if (sizeKb > maxKb) {
            reject(
              createAppError(
                'E_PAYLOAD_TOO_LARGE',
                'Hasil kompresi gambar masih melebihi ' + CONFIG.MAX_UPLOAD_MB + ' MB. Gunakan gambar beresolusi lebih kecil.'
              )
            );
            return;
          }

          resolve({
            base64: base64,
            dataUrl: dataUrl,
            mime: 'image/jpeg',
            sizeKb: sizeKb,
            width: canvas.width,
            height: canvas.height
          });
        };
        img.src = String(reader.result || '');
      };

      reader.readAsDataURL(file);
    });
  }

  /**
   * Menangkap frame video kamera dengan crop tepat tengah rasio ratioW:ratioH (default 3:4).
   * Bila scanFilter=true, menerapkan filter kontras tinggi hitam-putih/cerah untuk scanner surat.
   * Mengembalikan Promise<{ blob, base64, dataUrl, mime, sizeKb, width, height }>.
   */
  function captureCanvasBlob(videoEl, ratioW, ratioH, quality, scanFilter) {
    const rW = typeof ratioW === 'number' && ratioW > 0 ? ratioW : 3;
    const rH = typeof ratioH === 'number' && ratioH > 0 ? ratioH : 4;
    const q = typeof quality === 'number' && quality > 0 && quality <= 1 ? quality : 0.78;
    const applyScan = Boolean(scanFilter);

    return new Promise(function (resolve, reject) {
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
        reject(
          createAppError(
            'E_CAMERA_NOT_READY',
            'Kamera belum siap. Tunggu tampilan kamera muncul sebelum memotret.'
          )
        );
        return;
      }

      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      const targetRatio = rW / rH;
      const srcRatio = vw / vh;

      let sx = 0;
      let sy = 0;
      let cropW = vw;
      let cropH = vh;

      if (srcRatio > targetRatio) {
        // Sumber terlalu lebar -> crop kiri-kanan di tengah
        cropH = vh;
        cropW = vh * targetRatio;
        sx = (vw - cropW) / 2;
      } else {
        // Sumber terlalu tinggi -> crop atas-bawah di tengah
        cropW = vw;
        cropH = vw / targetRatio;
        sy = (vh - cropH) / 2;
      }

      const maxOutW = applyScan ? 1080 : 900;
      const outW = Math.min(Math.round(cropW), maxOutW);
      const outH = Math.round(outW / targetRatio);

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, outW);
      canvas.height = Math.max(1, outH);

      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoEl, sx, sy, cropW, cropH, 0, 0, outW, outH);

      if (applyScan) {
        try {
          const imgData = ctx.getImageData(0, 0, outW, outH);
          const pixels = imgData.data;
          // Filter dokumen: konversi grayscale + peningkatan kontras & pencerahan kertas
          const contrast = 1.48;
          const brightness = 16;
          for (let i = 0; i < pixels.length; i += 4) {
            const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
            let adj = (lum - 128) * contrast + 128 + brightness;
            if (adj > 225) adj = 255;
            if (adj < 28) adj = 12;
            const clamped = Math.max(0, Math.min(255, Math.round(adj)));
            pixels[i] = clamped;
            pixels[i + 1] = clamped;
            pixels[i + 2] = clamped;
          }
          ctx.putImageData(imgData, 0, 0);
        } catch (_err) {
          // Jika gagal olah piksel, tetap lanjut dengan tangkapan normal
        }
      }

      const dataUrl = canvas.toDataURL('image/jpeg', q);
      const base64 = stripDataUrlPrefix(dataUrl);
      const sizeKb = estimateBase64SizeKb(base64);

      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(
          function (blob) {
            resolve({
              blob: blob,
              base64: base64,
              dataUrl: dataUrl,
              mime: 'image/jpeg',
              sizeKb: sizeKb,
              width: outW,
              height: outH
            });
          },
          'image/jpeg',
          q
        );
      } else {
        // Fallback manual Blob jika browser lama tidak punya canvas.toBlob
        const binStr = atob(base64);
        const len = binStr.length;
        const arr = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          arr[i] = binStr.charCodeAt(i);
        }
        resolve({
          blob: new Blob([arr], { type: 'image/jpeg' }),
          base64: base64,
          dataUrl: dataUrl,
          mime: 'image/jpeg',
          sizeKb: sizeKb,
          width: outW,
          height: outH
        });
      }
    });
  }

  /* ==========================================================================
     11. AUDIO SINTETIS WEB AUDIO API (TANPA FILE MP3 EKSTERNAL)
     ========================================================================== */

  function getAudioContext() {
    const Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return null;
    if (!_audioCtx) {
      _audioCtx = new Ctx();
    }
    if (_audioCtx.state === 'suspended' && typeof _audioCtx.resume === 'function') {
      _audioCtx.resume().catch(function () {});
    }
    return _audioCtx;
  }

  function scheduleTone(ctx, freqStart, freqEnd, startOffset, duration, waveType, peakGain) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + startOffset;
    const t1 = t0 + duration;

    osc.type = waveType || 'sine';
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t1);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain || 0.08, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t1 + 0.01);
  }

  /**
   * Memainkan bunyi umpan balik sintetis ('click' | 'ok' | 'warn' | 'err').
   * Aman bila AudioContext belum diizinkan oleh kebijakan autoplay browser.
   */
  function playSound(type) {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const kind = String(type || 'click').toLowerCase();
      if (kind === 'click') {
        scheduleTone(ctx, 640, 420, 0, 0.045, 'triangle', 0.055);
      } else if (kind === 'ok') {
        scheduleTone(ctx, 523.25, 523.25, 0, 0.09, 'sine', 0.075);
        scheduleTone(ctx, 783.99, 880, 0.085, 0.14, 'sine', 0.08);
      } else if (kind === 'warn') {
        scheduleTone(ctx, 440, 440, 0, 0.09, 'triangle', 0.07);
        scheduleTone(ctx, 440, 392, 0.12, 0.11, 'triangle', 0.065);
      } else if (kind === 'err') {
        scheduleTone(ctx, 300, 240, 0, 0.12, 'sawtooth', 0.05);
        scheduleTone(ctx, 220, 165, 0.13, 0.16, 'sawtooth', 0.05);
      }
    } catch (_err) {
      // Aman diabaikan bila browser memblokir audio sebelum gestur pengguna
    }
  }

  /* ==========================================================================
     12. KOMPONEN UI GLOBAL (TOAST, CONFIRM DIALOG, SYNC BADGE, PTR, PWA, HEADER)
     ========================================================================== */

  function ensureToastStack() {
    let stack = document.querySelector('.toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(message, type, durationMs) {
    const stack = ensureToastStack();
    const kind = String(type || 'info').toLowerCase();
    const ms = typeof durationMs === 'number' && durationMs > 0 ? durationMs : 3500;

    const el = document.createElement('div');
    let variantClass = '';
    if (kind === 'ok' || kind === 'success') variantClass = ' toast-ok';
    else if (kind === 'warn' || kind === 'warning') variantClass = ' toast-warn';
    else if (kind === 'err' || kind === 'error') variantClass = ' toast-err';

    el.className = 'toast' + variantClass;
    el.innerHTML =
      '<span>' + escapeHtml(message) + '</span>' +
      '<button type="button" class="btn-ghost" aria-label="Tutup notifikasi" style="color:#fff;border:none;background:transparent;font-weight:800;padding:4px 6px;cursor:pointer;font-size:1rem;line-height:1;">&times;</button>';

    let removed = false;
    function dismiss() {
      if (removed) return;
      removed = true;
      el.classList.add('is-leaving');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 210);
    }

    const closeBtn = el.querySelector('button');
    if (closeBtn) {
      closeBtn.addEventListener('click', dismiss);
    }
    el.addEventListener('click', dismiss);

    // Batasi maksimal 3 toast sekaligus agar layar tetap lega
    while (stack.children.length >= 3) {
      stack.removeChild(stack.firstChild);
    }

    stack.appendChild(el);
    setTimeout(dismiss, ms);
    return dismiss;
  }

  /**
   * Dialog konfirmasi modal aksesibel.
   * @param {{ title?: string, message?: string, confirmText?: string, cancelText?: string, danger?: boolean }} opts
   * @returns {Promise<boolean>}
   */
  function confirmDialog(opts) {
    const options = opts || {};
    const title = options.title || 'Konfirmasi Tindakan';
    const message = options.message || 'Apakah Anda yakin ingin melanjutkan?';
    const confirmText = options.confirmText || 'Ya, Lanjutkan';
    const cancelText = options.cancelText || 'Batal';
    const isDanger = Boolean(options.danger);

    return new Promise(function (resolve) {
      const backdrop = document.createElement('div');
      backdrop.className = 'sheet-backdrop';

      const dialog = document.createElement('div');
      dialog.className = 'modal-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', title);

      dialog.innerHTML =
        '<div class="sheet-header">' +
          '<div class="sheet-title">' + escapeHtml(title) + '</div>' +
          '<button type="button" class="btn btn-ghost btn-icon" data-confirm-cancel aria-label="Tutup">&times;</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<p style="color:var(--text-main);line-height:1.55;">' + escapeHtml(message) + '</p>' +
        '</div>' +
        '<div class="sheet-footer">' +
          '<button type="button" class="btn btn-secondary" data-confirm-cancel>' + escapeHtml(cancelText) + '</button>' +
          '<button type="button" class="btn ' + (isDanger ? 'btn-danger' : 'btn-primary') + '" data-confirm-ok>' + escapeHtml(confirmText) + '</button>' +
        '</div>';

      document.body.appendChild(backdrop);
      document.body.appendChild(dialog);

      // Paksa reflow sebelum membuka agar transisi halus
      requestAnimationFrame(function () {
        backdrop.classList.add('is-open');
        dialog.classList.add('is-open');
      });

      let settled = false;
      function cleanup(result) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        backdrop.classList.remove('is-open');
        dialog.classList.remove('is-open');
        setTimeout(function () {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
        }, 230);
        resolve(result);
      }

      function onKeyDown(ev) {
        if (ev.key === 'Escape') {
          cleanup(false);
        }
      }

      document.addEventListener('keydown', onKeyDown);
      backdrop.addEventListener('click', function () {
        cleanup(false);
      });

      const cancelBtns = dialog.querySelectorAll('[data-confirm-cancel]');
      for (let i = 0; i < cancelBtns.length; i++) {
        cancelBtns[i].addEventListener('click', function () {
          playSound('click');
          cleanup(false);
        });
      }

      const okBtn = dialog.querySelector('[data-confirm-ok]');
      if (okBtn) {
        okBtn.addEventListener('click', function () {
          playSound('click');
          cleanup(true);
        });
        setTimeout(function () {
          okBtn.focus();
        }, 60);
      }
    });
  }

  /**
   * Memperbarui tampilan badge status sinkronisasi (#sync-badge / [data-sync-badge]).
   * @param {'SYNCING'|'SYNCED'|'OFFLINE'|'ERROR'} state
   */
  function updateSyncBadge(state) {
    const normalized = String(state || 'SYNCED').toUpperCase();
    _syncState = normalized;

    const badges = document.querySelectorAll('#sync-badge, [data-sync-badge]');
    if (!badges.length) return;

    let cls = 'is-synced';
    let label = 'Tersinkron';

    if (normalized === 'SYNCING') {
      cls = 'is-syncing';
      label = _pendingCount > 0 ? 'Menyinkron (' + _pendingCount + ')' : 'Menyinkronkan';
    } else if (normalized === 'OFFLINE') {
      cls = 'is-offline';
      label = _pendingCount > 0 ? 'Offline (' + _pendingCount + ')' : 'Offline';
    } else if (normalized === 'ERROR') {
      cls = 'is-error';
      label = _pendingCount > 0 ? 'Tertunda (' + _pendingCount + ')' : 'Gagal Sinkron';
    }

    for (let i = 0; i < badges.length; i++) {
      const el = badges[i];
      el.classList.remove('is-synced', 'is-syncing', 'is-offline', 'is-error');
      el.classList.add(cls);
      el.innerHTML =
        '<span class="sync-dot" aria-hidden="true"></span>' +
        '<span>' + escapeHtml(label) + '</span>';
    }
  }

  /**
   * Pull-to-refresh ringan untuk perangkat mobile pada container konten.
   * @param {HTMLElement|string} containerEl
   * @param {Function} onRefresh
   * @returns {Function} cleanup handler
   */
  function setupPullToRefresh(containerEl, onRefresh) {
    const target =
      typeof containerEl === 'string'
        ? document.querySelector(containerEl)
        : containerEl || document.querySelector('.app-main');

    if (!target || typeof onRefresh !== 'function') {
      return function () {};
    }

    let indicator = target.querySelector('.ptr-indicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'ptr-indicator';
      indicator.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Tarik untuk menyegarkan...</span>';
      target.insertBefore(indicator, target.firstChild);
    }

    let startY = 0;
    let pulling = false;
    let triggered = false;
    let refreshing = false;
    const THRESHOLD = 68;

    function isAtTop() {
      return (global.scrollY || document.documentElement.scrollTop || 0) <= 0 && target.scrollTop <= 0;
    }

    function onTouchStart(ev) {
      if (refreshing || !ev.touches || ev.touches.length !== 1) return;
      if (!isAtTop()) return;
      startY = ev.touches[0].clientY;
      pulling = true;
      triggered = false;
    }

    function onTouchMove(ev) {
      if (!pulling || refreshing || !ev.touches || ev.touches.length !== 1) return;
      const deltaY = ev.touches[0].clientY - startY;
      if (deltaY > 18 && isAtTop()) {
        indicator.classList.add('is-visible');
        if (deltaY >= THRESHOLD) {
          triggered = true;
          indicator.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Lepas untuk menyinkronkan...</span>';
        } else {
          triggered = false;
          indicator.innerHTML = '<span>Tarik ke bawah untuk menyegarkan...</span>';
        }
      } else if (deltaY <= 0) {
        indicator.classList.remove('is-visible');
        pulling = false;
      }
    }

    async function onTouchEnd() {
      if (!pulling) return;
      pulling = false;

      if (!triggered || refreshing) {
        indicator.classList.remove('is-visible');
        return;
      }

      refreshing = true;
      indicator.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Menyinkronkan data...</span>';
      playSound('click');

      try {
        await Promise.resolve(onRefresh());
      } catch (_err) {
        // Error ditangani oleh callback atau request()
      } finally {
        refreshing = false;
        triggered = false;
        setTimeout(function () {
          indicator.classList.remove('is-visible');
        }, 280);
      }
    }

    target.addEventListener('touchstart', onTouchStart, { passive: true });
    target.addEventListener('touchmove', onTouchMove, { passive: true });
    target.addEventListener('touchend', onTouchEnd, { passive: true });

    return function cleanup() {
      target.removeEventListener('touchstart', onTouchStart);
      target.removeEventListener('touchmove', onTouchMove);
      target.removeEventListener('touchend', onTouchEnd);
    };
  }

  /**
   * Menghubungkan tombol instalasi PWA dengan event beforeinstallprompt.
   * @param {HTMLElement|string} buttonEl
   */
  function registerPwaInstall(buttonEl) {
    const btn = typeof buttonEl === 'string' ? document.querySelector(buttonEl) : buttonEl;
    if (!btn) return;

    _installBtnRef = btn;

    const isStandalone =
      (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches) ||
      global.navigator.standalone === true;

    if (isStandalone) {
      btn.classList.add('hidden');
      return;
    }

    if (_deferredInstallPrompt) {
      btn.classList.remove('hidden');
      btn.removeAttribute('aria-hidden');
    } else {
      btn.classList.add('hidden');
    }

    if (btn.dataset.pwaBound === '1') return;
    btn.dataset.pwaBound = '1';

    btn.addEventListener('click', async function () {
      playSound('click');
      if (!_deferredInstallPrompt) {
        toast('Untuk memasang di iOS/browser ini, buka menu Bagikan lalu pilih "Tambahkan ke Layar Utama".', 'info', 4800);
        return;
      }

      try {
        _deferredInstallPrompt.prompt();
        const choice = await _deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          btn.classList.add('hidden');
        }
        _deferredInstallPrompt = null;
      } catch (_err) {
        toast('Dialog instalasi belum tersedia saat ini.', 'warn');
      }
    });
  }

  /**
   * Merender header identitas resmi SIGMA R-2 + subjudul + logo + badge sinkronisasi + tombol kembali/pengaturan/logout.
   * @param {Object} [opts={}]
   */
  function renderHeader(opts) {
    const options = opts || {};
    const moduleTitle = options.moduleTitle || '';
    const subtitle = options.subtitle || CONFIG.APP_SUBTITLE;
    const showBack = options.showBack !== false;
    const backHref = options.backHref || './index.html';
    const lockOnBack = options.lockOnBack !== false;
    const showSettings = Boolean(options.showSettings);
    const showLogout = Boolean(options.showLogout);
    const showSync = options.showSync !== false;

    const headerEl = document.createElement('header');
    headerEl.className = 'app-header no-print';

    const backSvg =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M15 18l-6-6 6-6"/></svg>';

    const settingsSvg =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

    const logoutSvg =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

    headerEl.innerHTML =
      '<div class="app-header-inner">' +
        '<div class="app-brand">' +
          (showBack
            ? '<button type="button" class="btn btn-outline btn-icon" data-header-back title="Kembali ke Beranda" aria-label="Kembali ke Beranda">' +
                backSvg +
              '</button>'
            : '') +
          '<img class="app-brand-logo" src="' + escapeHtml(ASSETS.LOGO_SIGMA) + '" alt="Logo SIGMA R-2" />' +
          '<div class="app-brand-text">' +
            '<div class="app-title-row">' +
              '<span class="app-title">' + escapeHtml(CONFIG.APP_NAME) + '</span>' +
              (moduleTitle ? '<span class="app-module-tag">' + escapeHtml(moduleTitle) + '</span>' : '') +
            '</div>' +
            '<div class="app-subtitle">' + escapeHtml(subtitle) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="app-header-actions">' +
          (showSync
            ? '<button type="button" id="sync-badge" class="sync-badge is-synced" data-sync-badge title="Ketuk untuk sinkronisasi manual" aria-label="Status sinkronisasi">' +
                '<span class="sync-dot" aria-hidden="true"></span><span>Tersinkron</span>' +
              '</button>'
            : '') +
          (showSettings
            ? '<a href="./pengaturan.html" class="btn btn-outline btn-icon" title="Pengaturan Ketua" aria-label="Pengaturan Ketua">' +
                settingsSvg +
              '</a>'
            : '') +
          (showLogout
            ? '<button type="button" class="btn btn-danger-soft btn-icon" data-header-logout title="Kunci / Keluar Sesi" aria-label="Kunci atau keluar sesi">' +
                logoutSvg +
              '</button>'
            : '') +
        '</div>' +
      '</div>';

    const logoImg = headerEl.querySelector('.app-brand-logo');
    if (logoImg) {
      bindImgFallback(logoImg, 'LOGO_SIGMA');
    }

    const backBtn = headerEl.querySelector('[data-header-back]');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        playSound('click');
        if (lockOnBack) {
          clearSession();
          stopIdleWatcher();
        }
        if (typeof options.onBack === 'function') {
          options.onBack();
        } else {
          global.location.href = backHref;
        }
      });
    }

    const syncBtn = headerEl.querySelector('#sync-badge');
    if (syncBtn) {
      syncBtn.addEventListener('click', async function () {
        playSound('click');
        if (typeof options.onSyncClick === 'function') {
          options.onSyncClick();
          return;
        }
        try {
          await flushOutbox();
          const scopes = Array.isArray(_activePageOptions.syncScopes) ? _activePageOptions.syncScopes : [];
          if (scopes.length > 0 && getSession()) {
            await smartSync(scopes, false);
          }
          toast('Sinkronisasi selesai.', 'ok', 2200);
        } catch (err) {
          toast((err && err.message) || 'Sinkronisasi belum berhasil.', 'warn');
        }
      });
    }

    const logoutBtn = headerEl.querySelector('[data-header-logout]');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async function () {
        playSound('click');
        const confirmed = await confirmDialog({
          title: 'Kunci & Keluar Sesi?',
          message: 'Sesi aktif pada halaman ini akan dikunci. Anda perlu memasukkan kode akses kembali untuk masuk.',
          confirmText: 'Ya, Kunci Sesi',
          cancelText: 'Batal',
          danger: true
        });
        if (!confirmed) return;

        clearSession();
        stopIdleWatcher();
        if (typeof options.onLogout === 'function') {
          options.onLogout();
        } else {
          setAuthLockDom(true);
          dispatchAppEvent('sigma:idle-lock', { reason: 'MANUAL_LOGOUT' });
          toast('Sesi berhasil dikunci.', 'ok');
        }
      });
    }

    const target =
      typeof options.target === 'string'
        ? document.querySelector(options.target)
        : options.target;

    if (target) {
      target.innerHTML = '';
      target.appendChild(headerEl);
    } else {
      const existingHeader = document.querySelector('header.app-header');
      if (existingHeader && existingHeader.parentNode) {
        existingHeader.parentNode.replaceChild(headerEl, existingHeader);
      } else {
        document.body.insertBefore(headerEl, document.body.firstChild);
      }
    }

    updateSyncBadge(_syncState);
    return headerEl;
  }

  /* ==========================================================================
     13. SERVICE WORKER & INISIALISASI HALAMAN MPA (init)
     ========================================================================== */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      return;
    }

    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch(function () {
        // Kegagalan SW non-fatal agar aplikasi tetap berjalan normal
      });
  }

  function startSmartSyncLoop(syncScopes) {
    if (_syncTimerId) {
      clearInterval(_syncTimerId);
      _syncTimerId = null;
    }

    const scopes = Array.isArray(syncScopes) ? syncScopes : [];
    if (scopes.length === 0) return;

    _syncTimerId = setInterval(function () {
      if (document.visibilityState !== 'visible') return;
      if (!navigator.onLine) {
        updateSyncBadge('OFFLINE');
        return;
      }

      // Hanya jalankan smartSync jika ada sesi aktif atau halaman publik
      const needsAuth = Boolean(_activePageOptions.requireIdleLock || _activePageOptions.requireAuth);
      if (needsAuth && !getSession()) return;

      flushOutbox()
        .then(function () {
          return smartSync(scopes, false);
        })
        .catch(function () {
          // Kegagalan background sync tidak mengganggu aktivitas pengguna
        });
    }, CONFIG.SYNC_INTERVAL_MS);
  }

  let _networkListenersBound = false;

  function bindNetworkListeners() {
    if (_networkListenersBound) return;
    _networkListenersBound = true;

    global.addEventListener('online', function () {
      toast('Koneksi internet kembali tersambung. Menyinkronkan data...', 'ok', 2800);
      updateSyncBadge('SYNCING');
      flushOutbox()
        .then(function () {
          const scopes = Array.isArray(_activePageOptions.syncScopes) ? _activePageOptions.syncScopes : [];
          if (scopes.length > 0 && (!_activePageOptions.requireIdleLock || getSession())) {
            return smartSync(scopes, false);
          }
          return null;
        })
        .catch(function () {});
    });

    global.addEventListener('offline', function () {
      updateSyncBadge('OFFLINE');
      toast('Perangkat offline. Perubahan baru akan disimpan ke antrean lokal.', 'warn', 3800);
    });
  }

  /**
   * Inisialisasi inti setiap halaman MPA SIGMA R-2.
   * @param {Object} [pageOptions={}]
   *   - syncScopes?: string[]
   *   - requireIdleLock?: boolean
   *   - idleTimeoutMs?: number
   *   - onLock?: Function
   *   - header?: Object (bila ingin otomatis memanggil renderHeader)
   *   - registerSw?: boolean (default true)
   */
  async function init(pageOptions) {
    _activePageOptions = pageOptions || {};

    // 1. Buka IndexedDB & hitung antrean tertunda
    await openDb();
    try {
      const queued = await dbGetAll('sync_queue');
      _pendingCount = queued.length;
    } catch (_err) {
      _pendingCount = 0;
    }

    // 2. Render header opsional bila diminta lewat pageOptions.header
    if (_activePageOptions.header) {
      renderHeader(_activePageOptions.header);
    }

    // 3. Ikat fallback otomatis pada gambar yang memiliki atribut data-fallback
    const fallbackImgs = document.querySelectorAll('img[data-fallback]');
    for (let i = 0; i < fallbackImgs.length; i++) {
      bindImgFallback(fallbackImgs[i], fallbackImgs[i].getAttribute('data-fallback'));
    }

    // 4. Daftarkan Service Worker
    if (_activePageOptions.registerSw !== false) {
      registerServiceWorker();
    }

    // 5. Pasang listener online/offline & perbarui badge awal
    bindNetworkListeners();
    updateSyncBadge(navigator.onLine ? (_pendingCount > 0 ? 'SYNCING' : 'SYNCED') : 'OFFLINE');

    // 6. Aktifkan Idle Lock 5 menit bila diminta halaman terproteksi
    if (_activePageOptions.requireIdleLock === true) {
      startIdleWatcher(
        _activePageOptions.idleTimeoutMs || CONFIG.IDLE_TIMEOUT_MS,
        _activePageOptions.onLock
      );
    }

    // 7. Lanjutkan antrean outbox MPA secara otomatis di latar belakang
    if (navigator.onLine && _pendingCount > 0) {
      flushOutbox().catch(function () {});
    }

    // 8. Aktifkan interval Smart Sync 5 menit (aktif hanya saat tab visible & online)
    if (Array.isArray(_activePageOptions.syncScopes) && _activePageOptions.syncScopes.length > 0) {
      startSmartSyncLoop(_activePageOptions.syncScopes);
    }

    return {
      online: navigator.onLine,
      pendingOutbox: _pendingCount,
      session: getSession()
    };
  }

  /* ==========================================================================
     14. EKSPOR TUNGGAL: window.AppCore
     ========================================================================== */

  global.AppCore = {
    // Konfigurasi & Aset
    CONFIG: CONFIG,
    ASSETS: ASSETS,
    bindImgFallback: bindImgFallback,

    // IndexedDB Wrapper
    openDb: openDb,
    dbGet: dbGet,
    dbPut: dbPut,
    dbGetAll: dbGetAll,
    dbDelete: dbDelete,
    dbClear: dbClear,

    // Komunikasi API, Outbox & Smart Sync
    uuid: uuid,
    request: request,
    enqueueMutation: enqueueMutation,
    flushOutbox: flushOutbox,
    smartSync: smartSync,
    init: init,

    // Auth, Sesi & Idle Lock 5 Menit
    getSession: getSession,
    saveSession: saveSession,
    clearSession: clearSession,
    requireAuth: requireAuth,
    startIdleWatcher: startIdleWatcher,
    stopIdleWatcher: stopIdleWatcher,
    resetIdleTimer: resetIdleTimer,

    // Keamanan DOM & Formatter WIB
    escapeHtml: escapeHtml,
    sanitizeRichHtml: sanitizeRichHtml,
    formatRupiah: formatRupiah,
    formatDateWib: formatDateWib,
    nowWib: nowWib,
    getTimeThemeWib: getTimeThemeWib,

    // GPS & Media / Kamera
    haversineMeters: haversineMeters,
    getCurrentGps: getCurrentGps,
    compressImageFile: compressImageFile,
    fileToBase64Checked: fileToBase64Checked,
    captureCanvasBlob: captureCanvasBlob,

    // Audio, Notifikasi & Komponen UI Global
    playSound: playSound,
    toast: toast,
    confirmDialog: confirmDialog,
    updateSyncBadge: updateSyncBadge,
    setupPullToRefresh: setupPullToRefresh,
    registerPwaInstall: registerPwaInstall,
    renderHeader: renderHeader
  };
})(window);