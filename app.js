(() => {
  // 1. Project Roster Category Filters (synchronous, zero external deps)
  const filterBtns = Array.from(document.querySelectorAll('.filter-btn'));
  const rosterCards = Array.from(document.querySelectorAll('.roster-card'));

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter || 'all';
      filterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      rosterCards.forEach((card) => {
        const match = filter === 'all' || card.dataset.category === filter;
        card.classList.toggle('is-hidden', !match);
      });
    });
  });

  // 2. Instant Print Lightbox Modal (synchronous, zero external deps)
  const kodakCards = Array.from(document.querySelectorAll('.kodak-card'));
  const lightbox = document.getElementById('kodak-lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbCaption = document.getElementById('lb-caption');
  const lbSub = document.getElementById('lb-sub');
  const lbClose = document.getElementById('lb-close');
  const lbPrev = document.getElementById('lb-prev');
  const lbNext = document.getElementById('lb-next');
  const lbBackdrop = lightbox ? lightbox.querySelector('.lightbox-backdrop') : null;

  const photos = kodakCards.map((card) => ({
    loc: card.dataset.loc || '',
    label: card.dataset.caption || '',
    lat: parseFloat(card.dataset.lat || '0'),
    lon: parseFloat(card.dataset.lon || '0'),
    src: card.dataset.src || '',
    alt: card.dataset.alt || '',
    caption: card.dataset.caption || '',
    place: card.dataset.place || '',
  }));

  let currentIdx = -1;
  let lastTrigger = null;

  function renderLightbox(idx) {
    if (!lightbox || !lbImg || !lbCaption || !lbSub) return;
    const item = photos[idx];
    if (!item) return;
    currentIdx = idx;
    lbImg.src = item.src;
    lbImg.alt = item.alt;
    lbCaption.textContent = item.caption;
    lbSub.textContent = item.place;
  }

  function openLightbox(loc, trigger) {
    if (!lightbox) return;
    const idx = photos.findIndex((p) => p.loc === loc);
    if (idx === -1) return;
    lastTrigger = trigger || document.activeElement;
    renderLightbox(idx);
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    if (lbClose) lbClose.focus();
  }

  function closeLightbox() {
    if (!lightbox || lightbox.hidden) return;
    lightbox.hidden = true;
    document.body.style.overflow = '';
    currentIdx = -1;
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus();
    }
  }

  function stepLightbox(delta) {
    if (currentIdx === -1 || photos.length === 0) return;
    const nextIdx = (currentIdx + delta + photos.length) % photos.length;
    renderLightbox(nextIdx);
  }

  kodakCards.forEach((card) => {
    const loc = card.dataset.loc || '';
    card.addEventListener('click', () => openLightbox(loc, card));
  });

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lbBackdrop) lbBackdrop.addEventListener('click', closeLightbox);
  if (lbPrev) lbPrev.addEventListener('click', () => stepLightbox(-1));
  if (lbNext) lbNext.addEventListener('click', () => stepLightbox(1));

  document.addEventListener('keydown', (e) => {
    if (!lightbox || lightbox.hidden) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') stepLightbox(-1);
    else if (e.key === 'ArrowRight') stepLightbox(1);
  });

  // 3. Lazy-Loaded Three.js WebGPU/TSL Earth Globe (never blocks initial load)
  const worldTour = document.getElementById('world-tour');
  const earthStage = document.getElementById('earth-stage');
  const earthTelemetry = document.getElementById('earth-telemetry');
  const earthLoading = document.getElementById('earth-loading');

  let globeCtrl = null;
  let globeStarted = false;

  function setCardHighlight(loc) {
    kodakCards.forEach((c) => {
      c.classList.toggle('is-active', Boolean(loc) && c.dataset.loc === loc);
    });
  }

  function setTelemetry(text) {
    if (earthTelemetry) earthTelemetry.textContent = text;
  }

  async function initEarthLazy() {
    if (globeStarted || !earthStage) return;
    globeStarted = true;
    setTelemetry('INITIALIZING 3D EARTH // LOADING TEXTURES…');

    try {
      const mod = await import('./earth-globe.js');
      globeCtrl = await mod.mountEarthGlobe(earthStage, photos, {
        onSelect(loc) {
          openLightbox(loc, earthStage);
        },
        onHover(loc) {
          setCardHighlight(loc);
          if (loc) {
            const p = photos.find((item) => item.loc === loc);
            if (p) setTelemetry(`PIN // ${p.label.toUpperCase()} · ${p.place.toUpperCase()}`);
          } else {
            setTelemetry('ORBITAL RADAR // DRAG TO ROTATE · CLICK PIN OR PRINT');
          }
        },
        onStatus(text) {
          setTelemetry(text);
        },
      });

      if (globeCtrl) {
        earthStage.dataset.ready = 'true';
        if (earthLoading) earthLoading.hidden = true;
        setTelemetry('ORBITAL RADAR // DRAG TO ROTATE · CLICK PIN OR PRINT');
      } else {
        setTelemetry('3D GLOBE UNAVAILABLE // CLICK ANY PHOTO TO VIEW');
      }
    } catch (err) {
      console.warn('[world-tour] Failed to load 3D Earth module:', err);
      setTelemetry('3D GLOBE UNAVAILABLE // CLICK ANY PHOTO TO VIEW');
    }
  }

  // Hover/focus on photo prints focuses the 3D globe if mounted
  kodakCards.forEach((card) => {
    const loc = card.dataset.loc || '';
    card.addEventListener('mouseenter', () => {
      setCardHighlight(loc);
      if (globeCtrl) globeCtrl.focusLocation(loc);
    });
    card.addEventListener('mouseleave', () => {
      setCardHighlight(null);
      if (globeCtrl) globeCtrl.clearFocus();
    });
    card.addEventListener('focus', () => {
      setCardHighlight(loc);
      if (globeCtrl) globeCtrl.focusLocation(loc);
    });
    card.addEventListener('blur', () => {
      setCardHighlight(null);
      if (globeCtrl) globeCtrl.clearFocus();
    });
  });

  // Trigger lazy load only when approaching #world-tour or clicking World Tour nav
  const worldTourNav = document.querySelector('a[href="#world-tour"]');
  if (worldTourNav) {
    worldTourNav.addEventListener('click', () => {
      initEarthLazy();
    });
  }

  if (worldTour && 'IntersectionObserver' in window) {
    const loadObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadObserver.disconnect();
          initEarthLazy();
        }
      },
      { rootMargin: '320px 0px' }
    );
    loadObserver.observe(worldTour);

    const visibilityObserver = new IntersectionObserver(
      (entries) => {
        if (!globeCtrl) return;
        entries.forEach((entry) => {
          globeCtrl.setVisible(entry.isIntersecting);
        });
      },
      { threshold: 0.01 }
    );
    visibilityObserver.observe(worldTour);
  }
})();
