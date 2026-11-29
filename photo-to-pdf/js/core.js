/* ============================================================
   js/core.js — PhotoPDF Studio | Shared Utilities & UI Core
   ============================================================ */

'use strict';

(function initCore(global) {
  const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|bmp|gif|tiff?|avif)$/i;
  const PDF_EXT_REGEX = /\.pdf$/i;
  const IGNORED_SYSTEM_FILES = new Set(['thumbs.db', '.ds_store', 'desktop.ini']);
  const naturalCollator = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' });

  let toastTimer = null;
  let lightboxItems = [];
  let lightboxIndex = 0;

  // ─── Theme & Navigation ──────────────────────────────────────
  function initTheme() {
    const btn = document.getElementById('themeToggleBtn');
    const saved = safeStorageGet('photopdf-theme') || 'dark';
    applyTheme(saved);
    if (btn) {
      btn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        applyTheme(next);
        safeStorageSet('photopdf-theme', next);
      });
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
  }

  function safeStorageGet(key) {
    try { return global.localStorage ? global.localStorage.getItem(key) : null; } catch { return null; }
  }

  function safeStorageSet(key, val) {
    try { if (global.localStorage) global.localStorage.setItem(key, val); } catch { /* ignore */ }
  }

  function switchTool(toolId) {
    document.querySelectorAll('.tool-panel').forEach(p => {
      p.classList.toggle('active', p.id === `panel-${toolId}`);
    });
    document.querySelectorAll('[data-tool]').forEach(el => {
      el.classList.toggle('active', el.dataset.tool === toolId);
    });
  }

  function initNavigation() {
    document.querySelectorAll('[data-tool]').forEach(el => {
      el.addEventListener('click', () => switchTool(el.dataset.tool));
    });

    const toggleHubBtn = document.getElementById('toggleHubBtn');
    const toolHub = document.getElementById('toolHub');
    if (toggleHubBtn && toolHub) {
      toggleHubBtn.addEventListener('click', () => {
        const collapsed = toolHub.classList.toggle('collapsed');
        toggleHubBtn.textContent = collapsed ? 'Kartları Göster' : 'Kartları Gizle';
      });
    }

    const logoLink = document.getElementById('logoLink');
    if (logoLink && toolHub) {
      logoLink.addEventListener('click', (e) => {
        e.preventDefault();
        toolHub.classList.remove('collapsed');
        if (toggleHubBtn) toggleHubBtn.textContent = 'Kartları Gizle';
        global.scrollTo?.({ top: 0, behavior: 'smooth' });
      });
    }
  }

  function initParticles() {
    const bgParticles = document.getElementById('bgParticles');
    if (!bgParticles) return;
    const colors = ['#a78bfa', '#ec4899', '#818cf8', '#f472b6', '#c084fc'];
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('div');
      p.className = 'particle';
      const size = Math.random() * 4 + 2;
      const color = colors[Math.floor(Math.random() * colors.length)];
      Object.assign(p.style, {
        width: size + 'px',
        height: size + 'px',
        background: color,
        left: Math.random() * 100 + '%',
        bottom: '-10px',
        animationDuration: (Math.random() * 20 + 12) + 's',
        animationDelay: (Math.random() * 20) + 's',
        boxShadow: `0 0 ${size * 2}px ${color}`,
      });
      bgParticles.appendChild(p);
    }
  }

  // ─── Toast & Progress ────────────────────────────────────────
  function showToast(message, type = '') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.className = 'toast' + (type ? ' ' + type : '') + ' show';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3400);
  }

  function showProgress(title = 'İşleniyor...', text = 'Hazırlanıyor...', pct = 0) {
    const overlay = document.getElementById('progressOverlay');
    const bar = document.getElementById('progressBar');
    const txt = document.getElementById('progressText');
    if (!overlay) return;
    const titleEl = overlay.querySelector('.progress-title');
    if (titleEl) titleEl.textContent = title;
    if (bar) bar.style.width = `${pct}%`;
    if (txt) txt.textContent = text;
    overlay.style.display = 'flex';
  }

  function updateProgress(pct, text) {
    const bar = document.getElementById('progressBar');
    const txt = document.getElementById('progressText');
    if (bar) bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (txt && text !== undefined) txt.textContent = text;
  }

  function hideProgress() {
    const overlay = document.getElementById('progressOverlay');
    if (overlay) overlay.style.display = 'none';
  }

  // ─── Lightbox ────────────────────────────────────────────────
  function initLightbox() {
    const lightbox = document.getElementById('lightbox');
    const closeBtn = document.getElementById('lightboxClose');
    const prevBtn = document.getElementById('lightboxPrev');
    const nextBtn = document.getElementById('lightboxNext');
    if (!lightbox) return;

    closeBtn?.addEventListener('click', closeLightbox);
    lightbox.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
    prevBtn?.addEventListener('click', () => stepLightbox(-1));
    nextBtn?.addEventListener('click', () => stepLightbox(1));

    document.addEventListener('keydown', (e) => {
      if (lightbox.style.display === 'none') return;
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'ArrowRight') stepLightbox(1);
      if (e.key === 'Escape') closeLightbox();
    });
  }

  function openLightboxList(items, startIndex = 0) {
    const lightbox = document.getElementById('lightbox');
    if (!lightbox || !items.length) return;
    lightboxItems = items;
    lightboxIndex = Math.max(0, Math.min(items.length - 1, startIndex));
    lightbox.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    renderLightboxItem();
  }

  function stepLightbox(delta) {
    if (!lightboxItems.length) return;
    lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
    renderLightboxItem();
  }

  function closeLightbox() {
    const lightbox = document.getElementById('lightbox');
    if (!lightbox) return;
    lightbox.style.display = 'none';
    document.body.style.overflow = '';
  }

  function renderLightboxItem() {
    const img = document.getElementById('lightboxImg');
    const counter = document.getElementById('lightboxCounter');
    const item = lightboxItems[lightboxIndex];
    if (!item || !img) return;
    img.src = item.src;
    if (counter) {
      const label = item.label ? ` — ${item.label}` : '';
      counter.textContent = `${lightboxIndex + 1} / ${lightboxItems.length}${label}`;
    }
  }

  // ─── File & Path Helpers ─────────────────────────────────────
  function isImageFile(file) {
    if (!file || !file.name) return false;
    const lower = file.name.toLowerCase();
    if (IGNORED_SYSTEM_FILES.has(lower) || lower.startsWith('._')) return false;
    if (file.type && file.type.startsWith('image/')) return true;
    return IMAGE_EXT_REGEX.test(file.name);
  }

  function isPdfFile(file) {
    if (!file || !file.name) return false;
    const lower = file.name.toLowerCase();
    if (IGNORED_SYSTEM_FILES.has(lower) || lower.startsWith('._')) return false;
    return file.type === 'application/pdf' || PDF_EXT_REGEX.test(file.name);
  }

  function extractRootFolderName(items) {
    if (!items.length) return '';
    const firstParts = (items[0].relativePath || '').replace(/\\/g, '/').split('/').filter(Boolean);
    if (firstParts.length < 2) return '';
    const candidate = firstParts[0];
    const allShareRoot = items.every(item => {
      const parts = (item.relativePath || '').replace(/\\/g, '/').split('/').filter(Boolean);
      return parts.length >= 2 && parts[0] === candidate;
    });
    return allShareRoot ? candidate : '';
  }

  function deriveDisplayName(cleanPath, rootFolderName, fallbackName) {
    if (!cleanPath || !cleanPath.includes('/')) return fallbackName;
    if (rootFolderName && cleanPath.startsWith(rootFolderName + '/')) {
      return cleanPath.slice(rootFolderName.length + 1) || fallbackName;
    }
    return cleanPath;
  }

  function splitNameExt(filename) {
    const dot = filename.lastIndexOf('.');
    if (dot <= 0) return { stem: filename, ext: '' };
    return { stem: filename.slice(0, dot), ext: filename.slice(dot + 1) };
  }

  function compareNaturalStrings(a, b) {
    const res = naturalCollator.compare(a, b);
    if (res !== 0) return res;
    if (a.length !== b.length) return a.length - b.length;
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  /**
   * Natural path comparator: orders 1-2-3-5-6-7-10 smallest-to-largest and
   * compares filename stems before extensions so "1.jpg" precedes "1 (2).jpg".
   */
  function comparePathsNatural(pathA, pathB) {
    const segsA = (pathA || '').split('/');
    const segsB = (pathB || '').split('/');
    const len = Math.min(segsA.length, segsB.length);

    for (let i = 0; i < len; i++) {
      const isLastA = i === segsA.length - 1;
      const isLastB = i === segsB.length - 1;

      if (isLastA && isLastB) {
        const aParts = splitNameExt(segsA[i]);
        const bParts = splitNameExt(segsB[i]);
        const stemCmp = compareNaturalStrings(aParts.stem, bParts.stem);
        if (stemCmp !== 0) return stemCmp;
        const extCmp = compareNaturalStrings(aParts.ext, bParts.ext);
        if (extCmp !== 0) return extCmp;
        return 0;
      }

      const segCmp = compareNaturalStrings(segsA[i], segsB[i]);
      if (segCmp !== 0) return segCmp;
    }

    return segsA.length - segsB.length;
  }

  function sanitizeFilename(raw, fallback = 'cikti') {
    const cleaned = (raw || '').trim().replace(/\.(pdf|zip)$/i, '');
    return cleaned.replace(/[^a-zA-Z0-9_\-ğüşıöçĞÜŞİÖÇ ]/g, '_').trim() || fallback;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const val = bytes / Math.pow(1024, idx);
    return `${val.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function downloadBytes(uint8Array, filename, mime = 'application/pdf') {
    downloadBlob(new Blob([uint8Array], { type: mime }), filename);
  }

  // ─── Drag & Drop / Directory Traversal ───────────────────────
  function readFileEntry(fileEntry) {
    return new Promise((resolve, reject) => fileEntry.file(resolve, reject));
  }

  function readAllDirectoryEntries(dirReader) {
    return new Promise((resolve, reject) => {
      const allEntries = [];
      function readBatch() {
        dirReader.readEntries((batch) => {
          if (batch.length === 0) resolve(allEntries);
          else {
            allEntries.push(...batch);
            readBatch();
          }
        }, reject);
      }
      readBatch();
    });
  }

  async function traverseEntry(entry, collected) {
    if (entry.isFile) {
      try {
        const file = await readFileEntry(entry);
        const relPath = (entry.fullPath || file.name).replace(/^\/+/, '');
        collected.push({ file, relativePath: relPath });
      } catch (err) {
        console.warn('Dosya okunamadı:', entry.fullPath, err);
      }
    } else if (entry.isDirectory) {
      const dirReader = entry.createReader();
      const children = await readAllDirectoryEntries(dirReader);
      for (const child of children) {
        await traverseEntry(child, collected);
      }
    }
  }

  async function readDirectoryHandle(dirHandle, currentPath, collected) {
    for await (const entry of dirHandle.values()) {
      const entryPath = `${currentPath}/${entry.name}`;
      if (entry.kind === 'file') {
        const file = await entry.getFile();
        collected.push({ file, relativePath: entryPath });
      } else if (entry.kind === 'directory') {
        await readDirectoryHandle(entry, entryPath, collected);
      }
    }
  }

  function bindDropZone(zoneEl, { onDropFiles, shouldIgnoreDrag = null }) {
    if (!zoneEl) return;
    zoneEl.addEventListener('dragover', (e) => {
      if (shouldIgnoreDrag && shouldIgnoreDrag()) return;
      e.preventDefault();
      zoneEl.classList.add('drag-over');
    });
    zoneEl.addEventListener('dragleave', (e) => {
      if (!zoneEl.contains(e.relatedTarget)) zoneEl.classList.remove('drag-over');
    });
    zoneEl.addEventListener('drop', async (e) => {
      e.preventDefault();
      zoneEl.classList.remove('drag-over');
      if (shouldIgnoreDrag && shouldIgnoreDrag()) return;

      const dtItems = Array.from(e.dataTransfer?.items || []);
      const entries = dtItems
        .map(item => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
        .filter(Boolean);

      if (entries.length > 0) {
        const hasDirectory = entries.some(entry => entry.isDirectory);
        const rootFolderName = entries.length === 1 && entries[0].isDirectory ? entries[0].name : '';
        const collected = [];
        for (const entry of entries) {
          await traverseEntry(entry, collected);
        }
        onDropFiles(collected, { rootFolderName, fromFolder: hasDirectory });
        return;
      }

      const files = Array.from(e.dataTransfer?.files || []).map(f => ({
        file: f,
        relativePath: f.webkitRelativePath || f.name,
      }));
      onDropFiles(files, { rootFolderName: '', fromFolder: false });
    });
  }

  // ─── PDF.js & Page Range Helpers ─────────────────────────────
  async function loadPdfJsDoc(uint8Array) {
    if (!global.pdfjsLib) {
      throw new Error('PDF işleme kütüphanesi (pdf.js) yüklenemedi.');
    }
    const useFakeWorker = global.location?.protocol === 'file:';
    if (!useFakeWorker && !global.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      global.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    try {
      return await global.pdfjsLib.getDocument({
        data: uint8Array.slice(),
        disableWorker: useFakeWorker,
      }).promise;
    } catch (err) {
      if (!useFakeWorker) {
        return await global.pdfjsLib.getDocument({
          data: uint8Array.slice(),
          disableWorker: true,
        }).promise;
      }
      throw err;
    }
  }

  async function renderPdfPageToDataUrl(pdfJsDoc, pageNum, { scale = 0.45, mime = 'image/jpeg', quality = 0.82 } = {}) {
    const page = await pdfJsDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = mime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL(mime, quality);
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  }

  /**
   * Parses page range expressions like "1-3, 5, 8-10".
   * Returns { pages: number[], groups: number[][], error: string|null }.
   */
  function parsePageRanges(expr, maxPage) {
    const clean = (expr || '').trim();
    if (!clean || /^(tümü|all|\*)$/i.test(clean)) {
      const all = Array.from({ length: maxPage }, (_, i) => i + 1);
      return { pages: all, groups: [all], error: null };
    }

    const parts = clean.split(',').map(s => s.trim()).filter(Boolean);
    const groups = [];
    const flat = [];

    for (const part of parts) {
      const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        const start = parseInt(rangeMatch[1], 10);
        const end = parseInt(rangeMatch[2], 10);
        if (start < 1 || end < 1 || start > maxPage || end > maxPage) {
          return { pages: [], groups: [], error: `Geçersiz sayfa aralığı: "${part}" (1-${maxPage} arası olmalı)` };
        }
        const step = start <= end ? 1 : -1;
        const grp = [];
        for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
          grp.push(p);
          flat.push(p);
        }
        groups.push(grp);
        continue;
      }

      if (/^\d+$/.test(part)) {
        const p = parseInt(part, 10);
        if (p < 1 || p > maxPage) {
          return { pages: [], groups: [], error: `Sayfa ${p} mevcut değil (1-${maxPage} arası olmalı)` };
        }
        groups.push([p]);
        flat.push(p);
        continue;
      }

      return { pages: [], groups: [], error: `Anlaşılamayan ifade: "${part}" (Örn: 1-3, 5)` };
    }

    return { pages: flat, groups, error: flat.length ? null : 'Sayfa seçilmedi' };
  }

  /**
   * Renders Turkish/Unicode text onto a crisp transparent PNG for embedding in pdf-lib
   * without StandardFonts WinAnsi encoding limitations.
   */
  function createTextStampPng(text, { fontSize = 24, color = '#000000', opacity = 1, bold = true, scale = 3 } = {}) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const fontWeight = bold ? '700' : '500';
    const fontSpec = `${fontWeight} ${fontSize * scale}px Inter, "Segoe UI", Arial, sans-serif`;
    ctx.font = fontSpec;
    const metrics = ctx.measureText(text);
    const pad = Math.ceil(fontSize * scale * 0.35);
    canvas.width = Math.max(4, Math.ceil(metrics.width) + pad * 2);
    canvas.height = Math.max(4, Math.ceil(fontSize * scale * 1.45) + pad);

    ctx.font = fontSpec;
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);

    const dataUrl = canvas.toDataURL('image/png');
    const out = {
      dataUrl,
      widthPt: canvas.width / scale,
      heightPt: canvas.height / scale,
    };
    canvas.width = 0;
    canvas.height = 0;
    return out;
  }

  global.PhotoPDF = {
    initTheme,
    switchTool,
    initNavigation,
    initParticles,
    showToast,
    showProgress,
    updateProgress,
    hideProgress,
    initLightbox,
    openLightboxList,
    closeLightbox,
    isImageFile,
    isPdfFile,
    extractRootFolderName,
    deriveDisplayName,
    splitNameExt,
    compareNaturalStrings,
    comparePathsNatural,
    sanitizeFilename,
    formatBytes,
    escapeHtml,
    sleep,
    downloadBlob,
    downloadBytes,
    readFileEntry,
    readAllDirectoryEntries,
    traverseEntry,
    readDirectoryHandle,
    bindDropZone,
    loadPdfJsDoc,
    renderPdfPageToDataUrl,
    parsePageRanges,
    createTextStampPng,
  };
})(window);
