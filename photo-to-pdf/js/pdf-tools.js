/* ============================================================
   js/pdf-tools.js — PhotoPDF Studio | PDF Manipulation Suite
   Merge, Split, Organize, PDF-to-Image, Compress, Watermark
   ============================================================ */

'use strict';

(function initPdfToolsModule(global) {
  const P = global.PhotoPDF;

  // ─── Shared PDF Reading Helpers ──────────────────────────────
  async function readPdfFileInfo(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let pdfLibDoc;
    try {
      pdfLibDoc = await global.PDFLib.PDFDocument.load(bytes);
    } catch (err) {
      if (/encrypted|password/i.test(err?.message || '')) {
        throw new Error(`"${file.name}" şifre korumalı olduğu için açılamadı.`);
      }
      throw new Error(`"${file.name}" geçerli bir PDF dosyası değil.`);
    }

    const pageCount = pdfLibDoc.getPageCount();
    let pdfJsDoc = null;
    let firstThumb = '';
    try {
      pdfJsDoc = await P.loadPdfJsDoc(bytes);
      if (pageCount > 0) {
        firstThumb = await P.renderPdfPageToDataUrl(pdfJsDoc, 1, { scale: 0.35 });
      }
    } catch (err) {
      console.warn('Thumbnail render skipped:', err);
    }

    return { file, name: file.name, size: file.size, bytes, pageCount, pdfJsDoc, firstThumb };
  }

  async function renderAllPageThumbs(pdfJsDoc, pageCount, onThumbReady) {
    for (let p = 1; p <= pageCount; p++) {
      try {
        const url = await P.renderPdfPageToDataUrl(pdfJsDoc, p, { scale: 0.42 });
        onThumbReady(p, url);
      } catch (err) {
        console.warn(`Page ${p} thumb failed:`, err);
      }
      if (p % 4 === 0) await P.sleep(5);
    }
  }

  function hexToRgbNorm(hex) {
    const clean = (hex || '#000000').replace('#', '');
    return {
      r: parseInt(clean.slice(0, 2), 16) / 255,
      g: parseInt(clean.slice(2, 4), 16) / 255,
      b: parseInt(clean.slice(4, 6), 16) / 255,
    };
  }

  function dataUrlToUint8(dataUrl) {
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bindSingleOrMultiPdfZone({ dropZoneId, selectBtnId, inputId, multiple, onPdfFiles }) {
    const dropZone = document.getElementById(dropZoneId);
    const selectBtn = document.getElementById(selectBtnId);
    const input = document.getElementById(inputId);

    selectBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      input?.click();
    });

    input?.addEventListener('change', () => {
      const files = Array.from(input.files || []).filter(P.isPdfFile);
      if (files.length) onPdfFiles(multiple ? files : [files[0]]);
      input.value = '';
    });

    P.bindDropZone(dropZone, {
      onDropFiles: (items) => {
        const pdfs = items.map(i => i.file).filter(P.isPdfFile);
        if (pdfs.length) onPdfFiles(multiple ? pdfs : [pdfs[0]]);
        else P.showToast('Lütfen geçerli PDF dosyası seçin.', 'error');
      },
    });
  }

  // ============================================================
  // TOOL 2: MERGE PDF
  // ============================================================
  const mergeState = { items: [], dragIdx: null, nextId: 1 };

  async function addMergeFiles(files) {
    P.showProgress('PDF Dosyaları Yükleniyor...', 'Sayfalar okunuyor...', 15);
    try {
      for (let i = 0; i < files.length; i++) {
        P.updateProgress(Math.round(((i + 1) / files.length) * 90), `${files[i].name} okunuyor...`);
        const info = await readPdfFileInfo(files[i]);
        mergeState.items.push({ ...info, id: mergeState.nextId++, rangeExpr: '' });
      }
      renderMergeList();
      P.showToast(`${files.length} PDF eklendi ✓`, 'success');
    } catch (err) {
      P.showToast(err.message, 'error');
    } finally {
      P.hideProgress();
    }
  }

  function renderMergeList() {
    const ws = document.getElementById('mergeWorkspace');
    const list = document.getElementById('mergeList');
    const countText = document.getElementById('mergeCountText');
    if (!ws || !list) return;

    const hasItems = mergeState.items.length > 0;
    ws.style.display = hasItems ? '' : 'none';
    if (!hasItems) return;

    const totalPages = mergeState.items.reduce((acc, it) => acc + it.pageCount, 0);
    if (countText) countText.textContent = `${mergeState.items.length} PDF • ${totalPages} toplam sayfa`;

    list.innerHTML = '';
    mergeState.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'merge-item';
      row.draggable = true;
      row.innerHTML = `
        ${item.firstThumb ? `<img class="merge-thumb" src="${item.firstThumb}" alt="${P.escapeHtml(item.name)}" />` : '<div class="merge-thumb"></div>'}
        <div class="merge-meta">
          <h4>${idx + 1}. ${P.escapeHtml(item.name)}</h4>
          <p>${item.pageCount} sayfa • ${P.formatBytes(item.size)}</p>
        </div>
        <div class="merge-range-wrap">
          <input type="text" class="setting-input merge-range-input" placeholder="Tümü (örn: 1-3, 5)" value="${P.escapeHtml(item.rangeExpr)}" data-role="range" title="İsteğe bağlı sayfa aralığı" />
        </div>
        <div class="merge-actions">
          <button class="mini-btn" type="button" data-action="up" title="Yukarı">↑</button>
          <button class="mini-btn" type="button" data-action="down" title="Aşağı">↓</button>
          <button class="mini-btn danger" type="button" data-action="remove" title="Kaldır">✕</button>
        </div>
      `;

      row.querySelector('[data-role="range"]')?.addEventListener('input', (e) => {
        item.rangeExpr = e.target.value;
      });
      row.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const act = btn.dataset.action;
        if (act === 'remove') {
          mergeState.items.splice(idx, 1);
          renderMergeList();
        } else if (act === 'up' && idx > 0) {
          const [m] = mergeState.items.splice(idx, 1);
          mergeState.items.splice(idx - 1, 0, m);
          renderMergeList();
        } else if (act === 'down' && idx < mergeState.items.length - 1) {
          const [m] = mergeState.items.splice(idx, 1);
          mergeState.items.splice(idx + 1, 0, m);
          renderMergeList();
        }
      });

      row.addEventListener('dragstart', () => { mergeState.dragIdx = idx; row.classList.add('dragging'); });
      row.addEventListener('dragend', () => {
        mergeState.dragIdx = null;
        row.classList.remove('dragging');
        list.querySelectorAll('.merge-item').forEach(el => el.classList.remove('drag-target'));
      });
      row.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (mergeState.dragIdx !== null && mergeState.dragIdx !== idx) row.classList.add('drag-target');
      });
      row.addEventListener('dragleave', () => row.classList.remove('drag-target'));
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        row.classList.remove('drag-target');
        if (mergeState.dragIdx !== null && mergeState.dragIdx !== idx) {
          const [moved] = mergeState.items.splice(mergeState.dragIdx, 1);
          mergeState.items.splice(idx, 0, moved);
          mergeState.dragIdx = null;
          renderMergeList();
        }
      });

      list.appendChild(row);
    });
  }

  async function executeMerge() {
    if (!mergeState.items.length) {
      P.showToast('Birleştirilecek PDF ekleyin!', 'error');
      return;
    }

    const outName = P.sanitizeFilename(document.getElementById('mergeFilename')?.value, 'birlestirilmis-pdf');
    P.showProgress('PDF Birleştiriliyor...', 'Sayfalar bir araya getiriliyor...', 5);

    try {
      const mergedDoc = await global.PDFLib.PDFDocument.create();
      const total = mergeState.items.length;

      for (let i = 0; i < total; i++) {
        const item = mergeState.items[i];
        const parsed = P.parsePageRanges(item.rangeExpr, item.pageCount);
        if (parsed.error) throw new Error(`${item.name}: ${parsed.error}`);

        P.updateProgress(Math.round(((i + 1) / total) * 88), `${item.name} ekleniyor...`);
        await P.sleep(10);

        const srcDoc = await global.PDFLib.PDFDocument.load(item.bytes);
        const copied = await mergedDoc.copyPages(srcDoc, parsed.pages.map(p => p - 1));
        copied.forEach(page => mergedDoc.addPage(page));
      }

      P.updateProgress(95, 'PDF kaydediliyor...');
      const outBytes = await mergedDoc.save();
      P.downloadBytes(outBytes, `${outName}.pdf`);
      P.hideProgress();
      P.showToast(`✓ ${mergedDoc.getPageCount()} sayfalık PDF oluşturuldu!`, 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function initMergeTool() {
    bindSingleOrMultiPdfZone({
      dropZoneId: 'mergeDropZone',
      selectBtnId: 'mergeSelectBtn',
      inputId: 'mergeFileInput',
      multiple: true,
      onPdfFiles: addMergeFiles,
    });
    document.getElementById('mergeAddMoreBtn')?.addEventListener('click', () => document.getElementById('mergeFileInput')?.click());
    document.getElementById('mergeSortBtn')?.addEventListener('click', () => {
      mergeState.items.sort((a, b) => P.comparePathsNatural(a.name, b.name));
      renderMergeList();
      P.showToast('Dosyalar ada göre sıralandı', 'success');
    });
    document.getElementById('mergeClearBtn')?.addEventListener('click', () => {
      mergeState.items = [];
      renderMergeList();
    });
    document.getElementById('mergeBtn')?.addEventListener('click', executeMerge);
  }

  // ============================================================
  // TOOL 3: SPLIT PDF
  // ============================================================
  const splitState = { fileInfo: null, selected: new Set(), mode: 'visual', thumbs: new Map() };

  async function loadSplitPdf(files) {
    P.showProgress('PDF Yükleniyor...', 'Sayfa önizlemeleri hazırlanıyor...', 15);
    try {
      const info = await readPdfFileInfo(files[0]);
      splitState.fileInfo = info;
      splitState.selected = new Set(Array.from({ length: info.pageCount }, (_, i) => i + 1));
      splitState.thumbs = new Map();

      document.getElementById('splitUploadWrap').style.display = 'none';
      document.getElementById('splitWorkspace').style.display = '';
      document.getElementById('splitFileInfo').textContent = `${info.name} • ${info.pageCount} sayfa`;
      const baseName = P.splitNameExt(info.name).stem;
      document.getElementById('splitFilename').value = `${baseName}-bolunmus`;

      renderSplitGrid();
      P.hideProgress();

      if (info.pdfJsDoc) {
        renderAllPageThumbs(info.pdfJsDoc, info.pageCount, (pageNum, url) => {
          splitState.thumbs.set(pageNum, url);
          const img = document.querySelector(`#splitPageGrid [data-page="${pageNum}"] img`);
          if (img) img.src = url;
        });
      }
    } catch (err) {
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function renderSplitGrid() {
    const grid = document.getElementById('splitPageGrid');
    const infoEl = document.getElementById('splitSelectedInfo');
    if (!grid || !splitState.fileInfo) return;

    if (infoEl) infoEl.textContent = `${splitState.selected.size} / ${splitState.fileInfo.pageCount} sayfa seçili`;

    grid.innerHTML = '';
    for (let p = 1; p <= splitState.fileInfo.pageCount; p++) {
      const card = document.createElement('div');
      card.className = 'page-thumb-card' + (splitState.selected.has(p) ? ' selected' : '');
      card.dataset.page = String(p);
      const thumbSrc = splitState.thumbs.get(p) || '';
      card.innerHTML = `
        <div class="page-thumb-img-wrap">
          <img src="${thumbSrc}" alt="Sayfa ${p}" loading="lazy" />
        </div>
        <div class="page-thumb-footer">
          <strong>Sayfa ${p}</strong>
          <span>${splitState.selected.has(p) ? '✓ Seçili' : 'Seç'}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        if (splitState.selected.has(p)) splitState.selected.delete(p);
        else splitState.selected.add(p);
        renderSplitGrid();
      });
      grid.appendChild(card);
    }
  }

  async function executeSplit() {
    if (!splitState.fileInfo) return;
    const { bytes, pageCount } = splitState.fileInfo;
    const outName = P.sanitizeFilename(document.getElementById('splitFilename')?.value, 'bolunmus-pdf');

    P.showProgress('PDF Bölünüyor...', 'Sayfalar işleniyor...', 15);
    try {
      const srcDoc = await global.PDFLib.PDFDocument.load(bytes);
      let groups = [];

      if (splitState.mode === 'visual') {
        const picked = Array.from(splitState.selected).sort((a, b) => a - b);
        if (!picked.length) throw new Error('En az 1 sayfa seçin!');
        const outputMode = document.getElementById('splitOutputMode')?.value || 'single';
        groups = outputMode === 'zip' ? picked.map(p => [p]) : [picked];
      } else if (splitState.mode === 'ranges') {
        const expr = document.getElementById('splitRangeInput')?.value || '';
        const parsed = P.parsePageRanges(expr, pageCount);
        if (parsed.error) throw new Error(parsed.error);
        const mergeRanges = document.getElementById('splitRangeMerge')?.value === 'merged';
        groups = mergeRanges ? [parsed.pages] : parsed.groups;
      } else {
        const step = Math.max(1, parseInt(document.getElementById('splitEveryN')?.value || '1', 10) || 1);
        for (let start = 1; start <= pageCount; start += step) {
          const grp = [];
          for (let p = start; p < start + step && p <= pageCount; p++) grp.push(p);
          groups.push(grp);
        }
      }

      if (groups.length === 1) {
        const newDoc = await global.PDFLib.PDFDocument.create();
        const copied = await newDoc.copyPages(srcDoc, groups[0].map(p => p - 1));
        copied.forEach(pg => newDoc.addPage(pg));
        const outBytes = await newDoc.save();
        P.downloadBytes(outBytes, `${outName}.pdf`);
        P.hideProgress();
        P.showToast(`✓ ${groups[0].length} sayfalık PDF indirildi!`, 'success');
        return;
      }

      const zip = new global.JSZip();
      for (let i = 0; i < groups.length; i++) {
        P.updateProgress(Math.round(((i + 1) / groups.length) * 90), `Parça ${i + 1} / ${groups.length} hazırlanıyor...`);
        const partDoc = await global.PDFLib.PDFDocument.create();
        const copied = await partDoc.copyPages(srcDoc, groups[i].map(p => p - 1));
        copied.forEach(pg => partDoc.addPage(pg));
        zip.file(`${outName}_parca_${i + 1}.pdf`, await partDoc.save());
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      P.downloadBlob(zipBlob, `${outName}.zip`);
      P.hideProgress();
      P.showToast(`✓ ${groups.length} parça ZIP olarak indirildi!`, 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function initSplitTool() {
    bindSingleOrMultiPdfZone({
      dropZoneId: 'splitDropZone',
      selectBtnId: 'splitSelectBtn',
      inputId: 'splitFileInput',
      multiple: false,
      onPdfFiles: loadSplitPdf,
    });

    document.getElementById('splitChangeBtn')?.addEventListener('click', () => {
      document.getElementById('splitFileInput')?.click();
    });

    document.querySelectorAll('#splitModeTabs [data-split-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        splitState.mode = btn.dataset.splitMode;
        document.querySelectorAll('#splitModeTabs [data-split-mode]').forEach(b => b.classList.toggle('active', b === btn));
        document.getElementById('splitModeVisual').style.display = splitState.mode === 'visual' ? '' : 'none';
        document.getElementById('splitModeRanges').style.display = splitState.mode === 'ranges' ? '' : 'none';
        document.getElementById('splitModeFixed').style.display = splitState.mode === 'fixed' ? '' : 'none';
        document.getElementById('splitPageGrid').style.display = splitState.mode === 'visual' ? '' : 'none';
      });
    });

    document.getElementById('splitSelectAllBtn')?.addEventListener('click', () => {
      if (!splitState.fileInfo) return;
      for (let p = 1; p <= splitState.fileInfo.pageCount; p++) splitState.selected.add(p);
      renderSplitGrid();
    });
    document.getElementById('splitClearSelBtn')?.addEventListener('click', () => {
      splitState.selected.clear();
      renderSplitGrid();
    });
    document.getElementById('splitOddBtn')?.addEventListener('click', () => {
      if (!splitState.fileInfo) return;
      splitState.selected = new Set(Array.from({ length: splitState.fileInfo.pageCount }, (_, i) => i + 1).filter(p => p % 2 === 1));
      renderSplitGrid();
    });
    document.getElementById('splitEvenBtn')?.addEventListener('click', () => {
      if (!splitState.fileInfo) return;
      splitState.selected = new Set(Array.from({ length: splitState.fileInfo.pageCount }, (_, i) => i + 1).filter(p => p % 2 === 0));
      renderSplitGrid();
    });
    document.getElementById('splitBtn')?.addEventListener('click', executeSplit);
  }

  // ============================================================
  // TOOL 4: ORGANIZE PDF (REORDER, ROTATE, DUPLICATE, DELETE)
  // ============================================================
  const organizeState = { sources: [], pages: [], dragIdx: null };

  async function addOrganizeFiles(files) {
    P.showProgress('PDF Sayfaları Yükleniyor...', 'Sayfalar okunuyor...', 10);
    try {
      for (const file of files) {
        const info = await readPdfFileInfo(file);
        const sourceIdx = organizeState.sources.length;
        organizeState.sources.push(info);
        const startPos = organizeState.pages.length;

        for (let p = 1; p <= info.pageCount; p++) {
          organizeState.pages.push({
            sourceIdx,
            pageIndex0: p - 1,
            pageNum: p,
            rotation: 0,
            blank: false,
            thumbUrl: '',
            label: `${info.name} (S.${p})`,
          });
        }

        if (info.pdfJsDoc) {
          renderAllPageThumbs(info.pdfJsDoc, info.pageCount, (pageNum, url) => {
            const target = organizeState.pages.find(pg => !pg.blank && pg.sourceIdx === sourceIdx && pg.pageNum === pageNum);
            if (target) target.thumbUrl = url;
            document.querySelectorAll('#organizePageGrid .page-thumb-card').forEach(card => {
              const idx = parseInt(card.dataset.idx, 10);
              const pg = organizeState.pages[idx];
              if (pg && !pg.blank && pg.sourceIdx === sourceIdx && pg.pageNum === pageNum) {
                const img = card.querySelector('img');
                if (img) img.src = url;
              }
            });
          });
        }
        if (startPos === 0) {
          document.getElementById('organizeFilename').value = `${P.splitNameExt(info.name).stem}-duzenlenmis`;
        }
      }

      renderOrganizeGrid();
      P.showToast(`${files.length} PDF sayfası eklendi ✓`, 'success');
    } catch (err) {
      P.showToast(err.message, 'error');
    } finally {
      P.hideProgress();
    }
  }

  function renderOrganizeGrid() {
    const ws = document.getElementById('organizeWorkspace');
    const grid = document.getElementById('organizePageGrid');
    const countEl = document.getElementById('organizePageCount');
    if (!ws || !grid) return;

    const hasPages = organizeState.pages.length > 0;
    ws.style.display = hasPages ? '' : 'none';
    if (!hasPages) return;

    if (countEl) countEl.textContent = `${organizeState.pages.length} sayfa`;

    grid.innerHTML = '';
    organizeState.pages.forEach((pg, idx) => {
      const card = document.createElement('div');
      card.className = 'page-thumb-card';
      card.draggable = true;
      card.dataset.idx = String(idx);
      card.title = pg.label;

      const imgHtml = pg.blank
        ? '<span style="color:#6b7280;font-size:0.8rem;font-weight:600">Boş Sayfa</span>'
        : `<img src="${pg.thumbUrl}" alt="${P.escapeHtml(pg.label)}" style="transform:rotate(${pg.rotation}deg)" loading="lazy" />`;

      card.innerHTML = `
        <div class="page-thumb-img-wrap">${imgHtml}</div>
        <div class="page-thumb-footer">
          <strong>${idx + 1}. ${pg.blank ? 'Boş' : `S.${pg.pageNum}`}</strong>
          <div class="page-thumb-actions">
            <button class="mini-btn" type="button" data-act="rotL" title="Sola Döndür">↺</button>
            <button class="mini-btn" type="button" data-act="rotR" title="Sağa Döndür">↻</button>
            <button class="mini-btn" type="button" data-act="dup" title="Çoğalt">⧉</button>
            ${pg.blank ? '' : '<button class="mini-btn" type="button" data-act="zoom" title="Büyüt">👁</button>'}
            <button class="mini-btn danger" type="button" data-act="del" title="Sil">✕</button>
          </div>
        </div>
      `;

      card.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn) return;
        const act = btn.dataset.act;
        if (act === 'rotL') { pg.rotation = (pg.rotation - 90 + 360) % 360; renderOrganizeGrid(); }
        else if (act === 'rotR') { pg.rotation = (pg.rotation + 90) % 360; renderOrganizeGrid(); }
        else if (act === 'dup') {
          organizeState.pages.splice(idx + 1, 0, { ...pg });
          renderOrganizeGrid();
        } else if (act === 'del') {
          organizeState.pages.splice(idx, 1);
          renderOrganizeGrid();
        } else if (act === 'zoom' && pg.thumbUrl) {
          const items = organizeState.pages.filter(x => x.thumbUrl).map(x => ({ src: x.thumbUrl, label: x.label }));
          const zIdx = items.findIndex(x => x.src === pg.thumbUrl);
          if (items.length) P.openLightboxList(items, Math.max(0, zIdx));
        }
      });

      card.addEventListener('dragstart', () => { organizeState.dragIdx = idx; card.classList.add('dragging'); });
      card.addEventListener('dragend', () => {
        organizeState.dragIdx = null;
        card.classList.remove('dragging');
        grid.querySelectorAll('.page-thumb-card').forEach(el => el.classList.remove('drag-target'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (organizeState.dragIdx !== null && organizeState.dragIdx !== idx) card.classList.add('drag-target');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-target'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-target');
        if (organizeState.dragIdx !== null && organizeState.dragIdx !== idx) {
          const [moved] = organizeState.pages.splice(organizeState.dragIdx, 1);
          organizeState.pages.splice(idx, 0, moved);
          organizeState.dragIdx = null;
          renderOrganizeGrid();
        }
      });

      grid.appendChild(card);
    });
  }

  async function executeOrganizeSave() {
    if (!organizeState.pages.length) return;
    const outName = P.sanitizeFilename(document.getElementById('organizeFilename')?.value, 'duzenlenmis-pdf');
    P.showProgress('PDF Oluşturuluyor...', 'Sayfalar işleniyor...', 10);

    try {
      const outDoc = await global.PDFLib.PDFDocument.create();
      const loadedSrcs = new Map();

      for (let i = 0; i < organizeState.pages.length; i++) {
        const item = organizeState.pages[i];
        P.updateProgress(Math.round(((i + 1) / organizeState.pages.length) * 90), `Sayfa ${i + 1} / ${organizeState.pages.length}...`);

        if (item.blank) {
          outDoc.addPage([595.28, 841.89]);
          continue;
        }

        if (!loadedSrcs.has(item.sourceIdx)) {
          loadedSrcs.set(item.sourceIdx, await global.PDFLib.PDFDocument.load(organizeState.sources[item.sourceIdx].bytes));
        }
        const srcDoc = loadedSrcs.get(item.sourceIdx);
        const [copiedPage] = await outDoc.copyPages(srcDoc, [item.pageIndex0]);
        if (item.rotation !== 0) {
          const currAngle = copiedPage.getRotation()?.angle || 0;
          copiedPage.setRotation(global.PDFLib.degrees((currAngle + item.rotation) % 360));
        }
        outDoc.addPage(copiedPage);
      }

      const outBytes = await outDoc.save();
      P.downloadBytes(outBytes, `${outName}.pdf`);
      P.hideProgress();
      P.showToast(`✓ ${outDoc.getPageCount()} sayfalık PDF kaydedildi!`, 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function initOrganizeTool() {
    bindSingleOrMultiPdfZone({
      dropZoneId: 'organizeDropZone',
      selectBtnId: 'organizeSelectBtn',
      inputId: 'organizeFileInput',
      multiple: true,
      onPdfFiles: addOrganizeFiles,
    });
    document.getElementById('organizeAddMoreBtn')?.addEventListener('click', () => document.getElementById('organizeFileInput')?.click());
    document.getElementById('organizeRotateLeftAll')?.addEventListener('click', () => {
      organizeState.pages.forEach(p => { p.rotation = (p.rotation - 90 + 360) % 360; });
      renderOrganizeGrid();
    });
    document.getElementById('organizeRotateRightAll')?.addEventListener('click', () => {
      organizeState.pages.forEach(p => { p.rotation = (p.rotation + 90) % 360; });
      renderOrganizeGrid();
    });
    document.getElementById('organizeReverseBtn')?.addEventListener('click', () => {
      organizeState.pages.reverse();
      renderOrganizeGrid();
    });
    document.getElementById('organizeAddBlankBtn')?.addEventListener('click', () => {
      organizeState.pages.push({ blank: true, rotation: 0, label: 'Boş Sayfa' });
      renderOrganizeGrid();
    });
    document.getElementById('organizeClearBtn')?.addEventListener('click', () => {
      organizeState.sources = [];
      organizeState.pages = [];
      renderOrganizeGrid();
    });
    document.getElementById('organizeBtn')?.addEventListener('click', executeOrganizeSave);
  }

  // ============================================================
  // TOOL 5: PDF -> IMAGE
  // ============================================================
  const p2iState = { fileInfo: null, selected: new Set(), thumbs: new Map(), results: [] };

  async function loadP2iPdf(files) {
    P.showProgress('PDF Yükleniyor...', 'Sayfalar hazırlanıyor...', 15);
    try {
      const info = await readPdfFileInfo(files[0]);
      if (!info.pdfJsDoc) throw new Error('PDF sayfaları tarayıcıda görüntülenemedi.');
      p2iState.fileInfo = info;
      p2iState.selected = new Set(Array.from({ length: info.pageCount }, (_, i) => i + 1));
      p2iState.thumbs = new Map();
      p2iState.results = [];

      document.getElementById('p2iUploadWrap').style.display = 'none';
      document.getElementById('p2iWorkspace').style.display = '';
      document.getElementById('p2iResults').style.display = 'none';
      document.getElementById('p2iFileInfo').textContent = `${info.name} • ${info.pageCount} sayfa`;

      renderP2iGrid();
      P.hideProgress();

      renderAllPageThumbs(info.pdfJsDoc, info.pageCount, (pageNum, url) => {
        p2iState.thumbs.set(pageNum, url);
        const img = document.querySelector(`#p2iPageGrid [data-page="${pageNum}"] img`);
        if (img) img.src = url;
      });
    } catch (err) {
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function renderP2iGrid() {
    const grid = document.getElementById('p2iPageGrid');
    if (!grid || !p2iState.fileInfo) return;
    grid.innerHTML = '';
    for (let p = 1; p <= p2iState.fileInfo.pageCount; p++) {
      const card = document.createElement('div');
      card.className = 'page-thumb-card' + (p2iState.selected.has(p) ? ' selected' : '');
      card.dataset.page = String(p);
      card.innerHTML = `
        <div class="page-thumb-img-wrap">
          <img src="${p2iState.thumbs.get(p) || ''}" alt="Sayfa ${p}" loading="lazy" />
        </div>
        <div class="page-thumb-footer">
          <strong>Sayfa ${p}</strong>
          <span>${p2iState.selected.has(p) ? '✓ Seçili' : 'Seç'}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        if (p2iState.selected.has(p)) p2iState.selected.delete(p);
        else p2iState.selected.add(p);
        renderP2iGrid();
      });
      grid.appendChild(card);
    }
  }

  async function executePdfToImages() {
    if (!p2iState.fileInfo?.pdfJsDoc) return;
    const pages = Array.from(p2iState.selected).sort((a, b) => a - b);
    if (!pages.length) {
      P.showToast('En az 1 sayfa seçin!', 'error');
      return;
    }

    const mime = document.getElementById('p2iFormat')?.value || 'image/jpeg';
    const scale = parseFloat(document.getElementById('p2iScale')?.value || '2') || 2;
    const quality = parseFloat(document.getElementById('p2iQuality')?.value || '0.88') || 0.88;
    const ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
    const baseName = P.sanitizeFilename(P.splitNameExt(p2iState.fileInfo.name).stem, 'sayfa');

    P.showProgress('Fotoğraflar Oluşturuluyor...', 'Başlıyor...', 0);
    p2iState.results = [];

    try {
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        P.updateProgress(Math.round(((i + 1) / pages.length) * 95), `Sayfa ${p} dönüştürülüyor (${i + 1}/${pages.length})...`);
        await P.sleep(10);
        const dataUrl = await P.renderPdfPageToDataUrl(p2iState.fileInfo.pdfJsDoc, p, { scale, mime, quality });
        p2iState.results.push({ pageNum: p, dataUrl, filename: `${baseName}_sayfa_${p}.${ext}` });
      }

      const resGrid = document.getElementById('p2iResultGrid');
      const resWrap = document.getElementById('p2iResults');
      resGrid.innerHTML = '';
      p2iState.results.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'photo-card';
        card.style.cursor = 'pointer';
        card.innerHTML = `
          <img src="${item.dataUrl}" alt="${P.escapeHtml(item.filename)}" />
          <div class="photo-card-index">${item.pageNum}</div>
          <div class="photo-card-name">${P.escapeHtml(item.filename)}</div>
        `;
        card.addEventListener('click', () => {
          P.downloadBytes(dataUrlToUint8(item.dataUrl), item.filename, mime);
        });
        resGrid.appendChild(card);
      });
      resWrap.style.display = '';
      P.hideProgress();
      P.showToast(`✓ ${p2iState.results.length} görsel hazır! Tek tıkla veya ZIP olarak indirin.`, 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function initPdfToImageTool() {
    bindSingleOrMultiPdfZone({
      dropZoneId: 'p2iDropZone',
      selectBtnId: 'p2iSelectBtn',
      inputId: 'p2iFileInput',
      multiple: false,
      onPdfFiles: loadP2iPdf,
    });
    document.getElementById('p2iChangeBtn')?.addEventListener('click', () => document.getElementById('p2iFileInput')?.click());
    document.getElementById('p2iSelectAllBtn')?.addEventListener('click', () => {
      if (!p2iState.fileInfo) return;
      for (let p = 1; p <= p2iState.fileInfo.pageCount; p++) p2iState.selected.add(p);
      renderP2iGrid();
    });
    document.getElementById('p2iClearSelBtn')?.addEventListener('click', () => {
      p2iState.selected.clear();
      renderP2iGrid();
    });
    document.getElementById('p2iFormat')?.addEventListener('change', (e) => {
      const grp = document.getElementById('p2iQualityGroup');
      if (grp) grp.style.display = e.target.value === 'image/png' ? 'none' : '';
    });
    document.getElementById('p2iConvertBtn')?.addEventListener('click', executePdfToImages);
    document.getElementById('p2iDownloadZipBtn')?.addEventListener('click', async () => {
      if (!p2iState.results.length) return;
      const zip = new global.JSZip();
      p2iState.results.forEach(item => zip.file(item.filename, dataUrlToUint8(item.dataUrl)));
      const blob = await zip.generateAsync({ type: 'blob' });
      const baseName = P.sanitizeFilename(P.splitNameExt(p2iState.fileInfo?.name || 'gorseller').stem, 'gorseller');
      P.downloadBlob(blob, `${baseName}-gorseller.zip`);
    });
  }

  // ============================================================
  // TOOL 6: COMPRESS PDF
  // ============================================================
  const compressState = { fileInfo: null, compressedBytes: null, outFilename: 'sikistirilmis-pdf.pdf' };

  async function loadCompressPdf(files) {
    P.showProgress('PDF Analiz Ediliyor...', 'Dosya okunuyor...', 20);
    try {
      const info = await readPdfFileInfo(files[0]);
      if (!info.pdfJsDoc) throw new Error('PDF tarayıcıda işlenemedi.');
      compressState.fileInfo = info;
      compressState.compressedBytes = null;

      document.getElementById('compressUploadWrap').style.display = 'none';
      document.getElementById('compressWorkspace').style.display = '';
      document.getElementById('compressResultCard').style.display = 'none';
      document.getElementById('compressFileInfo').textContent = `${info.name} • ${info.pageCount} sayfa • ${P.formatBytes(info.size)}`;
      document.getElementById('compressFilename').value = `${P.splitNameExt(info.name).stem}-sikistirilmis`;
      P.hideProgress();
    } catch (err) {
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  async function executeCompress() {
    if (!compressState.fileInfo?.pdfJsDoc) return;
    const preset = document.getElementById('compressPreset')?.value || 'recommended';
    let scale = 1.5;
    let quality = 0.75;
    if (preset === 'extreme') { scale = 1.1; quality = 0.55; }
    else if (preset === 'low') { scale = 2.0; quality = 0.88; }
    else if (preset === 'custom') {
      scale = parseFloat(document.getElementById('compressScale')?.value || '1.5');
      quality = (parseInt(document.getElementById('compressQuality')?.value || '75', 10)) / 100;
    }

    const outName = P.sanitizeFilename(document.getElementById('compressFilename')?.value, 'sikistirilmis-pdf');
    compressState.outFilename = `${outName}.pdf`;

    P.showProgress('PDF Sıkıştırılıyor...', 'Sayfalar optimize ediliyor...', 5);
    try {
      const { pdfJsDoc, pageCount, size: origSize } = compressState.fileInfo;
      const outDoc = await global.PDFLib.PDFDocument.create();

      for (let p = 1; p <= pageCount; p++) {
        P.updateProgress(Math.round((p / pageCount) * 92), `Sayfa ${p} / ${pageCount} sıkıştırılıyor...`);
        await P.sleep(10);
        const page = await pdfJsDoc.getPage(p);
        const origVp = page.getViewport({ scale: 1 });
        const dataUrl = await P.renderPdfPageToDataUrl(pdfJsDoc, p, { scale, mime: 'image/jpeg', quality });
        const jpgBytes = dataUrlToUint8(dataUrl);
        const embedded = await outDoc.embedJpg(jpgBytes);
        const outPage = outDoc.addPage([origVp.width, origVp.height]);
        outPage.drawImage(embedded, { x: 0, y: 0, width: origVp.width, height: origVp.height });
      }

      const newBytes = await outDoc.save();
      compressState.compressedBytes = newBytes;

      const diffPct = origSize > 0 ? Math.round(((origSize - newBytes.length) / origSize) * 100) : 0;
      document.getElementById('compressBeforeSize').textContent = P.formatBytes(origSize);
      document.getElementById('compressAfterSize').textContent = P.formatBytes(newBytes.length);
      document.getElementById('compressSavingsBadge').textContent =
        diffPct >= 0 ? `%${diffPct} daha küçük` : `+%${Math.abs(diffPct)} (zaten sıkıştırılmış)`;
      document.getElementById('compressResultCard').style.display = '';

      P.hideProgress();
      P.showToast('Sıkıştırma tamamlandı! ✓', 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function initCompressTool() {
    bindSingleOrMultiPdfZone({
      dropZoneId: 'compressDropZone',
      selectBtnId: 'compressSelectBtn',
      inputId: 'compressFileInput',
      multiple: false,
      onPdfFiles: loadCompressPdf,
    });
    document.getElementById('compressChangeBtn')?.addEventListener('click', () => document.getElementById('compressFileInput')?.click());
    document.getElementById('compressPreset')?.addEventListener('change', (e) => {
      document.getElementById('compressCustomControls').style.display = e.target.value === 'custom' ? '' : 'none';
    });
    document.getElementById('compressScale')?.addEventListener('input', (e) => {
      document.getElementById('compressScaleVal').textContent = `${e.target.value}×`;
    });
    document.getElementById('compressQuality')?.addEventListener('input', (e) => {
      document.getElementById('compressQualityVal').textContent = `%${e.target.value}`;
    });
    document.getElementById('compressBtn')?.addEventListener('click', executeCompress);
    document.getElementById('compressDownloadBtn')?.addEventListener('click', () => {
      if (compressState.compressedBytes) P.downloadBytes(compressState.compressedBytes, compressState.outFilename);
    });
  }

  // ============================================================
  // TOOL 7: WATERMARK & PAGE NUMBERS
  // ============================================================
  const wmState = { fileInfo: null, basePreviewImg: null };

  async function loadWatermarkPdf(files) {
    P.showProgress('PDF Yükleniyor...', 'Önizleme hazırlanıyor...', 20);
    try {
      const info = await readPdfFileInfo(files[0]);
      wmState.fileInfo = info;

      document.getElementById('wmUploadWrap').style.display = 'none';
      document.getElementById('wmWorkspace').style.display = '';
      document.getElementById('wmFileInfo').textContent = `${info.name} • ${info.pageCount} sayfa`;
      document.getElementById('wmFilename').value = `${P.splitNameExt(info.name).stem}-filigranli`;

      if (info.firstThumb) {
        wmState.basePreviewImg = await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = info.firstThumb;
        });
      }
      renderWatermarkPreview();
      P.hideProgress();
    } catch (err) {
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function formatNumberLabel(fmt, num, total) {
    if (fmt === 'plain') return String(num);
    if (fmt === 'sayfa') return `Sayfa ${num} / ${total}`;
    return `${num} / ${total}`;
  }

  function renderWatermarkPreview() {
    const canvas = document.getElementById('wmPreviewCanvas');
    if (!canvas || !wmState.fileInfo) return;
    const ctx = canvas.getContext('2d');
    const w = wmState.basePreviewImg ? wmState.basePreviewImg.naturalWidth : 300;
    const h = wmState.basePreviewImg ? wmState.basePreviewImg.naturalHeight : 420;
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    if (wmState.basePreviewImg) ctx.drawImage(wmState.basePreviewImg, 0, 0, w, h);

    const enableText = document.getElementById('wmEnableText')?.checked;
    const wmText = (document.getElementById('wmText')?.value || '').trim();
    const opacity = (parseInt(document.getElementById('wmOpacity')?.value || '25', 10)) / 100;
    const fontSize = Math.max(10, Math.round((parseInt(document.getElementById('wmFontSize')?.value || '44', 10) * w) / 595));
    const angle = parseInt(document.getElementById('wmAngle')?.value || '-45', 10);
    const color = document.getElementById('wmColor')?.value || '#7c3aed';
    const pos = document.getElementById('wmPosition')?.value || 'center';

    if (enableText && wmText) {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.font = `700 ${fontSize}px Inter, "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const drawAt = (cx, cy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((angle * Math.PI) / 180);
        ctx.fillText(wmText, 0, 0);
        ctx.restore();
      };

      if (pos === 'tile') {
        for (let r = 0.2; r <= 0.85; r += 0.32) {
          for (let c = 0.25; c <= 0.8; c += 0.5) drawAt(w * c, h * r);
        }
      } else if (pos === 'top') drawAt(w / 2, h * 0.16);
      else if (pos === 'bottom') drawAt(w / 2, h * 0.84);
      else drawAt(w / 2, h / 2);
      ctx.restore();
    }

    const enableNum = document.getElementById('wmEnableNumbers')?.checked;
    if (enableNum) {
      const fmt = document.getElementById('wmNumFormat')?.value || 'slash';
      const numPos = document.getElementById('wmNumPosition')?.value || 'bottom-center';
      const start = parseInt(document.getElementById('wmNumStart')?.value || '1', 10) || 1;
      const numColor = document.getElementById('wmNumColor')?.value || '#1f2937';
      const label = formatNumberLabel(fmt, start, wmState.fileInfo.pageCount + start - 1);
      const nf = Math.max(9, Math.round((12 * w) / 595));
      ctx.save();
      ctx.fillStyle = numColor;
      ctx.font = `700 ${nf}px Inter, "Segoe UI", Arial, sans-serif`;
      ctx.textBaseline = 'middle';
      const padX = w * 0.06;
      const y = numPos.startsWith('top') ? h * 0.06 : h * 0.94;
      if (numPos.endsWith('left')) { ctx.textAlign = 'left'; ctx.fillText(label, padX, y); }
      else if (numPos.endsWith('right')) { ctx.textAlign = 'right'; ctx.fillText(label, w - padX, y); }
      else { ctx.textAlign = 'center'; ctx.fillText(label, w / 2, y); }
      ctx.restore();
    }
  }

  async function executeWatermarkAndNumbers() {
    if (!wmState.fileInfo) return;
    const enableText = document.getElementById('wmEnableText')?.checked;
    const enableNum = document.getElementById('wmEnableNumbers')?.checked;
    if (!enableText && !enableNum) {
      P.showToast('En az bir filigran veya sayfa numarası seçeneğini işaretleyin.', 'error');
      return;
    }

    const outName = P.sanitizeFilename(document.getElementById('wmFilename')?.value, 'filigranli-pdf');
    const wmText = (document.getElementById('wmText')?.value || '').trim();
    const opacity = (parseInt(document.getElementById('wmOpacity')?.value || '25', 10)) / 100;
    const fontSize = parseInt(document.getElementById('wmFontSize')?.value || '44', 10) || 44;
    const angle = parseInt(document.getElementById('wmAngle')?.value || '-45', 10) || 0;
    const color = document.getElementById('wmColor')?.value || '#7c3aed';
    const pos = document.getElementById('wmPosition')?.value || 'center';

    const numFmt = document.getElementById('wmNumFormat')?.value || 'slash';
    const numPos = document.getElementById('wmNumPosition')?.value || 'bottom-center';
    const numStart = parseInt(document.getElementById('wmNumStart')?.value || '1', 10) || 1;
    const numColor = document.getElementById('wmNumColor')?.value || '#1f2937';

    P.showProgress('PDF Güncelleniyor...', 'Filigran ve numaralar ekleniyor...', 10);
    try {
      const pdfDoc = await global.PDFLib.PDFDocument.load(wmState.fileInfo.bytes);
      const pages = pdfDoc.getPages();
      const total = pages.length;

      let wmImg = null;
      let wmW = 0;
      let wmH = 0;
      if (enableText && wmText) {
        const stamp = P.createTextStampPng(wmText, { fontSize, color, opacity, bold: true });
        wmImg = await pdfDoc.embedPng(dataUrlToUint8(stamp.dataUrl));
        wmW = stamp.widthPt;
        wmH = stamp.heightPt;
      }

      for (let i = 0; i < total; i++) {
        P.updateProgress(Math.round(((i + 1) / total) * 90), `Sayfa ${i + 1} / ${total} işleniyor...`);
        const page = pages[i];
        const { width, height } = page.getSize();

        if (wmImg) {
          const drawStamp = (cx, cy) => {
            const rad = (-angle * Math.PI) / 180;
            const dx = (wmW / 2) * Math.cos(rad) - (wmH / 2) * Math.sin(rad);
            const dy = (wmW / 2) * Math.sin(rad) + (wmH / 2) * Math.cos(rad);
            page.drawImage(wmImg, {
              x: cx - dx,
              y: cy - dy,
              width: wmW,
              height: wmH,
              rotate: global.PDFLib.degrees(-angle),
            });
          };

          if (pos === 'tile') {
            for (const ry of [0.22, 0.5, 0.78]) {
              for (const rx of [0.25, 0.75]) drawStamp(width * rx, height * ry);
            }
          } else if (pos === 'top') drawStamp(width / 2, height * 0.84);
          else if (pos === 'bottom') drawStamp(width / 2, height * 0.16);
          else drawStamp(width / 2, height / 2);
        }

        if (enableNum) {
          const numText = formatNumberLabel(numFmt, numStart + i, numStart + total - 1);
          const numStamp = P.createTextStampPng(numText, { fontSize: 12, color: numColor, opacity: 0.95, bold: true });
          const numImg = await pdfDoc.embedPng(dataUrlToUint8(numStamp.dataUrl));
          const nw = numStamp.widthPt;
          const nh = numStamp.heightPt;
          const marginX = 24;
          const marginY = 18;
          const ny = numPos.startsWith('top') ? height - nh - marginY : marginY;
          let nx = (width - nw) / 2;
          if (numPos.endsWith('left')) nx = marginX;
          else if (numPos.endsWith('right')) nx = width - nw - marginX;
          page.drawImage(numImg, { x: nx, y: ny, width: nw, height: nh });
        }
      }

      const outBytes = await pdfDoc.save();
      P.downloadBytes(outBytes, `${outName}.pdf`);
      P.hideProgress();
      P.showToast('✓ PDF güncellendi ve indirildi!', 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast(err.message, 'error');
    }
  }

  function initWatermarkTool() {
    bindSingleOrMultiPdfZone({
      dropZoneId: 'wmDropZone',
      selectBtnId: 'wmSelectBtn',
      inputId: 'wmFileInput',
      multiple: false,
      onPdfFiles: loadWatermarkPdf,
    });
    document.getElementById('wmChangeBtn')?.addEventListener('click', () => document.getElementById('wmFileInput')?.click());

    const liveIds = ['wmEnableText', 'wmText', 'wmPosition', 'wmOpacity', 'wmAngle', 'wmFontSize', 'wmColor', 'wmEnableNumbers', 'wmNumFormat', 'wmNumPosition', 'wmNumStart', 'wmNumColor'];
    liveIds.forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        if (id === 'wmOpacity') {
          document.getElementById('wmOpacityVal').textContent = `%${document.getElementById('wmOpacity').value}`;
        }
        renderWatermarkPreview();
      });
      document.getElementById(id)?.addEventListener('change', renderWatermarkPreview);
    });
    document.getElementById('wmApplyBtn')?.addEventListener('click', executeWatermarkAndNumbers);
  }

  // ─── Smart Routing for PDFs Dropped on Photo->PDF ────────────
  P.routeDroppedPdfs = async function routeDroppedPdfs(pdfFiles) {
    if (!pdfFiles.length) return;
    if (pdfFiles.length === 1) {
      P.switchTool('organize-pdf');
      await addOrganizeFiles(pdfFiles);
      P.showToast('PDF dosyası "PDF Düzenle" aracında açıldı.', 'success');
    } else {
      P.switchTool('merge-pdf');
      await addMergeFiles(pdfFiles);
      P.showToast('PDF dosyaları "PDF Birleştir" aracına aktarıldı.', 'success');
    }
  };

  function initAllPdfTools() {
    initMergeTool();
    initSplitTool();
    initOrganizeTool();
    initPdfToImageTool();
    initCompressTool();
    initWatermarkTool();
  }

  P.pdfTools = {
    init: initAllPdfTools,
    addMergeFiles,
    loadSplitPdf,
    addOrganizeFiles,
    loadP2iPdf,
    loadCompressPdf,
    loadWatermarkPdf,
    executeMerge,
    executeSplit,
    executeOrganizeSave,
    executePdfToImages,
    executeCompress,
    executeWatermarkAndNumbers,
  };
})(window);
