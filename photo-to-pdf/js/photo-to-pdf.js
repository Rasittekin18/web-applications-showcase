/* ============================================================
   js/photo-to-pdf.js — PhotoPDF Studio | Photo/Folder to PDF
   ============================================================ */

'use strict';

(function initPhotoToPdfModule(global) {
  const P = global.PhotoPDF;

  let photos = [];
  let dragSrcIndex = null;
  let nextPhotoId = 1;
  let activeFolderName = '';
  let filenameTouched = false;
  let directoryPickerBlocked = false;
  let editingIndex = null;
  let editorDraft = null;

  function createDefaultEdits() {
    return {
      rotation: 0,
      flipH: false,
      flipV: false,
      filter: 'none', // 'none' | 'doc' | 'grayscale' | 'vivid'
      brightness: 100,
      contrast: 100,
    };
  }

  function hasNonDefaultEdits(edits) {
    return (
      edits.rotation !== 0 ||
      edits.flipH ||
      edits.flipV ||
      edits.filter !== 'none' ||
      edits.brightness !== 100 ||
      edits.contrast !== 100
    );
  }

  function getEls() {
    return {
      uploadZone: document.getElementById('uploadZone'),
      fileInput: document.getElementById('fileInput'),
      folderInput: document.getElementById('folderInput'),
      selectBtn: document.getElementById('selectBtn'),
      selectFolderBtn: document.getElementById('selectFolderBtn'),
      addMoreBtn: document.getElementById('addMoreBtn'),
      addFolderBtn: document.getElementById('addFolderBtn'),
      rotateAllLeftBtn: document.getElementById('rotateAllLeftBtn'),
      rotateAllRightBtn: document.getElementById('rotateAllRightBtn'),
      docFilterAllBtn: document.getElementById('docFilterAllBtn'),
      clearAllBtn: document.getElementById('clearAllBtn'),
      controlsSection: document.getElementById('controlsSection'),
      previewSection: document.getElementById('previewSection'),
      convertSection: document.getElementById('convertSection'),
      photoGrid: document.getElementById('photoGrid'),
      photoCountText: document.getElementById('photoCountText'),
      folderBadge: document.getElementById('folderBadge'),
      folderBadgeText: document.getElementById('folderBadgeText'),
      sortOrderSelect: document.getElementById('sortOrder'),
      photosPerPage: document.getElementById('photosPerPage'),
      convertPhotoCount: document.getElementById('convertPhotoCount'),
      convertPageEstimate: document.getElementById('convertPageEstimate'),
      convertBtn: document.getElementById('convertBtn'),
      pdfFilenameInput: document.getElementById('pdfFilename'),
      bgColorInput: document.getElementById('bgColor'),
      colorLabel: document.getElementById('colorLabel'),
      bgSwatches: document.getElementById('bgSwatches'),
      // Image Editor Modal
      editorModal: document.getElementById('imageEditorModal'),
      editorCanvas: document.getElementById('editorCanvas'),
      editorRotateLeft: document.getElementById('editorRotateLeft'),
      editorRotateRight: document.getElementById('editorRotateRight'),
      editorFlipH: document.getElementById('editorFlipH'),
      editorFlipV: document.getElementById('editorFlipV'),
      editorFilterPreset: document.getElementById('editorFilterPreset'),
      editorBrightness: document.getElementById('editorBrightness'),
      editorContrast: document.getElementById('editorContrast'),
      editorBrightnessVal: document.getElementById('editorBrightnessVal'),
      editorContrastVal: document.getElementById('editorContrastVal'),
      editorResetBtn: document.getElementById('editorResetBtn'),
      editorCancelBtn: document.getElementById('editorCancelBtn'),
      editorSaveBtn: document.getElementById('editorSaveBtn'),
      editorCloseBtn: document.getElementById('editorCloseBtn'),
    };
  }

  // ─── Sorting ─────────────────────────────────────────────────
  function getSortComparator(mode) {
    switch (mode) {
      case 'natural-asc':
        return (a, b) => P.comparePathsNatural(a.relativePath, b.relativePath) || (a.id - b.id);
      case 'natural-desc':
        return (a, b) => P.comparePathsNatural(b.relativePath, a.relativePath) || (a.id - b.id);
      case 'date-asc':
        return (a, b) => ((a.lastModified || 0) - (b.lastModified || 0)) || P.comparePathsNatural(a.relativePath, b.relativePath) || (a.id - b.id);
      case 'date-desc':
        return (a, b) => ((b.lastModified || 0) - (a.lastModified || 0)) || P.comparePathsNatural(a.relativePath, b.relativePath) || (a.id - b.id);
      case 'size-desc':
        return (a, b) => ((b.file?.size || 0) - (a.file?.size || 0)) || P.comparePathsNatural(a.relativePath, b.relativePath) || (a.id - b.id);
      default:
        return null;
    }
  }

  function applySort(mode, shouldRender = true) {
    const comparator = getSortComparator(mode);
    if (!comparator) return;
    photos.sort(comparator);
    if (shouldRender) {
      renderGrid();
      P.showToast('Sıralama güncellendi', 'success');
    }
  }

  // ─── Folder Picker ───────────────────────────────────────────
  async function openFolderPicker() {
    const { folderInput } = getEls();
    const canUseDirectoryPicker =
      !directoryPickerBlocked &&
      typeof global.showDirectoryPicker === 'function' &&
      global.isSecureContext &&
      global.location?.protocol !== 'file:';

    if (canUseDirectoryPicker) {
      try {
        const dirHandle = await global.showDirectoryPicker({ mode: 'read' });
        const collected = [];
        await P.readDirectoryHandle(dirHandle, dirHandle.name, collected);
        if (collected.length) {
          addPhotos(collected, { rootFolderName: dirHandle.name, fromFolder: true });
        } else {
          P.showToast('Seçilen klasörde geçerli görüntü dosyası bulunamadı.', 'error');
        }
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        directoryPickerBlocked = true;
        console.warn('showDirectoryPicker fallback to folderInput:', err);
        if (folderInput && 'webkitdirectory' in folderInput) {
          try {
            folderInput.click();
            return;
          } catch {
            P.showToast('Klasör seçiciyi açmak için Klasör Seç butonuna tekrar tıklayın.', 'error');
            return;
          }
        }
      }
    }

    if (folderInput && 'webkitdirectory' in folderInput) {
      folderInput.click();
    } else {
      P.showToast('Tarayıcınız klasör seçimini desteklemiyor. Klasörü sürükleyip bırakabilirsiniz.', 'error');
    }
  }

  // ─── Add / Remove / Transform Photos ─────────────────────────
  function addPhotos(rawItems, { rootFolderName = '', fromFolder = false } = {}) {
    const { sortOrderSelect, pdfFilenameInput } = getEls();
    const normalized = rawItems.map(item =>
      item instanceof File
        ? { file: item, relativePath: item.webkitRelativePath || item.name }
        : item
    );

    const imageItems = normalized.filter(item => P.isImageFile(item.file));
    if (!imageItems.length) {
      const pdfItems = normalized.filter(item => P.isPdfFile(item.file));
      if (pdfItems.length && typeof P.routeDroppedPdfs === 'function') {
        P.routeDroppedPdfs(pdfItems.map(i => i.file));
        return;
      }
      P.showToast(
        fromFolder ? 'Seçilen klasörde geçerli görüntü dosyası bulunamadı.' : 'Desteklenmeyen dosya formatı!',
        'error'
      );
      return;
    }

    const wasEmpty = photos.length === 0;
    const effectiveRoot = rootFolderName || (fromFolder ? P.extractRootFolderName(imageItems) : '');

    const newEntries = imageItems.map(({ file, relativePath }) => {
      const cleanPath = (relativePath || file.name).replace(/\\/g, '/').replace(/^\/+/, '');
      const displayName = P.deriveDisplayName(cleanPath, effectiveRoot, file.name);
      const url = URL.createObjectURL(file);
      return {
        file,
        src: url,
        previewSrc: url,
        name: file.name,
        displayName,
        relativePath: cleanPath,
        lastModified: file.lastModified || 0,
        id: nextPhotoId++,
        edits: createDefaultEdits(),
      };
    });

    newEntries.sort((a, b) => P.comparePathsNatural(a.relativePath, b.relativePath) || (a.id - b.id));
    photos = [...photos, ...newEntries];

    const sortMode = sortOrderSelect ? sortOrderSelect.value : 'natural-asc';
    if (sortMode !== 'manual') {
      applySort(sortMode, false);
    }

    if (effectiveRoot) {
      if (wasEmpty) {
        activeFolderName = effectiveRoot;
        if (!filenameTouched && pdfFilenameInput) {
          pdfFilenameInput.value = effectiveRoot;
        }
      } else if (activeFolderName && activeFolderName !== effectiveRoot) {
        activeFolderName = `${activeFolderName} + …`;
      }
    }

    updateUI();

    const sourceLabel = fromFolder ? 'Klasörden ' : '';
    const sortHint = sortMode === 'natural-asc' ? ' (doğal sırada)' : '';
    P.showToast(`${sourceLabel}${newEntries.length} fotoğraf eklendi${sortHint} ✓`, 'success');
  }

  function revokePhotoUrls(photo) {
    if (!photo) return;
    if (photo.previewSrc && photo.previewSrc !== photo.src && photo.previewSrc.startsWith('blob:')) {
      URL.revokeObjectURL(photo.previewSrc);
    }
    if (photo.src && photo.src.startsWith('blob:')) {
      URL.revokeObjectURL(photo.src);
    }
  }

  function removePhoto(index) {
    const { pdfFilenameInput } = getEls();
    const [removed] = photos.splice(index, 1);
    revokePhotoUrls(removed);
    if (photos.length === 0) {
      activeFolderName = '';
      if (!filenameTouched && pdfFilenameInput) {
        pdfFilenameInput.value = 'fotograf-pdf';
      }
    }
    updateUI();
    if (photos.length === 0) {
      P.showToast('Tüm fotoğraflar kaldırıldı', 'success');
    }
  }

  function clearAllPhotos() {
    const { pdfFilenameInput, sortOrderSelect } = getEls();
    if (photos.length === 0) return;
    photos.forEach(revokePhotoUrls);
    photos = [];
    activeFolderName = '';
    if (!filenameTouched && pdfFilenameInput) pdfFilenameInput.value = 'fotograf-pdf';
    if (sortOrderSelect) sortOrderSelect.value = 'natural-asc';
    updateUI();
    P.showToast('Tüm fotoğraflar temizlendi', 'success');
  }

  function movePhoto(index, delta) {
    const { sortOrderSelect } = getEls();
    const target = index + delta;
    if (target < 0 || target >= photos.length) return;
    const [moved] = photos.splice(index, 1);
    photos.splice(target, 0, moved);
    if (sortOrderSelect) sortOrderSelect.value = 'manual';
    renderGrid();
  }

  async function rotatePhoto(index, deltaDeg) {
    const photo = photos[index];
    if (!photo) return;
    photo.edits.rotation = (photo.edits.rotation + deltaDeg + 360) % 360;
    await refreshPhotoPreview(photo);
    renderGrid();
  }

  async function rotateAll(deltaDeg) {
    if (!photos.length) return;
    for (const p of photos) {
      p.edits.rotation = (p.edits.rotation + deltaDeg + 360) % 360;
      await refreshPhotoPreview(p);
    }
    renderGrid();
    P.showToast('Tüm fotoğraflar döndürüldü', 'success');
  }

  async function toggleDocFilterAll() {
    if (!photos.length) return;
    const allDoc = photos.every(p => p.edits.filter === 'doc');
    const nextFilter = allDoc ? 'none' : 'doc';
    for (const p of photos) {
      p.edits.filter = nextFilter;
      await refreshPhotoPreview(p);
    }
    renderGrid();
    P.showToast(nextFilter === 'doc' ? 'Belge tarama filtresi uygulandı ✨' : 'Filtreler sıfırlandı', 'success');
  }

  function buildCanvasFilterString(edits) {
    const parts = [];
    let b = edits.brightness;
    let c = edits.contrast;
    if (edits.filter === 'doc') {
      parts.push('grayscale(100%)');
      b = Math.round(b * 1.12);
      c = Math.round(c * 1.55);
    } else if (edits.filter === 'grayscale') {
      parts.push('grayscale(100%)');
    } else if (edits.filter === 'vivid') {
      parts.push('saturate(135%)');
      c = Math.round(c * 1.12);
    }
    if (b !== 100) parts.push(`brightness(${b}%)`);
    if (c !== 100) parts.push(`contrast(${c}%)`);
    return parts.length ? parts.join(' ') : 'none';
  }

  function renderTransformedToCanvas(img, edits, maxDim = 0, bgHex = '#ffffff', fillBg = false) {
    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;
    if (maxDim > 0 && Math.max(targetW, targetH) > maxDim) {
      const ratio = maxDim / Math.max(targetW, targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const rotated90 = edits.rotation === 90 || edits.rotation === 270;
    const canvas = document.createElement('canvas');
    canvas.width = rotated90 ? targetH : targetW;
    canvas.height = rotated90 ? targetW : targetH;
    const ctx = canvas.getContext('2d');

    if (fillBg) {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((edits.rotation * Math.PI) / 180);
    ctx.scale(edits.flipH ? -1 : 1, edits.flipV ? -1 : 1);
    if ('filter' in ctx) {
      ctx.filter = buildCanvasFilterString(edits);
    }
    ctx.drawImage(img, -targetW / 2, -targetH / 2, targetW, targetH);
    ctx.restore();

    return canvas;
  }

  function loadImageElement(src, name) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`"${name}" görüntüsü yüklenemedi veya desteklenmiyor.`));
      img.src = src;
    });
  }

  async function refreshPhotoPreview(photo) {
    if (!hasNonDefaultEdits(photo.edits)) {
      if (photo.previewSrc && photo.previewSrc !== photo.src && photo.previewSrc.startsWith('blob:')) {
        URL.revokeObjectURL(photo.previewSrc);
      }
      photo.previewSrc = photo.src;
      return;
    }

    try {
      const img = await loadImageElement(photo.src, photo.name);
      const canvas = renderTransformedToCanvas(img, photo.edits, 420);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      canvas.width = 0;
      canvas.height = 0;
      if (photo.previewSrc && photo.previewSrc !== photo.src && photo.previewSrc.startsWith('blob:')) {
        URL.revokeObjectURL(photo.previewSrc);
      }
      photo.previewSrc = dataUrl;
    } catch (err) {
      console.warn('Preview render warning:', err);
    }
  }

  // ─── UI & Grid Rendering ─────────────────────────────────────
  function updatePageEstimate() {
    const { photosPerPage, convertPageEstimate } = getEls();
    if (!convertPageEstimate) return;
    const perPage = parseInt(photosPerPage?.value || '1', 10) || 1;
    const pages = Math.ceil(photos.length / perPage);
    convertPageEstimate.textContent = `${pages} sayfa PDF`;
  }

  function updateUI() {
    const {
      controlsSection, previewSection, convertSection,
      photoCountText, convertPhotoCount, folderBadge, folderBadgeText,
    } = getEls();

    const count = photos.length;
    const hasPhotos = count > 0;

    if (controlsSection) controlsSection.style.display = hasPhotos ? '' : 'none';
    if (previewSection) previewSection.style.display = hasPhotos ? '' : 'none';
    if (convertSection) convertSection.style.display = hasPhotos ? '' : 'none';

    if (photoCountText) photoCountText.textContent = `${count} fotoğraf`;
    if (convertPhotoCount) convertPhotoCount.textContent = `${count} fotoğraf`;
    updatePageEstimate();

    if (folderBadge && folderBadgeText) {
      if (hasPhotos && activeFolderName) {
        folderBadge.style.display = '';
        folderBadgeText.textContent = activeFolderName;
        folderBadge.title = activeFolderName;
      } else {
        folderBadge.style.display = 'none';
        folderBadgeText.textContent = '';
      }
    }

    renderGrid();
  }

  function renderGrid() {
    const { photoGrid } = getEls();
    if (!photoGrid) return;
    photoGrid.innerHTML = '';
    photos.forEach((photo, index) => {
      photoGrid.appendChild(createPhotoCard(photo, index));
    });
  }

  function createPhotoCard(photo, index) {
    const { sortOrderSelect } = getEls();
    const card = document.createElement('div');
    card.className = 'photo-card';
    card.draggable = true;
    card.dataset.index = index;
    card.title = photo.relativePath || photo.name;

    const label = photo.displayName || photo.name;
    const editedBadge = hasNonDefaultEdits(photo.edits)
      ? '<div class="photo-card-badge-edit">Düzenlendi</div>'
      : '';

    card.innerHTML = `
      <img src="${photo.previewSrc || photo.src}" alt="${P.escapeHtml(label)}" loading="lazy" />
      ${editedBadge}
      <div class="photo-card-overlay">
        <div class="photo-card-actions">
          <button class="card-btn card-btn-dark" title="90° Sola Döndür" type="button" data-action="rot-left" data-index="${index}">↺</button>
          <button class="card-btn card-btn-dark" title="90° Sağa Döndür" type="button" data-action="rot-right" data-index="${index}">↻</button>
          <button class="card-btn card-btn-edit" title="Düzenle &amp; Filtre" type="button" data-action="edit" data-index="${index}">✎</button>
          <button class="card-btn card-btn-view" title="Önizle" type="button" data-action="view" data-index="${index}">
            <svg viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="3" stroke="currentColor" stroke-width="1.5"/><path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" stroke="currentColor" stroke-width="1.5"/></svg>
          </button>
          <button class="card-btn card-btn-remove" title="Kaldır" type="button" data-action="remove" data-index="${index}">
            <svg viewBox="0 0 16 16" fill="none"><path d="M2 4h12M6 4V2h4v2M5 4l.75 9.5h4.5L11 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
        <div class="photo-card-quick">
          <button class="card-btn card-btn-dark" title="Sola Taşı" type="button" data-action="move-prev" data-index="${index}">‹</button>
          <button class="card-btn card-btn-dark" title="Sağa Taşı" type="button" data-action="move-next" data-index="${index}">›</button>
        </div>
      </div>
      <div class="photo-card-index">${index + 1}</div>
      <div class="photo-card-name">${P.escapeHtml(label)}</div>
    `;

    card.addEventListener('dragstart', (e) => {
      dragSrcIndex = index;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });

    card.addEventListener('dragend', () => {
      dragSrcIndex = null;
      card.classList.remove('dragging');
      document.querySelectorAll('.photo-card').forEach(c => c.classList.remove('drag-target'));
    });

    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dragSrcIndex !== null && dragSrcIndex !== index) {
        document.querySelectorAll('.photo-card').forEach(c => c.classList.remove('drag-target'));
        card.classList.add('drag-target');
      }
    });

    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('drag-target');
      if (dragSrcIndex !== null && dragSrcIndex !== index) {
        const moved = photos.splice(dragSrcIndex, 1)[0];
        photos.splice(index, 0, moved);
        dragSrcIndex = null;
        if (sortOrderSelect) sortOrderSelect.value = 'manual';
        renderGrid();
        P.showToast('Sıralama güncellendi', 'success');
      }
    });

    card.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const idx = parseInt(btn.dataset.index, 10);
      if (action === 'remove') removePhoto(idx);
      else if (action === 'view') openPhotoLightbox(idx);
      else if (action === 'rot-left') rotatePhoto(idx, -90);
      else if (action === 'rot-right') rotatePhoto(idx, 90);
      else if (action === 'move-prev') movePhoto(idx, -1);
      else if (action === 'move-next') movePhoto(idx, 1);
      else if (action === 'edit') openImageEditor(idx);
    });

    return card;
  }

  function openPhotoLightbox(index) {
    const items = photos.map(p => ({
      src: p.previewSrc || p.src,
      label: p.displayName || p.name,
    }));
    P.openLightboxList(items, index);
  }

  // ─── Image Editor Modal ──────────────────────────────────────
  async function openImageEditor(index) {
    const { editorModal } = getEls();
    const photo = photos[index];
    if (!photo || !editorModal) return;
    editingIndex = index;
    editorDraft = { ...photo.edits };
    syncEditorInputs();
    editorModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    await drawEditorCanvas();
  }

  function closeImageEditor() {
    const { editorModal } = getEls();
    if (!editorModal) return;
    editorModal.style.display = 'none';
    document.body.style.overflow = '';
    editingIndex = null;
    editorDraft = null;
  }

  function syncEditorInputs() {
    const {
      editorFilterPreset, editorBrightness, editorContrast,
      editorBrightnessVal, editorContrastVal,
    } = getEls();
    if (!editorDraft) return;
    if (editorFilterPreset) editorFilterPreset.value = editorDraft.filter;
    if (editorBrightness) editorBrightness.value = String(editorDraft.brightness);
    if (editorContrast) editorContrast.value = String(editorDraft.contrast);
    if (editorBrightnessVal) editorBrightnessVal.textContent = `%${editorDraft.brightness}`;
    if (editorContrastVal) editorContrastVal.textContent = `%${editorDraft.contrast}`;
  }

  async function drawEditorCanvas() {
    const { editorCanvas } = getEls();
    if (editingIndex === null || !editorDraft || !editorCanvas) return;
    const photo = photos[editingIndex];
    const img = await loadImageElement(photo.src, photo.name);
    const rendered = renderTransformedToCanvas(img, editorDraft, 760);
    editorCanvas.width = rendered.width;
    editorCanvas.height = rendered.height;
    const ctx = editorCanvas.getContext('2d');
    ctx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);
    ctx.drawImage(rendered, 0, 0);
    rendered.width = 0;
    rendered.height = 0;
  }

  async function saveImageEditor() {
    if (editingIndex === null || !editorDraft) return;
    const photo = photos[editingIndex];
    photo.edits = { ...editorDraft };
    await refreshPhotoPreview(photo);
    closeImageEditor();
    renderGrid();
    P.showToast('Fotoğraf düzenlemesi kaydedildi ✓', 'success');
  }

  // ─── PDF Generation ──────────────────────────────────────────
  function getPageDimsMm(sizeKey, orient) {
    const sizes = {
      a4:     { portrait: { w: 210, h: 297 }, landscape: { w: 297, h: 210 } },
      a3:     { portrait: { w: 297, h: 420 }, landscape: { w: 420, h: 297 } },
      a5:     { portrait: { w: 148, h: 210 }, landscape: { w: 210, h: 148 } },
      letter: { portrait: { w: 216, h: 279 }, landscape: { w: 279, h: 216 } },
      legal:  { portrait: { w: 216, h: 356 }, landscape: { w: 356, h: 216 } },
    };
    return sizes[sizeKey]?.[orient] ?? sizes.a4.portrait;
  }

  function calcPlacement(imgW, imgH, boxX, boxY, boxW, boxH, fitMode) {
    const scale = fitMode === 'fill'
      ? Math.max(boxW / imgW, boxH / imgH)
      : Math.min(boxW / imgW, boxH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    return {
      x: boxX + (boxW - drawW) / 2,
      y: boxY + (boxH - drawH) / 2,
      w: drawW,
      h: drawH,
    };
  }

  function getGridDims(perPage, orient) {
    if (perPage === 2) return orient === 'landscape' ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
    if (perPage === 4) return { cols: 2, rows: 2 };
    if (perPage === 6) return orient === 'landscape' ? { cols: 3, rows: 2 } : { cols: 2, rows: 3 };
    return { cols: 1, rows: 1 };
  }

  async function renderPhotoForPdf(photo, quality, bgHex) {
    const img = await loadImageElement(photo.src, photo.name);
    const isPng = photo.file?.type === 'image/png' || /\.png$/i.test(photo.name);
    const keepPng = isPng && quality === 1.0 && !hasNonDefaultEdits(photo.edits);
    const canvas = renderTransformedToCanvas(img, photo.edits, 0, bgHex, !keepPng);
    const width = canvas.width;
    const height = canvas.height;
    const format = keepPng ? 'PNG' : 'JPEG';
    const dataUrl = keepPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', quality);
    canvas.width = 0;
    canvas.height = 0;
    return { width, height, dataUrl, format };
  }

  function hexToRgb(hex) {
    return {
      r: parseInt(hex.slice(1, 3), 16),
      g: parseInt(hex.slice(3, 5), 16),
      b: parseInt(hex.slice(5, 7), 16),
    };
  }

  function formatPageNumberText(fmt, pageIdx, totalPages) {
    if (fmt === 'plain') return String(pageIdx);
    if (fmt === 'label') return `Sayfa ${pageIdx}`;
    return `${pageIdx} / ${totalPages}`;
  }

  async function generatePDF() {
    if (photos.length === 0) {
      P.showToast('Önce fotoğraf ekleyin!', 'error');
      return;
    }

    const { pdfFilenameInput, bgColorInput } = getEls();
    const pageSizeSetting = document.getElementById('pageSize')?.value || 'a4';
    const orientationSetting = document.getElementById('pageOrientation')?.value || 'auto';
    const perPage = parseInt(document.getElementById('photosPerPage')?.value || '1', 10) || 1;
    const margin = parseFloat(document.getElementById('pageMargin')?.value || '0') || 0;
    const quality = parseFloat(document.getElementById('imageQuality')?.value || '0.9');
    const fitMode = document.getElementById('imageFit')?.value || 'fit';
    const filename = P.sanitizeFilename(pdfFilenameInput?.value || 'fotograf-pdf', 'fotograf-pdf');
    const bgHex = bgColorInput?.value || '#ffffff';
    const addPageNums = Boolean(document.getElementById('addPageNumbers')?.checked);
    const pageNumFmt = document.getElementById('pageNumberFormat')?.value || 'slash';
    const watermarkText = (document.getElementById('photoWatermarkText')?.value || '').trim();

    P.showProgress('PDF Oluşturuluyor...', 'Fotoğraflar hazırlanıyor...', 0);
    await P.sleep(60);

    try {
      const { jsPDF } = global.jspdf;
      const bgRgb = hexToRgb(bgHex);
      const totalPhotos = photos.length;
      const totalPages = Math.ceil(totalPhotos / perPage);
      const effectiveSize = perPage > 1 && pageSizeSetting === 'fit-image' ? 'a4' : pageSizeSetting;

      let wmStamp = null;
      if (watermarkText) {
        wmStamp = P.createTextStampPng(watermarkText, {
          fontSize: 38,
          color: '#7c3aed',
          opacity: 0.24,
        });
      }

      let pdfDoc = null;
      let processedCount = 0;

      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        const chunk = photos.slice(pageIdx * perPage, (pageIdx + 1) * perPage);
        const renderedChunk = [];

        for (const photo of chunk) {
          processedCount++;
          P.updateProgress(
            Math.round(((processedCount - 1) / totalPhotos) * 88),
            `Fotoğraf ${processedCount} / ${totalPhotos} işleniyor (${photo.name})...`
          );
          await P.sleep(10);
          renderedChunk.push(await renderPhotoForPdf(photo, quality, bgHex));
        }

        let pw, ph, orient;
        if (effectiveSize === 'fit-image' && perPage === 1) {
          const first = renderedChunk[0];
          const pxToMm = 210 / Math.max(first.width, 1);
          const contentW = first.width * pxToMm;
          const contentH = first.height * pxToMm;
          pw = contentW + margin * 2;
          ph = contentH + margin * 2;
          orient = pw >= ph ? 'landscape' : 'portrait';
        } else {
          const first = renderedChunk[0];
          orient = orientationSetting === 'auto'
            ? (perPage > 1 ? 'portrait' : (first.width >= first.height ? 'landscape' : 'portrait'))
            : orientationSetting;
          const dims = getPageDimsMm(effectiveSize, orient);
          pw = dims.w;
          ph = dims.h;
        }

        const formatOpt = effectiveSize === 'fit-image' && perPage === 1 ? [pw, ph] : effectiveSize;

        if (!pdfDoc) {
          pdfDoc = new jsPDF({ orientation: orient, unit: 'mm', format: formatOpt });
        } else {
          pdfDoc.addPage(formatOpt, orient);
        }

        pdfDoc.setFillColor(bgRgb.r, bgRgb.g, bgRgb.b);
        pdfDoc.rect(0, 0, pw, ph, 'F');

        const { cols, rows } = getGridDims(perPage, orient);
        const gap = perPage > 1 ? 5 : 0;
        const availW = Math.max(10, pw - margin * 2 - gap * (cols - 1));
        const availH = Math.max(10, ph - margin * 2 - gap * (rows - 1));
        const cellW = availW / cols;
        const cellH = availH / rows;

        renderedChunk.forEach((imgData, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const cellX = margin + col * (cellW + gap);
          const cellY = margin + row * (cellH + gap);
          const box = calcPlacement(imgData.width, imgData.height, cellX, cellY, cellW, cellH, fitMode);
          pdfDoc.addImage(imgData.dataUrl, imgData.format, box.x, box.y, box.w, box.h, undefined, 'FAST');
        });

        if (wmStamp) {
          const wmW = Math.min(pw * 0.65, wmStamp.widthPt * 0.352778);
          const wmH = wmW * (wmStamp.heightPt / wmStamp.widthPt);
          pdfDoc.addImage(wmStamp.dataUrl, 'PNG', (pw - wmW) / 2, (ph - wmH) / 2, wmW, wmH);
        }

        if (addPageNums) {
          const numText = formatPageNumberText(pageNumFmt, pageIdx + 1, totalPages);
          const numColor = (bgRgb.r + bgRgb.g + bgRgb.b) / 3 < 110 ? '#f8fafc' : '#1f2937';
          const numStamp = P.createTextStampPng(numText, { fontSize: 11, color: numColor, opacity: 0.9, bold: true });
          const nw = numStamp.widthPt * 0.352778;
          const nh = numStamp.heightPt * 0.352778;
          const nx = pageNumFmt === 'plain' ? pw - nw - 8 : (pw - nw) / 2;
          const ny = ph - nh - 5;
          pdfDoc.addImage(numStamp.dataUrl, 'PNG', nx, ny, nw, nh);
        }
      }

      P.updateProgress(98, 'PDF kaydediliyor...');
      await P.sleep(100);
      pdfDoc.save(`${filename}.pdf`);

      P.updateProgress(100, 'Tamamlandı!');
      await P.sleep(200);
      P.hideProgress();
      P.showToast(`✓ ${totalPages} sayfalık PDF başarıyla oluşturuldu!`, 'success');
    } catch (err) {
      console.error(err);
      P.hideProgress();
      P.showToast('PDF oluşturulurken hata oluştu: ' + err.message, 'error');
    }
  }

  // ─── Event Binding ───────────────────────────────────────────
  function init() {
    const els = getEls();
    if (!els.uploadZone) return;

    els.bgColorInput?.addEventListener('input', () => {
      if (els.colorLabel) els.colorLabel.textContent = els.bgColorInput.value;
    });

    els.bgSwatches?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-color]');
      if (!btn || !els.bgColorInput) return;
      els.bgColorInput.value = btn.dataset.color;
      if (els.colorLabel) els.colorLabel.textContent = btn.dataset.color;
    });

    els.pdfFilenameInput?.addEventListener('input', () => {
      const val = els.pdfFilenameInput.value.trim();
      filenameTouched = val !== '' && val !== 'fotograf-pdf' && val !== activeFolderName;
    });

    els.sortOrderSelect?.addEventListener('change', () => {
      const mode = els.sortOrderSelect.value;
      if (mode === 'manual' || photos.length === 0) return;
      applySort(mode, true);
    });

    els.photosPerPage?.addEventListener('change', updatePageEstimate);

    els.selectBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      els.fileInput?.click();
    });
    els.selectFolderBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      openFolderPicker();
    });
    els.addMoreBtn?.addEventListener('click', () => els.fileInput?.click());
    els.addFolderBtn?.addEventListener('click', () => openFolderPicker());
    els.rotateAllLeftBtn?.addEventListener('click', () => rotateAll(-90));
    els.rotateAllRightBtn?.addEventListener('click', () => rotateAll(90));
    els.docFilterAllBtn?.addEventListener('click', toggleDocFilterAll);
    els.clearAllBtn?.addEventListener('click', clearAllPhotos);
    els.convertBtn?.addEventListener('click', generatePDF);

    P.bindDropZone(els.uploadZone, {
      shouldIgnoreDrag: () => dragSrcIndex !== null,
      onDropFiles: (items, opts) => {
        if (items.length) addPhotos(items, opts);
        else P.showToast('Lütfen geçerli görüntü dosyaları seçin.', 'error');
      },
    });

    els.fileInput?.addEventListener('change', () => {
      const files = Array.from(els.fileInput.files || []);
      if (files.length) {
        addPhotos(files.map(f => ({ file: f, relativePath: f.webkitRelativePath || f.name })));
      }
      els.fileInput.value = '';
    });

    els.folderInput?.addEventListener('change', () => {
      const files = Array.from(els.folderInput.files || []);
      if (files.length) {
        const items = files.map(f => ({ file: f, relativePath: f.webkitRelativePath || f.name }));
        addPhotos(items, { rootFolderName: P.extractRootFolderName(items), fromFolder: true });
      }
      els.folderInput.value = '';
    });

    // Image Editor events
    els.editorRotateLeft?.addEventListener('click', () => {
      if (!editorDraft) return;
      editorDraft.rotation = (editorDraft.rotation - 90 + 360) % 360;
      drawEditorCanvas();
    });
    els.editorRotateRight?.addEventListener('click', () => {
      if (!editorDraft) return;
      editorDraft.rotation = (editorDraft.rotation + 90) % 360;
      drawEditorCanvas();
    });
    els.editorFlipH?.addEventListener('click', () => {
      if (!editorDraft) return;
      editorDraft.flipH = !editorDraft.flipH;
      drawEditorCanvas();
    });
    els.editorFlipV?.addEventListener('click', () => {
      if (!editorDraft) return;
      editorDraft.flipV = !editorDraft.flipV;
      drawEditorCanvas();
    });
    els.editorFilterPreset?.addEventListener('change', () => {
      if (!editorDraft) return;
      editorDraft.filter = els.editorFilterPreset.value;
      drawEditorCanvas();
    });
    els.editorBrightness?.addEventListener('input', () => {
      if (!editorDraft) return;
      editorDraft.brightness = parseInt(els.editorBrightness.value, 10);
      if (els.editorBrightnessVal) els.editorBrightnessVal.textContent = `%${editorDraft.brightness}`;
      drawEditorCanvas();
    });
    els.editorContrast?.addEventListener('input', () => {
      if (!editorDraft) return;
      editorDraft.contrast = parseInt(els.editorContrast.value, 10);
      if (els.editorContrastVal) els.editorContrastVal.textContent = `%${editorDraft.contrast}`;
      drawEditorCanvas();
    });
    els.editorResetBtn?.addEventListener('click', () => {
      editorDraft = createDefaultEdits();
      syncEditorInputs();
      drawEditorCanvas();
    });
    els.editorCancelBtn?.addEventListener('click', closeImageEditor);
    els.editorCloseBtn?.addEventListener('click', closeImageEditor);
    els.editorModal?.addEventListener('click', (e) => {
      if (e.target === els.editorModal) closeImageEditor();
    });
    els.editorSaveBtn?.addEventListener('click', saveImageEditor);
  }

  P.photoToPdf = {
    init,
    addPhotos,
    applySort,
    openFolderPicker,
    generatePDF,
    clearAllPhotos,
    getPhotos: () => photos,
    resetStateForTest: () => {
      photos.forEach(revokePhotoUrls);
      photos = [];
      activeFolderName = '';
      filenameTouched = false;
      directoryPickerBlocked = false;
      nextPhotoId = 1;
    },
  };
})(window);
