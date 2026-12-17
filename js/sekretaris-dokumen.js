/**
 * ============================================================================
 * SIGMA R-2 — MODUL PUSAT DOKUMEN TERPADU (TAB 5: DOKUMEN)
 * Terhubung ke sekretaris.html melalui window.SekretarisApp
 * Fitur:
 *  - Menggabungkan arsip seluruh organisasi dengan 9 chip filter kategori:
 *    Semua, Perangkat Ajar, Bank Soal, Keuangan, Kesekretariatan,
 *    Kehadiran, Program Kerja, LPJ, Lainnya
 *  - Switch ON/OFF tampil di Portal Sigma untuk setiap dokumen (Optimistic UI)
 *  - Aksi kontekstual: Unduh / Buka Link / Ubah (DokumenUmum) / Hapus, serta
 *    Cetak PDF A4 & Unduh DOCX via DocEngine
 *  - Modal Upload/Edit Dokumen Eksternal via Google Drive (<= 4 MB) atau Link
 *  - Generator Cepat Program Kerja, LPJ Kegiatan (Keuangan + Kehadiran bila ada),
 *    dan Ekspor Data Guru (PDF, DOCX, XLSX/CSV aman NIP)
 * ============================================================================
 */
(function () {
  "use strict";

  const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (aman untuk overhead Base64 ke GAS)

  const CATEGORIES = [
    "Semua",
    "Perangkat Ajar",
    "Bank Soal",
    "Keuangan",
    "Kesekretariatan",
    "Kehadiran",
    "Program Kerja",
    "LPJ",
    "Lainnya"
  ];

  const SAFE_HTML_TAGS = new Set([
    "P", "BR", "DIV", "SPAN", "STRONG", "B", "EM", "I", "U",
    "UL", "OL", "LI", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD",
    "H3", "H4", "BLOCKQUOTE"
  ]);

  const DROP_TAGS = new Set([
    "SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "LINK", "META"
  ]);

  let activeCategory = "Semua";
  let currentGeneratorMode = ""; // "proker" | "lpj" | "anggota"

  // ==========================================================================
  // HELPER KEAMANAN, URL & FORMAT HTML
  // ==========================================================================
  function isSafeHttpUrl(url) {
    const clean = String(url || "").trim();
    return /^https?:\/\//i.test(clean);
  }

  function sanitizeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.nodeValue || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return document.createDocumentFragment();
    }

    const tag = node.tagName.toUpperCase();
    if (DROP_TAGS.has(tag)) {
      return document.createDocumentFragment();
    }

    if (!SAFE_HTML_TAGS.has(tag)) {
      const frag = document.createDocumentFragment();
      node.childNodes.forEach((child) => frag.appendChild(sanitizeNode(child)));
      return frag;
    }

    const cleanEl = document.createElement(tag.toLowerCase());
    if (tag === "TD" || tag === "TH") {
      const colspan = node.getAttribute("colspan");
      const rowspan = node.getAttribute("rowspan");
      if (colspan && /^\d+$/.test(colspan)) cleanEl.setAttribute("colspan", colspan);
      if (rowspan && /^\d+$/.test(rowspan)) cleanEl.setAttribute("rowspan", rowspan);
    }

    node.childNodes.forEach((child) => cleanEl.appendChild(sanitizeNode(child)));
    return cleanEl;
  }

  function formatIsiToSafeHTML(rawContent) {
    const text = String(rawContent || "").trim();
    if (!text) return `<p><em>(Berkas surat terlampir pada arsip digital)</em></p>`;

    const looksLikeHTML = /<[a-z][\s\S]*>/i.test(text);
    if (!looksLikeHTML) {
      return `<div style="white-space:pre-line; text-align:justify; line-height:1.6;">${SigmaUtils.escapeHTML(text)}</div>`;
    }

    const parsed = new DOMParser().parseFromString(text, "text/html");
    const wrapper = document.createElement("div");
    parsed.body.childNodes.forEach((child) => wrapper.appendChild(sanitizeNode(child)));
    return `<div style="line-height:1.6; text-align:justify;">${wrapper.innerHTML}</div>`;
  }

  function getDriveDownloadUrl(fileId, fileUrl) {
    const cleanId = String(fileId || "").trim();
    if (cleanId) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(cleanId)}`;
    }
    const cleanUrl = String(fileUrl || "").trim();
    if (!isSafeHttpUrl(cleanUrl)) return "";
    const m = /\/d\/([a-zA-Z0-9_-]+)/.exec(cleanUrl) || /[?&]id=([a-zA-Z0-9_-]+)/.exec(cleanUrl);
    if (m && m[1]) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(m[1])}`;
    }
    return cleanUrl;
  }

  function safeFilename(name, fallback = "Dokumen-MGMP") {
    const cleaned = String(name || "")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned || fallback;
  }

  function hasDocEngineMethod(methodName) {
    return typeof window.DocEngine !== "undefined" && typeof window.DocEngine[methodName] === "function";
  }

  function setFileStatus(message, tone = "muted") {
    const statusEl = document.getElementById("dokumen-file-status");
    if (!statusEl) return;
    statusEl.className = `text-xs text-${tone}`;
    statusEl.textContent = message;
  }

  // Helper baca field Surat agar selaras dengan sekretaris-surat.js
  function getSuratNomor(s) {
    return String(s?.nomor_surat || s?.nomor || "").trim();
  }

  function getSuratTujuan(s) {
    return String(s?.tujuan_pengirim || s?.tujuan || "").trim();
  }

  function getSuratIsi(s) {
    return String(s?.isi_html || s?.isi_surat || s?.isi || "").trim();
  }

  // ==========================================================================
  // HELPER KONSTRUKSI LAPORAN RESMI
  // ==========================================================================
  function buildKeuanganReportHTML(bulanYM = "") {
    const app = window.SekretarisApp;
    const store = app.getStore();
    const allTrx = [...(store.Keuangan || [])]
      .filter((t) => {
        if (!bulanYM) return true;
        return String(t.tanggal_iso || t.created_at || "").startsWith(bulanYM);
      })
      .sort((a, b) =>
        String(a.tanggal_iso || a.created_at || "").localeCompare(String(b.tanggal_iso || b.created_at || ""))
      );

    let totalMasuk = 0;
    let totalKeluar = 0;

    const rowsHTML = allTrx.length
      ? allTrx
          .map((t, idx) => {
            const parsedNom = Number(t.nominal || 0);
            const nom = Number.isFinite(parsedNom) ? parsedNom : 0;
            const isMasuk = String(t.tipe || "").toLowerCase() === "masuk";
            if (isMasuk) totalMasuk += nom;
            else totalKeluar += nom;

            return `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td>${SigmaUtils.escapeHTML(app.formatTanggalIndo(t.tanggal_iso || t.created_at))}</td>
                <td>${SigmaUtils.escapeHTML(t.kategori || "-")}</td>
                <td>${SigmaUtils.escapeHTML(t.keterangan || "-")}</td>
                <td style="text-align:right;">${isMasuk ? SigmaUtils.formatRupiah(nom) : "-"}</td>
                <td style="text-align:right;">${!isMasuk ? SigmaUtils.formatRupiah(nom) : "-"}</td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="6" style="text-align:center;">Belum ada transaksi pada periode ini.</td></tr>`;

    const saldo = totalMasuk - totalKeluar;
    const periodeLabel = bulanYM ? SigmaUtils.formatBulanIndo(bulanYM) : "Seluruh Periode Berjalan";

    return `
      <p style="margin-bottom:10px;"><strong>Periode Laporan:</strong> ${SigmaUtils.escapeHTML(periodeLabel)}</p>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:32px;">No</th>
            <th style="width:105px;">Tanggal</th>
            <th style="width:100px;">Kategori</th>
            <th>Uraian Transaksi</th>
            <th style="width:110px;">Pemasukan</th>
            <th style="width:110px;">Pengeluaran</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHTML}
          <tr style="font-weight:bold; background:#F5F5F5;">
            <td colspan="4" style="text-align:right;">TOTAL MUTASI</td>
            <td style="text-align:right;">${SigmaUtils.formatRupiah(totalMasuk)}</td>
            <td style="text-align:right;">${SigmaUtils.formatRupiah(totalKeluar)}</td>
          </tr>
          <tr style="font-weight:bold; background:#EAEAEA;">
            <td colspan="4" style="text-align:right;">SALDO KAS ORGANISASI</td>
            <td colspan="2" style="text-align:center;">${SigmaUtils.formatRupiah(saldo)}</td>
          </tr>
        </tbody>
      </table>
    `;
  }

  function buildKehadiranKegiatanHTML(namaKegiatan) {
    const app = window.SekretarisApp;
    const store = app.getStore();
    const settings = app.getSettingsMap();
    const targetName = String(namaKegiatan || "").trim();
    const rows = (store.Presensi || []).filter(
      (r) => String(r.kegiatan || "").trim() === targetName
    );

    const grouped = {};
    rows.forEach((r) => {
      const gId = String(r.guru_id || "").trim();
      const guruObj = (store.DataGuru || []).find((g) => String(g.id).trim() === gId);
      const key = gId || String(r.nama_guru || "").trim() || String(r.id || SigmaUtils.uid("ROW"));
      if (!grouped[key]) {
        grouped[key] = {
          nama: r.nama_guru || (guruObj ? guruObj.nama : "-"),
          sekolah: guruObj ? guruObj.sekolah : "-",
          status: r.status || "Hadir",
          datang: "-",
          pulang: "-",
          keterangan: r.keterangan || "-"
        };
      }
      const st = String(r.status || "").trim();
      if (st === "Hadir") {
        grouped[key].status = "Hadir";
        const dt = new Date(r.waktu_iso || "");
        const jamStr = !isNaN(dt.getTime())
          ? new Intl.DateTimeFormat("id-ID", {
              timeZone: "Asia/Jakarta",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false
            }).format(dt) + " WIB"
          : "-";
        if (String(r.jenis_hadir || "") === "Datang") grouped[key].datang = jamStr;
        if (String(r.jenis_hadir || "") === "Pulang") grouped[key].pulang = jamStr;
      } else if (st) {
        grouped[key].status = st;
        grouped[key].keterangan = r.keterangan || "-";
      }
    });

    const list = Object.values(grouped).sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
    const hadirCnt = list.filter((x) => x.status === "Hadir").length;
    const izinCnt = list.filter((x) => x.status === "Izin").length;
    const sakitCnt = list.filter((x) => x.status === "Sakit").length;

    const rowsHTML = list.length
      ? list
          .map(
            (item, idx) => `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td>${SigmaUtils.escapeHTML(item.nama)}</td>
                <td>${SigmaUtils.escapeHTML(item.sekolah)}</td>
                <td style="text-align:center;">${SigmaUtils.escapeHTML(item.status)}</td>
                <td style="text-align:center;">${SigmaUtils.escapeHTML(item.datang)}</td>
                <td style="text-align:center;">${SigmaUtils.escapeHTML(item.pulang)}</td>
                <td>${SigmaUtils.escapeHTML(item.status === "Hadir" ? "-" : item.keterangan)}</td>
              </tr>
            `
          )
          .join("")
      : `<tr><td colspan="7" style="text-align:center;">Belum ada data presensi untuk kegiatan ini.</td></tr>`;

    return `
      <table style="width:100%; border-collapse:collapse; margin-bottom:10px; font-size:11pt;">
        <tr><td style="width:130px; font-weight:bold;">Nama Kegiatan</td><td>: ${SigmaUtils.escapeHTML(targetName || "-")}</td></tr>
        <tr><td style="font-weight:bold;">Tempat</td><td>: ${SigmaUtils.escapeHTML(settings.lokasi_nama || "MGMP Matematika Rayon 2")}</td></tr>
        <tr><td style="font-weight:bold;">Rekapitulasi</td><td>: Hadir: ${hadirCnt} &nbsp;|&nbsp; Izin: ${izinCnt} &nbsp;|&nbsp; Sakit: ${sakitCnt}</td></tr>
      </table>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:32px;">No</th>
            <th>Nama Guru</th>
            <th>Asal Sekolah</th>
            <th style="width:60px;">Status</th>
            <th style="width:80px;">Datang</th>
            <th style="width:80px;">Pulang</th>
            <th>Keterangan</th>
          </tr>
        </thead>
        <tbody>${rowsHTML}</tbody>
      </table>
    `;
  }

  function buildSuratFormalHTML(s) {
    const app = window.SekretarisApp;
    const settings = app.getSettingsMap();
    const kota = String(settings.kota_surat || "Pandeglang").trim();
    const tglIndo = app.formatTanggalIndo(s.tanggal);
    const isMasuk = String(s.jenis || "").toLowerCase() === "masuk";
    const nomor = getSuratNomor(s) || "-";
    const tujuan = getSuratTujuan(s) || "-";

    return `
      <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11pt;">
        <tr>
          <td style="width:95px;">Nomor</td><td style="width:12px;">:</td>
          <td><strong>${SigmaUtils.escapeHTML(nomor)}</strong></td>
          <td style="text-align:right;">${SigmaUtils.escapeHTML(kota)}, ${SigmaUtils.escapeHTML(tglIndo)}</td>
        </tr>
        <tr><td>Perihal</td><td>:</td><td colspan="2"><strong>${SigmaUtils.escapeHTML(s.perihal || "-")}</strong></td></tr>
        <tr><td>${isMasuk ? "Pengirim" : "Kepada"}</td><td>:</td><td colspan="2">${SigmaUtils.escapeHTML(tujuan)}</td></tr>
      </table>
      <div style="margin-top:10px;">
        ${formatIsiToSafeHTML(getSuratIsi(s))}
      </div>
    `;
  }

  function buildNotulensiFormalHTML(n) {
    const app = window.SekretarisApp;
    return `
      <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11pt;">
        <tr><td style="width:140px; font-weight:bold;">Nama Kegiatan</td><td>: ${SigmaUtils.escapeHTML(n.nama_kegiatan || "-")}</td></tr>
        <tr><td style="font-weight:bold;">Hari / Tanggal</td><td>: ${SigmaUtils.escapeHTML(app.formatTanggalIndo(n.tanggal))}</td></tr>
        <tr><td style="font-weight:bold;">Tempat</td><td>: ${SigmaUtils.escapeHTML(n.tempat || "-")}</td></tr>
        <tr><td style="font-weight:bold;">Pokok Bahasan</td><td>: ${SigmaUtils.escapeHTML(n.ringkasan || "-")}</td></tr>
      </table>
      <div style="border-top:1px solid #000; padding-top:10px; white-space:pre-line; text-align:justify;">
        ${SigmaUtils.escapeHTML(n.isi_catatan || "")}
      </div>
    `;
  }

  // ==========================================================================
  // AGREGASI PUSAT DOKUMEN TERPADU (SEMUA SUMBER ORGANISASI)
  // ==========================================================================
  function collectUnifiedDocuments() {
    const app = window.SekretarisApp;
    const store = app.getStore();
    const settings = app.getSettingsMap();
    const unified = [];

    // 1. DokumenUmum (Perangkat Ajar, Bank Soal, Program Kerja, LPJ, Lainnya)
    (store.DokumenUmum || []).forEach((doc) => {
      const katRaw = String(doc.kategori || "Lainnya").trim();
      const category = CATEGORIES.includes(katRaw) ? katRaw : "Lainnya";
      const isLink = app.isTruthyFlag(doc.is_link);
      const rawUrl = String(doc.file_url || "").trim();
      const downloadUrl = isLink
        ? (isSafeHttpUrl(rawUrl) ? rawUrl : "")
        : getDriveDownloadUrl(doc.file_id, rawUrl);

      unified.push({
        uid: `DOCUMUM_${doc.id}`,
        sourceType: "DokumenUmum",
        sourceId: doc.id,
        category,
        subBadge: doc.format_file || (isLink ? "Tautan" : "File Drive"),
        title: doc.judul || "Dokumen Tanpa Judul",
        subtitle: doc.deskripsi || "",
        date: doc.created_at || "",
        tampilPortal: app.isTruthyFlag(doc.tampil_portal),
        downloadUrl,
        isLink,
        canDocEngine: false,
        canEdit: true,
        canDelete: true,
        raw: doc
      });
    });

    // 2. Surat -> Kategori "Kesekretariatan"
    (store.Surat || []).forEach((srt) => {
      const isMasuk = String(srt.jenis || "").toLowerCase() === "masuk";
      const downloadUrl = getDriveDownloadUrl(srt.file_id, srt.file_url);
      const nomor = getSuratNomor(srt) || "-";
      const tujuan = getSuratTujuan(srt);

      unified.push({
        uid: `SURAT_${srt.id}`,
        sourceType: "Surat",
        sourceId: srt.id,
        category: "Kesekretariatan",
        subBadge: isMasuk ? "Surat Masuk" : "Surat Keluar",
        title: `${srt.perihal || "Surat"} (${nomor})`,
        subtitle: tujuan ? `${isMasuk ? "Pengirim" : "Tujuan"}: ${tujuan}` : "",
        date: srt.tanggal || srt.created_at || "",
        tampilPortal: app.isTruthyFlag(srt.tampil_portal),
        downloadUrl,
        isLink: false,
        canDocEngine: true,
        docEngineKind: "surat",
        canEdit: false,
        canDelete: false,
        raw: srt
      });
    });

    // 3. Notulensi -> Kategori "Kesekretariatan"
    (store.Notulensi || []).forEach((ntl) => {
      const downloadUrl = getDriveDownloadUrl(ntl.file_id, ntl.file_url);

      unified.push({
        uid: `NOTUL_${ntl.id}`,
        sourceType: "Notulensi",
        sourceId: ntl.id,
        category: "Kesekretariatan",
        subBadge: "Notulensi",
        title: ntl.nama_kegiatan || "Notulensi Kegiatan",
        subtitle: ntl.ringkasan || (ntl.tempat ? `Tempat: ${ntl.tempat}` : ""),
        date: ntl.tanggal || ntl.created_at || "",
        tampilPortal: app.isTruthyFlag(ntl.tampil_portal),
        downloadUrl,
        isLink: false,
        canDocEngine: true,
        docEngineKind: "notulensi",
        canEdit: false,
        canDelete: false,
        raw: ntl
      });
    });

    // 4. Rekap Keuangan -> Kategori "Keuangan"
    const allKeu = store.Keuangan || [];
    const globalKeuKey = "portal_doc_keu_global";
    unified.push({
      uid: "KEU_GLOBAL",
      sourceType: "PengaturanFlag",
      settingKey: globalKeuKey,
      category: "Keuangan",
      subBadge: "Laporan Kas",
      title: "Rekapitulasi Keuangan & Kas Organisasi (Global)",
      subtitle: `Total ${allKeu.length} transaksi tercatat pada pembukuan bendahara`,
      date: SigmaUtils.getTodayYMD(),
      tampilPortal: app.isTruthyFlag(settings[globalKeuKey]),
      downloadUrl: "",
      canDocEngine: true,
      docEngineKind: "keuangan",
      bulanYM: "",
      canEdit: false,
      canDelete: false
    });

    const bulanSet = new Set();
    allKeu.forEach((t) => {
      const ym = String(t.tanggal_iso || t.created_at || "").substring(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) bulanSet.add(ym);
    });
    Array.from(bulanSet)
      .sort((a, b) => b.localeCompare(a))
      .forEach((ym) => {
        const sKey = `portal_doc_keu_${ym}`;
        unified.push({
          uid: `KEU_${ym}`,
          sourceType: "PengaturanFlag",
          settingKey: sKey,
          category: "Keuangan",
          subBadge: "Laporan Bulanan",
          title: `Laporan Keuangan Bulan ${SigmaUtils.formatBulanIndo(ym)}`,
          subtitle: "Mutasi pemasukan, pengeluaran, dan saldo akhir bulan",
          date: `${ym}-28`,
          tampilPortal: app.isTruthyFlag(settings[sKey]),
          downloadUrl: "",
          canDocEngine: true,
          docEngineKind: "keuangan",
          bulanYM: ym,
          canEdit: false,
          canDelete: false
        });
      });

    // 5. Rekap Kehadiran per Kegiatan -> Kategori "Kehadiran"
    const kegiatanMap = {};
    (store.Presensi || []).forEach((p) => {
      const k = String(p.kegiatan || "").trim();
      if (!k) return;
      if (!kegiatanMap[k]) {
        kegiatanMap[k] = {
          kegiatan: k,
          latestDate: p.tanggal_ymd || "",
          count: 0
        };
      }
      kegiatanMap[k].count += 1;
      if (String(p.tanggal_ymd || "") > kegiatanMap[k].latestDate) {
        kegiatanMap[k].latestDate = p.tanggal_ymd;
      }
    });

    Object.values(kegiatanMap).forEach((kObj) => {
      const safeSlug = kObj.kegiatan.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
      const sKey = `portal_doc_hdr_${safeSlug}`;
      unified.push({
        uid: `HDR_${safeSlug}`,
        sourceType: "PengaturanFlag",
        settingKey: sKey,
        category: "Kehadiran",
        subBadge: "Daftar Hadir",
        title: `Rekap Kehadiran: ${kObj.kegiatan}`,
        subtitle: `Tercatat ${kObj.count} log presensi (Datang, Pulang, Izin, Sakit)`,
        date: kObj.latestDate || "",
        tampilPortal: app.isTruthyFlag(settings[sKey]),
        downloadUrl: "",
        canDocEngine: true,
        docEngineKind: "kehadiran",
        kegiatanName: kObj.kegiatan,
        canEdit: false,
        canDelete: false
      });
    });

    return unified.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }

  // ==========================================================================
  // RENDER CHIP 9 KATEGORI & DAFTAR PUSAT DOKUMEN TERPADU
  // ==========================================================================
  function renderCategoryChips() {
    const chipBar = document.getElementById("dokumen-filter-chips");
    if (!chipBar) return;

    if (chipBar.dataset.initialized !== "true") {
      chipBar.innerHTML = CATEGORIES.map(
        (cat) => `
          <button
            type="button"
            class="chip ${cat === activeCategory ? "active" : ""}"
            data-dok-filter="${SigmaUtils.escapeHTML(cat)}"
          >
            ${SigmaUtils.escapeHTML(cat)}
          </button>
        `
      ).join("");

      chipBar.querySelectorAll("[data-dok-filter]").forEach((chip) => {
        chip.addEventListener("click", () => {
          SigmaUtils.playSound("click");
          activeCategory = chip.getAttribute("data-dok-filter") || "Semua";
          renderDokumenTab();
        });
      });

      chipBar.dataset.initialized = "true";
      return;
    }

    chipBar.querySelectorAll("[data-dok-filter]").forEach((chip) => {
      chip.classList.toggle("active", chip.getAttribute("data-dok-filter") === activeCategory);
    });
  }

  function renderDokumenTab() {
    const app = window.SekretarisApp;
    if (!app) return;

    renderCategoryChips();

    const allDocs = collectUnifiedDocuments();
    const keyword = (document.getElementById("search-dokumen")?.value || "").trim().toLowerCase();

    const filtered = allDocs.filter((d) => {
      if (activeCategory !== "Semua" && d.category !== activeCategory) return false;
      if (!keyword) return true;
      return (
        String(d.title || "").toLowerCase().includes(keyword) ||
        String(d.subtitle || "").toLowerCase().includes(keyword) ||
        String(d.category || "").toLowerCase().includes(keyword) ||
        String(d.subBadge || "").toLowerCase().includes(keyword)
      );
    });

    const countBadge = document.getElementById("dokumen-count-badge");
    if (countBadge) countBadge.textContent = `${filtered.length} Dokumen`;

    const listEl = document.getElementById("dokumen-list");
    if (!listEl) return;

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Tidak Ada Dokumen di Kategori "${SigmaUtils.escapeHTML(activeCategory)}"</div>
          <div class="empty-state-desc">Gunakan tombol + Tambah Dokumen untuk mengarsipkan berkas atau tautan baru.</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((item, idx) => {
        const portalStatusBadge = item.tampilPortal
          ? `<span class="badge badge-success">Tampil di Portal</span>`
          : `<span class="badge badge-muted">Diarsipkan</span>`;

        let actionButtonsHTML = "";
        if (item.downloadUrl && isSafeHttpUrl(item.downloadUrl)) {
          actionButtonsHTML += `
            <a href="${SigmaUtils.escapeHTML(item.downloadUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
              ${item.isLink ? "Buka Link" : "Unduh"}
            </a>
          `;
        }
        if (item.canDocEngine) {
          actionButtonsHTML += `
            <button type="button" class="btn btn-outline btn-sm" data-doc-pdf="${idx}">PDF A4</button>
            <button type="button" class="btn btn-outline btn-sm" data-doc-docx="${idx}">DOCX</button>
          `;
        }
        if (item.canEdit) {
          actionButtonsHTML += `
            <button type="button" class="btn btn-outline btn-sm" data-doc-edit="${idx}">Ubah</button>
          `;
        }
        if (item.canDelete) {
          actionButtonsHTML += `
            <button type="button" class="btn btn-danger-outline btn-sm" data-doc-del="${idx}">Hapus</button>
          `;
        }

        return `
          <div class="list-item">
            <div class="list-item-body">
              <div class="list-item-title">${SigmaUtils.escapeHTML(item.title)}</div>
              ${item.subtitle ? `<div class="list-item-sub">${SigmaUtils.escapeHTML(item.subtitle)}</div>` : ""}
              <div class="list-item-meta">
                <span class="badge badge-navy">${SigmaUtils.escapeHTML(item.category)}</span>
                <span class="badge badge-gold">${SigmaUtils.escapeHTML(item.subBadge)}</span>
                ${portalStatusBadge}
              </div>
              <div class="action-row-inline">
                ${actionButtonsHTML}
              </div>
            </div>
            <div class="list-item-actions" style="flex-direction:column; align-items:flex-end;">
              <label class="switch" title="Tampilkan / Arsipkan di Portal Sigma">
                <input type="checkbox" data-doc-toggle="${idx}" ${item.tampilPortal ? "checked" : ""} />
                <span class="switch-slider"></span>
              </label>
              <span class="text-xs text-muted" style="margin-top:4px;">Portal</span>
            </div>
          </div>
        `;
      })
      .join("");

    // Switch ON/OFF Portal Sigma (Optimistic UI + Sync ke Sheet Terkait)
    listEl.querySelectorAll("[data-doc-toggle]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const idx = Number(cb.getAttribute("data-doc-toggle"));
        const item = filtered[idx];
        if (!item) return;

        const nextVal = cb.checked;
        SigmaUtils.playSound("click");

        try {
          if (item.sourceType === "DokumenUmum") {
            await app.upsertRow("DokumenUmum", { ...item.raw, tampil_portal: nextVal });
          } else if (item.sourceType === "Surat") {
            await app.upsertRow("Surat", { ...item.raw, tampil_portal: nextVal });
          } else if (item.sourceType === "Notulensi") {
            await app.upsertRow("Notulensi", { ...item.raw, tampil_portal: nextVal });
          } else if (item.sourceType === "PengaturanFlag" && item.settingKey) {
            const store = app.getStore();
            const existingSetting = (store.Pengaturan || []).find(
              (p) => String(p.key).trim() === item.settingKey
            );
            await app.upsertRow("Pengaturan", {
              ...(existingSetting || {}),
              id: existingSetting?.id || SigmaUtils.uid("SET"),
              key: item.settingKey,
              value: nextVal ? "true" : "false",
              keterangan: `Visibilitas Portal untuk ${item.title}`
            });
          }

          SigmaUtils.showToast(
            nextVal ? "Dokumen ditampilkan di Portal Sigma." : "Dokumen diarsipkan dari Portal.",
            "info"
          );
        } catch (err) {
          cb.checked = !nextVal;
          SigmaUtils.showToast(err.message || "Gagal memperbarui status portal.", "error");
        }
      });
    });

    // Cetak / Unduh PDF A4 via DocEngine
    listEl.querySelectorAll("[data-doc-pdf]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = filtered[Number(btn.getAttribute("data-doc-pdf"))];
        if (!item) return;
        await exportUnifiedItem(item, "pdf");
      });
    });

    // Unduh DOCX via DocEngine
    listEl.querySelectorAll("[data-doc-docx]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = filtered[Number(btn.getAttribute("data-doc-docx"))];
        if (!item) return;
        await exportUnifiedItem(item, "docx");
      });
    });

    // Ubah DokumenUmum
    listEl.querySelectorAll("[data-doc-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = filtered[Number(btn.getAttribute("data-doc-edit"))];
        if (!item || !item.canEdit) return;
        openDokumenFormModal(item.raw);
      });
    });

    // Hapus DokumenUmum
    listEl.querySelectorAll("[data-doc-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const item = filtered[Number(btn.getAttribute("data-doc-del"))];
        if (!item || !item.canDelete) return;
        if (!confirm(`Hapus dokumen "${item.title}"?`)) return;
        try {
          await app.deleteRow("DokumenUmum", item.sourceId);
          SigmaUtils.showToast("Dokumen dihapus.", "info");
        } catch (err) {
          SigmaUtils.showToast(err.message || "Gagal menghapus dokumen.", "error");
        }
      });
    });
  }

  async function exportUnifiedItem(item, format) {
    let title = item.title;
    let bodyHTML = "";
    let signRole = "sekretaris";
    let safeFile = safeFilename(item.title);

    if (item.docEngineKind === "surat") {
      title = item.raw.perihal || "SURAT RESMI MGMP";
      bodyHTML = buildSuratFormalHTML(item.raw);
      safeFile = `Surat-${safeFilename(getSuratNomor(item.raw) || "MGMP")}`;
    } else if (item.docEngineKind === "notulensi") {
      title = "NOTULENSI KEGIATAN MGMP";
      bodyHTML = buildNotulensiFormalHTML(item.raw);
      safeFile = `Notulensi-${safeFilename(item.raw.nama_kegiatan || "MGMP")}`;
    } else if (item.docEngineKind === "keuangan") {
      title = item.title.toUpperCase();
      bodyHTML = buildKeuanganReportHTML(item.bulanYM || "");
      signRole = "bendahara";
      safeFile = item.bulanYM ? `Laporan-Keuangan-${item.bulanYM}` : "Laporan-Keuangan-Global";
    } else if (item.docEngineKind === "kehadiran") {
      title = "DAFTAR HADIR & REKAP KEGIATAN MGMP";
      bodyHTML = buildKehadiranKegiatanHTML(item.kegiatanName);
      signRole = "sekretaris";
      safeFile = `Rekap-Kehadiran-${safeFilename(item.kegiatanName || "MGMP")}`;
    }

    if (format === "pdf") {
      if (!hasDocEngineMethod("printA4PDF")) {
        SigmaUtils.showToast("Modul DocEngine.printA4PDF belum tersedia.", "error");
        return;
      }
      await window.DocEngine.printA4PDF(title, bodyHTML, signRole, `${safeFile}.pdf`);
    } else {
      if (!hasDocEngineMethod("downloadDOCX")) {
        SigmaUtils.showToast("Modul DocEngine.downloadDOCX belum tersedia.", "error");
        return;
      }
      await window.DocEngine.downloadDOCX(title, bodyHTML, signRole, `${safeFile}.docx`);
    }
  }

  // ==========================================================================
  // MODAL TAMBAH / UBAH DOKUMEN EKSTERNAL (DRIVE <= 4 MB ATAU LINK)
  // ==========================================================================
  function openDokumenFormModal(doc = null) {
    const app = window.SekretarisApp;
    if (!app) return;

    const isEdit = Boolean(doc);
    const isLink = isEdit ? app.isTruthyFlag(doc.is_link) : false;

    document.getElementById("modal-dokumen-title").textContent = isEdit
      ? "Ubah Dokumen"
      : "Tambah / Upload Dokumen";
    document.getElementById("form-dokumen").reset();

    document.getElementById("dokumen-id").value = isEdit ? doc.id : "";
    const katSelect = document.getElementById("dokumen-kategori");
    const targetKat = isEdit ? String(doc.kategori || "Lainnya").trim() : "Program Kerja";
    const hasOption = Array.from(katSelect.options).some((opt) => opt.value === targetKat);
    katSelect.value = hasOption ? targetKat : "Lainnya";

    document.getElementById("dokumen-judul").value = isEdit ? doc.judul || "" : "";
    document.getElementById("dokumen-deskripsi").value = isEdit ? doc.deskripsi || "" : "";
    document.getElementById("dokumen-file-url").value = isEdit ? doc.file_url || "" : "";
    document.getElementById("dokumen-file-id").value = isEdit ? doc.file_id || "" : "";
    document.getElementById("dokumen-format-file").value = isEdit ? doc.format_file || "" : "";
    document.getElementById("dokumen-is-link").checked = isLink;
    document.getElementById("dokumen-link-input").value = isEdit && isLink ? doc.file_url || "" : "";
    document.getElementById("dokumen-tampil-portal").checked = isEdit
      ? app.isTruthyFlag(doc.tampil_portal)
      : true;

    document.getElementById("dokumen-upload-wrap").style.display = isLink ? "none" : "block";
    document.getElementById("dokumen-link-wrap").style.display = isLink ? "block" : "none";

    if (isEdit && !isLink && doc.file_url) {
      setFileStatus("Berkas tersimpan di Google Drive. Pilih berkas baru jika ingin mengganti (maks 4 MB).", "muted");
    } else {
      setFileStatus("Batas ukuran unggah Google Drive maksimal 4 MB.", "muted");
    }

    app.openModal("modal-dokumen");
  }

  function openDokumenUploadModal() {
    openDokumenFormModal(null);
  }

  // ==========================================================================
  // GENERATOR DOKUMEN RESMI (PROGRAM KERJA, LPJ KEGIATAN, EKSPOR DATA GURU)
  // ==========================================================================
  function openGeneratorModal(mode) {
    const app = window.SekretarisApp;
    if (!app) return;
    currentGeneratorMode = mode;
    SigmaUtils.playSound("click");

    const titleEl = document.getElementById("modal-gen-title");
    const bodyEl = document.getElementById("modal-gen-body");
    const btnXlsx = document.getElementById("btn-gen-download-xlsx");
    const settings = app.getSettingsMap();

    if (mode === "proker") {
      titleEl.textContent = "Generator Program Kerja MGMP";
      btnXlsx.style.display = "none";
      bodyEl.innerHTML = `
        <div class="form-group">
          <label for="gen-proker-tahun" class="form-label">Tahun Pelajaran / Periode</label>
          <input type="text" id="gen-proker-tahun" class="form-control" value="2026 / 2027" />
        </div>
        <div class="form-group">
          <label for="gen-proker-visi" class="form-label">Tujuan &amp; Sasaran Program</label>
          <textarea id="gen-proker-visi" class="form-control" rows="3">Meningkatkan profesionalisme, kompetensi pedagogik, dan kolaborasi penyusunan perangkat ajar serta asesmen bagi seluruh Guru Matematika SMP Rayon 2 Kabupaten Pandeglang.</textarea>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label for="gen-proker-agenda" class="form-label">Daftar Program Utama (1 baris = 1 program)</label>
          <textarea id="gen-proker-agenda" class="form-control textarea-note">Pertemuan Rutin Bulanan &amp; Bedah Capaian Pembelajaran
Workshop Penyusunan Modul Ajar &amp; Asesmen Kurikulum Merdeka
Penyusunan Bank Soal Sumatif Bersama Rayon 2
Pengembangan Media Pembelajaran Matematika Interaktif
Evaluasi Akhir Tahun &amp; Laporan Pertanggungjawaban Pengurus</textarea>
        </div>
      `;
    } else if (mode === "lpj") {
      titleEl.textContent = "Generator LPJ Kegiatan";
      btnXlsx.style.display = "none";
      bodyEl.innerHTML = `
        <div class="form-group">
          <label for="gen-lpj-kegiatan" class="form-label">Nama Kegiatan</label>
          <input type="text" id="gen-lpj-kegiatan" class="form-control" value="${SigmaUtils.escapeHTML(settings.kegiatan_aktif || "Rapat Koordinasi MGMP Matematika Rayon 2")}" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label for="gen-lpj-tanggal" class="form-label">Tanggal Pelaksanaan</label>
            <input type="date" id="gen-lpj-tanggal" class="form-control" value="${SigmaUtils.getTodayYMD()}" />
          </div>
          <div class="form-group">
            <label for="gen-lpj-tempat" class="form-label">Tempat</label>
            <input type="text" id="gen-lpj-tempat" class="form-control" value="${SigmaUtils.escapeHTML(settings.lokasi_nama || "SMPN 1 Mekarjaya")}" />
          </div>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label for="gen-lpj-hasil" class="form-label">Hasil Pelaksanaan &amp; Evaluasi</label>
          <textarea id="gen-lpj-hasil" class="form-control textarea-note">Kegiatan berjalan lancar dan diikuti oleh anggota MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang. Seluruh agenda pembahasan program kerja, perangkat pembelajaran, dan koordinasi teknis telah disepakati bersama.</textarea>
        </div>
      `;
    } else if (mode === "anggota") {
      titleEl.textContent = "Rekap & Ekspor Master Data Guru";
      btnXlsx.style.display = "inline-flex";
      const guruList = [...(app.getStore().DataGuru || [])].sort((a, b) =>
        String(a.nama || "").localeCompare(String(b.nama || ""))
      );
      bodyEl.innerHTML = `
        <div class="flat-panel-warm" style="margin-bottom:10px;">
          <div class="fw-bold text-primary">Total ${guruList.length} Anggota Terdaftar</div>
          <div class="text-xs text-muted">Siap dicetak ke PDF A4, diunduh sebagai DOCX, atau diekspor ke spreadsheet (XLSX/CSV).</div>
        </div>
        <div style="max-height:240px; overflow-y:auto; border:1px solid var(--border); border-radius:var(--radius-sm); padding:8px; font-size:0.82rem;">
          ${guruList
            .map(
              (g, i) =>
                `<div style="padding:4px 0; border-bottom:1px solid var(--border);">${i + 1}. <strong>${SigmaUtils.escapeHTML(g.nama)}</strong> — ${SigmaUtils.escapeHTML(g.sekolah || "-")} (${SigmaUtils.escapeHTML(g.jabatan || "Anggota")})</div>`
            )
            .join("")}
        </div>
      `;
    }

    app.openModal("modal-dokumen-generator");
  }

  function buildGeneratedDocumentPayload() {
    const app = window.SekretarisApp;
    const store = app.getStore();

    if (currentGeneratorMode === "proker") {
      const tahun = document.getElementById("gen-proker-tahun").value.trim() || "2026 / 2027";
      const visi = document.getElementById("gen-proker-visi").value.trim();
      const lines = document
        .getElementById("gen-proker-agenda")
        .value.split("\n")
        .map((x) => x.trim())
        .filter(Boolean);

      const rows = lines
        .map(
          (prog, i) => `
            <tr>
              <td style="text-align:center;">${i + 1}</td>
              <td>${SigmaUtils.escapeHTML(prog)}</td>
              <td style="text-align:center;">Triwulan ${Math.min(4, Math.floor(i / 2) + 1)}</td>
              <td>Seluruh Anggota MGMP Rayon 2</td>
            </tr>
          `
        )
        .join("");

      return {
        title: `PROGRAM KERJA MGMP MATEMATIKA RAYON 2 TAHUN ${tahun}`,
        filename: `Program-Kerja-MGMP-${tahun.replace(/[^0-9]+/g, "-")}`,
        bodyHTML: `
          <p style="text-align:justify;"><strong>Tujuan &amp; Sasaran:</strong><br>${SigmaUtils.escapeHTML(visi)}</p>
          <table class="data-table" style="margin-top:12px;">
            <thead>
              <tr>
                <th style="width:36px;">No</th>
                <th>Nama Program / Kegiatan</th>
                <th style="width:110px;">Target Waktu</th>
                <th style="width:160px;">Sasaran</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        `
      };
    }

    if (currentGeneratorMode === "lpj") {
      const kegiatan = document.getElementById("gen-lpj-kegiatan").value.trim();
      const tanggal = document.getElementById("gen-lpj-tanggal").value;
      const tempat = document.getElementById("gen-lpj-tempat").value.trim();
      const hasil = document.getElementById("gen-lpj-hasil").value.trim();

      const matchedPresensi = (store.Presensi || []).find(
        (p) => String(p.kegiatan || "").trim().toLowerCase() === kegiatan.toLowerCase()
      );
      const kehadiranBlock = matchedPresensi
        ? `<div style="margin-top:14px;"><strong>Lampiran Rekap Kehadiran:</strong>${buildKehadiranKegiatanHTML(matchedPresensi.kegiatan)}</div>`
        : `<p style="margin-top:12px; font-style:italic; font-size:10pt;">(Belum ada data presensi tercatat untuk kegiatan "${SigmaUtils.escapeHTML(kegiatan)}".)</p>`;

      return {
        title: "LAPORAN PERTANGGUNGJAWABAN (LPJ) KEGIATAN",
        filename: `LPJ-${safeFilename(kegiatan, "Kegiatan")}`,
        bodyHTML: `
          <table style="width:100%; border-collapse:collapse; margin-bottom:12px; font-size:11pt;">
            <tr><td style="width:150px; font-weight:bold;">Nama Kegiatan</td><td>: ${SigmaUtils.escapeHTML(kegiatan)}</td></tr>
            <tr><td style="font-weight:bold;">Tanggal Pelaksanaan</td><td>: ${SigmaUtils.escapeHTML(app.formatTanggalIndo(tanggal))}</td></tr>
            <tr><td style="font-weight:bold;">Tempat</td><td>: ${SigmaUtils.escapeHTML(tempat)}</td></tr>
          </table>
          <p><strong>Hasil Pelaksanaan &amp; Evaluasi Kegiatan:</strong></p>
          <p style="text-align:justify; white-space:pre-line;">${SigmaUtils.escapeHTML(hasil)}</p>
          ${kehadiranBlock}
          <div style="margin-top:14px;">
            <strong>Lampiran Rekap Keuangan Periode Terkait:</strong>
            ${buildKeuanganReportHTML(String(tanggal || "").substring(0, 7))}
          </div>
        `
      };
    }

    // Mode "anggota"
    const guruList = [...(store.DataGuru || [])].sort((a, b) =>
      String(a.nama || "").localeCompare(String(b.nama || ""))
    );
    const rows = guruList
      .map(
        (g, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${SigmaUtils.escapeHTML(g.nama || "-")}</td>
            <td style="text-align:center;">${SigmaUtils.escapeHTML(g.jk || "-")}</td>
            <td>${SigmaUtils.escapeHTML(g.nip || "-")}</td>
            <td>${SigmaUtils.escapeHTML(g.sekolah || "-")}</td>
            <td>${SigmaUtils.escapeHTML(g.jabatan || "Anggota")}</td>
          </tr>
        `
      )
      .join("");

    return {
      title: "DAFTAR INDUK ANGGOTA MGMP MATEMATIKA RAYON 2",
      filename: "Data-Induk-Guru-MGMP-Rayon-2",
      guruList,
      bodyHTML: `
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:32px;">No</th>
              <th>Nama Lengkap &amp; Gelar</th>
              <th style="width:40px;">JK</th>
              <th style="width:145px;">NIP</th>
              <th>Asal Sekolah</th>
              <th style="width:105px;">Jabatan</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `
    };
  }

  function csvSafeCell(value, preserveDigits = false) {
    let str = String(value ?? "");
    if (preserveDigits && /^\d{9,}$/.test(str)) {
      return `="${str}"`;
    }
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  }

  function downloadGuruSpreadsheet(guruList) {
    const headers = ["No", "ID", "Nama Lengkap", "JK", "NIP", "Asal Sekolah", "Jabatan"];
    const lines = [headers.join(",")];
    guruList.forEach((g, idx) => {
      const vals = [
        idx + 1,
        csvSafeCell(g.id || ""),
        csvSafeCell(g.nama || ""),
        csvSafeCell(g.jk || ""),
        csvSafeCell(g.nip || "", true),
        csvSafeCell(g.sekolah || ""),
        csvSafeCell(g.jabatan || "Anggota")
      ];
      lines.push(vals.join(","));
    });
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Data-Guru-MGMP-Rayon-2.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ==========================================================================
  // BINDING EVENT DOM TAB DOKUMEN
  // ==========================================================================
  function bindEvents() {
    const app = window.SekretarisApp;
    if (!app) return;

    document.getElementById("search-dokumen")?.addEventListener("input", renderDokumenTab);

    // Toggle Upload File vs Link Eksternal di Modal Dokumen
    document.getElementById("dokumen-is-link")?.addEventListener("change", (e) => {
      const isLink = e.target.checked;
      document.getElementById("dokumen-upload-wrap").style.display = isLink ? "none" : "block";
      document.getElementById("dokumen-link-wrap").style.display = isLink ? "block" : "none";
    });

    document.getElementById("dokumen-file-input")?.addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) {
        setFileStatus("Batas ukuran unggah Google Drive maksimal 4 MB.", "muted");
        return;
      }
      if (f.size > MAX_UPLOAD_BYTES) {
        setFileStatus("Ukuran file melebihi batas maksimal 4 MB! Pilih file yang lebih kecil.", "danger");
        e.target.value = "";
        return;
      }
      setFileStatus(`Siap diunggah: ${f.name} (${(f.size / (1024 * 1024)).toFixed(2)} MB)`, "success");
    });

    document.getElementById("btn-close-modal-dokumen")?.addEventListener("click", () => app.closeModal("modal-dokumen"));
    document.getElementById("btn-cancel-dokumen")?.addEventListener("click", () => app.closeModal("modal-dokumen"));
    document.getElementById("modal-dokumen")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-dokumen") app.closeModal("modal-dokumen");
    });

    // Submit Simpan Dokumen Baru / Perubahan (Drive <= 4 MB atau Link Eksternal)
    document.getElementById("form-dokumen")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btnSave = document.getElementById("btn-dokumen-save");
      btnSave.disabled = true;
      btnSave.textContent = "Menyimpan...";

      try {
        const existingId = document.getElementById("dokumen-id").value.trim();
        const existingDoc = existingId
          ? (app.getStore().DokumenUmum || []).find((d) => String(d.id).trim() === existingId)
          : null;

        const isLink = document.getElementById("dokumen-is-link").checked;
        let fileUrl = document.getElementById("dokumen-file-url").value.trim();
        let fileId = document.getElementById("dokumen-file-id").value.trim();
        let formatFile = document.getElementById("dokumen-format-file").value.trim();

        if (isLink) {
          fileUrl = document.getElementById("dokumen-link-input").value.trim();
          if (!fileUrl) {
            throw new Error("Masukkan URL tautan dokumen terlebih dahulu.");
          }
          if (!isSafeHttpUrl(fileUrl)) {
            throw new Error("Tautan harus diawali dengan https:// atau http://.");
          }
          fileId = "";
          formatFile = "Link Eksternal";
        } else {
          const fileInput = document.getElementById("dokumen-file-input");
          const selectedFile = fileInput && fileInput.files && fileInput.files[0];
          const hadUploadedFile = existingDoc && !app.isTruthyFlag(existingDoc.is_link) && Boolean(existingDoc.file_url);

          if (!selectedFile && !hadUploadedFile) {
            throw new Error("Pilih berkas untuk diunggah ke Google Drive (maks 4 MB).");
          }
          if (selectedFile) {
            if (selectedFile.size > MAX_UPLOAD_BYTES) {
              throw new Error("Ukuran berkas melebihi batas maksimal 4 MB.");
            }
            setFileStatus("Mengunggah ke Google Drive...", "muted");
            const uploaded = await app.uploadFileToDrive("Pustaka_Dokumen", selectedFile);
            fileUrl = uploaded.download_url || uploaded.view_url;
            fileId = uploaded.file_id;
            const extMatch = /\.([a-zA-Z0-9]+)$/.exec(selectedFile.name || "");
            formatFile = extMatch ? extMatch[1].toUpperCase() : "Berkas";
          } else {
            fileUrl = existingDoc.file_url;
            fileId = existingDoc.file_id || "";
            formatFile = existingDoc.format_file || formatFile || "Berkas";
          }
        }

        const row = {
          ...(existingDoc || {}),
          id: existingId || SigmaUtils.uid("DOC"),
          kategori: document.getElementById("dokumen-kategori").value,
          judul: document.getElementById("dokumen-judul").value.trim(),
          deskripsi: document.getElementById("dokumen-deskripsi").value.trim(),
          file_url: fileUrl,
          file_id: fileId,
          format_file: formatFile,
          is_link: isLink,
          tampil_portal: document.getElementById("dokumen-tampil-portal").checked
        };

        await app.upsertRow("DokumenUmum", row);
        app.closeModal("modal-dokumen");
        SigmaUtils.playSound("success");
        SigmaUtils.showToast(
          existingId ? "Perubahan dokumen disimpan." : "Dokumen berhasil disimpan ke Pusat Dokumen.",
          "success"
        );
      } catch (err) {
        SigmaUtils.playSound("error");
        SigmaUtils.showToast(err.message || "Gagal menyimpan dokumen.", "error");
      } finally {
        btnSave.disabled = false;
        btnSave.textContent = "Simpan Dokumen";
      }
    });

    // Tombol Generator Dokumen Resmi
    document.getElementById("btn-gen-proker")?.addEventListener("click", () => openGeneratorModal("proker"));
    document.getElementById("btn-gen-lpj")?.addEventListener("click", () => openGeneratorModal("lpj"));
    document.getElementById("btn-gen-rekap-anggota")?.addEventListener("click", () => openGeneratorModal("anggota"));

    document.getElementById("btn-close-modal-gen")?.addEventListener("click", () => app.closeModal("modal-dokumen-generator"));
    document.getElementById("modal-dokumen-generator")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-dokumen-generator") app.closeModal("modal-dokumen-generator");
    });

    document.getElementById("btn-gen-print-pdf")?.addEventListener("click", async () => {
      if (!hasDocEngineMethod("printA4PDF")) {
        SigmaUtils.showToast("Modul DocEngine.printA4PDF belum tersedia.", "error");
        return;
      }
      const payload = buildGeneratedDocumentPayload();
      await window.DocEngine.printA4PDF(payload.title, payload.bodyHTML, "sekretaris", `${payload.filename}.pdf`);
    });

    document.getElementById("btn-gen-download-docx")?.addEventListener("click", async () => {
      if (!hasDocEngineMethod("downloadDOCX")) {
        SigmaUtils.showToast("Modul DocEngine.downloadDOCX belum tersedia.", "error");
        return;
      }
      const payload = buildGeneratedDocumentPayload();
      await window.DocEngine.downloadDOCX(payload.title, payload.bodyHTML, "sekretaris", `${payload.filename}.docx`);
    });

    document.getElementById("btn-gen-download-xlsx")?.addEventListener("click", () => {
      const payload = buildGeneratedDocumentPayload();
      if (payload.guruList) {
        if (hasDocEngineMethod("downloadXLSX")) {
          window.DocEngine.downloadXLSX(payload.title, payload.guruList, `${payload.filename}.xlsx`);
        } else {
          downloadGuruSpreadsheet(payload.guruList);
        }
        SigmaUtils.showToast("Data Guru berhasil diekspor.", "success");
      }
    });
  }

  // ==========================================================================
  // INISIALISASI MODUL DOKUMEN
  // ==========================================================================
  function initDokumenModule() {
    bindEvents();
    if (window.SekretarisApp) {
      window.SekretarisApp.registerModule("dokumen", {
        render: renderDokumenTab,
        openCreateModal: openDokumenUploadModal
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDokumenModule);
  } else {
    initDokumenModule();
  }
})();
