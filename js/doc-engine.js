/**
 * ============================================================================
 * SIGMA R-2 : Sistem Integrasi Guru Matematika Rayon 2
 * Document & Receipt Engine (Kop Resmi, TTD Pejabat, PDF A4, DOCX, XLSX, PNG)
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

  let cachedLogosPromise = null;

  /**
   * Konversi URL gambar lokal/eksternal ke DataURL Base64 dengan fallback SVG anti-pecah.
   */
  function imageToDataURL(url, fallbackSvg) {
    return new Promise((resolve) => {
      const fallback = fallbackSvg || ASSETS.FALLBACK.LOGO_SIGMA;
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
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width || 120;
          canvas.height = img.naturalHeight || img.height || 120;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch (_) {
          resolve(fallback);
        }
      };

      img.onerror = () => {
        resolve(fallback);
      };

      img.src = url;
    });
  }

  function getBase64Logos() {
    if (cachedLogosPromise) return cachedLogosPromise;
    cachedLogosPromise = Promise.all([
      imageToDataURL(ASSETS.LOGO_PEMKAB, ASSETS.FALLBACK.LOGO_PEMKAB),
      imageToDataURL(ASSETS.LOGO_SIGMA, ASSETS.FALLBACK.LOGO_SIGMA)
    ]).then(([pemkab, sigma]) => ({ pemkab, sigma }));
    return cachedLogosPromise;
  }

  /**
   * Menghasilkan blok HTML Kop Resmi MGMP Matematika SMP Rayon 2 Kab. Pandeglang
   */
  function buildKopHTML(logos = null) {
    const logoKiri = (logos && logos.pemkab) || ASSETS.LOGO_PEMKAB;
    const logoKanan = (logos && logos.sigma) || ASSETS.LOGO_SIGMA;

    return `
      <table style="width:100%; border-collapse:collapse; border-bottom:3px double #000000; padding-bottom:8px; margin-bottom:16px; font-family:'Times New Roman', Times, serif; color:#000000;">
        <tr>
          <td style="width:76px; text-align:left; vertical-align:middle; padding:4px 6px 8px 0;">
            <img src="${logoKiri}" alt="Logo Pemkab Pandeglang" style="width:66px; height:66px; object-fit:contain; display:block;" />
          </td>
          <td style="text-align:center; vertical-align:middle; padding:4px 6px 8px 6px; line-height:1.25;">
            <div style="font-size:11.5pt; font-weight:normal; letter-spacing:0.3px;">MUSYAWARAH GURU MATA PELAJARAN (MGMP)</div>
            <div style="font-size:14pt; font-weight:bold; letter-spacing:0.4px; margin-top:2px;">MATEMATIKA SEKOLAH MENENGAH PERTAMA</div>
            <div style="font-size:14pt; font-weight:bold; letter-spacing:0.4px; margin-top:1px;">RAYON 2 KABUPATEN PANDEGLANG</div>
            <div style="font-size:9pt; font-weight:normal; margin-top:4px;">Jln.Cibiuk KM.01 Desa Medong, Kec.Mekarjaya – Kab. Pandeglang ( 42252 )</div>
          </td>
          <td style="width:76px; text-align:right; vertical-align:middle; padding:4px 0 8px 6px;">
            <img src="${logoKanan}" alt="Logo SIGMA R-2" style="width:66px; height:66px; object-fit:contain; display:block; margin-left:auto;" />
          </td>
        </tr>
      </table>
    `;
  }

  /**
   * Menghasilkan blok HTML Tanda Tangan Resmi 2 Kolom (Ketua + Sekretaris / Bendahara)
   */
  function buildTtdHTML(pihakKanan = "sekretaris", tanggalCustom = "") {
    const key = String(pihakKanan || "").toLowerCase();
    if (!key || key === "none") return "";

    const signerKanan = key === "bendahara" ? OFFICIAL_SIGNERS.bendahara : OFFICIAL_SIGNERS.sekretaris;
    const signerKetua = OFFICIAL_SIGNERS.ketua;

    let tanggalTeks = tanggalCustom;
    if (!tanggalTeks) {
      const fullWib = SigmaUtils.formatWaktuWIB(new Date(), false);
      tanggalTeks = fullWib.split(",")[0];
    }

    return `
      <table style="width:100%; border-collapse:collapse; margin-top:28px; page-break-inside:avoid; font-family:'Times New Roman', Times, serif; font-size:11.5pt; color:#000000;">
        <tr>
          <td style="width:50%; vertical-align:top; text-align:center; padding:4px 12px;">
            <div>Mengetahui,</div>
            <div>${signerKetua.jabatan}</div>
            <div style="height:64px;"></div>
            <div style="font-weight:bold; text-decoration:underline;">${signerKetua.nama}</div>
            <div>${signerKetua.nip}</div>
          </td>
          <td style="width:50%; vertical-align:top; text-align:center; padding:4px 12px;">
            <div>Pandeglang, ${SigmaUtils.escapeHTML(tanggalTeks)}</div>
            <div>${signerKanan.jabatan}</div>
            <div style="height:64px;"></div>
            <div style="font-weight:bold; text-decoration:underline;">${signerKanan.nama}</div>
            <div>${signerKanan.nip}</div>
          </td>
        </tr>
      </table>
    `;
  }

  /**
   * Cetak / Simpan sebagai PDF A4 Portrait dengan Kop & TTD Resmi
   */
  async function printA4PDF(title, bodyHTML, ttdType = "sekretaris", fileName = "") {
    const logos = await getBase64Logos();
    const kopHTML = buildKopHTML(logos);
    const ttdHTML = buildTtdHTML(ttdType);
    const docTitle = fileName || title || "Dokumen-SIGMA-R2";

    const fullHTML = `
      <div class="print-document-wrapper" style="font-family:'Times New Roman', Times, serif; color:#000000; font-size:11.5pt; line-height:1.45;">
        ${kopHTML}
        ${title ? `<div style="text-align:center; font-weight:bold; font-size:12.5pt; text-transform:uppercase; margin:10px 0 14px; text-decoration:underline;">${SigmaUtils.escapeHTML(title)}</div>` : ""}
        <div class="print-body-content">${bodyHTML || ""}</div>
        ${ttdHTML}
      </div>
    `;

    // Jika html2pdf tersedia dan diinginkan unduhan langsung
    if (typeof window.html2pdf === "function" && fileName && fileName.toLowerCase().endsWith(".pdf")) {
      const tempHost = document.createElement("div");
      tempHost.style.width = "180mm";
      tempHost.style.padding = "10mm";
      tempHost.style.background = "#FFFFFF";
      tempHost.innerHTML = fullHTML;
      document.body.appendChild(tempHost);

      try {
        await window
          .html2pdf()
          .set({
            margin: 15,
            filename: fileName,
            image: { type: "jpeg", quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
          })
          .from(tempHost)
          .save();
      } finally {
        tempHost.remove();
      }
      return;
    }

    // Metode cetak iframe terisolasi A4 Portrait (presisi vector, bebas blokir pop-up)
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

    const doc = iframe.contentWindow.document;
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

    const prevTitle = document.title;
    document.title = docTitle;

    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        document.title = prevTitle;
      }, 1000);
    }, 250);
  }

  /**
   * Unduh dokumen kompatibel Microsoft Word (.doc / .docx) ukuran A4 dengan Kop & TTD Base64
   */
  async function downloadDOCX(title, bodyHTML, ttdType = "sekretaris", fileName = "Dokumen-SIGMA-R2.doc") {
    const logos = await getBase64Logos();
    const kopHTML = buildKopHTML(logos);
    const ttdHTML = buildTtdHTML(ttdType);

    // Pastikan tabel di body memiliki border rapi untuk Word
    const normalizedBody = String(bodyHTML || "").replace(
      /<table(?![^>]*border)/gi,
      '<table border="1" cellspacing="0" cellpadding="6" style="width:100%; border-collapse:collapse;"'
    );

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

    const cleanName = /\.(doc|docx)$/i.test(fileName) ? fileName : `${fileName}.doc`;
    const blob = new Blob(["\ufeff", wordHTML], {
      type: "application/msword;charset=utf-8"
    });
    triggerBlobDownload(blob, cleanName);
  }

  /**
   * Muat SheetJS dari CDN secara opsional jika belum ada di window
   */
  function ensureSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!navigator.onLine) return Promise.resolve(null);

    return new Promise((resolve) => {
      const existing = document.getElementById("sigma-sheetjs-cdn");
      if (existing) {
        existing.addEventListener("load", () => resolve(window.XLSX || null));
        existing.addEventListener("error", () => resolve(null));
        return;
      }
      const script = document.createElement("script");
      script.id = "sigma-sheetjs-cdn";
      script.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
      script.onload = () => resolve(window.XLSX || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }

  /**
   * Unduh Excel (.xlsx) via SheetJS dengan fallback otomatis CSV UTF-8 BOM saat offline
   */
  async function downloadXLSX(
    sheetName = "Data",
    headers = [],
    rows = [],
    fileName = "Rekap-SIGMA-R2.xlsx",
    headerMeta = {}
  ) {
    const titleLine = headerMeta.title || "MGMP MATEMATIKA SMP RAYON 2 KABUPATEN PANDEGLANG";
    const subLine = headerMeta.subtitle || "Jln.Cibiuk KM.01 Desa Medong, Kec.Mekarjaya – Kab. Pandeglang ( 42252 )";
    const periodLine = headerMeta.period || `Dicetak: ${SigmaUtils.formatWaktuWIB(new Date(), false)}`;

    const aoa = [
      [titleLine],
      [subLine],
      [periodLine],
      [],
      headers,
      ...rows
    ];

    const XLSXLib = await ensureSheetJS();

    if (XLSXLib) {
      const wb = XLSXLib.utils.book_new();
      const ws = XLSXLib.utils.aoa_to_sheet(aoa);

      // Hitung lebar kolom otomatis
      const colWidths = headers.map((h, colIdx) => {
        let maxLen = String(h || "").length + 4;
        rows.forEach((r) => {
          const cellLen = String(r[colIdx] !== undefined && r[colIdx] !== null ? r[colIdx] : "").length + 3;
          if (cellLen > maxLen) maxLen = cellLen;
        });
        return { wch: Math.min(Math.max(maxLen, 12), 45) };
      });
      ws["!cols"] = colWidths;

      const safeSheet = String(sheetName || "Data").substring(0, 31).replace(/[\\/?*[\]]/g, "_");
      XLSXLib.utils.book_append_sheet(wb, ws, safeSheet);

      const cleanXlsxName = /\.xlsx$/i.test(fileName) ? fileName : `${fileName.replace(/\.[^.]+$/, "")}.xlsx`;
      XLSXLib.writeFile(wb, cleanXlsxName);
      return;
    }

    // Fallback CSV UTF-8 BOM saat offline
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
    const cleanCsvName = fileName.replace(/\.(xlsx|xls)$/i, "") + ".csv";
    triggerBlobDownload(csvBlob, cleanCsvName);
    SigmaUtils.showToast("Mode offline: berkas diunduh dalam format CSV.", "info");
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
      fileName = "Struk-SIGMA-R2.png",
      showModal = true
    } = config;

    const logos = await getBase64Logos();
    const logoImg = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = logos.sigma;
    });

    const scale = 2; // 2x DPI tajam
    const width = 420;
    const padding = 24;
    const innerWidth = width - padding * 2;

    // Ukur tinggi dinamis terlebih dahulu
    const measureCanvas = document.createElement("canvas");
    const mCtx = measureCanvas.getContext("2d");
    mCtx.font = "600 13px Arial, sans-serif";

    let dynamicItemsHeight = 0;
    const preparedItems = (items || []).map((it) => {
      const label = String(it.label || "");
      const val = String(it.value || "-");
      const wrappedVal = wrapCanvasText(mCtx, val, innerWidth * 0.56);
      const rowH = Math.max(24, wrappedVal.length * 18 + 6);
      dynamicItemsHeight += rowH;
      return { label, wrappedVal, rowH };
    });

    const headerHeight = 148;
    const totalBoxHeight = totalValue ? 54 : 0;
    const kodeBoxHeight = kodeUnik ? 88 : 0;
    const footerHeight = 96;
    const height = headerHeight + dynamicItemsHeight + totalBoxHeight + kodeBoxHeight + footerHeight + 32;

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

    ctx.fillStyle = "#1B365D";
    ctx.font = "bold 14px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SIGMA R-2", width / 2, curY);
    curY += 16;

    ctx.fillStyle = "#6B7280";
    ctx.font = "11px Arial, sans-serif";
    ctx.fillText(subjudul, width / 2, curY);
    curY += 20;

    ctx.fillStyle = "#1F2937";
    ctx.font = "bold 13px Arial, sans-serif";
    ctx.fillText(judul.toUpperCase(), width / 2, curY);
    curY += 16;

    ctx.fillStyle = "#6B7280";
    ctx.font = "10.5px Arial, sans-serif";
    ctx.fillText(`No: ${nomorStruk}  |  ${tanggal}`, width / 2, curY);
    curY += 14;

    // Garis putus-putus
    drawDashedLine(ctx, padding, curY, width - padding, curY);
    curY += 18;

    // 3. Daftar Detail Item
    preparedItems.forEach((row) => {
      ctx.textAlign = "left";
      ctx.fillStyle = "#6B7280";
      ctx.font = "12px Arial, sans-serif";
      ctx.fillText(row.label, padding, curY);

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

      curY += 48;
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

      curY += 86;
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
      ctx.fillText(stempel.toUpperCase(), 0, 4);
      ctx.restore();
      curY += 42;
    }

    // 7. Catatan Bawah
    ctx.textAlign = "center";
    ctx.fillStyle = "#6B7280";
    ctx.font = "10.5px Arial, sans-serif";
    ctx.fillText(catatan, width / 2, curY + 8);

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

    const closeModal = () => {
      backdrop.classList.remove("open");
      setTimeout(() => backdrop.remove(), 220);
    };

    backdrop.querySelector("#btn-close-struk").addEventListener("click", closeModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });

    backdrop.querySelector("#btn-download-struk").addEventListener("click", () => {
      triggerBlobDownload(pngBlob, fileName);
      SigmaUtils.showToast("Struk PNG berhasil diunduh.", "success");
    });

    backdrop.querySelector("#btn-share-wa-struk").addEventListener("click", async () => {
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

      // Fallback: Unduh PNG + buka WhatsApp dengan ringkasan teks
      triggerBlobDownload(pngBlob, fileName);
      SigmaUtils.showToast("Struk PNG diunduh. Melanjutkan ke WhatsApp...", "info");
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      window.open(waUrl, "_blank", "noopener");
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
    const words = String(text || "").split(" ");
    const lines = [];
    let currentLine = "";

    words.forEach((word) => {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(testLine).width <= maxWidth) {
        currentLine = testLine;
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    });
    if (currentLine) lines.push(currentLine);
    return lines.length ? lines : [""];
  }

  function triggerBlobDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 500);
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