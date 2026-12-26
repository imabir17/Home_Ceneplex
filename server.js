const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { LibraryStore, THUMB_DIR } = require('./src/store');
const { MediaScanner, listWindowsDrives, browseDirectory, pickFolderNativeDialog } = require('./src/scanner');
const { probeMedia, decidePlaybackMode, streamMediaResponse, getSubtitleWebVtt, extractFrameBackdrop } = require('./src/media');
const { searchMetadataCandidates, fetchCreditsForItem } = require('./src/metadata');
const {
  getLanAddresses,
  makeQrSvg,
  isLocalMachineRequest,
  parseCookies,
  makePinToken,
  RemoteTunnelManager
} = require('./src/network');

const autostart = require('./src/autostart');
const pkg = require('./package.json');

const app = express();
const store = new LibraryStore();
const scanner = new MediaScanner(store);
const PORT = Number(process.env.PORT || store.getSettings().port || 3400);
const tunnel = new RemoteTunnelManager(PORT);

// Ensure persistent cookie secret exists
if (!store.getSettings().cookieSecret) {
  store.updateSettings({ cookieSecret: crypto.randomBytes(24).toString('hex') });
}

app.use(express.json({ limit: '5mb' }));

// --- Auth & Local-PC Protection Helpers ---

function isPinRequiredForRequest(req) {
  if (isLocalMachineRequest(req)) return false;
  const settings = store.getSettings();
  const isViaCloudflare = Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  if (isViaCloudflare) return Boolean(settings.accessPin);
  return Boolean(settings.requirePinOnLan && settings.accessPin);
}

function isRequestAuthenticated(req) {
  if (!isPinRequiredForRequest(req)) return true;
  const settings = store.getSettings();
  const cookies = parseCookies(req.headers.cookie);
  const expected = makePinToken(settings.accessPin, settings.cookieSecret);
  return cookies.lumina_auth === expected;
}

function requireLocalPc(req, res, next) {
  if (!isLocalMachineRequest(req)) {
    return res.status(403).json({ error: 'This setting can only be changed directly from your host PC.' });
  }
  next();
}

// Public static assets & PWA manifest (needed so PIN lock screen renders cleanly)
app.use(express.static(path.join(__dirname, 'public')));

// --- Auth Endpoints (always accessible) ---

app.get('/api/auth/status', (req, res) => {
  res.json({
    authenticated: isRequestAuthenticated(req),
    pinRequired: isPinRequiredForRequest(req),
    isLocalPc: isLocalMachineRequest(req)
  });
});

app.post('/api/auth/verify', (req, res) => {
  const submitted = String(req.body?.pin || '').trim();
  const settings = store.getSettings();
  if (!settings.accessPin || submitted !== settings.accessPin) {
    return res.status(401).json({ error: 'Incorrect Access PIN' });
  }
  const token = makePinToken(settings.accessPin, settings.cookieSecret);
  res.setHeader(
    'Set-Cookie',
    `lumina_auth=${encodeURIComponent(token)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax`
  );
  res.json({ authenticated: true });
});

// Protect all subsequent /api/* routes when PIN is required
app.use('/api', (req, res, next) => {
  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ error: 'PIN authentication required', pinRequired: true });
  }
  next();
});

// --- Network, Wi-Fi QR & Remote Tunnel Endpoints (Local PC Admin) ---

function getStartupScriptPath() {
  return autostart.vbsPath;
}

app.get('/api/network/info', requireLocalPc, async (req, res) => {
  const lanList = getLanAddresses(PORT);
  const primaryLanUrl = lanList[0]?.url || null;
  const lanQrSvg = await makeQrSvg(primaryLanUrl);

  const tunnelState = tunnel.getState();
  const tunnelQrSvg = tunnelState.publicUrl ? await makeQrSvg(tunnelState.publicUrl) : null;
  const settings = store.getSettings();
  const autoStartEnabled = fs.existsSync(getStartupScriptPath());

  res.json({
    port: PORT,
    lanAddresses: lanList,
    primaryLanUrl,
    lanQrSvg,
    tunnel: {
      ...tunnelState,
      qrSvg: tunnelQrSvg
    },
    accessPin: settings.accessPin || '',
    requirePinOnLan: Boolean(settings.requirePinOnLan),
    autoStartRemoteTunnel: Boolean(settings.autoStartRemoteTunnel),
    windowsAutoStartEnabled: autoStartEnabled
  });
});

app.post('/api/network/tunnel', requireLocalPc, async (req, res) => {
  const enable = Boolean(req.body?.enable);
  if (enable) {
    // Ensure an Access PIN is set before exposing a public internet link
    let pin = store.getSettings().accessPin;
    if (!pin) {
      pin = String(Math.floor(1000 + Math.random() * 9000));
      store.updateSettings({ accessPin: pin });
    }
    const st = await tunnel.start();
    const qrSvg = st.publicUrl ? await makeQrSvg(st.publicUrl) : null;
    return res.json({ tunnel: { ...st, qrSvg }, accessPin: pin });
  } else {
    const st = tunnel.stop();
    return res.json({ tunnel: { ...st, qrSvg: null }, accessPin: store.getSettings().accessPin });
  }
});

// --- Library & Scan Endpoints ---

app.get('/api/library', (req, res) => {
  const settings = store.getSettings();
  const localPc = isLocalMachineRequest(req);
  res.json({
    items: store.getAllItems(),
    folders: localPc ? store.getFolders() : [],
    settings: localPc
      ? {
          tmdbApiKey: settings.tmdbApiKey,
          autoFetchMetadata: settings.autoFetchMetadata,
          accessPin: settings.accessPin,
          requirePinOnLan: settings.requirePinOnLan,
          autoStartRemoteTunnel: settings.autoStartRemoteTunnel
        }
      : { autoFetchMetadata: settings.autoFetchMetadata },
    scanStatus: scanner.getStatus(),
    isLocalPc: localPc
  });
});

app.get('/api/scan/status', (req, res) => {
  res.json({
    scanStatus: scanner.getStatus(),
    itemCount: store.getAllItems().length
  });
});

app.post('/api/scan', requireLocalPc, (req, res) => {
  const forceMetadata = Boolean(req.body?.forceMetadata);
  scanner.scanAll({ forceMetadata }).catch((err) => console.error('[Scan]', err));
  res.json({ ok: true, scanStatus: scanner.getStatus() });
});

// --- Drives & Folder Browser Endpoints (Local PC Only) ---

app.get('/api/drives', requireLocalPc, async (req, res) => {
  try {
    const drives = await listWindowsDrives();
    res.json({ drives });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/browse', requireLocalPc, async (req, res) => {
  try {
    const target = req.query.path;
    if (!target || !fs.existsSync(target)) {
      return res.status(400).json({ error: 'Directory does not exist' });
    }
    const listing = await browseDirectory(String(target));
    res.json(listing);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/pick-folder-native', requireLocalPc, async (req, res) => {
  try {
    const selectedPath = await pickFolderNativeDialog();
    res.json({ path: selectedPath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/folders', requireLocalPc, (req, res) => {
  const folderPath = req.body?.path;
  if (!folderPath || !fs.existsSync(folderPath)) {
    return res.status(400).json({ error: 'Folder path not found on disk' });
  }
  const st = fs.statSync(folderPath);
  if (!st.isDirectory()) {
    return res.status(400).json({ error: 'Selected path is not a folder' });
  }
  const entry = store.addFolder(folderPath, req.body?.label);
  scanner.scanAll().catch((err) => console.error('[Scan]', err));
  res.json({ folder: entry, folders: store.getFolders(), scanStatus: scanner.getStatus() });
});

app.delete('/api/folders/:id', requireLocalPc, (req, res) => {
  const removed = store.removeFolder(req.params.id);
  res.json({ removed, folders: store.getFolders(), items: store.getAllItems() });
});

// --- Playback, Probing, Streaming & Subtitles ---

app.get('/api/items/:id/play-info', async (req, res) => {
  let item = store.getItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Media item not found' });
  if (!fs.existsSync(item.filePath)) {
    return res.status(404).json({ error: 'Media file is offline or moved from hard drive' });
  }

  if (!item.probed || item.probeVersion !== 2) {
    const probe = await probeMedia(item.filePath);
    const patch = { ...probe };
    if (probe.isHdrStream) patch.isHdr = true;
    else if (item.probeVersion !== 2 && item.isHdr && !/\b(hdr|hdr10|dolby\.?vision)\b/i.test(item.rawName || '')) {
      patch.isHdr = false;
    }
    item = store.patchItem(item.id, patch);
    store.saveNow();
  }

  const audioOrder = Math.max(0, parseInt(req.query.audio, 10) || 0);
  const forceTranscode = req.query.forceTranscode === '1';
  const allowHevc = req.query.hevc === '1';
  const decision = decidePlaybackMode(item, audioOrder, forceTranscode, allowHevc);

  res.json({
    item,
    playback: decision
  });
});

app.get('/api/stream/:id', async (req, res) => {
  let item = store.getItem(req.params.id);
  if (!item || !fs.existsSync(item.filePath)) {
    return res.status(404).send('File not found');
  }
  if (!item.probed || item.probeVersion !== 2) {
    const probe = await probeMedia(item.filePath);
    item = store.patchItem(item.id, probe);
  }
  streamMediaResponse(req, res, item, {
    start: req.query.start,
    audio: req.query.audio,
    forceTranscode: req.query.forceTranscode,
    allowHevc: req.query.hevc
  });
});

app.get('/api/subtitles/:id/:trackId', async (req, res) => {
  const item = store.getItem(req.params.id);
  if (!item) return res.status(404).send('Item not found');

  const offset = parseFloat(req.query.offset) || 0;
  const delay = parseFloat(req.query.delay) || 0;

  try {
    const vtt = await getSubtitleWebVtt(item, req.params.trackId, offset, delay);
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(vtt);
  } catch (err) {
    res.status(404).send(`WEBVTT\n\nNOTE Subtitle error: ${err.message}\n`);
  }
});

// --- Artwork Endpoint ---

app.get('/api/artwork/:id/:kind', async (req, res) => {
  const item = store.getItem(req.params.id);
  if (!item) return res.status(404).end();

  const { kind } = req.params;
  let imgPath = null;

  if (kind === 'local-poster' && item.localPosterPath && fs.existsSync(item.localPosterPath)) {
    imgPath = item.localPosterPath;
  } else if (kind === 'local-backdrop' && item.localBackdropPath && fs.existsSync(item.localBackdropPath)) {
    imgPath = item.localBackdropPath;
  } else if (kind === 'frame') {
    const candidate = path.join(THUMB_DIR, `${item.id}_backdrop.jpg`);
    if (fs.existsSync(candidate)) {
      imgPath = candidate;
    } else if (fs.existsSync(item.filePath)) {
      imgPath = await extractFrameBackdrop(item);
      if (imgPath) store.patchItem(item.id, { hasFrameBackdrop: true, frameBackdropUrl: `/api/artwork/${item.id}/frame` });
    }
  }

  if (!imgPath || !fs.existsSync(imgPath)) {
    return res.status(404).end();
  }

  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(imgPath);
});

// --- Progress, Watchlist & Metadata Management ---

app.post('/api/items/:id/progress', (req, res) => {
  const progress = store.updateProgress(req.params.id, req.body?.position, req.body?.duration);
  if (!progress) return res.status(404).json({ error: 'Item not found' });
  res.json({ progress, item: store.getItem(req.params.id) });
});

app.post('/api/items/:id/toggle', (req, res) => {
  const item = store.getItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });

  const patch = {};
  if (typeof req.body?.watchlist === 'boolean') patch.watchlist = req.body.watchlist;
  if (typeof req.body?.favorite === 'boolean') patch.favorite = req.body.favorite;
  if (typeof req.body?.completed === 'boolean') {
    patch.progress = {
      ...(item.progress || {}),
      position: 0,
      ratio: req.body.completed ? 1 : 0,
      completed: req.body.completed,
      updatedAt: new Date().toISOString()
    };
  }

  const updated = store.patchItem(item.id, patch);
  store.saveNow();
  res.json({ item: updated });
});

app.get('/api/items/:id/credits', async (req, res) => {
  const item = store.getItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });

  try {
    const enriched = await fetchCreditsForItem(item, store.getSettings());
    if (enriched && Array.isArray(enriched.people) && enriched.people.length > 0) {
      const patch = { people: enriched.people, creditsFetched: true, creditsVersion: 2 };
      if (enriched.cast?.length) patch.cast = enriched.cast;
      if (enriched.director) patch.director = enriched.director;
      if (enriched.trailerUrl && !item.trailerUrl) patch.trailerUrl = enriched.trailerUrl;

      if (item.type === 'episode' && item.seriesTitle) {
        const key = item.seriesTitle.toLowerCase();
        for (const ep of store.getAllItems()) {
          if (ep.type === 'episode' && (ep.seriesTitle || '').toLowerCase() === key) {
            store.patchItem(ep.id, patch);
          }
        }
      } else {
        store.patchItem(item.id, patch);
      }
      store.saveNow();
    } else {
      store.patchItem(item.id, { creditsFetched: true });
    }
    res.json({ item: store.getItem(item.id) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/metadata/search', requireLocalPc, async (req, res) => {
  try {
    const q = String(req.query.q || '');
    const type = String(req.query.type || 'movie');
    const candidates = await searchMetadataCandidates(q, type, store.getSettings());
    res.json({ results: candidates });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items/:id/match', requireLocalPc, (req, res) => {
  const item = store.getItem(req.params.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });

  const m = req.body || {};
  const isSeriesUpdate = item.type === 'episode' && m.applyToSeries !== false;

  if (isSeriesUpdate && item.seriesTitle) {
    const oldSeries = item.seriesTitle.toLowerCase();
    for (const ep of store.getAllItems()) {
      if (ep.type === 'episode' && (ep.seriesTitle || '').toLowerCase() === oldSeries) {
        store.patchItem(ep.id, {
          seriesTitle: m.seriesTitle || m.title || ep.seriesTitle,
          seriesOverview: m.overview || ep.seriesOverview,
          posterUrl: m.posterUrl || ep.posterUrl,
          year: m.year || ep.year,
          rating: m.rating ?? ep.rating,
          genres: Array.isArray(m.genres) && m.genres.length ? m.genres : ep.genres,
          customMatch: true,
          metadataFetched: true
        });
      }
    }
  } else {
    store.patchItem(item.id, {
      title: m.title || item.title,
      year: m.year ?? item.year,
      overview: m.overview ?? item.overview,
      posterUrl: m.posterUrl || item.posterUrl,
      backdropUrl: m.backdropUrl || item.backdropUrl,
      rating: m.rating ?? item.rating,
      contentRating: m.contentRating ?? item.contentRating,
      director: m.director ?? item.director,
      trailerUrl: m.trailerUrl ?? item.trailerUrl,
      genres: Array.isArray(m.genres) && m.genres.length ? m.genres : item.genres,
      customMatch: true,
      metadataFetched: true
    });
  }

  store.saveNow();
  res.json({ item: store.getItem(item.id), items: store.getAllItems() });
});

app.post('/api/items/:id/reveal', requireLocalPc, (req, res) => {
  const item = store.getItem(req.params.id);
  if (!item || !fs.existsSync(item.filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  if (process.platform === 'win32') {
    execFile('explorer.exe', [`/select,${path.resolve(item.filePath)}`]);
  } else if (process.platform === 'darwin') {
    execFile('open', ['-R', path.resolve(item.filePath)]);
  }
  res.json({ ok: true });
});

app.post('/api/settings', requireLocalPc, (req, res) => {
  const allowed = {};
  if (typeof req.body?.tmdbApiKey === 'string') allowed.tmdbApiKey = req.body.tmdbApiKey.trim();
  if (typeof req.body?.autoFetchMetadata === 'boolean') allowed.autoFetchMetadata = req.body.autoFetchMetadata;
  if (typeof req.body?.accessPin === 'string') allowed.accessPin = req.body.accessPin.trim();
  if (typeof req.body?.requirePinOnLan === 'boolean') allowed.requirePinOnLan = req.body.requirePinOnLan;
  if (typeof req.body?.autoStartRemoteTunnel === 'boolean') allowed.autoStartRemoteTunnel = req.body.autoStartRemoteTunnel;

  const updated = store.updateSettings(allowed);
  if (req.body?.rescanMetadata) {
    scanner.scanAll({ forceMetadata: true }).catch((err) => console.error('[Scan]', err));
  }
  res.json({ settings: updated, scanStatus: scanner.getStatus() });
});


// --- System, Backup & Maintenance (Local PC only) ---

function dirSize(dir) {
  let total = 0;
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) total += dirSize(p);
      else total += fs.statSync(p).size;
    }
  } catch { /* ignore */ }
  return total;
}

app.get('/api/system/info', requireLocalPc, (req, res) => {
  const ffmpegPath = require('ffmpeg-static');
  const items = store.getAllItems();
  res.json({
    version: pkg.version,
    node: process.version,
    platform: process.platform,
    hostname: require('os').hostname(),
    port: PORT,
    dataDir: path.resolve(__dirname, 'data'),
    installDir: __dirname,
    uptimeSec: Math.round(process.uptime()),
    movies: items.filter((i) => i.type !== 'episode').length,
    episodes: items.filter((i) => i.type === 'episode').length,
    folders: store.getFolders().length,
    cacheBytes: dirSize(THUMB_DIR),
    ffmpeg: Boolean(ffmpegPath && fs.existsSync(ffmpegPath)),
    autostart: autostart.isEnabled()
  });
});

app.post('/api/system/autostart', requireLocalPc, (req, res) => {
  try {
    if (req.body?.enable) autostart.enable();
    else autostart.disable();
    res.json({ autostart: autostart.isEnabled() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/system/clear-cache', requireLocalPc, (req, res) => {
  let freed = 0;
  try {
    for (const f of fs.readdirSync(THUMB_DIR)) {
      const p = path.join(THUMB_DIR, f);
      try { freed += fs.statSync(p).size; fs.unlinkSync(p); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  for (const it of store.getAllItems()) {
    store.patchItem(it.id, { hasFrameBackdrop: false, frameBackdropUrl: null });
  }
  store.saveNow();
  scanner.scanAll().catch(() => {});
  res.json({ freedBytes: freed });
});

function backupKey(item) {
  return `${path.basename(item.filePath || item.fileName || '').toLowerCase()}|${item.fileSize || 0}`;
}

app.get('/api/backup/export', requireLocalPc, (req, res) => {
  const records = store.getAllItems()
    .filter((i) => i.watchlist || i.favorite || i.customMatch || (i.progress && (i.progress.updatedAt || i.progress.completed)))
    .map((i) => ({
      key: backupKey(i),
      fileName: path.basename(i.filePath),
      fileSize: i.fileSize,
      progress: i.progress,
      watchlist: i.watchlist,
      favorite: i.favorite,
      customMatch: i.customMatch,
      match: i.customMatch
        ? { title: i.title, seriesTitle: i.seriesTitle, year: i.year, overview: i.overview,
            posterUrl: i.posterUrl, backdropUrl: i.backdropUrl, rating: i.rating, genres: i.genres }
        : undefined
    }));
  const s = store.getSettings();
  const payload = {
    app: 'home-cineplex',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: { autoFetchMetadata: s.autoFetchMetadata, tmdbApiKey: s.tmdbApiKey },
    records
  };
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="home-cineplex-backup-' + new Date().toISOString().slice(0, 10) + '.json"');
  res.send(JSON.stringify(payload, null, 2));
});

app.post('/api/backup/import', requireLocalPc, (req, res) => {
  const data = req.body;
  if (!data || !['home-cineplex', 'lumina-tv'].includes(data.app) || !Array.isArray(data.records)) {
    return res.status(400).json({ error: 'This is not a valid Home Cineplex backup file.' });
  }
  const byKey = new Map(data.records.map((r) => [r.key, r]));
  let applied = 0;
  for (const item of store.getAllItems()) {
    const r = byKey.get(backupKey(item));
    if (!r) continue;
    const patch = { progress: r.progress || item.progress, watchlist: !!r.watchlist, favorite: !!r.favorite };
    if (r.customMatch && r.match) Object.assign(patch, r.match, { customMatch: true, metadataFetched: true });
    store.patchItem(item.id, patch);
    applied++;
  }
  if (data.settings && !store.getSettings().tmdbApiKey && data.settings.tmdbApiKey) {
    store.updateSettings({ tmdbApiKey: data.settings.tmdbApiKey });
  }
  store.saveNow();
  res.json({ applied, total: data.records.length, items: store.getAllItems() });
});

process.on('SIGINT', () => {
  tunnel.stop();
  process.exit(0);
});
process.on('SIGTERM', () => {
  tunnel.stop();
  process.exit(0);
});

app.listen(PORT, '0.0.0.0', () => {
  const lan = getLanAddresses(PORT)[0]?.url;
  console.log(`\n  ✨ Home Cineplex is running!`);
  console.log(`     • On this PC:   http://localhost:${PORT}`);
  if (lan) console.log(`     • Home Wi-Fi:   ${lan}`);
  console.log('');

  if (store.getFolders().length > 0) {
    scanner.scanAll().catch((err) => console.error('[Startup Scan]', err));
  }

  if (store.getSettings().autoStartRemoteTunnel) {
    if (!store.getSettings().accessPin) {
      store.updateSettings({ accessPin: String(Math.floor(1000 + Math.random() * 9000)) });
    }
    tunnel.start().then((st) => {
      if (st.publicUrl) console.log(`     • Remote Link:  ${st.publicUrl}`);
    });
  }
});
