/**
 * ============================================================================
 * SIGMA R-2 — MODUL REKAPITULASI KEUANGAN BENDAHARA (TAHAP 6B)
 * File: ./js/bendahara-recap.js
 * Terhubung ke #tab-recap pada bendahara.html melalui window.BendaharaApp
 * ============================================================================
 */
(function () {
  "use strict";

  const DEFAULT_KETUA_NAMA = "ADE HIDAYATULLAH, M.Pd";
  const DEFAULT_BENDAHARA_NAMA = "Wiriyanti, S.Pd";

  // State Filter Rekap Interaktif
  const recapState = {
    rangeMode: "semua", // 'semua' | 'bulan_ini' | 'tahun_ini' | 'kustom'
    dateFrom: "",
    dateTo: "",
    kegiatanFilter: "", // '' = Semua | '__NONE__' = Tanpa Tag | '<nama_kegiatan>'
    kategoriFilter: "", // '' = Semua | 'Uang Kas' | '<kategori>'
    activeStrukPng: "",
    activeStrukMeta: null
  };

  let isInitialized = false;

  // ==========================================================================
  // 1. HELPER TANGGAL WIB & PEMFORMATAN
  // ==========================================================================
  function getWIBDateString(dateInput) {
    const dt = dateInput ? new Date(dateInput) : new Date();
    const validDt = isNaN(dt.getTime()) ? new Date() : dt;
    // Format en-CA menghasilkan YYYY-MM-DD secara konsisten pada zona Asia/Jakarta
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(validDt);
  }

  function formatShortDateWIB(dateInput) {
    const dt = dateInput ? new Date(dateInput) : new Date();
    const validDt = isNaN(dt.getTime()) ? new Date() : dt;
    const formatted = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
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

  function formatFullWIB(dateInput) {
    if (window.BendaharaApp && typeof window.BendaharaApp.formatFullWaktuWIB === "function") {
      return window.BendaharaApp.formatFullWaktuWIB(dateInput);
    }
    return formatShortDateWIB(dateInput);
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

  function getStoreData() {
    if (window.BendaharaApp && typeof window.BendaharaApp.getStore === "function") {
      return window.BendaharaApp.getStore() || {};
    }
    return { Pengaturan: [], DataGuru: [], Keuangan: [], KasLog: [], KasKodeUnik: [] };
  }

  function getSettingsMap() {
    if (window.BendaharaApp && typeof window.BendaharaApp.getSettingsMap === "function") {
      return window.BendaharaApp.getSettingsMap() || {};
    }
    return {};
  }

  // ==========================================================================
  // 2. INJEKSI KONTROL FILTER & MODAL STRUK REKAP PADA #tab-recap
  // ==========================================================================
  function injectRecapUI() {
    const tabRecap = document.getElementById("tab-recap");
    if (!tabRecap) return;

    // 1. Perbarui Chip Rentang Waktu (Semua Waktu, Bulan Ini, Tahun Ini, Rentang Tanggal Kustom)
    const chipsContainer = document.getElementById("recap-filter-chips");
    if (chipsContainer) {
      chipsContainer.innerHTML = `
        <button type="button" class="chip active" data-recap-range="semua">Semua Waktu</button>
        <button type="button" class="chip" data-recap-range="bulan_ini">Bulan Ini</button>
        <button type="button" class="chip" data-recap-range="tahun_ini">Tahun Ini</button>
        <button type="button" class="chip" data-recap-range="kustom">Rentang Tanggal Kustom</button>
      `;
    }

    // 2. Siapkan panel Rentang Tanggal Kustom (Dari - Sampai)
    const bulanWrap = document.getElementById("recap-bulan-wrap");
    if (bulanWrap) {
      bulanWrap.id = "recap-custom-date-wrap";
      bulanWrap.style.display = "none";
      bulanWrap.innerHTML = `
        <div class="flat-panel-warm" style="padding:10px 12px; margin-bottom:2px;">
          <div class="form-grid-2">
            <div class="form-group" style="margin-bottom:0;">
              <label for="recap-date-from" class="form-label">Dari Tanggal</label>
              <input type="date" id="recap-date-from" class="form-control" />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label for="recap-date-to" class="form-label">Sampai Tanggal</label>
              <input type="date" id="recap-date-to" class="form-control" />
            </div>
          </div>
        </div>
      `;
    }

    // 3. Tampilkan Dropdown Filter Jenis Kegiatan & Filter Kategori secara berdampingan/bersih
    const kegiatanWrap = document.getElementById("recap-kegiatan-wrap");
    if (kegiatanWrap) {
      kegiatanWrap.style.display = "block";
      kegiatanWrap.innerHTML = `
        <div class="form-grid-2">
          <div class="form-group" style="margin-bottom:0;">
            <label for="recap-select-kegiatan" class="form-label">Filter Jenis Kegiatan</label>
            <select id="recap-select-kegiatan" class="form-control">
              <option value="">Semua Jenis Kegiatan</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label for="recap-select-kategori" class="form-label">Filter Kategori</label>
            <select id="recap-select-kategori" class="form-control">
              <option value="">Semua Kategori</option>
            </select>
          </div>
        </div>
      `;
    }

    // 4. Konfigurasi 3 Tombol Ekspor & Bagikan Profesional
    const exportBar = document.getElementById("recap-export-bar");
    if (exportBar) {
      exportBar.innerHTML = `
        <button type="button" id="btn-recap-print-pdf" class="btn btn-primary btn-sm" style="flex:1; min-width:135px;">
          Cetak / Unduh PDF A4
        </button>
        <button type="button" id="btn-recap-download-xlsx" class="btn btn-outline btn-sm" style="flex:1; min-width:130px;">
          Unduh Excel (.xlsx)
        </button>
        <button type="button" id="btn-recap-share-struk" class="btn btn-gold btn-sm" style="flex:1; min-width:145px;">
          Bagikan Struk Rekap (.png)
        </button>
      `;
    }

    // 5. Tambahkan Style Tabel Rekap Responsif & Modal Struk Rekap PNG
    if (!document.getElementById("recap-module-styles")) {
      const styleEl = document.createElement("style");
      styleEl.id = "recap-module-styles";
      styleEl.textContent = `
        .recap-table-wrap {
          width: 100%;
          overflow-x: auto;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: var(--radius-md);
          -webkit-overflow-scrolling: touch;
        }
        .recap-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.82rem;
          min-width: 580px;
        }
        .recap-table th {
          background: var(--primary);
          color: #FFFFFF;
          font-weight: 700;
          text-align: left;
          padding: 9px 10px;
          white-space: nowrap;
          font-size: 0.76rem;
          letter-spacing: 0.02em;
        }
        .recap-table td {
          padding: 8px 10px;
          border-bottom: 1px solid var(--border);
          vertical-align: top;
          color: var(--text);
        }
        .recap-table tbody tr:nth-child(even) {
          background: var(--surface-warm);
        }
        .recap-table tfoot td {
          background: #FEF9E7;
          font-weight: 800;
          border-top: 2px solid var(--accent);
          border-bottom: none;
          padding: 9px 10px;
          color: var(--primary);
        }
        .recap-num-col {
          text-align: right !important;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
        }
      `;
      document.head.appendChild(styleEl);
    }

    if (!document.getElementById("modal-struk-recap")) {
      const modalEl = document.createElement("div");
      modalEl.id = "modal-struk-recap";
      modalEl.className = "modal-backdrop";
      modalEl.setAttribute("role", "dialog");
      modalEl.setAttribute("aria-modal", "true");
      modalEl.setAttribute("aria-labelledby", "modal-struk-recap-title");
      modalEl.innerHTML = `
        <div class="bottom-sheet">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div id="modal-struk-recap-title" class="sheet-title">Struk Rekap Keuangan (.png)</div>
            <button type="button" id="btn-close-struk-recap" class="btn btn-ghost btn-sm">Tutup</button>
          </div>
          <div class="sheet-body">
            <div class="struk-preview-box">
              <img id="recap-struk-png-img" alt="Pratinjau Struk Rekap Keuangan SIGMA R-2" />
            </div>
            <div id="recap-struk-caption" class="text-xs text-muted" style="text-align:center;">
              Struk ringkasan keuangan siap disimpan atau dibagikan ke pengurus &amp; anggota.
            </div>
          </div>
          <div class="sheet-footer" style="flex-wrap:wrap; justify-content:space-between; gap:6px;">
            <button type="button" id="btn-recap-save-png" class="btn btn-primary btn-sm" style="flex:1; min-width:105px;">
              Simpan PNG
            </button>
            <button type="button" id="btn-recap-share-wa" class="btn btn-outline btn-sm" style="flex:1; min-width:130px;">
              Bagikan ke WhatsApp
            </button>
            <button type="button" id="btn-recap-share-email" class="btn btn-gold btn-sm" style="flex:1; min-width:125px;">
              Kirim via Email
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(modalEl);
    }

    bindRecapEvents();
  }

  // ==========================================================================
  // 3. EVENT LISTENERS FILTER & EKSPOR
  // ==========================================================================
  function bindRecapEvents() {
    // Chip Rentang Waktu
    document.querySelectorAll("[data-recap-range]").forEach((chip) => {
      chip.addEventListener("click", () => {
        playSound("click");
        document.querySelectorAll("[data-recap-range]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");

        recapState.rangeMode = chip.getAttribute("data-recap-range") || "semua";
        const customWrap = document.getElementById("recap-custom-date-wrap");

        if (recapState.rangeMode === "kustom") {
          if (customWrap) customWrap.style.display = "block";
          const todayWIB = getWIBDateString(new Date());
          const firstOfMonth = `${todayWIB.slice(0, 7)}-01`;
          const fromInput = document.getElementById("recap-date-from");
          const toInput = document.getElementById("recap-date-to");
          if (fromInput && !fromInput.value) {
            fromInput.value = firstOfMonth;
            recapState.dateFrom = firstOfMonth;
          }
          if (toInput && !toInput.value) {
            toInput.value = todayWIB;
            recapState.dateTo = todayWIB;
          }
        } else {
          if (customWrap) customWrap.style.display = "none";
        }

        renderRecapTab();
      });
    });

    // Input Tanggal Kustom
    const fromEl = document.getElementById("recap-date-from");
    const toEl = document.getElementById("recap-date-to");
    if (fromEl) {
      fromEl.addEventListener("change", () => {
        recapState.dateFrom = fromEl.value;
        renderRecapTab();
      });
    }
    if (toEl) {
      toEl.addEventListener("change", () => {
        recapState.dateTo = toEl.value;
        renderRecapTab();
      });
    }

    // Dropdown Jenis Kegiatan
    const kegSelect = document.getElementById("recap-select-kegiatan");
    if (kegSelect) {
      kegSelect.addEventListener("change", () => {
        recapState.kegiatanFilter = kegSelect.value;
        renderRecapTab();
      });
    }

    // Dropdown Kategori
    const katSelect = document.getElementById("recap-select-kategori");
    if (katSelect) {
      katSelect.addEventListener("change", () => {
        recapState.kategoriFilter = katSelect.value;
        renderRecapTab();
      });
    }

    // 3 Tombol Ekspor Utama
    const btnPdf = document.getElementById("btn-recap-print-pdf");
    if (btnPdf) {
      btnPdf.addEventListener("click", handleExportPDF);
    }

    const btnXlsx = document.getElementById("btn-recap-download-xlsx");
    if (btnXlsx) {
      btnXlsx.addEventListener("click", handleExportXLSX);
    }

    const btnStruk = document.getElementById("btn-recap-share-struk");
    if (btnStruk) {
      btnStruk.addEventListener("click", handleGenerateStrukRecap);
    }

    // Modal Struk Rekap Actions
    const btnCloseModal = document.getElementById("btn-close-struk-recap");
    if (btnCloseModal) {
      btnCloseModal.addEventListener("click", () => closeStrukRecapModal());
    }

    const modalBackdrop = document.getElementById("modal-struk-recap");
    if (modalBackdrop) {
      modalBackdrop.addEventListener("click", (e) => {
        if (e.target.id === "modal-struk-recap") closeStrukRecapModal();
      });
    }

    const btnSavePng = document.getElementById("btn-recap-save-png");
    if (btnSavePng) {
      btnSavePng.addEventListener("click", handleSaveRecapPNG);
    }

    const btnShareWa = document.getElementById("btn-recap-share-wa");
    if (btnShareWa) {
      btnShareWa.addEventListener("click", handleShareRecapWhatsApp);
    }

    const btnShareEmail = document.getElementById("btn-recap-share-email");
    if (btnShareEmail) {
      btnShareEmail.addEventListener("click", handleShareRecapEmail);
    }
  }

  function openStrukRecapModal() {
    if (window.BendaharaApp && typeof window.BendaharaApp.openModal === "function") {
      window.BendaharaApp.openModal("modal-struk-recap");
    } else {
      const el = document.getElementById("modal-struk-recap");
      if (el) el.classList.add("open");
    }
  }

  function closeStrukRecapModal() {
    if (window.BendaharaApp && typeof window.BendaharaApp.closeModal === "function") {
      window.BendaharaApp.closeModal("modal-struk-recap");
    } else {
      const el = document.getElementById("modal-struk-recap");
      if (el) el.classList.remove("open");
    }
  }

  // ==========================================================================
  // 4. POPULASI DROPDOWN DINAMIS & KOMPUTASI DATA REKAP TERFILTER
  // ==========================================================================
  function populateDynamicDropdowns(allKeuangan) {
    const settings = getSettingsMap();

    // 1. Dropdown Jenis Kegiatan (seluruh kegiatan_tag unik + opsi Semua)
    const kegSelect = document.getElementById("recap-select-kegiatan");
    if (kegSelect) {
      const tagMap = new Map();
      (allKeuangan || []).forEach((t) => {
        const rawTag = String(t.kegiatan_tag || "").trim();
        if (rawTag) {
          const key = rawTag.toLowerCase();
          if (!tagMap.has(key)) tagMap.set(key, rawTag);
        }
      });

      const aktifSetting = String(settings.kegiatan_aktif || "").trim();
      if (aktifSetting && !tagMap.has(aktifSetting.toLowerCase())) {
        tagMap.set(aktifSetting.toLowerCase(), aktifSetting);
      }

      const sortedTags = Array.from(tagMap.values()).sort((a, b) => a.localeCompare(b));

      kegSelect.innerHTML =
        `<option value="">Semua Jenis Kegiatan</option>` +
        `<option value="__NONE__">Non-Kegiatan (Kas Rutin Umum)</option>` +
        sortedTags
          .map((tag) => `<option value="${esc(tag)}">${esc(tag)}</option>`)
          .join("");

      // Pertahankan pilihan aktif jika masih valid
      if (
        recapState.kegiatanFilter === "__NONE__" ||
        sortedTags.some((t) => t === recapState.kegiatanFilter)
      ) {
        kegSelect.value = recapState.kegiatanFilter;
      } else {
        recapState.kegiatanFilter = "";
        kegSelect.value = "";
      }
    }

    // 2. Dropdown Kategori (seluruh kategori unik termasuk "Uang Kas" + opsi Semua)
    const katSelect = document.getElementById("recap-select-kategori");
    if (katSelect) {
      const katMap = new Map();
      // Pastikan "Uang Kas" selalu tersedia di daftar kategori
      katMap.set("uang kas", "Uang Kas");

      (allKeuangan || []).forEach((t) => {
        const rawKat = String(t.kategori || "").trim();
        if (rawKat) {
          const key = rawKat.toLowerCase();
          if (!katMap.has(key)) {
            katMap.set(key, key === "uang kas" ? "Uang Kas" : rawKat);
          }
        }
      });

      const allCats = Array.from(katMap.values()).sort((a, b) => {
        if (a.toLowerCase() === "uang kas") return -1;
        if (b.toLowerCase() === "uang kas") return 1;
        return a.localeCompare(b);
      });

      katSelect.innerHTML =
        `<option value="">Semua Kategori</option>` +
        allCats.map((kat) => `<option value="${esc(kat)}">${esc(kat)}</option>`).join("");

      if (allCats.some((k) => k === recapState.kategoriFilter)) {
        katSelect.value = recapState.kategoriFilter;
      } else {
        recapState.kategoriFilter = "";
        katSelect.value = "";
      }
    }
  }

  function computeFilteredRecap() {
    const storeData = getStoreData();
    const allKeuangan = [...(storeData.Keuangan || [])].sort((a, b) =>
      String(b.tanggal_iso || b.created_at || "").localeCompare(
        String(a.tanggal_iso || a.created_at || "")
      )
    );

    populateDynamicDropdowns(allKeuangan);

    const todayWIB = getWIBDateString(new Date());
    const currentMonthWIB = todayWIB.slice(0, 7);
    const currentYearWIB = todayWIB.slice(0, 4);

    const filtered = allKeuangan.filter((trx) => {
      const trxDateWIB = getWIBDateString(trx.tanggal_iso || trx.created_at);

      // 1. Filter Rentang Waktu
      if (recapState.rangeMode === "bulan_ini") {
        if (trxDateWIB.slice(0, 7) !== currentMonthWIB) return false;
      } else if (recapState.rangeMode === "tahun_ini") {
        if (trxDateWIB.slice(0, 4) !== currentYearWIB) return false;
      } else if (recapState.rangeMode === "kustom") {
        if (recapState.dateFrom && trxDateWIB < recapState.dateFrom) return false;
        if (recapState.dateTo && trxDateWIB > recapState.dateTo) return false;
      }

      // 2. Filter Jenis Kegiatan
      const trxTag = String(trx.kegiatan_tag || "").trim();
      if (recapState.kegiatanFilter === "__NONE__") {
        if (trxTag !== "") return false;
      } else if (recapState.kegiatanFilter) {
        if (trxTag.toLowerCase() !== recapState.kegiatanFilter.toLowerCase()) return false;
      }

      // 3. Filter Kategori
      const trxKat = String(trx.kategori || "").trim();
      if (recapState.kategoriFilter) {
        if (trxKat.toLowerCase() !== recapState.kategoriFilter.toLowerCase()) return false;
      }

      return true;
    });

    // Hitung Total Masuk, Total Keluar, Selisih/Saldo, dan Rincian Per Kategori
    let totalMasuk = 0;
    let totalKeluar = 0;
    const categoryMap = new Map();

    filtered.forEach((trx) => {
      const nom = Number(trx.nominal || 0);
      const tipe = String(trx.tipe || "").trim().toLowerCase();
      const katRaw = String(trx.kategori || "Lainnya").trim() || "Lainnya";
      const katKey = katRaw.toLowerCase();
      const katDisplay = katKey === "uang kas" ? "Uang Kas" : katRaw;

      if (!categoryMap.has(katKey)) {
        categoryMap.set(katKey, {
          kategori: katDisplay,
          masuk: 0,
          keluar: 0,
          netto: 0,
          count: 0
        });
      }

      const catEntry = categoryMap.get(katKey);
      catEntry.count += 1;

      if (tipe === "masuk") {
        totalMasuk += nom;
        catEntry.masuk += nom;
        catEntry.netto += nom;
      } else if (tipe === "keluar") {
        totalKeluar += nom;
        catEntry.keluar += nom;
        catEntry.netto -= nom;
      }
    });

    const saldo = totalMasuk - totalKeluar;
    const categoryBreakdown = Array.from(categoryMap.values()).sort(
      (a, b) => b.masuk + b.keluar - (a.masuk + a.keluar)
    );

    // Label Keterangan Periode & Filter Aktif
    let periodeLabel = "Semua Waktu";
    if (recapState.rangeMode === "bulan_ini") {
      const ymLabel =
        window.SigmaUtils && typeof window.SigmaUtils.formatBulanIndo === "function"
          ? window.SigmaUtils.formatBulanIndo(currentMonthWIB)
          : currentMonthWIB;
      periodeLabel = `Bulan Ini (${ymLabel})`;
    } else if (recapState.rangeMode === "tahun_ini") {
      periodeLabel = `Tahun Ini (${currentYearWIB})`;
    } else if (recapState.rangeMode === "kustom") {
      const fromText = recapState.dateFrom ? formatIndoDateOnly(recapState.dateFrom) : "Awal";
      const toText = recapState.dateTo ? formatIndoDateOnly(recapState.dateTo) : "Sekarang";
      periodeLabel = `${fromText} s.d. ${toText}`;
    }

    const kegiatanLabel =
      recapState.kegiatanFilter === "__NONE__"
        ? "Non-Kegiatan (Kas Rutin Umum)"
        : recapState.kegiatanFilter || "Semua Kegiatan";

    const kategoriLabel = recapState.kategoriFilter || "Semua Kategori";
    const filterDescriptor = `Periode: ${periodeLabel} | Kegiatan: ${kegiatanLabel} | Kategori: ${kategoriLabel}`;

    return {
      transactions: filtered,
      totalMasuk,
      totalKeluar,
      saldo,
      categoryBreakdown,
      periodeLabel,
      kegiatanLabel,
      kategoriLabel,
      filterDescriptor
    };
  }

  // ==========================================================================
  // 5. RENDER UI RINGKASAN, KATEGORI & TABEL TRANSAKSI TERFILTER
  // ==========================================================================
  function renderRecapTab() {
    const data = computeFilteredRecap();

    // Badge jumlah transaksi
    const countBadge = document.getElementById("recap-count-badge");
    if (countBadge) {
      countBadge.textContent = `${data.transactions.length} Transaksi`;
    }

    // Kartu Ringkasan Statistik (Total Pemasukan, Total Pengeluaran, Selisih/Saldo)
    const statsStrip = document.getElementById("recap-stats-strip");
    if (statsStrip) {
      const saldoColorClass =
        data.saldo > 0 ? "text-success" : data.saldo < 0 ? "text-danger" : "";
      statsStrip.innerHTML = `
        <div class="stat-box">
          <div class="stat-label">Total Pemasukan</div>
          <div class="stat-value text-success">${esc(formatRupiah(data.totalMasuk))}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Total Pengeluaran</div>
          <div class="stat-value text-danger">${esc(formatRupiah(data.totalKeluar))}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Selisih / Saldo</div>
          <div class="stat-value ${saldoColorClass}">${esc(formatRupiah(data.saldo))}</div>
        </div>
      `;
    }

    // Ringkasan Per Kategori
    const katListEl = document.getElementById("recap-kategori-list");
    if (katListEl) {
      if (!data.categoryBreakdown.length) {
        katListEl.innerHTML = `
          <div class="empty-state" style="padding:18px 12px;">
            <div class="empty-state-title">Belum Ada Data Kategori</div>
            <div class="empty-state-desc">Tidak ada transaksi yang cocok dengan filter saat ini.</div>
          </div>
        `;
      } else {
        katListEl.innerHTML = data.categoryBreakdown
          .map((cat) => {
            const parts = [];
            if (cat.masuk > 0) parts.push(`Masuk: +${formatRupiah(cat.masuk)}`);
            if (cat.keluar > 0) parts.push(`Keluar: -${formatRupiah(cat.keluar)}`);
            const nettoClass =
              cat.netto > 0 ? "text-success" : cat.netto < 0 ? "text-danger" : "text-primary";
            const nettoSign = cat.netto > 0 ? "+" : "";

            return `
              <div class="list-item">
                <div class="list-item-body">
                  <div class="list-item-title">${esc(cat.kategori)}</div>
                  <div class="list-item-sub">${cat.count} transaksi &bull; ${esc(parts.join(" | ") || "Rp 0")}</div>
                </div>
                <div class="list-item-actions">
                  <span class="fw-bold ${nettoClass}" style="font-size:0.9rem; white-space:nowrap;">
                    ${nettoSign}${esc(formatRupiah(cat.netto))}
                  </span>
                </div>
              </div>
            `;
          })
          .join("");
      }
    }

    // Tabel Rincian Transaksi Terfilter yang Rapi & Responsif
    const trxListEl = document.getElementById("recap-transaksi-list");
    if (trxListEl) {
      if (!data.transactions.length) {
        trxListEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-title">Tidak Ada Transaksi Ditemukan</div>
            <div class="empty-state-desc">Ubah pilihan rentang waktu, jenis kegiatan, atau kategori di atas.</div>
          </div>
        `;
      } else {
        const rowsHtml = data.transactions
          .map((trx, idx) => {
            const isMasuk = String(trx.tipe || "").trim().toLowerCase() === "masuk";
            const nom = Number(trx.nominal || 0);
            const kat = String(trx.kategori || "-").trim();
            const keg = String(trx.kegiatan_tag || "").trim();
            const ket = String(trx.keterangan || kat || "-").trim();
            const tglStr = formatShortDateWIB(trx.tanggal_iso || trx.created_at);

            return `
              <tr>
                <td>${idx + 1}</td>
                <td style="white-space:nowrap;">${esc(tglStr)}</td>
                <td>
                  <span class="badge ${isMasuk ? "badge-success" : "badge-danger"}">${esc(kat)}</span>
                  ${keg ? `<div style="margin-top:4px;"><span class="badge badge-navy">${esc(keg)}</span></div>` : ""}
                </td>
                <td>${esc(ket)}</td>
                <td class="recap-num-col text-success fw-semibold">${isMasuk ? esc(formatRupiah(nom)) : "-"}</td>
                <td class="recap-num-col text-danger fw-semibold">${!isMasuk ? esc(formatRupiah(nom)) : "-"}</td>
              </tr>
            `;
          })
          .join("");

        trxListEl.innerHTML = `
          <div class="recap-table-wrap">
            <table class="recap-table">
              <thead>
                <tr>
                  <th style="width:36px;">No</th>
                  <th>Waktu (WIB)</th>
                  <th>Kategori &amp; Kegiatan</th>
                  <th>Keterangan</th>
                  <th class="recap-num-col">Pemasukan</th>
                  <th class="recap-num-col">Pengeluaran</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="4">TOTAL MUTASI (${data.transactions.length} TRANSAKSI)</td>
                  <td class="recap-num-col text-success">${esc(formatRupiah(data.totalMasuk))}</td>
                  <td class="recap-num-col text-danger">${esc(formatRupiah(data.totalKeluar))}</td>
                </tr>
                <tr>
                  <td colspan="4">SELISIH / SALDO BERSIH</td>
                  <td colspan="2" class="recap-num-col" style="font-size:0.92rem;">
                    ${esc(formatRupiah(data.saldo))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        `;
      }
    }
  }

  // ==========================================================================
  // 6. FITUR EKSPOR 1: CETAK / UNDUH PDF A4 PORTRAIT (DocEngine.printA4PDF)
  // ==========================================================================
  function resolveOfficialSignatories() {
    const storeData = getStoreData();
    const gurus = storeData.DataGuru || [];

    const ketuaGuru = gurus.find(
      (g) => String(g.jabatan || "").trim().toLowerCase() === "ketua"
    );
    const bendaharaGuru = gurus.find(
      (g) => String(g.jabatan || "").trim().toLowerCase() === "bendahara"
    );

    return {
      ketuaNama: DEFAULT_KETUA_NAMA,
      ketuaNip: ketuaGuru && ketuaGuru.nip ? `NIP. ${ketuaGuru.nip}` : "",
      bendaharaNama: DEFAULT_BENDAHARA_NAMA,
      bendaharaNip: bendaharaGuru && bendaharaGuru.nip ? `NIP. ${bendaharaGuru.nip}` : ""
    };
  }

  function handleExportPDF() {
    playSound("click");
    const data = computeFilteredRecap();
    if (!data.transactions.length) {
      toast("Tidak ada transaksi pada filter aktif untuk dicetak ke PDF.", "warn");
      return;
    }

    if (!window.DocEngine || typeof window.DocEngine.printA4PDF !== "function") {
      toast("Modul DocEngine PDF belum siap.", "error");
      return;
    }

    const sig = resolveOfficialSignatories();
    const waktuCetakWIB = formatFullWIB(new Date());

    const headers = [
      "No",
      "Tanggal & Waktu (WIB)",
      "Kategori",
      "Kegiatan",
      "Keterangan",
      "Pemasukan",
      "Pengeluaran"
    ];

    const rows = data.transactions.map((trx, idx) => {
      const isMasuk = String(trx.tipe || "").trim().toLowerCase() === "masuk";
      const nom = Number(trx.nominal || 0);
      return [
        String(idx + 1),
        formatShortDateWIB(trx.tanggal_iso || trx.created_at),
        String(trx.kategori || "-"),
        String(trx.kegiatan_tag || "-"),
        String(trx.keterangan || trx.kategori || "-"),
        isMasuk ? formatRupiah(nom) : "-",
        !isMasuk ? formatRupiah(nom) : "-"
      ];
    });

    const summaryRows = [
      ["", "", "", "", "TOTAL PEMASUKAN", formatRupiah(data.totalMasuk), ""],
      ["", "", "", "", "TOTAL PENGELUARAN", "", formatRupiah(data.totalKeluar)],
      ["", "", "", "", "SELISIH / SALDO AKHIR", formatRupiah(data.saldo), ""]
    ];

    const tableRowsHtml = rows
      .map(
        (r) => `
          <tr>
            <td style="text-align:center;">${esc(r[0])}</td>
            <td>${esc(r[1])}</td>
            <td>${esc(r[2])}</td>
            <td>${esc(r[3])}</td>
            <td>${esc(r[4])}</td>
            <td style="text-align:right; color:#15803D; font-weight:600;">${esc(r[5])}</td>
            <td style="text-align:right; color:#B91C1C; font-weight:600;">${esc(r[6])}</td>
          </tr>
        `
      )
      .join("");

    const customBodyHtml = `
      <div style="margin-bottom:12px; font-size:11px; line-height:1.5; border:1px solid #CBD5E1; background:#F8FAFC; padding:8px 10px; border-radius:4px;">
        <div><strong>Periode Laporan :</strong> ${esc(data.periodeLabel)}</div>
        <div><strong>Filter Kegiatan :</strong> ${esc(data.kegiatanLabel)}</div>
        <div><strong>Filter Kategori :</strong> ${esc(data.kategoriLabel)}</div>
        <div><strong>Dicetak Pada    :</strong> ${esc(waktuCetakWIB)}</div>
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
        <thead>
          <tr style="background:#1B365D; color:#FFFFFF;">
            <th style="border:1px solid #1B365D; padding:6px 5px; width:28px;">No</th>
            <th style="border:1px solid #1B365D; padding:6px 5px;">Waktu (WIB)</th>
            <th style="border:1px solid #1B365D; padding:6px 5px;">Kategori</th>
            <th style="border:1px solid #1B365D; padding:6px 5px;">Kegiatan</th>
            <th style="border:1px solid #1B365D; padding:6px 5px;">Keterangan</th>
            <th style="border:1px solid #1B365D; padding:6px 5px; text-align:right;">Pemasukan</th>
            <th style="border:1px solid #1B365D; padding:6px 5px; text-align:right;">Pengeluaran</th>
          </tr>
        </thead>
        <tbody>
          ${tableRowsHtml}
        </tbody>
        <tfoot>
          <tr style="background:#F1F5F9; font-weight:700;">
            <td colspan="5" style="border:1px solid #94A3B8; padding:6px 6px; text-align:right;">TOTAL PEMASUKAN &amp; PENGELUARAN</td>
            <td style="border:1px solid #94A3B8; padding:6px 5px; text-align:right; color:#15803D;">${esc(formatRupiah(data.totalMasuk))}</td>
            <td style="border:1px solid #94A3B8; padding:6px 5px; text-align:right; color:#B91C1C;">${esc(formatRupiah(data.totalKeluar))}</td>
          </tr>
          <tr style="background:#FEF9E7; font-weight:800;">
            <td colspan="5" style="border:1px solid #94A3B8; padding:7px 6px; text-align:right; color:#1B365D;">SELISIH / SALDO AKHIR</td>
            <td colspan="2" style="border:1px solid #94A3B8; padding:7px 6px; text-align:right; font-size:11.5px; color:#1B365D;">${esc(formatRupiah(data.saldo))}</td>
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
          <div>Pandeglang, ${esc(formatIndoDateOnly(getWIBDateString(new Date())))}</div>
          <div style="font-weight:700;">Bendahara MGMP Matematika Rayon 2</div>
          <div style="height:64px;"></div>
          <div style="font-weight:700; text-decoration:underline;">${esc(sig.bendaharaNama)}</div>
          ${sig.bendaharaNip ? `<div>${esc(sig.bendaharaNip)}</div>` : ""}
        </div>
      </div>
    `;

    window.DocEngine.printA4PDF({
      title: "REKAP KEUANGAN SIGMA RAYON 2",
      subtitle: data.filterDescriptor,
      periode: data.periodeLabel,
      orientation: "portrait",
      showKop: true,
      headers,
      rows,
      summaryRows,
      html: customBodyHtml,
      bodyHtml: customBodyHtml,
      ttdLeft: {
        jabatan: "Ketua MGMP Matematika Rayon 2",
        nama: sig.ketuaNama,
        nip: sig.ketuaNip
      },
      ttdRight: {
        jabatan: "Bendahara MGMP Matematika Rayon 2",
        nama: sig.bendaharaNama,
        nip: sig.bendaharaNip
      }
    });
  }

  // ==========================================================================
  // 7. FITUR EKSPOR 2: UNDUH EXCEL (.XLSX) (DocEngine.downloadXLSX)
  // ==========================================================================
  function handleExportXLSX() {
    playSound("click");
    const data = computeFilteredRecap();
    if (!data.transactions.length) {
      toast("Tidak ada transaksi pada filter aktif untuk diekspor ke Excel.", "warn");
      return;
    }

    if (!window.DocEngine || typeof window.DocEngine.downloadXLSX !== "function") {
      toast("Modul DocEngine Excel belum siap.", "error");
      return;
    }

    const waktuCetakWIB = formatFullWIB(new Date());
    const dateStamp = getWIBDateString(new Date()).replace(/-/g, "");
    const filename = `Rekap-Keuangan-SIGMA-R2-${dateStamp}.xlsx`;

    const headers = [
      "No",
      "Tanggal & Waktu (WIB)",
      "Jenis Transaksi",
      "Kategori",
      "Tag Kegiatan",
      "Keterangan",
      "Pemasukan (Rp)",
      "Pengeluaran (Rp)"
    ];

    const rows = data.transactions.map((trx, idx) => {
      const isMasuk = String(trx.tipe || "").trim().toLowerCase() === "masuk";
      const nom = Number(trx.nominal || 0);
      return [
        idx + 1,
        formatShortDateWIB(trx.tanggal_iso || trx.created_at),
        isMasuk ? "Pemasukan" : "Pengeluaran",
        String(trx.kategori || "-"),
        String(trx.kegiatan_tag || "-"),
        String(trx.keterangan || trx.kategori || "-"),
        isMasuk ? nom : 0,
        !isMasuk ? nom : 0
      ];
    });

    const summaryRows = [
      ["", "", "", "", "", "TOTAL PEMASUKAN", data.totalMasuk, 0],
      ["", "", "", "", "", "TOTAL PENGELUARAN", 0, data.totalKeluar],
      ["", "", "", "", "", "SELISIH / SALDO AKHIR", data.saldo, ""]
    ];

    // Susun Array-of-Arrays (AOA) lengkap: Judul, Periode, Header, Baris Data, dan Baris Rekap Total
    const aoa = [
      ["REKAP KEUANGAN SIGMA RAYON 2"],
      [`MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang`],
      [data.filterDescriptor],
      [`Dicetak pada: ${waktuCetakWIB}`],
      [],
      headers,
      ...rows,
      [],
      ...summaryRows
    ];

    window.DocEngine.downloadXLSX({
      filename,
      sheetName: "Rekap Keuangan",
      title: "REKAP KEUANGAN SIGMA RAYON 2",
      subtitle: data.filterDescriptor,
      periode: data.periodeLabel,
      headers,
      rows,
      summaryRows,
      aoa
    });

    toast("File Excel (.xlsx) rekap keuangan sedang diunduh.", "success");
  }

  // ==========================================================================
  // 8. FITUR EKSPOR 3: BAGIKAN STRUK REKAP (.PNG) (DocEngine.generateStrukPNG)
  // ==========================================================================
  function renderFallbackRecapReceiptPNG(data, waktuCetakWIB) {
    const width = 640;
    const padX = 36;
    const lineH = 26;
    const catCount = Math.max(1, data.categoryBreakdown.length);
    const height = 430 + catCount * 34;

    const canvas = document.createElement("canvas");
    const dpr = 2;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    // Latar putih kekuningan khas struk thermal
    ctx.fillStyle = "#FBF3D5";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#C9A227";
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, width - 28, height - 28);

    let y = 52;
    ctx.fillStyle = "#1B365D";
    ctx.textAlign = "center";
    ctx.font = "bold 21px sans-serif";
    ctx.fillText("REKAP KEUANGAN SIGMA RAYON 2", width / 2, y);

    y += 24;
    ctx.fillStyle = "#475569";
    ctx.font = "600 13px sans-serif";
    ctx.fillText("MGMP Matematika SMP Rayon 2 Kab. Pandeglang", width / 2, y);

    y += 22;
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#94A3B8";
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - padX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 26;
    ctx.textAlign = "left";
    ctx.fillStyle = "#1E293B";
    ctx.font = "600 13px sans-serif";
    ctx.fillText(`Periode   : ${data.periodeLabel}`, padX, y);
    y += 20;
    ctx.fillText(`Kegiatan  : ${data.kegiatanLabel}`, padX, y);
    y += 20;
    ctx.fillText(`Kategori  : ${data.kategoriLabel}`, padX, y);

    y += 18;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - padX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 24;
    ctx.fillStyle = "#1B365D";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText("RINGKASAN PER KATEGORI", padX, y);

    y += 24;
    if (!data.categoryBreakdown.length) {
      ctx.fillStyle = "#64748B";
      ctx.font = "13px sans-serif";
      ctx.fillText("Tidak ada transaksi pada periode ini.", padX, y);
      y += lineH;
    } else {
      data.categoryBreakdown.forEach((cat) => {
        ctx.fillStyle = "#1E293B";
        ctx.textAlign = "left";
        ctx.font = "600 13px sans-serif";
        ctx.fillText(`${cat.kategori} (${cat.count}x)`, padX, y);

        const netSign = cat.netto > 0 ? "+" : "";
        ctx.textAlign = "right";
        ctx.fillStyle = cat.netto >= 0 ? "#15803D" : "#B91C1C";
        ctx.font = "bold 13px sans-serif";
        ctx.fillText(`${netSign}${formatRupiah(cat.netto)}`, width - padX, y);
        y += 30;
      });
    }

    y += 6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - padX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 28;
    ctx.textAlign = "left";
    ctx.fillStyle = "#1E293B";
    ctx.font = "600 14px sans-serif";
    ctx.fillText("Total Pemasukan", padX, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#15803D";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`+ ${formatRupiah(data.totalMasuk)}`, width - padX, y);

    y += 26;
    ctx.textAlign = "left";
    ctx.fillStyle = "#1E293B";
    ctx.font = "600 14px sans-serif";
    ctx.fillText("Total Pengeluaran", padX, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#B91C1C";
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(`- ${formatRupiah(data.totalKeluar)}`, width - padX, y);

    y += 30;
    ctx.textAlign = "left";
    ctx.fillStyle = "#1B365D";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("SELISIH / SALDO", padX, y);
    ctx.textAlign = "right";
    ctx.font = "bold 17px sans-serif";
    ctx.fillText(formatRupiah(data.saldo), width - padX, y);

    y += 24;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - padX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    y += 24;
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748B";
    ctx.font = "12px sans-serif";
    ctx.fillText(`Dicetak: ${waktuCetakWIB}`, width / 2, y);

    return canvas.toDataURL("image/png");
  }

  async function handleGenerateStrukRecap() {
    playSound("click");
    const data = computeFilteredRecap();
    if (!data.transactions.length) {
      toast("Tidak ada transaksi pada filter aktif untuk dibuat struk rekap.", "warn");
      return;
    }

    const waktuCetakWIB = formatFullWIB(new Date());
    const sig = resolveOfficialSignatories();

    const strukPayload = {
      type: "rekap",
      mode: "rekap",
      judul: "REKAP KEUANGAN SIGMA RAYON 2",
      title: "REKAP KEUANGAN SIGMA RAYON 2",
      subjudul: "MGMP Matematika SMP Rayon 2 Kab. Pandeglang",
      periode: data.periodeLabel,
      filter_kegiatan: data.kegiatanLabel,
      filter_kategori: data.kategoriLabel,
      kategori_items: data.categoryBreakdown.map((c) => ({
        kategori: c.kategori,
        masuk: c.masuk,
        keluar: c.keluar,
        netto: c.netto,
        count: c.count
      })),
      items: data.categoryBreakdown.map((c) => ({
        label: `${c.kategori} (${c.count}x)`,
        masuk: c.masuk,
        keluar: c.keluar,
        nominal: c.netto
      })),
      total_masuk: data.totalMasuk,
      total_keluar: data.totalKeluar,
      saldo: data.saldo,
      jumlah_transaksi: data.transactions.length,
      tanggal_cetak: waktuCetakWIB,
      bendahara_nama: sig.bendaharaNama
    };

    try {
      let pngDataUrl = "";
      if (window.DocEngine && typeof window.DocEngine.generateStrukPNG === "function") {
        pngDataUrl = await window.DocEngine.generateStrukPNG(strukPayload);
      }
      if (!pngDataUrl || !String(pngDataUrl).startsWith("data:image/")) {
        pngDataUrl = renderFallbackRecapReceiptPNG(data, waktuCetakWIB);
      }

      recapState.activeStrukPng = pngDataUrl;
      recapState.activeStrukMeta = {
        ...data,
        waktuCetakWIB
      };

      const imgEl = document.getElementById("recap-struk-png-img");
      if (imgEl) imgEl.src = pngDataUrl;

      const capEl = document.getElementById("recap-struk-caption");
      if (capEl) {
        capEl.textContent = `${data.periodeLabel} • ${data.transactions.length} Transaksi • Saldo: ${formatRupiah(data.saldo)}`;
      }

      playSound("success");
      openStrukRecapModal();
    } catch (err) {
      playSound("error");
      toast(err.message || "Gagal membuat gambar struk rekap.", "error");
    }
  }

  function buildRecapShareText(meta) {
    const katLines = (meta.categoryBreakdown || [])
      .map((c) => {
        const sign = c.netto > 0 ? "+" : "";
        return `• ${c.kategori} (${c.count}x): ${sign}${formatRupiah(c.netto)}`;
      })
      .join("\n");

    return (
      `*REKAP KEUANGAN SIGMA RAYON 2*\n` +
      `MGMP Matematika SMP Rayon 2 Kab. Pandeglang\n\n` +
      `Periode : ${meta.periodeLabel}\n` +
      `Kegiatan : ${meta.kegiatanLabel}\n` +
      `Kategori : ${meta.kategoriLabel}\n\n` +
      `*Ringkasan per Kategori:*\n` +
      `${katLines || "- Tidak ada transaksi -"}\n\n` +
      `*Total Pemasukan* : +${formatRupiah(meta.totalMasuk)}\n` +
      `*Total Pengeluaran* : -${formatRupiah(meta.totalKeluar)}\n` +
      `*Selisih / Saldo* : *${formatRupiah(meta.saldo)}*\n\n` +
      `Dicetak pada: ${meta.waktuCetakWIB}`
    );
  }

  function handleSaveRecapPNG() {
    if (!recapState.activeStrukPng) return;
    const dateStamp = getWIBDateString(new Date()).replace(/-/g, "");
    const link = document.createElement("a");
    link.href = recapState.activeStrukPng;
    link.download = `Struk-Rekap-SIGMA-R2-${dateStamp}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast("Struk Rekap (.png) berhasil disimpan.", "success");
  }

  async function handleShareRecapWhatsApp() {
    if (!recapState.activeStrukMeta) return;
    const shareText = buildRecapShareText(recapState.activeStrukMeta);

    try {
      if (recapState.activeStrukPng && navigator.share && navigator.canShare) {
        const resp = await fetch(recapState.activeStrukPng);
        const blob = await resp.blob();
        const dateStamp = getWIBDateString(new Date()).replace(/-/g, "");
        const file = new File([blob], `Struk-Rekap-SIGMA-R2-${dateStamp}.png`, {
          type: "image/png"
        });

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: "Rekap Keuangan SIGMA Rayon 2",
            text: shareText,
            files: [file]
          });
          return;
        }
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, "_blank", "noopener");
  }

  async function handleShareRecapEmail() {
    if (!recapState.activeStrukMeta) return;
    const meta = recapState.activeStrukMeta;
    const subject = `Rekap Keuangan SIGMA Rayon 2 - ${meta.periodeLabel}`;
    const plainBody = buildRecapShareText(meta).replace(/\*/g, "");

    // Coba Web Share API dengan lampiran PNG jika didukung perangkat
    try {
      if (recapState.activeStrukPng && navigator.share && navigator.canShare) {
        const resp = await fetch(recapState.activeStrukPng);
        const blob = await resp.blob();
        const dateStamp = getWIBDateString(new Date()).replace(/-/g, "");
        const file = new File([blob], `Struk-Rekap-SIGMA-R2-${dateStamp}.png`, {
          type: "image/png"
        });

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: subject,
            text: plainBody,
            files: [file]
          });
          return;
        }
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }

    // Fallback resmi mailto: untuk klien email desktop/web
    const mailtoUrl = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plainBody)}`;
    window.location.href = mailtoUrl;
  }

  // ==========================================================================
  // 9. INISIALISASI & REGISTRASI KE window.BendaharaApp
  // ==========================================================================
  function initRecapModule() {
    if (!isInitialized) {
      injectRecapUI();
      isInitialized = true;
    }

    if (window.BendaharaApp && typeof window.BendaharaApp.registerModule === "function") {
      window.BendaharaApp.registerModule("recap", {
        render: renderRecapTab
      });
    } else {
      renderRecapTab();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initRecapModule);
  } else {
    initRecapModule();
  }
})();