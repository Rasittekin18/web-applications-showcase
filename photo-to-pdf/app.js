/* ============================================================
   app.js — PhotoPDF Studio | Application Bootstrap
   ============================================================ */

'use strict';

(function bootstrapApp(global) {
  const P = global.PhotoPDF;
  if (!P) return;

  function boot() {
    P.initTheme();
    P.initParticles();
    P.initNavigation();
    P.initLightbox();
    P.photoToPdf?.init();
    P.pdfTools?.init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
