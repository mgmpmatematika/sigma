/**
 * ============================================================================
 * SIGMA R-2 — Sistem Integrasi Guru Matematika Rayon 2
 * Mesin Cetak A4, Ekspor Word (.doc), Excel (.xlsx/.csv) & Grafis Canvas (.png)
 * Namespace Global Tunggal: window.AppExport
 * ============================================================================
 */
(function (global) {
  'use strict';

  /* ==========================================================================
     1. KONSTANTA DEFAULT & ADAPTER AMAN KE window.AppCore
     ========================================================================== */

  const SHEETJS_CDN_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.full.min.js';

  const DEFAULT_KOP = {
    kop_line1: 'MUSYAWARAH GURU MATA PELAJARAN (MGMP)',
    kop_line2: 'MATEMATIKA SEKOLAH MENENGAH PERTAMA',
    kop_line3: 'RAYON 2 KABUPATEN PANDEGLANG',
    kop_address: 'Jln.Cibiuk KM.01 Desa Medong, Kec.Mekarjaya – Kab. Pandeglang ( 42252 )'
  };

  const DEFAULT_SIGNERS = {
    left: {
      prefix: 'Mengetahui,',
      role: 'Ketua MGMP Matematika Rayon 2',
      name: 'ADE HIDAYATULLAH, M.Pd',
      nip: '19920620 201902 1 003'
    },
    right: {
      role: 'Sekretaris',
      name: 'Elies Rosiana, S.Pd',
      nip: '19881210 202221 2 006'
    },
    bendahara: {
      role: 'Bendahara',
      name: 'Wiriyanti, S.Pd',
      nip: '19910602 202221 2 014'
    }
  };

  const BULAN_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const _dataUrlCache = new Map();
  let _sheetJsPromise = null;

  function core() {
    return global.AppCore || {};
  }

  function getAssets() {
    const c = core();
    if (c.ASSETS) return c.ASSETS;
    return {
      LOGO_PEMKAB: './assets/logo-pemkab.png',
      LOGO_SIGMA: './assets/logo-sigma.png',
      FALLBACK_SVG: {
        LOGO_PEMKAB: '',
        LOGO_SIGMA: ''
      }
    };
  }

  function esc(str) {
    const c = core();
    if (typeof c.escapeHtml === 'function') {
      return c.escapeHtml(str);
    }
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtRupiah(val) {
    const c = core();
    if (typeof c.formatRupiah === 'function') {
      return c.formatRupiah(val);
    }
    const num = Math.round(Number(val) || 0);
    const neg = num < 0;
    const absStr = String(Math.abs(num)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-Rp ' : 'Rp ') + absStr;
  }

  function fmtDateWib(isoOrYmd, includeDay) {
    const c = core();
    if (typeof c.formatDateWib === 'function') {
      return c.formatDateWib(isoOrYmd, includeDay);
    }
    if (!isoOrYmd) return '-';
    return String(isoOrYmd);
  }

  function getNowWib() {
    const c = core();
    if (typeof c.nowWib === 'function') {
      return c.nowWib();
    }
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return {
      iso: y + '-' + m + '-' + day + 'T' + hh + ':' + mm + ':' + ss + '+07:00',
      dateYmd: y + '-' + m + '-' + day,
      timeHm: hh + ':' + mm,
      timeHms: hh + ':' + mm + ':' + ss,
      formattedDate: day + ' ' + BULAN_ID[d.getMonth()] + ' ' + y,
      formattedTime: hh + ':' + mm + ':' + ss + ' WIB'
    };
  }

  function notify(message, type, durationMs) {
    const c = core();
    if (typeof c.toast === 'function') {
      c.toast(message, type, durationMs);
    }
  }

  function sfx(type) {
    const c = core();
    if (typeof c.playSound === 'function') {
      c.playSound(type);
    }
  }

  function sanitizeFilename(name, defaultExt) {
    const raw = String(name || 'dokumen-sigma-r2')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_');
    const cleaned = raw || 'dokumen-sigma-r2';
    if (!defaultExt) return cleaned;
    const ext = defaultExt.charAt(0) === '.' ? defaultExt : '.' + defaultExt;
    if (cleaned.toLowerCase().endsWith(ext.toLowerCase())) {
      return cleaned;
    }
    return cleaned + ext;
  }

  function formatKasMonthLabel(ym) {
    const str = String(ym || '').trim();
    const match = /^(\d{4})-(\d{2})$/.exec(str);
    if (!match) return str;
    const year = match[1];
    const monthIdx = parseInt(match[2], 10) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      return BULAN_ID[monthIdx] + ' ' + year;
    }
    return str;
  }

  function normalizeKop(kopSettings) {
    const k = kopSettings || {};
    return {
      line1: String(k.kop_line1 || k.line1 || DEFAULT_KOP.kop_line1).trim(),
      line2: String(k.kop_line2 || k.line2 || DEFAULT_KOP.kop_line2).trim(),
      line3: String(k.kop_line3 || k.line3 || DEFAULT_KOP.kop_line3).trim(),
      address: String(k.kop_address || k.address || DEFAULT_KOP.kop_address).trim()
    };
  }

  function normalizeSigner(signer, fallback) {
    if (signer === null) return null;
    if (!signer && fallback) return Object.assign({}, fallback);
    if (typeof signer === 'string') {
      return {
        prefix: '',
        role: (fallback && fallback.role) || '',
        name: signer,
        nip: ''
      };
    }
    const s = signer || {};
    return {
      prefix: s.prefix !== undefined ? String(s.prefix || '') : ((fallback && fallback.prefix) || ''),
      role: String(s.role || s.jabatan || s.label || (fallback && fallback.role) || '').trim(),
      name: String(s.name || s.nama || (fallback && fallback.name) || '').trim(),
      nip: String(s.nip !== undefined ? s.nip : ((fallback && fallback.nip) || '')).trim()
    };
  }

  /* ==========================================================================
     2. HELPER GAMBAR -> DATA URL & CANVAS UTILITIES
     ========================================================================== */

  function loadImageElement(src, useCors) {
    return new Promise(function (resolve, reject) {
      if (!src) {
        reject(new Error('Sumber gambar kosong'));
        return;
      }
      const img = new Image();
      if (useCors) {
        img.crossOrigin = 'anonymous';
      }
      let settled = false;
      const timer = setTimeout(function () {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout memuat gambar'));
        }
      }, 9000);

      img.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (img.naturalWidth === 0 && img.width === 0) {
          reject(new Error('Dimensi gambar 0'));
          return;
        }
        resolve(img);
      };

      img.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error('Gagal memuat gambar'));
      };

      img.src = src;
    });
  }

  function rasterizeImageToPngDataUrl(img, maxDim) {
    const limit = maxDim || 512;
    let w = img.naturalWidth || img.width || 256;
    let h = img.naturalHeight || img.height || 256;
    if (w > limit || h > limit) {
      const scale = Math.min(limit / w, limit / h);
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('Gagal membaca blob gambar'));
      };
      reader.readAsDataURL(blob);
    });
  }

  function canvasToPngBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob(function (blob) {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Gagal menghasilkan PNG Blob dari canvas.'));
          }
        }, 'image/png');
        return;
      }
      try {
        const dataUrl = canvas.toDataURL('image/png');
        const idx = dataUrl.indexOf(',');
        const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
        resolve(new Blob([bytes], { type: 'image/png' }));
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Mengonversi URL gambar (aset lokal / remote) menjadi Base64 PNG DataURL
   * agar tajam saat dicetak, kompatibel di MS Word (.doc), dan bebas taint di <canvas>.
   * @param {string} url
   * @param {string} [fallbackSvg]
   * @returns {Promise<string>}
   */
  async function imageToDataUrl(url, fallbackSvg) {
    const key = String(url || '') + '||' + String(fallbackSvg ? fallbackSvg.slice(0, 48) : '');
    if (url && _dataUrlCache.has(key)) {
      return _dataUrlCache.get(key);
    }

    // 1. Jika sudah berupa PNG/JPEG DataURL langsung kembalikan
    if (typeof url === 'string' && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(url)) {
      return url;
    }

    // 2. Coba ambil via fetch -> Blob -> PNG raster (aman untuk same-origin & CORS-enabled)
    if (url && typeof url === 'string') {
      try {
        const isSvgDataUri = url.indexOf('data:image/svg+xml') === 0;
        if (isSvgDataUri) {
          const svgImg = await loadImageElement(url, false);
          const pngUrl = rasterizeImageToPngDataUrl(svgImg, 512);
          _dataUrlCache.set(key, pngUrl);
          return pngUrl;
        }

        const resp = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
        if (resp.ok) {
          const blob = await resp.blob();
          const rawDataUrl = await blobToDataUrl(blob);
          try {
            const imgEl = await loadImageElement(rawDataUrl, false);
            const pngUrl = rasterizeImageToPngDataUrl(imgEl, 512);
            _dataUrlCache.set(key, pngUrl);
            return pngUrl;
          } catch (_rasterErr) {
            _dataUrlCache.set(key, rawDataUrl);
            return rawDataUrl;
          }
        }
      } catch (_fetchErr) {
        // Lanjut ke percobaan Image crossOrigin
      }

      // 3. Percobaan fallback lewat <img crossOrigin="anonymous">
      try {
        const imgCors = await loadImageElement(url, true);
        const pngUrl = rasterizeImageToPngDataUrl(imgCors, 512);
        _dataUrlCache.set(key, pngUrl);
        return pngUrl;
      } catch (_imgErr) {
        // Lanjut ke fallbackSvg
      }
    }

    // 4. Fallback SVG -> rasterisasi ke PNG agar kompatibel di MS Word & Canvas
    if (fallbackSvg) {
      try {
        const fbImg = await loadImageElement(fallbackSvg, false);
        const fbPng = rasterizeImageToPngDataUrl(fbImg, 512);
        _dataUrlCache.set(key, fbPng);
        return fbPng;
      } catch (_fbErr) {
        return fallbackSvg;
      }
    }

    return '';
  }

  async function resolveOfficialLogos() {
    const assets = getAssets();
    const fb = assets.FALLBACK_SVG || {};
    const results = await Promise.all([
      imageToDataUrl(assets.LOGO_PEMKAB || './assets/logo-pemkab.png', fb.LOGO_PEMKAB || ''),
      imageToDataUrl(assets.LOGO_SIGMA || './assets/logo-sigma.png', fb.LOGO_SIGMA || '')
    ]);
    return {
      pemkabDataUrl: results[0],
      sigmaDataUrl: results[1]
    };
  }

  /* ==========================================================================
     3. BUILDER KOP RESMI MGMP & BLOK TANDA TANGAN 2 KOLOM
     ========================================================================== */

  /**
   * Menyusun HTML Kop Surat resmi 3 kolom menggunakan class css/app.css (.print-kop).
   * @param {Object} [kopSettings]
   * @param {string} [pemkabDataUrl]
   * @param {string} [sigmaDataUrl]
   * @returns {string}
   */
  function buildKopHtml(kopSettings, pemkabDataUrl, sigmaDataUrl) {
    const kop = normalizeKop(kopSettings);
    const assets = getAssets();
    const leftSrc = pemkabDataUrl || assets.LOGO_PEMKAB || './assets/logo-pemkab.png';
    const rightSrc = sigmaDataUrl || assets.LOGO_SIGMA || './assets/logo-sigma.png';

    return (
      '<header class="print-kop">' +
        '<img class="print-kop-logo-left" src="' + esc(leftSrc) + '" alt="Logo Kabupaten Pandeglang" />' +
        '<div class="print-kop-center">' +
          '<div class="print-kop-line1">' + esc(kop.line1) + '</div>' +
          '<div class="print-kop-line2">' + esc(kop.line2) + '</div>' +
          '<div class="print-kop-line3">' + esc(kop.line3) + '</div>' +
          '<div class="print-kop-address">' + esc(kop.address) + '</div>' +
        '</div>' +
        '<img class="print-kop-logo-right" src="' + esc(rightSrc) + '" alt="Logo SIGMA R-2" />' +
      '</header>'
    );
  }

  /**
   * Versi Kop Surat berbasis HTML Table khusus ekspor MS Word (.doc) & Google Docs.
   */
  function buildKopWordHtml(kopSettings, pemkabDataUrl, sigmaDataUrl) {
    const kop = normalizeKop(kopSettings);
    return (
      '<table width="100%" cellspacing="0" cellpadding="0" border="0" ' +
        'style="width:100%;border-collapse:collapse;border-bottom:3pt double #000000;margin-bottom:12pt;padding-bottom:6pt;">' +
        '<tr>' +
          '<td width="15%" align="center" valign="middle" style="width:15%;padding:0 4pt 6pt 0;text-align:center;vertical-align:middle;">' +
            (pemkabDataUrl
              ? '<img src="' + esc(pemkabDataUrl) + '" width="68" height="68" style="width:68px;height:68px;object-fit:contain;" alt="Logo Pemkab" />'
              : '') +
          '</td>' +
          '<td width="70%" align="center" valign="middle" style="width:70%;padding:0 4pt 6pt 4pt;text-align:center;vertical-align:middle;line-height:1.25;">' +
            '<div style="font-size:10.5pt;font-weight:bold;text-transform:uppercase;">' + esc(kop.line1) + '</div>' +
            '<div style="font-size:13pt;font-weight:bold;text-transform:uppercase;margin-top:1pt;">' + esc(kop.line2) + '</div>' +
            '<div style="font-size:12.5pt;font-weight:bold;text-transform:uppercase;margin-top:1pt;">' + esc(kop.line3) + '</div>' +
            '<div style="font-size:8.8pt;font-style:italic;font-weight:normal;margin-top:2pt;">' + esc(kop.address) + '</div>' +
          '</td>' +
          '<td width="15%" align="center" valign="middle" style="width:15%;padding:0 0 6pt 4pt;text-align:center;vertical-align:middle;">' +
            (sigmaDataUrl
              ? '<img src="' + esc(sigmaDataUrl) + '" width="68" height="68" style="width:68px;height:68px;object-fit:contain;" alt="Logo SIGMA R-2" />'
              : '') +
          '</td>' +
        '</tr>' +
      '</table>'
    );
  }

  /**
   * Menyusun HTML blok tanda tangan 2 kolom (anti terpotong antar halaman).
   * @param {Object|null} [leftSigner]
   * @param {Object|null} [rightSigner]
   * @param {string} [placeDateText]
   * @returns {string}
   */
  function buildSignatureHtml(leftSigner, rightSigner, placeDateText) {
    if (leftSigner === null && rightSigner === null) {
      return '';
    }

    const left = normalizeSigner(leftSigner, DEFAULT_SIGNERS.left);
    const right = normalizeSigner(rightSigner, DEFAULT_SIGNERS.right);
    const placeDate =
      placeDateText !== undefined && placeDateText !== null
        ? String(placeDateText).trim()
        : 'Pandeglang, ' + getNowWib().formattedDate;

    function renderCol(signer, topLine) {
      if (!signer) {
        return '<div class="print-sign-col"></div>';
      }
      const topText = topLine ? esc(topLine) : '&nbsp;';
      return (
        '<div class="print-sign-col">' +
          '<div>' + topText + '</div>' +
          '<div>' + esc(signer.role) + '</div>' +
          '<div class="print-sign-space"></div>' +
          '<div class="print-sign-name">' + esc(signer.name) + '</div>' +
          (signer.nip
            ? '<div class="print-sign-nip">NIP. ' + esc(signer.nip) + '</div>'
            : '') +
        '</div>'
      );
    }

    return (
      '<section class="print-signatures print-avoid-break">' +
        renderCol(left, left && left.prefix ? left.prefix : '') +
        renderCol(right, placeDate) +
      '</section>'
    );
  }

  /**
   * Versi blok tanda tangan 2 kolom berbasis HTML Table khusus MS Word (.doc).
   */
  function buildSignatureWordHtml(leftSigner, rightSigner, placeDateText) {
    if (leftSigner === null && rightSigner === null) {
      return '';
    }

    const left = normalizeSigner(leftSigner, DEFAULT_SIGNERS.left);
    const right = normalizeSigner(rightSigner, DEFAULT_SIGNERS.right);
    const placeDate =
      placeDateText !== undefined && placeDateText !== null
        ? String(placeDateText).trim()
        : 'Pandeglang, ' + getNowWib().formattedDate;

    function renderTd(signer, topLine) {
      if (!signer) {
        return '<td width="50%" style="width:50%;border:none;"></td>';
      }
      const topText = topLine ? esc(topLine) : '&nbsp;';
      return (
        '<td width="50%" align="center" valign="top" style="width:50%;text-align:center;vertical-align:top;border:none;font-size:10.5pt;line-height:1.35;">' +
          '<div>' + topText + '</div>' +
          '<div>' + esc(signer.role) + '</div>' +
          '<div style="height:54pt;">&nbsp;</div>' +
          '<div style="font-weight:bold;text-decoration:underline;">' + esc(signer.name) + '</div>' +
          (signer.nip
            ? '<div style="font-size:9.5pt;">NIP. ' + esc(signer.nip) + '</div>'
            : '') +
        '</td>'
      );
    }

    return (
      '<table width="100%" cellspacing="0" cellpadding="0" border="0" ' +
        'style="width:100%;border-collapse:collapse;margin-top:24pt;page-break-inside:avoid;">' +
        '<tr>' +
          renderTd(left, left && left.prefix ? left.prefix : '') +
          renderTd(right, placeDate) +
        '</tr>' +
      '</table>'
    );
  }

  function buildMetaLinesHtml(metaLines, forWord) {
    if (!Array.isArray(metaLines) || metaLines.length === 0) return '';

    const rowsHtml = [];
    for (let i = 0; i < metaLines.length; i++) {
      const item = metaLines[i];
      if (!item) continue;

      if (typeof item === 'string') {
        const colonIdx = item.indexOf(':');
        if (colonIdx > 0 && colonIdx < 28) {
          const lbl = item.slice(0, colonIdx).trim();
          const val = item.slice(colonIdx + 1).trim();
          rowsHtml.push(
            '<tr>' +
              '<td style="width:24%;padding:1.5pt 4pt 1.5pt 0;border:none;vertical-align:top;">' + esc(lbl) + '</td>' +
              '<td style="width:3%;padding:1.5pt 4pt 1.5pt 0;border:none;vertical-align:top;">:</td>' +
              '<td style="width:73%;padding:1.5pt 0;border:none;vertical-align:top;">' + esc(val) + '</td>' +
            '</tr>'
          );
        } else {
          rowsHtml.push(
            '<tr><td colspan="3" style="padding:1.5pt 0;border:none;vertical-align:top;">' + esc(item) + '</td></tr>'
          );
        }
      } else if (typeof item === 'object') {
        const label = item.label !== undefined ? String(item.label) : '';
        const value = item.value !== undefined ? String(item.value) : '';
        rowsHtml.push(
          '<tr>' +
            '<td style="width:24%;padding:1.5pt 4pt 1.5pt 0;border:none;vertical-align:top;">' + esc(label) + '</td>' +
            '<td style="width:3%;padding:1.5pt 4pt 1.5pt 0;border:none;vertical-align:top;">:</td>' +
            '<td style="width:73%;padding:1.5pt 0;border:none;vertical-align:top;">' + esc(value) + '</td>' +
          '</tr>'
        );
      }
    }

    if (rowsHtml.length === 0) return '';

    if (forWord) {
      return (
        '<table width="100%" cellspacing="0" cellpadding="0" border="0" ' +
          'style="width:100%;border-collapse:collapse;margin:6pt 0 10pt 0;font-size:10.5pt;">' +
          rowsHtml.join('') +
        '</table>'
      );
    }

    return (
      '<div class="print-meta">' +
        '<table class="print-meta-table">' +
          rowsHtml.join('') +
        '</table>' +
      '</div>'
    );
  }

  /* ==========================================================================
     4. CETAK PDF A4 (printA4)
     ========================================================================== */

  function ensurePrintArea() {
    let area = document.getElementById('print-area');
    if (!area) {
      area = document.createElement('div');
      area.id = 'print-area';
      area.setAttribute('aria-hidden', 'true');
      document.body.appendChild(area);
    }
    return area;
  }

  function waitForImages(container, timeoutMs) {
    const limit = typeof timeoutMs === 'number' ? timeoutMs : 4000;
    const imgs = Array.prototype.slice.call(container.querySelectorAll('img'));
    if (imgs.length === 0) return Promise.resolve();

    const loaders = imgs.map(function (img) {
      if (img.complete) return Promise.resolve();
      return new Promise(function (resolve) {
        const done = function () {
          img.removeEventListener('load', done);
          img.removeEventListener('error', done);
          resolve();
        };
        img.addEventListener('load', done);
        img.addEventListener('error', done);
      });
    });

    const timeoutPromise = new Promise(function (resolve) {
      setTimeout(resolve, limit);
    });

    return Promise.race([Promise.all(loaders), timeoutPromise]);
  }

  /**
   * Menyuntikkan dokumen lengkap ber-kop & bertanda tangan ke #print-area lalu memanggil window.print().
   * @param {{ title?: string, kop?: Object, metaLines?: Array, bodyHtml?: string, leftSigner?: Object|null, rightSigner?: Object|null, placeDateText?: string }} opts
   */
  async function printA4(opts) {
    const options = opts || {};
    const logos = await resolveOfficialLogos();
    const printArea = ensurePrintArea();

    const kopHtml = buildKopHtml(options.kop, logos.pemkabDataUrl, logos.sigmaDataUrl);
    const titleHtml = options.title
      ? '<h1 class="print-doc-title">' + esc(options.title) + '</h1>'
      : '';
    const metaHtml = buildMetaLinesHtml(options.metaLines, false);
    const bodyHtml = '<div class="print-body">' + (options.bodyHtml || '') + '</div>';
    const signHtml = buildSignatureHtml(
      options.leftSigner,
      options.rightSigner,
      options.placeDateText
    );

    printArea.innerHTML = kopHtml + titleHtml + metaHtml + bodyHtml + signHtml;

    await waitForImages(printArea, 4000);

    // Simpan judul halaman sementara agar nama file PDF bawaan browser lebih informatif
    const originalTitle = document.title;
    if (options.title) {
      document.title = String(options.title).trim() + ' — SIGMA R-2';
    }

    await new Promise(function (resolve) {
      requestAnimationFrame(function () {
        requestAnimationFrame(resolve);
      });
    });

    try {
      global.print();
    } finally {
      setTimeout(function () {
        document.title = originalTitle;
      }, 600);
    }

    return true;
  }

  /* ==========================================================================
     5. EKSPOR WORD KOMPATIBEL (.doc HTML-XML DENGAN LOGO BASE64)
     ========================================================================== */

  /**
   * Menghasilkan file .doc berbasis HTML-XML MS Word (A4 Portrait, margin 1.5cm)
   * dengan logo Pemkab & SIGMA R-2 tertanam sebagai Base64 DataURL.
   * @param {{ filename?: string, title?: string, kop?: Object, metaLines?: Array, bodyHtml?: string, leftSigner?: Object|null, rightSigner?: Object|null, placeDateText?: string }} opts
   */
  async function downloadDoc(opts) {
    const options = opts || {};
    const logos = await resolveOfficialLogos();

    const kopWordHtml = buildKopWordHtml(options.kop, logos.pemkabDataUrl, logos.sigmaDataUrl);
    const titleHtml = options.title
      ? '<div style="text-align:center;font-size:12pt;font-weight:bold;text-transform:uppercase;text-decoration:underline;margin:8pt 0 8pt 0;">' +
          esc(options.title) +
        '</div>'
      : '';
    const metaHtml = buildMetaLinesHtml(options.metaLines, true);
    const bodyHtml =
      '<div style="font-size:11pt;line-height:1.45;text-align:justify;">' +
        (options.bodyHtml || '') +
      '</div>';
    const signWordHtml = buildSignatureWordHtml(
      options.leftSigner,
      options.rightSigner,
      options.placeDateText
    );

    const docTitle = esc(options.title || 'Dokumen SIGMA R-2');
    const htmlDocument =
      '<!DOCTYPE html>' +
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
            'xmlns:w="urn:schemas-microsoft-com:office:word" ' +
            'xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head>' +
        '<meta charset="utf-8" />' +
        '<title>' + docTitle + '</title>' +
        '<!--[if gte mso 9]>' +
        '<xml>' +
          '<w:WordDocument>' +
            '<w:View>Print</w:View>' +
            '<w:Zoom>100</w:Zoom>' +
            '<w:DoNotOptimizeForBrowser/>' +
          '</w:WordDocument>' +
        '</xml>' +
        '<![endif]-->' +
        '<style>' +
          '@page Section1 {' +
            'size: 21.0cm 29.7cm;' +
            'mso-page-orientation: portrait;' +
            'margin: 1.5cm 1.5cm 1.5cm 1.5cm;' +
            'mso-header-margin: 1.0cm;' +
            'mso-footer-margin: 1.0cm;' +
          '}' +
          'div.Section1 { page: Section1; }' +
          'body {' +
            'font-family: "Times New Roman", Times, serif;' +
            'font-size: 11pt;' +
            'line-height: 1.45;' +
            'color: #000000;' +
            'margin: 0;' +
            'padding: 0;' +
          '}' +
          'p { margin: 0 0 6pt 0; }' +
          'table.print-table {' +
            'width: 100%;' +
            'border-collapse: collapse;' +
            'margin: 8pt 0 12pt 0;' +
            'font-size: 9.5pt;' +
          '}' +
          'table.print-table th, table.print-table td {' +
            'border: 0.75pt solid #000000;' +
            'padding: 4pt 5pt;' +
            'vertical-align: top;' +
            'text-align: left;' +
          '}' +
          'table.print-table th {' +
            'background-color: #EFEFEF;' +
            'font-weight: bold;' +
            'text-align: center;' +
          '}' +
          'table.print-table td.num, table.print-table th.num {' +
            'text-align: right;' +
            'white-space: nowrap;' +
          '}' +
          'table.print-table td.center {' +
            'text-align: center;' +
          '}' +
        '</style>' +
      '</head>' +
      '<body>' +
        '<div class="Section1">' +
          kopWordHtml +
          titleHtml +
          metaHtml +
          bodyHtml +
          signWordHtml +
        '</div>' +
      '</body>' +
      '</html>';

    const blob = new Blob(['\ufeff', htmlDocument], {
      type: 'application/msword;charset=utf-8'
    });
    const filename = sanitizeFilename(options.filename || options.title || 'dokumen-sigma-r2', '.doc');
    downloadBlob(blob, filename);
    sfx('ok');
    notify('Dokumen Word (' + filename + ') berhasil diunduh.', 'ok', 3000);
    return { ok: true, filename: filename, blob: blob };
  }

  /* ==========================================================================
     6. EKSPOR EXCEL (.xlsx VIA SHEETJS DINAMIS) & FALLBACK CSV UTF-8 BOM
     ========================================================================== */

  function loadSheetJsDynamic(timeoutMs) {
    if (global.XLSX && global.XLSX.utils && typeof global.XLSX.write === 'function') {
      return Promise.resolve(global.XLSX);
    }

    if (!navigator.onLine) {
      return Promise.reject(new Error('Perangkat sedang offline.'));
    }

    if (_sheetJsPromise) {
      return _sheetJsPromise;
    }

    const limit = typeof timeoutMs === 'number' ? timeoutMs : 8000;

    _sheetJsPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = SHEETJS_CDN_URL;
      script.async = true;
      script.crossOrigin = 'anonymous';

      let settled = false;
      const timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        _sheetJsPromise = null;
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error('Timeout memuat pustaka Excel SheetJS.'));
      }, limit);

      script.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (global.XLSX && global.XLSX.utils && typeof global.XLSX.write === 'function') {
          resolve(global.XLSX);
        } else {
          _sheetJsPromise = null;
          reject(new Error('Modul SheetJS tidak terinisialisasi.'));
        }
      };

      script.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        _sheetJsPromise = null;
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error('Gagal memuat CDN SheetJS.'));
      };

      document.head.appendChild(script);
    });

    return _sheetJsPromise;
  }

  function normalizeTabularData(columns, rows) {
    const safeRows = Array.isArray(rows) ? rows : [];
    const colDefs = [];

    if (Array.isArray(columns) && columns.length > 0) {
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        if (typeof col === 'string') {
          colDefs.push({ key: col, label: col, index: i, width: 0, format: null });
        } else if (col && typeof col === 'object') {
          colDefs.push({
            key: col.key || col.field || col.name || String(i),
            label: String(col.label || col.header || col.title || col.key || ('Kolom ' + (i + 1))),
            index: i,
            width: Number(col.width) || 0,
            format: typeof col.format === 'function' ? col.format : null
          });
        }
      }
    } else if (safeRows.length > 0 && typeof safeRows[0] === 'object' && !Array.isArray(safeRows[0])) {
      const keys = Object.keys(safeRows[0]);
      for (let i = 0; i < keys.length; i++) {
        colDefs.push({ key: keys[i], label: keys[i], index: i, width: 0, format: null });
      }
    }

    const headerRow = colDefs.map(function (c) {
      return c.label;
    });

    const aoa = [headerRow];
    for (let r = 0; r < safeRows.length; r++) {
      const row = safeRows[r];
      const line = [];
      if (Array.isArray(row)) {
        for (let c = 0; c < colDefs.length; c++) {
          const val = row[c] !== undefined && row[c] !== null ? row[c] : '';
          line.push(colDefs[c].format ? colDefs[c].format(val, row, r) : val);
        }
      } else if (row && typeof row === 'object') {
        for (let c = 0; c < colDefs.length; c++) {
          const def = colDefs[c];
          const rawVal = row[def.key] !== undefined && row[def.key] !== null ? row[def.key] : '';
          line.push(def.format ? def.format(rawVal, row, r) : rawVal);
        }
      }
      aoa.push(line);
    }

    return { colDefs: colDefs, aoa: aoa };
  }

  function escapeCsvCell(value) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (/[",\r\n;]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildCsvContent(aoa) {
    const lines = [];
    for (let i = 0; i < aoa.length; i++) {
      const row = aoa[i] || [];
      const cells = [];
      for (let j = 0; j < row.length; j++) {
        cells.push(escapeCsvCell(row[j]));
      }
      lines.push(cells.join(','));
    }
    return '\ufeff' + lines.join('\r\n');
  }

  /**
   * Mengekspor tabel ke Excel (.xlsx) menggunakan SheetJS dinamis.
   * Otomatis fallback ke .csv (UTF-8 BOM) jika offline atau CDN gagal dimuat.
   * @param {{ filename?: string, sheetName?: string, columns?: Array, rows?: Array }} opts
   */
  async function downloadExcel(opts) {
    const options = opts || {};
    const baseName = String(options.filename || 'rekap-sigma-r2').replace(/\.(xlsx|xls|csv)$/i, '');
    const rawSheet = String(options.sheetName || 'Data')
      .replace(/[:\\/?*[\]]/g, ' ')
      .trim()
      .slice(0, 31) || 'Data';

    const tableData = normalizeTabularData(options.columns, options.rows);

    try {
      const XLSX = await loadSheetJsDynamic(8000);
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(tableData.aoa);

      // Hitung lebar kolom otomatis agar tidak terpotong di Excel
      const colWidths = tableData.colDefs.map(function (def, colIdx) {
        if (def.width > 0) return { wch: def.width };
        let maxLen = String(def.label || '').length;
        for (let r = 1; r < tableData.aoa.length; r++) {
          const cellVal = tableData.aoa[r][colIdx];
          const len = cellVal !== null && cellVal !== undefined ? String(cellVal).length : 0;
          if (len > maxLen) maxLen = len;
        }
        return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
      });
      ws['!cols'] = colWidths;

      XLSX.utils.book_append_sheet(wb, ws, rawSheet);
      const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });

      const xlsxName = sanitizeFilename(baseName, '.xlsx');
      downloadBlob(blob, xlsxName);
      sfx('ok');
      notify('File Excel (' + xlsxName + ') berhasil diunduh.', 'ok', 3000);
      return { ok: true, format: 'xlsx', fallback: false, filename: xlsxName, blob: blob };
    } catch (_err) {
      // Fallback otomatis ke CSV dengan UTF-8 BOM (\uFEFF)
      const csvText = buildCsvContent(tableData.aoa);
      const csvBlob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const csvName = sanitizeFilename(baseName, '.csv');

      downloadBlob(csvBlob, csvName);
      sfx('warn');
      notify(
        'Offline atau modul Excel belum terjangkau. Berkas otomatis diunduh dalam format CSV UTF-8 (' + csvName + ') yang tetap rapi dibuka di Excel.',
        'warn',
        5000
      );
      return { ok: true, format: 'csv', fallback: true, filename: csvName, blob: csvBlob };
    }
  }

  /* ==========================================================================
     7. HELPER MENGGAMBAR CANVAS (ROUNDED RECT, WORD WRAP, GARIS PUTUS-PUTUS)
     ========================================================================== */

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function fillRoundedRect(ctx, x, y, w, h, r, fillStyle, strokeStyle, lineWidth) {
    drawRoundedRectPath(ctx, x, y, w, h, r);
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth || 1.5;
      ctx.stroke();
    }
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    const raw = String(text || '').trim();
    if (!raw) return [];

    const paragraphs = raw.split(/\r?\n/);
    const lines = [];

    for (let p = 0; p < paragraphs.length; p++) {
      const words = paragraphs[p].trim().split(/\s+/);
      let current = '';

      for (let i = 0; i < words.length; i++) {
        const word = words[i];
        const testLine = current ? current + ' ' + word : word;
        if (ctx.measureText(testLine).width <= maxWidth) {
          current = testLine;
        } else {
          if (current) {
            lines.push(current);
          }
          // Jika satu kata lebih panjang dari maxWidth, potong aman
          if (ctx.measureText(word).width > maxWidth) {
            let chunk = '';
            for (let ch = 0; ch < word.length; ch++) {
              const testChunk = chunk + word[ch];
              if (ctx.measureText(testChunk).width > maxWidth && chunk) {
                lines.push(chunk);
                chunk = word[ch];
              } else {
                chunk = testChunk;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }

      if (current) {
        lines.push(current);
      }
    }

    if (maxLines && lines.length > maxLines) {
      const trimmed = lines.slice(0, maxLines);
      let last = trimmed[maxLines - 1];
      while (last.length > 3 && ctx.measureText(last + '…').width > maxWidth) {
        last = last.slice(0, -1);
      }
      trimmed[maxLines - 1] = last.trim() + '…';
      return trimmed;
    }

    return lines;
  }

  function drawDashedLine(ctx, x1, y, x2, color, dashPattern) {
    ctx.save();
    ctx.strokeStyle = color || '#D9CFAF';
    ctx.lineWidth = 2;
    ctx.setLineDash(dashPattern || [8, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawReceiptNotches(ctx, cardX, cardW, y, radius, bgColor, borderColor) {
    ctx.save();
    // Notch kiri
    ctx.beginPath();
    ctx.arc(cardX, y, radius, -Math.PI / 2, Math.PI / 2, false);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Notch kanan
    ctx.beginPath();
    ctx.arc(cardX + cardW, y, radius, Math.PI / 2, (Math.PI * 3) / 2, false);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  /* ==========================================================================
     8. STRUK PEMBAYARAN KAS .PNG (renderKasReceiptPng)
     ========================================================================== */

  /**
   * Menggambar struk pembayaran kas resolusi tinggi bertema putih kekuningan (#FAF7EE),
   * lengkap dengan kotak besar 4 Digit Kode Unik Portal Sigma bila tersedia.
   * @param {{ tx?: Object, guru?: Object, periodes?: string[], code4Once?: string, kop?: Object, bendahara?: Object|string }} opts
   * @returns {Promise<Blob>}
   */
  async function renderKasReceiptPng(opts) {
    const options = opts || {};
    const tx = options.tx || {};
    const guru = options.guru || {};
    const kop = normalizeKop(options.kop);
    const bendahara = normalizeSigner(options.bendahara, DEFAULT_SIGNERS.bendahara);
    const now = getNowWib();

    // Kumpulkan periode bulan dari parameter atau tx.kas_periodes_json
    let rawPeriodes = Array.isArray(options.periodes) ? options.periodes.slice() : [];
    if (rawPeriodes.length === 0 && tx.kas_periodes_json) {
      try {
        const parsed = typeof tx.kas_periodes_json === 'string'
          ? JSON.parse(tx.kas_periodes_json)
          : tx.kas_periodes_json;
        if (Array.isArray(parsed)) rawPeriodes = parsed;
      } catch (_err) {
        rawPeriodes = [];
      }
    }

    const periodLabels = rawPeriodes.map(formatKasMonthLabel);
    const periodText = periodLabels.length > 0 ? periodLabels.join(', ') : '-';

    const guruNama = String(guru.nama || guru.name || tx.guru_nama || '-').trim();
    const guruSekolah = String(guru.asal_sekolah || guru.sekolah || '-').trim();
    const guruNip = String(guru.nip || '').trim();
    const txId = String(tx.tx_id || 'TX-MANUAL').trim();
    const nominal = Math.round(Number(tx.nominal) || 0);
    const tanggalStr = tx.tanggal_wib ? fmtDateWib(tx.tanggal_wib) : now.formattedDate;
    const waktuStr = tx.waktu_wib ? String(tx.waktu_wib) + ' WIB' : now.timeHm + ' WIB';
    const keterangan = String(tx.keterangan || '').trim();
    const code4Once = options.code4Once ? String(options.code4Once).trim() : '';

    const assets = getAssets();
    const sigmaDataUrl = await imageToDataUrl(
      assets.LOGO_SIGMA || './assets/logo-sigma.png',
      (assets.FALLBACK_SVG && assets.FALLBACK_SVG.LOGO_SIGMA) || ''
    );
    let sigmaImg = null;
    if (sigmaDataUrl) {
      try {
        sigmaImg = await loadImageElement(sigmaDataUrl, false);
      } catch (_err) {
        sigmaImg = null;
      }
    }

    // Pengukuran tinggi dinamis terlebih dahulu
    const W = 720;
    const outerPad = 32;
    const cardX = outerPad;
    const cardW = W - outerPad * 2;
    const innerPad = 36;
    const contentW = cardW - innerPad * 2;
    const fontFamily = '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = W;
    measureCanvas.height = 100;
    const mCtx = measureCanvas.getContext('2d');

    mCtx.font = '600 22px ' + fontFamily;
    const periodLines = wrapCanvasText(mCtx, periodText, contentW - 24, 6);
    mCtx.font = '500 20px ' + fontFamily;
    const noteLines = keterangan ? wrapCanvasText(mCtx, keterangan, contentW - 24, 4) : [];

    // Kalkulasi tinggi dinamis minimal 1080px
    let estimatedH = 320; // header + logo + judul
    estimatedH += 250;    // detail info guru & tx
    if (guruNip) estimatedH += 36;
    estimatedH += 72 + periodLines.length * 30; // kotak bulan dibayar
    estimatedH += 155;    // kotak nominal
    if (code4Once) estimatedH += 220; // kotak besar 4 digit kode unik
    if (noteLines.length > 0) estimatedH += 46 + noteLines.length * 28;
    estimatedH += 185;    // footer bendahara & catatan digital

    const H = Math.max(1080, estimatedH + outerPad * 2);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 1. Latar belakang luar putih kekuningan hangat (#FAF7EE)
    ctx.fillStyle = '#FAF7EE';
    ctx.fillRect(0, 0, W, H);

    // 2. Kartu struk utama
    const cardY = outerPad;
    const cardH = H - outerPad * 2;
    ctx.save();
    ctx.shadowColor = 'rgba(4, 57, 62, 0.10)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 24, '#FFFDF7', '#E6DFCC', 2);
    ctx.restore();

    // 3. Header pita teal gelap #04393E di bagian atas kartu
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.clip();

    const headerH = 228;
    const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
    headerGrad.addColorStop(0, '#04393E');
    headerGrad.addColorStop(1, '#075158');
    ctx.fillStyle = headerGrad;
    ctx.fillRect(cardX, cardY, cardW, headerH);

    // Garis aksen emas #C99D4A di bawah header
    ctx.fillStyle = '#C99D4A';
    ctx.fillRect(cardX, cardY + headerH - 7, cardW, 7);
    ctx.restore();

    // Logo SIGMA R-2 dalam lingkaran/kotak lembut di tengah header
    const logoSize = 84;
    const logoX = W / 2 - logoSize / 2;
    const logoY = cardY + 24;
    fillRoundedRect(ctx, logoX - 8, logoY - 8, logoSize + 16, logoSize + 16, 20, '#FAF7EE', '#C99D4A', 2.5);
    if (sigmaImg) {
      ctx.drawImage(sigmaImg, logoX, logoY, logoSize, logoSize);
    }

    // Teks header organisasi & judul struk
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F7EED6';
    ctx.font = '800 24px ' + fontFamily;
    ctx.fillText('SIGMA R-2', W / 2, logoY + logoSize + 36);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = '600 16px ' + fontFamily;
    ctx.fillText(kop.line2.slice(0, 44), W / 2, logoY + logoSize + 60);

    ctx.fillStyle = '#EBD090';
    ctx.font = '700 15px ' + fontFamily;
    ctx.fillText(kop.line3.slice(0, 44), W / 2, logoY + logoSize + 82);

    let y = cardY + headerH + 34;

    // 4. Pill Judul Struk & Status LUNAS
    fillRoundedRect(ctx, W / 2 - 190, y - 24, 380, 42, 21, '#F7EED6', '#C99D4A', 1.5);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#04393E';
    ctx.font = '800 18px ' + fontFamily;
    ctx.fillText('BUKTI PEMBAYARAN UANG KAS', W / 2, y + 3);

    y += 42;
    drawDashedLine(ctx, cardX + innerPad, y, cardX + cardW - innerPad, '#D9CFAF', [8, 6]);
    drawReceiptNotches(ctx, cardX, cardW, y, 14, '#FAF7EE', '#E6DFCC');
    y += 38;

    // 5. Detail Transaksi (2 Kolom Label : Nilai)
    function drawKeyVal(label, value, valueColor, isBold) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#5B6B6B';
      ctx.font = '600 18px ' + fontFamily;
      ctx.fillText(label, cardX + innerPad, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = valueColor || '#162324';
      ctx.font = (isBold ? '800' : '700') + ' 19px ' + fontFamily;
      const valLines = wrapCanvasText(ctx, value, contentW * 0.62, 2);
      for (let i = 0; i < valLines.length; i++) {
        ctx.fillText(valLines[i], cardX + cardW - innerPad, y + i * 25);
      }
      y += Math.max(36, valLines.length * 25 + 12);
    }

    drawKeyVal('ID Transaksi', txId, '#04393E', true);
    drawKeyVal('Tanggal', tanggalStr, '#162324', false);
    drawKeyVal('Waktu Bayar', waktuStr, '#162324', false);
    drawKeyVal('Nama Guru', guruNama, '#04393E', true);
    drawKeyVal('Asal Sekolah', guruSekolah, '#162324', false);
    if (guruNip) {
      drawKeyVal('NIP', guruNip, '#5B6B6B', false);
    }

    y += 6;

    // 6. Kotak Bulan yang Dibayar
    const periodBoxH = 54 + Math.max(1, periodLines.length) * 30;
    fillRoundedRect(ctx, cardX + innerPad, y, contentW, periodBoxH, 14, '#F3EEDF', '#E6DFCC', 1.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5B6B6B';
    ctx.font = '700 15px ' + fontFamily;
    ctx.fillText('PERIODE BULAN DIBAYAR (' + rawPeriodes.length + ' BULAN)', cardX + innerPad + 18, y + 28);

    ctx.fillStyle = '#04393E';
    ctx.font = '700 20px ' + fontFamily;
    for (let i = 0; i < periodLines.length; i++) {
      ctx.fillText(periodLines[i], cardX + innerPad + 18, y + 58 + i * 28);
    }
    y += periodBoxH + 22;

    // 7. Kotak Nominal Pembayaran Besar + Lencana LUNAS
    const nomBoxH = 128;
    fillRoundedRect(ctx, cardX + innerPad, y, contentW, nomBoxH, 16, '#04393E', '#C99D4A', 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F7EED6';
    ctx.font = '700 16px ' + fontFamily;
    ctx.fillText('TOTAL PEMBAYARAN KAS', cardX + innerPad + 22, y + 34);

    // Lencana LUNAS di kanan atas kotak nominal
    fillRoundedRect(ctx, cardX + cardW - innerPad - 122, y + 14, 102, 32, 16, '#1E7E5A', '#6EE7B7', 1.5);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 15px ' + fontFamily;
    ctx.fillText('LUNAS', cardX + cardW - innerPad - 71, y + 35);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 44px ' + fontFamily;
    ctx.fillText(fmtRupiah(nominal), cardX + innerPad + 22, y + 96);

    y += nomBoxH + 24;

    // 8. Kotak Besar Menonjol 4 Digit Kode Unik Portal Sigma (jika baru di-generate/reset)
    if (code4Once) {
      const codeBoxH = 194;
      fillRoundedRect(ctx, cardX + innerPad, y, contentW, codeBoxH, 18, '#F7EED6', '#C99D4A', 3);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#7D5B1A';
      ctx.font = '800 16px ' + fontFamily;
      ctx.fillText('KODE UNIK AKSES PORTAL SIGMA (4 DIGIT)', W / 2, y + 34);

      // Kotak putih dalam untuk angka kode
      fillRoundedRect(ctx, cardX + innerPad + 56, y + 48, contentW - 112, 84, 14, '#FFFFFF', '#C99D4A', 2);

      const spacedCode = code4Once.split('').join('   ');
      ctx.fillStyle = '#04393E';
      ctx.font = '800 54px ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
      ctx.fillText(spacedCode, W / 2, y + 109);

      ctx.fillStyle = '#5B6B6B';
      ctx.font = '600 14px ' + fontFamily;
      ctx.fillText('Gunakan bersama nama Anda untuk login Portal Sigma. Jaga kerahasiaannya.', W / 2, y + 158);
      ctx.fillStyle = '#B83232';
      ctx.font = '700 13px ' + fontFamily;
      ctx.fillText('Kode ini hanya ditampilkan 1 kali pada saat pembuatan/reset.', W / 2, y + 178);

      y += codeBoxH + 22;
    }

    // 9. Keterangan opsional
    if (noteLines.length > 0) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#5B6B6B';
      ctx.font = '700 15px ' + fontFamily;
      ctx.fillText('Catatan:', cardX + innerPad, y + 10);
      ctx.fillStyle = '#162324';
      ctx.font = '500 18px ' + fontFamily;
      for (let i = 0; i < noteLines.length; i++) {
        ctx.fillText(noteLines[i], cardX + innerPad, y + 36 + i * 26);
      }
      y += 38 + noteLines.length * 26 + 12;
    }

    // 10. Footer Bendahara (ditempatkan rapi di bagian bawah kartu)
    const footerTop = Math.max(y + 10, cardY + cardH - 160);
    drawDashedLine(ctx, cardX + innerPad, footerTop, cardX + cardW - innerPad, '#D9CFAF', [8, 6]);
    drawReceiptNotches(ctx, cardX, cardW, footerTop, 14, '#FAF7EE', '#E6DFCC');

    ctx.textAlign = 'center';
    ctx.fillStyle = '#5B6B6B';
    ctx.font = '600 16px ' + fontFamily;
    ctx.fillText('Diterima & dicatat oleh ' + (bendahara ? bendahara.role : 'Bendahara') + ':', W / 2, footerTop + 36);

    ctx.fillStyle = '#04393E';
    ctx.font = '800 22px ' + fontFamily;
    ctx.fillText((bendahara && bendahara.name) || DEFAULT_SIGNERS.bendahara.name, W / 2, footerTop + 68);

    if (bendahara && bendahara.nip) {
      ctx.fillStyle = '#5B6B6B';
      ctx.font = '600 15px ' + fontFamily;
      ctx.fillText('NIP. ' + bendahara.nip, W / 2, footerTop + 92);
    }

    ctx.fillStyle = '#8C846E';
    ctx.font = '600 13px ' + fontFamily;
    ctx.fillText(
      'Bukti digital sah SIGMA R-2 • Dicetak ' + now.formattedDate + ' ' + now.timeHm + ' WIB',
      W / 2,
      cardY + cardH - 22
    );

    return canvasToPngBlob(canvas);
  }

  /* ==========================================================================
     9. RINGKASAN REKAP KEUANGAN GAYA STRUK .PNG (renderFinanceRecapPng)
     ========================================================================== */

  /**
   * Menggambar ringkasan laporan keuangan gaya struk berlatar putih kekuningan (#FAF7EE)
   * siap kirim via WhatsApp atau Email.
   * @param {{ title?: string, periodeLabel?: string, summary?: Object, topRows?: Array, kop?: Object, bendahara?: Object|string }} opts
   * @returns {Promise<Blob>}
   */
  async function renderFinanceRecapPng(opts) {
    const options = opts || {};
    const kop = normalizeKop(options.kop);
    const bendahara = normalizeSigner(options.bendahara, DEFAULT_SIGNERS.bendahara);
    const summary = options.summary || {};
    const topRows = Array.isArray(options.topRows) ? options.topRows.slice(0, 12) : [];
    const now = getNowWib();

    const titleText = String(options.title || 'RINGKASAN LAPORAN KEUANGAN').trim().toUpperCase();
    const periodeLabel = String(options.periodeLabel || 'Semua Periode').trim();

    const totalMasuk = Math.round(Number(summary.totalMasuk || summary.pemasukan || summary.totalIn || 0));
    const totalKeluar = Math.round(Number(summary.totalKeluar || summary.pengeluaran || summary.totalOut || 0));
    const saldoAkhir =
      summary.saldoAkhir !== undefined
        ? Math.round(Number(summary.saldoAkhir))
        : summary.saldo !== undefined
          ? Math.round(Number(summary.saldo))
          : totalMasuk - totalKeluar;
    const txCount = summary.txCount !== undefined ? Number(summary.txCount) : null;

    const assets = getAssets();
    const sigmaDataUrl = await imageToDataUrl(
      assets.LOGO_SIGMA || './assets/logo-sigma.png',
      (assets.FALLBACK_SVG && assets.FALLBACK_SVG.LOGO_SIGMA) || ''
    );
    let sigmaImg = null;
    if (sigmaDataUrl) {
      try {
        sigmaImg = await loadImageElement(sigmaDataUrl, false);
      } catch (_err) {
        sigmaImg = null;
      }
    }

    const W = 760;
    const outerPad = 32;
    const cardX = outerPad;
    const cardW = W - outerPad * 2;
    const innerPad = 36;
    const contentW = cardW - innerPad * 2;
    const fontFamily = '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';

    const rowsSectionH = topRows.length > 0 ? 78 + topRows.length * 46 : 86;
    const estimatedH = 216 + 108 + 258 + rowsSectionH + 178 + outerPad * 2;
    const H = Math.max(1020, estimatedH);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 1. Latar putih kekuningan hangat (#FAF7EE)
    ctx.fillStyle = '#FAF7EE';
    ctx.fillRect(0, 0, W, H);

    // 2. Kartu struk rekap
    const cardY = outerPad;
    const cardH = H - outerPad * 2;
    ctx.save();
    ctx.shadowColor = 'rgba(4, 57, 62, 0.10)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 24, '#FFFDF7', '#E6DFCC', 2);
    ctx.restore();

    // 3. Header Teal & Emas dengan Logo di kiri
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 24);
    ctx.clip();
    const headerH = 158;
    const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
    headerGrad.addColorStop(0, '#04393E');
    headerGrad.addColorStop(1, '#08545B');
    ctx.fillStyle = headerGrad;
    ctx.fillRect(cardX, cardY, cardW, headerH);
    ctx.fillStyle = '#C99D4A';
    ctx.fillRect(cardX, cardY + headerH - 7, cardW, 7);
    ctx.restore();

    const logoBox = 86;
    const logoX = cardX + innerPad;
    const logoY = cardY + 34;
    fillRoundedRect(ctx, logoX, logoY, logoBox, logoBox, 18, '#FAF7EE', '#C99D4A', 2);
    if (sigmaImg) {
      ctx.drawImage(sigmaImg, logoX + 7, logoY + 7, logoBox - 14, logoBox - 14);
    }

    const textStartX = logoX + logoBox + 20;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#EBD090';
    ctx.font = '800 15px ' + fontFamily;
    ctx.fillText('SIGMA R-2 • REKAP KEUANGAN', textStartX, cardY + 56);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 22px ' + fontFamily;
    const headTitleLines = wrapCanvasText(ctx, titleText, cardX + cardW - innerPad - textStartX, 2);
    for (let i = 0; i < headTitleLines.length; i++) {
      ctx.fillText(headTitleLines[i], textStartX, cardY + 86 + i * 28);
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = '600 15px ' + fontFamily;
    ctx.fillText(kop.line3.slice(0, 48), textStartX, cardY + 136);

    let y = cardY + headerH + 30;

    // 4. Bar Periode & Jumlah Transaksi
    fillRoundedRect(ctx, cardX + innerPad, y, contentW, 56, 14, '#F7EED6', '#E6DFCC', 1.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7D5B1A';
    ctx.font = '700 15px ' + fontFamily;
    ctx.fillText('PERIODE:', cardX + innerPad + 18, y + 34);

    ctx.fillStyle = '#04393E';
    ctx.font = '800 18px ' + fontFamily;
    ctx.fillText(periodeLabel.slice(0, 36), cardX + innerPad + 104, y + 34);

    if (txCount !== null && !isNaN(txCount)) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#5B6B6B';
      ctx.font = '700 15px ' + fontFamily;
      ctx.fillText(txCount + ' Transaksi', cardX + cardW - innerPad - 18, y + 34);
    }

    y += 78;

    // 5. Kartu Ringkasan Masuk & Keluar (2 Kolom)
    const halfGap = 16;
    const halfW = (contentW - halfGap) / 2;
    const kpiH = 104;

    // Pemasukan
    fillRoundedRect(ctx, cardX + innerPad, y, halfW, kpiH, 16, '#E6F5EE', 'rgba(30, 126, 90, 0.35)', 1.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#14593F';
    ctx.font = '700 15px ' + fontFamily;
    ctx.fillText('TOTAL PEMASUKAN', cardX + innerPad + 18, y + 34);
    ctx.fillStyle = '#1E7E5A';
    ctx.font = '800 28px ' + fontFamily;
    ctx.fillText(fmtRupiah(totalMasuk), cardX + innerPad + 18, y + 78);

    // Pengeluaran
    const rightCardX = cardX + innerPad + halfW + halfGap;
    fillRoundedRect(ctx, rightCardX, y, halfW, kpiH, 16, '#FCEAEA', 'rgba(184, 50, 50, 0.30)', 1.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#871F1F';
    ctx.font = '700 15px ' + fontFamily;
    ctx.fillText('TOTAL PENGELUARAN', rightCardX + 18, y + 34);
    ctx.fillStyle = '#B83232';
    ctx.font = '800 28px ' + fontFamily;
    ctx.fillText(fmtRupiah(totalKeluar), rightCardX + 18, y + 78);

    y += kpiH + 16;

    // 6. Kotak Saldo Akhir (Full Width Teal + Emas)
    const saldoH = 114;
    fillRoundedRect(ctx, cardX + innerPad, y, contentW, saldoH, 16, '#04393E', '#C99D4A', 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F7EED6';
    ctx.font = '700 16px ' + fontFamily;
    ctx.fillText('SALDO AKHIR KAS', cardX + innerPad + 22, y + 36);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 40px ' + fontFamily;
    ctx.fillText(fmtRupiah(saldoAkhir), cardX + innerPad + 22, y + 88);

    if (summary.kasLunasCount !== undefined || summary.kasBelumCount !== undefined) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#EBD090';
      ctx.font = '700 15px ' + fontFamily;
      const kasInfo =
        'Kas Lunas: ' + (summary.kasLunasCount || 0) +
        (summary.kasBelumCount !== undefined ? ' • Belum: ' + summary.kasBelumCount : '');
      ctx.fillText(kasInfo, cardX + cardW - innerPad - 22, y + 36);
    }

    y += saldoH + 28;
    drawDashedLine(ctx, cardX + innerPad, y, cardX + cardW - innerPad, '#D9CFAF', [8, 6]);
    drawReceiptNotches(ctx, cardX, cardW, y, 14, '#FAF7EE', '#E6DFCC');
    y += 34;

    // 7. Rincian Kategori Utama
    ctx.textAlign = 'left';
    ctx.fillStyle = '#04393E';
    ctx.font = '800 18px ' + fontFamily;
    ctx.fillText('RINCIAN KATEGORI UTAMA', cardX + innerPad, y);
    y += 22;

    if (topRows.length === 0) {
      fillRoundedRect(ctx, cardX + innerPad, y, contentW, 56, 12, '#F3EEDF', '#E6DFCC', 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#5B6B6B';
      ctx.font = '600 16px ' + fontFamily;
      ctx.fillText('Belum ada rincian transaksi pada periode ini.', W / 2, y + 34);
      y += 72;
    } else {
      for (let i = 0; i < topRows.length; i++) {
        const row = topRows[i] || {};
        const label = String(row.kategori || row.label || row.name || ('Kategori ' + (i + 1)));
        const tipe = String(row.tipe || '').toUpperCase();
        const amount = Math.round(Number(row.nominal !== undefined ? row.nominal : (row.total || 0)));
        const count = row.count !== undefined ? ' (' + row.count + 'x)' : '';

        // Latar baris selang-seling halus
        if (i % 2 === 0) {
          fillRoundedRect(ctx, cardX + innerPad, y, contentW, 42, 8, '#F7F3E6', null, 0);
        }

        // Indikator warna tipe
        const dotColor = tipe === 'KELUAR' ? '#B83232' : tipe === 'MASUK' ? '#1E7E5A' : '#C99D4A';
        ctx.beginPath();
        ctx.arc(cardX + innerPad + 16, y + 21, 5, 0, Math.PI * 2);
        ctx.fillStyle = dotColor;
        ctx.fill();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#162324';
        ctx.font = '600 17px ' + fontFamily;
        ctx.fillText((label + count).slice(0, 34), cardX + innerPad + 32, y + 27);

        ctx.textAlign = 'right';
        ctx.fillStyle = tipe === 'KELUAR' ? '#B83232' : tipe === 'MASUK' ? '#1E7E5A' : '#04393E';
        ctx.font = '800 18px ' + fontFamily;
        const prefix = tipe === 'KELUAR' ? '- ' : tipe === 'MASUK' ? '+ ' : '';
        ctx.fillText(prefix + fmtRupiah(Math.abs(amount)), cardX + cardW - innerPad - 14, y + 27);

        y += 46;
      }
    }

    // 8. Footer Bendahara & Timestamp
    const footerTop = Math.max(y + 18, cardY + cardH - 148);
    drawDashedLine(ctx, cardX + innerPad, footerTop, cardX + cardW - innerPad, '#D9CFAF', [8, 6]);
    drawReceiptNotches(ctx, cardX, cardW, footerTop, 14, '#FAF7EE', '#E6DFCC');

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5B6B6B';
    ctx.font = '600 15px ' + fontFamily;
    ctx.fillText((bendahara ? bendahara.role : 'Bendahara') + ' MGMP Matematika Rayon 2', cardX + innerPad, footerTop + 38);

    ctx.fillStyle = '#04393E';
    ctx.font = '800 21px ' + fontFamily;
    ctx.fillText((bendahara && bendahara.name) || DEFAULT_SIGNERS.bendahara.name, cardX + innerPad, footerTop + 68);

    if (bendahara && bendahara.nip) {
      ctx.fillStyle = '#5B6B6B';
      ctx.font = '600 14px ' + fontFamily;
      ctx.fillText('NIP. ' + bendahara.nip, cardX + innerPad, footerTop + 92);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = '#5B6B6B';
    ctx.font = '600 14px ' + fontFamily;
    ctx.fillText('Dicetak via SIGMA R-2', cardX + cardW - innerPad, footerTop + 56);
    ctx.fillStyle = '#04393E';
    ctx.font = '700 15px ' + fontFamily;
    ctx.fillText(now.formattedDate + ' • ' + now.timeHm + ' WIB', cardX + cardW - innerPad, footerTop + 80);

    return canvasToPngBlob(canvas);
  }

  /* ==========================================================================
     10. FOTO GALERI VIGNETTE 3:4 PORTRAIT (renderGalleryVignettePng)
     ========================================================================== */

  function drawMiniClockIcon(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.55);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + r * 0.45, cy + r * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  function drawMiniPinIcon(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.25, r * 0.65, Math.PI, 0, false);
    ctx.lineTo(cx, cy + r);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.25, r * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  /**
   * Menggambar foto presensi tepat rasio 3:4 (900 x 1200 px) dengan efek vignette gradasi
   * gelap estetik, judul "Sigma Rayon 2", nama kegiatan, nama guru, waktu WIB & lokasi.
   * @param {{ photoUrl: string, activityName?: string, timestampText?: string, locationText?: string, guruNama?: string }} opts
   * @returns {Promise<Blob>}
   */
  async function renderGalleryVignettePng(opts) {
    const options = opts || {};
    const W = 900;
    const H = 1200; // Rasio tepat 3:4 portrait
    const fontFamily = '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';

    const activityName = String(options.activityName || 'Kegiatan MGMP Matematika').trim();
    const guruNama = String(options.guruNama || '').trim();
    const timestampText = String(options.timestampText || (getNowWib().formattedDate + ' • ' + getNowWib().formattedTime)).trim();
    const locationText = String(options.locationText || 'Rayon 2 Kabupaten Pandeglang').trim();

    const assets = getAssets();
    const [photoDataUrl, sigmaDataUrl] = await Promise.all([
      options.photoUrl ? imageToDataUrl(options.photoUrl, '') : Promise.resolve(''),
      imageToDataUrl(
        assets.LOGO_SIGMA || './assets/logo-sigma.png',
        (assets.FALLBACK_SVG && assets.FALLBACK_SVG.LOGO_SIGMA) || ''
      )
    ]);

    let photoImg = null;
    if (photoDataUrl) {
      try {
        photoImg = await loadImageElement(photoDataUrl, false);
      } catch (_err) {
        photoImg = null;
      }
    }

    // Jangan diam-diam menghasilkan kartu tanpa foto: beri tahu pengguna agar bisa mencoba lagi.
    if (options.photoUrl && !photoImg) {
      throw new Error(
        'Foto presensi tidak dapat dimuat untuk diunduh (kemungkinan izin akses Google Drive/CORS atau koneksi terputus). Coba lagi.'
      );
    }

    let sigmaImg = null;
    if (sigmaDataUrl) {
      try {
        sigmaImg = await loadImageElement(sigmaDataUrl, false);
      } catch (_err) {
        sigmaImg = null;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 1. Gambar foto utama dengan teknik object-fit: cover (crop tengah rasio 3:4)
    if (photoImg) {
      const iw = photoImg.naturalWidth || photoImg.width;
      const ih = photoImg.naturalHeight || photoImg.height;
      const targetRatio = W / H;
      const imgRatio = iw / ih;

      let sx = 0;
      let sy = 0;
      let sw = iw;
      let sh = ih;

      if (imgRatio > targetRatio) {
        sh = ih;
        sw = ih * targetRatio;
        sx = (iw - sw) / 2;
      } else {
        sw = iw;
        sh = iw / targetRatio;
        sy = (ih - sh) / 2;
      }

      ctx.drawImage(photoImg, sx, sy, sw, sh, 0, 0, W, H);
    } else {
      // Fallback latar elegan bila foto eksternal gagal dimuat karena CORS
      const fallbackBg = ctx.createLinearGradient(0, 0, W, H);
      fallbackBg.addColorStop(0, '#04393E');
      fallbackBg.addColorStop(0.55, '#0A4E54');
      fallbackBg.addColorStop(1, '#021F22');
      ctx.fillStyle = fallbackBg;
      ctx.fillRect(0, 0, W, H);

      if (sigmaImg) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.drawImage(sigmaImg, W / 2 - 160, H / 2 - 220, 320, 320);
        ctx.restore();
      }
    }

    // 2. Efek Vignette Radial di sekeliling tepi foto
    const radialGrad = ctx.createRadialGradient(W / 2, H * 0.42, W * 0.25, W / 2, H * 0.5, H * 0.72);
    radialGrad.addColorStop(0, 'rgba(4, 24, 26, 0)');
    radialGrad.addColorStop(0.68, 'rgba(4, 24, 26, 0.18)');
    radialGrad.addColorStop(1, 'rgba(2, 18, 20, 0.62)');
    ctx.fillStyle = radialGrad;
    ctx.fillRect(0, 0, W, H);

    // 3. Gradasi gelap lembut di sisi atas (untuk badge identitas)
    const topGrad = ctx.createLinearGradient(0, 0, 0, 260);
    topGrad.addColorStop(0, 'rgba(4, 30, 33, 0.68)');
    topGrad.addColorStop(1, 'rgba(4, 30, 33, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 260);

    // 4. Gradasi gelap dramatis di bagian bawah agar tipografi tajam & kontras
    const bottomGrad = ctx.createLinearGradient(0, H * 0.50, 0, H);
    bottomGrad.addColorStop(0, 'rgba(4, 24, 26, 0)');
    bottomGrad.addColorStop(0.38, 'rgba(4, 24, 26, 0.58)');
    bottomGrad.addColorStop(0.75, 'rgba(2, 22, 25, 0.88)');
    bottomGrad.addColorStop(1, 'rgba(2, 16, 18, 0.96)');
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(0, H * 0.50, W, H * 0.50);

    // 5. Bingkai halus tipis emas di bagian dalam
    ctx.save();
    drawRoundedRectPath(ctx, 26, 26, W - 52, H - 52, 22);
    ctx.strokeStyle = 'rgba(201, 157, 74, 0.38)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 6. Badge Logo SIGMA R-2 di pojok kiri atas
    const padX = 56;
    const pillY = 54;
    fillRoundedRect(ctx, padX, pillY, 316, 62, 31, 'rgba(4, 57, 62, 0.78)', 'rgba(201, 157, 74, 0.7)', 1.8);
    if (sigmaImg) {
      fillRoundedRect(ctx, padX + 9, pillY + 9, 44, 44, 22, '#FAF7EE', null, 0);
      ctx.drawImage(sigmaImg, padX + 13, pillY + 13, 36, 36);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F7EED6';
    ctx.font = '800 18px ' + fontFamily;
    ctx.fillText('SIGMA R-2', padX + 66, pillY + 30);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = '600 13px ' + fontFamily;
    ctx.fillText('MGMP MATEMATIKA PANDEGLANG', padX + 66, pillY + 48);

    // 7. Blok Tipografi Bawah (diukur dari bawah ke atas agar selalu proporsional)
    const maxTextW = W - padX * 2;
    ctx.font = '800 40px ' + fontFamily;
    const actLines = wrapCanvasText(ctx, activityName, maxTextW, 2);

    ctx.font = '600 22px ' + fontFamily;
    const locLines = wrapCanvasText(ctx, locationText, maxTextW - 38, 2);

    let cursorY = H - 62;

    // Baris Lokasi
    const locBlockH = Math.max(1, locLines.length) * 30;
    const locStartY = cursorY - locBlockH + 22;
    drawMiniPinIcon(ctx, padX + 12, locStartY - 6, 10, '#C99D4A');
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
    ctx.font = '600 22px ' + fontFamily;
    for (let i = 0; i < locLines.length; i++) {
      ctx.fillText(locLines[i], padX + 34, locStartY + i * 30);
    }
    cursorY = locStartY - 22;

    // Baris Waktu WIB
    drawMiniClockIcon(ctx, padX + 12, cursorY - 7, 10, '#C99D4A');
    ctx.fillStyle = 'rgba(247, 238, 214, 0.95)';
    ctx.font = '700 22px ' + fontFamily;
    ctx.fillText(timestampText, padX + 34, cursorY);
    cursorY -= 38;

    // Garis tipis pemisah emas
    ctx.fillStyle = 'rgba(201, 157, 74, 0.45)';
    ctx.fillRect(padX, cursorY, maxTextW, 1.5);
    cursorY -= 26;

    // Nama Guru (jika ada)
    if (guruNama) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 29px ' + fontFamily;
      const guruLines = wrapCanvasText(ctx, guruNama, maxTextW, 1);
      ctx.fillText(guruLines[0] || guruNama, padX, cursorY);
      cursorY -= 44;
    }

    // Nama Kegiatan
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 40px ' + fontFamily;
    for (let i = actLines.length - 1; i >= 0; i--) {
      ctx.fillText(actLines[i], padX, cursorY);
      cursorY -= 48;
    }

    // Judul Resmi: "Sigma Rayon 2" + Aksen bar emas di atasnya
    cursorY -= 4;
    ctx.fillStyle = '#E5BE6E';
    ctx.font = '800 28px ' + fontFamily;
    ctx.fillText('Sigma Rayon 2', padX, cursorY);

    fillRoundedRect(ctx, padX, cursorY - 40, 68, 6, 3, '#C99D4A', null, 0);

    return canvasToPngBlob(canvas);
  }

  /* ==========================================================================
     11. UNDUH LANGSUNG & BAGIKAN (downloadBlob, shareOrDownload)
     ========================================================================== */

  /**
   * Mengunduh objek Blob secara langsung sebagai file.
   * @param {Blob} blob
   * @param {string} filename
   */
  function downloadBlob(blob, filename) {
    if (!(blob instanceof Blob)) {
      throw new Error('Parameter blob tidak valid untuk diunduh.');
    }

    const safeName = sanitizeFilename(filename || 'berkas-sigma-r2');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);

    try {
      link.click();
    } finally {
      setTimeout(function () {
        if (link.parentNode) link.parentNode.removeChild(link);
        URL.revokeObjectURL(url);
      }, 1500);
    }

    return true;
  }

  function openShareFallbackModal(blob, filename, shareText) {
    return new Promise(function (resolve) {
      const text = String(shareText || ('Terlampir berkas ' + filename + ' dari SIGMA R-2.')).trim();
      const waHref = 'https://wa.me/?text=' + encodeURIComponent(text);
      const mailHref =
        'mailto:?subject=' +
        encodeURIComponent('SIGMA R-2 — ' + filename) +
        '&body=' +
        encodeURIComponent(text + '\n\n(Silakan lampirkan file "' + filename + '" yang baru saja terunduh di perangkat Anda.)');

      const backdrop = document.createElement('div');
      backdrop.className = 'sheet-backdrop';

      const modal = document.createElement('div');
      modal.className = 'modal-dialog';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'Bagikan Berkas');

      modal.innerHTML =
        '<div class="sheet-header">' +
          '<div class="sheet-title">Berkas Berhasil Diunduh</div>' +
          '<button type="button" class="btn btn-ghost btn-icon" data-share-close aria-label="Tutup">&times;</button>' +
        '</div>' +
        '<div class="sheet-body">' +
          '<p style="margin-bottom:10px;color:var(--text-main);">' +
            'File <strong>' + esc(filename) + '</strong> sudah tersimpan di perangkat Anda. ' +
            'Browser ini belum mendukung berbagi file secara langsung, silakan lanjutkan melalui WhatsApp atau Email lalu lampirkan file tersebut.' +
          '</p>' +
          '<div class="btn-group" style="flex-direction:column;">' +
            '<a class="btn btn-ok-soft btn-block" href="' + esc(waHref) + '" target="_blank" rel="noopener noreferrer" data-share-wa>' +
              'Buka WhatsApp' +
            '</a>' +
            '<a class="btn btn-outline btn-block" href="' + esc(mailHref) + '" data-share-mail>' +
              'Kirim via Email' +
            '</a>' +
            '<button type="button" class="btn btn-secondary btn-block" data-share-redownload>' +
              'Unduh Ulang File' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="sheet-footer">' +
          '<button type="button" class="btn btn-primary" data-share-close>Selesai</button>' +
        '</div>';

      document.body.appendChild(backdrop);
      document.body.appendChild(modal);

      requestAnimationFrame(function () {
        backdrop.classList.add('is-open');
        modal.classList.add('is-open');
      });

      let settled = false;
      function closeModal(via) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        backdrop.classList.remove('is-open');
        modal.classList.remove('is-open');
        setTimeout(function () {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
          if (modal.parentNode) modal.parentNode.removeChild(modal);
        }, 230);
        resolve({ shared: false, downloaded: true, fallbackVia: via || 'download' });
      }

      function onKeyDown(ev) {
        if (ev.key === 'Escape') closeModal('close');
      }

      document.addEventListener('keydown', onKeyDown);
      backdrop.addEventListener('click', function () {
        closeModal('backdrop');
      });

      const closeBtns = modal.querySelectorAll('[data-share-close]');
      for (let i = 0; i < closeBtns.length; i++) {
        closeBtns[i].addEventListener('click', function () {
          sfx('click');
          closeModal('close');
        });
      }

      const redlBtn = modal.querySelector('[data-share-redownload]');
      if (redlBtn) {
        redlBtn.addEventListener('click', function () {
          sfx('click');
          downloadBlob(blob, filename);
          notify('Mengunduh ulang ' + filename + '...', 'ok', 2200);
        });
      }

      const waBtn = modal.querySelector('[data-share-wa]');
      if (waBtn) {
        waBtn.addEventListener('click', function () {
          sfx('click');
        });
      }

      const mailBtn = modal.querySelector('[data-share-mail]');
      if (mailBtn) {
        mailBtn.addEventListener('click', function () {
          sfx('click');
        });
      }
    });
  }

  /**
   * Membagikan file via Web Share API jika perangkat mendukung (HP Android/iOS modern).
   * Jika tidak didukung, otomatis mengunduh file dan menampilkan opsi WhatsApp / Email.
   * @param {Blob} blob
   * @param {string} filename
   * @param {string} [shareText]
   */
  async function shareOrDownload(blob, filename, shareText) {
    if (!(blob instanceof Blob)) {
      throw new Error('Parameter blob tidak valid untuk dibagikan.');
    }

    const safeName = sanitizeFilename(filename || 'berkas-sigma-r2');
    const text = String(shareText || '').trim();

    // 1. Coba Web Share API dengan dukungan file
    if (typeof navigator.share === 'function' && typeof File === 'function') {
      try {
        const file = new File([blob], safeName, {
          type: blob.type || 'application/octet-stream'
        });

        const canShareFile =
          typeof navigator.canShare === 'function'
            ? navigator.canShare({ files: [file] })
            : false;

        if (canShareFile) {
          await navigator.share({
            files: [file],
            title: safeName,
            text: text || undefined
          });
          sfx('ok');
          return { shared: true, downloaded: false, filename: safeName };
        }
      } catch (err) {
        // Pengguna membatalkan dialog share native -> tidak perlu dianggap error
        if (err && err.name === 'AbortError') {
          return { shared: false, cancelled: true, downloaded: false, filename: safeName };
        }
        // Error lain -> lanjut ke fallback unduh + opsi WA/Email
      }
    }

    // 2. Fallback: langsung unduh file + tampilkan opsi WhatsApp & Email
    downloadBlob(blob, safeName);
    sfx('ok');
    notify('File ' + safeName + ' berhasil diunduh.', 'ok', 2800);
    return openShareFallbackModal(blob, safeName, text);
  }

  /* ==========================================================================
     12. EKSPOR TUNGGAL: window.AppExport
     ========================================================================== */

  global.AppExport = {
    // Helper Logo, Kop Resmi & Tanda Tangan
    imageToDataUrl: imageToDataUrl,
    buildKopHtml: buildKopHtml,
    buildSignatureHtml: buildSignatureHtml,

    // Cetak & Ekspor Dokumen
    printA4: printA4,
    downloadDoc: downloadDoc,
    downloadExcel: downloadExcel,

    // Generator Grafis Canvas Resolusi Tinggi (.png)
    renderKasReceiptPng: renderKasReceiptPng,
    renderFinanceRecapPng: renderFinanceRecapPng,
    renderGalleryVignettePng: renderGalleryVignettePng,

    // Unduh & Bagikan
    downloadBlob: downloadBlob,
    shareOrDownload: shareOrDownload
  };
})(window);