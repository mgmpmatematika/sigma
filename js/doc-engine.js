/**
 * ============================================================================
 * SIGMA R-2 : Sistem Integrasi Guru Matematika Rayon 2
 * Document & Receipt Engine (Kop Resmi, TTD Pejabat, PDF A4, DOC/DOCX, XLSX, PNG)
 * ============================================================================
 */

const DocEngine = (() => {
  const OFFICIAL_SIGNERS = {
    ketua: {
      jabatan: "Ketua MGMP Matematika Rayon 2",
      nama: "ADE HIDAYATULLAH, M.Pd",
      nip: "NIP. 19920620 201902 1 003"
    },
    sekretaris: {
      jabatan: "Sekretaris,",
      nama: "Elies Rosiana, S.Pd",
      nip: "NIP. 19881210 202221 2 006"
    },
    bendahara: {
      jabatan: "Bendahara,",
      nama: "Wiriyanti, S.Pd",
      nip: "NIP. 19910602 202221 2 014"
    }
  };

  const DEFAULT_KOP = {
    baris1: "MUSYAWARAH GURU MATA PELAJARAN (MGMP)",
    baris2: "MATEMATIKA SEKOLAH MENENGAH PERTAMA",
    baris3: "RAYON 2 KABUPATEN PANDEGLANG",
    alamat: "Jln.Cibiuk KM.01 Desa Medong, Kec.Mekarjaya – Kab. Pandeglang ( 42252 )",
    kota: "Pandeglang"
  };

  const BLOCKED_TAGS = new Set([
    "SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED",
    "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT",
    "LINK", "META", "BASE", "SVG", "MATH"
  ]);

  let cachedLogosPromise = null;
  let sheetJsLoadPromise = null;

  // ==========================================================================
  // HELPER PENGATURAN, SANITASI & ASET
  // ==========================================================================
  function getDynamicSettings() {
    try {
      if (window.SekretarisApp && typeof window.SekretarisApp.getSettingsMap === "function") {
        return window.SekretarisApp.getSettingsMap() || {};
      }
    } catch (_) {
      // Abaikan jika bridge belum tersedia
    }
    return {};
  }

  function formatNIP(rawNip) {
    const clean = String(rawNip || "").trim();
    if (!clean) return "";
    return /^nip\b/i.test(clean) ? clean : `NIP. ${clean}`;
  }

  function getActiveSigners() {
    const s = getDynamicSettings();
    return {
      ketua: {
        jabatan: OFFICIAL_SIGNERS.ketua.jabatan,
        nama: String(s.ketua_nama || "").trim() || OFFICIAL_SIGNERS.ketua.nama,
        nip: s.ketua_nama ? formatNIP(s.ketua_nip) : (formatNIP(s.ketua_nip) || OFFICIAL_SIGNERS.ketua.nip)
      },
      sekretaris: {
        jabatan: OFFICIAL_SIGNERS.sekretaris.jabatan,
        nama: String(s.sekretaris_nama || "").trim() || OFFICIAL_SIGNERS.sekretaris.nama,
        nip: s.sekretaris_nama ? formatNIP(s.sekretaris_nip) : (formatNIP(s.sekretaris_nip) || OFFICIAL_SIGNERS.sekretaris.nip)
      },
      bendahara: {
        jabatan: OFFICIAL_SIGNERS.bendahara.jabatan,
        nama: String(s.bendahara_nama || "").trim() || OFFICIAL_SIGNERS.bendahara.nama,
        nip: s.bendahara_nama ? formatNIP(s.bendahara_nip) : (formatNIP(s.bendahara_nip) || OFFICIAL_SIGNERS.bendahara.nip)
      }
    };
  }

  function getSafeAsset(key, isFallback = false) {
    const root = typeof ASSETS !== "undefined" && ASSETS ? ASSETS : {};
    if (isFallback) {
      return (root.FALLBACK && root.FALLBACK[key]) || "";
    }
    return root[key] || "";
  }

  function isSafeUrl(val, allowDataImage = false) {
    const trimmed = String(val || "").trim();
    if (!trimmed) return false;
    if (/^(javascript|vbscript):/i.test(trimmed)) return false;
    if (/^data:/i.test(trimmed)) {
      return allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);/i.test(trimmed);
    }
    return true;
  }

  function sanitizeDocumentHTML(rawHTML) {
    const parsed = new DOMParser().parseFromString(String(rawHTML || ""), "text/html");

    const cleanNode = (root) => {
      const elements = Array.from(root.querySelectorAll("*"));
      elements.forEach((el) => {
        if (!el.parentNode) return;
        const tag = el.tagName.toUpperCase();
        if (BLOCKED_TAGS.has(tag)) {
          el.remove();
          return;
        }
        Array.from(el.attributes).forEach((attr) => {
          const name = attr.name.toLowerCase();
          if (name.startsWith("on")) {
            el.removeAttribute(attr.name);
            return;
          }
          if (name === "href" && !isSafeUrl(attr.value, false)) {
            el.removeAttribute(attr.name);
            return;
          }
          if (name === "src" && !isSafeUrl(attr.value, true)) {
            el.removeAttribute(attr.name);
          }
        });
      });
    };

    cleanNode(parsed.body);
    return parsed.body;
  }

  function appendStyle(el, defaultCss) {
    const current = (el.getAttribute("style") || "").trim();
    const sep = defaultCss.endsWith(";") ? " " : "; ";
    el.setAttribute("style", current ? `${defaultCss}${sep}${current}` : defaultCss);
  }

  /**
   * Konversi URL gambar lokal/eksternal ke DataURL Base64 dengan fallback SVG anti-pecah.
   */
  function imageToDataURL(url, fallbackSvg) {
    return new Promise((resolve) => {
      const fallback = fallbackSvg || getSafeAsset("LOGO_SIGMA", true);
      if (!url) {
        resolve(fallback);
        return;
      }

      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = "anonymous";
      }

      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(fallback);
            return;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch (_) {
          resolve(fallback);
        }
      };

      img.onerror = () => resolve(fallback);
      img.src = url;
    });
  }

  function getBase64Logos(forceRefresh = false) {
    if (cachedLogosPromise && !forceRefresh) return cachedLogosPromise;
    cachedLogosPromise = Promise.all([
      imageToDataURL(getSafeAsset("LOGO_PEMKAB", false), getSafeAsset("LOGO_PEMKAB", true)),
      imageToDataURL(getSafeAsset("LOGO_SIGMA", false), getSafeAsset("LOGO_SIGMA", true))
    ])
      .then(([pemkab, sigma]) => ({ pemkab, sigma }))
      .catch(() => {
        cachedLogosPromise = null;
        return {
          pemkab: getSafeAsset("LOGO_PEMKAB", true),
          sigma: getSafeAsset("LOGO_SIGMA", true)
        };
      });
    return cachedLogosPromise;
  }

  // ==========================================================================
  // KOP & TANDA TANGAN RESMI
  // ==========================================================================
  function buildKopHTML(logos = null) {
    const s = getDynamicSettings();
    const logoKiri = (logos && logos.pemkab) || getSafeAsset("LOGO_PEMKAB", false) || getSafeAsset("LOGO_PEMKAB", true);
    const logoKanan = (logos && logos.sigma) || getSafeAsset("LOGO_SIGMA", false) || getSafeAsset("LOGO_SIGMA", true);

    const baris1 = String(s.nama_organisasi || "").trim() || DEFAULT_KOP.baris1;
    const baris2 = String(s.nama_satuan || "").trim() || DEFAULT_KOP.baris2;
    const baris3 = String(s.nama_rayon || "").trim() || DEFAULT_KOP.baris3;
    const alamat = String(s.alamat_sekretariat || "").trim() || DEFAULT_KOP.alamat;

    return `
      <table style="width:100%; border-collapse:collapse; border-bottom:3px double #000000; margin-bottom:16px; font-family:'Times New Roman', Times, serif; color:#000000;">
        <tr>
          <td style="width:76px; text-align:left; vertical-align:middle; padding:4px 6px 10px 0;">
            ${logoKiri ? `<img src="${SigmaUtils.escapeHTML(logoKiri)}" alt="Logo Pemkab Pandeglang" style="width:66px; height:66px; object-fit:contain; display:block;" />` : ""}
          </td>
          <td style="text-align:center; vertical-align:middle; padding:4px 6px 10px 6px; line-height:1.25;">
            <div style="font-size:11.5pt; font-weight:normal; letter-spacing:0.3px;">${SigmaUtils.escapeHTML(baris1)}</div>
            <div style="font-size:14pt; font-weight:bold; letter-spacing:0.4px; margin-top:2px;">${SigmaUtils.escapeHTML(baris2)}</div>
            <div style="font-size:14pt; font-weight:bold; letter-spacing:0.4px; margin-top:1px;">${SigmaUtils.escapeHTML(baris3)}</div>
            <div style="font-size:9pt; font-weight:normal; margin-top:4px;">${SigmaUtils.escapeHTML(alamat)}</div>
          </td>
          <td style="width:76px; text-align:right; vertical-align:middle; padding:4px 0 10px 6px;">
            ${logoKanan ? `<img src="${SigmaUtils.escapeHTML(logoKanan)}" alt="Logo SIGMA R-2" style="width:66px; height:66px; object-fit:contain; display:block; margin-left:auto;" />` : ""}
          </td>
        </tr>
      </table>
    `;
  }

  function buildTtdHTML(pihakKanan = "sekretaris", tanggalCustom = "") {
    const key = String(pihakKanan || "").toLowerCase();
    if (!key || key === "none") return "";

    const settings = getDynamicSettings();
    const kota = String(settings.kota_surat || "").trim() || DEFAULT_KOP.kota;
    const signers = getActiveSigners();
    const signerKanan = key === "bendahara" ? signers.bendahara : signers.sekretaris;
    const signerKetua = signers.ketua;

    let tanggalTeks = String(tanggalCustom || "").trim();
    if (!tanggalTeks) {
      const fullWib = SigmaUtils.formatWaktuWIB(new Date(), false);
      tanggalTeks = fullWib.split(",")[0];
    }

    return `
      <table style="width:100%; border-collapse:collapse; margin-top:28px; page-break-inside:avoid; font-family:'Times New Roman', Times, serif; font-size:11.5pt; color:#000000;">
        <tr>
          <td style="width:50%; vertical-align:top; text-align:center; padding:4px 12px;">
            <div>Mengetahui,</div>
            <div>${SigmaUtils.escapeHTML(signerKetua.jabatan)}</div>
            <div style="height:64px;"></div>
            <div style="font-weight:bold; text-decoration:underline;">${SigmaUtils.escapeHTML(signerKetua.nama)}</div>
            ${signerKetua.nip ? `<div>${SigmaUtils.escapeHTML(signerKetua.nip)}</div>` : ""}
          </td>
          <td style="width:50%; vertical-align:top; text-align:center; padding:4px 12px;">
            <div>${SigmaUtils.escapeHTML(kota)}, ${SigmaUtils.escapeHTML(tanggalTeks)}</div>
            <div>${SigmaUtils.escapeHTML(signerKanan.jabatan)}</div>
            <div style="height:64px;"></div>
            <div style="font-weight:bold; text-decoration:underline;">${SigmaUtils.escapeHTML(signerKanan.nama)}</div>
            ${signerKanan.nip ? `<div>${SigmaUtils.escapeHTML(signerKanan.nip)}</div>` : ""}
          </td>
        </tr>
      </table>
    `;
  }

  // ==========================================================================
  // CETAK / SIMPAN PDF A4 PORTRAIT
  // ==========================================================================
  async function waitForImages(doc, maxMs = 800) {
    const imgs = Array.from(doc.images || []);
    if (!imgs.length) return;
    const pending = imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise((resolve) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", resolve, { once: true });
      });
    });
    await Promise.race([
      Promise.all(pending),
      new Promise((resolve) => setTimeout(resolve, maxMs))
    ]);
  }

  async function printA4PDF(title, bodyHTML, ttdType = "sekretaris", fileName = "", options = {}) {
    const logos = await getBase64Logos();
    const kopHTML = buildKopHTML(logos);
    const ttdHTML = buildTtdHTML(ttdType, options.tanggalTtd || "");
    const safeBody = sanitizeDocumentHTML(bodyHTML).innerHTML;
    const docTitle = fileName || title || "Dokumen-SIGMA-R2";

    const fullHTML = `
      <div class="print-document-wrapper" style="font-family:'Times New Roman', Times, serif; color:#000000; font-size:11.5pt; line-height:1.45;">
        ${kopHTML}
        ${title ? `<div style="text-align:center; font-weight:bold; font-size:12.5pt; text-transform:uppercase; margin:10px 0 14px; text-decoration:underline;">${SigmaUtils.escapeHTML(title)}</div>` : ""}
        <div class="print-body-content">${safeBody}</div>
        ${ttdHTML}
      </div>
    `;

    // Mode unduh langsung bila html2pdf tersedia
    if (typeof window.html2pdf === "function" && fileName && /\.pdf$/i.test(fileName)) {
      const offscreen = document.createElement("div");
      offscreen.style.position = "fixed";
      offscreen.style.left = "-9999px";
      offscreen.style.top = "0";
      offscreen.style.width = "180mm";
      offscreen.style.background = "#FFFFFF";
      offscreen.style.pointerEvents = "none";
      offscreen.style.zIndex = "-1";

      const tempHost = document.createElement("div");
      tempHost.style.boxSizing = "border-box";
      tempHost.style.width = "180mm";
      tempHost.style.padding = "0";
      tempHost.style.background = "#FFFFFF";
      tempHost.innerHTML = `
        <style>
          table.data-table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 10.5pt; }
          table.data-table th, table.data-table td { border: 1px solid #000000; padding: 6px 8px; vertical-align: top; }
          table.data-table th { background-color: #F3F4F6; font-weight: bold; text-align: center; }
        </style>
        ${fullHTML}
      `;
      offscreen.appendChild(tempHost);
      document.body.appendChild(offscreen);

      try {
        await window
          .html2pdf()
          .set({
            margin: 15,
            filename: fileName,
            image: { type: "jpeg", quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
          })
          .from(tempHost)
          .save();
      } finally {
        offscreen.remove();
      }
      return;
    }

    // Fallback utama: cetak iframe terisolasi A4 Portrait (presisi vector, bebas blokir pop-up)
    const oldFrame = document.getElementById("sigma-print-iframe");
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "sigma-print-iframe";
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    if (!frameWin) {
      SigmaUtils.showToast("Gagal membuka jendela cetak PDF.", "error");
      iframe.remove();
      return;
    }

    const doc = frameWin.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <title>${SigmaUtils.escapeHTML(docTitle)}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 15mm;
          }
          body {
            margin: 0;
            padding: 0;
            background: #FFFFFF;
            color: #000000;
            font-family: "Times New Roman", Times, serif;
            font-size: 11.5pt;
            line-height: 1.45;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          table.data-table {
            width: 100%;
            border-collapse: collapse;
            margin: 10px 0;
            font-size: 10.5pt;
          }
          table.data-table th,
          table.data-table td {
            border: 1px solid #000000;
            padding: 6px 8px;
            vertical-align: top;
          }
          table.data-table th {
            background-color: #F3F4F6;
            font-weight: bold;
            text-align: center;
          }
          tr {
            page-break-inside: avoid;
          }
        </style>
      </head>
      <body>
        ${fullHTML}
      </body>
      </html>
    `);
    doc.close();

    await waitForImages(doc, 800);

    const prevTitle = document.title;
    document.title = docTitle;
    const restoreTitle = () => {
      document.title = prevTitle;
    };

    frameWin.addEventListener("afterprint", restoreTitle, { once: true });
    setTimeout(() => {
      frameWin.focus();
      frameWin.print();
      setTimeout(restoreTitle, 3000);
    }, 150);
  }

  // ==========================================================================
  // UNDUH DOKUMEN KOMPATIBEL MICROSOFT WORD (.doc)
  // ==========================================================================
  function normalizeWordBodyHTML(rawHTML) {
    const cleanBody = sanitizeDocumentHTML(rawHTML);
    cleanBody.querySelectorAll("table.data-table").forEach((tbl) => {
      tbl.setAttribute("border", "1");
      tbl.setAttribute("cellspacing", "0");
      tbl.setAttribute("cellpadding", "6");
      appendStyle(tbl, "width:100%; border-collapse:collapse; margin:10px 0; font-size:10.5pt;");

      tbl.querySelectorAll("th").forEach((th) => {
        appendStyle(th, "border:1px solid #000000; padding:6px 8px; background-color:#F3F4F6; font-weight:bold; text-align:center; vertical-align:top;");
      });
      tbl.querySelectorAll("td").forEach((td) => {
        appendStyle(td, "border:1px solid #000000; padding:6px 8px; vertical-align:top;");
      });
    });
    return cleanBody.innerHTML;
  }

  async function downloadDOCX(title, bodyHTML, ttdType = "sekretaris", fileName = "Dokumen-SIGMA-R2.doc", options = {}) {
    const logos = await getBase64Logos();
    const kopHTML = buildKopHTML(logos);
    const ttdHTML = buildTtdHTML(ttdType, options.tanggalTtd || "");
    const normalizedBody = normalizeWordBodyHTML(bodyHTML);

    const wordHTML = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${SigmaUtils.escapeHTML(title || "Dokumen SIGMA R-2")}</title>
        <style>
          @page Section1 {
            size: 595.3pt 841.9pt;
            margin: 42.5pt 42.5pt 42.5pt 42.5pt;
            mso-header-margin: 35.4pt;
            mso-footer-margin: 35.4pt;
          }
          div.Section1 { page: Section1; }
          body {
            font-family: "Times New Roman", Times, serif;
            font-size: 11.5pt;
            color: #000000;
            line-height: 1.45;
          }
          table { border-collapse: collapse; }
        </style>
      </head>
      <body>
        <div class="Section1">
          ${kopHTML}
          ${title ? `<p style="text-align:center; font-weight:bold; font-size:12.5pt; text-transform:uppercase; text-decoration:underline; margin:12pt 0;">${SigmaUtils.escapeHTML(title)}</p>` : ""}
          ${normalizedBody}
          ${ttdHTML}
        </div>
      </body>
      </html>
    `;

    // Gunakan ekstensi .doc agar Word tidak menampilkan peringatan format/ekstensi tidak cocok
    const cleanName = String(fileName || "Dokumen-SIGMA-R2.doc")
      .replace(/\.docx$/i, ".doc")
      .replace(/(?<!\.doc)$/i, (m) => (m === "" ? "" : ".doc"));
    const finalName = /\.doc$/i.test(cleanName) ? cleanName : `${cleanName}.doc`;

    const blob = new Blob(["\ufeff", wordHTML], {
      type: "application/msword;charset=utf-8"
    });
    triggerBlobDownload(blob, finalName);
  }

  // ==========================================================================
  // UNDUH EXCEL (.xlsx) VIA SHEETJS + FALLBACK CSV AMAN
  // ==========================================================================
  function ensureSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!navigator.onLine) return Promise.resolve(null);
    if (sheetJsLoadPromise) return sheetJsLoadPromise;

    sheetJsLoadPromise = new Promise((resolve) => {
      const existing = document.getElementById("sigma-sheetjs-cdn");
      if (existing) {
        if (window.XLSX) {
          resolve(window.XLSX);
          return;
        }
        existing.remove();
      }
      const script = document.createElement("script");
      script.id = "sigma-sheetjs-cdn";
      script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      script.onload = () => resolve(window.XLSX || null);
      script.onerror = () => {
        sheetJsLoadPromise = null;
        resolve(null);
      };
      document.head.appendChild(script);
    });

    return sheetJsLoadPromise;
  }

  function convertObjectArrayToTable(objArray) {
    if (!objArray.length) {
      return { headers: ["Data"], rows: [] };
    }
    const sample = objArray[0] || {};
    // Deteksi khusus DataGuru agar urutan & label kolom rapi
    if ("nama" in sample && ("sekolah" in sample || "jabatan" in sample || "nip" in sample)) {
      return {
        headers: ["No", "ID", "Nama Lengkap", "JK", "NIP", "Asal Sekolah", "Jabatan"],
        rows: objArray.map((g, idx) => [
          idx + 1,
          String(g.id || ""),
          String(g.nama || ""),
          String(g.jk || ""),
          String(g.nip || ""),
          String(g.sekolah || ""),
          String(g.jabatan || "Anggota")
        ])
      };
    }

    const headers = Object.keys(sample);
    const rows = objArray.map((item) => headers.map((k) => (item[k] !== undefined && item[k] !== null ? item[k] : "")));
    return { headers, rows };
  }

  function csvSafeCell(cell) {
    if (cell === null || cell === undefined) return '""';
    if (typeof cell === "number" && Number.isFinite(cell)) return String(cell);
    let str = String(cell);
    if (/^\d{9,}$/.test(str)) {
      return `="${str}"`;
    }
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  }

  /**
   * Mendukung dua pola pemanggilan:
   *  1) downloadXLSX(sheetName, headers, rows, fileName, headerMeta)
   *  2) downloadXLSX(title, arrayOfObjects, fileName)  [dari sekretaris-dokumen.js]
   */
  async function downloadXLSX(
    sheetName = "Data",
    headers = [],
    rows = [],
    fileName = "Rekap-SIGMA-R2.xlsx",
    headerMeta = {}
  ) {
    let effSheetName = sheetName;
    let effHeaders = Array.isArray(headers) ? headers : [];
    let effRows = Array.isArray(rows) ? rows : [];
    let effFileName = fileName;
    let effMeta = headerMeta || {};

    const isObjectArrayMode =
      Array.isArray(headers) &&
      (typeof rows === "string" || rows === undefined) &&
      (headers.length === 0 || (typeof headers[0] === "object" && headers[0] !== null && !Array.isArray(headers[0])));

    if (isObjectArrayMode) {
      const converted = convertObjectArrayToTable(headers);
      effHeaders = converted.headers;
      effRows = converted.rows;
      effFileName = typeof rows === "string" && rows.trim() ? rows : "Rekap-SIGMA-R2.xlsx";
      effMeta = { title: String(sheetName || "REKAP DATA MGMP") };
      effSheetName = "Data";
    }

    const s = getDynamicSettings();
    const titleLine = effMeta.title || s.nama_organisasi || "MGMP MATEMATIKA SMP RAYON 2 KABUPATEN PANDEGLANG";
    const subLine = effMeta.subtitle || s.alamat_sekretariat || DEFAULT_KOP.alamat;
    const periodLine = effMeta.period || `Dicetak: ${SigmaUtils.formatWaktuWIB(new Date(), false)}`;

    const aoa = [
      [titleLine],
      [subLine],
      [periodLine],
      [],
      effHeaders,
      ...effRows
    ];

    const XLSXLib = await ensureSheetJS();

    if (XLSXLib) {
      const wb = XLSXLib.utils.book_new();
      const ws = XLSXLib.utils.aoa_to_sheet(aoa);

      // Paksa string angka panjang (mis. NIP) agar tidak menjadi notasi ilmiah di Excel
      const headerRowIdx = 4;
      effRows.forEach((rowArr, rOffset) => {
        rowArr.forEach((val, cIdx) => {
          if (typeof val === "string" && /^\d{9,}$/.test(val.trim())) {
            const addr = XLSXLib.utils.encode_cell({ r: headerRowIdx + 1 + rOffset, c: cIdx });
            ws[addr] = { t: "s", v: val.trim(), z: "@" };
          }
        });
      });

      const colWidths = effHeaders.map((h, colIdx) => {
        let maxLen = String(h || "").length + 4;
        effRows.forEach((r) => {
          const val = r[colIdx] !== undefined && r[colIdx] !== null ? r[colIdx] : "";
          const cellLen = String(val).length + 3;
          if (cellLen > maxLen) maxLen = cellLen;
        });
        return { wch: Math.min(Math.max(maxLen, 12), 45) };
      });
      ws["!cols"] = colWidths;

      const safeSheet = String(effSheetName || "Data").substring(0, 31).replace(/[\\/?*[\]:]/g, "_");
      XLSXLib.utils.book_append_sheet(wb, ws, safeSheet);

      const cleanXlsxName = /\.xlsx$/i.test(effFileName)
        ? effFileName
        : `${String(effFileName).replace(/\.[^.]+$/, "")}.xlsx`;
      XLSXLib.writeFile(wb, cleanXlsxName);
      return;
    }

    // Fallback CSV UTF-8 BOM saat offline
    const csvLines = aoa.map((row) => row.map((cell) => csvSafeCell(cell)).join(","));
    const csvBlob = new Blob(["\ufeff" + csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8;"
    });
    const cleanCsvName = String(effFileName).replace(/\.(xlsx|xls|csv)$/i, "") + ".csv";
    triggerBlobDownload(csvBlob, cleanCsvName);
    SigmaUtils.showToast("Mode offline: berkas diunduh dalam format CSV.", "info");
  }

  // ==========================================================================
  // GENERATOR STRUK PEMBAYARAN / REKAP PNG 2X DPI CANVAS
  // ==========================================================================
  async function generateStrukPNG(config = {}) {
    const {
      judul = "BUKTI PEMBAYARAN KAS MGMP",
      subjudul = "MGMP Matematika SMP Rayon 2 Kab. Pandeglang",
      nomorStruk = SigmaUtils.uid("STR"),
      tanggal = SigmaUtils.formatWaktuWIB(new Date(), false),
      items = [],
      totalLabel = "TOTAL PEMBAYARAN",
      totalValue = "",
      kodeUnik = "",
      catatan = "Simpan bukti ini sebagai tanda terima sah.",
      stempel = "LUNAS / TERVERIFIKASI",
      fileName = "Struk-SIGMA-R2.png",
      showModal = true
    } = config;

    const logos = await getBase64Logos();
    const logoImg = await new Promise((resolve) => {
      if (!logos.sigma) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = logos.sigma;
    });

    const scale = 2; // 2x DPI tajam
    const width = 420;
    const padding = 24;
    const innerWidth = width - padding * 2;

    // Ukur semua teks dinamis sebelum menentukan tinggi kanvas
    const measureCanvas = document.createElement("canvas");
    const mCtx = measureCanvas.getContext("2d");

    mCtx.font = "11px Arial, sans-serif";
    const wrappedSubjudul = wrapCanvasText(mCtx, subjudul, innerWidth);

    mCtx.font = "bold 13px Arial, sans-serif";
    const wrappedJudul = wrapCanvasText(mCtx, String(judul).toUpperCase(), innerWidth);

    const preparedItems = (items || []).map((it) => {
      const label = String(it.label || "");
      const val = String(it.value || "-");
      mCtx.font = "12px Arial, sans-serif";
      const wrappedLabel = wrapCanvasText(mCtx, label, innerWidth * 0.42);
      mCtx.font = "bold 12px Arial, sans-serif";
      const wrappedVal = wrapCanvasText(mCtx, val, innerWidth * 0.54);
      const maxLines = Math.max(wrappedLabel.length, wrappedVal.length);
      return { wrappedLabel, wrappedVal, rowH: Math.max(24, maxLines * 17 + 8) };
    });

    mCtx.font = "10.5px Arial, sans-serif";
    const wrappedCatatan = wrapCanvasText(mCtx, catatan, innerWidth);

    const itemsHeight = preparedItems.reduce((sum, r) => sum + r.rowH, 0);
    const headerHeight =
      26 + // top margin
      54 + // logo
      16 + // SIGMA R-2
      wrappedSubjudul.length * 14 + 6 +
      wrappedJudul.length * 17 + 4 +
      16 + // No & Tanggal
      18;  // garis putus-putus + gap bawah
    const totalBoxHeight = totalValue ? 50 : 0;
    const kodeBoxHeight = kodeUnik ? 88 : 0;
    const stempelHeight = stempel ? 44 : 0;
    const footerHeight = 20 + wrappedCatatan.length * 14 + 26;
    const height = headerHeight + itemsHeight + totalBoxHeight + kodeBoxHeight + stempelHeight + footerHeight;

    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);

    // 1. Latar Belakang Putih Kekuningan (#FFFDF5) & Bingkai
    ctx.fillStyle = "#FFFDF5";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#1B365D";
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    ctx.strokeStyle = "#D4A017";
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 14, width - 28, height - 28);

    // 2. Header Logo & Judul
    let curY = 26;
    if (logoImg) {
      ctx.drawImage(logoImg, width / 2 - 22, curY, 44, 44);
    }
    curY += 54;

    ctx.textAlign = "center";
    ctx.fillStyle = "#1B365D";
    ctx.font = "bold 14px Arial, sans-serif";
    ctx.fillText("SIGMA R-2", width / 2, curY);
    curY += 16;

    ctx.fillStyle = "#6B7280";
    ctx.font = "11px Arial, sans-serif";
    wrappedSubjudul.forEach((line) => {
      ctx.fillText(line, width / 2, curY);
      curY += 14;
    });
    curY += 6;

    ctx.fillStyle = "#1F2937";
    ctx.font = "bold 13px Arial, sans-serif";
    wrappedJudul.forEach((line) => {
      ctx.fillText(line, width / 2, curY);
      curY += 17;
    });
    curY += 4;

    ctx.fillStyle = "#6B7280";
    ctx.font = "10.5px Arial, sans-serif";
    ctx.fillText(`No: ${nomorStruk}  |  ${tanggal}`, width / 2, curY);
    curY += 14;

    drawDashedLine(ctx, padding, curY, width - padding, curY);
    curY += 18;

    // 3. Daftar Detail Item
    preparedItems.forEach((row) => {
      ctx.textAlign = "left";
      ctx.fillStyle = "#6B7280";
      ctx.font = "12px Arial, sans-serif";
      row.wrappedLabel.forEach((line, idx) => {
        ctx.fillText(line, padding, curY + idx * 17);
      });

      ctx.textAlign = "right";
      ctx.fillStyle = "#1F2937";
      ctx.font = "bold 12px Arial, sans-serif";
      row.wrappedVal.forEach((line, idx) => {
        ctx.fillText(line, width - padding, curY + idx * 17);
      });

      curY += row.rowH;
    });

    curY += 4;
    drawDashedLine(ctx, padding, curY, width - padding, curY);
    curY += 16;

    // 4. Total Pembayaran
    if (totalValue) {
      ctx.fillStyle = "#FEF9E7";
      ctx.fillRect(padding, curY - 6, innerWidth, 38);
      ctx.strokeStyle = "#EDE6D1";
      ctx.lineWidth = 1;
      ctx.strokeRect(padding, curY - 6, innerWidth, 38);

      ctx.textAlign = "left";
      ctx.fillStyle = "#1B365D";
      ctx.font = "bold 12px Arial, sans-serif";
      ctx.fillText(totalLabel, padding + 10, curY + 17);

      ctx.textAlign = "right";
      ctx.fillStyle = "#1E7E34";
      ctx.font = "bold 15px Arial, sans-serif";
      ctx.fillText(totalValue, width - padding - 10, curY + 18);

      curY += 50;
    }

    // 5. Kotak Kode Unik 4 Digit (Jika Struk Kas)
    if (kodeUnik) {
      ctx.fillStyle = "#1B365D";
      ctx.fillRect(padding, curY, innerWidth, 72);

      ctx.textAlign = "center";
      ctx.fillStyle = "#FBF3D5";
      ctx.font = "bold 10.5px Arial, sans-serif";
      ctx.fillText("KODE AKSES PORTAL GURU (4 DIGIT)", width / 2, curY + 20);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 28px monospace";
      ctx.fillText(String(kodeUnik).split("").join(" "), width / 2, curY + 52);

      curY += 88;
    }

    // 6. Stempel Lunas / Terverifikasi
    if (stempel) {
      ctx.save();
      ctx.translate(width / 2, curY + 16);
      ctx.rotate((-5 * Math.PI) / 180);
      ctx.strokeStyle = "rgba(30, 126, 52, 0.72)";
      ctx.lineWidth = 2;
      ctx.strokeRect(-105, -14, 210, 28);
      ctx.fillStyle = "rgba(30, 126, 52, 0.85)";
      ctx.font = "bold 12px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(stempel).toUpperCase(), 0, 4);
      ctx.restore();
      curY += 44;
    }

    // 7. Catatan Bawah (ter-wrap aman)
    ctx.textAlign = "center";
    ctx.fillStyle = "#6B7280";
    ctx.font = "10.5px Arial, sans-serif";
    wrappedCatatan.forEach((line, idx) => {
      ctx.fillText(line, width / 2, curY + 8 + idx * 14);
    });

    const pngDataUrl = canvas.toDataURL("image/png");
    const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

    if (showModal) {
      openStrukModal({
        pngDataUrl,
        pngBlob,
        fileName,
        shareText: `${judul}\n${subjudul}\nNo: ${nomorStruk}\nTanggal: ${tanggal}${totalValue ? `\nTotal: ${totalValue}` : ""}${kodeUnik ? `\nKode Portal: ${kodeUnik}` : ""}`
      });
    }

    return { pngDataUrl, pngBlob, fileName };
  }

  function openStrukModal({ pngDataUrl, pngBlob, fileName, shareText }) {
    const existing = document.getElementById("sigma-struk-modal");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "sigma-struk-modal";
    backdrop.className = "modal-backdrop open";
    backdrop.innerHTML = `
      <div class="bottom-sheet" role="dialog" aria-modal="true" aria-label="Pratinjau Struk">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <div class="sheet-title">Pratinjau Bukti / Struk</div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-struk">Tutup</button>
        </div>
        <div class="sheet-body" style="text-align:center;">
          <img src="${pngDataUrl}" alt="Struk SIGMA R-2" style="max-width:340px; width:100%; margin:0 auto; border-radius:10px; border:1px solid var(--border);" />
        </div>
        <div class="sheet-footer" style="justify-content:space-between;">
          <button type="button" class="btn btn-outline" id="btn-download-struk" style="flex:1;">
            Unduh PNG
          </button>
          <button type="button" class="btn btn-primary" id="btn-share-wa-struk" style="flex:1;">
            Bagikan ke WhatsApp
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    const onEsc = (e) => {
      if (e.key === "Escape") closeModal();
    };

    const closeModal = () => {
      document.removeEventListener("keydown", onEsc);
      backdrop.classList.remove("open");
      setTimeout(() => backdrop.remove(), 220);
    };

    document.addEventListener("keydown", onEsc);
    backdrop.querySelector("#btn-close-struk").addEventListener("click", closeModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });

    backdrop.querySelector("#btn-download-struk").addEventListener("click", () => {
      if (!pngBlob) {
        SigmaUtils.showToast("Gagal membuat berkas PNG.", "error");
        return;
      }
      triggerBlobDownload(pngBlob, fileName);
      SigmaUtils.showToast("Struk PNG berhasil diunduh.", "success");
    });

    backdrop.querySelector("#btn-share-wa-struk").addEventListener("click", async () => {
      if (pngBlob) {
        try {
          const file = new File([pngBlob], fileName, { type: "image/png" });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: "Bukti SIGMA R-2",
              text: shareText
            });
            return;
          }
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
        triggerBlobDownload(pngBlob, fileName);
        SigmaUtils.showToast("Struk PNG diunduh. Melanjutkan ke WhatsApp...", "info");
      }

      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
    });
  }

  // Helper internal Canvas & Download
  function drawDashedLine(ctx, x1, y1, x2, y2) {
    ctx.save();
    ctx.strokeStyle = "#D6CEB8";
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    if (!words.length) return [""];

    const lines = [];
    let currentLine = "";

    const pushLongWord = (word) => {
      let chunk = "";
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width <= maxWidth || !chunk) {
          chunk += ch;
        } else {
          lines.push(chunk);
          chunk = ch;
        }
      }
      currentLine = chunk;
    };

    words.forEach((word) => {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) lines.push(currentLine);
        if (ctx.measureText(word).width <= maxWidth) {
          currentLine = word;
        } else {
          pushLongWord(word);
        }
      }
    });

    if (currentLine) lines.push(currentLine);
    return lines.length ? lines : [""];
  }

  function triggerBlobDownload(blob, fileName) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  }

  return {
    OFFICIAL_SIGNERS,
    imageToDataURL,
    getBase64Logos,
    buildKopHTML,
    buildTtdHTML,
    printA4PDF,
    downloadDOCX,
    downloadXLSX,
    generateStrukPNG
  };
})();

window.DocEngine = DocEngine;
