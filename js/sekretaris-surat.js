/**
 * ============================================================================
 * SIGMA R-2 — MODUL ADMINISTRASI PERSURATAN (TAB 1: SURAT)
 * Terhubung ke sekretaris.html melalui window.SekretarisApp
 * Fitur:
 *  - Pembuat Surat Langsung (Nomor otomatis, Toolbar Rich Text contenteditable,
 *    Template Cepat Undangan/Edaran/Tugas, Auto-Save Draf localStorage)
 *  - Pratinjau & Cetak/Unduh PDF A4 serta DOCX via DocEngine
 *  - Modal Arsipkan Surat (Upload PDF/Gambar atau Scan Kamera dengan filter
 *    kontras dokumen otomatis ke Google Drive folder "Surat")
 *  - Tombol & Modal Arsip Surat Lengkap (Tab Surat Keluar & Surat Masuk)
 * ============================================================================
 */
(function () {
  "use strict";

  const DRAFT_STORAGE_KEY = "sigma_surat_draft";
  let currentFilter = "semua";
  let activeDetailSuratId = "";
  let fullArchiveSubTab = "keluar";
  let cameraStream = null;
  let scannedFileBlob = null;
  let draftSaveTimer = null;

  // ==========================================================================
  // HELPER ROMAWI & PENOMORAN SURAT OTOMATIS
  // ==========================================================================
  function toRomanMonth(month1to12) {
    const romans = [
      "I", "II", "III", "IV", "V", "VI",
      "VII", "VIII", "IX", "X", "XI", "XII"
    ];
    return romans[Math.max(0, Math.min(11, Number(month1to12) - 1))] || "I";
  }

  function generateNextNomorSurat(dateStr) {
    const app = window.SekretarisApp;
    const store = app ? app.getStore() : { Surat: [], Pengaturan: [] };
    const settings = app ? app.getSettingsMap() : {};

    let maxSeq = 0;

    // Cek dari Pengaturan jika ada nomor_surat_terakhir
    if (settings.nomor_surat_terakhir) {
      const mSet = /^(\d+)/.exec(String(settings.nomor_surat_terakhir).trim());
      if (mSet) {
        maxSeq = Math.max(maxSeq, parseInt(mSet[1], 10));
      }
    }

    // Cek seluruh Surat Keluar di sheet Surat
    (store.Surat || []).forEach((s) => {
      if (String(s.jenis || "").toLowerCase() === "masuk") return;
      const m = /^(\d+)/.exec(String(s.nomor_surat || "").trim());
      if (m) {
        const num = parseInt(m[1], 10);
        if (!isNaN(num) && num > maxSeq) maxSeq = num;
      }
    });

    const nextSeq = String(maxSeq + 1).padStart(3, "0");
    const targetDate = dateStr ? new Date(dateStr) : new Date();
    const validDate = isNaN(targetDate.getTime()) ? new Date() : targetDate;
    const monthRoman = toRomanMonth(validDate.getMonth() + 1);
    const year = validDate.getFullYear();

    return `${nextSeq}/MGMP-MAT.R2/${monthRoman}/${year}`;
  }

  // ==========================================================================
  // TEMPLATE CEPAT ISI SURAT (UNDANGAN / EDARAN / TUGAS)
  // ==========================================================================
  function getSuratTemplateHTML(templateKey, perihal, tujuan, tanggalStr) {
    const app = window.SekretarisApp;
    const settings = app ? app.getSettingsMap() : {};
    const tglFormatted = app ? app.formatTanggalIndo(tanggalStr) : tanggalStr;
    const lokasi = SigmaUtils.escapeHTML(settings.lokasi_nama || "SMPN 1 Mekarjaya");
    const kegiatan = SigmaUtils.escapeHTML(settings.kegiatan_aktif || perihal || "Pertemuan Rutin MGMP Matematika Rayon 2");
    const tujuanSafe = SigmaUtils.escapeHTML(tujuan || "Bapak/Ibu Guru Mata Pelajaran Matematika SMP Rayon 2");

    if (templateKey === "undangan") {
      return `
        <p>Kepada Yth.<br><strong>${tujuanSafe}</strong><br>di Tempat</p>
        <p><em>Assalamu'alaikum Warahmatullahi Wabarakatuh.</em></p>
        <p style="text-align:justify;">Dengan hormat, dalam rangka meningkatkan kompetensi profesional dan koordinasi program kerja Musyawarah Guru Mata Pelajaran (MGMP) Matematika SMP Rayon 2 Kabupaten Pandeglang, kami mengundang Bapak/Ibu untuk hadir pada kegiatan <strong>${kegiatan}</strong> yang insya Allah akan dilaksanakan pada:</p>
        <table style="width:100%; border-collapse:collapse; margin:8px 0 12px 16px;">
          <tr><td style="width:130px; padding:2px 0;">Hari, Tanggal</td><td>: ${SigmaUtils.escapeHTML(tglFormatted)}</td></tr>
          <tr><td style="padding:2px 0;">Waktu</td><td>: Pukul 08.30 WIB s.d. Selesai</td></tr>
          <tr><td style="padding:2px 0;">Tempat</td><td>: ${lokasi}</td></tr>
          <tr><td style="padding:2px 0;">Acara</td><td>: ${kegiatan}</td></tr>
        </table>
        <p style="text-align:justify;">Mengingat pentingnya acara tersebut, dimohon Bapak/Ibu dapat hadir tepat pada waktunya. Demikian undangan ini kami sampaikan, atas perhatian dan kehadirannya kami ucapkan terima kasih.</p>
        <p><em>Wassalamu'alaikum Warahmatullahi Wabarakatuh.</em></p>
      `.trim();
    }

    if (templateKey === "edaran" || templateKey === "pemberitahuan") {
      return `
        <p>Kepada Yth.<br><strong>${tujuanSafe}</strong><br>di Tempat</p>
        <p><em>Assalamu'alaikum Warahmatullahi Wabarakatuh.</em></p>
        <p style="text-align:justify;">Dengan hormat, berdasarkan hasil musyawarah pengurus MGMP Matematika SMP Rayon 2 Kabupaten Pandeglang, bersama ini kami sampaikan pemberitahuan resmi kepada seluruh anggota sebagai berikut:</p>
        <ol style="margin:8px 0 12px 20px; text-align:justify;">
          <li>Seluruh anggota diharapkan berpartisipasi aktif dalam program kerja dan kegiatan rutin MGMP Matematika Rayon 2.</li>
          <li>Administrasi kegiatan, perangkat ajar, dan transparansi kas dapat diakses secara langsung melalui layanan <strong>Portal SIGMA R-2</strong>.</li>
          <li>Informasi lebih lanjut dapat dikoordinasikan melalui pengurus MGMP Rayon 2.</li>
        </ol>
        <p style="text-align:justify;">Demikian surat edaran/pemberitahuan ini disampaikan untuk menjadi perhatian dan dilaksanakan sebagaimana mestinya. Atas kerja sama Bapak/Ibu kami ucapkan terima kasih.</p>
        <p><em>Wassalamu'alaikum Warahmatullahi Wabarakatuh.</em></p>
      `.trim();
    }

    if (templateKey === "tugas") {
      return `
        <p style="text-align:justify;">Yang bertanda tangan di bawah ini, Pengurus Musyawarah Guru Mata Pelajaran (MGMP) Matematika SMP Rayon 2 Kabupaten Pandeglang, memberikan tugas kepada:</p>
        <table style="width:100%; border-collapse:collapse; margin:8px 0 12px 16px;">
          <tr><td style="width:130px; padding:2px 0;">Nama / Delegasi</td><td>: <strong>${tujuanSafe}</strong></td></tr>
          <tr><td style="padding:2px 0;">Jabatan</td><td>: Pengurus / Anggota MGMP Matematika Rayon 2</td></tr>
          <tr><td style="padding:2px 0;">Unit Kerja</td><td>: SMP Rayon 2 Kabupaten Pandeglang</td></tr>
        </table>
        <p style="text-align:justify;">Untuk melaksanakan tugas mewakili MGMP Matematika SMP Rayon 2 dalam kegiatan <strong>${SigmaUtils.escapeHTML(perihal || kegiatan)}</strong> pada tanggal ${SigmaUtils.escapeHTML(tglFormatted)} bertempat di ${lokasi}.</p>
        <p style="text-align:justify;">Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab dan melaporkan hasilnya kepada pengurus MGMP.</p>
      `.trim();
    }

    return "";
  }

  // ==========================================================================
  // INJEKSI TOOLBAR CONTENTEDITABLE, DRAF AUTO-SAVE & MODAL ARSIP/SCANNER
  // ==========================================================================
  function injectRichEditorAndArchiveUI() {
    // 1. Ubah opsi template di #surat-template-select agar sesuai Undangan / Edaran / Tugas
    const tplSelect = document.getElementById("surat-template-select");
    if (tplSelect) {
      tplSelect.innerHTML = `
        <option value="">-- Pilih Template Cepat (Opsional) --</option>
        <option value="undangan">Template Undangan Kegiatan</option>
        <option value="edaran">Template Surat Edaran / Pemberitahuan</option>
        <option value="tugas">Template Surat Tugas / Delegasi</option>
      `;
    }

    // 2. Bangun Editor contenteditable + Toolbar Fungsional + Indikator Draf
    const textareaEl = document.getElementById("surat-isi-html");
    if (textareaEl && !document.getElementById("surat-wysiwyg-wrap")) {
      textareaEl.style.display = "none";

      const editorWrap = document.createElement("div");
      editorWrap.id = "surat-wysiwyg-wrap";
      editorWrap.style.cssText =
        "border:1px solid var(--border); border-radius:var(--radius-sm); background:#FFFFFF; overflow:hidden;";

      editorWrap.innerHTML = `
        <div id="surat-editor-toolbar" style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; padding:6px 8px; background:var(--surface-warm); border-bottom:1px solid var(--border);">
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="bold" title="Tebal (Bold)" style="padding:4px 8px; min-width:30px; font-weight:800;">B</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="italic" title="Miring (Italic)" style="padding:4px 8px; min-width:30px; font-style:italic; font-family:serif;">I</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="underline" title="Garis Bawah (Underline)" style="padding:4px 8px; min-width:30px; text-decoration:underline;">U</button>
          <span style="width:1px; height:18px; background:var(--border); margin:0 2px;"></span>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="justifyLeft" title="Rata Kiri" style="padding:4px 7px; font-size:0.75rem;">Kiri</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="justifyCenter" title="Rata Tengah" style="padding:4px 7px; font-size:0.75rem;">Tengah</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="justifyRight" title="Rata Kanan" style="padding:4px 7px; font-size:0.75rem;">Kanan</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="justifyFull" title="Rata Kiri-Kanan (Justify)" style="padding:4px 7px; font-size:0.75rem;">Justify</button>
          <span style="width:1px; height:18px; background:var(--border); margin:0 2px;"></span>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="insertUnorderedList" title="Daftar Poin (Bullet)" style="padding:4px 7px; font-size:0.75rem;">&bull; List</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cmd="insertOrderedList" title="Daftar Bernomor" style="padding:4px 7px; font-size:0.75rem;">1. List</button>
          <span id="surat-draft-indicator" style="margin-left:auto; font-size:0.72rem; color:var(--muted); font-weight:600;"></span>
        </div>
        <div
          id="surat-editor-wysiwyg"
          contenteditable="true"
          style="min-height:190px; max-height:340px; overflow-y:auto; padding:12px; font-size:0.94rem; line-height:1.6; color:var(--text); outline:none;"
        ></div>
      `;

      textareaEl.parentNode.insertBefore(editorWrap, textareaEl);

      const wysiwyg = document.getElementById("surat-editor-wysiwyg");

      // Binding tombol toolbar
      editorWrap.querySelectorAll("[data-cmd]").forEach((cmdBtn) => {
        cmdBtn.addEventListener("mousedown", (e) => {
          e.preventDefault(); // Jaga fokus tetap di editor
        });
        cmdBtn.addEventListener("click", () => {
          const cmd = cmdBtn.getAttribute("data-cmd");
          wysiwyg.focus();
          document.execCommand(cmd, false, null);
          syncWysiwygToTextareaAndDraft();
        });
      });

      wysiwyg.addEventListener("input", () => {
        syncWysiwygToTextareaAndDraft();
      });
    }

    // 3. Tambahkan Bar Aksi Cepat di #tab-surat (Arsipkan Upload/Scan) & Tombol "Arsip Surat" di bagian bawah
    const tabSurat = document.getElementById("tab-surat");
    if (tabSurat && !document.getElementById("surat-quick-actions-bar")) {
      const filterChips = document.getElementById("surat-filter-chips");
      const quickBar = document.createElement("div");
      quickBar.id = "surat-quick-actions-bar";
      quickBar.style.cssText = "display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap;";
      quickBar.innerHTML = `
        <button type="button" id="btn-open-buat-surat-inline" class="btn btn-primary btn-sm" style="flex:1; min-width:140px;">
          + Buat Surat Resmi
        </button>
        <button type="button" id="btn-open-arsip-scan-modal" class="btn btn-outline btn-sm" style="flex:1; min-width:160px;">
          Arsipkan Surat (Upload / Scan)
        </button>
      `;
      if (filterChips && filterChips.parentNode) {
        filterChips.parentNode.insertBefore(quickBar, filterChips);
      }

      const bottomArchiveWrap = document.createElement("div");
      bottomArchiveWrap.style.cssText = "margin-top:16px;";
      bottomArchiveWrap.innerHTML = `
        <button type="button" id="btn-open-full-arsip-surat" class="btn btn-outline btn-block">
          Arsip Surat (Surat Keluar &amp; Surat Masuk)
        </button>
      `;
      tabSurat.appendChild(bottomArchiveWrap);
    }

    // 4. Inject Modal "Arsipkan Surat (Upload / Scan Kamera)"
    if (!document.getElementById("modal-surat-archive")) {
      const archiveModal = document.createElement("div");
      archiveModal.id = "modal-surat-archive";
      archiveModal.className = "modal-backdrop";
      archiveModal.setAttribute("role", "dialog");
      archiveModal.setAttribute("aria-modal", "true");
      archiveModal.innerHTML = `
        <div class="bottom-sheet">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div class="sheet-title">Arsipkan Surat (Upload / Scan)</div>
            <button type="button" id="btn-close-archive-modal" class="btn btn-ghost btn-sm">Tutup</button>
          </div>
          <form id="form-surat-archive" class="sheet-body">
            <div class="form-grid-2">
              <div class="form-group">
                <label for="arc-surat-jenis" class="form-label">Jenis Surat</label>
                <select id="arc-surat-jenis" class="form-control" required>
                  <option value="masuk">Surat Masuk</option>
                  <option value="keluar">Surat Keluar</option>
                </select>
              </div>
              <div class="form-group">
                <label for="arc-surat-tanggal" class="form-label">Tanggal Surat</label>
                <input type="date" id="arc-surat-tanggal" class="form-control" required />
              </div>
            </div>

            <div class="form-group">
              <label for="arc-surat-nomor" class="form-label">Nomor Surat</label>
              <input type="text" id="arc-surat-nomor" class="form-control" placeholder="Nomor surat masuk / keluar..." required />
            </div>

            <div class="form-group">
              <label for="arc-surat-perihal" class="form-label">Perihal</label>
              <input type="text" id="arc-surat-perihal" class="form-control" placeholder="Perihal surat..." required />
            </div>

            <div class="form-group">
              <label for="arc-surat-tujuan" class="form-label">Pengirim / Tujuan</label>
              <input type="text" id="arc-surat-tujuan" class="form-control" placeholder="Instansi pengirim atau tujuan..." required />
            </div>

            <div class="form-group">
              <label class="form-label">Sumber Dokumen (Unggah Berkas atau Scan Kamera)</label>
              <div style="display:flex; gap:8px; margin-bottom:8px;">
                <button type="button" id="btn-start-doc-scanner" class="btn btn-outline btn-sm" style="flex:1;">
                  Scan Kamera Dokumen
                </button>
                <label for="arc-surat-file" class="btn btn-outline btn-sm" style="flex:1; margin:0; cursor:pointer;">
                  Pilih File (PDF/Gambar)
                </label>
              </div>
              <input type="file" id="arc-surat-file" class="form-control" accept=".pdf,image/*" style="display:none;" />
              <div id="arc-file-info" class="text-xs text-muted">Belum ada berkas dipilih atau dipindai.</div>
            </div>

            <!-- Area Live Camera Scanner -->
            <div id="doc-scanner-box" style="display:none; margin-bottom:12px; border:1px solid var(--border); border-radius:var(--radius-md); overflow:hidden; background:#000;">
              <video id="doc-scanner-video" playsinline autoplay muted style="width:100%; max-height:280px; object-fit:cover; display:block;"></video>
              <div style="display:flex; gap:8px; padding:8px; background:var(--surface);">
                <button type="button" id="btn-capture-doc-scan" class="btn btn-primary btn-sm" style="flex:1;">
                  Ambil &amp; Tingkatkan Kontras
                </button>
                <button type="button" id="btn-stop-doc-scanner" class="btn btn-ghost btn-sm">
                  Batal Kamera
                </button>
              </div>
            </div>

            <!-- Pratinjau Hasil Scan -->
            <div id="doc-scan-preview-wrap" style="display:none; margin-bottom:12px; text-align:center;">
              <div class="text-xs fw-bold text-success" style="margin-bottom:4px;">Hasil Pindai Dokumen (Kontras Ditingkatkan)</div>
              <img id="doc-scan-preview-img" alt="Pratinjau Scan" style="max-width:100%; max-height:230px; border:1px solid var(--border); border-radius:var(--radius-sm);" />
            </div>

            <div class="form-group" style="margin-bottom:0;">
              <label class="switch">
                <input type="checkbox" id="arc-surat-tampil-portal" checked />
                <span class="switch-slider"></span>
                <span class="text-sm fw-semibold">Tampilkan di Arsip Portal Guru</span>
              </label>
            </div>
          </form>
          <div class="sheet-footer">
            <button type="button" id="btn-cancel-archive-modal" class="btn btn-outline">Batal</button>
            <button type="submit" form="form-surat-archive" id="btn-submit-surat-archive" class="btn btn-primary">
              Simpan Arsip ke Drive
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(archiveModal);
    }

    // 5. Inject Modal "Arsip Surat Lengkap (Surat Keluar & Surat Masuk)"
    if (!document.getElementById("modal-surat-full-archive")) {
      const fullArcModal = document.createElement("div");
      fullArcModal.id = "modal-surat-full-archive";
      fullArcModal.className = "modal-backdrop";
      fullArcModal.setAttribute("role", "dialog");
      fullArcModal.setAttribute("aria-modal", "true");
      fullArcModal.innerHTML = `
        <div class="bottom-sheet">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <div class="sheet-title">Arsip Lengkap Persuratan</div>
            <button type="button" id="btn-close-full-archive" class="btn btn-ghost btn-sm">Tutup</button>
          </div>
          <div class="sheet-body">
            <div class="segmented-tabs">
              <button type="button" class="segmented-btn active" data-full-arc-tab="keluar" id="btn-full-arc-keluar">
                Surat Keluar (0)
              </button>
              <button type="button" class="segmented-btn" data-full-arc-tab="masuk" id="btn-full-arc-masuk">
                Surat Masuk (0)
              </button>
            </div>
            <div class="form-group">
              <input type="search" id="search-full-archive" class="form-control" placeholder="Cari nomor surat, perihal, atau instansi..." />
            </div>
            <div id="full-archive-list" class="list-group"></div>
          </div>
        </div>
      `;
      document.body.appendChild(fullArcModal);
    }
  }

  // ==========================================================================
  // AUTO-SAVE DRAF LOKAL (sigma_surat_draft)
  // ==========================================================================
  function syncWysiwygToTextareaAndDraft() {
    const wysiwyg = document.getElementById("surat-editor-wysiwyg");
    const textarea = document.getElementById("surat-isi-html");
    if (wysiwyg && textarea) {
      textarea.value = wysiwyg.innerHTML;
    }
    scheduleDraftSave();
  }

  function scheduleDraftSave() {
    // Hanya auto-save jika bukan mode edit surat lama (atau tetap simpan draf jika surat baru)
    const existingId = (document.getElementById("surat-id").value || "").trim();
    if (existingId) return;

    const indicator = document.getElementById("surat-draft-indicator");
    if (indicator) indicator.textContent = "Menyimpan draf...";

    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => {
      try {
        const payload = {
          jenis: document.getElementById("surat-jenis").value,
          tanggal: document.getElementById("surat-tanggal").value,
          nomor: document.getElementById("surat-nomor").value,
          perihal: document.getElementById("surat-perihal").value,
          tujuan: document.getElementById("surat-tujuan").value,
          isi_html: document.getElementById("surat-isi-html").value,
          updated_at: Date.now()
        };
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
        if (indicator) indicator.textContent = "Draf tersimpan";
      } catch (_) {
        if (indicator) indicator.textContent = "";
      }
    }, 350);
  }

  function loadSavedDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function clearSavedDraft() {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch (_) {}
    const indicator = document.getElementById("surat-draft-indicator");
    if (indicator) indicator.textContent = "";
  }

  // ==========================================================================
  // DOCUMENT SCANNER DENGAN FILTER PENINGKATAN KONTRAS
  // ==========================================================================
  function stopCameraScanner() {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    const scannerBox = document.getElementById("doc-scanner-box");
    if (scannerBox) scannerBox.style.display = "none";
  }

  function applyDocumentContrastFilter(canvas) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // 1. Konversi ke grayscale berbobot luminance & cari min/max untuk contrast stretching
    const gray = new Uint8Array(w * h);
    let minVal = 255;
    let maxVal = 0;

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      gray[p] = lum;
      if (lum < minVal) minVal = lum;
      if (lum > maxVal) maxVal = lum;
    }

    const range = Math.max(1, maxVal - minVal);
    // 2. Peningkatan kontras dokumen (memutihkan kertas, menajamkan tinta gelap)
    const contrastFactor = 1.45;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      let norm = ((gray[p] - minVal) / range) * 255;
      norm = (norm - 128) * contrastFactor + 142; // Sedikit angkat brightness kertas
      const clamped = Math.max(0, Math.min(255, Math.round(norm)));
      data[i] = clamped;
      data[i + 1] = clamped;
      data[i + 2] = clamped;
    }

    ctx.putImageData(imgData, 0, 0);
  }

  async function startCameraScanner() {
    scannedFileBlob = null;
    const previewWrap = document.getElementById("doc-scan-preview-wrap");
    if (previewWrap) previewWrap.style.display = "none";

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      SigmaUtils.showToast("Kamera langsung tidak tersedia, silakan pilih file gambar.", "warn");
      const fileInp = document.getElementById("arc-surat-file");
      if (fileInp) fileInp.click();
      return;
    }

    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } },
        audio: false
      });
      const videoEl = document.getElementById("doc-scanner-video");
      videoEl.srcObject = cameraStream;
      document.getElementById("doc-scanner-box").style.display = "block";
    } catch (_) {
      SigmaUtils.showToast("Izin kamera ditolak. Gunakan opsi Pilih File.", "warn");
      const fileInp = document.getElementById("arc-surat-file");
      if (fileInp) fileInp.click();
    }
  }

  function captureAndEnhanceScan() {
    const videoEl = document.getElementById("doc-scanner-video");
    if (!videoEl || !videoEl.videoWidth) return;

    const maxW = 1400;
    const scale = videoEl.videoWidth > maxW ? maxW / videoEl.videoWidth : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(videoEl.videoWidth * scale);
    canvas.height = Math.round(videoEl.videoHeight * scale);

    const ctx = canvas.getContext("2d");
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

    // Terapkan filter dokumen kontras tinggi
    applyDocumentContrastFilter(canvas);

    stopCameraScanner();

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const fileName = `Scan_Surat_${Date.now()}.jpg`;
        scannedFileBlob = new File([blob], fileName, { type: "image/jpeg" });

        const previewUrl = URL.createObjectURL(blob);
        const imgEl = document.getElementById("doc-scan-preview-img");
        imgEl.src = previewUrl;
        document.getElementById("doc-scan-preview-wrap").style.display = "block";
        document.getElementById("arc-file-info").textContent =
          `Hasil pindai siap diunggah: ${fileName} (${Math.round(blob.size / 1024)} KB)`;
        SigmaUtils.playSound("success");
      },
      "image/jpeg",
      0.86
    );
  }

  // ==========================================================================
  // RENDER DAFTAR SURAT & MODAL DETAIL / CETAK / UNDUH
  // ==========================================================================
  function renderSuratTab() {
    const app = window.SekretarisApp;
    if (!app) return;
    const store = app.getStore();
    const allSurat = [...(store.Surat || [])].sort((a, b) =>
      String(b.tanggal || b.created_at || "").localeCompare(String(a.tanggal || a.created_at || ""))
    );

    const keluarCount = allSurat.filter((s) => String(s.jenis || "").toLowerCase() !== "masuk").length;
    const masukCount = allSurat.filter((s) => String(s.jenis || "").toLowerCase() === "masuk").length;

    const countBadge = document.getElementById("surat-count-badge");
    if (countBadge) countBadge.textContent = `${allSurat.length} Surat`;

    const statsStrip = document.getElementById("surat-stats-strip");
    if (statsStrip) {
      statsStrip.innerHTML = `
        <div class="stat-box">
          <div class="stat-label">Surat Keluar</div>
          <div class="stat-value text-primary">${keluarCount}</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Surat Masuk</div>
          <div class="stat-value text-success">${masukCount}</div>
        </div>
      `;
    }

    const keyword = (document.getElementById("search-surat")?.value || "").trim().toLowerCase();
    const filtered = allSurat.filter((s) => {
      const jenis = String(s.jenis || "keluar").toLowerCase();
      if (currentFilter === "keluar" && jenis === "masuk") return false;
      if (currentFilter === "masuk" && jenis !== "masuk") return false;
      if (!keyword) return true;
      return (
        String(s.nomor_surat || "").toLowerCase().includes(keyword) ||
        String(s.perihal || "").toLowerCase().includes(keyword) ||
        String(s.tujuan || "").toLowerCase().includes(keyword)
      );
    });

    const listEl = document.getElementById("surat-list");
    if (!listEl) return;

    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Belum Ada Arsip Surat</div>
          <div class="empty-state-desc">Gunakan tombol + Buat Surat Resmi atau Arsipkan Surat (Upload / Scan).</div>
        </div>
      `;
    } else {
      listEl.innerHTML = filtered
        .map((s) => {
          const isMasuk = String(s.jenis || "").toLowerCase() === "masuk";
          const jenisBadge = isMasuk
            ? `<span class="badge badge-success">Surat Masuk</span>`
            : `<span class="badge badge-navy">Surat Keluar</span>`;
          const portalBadge = app.isTruthyFlag(s.tampil_portal)
            ? `<span class="badge badge-gold">Portal</span>`
            : "";

          return `
            <div class="list-item list-item-clickable" data-open-surat="${SigmaUtils.escapeHTML(s.id)}">
              <div class="list-item-body">
                <div class="list-item-title">${SigmaUtils.escapeHTML(s.perihal || "Tanpa Perihal")}</div>
                <div class="list-item-sub">No: ${SigmaUtils.escapeHTML(s.nomor_surat || "-")} &bull; ${SigmaUtils.escapeHTML(s.tujuan || "-")}</div>
                <div class="list-item-meta">
                  <span>${SigmaUtils.escapeHTML(app.formatTanggalIndo(s.tanggal))}</span>
                  ${jenisBadge}
                  ${portalBadge}
                </div>
              </div>
            </div>
          `;
        })
        .join("");

      listEl.querySelectorAll("[data-open-surat]").forEach((row) => {
        row.addEventListener("click", () => {
          openSuratDetailModal(row.getAttribute("data-open-surat"));
        });
      });
    }

    // Jika modal arsip lengkap sedang terbuka, ikut perbarui
    if (document.getElementById("modal-surat-full-archive")?.classList.contains("open")) {
      renderFullArchiveModalList();
    }
  }

  function buildSuratFormalHTML(suratObj) {
    const app = window.SekretarisApp;
    const tglIndo = app ? app.formatTanggalIndo(suratObj.tanggal) : suratObj.tanggal;
    const isMasuk = String(suratObj.jenis || "").toLowerCase() === "masuk";

    return `
      <table style="width:100%; border-collapse:collapse; margin-bottom:14px; font-size:11pt;">
        <tr>
          <td style="width:95px; padding:2px 0;">Nomor</td>
          <td style="width:14px;">:</td>
          <td><strong>${SigmaUtils.escapeHTML(suratObj.nomor_surat || "-")}</strong></td>
          <td style="text-align:right;">Pandeglang, ${SigmaUtils.escapeHTML(tglIndo)}</td>
        </tr>
        <tr>
          <td style="padding:2px 0;">Lampiran</td>
          <td>:</td>
          <td colspan="2">${suratObj.file_url ? "1 (satu) berkas" : "-"}</td>
        </tr>
        <tr>
          <td style="padding:2px 0;">Perihal</td>
          <td>:</td>
          <td colspan="2"><strong>${SigmaUtils.escapeHTML(suratObj.perihal || "-")}</strong></td>
        </tr>
        <tr>
          <td style="padding:2px 0;">${isMasuk ? "Pengirim" : "Kepada"}</td>
          <td>:</td>
          <td colspan="2">${SigmaUtils.escapeHTML(suratObj.tujuan || "-")}</td>
        </tr>
      </table>
      <div style="margin-top:10px; line-height:1.6;">
        ${suratObj.isi_html || "<p><em>(Dokumen arsip terlampir pada berkas digital)</em></p>"}
      </div>
    `;
  }

  function openSuratDetailModal(suratId) {
    const app = window.SekretarisApp;
    if (!app) return;
    const s = (app.getStore().Surat || []).find((x) => String(x.id) === String(suratId));
    if (!s) return;

    activeDetailSuratId = s.id;
    SigmaUtils.playSound("click");

    document.getElementById("modal-surat-detail-title").textContent = s.perihal || "Detail Surat";
    const isMasuk = String(s.jenis || "").toLowerCase() === "masuk";
    const fileBtn = s.file_url
      ? `<div style="margin-top:12px;"><a href="${SigmaUtils.escapeHTML(s.file_url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">Buka / Unduh Berkas Lampiran</a></div>`
      : "";

    document.getElementById("modal-surat-detail-body").innerHTML = `
      <div class="flat-panel-warm" style="margin-bottom:12px;">
        <div class="text-xs text-muted">Jenis: <strong>${isMasuk ? "Surat Masuk" : "Surat Keluar"}</strong></div>
        <div class="text-xs text-muted" style="margin-top:2px;">Nomor: <strong>${SigmaUtils.escapeHTML(s.nomor_surat || "-")}</strong></div>
        <div class="text-xs text-muted" style="margin-top:2px;">Tanggal: <strong>${SigmaUtils.escapeHTML(app.formatTanggalIndo(s.tanggal))}</strong></div>
        <div class="text-xs text-muted" style="margin-top:2px;">${isMasuk ? "Pengirim" : "Tujuan"}: <strong>${SigmaUtils.escapeHTML(s.tujuan || "-")}</strong></div>
      </div>
      <div style="font-size:0.94rem; line-height:1.6; border:1px solid var(--border); border-radius:var(--radius-sm); padding:12px; background:#FFFFFF;">
        ${s.isi_html || "<span class='text-muted'>Tidak ada isi teks digital (arsip berkas lampiran).</span>"}
      </div>
      ${fileBtn}
    `;

    app.openModal("modal-surat-detail");
  }

  function openSuratCreateOrEditModal(item = null) {
    const app = window.SekretarisApp;
    if (!app) return;

    const isEdit = Boolean(item);
    const wysiwyg = document.getElementById("surat-editor-wysiwyg");
    const textarea = document.getElementById("surat-isi-html");
    const indicator = document.getElementById("surat-draft-indicator");

    document.getElementById("modal-surat-title").textContent = isEdit
      ? "Ubah Surat Resmi"
      : "Buat Surat Resmi";

    if (isEdit) {
      document.getElementById("surat-id").value = item.id || "";
      document.getElementById("surat-jenis").value = item.jenis || "keluar";
      document.getElementById("surat-tanggal").value = String(item.tanggal || SigmaUtils.getTodayYMD()).substring(0, 10);
      document.getElementById("surat-nomor").value = item.nomor_surat || "";
      document.getElementById("surat-perihal").value = item.perihal || "";
      document.getElementById("surat-tujuan").value = item.tujuan || "";
      document.getElementById("surat-file-url").value = item.file_url || "";
      document.getElementById("surat-file-id").value = item.file_id || "";
      document.getElementById("surat-tampil-portal").checked = app.isTruthyFlag(item.tampil_portal);
      document.getElementById("surat-file-status").textContent = item.file_url
        ? "Berkas lampiran tersimpan di Google Drive."
        : "";
      if (textarea) textarea.value = item.isi_html || "";
      if (wysiwyg) wysiwyg.innerHTML = item.isi_html || "";
      if (indicator) indicator.textContent = "";
    } else {
      document.getElementById("surat-id").value = "";
      document.getElementById("surat-file-url").value = "";
      document.getElementById("surat-file-id").value = "";
      document.getElementById("surat-file-input").value = "";
      document.getElementById("surat-file-status").textContent = "";
      document.getElementById("surat-tampil-portal").checked = true;
      document.getElementById("surat-template-select").value = "";

      const draft = loadSavedDraft();
      const today = SigmaUtils.getTodayYMD();

      if (draft && (draft.perihal || draft.tujuan || (draft.isi_html && draft.isi_html.trim() !== ""))) {
        document.getElementById("surat-jenis").value = draft.jenis || "keluar";
        document.getElementById("surat-tanggal").value = draft.tanggal || today;
        document.getElementById("surat-nomor").value = draft.nomor || generateNextNomorSurat(today);
        document.getElementById("surat-perihal").value = draft.perihal || "";
        document.getElementById("surat-tujuan").value = draft.tujuan || "";
        if (textarea) textarea.value = draft.isi_html || "";
        if (wysiwyg) wysiwyg.innerHTML = draft.isi_html || "";
        if (indicator) indicator.textContent = "Draf dipulihkan";
        SigmaUtils.showToast("Draf surat terakhir otomatis dipulihkan.", "info");
      } else {
        document.getElementById("surat-jenis").value = "keluar";
        document.getElementById("surat-tanggal").value = today;
        document.getElementById("surat-nomor").value = generateNextNomorSurat(today);
        document.getElementById("surat-perihal").value = "";
        document.getElementById("surat-tujuan").value = "";
        if (textarea) textarea.value = "";
        if (wysiwyg) wysiwyg.innerHTML = "";
        if (indicator) indicator.textContent = "";
      }
    }

    document.getElementById("surat-extra-panel").classList.remove("open");
    document.getElementById("btn-toggle-surat-extra").textContent = "+ Opsi Tambahan";
    app.openModal("modal-surat");
  }

  function renderFullArchiveModalList() {
    const app = window.SekretarisApp;
    if (!app) return;
    const allSurat = [...(app.getStore().Surat || [])].sort((a, b) =>
      String(b.tanggal || b.created_at || "").localeCompare(String(a.tanggal || a.created_at || ""))
    );

    const keluarList = allSurat.filter((s) => String(s.jenis || "").toLowerCase() !== "masuk");
    const masukList = allSurat.filter((s) => String(s.jenis || "").toLowerCase() === "masuk");

    document.getElementById("btn-full-arc-keluar").textContent = `Surat Keluar (${keluarList.length})`;
    document.getElementById("btn-full-arc-masuk").textContent = `Surat Masuk (${masukList.length})`;

    const q = (document.getElementById("search-full-archive")?.value || "").trim().toLowerCase();
    const sourceList = fullArchiveSubTab === "masuk" ? masukList : keluarList;
    const filtered = q
      ? sourceList.filter(
          (s) =>
            String(s.nomor_surat || "").toLowerCase().includes(q) ||
            String(s.perihal || "").toLowerCase().includes(q) ||
            String(s.tujuan || "").toLowerCase().includes(q)
        )
      : sourceList;

    const listEl = document.getElementById("full-archive-list");
    if (!filtered.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Tidak Ada Arsip ${fullArchiveSubTab === "masuk" ? "Surat Masuk" : "Surat Keluar"}</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered
      .map(
        (s) => `
          <div class="list-item">
            <div class="list-item-body">
              <div class="list-item-title">${SigmaUtils.escapeHTML(s.perihal || "-")}</div>
              <div class="list-item-sub">No: ${SigmaUtils.escapeHTML(s.nomor_surat || "-")} &bull; ${SigmaUtils.escapeHTML(s.tujuan || "-")}</div>
              <div class="list-item-meta">
                <span>${SigmaUtils.escapeHTML(app.formatTanggalIndo(s.tanggal))}</span>
              </div>
              <div class="action-row-inline">
                <button type="button" class="btn btn-outline btn-sm" data-arc-view="${SigmaUtils.escapeHTML(s.id)}">Pratinjau</button>
                <button type="button" class="btn btn-primary btn-sm" data-arc-pdf="${SigmaUtils.escapeHTML(s.id)}">PDF A4</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-arc-del="${SigmaUtils.escapeHTML(s.id)}">Hapus</button>
              </div>
            </div>
          </div>
        `
      )
      .join("");

    listEl.querySelectorAll("[data-arc-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.closeModal("modal-surat-full-archive");
        openSuratDetailModal(btn.getAttribute("data-arc-view"));
      });
    });

    listEl.querySelectorAll("[data-arc-pdf]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const s = allSurat.find((x) => String(x.id) === btn.getAttribute("data-arc-pdf"));
        if (!s) return;
        const bodyHTML = buildSuratFormalHTML(s);
        await DocEngine.printA4PDF(
          s.perihal || "SURAT RESMI MGMP",
          bodyHTML,
          "sekretaris",
          `Surat-${String(s.nomor_surat || "MGMP").replace(/[\/\\]+/g, "-")}.pdf`
        );
      });
    });

    listEl.querySelectorAll("[data-arc-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-arc-del");
        if (!confirm("Hapus arsip surat ini?")) return;
        await app.deleteRow("Surat", id);
        renderFullArchiveModalList();
        SigmaUtils.showToast("Arsip surat dihapus.", "info");
      });
    });
  }

  // ==========================================================================
  // BINDING SEMUA EVENT DOM TAB SURAT
  // ==========================================================================
  function bindEvents() {
    const app = window.SekretarisApp;
    if (!app) return;

    // Filter chip
    document.querySelectorAll("[data-surat-filter]").forEach((chip) => {
      chip.addEventListener("click", () => {
        SigmaUtils.playSound("click");
        document.querySelectorAll("[data-surat-filter]").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        currentFilter = chip.getAttribute("data-surat-filter");
        renderSuratTab();
      });
    });

    document.getElementById("search-surat")?.addEventListener("input", renderSuratTab);

    // Tombol aksi cepat & Arsip Surat bawah
    document.getElementById("btn-open-buat-surat-inline")?.addEventListener("click", () => {
      SigmaUtils.playSound("click");
      openSuratCreateOrEditModal(null);
    });

    document.getElementById("btn-open-arsip-scan-modal")?.addEventListener("click", () => {
      SigmaUtils.playSound("click");
      scannedFileBlob = null;
      document.getElementById("form-surat-archive").reset();
      document.getElementById("arc-surat-tanggal").value = SigmaUtils.getTodayYMD();
      document.getElementById("arc-file-info").textContent = "Belum ada berkas dipilih atau dipindai.";
      document.getElementById("doc-scan-preview-wrap").style.display = "none";
      stopCameraScanner();
      app.openModal("modal-surat-archive");
    });

    document.getElementById("btn-open-full-arsip-surat")?.addEventListener("click", () => {
      SigmaUtils.playSound("click");
      renderFullArchiveModalList();
      app.openModal("modal-surat-full-archive");
    });

    // Modal Pembuat Surat
    document.getElementById("btn-close-modal-surat")?.addEventListener("click", () => app.closeModal("modal-surat"));
    document.getElementById("modal-surat")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-surat") app.closeModal("modal-surat");
    });

    document.getElementById("btn-auto-nomor-surat")?.addEventListener("click", () => {
      const tgl = document.getElementById("surat-tanggal").value;
      document.getElementById("surat-nomor").value = generateNextNomorSurat(tgl);
      scheduleDraftSave();
      SigmaUtils.showToast("Nomor surat otomatis diperbarui.", "info");
    });

    // Auto-save listener pada field input
    ["surat-jenis", "surat-tanggal", "surat-nomor", "surat-perihal", "surat-tujuan"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", scheduleDraftSave);
    });

    // Template Cepat
    document.getElementById("surat-template-select")?.addEventListener("change", (e) => {
      const tplKey = e.target.value;
      if (!tplKey) return;
      const perihal = document.getElementById("surat-perihal").value.trim();
      const tujuan = document.getElementById("surat-tujuan").value.trim();
      const tanggal = document.getElementById("surat-tanggal").value;
      const html = getSuratTemplateHTML(tplKey, perihal, tujuan, tanggal);

      const wysiwyg = document.getElementById("surat-editor-wysiwyg");
      const textarea = document.getElementById("surat-isi-html");
      if (wysiwyg) wysiwyg.innerHTML = html;
      if (textarea) textarea.value = html;
      scheduleDraftSave();
    });

    document.getElementById("btn-toggle-surat-extra")?.addEventListener("click", () => {
      const panel = document.getElementById("surat-extra-panel");
      const isOpen = panel.classList.toggle("open");
      document.getElementById("btn-toggle-surat-extra").textContent = isOpen
        ? "- Sembunyikan Opsi Tambahan"
        : "+ Opsi Tambahan";
    });

    // Pratinjau PDF dari modal form
    document.getElementById("btn-surat-preview")?.addEventListener("click", async () => {
      syncWysiwygToTextareaAndDraft();
      const previewObj = {
        jenis: document.getElementById("surat-jenis").value,
        tanggal: document.getElementById("surat-tanggal").value,
        nomor_surat: document.getElementById("surat-nomor").value.trim(),
        perihal: document.getElementById("surat-perihal").value.trim(),
        tujuan: document.getElementById("surat-tujuan").value.trim(),
        isi_html: document.getElementById("surat-isi-html").value,
        file_url: document.getElementById("surat-file-url").value
      };
      await DocEngine.printA4PDF(
        previewObj.perihal || "PRATINJAU SURAT",
        buildSuratFormalHTML(previewObj),
        "sekretaris",
        `Pratinjau-Surat.pdf`
      );
    });

    // Submit Simpan Surat
    document.getElementById("form-surat")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      syncWysiwygToTextareaAndDraft();

      const btnSave = document.getElementById("btn-surat-save");
      btnSave.disabled = true;
      btnSave.textContent = "Menyimpan...";

      try {
        let fileUrl = document.getElementById("surat-file-url").value.trim();
        let fileId = document.getElementById("surat-file-id").value.trim();
        const fileInput = document.getElementById("surat-file-input");

        if (fileInput && fileInput.files && fileInput.files[0]) {
          document.getElementById("surat-file-status").textContent = "Mengunggah berkas ke Google Drive...";
          const uploaded = await app.uploadFileToDrive("Surat", fileInput.files[0]);
          fileUrl = uploaded.download_url || uploaded.view_url;
          fileId = uploaded.file_id;
        }

        const existingId = document.getElementById("surat-id").value.trim();
        const row = {
          id: existingId || SigmaUtils.uid("SRT"),
          jenis: document.getElementById("surat-jenis").value,
          nomor_surat: document.getElementById("surat-nomor").value.trim(),
          tanggal: document.getElementById("surat-tanggal").value,
          perihal: document.getElementById("surat-perihal").value.trim(),
          tujuan: document.getElementById("surat-tujuan").value.trim(),
          isi_html: document.getElementById("surat-isi-html").value,
          file_url: fileUrl,
          file_id: fileId,
          tampil_portal: document.getElementById("surat-tampil-portal").checked
        };

        await app.upsertRow("Surat", row);
        if (!existingId) clearSavedDraft();

        app.closeModal("modal-surat");
        SigmaUtils.playSound("success");
        SigmaUtils.showToast("Surat berhasil disimpan dan diarsipkan.", "success");
      } catch (err) {
        SigmaUtils.playSound("error");
        SigmaUtils.showToast(err.message || "Gagal menyimpan surat.", "error");
      } finally {
        btnSave.disabled = false;
        btnSave.textContent = "Simpan Surat";
      }
    });

    // Modal Detail Surat
    document.getElementById("btn-close-surat-detail")?.addEventListener("click", () => app.closeModal("modal-surat-detail"));
    document.getElementById("modal-surat-detail")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-surat-detail") app.closeModal("modal-surat-detail");
    });

    document.getElementById("btn-surat-edit-from-detail")?.addEventListener("click", () => {
      const s = (app.getStore().Surat || []).find((x) => String(x.id) === String(activeDetailSuratId));
      app.closeModal("modal-surat-detail");
      if (s) openSuratCreateOrEditModal(s);
    });

    document.getElementById("btn-surat-delete-from-detail")?.addEventListener("click", async () => {
      if (!activeDetailSuratId) return;
      if (!confirm("Hapus surat ini dari arsip?")) return;
      await app.deleteRow("Surat", activeDetailSuratId);
      app.closeModal("modal-surat-detail");
      SigmaUtils.showToast("Surat berhasil dihapus.", "info");
    });

    document.getElementById("btn-surat-print-pdf")?.addEventListener("click", async () => {
      const s = (app.getStore().Surat || []).find((x) => String(x.id) === String(activeDetailSuratId));
      if (!s) return;
      await DocEngine.printA4PDF(
        s.perihal || "SURAT RESMI",
        buildSuratFormalHTML(s),
        "sekretaris",
        `Surat-${String(s.nomor_surat || "MGMP").replace(/[\/\\]+/g, "-")}.pdf`
      );
    });

    document.getElementById("btn-surat-download-docx")?.addEventListener("click", async () => {
      const s = (app.getStore().Surat || []).find((x) => String(x.id) === String(activeDetailSuratId));
      if (!s) return;
      await DocEngine.downloadDOCX(
        s.perihal || "SURAT RESMI",
        buildSuratFormalHTML(s),
        "sekretaris",
        `Surat-${String(s.nomor_surat || "MGMP").replace(/[\/\\]+/g, "-")}.docx`
      );
    });

    // Modal Arsipkan Surat (Upload / Scan Kamera)
    document.getElementById("btn-close-archive-modal")?.addEventListener("click", () => {
      stopCameraScanner();
      app.closeModal("modal-surat-archive");
    });
    document.getElementById("btn-cancel-archive-modal")?.addEventListener("click", () => {
      stopCameraScanner();
      app.closeModal("modal-surat-archive");
    });
    document.getElementById("modal-surat-archive")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-surat-archive") {
        stopCameraScanner();
        app.closeModal("modal-surat-archive");
      }
    });

    document.getElementById("btn-start-doc-scanner")?.addEventListener("click", startCameraScanner);
    document.getElementById("btn-capture-doc-scan")?.addEventListener("click", captureAndEnhanceScan);
    document.getElementById("btn-stop-doc-scanner")?.addEventListener("click", stopCameraScanner);

    document.getElementById("arc-surat-file")?.addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      scannedFileBlob = null;
      document.getElementById("doc-scan-preview-wrap").style.display = "none";
      document.getElementById("arc-file-info").textContent =
        `File terpilih: ${f.name} (${Math.round(f.size / 1024)} KB)`;
    });

    document.getElementById("form-surat-archive")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fileInp = document.getElementById("arc-surat-file");
      const fileToUpload = scannedFileBlob || (fileInp.files && fileInp.files[0]);

      if (!fileToUpload) {
        SigmaUtils.showToast("Pilih file PDF/Gambar atau gunakan Scan Kamera terlebih dahulu.", "warn");
        return;
      }

      const btnSubmit = document.getElementById("btn-submit-surat-archive");
      btnSubmit.disabled = true;
      btnSubmit.textContent = "Mengunggah ke Drive...";

      try {
        const uploaded = await app.uploadFileToDrive("Surat", fileToUpload);
        const row = {
          id: SigmaUtils.uid("SRT"),
          jenis: document.getElementById("arc-surat-jenis").value,
          nomor_surat: document.getElementById("arc-surat-nomor").value.trim(),
          tanggal: document.getElementById("arc-surat-tanggal").value,
          perihal: document.getElementById("arc-surat-perihal").value.trim(),
          tujuan: document.getElementById("arc-surat-tujuan").value.trim(),
          isi_html: "",
          file_url: uploaded.download_url || uploaded.view_url,
          file_id: uploaded.file_id,
          tampil_portal: document.getElementById("arc-surat-tampil-portal").checked
        };

        await app.upsertRow("Surat", row);
        stopCameraScanner();
        app.closeModal("modal-surat-archive");
        SigmaUtils.playSound("success");
        SigmaUtils.showToast("Arsip surat berhasil diunggah ke Google Drive.", "success");
      } catch (err) {
        SigmaUtils.playSound("error");
        SigmaUtils.showToast(err.message || "Gagal mengarsipkan surat.", "error");
      } finally {
        btnSubmit.disabled = false;
        btnSubmit.textContent = "Simpan Arsip ke Drive";
      }
    });

    // Modal Arsip Lengkap (Tab Surat Keluar / Surat Masuk)
    document.getElementById("btn-close-full-archive")?.addEventListener("click", () => {
      app.closeModal("modal-surat-full-archive");
    });
    document.getElementById("modal-surat-full-archive")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-surat-full-archive") app.closeModal("modal-surat-full-archive");
    });

    document.querySelectorAll("[data-full-arc-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SigmaUtils.playSound("click");
        document.querySelectorAll("[data-full-arc-tab]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        fullArchiveSubTab = btn.getAttribute("data-full-arc-tab");
        renderFullArchiveModalList();
      });
    });

    document.getElementById("search-full-archive")?.addEventListener("input", renderFullArchiveModalList);
  }

  // ==========================================================================
  // INISIALISASI MODUL SURAT
  // ==========================================================================
  function initSuratModule() {
    injectRichEditorAndArchiveUI();
    bindEvents();
    if (window.SekretarisApp) {
      window.SekretarisApp.registerModule("surat", {
        render: renderSuratTab,
        openCreateModal: () => openSuratCreateOrEditModal(null)
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSuratModule);
  } else {
    initSuratModule();
  }
})();