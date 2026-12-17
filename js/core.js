/**
 * ============================================================================
 * SIGMA R-2 : Sistem Integrasi Guru Matematika Rayon 2
 * Core Engine: Config, Assets Fallback, IndexedDB, Delta Sync, Auth, Utilities
 * ============================================================================
 */

const CONFIG = {
  GAS_URL: "https://script.google.com/macros/s/AKfycbxv0wU4_GbfaabBomwzNSgK3vRCpcEZ1w6vU02UlCiPlAjaPxqaI6-cOtjCmzu0jys1/exec",
  APP_VERSION: "1.0.0",
  IDLE_TIMEOUT_MS: 5 * 60 * 1000,
  API_TIMEOUT_MS: 25 * 1000,
  UPLOAD_TIMEOUT_MS: 45 * 1000
};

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
  const imgs = root.querySelectorAll("img[data-asset]");
  imgs.forEach((img) => {
    const key = img.getAttribute("data-asset");
    const fallbackSrc = ASSETS.FALLBACK[key] || ASSETS.FALLBACK.LOGO_SIGMA;

    const applyFallback = () => {
      if (img.dataset.fallbackApplied === "true") return;
      img.dataset.fallbackApplied = "true";
      img.src = fallbackSrc;
    };

    img.addEventListener("error", applyFallback);

    // Tangani gambar yang sudah gagal dimuat sebelum DOMContentLoaded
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
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
      request.onblocked = () => {
        dbPromise = null;
        reject(new Error("IndexedDB terblokir oleh tab lain."));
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
      } catch (err) {
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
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
      const current = await this.getSheet(sheetName);
      const next = updaterFn(current) || current;
      await this.setSheet(sheetName, next);
      return next;
    },

    async getVersion(sheetName) {
      const rec = await runTx("versions", "readonly", (store) => store.get(sheetName));
      return rec ? rec.version_ts : "";
    },

    async getAllVersions() {
      const all = await runTx("versions", "readonly", (store) => store.getAll());
      const map = {};
      (all || []).forEach((item) => {
        if (item && item.name) map[item.name] = item.version_ts || "";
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
          store.put({ name, version_ts: String(versionsObj[name] || "") });
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error("Gagal menyimpan versi sinkronisasi."));
      });
    },

    async addOutbox(item) {
      return runTx("outbox", "readwrite", (store) => store.put(item));
    },

    async updateOutbox(item) {
      return runTx("outbox", "readwrite", (store) => store.put(item));
    },

    async getOutbox() {
      const items = await runTx("outbox", "readonly", (store) => store.getAll());
      return (items || []).sort((a, b) => (a.created_ms || 0) - (b.created_ms || 0));
    },

    async removeOutbox(queueId) {
      if (!queueId) return;
      return runTx("outbox", "readwrite", (store) => store.delete(queueId));
    },

    async countOutbox() {
      const count = await runTx("outbox", "readonly", (store) => store.count());
      return Number(count || 0);
    }
  };
})();

// ============================================================================
// 2. SigmaAuth : Manajemen Sesi Per Modul & Auto-Lock Idle 5 Menit
// ============================================================================
const SigmaAuth = (() => {
  const PREFIX = "sigma_r2_session_";
  const ACTIVE_ROLE_KEY = "sigma_r2_active_role";
  let idleTimer = null;
  let onLockHandler = null;
  let lastActivityTick = 0;

  function getPageFileName() {
    const path = window.location.pathname || "";
    const seg = path.split("/").pop();
    return seg || "index.html";
  }

  function resetRoleScopedVersions() {
    // Pastikan pergantian peran selalu mengambil Pengaturan & KasKodeUnik segar sesuai otorisasi
    if (typeof SigmaDB !== "undefined") {
      SigmaDB.setVersions({ Pengaturan: "", KasKodeUnik: "" }).catch(() => {});
    }
  }

  function setSession(role, sessionData) {
    const cleanRole = String(role || "").toLowerCase();
    if (!cleanRole) return;
    const prevRole = sessionStorage.getItem(ACTIVE_ROLE_KEY);
    const payload = {
      ...sessionData,
      role: cleanRole,
      saved_at: Date.now()
    };
    sessionStorage.setItem(PREFIX + cleanRole, JSON.stringify(payload));
    sessionStorage.setItem(ACTIVE_ROLE_KEY, cleanRole);
    if (prevRole !== cleanRole) {
      resetRoleScopedVersions();
    }
    resetIdleTimer();
  }

  function getSession(role) {
    const cleanRole = String(role || "").toLowerCase();
    if (!cleanRole) return null;
    try {
      const raw = sessionStorage.getItem(PREFIX + cleanRole);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.authenticated ? parsed : null;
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
    const roles = ["ketua", "sekretaris", "bendahara", "pustaka", "kehadiran", "portal"];
    for (let i = 0; i < roles.length; i++) {
      const s = getSession(roles[i]);
      if (s) return s;
    }
    return null;
  }

  function clearSession(role) {
    if (role) {
      const cleanRole = String(role).toLowerCase();
      sessionStorage.removeItem(PREFIX + cleanRole);
      if (sessionStorage.getItem(ACTIVE_ROLE_KEY) === cleanRole) {
        sessionStorage.removeItem(ACTIVE_ROLE_KEY);
      }
      resetRoleScopedVersions();
    } else {
      clearAllSessions();
    }
  }

  function clearAllSessions() {
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    sessionStorage.removeItem(ACTIVE_ROLE_KEY);
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    resetRoleScopedVersions();
  }

  function triggerLock(reason = "Sesi dikunci otomatis karena tidak ada aktivitas selama 5 menit.") {
    clearAllSessions();
    if (typeof SigmaUtils !== "undefined") {
      SigmaUtils.playSound("lock");
      SigmaUtils.showToast(reason, "warn", 4000);
    }
    window.dispatchEvent(new CustomEvent("sigma:session-locked", { detail: { reason } }));
    if (typeof onLockHandler === "function") {
      onLockHandler(reason);
    }
  }

  function resetIdleTimer() {
    const now = Date.now();
    if (now - lastActivityTick < 1000 && idleTimer) return;
    lastActivityTick = now;

    if (idleTimer) clearTimeout(idleTimer);
    if (!getActiveSession()) return;

    idleTimer = setTimeout(() => {
      triggerLock();
    }, CONFIG.IDLE_TIMEOUT_MS);
  }

  function initIdleMonitor(lockCallback) {
    if (typeof lockCallback === "function") {
      onLockHandler = lockCallback;
    }

    // Jika pengguna kembali ke index.html, otomatis kunci sesi modul aktif
    const currentFile = getPageFileName().toLowerCase();
    if (currentFile === "index.html" || currentFile === "") {
      clearAllSessions();
      return;
    }

    const events = ["click", "touchstart", "keydown", "scroll", "mousemove"];
    events.forEach((evt) => {
      window.addEventListener(evt, resetIdleTimer, { passive: true });
    });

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

  const LONG_TIMEOUT_ACTIONS = new Set(["uploadFile", "submitPresensi", "syncBatch", "getFileBase64"]);

  function isGasConfigured() {
    return (
      Boolean(CONFIG.GAS_URL) &&
      CONFIG.GAS_URL.startsWith("https://") &&
      !CONFIG.GAS_URL.includes("TEMPEL_URL_WEB_APP")
    );
  }

  async function updateSyncBadge(stateOverride) {
    const badges = document.querySelectorAll(".sync-badge");
    if (!badges.length) return;

    const pendingCount = await SigmaDB.countOutbox().catch(() => 0);
    const online = navigator.onLine;

    badges.forEach((badge) => {
      badge.classList.remove("is-online", "is-offline", "is-queued", "is-syncing");
      const labelEl = badge.querySelector(".sync-label") || badge;

      if (stateOverride === "syncing") {
        badge.classList.add("is-syncing");
        labelEl.textContent = "Sinkron...";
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

  async function apiCall(action, payload = {}, auth = null) {
    if (!isGasConfigured()) {
      throw new Error("URL Web App Google Apps Script belum dikonfigurasi di js/core.js.");
    }

    const activeAuth = auth !== null ? auth : (SigmaAuth.getActiveSession() || {});
    const bodyObj = {
      action,
      payload,
      token: activeAuth.token || "",
      role: activeAuth.role || ""
    };

    const timeoutMs = LONG_TIMEOUT_ACTIONS.has(action)
      ? CONFIG.UPLOAD_TIMEOUT_MS
      : CONFIG.API_TIMEOUT_MS;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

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
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw new Error("Koneksi ke server habis waktu (timeout). Coba lagi saat sinyal stabil.");
      }
      throw err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    if (!response.ok) {
      throw new Error(`HTTP Error ${response.status}`);
    }

    const json = await response.json();
    if (!json || json.ok === false) {
      throw new Error((json && json.message) || "Permintaan ke server gagal.");
    }

    // PENTING: Jangan menimpa versions IndexedDB di sini agar sheet yang belum
    // ikut diunduh tidak pernah tertanda "mutakhir" secara keliru (stale cache).
    return json;
  }

  async function pullSheets(sheetNames, force = false) {
    const targets = (Array.isArray(sheetNames) ? sheetNames : [sheetNames]).filter(Boolean);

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
      const clientVersions = force ? {} : await SigmaDB.getAllVersions();
      const res = await apiCall("syncPull", {
        sheets: targets,
        clientVersions
      });

      const delta = res.data || {};
      const serverVersions = res.versions && typeof res.versions === "object" ? res.versions : {};
      const updatedNames = Object.keys(delta);
      const versionsToSave = {};

      for (let j = 0; j < updatedNames.length; j++) {
        const name = updatedNames[j];
        if (Array.isArray(delta[name])) {
          await SigmaDB.setSheet(name, delta[name]);
          cachedMap[name] = delta[name];
          if (serverVersions[name]) {
            versionsToSave[name] = serverVersions[name];
          }
        }
      }

      if (Object.keys(versionsToSave).length > 0) {
        await SigmaDB.setVersions(versionsToSave);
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

    // 2. Masukkan ke Outbox IndexedDB
    const activeAuth = SigmaAuth.getActiveSession() || {};
    const queueItem = {
      queue_id: SigmaUtils.uid("Q"),
      action,
      payload,
      token: activeAuth.token || "",
      role: activeAuth.role || "",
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

  function collectAffectedSheets(origItem, targetSet) {
    if (!origItem) return;
    if (origItem.payload && origItem.payload.sheet) {
      targetSet.add(origItem.payload.sheet);
    }
    if (origItem.payload && origItem.payload.sheetName) {
      targetSet.add(origItem.payload.sheetName);
    }
    if (origItem.action === "submitPresensi") {
      targetSet.add("Presensi");
    } else if (origItem.action === "saveKasPayment" || origItem.action === "deleteKasPayment") {
      targetSet.add("Keuangan");
      targetSet.add("KasLog");
    } else if (origItem.action === "generateKodeUnik" || origItem.action === "resetKodeUnik") {
      targetSet.add("KasKodeUnik");
    } else if (origItem.action === "savePengaturan") {
      targetSet.add("Pengaturan");
    }
  }

  async function flushOutbox() {
    if (isFlushing || !navigator.onLine || !isGasConfigured()) {
      await updateSyncBadge();
      return { flushed: 0, failed: 0 };
    }

    const queue = await SigmaDB.getOutbox();
    if (!queue.length) {
      await updateSyncBadge();
      return { flushed: 0, failed: 0 };
    }

    isFlushing = true;
    await updateSyncBadge("syncing");
    let flushedCount = 0;
    let failedCount = 0;
    const affectedSheets = new Set();

    try {
      const activeAuth = SigmaAuth.getActiveSession() || {};

      // Kelompokkan per kombinasi token+role agar otorisasi tiap item tetap sesuai
      const groups = new Map();
      queue.forEach((item) => {
        const effToken = item.token || activeAuth.token || "";
        const effRole = item.role || activeAuth.role || "";
        const key = `${effRole}::${effToken}`;
        if (!groups.has(key)) {
          groups.set(key, {
            auth: { token: effToken, role: effRole },
            items: []
          });
        }
        groups.get(key).items.push(item);
      });

      for (const group of groups.values()) {
        try {
          const res = await apiCall(
            "syncBatch",
            {
              items: group.items.map((q) => ({
                queue_id: q.queue_id,
                id: q.queue_id,
                action: q.action,
                payload: q.payload
              }))
            },
            group.auth
          );

          const results = res.data && Array.isArray(res.data.results) ? res.data.results : [];

          for (let i = 0; i < results.length; i++) {
            const r = results[i];
            const matchedId = r.queue_id || r.id || "";
            const origItem = group.items.find((q) => q.queue_id === matchedId);

            if (r.ok && origItem) {
              await SigmaDB.removeOutbox(origItem.queue_id);
              flushedCount++;
              collectAffectedSheets(origItem, affectedSheets);
            } else if (!r.ok && origItem) {
              failedCount++;
              const nextAttempts = Number(origItem.attempts || 0) + 1;
              const errMsg = r.message || "Ditolak oleh server.";
              await SigmaDB.updateOutbox({
                ...origItem,
                attempts: nextAttempts,
                last_error: errMsg
              });
              console.warn(`[SIGMA R-2] Item antrean gagal (${origItem.action}):`, errMsg);
              if (nextAttempts === 1 && typeof SigmaUtils !== "undefined") {
                SigmaUtils.showToast(`Sinkron tertunda: ${errMsg}`, "warn", 4200);
              }
            }
          }
        } catch (groupErr) {
          failedCount += group.items.length;
          console.warn("[SIGMA R-2] Flush grup outbox tertunda:", groupErr.message);
        }
      }

      if (affectedSheets.size > 0) {
        await pullSheets(Array.from(affectedSheets), true);
      }
    } finally {
      isFlushing = false;
      await updateSyncBadge();
    }

    return { flushed: flushedCount, failed: failedCount };
  }

  function initAutoSync() {
    window.addEventListener("online", () => {
      updateSyncBadge();
      flushOutbox();
    });

    window.addEventListener("offline", () => {
      updateSyncBadge();
    });

    updateSyncBadge();
    if (navigator.onLine) {
      flushOutbox();
    }

    // Interval ringan tiap 5 menit selama tab aktif (visible)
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
// 4. SigmaUtils : Utilitas Umum, Perhitungan Kas Terpusat, Audio & UI Helpers
// ============================================================================
const SigmaUtils = (() => {
  let audioCtx = null;
  let deferredInstallPrompt = null;

  const BULAN_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  function uid(prefix = "ID") {
    const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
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

  function formatRupiah(amount, withPrefix = true) {
    const parsed = Number(amount);
    const num = Number.isFinite(parsed) ? parsed : 0;
    const formatted = Math.round(num).toLocaleString("id-ID");
    return withPrefix ? `Rp ${formatted}` : formatted;
  }

  function formatWaktuWIB(dateInput = new Date(), withSeconds = false) {
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(date.getTime())) return "-";

    const options = {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    };
    if (withSeconds) {
      options.second = "2-digit";
    }

    const parts = new Intl.DateTimeFormat("id-ID", options).formatToParts(date);
    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });

    const hour = map.hour === "24" ? "00" : map.hour;
    const timePart = withSeconds
      ? `${hour}:${map.minute}:${map.second}`
      : `${hour}:${map.minute}`;

    return `${map.day} ${map.month} ${map.year}, ${timePart} WIB`;
  }

  function getTodayYMD(dateInput = new Date()) {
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
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || "").trim());
    if (!m) return String(ym || "");
    const year = m[1];
    const monthIdx = parseInt(m[2], 10) - 1;
    return `${BULAN_ID[monthIdx] || m[2]} ${year}`;
  }

  function parseCoord(val) {
    if (val === undefined || val === null || val === "") return NaN;
    return parseFloat(String(val).trim().replace(",", "."));
  }

  function haversineMeters(lat1, lng1, lat2, lng2) {
    const nLat1 = parseCoord(lat1);
    const nLng1 = parseCoord(lng1);
    const nLat2 = parseCoord(lat2);
    const nLng2 = parseCoord(lng2);
    if ([nLat1, nLng1, nLat2, nLng2].some((v) => isNaN(v))) return NaN;

    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(nLat2 - nLat1);
    const dLng = toRad(nLng2 - nLng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(nLat1)) * Math.cos(toRad(nLat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function parseBulanList(raw) {
    if (Array.isArray(raw)) {
      return raw.map((x) => String(x || "").trim()).filter(Boolean);
    }
    const str = String(raw || "").trim();
    if (!str) return [];
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x || "").trim()).filter(Boolean);
      }
    } catch (_) {
      // Lanjut fallback koma
    }
    return str.split(",").map((x) => x.trim()).filter(Boolean);
  }

  /**
   * Fungsi terpusat perhitungan status kas & tunggakan guru.
   * Dipakai identik di Portal, Bendahara, dan Rekap Kehadiran.
   */
  function hitungStatusKasGuru(guruId, kasLogs = [], pengaturan = []) {
    const settingsMap = {};
    if (Array.isArray(pengaturan)) {
      pengaturan.forEach((row) => {
        if (row && row.key) settingsMap[String(row.key).trim()] = String(row.value ?? "").trim();
      });
    } else if (pengaturan && typeof pengaturan === "object") {
      Object.assign(settingsMap, pengaturan);
    }

    const rawIuran = settingsMap.iuran_bulanan;
    const parsedIuran = rawIuran !== undefined && rawIuran !== "" ? Number(rawIuran) : NaN;
    const iuranBulanan = Number.isFinite(parsedIuran) && parsedIuran >= 0 ? parsedIuran : 20000;

    const currentYm = getCurrentYM();
    const kasMulai = /^\d{4}-\d{2}$/.test(settingsMap.kas_mulai_bulan || "")
      ? settingsMap.kas_mulai_bulan
      : currentYm;

    const requiredMonths = [];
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

    const paidSet = new Set();
    let totalDibayar = 0;

    (kasLogs || []).forEach((log) => {
      if (String(log.guru_id || "").trim() !== String(guruId || "").trim()) return;
      const nom = Number(log.nominal_total || 0);
      totalDibayar += Number.isFinite(nom) ? nom : 0;
      parseBulanList(log.bulan_list).forEach((cleanYm) => paidSet.add(cleanYm));
    });

    const paidMonths = Array.from(paidSet).sort();
    const unpaidMonths = requiredMonths.filter((ym) => !paidSet.has(ym));
    const totalTunggakan = unpaidMonths.length * iuranBulanan;
    const isLunas = unpaidMonths.length === 0;

    return {
      guruId: String(guruId || ""),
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
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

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

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = msg;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(-8px)";
      toast.style.transition = "all 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  async function compressImageToDataURL(fileOrCanvas, maxWidth = 960, quality = 0.78) {
    if (fileOrCanvas instanceof HTMLCanvasElement) {
      const srcW = fileOrCanvas.width;
      const srcH = fileOrCanvas.height;
      const scale = srcW > maxWidth ? maxWidth / srcW : 1;
      const targetW = Math.round(srcW * scale);
      const targetH = Math.round(srcH * scale);

      const outCanvas = document.createElement("canvas");
      outCanvas.width = targetW;
      outCanvas.height = targetH;
      const ctx = outCanvas.getContext("2d");
      if (!ctx) throw new Error("Gagal memproses kanvas gambar.");
      ctx.drawImage(fileOrCanvas, 0, 0, targetW, targetH);
      return outCanvas.toDataURL("image/jpeg", quality);
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
      reader.readAsDataURL(fileOrCanvas);
    });

    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Berkas gambar tidak valid."));
      image.src = dataUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const targetW = Math.round(img.width * scale);
    const targetH = Math.round(img.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Gagal memproses kanvas gambar.");
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return canvas.toDataURL("image/jpeg", quality);
  }

  function initPullToRefresh(callback) {
    if (typeof callback !== "function") return;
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
        if (window.scrollY === 0 && e.touches.length === 1) {
          startY = e.touches[0].clientY;
          pulling = true;
        }
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (e) => {
        if (!pulling) return;
        const deltaY = e.touches[0].clientY - startY;
        if (deltaY > 75 && window.scrollY === 0) {
          indicator.classList.add("active");
        }
      },
      { passive: true }
    );

    window.addEventListener("touchend", async () => {
      if (!pulling) return;
      pulling = false;
      if (indicator.classList.contains("active")) {
        try {
          await SigmaSync.flushOutbox();
          await callback();
        } finally {
          setTimeout(() => indicator.classList.remove("active"), 350);
        }
      }
    });
  }

  function initPWAInstall() {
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
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    return outcome === "accepted";
  }

  return {
    uid,
    escapeHTML,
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

window.CONFIG = CONFIG;
window.ASSETS = ASSETS;
window.SigmaDB = SigmaDB;
window.SigmaAuth = SigmaAuth;
window.SigmaSync = SigmaSync;
window.SigmaUtils = SigmaUtils;

// ============================================================================
// BOOTSTRAP OTOMATIS CORE ENGINE
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  bindAssetFallbacks(document);
  SigmaAuth.initIdleMonitor();
  SigmaSync.initAutoSync();
  SigmaUtils.initPWAInstall();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("[SIGMA R-2] Registrasi Service Worker:", err.message);
    });
  }
});
