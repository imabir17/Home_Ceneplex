/* =========================================================
   Home Cineplex — Apple Layer (loads after enhance.js)
   - OS Media Session (lock screen / AirPods / hardware media keys)
   - "Ends at" wall-clock finish time + cinema pause dim
   - Chapter tick markers + hover chapter titles + Skip Intro / Recap pill
   - Live canvas color-sampled ambient backlight across all stages
   - Episode-safe shared-element View Transitions (card -> title stage)
   ========================================================= */
(() => {
  const L = window.Lumina;
  if (!L) return;
  const $ = (s, r = document) => r.querySelector(s);
  const video = $('#cinemaVideo');
  const overlay = $('#playerOverlay');
  const scrubBar = $('#scrubBar');
  const hoverTip = $('#scrubHoverTip');
  const P = L.player;
  if (!video || !overlay) return;

  const vTime = () => (L.getVirtualTime ? L.getVirtualTime() : video.currentTime || 0);
  const vTotal = () =>
    L.getTotalDuration ? L.getTotalDuration() : (isFinite(video.duration) ? video.duration : P.duration || 0);
  const seek = (t) => {
    if (L.seekTo) L.seekTo(t);
    else if (P.mode === 'direct') video.currentTime = t;
  };

  /* ---------- 1. OS Media Session ---------- */
  let sessionId = null;
  function setupMediaSession() {
    if (!('mediaSession' in navigator) || !P.item || sessionId === P.item.id) return;
    sessionId = P.item.id;
    const it = P.item;
    const art = it.posterUrl || it.frameBackdropUrl || it.backdropUrl;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: it.title || '',
        artist: it.type === 'episode' ? `${it.seriesTitle} · S${it.season} E${it.episode}` : String(it.year || ''),
        album: 'Home Cineplex',
        artwork: art ? [{ src: new URL(art, location.href).href, sizes: '512x512' }] : []
      });
    } catch {
      // ignore unsupported MediaMetadata format
    }
    const h = (name, fn) => {
      try { navigator.mediaSession.setActionHandler(name, fn); } catch {}
    };
    h('play', () => video.play().catch(() => {}));
    h('pause', () => video.pause());
    h('seekbackward', () => $('#skipBackBtn')?.click());
    h('seekforward', () => $('#skipFwdBtn')?.click());
    h('previoustrack', null);
    h('nexttrack', () => {
      const b = $('#nextEpCtrlBtn');
      if (b && !b.classList.contains('hidden')) b.click();
    });
  }

  /* ---------- 2. "Ends at" + Cinema Pause Dim ---------- */
  const eta = document.createElement('div');
  eta.id = 'endsAt';
  eta.className = 'ends-at';
  $('.player-title-stack')?.appendChild(eta);

  function updateEnds() {
    const total = vTotal();
    if (!total) {
      eta.textContent = '';
      return;
    }
    const left = Math.max(0, total - vTime()) / (video.playbackRate || 1);
    const finish = new Date(Date.now() + left * 1000);
    eta.textContent = 'Ends at ' + finish.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const syncPaused = () => {
    overlay.classList.toggle('is-paused', video.paused && P.active);
    updateEnds();
  };

  video.addEventListener('pause', syncPaused);
  video.addEventListener('play', () => {
    overlay.classList.remove('is-paused');
    updateEnds();
  });
  video.addEventListener('playing', () => {
    overlay.classList.remove('is-paused');
    setupMediaSession();
    renderChapterTicks();
    updateEnds();
  });

  if ('mediaSession' in navigator) {
    video.addEventListener('play', () => { try { navigator.mediaSession.playbackState = 'playing'; } catch {} });
    video.addEventListener('pause', () => { try { navigator.mediaSession.playbackState = 'paused'; } catch {} });
  }

  /* ---------- 3. Chapter Tick Marks, Hover Titles & Skip Intro / Recap ---------- */
  const ticksLayer = document.createElement('div');
  ticksLayer.className = 'chapter-ticks';
  scrubBar?.appendChild(ticksLayer);

  let renderedChaptersFor = '';
  function renderChapterTicks() {
    if (!scrubBar) return;
    const chapters = P.item?.chapters;
    const total = vTotal();
    const key = `${P.item?.id}:${chapters?.length || 0}:${Math.round(total)}`;
    if (key === renderedChaptersFor) return;
    renderedChaptersFor = key;

    if (!Array.isArray(chapters) || chapters.length < 2 || !(total > 0)) {
      ticksLayer.innerHTML = '';
      return;
    }

    ticksLayer.innerHTML = chapters
      .map((ch) => {
        const pct = (ch.start / total) * 100;
        if (pct <= 0.8 || pct >= 99.2) return '';
        return `<span class="chapter-tick" style="left:${pct.toFixed(2)}%"></span>`;
      })
      .join('');
  }

  // Enrich scrub hover tooltip with chapter title when chapters exist
  scrubBar?.addEventListener('mousemove', (e) => {
    const chapters = P.item?.chapters;
    const total = vTotal();
    if (!hoverTip || !Array.isArray(chapters) || !chapters.length || !(total > 0)) return;
    const rect = scrubBar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const t = ratio * total;
    const ch = chapters.find((c) => t >= c.start && t < c.end);
    if (ch && ch.title && !/^\d{2}:\d{2}/.test(ch.title)) {
      const baseClock = hoverTip.textContent.split(' · ')[0];
      hoverTip.textContent = `${baseClock} · ${ch.title}`;
    }
  });

  const skipBtn = document.createElement('button');
  skipBtn.className = 'skip-intro';
  skipBtn.type = 'button';
  skipBtn.tabIndex = 0;
  overlay.appendChild(skipBtn);

  const SKIP_RE = /\b(intro|opening|op|recap|previously|title\s*sequence|credits\s*opening)\b/i;
  let activeChapter = null;
  let shownAt = 0;
  const dismissed = new Set();

  const chapterKey = (c) => `${P.item?.id}:${c.start}`;
  function hideSkip() {
    skipBtn.classList.remove('show');
    activeChapter = null;
  }

  function tickSkip(cur) {
    const chapters = P.item?.chapters;
    if (!Array.isArray(chapters) || !chapters.length) {
      if (activeChapter) hideSkip();
      return;
    }
    const total = vTotal();
    const c = chapters.find(
      (ch) =>
        SKIP_RE.test(ch.title || '') &&
        cur >= ch.start - 0.5 &&
        cur < ch.end - 2 &&
        ch.end - ch.start <= 420 &&
        (!total || ch.start < total * 0.45)
    );
    if (!c || dismissed.has(chapterKey(c))) {
      if (activeChapter) hideSkip();
      return;
    }
    if (!activeChapter || activeChapter.start !== c.start) {
      activeChapter = c;
      shownAt = Date.now();
      skipBtn.textContent = /recap|previously/i.test(c.title) ? 'Skip Recap' : 'Skip Intro';
      skipBtn.classList.add('show');
    } else if (Date.now() - shownAt > 10000) {
      skipBtn.classList.remove('show');
    }
  }

  skipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!activeChapter) return;
    dismissed.add(chapterKey(activeChapter));
    const target = activeChapter.end;
    hideSkip();
    seek(target);
  });

  video.addEventListener('loadstart', () => {
    overlay.classList.remove('is-paused');
    dismissed.clear();
    hideSkip();
    sessionId = null;
    renderedChaptersFor = '';
    ticksLayer.innerHTML = '';
  });

  video.addEventListener('timeupdate', () => {
    if (!P.active) return;
    renderChapterTicks();
    tickSkip(vTime());
    updateEnds();
  });

  /* ---------- 4. Live Artwork Color-Sampled Ambient Backlight ---------- */
  const colorCache = new Map();
  function sampleColor(url) {
    if (colorCache.has(url)) return colorCache.get(url);
    const small = url.replace(/\/t\/p\/(original|w\d+)\//, '/t/p/w300/');
    const promise = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const N = 24;
          const c = document.createElement('canvas');
          c.width = c.height = N;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, N, N);
          const d = ctx.getImageData(0, 0, N, N).data;
          let r = 0, g = 0, b = 0, wsum = 0;
          for (let i = 0; i < d.length; i += 4) {
            const R = d[i], G = d[i + 1], B = d[i + 2];
            const max = Math.max(R, G, B), min = Math.min(R, G, B);
            const sat = max ? (max - min) / max : 0;
            const lum = (R + G + B) / 3;
            const w = (sat * sat + 0.02) * (lum > 25 && lum < 225 ? 1 : 0.2);
            r += R * w;
            g += G * w;
            b += B * w;
            wsum += w;
          }
          resolve(wsum ? [r / wsum, g / wsum, b / wsum] : null);
        } catch {
          resolve(null); // Tainted canvas (no CORS) -> fallback palette stays active
        }
      };
      img.onerror = () => resolve(null);
      img.src = small;
    });
    colorCache.set(url, promise);
    return promise;
  }

  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s * 100, l * 100];
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let activeArtToken = 0;
  let rafId = 0;
  function currentArtUrl() {
    const el = $('#appMain .hero-bg, #appMain .title-stage-bg, #appMain .catalog-spotlight-bg, #appMain .collection-stage-glow');
    if (!el) return '';
    const m = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(el).backgroundImage || '');
    return m ? m[1] : '';
  }

  async function refreshAmbient() {
    rafId = 0;
    if (document.body.classList.contains('no-ambient')) return;
    const url = currentArtUrl();
    if (!url) return;
    const token = ++activeArtToken;
    const rgb = await sampleColor(url);
    if (!rgb || token !== activeArtToken) return;
    const [h, s] = rgbToHsl(...rgb);
    const root = document.documentElement.style;
    root.setProperty('--ambient-a', `hsl(${h.toFixed(0)}, ${clamp(s, 30, 72).toFixed(0)}%, 26%)`);
    root.setProperty('--ambient-b', `hsl(${((h + 42) % 360).toFixed(0)}, ${clamp(s * 0.82, 25, 62).toFixed(0)}%, 16%)`);
  }

  const main = $('#appMain');
  if (main) {
    new MutationObserver(() => {
      if (!rafId) rafId = requestAnimationFrame(refreshAmbient);
    }).observe(main, { childList: true, subtree: true });
    refreshAmbient();
  }

  /* ---------- 5. Episode-Safe Card -> Title Shared-Element View Transition ---------- */
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let replaying = false;

  document.addEventListener(
    'click',
    (e) => {
      if (replaying || !document.startViewTransition || reduceMotion.matches) return;
      if (e.target.closest('.was-dragged') || e.target.closest('[data-play-now]')) return;
      const card = e.target.closest('.poster-card, .wide-card');
      // Exclude episode cards inside Series detail pages (they launch playback directly instead of navigating views)
      if (!card || card.closest('#playerOverlay, .series-episodes-grid')) return;

      e.stopImmediatePropagation();
      e.preventDefault();
      const img = card.querySelector('img');
      if (img) img.style.viewTransitionName = 'hero-art';

      const vt = document.startViewTransition(
        () =>
          new Promise((resolve) => {
            let finished = false;
            const finish = () => {
              if (finished) return;
              finished = true;
              document.removeEventListener('lumina:view', onView);
              requestAnimationFrame(() => {
                const dest = $('#appMain .title-stage-bg');
                if (dest) dest.style.viewTransitionName = 'hero-art';
                resolve();
              });
            };
            const onView = () => finish();
            document.addEventListener('lumina:view', onView);
            setTimeout(finish, 120);
            replaying = true;
            try {
              card.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            } finally {
              replaying = false;
            }
          })
      );

      vt.ready?.catch(() => {});
      vt.updateCallbackDone?.catch(() => {});
      vt.finished
        .catch(() => {})
        .finally(() => {
          if (img) img.style.viewTransitionName = '';
          const dest = $('#appMain .title-stage-bg');
          if (dest) dest.style.viewTransitionName = '';
        });
    },
    true
  );
})();
