/**
 * ============================================================================
 * SIGMA R-2 : Sistem Integrasi Guru Matematika Rayon 2
 * Core Engine: Config, Assets Fallback, IndexedDB, Delta Sync, Auth, Utilities
 * Versi Hardened (Batch 1B Code Review)
 * ============================================================================
 */

const CONFIG = {
  GAS_URL: "https://script.google.com/macros/s/AKfycbxv0wU4_GbfaabBomwzNSgK3vRCpcEZ1w6vU02UlCiPlAjaPxqaI6-cOtjCmzu0jys1/exec",
  APP_VERSION: "1.0.1",
  IDLE_TIMEOUT_MS: 5 * 60 * 1000,
  SESSION_MAX_AGE_MS: 24 * 60 * 60 * 1000,
  REQUEST_TIMEOUT_MS: 25 * 1000,
  UPLOAD_TIMEOUT_MS: 60 * 1000,
  MAX_BATCH_OPS: 50,
  MAX_OUTBOX_ATTEMPTS: 5
};

const PUBLIC_PENGATURAN_KEYS = [
  "center_lat",
  "center_lng",
  "radius_meter",
  "lokasi_nama",
  "kegiatan_aktif",
  "iuran_bulanan",
  "kas_mulai_bulan",
  "akses_sekretaris",
  "akses_bendahara",
  "akses_pustaka",
  "akses_kehadiran",
  "last_surat_no"
];

const PRIVILEGED_SHEETS = [
  "KasKodeUnik",
  "LogKunjungan",
  "Surat",
  "Notulensi",
  "Keuangan",
  "KasLog",
  "KotakSaran",
  "DokumenUmum"
];

const ALL_DATA_SHEETS = [
  "Pengaturan",
  "DataGuru",
  "Informasi",
  "KotakSaran",
  "LogKunjungan",
  "Surat",
  "Notulensi",
  "DokumenUmum",
  "Keuangan",
  "KasLog",
  "KasKodeUnik",
  "Presensi"
];

const ASSETS = {
  LOGO_SIGMA: "./assets/logo-sigma-r2.png",
  MASKOT_SIGMA: "./assets/maskot-sigma-r2.png",
  LOGO_PEMKAB: "./assets/logo-pemkab.png",
  FALLBACK: {
    LOGO_SIGMA:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
          <rect width="120" height="120" rx="24" fill="#1B365D"/>
          <circle cx="60" cy="60" r="46" fill="none" stroke="#D4A017" stroke-width="4"/>
          <path d="M82 36H42L64 60L42 84H82" fill="none" stroke="#FFFDF5" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="60" y="106" text-anchor="middle" fill="#D4A017" font-family="Arial,sans-serif" font-size="11" font-weight="bold">R-2</text>
        </svg>`
      ),
    MASKOT_SIGMA:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
          <rect width="160" height="160" rx="32" fill="#FEF9E7" stroke="#EDE6D1" stroke-width="3"/>
          <polygon points="80,22 126,52 80,74 34,52" fill="#1B365D"/>
          <circle cx="80" cy="86" r="34" fill="#FFFFFF" stroke="#1B365D" stroke-width="4"/>
          <circle cx="68" cy="82" r="4" fill="#1B365D"/>
          <circle cx="92" cy="82" r="4" fill="#1B365D"/>
          <path d="M68 96 Q80 106 92 96" fill="none" stroke="#D4A017" stroke-width="4" stroke-linecap="round"/>
          <text x="80" y="142" text-anchor="middle" fill="#1B365D" font-family="Arial,sans-serif" font-size="13" font-weight="bold">SIGMA R-2</text>
        </svg>`
      ),
    LOGO_PEMKAB:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
          <path d="M22 18 H98 V64 C98 90 60 108 60 108 C60 108 22 90 22 64 Z" fill="#1B365D" stroke="#D4A017" stroke-width="5"/>
          <polygon points="60,30 66,46 83,46 69,56 74,72 60,62 46,72 51,56 37,46 54,46" fill="#D4A017"/>
          <text x="60" y="92" text-anchor="middle" fill="#FFFFFF" font-family="Arial,sans-serif" font-size="10" font-weight="bold">PANDEGLANG</text>
        </svg>`
      )
  }
};

// Pasang fallback gambar otomatis untuk setiap img[data-asset]
function bindAssetFallbacks(root = document) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const imgs = root.querySelectorAll("img[data-asset]");
  imgs.forEach((img) => {
    const key = img.getAttribute("data-asset");
    const fallbackSrc = ASSETS.FALLBACK[key] || ASSETS.FALLBACK.LOGO_SIGMA;

    const applyFallback = () => {
      if (img.dataset.fallbackApplied === "1") return;
      img.dataset.fallbackApplied = "1";
      img.src = fallbackSrc;
    };

    img.onerror = applyFallback;
    if (img.complete && img.naturalWidth === 0) {
      applyFallback();
    }
  });
}

// ============================================================================
// 1. SigmaDB : IndexedDB Wrapper (sheets, versions, outbox)
// ============================================================================
const SigmaDB = (() => {
  const DB_NAME = "SIGMA_R2_DB";
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        dbPromise = null;
        reject(new Error("IndexedDB tidak didukung di browser ini."));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains("sheets")) {
          db.createObjectStore("sheets", { keyPath: "name" });
        }
        if (!db.objectStoreNames.contains("versions")) {
          db.createObjectStore("versions", { keyPath: "name" });
        }
        if (!db.objectStoreNames.contains("outbox")) {
          db.createObjectStore("outbox", { keyPath: "queue_id" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error("Gagal membuka IndexedDB."));
      };
      request.onblocked = () => {
        console.warn("[SIGMA R-2] Pembukaan IndexedDB tertunda oleh tab lain.");
      };
    });
    return dbPromise;
  }

  async function runTx(storeName, mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let req;
      try {
        req = operation(store);
      } catch (opErr) {
        try {
          tx.abort();
        } catch (_) {}
        reject(opErr);
        return;
      }
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error || new Error("Kesalahan transaksi IndexedDB."));
      tx.onabort = () => reject(tx.error || new Error("Transaksi IndexedDB dibatalkan."));
    });
  }

  return {
    open,

    async getSheet(sheetName) {
      const rec = await runTx("sheets", "readonly", (store) => store.get(sheetName));
      return rec && Array.isArray(rec.rows) ? rec.rows : [];
    },

    async setSheet(sheetName, rows) {
      return runTx("sheets", "readwrite", (store) =>
        store.put({
          name: sheetName,
          rows: Array.isArray(rows) ? rows : [],
          updated_at: Date.now()
        })
      );
    },

    async patchSheet(sheetName, updaterFn) {
      const db = await open();
      let asyncPromise = null;
      let syncResult = null;

      await new Promise((resolve, reject) => {
        const tx = db.transaction("sheets", "readwrite");
        const store = tx.objectStore("sheets");
        const getReq = store.get(sheetName);

        getReq.onsuccess = () => {
          const rec = getReq.result;
          const current = rec && Array.isArray(rec.rows) ? rec.rows : [];
          let out;
          try {
            out = updaterFn(current);
          } catch (err) {
            try {
              tx.abort();
            } catch (_) {}
            reject(err);
            return;
          }

          // Jika updaterFn mengembalikan Promise (async), simpan setelah await di luar tx
          if (out && typeof out.then === "function") {
            asyncPromise = out.then((resolved) => (Array.isArray(resolved) ? resolved : current));
            return;
          }

          const next = Array.isArray(out) ? out : current;
          syncResult = next;
          store.put({ name: sheetName, rows: next, updated_at: Date.now() });
        };

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Gagal memperbarui sheet lokal."));
        tx.onabort = () => reject(tx.error || new Error("Pembaruan sheet lokal dibatalkan."));
      });

      if (asyncPromise) {
        const nextAsync = await asyncPromise;
        await this.setSheet(sheetName, nextAsync);
        return nextAsync;
      }

      return syncResult;
    },

    async clearSheets(sheetNames) {
      const list = Array.isArray(sheetNames) ? sheetNames : [sheetNames];
      if (!list.length) return;
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("sheets", "readwrite");
        const store = tx.objectStore("sheets");
        list.forEach((name) => {
          if (name) store.delete(name);
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Gagal menghapus cache sheet."));
        tx.onabort = () => reject(tx.error || new Error("Hapus cache sheet dibatalkan."));
      });
    },

    async getVersion(sheetName) {
      const rec = await runTx("versions", "readonly", (store) => store.get(sheetName));
      return rec ? String(rec.version_ts || "") : "";
    },

    async getAllVersions() {
      const all = await runTx("versions", "readonly", (store) => store.getAll());
      const map = {};
      (all || []).forEach((item) => {
        if (item && item.name) map[item.name] = String(item.version_ts || "");
      });
      return map;
    },

    async setVersions(versionsObj) {
      if (!versionsObj || typeof versionsObj !== "object") return;
      const keys = Object.keys(versionsObj);
      if (!keys.length) return;
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("versions", "readwrite");
        const store = tx.objectStore("versions");
        keys.forEach((name) => {
          const ver = String(versionsObj[name] || "");
          if (ver) {
            store.put({ name, version_ts: ver });
          } else {
            store.delete(name);
          }
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan versi sinkronisasi."));
        tx.onabort = () => reject(tx.error || new Error("Simpan versi sinkronisasi dibatalkan."));
      });
    },

    async deleteVersions(sheetNames) {
      const list = Array.isArray(sheetNames) ? sheetNames : [sheetNames];
      if (!list.length) return;
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("versions", "readwrite");
        const store = tx.objectStore("versions");
        list.forEach((name) => {
          if (name) store.delete(name);
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Gagal menghapus versi sinkronisasi."));
        tx.onabort = () => reject(tx.error || new Error("Hapus versi sinkronisasi dibatalkan."));
      });
    },

    async clearSensitiveCache() {
      try {
        await this.clearSheets(PRIVILEGED_SHEETS);

        await this.patchSheet("DataGuru", (rows) =>
          rows.map((r) => (r && typeof r === "object" ? { ...r, nip: "" } : r))
        );

        await this.patchSheet("Presensi", (rows) =>
          rows.map((r) => {
            if (!r || typeof r !== "object") return r;
            const copy = { ...r, lat: "", lng: "" };
            if (String(copy.status || "").trim().toLowerCase() !== "hadir") {
              copy.keterangan = "";
            }
            return copy;
          })
        );

        await this.patchSheet("Informasi", (rows) =>
          rows.filter((r) => String((r && r.status) || "").trim().toLowerCase() === "tampil")
        );

        await this.patchSheet("Pengaturan", (rows) =>
          rows.filter((r) => r && PUBLIC_PENGATURAN_KEYS.includes(String(r.key || "").trim()))
        );

        // Reset semua versi agar login berikutnya wajib menarik data sesuai role baru
        await this.deleteVersions(ALL_DATA_SHEETS);
      } catch (err) {
        console.warn("[SIGMA R-2] Pembersihan cache sensitif dilewati:", err.message);
      }
    },

    async addOutbox(item) {
      if (!item || !item.queue_id) {
        throw new Error("Item outbox wajib memiliki queue_id.");
      }
      return runTx("outbox", "readwrite", (store) => store.put(item));
    },

    async updateOutboxItem(queueId, patchFn) {
      if (!queueId) return null;
      const db = await open();
      let updated = null;
      await new Promise((resolve, reject) => {
        const tx = db.transaction("outbox", "readwrite");
        const store = tx.objectStore("outbox");
        const req = store.get(queueId);
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur) return;
          updated = patchFn({ ...cur }) || cur;
          store.put(updated);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error("Gagal memperbarui outbox."));
        tx.onabort = () => reject(tx.error || new Error("Pembaruan outbox dibatalkan."));
      });
      return updated;
    },

    async getOutbox() {
      const items = await runTx("outbox", "readonly", (store) => store.getAll());
      return (items || []).sort((a, b) => (a.created_ms || 0) - (b.created_ms || 0));
    },

    async getPendingOutbox() {
      const all = await this.getOutbox();
      return all.filter((item) => item && item.status !== "failed");
    },

    async removeOutbox(queueId) {
      if (!queueId) return;
      return runTx("outbox", "readwrite", (store) => store.delete(queueId));
    },

    async countOutbox() {
      const pending = await this.getPendingOutbox();
      return pending.length;
    },

    async countFailedOutbox() {
      const all = await this.getOutbox();
      return all.filter((item) => item && item.status === "failed").length;
    }
  };
})();

// ============================================================================
// 2. SigmaAuth : Manajemen Sesi Per Modul & Auto-Lock Idle 5 Menit
// ============================================================================
const SigmaAuth = (() => {
  const PREFIX = "sigma_r2_session_";
  const ACTIVE_ROLE_KEY = "sigma_r2_active_role";
  const KNOWN_ROLES = ["ketua", "sekretaris", "bendahara", "pustaka", "kehadiran", "portal"];

  let idleTimer = null;
  let onLockHandler = null;
  let lastActivityTick = 0;
  let listenersBound = false;
  let initialIndexCleared = false;
  let lockInProgress = false;

  function getPageFileName() {
    const path = window.location.pathname || "";
    const seg = path.split("/").pop();
    return (seg || "index.html").toLowerCase();
  }

  function isSessionExpired(parsed) {
    if (!parsed || !parsed.authenticated) return true;
    const now = Date.now();
    const savedAt = Number(parsed.saved_at || 0);
    const lastActivity = Number(parsed.last_activity || savedAt || 0);

    if (savedAt > 0 && now - savedAt > CONFIG.SESSION_MAX_AGE_MS) {
      return true;
    }
    if (lastActivity > 0 && now - lastActivity > CONFIG.IDLE_TIMEOUT_MS) {
      return true;
    }
    return false;
  }

  function touchSessionActivity(role) {
    const cleanRole = String(role || "").toLowerCase();
    if (!cleanRole) return;
    try {
      const raw = sessionStorage.getItem(PREFIX + cleanRole);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.authenticated) return;
      parsed.last_activity = Date.now();
      sessionStorage.setItem(PREFIX + cleanRole, JSON.stringify(parsed));
    } catch (_) {}
  }

  function setSession(role, sessionData) {
    const cleanRole = String(role || "").toLowerCase();
    if (!cleanRole) return;
    const now = Date.now();
    const payload = {
      ...sessionData,
      role: cleanRole,
      saved_at: now,
      last_activity: now
    };
    sessionStorage.setItem(PREFIX + cleanRole, JSON.stringify(payload));
    sessionStorage.setItem(ACTIVE_ROLE_KEY, cleanRole);
    lastActivityTick = 0;
    resetIdleTimer();
  }

  function getSession(role) {
    const cleanRole = String(role || "").toLowerCase();
    if (!cleanRole) return null;
    try {
      const raw = sessionStorage.getItem(PREFIX + cleanRole);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (isSessionExpired(parsed)) {
        sessionStorage.removeItem(PREFIX + cleanRole);
        if (sessionStorage.getItem(ACTIVE_ROLE_KEY) === cleanRole) {
          sessionStorage.removeItem(ACTIVE_ROLE_KEY);
        }
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function getActiveSession() {
    const activeRole = sessionStorage.getItem(ACTIVE_ROLE_KEY);
    if (activeRole) {
      const s = getSession(activeRole);
      if (s) return s;
    }
    for (let i = 0; i < KNOWN_ROLES.length; i++) {
      const s = getSession(KNOWN_ROLES[i]);
      if (s) return s;
    }
    return null;
  }

  function clearSession(role, options = {}) {
    if (role) {
      const cleanRole = String(role).toLowerCase();
      sessionStorage.removeItem(PREFIX + cleanRole);
      if (sessionStorage.getItem(ACTIVE_ROLE_KEY) === cleanRole) {
        sessionStorage.removeItem(ACTIVE_ROLE_KEY);
      }
      if (!getActiveSession()) {
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
        if (!options.keepCache) {
          SigmaDB.clearSensitiveCache().catch(() => {});
        }
      }
    } else {
      clearAllSessions(options);
    }
  }

  function clearAllSessions(options = {}) {
    let hadSession = false;
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX)) {
        keysToRemove.push(k);
        hadSession = true;
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.removeItem(ACTIVE_ROLE_KEY);

    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }

    if (!options.keepCache && (hadSession || options.forceClearCache)) {
      SigmaDB.clearSensitiveCache().catch(() => {});
    }
  }

  function triggerLock(reason = "Sesi dikunci otomatis karena tidak ada aktivitas selama 5 menit.") {
    if (lockInProgress) return;
    lockInProgress = true;
    try {
      clearAllSessions({ forceClearCache: true });
      if (typeof SigmaUtils !== "undefined") {
        SigmaUtils.playSound("lock");
        SigmaUtils.showToast(reason, "warn", 4200);
      }
      window.dispatchEvent(new CustomEvent("sigma:session-locked", { detail: { reason } }));
      if (typeof onLockHandler === "function") {
        onLockHandler(reason);
      }
    } finally {
      setTimeout(() => {
        lockInProgress = false;
      }, 300);
    }
  }

  function checkExpiryNow() {
    const activeRole = sessionStorage.getItem(ACTIVE_ROLE_KEY);
    if (!activeRole) return;
    try {
      const raw = sessionStorage.getItem(PREFIX + activeRole);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (isSessionExpired(parsed)) {
        triggerLock("Sesi berakhir otomatis setelah tidak aktif atau melewati batas waktu.");
      }
    } catch (_) {
      clearAllSessions({ forceClearCache: true });
    }
  }

  function resetIdleTimer() {
    const now = Date.now();
    if (now - lastActivityTick < 1000 && idleTimer) return;
    lastActivityTick = now;

    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }

    const active = getActiveSession();
    if (!active) return;

    touchSessionActivity(active.role);

    idleTimer = setTimeout(() => {
      triggerLock();
    }, CONFIG.IDLE_TIMEOUT_MS);
  }

  function initIdleMonitor(lockCallback) {
    if (typeof lockCallback === "function") {
      onLockHandler = lockCallback;
    }

    // Jika baru memuat index.html, bersihkan sesi modul sebelumnya sekali saja
    const currentFile = getPageFileName();
    if ((currentFile === "index.html" || currentFile === "") && !initialIndexCleared) {
      initialIndexCleared = true;
      clearAllSessions({ forceClearCache: true });
    }

    if (!listenersBound) {
      listenersBound = true;
      const events = ["click", "touchstart", "keydown", "scroll", "mousemove"];
      events.forEach((evt) => {
        window.addEventListener(evt, resetIdleTimer, { passive: true });
      });

      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          checkExpiryNow();
          resetIdleTimer();
        }
      });

      window.addEventListener("focus", () => {
        checkExpiryNow();
      });
    }

    checkExpiryNow();
    resetIdleTimer();
  }

  return {
    setSession,
    getSession,
    getActiveSession,
    clearSession,
    clearAllSessions,
    triggerLock,
    resetIdleTimer,
    initIdleMonitor
  };
})();

// ============================================================================
// 3. SigmaSync : Selective Delta Fetch & Optimistic Outbox Queue
// ============================================================================
const SigmaSync = (() => {
  let isFlushing = false;
  let bgIntervalId = null;
  let autoSyncBound = false;

  const PERMANENT_ERROR_PATTERNS = [
    "duplikasi ditolak",
    "kombinasi ditolak",
    "sudah tercatat",
    "sudah dipakai",
    "tidak valid",
    "wajib diisi",
    "wajib dipilih",
    "wajib mengambil",
    "tidak ditemukan",
    "melebihi batas",
    "format ",
    "tidak diizinkan",
    "tidak dikenali",
    "tidak boleh diawali"
  ];

  const AUTH_ERROR_PATTERNS = [
    "sesi tidak valid",
    "telah berakhir",
    "login diperlukan",
    "tidak memiliki otorisasi",
    "akses ditolak"
  ];

  function isGasConfigured() {
    return (
      Boolean(CONFIG.GAS_URL) &&
      CONFIG.GAS_URL.startsWith("https://") &&
      !CONFIG.GAS_URL.includes("TEMPEL_URL_WEB_APP")
    );
  }

  function isAuthExpiredMessage(msg) {
    const lower = String(msg || "").toLowerCase();
    return AUTH_ERROR_PATTERNS.some((p) => lower.includes(p));
  }

  function isPermanentValidationError(msg) {
    const lower = String(msg || "").toLowerCase();
    return PERMANENT_ERROR_PATTERNS.some((p) => lower.includes(p));
  }

  function inferAffectedSheets(op) {
    const set = new Set();
    if (!op) return set;
    const action = op.action || "";
    const payload = op.payload || {};

    if (payload.sheet) set.add(String(payload.sheet));
    if (payload.sheetName) set.add(String(payload.sheetName));

    if (action === "submitPresensi") set.add("Presensi");
    if (action === "saveKasPayment" || action === "deleteKasPayment") {
      set.add("Keuangan");
      set.add("KasLog");
    }
    if (action === "generateKodeUnik" || action === "resetKodeUnik") {
      set.add("KasKodeUnik");
    }
    if (action === "savePengaturan" || action === "nextSuratNo") {
      set.add("Pengaturan");
    }
    return set;
  }

  async function updateSyncBadge(stateOverride) {
    const badges = document.querySelectorAll(".sync-badge");
    if (!badges.length) return;

    const pendingCount = await SigmaDB.countOutbox().catch(() => 0);
    const failedCount = await SigmaDB.countFailedOutbox().catch(() => 0);
    const online = navigator.onLine;

    badges.forEach((badge) => {
      badge.classList.remove("is-online", "is-offline", "is-queued", "is-syncing", "is-error");
      const labelEl = badge.querySelector(".sync-label") || badge;

      if (stateOverride === "syncing") {
        badge.classList.add("is-syncing");
        labelEl.textContent = "Sinkron...";
      } else if (stateOverride === "error" || (failedCount > 0 && pendingCount === 0)) {
        badge.classList.add("is-error");
        labelEl.textContent = failedCount > 0 ? `Gagal (${failedCount})` : "Gangguan";
      } else if (!online) {
        badge.classList.add("is-offline");
        labelEl.textContent = pendingCount > 0 ? `Offline (${pendingCount})` : "Offline";
      } else if (pendingCount > 0) {
        badge.classList.add("is-queued");
        labelEl.textContent = `Antre (${pendingCount})`;
      } else {
        badge.classList.add("is-online");
        labelEl.textContent = "Online";
      }
    });
  }

  async function apiCall(action, payload = {}, auth = null, options = {}) {
    if (!isGasConfigured()) {
      throw new Error("URL Web App Google Apps Script belum dikonfigurasi di js/core.js.");
    }

    const activeAuth = auth !== null ? auth : (SigmaAuth.getActiveSession() || {});
    const sentToken = String(activeAuth.token || "");
    const bodyObj = {
      action,
      payload: payload && typeof payload === "object" ? payload : {},
      token: sentToken,
      role: String(activeAuth.role || "")
    };

    const timeoutMs = Number(options.timeoutMs) > 0
      ? Number(options.timeoutMs)
      : (action === "uploadFile" || action === "submitPresensi"
        ? CONFIG.UPLOAD_TIMEOUT_MS
        : CONFIG.REQUEST_TIMEOUT_MS);

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timerId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let response;
    try {
      response = await fetch(CONFIG.GAS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify(bodyObj),
        signal: controller ? controller.signal : undefined
      });
    } catch (fetchErr) {
      if (fetchErr && fetchErr.name === "AbortError") {
        throw new Error("Koneksi ke server melewati batas waktu. Periksa jaringan Anda.");
      }
      throw fetchErr;
    } finally {
      if (timerId) clearTimeout(timerId);
    }

    if (!response.ok) {
      throw new Error(`HTTP Error ${response.status}`);
    }

    const rawText = await response.text();
    let json;
    try {
      json = JSON.parse(rawText);
    } catch (_) {
      throw new Error("Respons server tidak valid (bukan JSON). Pastikan deployment Web App aktif.");
    }

    if (!json || json.ok === false) {
      const errMsg = (json && json.message) || "Permintaan ke server gagal.";
      // Jika token sesi aktif ditolak server, kunci sesi agar tidak loop 403
      if (
        auth === null &&
        sentToken &&
        action !== "authVerify" &&
        action !== "syncBatch" &&
        isAuthExpiredMessage(errMsg) &&
        (errMsg.toLowerCase().includes("sesi") || errMsg.toLowerCase().includes("berakhir") || errMsg.toLowerCase().includes("login diperlukan"))
      ) {
        SigmaAuth.triggerLock("Sesi Anda telah berakhir. Silakan login kembali.");
      }
      throw new Error(errMsg);
    }

    // Sengaja TIDAK menulis json.versions di sini agar tidak meracuni delta sync sheet yang belum diunduh.
    return json;
  }

  async function pullSheets(sheetNames, force = false) {
    const targets = Array.from(
      new Set((Array.isArray(sheetNames) ? sheetNames : [sheetNames]).filter(Boolean))
    );
    if (!targets.length) return {};

    // 1. Instant Load dari IndexedDB cache terlebih dahulu
    const cachedMap = {};
    for (let i = 0; i < targets.length; i++) {
      const sName = targets[i];
      cachedMap[sName] = await SigmaDB.getSheet(sName);
    }

    window.dispatchEvent(
      new CustomEvent("sigma:data-updated", {
        detail: { source: "cache", sheets: targets, data: cachedMap }
      })
    );

    // 2. Selective Delta Fetch dari server jika online
    if (!navigator.onLine || !isGasConfigured()) {
      await updateSyncBadge();
      return cachedMap;
    }

    try {
      await updateSyncBadge("syncing");
      const allVersions = force ? {} : await SigmaDB.getAllVersions();
      const clientVersions = {};
      targets.forEach((name) => {
        if (allVersions[name]) clientVersions[name] = allVersions[name];
      });

      const res = await apiCall("syncPull", {
        sheets: targets,
        clientVersions
      });

      const delta = res.data && typeof res.data === "object" ? res.data : {};
      const serverVersions = res.versions && typeof res.versions === "object" ? res.versions : {};
      const updatedNames = [];
      const versionsToSave = {};
      const versionsToDelete = [];

      for (let j = 0; j < targets.length; j++) {
        const name = targets[j];
        const hasDelta = Object.prototype.hasOwnProperty.call(delta, name) && Array.isArray(delta[name]);
        const serverVer = String(serverVersions[name] || "");

        if (hasDelta) {
          await SigmaDB.setSheet(name, delta[name]);
          cachedMap[name] = delta[name];
          updatedNames.push(name);

          if (serverVer) {
            versionsToSave[name] = serverVer;
          } else {
            versionsToDelete.push(name);
          }
        } else if (!serverVer && allVersions[name]) {
          // Akses sheet dicabut pada peran saat ini
          await SigmaDB.setSheet(name, []);
          cachedMap[name] = [];
          updatedNames.push(name);
          versionsToDelete.push(name);
        }
      }

      if (Object.keys(versionsToSave).length > 0) {
        await SigmaDB.setVersions(versionsToSave);
      }
      if (versionsToDelete.length > 0) {
        await SigmaDB.deleteVersions(versionsToDelete);
      }

      if (updatedNames.length > 0) {
        window.dispatchEvent(
          new CustomEvent("sigma:data-updated", {
            detail: { source: "network", sheets: updatedNames, data: cachedMap }
          })
        );
      }
    } catch (err) {
      console.warn("[SIGMA R-2] Delta sync latar belakang dilewati:", err.message);
    } finally {
      await updateSyncBadge();
    }

    return cachedMap;
  }

  async function enqueueAndSync(action, payload, localPatchFn) {
    // 1. Optimistic UI: langsung perbarui IndexedDB lokal & picu render
    if (typeof localPatchFn === "function") {
      await localPatchFn(SigmaDB);
      window.dispatchEvent(
        new CustomEvent("sigma:data-updated", {
          detail: { source: "optimistic", action }
        })
      );
    }

    // 2. Masukkan ke Outbox IndexedDB TANPA menyimpan plaintext token sesi
    const activeAuth = SigmaAuth.getActiveSession() || {};
    const isPublicAction = action === "submitPresensi" && !activeAuth.authenticated;
    const queueItem = {
      queue_id: SigmaUtils.uid("Q"),
      action,
      payload,
      role: isPublicAction ? "" : String(activeAuth.role || ""),
      status: "pending",
      attempts: 0,
      last_error: "",
      created_ms: Date.now()
    };

    await SigmaDB.addOutbox(queueItem);
    await updateSyncBadge();

    // 3. Coba kirim segera ke GAS di latar belakang
    if (navigator.onLine && isGasConfigured()) {
      flushOutbox().catch(() => {});
    }

    return queueItem;
  }

  async function flushOutbox() {
    if (isFlushing || !navigator.onLine || !isGasConfigured()) {
      await updateSyncBadge();
      return { flushed: 0, failed: 0 };
    }

    const pending = await SigmaDB.getPendingOutbox();
    if (!pending.length) {
      await updateSyncBadge();
      return { flushed: 0, failed: 0 };
    }

    const activeAuth = SigmaAuth.getActiveSession();

    // Hanya proses item publik (role === "") atau item yang cocok dengan sesi login aktif
    const eligible = pending.filter((q) => {
      if (!q.role) return true;
      return Boolean(activeAuth && activeAuth.authenticated && activeAuth.role === q.role);
    });

    if (!eligible.length) {
      await updateSyncBadge();
      return { flushed: 0, failed: 0 };
    }

    const batch = eligible.slice(0, CONFIG.MAX_BATCH_OPS);
    const hasScopedItem = batch.some((q) => Boolean(q.role));
    const batchAuth = hasScopedItem ? activeAuth : (activeAuth || { role: "", token: "" });

    isFlushing = true;
    await updateSyncBadge("syncing");
    let flushedCount = 0;
    let failedCount = 0;

    try {
      const res = await apiCall(
        "syncBatch",
        {
          items: batch.map((q) => ({
            id: q.queue_id,
            queue_id: q.queue_id,
            action: q.action,
            payload: q.payload
          }))
        },
        batchAuth,
        { timeoutMs: CONFIG.UPLOAD_TIMEOUT_MS }
      );

      const results = res.data && Array.isArray(res.data.results) ? res.data.results : [];
      const affectedSheets = new Set();

      for (let i = 0; i < results.length; i++) {
        const r = results[i] || {};
        const resultId = r.id || r.queue_id || "";
        const origItem = batch.find((q) => q.queue_id === resultId);
        if (!origItem) continue;

        if (r.ok) {
          await SigmaDB.removeOutbox(origItem.queue_id);
          flushedCount += 1;
          inferAffectedSheets(origItem).forEach((s) => affectedSheets.add(s));
        } else {
          const msg = String(r.message || "Gagal memproses antrean.");
          if (isAuthExpiredMessage(msg)) {
            // Tahan item agar bisa dikirim lagi setelah login ulang
            await SigmaDB.updateOutboxItem(origItem.queue_id, (cur) => ({
              ...cur,
              last_error: msg
            }));
          } else {
            const nextAttempts = Number(origItem.attempts || 0) + 1;
            const permanent = isPermanentValidationError(msg) || nextAttempts >= CONFIG.MAX_OUTBOX_ATTEMPTS;
            await SigmaDB.updateOutboxItem(origItem.queue_id, (cur) => ({
              ...cur,
              attempts: nextAttempts,
              status: permanent ? "failed" : "pending",
              last_error: msg
            }));
            if (permanent) {
              failedCount += 1;
              SigmaUtils.showToast(`Antrean gagal dikirim: ${msg}`, "error", 5000);
            }
          }
        }
      }

      if (affectedSheets.size > 0) {
        await pullSheets(Array.from(affectedSheets), true);
      }
    } catch (err) {
      console.warn("[SIGMA R-2] Flush outbox tertunda:", err.message);
    } finally {
      isFlushing = false;
      await updateSyncBadge();
    }

    return { flushed: flushedCount, failed: failedCount };
  }

  function initAutoSync() {
    if (!autoSyncBound) {
      autoSyncBound = true;
      window.addEventListener("online", () => {
        updateSyncBadge();
        flushOutbox();
      });

      window.addEventListener("offline", () => {
        updateSyncBadge();
      });
    }

    updateSyncBadge();
    if (navigator.onLine) {
      flushOutbox();
    }

    if (bgIntervalId) clearInterval(bgIntervalId);
    bgIntervalId = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        flushOutbox();
      }
    }, 5 * 60 * 1000);
  }

  return {
    isGasConfigured,
    updateSyncBadge,
    apiCall,
    pullSheets,
    enqueueAndSync,
    flushOutbox,
    initAutoSync
  };
})();

// ============================================================================
// 4. SigmaUtils : Utilitas Umum, Keamanan XSS, Perhitungan Kas & UI Helpers
// ============================================================================
const SigmaUtils = (() => {
  let audioCtx = null;
  let deferredInstallPrompt = null;
  let ptrBound = false;
  let ptrRefreshing = false;
  let pwaBound = false;

  const BULAN_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  const SAFE_HTML_TAGS = new Set([
    "p", "br", "b", "strong", "i", "em", "u", "s", "sub", "sup",
    "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "div", "span", "hr", "a", "img"
  ]);

  const DROP_SUBTREE_TAGS = new Set([
    "script", "style", "iframe", "object", "embed", "svg", "math",
    "noscript", "template", "head", "title", "textarea", "form",
    "input", "button", "select", "option", "link", "meta", "base"
  ]);

  const SAFE_STYLE_PROPS = new Set([
    "text-align", "font-weight", "font-style", "text-decoration",
    "font-size", "line-height", "margin", "margin-top", "margin-bottom",
    "margin-left", "margin-right", "padding", "padding-top", "padding-bottom",
    "padding-left", "padding-right", "border", "border-top", "border-bottom",
    "border-left", "border-right", "border-collapse", "width", "max-width",
    "vertical-align", "color", "background-color"
  ]);

  const SAFE_STYLE_VALUE_RE = /^[a-zA-Z0-9#.,%\s\-]+$/;

  function uid(prefix = "ID") {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      const short = crypto.randomUUID().replace(/-/g, "").substring(0, 8).toUpperCase();
      return `${prefix}-${Date.now()}-${short}`;
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const arr = new Uint8Array(4);
      crypto.getRandomValues(arr);
      const hex = Array.from(arr).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      return `${prefix}-${Date.now()}-${hex}`;
    }
    const rand = Math.floor(Math.random() * 0xFFFFFFFF).toString(16).padStart(8, "0").toUpperCase();
    return `${prefix}-${Date.now()}-${rand}`;
  }

  function escapeHTML(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeURL(rawUrl, allowRelative = true) {
    if (rawUrl === null || rawUrl === undefined) return "";
    const trimmed = String(rawUrl).trim();
    if (!trimmed) return "";

    const compact = trimmed.replace(/[\u0000-\u0020\u007F]+/g, "").toLowerCase();
    if (compact.startsWith("javascript:") || compact.startsWith("vbscript:") || compact.startsWith("data:") || compact.startsWith("file:")) {
      return "";
    }

    if (allowRelative && (trimmed.startsWith("./") || trimmed.startsWith("../") || trimmed.startsWith("#") || (trimmed.startsWith("/") && !trimmed.startsWith("//")))) {
      return trimmed;
    }

    try {
      const parsed = new URL(trimmed, window.location.origin);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
      return "";
    } catch (_) {
      return "";
    }
  }

  function sanitizeImageSrc(rawSrc) {
    if (rawSrc === null || rawSrc === undefined) return "";
    const trimmed = String(rawSrc).trim();
    if (!trimmed) return "";
    if (/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return trimmed;
    }
    return sanitizeURL(trimmed, true);
  }

  function sanitizeStyleAttr(styleText) {
    const cleanDecls = [];
    String(styleText || "").split(";").forEach((decl) => {
      const colonIdx = decl.indexOf(":");
      if (colonIdx <= 0) return;
      const prop = decl.substring(0, colonIdx).trim().toLowerCase();
      const val = decl.substring(colonIdx + 1).trim();
      if (!SAFE_STYLE_PROPS.has(prop)) return;
      if (!val || val.length > 80) return;
      const lowerVal = val.toLowerCase();
      if (lowerVal.includes("url") || lowerVal.includes("expression") || lowerVal.includes("javascript")) return;
      if (!SAFE_STYLE_VALUE_RE.test(val)) return;
      cleanDecls.push(`${prop}: ${val}`);
    });
    return cleanDecls.join("; ");
  }

  function sanitizeHTML(dirtyHtml) {
    if (dirtyHtml === null || dirtyHtml === undefined) return "";
    const raw = String(dirtyHtml);
    if (!raw.trim()) return "";

    if (typeof DOMParser === "undefined" || !document.implementation) {
      return escapeHTML(raw).replace(/\n/g, "<br>");
    }

    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(raw, "text/html");
    const outDoc = document.implementation.createHTMLDocument("");

    function cleanNode(node, parentOut) {
      if (node.nodeType === Node.TEXT_NODE) {
        parentOut.appendChild(outDoc.createTextNode(node.nodeValue || ""));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName.toLowerCase();
      if (DROP_SUBTREE_TAGS.has(tag)) return;

      if (!SAFE_HTML_TAGS.has(tag)) {
        // Unwrap elemen tidak dikenal namun simpan teks/anak aman di dalamnya
        Array.from(node.childNodes).forEach((child) => cleanNode(child, parentOut));
        return;
      }

      if (tag === "img") {
        const safeSrc = sanitizeImageSrc(node.getAttribute("src") || "");
        if (!safeSrc) return;
        const imgEl = outDoc.createElement("img");
        imgEl.setAttribute("src", safeSrc);
        const alt = node.getAttribute("alt");
        if (alt) imgEl.setAttribute("alt", alt.substring(0, 160));
        const styleVal = sanitizeStyleAttr(node.getAttribute("style"));
        if (styleVal) imgEl.setAttribute("style", styleVal);
        parentOut.appendChild(imgEl);
        return;
      }

      const el = outDoc.createElement(tag);

      if (tag === "a") {
        const safeHref = sanitizeURL(node.getAttribute("href") || "", true);
        if (safeHref) {
          el.setAttribute("href", safeHref);
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        }
      }

      if (tag === "td" || tag === "th") {
        const colspan = node.getAttribute("colspan");
        const rowspan = node.getAttribute("rowspan");
        if (colspan && /^\d{1,3}$/.test(colspan)) el.setAttribute("colspan", colspan);
        if (rowspan && /^\d{1,3}$/.test(rowspan)) el.setAttribute("rowspan", rowspan);
      }

      const styleVal = sanitizeStyleAttr(node.getAttribute("style"));
      if (styleVal) el.setAttribute("style", styleVal);

      const alignVal = String(node.getAttribute("align") || "").toLowerCase();
      if (["left", "center", "right", "justify"].includes(alignVal)) {
        el.setAttribute("align", alignVal);
      }

      Array.from(node.childNodes).forEach((child) => cleanNode(child, el));
      parentOut.appendChild(el);
    }

    Array.from(parsedDoc.body.childNodes).forEach((child) => cleanNode(child, outDoc.body));
    return outDoc.body.innerHTML;
  }

  function getSettingMap(pengaturan = []) {
    const map = {};
    if (Array.isArray(pengaturan)) {
      pengaturan.forEach((row) => {
        if (row && row.key !== undefined && row.key !== null) {
          const k = String(row.key).trim();
          if (k) map[k] = row.value !== undefined && row.value !== null ? String(row.value).trim() : "";
        }
      });
    } else if (pengaturan && typeof pengaturan === "object") {
      Object.keys(pengaturan).forEach((k) => {
        if (pengaturan[k] !== undefined && pengaturan[k] !== null) {
          map[k] = String(pengaturan[k]).trim();
        }
      });
    }
    return map;
  }

  function parseCoordFloat(val) {
    if (val === undefined || val === null || val === "") return NaN;
    const normalized = String(val).trim().replace(",", ".");
    if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) return NaN;
    const num = Number(normalized);
    return Number.isFinite(num) ? num : NaN;
  }

  function formatRupiah(amount, withPrefix = true) {
    const num = Number(amount);
    const safeNum = Number.isFinite(num) ? Math.round(num) : 0;
    const formatted = safeNum.toLocaleString("id-ID");
    return withPrefix ? `Rp ${formatted}` : formatted;
  }

  function formatWaktuWIB(dateInput = new Date(), withSeconds = false) {
    if (dateInput === null || dateInput === undefined || dateInput === "") return "-";
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return "-";

    const options = {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    };
    if (withSeconds) {
      options.second = "2-digit";
    }

    const parts = new Intl.DateTimeFormat("id-ID", options).formatToParts(date);
    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });

    const timePart = withSeconds
      ? `${map.hour}:${map.minute}:${map.second}`
      : `${map.hour}:${map.minute}`;

    return `${map.day} ${map.month} ${map.year}, ${timePart} WIB`;
  }

  function getTodayYMD(dateInput = new Date()) {
    if (dateInput === null || dateInput === undefined || dateInput === "") return "";
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date);
    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });
    return `${map.year}-${map.month}-${map.day}`;
  }

  function getCurrentYM(dateInput = new Date()) {
    const ymd = getTodayYMD(dateInput);
    return ymd ? ymd.substring(0, 7) : "";
  }

  function formatBulanIndo(ym) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(ym || "").trim());
    if (!m) return String(ym || "");
    const year = m[1];
    const monthIdx = parseInt(m[2], 10) - 1;
    return `${BULAN_ID[monthIdx]} ${year}`;
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const aLat = parseCoordFloat(lat1);
    const aLng = parseCoordFloat(lng1);
    const bLat = parseCoordFloat(lat2);
    const bLng = parseCoordFloat(lng2);
    if (
      !Number.isFinite(aLat) || !Number.isFinite(aLng) ||
      !Number.isFinite(bLat) || !Number.isFinite(bLng) ||
      aLat < -90 || aLat > 90 || bLat < -90 || bLat > 90 ||
      aLng < -180 || aLng > 180 || bLng < -180 || bLng > 180
    ) {
      return NaN;
    }

    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function parseBulanList(raw) {
    let list = [];
    if (Array.isArray(raw)) {
      list = raw;
    } else {
      const str = String(raw == null ? "" : raw).trim();
      if (!str) return [];
      try {
        const parsed = JSON.parse(str);
        list = Array.isArray(parsed) ? parsed : str.split(",");
      } catch (_) {
        list = str.split(",");
      }
    }
    const ymRe = /^\d{4}-(0[1-9]|1[0-2])$/;
    return list
      .map((item) => String(item == null ? "" : item).trim())
      .filter((ym) => ymRe.test(ym));
  }

  /**
   * Fungsi terpusat perhitungan status kas & tunggakan guru.
   * Dipakai identik di Portal, Bendahara, dan Rekap Kehadiran.
   */
  function hitungStatusKasGuru(guruId, kasLogs = [], pengaturan = []) {
    const settingsMap = getSettingMap(pengaturan);
    const rawIuran = settingsMap.iuran_bulanan;
    const parsedIuran = rawIuran !== undefined && rawIuran !== "" ? Number(rawIuran) : 20000;
    const iuranBulanan = Number.isFinite(parsedIuran) && parsedIuran >= 0 ? Math.round(parsedIuran) : 20000;

    const currentYm = getCurrentYM();
    const ymRe = /^\d{4}-(0[1-9]|1[0-2])$/;
    const kasMulai = ymRe.test(settingsMap.kas_mulai_bulan || "")
      ? settingsMap.kas_mulai_bulan
      : currentYm;

    const requiredMonths = [];
    if (ymRe.test(kasMulai) && ymRe.test(currentYm)) {
      const startParts = kasMulai.split("-").map(Number);
      const endParts = currentYm.split("-").map(Number);
      let y = startParts[0];
      let m = startParts[1];
      let guard = 0;

      while ((y < endParts[0] || (y === endParts[0] && m <= endParts[1])) && guard < 240) {
        requiredMonths.push(`${y}-${m < 10 ? "0" + m : m}`);
        m += 1;
        if (m > 12) {
          m = 1;
          y += 1;
        }
        guard += 1;
      }
    }

    const cleanTargetId = String(guruId || "").trim();
    const paidSet = new Set();
    let totalDibayar = 0;

    (kasLogs || []).forEach((log) => {
      if (!log || String(log.guru_id || "").trim() !== cleanTargetId) return;
      const nom = Number(log.nominal_total || 0);
      if (Number.isFinite(nom)) totalDibayar += nom;
      parseBulanList(log.bulan_list).forEach((ym) => paidSet.add(ym));
    });

    const paidMonths = Array.from(paidSet).sort();
    const unpaidMonths = requiredMonths.filter((ym) => !paidSet.has(ym));
    const totalTunggakan = unpaidMonths.length * iuranBulanan;
    const isLunas = unpaidMonths.length === 0;

    return {
      guruId: cleanTargetId,
      iuranBulanan,
      kasMulai,
      currentYm,
      requiredMonths,
      paidMonths,
      unpaidMonths,
      jumlahBulanTunggakan: unpaidMonths.length,
      totalTunggakan,
      totalDibayar,
      isLunas
    };
  }

  function playSound(type = "click") {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch (_) {}
      };

      if (type === "success") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.08);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.24);
      } else if (type === "error") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.setValueAtTime(175, now + 0.11);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (type === "lock") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(311.13, now + 0.09);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.22);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(600, now);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.06);
      }
    } catch (_) {
      // Abaikan jika browser memblokir audio sebelum interaksi
    }
  }

  function showToast(msg, type = "info", duration = 3400) {
    let container = document.querySelector(".toast-container");
    if (!container) {
      container = document.createElement("div");
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    // Batasi maksimal 3 toast sekaligus agar tidak memenuhi layar mobile
    while (container.children.length >= 3) {
      container.firstElementChild.remove();
    }

    const safeType = ["info", "success", "error", "warn"].includes(type) ? type : "info";
    const toast = document.createElement("div");
    toast.className = `toast toast-${safeType}`;
    toast.setAttribute("role", safeType === "error" ? "alert" : "status");
    toast.setAttribute("aria-live", safeType === "error" ? "assertive" : "polite");
    toast.textContent = String(msg == null ? "" : msg);
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(-8px)";
      toast.style.transition = "all 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  async function compressImageToDataURL(fileOrCanvas, maxWidth = 960, quality = 0.78) {
    const safeMaxW = Math.max(1, Number(maxWidth) || 960);
    const safeQuality = Math.min(0.95, Math.max(0.1, Number(quality) || 0.78));

    function renderToJpeg(source, srcW, srcH) {
      if (!srcW || !srcH) {
        throw new Error("Dimensi gambar tidak valid.");
      }
      const scale = srcW > safeMaxW ? safeMaxW / srcW : 1;
      const targetW = Math.max(1, Math.round(srcW * scale));
      const targetH = Math.max(1, Math.round(srcH * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      try {
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
        // Isi latar putih agar PNG transparan tidak berubah menjadi hitam di JPEG
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(source, 0, 0, targetW, targetH);
        return canvas.toDataURL("image/jpeg", safeQuality);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    if (fileOrCanvas instanceof HTMLCanvasElement) {
      return renderToJpeg(fileOrCanvas, fileOrCanvas.width, fileOrCanvas.height);
    }

    if (!(fileOrCanvas instanceof Blob)) {
      throw new Error("Input gambar tidak valid.");
    }

    const objectUrl = URL.createObjectURL(fileOrCanvas);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Berkas gambar tidak valid."));
        image.src = objectUrl;
      });
      return renderToJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function initPullToRefresh(callback) {
    if (typeof callback !== "function") return;
    let activeCallback = callback;
    if (ptrBound) return;
    ptrBound = true;

    let startY = 0;
    let pulling = false;
    let indicator = document.querySelector(".ptr-indicator");

    if (!indicator) {
      indicator = document.createElement("div");
      indicator.className = "ptr-indicator no-print";
      indicator.innerHTML = `<span class="ptr-spinner"></span><span>Memperbarui data...</span>`;
      const header = document.querySelector(".app-header");
      if (header && header.parentNode) {
        header.parentNode.insertBefore(indicator, header.nextSibling);
      } else {
        document.body.prepend(indicator);
      }
    }

    window.addEventListener(
      "touchstart",
      (e) => {
        if (ptrRefreshing || window.scrollY !== 0 || e.touches.length !== 1) return;
        if (document.body.classList.contains("modal-open")) return;
        if (e.target && e.target.closest && e.target.closest(".modal-backdrop, .chip-bar, input, textarea, select")) {
          return;
        }
        startY = e.touches[0].clientY;
        pulling = true;
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (e) => {
        if (!pulling || ptrRefreshing) return;
        if (window.scrollY !== 0) {
          pulling = false;
          indicator.classList.remove("active");
          return;
        }
        const deltaY = e.touches[0].clientY - startY;
        if (deltaY > 75) {
          indicator.classList.add("active");
        }
      },
      { passive: true }
    );

    window.addEventListener("touchend", async () => {
      if (!pulling) return;
      pulling = false;
      if (indicator.classList.contains("active") && !ptrRefreshing) {
        ptrRefreshing = true;
        try {
          await SigmaSync.flushOutbox();
          await activeCallback();
        } finally {
          ptrRefreshing = false;
          setTimeout(() => indicator.classList.remove("active"), 350);
        }
      }
    });
  }

  function initPWAInstall() {
    if (pwaBound) return;
    pwaBound = true;

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
        btn.style.display = "inline-flex";
      });
    });

    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
        btn.style.display = "none";
      });
      showToast("SIGMA R-2 berhasil dipasang di perangkat Anda.", "success");
    });
  }

  async function promptPWAInstall() {
    if (!deferredInstallPrompt) {
      showToast("Gunakan menu browser 'Tambahkan ke Layar Utama' untuk memasang aplikasi.", "info");
      return false;
    }
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      return outcome === "accepted";
    } catch (_) {
      return false;
    }
  }

  return {
    uid,
    escapeHTML,
    sanitizeURL,
    sanitizeImageSrc,
    sanitizeHTML,
    getSettingMap,
    parseCoordFloat,
    formatRupiah,
    formatWaktuWIB,
    getTodayYMD,
    getCurrentYM,
    formatBulanIndo,
    haversineMeters,
    hitungStatusKasGuru,
    playSound,
    showToast,
    compressImageToDataURL,
    initPullToRefresh,
    initPWAInstall,
    promptPWAInstall
  };
})();

// ============================================================================
// BOOTSTRAP OTOMATIS CORE ENGINE
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  bindAssetFallbacks(document);
  SigmaAuth.initIdleMonitor();
  SigmaSync.initAutoSync();
  SigmaUtils.initPWAInstall();

  const isLocalHost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  const canRegisterSW =
    "serviceWorker" in navigator &&
    (window.location.protocol === "https:" || isLocalHost);

  if (canRegisterSW) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("[SIGMA R-2] Registrasi Service Worker:", err.message);
    });
  }
});
