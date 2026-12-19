(() => {
  const L = () => window.Lumina;
  const esc = (s) => L().escapeHtml(s);

  /* ---------- Crafted Multi-Detail SF-Style Vector Icons ---------- */
  const ICONS = {
    library: `
      <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.17a2 2 0 0 1 1.42.59l1.32 1.32a1 1 0 0 0 .7.29H18.5A2.5 2.5 0 0 1 21 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11Z"/>
      <path d="M10.5 11.2 14.8 13.5l-4.3 2.3v-4.6Z" fill="currentColor" stroke="none"/>`,
    devices: `
      <rect x="2.5" y="4.5" width="14" height="10" rx="2"/>
      <path d="M6.5 18h6"/>
      <rect x="16" y="8.5" width="5.5" height="11" rx="1.6" fill="rgba(0,0,0,0.28)"/>
      <path d="M18.75 17h.01" stroke-width="2.2"/>`,
    playback: `
      <rect x="2.5" y="4.5" width="19" height="15" rx="3.2"/>
      <path d="M10 9.1 15.6 12 10 14.9V9.1Z" fill="currentColor" stroke="none"/>`,
    appearance: `
      <path d="M12 2.75a9.25 9.25 0 1 0 9.25 9.25c0-1.35-1.1-2.25-2.4-2.25h-1.6a1.75 1.75 0 0 1-1.75-1.75V6.4c0-2-1.5-3.65-3.5-3.65Z"/>
      <circle cx="7.5" cy="10.5" r="1.25" fill="currentColor" stroke="none"/>
      <circle cx="10.5" cy="7.2" r="1.25" fill="currentColor" stroke="none"/>
      <circle cx="8" cy="14.8" r="1.25" fill="currentColor" stroke="none"/>`,
    metadata: `
      <path d="m12 3 1.9 4.3 4.6.45-3.5 3.1 1.05 4.55L12 13.05 7.95 15.4 9 10.85l-3.5-3.1 4.6-.45L12 3Z"/>
      <path d="M5 19.5h14"/>`,
    data: `
      <rect x="3.5" y="4" width="17" height="6.5" rx="2"/>
      <rect x="3.5" y="13.5" width="17" height="6.5" rx="2"/>
      <circle cx="7.2" cy="7.25" r="1" fill="currentColor" stroke="none"/>
      <circle cx="7.2" cy="16.75" r="1" fill="currentColor" stroke="none"/>
      <path d="M11.5 7.25h5.5M11.5 16.75h5.5"/>`,
    about: `
      <circle cx="12" cy="12" r="9.25"/>
      <path d="M12 10.8v5.4"/>
      <circle cx="12" cy="7.6" r="1.05" fill="currentColor" stroke="none"/>`,

    // Row-level micro icons
    radar: `<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v5.5h-5.5"/>`,
    rocket: `<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2Z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>`,
    nextEp: `<path d="m5 5 10 7-10 7V5Z" fill="currentColor" stroke="none"/><path d="M19 5v14"/>`,
    captions: `<rect x="2.5" y="5" width="19" height="14" rx="2.8"/><path d="M9.8 10.2a2.2 2.2 0 1 0 0 3.6M16.4 10.2a2.2 2.2 0 1 0 0 3.6"/>`,
    skipClock: `<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7.5V12l3 1.8"/>`,
    gauge: `<path d="M12 14 15.5 9.5"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>`,
    grid: `<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>`,
    resize: `<rect x="3.5" y="4.5" width="11" height="15" rx="2.2"/><path d="M18 8h2.5v11.5H13"/>`,
    swatch: `<circle cx="13.5" cy="6.5" r="3.5"/><circle cx="7.5" cy="14.5" r="3.5"/><circle cx="16.5" cy="15.5" r="3.5"/>`,
    sparkles: `<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z"/><path d="m19 15 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1Z"/>`,
    wand: `<path d="m15 4-1 1 5 5 1-1a2.83 2.83 0 1 0-4-4Z"/><path d="m13 6-9.5 9.5a2.12 2.12 0 1 0 3 3L16 9"/><path d="m6 5 .5 1.5L8 7l-1.5.5L6 9l-.5-1.5L4 7l1.5-.5L6 5Z"/>`,
    key: `<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M14.5 8.5l2.5 2.5"/>`,
    refresh: `<path d="M21 12a9 9 0 0 0-15.5-6.36L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.5 6.36L21 16"/><path d="M21 21v-5h-5"/>`,
    download: `<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/>`,
    upload: `<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M4 19h16"/>`,
    trash: `<path d="M3 6h18"/><path d="M8 6V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 4v2"/><path d="M18.5 6l-.9 13.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8L5.5 6"/><path d="M10 11v5M14 11v5"/>`,
    eye: `<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`
  };

  const svg = (name) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;

  const SECTIONS = [
    ['library', 'Library', 'Drives & media folders', true, 'ico-blue'],
    ['devices', 'Devices & Remote', 'Phone, TV & internet link', true, 'ico-green'],
    ['playback', 'Playback', 'Subtitles, skip & speed', false, 'ico-orange'],
    ['appearance', 'Appearance', 'Layout, size & theme', false, 'ico-purple'],
    ['metadata', 'Metadata', 'TMDB, posters & cast', true, 'ico-pink'],
    ['data', 'Backup & Storage', 'Export, cache & system', true, 'ico-cyan'],
    ['about', 'Setup & About', 'New PC guide & shortcuts', false, 'ico-slate']
  ];

  /* ---------- UI Builders ---------- */
  const toggle = (id, on) =>
    `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span class="switch-track"></span></label>`;

  const segmented = (id, options, current) =>
    `<div class="segmented" id="${id}" role="radiogroup">${options
      .map(([v, label]) => `<button type="button" role="radio" aria-checked="${String(v) === String(current)}" class="${String(v) === String(current) ? 'on' : ''}" data-val="${esc(v)}">${esc(label)}</button>`)
      .join('')}</div>`;

  const row = (iconName, title, desc, control) => `
    <div class="s-row">
      <div class="s-row-lead">
        ${iconName ? `<span class="s-row-icon">${svg(iconName)}</span>` : ''}
        <div class="s-row-text">
          <strong>${title}</strong>
          ${desc ? `<p>${desc}</p>` : ''}
        </div>
      </div>
      <div class="s-row-ctl">${control}</div>
    </div>`;

  const group = (heading, rows, footer) =>
    `<div class="s-group-wrap">${heading ? `<h3 class="s-heading">${heading}</h3>` : ''}<div class="s-group">${rows}</div>${footer ? `<p class="s-footer">${footer}</p>` : ''}</div>`;

  const paneHero = (secKey, badgeClass, title, lead, pillHtml = '') => `
    <header class="s-pane-hero">
      <div class="s-pane-hero-icon ${badgeClass}">${svg(secKey)}</div>
      <div class="s-pane-hero-copy">
        <div class="s-pane-hero-top">
          <h2>${title}</h2>
          ${pillHtml}
        </div>
        <p class="lead">${lead}</p>
      </div>
    </header>`;

  function bindSegmented(id, onPick) {
    const el = document.getElementById(id);
    el?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-val]');
      if (!b) return;
      el.querySelectorAll('button').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-checked', String(x === b));
      });
      onPick(b.dataset.val);
    });
  }

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }

  function fmtUptime(s) {
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'ux-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
  }

  /* ---------- Settings Shell (macOS Split-View on Desktop, iOS Master-Detail on Mobile) ---------- */
  const mqMobile = matchMedia('(max-width: 900px)');
  mqMobile.addEventListener?.('change', () => {
    if (window.Lumina?.state.currentView === 'settings') window.Lumina.renderApp();
  });

  function getMobileRowValue(key, state) {
    if (key === 'library') return `${state.items.length}`;
    if (key === 'metadata') return state.settings?.tmdbApiKey ? 'TMDB' : 'Standard';
    if (key === 'appearance') return L().getPrefs().layout === 'grid' ? 'Grid' : 'Shelves';
    return '';
  }

  function renderIosSettingsHome(main, visible, state, go) {
    const byKey = Object.fromEntries(visible.map((s) => [s[0], s]));
    const groups = [
      ['Library & Streaming', ['library', 'devices', 'metadata']],
      ['This Device', ['playback', 'appearance']],
      ['System', ['data', 'about']]
    ];

    const renderGroup = ([heading, keys]) => {
      const items = keys.map((k) => byKey[k]).filter(Boolean);
      if (!items.length) return '';
      return `
        <div class="ios-group-wrap">
          <h3 class="s-heading">${heading}</h3>
          <div class="ios-list">
            ${items.map(([k, name, sub, , colorCls]) => {
              const val = getMobileRowValue(k, state);
              return `
                <button type="button" class="ios-cell" data-sec="${k}">
                  <span class="s-ico ${colorCls}">${svg(k)}</span>
                  <span class="ios-cell-body">
                    <b>${name}</b>
                    <small>${sub}</small>
                  </span>
                  ${val ? `<span class="ios-cell-val">${esc(val)}</span>` : ''}
                  <svg class="ios-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                </button>`;
            }).join('')}
          </div>
        </div>`;
    };

    main.innerHTML = `
      <section class="ios-settings-home">
        <header class="ios-large-header">
          <span class="settings-eyebrow">HOME CINEPLEX</span>
          <h1>Settings</h1>
        </header>
        ${groups.map(renderGroup).join('')}
      </section>`;

    main.querySelectorAll('[data-sec]').forEach((b) =>
      b.addEventListener('click', () => go('settings/' + b.dataset.sec)));
  }

  function renderSettings(main) {
    const { state, go } = L();
    const visible = SECTIONS.filter(([, , , localOnly]) => state.isLocalPc || !localOnly);
    const isMobile = mqMobile.matches;

    // On mobile, #/settings shows the clean iOS grouped menu; tapping an item drills into #/settings/<key>
    if (isMobile && (!state.sub || !visible.some((s) => s[0] === state.sub))) {
      return renderIosSettingsHome(main, visible, state, go);
    }

    let key = state.sub;
    if (!visible.some((s) => s[0] === key)) key = visible[0][0];

    if (isMobile) {
      main.innerHTML = `
        <section class="settings-page is-mobile-detail">
          <div class="ios-detail-topbar">
            <button type="button" class="ios-back-btn" id="iosSettingsBackBtn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
              <span>Settings</span>
            </button>
          </div>
          <div class="settings-pane" id="settingsPane"></div>
        </section>`;
      document.getElementById('iosSettingsBackBtn')?.addEventListener('click', () => go('settings'));
      const pane = document.getElementById('settingsPane');
      SECTION_RENDERERS[key](pane);
      return;
    }

    main.innerHTML = `
      <section class="settings-page">
        <aside class="settings-nav" aria-label="Settings sections">
          <div class="settings-sidebar-card">
            <div class="settings-brand-head">
              <span class="settings-eyebrow">HOME CINEPLEX</span>
              <h1 class="settings-title">Settings</h1>
            </div>
            <nav>
              ${visible.map(([k, name, sub, , colorCls]) => `
                <button class="s-nav-item ${k === key ? 'active' : ''}" data-sec="${k}">
                  <span class="s-ico ${colorCls}">${svg(k)}</span>
                  <span class="s-nav-text"><b>${name}</b><small>${sub}</small></span>
                  <svg class="s-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                </button>`).join('')}
            </nav>
          </div>
        </aside>
        <div class="settings-pane" id="settingsPane"></div>
      </section>`;

    main.querySelectorAll('[data-sec]').forEach((b) =>
      b.addEventListener('click', () => go('settings/' + b.dataset.sec)));

    const pane = document.getElementById('settingsPane');
    SECTION_RENDERERS[key](pane);
  }

  const SECTION_RENDERERS = {
    /* ---------------- Library ---------------- */
    library(pane) {
      const { state } = L();
      const sc = state.scanStatus || {};
      const pill = `<span class="s-status-pill">${state.items.length} ${state.items.length === 1 ? 'Title' : 'Titles'} Indexed</span>`;
      pane.innerHTML = `
        ${paneHero(
          'library',
          'ico-blue',
          'Library',
          'Connect hard drives and media folders on this PC. New movies and episodes are detected automatically whenever Home Cineplex starts.',
          pill
        )}
        ${group('Library Scanner', row(
          'radar',
          sc.scanning ? 'Scanning your media folders…' : 'Library index is up to date',
          sc.scanning
            ? `${sc.processed || 0} of ${sc.total || '?'} files analyzed`
            : `Watching ${state.folders.length} connected folder${state.folders.length === 1 ? '' : 's'} across your drives.`,
          `<button class="s-btn primary-tint" id="rescanNowBtn" ${sc.scanning ? 'disabled' : ''}>${svg('refresh')}<span>Rescan Now</span></button>`
        ))}
        <div id="libraryManager"></div>`;
      document.getElementById('rescanNowBtn')?.addEventListener('click', async () => {
        await L().triggerScan();
        toast('Library scan started');
        L().renderApp();
      });
      L().renderFoldersView(document.getElementById('libraryManager'), false);
    },

    /* ---------------- Devices & Remote ---------------- */
    async devices(pane) {
      pane.innerHTML = `
        ${paneHero(
          'devices',
          'ico-green',
          'Devices &amp; Remote',
          'Stream effortlessly to phones, tablets, and Smart TVs over Home Wi-Fi, or generate an encrypted link to watch away from home.'
        )}
        <div id="autostartRow"></div>
        <div id="remoteModalBody"><p class="empty-note">Checking network adapters…</p></div>`;
      L().loadNetwork();
      try {
        const info = await L().api('/api/system/info');
        document.getElementById('autostartRow').innerHTML = group('Background Service', row(
          'rocket',
          'Start Silently with Windows',
          'Runs invisibly at sign-in so Home Cineplex is always ready at <code>localhost:3400</code> without opening a terminal.',
          toggle('autostartToggle', info.autostart)
        ));
        document.getElementById('autostartToggle')?.addEventListener('change', async (e) => {
          try {
            await L().api('/api/system/autostart', { method: 'POST', body: { enable: e.target.checked } });
            toast(e.target.checked ? 'Enabled silent Windows startup' : 'Auto-start turned off');
          } catch (err) {
            toast(err.message);
            e.target.checked = !e.target.checked;
          }
        });
      } catch { /* ignore */ }
    },

    /* ---------------- Playback ---------------- */
    playback(pane) {
      const p = L().getPrefs();
      pane.innerHTML = `
        ${paneHero(
          'playback',
          'ico-orange',
          'Playback',
          'Customize how videos, captions, and controls behave. Saved per device so your PC, phone, and TV each keep their own feel.'
        )}
        ${group('Watching Experience', [
          row('nextEp', 'Autoplay Next Episode', 'Automatically start the next episode when a series episode finishes.', toggle('pfAutoplay', p.autoplayNext)),
          row('captions', 'Default Subtitles', 'Choose whether subtitles turn on automatically when available.', segmented('pfSubs', [['off', 'Off'], ['auto', 'External'], ['on', 'English']], p.subtitleMode)),
          row('skipClock', 'Skip Duration', 'Time jumped by the skip buttons, arrow keys, and double-tap gestures.', segmented('pfSkip', [[5, '5s'], [10, '10s'], [15, '15s'], [30, '30s']], p.skipSeconds))
        ].join(''), 'External turns on .srt/.vtt files placed alongside the video. English automatically selects an embedded or external English track.')}
        ${group('Speed', row('gauge', 'Default Playback Speed', 'Adjust live anytime in the player with the speed button or [ and ] keys.', segmented('pfSpeed', [[0.75, '0.75×'], [1, '1×'], [1.25, '1.25×'], [1.5, '1.5×']], p.speed)))}`;

      document.getElementById('pfAutoplay').addEventListener('change', (e) => {
        L().setPref('autoplayNext', e.target.checked);
        toast(e.target.checked ? 'Autoplay next enabled' : 'Autoplay next disabled');
      });
      bindSegmented('pfSubs', (v) => L().setPref('subtitleMode', v));
      bindSegmented('pfSkip', (v) => L().setPref('skipSeconds', Number(v)));
      bindSegmented('pfSpeed', (v) => L().setPref('speed', Number(v)));
    },

    /* ---------------- Appearance ---------------- */
    appearance(pane) {
      const p = L().getPrefs();
      const accents = [
        ['#0a84ff', 'Cinema Blue'],
        ['#bf5af2', ' Violet'],
        ['#ff375f', 'Crimson'],
        ['#ff9f0a', 'Amber'],
        ['#30d158', 'Emerald'],
        ['#64d2ff', 'Ice Cyan']
      ];
      pane.innerHTML = `
        ${paneHero(
          'appearance',
          'ico-purple',
          'Appearance',
          'Tailor the layout density, poster scale, and atmospheric lighting of Home Cineplex on this screen.'
        )}
        ${group('Layout & Density', [
          row('grid', 'Home Screen Layout', 'Shelves glide horizontally like Apple TV. Grid wraps every category so all titles appear without horizontal scrolling.', segmented('apLayout', [['shelves', 'Shelves'], ['grid', 'Wrapped Grid']], p.layout)),
          row('resize', 'Poster Scale', 'Adjust card density across shelves and movie grids.', segmented('apSize', [['s', 'Compact'], ['m', 'Balanced'], ['l', 'Cinema']], p.cardSize))
        ].join(''))}
        ${group('Theme & Lighting', [
          row('swatch', 'Accent Color', 'Highlights active controls, links, and focus rings.', `<div class="swatches" id="apAccent">${accents.map(([c, n]) => `<button type="button" class="swatch ${c === p.accent ? 'on' : ''}" style="--c:${c}" data-val="${c}" aria-label="${n}" title="${n}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></button>`).join('')}</div>`),
          row('sparkles', 'Ambient Theater Glow', 'Projects soft atmospheric color from the featured film onto the background canvas.', toggle('apAmbient', p.ambient))
        ].join(''))}`;

      bindSegmented('apLayout', (v) => L().setPref('layout', v));
      bindSegmented('apSize', (v) => L().setPref('cardSize', v));
      document.getElementById('apAmbient').addEventListener('change', (e) => L().setPref('ambient', e.target.checked));
      document.getElementById('apAccent').addEventListener('click', (e) => {
        const b = e.target.closest('.swatch');
        if (!b) return;
        document.querySelectorAll('#apAccent .swatch').forEach((x) => x.classList.toggle('on', x === b));
        L().setPref('accent', b.dataset.val);
      });
    },

    /* ---------------- Metadata ---------------- */
    metadata(pane) {
      const { state, api } = L();
      const s = state.settings || {};
      const hasTmdb = Boolean(s.tmdbApiKey && s.tmdbApiKey.trim());
      const pill = hasTmdb
        ? `<span class="s-status-pill ok">TMDB Connected</span>`
        : `<span class="s-status-pill">Standard Providers</span>`;

      pane.innerHTML = `
        ${paneHero(
          'metadata',
          'ico-pink',
          'Metadata &amp; Artwork',
          'Automatically enrich your video files with official posters, 4K studio backdrops, cast portraits, trailers, and plot summaries.',
          pill
        )}
        ${group('Providers', [
          row('wand', 'Automatic Artwork &amp; Synopses', 'Matches newly discovered movies and TV episodes online as soon as they appear on disk.', toggle('mdAuto', s.autoFetchMetadata !== false)),
          row('key', 'TMDB API Key <small>(Recommended)</small>', 'Unlocks widescreen 4K backdrops, actor portraits, character names, trailers, and age ratings.',
            `<div class="s-key-control">
               <input type="password" class="s-input" id="mdKey" placeholder="Paste TMDB API Key or Read Token…" value="${esc(s.tmdbApiKey || '')}" autocomplete="off">
               <button type="button" class="s-icon-btn" id="mdToggleVis" title="Show / hide key">${svg('eye')}</button>
               <button type="button" class="s-btn primary-tint" id="mdSaveKey">Save</button>
             </div>`)
        ].join(''), 'Accepts either a 32-character TMDB v3 API Key or a v4 Read Access Token from themoviedb.org/settings/api.')}
        ${group('Maintenance', row('refresh', 'Refresh All Metadata', 'Re-fetches artwork, backdrops, and cast info across your library. Manual “Match Info” overrides are preserved.', `<button class="s-btn" id="mdRefresh">${svg('refresh')}<span>Refresh Library</span></button>`))}`;

      const save = async (extra = {}) => {
        const res = await api('/api/settings', {
          method: 'POST',
          body: {
            autoFetchMetadata: document.getElementById('mdAuto').checked,
            tmdbApiKey: document.getElementById('mdKey').value.trim(),
            ...extra
          }
        });
        state.settings = res.settings;
        return res;
      };

      document.getElementById('mdToggleVis')?.addEventListener('click', () => {
        const inp = document.getElementById('mdKey');
        inp.type = inp.type === 'password' ? 'text' : 'password';
      });
      document.getElementById('mdAuto').addEventListener('change', async () => { await save(); toast('Saved preference'); });
      document.getElementById('mdSaveKey').addEventListener('click', async () => {
        await save();
        toast('TMDB key saved');
        SECTION_RENDERERS.metadata(pane);
      });
      document.getElementById('mdKey').addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          await save();
          toast('TMDB key saved');
          SECTION_RENDERERS.metadata(pane);
        }
      });
      document.getElementById('mdRefresh').addEventListener('click', async () => {
        const res = await save({ rescanMetadata: true });
        state.scanStatus = res.scanStatus;
        L().updateScanToast();
        L().ensureScanPolling();
        toast('Refreshing metadata across library…');
      });
    },

    /* ---------------- Backup & Storage ---------------- */
    async data(pane) {
      pane.innerHTML = `
        ${paneHero(
          'data',
          'ico-cyan',
          'Backup &amp; Storage',
          'Your watch progress, Up Next queue, and custom artwork matches live locally on your PC. Export a snapshot anytime to migrate or back up.'
        )}
        <div id="dataBody"><p class="empty-note">Inspecting storage…</p></div>`;

      let info;
      try {
        info = await L().api('/api/system/info');
      } catch (e) {
        document.getElementById('dataBody').innerHTML = `<p class="empty-note">${esc(e.message)}</p>`;
        return;
      }

      document.getElementById('dataBody').innerHTML = `
        ${group('Portability', [
          row('download', 'Export Library Backup', 'Downloads a compact JSON file containing watch progress, Up Next items, settings, and custom matches.', `<a class="s-btn primary-tint" href="/api/backup/export" download>${svg('download')}<span>Export Backup</span></a>`),
          row('upload', 'Restore from Backup', 'Matches titles by filename and size — works even if your drives use different letters on a new PC.', `<button class="s-btn" id="bkImport">${svg('upload')}<span>Import…</span></button><input type="file" id="bkFile" accept="application/json,.json" hidden>`)
        ].join(''))}
        ${group('Local Cache', row('trash', 'Generated Thumbnails &amp; Subtitle Cache', `Currently using <b>${fmtBytes(info.cacheBytes)}</b> on disk. Safe to clear anytime — frames regenerate automatically.`, `<button class="s-btn danger" id="bkClear">${svg('trash')}<span>Clear Cache</span></button>`))}
        ${group('System Environment', `
          <div class="s-kv"><span>Application</span><b>Home Cineplex v${esc(info.version)}</b></div>
          <div class="s-kv"><span>Indexed Media</span><b>${info.movies} movies · ${info.episodes} episodes</b></div>
          <div class="s-kv"><span>FFmpeg Engine</span><b>${info.ffmpeg ? 'Active (Direct, Remux & HD Transcode)' : 'Missing — run npm install'}</b></div>
          <div class="s-kv"><span>Runtime &amp; Host</span><b>Node ${esc(info.node)} · ${esc(info.hostname)}</b></div>
          <div class="s-kv"><span>Server Uptime</span><b>${fmtUptime(info.uptimeSec)}</b></div>
          <div class="s-kv"><span>App Directory</span><b class="mono">${esc(info.installDir)}</b></div>
          <div class="s-kv"><span>Database Directory</span><b class="mono">${esc(info.dataDir)}</b></div>`)}`;

      document.getElementById('bkImport').addEventListener('click', () => document.getElementById('bkFile').click());
      document.getElementById('bkFile').addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
          const json = JSON.parse(await f.text());
          const res = await L().api('/api/backup/import', { method: 'POST', body: json });
          L().state.items = res.items || L().state.items;
          toast(`Restored ${res.applied} of ${res.total} titles`);
        } catch (err) {
          toast(err.message || 'Import failed');
        }
      });
      document.getElementById('bkClear').addEventListener('click', async () => {
        const res = await L().api('/api/system/clear-cache', { method: 'POST' });
        toast(`Cleared ${fmtBytes(res.freedBytes)}`);
        SECTION_RENDERERS.data(pane);
      });
    },

    /* ---------------- Setup & About ---------------- */
    about(pane) {
      pane.innerHTML = `
        ${paneHero(
          'about',
          'ico-slate',
          'Setup &amp; About',
          'Home Cineplex turns your local hard drives into a private cinema experience across your PC, phone, tablet, and TV.'
        )}
        ${group('Moving to a New PC', `
          <div class="s-timeline">
            <div class="s-step"><span class="s-step-num">1</span><div><b>Copy the app folder</b><p>Copy this folder to the new Windows PC (skip <code>node_modules</code>; include <code>data</code> only if keeping cache &amp; history directly).</p></div></div>
            <div class="s-step"><span class="s-step-num">2</span><div><b>Run <code>Setup.bat</code></b><p>Installs Node.js if missing, downloads FFmpeg, registers silent Windows startup, and launches Home Cineplex.</p></div></div>
            <div class="s-step"><span class="s-step-num">3</span><div><b>Connect your drives</b><p>Open <b>Settings → Library</b>, pick your movie &amp; TV folders, and let the initial scan finish.</p></div></div>
            <div class="s-step"><span class="s-step-num">4</span><div><b>Import your backup</b> <small>(Optional)</small><p>Restore your watch progress and Up Next queue under <b>Settings → Backup &amp; Storage</b>.</p></div></div>
            <div class="s-step"><span class="s-step-num">5</span><div><b>Pair phones &amp; TVs</b><p>Run <code>Allow Wi-Fi Firewall Access.bat</code> once, then scan the Wi-Fi QR code in <b>Devices &amp; Remote</b>.</p></div></div>
          </div>`, 'Full documentation is also saved in README.md inside your Home Cineplex folder.')}
        ${group('Keyboard Shortcuts', `
          <div class="s-kv"><span>Quick Search</span><b><kbd>Ctrl</kbd> <kbd>K</kbd></b></div>
          <div class="s-kv"><span>Play / Pause</span><b><kbd>Space</kbd></b></div>
          <div class="s-kv"><span>Skip Backward / Forward</span><b><kbd>←</kbd> <kbd>→</kbd></b></div>
          <div class="s-kv"><span>Adjust Volume / Mute</span><b><kbd>↑</kbd> <kbd>↓</kbd> · <kbd>M</kbd></b></div>
          <div class="s-kv"><span>Playback Speed</span><b><kbd>[</kbd> <kbd>]</kbd></b></div>
          <div class="s-kv"><span>Subtitles / Fullscreen / PiP</span><b><kbd>C</kbd> · <kbd>F</kbd> · <kbd>P</kbd></b></div>
          <div class="s-kv"><span>Shortcut Cheat Sheet</span><b><kbd>?</kbd></b></div>`)}`;
    }
  };

  window.LuminaPages = { renderSettings, toast, svg };
  window.addEventListener('DOMContentLoaded', () => { if (window.Lumina) window.Lumina.toast = toast; });
  if (window.Lumina) window.Lumina.toast = toast;

  /* ---------- Global Delegated Actions ---------- */
  document.addEventListener('click', (e) => {
    const see = e.target.closest('[data-seeall]');
    if (see) { L().go('seeall/' + see.dataset.seeall); return; }
    const goBtn = e.target.closest('[data-go]');
    if (goBtn) { L().go(goBtn.dataset.go); return; }
    const closeBtn = e.target.closest('[data-close]');
    if (closeBtn) document.getElementById(closeBtn.dataset.close)?.classList.add('hidden');
    if (e.target.id === 'shortcutsModal') e.target.classList.add('hidden');
  });

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    const modal = document.getElementById('shortcutsModal');
    if (e.key === '?') { e.preventDefault(); modal.classList.toggle('hidden'); }
    if (e.key === 'Escape') modal.classList.add('hidden');
  });
})();
