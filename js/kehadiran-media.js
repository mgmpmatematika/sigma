/**
 * ============================================================================
 * SIGMA R-2 — MODUL GALERI FOTO LIVE & REKAP KEHADIRAN TERINTEGRASI KAS (FINAL)
 * File: ./js/kehadiran-media.js
 * Terhubung ke #tab-galeri & #tab-rekap pada kehadiran.html via window.KehadiranApp
 * Selaras 100% dengan skema Presensi & DataGuru di Code.gs
 * ============================================================================
 */
(function () {
  "use strict";

  const PAGE_SIZE_GALERI = 30;
  const DEFAULT_KETUA_NAMA = "ADE HIDAYATULLAH, M.Pd";
  const DEFAULT_SEKRETARIS_NAMA = "Elies Rosiana, S.Pd";

  const JSZIP_CDN_URLS = [
    "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
    "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"
  ];

  // State Menu 2: Galeri Foto Live
  const galeriState = {
    search: "",
    kategoriMode: "semua", // 'semua' | 'kegiatan' | 'bulan'
    kegiatanFilter: "",
    bulanFilter: "",
    sesiFilter: "semua", // 'semua' | 'Datang' | 'Pulang'
    page: 1,
    activeModalPhoto: null,
    isZipping: false
  };

  // State Menu 3: Rekap Kehadiran Terintegrasi Kas
  const rekapState = {
    timeMode: "semua", // 'semua' | 'bulan' | 'rentang'
    bulanFilter: "",
    dateFrom: "",
    dateTo: "",
    kegiatanFilter: "",
    search: "",
    sortBy: "nama_asc" // 'nama_asc' | 'nama_desc' | 'hadir_desc' | 'kas_status'
  };

  let isInitialized = false;
  let jsZipLoaderPromise = null;

  // ==========================================================================
  // 1. LOADER DINAMIS & AMAN UNTUK CDN JSZIP
  // ==========================================================================
  function loadJSZipSafely() {
    if (window.JSZip) {
      return Promise.resolve(window.JSZip);
    }
    if (jsZipLoaderPromise) {
      return jsZipLoaderPromise;
    }

    jsZipLoaderPromise = new Promise((resolve, reject) => {
      let idx = 0;

      function tryNextCdn() {
        if (window.JSZip) {
          resolve(window.JSZip);
          return;
        }
        if (idx >= JSZIP_CDN_URLS.length) {
          jsZipLoaderPromise = null;
          reject(new Error("Gagal memuat pustaka JSZip dari CDN. Periksa koneksi internet Anda."));
          return;
        }

        const url = JSZIP_CDN_URLS[idx++];
        const existing = document.querySelector(`script[src="${url}"]`);
        if (existing) {
          existing.addEventListener("load", () => {
            if (window.JSZip) resolve(window.JSZip);
            else tryNextCdn();
          });
          existing.addEventListener("error", tryNextCdn);
          return;
        }

        const script = document.createElement("script");
        script.src = url;
        script.async = true;
        script.onload = () => {
          if (window.JSZip) {
            resolve(window.JSZip);
          } else {
            tryNextCdn();
          }
        };
        script.onerror = () => {
          tryNextCdn();
        };
        document.head.appendChild(script);
      }

      tryNextCdn();
    });

    return jsZipLoaderPromise;
  }

  // ==========================================================================
  // 2. HELPER UTILITAS, WAKTU WIB, NORMALISASI SKEMA & RESOLUSI FOTO DRIVE
  // ==========================================================================
  function getStoreData() {
    if (window.KehadiranApp && typeof window.KehadiranApp.getStore === "function") {
      return window.KehadiranApp.getStore() || {};
    }
    return { Pengaturan: [], DataGuru: [], Presensi: [], KasLog: [] };
  }

  function getSettingsMap() {
    if (window.KehadiranApp && typeof window.KehadiranApp.getSettingsMap === "function") {
      return window.KehadiranApp.getSettingsMap() || {};
    }
    return {};
  }

  function getWIBDateString(dateInput) {
    const dt = dateInput ? new Date(dateInput) : new Date();
    const validDt = isNaN(dt.getTime()) ? new Date() : dt;
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(validDt);
  }

  function formatFullWIB(dateInput) {
    if (window.KehadiranApp && typeof window.KehadiranApp.formatFullWaktuWIB === "function") {
      return window.KehadiranApp.formatFullWaktuWIB(dateInput);
    }
    const dt = dateInput ? new Date(dateInput) : new Date();
    const validDt = isNaN(dt.getTime()) ? new Date() : dt;
    const formatted = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    }).format(validDt);
    return `${formatted} WIB`;
  }

  function formatIndoDateOnly(ymdStr) {
    if (!ymdStr || !/^\d{4}-\d{2}-\d{2}$/.test(ymdStr)) return ymdStr || "-";
    const [y, m, d] = ymdStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(dt);
  }

  function formatBulanIndo(ymStr) {
    if (window.SigmaUtils && typeof window.SigmaUtils.formatBulanIndo === "function") {
      return window.SigmaUtils.formatBulanIndo(ymStr);
    }
    if (!ymStr || !/^\d{4}-\d{2}$/.test(ymStr)) return ymStr || "-";
    const [y, m] = ymStr.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 15, 12, 0, 0));
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      month: "long",
      year: "numeric"
    }).format(dt);
  }

  function formatRupiah(num) {
    if (window.SigmaUtils && typeof window.SigmaUtils.formatRupiah === "function") {
      return window.SigmaUtils.formatRupiah(num);
    }
    const val = Number(num || 0);
    const absStr = Math.abs(Math.round(val))
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${val < 0 ? "-Rp " : "Rp "}${absStr}`;
  }

  function esc(str) {
    if (window.SigmaUtils && typeof window.SigmaUtils.escapeHTML === "function") {
      return window.SigmaUtils.escapeHTML(str);
    }
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg, type = "info") {
    if (window.SigmaUtils && typeof window.SigmaUtils.showToast === "function") {
      window.SigmaUtils.showToast(msg, type);
    } else {
      alert(msg);
    }
  }

  function playSound(name) {
    if (window.SigmaUtils && typeof window.SigmaUtils.playSound === "function") {
      window.SigmaUtils.playSound(name);
    }
  }

  // --- Helper Normalisasi Kolom Presensi (Code.gs) & Lookup DataGuru ---
  function buildGuruLookupMap(dataGuruList) {
    const byId = new Map();
    const byNama = new Map();
    (dataGuruList || []).forEach((g) => {
      const id = String(g.id || "").trim();
      const nama = String(g.nama || "").trim().toLowerCase();
      if (id) byId.set(id, g);
      if (nama) byNama.set(nama, g);
    });
    return { byId, byNama };
  }

  function resolveGuruProfile(rec, guruLookup) {
    if (!rec) return null;
    const lookup = guruLookup || buildGuruLookupMap((getStoreData() || {}).DataGuru);
    const gId = String(rec.guru_id || "").trim();
    if (gId && lookup.byId.has(gId)) return lookup.byId.get(gId);
    const gNama = String(rec.nama_guru || "").trim().toLowerCase();
    if (gNama && lookup.byNama.has(gNama)) return lookup.byNama.get(gNama);
    return null;
  }

  function getPresensiIso(rec) {
    return String(
      (rec && (rec.waktu_iso || rec.tanggal_iso || rec.created_at)) || ""
    ).trim();
  }

  function getPresensiYmd(rec) {
    if (!rec) return "";
    const direct = String(rec.tanggal_ymd || rec.tanggal_wib || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;
    if (direct) {
      const parsedDirect = new Date(direct);
      if (!isNaN(parsedDirect.getTime())) return getWIBDateString(parsedDirect);
    }
    const iso = getPresensiIso(rec);
    if (iso) {
      const parsedIso = new Date(iso);
      if (!isNaN(parsedIso.getTime())) return getWIBDateString(parsedIso);
    }
    return "";
  }

  function getPresensiWaktuWib(rec) {
    if (!rec) return formatFullWIB(new Date());
    if (rec.waktu_wib && String(rec.waktu_wib).trim()) {
      return String(rec.waktu_wib).trim();
    }
    const iso = getPresensiIso(rec);
    if (iso) {
      const parsed = new Date(iso);
      if (!isNaN(parsed.getTime())) return formatFullWIB(parsed);
    }
    const ymd = getPresensiYmd(rec);
    if (ymd) return `${formatIndoDateOnly(ymd)} (WIB)`;
    return formatFullWIB(new Date());
  }

  function getPresensiLokasi(rec) {
    const loc = rec ? String(rec.lokasi_teks || rec.tempat || "").trim() : "";
    if (loc) return loc;
    const settings = getSettingsMap();
    return String(settings.lokasi_nama || "SMP Negeri Rayon 2 Kab. Pandeglang").trim();
  }

  function getPresensiKegiatan(rec) {
    const keg = rec ? String(rec.kegiatan || "").trim() : "";
    if (keg) return keg;
    const settings = getSettingsMap();
    return String(settings.kegiatan_aktif || "Pertemuan Rutin MGMP Matematika Rayon 2").trim();
  }

  function getPresensiJenisHadir(rec) {
    return String((rec && (rec.jenis_hadir || rec.sub_status)) || "Datang").trim();
  }

  function getPresensiNamaGuru(rec, guruLookup) {
    const direct = rec ? String(rec.nama_guru || "").trim() : "";
    if (direct) return direct;
    const guru = resolveGuruProfile(rec, guruLookup);
    return guru ? String(guru.nama || "").trim() : "";
  }

  function getPresensiSekolah(rec, guruLookup) {
    const direct = rec ? String(rec.sekolah || "").trim() : "";
    if (direct) return direct;
    const guru = resolveGuruProfile(rec, guruLookup);
    return guru ? String(guru.sekolah || "").trim() : "";
  }

  function getPresensiKoordinat(rec) {
    if (!rec) return "-";
    if (rec.koordinat && String(rec.koordinat).trim()) {
      return String(rec.koordinat).trim();
    }
    const latStr = rec.lat !== undefined && rec.lat !== null ? String(rec.lat).trim() : "";
    const lngStr = rec.lng !== undefined && rec.lng !== null ? String(rec.lng).trim() : "";
    if (latStr && lngStr) {
      return `${latStr}, ${lngStr}`;
    }
    return "-";
  }

  function extractDriveFileId(rawUrlOrId) {
    const str = String(rawUrlOrId || "").trim();
    if (!str) return "";
    if (/^[a-zA-Z0-9_-]{20,}$/.test(str) && !str.includes("/")) {
      return str;
    }
    const patterns = [
      /\/file\/d\/([a-zA-Z0-9_-]+)/i,
      /\/d\/([a-zA-Z0-9_-]+)/i,
      /[?&]id=([a-zA-Z0-9_-]+)/i
    ];
    for (const rx of patterns) {
      const m = str.match(rx);
      if (m && m[1]) return m[1];
    }
    return "";
  }

  function resolvePresensiPhotoSources(rec) {
    const inlineB64 = String(rec.foto_base64 || "").trim();
    if (inlineB64) {
      const dataUrl = inlineB64.startsWith("data:image/")
        ? inlineB64
        : `data:image/jpeg;base64,${inlineB64}`;
      return {
        hasPhoto: true,
        fileId: "",
        displayUrl: dataUrl,
        candidateUrls: [dataUrl]
      };
    }

    const rawUrl = String(
      rec.foto_url || rec.photo_url || rec.url || rec.file_url || rec.gambar || ""
    ).trim();
    const fileId =
      String(rec.foto_id || rec.file_id || "").trim() || extractDriveFileId(rawUrl);

    if (fileId) {
      const lh3Url = `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1000`;
      const thumbUrl = `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1000`;
      const ucViewUrl = `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`;
      const candidates = [lh3Url, thumbUrl, ucViewUrl];
      if (rawUrl && !candidates.includes(rawUrl)) {
        candidates.push(rawUrl);
      }
      return {
        hasPhoto: true,
        fileId,
        displayUrl: lh3Url,
        candidateUrls: candidates
      };
    }

    if (rawUrl) {
      return {
        hasPhoto: true,
        fileId: "",
        displayUrl: rawUrl,
        candidateUrls: [rawUrl]
      };
    }

    return {
      hasPhoto: false,
      fileId: "",
      displayUrl: "",
      candidateUrls: []
    };
  }

  // ==========================================================================
  // 3. INJEKSI STYLE & LAYOUT UI UNTUK #tab-galeri DAN #tab-rekap
  // ==========================================================================
  function injectModuleStyles() {
    if (document.getElementById("kehadiran-media-styles")) return;
    const styleEl = document.createElement("style");
    styleEl.id = "kehadiran-media-styles";
    styleEl.textContent = `
      /* Grid Galeri Foto Live 2-3 Kolom Rasio 3:4 Portrait */
      .galeri-photo-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
      }

      @media (min-width: 560px) {
        .galeri-photo-grid {
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }
      }

      .galeri-card {
        position: relative;
        width: 100%;
        aspect-ratio: 3 / 4;
        border-radius: var(--radius-md);
        overflow: hidden;
        background: #0F172A;
        border: 1px solid var(--border);
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
        cursor: pointer;
        user-select: none;
      }

      .galeri-card-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        transition: transform 0.25s ease;
      }

      .galeri-card:hover .galeri-card-img {
        transform: scale(1.03);
      }

      /* Vignette Gradasi Gelap Halus di Bagian Bawah Foto */
      .galeri-card-vignette {
        position: absolute;
        inset: 0;
        background: linear-gradient(
          to top,
          rgba(8, 15, 30, 0.94) 0%,
          rgba(8, 15, 30, 0.68) 34%,
          rgba(8, 15, 30, 0.14) 64%,
          rgba(8, 15, 30, 0.22) 100%
        );
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 9px 10px 10px;
        pointer-events: none;
      }

      .galeri-card-top-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        pointer-events: auto;
      }

      .galeri-brand-pill {
        font-size: 0.62rem;
        font-weight: 800;
        letter-spacing: 0.06em;
        color: #FDE68A;
        background: rgba(15, 23, 42, 0.72);
        border: 1px solid rgba(253, 230, 138, 0.45);
        padding: 3px 7px;
        border-radius: 999px;
        backdrop-filter: blur(4px);
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);
      }

      .galeri-dl-mini-btn {
        width: 28px;
        height: 28px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.35);
        background: rgba(15, 23, 42, 0.78);
        color: #FFFFFF;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        backdrop-filter: blur(4px);
        transition: background-color 0.15s ease, transform 0.12s ease;
      }

      .galeri-dl-mini-btn:hover {
        background: var(--primary);
        border-color: #FDE68A;
        transform: scale(1.06);
      }

      .galeri-card-bottom-info {
        color: #FFFFFF;
      }

      .galeri-card-title-gold {
        font-size: 0.65rem;
        font-weight: 800;
        letter-spacing: 0.06em;
        color: #FDE68A;
        text-transform: uppercase;
        margin-bottom: 2px;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
      }

      .galeri-card-guru {
        font-size: 0.8rem;
        font-weight: 800;
        line-height: 1.25;
        color: #FFFFFF;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .galeri-card-sesi-tag {
        display: inline-block;
        margin-top: 3px;
        font-size: 0.64rem;
        font-weight: 700;
        color: #FEF3C7;
        background: rgba(212, 175, 55, 0.28);
        border: 1px solid rgba(253, 230, 138, 0.45);
        padding: 1px 6px;
        border-radius: 4px;
      }

      .galeri-card-meta {
        margin-top: 4px;
        font-size: 0.64rem;
        line-height: 1.3;
        color: #E2E8F0;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      /* Bar Unduh ZIP & Paginasi Galeri */
      .galeri-action-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        background: var(--surface-warm);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        padding: 9px 12px;
        margin-bottom: 12px;
      }

      .zip-progress-box {
        background: var(--surface);
        border: 1px solid var(--accent);
        border-radius: var(--radius-md);
        padding: 10px 12px;
        margin-bottom: 12px;
      }

      .zip-progress-track {
        width: 100%;
        height: 8px;
        background: #E2E8F0;
        border-radius: 999px;
        overflow: hidden;
        margin-top: 6px;
      }

      .zip-progress-fill {
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, var(--primary), var(--accent));
        border-radius: 999px;
        transition: width 0.2s ease;
      }

      .galeri-pagination-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 14px;
        padding: 8px 10px;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
      }

      /* Tabel Rekap Kehadiran Responsif */
      .rekap-keh-table-wrap {
        width: 100%;
        overflow-x: auto;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        -webkit-overflow-scrolling: touch;
      }

      .rekap-keh-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.81rem;
        min-width: 620px;
      }

      .rekap-keh-table th {
        background: var(--primary);
        color: #FFFFFF;
        font-weight: 700;
        text-align: left;
        padding: 9px 10px;
        white-space: nowrap;
        font-size: 0.75rem;
        letter-spacing: 0.02em;
      }

      .rekap-keh-table td {
        padding: 8px 10px;
        border-bottom: 1px solid var(--border);
        vertical-align: middle;
        color: var(--text);
      }

      .rekap-keh-table tbody tr:nth-child(even) {
        background: var(--surface-warm);
      }

      .rekap-keh-center {
        text-align: center !important;
        font-variant-numeric: tabular-nums;
      }
    `;
    document.head.appendChild(styleEl);
  }

  function buildGaleriAndRekapMarkup() {
    // 1. Struktur Lengkap #tab-galeri
    const tabGaleri = document.getElementById("tab-galeri");
    if (tabGaleri) {
      tabGaleri.innerHTML = `
        <div class="section-header">
          <h2 class="h2">Galeri Foto Live (3:4)</h2>
          <span id="galeri-count-badge" class="badge badge-navy">0 Foto</span>
        </div>

        <!-- Pencarian Nama Guru / Kegiatan -->
        <div class="form-group" style="margin-bottom:8px;">
          <input
            type="search"
            id="search-galeri"
            class="form-control"
            placeholder="Cari nama guru, sekolah, lokasi, atau nama kegiatan..."
          />
        </div>

        <!-- Filter Kategori: Semua / Per Nama Kegiatan / Per Bulan -->
        <div id="galeri-kategori-mode-chips" class="chip-bar" role="tablist" aria-label="Kategori Filter Galeri">
          <button type="button" class="chip active" data-galeri-kat-mode="semua">Semua Kategori</button>
          <button type="button" class="chip" data-galeri-kat-mode="kegiatan">Per Nama Kegiatan</button>
          <button type="button" class="chip" data-galeri-kat-mode="bulan">Per Bulan</button>
        </div>

        <div id="galeri-wrap-kegiatan" class="form-group" style="display:none; margin-bottom:8px;">
          <label for="galeri-filter-kegiatan" class="form-label">Pilih Nama Kegiatan</label>
          <select id="galeri-filter-kegiatan" class="form-control">
            <option value="">Semua Nama Kegiatan</option>
          </select>
        </div>

        <div id="galeri-wrap-bulan" class="form-group" style="display:none; margin-bottom:8px;">
          <label for="galeri-filter-bulan" class="form-label">Pilih Bulan Kegiatan</label>
          <input type="month" id="galeri-filter-bulan" class="form-control" />
        </div>

        <!-- Filter Sesi Hadir (Semua / Datang / Pulang) -->
        <div id="galeri-filter-chips" class="chip-bar" role="tablist" aria-label="Filter Sesi Presensi">
          <button type="button" class="chip active" data-galeri-sesi="semua">Semua Sesi</button>
          <button type="button" class="chip" data-galeri-sesi="Datang">Hadir Datang</button>
          <button type="button" class="chip" data-galeri-sesi="Pulang">Hadir Pulang</button>
        </div>

        <!-- Bar Unduh Semua per Kategori (.zip) -->
        <div class="galeri-action-strip">
          <div class="text-xs text-muted">
            Siap Story WA/IG (900&times;1200 px)
          </div>
          <button type="button" id="btn-galeri-download-zip" class="btn btn-gold btn-sm">
            Unduh Semua (.zip)
          </button>
        </div>

        <!-- Indikator Progres Pembuatan ZIP -->
        <div id="galeri-zip-progress-wrap" class="zip-progress-box" style="display:none;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span id="galeri-zip-progress-text" class="text-xs fw-bold text-primary">Menyiapkan arsip ZIP...</span>
            <span id="galeri-zip-progress-pct" class="text-xs fw-bold text-primary">0%</span>
          </div>
          <div class="zip-progress-track">
            <div id="galeri-zip-progress-fill" class="zip-progress-fill"></div>
          </div>
        </div>

        <!-- Grid 2-3 Kolom Rasio 3:4 Portrait -->
        <div id="galeri-grid" class="galeri-photo-grid"></div>

        <!-- Paginasi Maksimal 30 Foto per Halaman -->
        <div id="galeri-pagination-bar" class="galeri-pagination-bar" style="display:none;">
          <button type="button" id="btn-galeri-prev" class="btn btn-outline btn-sm">&larr; Sebelumnya</button>
          <span id="galeri-page-info" class="text-xs fw-bold text-muted">Halaman 1 / 1</span>
          <button type="button" id="btn-galeri-next" class="btn btn-outline btn-sm">Berikutnya &rarr;</button>
        </div>
      `;
    }

    // 2. Struktur Lengkap #tab-rekap
    const tabRekap = document.getElementById("tab-rekap");
    if (tabRekap) {
      tabRekap.innerHTML = `
        <div class="section-header">
          <h2 class="h2">Rekap Kehadiran &amp; Status Kas</h2>
          <span id="rekap-kehadiran-badge" class="badge badge-navy">0 Guru</span>
        </div>

        <!-- Filter Kategori Waktu: Keseluruhan (Semua) / Per Bulan / Rentang Tanggal -->
        <div id="rekap-time-mode-chips" class="chip-bar" role="tablist" aria-label="Filter Kategori Waktu">
          <button type="button" class="chip active" data-rekap-time="semua">Keseluruhan (Semua)</button>
          <button type="button" class="chip" data-rekap-time="bulan">Per Bulan</button>
          <button type="button" class="chip" data-rekap-time="rentang">Rentang Tanggal</button>
        </div>

        <div id="rekap-wrap-bulan" class="form-group" style="display:none; margin-bottom:8px;">
          <label for="rekap-filter-bulan" class="form-label">Pilih Bulan Laporan</label>
          <input type="month" id="rekap-filter-bulan" class="form-control" />
        </div>

        <div id="rekap-wrap-rentang" class="form-group" style="display:none; margin-bottom:8px;">
          <div class="flat-panel-warm" style="padding:10px 12px;">
            <div class="form-grid-2">
              <div class="form-group" style="margin-bottom:0;">
                <label for="rekap-filter-date-from" class="form-label">Dari Tanggal</label>
                <input type="date" id="rekap-filter-date-from" class="form-control" />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label for="rekap-filter-date-to" class="form-label">Sampai Tanggal</label>
                <input type="date" id="rekap-filter-date-to" class="form-control" />
              </div>
            </div>
          </div>
        </div>

        <!-- Filter Kegiatan Tertentu -->
        <div class="form-group" style="margin-bottom:8px;">
          <label for="rekap-kehadiran-kegiatan" class="form-label">Filter Kegiatan Tertentu</label>
          <select id="rekap-kehadiran-kegiatan" class="form-control">
            <option value="">Keseluruhan Kegiatan (Semua)</option>
          </select>
        </div>

        <!-- Pencarian Nama/Sekolah + Alat Sortir Berfungsi Penuh -->
        <div class="form-grid-2" style="margin-bottom:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label for="rekap-search-guru" class="form-label">Cari Guru / Sekolah</label>
            <input
              type="search"
              id="rekap-search-guru"
              class="form-control"
              placeholder="Ketik nama atau sekolah..."
            />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label for="rekap-sort-select" class="form-label">Urutkan Berdasarkan</label>
            <select id="rekap-sort-select" class="form-control">
              <option value="nama_asc">Nama (A–Z)</option>
              <option value="nama_desc">Nama (Z–A)</option>
              <option value="hadir_desc">Hadir Terbanyak</option>
              <option value="kas_status">Status Kas (Lunas/Belum Lunas)</option>
            </select>
          </div>
        </div>

        <!-- Ringkasan Statistik Kehadiran & Kas -->
        <div id="rekap-kehadiran-stats" class="stat-strip"></div>

        <!-- Tombol Cetak / Unduh PDF A4 & Unduh DOCX A4 -->
        <div id="rekap-kehadiran-export-bar" style="display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px;">
          <button type="button" id="btn-kehadiran-print-pdf" class="btn btn-primary btn-sm" style="flex:1; min-width:140px;">
            Cetak / Unduh PDF A4
          </button>
          <button type="button" id="btn-kehadiran-download-docx" class="btn btn-gold btn-sm" style="flex:1; min-width:140px;">
            Unduh DOCX A4
          </button>
        </div>

        <!-- Tabel Rekapitulasi Kehadiran Per Guru Terintegrasi Status Kas -->
        <div id="rekap-kehadiran-list"></div>
      `;
    }
  }

  // ==========================================================================
  // 4. EVENT LISTENERS GALERI, MODAL PRATINJAU & REKAP
  // ==========================================================================
  function bindAllEvents() {
    // --- GALERI EVENTS ---
    const searchGaleriEl = document.getElementById("search-galeri");
    if (searchGaleriEl) {
      searchGaleriEl.addEventListener("input", () => {
        galeriState.search = searchGaleriEl.value.trim().toLowerCase();
        galeriState.page = 1;
        renderGaleriTab();
      });
    }

    document.querySelectorAll("[data-galeri-kat-mode]").forEach((chip) => {
      chip.addEventListener("click", () => {
        playSound("click");
        document.querySelectorAll("[data-galeri-kat-mode]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");

        galeriState.kategoriMode = chip.getAttribute("data-galeri-kat-mode") || "semua";
        galeriState.page = 1;

        const wrapKeg = document.getElementById("galeri-wrap-kegiatan");
        const wrapBln = document.getElementById("galeri-wrap-bulan");

        if (galeriState.kategoriMode === "kegiatan") {
          if (wrapKeg) wrapKeg.style.display = "block";
          if (wrapBln) wrapBln.style.display = "none";
        } else if (galeriState.kategoriMode === "bulan") {
          if (wrapKeg) wrapKeg.style.display = "none";
          if (wrapBln) wrapBln.style.display = "block";
          const blnInput = document.getElementById("galeri-filter-bulan");
          if (blnInput && !blnInput.value) {
            const curYm = getWIBDateString(new Date()).slice(0, 7);
            blnInput.value = curYm;
            galeriState.bulanFilter = curYm;
          }
        } else {
          if (wrapKeg) wrapKeg.style.display = "none";
          if (wrapBln) wrapBln.style.display = "none";
        }

        renderGaleriTab();
      });
    });

    const galeriKegSel = document.getElementById("galeri-filter-kegiatan");
    if (galeriKegSel) {
      galeriKegSel.addEventListener("change", () => {
        galeriState.kegiatanFilter = galeriKegSel.value;
        galeriState.page = 1;
        renderGaleriTab();
      });
    }

    const galeriBlnInput = document.getElementById("galeri-filter-bulan");
    if (galeriBlnInput) {
      galeriBlnInput.addEventListener("change", () => {
        galeriState.bulanFilter = galeriBlnInput.value;
        galeriState.page = 1;
        renderGaleriTab();
      });
    }

    document.querySelectorAll("[data-galeri-sesi]").forEach((chip) => {
      chip.addEventListener("click", () => {
        playSound("click");
        document.querySelectorAll("[data-galeri-sesi]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        galeriState.sesiFilter = chip.getAttribute("data-galeri-sesi") || "semua";
        galeriState.page = 1;
        renderGaleriTab();
      });
    });

    const btnPrevGal = document.getElementById("btn-galeri-prev");
    if (btnPrevGal) {
      btnPrevGal.addEventListener("click", () => {
        if (galeriState.page > 1) {
          galeriState.page -= 1;
          renderGaleriTab();
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      });
    }

    const btnNextGal = document.getElementById("btn-galeri-next");
    if (btnNextGal) {
      btnNextGal.addEventListener("click", () => {
        galeriState.page += 1;
        renderGaleriTab();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    const btnZipAll = document.getElementById("btn-galeri-download-zip");
    if (btnZipAll) {
      btnZipAll.addEventListener("click", handleDownloadAllZip);
    }

    // Modal Galeri Preview Events
    const btnCloseModal = document.getElementById("btn-close-galeri-preview");
    if (btnCloseModal) {
      btnCloseModal.addEventListener("click", closeGaleriPreviewModal);
    }

    const modalGaleri = document.getElementById("modal-galeri-preview");
    if (modalGaleri) {
      modalGaleri.addEventListener("click", (e) => {
        if (e.target.id === "modal-galeri-preview") closeGaleriPreviewModal();
      });
    }

    const btnModalDlJpg = document.getElementById("btn-galeri-download-jpg");
    if (btnModalDlJpg) {
      btnModalDlJpg.addEventListener("click", () => {
        if (galeriState.activeModalPhoto) {
          handleDownloadSingleWatermarkedJPG(galeriState.activeModalPhoto);
        }
      });
    }

    const btnModalShareStory = document.getElementById("btn-galeri-share-story");
    if (btnModalShareStory) {
      btnModalShareStory.addEventListener("click", () => {
        if (galeriState.activeModalPhoto) {
          handleShareSingleStoryJPG(galeriState.activeModalPhoto);
        }
      });
    }

    const btnModalDel = document.getElementById("btn-galeri-delete-item");
    if (btnModalDel) {
      btnModalDel.addEventListener("click", async () => {
        const photo = galeriState.activeModalPhoto;
        if (!photo) return;
        const namaGuru = getPresensiNamaGuru(photo) || "Guru";
        if (!confirm(`Hapus foto presensi milik ${namaGuru} ini?`)) return;

        if (window.KehadiranApp && typeof window.KehadiranApp.deleteRow === "function") {
          await window.KehadiranApp.deleteRow("Presensi", photo.id);
        }
        closeGaleriPreviewModal();
        toast("Foto dan catatan presensi dihapus.", "info");
      });
    }

    // --- REKAP EVENTS ---
    document.querySelectorAll("[data-rekap-time]").forEach((chip) => {
      chip.addEventListener("click", () => {
        playSound("click");
        document.querySelectorAll("[data-rekap-time]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");

        rekapState.timeMode = chip.getAttribute("data-rekap-time") || "semua";
        const wrapBln = document.getElementById("rekap-wrap-bulan");
        const wrapRng = document.getElementById("rekap-wrap-rentang");

        if (rekapState.timeMode === "bulan") {
          if (wrapBln) wrapBln.style.display = "block";
          if (wrapRng) wrapRng.style.display = "none";
          const blnEl = document.getElementById("rekap-filter-bulan");
          if (blnEl && !blnEl.value) {
            const curYm = getWIBDateString(new Date()).slice(0, 7);
            blnEl.value = curYm;
            rekapState.bulanFilter = curYm;
          }
        } else if (rekapState.timeMode === "rentang") {
          if (wrapBln) wrapBln.style.display = "none";
          if (wrapRng) wrapRng.style.display = "block";
          const todayWIB = getWIBDateString(new Date());
          const firstDay = `${todayWIB.slice(0, 7)}-01`;
          const fromEl = document.getElementById("rekap-filter-date-from");
          const toEl = document.getElementById("rekap-filter-date-to");
          if (fromEl && !fromEl.value) {
            fromEl.value = firstDay;
            rekapState.dateFrom = firstDay;
          }
          if (toEl && !toEl.value) {
            toEl.value = todayWIB;
            rekapState.dateTo = todayWIB;
          }
        } else {
          if (wrapBln) wrapBln.style.display = "none";
          if (wrapRng) wrapRng.style.display = "none";
        }

        renderRekapTab();
      });
    });

    const rekapBlnEl = document.getElementById("rekap-filter-bulan");
    if (rekapBlnEl) {
      rekapBlnEl.addEventListener("change", () => {
        rekapState.bulanFilter = rekapBlnEl.value;
        renderRekapTab();
      });
    }

    const rekapFromEl = document.getElementById("rekap-filter-date-from");
    const rekapToEl = document.getElementById("rekap-filter-date-to");
    if (rekapFromEl) {
      rekapFromEl.addEventListener("change", () => {
        rekapState.dateFrom = rekapFromEl.value;
        renderRekapTab();
      });
    }
    if (rekapToEl) {
      rekapToEl.addEventListener("change", () => {
        rekapState.dateTo = rekapToEl.value;
        renderRekapTab();
      });
    }

    const rekapKegSel = document.getElementById("rekap-kehadiran-kegiatan");
    if (rekapKegSel) {
      rekapKegSel.addEventListener("change", () => {
        rekapState.kegiatanFilter = rekapKegSel.value;
        renderRekapTab();
      });
    }

    const rekapSearchEl = document.getElementById("rekap-search-guru");
    if (rekapSearchEl) {
      rekapSearchEl.addEventListener("input", () => {
        rekapState.search = rekapSearchEl.value.trim().toLowerCase();
        renderRekapTab();
      });
    }

    const rekapSortSel = document.getElementById("rekap-sort-select");
    if (rekapSortSel) {
      rekapSortSel.addEventListener("change", () => {
        rekapState.sortBy = rekapSortSel.value;
        renderRekapTab();
      });
    }

    const btnPdf = document.getElementById("btn-kehadiran-print-pdf");
    if (btnPdf) {
      btnPdf.addEventListener("click", handleExportKehadiranPDF);
    }

    const btnDocx = document.getElementById("btn-kehadiran-download-docx");
    if (btnDocx) {
      btnDocx.addEventListener("click", handleExportKehadiranDOCX);
    }
  }

  function openGaleriPreviewModal(photo) {
    galeriState.activeModalPhoto = photo;
    const storeData = getStoreData();
    const guruLookup = buildGuruLookupMap(storeData.DataGuru || []);
    const sources = resolvePresensiPhotoSources(photo);

    const imgEl = document.getElementById("galeri-modal-img");
    const titleEl = document.getElementById("modal-galeri-title");
    const metaEl = document.getElementById("galeri-modal-meta");

    const namaGuru = getPresensiNamaGuru(photo, guruLookup) || "Guru";
    const sekolahStr = getPresensiSekolah(photo, guruLookup) || "-";
    const jenisHadir = getPresensiJenisHadir(photo);
    const waktuStr = getPresensiWaktuWib(photo);
    const lokasiStr = getPresensiLokasi(photo);
    const kegiatanStr = getPresensiKegiatan(photo);
    const koordinatStr = getPresensiKoordinat(photo);

    if (titleEl) {
      titleEl.textContent = `${namaGuru} — Hadir (${jenisHadir})`;
    }

    if (imgEl) {
      imgEl.dataset.fallbackIdx = "0";
      imgEl.src = sources.candidateUrls[0] || "";
      imgEl.onerror = function () {
        const nextIdx = Number(imgEl.dataset.fallbackIdx || 0) + 1;
        if (nextIdx < sources.candidateUrls.length) {
          imgEl.dataset.fallbackIdx = String(nextIdx);
          imgEl.src = sources.candidateUrls[nextIdx];
        }
      };
    }

    if (metaEl) {
      metaEl.innerHTML = `
        <div><strong>Nama Guru :</strong> ${esc(namaGuru)} (${esc(sekolahStr)})</div>
        <div><strong>Status    :</strong> Hadir (${esc(jenisHadir)})</div>
        <div><strong>Waktu WIB :</strong> ${esc(waktuStr)}</div>
        <div><strong>Kegiatan  :</strong> ${esc(kegiatanStr)}</div>
        <div><strong>Lokasi    :</strong> ${esc(lokasiStr)} (${esc(koordinatStr)})</div>
      `;
    }

    if (window.KehadiranApp && typeof window.KehadiranApp.openModal === "function") {
      window.KehadiranApp.openModal("modal-galeri-preview");
    } else {
      const m = document.getElementById("modal-galeri-preview");
      if (m) m.classList.add("open");
    }
  }

  function closeGaleriPreviewModal() {
    galeriState.activeModalPhoto = null;
    if (window.KehadiranApp && typeof window.KehadiranApp.closeModal === "function") {
      window.KehadiranApp.closeModal("modal-galeri-preview");
    } else {
      const m = document.getElementById("modal-galeri-preview");
      if (m) m.classList.remove("open");
    }
  }

  // ==========================================================================
  // 5. LOGIKA & RENDER MENU 2: GALERI FOTO LIVE (3:4 ESTETIK)
  // ==========================================================================
  function populateGaleriKegiatanDropdown(allPresensi) {
    const sel = document.getElementById("galeri-filter-kegiatan");
    if (!sel) return;

    const settings = getSettingsMap();
    const kegMap = new Map();

    (allPresensi || []).forEach((p) => {
      const k = String(p.kegiatan || "").trim();
      if (k && !kegMap.has(k.toLowerCase())) {
        kegMap.set(k.toLowerCase(), k);
      }
    });

    const activeSettingKeg = String(settings.kegiatan_aktif || "").trim();
    if (activeSettingKeg && !kegMap.has(activeSettingKeg.toLowerCase())) {
      kegMap.set(activeSettingKeg.toLowerCase(), activeSettingKeg);
    }

    const sortedKeg = Array.from(kegMap.values()).sort((a, b) => a.localeCompare(b));
    sel.innerHTML =
      `<option value="">Semua Nama Kegiatan</option>` +
      sortedKeg.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join("");

    if (sortedKeg.includes(galeriState.kegiatanFilter)) {
      sel.value = galeriState.kegiatanFilter;
    } else {
      galeriState.kegiatanFilter = "";
      sel.value = "";
    }
  }

  function getFilteredGaleriPhotos() {
    const storeData = getStoreData();
    const guruLookup = buildGuruLookupMap(storeData.DataGuru || []);
    const allPresensi = [...(storeData.Presensi || [])].sort((a, b) =>
      getPresensiIso(b).localeCompare(getPresensiIso(a))
    );

    populateGaleriKegiatanDropdown(allPresensi);

    return allPresensi.filter((rec) => {
      const sources = resolvePresensiPhotoSources(rec);
      if (!sources.hasPhoto) return false;

      // Filter Kategori (Per Nama Kegiatan / Per Bulan / Semua)
      if (galeriState.kategoriMode === "kegiatan" && galeriState.kegiatanFilter) {
        const recKeg = String(rec.kegiatan || "").trim().toLowerCase();
        if (recKeg !== galeriState.kegiatanFilter.toLowerCase()) return false;
      } else if (galeriState.kategoriMode === "bulan" && galeriState.bulanFilter) {
        const recDate = getPresensiYmd(rec);
        if (!recDate || recDate.slice(0, 7) !== galeriState.bulanFilter) return false;
      }

      // Filter Sesi Hadir (Datang / Pulang)
      if (galeriState.sesiFilter !== "semua") {
        const sesi = getPresensiJenisHadir(rec).toLowerCase();
        if (sesi !== galeriState.sesiFilter.toLowerCase()) return false;
      }

      // Filter Pencarian Nama Guru / Kegiatan / Lokasi / Sekolah (via lookup DataGuru)
      if (galeriState.search) {
        const q = galeriState.search;
        const matchNama = getPresensiNamaGuru(rec, guruLookup).toLowerCase().includes(q);
        const matchKeg = getPresensiKegiatan(rec).toLowerCase().includes(q);
        const matchTempat = getPresensiLokasi(rec).toLowerCase().includes(q);
        const matchSekolah = getPresensiSekolah(rec, guruLookup).toLowerCase().includes(q);
        if (!matchNama && !matchKeg && !matchTempat && !matchSekolah) return false;
      }

      return true;
    });
  }

  function renderGaleriTab() {
    const storeData = getStoreData();
    const guruLookup = buildGuruLookupMap(storeData.DataGuru || []);
    const filteredPhotos = getFilteredGaleriPhotos();

    const badgeEl = document.getElementById("galeri-count-badge");
    if (badgeEl) {
      badgeEl.textContent = `${filteredPhotos.length} Foto`;
    }

    const gridEl = document.getElementById("galeri-grid");
    const pagBar = document.getElementById("galeri-pagination-bar");
    if (!gridEl) return;

    if (!filteredPhotos.length) {
      gridEl.className = "";
      gridEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Belum Ada Foto Presensi</div>
          <div class="empty-state-desc">Foto kehadiran live dari menu Presensi akan tampil otomatis di sini.</div>
        </div>
      `;
      if (pagBar) pagBar.style.display = "none";
      return;
    }

    gridEl.className = "galeri-photo-grid";

    // Paginasi maksimal 30 foto per halaman
    const totalPages = Math.max(1, Math.ceil(filteredPhotos.length / PAGE_SIZE_GALERI));
    if (galeriState.page > totalPages) galeriState.page = totalPages;
    if (galeriState.page < 1) galeriState.page = 1;

    const startIdx = (galeriState.page - 1) * PAGE_SIZE_GALERI;
    const pagePhotos = filteredPhotos.slice(startIdx, startIdx + PAGE_SIZE_GALERI);

    gridEl.innerHTML = pagePhotos
      .map((photo) => {
        const sources = resolvePresensiPhotoSources(photo);
        const namaGuru = getPresensiNamaGuru(photo, guruLookup) || "Anggota MGMP";
        const jenisHadir = getPresensiJenisHadir(photo);
        const waktuStr = getPresensiWaktuWib(photo);
        const lokasiStr = getPresensiLokasi(photo);
        const kegiatanStr = getPresensiKegiatan(photo);
        const lokasiKegStr = [lokasiStr, kegiatanStr].filter(Boolean).join(" • ") || "MGMP Matematika Rayon 2";
        const fallbackAttr = esc(JSON.stringify(sources.candidateUrls));

        return `
          <article class="galeri-card" data-open-photo-id="${esc(photo.id)}">
            <img
              class="galeri-card-img"
              src="${esc(sources.displayUrl)}"
              data-candidates="${fallbackAttr}"
              data-cand-idx="0"
              alt="Foto ${esc(namaGuru)}"
              loading="lazy"
            />
            <div class="galeri-card-vignette">
              <div class="galeri-card-top-bar">
                <span class="galeri-brand-pill">SIGMA RAYON 2</span>
                <button
                  type="button"
                  class="galeri-dl-mini-btn"
                  data-quick-dl-id="${esc(photo.id)}"
                  title="Unduh Foto Siap Story (900x1200 JPG)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="7 10 12 15 17 10"></polyline>
                    <line x1="12" y1="15" x2="12" y2="3"></line>
                  </svg>
                </button>
              </div>

              <div class="galeri-card-bottom-info">
                <div class="galeri-card-title-gold">SIGMA RAYON 2</div>
                <div class="galeri-card-guru">${esc(namaGuru)}</div>
                <div class="galeri-card-sesi-tag">Hadir &bull; ${esc(jenisHadir)}</div>
                <div class="galeri-card-meta">
                  <div>${esc(waktuStr)}</div>
                  <div>${esc(lokasiKegStr)}</div>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    // Image multi-source fallback handler
    gridEl.querySelectorAll("img[data-candidates]").forEach((imgEl) => {
      imgEl.addEventListener("error", () => {
        try {
          const list = JSON.parse(imgEl.getAttribute("data-candidates") || "[]");
          const nextIdx = Number(imgEl.getAttribute("data-cand-idx") || 0) + 1;
          if (nextIdx < list.length) {
            imgEl.setAttribute("data-cand-idx", String(nextIdx));
            imgEl.src = list[nextIdx];
          }
        } catch (_) {}
      });
    });

    // Klik kartu foto -> buka modal pratinjau
    gridEl.querySelectorAll("[data-open-photo-id]").forEach((cardEl) => {
      cardEl.addEventListener("click", (e) => {
        if (e.target.closest("[data-quick-dl-id]")) return;
        const pId = cardEl.getAttribute("data-open-photo-id");
        const found = pagePhotos.find((x) => String(x.id) === pId);
        if (found) openGaleriPreviewModal(found);
      });
    });

    // Klik tombol unduh satuan langsung pada kartu foto
    gridEl.querySelectorAll("[data-quick-dl-id]").forEach((btnEl) => {
      btnEl.addEventListener("click", (e) => {
        e.stopPropagation();
        const pId = btnEl.getAttribute("data-quick-dl-id");
        const found = pagePhotos.find((x) => String(x.id) === pId);
        if (found) handleDownloadSingleWatermarkedJPG(found);
      });
    });

    // Kontrol paginasi
    if (pagBar) {
      if (filteredPhotos.length > PAGE_SIZE_GALERI) {
        pagBar.style.display = "flex";
        document.getElementById("galeri-page-info").textContent =
          `Halaman ${galeriState.page} / ${totalPages} (${filteredPhotos.length} foto)`;
        document.getElementById("btn-galeri-prev").disabled = galeriState.page <= 1;
        document.getElementById("btn-galeri-next").disabled = galeriState.page >= totalPages;
      } else {
        pagBar.style.display = "none";
      }
    }
  }

  // ==========================================================================
  // 6. CANVAS ENGINE: BAKAR VIGNETTE & WATERMARK "SIGMA RAYON 2" (900x1200 JPG)
  // ==========================================================================
  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function loadCorsImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!url.startsWith("data:")) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Gagal memuat sumber gambar."));
      img.src = url;
    });
  }

  async function resolveDrawableImage(photo) {
    const sources = resolvePresensiPhotoSources(photo);
    for (const candidateUrl of sources.candidateUrls) {
      try {
        const img = await loadCorsImage(candidateUrl);
        if (img && img.naturalWidth > 0) return img;
      } catch (_) {}
    }

    // Fallback: minta base64 dari server GAS jika tersedia dan fileId ada
    if (sources.fileId && window.SigmaSync && typeof window.SigmaSync.apiCall === "function") {
      try {
        const session =
          window.KehadiranApp && typeof window.KehadiranApp.getSession === "function"
            ? window.KehadiranApp.getSession()
            : null;
        const res = await window.SigmaSync.apiCall(
          "getFileBase64",
          { file_id: sources.fileId },
          session
        );
        const b64 = res && res.data && (res.data.base64 || res.data.dataUrl);
        if (b64) {
          const mimeType = (res && res.data && res.data.mime_type) || "image/jpeg";
          const dataUrl = String(b64).startsWith("data:image/")
            ? b64
            : `data:${mimeType};base64,${b64}`;
          const img = await loadCorsImage(dataUrl);
          if (img && img.naturalWidth > 0) return img;
        }
      } catch (_) {}
    }

    return null;
  }

  function wrapCanvasLines(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
      const testLine = `${currentLine} ${words[i]}`;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
    return lines;
  }

  async function renderWatermarkedPhotoBlob(photo, guruLookup) {
    const W = 900;
    const H = 1200;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const lookup = guruLookup || buildGuruLookupMap((getStoreData() || {}).DataGuru || []);
    const img = await resolveDrawableImage(photo);

    if (img) {
      // Crop center cover ke rasio 3:4 (900 x 1200)
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const targetRatio = W / H;
      const imgRatio = iw / ih;

      let sx = 0;
      let sy = 0;
      let sw = iw;
      let sh = ih;

      if (imgRatio > targetRatio) {
        sw = Math.round(ih * targetRatio);
        sx = Math.round((iw - sw) / 2);
      } else if (imgRatio < targetRatio) {
        sh = Math.round(iw / targetRatio);
        sy = Math.round((ih - sh) / 2);
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    } else {
      // Latar Navy resmi apabila gambar sumber tidak dapat diakses
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, "#1B365D");
      bgGrad.addColorStop(1, "#0B1324");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);
    }

    // 1. Efek Vignette Gradasi Gelap Halus di Bagian Atas & Bawah
    const topVignette = ctx.createLinearGradient(0, 0, 0, 190);
    topVignette.addColorStop(0, "rgba(8, 15, 30, 0.62)");
    topVignette.addColorStop(1, "rgba(8, 15, 30, 0)");
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, W, 190);

    const bottomVignette = ctx.createLinearGradient(0, 560, 0, H);
    bottomVignette.addColorStop(0, "rgba(8, 15, 30, 0)");
    bottomVignette.addColorStop(0.45, "rgba(8, 15, 30, 0.62)");
    bottomVignette.addColorStop(0.78, "rgba(8, 15, 30, 0.88)");
    bottomVignette.addColorStop(1, "rgba(6, 12, 24, 0.96)");
    ctx.fillStyle = bottomVignette;
    ctx.fillRect(0, 560, W, H - 560);

    // Bingkai tipis emas elegan di tepi dalam
    ctx.strokeStyle = "rgba(253, 230, 138, 0.35)";
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // 2. Header Watermark Kiri Atas: "SIGMA RAYON 2" (Kompatibel Semua WebView)
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.strokeStyle = "rgba(253, 230, 138, 0.7)";
    ctx.lineWidth = 2;
    const pillX = 48;
    const pillY = 48;
    const pillW = 248;
    const pillH = 44;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#FDE68A";
    ctx.font = "800 20px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SIGMA RAYON 2", pillX + pillW / 2, pillY + pillH / 2 + 1);
    ctx.restore();

    // 3. Teks Bawah Estetik (Mulai dari bawah ke atas agar dinamis mengikuti jumlah baris)
    const padX = 52;
    const maxTextW = W - padX * 2;
    let cursorY = H - 54;

    const jenisHadir = getPresensiJenisHadir(photo);
    const waktuStr = getPresensiWaktuWib(photo);
    const tempatStr = getPresensiLokasi(photo);
    const kegiatanStr = getPresensiKegiatan(photo);
    const namaGuruStr = getPresensiNamaGuru(photo, lookup) || "Anggota MGMP";
    const sekolahStr = getPresensiSekolah(photo, lookup);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;

    // Baris Lokasi & Kegiatan
    ctx.font = "600 22px sans-serif";
    ctx.fillStyle = "#E2E8F0";
    const locLines = wrapCanvasLines(ctx, `${tempatStr} • ${kegiatanStr}`, maxTextW).slice(0, 2);
    for (let i = locLines.length - 1; i >= 0; i--) {
      ctx.fillText(locLines[i], padX, cursorY);
      cursorY -= 30;
    }

    // Baris Waktu WIB
    cursorY -= 4;
    ctx.font = "700 23px sans-serif";
    ctx.fillStyle = "#FDE68A";
    ctx.fillText(waktuStr, padX, cursorY);
    cursorY -= 38;

    // Pill Status Hadir + Asal Sekolah (hasil lookup DataGuru bila kolom sekolah kosong)
    const statusLabel = `HADIR (${jenisHadir.toUpperCase()})${sekolahStr ? `  •  ${sekolahStr}` : ""}`;
    ctx.font = "700 21px sans-serif";
    ctx.fillStyle = "#FFFFFF";
    const subLines = wrapCanvasLines(ctx, statusLabel, maxTextW).slice(0, 2);
    for (let i = subLines.length - 1; i >= 0; i--) {
      ctx.fillText(subLines[i], padX, cursorY);
      cursorY -= 29;
    }

    // Nama Guru (Besar Putih Tegas)
    cursorY -= 6;
    ctx.font = "800 38px sans-serif";
    ctx.fillStyle = "#FFFFFF";
    const nameLines = wrapCanvasLines(ctx, namaGuruStr, maxTextW).slice(0, 2);
    for (let i = nameLines.length - 1; i >= 0; i--) {
      ctx.fillText(nameLines[i], padX, cursorY);
      cursorY -= 46;
    }

    // Judul Emas "SIGMA RAYON 2" + Garis Aksen Emas di atas Nama Guru
    cursorY -= 4;
    ctx.font = "800 22px sans-serif";
    ctx.fillStyle = "#FDE68A";
    ctx.fillText("SIGMA RAYON 2  •  JEJAK KEHADIRAN DIGITAL", padX, cursorY);

    cursorY -= 16;
    ctx.fillStyle = "#D4AF37";
    ctx.fillRect(padX, cursorY, 110, 4);

    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Gagal mengonversi gambar canvas ke JPEG."));
        },
        "image/jpeg",
        0.92
      );
    });
  }

  function buildPhotoFileName(photo, indexPrefix = "", guruLookup = null) {
    const safeGuru = (getPresensiNamaGuru(photo, guruLookup) || "Guru")
      .replace(/[^a-zA-Z0-9_-]+/g, "_");
    const sesi = (getPresensiJenisHadir(photo) || "Hadir")
      .replace(/[^a-zA-Z0-9_-]+/g, "_");
    const tgl = (getPresensiYmd(photo) || getWIBDateString(new Date())).replace(/-/g, "");
    const prefix = indexPrefix ? `${indexPrefix}_` : "";
    return `${prefix}SIGMA-R2_${tgl}_${safeGuru}_${sesi}.jpg`;
  }

  async function handleDownloadSingleWatermarkedJPG(photo) {
    playSound("click");
    toast("Memproses foto 900x1200 px dengan watermark SIGMA RAYON 2...", "info");

    try {
      const guruLookup = buildGuruLookupMap((getStoreData() || {}).DataGuru || []);
      const blob = await renderWatermarkedPhotoBlob(photo, guruLookup);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = buildPhotoFileName(photo, "", guruLookup);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      playSound("success");
      toast("Foto siap Story (.jpg) berhasil diunduh!", "success");
    } catch (err) {
      playSound("error");
      toast(err.message || "Gagal mengunduh foto.", "error");
    }
  }

  async function handleShareSingleStoryJPG(photo) {
    playSound("click");
    try {
      const guruLookup = buildGuruLookupMap((getStoreData() || {}).DataGuru || []);
      const namaGuru = getPresensiNamaGuru(photo, guruLookup) || "Guru";
      const kegiatanStr = getPresensiKegiatan(photo);
      const blob = await renderWatermarkedPhotoBlob(photo, guruLookup);
      const filename = buildPhotoFileName(photo, "", guruLookup);
      const file = new File([blob], filename, { type: "image/jpeg" });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Jejak Kehadiran SIGMA RAYON 2 — ${namaGuru}`,
          text: `Jejak Kehadiran ${namaGuru} (${kegiatanStr})`,
          files: [file]
        });
        return;
      }

      // Fallback otomatis unduh jika browser desktop tidak mendukung Web Share file
      await handleDownloadSingleWatermarkedJPG(photo);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      await handleDownloadSingleWatermarkedJPG(photo);
    }
  }

  async function handleDownloadAllZip() {
    if (galeriState.isZipping) return;

    const photos = getFilteredGaleriPhotos();
    if (!photos.length) {
      toast("Tidak ada foto pada filter saat ini untuk diunduh.", "warn");
      return;
    }

    galeriState.isZipping = true;
    const btnZip = document.getElementById("btn-galeri-download-zip");
    const progWrap = document.getElementById("galeri-zip-progress-wrap");
    const progText = document.getElementById("galeri-zip-progress-text");
    const progPct = document.getElementById("galeri-zip-progress-pct");
    const progFill = document.getElementById("galeri-zip-progress-fill");

    if (btnZip) btnZip.disabled = true;
    if (progWrap) progWrap.style.display = "block";

    function setProgress(current, total, statusMsg) {
      const pct = total > 0 ? Math.round((current / total) * 100) : 0;
      if (progText) progText.textContent = statusMsg;
      if (progPct) progPct.textContent = `${pct}%`;
      if (progFill) progFill.style.width = `${pct}%`;
    }

    try {
      const guruLookup = buildGuruLookupMap((getStoreData() || {}).DataGuru || []);
      setProgress(0, photos.length, "Memuat mesin kompresi ZIP...");
      const JSZipLib = await loadJSZipSafely();
      const zip = new JSZipLib();

      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        const namaGuru = getPresensiNamaGuru(p, guruLookup) || "Guru";
        setProgress(
          i,
          photos.length,
          `Merender watermark foto ${i + 1} dari ${photos.length} (${namaGuru})...`
        );

        const blob = await renderWatermarkedPhotoBlob(p, guruLookup);
        const idxStr = String(i + 1).padStart(3, "0");
        const entryName = buildPhotoFileName(p, idxStr, guruLookup);
        zip.file(entryName, blob);
      }

      setProgress(photos.length, photos.length, "Mengemas arsip .zip...");
      const zipBlob = await zip.generateAsync({
        type: "blob",
        compression: "STORE"
      });

      let kategoriTag = "Semua";
      if (galeriState.kategoriMode === "kegiatan" && galeriState.kegiatanFilter) {
        kategoriTag = galeriState.kegiatanFilter.replace(/[^a-zA-Z0-9_-]+/g, "_");
      } else if (galeriState.kategoriMode === "bulan" && galeriState.bulanFilter) {
        kategoriTag = galeriState.bulanFilter;
      }

      const todayStamp = getWIBDateString(new Date()).replace(/-/g, "");
      const zipFileName = `Galeri-SIGMA-R2_${kategoriTag}_${todayStamp}.zip`;

      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = zipFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      playSound("success");
      toast(`Berhasil mengunduh ${photos.length} foto dalam file ZIP!`, "success");
    } catch (err) {
      playSound("error");
      toast(err.message || "Gagal membuat arsip ZIP galeri.", "error");
    } finally {
      galeriState.isZipping = false;
      if (btnZip) btnZip.disabled = false;
      setTimeout(() => {
        if (progWrap) progWrap.style.display = "none";
      }, 1500);
    }
  }

  // ==========================================================================
  // 7. LOGIKA & RENDER MENU 3: REKAP KEHADIRAN TERINTEGRASI STATUS KAS
  // ==========================================================================
  function populateRekapKegiatanDropdown(allPresensi) {
    const sel = document.getElementById("rekap-kehadiran-kegiatan");
    if (!sel) return;

    const settings = getSettingsMap();
    const kegMap = new Map();

    (allPresensi || []).forEach((p) => {
      const k = String(p.kegiatan || "").trim();
      if (k && !kegMap.has(k.toLowerCase())) {
        kegMap.set(k.toLowerCase(), k);
      }
    });

    const activeSettingKeg = String(settings.kegiatan_aktif || "").trim();
    if (activeSettingKeg && !kegMap.has(activeSettingKeg.toLowerCase())) {
      kegMap.set(activeSettingKeg.toLowerCase(), activeSettingKeg);
    }

    const sortedKeg = Array.from(kegMap.values()).sort((a, b) => a.localeCompare(b));
    sel.innerHTML =
      `<option value="">Keseluruhan Kegiatan (Semua)</option>` +
      sortedKeg.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join("");

    if (sortedKeg.includes(rekapState.kegiatanFilter)) {
      sel.value = rekapState.kegiatanFilter;
    } else {
      rekapState.kegiatanFilter = "";
      sel.value = "";
    }
  }

  function computeIntegratedAttendanceRecap() {
    const storeData = getStoreData();
    const allGurus = [...(storeData.DataGuru || [])];
    const guruLookup = buildGuruLookupMap(allGurus);
    const allPresensi = [...(storeData.Presensi || [])];
    const kasLogs = storeData.KasLog || [];
    const pengaturan = storeData.Pengaturan || [];

    populateRekapKegiatanDropdown(allPresensi);

    // Filter catatan Presensi sesuai Kategori Waktu (tanggal_ymd / waktu_iso) & Kegiatan Tertentu
    const filteredPresensi = allPresensi.filter((rec) => {
      const recDateWIB = getPresensiYmd(rec);

      if (rekapState.timeMode === "bulan" && rekapState.bulanFilter) {
        if (!recDateWIB || recDateWIB.slice(0, 7) !== rekapState.bulanFilter) return false;
      } else if (rekapState.timeMode === "rentang") {
        if (rekapState.dateFrom && (!recDateWIB || recDateWIB < rekapState.dateFrom)) return false;
        if (rekapState.dateTo && (!recDateWIB || recDateWIB > rekapState.dateTo)) return false;
      }

      if (rekapState.kegiatanFilter) {
        const recKeg = String(rec.kegiatan || "").trim().toLowerCase();
        if (recKeg !== rekapState.kegiatanFilter.toLowerCase()) return false;
      }

      return true;
    });

    // Aturan hitung kehadiran per guru:
    // Datang + Pulang di hari yang sama = 1 kehadiran;
    // Hanya Datang atau hanya Pulang di hari yang sama = 1 kehadiran.
    const perGuruDailyMap = new Map();

    filteredPresensi.forEach((rec) => {
      const gId = String(rec.guru_id || "").trim();
      const gNamaNorm = getPresensiNamaGuru(rec, guruLookup).toLowerCase();
      const mapKey = gId ? `ID:${gId}` : `NAMA:${gNamaNorm}`;
      if (!mapKey || mapKey === "NAMA:") return;

      const dateKey = getPresensiYmd(rec);
      if (!dateKey) return;

      if (!perGuruDailyMap.has(mapKey)) {
        perGuruDailyMap.set(mapKey, new Map());
      }
      const dailyMap = perGuruDailyMap.get(mapKey);

      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, { hasHadir: false, hasSakit: false, hasIzin: false });
      }
      const dayEntry = dailyMap.get(dateKey);

      const st = String(rec.status || "").trim().toLowerCase();
      if (st === "hadir") dayEntry.hasHadir = true;
      else if (st === "sakit") dayEntry.hasSakit = true;
      else if (st === "izin") dayEntry.hasIzin = true;
    });

    // Gabungkan dengan DataGuru & Status Pembayaran Uang Kas real-time
    let rows = allGurus.map((guru) => {
      const idKey = `ID:${String(guru.id || "").trim()}`;
      const namaKey = `NAMA:${String(guru.nama || "").trim().toLowerCase()}`;
      const dailyMap = perGuruDailyMap.get(idKey) || perGuruDailyMap.get(namaKey) || new Map();

      let jumlahHadir = 0;
      let jumlahSakit = 0;
      let jumlahIzin = 0;

      dailyMap.forEach((dayVal) => {
        if (dayVal.hasHadir) {
          jumlahHadir += 1;
        } else if (dayVal.hasSakit) {
          jumlahSakit += 1;
        } else if (dayVal.hasIzin) {
          jumlahIzin += 1;
        }
      });

      const statusKas =
        window.SigmaUtils && typeof window.SigmaUtils.hitungStatusKasGuru === "function"
          ? window.SigmaUtils.hitungStatusKasGuru(guru.id, kasLogs, pengaturan)
          : { isLunas: false, jumlahBulanTunggakan: 0, totalTunggakan: 0 };

      const statusKasLabel = statusKas.isLunas
        ? "LUNAS"
        : `Belum Lunas (${statusKas.jumlahBulanTunggakan} bln - ${formatRupiah(statusKas.totalTunggakan)})`;

      return {
        guru,
        nama: String(guru.nama || "-"),
        sekolah: String(guru.sekolah || "-"),
        nip: String(guru.nip || "-"),
        hadir: jumlahHadir,
        sakit: jumlahSakit,
        izin: jumlahIzin,
        statusKas,
        statusKasLabel
      };
    });

    // Filter Pencarian Nama / Sekolah
    if (rekapState.search) {
      const q = rekapState.search;
      rows = rows.filter(
        (r) =>
          r.nama.toLowerCase().includes(q) ||
          r.sekolah.toLowerCase().includes(q)
      );
    }

    // Alat Sortir yang Berfungsi Penuh
    rows.sort((a, b) => {
      if (rekapState.sortBy === "nama_desc") {
        return b.nama.localeCompare(a.nama);
      }
      if (rekapState.sortBy === "hadir_desc") {
        if (b.hadir !== a.hadir) return b.hadir - a.hadir;
        return a.nama.localeCompare(b.nama);
      }
      if (rekapState.sortBy === "kas_status") {
        if (a.statusKas.isLunas !== b.statusKas.isLunas) {
          return a.statusKas.isLunas ? -1 : 1;
        }
        if (a.statusKas.jumlahBulanTunggakan !== b.statusKas.jumlahBulanTunggakan) {
          return a.statusKas.jumlahBulanTunggakan - b.statusKas.jumlahBulanTunggakan;
        }
        return a.nama.localeCompare(b.nama);
      }
      // Default: Nama (A-Z)
      return a.nama.localeCompare(b.nama);
    });

    // Ringkasan Statistik
    let totalHadirSum = 0;
    let totalSakitSum = 0;
    let totalIzinSum = 0;
    let totalLunasKas = 0;

    rows.forEach((r) => {
      totalHadirSum += r.hadir;
      totalSakitSum += r.sakit;
      totalIzinSum += r.izin;
      if (r.statusKas.isLunas) totalLunasKas += 1;
    });

    let periodeLabel = "Keseluruhan Waktu";
    if (rekapState.timeMode === "bulan" && rekapState.bulanFilter) {
      periodeLabel = `Bulan ${formatBulanIndo(rekapState.bulanFilter)}`;
    } else if (rekapState.timeMode === "rentang") {
      const fromText = rekapState.dateFrom ? formatIndoDateOnly(rekapState.dateFrom) : "Awal";
      const toText = rekapState.dateTo ? formatIndoDateOnly(rekapState.dateTo) : "Sekarang";
      periodeLabel = `${fromText} s.d. ${toText}`;
    }

    const kegiatanLabel = rekapState.kegiatanFilter || "Keseluruhan Kegiatan";

    return {
      rows,
      totalGuru: rows.length,
      totalHadirSum,
      totalSakitSum,
      totalIzinSum,
      totalLunasKas,
      periodeLabel,
      kegiatanLabel
    };
  }

  function renderRekapTab() {
    const recap = computeIntegratedAttendanceRecap();

    const badgeEl = document.getElementById("rekap-kehadiran-badge");
    if (badgeEl) {
      badgeEl.textContent = `${recap.totalGuru} Guru`;
    }

    const statsEl = document.getElementById("rekap-kehadiran-stats");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-box">
          <div class="stat-label">Total Hadir</div>
          <div class="stat-value text-success">${recap.totalHadirSum}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Sakit / Izin</div>
          <div class="stat-value">${recap.totalSakitSum} / ${recap.totalIzinSum}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Lunas Uang Kas</div>
          <div class="stat-value text-primary">${recap.totalLunasKas} / ${recap.totalGuru}</div>
        </div>
      `;
    }

    const listEl = document.getElementById("rekap-kehadiran-list");
    if (!listEl) return;

    if (!recap.rows.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Data Guru Tidak Ditemukan</div>
          <div class="empty-state-desc">Ubah kata kunci pencarian atau filter kategori di atas.</div>
        </div>
      `;
      return;
    }

    const bodyRowsHtml = recap.rows
      .map((item, idx) => {
        const kasBadge = item.statusKas.isLunas
          ? `<span class="badge badge-success">LUNAS</span>`
          : `<span class="badge badge-danger">Tunggakan ${item.statusKas.jumlahBulanTunggakan} bln (${esc(formatRupiah(item.statusKas.totalTunggakan))})</span>`;

        return `
          <tr>
            <td class="rekap-keh-center">${idx + 1}</td>
            <td>
              <div class="fw-bold text-primary">${esc(item.nama)}</div>
              <div class="text-xs text-muted">${esc(item.sekolah)}</div>
            </td>
            <td class="rekap-keh-center fw-bold text-success">${item.hadir}</td>
            <td class="rekap-keh-center fw-semibold">${item.sakit}</td>
            <td class="rekap-keh-center fw-semibold">${item.izin}</td>
            <td>${kasBadge}</td>
          </tr>
        `;
      })
      .join("");

    listEl.innerHTML = `
      <div class="rekap-keh-table-wrap">
        <table class="rekap-keh-table">
          <thead>
            <tr>
              <th class="rekap-keh-center" style="width:38px;">No</th>
              <th>Nama &amp; Asal Sekolah</th>
              <th class="rekap-keh-center">Hadir</th>
              <th class="rekap-keh-center">Sakit</th>
              <th class="rekap-keh-center">Izin</th>
              <th>Status Pembayaran Uang Kas</th>
            </tr>
          </thead>
          <tbody>
            ${bodyRowsHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  // ==========================================================================
  // 8. EKSPOR RESMI: PDF A4 (DocEngine.printA4PDF) & DOCX A4 (DocEngine.downloadDOCX)
  // ==========================================================================
  function resolveAttendanceSignatories() {
    const storeData = getStoreData();
    const gurus = storeData.DataGuru || [];

    const ketuaGuru = gurus.find(
      (g) => String(g.jabatan || "").trim().toLowerCase() === "ketua"
    );
    const sekretarisGuru = gurus.find(
      (g) => String(g.jabatan || "").trim().toLowerCase() === "sekretaris"
    );

    return {
      ketuaNama: DEFAULT_KETUA_NAMA,
      ketuaNip: ketuaGuru && ketuaGuru.nip ? `NIP. ${ketuaGuru.nip}` : "",
      sekretarisNama: DEFAULT_SEKRETARIS_NAMA,
      sekretarisNip: sekretarisGuru && sekretarisGuru.nip ? `NIP. ${sekretarisGuru.nip}` : ""
    };
  }

  function buildExportDocumentPayload(recap) {
    const sig = resolveAttendanceSignatories();
    const waktuCetakWIB = formatFullWIB(new Date());
    const tanggalSurat = formatIndoDateOnly(getWIBDateString(new Date()));

    const headers = [
      "No",
      "Nama Guru",
      "Asal Sekolah",
      "Hadir",
      "Sakit",
      "Izin",
      "Status Uang Kas"
    ];

    const rows = recap.rows.map((r, idx) => [
      String(idx + 1),
      r.nama,
      r.sekolah,
      String(r.hadir),
      String(r.sakit),
      String(r.izin),
      r.statusKasLabel
    ]);

    const summaryRows = [
      [
        "",
        "TOTAL KESELURUHAN",
        `${recap.totalGuru} Anggota`,
        String(recap.totalHadirSum),
        String(recap.totalSakitSum),
        String(recap.totalIzinSum),
        `Lunas: ${recap.totalLunasKas} / ${recap.totalGuru}`
      ]
    ];

    const tableRowsHtml = recap.rows
      .map(
        (r, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${esc(r.nama)}</strong></td>
            <td>${esc(r.sekolah)}</td>
            <td style="text-align:center; font-weight:700; color:#15803D;">${r.hadir}</td>
            <td style="text-align:center;">${r.sakit}</td>
            <td style="text-align:center;">${r.izin}</td>
            <td style="font-weight:600; color:${r.statusKas.isLunas ? "#15803D" : "#B91C1C"};">${esc(r.statusKasLabel)}</td>
          </tr>
        `
      )
      .join("");

    const bodyHtml = `
      <div style="margin-bottom:12px; font-size:11px; line-height:1.5; border:1px solid #CBD5E1; background:#F8FAFC; padding:8px 10px; border-radius:4px;">
        <div><strong>Periode Waktu  :</strong> ${esc(recap.periodeLabel)}</div>
        <div><strong>Nama Kegiatan  :</strong> ${esc(recap.kegiatanLabel)}</div>
        <div><strong>Dicetak Pada   :</strong> ${esc(waktuCetakWIB)}</div>
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
        <thead>
          <tr style="background:#1B365D; color:#FFFFFF;">
            <th style="border:1px solid #1B365D; padding:6px 5px; width:28px;">No</th>
            <th style="border:1px solid #1B365D; padding:6px 6px;">Nama Guru</th>
            <th style="border:1px solid #1B365D; padding:6px 6px;">Asal Sekolah</th>
            <th style="border:1px solid #1B365D; padding:6px 5px; text-align:center; width:44px;">Hadir</th>
            <th style="border:1px solid #1B365D; padding:6px 5px; text-align:center; width:44px;">Sakit</th>
            <th style="border:1px solid #1B365D; padding:6px 5px; text-align:center; width:44px;">Izin</th>
            <th style="border:1px solid #1B365D; padding:6px 6px;">Status Uang Kas</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
        <tfoot>
          <tr style="background:#FEF9E7; font-weight:800;">
            <td colspan="3" style="border:1px solid #94A3B8; padding:6px 6px; text-align:right; color:#1B365D;">TOTAL REKAP (${recap.totalGuru} ANGGOTA)</td>
            <td style="border:1px solid #94A3B8; padding:6px 5px; text-align:center; color:#15803D;">${recap.totalHadirSum}</td>
            <td style="border:1px solid #94A3B8; padding:6px 5px; text-align:center;">${recap.totalSakitSum}</td>
            <td style="border:1px solid #94A3B8; padding:6px 5px; text-align:center;">${recap.totalIzinSum}</td>
            <td style="border:1px solid #94A3B8; padding:6px 6px; color:#1B365D;">Lunas: ${recap.totalLunasKas} / ${recap.totalGuru}</td>
          </tr>
        </tfoot>
      </table>

      <div style="display:flex; justify-content:space-between; margin-top:28px; font-size:11px; page-break-inside:avoid;">
        <div style="width:45%; text-align:center;">
          <div>Mengetahui,</div>
          <div style="font-weight:700;">Ketua MGMP Matematika Rayon 2</div>
          <div style="height:64px;"></div>
          <div style="font-weight:700; text-decoration:underline;">${esc(sig.ketuaNama)}</div>
          ${sig.ketuaNip ? `<div>${esc(sig.ketuaNip)}</div>` : ""}
        </div>
        <div style="width:45%; text-align:center;">
          <div>Pandeglang, ${esc(tanggalSurat)}</div>
          <div style="font-weight:700;">Sekretaris MGMP Matematika Rayon 2</div>
          <div style="height:64px;"></div>
          <div style="font-weight:700; text-decoration:underline;">${esc(sig.sekretarisNama)}</div>
          ${sig.sekretarisNip ? `<div>${esc(sig.sekretarisNip)}</div>` : ""}
        </div>
      </div>
    `;

    const subtitle = `Periode: ${recap.periodeLabel} | Kegiatan: ${recap.kegiatanLabel}`;

    return {
      title: "REKAP KEHADIRAN SIGMA RAYON 2",
      subtitle,
      periode: recap.periodeLabel,
      kegiatan: recap.kegiatanLabel,
      orientation: "portrait",
      showKop: true,
      headers,
      rows,
      summaryRows,
      html: bodyHtml,
      bodyHtml,
      ttdLeft: {
        jabatan: "Ketua MGMP Matematika Rayon 2",
        nama: sig.ketuaNama,
        nip: sig.ketuaNip
      },
      ttdRight: {
        jabatan: "Sekretaris MGMP Matematika Rayon 2",
        nama: sig.sekretarisNama,
        nip: sig.sekretarisNip
      }
    };
  }

  function handleExportKehadiranPDF() {
    playSound("click");
    const recap = computeIntegratedAttendanceRecap();
    if (!recap.rows.length) {
      toast("Tidak ada data rekap untuk dicetak.", "warn");
      return;
    }

    if (!window.DocEngine || typeof window.DocEngine.printA4PDF !== "function") {
      toast("Modul DocEngine PDF belum tersedia.", "error");
      return;
    }

    const docPayload = buildExportDocumentPayload(recap);
    window.DocEngine.printA4PDF(docPayload);
  }

  function handleExportKehadiranDOCX() {
    playSound("click");
    const recap = computeIntegratedAttendanceRecap();
    if (!recap.rows.length) {
      toast("Tidak ada data rekap untuk diunduh ke DOCX.", "warn");
      return;
    }

    if (!window.DocEngine || typeof window.DocEngine.downloadDOCX !== "function") {
      toast("Modul DocEngine DOCX belum tersedia.", "error");
      return;
    }

    const dateStamp = getWIBDateString(new Date()).replace(/-/g, "");
    const docPayload = buildExportDocumentPayload(recap);
    window.DocEngine.downloadDOCX({
      ...docPayload,
      filename: `Rekap-Kehadiran-SIGMA-R2-${dateStamp}.docx`
    });

    toast("Dokumen DOCX A4 Rekap Kehadiran sedang diunduh.", "success");
  }

  // ==========================================================================
  // 9. INISIALISASI & REGISTRASI MODUL KE window.KehadiranApp
  // ==========================================================================
  function renderBothModules() {
    renderGaleriTab();
    renderRekapTab();
  }

  function initKehadiranMediaModule() {
    if (!isInitialized) {
      injectModuleStyles();
      buildGaleriAndRekapMarkup();
      bindAllEvents();
      isInitialized = true;
    }

    if (window.KehadiranApp && typeof window.KehadiranApp.registerModule === "function") {
      window.KehadiranApp.registerModule("media", {
        render: renderBothModules
      });
    } else {
      renderBothModules();
    }
  }

  if (document.getElementById("tab-galeri") && document.getElementById("tab-rekap")) {
    initKehadiranMediaModule();
  } else {
    document.addEventListener("DOMContentLoaded", initKehadiranMediaModule);
  }
})();