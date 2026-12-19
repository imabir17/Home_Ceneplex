(() => {
  const state = {
    items: [],
    folders: [],
    settings: { tmdbApiKey: '', autoFetchMetadata: true },
    scanStatus: { scanning: false },
    currentView: 'home',
    searchQuery: '',
    selectedGenre: 'All',
    heroItems: [],
    heroIndex: 0,
    heroTimer: null,
    drives: [],
    browserPath: '',
    browserListing: null,
    activeDetailId: null,
    activeSeriesKey: null,
    activeSeason: 1,
    matchTargetId: null,
    pollTimer: null,
    isLocalPc: true,
    lastBrowseView: 'home',
    lastBrowseHash: '#/home',
    scrollMemory: {},
    autoOpenTrailer: false,
    inlineMatchOpen: false,
    castExpanded: false
  };

  const player = {
    active: false,
    item: null,
    mode: 'direct', // 'direct' | 'remux' | 'transcode'
    forceTranscode: false,
    streamOffset: 0,
    duration: 0,
    audioOrder: 0,
    activeSubId: 'off',
    subCues: [],
    subDelay: 0,
    subSize: '1.45rem',
    idleTimer: null,
    saveTimer: null,
    nextEpisode: null,
    seeking: false
  };

  const AMBIENT_PALETTES = [
    ['#1d3557', '#4a1d66'],
    ['#0f3d3e', '#1e3a8a'],
    ['#581c3c', '#1e293b'],
    ['#3b2f1e', '#172554'],
    ['#14362b', '#311b4f']
  ];

  // --- Preferences (per device, stored in the browser) ---
  const PREFS_KEY = 'lumina_prefs_v2';
  const PREF_DEFAULTS = {
    autoplayNext: true, subtitleMode: 'auto', skipSeconds: 10, speed: 1,
    layout: 'shelves', cardSize: 'm', ambient: true, accent: '#0a84ff'
  };
  function getPrefs() {
    try { return { ...PREF_DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; }
    catch { return { ...PREF_DEFAULTS }; }
  }
  function applyPrefs() {
    const p = getPrefs();
    document.body.classList.toggle('layout-grid', p.layout === 'grid');
    document.body.classList.toggle('no-ambient', !p.ambient);
    document.body.dataset.cardSize = p.cardSize;
    document.documentElement.style.setProperty('--accent', p.accent);
  }
  function setPref(key, value) {
    const p = getPrefs();
    p[key] = value;
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    applyPrefs();
  }
  function pickDefaultSub(subs) {
    const mode = getPrefs().subtitleMode;
    if (!subs.length || mode === 'off') return null;
    if (mode === 'on') return subs.find((s) => /^(en|eng)/i.test(s.language || '')) || subs[0];
    return subs.find((s) => s.kind === 'external') || null;
  }
  function surpriseMe() {
    const pool = state.items.filter((i) => !i.progress?.completed);
    const src = pool.length ? pool : state.items;
    if (!src.length) return;
    openDetailModal(src[Math.floor(Math.random() * src.length)].id);
  }

  // --- Utility Helpers ---

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRuntime(seconds) {
    const sec = Math.round(Number(seconds) || 0);
    if (sec <= 0) return '';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    return `${Math.max(1, m)}m`;
  }

  function formatClock(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${m}:${String(rem).padStart(2, '0')}`;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b <= 0) return '';
    if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`;
    return `${(b / 1048576).toFixed(0)} MB`;
  }

  function hashGradient(str) {
    let h = 0;
    const s = String(str || 'Lumina');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    const hue1 = Math.abs(h) % 360;
    const hue2 = (hue1 + 48) % 360;
    return [`hsl(${hue1}, 48%, 26%)`, `hsl(${hue2}, 52%, 15%)`];
  }

  function getBackdrop(item) {
    return item.backdropUrl || item.frameBackdropUrl || item.posterUrl || null;
  }

  function getPoster(item) {
    return item.posterUrl || item.frameBackdropUrl || item.backdropUrl || null;
  }

  async function api(url, options = {}) {
    const opts = { ...options };
    if (opts.body && typeof opts.body === 'object') {
      opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
      opts.body = JSON.stringify(opts.body);
    }
    const res = await fetch(url, opts);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || 'Request failed');
    }
    return res.json();
  }

  // --- Series Grouping Helper ---

  function getGroupedSeries() {
    const map = new Map();
    for (const item of state.items) {
      if (item.type !== 'episode') continue;
      const key = (item.seriesTitle || 'Unknown Series').trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          key,
          isSeriesGroup: true,
          seriesTitle: item.seriesTitle || 'Unknown Series',
          overview: item.seriesOverview || item.overview || '',
          posterUrl: item.posterUrl || null,
          backdropUrl: item.backdropUrl || item.frameBackdropUrl || null,
          year: item.year || null,
          rating: item.rating || null,
          network: item.network || null,
          genres: item.genres || [],
          episodes: []
        });
      }
      const group = map.get(key);
      group.episodes.push(item);
      if (!group.posterUrl && item.posterUrl) group.posterUrl = item.posterUrl;
      if (!group.backdropUrl && (item.backdropUrl || item.frameBackdropUrl)) {
        group.backdropUrl = item.backdropUrl || item.frameBackdropUrl;
      }
      if (!group.overview && (item.seriesOverview || item.overview)) {
        group.overview = item.seriesOverview || item.overview;
      }
      if (!group.rating && item.rating) group.rating = item.rating;
      if ((!group.genres || !group.genres.length) && item.genres?.length) group.genres = item.genres;
    }

    for (const group of map.values()) {
      group.episodes.sort((a, b) => (a.season - b.season) || (a.episode - b.episode));
      const seasons = new Set(group.episodes.map((e) => e.season || 1));
      group.seasonCount = seasons.size;
      group.watchlist = group.episodes.some((e) => e.watchlist);
    }

    return [...map.values()].sort((a, b) => a.seriesTitle.localeCompare(b.seriesTitle));
  }

  // --- Initialization & Polling ---

  async function bootAuthAndLibrary() {
    try {
      const auth = await api('/api/auth/status');
      state.isLocalPc = auth.isLocalPc !== false;
      applyLocalPcVisibility();

      if (auth.pinRequired && !auth.authenticated) {
        document.getElementById('pinLockOverlay').classList.remove('hidden');
        document.getElementById('pinUnlockInput').focus();
        return;
      }
      document.getElementById('pinLockOverlay').classList.add('hidden');
      await loadLibrary();
    } catch (err) {
      console.error('Boot auth check failed:', err);
    }
  }

  function applyLocalPcVisibility() {
    for (const id of ['navFoldersTab']) {
      document.getElementById(id)?.classList.toggle('hidden', !state.isLocalPc);
    }
  }

  async function loadLibrary(silent = false) {
    try {
      const data = await api('/api/library');
      const prevCount = state.items.length;
      state.items = data.items || [];
      state.folders = data.folders || [];
      state.settings = data.settings || state.settings;
      state.scanStatus = data.scanStatus || { scanning: false };
      if (typeof data.isLocalPc === 'boolean') {
        state.isLocalPc = data.isLocalPc;
        applyLocalPcVisibility();
      }

      updateScanToast();

      if (!silent || state.items.length !== prevCount) {
        renderApp();
      }
      ensureScanPolling();
    } catch (err) {
      console.error('Failed to load library:', err);
    }
  }

  function updateScanToast() {
    const toast = document.getElementById('scanToast');
    const phaseEl = document.getElementById('scanPhaseText');
    const detailEl = document.getElementById('scanDetailText');

    if (state.scanStatus?.scanning) {
      toast.classList.remove('hidden');
      phaseEl.textContent = state.scanStatus.phase || 'Scanning library...';
      const countStr = state.scanStatus.total
        ? `${state.scanStatus.processed} / ${state.scanStatus.total}`
        : 'Searching...';
      detailEl.textContent = state.scanStatus.currentItem
        ? `${countStr} · ${state.scanStatus.currentItem}`
        : countStr;
    } else {
      toast.classList.add('hidden');
    }
  }

  function ensureScanPolling() {
    if (state.scanStatus?.scanning && !state.pollTimer) {
      state.pollTimer = setInterval(async () => {
        try {
          const data = await api('/api/library');
          state.items = data.items || [];
          state.folders = data.folders || [];
          state.scanStatus = data.scanStatus || { scanning: false };
          updateScanToast();
          if (!player.active && !['title', 'series', 'settings'].includes(state.currentView)) {
            renderApp();
          }
          if (!state.scanStatus.scanning) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
            renderApp();
          }
        } catch {
          clearInterval(state.pollTimer);
          state.pollTimer = null;
        }
      }, 2200);
    }
  }

  // --- Ambient Room Color Shift ---

  function shiftAmbientPalette(idx) {
    const [c1, c2] = AMBIENT_PALETTES[idx % AMBIENT_PALETTES.length];
    document.documentElement.style.setProperty('--ambient-a', c1);
    document.documentElement.style.setProperty('--ambient-b', c2);
  }

  // --- Rendering Views ---

  function renderApp() {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === state.currentView && !state.searchQuery);
    });
    document.getElementById('settingsBtn')?.classList.toggle('is-active', state.currentView === 'settings' && !state.searchQuery);
    document.body.dataset.view = state.currentView;
    document.dispatchEvent(new CustomEvent('lumina:view', { detail: state.currentView }));

    const main = document.getElementById('appMain');

    if (state.searchQuery.trim()) {
      return renderSearchResults(main);
    }

    const emptyLibrary = state.folders.length === 0 && state.items.length === 0;
    if (state.isLocalPc && emptyLibrary && state.currentView !== 'settings') {
      return renderFoldersView(main, true);
    }

    switch (state.currentView) {
      case 'movies': return renderMoviesGrid(main);
      case 'shows': return renderShowsGrid(main);
      case 'watchlist': return renderWatchlistView(main);
      case 'settings': return window.LuminaPages.renderSettings(main);
      case 'seeall': return renderSeeAll(main);
      case 'title': return renderTitlePage(main, state.sub);
      case 'series': return renderSeriesPage(main, state.sub);
      default: return renderHomeView(main);
    }
  }

  function renderSeeAll(main) {
    let sh = state.shelves?.[state.sub];
    // If user refreshed directly on #/seeall/recent, rebuild shelves silently if items are loaded
    if (!sh && state.items.length) {
      const dummy = document.createElement('div');
      renderHomeView(dummy);
      sh = state.shelves?.[state.sub];
    }
    if (!sh) {
      if (!state.items.length) {
        main.innerHTML = `<div class="skeleton-hero"></div>`;
        return;
      }
      go('home');
      return;
    }

    const seriesMap = new Map(getGroupedSeries().map((g) => [g.key, g]));
    const itemMap = new Map(state.items.map((i) => [i.id, i]));
    let entities = [];
    if (sh.seriesKeys?.length) {
      entities = sh.seriesKeys.map((k) => seriesMap.get(k)).filter(Boolean);
    } else if (sh.itemIds?.length) {
      entities = sh.itemIds.map((id) => itemMap.get(id)).filter(Boolean);
    }

    const sortMode = state.seeAllSort || 'featured';
    const sorted = entities.slice();
    if (sortMode === 'title') {
      sorted.sort((a, b) => (a.seriesTitle || a.title || '').localeCompare(b.seriesTitle || b.title || ''));
    } else if (sortMode === 'rating') {
      sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortMode === 'year') {
      sorted.sort((a, b) => (b.year || 0) - (a.year || 0));
    } else if (sortMode === 'added') {
      sorted.sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0));
    }

    const lead = sorted[0] || entities[0];
    const leadArt = lead ? upgradeHiResBackdrop(lead.backdropUrl || getBackdrop(lead)) : null;
    const countLabel = `${entities.length || ''} ${sh.seriesKeys?.length ? (entities.length === 1 ? 'SERIES' : 'SERIES') : (entities.length === 1 ? 'TITLE' : 'TITLES')}`.trim();

    const cardsMarkup = sorted.length
      ? sorted.map((ent) => (sh.wide && !ent.isSeriesGroup ? buildWideCardHtml(ent, true) : buildPosterCardHtml(ent))).join('')
      : sh.cardsHtml;

    main.innerHTML = `
      <article class="apple-collection-page">
        <header class="collection-stage">
          ${leadArt ? `<div class="collection-stage-glow" style="background-image:url('${leadArt.replace(/'/g, "\\'")}')"></div>` : ''}
          <div class="collection-stage-scrim"></div>

          <div class="collection-stage-inner">
            <button class="title-back-pill" data-go="${escapeHtml(state.lastBrowseView === 'seeall' ? 'home' : (state.lastBrowseView || 'home'))}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>
              <span>${escapeHtml(state.lastBrowseView && state.lastBrowseView !== 'seeall' ? getBackLabel() : 'Watch Now')}</span>
            </button>

            <div class="collection-head-row">
              <div>
                <div class="collection-eyebrow">COLLECTION${countLabel ? `  •  ${escapeHtml(countLabel)}` : ''}</div>
                <h1 class="collection-title">${escapeHtml(sh.title)}</h1>
                ${sh.subtitle ? `<p class="collection-sub">${escapeHtml(sh.subtitle)}</p>` : ''}
              </div>

              ${entities.length > 1 ? `
                <div class="segmented collection-sort" id="seeAllSortSeg" role="radiogroup" aria-label="Sort collection">
                  <button type="button" class="${sortMode === 'featured' ? 'on' : ''}" data-sa-sort="featured">Featured</button>
                  <button type="button" class="${sortMode === 'rating' ? 'on' : ''}" data-sa-sort="rating">Top Rated</button>
                  <button type="button" class="${sortMode === 'year' ? 'on' : ''}" data-sa-sort="year">Newest</button>
                  <button type="button" class="${sortMode === 'title' ? 'on' : ''}" data-sa-sort="title">A–Z</button>
                </div>
              ` : ''}
            </div>
          </div>
        </header>

        <section class="collection-grid-wrap">
          <div class="poster-grid ${sh.wide ? 'wide-grid' : ''}">${cardsMarkup}</div>
        </section>
      </article>`;

    main.querySelectorAll('[data-sa-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.seeAllSort = btn.dataset.saSort;
        renderSeeAll(main);
      });
    });

    bindCardInteractions(main);
  }

  // --- Card HTML Builders ---

  function buildPosterCardHtml(entity) {
    if (entity.isSeriesGroup) {
      const [g1, g2] = hashGradient(entity.seriesTitle);
      const art = entity.posterUrl || entity.backdropUrl;
      const sub = `${entity.seasonCount} ${entity.seasonCount === 1 ? 'Season' : 'Seasons'} · ${entity.episodes.length} Ep`;
      return `
        <div class="poster-card" data-series="${escapeHtml(entity.key)}">
          <div class="poster-frame">
            ${art
              ? `<img src="${escapeHtml(art)}" alt="${escapeHtml(entity.seriesTitle)}" loading="lazy" />`
              : `<div class="fallback-art" style="--grad-1:${g1};--grad-2:${g2}">
                   <strong>${escapeHtml(entity.seriesTitle)}</strong>
                   <span>TV Series</span>
                 </div>`}
            <div class="card-hover-overlay">
              <div class="hover-play-circle">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
              </div>
            </div>
          </div>
          <div class="card-caption">
            <div class="card-title">${escapeHtml(entity.seriesTitle)}</div>
            <div class="card-sub">${escapeHtml(sub)}</div>
          </div>
        </div>
      `;
    }

    const item = entity;
    const art = getPoster(item);
    const [g1, g2] = hashGradient(item.title);
    const ratio = item.progress?.position > 0 && item.duration > 0
      ? Math.min(100, Math.round((item.progress.position / item.duration) * 100))
      : 0;
    const displayTitle = item.type === 'episode'
      ? `${item.seriesTitle} · S${item.season}E${item.episode}`
      : item.title;
    const subParts = [];
    if (item.year) subParts.push(item.year);
    if (item.genres?.[0]) subParts.push(item.genres[0]);
    else if (item.duration) subParts.push(formatRuntime(item.duration));

    const microTags = [];
    if (item.qualityBadge === '4K') microTags.push('4K');
    if (item.isHdr) microTags.push('HDR');

    return `
      <div class="poster-card" data-id="${escapeHtml(item.id)}">
        <div class="poster-frame">
          ${art
            ? `<img src="${escapeHtml(art)}" alt="${escapeHtml(displayTitle)}" loading="lazy" />`
            : `<div class="fallback-art" style="--grad-1:${g1};--grad-2:${g2}">
                 <strong>${escapeHtml(displayTitle)}</strong>
                 <span>${escapeHtml(subParts.join(' · ') || 'Local Film')}</span>
               </div>`}
          <div class="card-hover-overlay">
            <div class="hover-play-circle" data-play-now="${escapeHtml(item.id)}" title="Play Now">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </div>
          </div>
          ${ratio > 0 ? `<div class="card-progress-track"><div class="card-progress-fill" style="width:${ratio}%"></div></div>` : ''}
        </div>
        <div class="card-caption">
          <div class="card-title">${escapeHtml(displayTitle)}</div>
          <div class="card-sub">
            <span>${escapeHtml(subParts.join(' · ') || formatBytes(item.fileSize))}</span>
            ${microTags.length ? `<span class="micro-spec">${escapeHtml(microTags.join(' '))}</span>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function buildWideCardHtml(item, showRemaining = true) {
    const art = getBackdrop(item);
    const [g1, g2] = hashGradient(item.title);
    const dur = item.duration || item.progress?.duration || 0;
    const pos = item.progress?.position || 0;
    const ratio = pos > 0 && dur > 0 ? Math.min(100, Math.round((pos / dur) * 100)) : 0;
    const leftSec = Math.max(0, dur - pos);
    const leftLabel = showRemaining && pos > 0 && leftSec > 0
      ? `${formatRuntime(leftSec)} left`
      : formatRuntime(dur);

    const title = item.type === 'episode'
      ? `${item.seriesTitle}`
      : item.title;
    const sub = item.type === 'episode'
      ? `S${item.season}, E${item.episode} · ${item.title}`
      : [item.year, ...(item.genres || []).slice(0, 2)].filter(Boolean).join(' · ');

    return `
      <div class="wide-card" data-id="${escapeHtml(item.id)}">
        <div class="wide-frame">
          ${art
            ? `<img src="${escapeHtml(art)}" alt="${escapeHtml(title)}" loading="lazy" />`
            : `<div class="fallback-art" style="--grad-1:${g1};--grad-2:${g2}">
                 <strong>${escapeHtml(title)}</strong>
                 <span>${escapeHtml(sub)}</span>
               </div>`}
          <div class="wide-bottom-scrim"></div>
          <div class="card-hover-overlay">
            <div class="hover-play-circle" data-play-now="${escapeHtml(item.id)}" title="Resume">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </div>
          </div>
          ${leftLabel ? `<div class="wide-bottom-meta"><span class="wide-time-left">${escapeHtml(leftLabel)}</span></div>` : ''}
          ${ratio > 0 ? `<div class="card-progress-track"><div class="card-progress-fill" style="width:${ratio}%"></div></div>` : ''}
        </div>
        <div class="card-caption">
          <div class="card-title">${escapeHtml(title)}</div>
          <div class="card-sub"><span>${escapeHtml(sub || 'Ready to Watch')}</span></div>
        </div>
      </div>
    `;
  }

  function buildShelfHtml(id, title, subtitle, cardsHtml) {
    if (!cardsHtml) return '';
    const itemIds = [...cardsHtml.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
    const seriesKeys = [...cardsHtml.matchAll(/data-series="([^"]+)"/g)].map((m) => m[1]);
    const cleanSub = subtitle && !/^\d+\s+(films|shows)/i.test(subtitle) ? subtitle : '';

    state.shelves = state.shelves || {};
    state.shelves[id] = {
      title,
      subtitle: cleanSub,
      cardsHtml,
      itemIds,
      seriesKeys,
      wide: cardsHtml.includes('class="wide-card"')
    };

    return `
      <section class="shelf">
        <div class="shelf-header">
          <div class="shelf-heading-stack">
            <button type="button" class="apple-shelf-heading" data-seeall="${id}">
              <span>${escapeHtml(title)}</span>
              <svg class="apple-shelf-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
            </button>
            ${cleanSub ? `<p class="shelf-subline">${escapeHtml(cleanSub)}</p>` : ''}
          </div>
        </div>
        <div class="shelf-wrap">
          <button class="shelf-edge prev" data-scroll-shelf="${id}" data-dir="-1" aria-label="Scroll left">&#8249;</button>
          <div class="shelf-track" id="shelf_${id}">${cardsHtml}</div>
          <button class="shelf-edge next" data-scroll-shelf="${id}" data-dir="1" aria-label="Scroll right">&#8250;</button>
        </div>
      </section>
    `;
  }

  // --- Home ("Watch Now") View ---

  function renderHomeView(container) {
    if (state.items.length === 0) {
      container.innerHTML = `
        <div class="welcome-hero">
          <span class="welcome-badge">Library Ready</span>
          <h1>No videos found in your watched folders yet</h1>
          <p>Your folders are connected, or a scan is currently in progress. You can add another hard drive or movie folder anytime.</p>
          <div style="display:flex;gap:12px;">
            <button class="btn-white" id="emptyGoFoldersBtn">Add Movies Folder</button>
            <button class="btn-glass" id="emptyRescanBtn">Rescan Now</button>
          </div>
        </div>
      `;
      document.getElementById('emptyGoFoldersBtn')?.addEventListener('click', () => switchView('folders'));
      document.getElementById('emptyRescanBtn')?.addEventListener('click', triggerScan);
      return;
    }

    // Build Continue Watching
    const continueItems = state.items
      .filter((i) => (i.progress?.position || 0) > 15 && !i.progress?.completed)
      .sort((a, b) => new Date(b.progress?.updatedAt || 0) - new Date(a.progress?.updatedAt || 0));

    // Up Next Watchlist
    const watchlistItems = state.items.filter((i) => i.watchlist);

    // Movies & Series
    const movies = state.items.filter((i) => i.type !== 'episode');
    const seriesGroups = getGroupedSeries();

    // Pick Hero Featured Showcase items (prefer items with backdrop/frame artwork or ratings)
    const heroCandidates = [...continueItems.slice(0, 2), ...movies, ...state.items]
      .filter((item, index, arr) => arr.findIndex((x) => x.id === item.id) === index)
      .sort((a, b) => {
        const scoreA = (getBackdrop(a) ? 4 : 0) + (a.overview ? 2 : 0) + (a.rating ? 1 : 0);
        const scoreB = (getBackdrop(b) ? 4 : 0) + (b.overview ? 2 : 0) + (b.rating ? 1 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 6);

    state.heroItems = heroCandidates;
    if (state.heroIndex >= state.heroItems.length) state.heroIndex = 0;

    // Recently Added
    const recentlyAdded = [...movies]
      .sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0))
      .slice(0, 18);

    // 4K / High Definition Shelf
    const ultraHd = movies.filter((m) => m.qualityBadge === '4K' || m.isHdr).slice(0, 16);

    // Dynamic Genre Shelves
    const genreBuckets = new Map();
    for (const m of movies) {
      for (const g of (m.genres || [])) {
        if (!genreBuckets.has(g)) genreBuckets.set(g, []);
        genreBuckets.get(g).push(m);
      }
    }
    const topGenres = [...genreBuckets.entries()]
      .filter(([, list]) => list.length >= 2)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 5);

    let html = renderHeroHtml();

    if (continueItems.length > 0) {
      html += buildShelfHtml(
        'continue',
        'Continue Watching',
        'Pick up right where you left off',
        continueItems.map((i) => buildWideCardHtml(i, true)).join('')
      );
    }

    if (watchlistItems.length > 0) {
      html += buildShelfHtml(
        'upnext',
        'Up Next',
        'Your personal watchlist',
        watchlistItems.map((i) => buildWideCardHtml(i, false)).join('')
      );
    }

    if (recentlyAdded.length > 0) {
      html += buildShelfHtml(
        'recent',
        'Recently Added',
        '',
        recentlyAdded.map((m) => buildPosterCardHtml(m)).join('')
      );
    }

    if (seriesGroups.length > 0) {
      html += buildShelfHtml(
        'series',
        'TV Series',
        `${seriesGroups.length} shows`,
        seriesGroups.map((s) => buildPosterCardHtml(s)).join('')
      );
    }

    if (ultraHd.length > 0) {
      html += buildShelfHtml(
        'uhd',
        '4K & HDR Cinema',
        'Ultra High Definition',
        ultraHd.map((m) => buildPosterCardHtml(m)).join('')
      );
    }

    topGenres.forEach(([genre, list], idx) => {
      html += buildShelfHtml(
        `genre_${idx}`,
        genre,
        '',
        list.slice(0, 16).map((m) => buildPosterCardHtml(m)).join('')
      );
    });

    // If user only has TV episodes and no movies, ensure episodes also get a shelf
    if (movies.length === 0 && seriesGroups.length === 0 && state.items.length > 0) {
      html += buildShelfHtml(
        'all_videos',
        'All Videos',
        '',
        state.items.map((i) => buildPosterCardHtml(i)).join('')
      );
    }

    container.innerHTML = html;
    bindCardInteractions(container);
    bindHeroControls();
    startHeroRotation();
  }

  function renderHeroHtml() {
    const hero = state.heroItems[state.heroIndex];
    if (!hero) return '';
    shiftAmbientPalette(state.heroIndex);

    const art = getBackdrop(hero);
    const [g1, g2] = hashGradient(hero.title);
    const bgStyle = art
      ? `background-image: url('${art.replace(/'/g, "\\'")}')`
      : `background: linear-gradient(135deg, ${g1}, ${g2})`;

    const hasProgress = (hero.progress?.position || 0) > 15 && !hero.progress?.completed;
    const leftStr = hasProgress && hero.duration
      ? ` · ${formatRuntime(hero.duration - hero.progress.position)} left`
      : '';
    const playLabel = hasProgress ? `Resume${leftStr}` : 'Play';
    const eyebrow = hasProgress
      ? 'CONTINUE WATCHING'
      : hero.type === 'episode'
        ? `${hero.seriesTitle} · S${hero.season} E${hero.episode}`
        : 'FEATURED IN YOUR LIBRARY';

    const title = hero.type === 'episode' ? (hero.seriesTitle || hero.title) : hero.title;
    const overview = hero.overview || hero.seriesOverview || `Stored locally on your drive (${formatBytes(hero.fileSize)}). Ready for instant cinema playback.`;

    return `
      <section class="hero-banner" id="heroSection">
        <div class="hero-bg" style="${bgStyle}"></div>
        <div class="hero-scrim"></div>
        <div class="hero-content">
          <div class="hero-info">
            <div class="hero-eyebrow">${escapeHtml(eyebrow)}</div>
            <h1 class="hero-title">${escapeHtml(title)}</h1>
            <div class="meta-pills">
              ${hero.qualityBadge ? `<span class="badge">${escapeHtml(hero.qualityBadge)}</span>` : ''}
              ${hero.isHdr ? `<span class="badge">HDR</span>` : ''}
              ${hero.videoCodec && hero.videoCodec !== 'unknown' ? `<span class="badge">${escapeHtml(hero.videoCodec.toUpperCase())}</span>` : ''}
              ${hero.contentRating ? `<span class="badge">${escapeHtml(hero.contentRating)}</span>` : ''}
              ${hero.rating ? `<span class="badge badge-gold">&#9733; ${escapeHtml(hero.rating)}</span>` : ''}
              ${hero.year ? `<span>${escapeHtml(hero.year)}</span>` : ''}
              ${hero.duration ? `<span>&bull; ${escapeHtml(formatRuntime(hero.duration))}</span>` : ''}
              ${hero.genres?.length ? `<span>&bull; ${escapeHtml(hero.genres.slice(0, 2).join(', '))}</span>` : ''}
            </div>
            <p class="hero-overview">${escapeHtml(overview)}</p>
            <div class="hero-buttons">
              <button class="btn-white" id="heroPlayBtn">
                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                <span>${escapeHtml(playLabel)}</span>
              </button>
              <button class="btn-glass" id="heroWatchlistBtn">
                <span>${hero.watchlist ? '&#10003; In Up Next' : '+ Up Next'}</span>
              </button>
              ${hero.trailerUrl ? `<button class="btn-glass" id="heroTrailerBtn">Trailer</button>` : ''}
              <button class="btn-glass" id="heroDetailsBtn">Details</button>
            </div>
          </div>

          ${state.heroItems.length > 1 ? `
            <div class="hero-dots">
              ${state.heroItems.map((_, idx) => `
                <button class="hero-dot ${idx === state.heroIndex ? 'active' : ''}" data-hero-idx="${idx}" aria-label="Slide ${idx + 1}"></button>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </section>
    `;
  }

  function bindHeroControls() {
    const hero = state.heroItems[state.heroIndex];
    if (!hero) return;

    document.getElementById('heroPlayBtn')?.addEventListener('click', () => startPlayback(hero.id));
    document.getElementById('heroDetailsBtn')?.addEventListener('click', () => openDetailModal(hero.id));
    document.getElementById('heroTrailerBtn')?.addEventListener('click', () => {
      state.autoOpenTrailer = true;
      openDetailModal(hero.id);
    });
    document.getElementById('heroWatchlistBtn')?.addEventListener('click', async () => {
      const res = await api(`/api/items/${hero.id}/toggle`, {
        method: 'POST',
        body: { watchlist: !hero.watchlist }
      });
      replaceItemInState(res.item);
      renderApp();
    });

    document.querySelectorAll('[data-hero-idx]').forEach((dot) => {
      dot.addEventListener('click', () => {
        state.heroIndex = parseInt(dot.dataset.heroIdx, 10) || 0;
        renderApp();
      });
    });
  }

  function startHeroRotation() {
    if (state.heroTimer) clearInterval(state.heroTimer);
    if (state.currentView !== 'home' || state.heroItems.length <= 1) return;
    state.heroTimer = setInterval(() => {
      if (player.active || state.currentView !== 'home' || state.searchQuery) return;
      state.heroIndex = (state.heroIndex + 1) % state.heroItems.length;
      renderApp();
    }, 9500);
  }

  // --- Movies Grid View ---

  // --- Apple TV+ Movies Showcase & Catalog View ---

  const MOVIE_SORT_LABELS = {
    added: 'Recently Added',
    title: 'Title (A–Z)',
    rating: 'Top Rated',
    year: 'Release Year',
    runtime: 'Longest Runtime'
  };

  function renderMoviesGrid(container) {
    const movies = state.items.filter((i) => i.type !== 'episode');
    const genres = ['All', ...new Set(movies.flatMap((m) => m.genres || []))];
    if (!genres.includes(state.selectedGenre)) state.selectedGenre = 'All';
    const sort = state.movieSort || 'added';
    const status = state.movieStatus || 'all';

    let list = state.selectedGenre === 'All' ? movies.slice() : movies.filter((m) => (m.genres || []).includes(state.selectedGenre));
    if (status === 'unwatched') list = list.filter((m) => !m.progress?.completed);
    if (status === 'watched') list = list.filter((m) => m.progress?.completed);
    if (status === 'uhd') list = list.filter((m) => m.qualityBadge === '4K' || m.isHdr);

    const sorters = {
      title: (a, b) => a.title.localeCompare(b.title),
      added: (a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0),
      year: (a, b) => (b.year || 0) - (a.year || 0),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0),
      runtime: (a, b) => (b.duration || 0) - (a.duration || 0)
    };
    list.sort(sorters[sort] || sorters.added);

    // Pick Spotlight Film for the top Apple TV+ Movies stage
    const spotlightPool = (list.length ? list : movies).slice().sort((a, b) => {
      const sa = (getBackdrop(a) ? 4 : 0) + (!a.progress?.completed ? 2 : 0) + (a.rating || 0) * 0.3;
      const sb = (getBackdrop(b) ? 4 : 0) + (!b.progress?.completed ? 2 : 0) + (b.rating || 0) * 0.3;
      return sb - sa;
    });
    const spot = spotlightPool[0] || null;
    const spotArt = spot ? upgradeHiResBackdrop(getBackdrop(spot)) : null;
    const [sg1, sg2] = hashGradient(spot?.title || 'Movies');
    const spotStyle = spotArt
      ? `background-image:url('${spotArt.replace(/'/g, "\\'")}')`
      : `background:linear-gradient(135deg, ${sg1}, ${sg2})`;

    container.innerHTML = `
      <article class="apple-catalog-page">
        ${spot ? `
          <section class="catalog-spotlight">
            <div class="catalog-spotlight-bg" style="${spotStyle}"></div>
            <div class="catalog-spotlight-scrim"></div>
            <div class="catalog-spotlight-content">
              <div class="hero-eyebrow">MOVIES  •  SPOTLIGHT</div>
              <h1 class="catalog-spotlight-title">${escapeHtml(spot.title)}</h1>
              <div class="meta-pills">
                ${spot.qualityBadge ? `<span class="badge">${escapeHtml(spot.qualityBadge)}</span>` : ''}
                ${spot.isHdr ? `<span class="badge">HDR</span>` : ''}
                ${spot.rating ? `<span class="badge badge-gold">&#9733; ${escapeHtml(spot.rating)}</span>` : ''}
                ${spot.year ? `<span>${escapeHtml(spot.year)}</span>` : ''}
                ${spot.duration ? `<span>&bull; ${escapeHtml(formatRuntime(spot.duration))}</span>` : ''}
                ${spot.genres?.length ? `<span>&bull; ${escapeHtml(spot.genres.slice(0, 3).join(', '))}</span>` : ''}
              </div>
              <p class="catalog-spotlight-synopsis">${escapeHtml(spot.overview || 'Ready for instant cinema playback from your hard drive.')}</p>
              <div class="hero-buttons">
                <button class="btn-white" id="spotPlayBtn">
                  <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                  <span>${(spot.progress?.position || 0) > 15 && !spot.progress?.completed ? 'Resume' : 'Play'}</span>
                </button>
                <button class="btn-glass" id="spotInfoBtn">Details</button>
              </div>
            </div>
          </section>
        ` : ''}

        <section class="catalog-body ${spot ? '' : 'no-spot'}">
          <div class="catalog-bar">
            <div class="catalog-bar-title">
              <h2>${state.selectedGenre === 'All' ? 'All Movies' : escapeHtml(state.selectedGenre)}</h2>
              <span class="catalog-count">${list.length}</span>
            </div>

            <div class="catalog-controls">
              <div class="segmented" id="movieStatusSeg" role="radiogroup" aria-label="Filter status">
                <button type="button" class="${status === 'all' ? 'on' : ''}" data-mstatus="all">All</button>
                <button type="button" class="${status === 'unwatched' ? 'on' : ''}" data-mstatus="unwatched">Unwatched</button>
                <button type="button" class="${status === 'uhd' ? 'on' : ''}" data-mstatus="uhd">4K &amp; HDR</button>
                <button type="button" class="${status === 'watched' ? 'on' : ''}" data-mstatus="watched">Watched</button>
              </div>

              <div class="apple-sort-anchor">
                <button type="button" class="apple-sort-btn" id="movieSortMenuBtn">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M7 12h10M10 18h4"/></svg>
                  <span>${escapeHtml(MOVIE_SORT_LABELS[sort] || 'Sort')}</span>
                  <svg class="chev-down" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                <div class="apple-sort-popover hidden" id="movieSortPopover">
                  ${Object.entries(MOVIE_SORT_LABELS).map(([k, label]) => `
                    <button type="button" class="apple-sort-opt ${k === sort ? 'selected' : ''}" data-msort="${k}">
                      <span>${escapeHtml(label)}</span>
                      ${k === sort ? '<span>&#10003;</span>' : ''}
                    </button>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>

          ${genres.length > 2 ? `
            <div class="apple-genre-ribbon">
              ${genres.slice(0, 20).map((g) => `
                <button type="button" class="apple-genre-pill ${g === state.selectedGenre ? 'active' : ''}" data-genre="${escapeHtml(g)}">
                  ${g === 'All' ? 'All Genres' : escapeHtml(g)}
                </button>
              `).join('')}
            </div>
          ` : ''}

          ${list.length
            ? `<div class="poster-grid">${list.map((m) => buildPosterCardHtml(m)).join('')}</div>`
            : `<div class="apple-empty-state">
                 <h3>No Matching Movies</h3>
                 <p>Try clearing a filter above or connect another drive under Settings &rarr; Library.</p>
               </div>`}
        </section>
      </article>
    `;

    document.getElementById('spotPlayBtn')?.addEventListener('click', () => spot && startPlayback(spot.id));
    document.getElementById('spotInfoBtn')?.addEventListener('click', () => spot && openDetailModal(spot.id));

    container.querySelectorAll('[data-genre]').forEach((chip) => {
      chip.addEventListener('click', () => { state.selectedGenre = chip.dataset.genre; renderMoviesGrid(container); });
    });

    container.querySelectorAll('[data-mstatus]').forEach((btn) => {
      btn.addEventListener('click', () => { state.movieStatus = btn.dataset.mstatus; renderMoviesGrid(container); });
    });

    const sortBtn = document.getElementById('movieSortMenuBtn');
    const sortPop = document.getElementById('movieSortPopover');
    sortBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      sortPop?.classList.toggle('hidden');
    });
    container.querySelectorAll('[data-msort]').forEach((opt) => {
      opt.addEventListener('click', () => {
        state.movieSort = opt.dataset.msort;
        renderMoviesGrid(container);
      });
    });
    document.addEventListener('click', () => sortPop?.classList.add('hidden'), { once: true });

    bindCardInteractions(container);
  }

  // --- Apple TV+ Shows View ---

  function renderShowsGrid(container) {
    const series = getGroupedSeries();
    const spot = series[0] || null;
    const spotArt = spot ? upgradeHiResBackdrop(spot.backdropUrl || spot.posterUrl) : null;
    const [sg1, sg2] = hashGradient(spot?.seriesTitle || 'TV Shows');
    const spotStyle = spotArt
      ? `background-image:url('${spotArt.replace(/'/g, "\\'")}')`
      : `background:linear-gradient(135deg, ${sg1}, ${sg2})`;

    container.innerHTML = `
      <article class="apple-catalog-page">
        ${spot ? `
          <section class="catalog-spotlight">
            <div class="catalog-spotlight-bg" style="${spotStyle}"></div>
            <div class="catalog-spotlight-scrim"></div>
            <div class="catalog-spotlight-content">
              <div class="hero-eyebrow">TV SHOWS  •  SERIES</div>
              <h1 class="catalog-spotlight-title">${escapeHtml(spot.seriesTitle)}</h1>
              <div class="meta-pills">
                ${spot.network ? `<span class="badge">${escapeHtml(spot.network)}</span>` : ''}
                ${spot.rating ? `<span class="badge badge-gold">&#9733; ${escapeHtml(spot.rating)}</span>` : ''}
                <span>${spot.seasonCount} ${spot.seasonCount === 1 ? 'Season' : 'Seasons'} &bull; ${spot.episodes.length} Episodes</span>
              </div>
              <p class="catalog-spotlight-synopsis">${escapeHtml(spot.overview || 'Stream every episode seamlessly from your hard drive.')}</p>
              <div class="hero-buttons">
                <button class="btn-white" id="showSpotOpenBtn">
                  <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                  <span>View Series</span>
                </button>
              </div>
            </div>
          </section>
        ` : ''}

        <section class="catalog-body ${spot ? '' : 'no-spot'}">
          <div class="catalog-bar">
            <div class="catalog-bar-title">
              <h2>TV Shows</h2>
              <span class="catalog-count">${series.length}</span>
            </div>
          </div>

          ${series.length
            ? `<div class="poster-grid">${series.map((s) => buildPosterCardHtml(s)).join('')}</div>`
            : `<div class="apple-empty-state">
                 <h3>No TV Series Indexed Yet</h3>
                 <p>Episodes named like <code>Series.Name.S01E01.mkv</code> or organized inside <code>Season 1</code> folders appear here automatically.</p>
                 ${state.isLocalPc ? `<button class="btn-glass" style="margin-top:16px;" data-go="settings/library">Manage Library Folders</button>` : ''}
               </div>`}
        </section>
      </article>
    `;

    document.getElementById('showSpotOpenBtn')?.addEventListener('click', () => spot && openSeriesModal(spot.key));
    bindCardInteractions(container);
  }

  // --- Up Next / Watchlist View ---

  function renderWatchlistView(container) {
    const byRecent = (a, b) => new Date(b.progress?.updatedAt || 0) - new Date(a.progress?.updatedAt || 0);
    const cont = state.items.filter((i) => (i.progress?.position || 0) > 15 && !i.progress?.completed).sort(byRecent);
    const contIds = new Set(cont.map((i) => i.id));
    const queued = state.items.filter((i) => i.watchlist && !contIds.has(i.id));
    const watched = state.items.filter((i) => i.progress?.completed).sort(byRecent).slice(0, 48);

    const section = (title, count, html) => html ? `
      <div class="block">
        <div class="catalog-bar-title" style="margin-bottom:18px;">
          <h2 class="section-title" style="margin:0;">${title}</h2>
          <span class="catalog-count">${count}</span>
        </div>
        ${html}
      </div>` : '';

    container.innerHTML = `
      <section class="page-section">
        <div class="collection-eyebrow">PERSONAL QUEUE</div>
        <div class="page-header" style="margin-top:4px;"><h1>Up Next</h1></div>
        ${section('Continue Watching', cont.length, cont.length ? `<div class="poster-grid wide-grid">${cont.map((i) => buildWideCardHtml(i, true)).join('')}</div>` : '')}
        ${section('Saved to Watchlist', queued.length, queued.length ? `<div class="poster-grid">${queued.map((i) => buildPosterCardHtml(i)).join('')}</div>` : '')}
        ${section('Watch Again', watched.length, watched.length ? `<div class="poster-grid">${watched.map((i) => buildPosterCardHtml(i)).join('')}</div>` : '')}
        ${!cont.length && !queued.length && !watched.length
          ? `<div class="apple-empty-state">
               <h3>Your Queue Is Empty</h3>
               <p>Movies and shows you start watching or save with <strong>+ Up Next</strong> appear here across your devices.</p>
             </div>` : ''}
      </section>
    `;
    bindCardInteractions(container);
  }

  // --- Live Search View ---

  function renderSearchResults(container) {
    const q = state.searchQuery.trim().toLowerCase();
    const matches = state.items.filter((i) => {
      const hay = [
        i.title,
        i.seriesTitle,
        i.director,
        ...(i.genres || []),
        ...(i.cast || []),
        i.year
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });

    container.innerHTML = `
      <section class="page-section">
        <div class="collection-eyebrow">LIBRARY SEARCH  •  ${matches.length} ${matches.length === 1 ? 'MATCH' : 'MATCHES'}</div>
        <div class="page-header" style="margin-top:4px;">
          <h1>“${escapeHtml(state.searchQuery)}”</h1>
        </div>
        ${matches.length
          ? `<div class="poster-grid">${matches.map((i) => buildPosterCardHtml(i)).join('')}</div>`
          : `<div class="apple-empty-state"><h3>No Results Found</h3><p>No titles, actors, directors, or genres matched your search.</p></div>`}
      </section>
    `;
    bindCardInteractions(container);
  }

  // --- Drives & Folders Explorer View ---

  async function renderFoldersView(container, isFirstLaunch = false) {
    if (!state.drives.length) {
      try {
        const d = await api('/api/drives');
        state.drives = d.drives || [];
        if (!state.browserPath && state.drives[0]) {
          state.browserPath = state.drives[0].path;
        }
      } catch {
        state.drives = [];
      }
    }

    if (state.browserPath && !state.browserListing) {
      try {
        state.browserListing = await api(`/api/browse?path=${encodeURIComponent(state.browserPath)}`);
      } catch {
        state.browserListing = null;
      }
    }

    const folderSvg = `<svg class="inline-ico folder-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.17a2 2 0 0 1 1.42.59l1.32 1.32a1 1 0 0 0 .7.29H18.5A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11Z"/></svg>`;
    const driveSvg = `<svg class="inline-ico drive-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.8"/><path d="M3 14h18"/><circle cx="7" cy="16.5" r="1" fill="currentColor" stroke="none"/><path d="M13 16.5h4"/></svg>`;

    container.innerHTML = `
      <div class="welcome-hero">
        <span class="welcome-badge">${isFirstLaunch ? 'Welcome to Home Cineplex' : 'Hard Drives & Media Folders'}</span>
        <h1>${isFirstLaunch ? 'Turn your hard drives into a private Home Cineplex.' : 'Manage your connected movie & TV folders'}</h1>
        <p>Point Home Cineplex to any folder or external hard drive on your PC. It automatically scans your MKV, MP4, AVI &amp; HEVC movies and shows, fetches official posters &amp; synopses, and tracks your playback progress.</p>

        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
          <button class="btn-white" id="nativePickFolderBtn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
              <path d="M12 10v5M9.5 12.5h5" />
            </svg>
            <span>Choose Folder in Windows…</span>
          </button>
          ${isFirstLaunch && state.folders.length > 0 ? `<button class="btn-glass" id="scanAllFoldersBtn">Rescan All Folders</button>` : ''}
        </div>

        ${state.folders.length > 0 ? `
          <div class="glass-panel" style="margin-top:18px;">
            <h3>Connected Library Folders <span class="panel-count">${state.folders.length}</span></h3>
            <div class="drive-cards">
              ${state.folders.map((f) => {
                const count = state.items.filter((i) => i.folderId === f.id).length;
                return `
                  <div class="drive-item" style="cursor:default;">
                    <div class="drive-item-lead">
                      <span class="drive-badge-icon">${folderSvg}</span>
                      <div class="drive-meta">
                        <strong>${escapeHtml(f.label)}</strong>
                        <span>${escapeHtml(f.path)} &bull; ${count} ${count === 1 ? 'video' : 'videos'} indexed</span>
                      </div>
                    </div>
                    <button class="btn-danger-sm" data-remove-folder="${escapeHtml(f.id)}">Remove</button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}

        <div class="drive-manager-grid">
          <div class="glass-panel">
            <h3>Detected Hard Drives</h3>
            <div class="drive-cards">
              ${state.drives.map((d) => {
                const usedPct = d.totalGB > 0 && d.freeGB != null
                  ? Math.min(100, Math.max(3, Math.round(((d.totalGB - d.freeGB) / d.totalGB) * 100)))
                  : null;
                const isSelected = state.browserPath && state.browserPath.toLowerCase().startsWith(d.path.toLowerCase());
                return `
                  <div class="drive-item ${isSelected ? 'active-drive' : ''}" data-drive-path="${escapeHtml(d.path)}">
                    <div class="drive-item-lead">
                      <span class="drive-badge-icon">${driveSvg}</span>
                      <div class="drive-meta">
                        <strong>${escapeHtml(d.name)} ${escapeHtml(d.label || '')}</strong>
                        <span>${d.freeGB != null ? `${d.freeGB} GB free of ${d.totalGB} GB` : escapeHtml(d.path)}</span>
                        ${usedPct != null ? `<div class="drive-meter"><div class="drive-meter-fill" style="width:${usedPct}%"></div></div>` : ''}
                      </div>
                    </div>
                    <span class="drive-browse-chevron">Browse &#8250;</span>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="glass-panel">
            <h3>Visual Folder Browser</h3>
            <div class="folder-browser-bar">
              ${state.browserListing?.parentPath ? `
                <button class="s-icon-btn" id="browserUpBtn" title="Up one folder">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                </button>` : ''}
              <input type="text" id="manualPathInput" class="folder-path-box" value="${escapeHtml(state.browserListing?.currentPath || state.browserPath || '')}" placeholder="e.g. D:\\Movies" />
              <button class="btn-primary-sm" id="addCurrentFolderBtn">+ Add Folder</button>
            </div>
            ${state.browserListing ? `
              <p class="browser-hint">
                ${state.browserListing.videoCountHere > 0 ? `<b>${state.browserListing.videoCountHere} video files</b> inside this folder · ` : ''}
                Open a subfolder below or click <strong>+ Add Folder</strong> to include everything here.
              </p>
              <div class="subfolder-list">
                ${state.browserListing.folders.length
                  ? state.browserListing.folders.map((sub) => `
                      <div class="subfolder-row" data-browse-sub="${escapeHtml(sub.path)}">
                        <div class="subfolder-name">
                          ${folderSvg}
                          <span>${escapeHtml(sub.name)}</span>
                        </div>
                        <button class="btn-primary-sm subtle-add" data-quick-add="${escapeHtml(sub.path)}">Add</button>
                      </div>
                    `).join('')
                  : `<p class="empty-note" style="padding:12px 6px;">No subfolders inside this directory.</p>`}
              </div>
            ` : `<p class="empty-note">Select a hard drive on the left to browse folders.</p>`}
          </div>
        </div>
      </div>
    `;

    // Bind events
    document.getElementById('nativePickFolderBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const orig = btn.innerHTML;
      btn.textContent = 'Opening Windows Folder Picker...';
      try {
        const res = await api('/api/pick-folder-native', { method: 'POST' });
        if (res.path) {
          await addFolderAndSwitch(res.path);
          return;
        }
      } finally {
        btn.innerHTML = orig;
      }
    });

    document.getElementById('scanAllFoldersBtn')?.addEventListener('click', triggerScan);

    container.querySelectorAll('[data-drive-path]').forEach((el) => {
      el.addEventListener('click', async () => {
        await navigateBrowser(el.dataset.drivePath);
      });
    });

    document.getElementById('browserUpBtn')?.addEventListener('click', async () => {
      if (state.browserListing?.parentPath) {
        await navigateBrowser(state.browserListing.parentPath);
      }
    });

    document.getElementById('manualPathInput')?.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        await navigateBrowser(e.target.value.trim());
      }
    });

    document.getElementById('addCurrentFolderBtn')?.addEventListener('click', async () => {
      const val = document.getElementById('manualPathInput')?.value?.trim();
      if (val) await addFolderAndSwitch(val);
    });

    container.querySelectorAll('[data-browse-sub]').forEach((row) => {
      row.addEventListener('click', async (e) => {
        if (e.target.closest('[data-quick-add]')) return;
        await navigateBrowser(row.dataset.browseSub);
      });
    });

    container.querySelectorAll('[data-quick-add]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await addFolderAndSwitch(btn.dataset.quickAdd);
      });
    });

    container.querySelectorAll('[data-remove-folder]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.removeFolder;
        const res = await api(`/api/folders/${id}`, { method: 'DELETE' });
        state.folders = res.folders || [];
        state.items = res.items || [];
        renderApp();
      });
    });
  }

  async function navigateBrowser(targetPath) {
    try {
      const listing = await api(`/api/browse?path=${encodeURIComponent(targetPath)}`);
      state.browserPath = listing.currentPath;
      state.browserListing = listing;
      renderApp();
    } catch (err) {
      alert(`Could not open folder: ${err.message}`);
    }
  }

  async function addFolderAndSwitch(folderPath) {
    try {
      const res = await api('/api/folders', { method: 'POST', body: { path: folderPath } });
      state.folders = res.folders || [];
      state.scanStatus = res.scanStatus || { scanning: true };
      updateScanToast();
      ensureScanPolling();
      if (state.currentView !== 'settings') state.currentView = 'home';
      await loadLibrary();
    } catch (err) {
      alert(`Could not add folder: ${err.message}`);
    }
  }

  async function triggerScan() {
    const res = await api('/api/scan', { method: 'POST' });
    state.scanStatus = res.scanStatus;
    updateScanToast();
    ensureScanPolling();
  }

  // --- Card & Shelf Interactions ---

  function bindCardInteractions(root) {
    root.querySelectorAll('[data-scroll-shelf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const track = document.getElementById(`shelf_${btn.dataset.scrollShelf}`);
        if (!track) return;
        const dir = parseInt(btn.dataset.dir, 10) || 1;
        track.scrollBy({ left: dir * Math.round(track.clientWidth * 0.78), behavior: 'smooth' });
      });
    });

    root.querySelectorAll('[data-play-now]').forEach((playCircle) => {
      playCircle.addEventListener('click', (e) => {
        e.stopPropagation();
        startPlayback(playCircle.dataset.playNow);
      });
    });

    root.querySelectorAll('[data-id]').forEach((card) => {
      card.addEventListener('click', () => openDetailModal(card.dataset.id));
    });

    root.querySelectorAll('[data-series]').forEach((card) => {
      card.addEventListener('click', () => openSeriesModal(card.dataset.series));
    });
  }

  // --- Full-Page Apple TV+ Title & Series Product Views (Zero Modals!) ---

  function upgradeHiResBackdrop(url) {
    if (!url) return null;
    return url.replace('https://image.tmdb.org/t/p/w1280/', 'https://image.tmdb.org/t/p/original/');
  }

  function getBackLabel() {
    const labels = {
      home: 'Watch Now',
      movies: 'Movies',
      shows: 'TV Shows',
      watchlist: 'Up Next',
      seeall: 'Collection'
    };
    return labels[state.lastBrowseView] || 'Watch Now';
  }

  function navigateBackFromTitle() {
    state.autoOpenTrailer = false;
    state.inlineMatchOpen = false;
    if (state.lastBrowseHash && location.hash !== state.lastBrowseHash) {
      location.hash = state.lastBrowseHash;
    } else {
      go('home');
    }
  }

  function getInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  const pendingCredits = new Set();

  async function ensureItemCredits(item) {
    if (!item || item.creditsVersion === 2 || pendingCredits.has(item.id)) return;
    const alreadyFull = Array.isArray(item.people) && item.people.length > 15 && item.people.some((p) => p.photoUrl);
    if (alreadyFull) return;

    pendingCredits.add(item.id);
    try {
      const res = await api(`/api/items/${item.id}/credits`);
      if (res?.item) {
        replaceItemInState(res.item);
        if (
          (state.currentView === 'title' && state.sub === item.id) ||
          (state.currentView === 'series' && item.seriesTitle && decodeURIComponent(state.sub) === item.seriesTitle.trim().toLowerCase())
        ) {
          renderApp();
        }
      }
    } catch {
      // ignore offline error
    } finally {
      pendingCredits.delete(item.id);
    }
  }

  function buildCastCrewHtml(item) {
    let people = [];
    if (Array.isArray(item.people) && item.people.length > 0) {
      people = item.people;
    } else {
      if (item.director) people.push({ name: item.director, role: 'Director', photoUrl: null });
      for (const actor of (item.cast || [])) {
        if (actor && actor !== item.director) people.push({ name: actor, role: 'Cast', photoUrl: null });
      }
    }
    if (!people.length) return '';

    const expanded = Boolean(state.castExpanded);
    const cardsHtml = people.map((p) => {
      const [c1, c2] = hashGradient(p.name);
      return `
        <div class="person-card" data-person-search="${escapeHtml(p.name)}" tabindex="0" title="${escapeHtml(p.name)}${p.role ? ` — ${escapeHtml(p.role)}` : ''}">
          <div class="person-avatar" style="--av-1:${c1};--av-2:${c2}">
            <span>${escapeHtml(getInitials(p.name))}</span>
            ${p.photoUrl ? `<img src="${escapeHtml(p.photoUrl)}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.remove()" />` : ''}
          </div>
          <div class="person-name">${escapeHtml(p.name)}</div>
          <div class="person-role">${escapeHtml(p.role || 'Cast')}</div>
        </div>
      `;
    }).join('');

    return `
      <section class="title-section cast-section">
        <div class="title-section-head">
          <h2>Cast &amp; Crew <span class="shelf-subtitle">${people.length}</span></h2>
          ${people.length > 5 ? `
            <button class="see-all" id="toggleCastGridBtn" type="button">
              ${expanded ? 'Show Row' : `Show All (${people.length})`} <span aria-hidden="true">${expanded ? '&#8249;' : '&#8250;'}</span>
            </button>
          ` : ''}
        </div>
        ${expanded
          ? `<div class="people-grid">${cardsHtml}</div>`
          : `<div class="shelf-wrap people-wrap">
               <button class="shelf-edge prev" data-scroll-shelf="people_${escapeHtml(item.id)}" data-dir="-1" aria-label="Scroll cast left">&#8249;</button>
               <div class="people-track" id="shelf_people_${escapeHtml(item.id)}">${cardsHtml}</div>
               <button class="shelf-edge next" data-scroll-shelf="people_${escapeHtml(item.id)}" data-dir="1" aria-label="Scroll cast right">&#8250;</button>
             </div>`
        }
      </section>
    `;
  }

  function findRelatedTitles(item) {
    const myGenres = new Set(item.genres || []);
    const candidates = state.items.filter((x) => x.id !== item.id && x.type !== 'episode');
    const scored = candidates
      .map((c) => {
        let sc = 0;
        for (const g of (c.genres || [])) {
          if (myGenres.has(g)) sc += 3;
        }
        if (item.director && c.director && item.director === c.director) sc += 5;
        return { c, sc };
      })
      .filter((x) => x.sc > 0 || candidates.length <= 12)
      .sort((a, b) => b.sc - a.sc || (b.c.rating || 0) - (a.c.rating || 0))
      .slice(0, 14)
      .map((x) => x.c);
    return scored;
  }

  function buildInlineTrailerHtml(item) {
    if (!item.trailerUrl) return '';
    const isEmbed = /youtube|youtu\.be|vimeo/i.test(item.trailerUrl);
    const src = isEmbed
      ? `${item.trailerUrl}${item.trailerUrl.includes('?') ? '&' : '?'}autoplay=1&rel=0`
      : item.trailerUrl;
    return `
      <div class="inline-drawer" id="inlineTrailerBox">
        <div class="inline-drawer-head">
          <h3>${escapeHtml(item.title)} — Official Trailer</h3>
          <button class="btn-utility" id="closeInlineTrailerBtn">Close Trailer &times;</button>
        </div>
        ${isEmbed
          ? `<iframe class="inline-trailer-frame" src="${escapeHtml(src)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`
          : `<video class="inline-trailer-frame" src="${escapeHtml(src)}" controls autoplay playsinline></video>`}
      </div>
    `;
  }

  function buildInlineMatcherHtml(targetItem) {
    const defaultQ = targetItem.type === 'episode' ? targetItem.seriesTitle : targetItem.title;
    const defaultType = targetItem.type === 'episode' ? 'tv' : 'movie';
    return `
      <div class="inline-drawer" id="inlineMatchBox">
        <div class="inline-drawer-head">
          <h3>Match Artwork &amp; Metadata</h3>
          <button class="btn-utility" id="closeInlineMatchBtn">Close &times;</button>
        </div>
        <form id="inlineMatchForm" class="match-search-bar" style="max-width:680px;">
          <input type="text" id="inlineMatchQuery" value="${escapeHtml(defaultQ || '')}" placeholder="Search movie or series title..." required />
          <select id="inlineMatchType">
            <option value="movie" ${defaultType === 'movie' ? 'selected' : ''}>Movie</option>
            <option value="tv" ${defaultType === 'tv' ? 'selected' : ''}>TV Series</option>
          </select>
          <button type="submit" class="btn-white" style="padding:10px 22px;font-size:0.86rem;">Search</button>
        </form>
        <div id="inlineMatchResults" class="inline-match-grid"></div>
      </div>
    `;
  }

  async function executeInlineMatchSearch(targetId) {
    const q = document.getElementById('inlineMatchQuery')?.value?.trim();
    const type = document.getElementById('inlineMatchType')?.value || 'movie';
    const listEl = document.getElementById('inlineMatchResults');
    if (!q || !listEl) return;

    listEl.innerHTML = `<p class="empty-note">Searching online catalogs...</p>`;
    try {
      const data = await api(`/api/metadata/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`);
      const results = data.results || [];
      if (!results.length) {
        listEl.innerHTML = `<p class="empty-note">No matches found. Try simplifying the title.</p>`;
        return;
      }

      listEl.innerHTML = results.map((r, idx) => `
        <div class="match-item">
          ${r.posterUrl ? `<img src="${escapeHtml(r.posterUrl)}" alt="" />` : `<div style="width:54px;height:80px;border-radius:8px;background:#1e2230;flex-shrink:0;"></div>`}
          <div class="match-item-info">
            <strong>${escapeHtml(r.title)} ${r.year ? `(${r.year})` : ''}</strong>
            <p>${escapeHtml(r.overview || (r.genres || []).join(', ') || 'Official Metadata')}</p>
          </div>
          <button class="btn-primary-sm" data-inline-pick="${idx}">Apply</button>
        </div>
      `).join('');

      listEl.querySelectorAll('[data-inline-pick]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const chosen = results[parseInt(btn.dataset.inlinePick, 10)];
          if (!chosen) return;
          btn.textContent = 'Applying...';
          const res = await api(`/api/items/${targetId}/match`, { method: 'POST', body: chosen });
          state.items = res.items || state.items;
          state.inlineMatchOpen = false;
          renderApp();
        });
      });
    } catch (err) {
      listEl.innerHTML = `<p style="color:#fca5a5;font-size:0.86rem;">Search failed: ${escapeHtml(err.message)}</p>`;
    }
  }

  function openDetailModal(itemId) {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;
    if (item.type === 'episode' && item.seriesTitle) {
      state.activeSeason = item.season || 1;
      state.highlightEpId = item.id;
      return go('series/' + encodeURIComponent(item.seriesTitle.trim().toLowerCase()));
    }
    go('title/' + item.id);
  }

  function openSeriesModal(seriesKey, preferredSeason = null, highlightEpId = null) {
    if (preferredSeason != null) state.activeSeason = preferredSeason;
    if (highlightEpId != null) state.highlightEpId = highlightEpId;
    go('series/' + encodeURIComponent(seriesKey));
  }

  function closeDetailModal() {
    state.activeDetailId = null;
  }

  function renderTitlePage(container, itemId) {
    if (!state.items.length) {
      container.innerHTML = `<div class="skeleton-hero"></div>`;
      return;
    }
    const item = state.items.find((i) => i.id === itemId);
    if (!item) {
      go('home');
      return;
    }

    state.activeDetailId = item.id;
    shiftAmbientPalette(Math.abs(item.title.charCodeAt(0) || 0));

    const backdrop = upgradeHiResBackdrop(getBackdrop(item));
    const poster = getPoster(item);
    const [g1, g2] = hashGradient(item.title);
    const bgStyle = backdrop
      ? `background-image:url('${backdrop.replace(/'/g, "\\'")}')`
      : `background:linear-gradient(135deg, ${g1}, ${g2})`;

    const dur = item.duration || item.progress?.duration || 0;
    const pos = item.progress?.position || 0;
    const hasProgress = pos > 15 && !item.progress?.completed;
    const progressPct = hasProgress && dur > 0 ? Math.min(100, Math.round((pos / dur) * 100)) : 0;
    const remainingText = hasProgress && dur > pos ? `${formatRuntime(dur - pos)} remaining` : '';

    const hasSurround = (item.audioTracks || []).some((a) => (a.channels || 0) >= 6);
    const primaryAudioLang = item.audioTracks?.[0]?.label?.split('·')[0]?.trim() || '';
    const audioSummary = (item.audioTracks || []).map((a) => a.label).join(', ') || 'Stereo Audio';
    const subSummary = (item.subtitleTracks || []).map((s) => s.label).join(', ') || 'None detected';
    const extFormat = (item.filePath?.split('.').pop() || 'VIDEO').toUpperCase();
    const resString = item.width && item.height ? `${item.width} × ${item.height}${item.qualityBadge ? ` (${item.qualityBadge})` : ''}` : (item.qualityBadge || 'Standard HD');
    const eyebrowParts = ['FEATURE FILM', ...(item.genres || []).slice(0, 3).map((g) => g.toUpperCase())];

    const related = findRelatedTitles(item);

    container.innerHTML = `
      <article class="title-page">
        <section class="title-stage">
          <div class="title-stage-bg" style="${bgStyle}"></div>
          <div class="title-stage-scrim"></div>

          <div class="title-back-row">
            <button class="title-back-pill" id="titleBackBtn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>${escapeHtml(getBackLabel())}</span>
            </button>
          </div>

          <div class="title-hero-lockup">
            <div class="title-poster-card">
              ${poster
                ? `<img src="${escapeHtml(poster)}" alt="${escapeHtml(item.title)}" />`
                : `<div class="fallback-art" style="--grad-1:${g1};--grad-2:${g2}"><strong>${escapeHtml(item.title)}</strong></div>`}
            </div>

            <div class="title-hero-copy">
              <div class="title-eyebrow">${escapeHtml(eyebrowParts.join('  •  '))}</div>
              <h1 class="title-headline">${escapeHtml(item.title)}</h1>
              ${item.tagline ? `<p class="title-tagline">“${escapeHtml(item.tagline)}”</p>` : ''}

              <div class="meta-pills">
                ${item.qualityBadge ? `<span class="badge">${escapeHtml(item.qualityBadge)}</span>` : ''}
                ${item.isHdr ? `<span class="badge">HDR</span>` : ''}
                ${item.videoCodec && item.videoCodec !== 'unknown' ? `<span class="badge">${escapeHtml(item.videoCodec.toUpperCase())}</span>` : ''}
                ${hasSurround ? `<span class="badge">5.1</span>` : ''}
                ${item.contentRating ? `<span class="badge">${escapeHtml(item.contentRating)}</span>` : ''}
                ${item.rating ? `<span class="badge badge-gold">&#9733; ${escapeHtml(item.rating)}</span>` : ''}
                ${item.year ? `<span>${escapeHtml(item.year)}</span>` : ''}
                ${dur ? `<span>&bull; ${escapeHtml(formatRuntime(dur))}</span>` : ''}
                ${primaryAudioLang && primaryAudioLang !== 'Default' && primaryAudioLang !== 'Track 1' ? `<span>&bull; ${escapeHtml(primaryAudioLang)}</span>` : ''}
              </div>

              <p class="title-synopsis">${escapeHtml(item.overview || 'Stored on your local drive and ready for instant cinema playback.')}</p>

              ${hasProgress ? `
                <div class="title-resume-meter">
                  <div class="title-resume-track"><div class="title-resume-fill" style="width:${progressPct}%"></div></div>
                  <span>${escapeHtml(remainingText || `${progressPct}% watched`)}</span>
                </div>
              ` : ''}

              <div class="title-actions-row">
                <div class="title-actions-primary">
                  <button class="btn-white" id="tpPlayBtn">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                    <span>${hasProgress ? `Resume` : 'Play'}</span>
                  </button>
                  ${hasProgress ? `<button class="btn-glass" id="tpRestartBtn">From Start</button>` : ''}
                  ${item.trailerUrl ? `<button class="btn-glass ${state.autoOpenTrailer ? 'active' : ''}" id="tpTrailerBtn">Trailer</button>` : ''}
                  <button class="btn-glass" id="tpWatchlistBtn">${item.watchlist ? '&#10003; Up Next' : '+ Up Next'}</button>
                  <button class="btn-glass" id="tpWatchedBtn">${item.progress?.completed ? '&#10003; Watched' : 'Mark Watched'}</button>
                </div>

                ${state.isLocalPc ? `
                  <div class="title-actions-utility">
                    <button class="btn-utility ${state.inlineMatchOpen ? 'active' : ''}" id="tpMatchBtn" title="Match artwork and metadata">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8" stroke-linecap="round"/></svg>
                      <span>Match Info</span>
                    </button>
                    <button class="btn-utility" id="tpRevealBtn" title="Reveal video file in Windows Explorer">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                      <span>Show File</span>
                    </button>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        </section>

        <div class="title-content-wrap">
          <div id="tpDrawerSlot">
            ${state.autoOpenTrailer && item.trailerUrl ? buildInlineTrailerHtml(item) : ''}
            ${state.inlineMatchOpen ? buildInlineMatcherHtml(item) : ''}
          </div>

          ${buildCastCrewHtml(item)}

          ${related.length ? buildShelfHtml('related_' + item.id, 'More in Your Library', 'Related titles', related.map((m) => buildPosterCardHtml(m)).join('')) : ''}

          <footer class="apple-info-footer">
            <h2>Information</h2>
            <div class="apple-info-columns">
              <div class="info-col">
                <h3>Details</h3>
                <dl class="info-dl">
                  ${item.year ? `<div class="info-pair"><dt>Released</dt><dd>${escapeHtml(item.year)}</dd></div>` : ''}
                  ${dur ? `<div class="info-pair"><dt>Run Time</dt><dd>${escapeHtml(formatRuntime(dur))}</dd></div>` : ''}
                  <div class="info-pair"><dt>Rated</dt><dd>${escapeHtml(item.contentRating || 'Unrated')}</dd></div>
                  ${item.genres?.length ? `<div class="info-pair"><dt>Genre</dt><dd>${escapeHtml(item.genres.join(', '))}</dd></div>` : ''}
                  ${item.director ? `<div class="info-pair"><dt>Director</dt><dd>${escapeHtml(item.director)}</dd></div>` : ''}
                </dl>
              </div>

              <div class="info-col">
                <h3>Video &amp; Audio</h3>
                <dl class="info-dl">
                  <div class="info-pair"><dt>Resolution</dt><dd>${escapeHtml(resString)}${item.isHdr ? ' · HDR' : ''}</dd></div>
                  <div class="info-pair"><dt>Video Codec</dt><dd>${escapeHtml((item.videoCodec || extFormat).toUpperCase())}</dd></div>
                  <div class="info-pair"><dt>Audio Tracks</dt><dd>${escapeHtml(audioSummary)}</dd></div>
                  <div class="info-pair"><dt>Subtitles</dt><dd>${escapeHtml(subSummary)}</dd></div>
                </dl>
              </div>

              ${state.isLocalPc ? `
                <div class="info-col">
                  <h3>Library File</h3>
                  <dl class="info-dl">
                    <div class="info-pair"><dt>Container &amp; Size</dt><dd>${escapeHtml(extFormat)} · ${escapeHtml(formatBytes(item.fileSize))}</dd></div>
                    <div class="info-pair"><dt>Location</dt><dd class="mono-path">${escapeHtml(item.filePath)}</dd></div>
                  </dl>
                </div>
              ` : ''}
            </div>
          </footer>
        </div>
      </article>
    `;

    bindTitlePageEvents(container, item);
  }

  function bindTitlePageEvents(container, item) {
    document.getElementById('titleBackBtn')?.addEventListener('click', navigateBackFromTitle);
    document.getElementById('tpPlayBtn')?.addEventListener('click', () => startPlayback(item.id));
    document.getElementById('tpRestartBtn')?.addEventListener('click', () => startPlayback(item.id, { startFromZero: true }));

    document.getElementById('tpTrailerBtn')?.addEventListener('click', () => {
      state.autoOpenTrailer = !state.autoOpenTrailer;
      if (state.autoOpenTrailer) state.inlineMatchOpen = false;
      renderApp();
      document.getElementById('inlineTrailerBox')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    document.getElementById('closeInlineTrailerBtn')?.addEventListener('click', () => {
      state.autoOpenTrailer = false;
      renderApp();
    });

    document.getElementById('tpWatchlistBtn')?.addEventListener('click', async () => {
      const res = await api(`/api/items/${item.id}/toggle`, { method: 'POST', body: { watchlist: !item.watchlist } });
      replaceItemInState(res.item);
      renderApp();
    });

    document.getElementById('tpWatchedBtn')?.addEventListener('click', async () => {
      const res = await api(`/api/items/${item.id}/toggle`, {
        method: 'POST',
        body: { completed: !item.progress?.completed }
      });
      replaceItemInState(res.item);
      renderApp();
    });

    document.getElementById('tpRevealBtn')?.addEventListener('click', () => {
      api(`/api/items/${item.id}/reveal`, { method: 'POST' });
    });

    document.getElementById('tpMatchBtn')?.addEventListener('click', () => {
      state.inlineMatchOpen = !state.inlineMatchOpen;
      if (state.inlineMatchOpen) state.autoOpenTrailer = false;
      renderApp();
      if (state.inlineMatchOpen) {
        document.getElementById('inlineMatchBox')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        executeInlineMatchSearch(item.id);
      }
    });

    document.getElementById('closeInlineMatchBtn')?.addEventListener('click', () => {
      state.inlineMatchOpen = false;
      renderApp();
    });

    document.getElementById('inlineMatchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      executeInlineMatchSearch(item.id);
    });

    if (state.inlineMatchOpen) {
      executeInlineMatchSearch(item.id);
    }

    document.getElementById('toggleCastGridBtn')?.addEventListener('click', () => {
      state.castExpanded = !state.castExpanded;
      renderApp();
    });

    container.querySelectorAll('[data-person-search]').forEach((card) => {
      card.addEventListener('click', () => {
        const name = card.dataset.personSearch;
        const sInput = document.getElementById('searchInput');
        if (sInput) sInput.value = name;
        state.searchQuery = name;
        document.getElementById('clearSearchBtn')?.classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        renderApp();
      });
    });

    bindCardInteractions(container);
    ensureItemCredits(item);
  }

  function renderSeriesPage(container, rawSeriesKey) {
    if (!state.items.length) {
      container.innerHTML = `<div class="skeleton-hero"></div>`;
      return;
    }
    const seriesKey = decodeURIComponent(rawSeriesKey || '');
    const groups = getGroupedSeries();
    const series = groups.find((g) => g.key === seriesKey);
    if (!series) {
      go('shows');
      return;
    }

    state.activeSeriesKey = seriesKey;
    const seasons = [...new Set(series.episodes.map((e) => e.season || 1))].sort((a, b) => a - b);
    const activeSeason = state.activeSeason && seasons.includes(state.activeSeason) ? state.activeSeason : seasons[0];
    state.activeSeason = activeSeason;

    const resumeEp =
      series.episodes.find((e) => e.id === state.highlightEpId) ||
      series.episodes.find((e) => (e.progress?.position || 0) > 15 && !e.progress?.completed) ||
      series.episodes.find((e) => !e.progress?.completed) ||
      series.episodes[0];

    const seasonEpisodes = series.episodes.filter((e) => (e.season || 1) === activeSeason);
    const [g1, g2] = hashGradient(series.seriesTitle);
    const hiBackdrop = upgradeHiResBackdrop(series.backdropUrl);
    const bgStyle = hiBackdrop
      ? `background-image:url('${hiBackdrop.replace(/'/g, "\\'")}')`
      : `background:linear-gradient(135deg, ${g1}, ${g2})`;

    container.innerHTML = `
      <article class="title-page">
        <section class="title-stage">
          <div class="title-stage-bg" style="${bgStyle}"></div>
          <div class="title-stage-scrim"></div>

          <div class="title-back-row">
            <button class="title-back-pill" id="seriesBackBtn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>${escapeHtml(getBackLabel())}</span>
            </button>
          </div>

          <div class="title-hero-lockup">
            <div class="title-poster-card">
              ${series.posterUrl
                ? `<img src="${escapeHtml(series.posterUrl)}" alt="${escapeHtml(series.seriesTitle)}" />`
                : `<div class="fallback-art" style="--grad-1:${g1};--grad-2:${g2}"><strong>${escapeHtml(series.seriesTitle)}</strong></div>`}
            </div>

            <div class="title-hero-copy">
              <div class="title-eyebrow">TV SERIES${series.network ? `  •  ${escapeHtml(series.network.toUpperCase())}` : ''}</div>
              <h1 class="title-headline">${escapeHtml(series.seriesTitle)}</h1>

              <div class="meta-pills">
                ${series.rating ? `<span class="badge badge-gold">&#9733; ${escapeHtml(series.rating)}</span>` : ''}
                ${series.year ? `<span>${escapeHtml(series.year)}</span>` : ''}
                <span>&bull; ${seasons.length} ${seasons.length === 1 ? 'Season' : 'Seasons'} (${series.episodes.length} Episodes)</span>
                ${series.genres?.length ? `<span>&bull; ${escapeHtml(series.genres.join(', '))}</span>` : ''}
              </div>

              <p class="title-synopsis">${escapeHtml(series.overview || 'Select any episode below to begin streaming from your local drive.')}</p>

              <div class="title-actions-row">
                <div class="title-actions-primary">
                  <button class="btn-white" id="spPlayNextBtn">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                    <span>Play S${resumeEp.season} · E${resumeEp.episode}</span>
                  </button>
                </div>

                ${state.isLocalPc ? `
                  <div class="title-actions-utility">
                    <button class="btn-utility ${state.inlineMatchOpen ? 'active' : ''}" id="spMatchBtn">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8" stroke-linecap="round"/></svg>
                      <span>Match Series</span>
                    </button>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        </section>

        <div class="title-content-wrap">
          <div id="spDrawerSlot">
            ${state.inlineMatchOpen ? buildInlineMatcherHtml(resumeEp) : ''}
          </div>

          <section class="title-section">
            <div class="title-section-head">
              <h2>Episodes</h2>
              <div class="season-tabs" style="margin-bottom:0;">
                ${seasons.map((sNum) => `
                  <button class="filter-chip ${sNum === activeSeason ? 'active' : ''}" data-season-tab="${sNum}">Season ${sNum}</button>
                `).join('')}
              </div>
            </div>
            <div class="series-episodes-grid">
              ${seasonEpisodes.map((ep) => buildWideCardHtml(ep, true)).join('')}
            </div>
          </section>

          ${buildCastCrewHtml(resumeEp)}
        </div>
      </article>
    `;

    document.getElementById('seriesBackBtn')?.addEventListener('click', navigateBackFromTitle);
    document.getElementById('spPlayNextBtn')?.addEventListener('click', () => startPlayback(resumeEp.id));

    document.getElementById('spMatchBtn')?.addEventListener('click', () => {
      state.inlineMatchOpen = !state.inlineMatchOpen;
      renderApp();
      if (state.inlineMatchOpen) {
        document.getElementById('inlineMatchBox')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        executeInlineMatchSearch(resumeEp.id);
      }
    });

    document.getElementById('closeInlineMatchBtn')?.addEventListener('click', () => {
      state.inlineMatchOpen = false;
      renderApp();
    });

    document.getElementById('inlineMatchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      executeInlineMatchSearch(resumeEp.id);
    });

    if (state.inlineMatchOpen) {
      executeInlineMatchSearch(resumeEp.id);
    }

    container.querySelectorAll('[data-season-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.activeSeason = parseInt(tab.dataset.seasonTab, 10);
        state.highlightEpId = null;
        renderApp();
      });
    });

    container.querySelectorAll('.series-episodes-grid [data-id]').forEach((card) => {
      card.addEventListener('click', () => startPlayback(card.dataset.id));
    });

    document.getElementById('toggleCastGridBtn')?.addEventListener('click', () => {
      state.castExpanded = !state.castExpanded;
      renderApp();
    });

    container.querySelectorAll('[data-person-search]').forEach((card) => {
      card.addEventListener('click', () => {
        const name = card.dataset.personSearch;
        const sInput = document.getElementById('searchInput');
        if (sInput) sInput.value = name;
        state.searchQuery = name;
        document.getElementById('clearSearchBtn')?.classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        renderApp();
      });
    });

    container.querySelectorAll('[data-scroll-shelf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const track = document.getElementById(`shelf_${btn.dataset.scrollShelf}`);
        if (!track) return;
        const dir = parseInt(btn.dataset.dir, 10) || 1;
        track.scrollBy({ left: dir * Math.round(track.clientWidth * 0.78), behavior: 'smooth' });
      });
    });

    ensureItemCredits(resumeEp);
  }

  // --- Phone, Smart TV & Remote Access Modal ---

  async function loadNetwork() {
    const body = document.getElementById('remoteModalBody');
    if (!body) return;
    body.innerHTML = '<p class="empty-note">Checking Wi-Fi and remote status...</p>';
    try {
      renderRemoteModalContent(await api('/api/network/info'));
    } catch (err) {
      body.innerHTML = `<p class="empty-note">Could not load network info: ${escapeHtml(err.message)}</p>`;
    }
  }

  function renderRemoteModalContent(info) {
    const pill = document.getElementById('autostartStatusPill');
    if (pill) {
      pill.textContent = info.windowsAutoStartEnabled
        ? '✓ Silent Windows Auto-Start Active'
        : 'Windows Auto-Start Not Enabled';
    }

    const body = document.getElementById('remoteModalBody');
    const lanUrl = info.primaryLanUrl || 'Not connected to Wi-Fi/LAN';
    const tun = info.tunnel || {};

    const wifiSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1.1" fill="currentColor" stroke="none"/></svg>`;
    const globeSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.25"/><path d="M2.75 12h18.5"/><path d="M12 2.75a14.5 14.5 0 0 1 0 18.5 14.5 14.5 0 0 1 0-18.5Z"/></svg>`;
    const shieldSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>`;

    body.innerHTML = `
      <h3 class="s-heading">Streaming Endpoints</h3>
      <div class="remote-cards-grid">
        <div class="remote-card">
          <div class="remote-card-head">
            <span class="s-row-icon tint-blue">${wifiSvg}</span>
            <div>
              <h4>Home Wi-Fi</h4>
              <p>Point your phone camera at the QR code or open this URL on your Smart TV while on the same network.</p>
            </div>
          </div>
          ${info.lanQrSvg ? `<div class="qr-box">${info.lanQrSvg}</div>` : ''}
          ${info.primaryLanUrl ? `
            <div class="url-copy-row">
              <code>${escapeHtml(lanUrl)}</code>
              <button class="btn-primary-sm" data-copy-url="${escapeHtml(lanUrl)}">Copy</button>
            </div>
          ` : `<p class="empty-note">No local network detected.</p>`}
        </div>

        <div class="remote-card">
          <div class="remote-card-head">
            <span class="s-row-icon tint-green">${globeSvg}</span>
            <div>
              <h4>Remote Access Anywhere</h4>
              <p>Creates an encrypted Cloudflare HTTPS tunnel so you can stream outside home (always PIN-protected).</p>
            </div>
          </div>

          ${tun.active && tun.publicUrl ? `
            ${tun.qrSvg ? `<div class="qr-box">${tun.qrSvg}</div>` : ''}
            <div class="url-copy-row">
              <code>${escapeHtml(tun.publicUrl)}</code>
              <button class="btn-primary-sm" data-copy-url="${escapeHtml(tun.publicUrl)}">Copy</button>
            </div>
            <button class="btn-danger-sm" id="toggleTunnelBtn" style="align-self:flex-end;">Turn Off Remote Link</button>
          ` : `
            <div class="remote-tunnel-idle">
              <p>${tun.error ? `Error: ${escapeHtml(tun.error)}` : 'Remote internet link is currently offline.'}</p>
              <button class="s-btn primary-tint" id="toggleTunnelBtn">Turn On Remote Link</button>
            </div>
          `}
        </div>
      </div>

      <div class="s-group-wrap">
        <h3 class="s-heading">Access Security</h3>
        <div class="s-group">
          <div class="s-row">
            <div class="s-row-lead">
              <span class="s-row-icon">${shieldSvg}</span>
              <div class="s-row-text">
                <strong>Remote Access PIN</strong>
                <p>Required for anyone opening your Remote Anywhere link. This host PC never asks for a PIN.</p>
              </div>
            </div>
            <div class="s-row-ctl">
              <div class="s-key-control">
                <input
                  type="text"
                  id="remotePinInput"
                  class="pin-small-input"
                  placeholder="4–8 digits"
                  maxlength="12"
                  value="${escapeHtml(info.accessPin || '')}"
                />
                <button class="s-btn primary-tint" id="savePinBtn">Save PIN</button>
              </div>
            </div>
          </div>

          <div class="s-row">
            <div class="s-row-lead">
              <div class="s-row-text">
                <strong>Require PIN on Home Wi-Fi</strong>
                <p>Also ask phones and TVs on your home network to enter the Access PIN.</p>
              </div>
            </div>
            <div class="s-row-ctl">
              <label class="switch"><input type="checkbox" id="lanPinToggle" ${info.requirePinOnLan ? 'checked' : ''}><span class="switch-track"></span></label>
            </div>
          </div>

          <div class="s-row">
            <div class="s-row-lead">
              <div class="s-row-text">
                <strong>Auto-Connect Remote Link at Startup</strong>
                <p>Automatically open a Cloudflare tunnel whenever Home Cineplex starts.</p>
              </div>
            </div>
            <div class="s-row-ctl">
              <label class="switch"><input type="checkbox" id="autoTunnelToggle" ${info.autoStartRemoteTunnel ? 'checked' : ''}><span class="switch-track"></span></label>
            </div>
          </div>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.copyUrl);
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = 'Copy'; }, 1600);
      });
    });

    document.getElementById('toggleTunnelBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const enable = !(tun.active && tun.publicUrl);
      btn.disabled = true;
      btn.textContent = enable ? 'Connecting Cloudflare Tunnel...' : 'Stopping...';
      try {
        await api('/api/network/tunnel', { method: 'POST', body: { enable } });
        const refreshed = await api('/api/network/info');
        renderRemoteModalContent(refreshed);
      } catch (err) {
        alert(`Tunnel error: ${err.message}`);
        btn.disabled = false;
      }
    });

    const saveNetSettings = async () => {
      const pinVal = document.getElementById('remotePinInput').value.trim();
      await api('/api/settings', {
        method: 'POST',
        body: {
          accessPin: pinVal,
          requirePinOnLan: document.getElementById('lanPinToggle').checked,
          autoStartRemoteTunnel: document.getElementById('autoTunnelToggle').checked
        }
      });
    };

    document.getElementById('savePinBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      await saveNetSettings();
      btn.textContent = 'Saved ✓';
      setTimeout(() => { btn.textContent = 'Save PIN'; }, 1500);
    });

    document.getElementById('lanPinToggle')?.addEventListener('change', saveNetSettings);
    document.getElementById('autoTunnelToggle')?.addEventListener('change', saveNetSettings);
  }

  function replaceItemInState(updated) {
    if (!updated) return;
    const idx = state.items.findIndex((i) => i.id === updated.id);
    if (idx !== -1) state.items[idx] = updated;
  }

  // =========================================================================
  // APPLE TV+ FULLSCREEN CINEMA PLAYER ENGINE
  // =========================================================================

  function parseWebVttCues(vttText) {
    const cues = [];
    if (!vttText) return cues;
    const lines = vttText.replace(/\r\n/g, '\n').split('\n');
    const timeRe = /^((?:\d{1,2}:)?\d{2}:\d{2}\.\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}\.\d{3})/;

    const toSec = (t) => {
      const p = t.trim().split(':');
      if (p.length === 3) return parseInt(p[0], 10) * 3600 + parseInt(p[1], 10) * 60 + parseFloat(p[2]);
      return parseInt(p[0], 10) * 60 + parseFloat(p[1]);
    };

    let i = 0;
    while (i < lines.length) {
      const m = lines[i].match(timeRe);
      if (m) {
        const start = toSec(m[1]);
        const end = toSec(m[2]);
        i++;
        const textLines = [];
        while (i < lines.length && lines[i].trim() !== '') {
          textLines.push(lines[i].replace(/<[^>]+>/g, ''));
          i++;
        }
        if (textLines.length) {
          cues.push({ start, end, text: textLines.join('\n') });
        }
      } else {
        i++;
      }
    }
    return cues;
  }

  const browserSupportsHevc = (() => {
    try {
      if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported) {
        if (
          MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L93.B0"') ||
          MediaSource.isTypeSupported('video/mp4; codecs="hvc1.2.4.L153.B0"') ||
          MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L93.B0"')
        ) {
          return true;
        }
      }
      const v = document.createElement('video');
      return Boolean(v.canPlayType && v.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"'));
    } catch {
      return false;
    }
  })();

  function findNextEpisode(item) {
    if (item.type !== 'episode' || !item.seriesTitle) return null;
    const key = item.seriesTitle.trim().toLowerCase();
    const group = getGroupedSeries().find((g) => g.key === key);
    if (!group) return null;
    const idx = group.episodes.findIndex((e) => e.id === item.id);
    return idx !== -1 && idx + 1 < group.episodes.length ? group.episodes[idx + 1] : null;
  }

  async function startPlayback(itemId, opts = {}) {
    const overlay = document.getElementById('playerOverlay');
    const video = document.getElementById('cinemaVideo');
    const spinner = document.getElementById('playerSpinner');

    overlay.classList.remove('hidden');
    spinner.classList.remove('hidden');
    document.getElementById('customSubOverlay').innerHTML = '';
    document.getElementById('nextEpToast').classList.add('hidden');

    try {
      const hevcFlag = browserSupportsHevc ? '1' : '0';
      const info = await api(`/api/items/${itemId}/play-info?hevc=${hevcFlag}`);
      const item = info.item;
      replaceItemInState(item);

      player.active = true;
      player.item = item;
      player.mode = info.playback.mode;
      player.forceTranscode = false;
      player.audioOrder = 0;
      player.duration = Number(item.duration) || 0;
      player.subCues = [];
      player.subDelay = 0;
      player.nextEpisode = findNextEpisode(item);

      // Header labels
      document.getElementById('playerEyebrow').textContent =
        item.type === 'episode' ? `${item.seriesTitle} · Season ${item.season}, Episode ${item.episode}` : (item.year || '');
      document.getElementById('playerTitle').textContent = item.title;
      updateModeBadge();

      // Next episode button visibility
      const nextBtn = document.getElementById('nextEpCtrlBtn');
      if (player.nextEpisode) {
        nextBtn.classList.remove('hidden');
        document.getElementById('nextEpTitle').textContent =
          `S${player.nextEpisode.season} · E${player.nextEpisode.episode} — ${player.nextEpisode.title}`;
      } else {
        nextBtn.classList.add('hidden');
      }

      // Auto-select first English or external subtitle if present, else off
      const subs = item.subtitleTracks || [];
      const extSub = pickDefaultSub(subs);
      if (extSub) {
        await selectSubtitleTrack(extSub.id);
      } else {
        player.activeSubId = 'off';
      }

      renderAudioPopover();
      renderSubtitlePopover();

      const resumePos = !opts.startFromZero && (item.progress?.position || 0) > 10 && !item.progress?.completed
        ? Number(item.progress.position)
        : 0;

      loadVideoStream(resumePos);
      wakePlayerHud();

      if (player.saveTimer) clearInterval(player.saveTimer);
      player.saveTimer = setInterval(saveCurrentProgress, 5000);
    } catch (err) {
      alert(`Playback error: ${err.message}`);
      closePlayer();
    }
  }

  function updateModeBadge() {
    const badge = document.getElementById('playerModeBadge');
    const labels = {
      direct: 'Direct Play',
      remux: 'Lossless Remux',
      transcode: 'Live HD Transcode'
    };
    const qual = player.item?.qualityBadge ? ` · ${player.item.qualityBadge}` : '';
    badge.textContent = `${labels[player.mode] || 'Stream'}${qual}`;
  }

  function loadVideoStream(targetSeconds = 0) {
    const video = document.getElementById('cinemaVideo');
    const spinner = document.getElementById('playerSpinner');
    spinner.classList.remove('hidden');

    if (player.mode === 'direct' && !player.forceTranscode) {
      player.streamOffset = 0;
      const src = `/api/stream/${player.item.id}?audio=${player.audioOrder}`;
      if (!video.src.endsWith(src)) {
        video.src = src;
      }
      const onLoaded = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        if (video.duration && isFinite(video.duration)) {
          player.duration = video.duration;
        }
        if (targetSeconds > 0 && targetSeconds < player.duration - 3) {
          video.currentTime = targetSeconds;
        }
        video.play().catch(() => {});
      };
      video.addEventListener('loadedmetadata', onLoaded);
    } else {
      player.streamOffset = Math.max(0, targetSeconds);
      const ft = player.forceTranscode ? '1' : '0';
      const hevcFlag = browserSupportsHevc && !player.forceTranscode ? '1' : '0';
      video.src = `/api/stream/${player.item.id}?start=${player.streamOffset.toFixed(2)}&audio=${player.audioOrder}&forceTranscode=${ft}&hevc=${hevcFlag}`;
      video.play().catch(() => {});
    }
  }

  function getVirtualTime() {
    const video = document.getElementById('cinemaVideo');
    if (player.mode === 'direct' && !player.forceTranscode) {
      return video.currentTime || 0;
    }
    return player.streamOffset + (video.currentTime || 0);
  }

  function getTotalDuration() {
    const video = document.getElementById('cinemaVideo');
    if (player.mode === 'direct' && !player.forceTranscode && video.duration && isFinite(video.duration)) {
      return video.duration;
    }
    return player.duration || (video.duration && isFinite(video.duration) ? video.duration : 0);
  }

  function seekTo(seconds) {
    const total = getTotalDuration();
    const clamped = total > 0 ? Math.max(0, Math.min(total - 1, seconds)) : Math.max(0, seconds);
    const video = document.getElementById('cinemaVideo');

    if (player.mode === 'direct' && !player.forceTranscode) {
      video.currentTime = clamped;
    } else {
      loadVideoStream(clamped);
    }
    updateTimelineUi();
  }

  async function selectAudioTrack(audioOrder) {
    if (!player.item) return;
    const currentPos = getVirtualTime();
    player.audioOrder = audioOrder;
    const hevcFlag = browserSupportsHevc && !player.forceTranscode ? '1' : '0';
    const info = await api(`/api/items/${player.item.id}/play-info?audio=${audioOrder}&forceTranscode=${player.forceTranscode ? '1' : '0'}&hevc=${hevcFlag}`);
    player.mode = info.playback.mode;
    updateModeBadge();
    renderAudioPopover();
    loadVideoStream(currentPos);
  }

  async function selectSubtitleTrack(trackId) {
    player.activeSubId = trackId;
    player.subCues = [];
    document.getElementById('customSubOverlay').innerHTML = '';
    renderSubtitlePopover();

    if (trackId === 'off' || !player.item) return;
    try {
      const res = await fetch(`/api/subtitles/${player.item.id}/${encodeURIComponent(trackId)}?offset=0&delay=0`);
      if (res.ok) {
        const vtt = await res.text();
        player.subCues = parseWebVttCues(vtt);
      }
    } catch (err) {
      console.warn('Subtitle load error:', err);
    }
  }

  function renderAudioPopover() {
    const pop = document.getElementById('audioPopover');
    const tracks = player.item?.audioTracks || [];
    let html = `<div class="popover-title">Audio Track</div>`;
    if (tracks.length === 0) {
      html += `<div style="padding:8px 10px;font-size:0.82rem;color:var(--text-muted);">Default Stereo Track</div>`;
    } else {
      html += tracks.map((t) => `
        <button class="popover-option ${t.audioOrder === player.audioOrder ? 'selected' : ''}" data-audio-opt="${t.audioOrder}">
          <span>${escapeHtml(t.label)}</span>
          <span>${t.audioOrder === player.audioOrder ? '&#10003;' : ''}</span>
        </button>
      `).join('');
    }
    html += `
      <div class="sub-sync-controls">
        <span>Compatibility Mode</span>
        <div class="sync-btns">
          <button id="forceTranscodeBtn">${player.forceTranscode ? 'Transcoding ON' : 'Auto'}</button>
        </div>
      </div>
    `;
    pop.innerHTML = html;

    pop.querySelectorAll('[data-audio-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectAudioTrack(parseInt(btn.dataset.audioOpt, 10));
        pop.classList.add('hidden');
      });
    });

    document.getElementById('forceTranscodeBtn')?.addEventListener('click', () => {
      player.forceTranscode = !player.forceTranscode;
      player.mode = player.forceTranscode ? 'transcode' : 'remux';
      updateModeBadge();
      renderAudioPopover();
      loadVideoStream(getVirtualTime());
    });
  }

  function renderSubtitlePopover() {
    const pop = document.getElementById('subPopover');
    const tracks = player.item?.subtitleTracks || [];

    let html = `<div class="popover-title">Subtitles</div>`;
    html += `
      <button class="popover-option ${player.activeSubId === 'off' ? 'selected' : ''}" data-sub-opt="off">
        <span>Off</span>
        <span>${player.activeSubId === 'off' ? '&#10003;' : ''}</span>
      </button>
    `;

    for (const t of tracks) {
      html += `
        <button class="popover-option ${player.activeSubId === t.id ? 'selected' : ''}" data-sub-opt="${escapeHtml(t.id)}">
          <span>${escapeHtml(t.label)}</span>
          <span>${player.activeSubId === t.id ? '&#10003;' : ''}</span>
        </button>
      `;
    }

    html += `
      <div class="sub-sync-controls">
        <span>Timing (${player.subDelay >= 0 ? '+' : ''}${player.subDelay.toFixed(1)}s)</span>
        <div class="sync-btns">
          <button data-sub-delay="-0.5">-0.5s</button>
          <button data-sub-delay="0">Reset</button>
          <button data-sub-delay="0.5">+0.5s</button>
        </div>
      </div>
      <div class="sub-sync-controls">
        <span>Size</span>
        <div class="sync-btns">
          <button data-sub-size="1.15rem">S</button>
          <button data-sub-size="1.45rem">M</button>
          <button data-sub-size="1.85rem">L</button>
        </div>
      </div>
    `;

    pop.innerHTML = html;

    pop.querySelectorAll('[data-sub-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectSubtitleTrack(btn.dataset.subOpt);
      });
    });

    pop.querySelectorAll('[data-sub-delay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = parseFloat(btn.dataset.subDelay);
        player.subDelay = val === 0 ? 0 : player.subDelay + val;
        renderSubtitlePopover();
      });
    });

    pop.querySelectorAll('[data-sub-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        player.subSize = btn.dataset.subSize;
        document.documentElement.style.setProperty('--sub-font-size', player.subSize);
      });
    });
  }

  function updateSubtitleOverlay(nowSec) {
    const box = document.getElementById('customSubOverlay');
    if (player.activeSubId === 'off' || !player.subCues.length) {
      if (box.innerHTML) box.innerHTML = '';
      return;
    }
    const adjusted = nowSec - player.subDelay;
    const active = player.subCues.filter((c) => adjusted >= c.start && adjusted <= c.end);
    if (!active.length) {
      if (box.innerHTML) box.innerHTML = '';
      return;
    }
    const text = active.map((c) => escapeHtml(c.text).replace(/\n/g, '<br>')).join('<br>');
    const nextHtml = `<span class="custom-sub-line">${text}</span>`;
    if (box.innerHTML !== nextHtml) {
      box.innerHTML = nextHtml;
    }
  }

  function updateTimelineUi() {
    if (!player.active) return;
    const cur = getVirtualTime();
    const dur = getTotalDuration();
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

    document.getElementById('scrubProgress').style.width = `${pct}%`;
    document.getElementById('timeCurrent').textContent = formatClock(cur);
    document.getElementById('timeRemaining').textContent = dur > 0 ? `-${formatClock(Math.max(0, dur - cur))}` : '0:00';

    updateSubtitleOverlay(cur);

    // Show Up Next episode toast during last 35 seconds of an episode
    const toast = document.getElementById('nextEpToast');
    if (player.nextEpisode && dur > 60 && dur - cur <= 35 && dur - cur > 1) {
      toast.classList.remove('hidden');
    } else {
      toast.classList.add('hidden');
    }
  }

  async function saveCurrentProgress() {
    if (!player.active || !player.item) return;
    const pos = getVirtualTime();
    const dur = getTotalDuration();
    if (pos < 3) return;
    try {
      const res = await api(`/api/items/${player.item.id}/progress`, {
        method: 'POST',
        body: { position: pos, duration: dur }
      });
      replaceItemInState(res.item);
    } catch {
      // ignore transient network error
    }
  }

  async function closePlayer() {
    const video = document.getElementById('cinemaVideo');
    await saveCurrentProgress();

    if (player.saveTimer) {
      clearInterval(player.saveTimer);
      player.saveTimer = null;
    }

    player.active = false;
    video.pause();
    video.removeAttribute('src');
    video.load();

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    document.getElementById('audioPopover').classList.add('hidden');
    document.getElementById('subPopover').classList.add('hidden');
    document.getElementById('playerOverlay').classList.add('hidden');
    renderApp();
  }

  function wakePlayerHud() {
    const overlay = document.getElementById('playerOverlay');
    overlay.classList.remove('idle');
    if (player.idleTimer) clearTimeout(player.idleTimer);
    player.idleTimer = setTimeout(() => {
      const video = document.getElementById('cinemaVideo');
      const popOpen =
        !document.getElementById('audioPopover').classList.contains('hidden') ||
        !document.getElementById('subPopover').classList.contains('hidden');
      if (player.active && !video.paused && !popOpen) {
        overlay.classList.add('idle');
      }
    }, 3200);
  }

  // --- Bind Global UI & Player Controls ---

  function initEvents() {
    // Scroll header glass effect
    window.addEventListener('scroll', () => {
      document.getElementById('topHeader').classList.toggle('scrolled', window.scrollY > 24);
    });

    // Navigation Tabs
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    document.getElementById('brandHome').addEventListener('click', () => switchView('home'));

    // Search
    const searchInput = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    searchInput.addEventListener('input', () => {
      state.searchQuery = searchInput.value;
      clearBtn.classList.toggle('hidden', !state.searchQuery);
      renderApp();
    });
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      state.searchQuery = '';
      clearBtn.classList.add('hidden');
      renderApp();
    });

    // Settings is a full page now
    document.getElementById('settingsBtn')?.addEventListener('click', () => go('settings'));
    document.getElementById('surpriseBtn')?.addEventListener('click', surpriseMe);

    // Match & Trailer Modal Close
        document.getElementById('pinVerifyForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = document.getElementById('pinUnlockInput').value.trim();
      const errEl = document.getElementById('pinErrorMsg');
      errEl.classList.add('hidden');
      try {
        await api('/api/auth/verify', { method: 'POST', body: { pin } });
        document.getElementById('pinLockOverlay').classList.add('hidden');
        await loadLibrary();
      } catch {
        errEl.classList.remove('hidden');
      }
    });

    // Video Player Events
    const video = document.getElementById('cinemaVideo');
    const overlay = document.getElementById('playerOverlay');
    const playPauseIcon = document.getElementById('playPauseIcon');
    const spinner = document.getElementById('playerSpinner');

    overlay.addEventListener('mousemove', wakePlayerHud);
    overlay.addEventListener('click', (e) => {
      if (e.target === video || e.target === overlay) {
        togglePlayPause();
        wakePlayerHud();
      }
    });
    video.addEventListener('dblclick', toggleFullscreen);

    video.addEventListener('playing', () => {
      spinner.classList.add('hidden');
      playPauseIcon.innerHTML = `<path d="M6 4h4v16H6zm8 0h4v16h-4z" />`;
    });

    video.addEventListener('pause', () => {
      playPauseIcon.innerHTML = `<path d="M8 5v14l11-7z" />`;
      saveCurrentProgress();
      wakePlayerHud();
    });

    video.addEventListener('waiting', () => spinner.classList.remove('hidden'));
    video.addEventListener('canplay', () => spinner.classList.add('hidden'));
    video.addEventListener('timeupdate', updateTimelineUi);

    // Automatic fallback to live transcode if browser hits a codec decode error
    video.addEventListener('error', () => {
      if (player.active && !player.forceTranscode) {
        console.warn('Direct/Remux playback failed in browser; seamlessly switching to Live HD Transcode...');
        const pos = getVirtualTime();
        player.forceTranscode = true;
        player.mode = 'transcode';
        updateModeBadge();
        loadVideoStream(pos);
      }
    });

    video.addEventListener('ended', async () => {
      await saveCurrentProgress();
      if (player.nextEpisode && getPrefs().autoplayNext) {
        startPlayback(player.nextEpisode.id, { startFromZero: true });
      }
    });

    document.getElementById('playerBackBtn').addEventListener('click', closePlayer);
    document.getElementById('playPauseBtn').addEventListener('click', togglePlayPause);
    document.getElementById('skipBackBtn').addEventListener('click', () => seekTo(getVirtualTime() - getPrefs().skipSeconds));
    document.getElementById('skipFwdBtn').addEventListener('click', () => seekTo(getVirtualTime() + getPrefs().skipSeconds));
    document.getElementById('fullscreenBtn').addEventListener('click', toggleFullscreen);

    document.getElementById('nextEpCtrlBtn').addEventListener('click', () => {
      if (player.nextEpisode) startPlayback(player.nextEpisode.id, { startFromZero: true });
    });
    document.getElementById('playNextEpNowBtn').addEventListener('click', () => {
      if (player.nextEpisode) startPlayback(player.nextEpisode.id, { startFromZero: true });
    });

    // Volume
    const volSlider = document.getElementById('volumeSlider');
    volSlider.addEventListener('input', () => {
      video.volume = parseFloat(volSlider.value);
      video.muted = video.volume === 0;
    });
    document.getElementById('muteBtn').addEventListener('click', () => {
      video.muted = !video.muted;
      volSlider.value = video.muted ? 0 : video.volume || 1;
    });

    // Scrub Bar Click & Hover Preview
    const scrubBar = document.getElementById('scrubBar');
    const hoverTip = document.getElementById('scrubHoverTip');

    scrubBar.addEventListener('mousemove', (e) => {
      const rect = scrubBar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const target = ratio * getTotalDuration();
      hoverTip.style.left = `${ratio * 100}%`;
      hoverTip.textContent = formatClock(target);
      hoverTip.classList.remove('hidden');
    });

    scrubBar.addEventListener('mouseleave', () => hoverTip.classList.add('hidden'));

    scrubBar.addEventListener('click', (e) => {
      const rect = scrubBar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      seekTo(ratio * getTotalDuration());
    });

    // Popovers (Audio & Subtitles)
    document.getElementById('audioMenuBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('subPopover').classList.add('hidden');
      document.getElementById('audioPopover').classList.toggle('hidden');
    });

    document.getElementById('subMenuBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('audioPopover').classList.add('hidden');
      document.getElementById('subPopover').classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.popover-anchor')) {
        document.getElementById('audioPopover')?.classList.add('hidden');
        document.getElementById('subPopover')?.classList.add('hidden');
      }
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('searchInput').focus();
        return;
      }

      if (e.key === 'Escape') {
        if (player.active) return closePlayer();
        if (state.autoOpenTrailer || state.inlineMatchOpen) {
          state.autoOpenTrailer = false;
          state.inlineMatchOpen = false;
          renderApp();
          return;
        }
        if (['title', 'series'].includes(state.currentView) && !inInput) {
          navigateBackFromTitle();
        }
        return;
      }

      if (!player.active || inInput) return;

      if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
        wakePlayerHud();
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekTo(getVirtualTime() - getPrefs().skipSeconds);
        wakePlayerHud();
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekTo(getVirtualTime() + getPrefs().skipSeconds);
        wakePlayerHud();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        video.volume = Math.min(1, video.volume + 0.08);
        volSlider.value = video.volume;
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        video.volume = Math.max(0, video.volume - 0.08);
        volSlider.value = video.volume;
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        video.muted = !video.muted;
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        const subs = player.item?.subtitleTracks || [];
        if (!subs.length) return;
        if (player.activeSubId === 'off') {
          selectSubtitleTrack(subs[0].id);
        } else {
          selectSubtitleTrack('off');
        }
      }
    });
  }

  function togglePlayPause() {
    const video = document.getElementById('cinemaVideo');
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  function toggleFullscreen() {
    const overlay = document.getElementById('playerOverlay');
    const video = document.getElementById('cinemaVideo');
    if (!document.fullscreenElement) {
      if (overlay.requestFullscreen) {
        overlay.requestFullscreen().catch(() => {});
      } else if (video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  // --- Hash router: back/forward buttons and deep links work ---
  const VIEWS = ['home', 'movies', 'shows', 'watchlist', 'settings', 'seeall', 'title', 'series'];
  const BROWSE_VIEWS = new Set(['home', 'movies', 'shows', 'watchlist', 'seeall']);

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const slash = raw.indexOf('/');
    const view = slash < 0 ? raw : raw.slice(0, slash);
    const sub = slash < 0 ? '' : raw.slice(slash + 1);
    return { view: VIEWS.includes(view) ? view : 'home', sub: sub || '' };
  }

  function applyRoute() {
    const prevView = state.currentView;
    const r = parseHash();

    state.currentView = r.view;
    state.sub = r.sub;
    state.inlineMatchOpen = false;
    state.castExpanded = false;
    state.searchQuery = '';
    const sInput = document.getElementById('searchInput');
    if (sInput) sInput.value = '';
    document.getElementById('clearSearchBtn')?.classList.add('hidden');

    if (BROWSE_VIEWS.has(r.view)) {
      state.autoOpenTrailer = false;
      state.lastBrowseView = r.view;
      state.lastBrowseHash = location.hash || '#/home';
    }

    renderApp();

    if (BROWSE_VIEWS.has(r.view) && ['title', 'series'].includes(prevView)) {
      const savedY = state.scrollMemory[state.lastBrowseHash] || 0;
      window.scrollTo({ top: savedY, behavior: 'instant' });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function go(path) {
    if (BROWSE_VIEWS.has(state.currentView)) {
      const curHash = location.hash || '#/home';
      state.lastBrowseView = state.currentView;
      state.lastBrowseHash = curHash;
      state.scrollMemory[curHash] = window.scrollY;
    }
    if (location.hash === '#/' + path) applyRoute();
    else location.hash = '#/' + path;
  }
  function switchView(view) { go(view); }
  window.addEventListener('hashchange', applyRoute);

  window.Lumina = {
    state, player, api, escapeHtml, formatBytes, formatRuntime, renderApp, go,
    loadLibrary, triggerScan, updateScanToast, ensureScanPolling, renderFoldersView,
    loadNetwork, getPrefs, setPref, applyPrefs, surpriseMe, getGroupedSeries,
    seekTo, getVirtualTime, getTotalDuration
  };

  // Boot
  applyPrefs();
  { const r = parseHash(); state.currentView = r.view; state.sub = r.sub; }
  initEvents();
  bootAuthAndLibrary();
})();
