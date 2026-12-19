(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const isTV = /smart-?tv|tizen|webos|hbbtv|bravia|crkey|aftt|googletv|appletv/i.test(navigator.userAgent);
  if (isTV) document.body.classList.add('tv-mode');
  if (isTouch) document.body.classList.add('touch-mode');

  // ---------- Mobile bottom tab bar ----------
  const tabs = [
    ['home', 'Home', '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'],
    ['movies', 'Movies', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'],
    ['shows', 'Shows', '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>'],
    ['watchlist', 'Up Next', '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z"/>'],
    ['settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>']
  ];
  const bar = document.createElement('nav');
  bar.className = 'bottom-tabs';
  bar.setAttribute('aria-label', 'Primary');
  bar.innerHTML = tabs.map(([v, l, p]) =>
    `<button data-bt="${v}" class="bt-item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg><span>${l}</span></button>`
  ).join('');
  document.body.appendChild(bar);

  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bt]');
    if (!b) return;
    window.Lumina?.go(b.dataset.bt);
  });

  function syncBottomTabs() {
    const active = window.Lumina?.state.currentView;
    $$('.bt-item', bar).forEach((b) => b.classList.toggle('active', b.dataset.bt === active));
  }
  document.addEventListener('lumina:view', syncBottomTabs);

  // ---------- Make cards keyboard / remote focusable ----------
  const main = $('#appMain');
  function decorate() {
    $$('.poster-card, .wide-card, .hero-dot, .subfolder-row, .drive-item', main).forEach((el) => {
      if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
    });
    $$('.poster-card img, .wide-frame img').forEach((img) => {
      if (!img.dataset.fade) {
        img.dataset.fade = '1';
        img.classList.add('img-fade');
        const done = () => img.classList.add('loaded');
        if (img.complete) done(); else img.addEventListener('load', done, { once: true });
        img.addEventListener('error', () => { img.style.display = 'none'; }, { once: true });
      }
    });
    syncBottomTabs();
  }
  new MutationObserver(decorate).observe(main, { childList: true, subtree: true });
  new MutationObserver(syncBottomTabs).observe($('.nav-pill'), { attributes: true, subtree: true });
  decorate();

  // Enter/Space activates focused card
  document.addEventListener('keydown', (e) => {
    const t = document.activeElement;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.matches?.('.poster-card, .wide-card, .subfolder-row, .drive-item, .brand')) {
      e.preventDefault();
      t.click();
    }
  });

  // ---------- D-pad / arrow-key spatial navigation (TVs, keyboards) ----------
  const playerOpen = () => !$('#playerOverlay').classList.contains('hidden');
  document.addEventListener('keydown', (e) => {
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.key];
    if (!d || playerOpen()) return;
    const t = document.activeElement;
    if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    const openModal = $$('.modal-backdrop:not(.hidden), .pin-lock-overlay:not(.hidden)').pop();
    const scope = openModal || document;
    const cands = $$('button, [tabindex="0"], input, select, a[href]', scope).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.disabled && getComputedStyle(el).visibility !== 'hidden';
    });
    if (!cands.length) return;
    e.preventDefault();
    if (!t || t === document.body || !cands.includes(t)) { cands[0].focus(); return; }
    const a = t.getBoundingClientRect();
    const ac = [a.left + a.width / 2, a.top + a.height / 2];
    let best = null, bestScore = Infinity;
    for (const c of cands) {
      if (c === t) continue;
      const r = c.getBoundingClientRect();
      const cc = [r.left + r.width / 2, r.top + r.height / 2];
      const dx = cc[0] - ac[0], dy = cc[1] - ac[1];
      const along = dx * d[0] + dy * d[1];
      if (along <= 4) continue;
      const across = Math.abs(d[0] ? dy : dx);
      const score = along + across * 2.4;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (best) {
      best.focus({ preventScroll: true });
      best.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    }
  });

  // Back / Escape-like keys from TV remotes
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) && !playerOpen()) {
      const m = $$('.modal-backdrop:not(.hidden)').pop();
      if (m) { e.preventDefault(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); }
    }
  });

  // ---------- Touch gestures in player: tap = HUD, double-tap = ±10s ----------
  const overlay = $('#playerOverlay');
  const video = $('#cinemaVideo');
  let lastTap = 0, lastSide = 0, lastType = '';
  overlay.addEventListener('pointerup', (e) => { lastType = e.pointerType; }, true);
  overlay.addEventListener('click', (e) => {
    if (lastType === 'mouse' || lastType === '' ) return;
    if (e.target !== video && e.target !== overlay && !e.target.classList.contains('custom-sub-overlay')) return;
    e.stopImmediatePropagation();
    const now = Date.now();
    const side = e.clientX < innerWidth / 2 ? -1 : 1;
    if (now - lastTap < 320 && side === lastSide) {
      const btn = side < 0 ? '#skipBackBtn' : '#skipFwdBtn';
      $(btn).click();
      flash(side < 0 ? '« 10s' : '10s »', side);
      lastTap = 0;
    } else {
      lastTap = now; lastSide = side;
      setTimeout(() => {
        if (lastTap === now) {
          if (overlay.classList.contains('idle')) overlay.classList.remove('idle');
          else overlay.classList.add('idle');
          overlay.dispatchEvent(new Event('mousemove'));
          if (overlay.classList.contains('idle') === false) {
            clearTimeout(window.__hudT);
            window.__hudT = setTimeout(() => { if (!video.paused) overlay.classList.add('idle'); }, 3500);
          }
        }
      }, 330);
    }
  }, true);

  function flash(text, side) {
    const f = document.createElement('div');
    f.className = 'seek-flash ' + (side < 0 ? 'left' : 'right');
    f.textContent = text;
    overlay.appendChild(f);
    setTimeout(() => f.remove(), 650);
  }

  // ---------- Speed & Picture-in-Picture ----------
  const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
  const speedBtn = $('#speedBtn');
  function setSpeed(s) {
    video.defaultPlaybackRate = s;
    video.playbackRate = s;
    speedBtn.innerHTML = (s === 1 ? '1' : String(s)) + '&times;';
    flashText('Speed ' + s + '\u00d7');
  }
  function stepSpeed(dir) {
    let i = SPEEDS.indexOf(video.playbackRate);
    if (i < 0) i = 1;
    setSpeed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))]);
  }
  speedBtn?.addEventListener('click', () => {
    const i = SPEEDS.indexOf(video.playbackRate);
    setSpeed(SPEEDS[(i + 1) % SPEEDS.length]);
  });
  video.addEventListener('loadstart', () => {
    const s = window.Lumina?.getPrefs().speed || 1;
    video.defaultPlaybackRate = s;
    video.playbackRate = s;
    speedBtn.innerHTML = (s === 1 ? '1' : String(s)) + '&times;';
  });
  const pipBtn = $('#pipBtn');
  async function togglePip() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch { toast('Picture in Picture is not available here'); }
  }
  if (!document.pictureInPictureEnabled) pipBtn?.classList.add('hidden');
  pipBtn?.addEventListener('click', togglePip);
  function flashText(t) {
    const f = document.createElement('div');
    f.className = 'seek-flash center';
    f.textContent = t;
    overlay.appendChild(f);
    setTimeout(() => f.remove(), 700);
  }
  document.addEventListener('keydown', (ev) => {
    if (overlay.classList.contains('hidden') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (ev.key === '[') stepSpeed(-1);
    else if (ev.key === ']') stepSpeed(1);
    else if (ev.key.toLowerCase() === 'p') togglePip();
  });

  // Resume playback when tab regains visibility? Keep screen awake while playing
  let wake = null;
  video.addEventListener('playing', async () => {
    try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  });
  video.addEventListener('pause', () => { wake?.release?.(); wake = null; });

  // Auto-fullscreen + landscape lock on phones when playback starts
  video.addEventListener('playing', () => {
    if (isTouch && innerWidth < 900 && !document.fullscreenElement) {
      overlay.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    }
  }, { once: false });

  // ---------- Toasts for offline / online ----------
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'ux-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3000);
  }
  addEventListener('offline', () => toast('You are offline'));
  addEventListener('online', () => toast('Back online'));

  // Skeleton shown while first load
  if (!main.innerHTML.trim()) {
    main.innerHTML = '<div class="skeleton-hero"></div><div class="skeleton-row">' + '<i></i>'.repeat(8) + '</div>';
  }

  // Shelf drag-to-scroll with mouse
  let drag = null;
  document.addEventListener('mousedown', (e) => {
    const tr = e.target.closest('.shelf-track, .people-track');
    if (!tr) return;
    drag = { tr, x: e.pageX, sl: tr.scrollLeft, moved: false };
  });
  document.addEventListener('mousemove', (e) => {
    if (!drag) return;
    const dx = e.pageX - drag.x;
    if (Math.abs(dx) > 6) {
      drag.moved = true;
      drag.tr.classList.add('is-dragging');
      drag.tr.style.scrollBehavior = 'auto';
      drag.tr.scrollLeft = drag.sl - dx;
    }
  });
  document.addEventListener('mouseup', () => {
    if (drag) {
      drag.tr.classList.remove('is-dragging');
      drag.tr.style.scrollBehavior = '';
      if (drag.moved) {
        const t = drag.tr;
        t.classList.add('was-dragged');
        setTimeout(() => t.classList.remove('was-dragged'), 50);
      }
      drag = null;
    }
  });
  document.addEventListener('click', (e) => { if (e.target.closest('.was-dragged')) { e.stopPropagation(); e.preventDefault(); } }, true);
})();
