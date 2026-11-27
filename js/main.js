/**
 * RAINPACK — Single-Page Controller (Dual 3D Viewers, Galleries, Lightbox & Try-On Modal)
 * Classic script (zero ES-module CORS issues when opened directly via file://)
 */
(function () {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const PRODUCTS = window.RAINPACK_PRODUCTS;
  const viewers = {};
  let activeModalProductId = 'backpack';

  // 1. Initialize Dedicated 3D Viewer for Each Product Section
  function createProductViewer(productId) {
    const product = PRODUCTS[productId];
    const canvas = $(`#canvas-${productId}`);
    const loaderEl = $(`[data-loader="${productId}"]`);
    const loaderBar = $(`[data-loader-bar="${productId}"]`);
    const loaderText = $(`[data-loader-text="${productId}"]`);

    const viewer = new window.Rainpack3DViewer(canvas, {
      onProgress(pct, detail) {
        if (loaderBar) loaderBar.style.width = `${pct}%`;
        if (loaderText) loaderText.textContent = `${pct}% · ${detail}`;
      },
      onReady() {
        if (loaderEl) loaderEl.hidden = true;
      },
      onError() {
        if (loaderText) loaderText.textContent = 'Không thể tải model 3D.';
      }
    });

    viewers[productId] = viewer;
    return viewer;
  }

  const backpackViewer = createProductViewer('backpack');
  const crossbodyViewer = createProductViewer('crossbody');

  // Sequentially load Model 1 first, then Model 2 right after so both are ready smoothly
  (async function bootModels() {
    await backpackViewer.loadProduct(PRODUCTS.backpack);
    await crossbodyViewer.loadProduct(PRODUCTS.crossbody);
  })();

  function setActiveAngleChip(productId, angle) {
    $$(`[data-angle-bar="${productId}"] .angle-chip[data-angle]`).forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.angle === angle);
    });
  }

  // 2. Angle Presets & Feature Row Camera Transitions
  $$('.angle-chip[data-angle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      const angle = btn.dataset.angle;
      setActiveAngleChip(target, angle);
      viewers[target]?.setAngle(angle, false);
    });
  });

  $$('.feature-row[data-target]').forEach((row) => {
    row.addEventListener('click', () => {
      const target = row.dataset.target;
      const angle = row.dataset.angle;
      $$(`[data-feature-list="${target}"] .feature-row`).forEach((r) => r.classList.remove('active'));
      row.classList.add('active');
      setActiveAngleChip(target, angle);
      viewers[target]?.setAngle(angle, false);
    });
  });

  // Zoom & Reset buttons
  $$('[data-zoom-in]').forEach((btn) => {
    btn.addEventListener('click', () => viewers[btn.dataset.zoomIn]?.zoomBy(0.84));
  });
  $$('[data-zoom-out]').forEach((btn) => {
    btn.addEventListener('click', () => viewers[btn.dataset.zoomOut]?.zoomBy(1.18));
  });
  $$('[data-reset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.reset;
      setActiveAngleChip(id, 'front');
      viewers[id]?.setAngle('front', false);
    });
  });

  // Floating 360° Auto-Rotate Toggle
  $$('[data-toggle-rotate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleRotate;
      const viewer = viewers[id];
      if (!viewer) return;
      const next = !viewer.autoRotate;
      viewer.setAutoRotate(next);
      btn.setAttribute('aria-pressed', String(next));
    });
  });

  // 3. "Try it on" Modal (Controls Active Product's 3D Backdrop, Wireframe & Local Upload)
  const tryOnModal = $('#tryOnModal');
  const tryOnKicker = $('#tryOnKicker');
  const modalRotateBtn = $('#modalRotateBtn');
  const modalWireframeBtn = $('#modalWireframeBtn');
  const fitPreviewImg = $('#fitPreviewImg');
  const fitHeadline = $('#fitHeadline');
  const fitText = $('#fitText');

  function syncTryOnModal(productId) {
    activeModalProductId = productId;
    const p = PRODUCTS[productId];
    const v = viewers[productId];
    const stage = $(`[data-stage="${productId}"]`);

    tryOnKicker.textContent = `${p.indexLabel} · TRY IT ON`;
    fitPreviewImg.src = p.fit.img;
    fitHeadline.textContent = p.fit.headline;
    fitText.textContent = p.fit.text;

    const currentWeather = v?.weatherMode || 'studio';
    $$('#tryOnModal [data-weather]').forEach((b) => {
      b.classList.toggle('active', b.dataset.weather === currentWeather);
    });

    modalRotateBtn.classList.toggle('active', Boolean(v?.autoRotate));
    modalRotateBtn.textContent = `Auto-Rotate 360°: ${v?.autoRotate ? 'ON' : 'OFF'}`;

    modalWireframeBtn.classList.toggle('active', Boolean(v?.wireframe));
    modalWireframeBtn.textContent = `3D Wireframe: ${v?.wireframe ? 'ON' : 'OFF'}`;

    if (stage) {
      stage.dataset.activeWeather = currentWeather;
    }
  }

  $$('[data-open-tryon]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncTryOnModal(btn.dataset.openTryon);
      tryOnModal.setAttribute('aria-hidden', 'false');
    });
  });

  function closeTryOnModal() {
    tryOnModal.setAttribute('aria-hidden', 'true');
  }

  $$('[data-close-modal]').forEach((btn) => btn.addEventListener('click', closeTryOnModal));
  tryOnModal?.addEventListener('click', (e) => {
    if (e.target === tryOnModal) closeTryOnModal();
  });

  $$('#tryOnModal [data-weather]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.weather;
      const stage = $(`[data-stage="${activeModalProductId}"]`);
      const viewer = viewers[activeModalProductId];
      $$('#tryOnModal [data-weather]').forEach((b) => b.classList.toggle('active', b === btn));
      stage?.classList.remove('weather-studio', 'weather-storm', 'weather-clean');
      stage?.classList.add(`weather-${mode}`);
      viewer?.setWeatherMode(mode);
    });
  });

  modalRotateBtn?.addEventListener('click', () => {
    const v = viewers[activeModalProductId];
    if (!v) return;
    const next = !v.autoRotate;
    v.setAutoRotate(next);
    const badge = $(`[data-toggle-rotate="${activeModalProductId}"]`);
    badge?.setAttribute('aria-pressed', String(next));
    syncTryOnModal(activeModalProductId);
  });

  modalWireframeBtn?.addEventListener('click', () => {
    const v = viewers[activeModalProductId];
    if (!v) return;
    v.setWireframe(!v.wireframe);
    syncTryOnModal(activeModalProductId);
  });

  $('#customModelInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      closeTryOnModal();
      await viewers[activeModalProductId]?.loadLocalFile(file);
    } catch (err) {
      alert(err.message || 'Không thể đọc file 3D này.');
    } finally {
      e.target.value = '';
    }
  });

  // 4. Product Photo Galleries & Lightbox
  const lightbox = $('#lightbox');
  const lightboxImg = $('#lightboxImg');
  const lightboxCaption = $('#lightboxCaption');

  function openLightbox(src, caption = '') {
    lightboxImg.src = src;
    lightboxImg.alt = caption;
    lightboxCaption.textContent = caption;
    lightbox.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    lightbox.setAttribute('aria-hidden', 'true');
  }

  $('#lightboxClose')?.addEventListener('click', closeLightbox);
  lightbox?.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeTryOnModal();
      closeLightbox();
    }
  });

  $$('.product-gallery').forEach((gallery) => {
    const mainWrap = $('.gallery-main', gallery);
    const mainImg = $('.gallery-main-img', gallery);
    const thumbs = $$('.thumb-btn', gallery);
    let currentCaption = thumbs[0]?.dataset.caption || '';

    thumbs.forEach((btn) => {
      btn.addEventListener('click', () => {
        thumbs.forEach((t) => t.classList.remove('active'));
        btn.classList.add('active');
        mainImg.style.opacity = '0.35';
        setTimeout(() => {
          mainImg.src = btn.dataset.src;
          mainImg.alt = btn.dataset.caption || '';
          currentCaption = btn.dataset.caption || '';
          mainImg.style.opacity = '1';
        }, 100);
      });
    });

    mainWrap?.addEventListener('click', () => openLightbox(mainImg.src, currentCaption));
    mainWrap?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openLightbox(mainImg.src, currentCaption);
      }
    });
  });

  $('#openSpecSheetBtn')?.addEventListener('click', () => {
    openLightbox(
      'assets/images/p2-sheet.png',
      'Model 2 · RAINPACK Crossbody Style — Full Studio Angle Sheet'
    );
  });

  const guidelineBtn = $('#openGuidelineBtn');
  guidelineBtn?.addEventListener('click', () => {
    openLightbox(
      'assets/images/brand-guideline.jpg',
      'RAINPACK Official Brand Identity (#27AAE1 · #7FD6F7 · #2B3990 · Ratio 78×11 · iCiel Koni)'
    );
  });
  guidelineBtn?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      guidelineBtn.click();
    }
  });
})();
