/**
 * ============================================================================
 * SIGMA R-2 : Sistem Integrasi Guru Matematika Rayon 2
 * Document & Receipt Engine (Kop Resmi, TTD Pejabat, PDF A4, DOC, XLSX, PNG)
 * Versi Hardened (Batch 2A Code Review)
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

  const IMAGE_LOAD_TIMEOUT_MS = 8000;
  const SHEETJS_LOAD_TIMEOUT_MS = 10000;
  const PRINT_IMG_WAIT_MS = 3000;
  const BLOB_REVOKE_DELAY_MS = 3000;

  let cachedLogos = null;
  let logoLoadPromise = null;
  let sheetJsPromise = null;

  function escapeText(value) {
    return SigmaUtils.escapeHTML(value === null || value === undefined ? "" : value);
  }

  function safeImgSrc(rawUrl, fallback) {
    if (typeof SigmaUtils.sanitizeImageSrc === "function") {
      return SigmaUtils.sanitizeImageSrc(rawUrl) || fallback;
    }
    const str = String(rawUrl || "").trim();
    if (/^data:image\/(?:png|jpe?g|webp|svg\+xml)/i.test(str) || /^https?:\/\//i.test(str) || str.startsWith("./")) {
      return str;
    }
    return fallback;
  }

  function sanitizeFileName(rawName, fallback = "Dokumen-SIGMA-R2") {
    const cleaned = String(rawName || fallback)
      .replace(/[\\/\x00-\x1F\x7F:*?"<>|]+/g, "_")
      .replace(/\.{2,}/g, ".")
      .replace(/^\.+/, "")
      .trim();
    return (cleaned || fallback).substring(0, 140);
  }

  /**
   * Netralisasi formula injection untuk ekspor XLSX & CSV sambil menjaga tipe number asli.
   */
  function sanitizeSpreadsheetCell(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : "";
    }
    if (typeof value === "boolean") {
      return value ? "Ya" : "Tidak";
    }
    const str = String(value);
    const trimmed = str.trim();
    if (trimmed === "-" || trimmed === "–" || trimmed === "—") {
      return str;
    }
    if (/^[\u0000-\u0020]*[=+\-@]/.test(str)) {
      return `'${str}`;
    }
    return str;
  }

  /**
   * Konversi penanda tabel aman ke inline style lalu sanitasi ketat dengan allowlist XSS.
   */
  function prepareSafeBodyHTML(rawBodyHTML, forWordDoc = false) {
    const raw = String(rawBodyHTML || "");
    if (!raw.trim()) return "";

    if (typeof DOMParser === "undefined") {
      return escapeText(raw).replace(/\n/g, "<br>");
    }

    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(raw, "text/html");

    // Ubah class/atribut tabel aman menjadi inline style sebelum core sanitizer menghapus class/border
    parsedDoc.body.querySelectorAll("table").forEach((tbl) => {
      const cls = String(tbl.getAttribute("class") || "").toLowerCase();
      const borderAttr = String(tbl.getAttribute("border") || "").trim();
      const styleAttr = String(tbl.getAttribute("style") || "").toLowerCase();
      const explicitlyNoBorder =
        cls.includes("no-border") ||
        tbl.hasAttribute("data-no-border") ||
        borderAttr === "0" ||
        /border\s*:\s*(?:0|none)/.test(styleAttr);

      const isDataTable =
        cls.includes("data-table") ||
        (borderAttr !== "" && borderAttr !== "0" && !explicitlyNoBorder);

      tbl.style.width = tbl.style.width || "100%";
      tbl.style.borderCollapse = "collapse";

      if (isDataTable && !explicitlyNoBorder) {
        tbl.style.margin = tbl.style.margin || "10px 0";
        tbl.style.fontSize = tbl.style.fontSize || "10.5pt";
        tbl.querySelectorAll("th, td").forEach((cell) => {
          cell.style.border = cell.style.border || "1px solid #000000";
          cell.style.padding = cell.style.padding || "6px 8px";
          cell.style.verticalAlign = cell.style.verticalAlign || "top";
          if (cell.tagName.toLowerCase() === "th") {
            cell.style.backgroundColor = cell.style.backgroundColor || "#F3F4F6";
            cell.style.fontWeight = cell.style.fontWeight || "bold";
            cell.style.textAlign = cell.style.textAlign || "center";
          }
        });
      }
    });

    const preprocessed = parsedDoc.body.innerHTML;
    const sanitized = typeof SigmaUtils.sanitizeHTML === "function"
      ? SigmaUtils.sanitizeHTML(preprocessed)
      : escapeText(raw).replace(/\n/g, "<br>");

    if (!forWordDoc) {
      return sanitized;
    }

    // Re-apply atribut border="1" HTML murni khusus untuk tabel bergaris agar Microsoft Word merender grid stabil
    const cleanDoc = parser.parseFromString(sanitized, "text/html");
    cleanDoc.body.querySelectorAll("table").forEach((tbl) => {
      const hasBorderedCell = Array.from(tbl.querySelectorAll("th, td")).some((cell) => {
        const st = String(cell.getAttribute("style") || "").toLowerCase();
        return /border\s*:\s*1px/.test(st);
      });
      if (hasBorderedCell) {
        tbl.setAttribute("border", "1");
        tbl.setAttribute("cellspacing", "0");
        tbl.setAttribute("cellpadding", "6");
      } else {
        tbl.setAttribute("border", "0");
        tbl.setAttribute("cellspacing", "0");
        tbl.setAttribute("cellpadding", "2");
      }
    });

    return cleanDoc.body.innerHTML;
  }

  /**
   * Konversi URL gambar lokal/eksternal ke DataURL Base64 dengan timeout & fallback SVG.
   */
  function imageToDataURL(url, fallbackSvg) {
    return new Promise((resolve) => {
      const fallback = fallbackSvg || ASSETS.FALLBACK.LOGO_SIGMA;
      if (!url) {
        resolve({ dataUrl: fallback, isFallback: true });
        return;
      }

      const img = new Image();
      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        img.onload = null;
        img.onerror = null;
        resolve(result);
      };

      const timerId = setTimeout(() => {
        done({ dataUrl: fallback, isFallback: true });
      }, IMAGE_LOAD_TIMEOUT_MS);

      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = "anonymous";
        img.referrerPolicy = "no-referrer";
      }

      img.onload = () => {
        const canvas = document.createElement("canvas");
        try {
          const w = img.naturalWidth || img.width || 120;
          const h = img.naturalHeight || img.height || 120;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
          ctx.drawImage(img, 0, 0, w, h);
          done({ dataUrl: canvas.toDataURL("image/png"), isFallback: false });
        } catch (_) {
          done({ dataUrl: fallback, isFallback: true });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      };

      img.onerror = () => {
        done({ dataUrl: fallback, isFallback: true });
      };

      img.src = url;
    }).then((res) => res.dataUrl);
  }

  function loadLogoEntry(url, fallbackSvg) {
    return new Promise((resolve) => {
      const fallback = fallbackSvg || ASSETS.FALLBACK.LOGO_SIGMA;
      if (!url) {
        resolve({ dataUrl: fallback, isFallback: true });
        return;
      }
      const img = new Image();
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        img.onload = null;
        img.onerror = null;
        resolve(val);
      };
      const timerId = setTimeout(() => finish({ dataUrl: fallback, isFallback: true }), IMAGE_LOAD_TIMEOUT_MS);

      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = "anonymous";
        img.referrerPolicy = "no-referrer";
      }

      img.onload = () => {
        const canvas = document.createElement("canvas");
        try {
          const w = img.naturalWidth || img.width || 120;
          const h = img.naturalHeight || img.height || 120;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
          ctx.drawImage(img, 0, 0, w, h);
          finish({ dataUrl: canvas.toDataURL("image/png"), isFallback: false });
        } catch (_) {
          finish({ dataUrl: fallback, isFallback: true });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
      img.onerror = () => finish({ dataUrl: fallback, isFallback: true });
      img.src = url;
    });
  }

  function getBase64Logos() {
    if (cachedLogos) return Promise.resolve(cachedLogos);
    if (logoLoadPromise) return logoLoadPromise;

    logoLoadPromise = Promise.all([
      loadLogoEntry(ASSETS.LOGO_PEMKAB, ASSETS.FALLBACK.LOGO_PEMKAB),
      loadLogoEntry(ASSETS.LOGO_SIGMA, ASSETS.FALLBACK.LOGO_SIGMA)
    ])
      .then(([pemkabRes, sigmaRes]) => {
        const pair = { pemkab: pemkabRes.dataUrl, sigma: sigmaRes.dataUrl };
        // Hanya cache permanen bila kedua logo asli berhasil dimuat (agar fallback tidak membeku saat online kembali)
        if (!pemkabRes.isFallback && !sigmaRes.isFallback) {
          cachedLogos = pair;
        }
        return pair;
      })
      .finally(() => {
        logoLoadPromise = null;
      });

    return logoLoadPromise;
  }

  /**
   * Menghasilkan blok HTML Kop Resmi MGMP Matematika SMP Rayon 2 Kab. Pandeglang
   */
  function buildKopHTML(logos = null) {
    const logoKiri = safeImgSrc(logos && logos.pemkab, ASSETS.LOGO_PEMKAB);
    const logoKanan = safeImgSrc(logos && logos.sigma, ASSETS.LOGO_SIGMA);

    return `
      <table data-no-border="1" style="width:100%; border-collapse:collapse; border-bottom:3px double #000000; padding-bottom:8px; margin-bottom:16px; font-family:'Times New Roman', Times, serif; color:#000000;">
        <tr>
          <td style="width:76px; text-align:left; vertical-align:middle; padding:4px 6px 8px 0;">
            <img src="${escapeText(logoKiri)}" alt="Logo Pemkab Pandeglang" style="width:66px; height:66px; object-fit:contain; display:block;" />
          </td>
          <td style="text-align:center; vertical-align:middle; padding:4px 6px 8px 6px; line-height:1.25;">
            <div style="font-size:11.5pt; font-weight:normal; letter-spacing:0.3px;">MUSYAWARAH GURU MATA PELAJARAN (MGMP)</div>
            <div style="font-size:14pt; font-weight:bold; letter-spacing:0.4px; margin-top:2px;">MATEMATIKA SEKOLAH MENENGAH PERTAMA</div>
            <div style="font-size:14pt; font-weight:bold; letter-spacing:0.4px; margin-top:1px;">RAYON 2 KABUPATEN PANDEGLANG</div>
            <div style="font-size:9pt; font-weight:normal; margin-top:4px;">Jln.Cibiuk KM.01 Desa Medong, Kec.Mekarjaya – Kab. Pandeglang ( 42252 )</div>
          </td>
          <td style="width:76px; text-align:right; vertical-align:middle; padding:4px 0 8px 6px;">
            <img src="${escapeText(logoKanan)}" alt="Logo SIGMA R-2" style="width:66px; height:66px; object-fit:contain; display:block; margin-left:auto;" />
          </td>
        </tr>
      </table>
    `;
  }

  /**
   * Menghasilkan blok HTML Tanda Tangan Resmi 2 Kolom (Ketua + Sekretaris / Bendahara)
   */
  function buildTtdHTML(pihakKanan = "sekretaris", tanggalCustom = "") {
    const key = String(pihakKanan || "").trim().toLowerCase();
    if (!key || key === "none") return "";

    let tanggalTeks = String(tanggalCustom || "").trim();
    if (!tanggalTeks) {
      const fullWib = SigmaUtils.formatWaktuWIB(new Date(), false);
      tanggalTeks = fullWib && fullWib !== "-" ? fullWib.split(",")[0] : "";
    }

    const signerKetua = OFFICIAL_SIGNERS.ketua;

    if (key === "ketua") {
      return `
        <table data-no-border="1" style="width:100%; border-collapse:collapse; margin-top:28px; page-break-inside:avoid; break-inside:avoid; font-family:'Times New Roman', Times, serif; font-size:11.5pt; color:#000000;">
          <tr>
            <td style="width:52%;"></td>
            <td style="width:48%; vertical-align:top; text-align:center; padding:4px 12px;">
              <div>${tanggalTeks ? `Pandeglang, ${escapeText(tanggalTeks)}` : "Pandeglang,"}</div>
              <div>${escapeText(signerKetua.jabatan)}</div>
              <div style="height:64px;"></div>
              <div style="font-weight:bold; text-decoration:underline;">${escapeText(signerKetua.nama)}</div>
              <div>${escapeText(signerKetua.nip)}</div>
            </td>
          </tr>
        </table>
      `;
    }

    const signerKanan = key === "bendahara" ? OFFICIAL_SIGNERS.bendahara : OFFICIAL_SIGNERS.sekretaris;

    return `
      <table data-no-border="1" style="width:100%; border-collapse:collapse; margin-top:28px; page-break-inside:avoid; break-inside:avoid; font-family:'Times New Roman', Times, serif; font-size:11.5pt; color:#000000;">
        <tr>
          <td style="width:50%; vertical-align:top; text-align:center; padding:4px 12px;">
            <div>Mengetahui,</div>
            <div>${escapeText(signerKetua.jabatan)}</div>
            <div style="height:64px;"></div>
            <div style="font-weight:bold; text-decoration:underline;">${escapeText(signerKetua.nama)}</div>
            <div>${escapeText(signerKetua.nip)}</div>
          </td>
          <td style="width:50%; vertical-align:top; text-align:center; padding:4px 12px;">
            <div>${tanggalTeks ? `Pandeglang, ${escapeText(tanggalTeks)}` : "Pandeglang,"}</div>
            <div>${escapeText(signerKanan.jabatan)}</div>
            <div style="height:64px;"></div>
            <div style="font-weight:bold; text-decoration:underline;">${escapeText(signerKanan.nama)}</div>
            <div>${escapeText(signerKanan.nip)}</div>
          </td>
        </tr>
      </table>
    `;
  }

  function waitForImages(doc, maxWaitMs = PRINT_IMG_WAIT_MS) {
    if (!doc) return Promise.resolve();
    const imgs = Array.from(doc.images || []).filter((img) => !img.complete);
    if (!imgs.length) return Promise.resolve();

    return new Promise((resolve) => {
      let remaining = imgs.length;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timerId);
        resolve();
      };
      const timerId = setTimeout(finish, maxWaitMs);

      imgs.forEach((img) => {
        const onSettled = () => {
          remaining -= 1;
          if (remaining <= 0) finish();
        };
        img.addEventListener("load", onSettled, { once: true });
        img.addEventListener("error", onSettled, { once: true });
      });
    });
  }

  /**
   * Cetak / Simpan sebagai PDF A4 Portrait dengan Kop & TTD Resmi
   */
  async function printA4PDF(title, bodyHTML, ttdType = "sekretaris", fileName = "") {
    const logos = await getBase64Logos();
    const kopHTML = buildKopHTML(logos);
    const ttdHTML = buildTtdHTML(ttdType);
    const safeBodyHTML = prepareSafeBodyHTML(bodyHTML, false);
    const safeFileName = sanitizeFileName(fileName || title || "Dokumen-SIGMA-R2", "Dokumen-SIGMA-R2");
    const docTitle = fileName ? safeFileName : String(title || "Dokumen-SIGMA-R2");

    const fullHTML = `
      <div class="print-document-wrapper" style="font-family:'Times New Roman', Times, serif; color:#000000; font-size:11.5pt; line-height:1.45;">
        ${kopHTML}
        ${title ? `<div style="text-align:center; font-weight:bold; font-size:12.5pt; text-transform:uppercase; margin:10px 0 14px; text-decoration:underline;">${escapeText(title)}</div>` : ""}
        <div class="print-body-content">${safeBodyHTML}</div>
        ${ttdHTML}
      </div>
    `;

    // Jalur html2pdf (jika pustaka tersedia dan fileName berakhir .pdf)
    if (typeof window.html2pdf === "function" && fileName && /\.pdf$/i.test(fileName)) {
      const pdfFileName = /\.pdf$/i.test(safeFileName) ? safeFileName : `${safeFileName}.pdf`;
      const tempHost = document.createElement("div");
      tempHost.setAttribute("aria-hidden", "true");
      tempHost.style.cssText = "position:fixed; left:-10000px; top:0; width:180mm; padding:10mm; background:#FFFFFF; z-index:-1;";
      tempHost.innerHTML = fullHTML;
      document.body.appendChild(tempHost);

      try {
        await waitForImages(document, PRINT_IMG_WAIT_MS);
        await window
          .html2pdf()
          .set({
            margin: 15,
            filename: pdfFileName,
            image: { type: "jpeg", quality: 0.96 },
            html2canvas: { scale: 2, useCORS: true, scrollX: 0, scrollY: 0 },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
          })
          .from(tempHost)
          .save();
        return;
      } finally {
        tempHost.remove();
      }
    }

    // Metode cetak iframe terisolasi A4 Portrait (presisi vector, script diblokir CSP)
    const oldFrame = document.getElementById("sigma-print-iframe");
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "sigma-print-iframe";
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed; right:0; bottom:0; width:0; height:0; border:0;";
    document.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    if (!frameWin || !frameWin.document) {
      iframe.remove();
      throw new Error("Tidak dapat menyiapkan jendela cetak di browser ini.");
    }

    const doc = frameWin.document;
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: https: http:; style-src 'unsafe-inline'; script-src 'none';" />
        <title>${escapeText(docTitle)}</title>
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
          .print-body-content p {
            margin: 0 0 0.6em 0;
          }
          .print-body-content ul,
          .print-body-content ol {
            margin: 0.4em 0 0.7em 1.5em;
            padding: 0;
          }
          .print-body-content li {
            margin-bottom: 0.2em;
          }
          .print-body-content img {
            max-width: 100%;
            height: auto;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            page-break-inside: auto;
            break-inside: auto;
          }
          thead {
            display: table-header-group;
          }
          tfoot {
            display: table-footer-group;
          }
          tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          th, td {
            overflow-wrap: break-word;
            word-wrap: break-word;
          }
        </style>
      </head>
      <body>
        ${fullHTML}
      </body>
      </html>
    `);
    doc.close();

    await waitForImages(doc, PRINT_IMG_WAIT_MS);

    const prevTitle = document.title;
    document.title = docTitle;

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      document.title = prevTitle;
      window.removeEventListener("afterprint", cleanup);
      try {
        frameWin.removeEventListener("afterprint", cleanup);
      } catch (_) {}
      setTimeout(() => {
        if (iframe.parentNode) iframe.remove();
      }, 400);
    };

    window.addEventListener("afterprint", cleanup, { once: true });
    try {
      frameWin.addEventListener("afterprint", cleanup, { once: true });
    } catch (_) {}
    setTimeout(cleanup, 60000);

    try {
      frameWin.focus();
      frameWin.print();
    } catch (printErr) {
      cleanup();
      throw new Error("Gagal membuka dialog cetak: " + (printErr && printErr.message ? printErr.message : String(printErr)));
    }
  }

  /**
   * Unduh dokumen kompatibel Microsoft Word (.doc WordHTML) ukuran A4 dengan Kop & TTD Base64
   */
  async function downloadDOCX(title, bodyHTML, ttdType = "sekretaris", fileName = "Dokumen-SIGMA-R2.doc") {
    const logos = await getBase64Logos();
    const kopHTML = buildKopHTML(logos);
    const ttdHTML = buildTtdHTML(ttdType);
    const safeBodyHTML = prepareSafeBodyHTML(bodyHTML, true);

    const wordHTML = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${escapeText(title || "Dokumen SIGMA R-2")}</title>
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
          ${title ? `<p style="text-align:center; font-weight:bold; font-size:12.5pt; text-transform:uppercase; text-decoration:underline; margin:12pt 0;">${escapeText(title)}</p>` : ""}
          ${safeBodyHTML}
          ${ttdHTML}
        </div>
      </body>
      </html>
    `;

    // Paksa ekstensi .doc karena isi berkas adalah WordHTML agar Microsoft Word tidak memunculkan peringatan format rusak
    const baseName = sanitizeFileName(String(fileName || "Dokumen-SIGMA-R2").replace(/\.(doc|docx)$/i, ""), "Dokumen-SIGMA-R2");
    const cleanName = `${baseName}.doc`;
    const blob = new Blob(["\ufeff", wordHTML], {
      type: "application/msword;charset=utf-8"
    });
    triggerBlobDownload(blob, cleanName);
  }

  /**
   * Muat SheetJS dari CDN secara opsional dengan timeout & cleanup script gagal.
   * Catatan: Untuk keamanan penuh tanpa ketergantungan CDN, disarankan host build SheetJS terbaru secara lokal.
   */
  function ensureSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!navigator.onLine) return Promise.resolve(null);
    if (sheetJsPromise) return sheetJsPromise;

    sheetJsPromise = new Promise((resolve) => {
      const oldScript = document.getElementById("sigma-sheetjs-cdn");
      if (oldScript) oldScript.remove();

      const script = document.createElement("script");
      script.id = "sigma-sheetjs-cdn";
      script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      script.crossOrigin = "anonymous";
      script.referrerPolicy = "no-referrer";

      let settled = false;
      const finish = (lib, failed = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        script.onload = null;
        script.onerror = null;
        if (failed && script.parentNode) {
          script.remove();
        }
        sheetJsPromise = null;
        resolve(lib || null);
      };

      const timerId = setTimeout(() => finish(null, true), SHEETJS_LOAD_TIMEOUT_MS);
      script.onload = () => finish(window.XLSX || null, !window.XLSX);
      script.onerror = () => finish(null, true);
      document.head.appendChild(script);
    });

    return sheetJsPromise;
  }

  /**
   * Unduh Excel (.xlsx) via SheetJS dengan fallback otomatis CSV UTF-8 BOM & proteksi Formula Injection
   */
  async function downloadXLSX(
    sheetName = "Data",
    headers = [],
    rows = [],
    fileName = "Rekap-SIGMA-R2.xlsx",
    headerMeta = {}
  ) {
    const safeHeaders = (Array.isArray(headers) ? headers : []).map(sanitizeSpreadsheetCell);
    const safeRows = (Array.isArray(rows) ? rows : []).map((row) =>
      (Array.isArray(row) ? row : []).map(sanitizeSpreadsheetCell)
    );

    const titleLine = sanitizeSpreadsheetCell(headerMeta.title || "MGMP MATEMATIKA SMP RAYON 2 KABUPATEN PANDEGLANG");
    const subLine = sanitizeSpreadsheetCell(headerMeta.subtitle || "Jln.Cibiuk KM.01 Desa Medong, Kec.Mekarjaya – Kab. Pandeglang ( 42252 )");
    const periodLine = sanitizeSpreadsheetCell(headerMeta.period || `Dicetak: ${SigmaUtils.formatWaktuWIB(new Date(), false)}`);

    const aoa = [
      [titleLine],
      [subLine],
      [periodLine],
      [],
      safeHeaders,
      ...safeRows
    ];

    const maxCols = Math.max(
      safeHeaders.length,
      safeRows.reduce((max, r) => Math.max(max, r.length), 0),
      1
    );

    const baseFileName = sanitizeFileName(String(fileName || "Rekap-SIGMA-R2").replace(/\.(xlsx|xls|csv)$/i, ""), "Rekap-SIGMA-R2");
    const XLSXLib = await ensureSheetJS();

    if (XLSXLib) {
      try {
        const wb = XLSXLib.utils.book_new();
        const ws = XLSXLib.utils.aoa_to_sheet(aoa);

        // Gabungkan sel judul kop di atas agar rapi di Excel/LibreOffice
        if (maxCols > 1) {
          ws["!merges"] = [
            { s: { r: 0, c: 0 }, e: { r: 0, c: maxCols - 1 } },
            { s: { r: 1, c: 0 }, e: { r: 1, c: maxCols - 1 } },
            { s: { r: 2, c: 0 }, e: { r: 2, c: maxCols - 1 } }
          ];
        }

        const colWidths = [];
        for (let colIdx = 0; colIdx < maxCols; colIdx++) {
          let maxLen = String(safeHeaders[colIdx] !== undefined ? safeHeaders[colIdx] : "").length + 4;
          safeRows.forEach((r) => {
            const val = r[colIdx];
            const cellLen = String(val !== undefined && val !== null ? val : "").length + 3;
            if (cellLen > maxLen) maxLen = cellLen;
          });
          colWidths.push({ wch: Math.min(Math.max(maxLen, 12), 45) });
        }
        ws["!cols"] = colWidths;

        const safeSheet = String(sheetName || "Data")
          .replace(/[\\/?*[\]:]+/g, "_")
          .trim()
          .substring(0, 31) || "Data";

        XLSXLib.utils.book_append_sheet(wb, ws, safeSheet);
        XLSXLib.writeFile(wb, `${baseFileName}.xlsx`);
        return;
      } catch (xlsxErr) {
        console.warn("[SIGMA R-2] Ekspor XLSX gagal, beralih ke CSV:", xlsxErr.message);
      }
    }

    // Fallback CSV UTF-8 BOM
    const csvLines = aoa.map((row) =>
      row
        .map((cell) => {
          const str = cell === null || cell === undefined ? "" : String(cell);
          return `"${str.replace(/"/g, '""')}"`;
        })
        .join(",")
    );
    const csvBlob = new Blob(["\ufeff" + csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8;"
    });
    triggerBlobDownload(csvBlob, `${baseFileName}.csv`);
    SigmaUtils.showToast("Berkas diunduh dalam format CSV.", "info");
  }

  /**
   * Gambar Struk Pembayaran Kas / Rekap Keuangan 2x DPI Canvas + Modal Preview (Unduh PNG & Share WA)
   */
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
      stempelColor = "rgba(30, 126, 52, 0.85)",
      fileName = "Struk-SIGMA-R2.png",
      showModal = true
    } = config;

    const cleanFileBase = sanitizeFileName(String(fileName || "Struk-SIGMA-R2").replace(/\.png$/i, ""), "Struk-SIGMA-R2");
    const finalFileName = `${cleanFileBase}.png`;

    const logos = await getBase64Logos();
    const logoImg = await new Promise((resolve) => {
      const img = new Image();
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(tId);
        img.onload = null;
        img.onerror = null;
        resolve(val);
      };
      const tId = setTimeout(() => done(null), IMAGE_LOAD_TIMEOUT_MS);
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = logos.sigma;
    });

    const scale = 2; // 2x DPI tajam
    const width = 420;
    const padding = 24;
    const innerWidth = width - padding * 2;
    const labelColW = Math.floor(innerWidth * 0.40);
    const valColW = Math.floor(innerWidth * 0.56);

    const measureCanvas = document.createElement("canvas");
    const mCtx = measureCanvas.getContext("2d");
    if (!mCtx) {
      throw new Error("Canvas 2D tidak didukung di perangkat ini.");
    }

    const judulUpper = String(judul || "").toUpperCase();
    const subjudulStr = String(subjudul || "");
    const metaStr = `No: ${String(nomorStruk || "-")}  |  ${String(tanggal || "-")}`;
    const totalValStr = totalValue !== undefined && totalValue !== null ? String(totalValue) : "";
    const kodeStr = kodeUnik !== undefined && kodeUnik !== null ? String(kodeUnik).trim() : "";
    const stempelStr = stempel ? String(stempel).toUpperCase() : "";
    const catatanStr = catatan ? String(catatan) : "";

    // 1. Ukur seluruh blok teks secara eksak agar tidak ada clipping/tumpang tindih
    mCtx.font = "11px Arial, sans-serif";
    const subjudulLines = wrapCanvasText(mCtx, subjudulStr, innerWidth - 12);

    mCtx.font = "bold 13px Arial, sans-serif";
    const judulLines = wrapCanvasText(mCtx, judulUpper, innerWidth - 12);

    mCtx.font = "10.5px Arial, sans-serif";
    const metaLines = wrapCanvasText(mCtx, metaStr, innerWidth - 12);

    const preparedItems = (Array.isArray(items) ? items : []).map((it) => {
      const label = String((it && it.label) || "");
      const val = String((it && it.value) !== undefined && (it && it.value) !== null ? it.value : "-");

      mCtx.font = "12px Arial, sans-serif";
      const labelLines = wrapCanvasText(mCtx, label, labelColW);

      mCtx.font = "bold 12px Arial, sans-serif";
      const valLines = wrapCanvasText(mCtx, val, valColW);

      const lineCount = Math.max(labelLines.length, valLines.length, 1);
      const rowH = Math.max(24, lineCount * 17 + 7);
      return { labelLines, valLines, rowH };
    });

    mCtx.font = "bold 12px Arial, sans-serif";
    const stempelMaxTextW = innerWidth - 60;
    const stempelFontPx = stempelStr && mCtx.measureText(stempelStr).width > stempelMaxTextW ? 10 : 12;
    mCtx.font = `bold ${stempelFontPx}px Arial, sans-serif`;
    const stempelLines = stempelStr ? wrapCanvasText(mCtx, stempelStr, stempelMaxTextW) : [];
    const stempelBoxW = stempelLines.length
      ? Math.min(innerWidth - 28, Math.max(168, Math.max(...stempelLines.map((l) => mCtx.measureText(l).width)) + 32))
      : 0;
    const stempelBoxH = stempelLines.length ? Math.max(28, stempelLines.length * 16 + 12) : 0;

    mCtx.font = "10.5px Arial, sans-serif";
    const catatanLines = catatanStr ? wrapCanvasText(mCtx, catatanStr, innerWidth - 12) : [];

    // Hitung total tinggi persis sesuai urutan render
    let totalHeight = 28; // Padding atas
    totalHeight += 54; // Logo + jarak
    totalHeight += 18; // "SIGMA R-2"
    totalHeight += subjudulLines.length * 15 + 10;
    totalHeight += judulLines.length * 17 + 6;
    totalHeight += metaLines.length * 14 + 12;
    totalHeight += 18; // Garis putus-putus + spasi atas item
    preparedItems.forEach((row) => {
      totalHeight += row.rowH;
    });
    totalHeight += 20; // Spasi + garis putus-putus bawah item
    if (totalValStr) totalHeight += 54;
    if (kodeStr) totalHeight += 88;
    if (stempelLines.length) totalHeight += stempelBoxH + 20;
    if (catatanLines.length) totalHeight += catatanLines.length * 15 + 6;
    totalHeight += 26; // Padding bawah simetris

    measureCanvas.width = 0;
    measureCanvas.height = 0;

    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      throw new Error("Canvas 2D tidak tersedia untuk membuat struk.");
    }

    let pngDataUrl = "";
    let pngBlob = null;

    try {
      ctx.scale(scale, scale);

      // 1. Latar Belakang Putih Kekuningan (#FFFDF5) & Bingkai
      ctx.fillStyle = "#FFFDF5";
      ctx.fillRect(0, 0, width, totalHeight);

      ctx.strokeStyle = "#1B365D";
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, width - 20, totalHeight - 20);

      ctx.strokeStyle = "#D4A017";
      ctx.lineWidth = 1;
      ctx.strokeRect(14, 14, width - 28, totalHeight - 28);

      // 2. Header Logo (proporsional) & Identitas
      let curY = 28;
      if (logoImg) {
        drawImageContain(ctx, logoImg, width / 2 - 22, curY, 44, 44);
      }
      curY += 54;

      ctx.textAlign = "center";
      ctx.fillStyle = "#1B365D";
      ctx.font = "bold 14px Arial, sans-serif";
      ctx.fillText("SIGMA R-2", width / 2, curY);
      curY += 18;

      ctx.fillStyle = "#6B7280";
      ctx.font = "11px Arial, sans-serif";
      subjudulLines.forEach((line) => {
        ctx.fillText(line, width / 2, curY);
        curY += 15;
      });
      curY += 10;

      ctx.fillStyle = "#1F2937";
      ctx.font = "bold 13px Arial, sans-serif";
      judulLines.forEach((line) => {
        ctx.fillText(line, width / 2, curY);
        curY += 17;
      });
      curY += 6;

      ctx.fillStyle = "#6B7280";
      ctx.font = "10.5px Arial, sans-serif";
      metaLines.forEach((line) => {
        ctx.fillText(line, width / 2, curY);
        curY += 14;
      });
      curY += 12;

      drawDashedLine(ctx, padding, curY, width - padding, curY);
      curY += 18;

      // 3. Daftar Detail Item
      preparedItems.forEach((row) => {
        ctx.textAlign = "left";
        ctx.fillStyle = "#6B7280";
        ctx.font = "12px Arial, sans-serif";
        row.labelLines.forEach((line, idx) => {
          ctx.fillText(line, padding, curY + idx * 17);
        });

        ctx.textAlign = "right";
        ctx.fillStyle = "#1F2937";
        ctx.font = "bold 12px Arial, sans-serif";
        row.valLines.forEach((line, idx) => {
          ctx.fillText(line, width - padding, curY + idx * 17);
        });

        curY += row.rowH;
      });

      curY += 4;
      drawDashedLine(ctx, padding, curY, width - padding, curY);
      curY += 16;

      // 4. Total Pembayaran
      if (totalValStr) {
        ctx.fillStyle = "#FEF9E7";
        ctx.fillRect(padding, curY - 4, innerWidth, 40);
        ctx.strokeStyle = "#EDE6D1";
        ctx.lineWidth = 1;
        ctx.strokeRect(padding, curY - 4, innerWidth, 40);

        ctx.textAlign = "left";
        ctx.fillStyle = "#1B365D";
        ctx.font = "bold 12px Arial, sans-serif";
        ctx.fillText(String(totalLabel || "TOTAL"), padding + 10, curY + 20);

        const totalFontPx = totalValStr.length > 15 ? 13 : 15;
        ctx.textAlign = "right";
        ctx.fillStyle = "#1E7E34";
        ctx.font = `bold ${totalFontPx}px Arial, sans-serif`;
        ctx.fillText(totalValStr, width - padding - 10, curY + 21);

        curY += 54;
      }

      // 5. Kotak Kode Unik 4 Digit (Jika Struk Kas)
      if (kodeStr) {
        ctx.fillStyle = "#1B365D";
        ctx.fillRect(padding, curY, innerWidth, 74);

        ctx.textAlign = "center";
        ctx.fillStyle = "#FBF3D5";
        ctx.font = "bold 10.5px Arial, sans-serif";
        ctx.fillText("KODE AKSES PORTAL GURU", width / 2, curY + 21);

        const spacedKode = kodeStr.length <= 6 ? kodeStr.split("").join(" ") : kodeStr;
        const kodeFontPx = spacedKode.length > 12 ? 18 : 28;
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `bold ${kodeFontPx}px monospace`;
        ctx.fillText(spacedKode, width / 2, curY + 53);

        curY += 88;
      }

      // 6. Stempel Status
      if (stempelLines.length) {
        const centerY = curY + stempelBoxH / 2 + 4;
        ctx.save();
        ctx.translate(width / 2, centerY);
        ctx.rotate((-5 * Math.PI) / 180);
        ctx.strokeStyle = stempelColor;
        ctx.lineWidth = 2;
        ctx.strokeRect(-stempelBoxW / 2, -stempelBoxH / 2, stempelBoxW, stempelBoxH);
        ctx.fillStyle = stempelColor;
        ctx.font = `bold ${stempelFontPx}px Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const firstLineY = -((stempelLines.length - 1) * 16) / 2;
        stempelLines.forEach((line, idx) => {
          ctx.fillText(line, 0, firstLineY + idx * 16);
        });
        ctx.restore();
        curY += stempelBoxH + 20;
      }

      // 7. Catatan Bawah
      if (catatanLines.length) {
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "#6B7280";
        ctx.font = "10.5px Arial, sans-serif";
        catatanLines.forEach((line) => {
          ctx.fillText(line, width / 2, curY + 6);
          curY += 15;
        });
      }

      pngDataUrl = canvas.toDataURL("image/png");
      pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!pngBlob) {
        pngBlob = dataURLToBlob(pngDataUrl);
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    if (showModal) {
      openStrukModal({
        pngDataUrl,
        pngBlob,
        fileName: finalFileName,
        shareText: `${judulStrSafe(judul)}\n${subjudulStr}\nNo: ${nomorStruk}\nTanggal: ${tanggal}${totalValStr ? `\nTotal: ${totalValStr}` : ""}${kodeStr ? `\nKode Portal: ${kodeStr}` : ""}`
      });
    }

    return { pngDataUrl, pngBlob, fileName: finalFileName };
  }

  function judulStrSafe(val) {
    return String(val || "Bukti SIGMA R-2").trim();
  }

  function openStrukModal({ pngDataUrl, pngBlob, fileName, shareText }) {
    const existing = document.getElementById("sigma-struk-modal");
    if (existing) {
      if (typeof existing._cleanup === "function") existing._cleanup();
      existing.remove();
    }

    const safePreviewSrc = String(pngDataUrl || "").startsWith("data:image/png;base64,")
      ? pngDataUrl
      : ASSETS.FALLBACK.LOGO_SIGMA;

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
          <img src="${escapeText(safePreviewSrc)}" alt="Struk SIGMA R-2" style="max-width:340px; width:100%; margin:0 auto; border-radius:10px; border:1px solid var(--border);" />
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
    document.body.classList.add("modal-open");

    let closed = false;
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeModal();
    };

    const cleanup = () => {
      document.removeEventListener("keydown", onKeyDown);
      if (!document.querySelector(".modal-backdrop.open")) {
        document.body.classList.remove("modal-open");
      }
    };
    backdrop._cleanup = cleanup;

    const closeModal = () => {
      if (closed) return;
      closed = true;
      backdrop.classList.remove("open");
      cleanup();
      setTimeout(() => {
        if (backdrop.parentNode) backdrop.remove();
      }, 220);
    };

    document.addEventListener("keydown", onKeyDown);
    backdrop.querySelector("#btn-close-struk").addEventListener("click", closeModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });

    backdrop.querySelector("#btn-download-struk").addEventListener("click", () => {
      if (!pngBlob) {
        SigmaUtils.showToast("Gambar struk gagal dibuat.", "error");
        return;
      }
      triggerBlobDownload(pngBlob, fileName);
      SigmaUtils.showToast("Struk PNG berhasil diunduh.", "success");
    });

    backdrop.querySelector("#btn-share-wa-struk").addEventListener("click", async () => {
      try {
        if (pngBlob && typeof File === "function") {
          const file = new File([pngBlob], fileName, { type: "image/png" });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: "Bukti SIGMA R-2",
              text: shareText
            });
            return;
          }
        }
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }

      if (pngBlob) {
        triggerBlobDownload(pngBlob, fileName);
        SigmaUtils.showToast("Struk PNG diunduh. Melanjutkan ke WhatsApp...", "info");
      }
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
    });
  }

  // Helper internal Canvas & Download
  function drawImageContain(ctx, img, x, y, boxW, boxH) {
    const natW = img.naturalWidth || img.width || boxW;
    const natH = img.naturalHeight || img.height || boxH;
    const scale = Math.min(boxW / natW, boxH / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;
    ctx.drawImage(img, x + (boxW - drawW) / 2, y + (boxH - drawH) / 2, drawW, drawH);
  }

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

  function breakLongWord(ctx, word, maxWidth) {
    const chunks = [];
    let part = "";
    for (let i = 0; i < word.length; i++) {
      const test = part + word[i];
      if (part && ctx.measureText(test).width > maxWidth) {
        chunks.push(part);
        part = word[i];
      } else {
        part = test;
      }
    }
    if (part) chunks.push(part);
    return chunks;
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const safeMax = Math.max(24, maxWidth);
    const paragraphs = String(text || "").split(/\r?\n/);
    const lines = [];

    paragraphs.forEach((para) => {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push("");
        return;
      }
      let currentLine = "";
      words.forEach((word) => {
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        if (ctx.measureText(testLine).width <= safeMax) {
          currentLine = testLine;
        } else {
          if (currentLine) {
            lines.push(currentLine);
            currentLine = "";
          }
          if (ctx.measureText(word).width > safeMax) {
            const pieces = breakLongWord(ctx, word, safeMax);
            for (let p = 0; p < pieces.length - 1; p++) {
              lines.push(pieces[p]);
            }
            currentLine = pieces[pieces.length - 1] || "";
          } else {
            currentLine = word;
          }
        }
      });
      if (currentLine) lines.push(currentLine);
    });

    return lines.length ? lines : [""];
  }

  function dataURLToBlob(dataUrl) {
    const parts = String(dataUrl || "").split(",");
    if (parts.length < 2) return null;
    const mimeMatch = /data:([^;]+);/.exec(parts[0]);
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    const binary = atob(parts[1]);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = sanitizeFileName(fileName, "Unduhan-SIGMA-R2");
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.remove();
    }, BLOB_REVOKE_DELAY_MS);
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
