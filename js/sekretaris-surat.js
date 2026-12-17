/**
 * ============================================================================
 * SIGMA R-2 — MODUL ADMINISTRASI SURAT (js/sekretaris-surat.js)
 * Terhubung ke Tab 1 (#tab-surat) & window.SekretarisApp di sekretaris.html
 * ============================================================================
 */
(function () {
  "use strict";

  const app = window.SekretarisApp;
  if (!app) {
    console.error("[SIGMA-Surat] window.SekretarisApp tidak ditemukan.");
    return;
  }

  let activeFilter = "semua";
  let activeDetailId = "";

  // ==========================================================================
  // 1. HELPER DATA & FORMATTER
  // ==========================================================================
  const ROMAN_MONTHS = [
    "I", "II", "III", "IV", "V", "VI",
    "VII", "VIII", "IX", "X", "XI", "XII"
  ];

  const SAFE_HTML_TAGS = new Set([
    "P", "BR", "DIV", "SPAN", "STRONG", "B", "EM", "I", "U",
    "UL", "OL", "LI", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD",
    "H3", "H4", "BLOCKQUOTE"
  ]);

  const DROP_TAGS = new Set([
    "SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH", "LINK", "META"
  ]);

  function getSuratList() {
    const store = app.getStore() || {};
    return Array.isArray(store.Surat) ? store.Surat : [];
  }

  function getNomor(item) {
    return String(item?.nomor_surat || item?.nomor || "").trim();
  }

  function getJenis(item) {
    const raw = String(item?.jenis || "keluar").trim().toLowerCase();
    return raw === "masuk" ? "masuk" : "keluar";
  }

  function getTujuan(item) {
    return String(item?.tujuan_pengirim || item?.tujuan || "").trim();
  }

  function getIsiRaw(item) {
    return String(item?.isi_html || item?.isi_surat || item?.isi || "").trim();
  }

  function stripHTML(str) {
    if (!str) return "";
    const doc = new DOMParser().parseFromString(String(str), "text/html");
    return (doc.body.textContent || "").trim();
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
    if (!text) return `<p style="color:#64748B;">(Isi surat belum diisi.)</p>`;

    const looksLikeHTML = /<[a-z][\s\S]*>/i.test(text);
    if (!looksLikeHTML) {
      return `<div style="white-space:pre-line; text-align:justify; line-height:1.6;">${SigmaUtils.escapeHTML(text)}</div>`;
    }

    const parsed = new DOMParser().parseFromString(text, "text/html");
    const wrapper = document.createElement("div");
    parsed.body.childNodes.forEach((child) => wrapper.appendChild(sanitizeNode(child)));
    return `<div style="line-height:1.6; text-align:justify;">${wrapper.innerHTML}</div>`;
  }

  function extractYear(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || "").trim());
    if (m) return { year: m[1], month: parseInt(m[2], 10) };
    const dt = new Date(dateStr || Date.now());
    if (!isNaN(dt.getTime())) {
      return { year: String(dt.getFullYear()), month: dt.getMonth() + 1 };
    }
    const now = new Date();
    return { year: String(now.getFullYear()), month: now.getMonth() + 1 };
  }

  function sanitizeFilename(name, fallback = "Surat-MGMP") {
    const cleaned = String(name || "")
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned || fallback;
  }

  function generateAutoNomor(jenis, dateStr) {
    const settings = app.getSettingsMap ? app.getSettingsMap() : {};
    const kodeOrg = String(settings.kode_surat || "MGMP-MTK.R2").trim();
    const { year, month } = extractYear(dateStr || SigmaUtils.getTodayYMD());
    const roman = ROMAN_MONTHS[Math.max(0, Math.min(11, month - 1))] || "I";

    const list = getSuratList();
    let maxSeq = 0;

    list.forEach((item) => {
      if (getJenis(item) !== jenis) return;
      const itemYear = extractYear(item.tanggal || item.created_at).year;
      if (itemYear !== year) return;
      const match = /^(\d{1,4})\//.exec(getNomor(item));
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) maxSeq = num;
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(3, "0");
    return jenis === "masuk"
      ? `${nextSeq}/SM/${kodeOrg}/${roman}/${year}`
      : `${nextSeq}/${kodeOrg}/${roman}/${year}`;
  }

  // ==========================================================================
  // 2. TEMPLATE CEPAT SURAT KELUAR
  // ==========================================================================
  function getTemplatePreset(key) {
    const settings = app.getSettingsMap ? app.getSettingsMap() : {};
    const kegiatan = settings.kegiatan_aktif || "Pertemuan Rutin MGMP Matematika SMP Rayon 2";
    const lokasi = settings.lokasi_nama || "SMPN 1 Mekarjaya";
    const tglKeg = settings.tanggal_kegiatan
      ? app.formatTanggalIndo(settings.tanggal_kegiatan)
      : "[Hari, Tanggal]";
    const waktuKeg = settings.waktu_kegiatan || "08.30 WIB s.d. selesai";

    if (key === "undangan") {
      return {
        perihal: `Undangan ${kegiatan}`,
        tujuan: "Seluruh Anggota MGMP Matematika SMP Rayon 2",
        isi:
`Assalamu'alaikum Wr. Wb.
Dengan hormat,

Dalam rangka meningkatkan kompetensi profesional guru dan koordinasi program kerja, kami mengundang Bapak/Ibu guru anggota MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang untuk hadir pada kegiatan ${kegiatan} yang insyaallah akan dilaksanakan pada:

Hari / Tanggal : ${tglKeg}
Waktu          : ${waktuKeg}
Tempat         : ${lokasi}
Agenda         : Koordinasi program, diskusi perangkat ajar, dan evaluasi kegiatan

Mengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat pada waktunya dengan membawa perangkat pembelajaran yang diperlukan.

Demikian undangan ini kami sampaikan. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.
Wassalamu'alaikum Wr. Wb.`
      };
    }

    if (key === "tugas") {
      return {
        perihal: "Surat Tugas / Delegasi Kegiatan",
        tujuan: "[Nama Guru / Peserta yang Ditugaskan]",
        isi:
`Yang bertanda tangan di bawah ini, Pengurus MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang menugaskan kepada:

Nama           : [Nama Lengkap & Gelar]
NIP            : [NIP]
Asal Sekolah   : [Nama SMP]
Jabatan        : [Jabatan dalam MGMP]

Untuk melaksanakan tugas menghadiri / mengikuti kegiatan:
Nama Kegiatan  : ${kegiatan}
Hari / Tanggal : ${tglKeg}
Waktu          : ${waktuKeg}
Tempat         : ${lokasi}

Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab dan dipergunakan sebagaimana mestinya.`
      };
    }

    if (key === "pemberitahuan") {
      return {
        perihal: "Pemberitahuan / Edaran Pengurus MGMP",
        tujuan: "Seluruh Anggota MGMP Matematika SMP Rayon 2",
        isi:
`Assalamu'alaikum Wr. Wb.
Dengan hormat,

Sehubungan dengan agenda dan program kerja MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang, bersama ini kami sampaikan beberapa hal penting sebagai berikut:

1. [Poin pemberitahuan pertama]
2. [Poin pemberitahuan kedua]
3. [Tindak lanjut atau batas waktu konfirmasi]

Informasi dan arsip resmi terkait edaran ini juga dapat diakses melalui Portal SIGMA R-2. Apabila terdapat hal yang perlu dikonfirmasi, silakan menghubungi pengurus melalui Kotak Saran atau kontak resmi MGMP.

Demikian pemberitahuan ini kami sampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.
Wassalamu'alaikum Wr. Wb.`
      };
    }

    return null;
  }

  // ==========================================================================
  // 3. GENERATOR HTML SURAT (PDF A4 & FALLBACK WORD .DOC)
  // ==========================================================================
  function buildSuratBodyHTML(item) {
    const settings = app.getSettingsMap ? app.getSettingsMap() : {};
    const kota = String(settings.kota_surat || "Pandeglang").trim();
    const jenis = getJenis(item);
    const nomor = getNomor(item) || "-";
    const perihal = String(item.perihal || "-").trim();
    const tujuan = getTujuan(item) || "-";
    const tglIndo = app.formatTanggalIndo(item.tanggal || SigmaUtils.getTodayYMD());
    const lampiranText = item.file_url ? "1 (satu) berkas" : "-";
    const isiHTML = formatIsiToSafeHTML(getIsiRaw(item));

    if (jenis === "masuk") {
      return `
        <div style="text-align:center; font-weight:bold; text-decoration:underline; margin-bottom:16px; font-size:12pt;">
          LEMBAR ARSIP SURAT MASUK
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11pt;">
          <tr>
            <td style="width:130px; font-weight:bold; padding:3px 0; vertical-align:top;">Nomor Surat</td>
            <td style="width:12px; padding:3px 0; vertical-align:top;">:</td>
            <td style="padding:3px 0;">${SigmaUtils.escapeHTML(nomor)}</td>
          </tr>
          <tr>
            <td style="font-weight:bold; padding:3px 0; vertical-align:top;">Tanggal Surat</td>
            <td style="padding:3px 0; vertical-align:top;">:</td>
            <td style="padding:3px 0;">${SigmaUtils.escapeHTML(tglIndo)}</td>
          </tr>
          <tr>
            <td style="font-weight:bold; padding:3px 0; vertical-align:top;">Pengirim</td>
            <td style="padding:3px 0; vertical-align:top;">:</td>
            <td style="padding:3px 0;">${SigmaUtils.escapeHTML(tujuan)}</td>
          </tr>
          <tr>
            <td style="font-weight:bold; padding:3px 0; vertical-align:top;">Perihal</td>
            <td style="padding:3px 0; vertical-align:top;">:</td>
            <td style="padding:3px 0;"><strong>${SigmaUtils.escapeHTML(perihal)}</strong></td>
          </tr>
          <tr>
            <td style="font-weight:bold; padding:3px 0; vertical-align:top;">Lampiran</td>
            <td style="padding:3px 0; vertical-align:top;">:</td>
            <td style="padding:3px 0;">${SigmaUtils.escapeHTML(lampiranText)}</td>
          </tr>
        </table>
        <div style="border-top:1px solid #000; padding-top:12px; font-size:11pt;">
          ${isiHTML}
        </div>
        ${
          item.file_url
            ? `<p style="margin-top:14px; font-size:10pt; font-style:italic;">Berkas scan tersimpan di Google Drive: ${SigmaUtils.escapeHTML(item.file_url)}</p>`
            : ""
        }
      `;
    }

    return `
      <div style="text-align:right; margin-bottom:14px; font-size:11pt;">
        ${SigmaUtils.escapeHTML(kota)}, ${SigmaUtils.escapeHTML(tglIndo)}
      </div>
      <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:11pt;">
        <tr>
          <td style="width:90px; padding:2px 0; vertical-align:top;">Nomor</td>
          <td style="width:12px; padding:2px 0; vertical-align:top;">:</td>
          <td style="padding:2px 0;">${SigmaUtils.escapeHTML(nomor)}</td>
        </tr>
        <tr>
          <td style="padding:2px 0; vertical-align:top;">Lampiran</td>
          <td style="padding:2px 0; vertical-align:top;">:</td>
          <td style="padding:2px 0;">${SigmaUtils.escapeHTML(lampiranText)}</td>
        </tr>
        <tr>
          <td style="padding:2px 0; vertical-align:top;">Perihal</td>
          <td style="padding:2px 0; vertical-align:top;">:</td>
          <td style="padding:2px 0;"><strong>${SigmaUtils.escapeHTML(perihal)}</strong></td>
        </tr>
      </table>

      <div style="margin-bottom:16px; font-size:11pt; line-height:1.5;">
        Kepada Yth.<br />
        <strong>${SigmaUtils.escapeHTML(tujuan)}</strong><br />
        di Tempat
      </div>

      <div style="font-size:11pt;">
        ${isiHTML}
      </div>
    `;
  }

  function downloadWordFallback(item) {
    const settings = app.getSettingsMap ? app.getSettingsMap() : {};
    const orgName = settings.nama_organisasi || "MUSYAWARAH GURU MATA PELAJARAN (MGMP) MATEMATIKA";
    const orgSub = settings.nama_rayon || "SMP RAYON 2 KABUPATEN PANDEGLANG";
    const orgAddr = settings.alamat_sekretariat || "Kabupaten Pandeglang, Banten";
    const ketuaNama = settings.ketua_nama || "........................";
    const ketuaNip = settings.ketua_nip || "";
    const sekNama = settings.sekretaris_nama || "........................";
    const sekNip = settings.sekretaris_nip || "";
    const bodyHTML = buildSuratBodyHTML(item);
    const filename = `${sanitizeFilename(getNomor(item) || item.perihal || "Surat-MGMP")}.doc`;

    const wordHTML = `
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${SigmaUtils.escapeHTML(item.perihal || "Surat MGMP")}</title>
  <style>
    @page { size: A4; margin: 2cm 2cm 2cm 2cm; }
    body { font-family: "Times New Roman", serif; font-size: 11pt; color: #000; }
    .kop { text-align: center; border-bottom: 3px double #000; padding-bottom: 8px; margin-bottom: 16px; }
    .kop-title { font-size: 12pt; font-weight: bold; }
    .kop-sub { font-size: 11pt; font-weight: bold; }
    .kop-addr { font-size: 9.5pt; font-style: italic; margin-top: 2px; }
    table.ttd { width: 100%; border-collapse: collapse; margin-top: 32px; font-size: 11pt; }
    table.ttd td { width: 50%; text-align: center; vertical-align: top; }
  </style>
</head>
<body>
  <div class="kop">
    <div class="kop-title">${SigmaUtils.escapeHTML(orgName)}</div>
    <div class="kop-sub">${SigmaUtils.escapeHTML(orgSub)}</div>
    <div class="kop-addr">${SigmaUtils.escapeHTML(orgAddr)}</div>
  </div>
  ${bodyHTML}
  <table class="ttd">
    <tr>
      <td>
        Mengetahui,<br />Ketua MGMP
        <br /><br /><br /><br />
        <strong><u>${SigmaUtils.escapeHTML(ketuaNama)}</u></strong>
        ${ketuaNip ? `<br />NIP. ${SigmaUtils.escapeHTML(ketuaNip)}` : ""}
      </td>
      <td>
        Hormat kami,<br />Sekretaris MGMP
        <br /><br /><br /><br />
        <strong><u>${SigmaUtils.escapeHTML(sekNama)}</u></strong>
        ${sekNip ? `<br />NIP. ${SigmaUtils.escapeHTML(sekNip)}` : ""}
      </td>
    </tr>
  </table>
</body>
</html>`;

    const blob = new Blob(["\ufeff", wordHTML], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    SigmaUtils.showToast("Dokumen Word (.doc) berhasil diunduh.", "success");
  }

  async function printSuratPDF(item) {
    const bodyHTML = buildSuratBodyHTML(item);
    const title = getJenis(item) === "masuk" ? "ARSIP SURAT MASUK" : "SURAT RESMI MGMP";
    const filename = `${sanitizeFilename(`Surat-${getNomor(item) || item.perihal}`)}.pdf`;

    if (window.DocEngine && typeof window.DocEngine.printA4PDF === "function") {
      await window.DocEngine.printA4PDF(title, bodyHTML, "sekretaris", filename);
    } else {
      SigmaUtils.showToast("Modul DocEngine belum siap untuk mencetak PDF.", "error");
    }
  }

  async function downloadSuratDOCX(item) {
    const bodyHTML = buildSuratBodyHTML(item);
    const title = getJenis(item) === "masuk" ? "ARSIP SURAT MASUK" : "SURAT RESMI MGMP";
    const filename = `${sanitizeFilename(`Surat-${getNomor(item) || item.perihal}`)}.docx`;

    try {
      if (window.DocEngine) {
        if (typeof window.DocEngine.downloadDOCX === "function") {
          await window.DocEngine.downloadDOCX(title, bodyHTML, "sekretaris", filename);
          return;
        }
        if (typeof window.DocEngine.exportDOCX === "function") {
          await window.DocEngine.exportDOCX(title, bodyHTML, "sekretaris", filename);
          return;
        }
        if (typeof window.DocEngine.generateDOCX === "function") {
          await window.DocEngine.generateDOCX(title, bodyHTML, "sekretaris", filename);
          return;
        }
      }
      downloadWordFallback(item);
    } catch (err) {
      SigmaUtils.showToast(err.message || "Gagal mengunduh DOCX.", "error");
    }
  }

  // ==========================================================================
  // 4. RENDER DAFTAR, STATISTIK & FILTER
  // ==========================================================================
  function render() {
    const all = [...getSuratList()].sort((a, b) => {
      const dateCmp = String(b.tanggal || "").localeCompare(String(a.tanggal || ""));
      if (dateCmp !== 0) return dateCmp;
      return String(b.created_at || b.id || "").localeCompare(String(a.created_at || a.id || ""));
    });

    const totalKeluar = all.filter((s) => getJenis(s) === "keluar").length;
    const totalMasuk = all.filter((s) => getJenis(s) === "masuk").length;

    const statsEl = document.getElementById("surat-stats-strip");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-box">
          <div class="stat-label">Surat Keluar</div>
          <div class="stat-value">${totalKeluar}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Surat Masuk</div>
          <div class="stat-value">${totalMasuk}</div>
        </div>
      `;
    }

    const searchInput = document.getElementById("search-surat");
    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

    const filtered = all.filter((item) => {
      const jenis = getJenis(item);
      if (activeFilter !== "semua" && jenis !== activeFilter) return false;
      if (!keyword) return true;
      return (
        getNomor(item).toLowerCase().includes(keyword) ||
        String(item.perihal || "").toLowerCase().includes(keyword) ||
        getTujuan(item).toLowerCase().includes(keyword) ||
        stripHTML(getIsiRaw(item)).toLowerCase().includes(keyword)
      );
    });

    const badgeEl = document.getElementById("surat-count-badge");
    if (badgeEl) badgeEl.textContent = `${filtered.length} Surat`;

    const listEl = document.getElementById("surat-list");
    if (!listEl) return;

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Belum Ada Arsip Surat</div>
          <div class="empty-state-desc">Tekan tombol + Buat Surat untuk mencatat surat keluar atau surat masuk.</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map((item) => {
        const jenis = getJenis(item);
        const nomor = getNomor(item) || "Tanpa Nomor";
        const tujuan = getTujuan(item) || "-";
        const isPortal = app.isTruthyFlag(item.tampil_portal);
        const jenisBadge =
          jenis === "masuk"
            ? `<span class="badge badge-gold">Surat Masuk</span>`
            : `<span class="badge badge-navy">Surat Keluar</span>`;
        const portalBadge = isPortal
          ? `<span class="badge badge-success">Portal Aktif</span>`
          : `<span class="badge badge-muted">Internal</span>`;
        const fileBadge = item.file_url
          ? `<span class="badge badge-muted">Lampiran</span>`
          : "";
        const relLabel = jenis === "masuk" ? "Dari" : "Kepada";

        return `
          <div class="list-item list-item-clickable" data-open-surat="${SigmaUtils.escapeHTML(item.id)}">
            <div class="list-item-body">
              <div class="list-item-title">${SigmaUtils.escapeHTML(item.perihal || "Tanpa Perihal")}</div>
              <div class="list-item-sub">${SigmaUtils.escapeHTML(nomor)} &bull; ${relLabel}: ${SigmaUtils.escapeHTML(tujuan)}</div>
              <div class="list-item-meta">
                <span>${SigmaUtils.escapeHTML(app.formatTanggalIndo(item.tanggal))}</span>
                ${jenisBadge}
                ${portalBadge}
                ${fileBadge}
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-open-surat]").forEach((row) => {
      row.addEventListener("click", () => {
        const id = row.getAttribute("data-open-surat");
        openDetailModal(id);
      });
    });
  }

  // ==========================================================================
  // 5. FORM TAMBAH / UBAH SURAT
  // ==========================================================================
  function syncFormByJenis() {
    const jenis = document.getElementById("surat-jenis").value;
    const tujuanLabel = document.querySelector('label[for="surat-tujuan"]');
    const tujuanInput = document.getElementById("surat-tujuan");
    const templateWrap = document.getElementById("surat-template-wrap");

    if (jenis === "masuk") {
      if (tujuanLabel) tujuanLabel.textContent = "Pengirim Surat";
      if (tujuanInput) tujuanInput.placeholder = "Contoh: Dinas Pendidikan Kab. Pandeglang";
      if (templateWrap) templateWrap.style.display = "none";
    } else {
      if (tujuanLabel) tujuanLabel.textContent = "Tujuan Surat";
      if (tujuanInput) tujuanInput.placeholder = "Seluruh Anggota MGMP Matematika Rayon 2";
      if (templateWrap) templateWrap.style.display = "block";
    }
  }

  function renderFileStatusUI() {
    const statusEl = document.getElementById("surat-file-status");
    const urlInput = document.getElementById("surat-file-url");
    if (!statusEl || !urlInput) return;

    const existingUrl = urlInput.value.trim();
    if (!existingUrl) {
      statusEl.textContent = "";
      return;
    }

    statusEl.innerHTML = `
      <div class="upload-preview-box">
        <span>Lampiran tersimpan di Google Drive.</span>
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <a href="${SigmaUtils.escapeHTML(existingUrl)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Lihat</a>
          <button type="button" id="btn-clear-surat-file" class="btn btn-danger-outline btn-sm">Lepas</button>
        </div>
      </div>
    `;

    const clearBtn = document.getElementById("btn-clear-surat-file");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        document.getElementById("surat-file-url").value = "";
        document.getElementById("surat-file-id").value = "";
        document.getElementById("surat-file-input").value = "";
        renderFileStatusUI();
      });
    }
  }

  function setExtraPanelOpen(isOpen) {
    const panel = document.getElementById("surat-extra-panel");
    const toggleBtn = document.getElementById("btn-toggle-surat-extra");
    if (!panel || !toggleBtn) return;
    panel.classList.toggle("open", isOpen);
    toggleBtn.textContent = isOpen ? "- Sembunyikan Opsi Tambahan" : "+ Opsi Tambahan";
  }

  function openFormModal(item = null) {
    const isEdit = Boolean(item);
    const jenis = isEdit ? getJenis(item) : "keluar";
    const tanggal = isEdit
      ? String(item.tanggal || SigmaUtils.getTodayYMD()).substring(0, 10)
      : SigmaUtils.getTodayYMD();

    document.getElementById("modal-surat-title").textContent = isEdit
      ? "Ubah Surat"
      : "Tambah Surat";
    document.getElementById("surat-id").value = isEdit ? item.id : "";
    document.getElementById("surat-jenis").value = jenis;
    document.getElementById("surat-tanggal").value = tanggal;
    document.getElementById("surat-nomor").value = isEdit
      ? getNomor(item)
      : generateAutoNomor("keluar", tanggal);
    document.getElementById("surat-perihal").value = isEdit ? item.perihal || "" : "";
    document.getElementById("surat-tujuan").value = isEdit ? getTujuan(item) : "";
    document.getElementById("surat-template-select").value = "";
    document.getElementById("surat-isi-html").value = isEdit ? getIsiRaw(item) : "";
    document.getElementById("surat-file-url").value = isEdit ? item.file_url || "" : "";
    document.getElementById("surat-file-id").value = isEdit ? item.file_id || "" : "";
    document.getElementById("surat-file-input").value = "";
    document.getElementById("surat-tampil-portal").checked = isEdit
      ? app.isTruthyFlag(item.tampil_portal)
      : true;

    syncFormByJenis();
    renderFileStatusUI();
    setExtraPanelOpen(isEdit && Boolean(item.file_url));

    app.openModal("modal-surat");
  }

  function openCreateModal() {
    openFormModal(null);
  }

  function buildDraftFromForm() {
    return {
      id: document.getElementById("surat-id").value.trim(),
      jenis: document.getElementById("surat-jenis").value,
      tanggal: document.getElementById("surat-tanggal").value || SigmaUtils.getTodayYMD(),
      nomor_surat: document.getElementById("surat-nomor").value.trim(),
      perihal: document.getElementById("surat-perihal").value.trim(),
      tujuan_pengirim: document.getElementById("surat-tujuan").value.trim(),
      isi_html: document.getElementById("surat-isi-html").value.trim(),
      file_url: document.getElementById("surat-file-url").value.trim(),
      file_id: document.getElementById("surat-file-id").value.trim(),
      tampil_portal: document.getElementById("surat-tampil-portal").checked
    };
  }

  // ==========================================================================
  // 6. MODAL DETAIL SURAT
  // ==========================================================================
  function openDetailModal(id) {
    const item = getSuratList().find((x) => String(x.id) === String(id));
    if (!item) return;

    activeDetailId = item.id;
    SigmaUtils.playSound("click");

    const jenis = getJenis(item);
    const nomor = getNomor(item) || "-";
    const tujuan = getTujuan(item) || "-";
    const isPortal = app.isTruthyFlag(item.tampil_portal);

    document.getElementById("modal-surat-detail-title").textContent =
      item.perihal || "Detail Surat";

    const fileHtml = item.file_url
      ? `<div style="margin-top:14px;">
           <a href="${SigmaUtils.escapeHTML(item.file_url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">
             Buka / Unduh Lampiran Drive
           </a>
         </div>`
      : "";

    document.getElementById("modal-surat-detail-body").innerHTML = `
      <div class="flat-panel-warm" style="margin-bottom:14px;">
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px;">
          <span class="badge ${jenis === "masuk" ? "badge-gold" : "badge-navy"}">
            ${jenis === "masuk" ? "Surat Masuk" : "Surat Keluar"}
          </span>
          <span class="badge ${isPortal ? "badge-success" : "badge-muted"}">
            ${isPortal ? "Tampil di Portal" : "Internal"}
          </span>
        </div>
        <div class="text-xs text-muted">Nomor: <strong>${SigmaUtils.escapeHTML(nomor)}</strong></div>
        <div class="text-xs text-muted" style="margin-top:3px;">Tanggal: <strong>${SigmaUtils.escapeHTML(app.formatTanggalIndo(item.tanggal))}</strong></div>
        <div class="text-xs text-muted" style="margin-top:3px;">${jenis === "masuk" ? "Pengirim" : "Tujuan"}: <strong>${SigmaUtils.escapeHTML(tujuan)}</strong></div>
      </div>
      <div style="font-size:0.93rem;">
        ${formatIsiToSafeHTML(getIsiRaw(item))}
      </div>
      ${fileHtml}
    `;

    app.openModal("modal-surat-detail");
  }

  // ==========================================================================
  // 7. EVENT LISTENERS
  // ==========================================================================
  function bindEvents() {
    // Filter chips
    document.querySelectorAll('#surat-filter-chips [data-surat-filter]').forEach((chip) => {
      chip.addEventListener("click", () => {
        SigmaUtils.playSound("click");
        document.querySelectorAll('#surat-filter-chips [data-surat-filter]').forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        activeFilter = chip.getAttribute("data-surat-filter") || "semua";
        render();
      });
    });

    // Search
    const searchEl = document.getElementById("search-surat");
    if (searchEl) searchEl.addEventListener("input", render);

    // Close Modal Form
    document.getElementById("btn-close-modal-surat").addEventListener("click", () => app.closeModal("modal-surat"));
    document.getElementById("modal-surat").addEventListener("click", (e) => {
      if (e.target.id === "modal-surat") app.closeModal("modal-surat");
    });

    // Jenis surat berubah
    document.getElementById("surat-jenis").addEventListener("change", () => {
      syncFormByJenis();
      const id = document.getElementById("surat-id").value.trim();
      if (!id) {
        const jenis = document.getElementById("surat-jenis").value;
        const tgl = document.getElementById("surat-tanggal").value;
        document.getElementById("surat-nomor").value = generateAutoNomor(jenis, tgl);
      }
    });

    // Tombol nomor otomatis
    document.getElementById("btn-auto-nomor-surat").addEventListener("click", () => {
      SigmaUtils.playSound("click");
      const jenis = document.getElementById("surat-jenis").value;
      const tgl = document.getElementById("surat-tanggal").value;
      document.getElementById("surat-nomor").value = generateAutoNomor(jenis, tgl);
    });

    // Template cepat
    document.getElementById("surat-template-select").addEventListener("change", (e) => {
      const key = e.target.value;
      if (!key) return;
      const preset = getTemplatePreset(key);
      if (!preset) return;

      const isiEl = document.getElementById("surat-isi-html");
      if (isiEl.value.trim() && !confirm("Ganti isi surat saat ini dengan template terpilih?")) {
        e.target.value = "";
        return;
      }

      const perihalEl = document.getElementById("surat-perihal");
      const tujuanEl = document.getElementById("surat-tujuan");
      if (!perihalEl.value.trim()) perihalEl.value = preset.perihal;
      if (!tujuanEl.value.trim()) tujuanEl.value = preset.tujuan;
      isiEl.value = preset.isi;
      SigmaUtils.playSound("click");
    });

    // Disclosure opsi tambahan
    document.getElementById("btn-toggle-surat-extra").addEventListener("click", () => {
      const panel = document.getElementById("surat-extra-panel");
      setExtraPanelOpen(!panel.classList.contains("open"));
    });

    // Validasi ukuran file langsung saat dipilih
    document.getElementById("surat-file-input").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      const statusEl = document.getElementById("surat-file-status");
      if (!file) {
        renderFileStatusUI();
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        SigmaUtils.showToast("Ukuran berkas melebihi batas maksimal 5 MB.", "warn");
        e.target.value = "";
        renderFileStatusUI();
        return;
      }
      const sizeKB = Math.max(1, Math.round(file.size / 1024));
      statusEl.textContent = `Siap diunggah: ${file.name} (${sizeKB} KB)`;
    });

    // Pratinjau PDF dari form
    document.getElementById("btn-surat-preview").addEventListener("click", async () => {
      const draft = buildDraftFromForm();
      if (!draft.perihal && !draft.isi_html) {
        SigmaUtils.showToast("Isi perihal atau isi surat terlebih dahulu untuk pratinjau.", "warn");
        return;
      }
      await printSuratPDF(draft);
    });

    // Simpan Surat (Optimistic UI + Upload Drive bila ada berkas baru)
    document.getElementById("form-surat").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btnSave = document.getElementById("btn-surat-save");
      btnSave.disabled = true;
      btnSave.textContent = "Menyimpan...";

      try {
        let fileUrl = document.getElementById("surat-file-url").value.trim();
        let fileId = document.getElementById("surat-file-id").value.trim();
        const fileInput = document.getElementById("surat-file-input");

        if (fileInput.files && fileInput.files[0]) {
          document.getElementById("surat-file-status").textContent = "Mengunggah lampiran ke Google Drive...";
          const uploaded = await app.uploadFileToDrive("Surat", fileInput.files[0]);
          fileUrl = uploaded.download_url || uploaded.view_url || "";
          fileId = uploaded.file_id || "";
        }

        const existingId = document.getElementById("surat-id").value.trim();
        const row = {
          id: existingId || SigmaUtils.uid("SRT"),
          jenis: document.getElementById("surat-jenis").value,
          tanggal: document.getElementById("surat-tanggal").value,
          nomor_surat: document.getElementById("surat-nomor").value.trim(),
          perihal: document.getElementById("surat-perihal").value.trim(),
          tujuan_pengirim: document.getElementById("surat-tujuan").value.trim(),
          isi_html: document.getElementById("surat-isi-html").value.trim(),
          file_url: fileUrl,
          file_id: fileId,
          tampil_portal: document.getElementById("surat-tampil-portal").checked
        };

        if (!row.nomor_surat || !row.perihal || !row.tujuan_pengirim) {
          throw new Error("Nomor surat, perihal, dan tujuan/pengirim wajib diisi.");
        }

        await app.upsertRow("Surat", row);
        app.closeModal("modal-surat");
        SigmaUtils.playSound("success");
        SigmaUtils.showToast("Data surat berhasil disimpan.", "success");
      } catch (err) {
        SigmaUtils.playSound("error");
        SigmaUtils.showToast(err.message || "Gagal menyimpan surat.", "error");
      } finally {
        btnSave.disabled = false;
        btnSave.textContent = "Simpan Surat";
      }
    });

    // Modal Detail Surat
    document.getElementById("btn-close-surat-detail").addEventListener("click", () => app.closeModal("modal-surat-detail"));
    document.getElementById("modal-surat-detail").addEventListener("click", (e) => {
      if (e.target.id === "modal-surat-detail") app.closeModal("modal-surat-detail");
    });

    document.getElementById("btn-surat-edit-from-detail").addEventListener("click", () => {
      const item = getSuratList().find((x) => String(x.id) === String(activeDetailId));
      app.closeModal("modal-surat-detail");
      if (item) openFormModal(item);
    });

    document.getElementById("btn-surat-delete-from-detail").addEventListener("click", async () => {
      if (!activeDetailId) return;
      const item = getSuratList().find((x) => String(x.id) === String(activeDetailId));
      const label = item ? getNomor(item) || item.perihal : activeDetailId;
      if (!confirm(`Hapus arsip surat "${label}" secara permanen?`)) return;

      await app.deleteRow("Surat", activeDetailId);
      app.closeModal("modal-surat-detail");
      SigmaUtils.showToast("Arsip surat dihapus.", "info");
    });

    document.getElementById("btn-surat-download-docx").addEventListener("click", async () => {
      const item = getSuratList().find((x) => String(x.id) === String(activeDetailId));
      if (!item) return;
      await downloadSuratDOCX(item);
    });

    document.getElementById("btn-surat-print-pdf").addEventListener("click", async () => {
      const item = getSuratList().find((x) => String(x.id) === String(activeDetailId));
      if (!item) return;
      await printSuratPDF(item);
    });
  }

  bindEvents();
  app.registerModule("surat", { render, openCreateModal });
})();
