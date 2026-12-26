const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { LibraryStore } = require('./store');
const { isVideoFile, parseMediaFilename } = require('./parser');
const { probeMedia, extractFrameBackdrop, findLocalArtwork } = require('./media');
const { fetchAutoMetadata } = require('./metadata');

const SKIP_DIRS = new Set([
  '$recycle.bin',
  'system volume information',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  'appdata',
  'node_modules',
  '.git',
  '.svn',
  '__macosx',
  'recovery',
  'perflogs',
  'msocache'
]);

class MediaScanner {
  constructor(store) {
    this.store = store;
    this.status = {
      scanning: false,
      phase: 'idle',
      processed: 0,
      total: 0,
      currentItem: '',
      startedAt: null,
      finishedAt: null
    };
  }

  getStatus() {
    return this.status;
  }

  async walkDirectory(rootDir, maxDepth = 8) {
    const found = [];

    async function walk(currentDir, depth) {
      if (depth > maxDepth) return;
      let entries;
      try {
        entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      } catch {
        return; // skip inaccessible directories
      }

      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
          await walk(fullPath, depth + 1);
        } else if (entry.isFile() && isVideoFile(entry.name)) {
          try {
            const st = await fs.promises.stat(fullPath);
            // Skip tiny broken files (< 512 KB)
            if (st.size >= 512 * 1024) {
              found.push({
                filePath: fullPath,
                fileSize: st.size,
                mtimeMs: st.mtimeMs,
                birthtimeMs: st.birthtimeMs || st.mtimeMs
              });
            }
          } catch {
            // ignore
          }
        }
      }
    }

    await walk(rootDir, 0);
    return found;
  }

  async scanAll({ forceMetadata = false } = {}) {
    if (this.status.scanning) return this.status;

    this.status = {
      scanning: true,
      phase: 'Discovering video files...',
      processed: 0,
      total: 0,
      currentItem: '',
      startedAt: new Date().toISOString(),
      finishedAt: null
    };

    try {
      this.store.pruneMissingFiles();
      const folders = this.store.getFolders();
      const allFiles = new Map();

      for (const folder of folders) {
        if (!fs.existsSync(folder.path)) continue;
        this.status.currentItem = folder.path;
        const files = await this.walkDirectory(folder.path);
        for (const f of files) {
          const id = LibraryStore.makeId(f.filePath);
          allFiles.set(id, { ...f, id, folderId: folder.id });
        }
        folder.lastScannedAt = new Date().toISOString();
      }

      const fileList = [...allFiles.values()];
      this.status.total = fileList.length;

      // Phase 1: Register discovered items rapidly so they appear in UI immediately
      for (const fileInfo of fileList) {
        const existing = this.store.getItem(fileInfo.id);
        if (!existing) {
          const parsed = parseMediaFilename(fileInfo.filePath);
          const localArt = findLocalArtwork(fileInfo.filePath);
          this.store.upsertItem({
            id: fileInfo.id,
            filePath: fileInfo.filePath,
            folderId: fileInfo.folderId,
            fileSize: fileInfo.fileSize,
            addedAt: new Date(fileInfo.birthtimeMs || Date.now()).toISOString(),
            type: parsed.type,
            title: parsed.title,
            seriesTitle: parsed.seriesTitle,
            season: parsed.season,
            episode: parsed.episode,
            year: parsed.year,
            qualityBadge: parsed.qualityBadge,
            isHdr: parsed.isHdr,
            rawName: parsed.rawName,
            overview: '',
            genres: [],
            posterUrl: localArt.localPoster ? `/api/artwork/${fileInfo.id}/local-poster` : null,
            backdropUrl: localArt.localBackdrop ? `/api/artwork/${fileInfo.id}/local-backdrop` : null,
            localPosterPath: localArt.localPoster,
            localBackdropPath: localArt.localBackdrop,
            hasFrameBackdrop: false,
            probed: false,
            metadataFetched: false
          });
        }
      }
      this.store.saveNow();

      // Phase 2: Probe codecs, extract 16:9 backdrop frames, and fetch online posters/plots concurrently
      this.status.phase = 'Analyzing codecs & fetching artwork...';
      const settings = this.store.getSettings();
      let idx = 0;
      const concurrency = 3;

      const worker = async () => {
        while (idx < fileList.length) {
          const currentIdx = idx++;
          const fileInfo = fileList[currentIdx];
          const item = this.store.getItem(fileInfo.id);
          if (!item) continue;

          this.status.currentItem = item.seriesTitle
            ? `${item.seriesTitle} S${String(item.season).padStart(2, '0')}E${String(item.episode).padStart(2, '0')}`
            : item.title;

          const patch = {};

          // 1) FFprobe inspection if not probed yet (or probeVersion < 2 or file modified)
          if (!item.probed || item.probeVersion !== 2 || item.mtimeMs !== fileInfo.mtimeMs) {
            const probe = await probeMedia(item.filePath);
            Object.assign(patch, probe, { mtimeMs: fileInfo.mtimeMs });

            // Upgrade quality badge from actual video dimensions if missing
            if (!item.qualityBadge && probe.width) {
              if (probe.width >= 3200 || probe.height >= 1800) patch.qualityBadge = '4K';
              else if (probe.width >= 1800 || probe.height >= 1000) patch.qualityBadge = '1080p';
              else if (probe.width >= 1200 || probe.height >= 700) patch.qualityBadge = '720p';
            }
            if (probe.isHdrStream) patch.isHdr = true;
            else if (item.probeVersion !== 2 && item.isHdr && !/\b(hdr|hdr10|dolby\.?vision)\b/i.test(item.rawName || '')) {
              patch.isHdr = false;
            }
          }

          // 2) Extract 16:9 frame backdrop from the film if not extracted yet
          const mergedForThumb = { ...item, ...patch };
          if (!item.hasFrameBackdrop) {
            const framePath = await extractFrameBackdrop(mergedForThumb);
            if (framePath) {
              patch.hasFrameBackdrop = true;
              patch.frameBackdropUrl = `/api/artwork/${item.id}/frame`;
            }
          }

          // 3) Online metadata fetch (unless user manually matched or disabled auto-fetch)
          if (settings.autoFetchMetadata && (!item.metadataFetched || forceMetadata) && !item.customMatch) {
            const parsed = parseMediaFilename(item.filePath);
            const meta = await fetchAutoMetadata(parsed, settings);
            if (meta) {
              patch.title = meta.title || item.title;
              if (meta.seriesTitle) patch.seriesTitle = meta.seriesTitle;
              if (meta.overview) patch.overview = meta.overview;
              if (meta.seriesOverview) patch.seriesOverview = meta.seriesOverview;
              if (meta.tagline) patch.tagline = meta.tagline;
              if (meta.year) patch.year = meta.year;
              if (meta.rating) patch.rating = meta.rating;
              if (meta.contentRating) patch.contentRating = meta.contentRating;
              if (meta.director) patch.director = meta.director;
              if (meta.cast) patch.cast = meta.cast;
              if (meta.people?.length) patch.people = meta.people;
              if (meta.network) patch.network = meta.network;
              if (meta.genres?.length) patch.genres = meta.genres;
              if (meta.posterUrl && !item.localPosterPath) patch.posterUrl = meta.posterUrl;
              if (meta.backdropUrl && !item.localBackdropPath) patch.backdropUrl = meta.backdropUrl;
              if (meta.trailerUrl) patch.trailerUrl = meta.trailerUrl;
              patch.metadataSource = meta.source;
              patch.externalId = meta.externalId;
            }
            patch.metadataFetched = true;
          }

          if (Object.keys(patch).length > 0) {
            this.store.patchItem(item.id, patch);
          }

          this.status.processed++;
        }
      };

      const workers = Array.from({ length: Math.min(concurrency, fileList.length) }, () => worker());
      await Promise.all(workers);
      this.store.saveNow();
    } catch (err) {
      console.error('[Scanner] Scan error:', err);
    } finally {
      this.status.scanning = false;
      this.status.phase = 'Complete';
      this.status.currentItem = '';
      this.status.finishedAt = new Date().toISOString();
    }

    return this.status;
  }
}

/**
 * Lists mounted drives/volumes with labels & free/total capacity (Windows & macOS).
 */
function getDiskStatsGB(targetPath) {
  try {
    if (typeof fs.statfsSync === 'function') {
      const st = fs.statfsSync(targetPath);
      const total = st.blocks * st.bsize;
      const free = st.bavail * st.bsize;
      if (total > 0) {
        return {
          freeGB: Number((free / 1073741824).toFixed(1)),
          totalGB: Number((total / 1073741824).toFixed(1))
        };
      }
    }
  } catch {
    // ignore
  }
  return { freeGB: null, totalGB: null };
}

function listWindowsDrives() {
  return new Promise((resolve) => {
    if (process.platform === 'darwin') {
      const drives = [];
      const home = os.homedir();
      const moviesDir = path.join(home, 'Movies');
      if (fs.existsSync(moviesDir)) {
        const stats = getDiskStatsGB(moviesDir);
        drives.push({ name: 'Movies', path: moviesDir, label: 'User Movies', ...stats });
      }
      const homeStats = getDiskStatsGB(home);
      drives.push({ name: path.basename(home) || 'Home', path: home, label: 'Home Folder', ...homeStats });

      try {
        const volEntries = fs.readdirSync('/Volumes', { withFileTypes: true });
        for (const entry of volEntries) {
          if (entry.name.startsWith('.')) continue;
          const volPath = path.join('/Volumes', entry.name);
          try {
            if (!fs.statSync(volPath).isDirectory()) continue;
          } catch {
            continue;
          }
          const stats = getDiskStatsGB(volPath);
          drives.push({
            name: entry.name,
            path: volPath,
            label: 'Volume',
            ...stats
          });
        }
      } catch {
        // ignore if /Volumes is inaccessible
      }

      if (drives.length === 0) {
        drives.push({ name: '/', path: '/', label: 'Root Filesystem', ...getDiskStatsGB('/') });
      }
      return resolve(drives);
    }

    if (process.platform !== 'win32') {
      return resolve([{ name: '/', path: '/', label: 'Root Filesystem', ...getDiskStatsGB('/') }]);
    }

    const psCmd =
      'Get-PSDrive -PSProvider FileSystem | Select-Object Name, Root, Description, Used, Free | ConvertTo-Json -Compress';
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psCmd],
      { timeout: 6000 },
      (err, stdout) => {
        if (!err && stdout) {
          try {
            const parsed = JSON.parse(stdout.trim());
            const list = Array.isArray(parsed) ? parsed : [parsed];
            const drives = list
              .filter((d) => d && d.Root)
              .map((d) => {
                const used = Number(d.Used) || 0;
                const free = Number(d.Free) || 0;
                const total = used + free;
                return {
                  name: `${d.Name}:`,
                  path: d.Root,
                  label: d.Description || 'Local Disk',
                  freeGB: total > 0 ? Number((free / 1073741824).toFixed(1)) : null,
                  totalGB: total > 0 ? Number((total / 1073741824).toFixed(1)) : null
                };
              });
            if (drives.length > 0) return resolve(drives);
          } catch {
            // fallback below
          }
        }

        // Fallback quick letter probe A-Z
        const fallback = [];
        for (let code = 67; code <= 90; code++) {
          const root = `${String.fromCharCode(code)}:\\`;
          if (fs.existsSync(root)) {
            fallback.push({ name: `${String.fromCharCode(code)}:`, path: root, label: 'Drive', freeGB: null, totalGB: null });
          }
        }
        resolve(fallback);
      }
    );
  });
}

/**
 * Lists subdirectories inside a given path (with quick video count preview) for the visual folder browser.
 */
async function browseDirectory(dirPath) {
  const resolved = path.resolve(dirPath);
  const parent = path.dirname(resolved) !== resolved ? path.dirname(resolved) : null;
  const folders = [];
  let videoCountHere = 0;

  const entries = await fs.promises.readdir(resolved, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name.toLowerCase())) continue;
      folders.push({
        name: entry.name,
        path: path.join(resolved, entry.name)
      });
    } else if (entry.isFile() && isVideoFile(entry.name)) {
      videoCountHere++;
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  return {
    currentPath: resolved,
    parentPath: parent,
    videoCountHere,
    folders
  };
}

/**
 * Opens native OS folder selection dialog (Windows FolderBrowserDialog or macOS Finder) if requested from local PC.
 */
function pickFolderNativeDialog() {
  return new Promise((resolve) => {
    if (process.platform === 'darwin') {
      const script = 'POSIX path of (choose folder with prompt "Select a Movies or TV Shows folder to add to Home Cineplex")';
      return execFile('osascript', ['-e', script], { timeout: 120000 }, (err, stdout) => {
        if (err || !stdout) return resolve(null);
        let picked = stdout.trim();
        if (picked.length > 1 && picked.endsWith('/')) picked = picked.slice(0, -1);
        resolve(picked && fs.existsSync(picked) ? picked : null);
      });
    }

    if (process.platform !== 'win32') return resolve(null);
    const psScript = `
      Add-Type -AssemblyName System.Windows.Forms
      $f = New-Object System.Windows.Forms.FolderBrowserDialog
      $f.Description = 'Select a Movies or TV Shows folder to add to Home Cineplex'
      $f.ShowNewFolderButton = $false
      $top = New-Object System.Windows.Forms.Form
      $top.TopMost = $true
      $res = $f.ShowDialog($top)
      if ($res -eq [System.Windows.Forms.DialogResult]::OK) {
        Write-Output $f.SelectedPath
      }
    `;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-Command', psScript],
      { timeout: 120000 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const picked = stdout.trim();
        resolve(picked && fs.existsSync(picked) ? picked : null);
      }
    );
  });
}

module.exports = {
  MediaScanner,
  listWindowsDrives,
  browseDirectory,
  pickFolderNativeDialog
};
