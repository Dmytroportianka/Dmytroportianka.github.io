(() => {
  // 0. Theme Controller (Auto from prefers-color-scheme, or manual Light/Dark override)
  const themeToggle = document.getElementById('theme-toggle');
  const themeLabel = document.getElementById('theme-toggle-label');
  const themeMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  const THEME_ORDER = ['auto', 'light', 'dark'];
  const THEME_META = {
    auto: { text: '◐ Auto', title: 'Theme: Auto (follows system setting)' },
    light: { text: '☀ Light', title: 'Theme: Light' },
    dark: { text: '☾ Dark', title: 'Theme: Dark' },
  };

  function getStoredThemePref() {
    try {
      const q = new URLSearchParams(window.location.search).get('theme');
      if (q === 'light' || q === 'dark' || q === 'auto') return q;
      const saved = localStorage.getItem('dp-theme');
      if (saved === 'light' || saved === 'dark' || saved === 'auto') return saved;
    } catch {
      // ignore storage/query access issues
    }
    return 'auto';
  }

  function resolveTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return themeMedia && themeMedia.matches ? 'light' : 'dark';
  }

  function applyTheme(pref, persist) {
    const resolved = resolveTheme(pref);
    document.documentElement.dataset.themePref = pref;
    document.documentElement.dataset.theme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f6fb' : '#08090d');
    if (persist) {
      try {
        localStorage.setItem('dp-theme', pref);
      } catch {
        // ignore storage errors
      }
    }
    if (themeToggle && themeLabel) {
      const info = THEME_META[pref] || THEME_META.auto;
      themeLabel.textContent = info.text;
      themeToggle.title = info.title;
      themeToggle.setAttribute('aria-label', `${info.title}. Click to switch.`);
    }
    updateHeroSky();
  }

  // 0b. Time-of-Day Solar Sky Engine (hero section backdrop)
  const heroSky = document.getElementById('hero-sky');
  const HOUR_PRESETS = {
    sunrise: 6.0,
    morning: 9.0,
    midday: 12.25,
    noon: 12.25,
    afternoon: 15.5,
    sunset: 18.5,
    dusk: 19.6,
    night: 22.5,
  };

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  function mixRgb(c1, c2, t) {
    const r = Math.round(mix(c1[0], c2[0], t));
    const g = Math.round(mix(c1[1], c2[1], t));
    const b = Math.round(mix(c1[2], c2[2], t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function mixRgba(c1, c2, t, alpha) {
    const r = Math.round(mix(c1[0], c2[0], t));
    const g = Math.round(mix(c1[1], c2[1], t));
    const b = Math.round(mix(c1[2], c2[2], t));
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  }

  function getEffectiveHour() {
    try {
      const raw = new URLSearchParams(window.location.search).get('hour');
      if (raw) {
        const key = raw.trim().toLowerCase();
        if (Object.prototype.hasOwnProperty.call(HOUR_PRESETS, key)) return HOUR_PRESETS[key];
        const parsed = parseFloat(raw);
        if (!Number.isNaN(parsed)) return ((parsed % 24) + 24) % 24;
      }
    } catch {
      // fallback to wall-clock time
    }
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60;
  }

  function updateHeroSky() {
    if (!heroSky) return;
    const isLight = document.documentElement.dataset.theme === 'light';
    const h = getEffectiveHour();
    const s = heroSky.style;

    // Daylight window: 05:15 (5.25) -> 19:15 (19.25)
    if (h >= 5.25 && h <= 19.25) {
      const sunrise = 6.0;
      const sunset = 18.5;
      const span = sunset - sunrise;
      const p = clamp((h - sunrise) / span, 0, 1);
      const sunX = 30 + 26 * p;

      let elev = 0;
      let sunY = 100;
      let opacity = 1;

      if (h >= sunrise && h <= sunset) {
        elev = Math.sin(p * Math.PI);
        sunY = 100 - 78 * Math.pow(elev, 0.82);
      } else if (h < sunrise) {
        const f = clamp((sunrise - h) / 0.75, 0, 1);
        sunY = 100 + 12 * f;
        opacity = 1 - 0.55 * f;
      } else {
        const f = clamp((h - sunset) / 0.75, 0, 1);
        sunY = 100 + 12 * f;
        opacity = 1 - 0.55 * f;
      }

      const sunSize = Math.round(310 - 135 * elev);
      const t = Math.pow(elev, 0.7);
      const isEvening = h >= 12.25;

      // Horizon colors: fiery red at sunset, coral-crimson at sunrise; white-yellow at midday
      const lowCore = isEvening ? [255, 99, 56] : [255, 133, 71];
      const lowMid = isEvening ? [230, 30, 42] : [240, 56, 56];
      const lowEdge = isEvening ? [158, 11, 28] : [184, 24, 43];
      const lowHalo = isEvening ? [255, 42, 42] : [255, 90, 56];

      const highCore = [255, 255, 255];
      const highMid = [255, 245, 184];
      const highEdge = [255, 216, 77];
      const highHalo = [255, 238, 150];

      heroSky.dataset.phase = elev < 0.28 ? (isEvening ? 'sunset' : 'sunrise') : 'day';
      s.setProperty('--sun-x', `${sunX.toFixed(1)}%`);
      s.setProperty('--sun-y', `${sunY.toFixed(1)}%`);
      s.setProperty('--sun-size', `${sunSize}px`);
      s.setProperty('--sun-opacity', opacity.toFixed(2));
      s.setProperty('--rays-opacity', (0.14 + 0.24 * elev).toFixed(2));
      s.setProperty('--stars-opacity', (0.28 * (1 - Math.min(1, elev * 2.5))).toFixed(2));

      s.setProperty('--sun-core', mixRgb(lowCore, highCore, t));
      s.setProperty('--sun-mid', mixRgb(lowMid, highMid, t));
      s.setProperty('--sun-edge', mixRgb(lowEdge, highEdge, t));
      s.setProperty('--sun-halo', mixRgba(lowHalo, highHalo, t, isLight ? 0.36 : 0.46));

      if (isLight) {
        s.setProperty('--sky-top', mixRgba([120, 72, 138], [56, 152, 236], t, 0.16 + 0.12 * t));
        s.setProperty('--sky-mid', mixRgba([235, 92, 68], [125, 196, 250], t, 0.18));
        s.setProperty('--sky-bottom', mixRgba([255, 110, 64], [244, 246, 251], t, 0.24 * (1 - t)));
        s.setProperty('--horizon-glow', mixRgba(lowHalo, highHalo, t, 0.34 * (1 - 0.55 * t)));
        s.setProperty('--horizon-line', mixRgba(lowMid, [56, 152, 236], t, 0.38));
      } else {
        s.setProperty('--sky-top', mixRgba([36, 14, 42], [14, 58, 118], t, 0.55));
        s.setProperty('--sky-mid', mixRgba([115, 22, 36], [12, 34, 68], t, 0.34));
        s.setProperty('--sky-bottom', mixRgba([190, 32, 38], [8, 9, 13], t, 0.28 * (1 - t)));
        s.setProperty('--horizon-glow', mixRgba(lowHalo, highHalo, t, 0.44 * (1 - 0.6 * t)));
        s.setProperty('--horizon-line', mixRgba(lowCore, highEdge, t, 0.42));
      }
      return;
    }

    // Night: subtle moon & stars
    const nightProgress = h > 19.25 ? (h - 19.25) / 10.0 : (h + 4.75) / 10.0;
    const np = clamp(nightProgress, 0, 1);
    const moonX = 34 + 20 * np;
    const moonY = 30 - 8 * Math.sin(np * Math.PI);

    heroSky.dataset.phase = 'night';
    s.setProperty('--sun-x', `${moonX.toFixed(1)}%`);
    s.setProperty('--sun-y', `${moonY.toFixed(1)}%`);
    s.setProperty('--sun-size', '110px');
    s.setProperty('--sun-opacity', isLight ? '0.78' : '0.92');
    s.setProperty('--rays-opacity', '0');
    s.setProperty('--stars-opacity', isLight ? '0.2' : '0.72');

    s.setProperty('--sun-core', '#f8fbff');
    s.setProperty('--sun-mid', '#c2dafc');
    s.setProperty('--sun-edge', '#6e98d9');
    s.setProperty('--sun-halo', isLight ? 'rgba(100, 145, 210, 0.22)' : 'rgba(145, 190, 255, 0.28)');

    if (isLight) {
      s.setProperty('--sky-top', 'rgba(30, 58, 108, 0.16)');
      s.setProperty('--sky-mid', 'rgba(71, 108, 168, 0.1)');
      s.setProperty('--sky-bottom', 'rgba(244, 246, 251, 0)');
      s.setProperty('--horizon-glow', 'rgba(100, 145, 210, 0.14)');
      s.setProperty('--horizon-line', 'rgba(100, 145, 210, 0.28)');
    } else {
      s.setProperty('--sky-top', 'rgba(12, 22, 52, 0.55)');
      s.setProperty('--sky-mid', 'rgba(16, 26, 56, 0.3)');
      s.setProperty('--sky-bottom', 'rgba(8, 9, 13, 0)');
      s.setProperty('--horizon-glow', 'rgba(70, 120, 200, 0.14)');
      s.setProperty('--horizon-line', 'rgba(120, 170, 240, 0.25)');
    }
  }

  applyTheme(getStoredThemePref(), false);
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const cur = document.documentElement.dataset.themePref || 'auto';
      const next = THEME_ORDER[(THEME_ORDER.indexOf(cur) + 1) % THEME_ORDER.length];
      applyTheme(next, true);
    });
  }
  if (themeMedia && typeof themeMedia.addEventListener === 'function') {
    themeMedia.addEventListener('change', () => {
      if ((document.documentElement.dataset.themePref || 'auto') === 'auto') {
        applyTheme('auto', false);
      }
    });
  }
  window.setInterval(updateHeroSky, 60_000);

  // 0c. Mobile Hamburger Menu Controller
  const navMenuToggle = document.getElementById('nav-menu-toggle');
  const siteNav = document.getElementById('site-nav');
  const siteHeader = document.querySelector('.site-header');
  const desktopNavMedia = window.matchMedia ? window.matchMedia('(min-width: 701px)') : null;

  function setMenuOpen(open) {
    if (!navMenuToggle || !siteNav) return;
    siteNav.classList.toggle('is-open', open);
    navMenuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    navMenuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  }

  if (navMenuToggle && siteNav) {
    navMenuToggle.addEventListener('click', () => {
      const isOpen = navMenuToggle.getAttribute('aria-expanded') === 'true';
      setMenuOpen(!isOpen);
    });

    siteNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => setMenuOpen(false));
    });

    document.addEventListener('click', (e) => {
      if (navMenuToggle.getAttribute('aria-expanded') !== 'true') return;
      if (siteHeader && !siteHeader.contains(e.target)) setMenuOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navMenuToggle.getAttribute('aria-expanded') === 'true') {
        setMenuOpen(false);
        navMenuToggle.focus();
      }
    });

    if (desktopNavMedia && typeof desktopNavMedia.addEventListener === 'function') {
      desktopNavMedia.addEventListener('change', (e) => {
        if (e.matches) setMenuOpen(false);
      });
    }
  }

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
