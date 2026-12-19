const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const THUMB_DIR = path.join(DATA_DIR, 'thumbnails');
const POSTER_DIR = path.join(DATA_DIR, 'artwork');
const DB_PATH = path.join(DATA_DIR, 'library.json');

function ensureDirs() {
  for (const dir of [DATA_DIR, THUMB_DIR, POSTER_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

const DEFAULT_STATE = {
  folders: [],
  settings: {
    tmdbApiKey: '',
    autoFetchMetadata: true,
    accessPin: '',
    requirePinOnLan: false,
    autoStartRemoteTunnel: false,
    cookieSecret: crypto.randomBytes(24).toString('hex'),
    port: 3400
  },
  items: {}
};

class LibraryStore {
  constructor() {
    ensureDirs();
    this.state = this._load();
    this._saveTimer = null;
    this._saving = false;
  }

  _load() {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw);
        return {
          folders: Array.isArray(parsed.folders) ? parsed.folders : [],
          settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
          items: parsed.items && typeof parsed.items === 'object' ? parsed.items : {}
        };
      }
    } catch (err) {
      console.error('[Store] Failed to load library.json, starting fresh:', err.message);
    }
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  saveNow() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      ensureDirs();
      const tmpPath = `${DB_PATH}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpPath, DB_PATH);
    } catch (err) {
      console.error('[Store] Failed to save library.json:', err.message);
    }
  }

  scheduleSave(delayMs = 400) {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, delayMs);
  }

  static makeId(filePath) {
    const normalized = path.resolve(filePath).toLowerCase();
    return crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 16);
  }

  getFolders() {
    return this.state.folders;
  }

  addFolder(folderPath, label) {
    const resolved = path.resolve(folderPath);
    const existing = this.state.folders.find(
      (f) => path.resolve(f.path).toLowerCase() === resolved.toLowerCase()
    );
    if (existing) return existing;
    const entry = {
      id: LibraryStore.makeId(resolved),
      path: resolved,
      label: label || path.basename(resolved) || resolved,
      addedAt: new Date().toISOString(),
      lastScannedAt: null
    };
    this.state.folders.push(entry);
    this.saveNow();
    return entry;
  }

  removeFolder(folderIdOrPath) {
    const targetFolder = this.state.folders.find(
      (f) =>
        f.id === folderIdOrPath ||
        path.resolve(f.path).toLowerCase() === String(folderIdOrPath).toLowerCase()
    );
    if (!targetFolder) return false;

    const prefix = path.resolve(targetFolder.path).toLowerCase();
    this.state.folders = this.state.folders.filter((f) => f.id !== targetFolder.id);

    // Remove items belonging only to removed folder (keep if covered by another remaining folder)
    const remainingPrefixes = this.state.folders.map((f) => path.resolve(f.path).toLowerCase());
    for (const [id, item] of Object.entries(this.state.items)) {
      const itemResolved = path.resolve(item.filePath).toLowerCase();
      const wasInRemoved =
        itemResolved === prefix || itemResolved.startsWith(prefix.endsWith('\\') ? prefix : prefix + '\\');
      const stillCovered = remainingPrefixes.some(
        (rem) => itemResolved === rem || itemResolved.startsWith(rem.endsWith('\\') ? rem : rem + '\\')
      );
      if (wasInRemoved && !stillCovered) {
        delete this.state.items[id];
      }
    }
    this.saveNow();
    return true;
  }

  getSettings() {
    return this.state.settings;
  }

  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.saveNow();
    return this.state.settings;
  }

  getAllItems() {
    return Object.values(this.state.items);
  }

  getItem(id) {
    return this.state.items[id] || null;
  }

  upsertItem(item) {
    const existing = this.state.items[item.id];
    if (existing) {
      this.state.items[item.id] = {
        ...existing,
        ...item,
        progress: existing.progress || item.progress || { position: 0, duration: item.duration || 0, completed: false, updatedAt: null },
        watchlist: typeof existing.watchlist === 'boolean' ? existing.watchlist : false,
        favorite: typeof existing.favorite === 'boolean' ? existing.favorite : false,
        customMatch: existing.customMatch || false
      };
    } else {
      this.state.items[item.id] = {
        progress: { position: 0, duration: item.duration || 0, completed: false, updatedAt: null },
        watchlist: false,
        favorite: false,
        customMatch: false,
        ...item
      };
    }
    this.scheduleSave();
    return this.state.items[item.id];
  }

  patchItem(id, patch) {
    const existing = this.state.items[id];
    if (!existing) return null;
    this.state.items[id] = { ...existing, ...patch };
    this.scheduleSave();
    return this.state.items[id];
  }

  updateProgress(id, position, duration) {
    const item = this.state.items[id];
    if (!item) return null;
    const dur = Number(duration) || Number(item.duration) || 0;
    const pos = Math.max(0, Number(position) || 0);
    const ratio = dur > 0 ? pos / dur : 0;
    const completed = ratio >= 0.92;
    item.progress = {
      position: completed ? 0 : pos,
      lastPosition: pos,
      duration: dur || item.progress?.duration || 0,
      ratio: Math.min(1, ratio),
      completed,
      watchCount: (item.progress?.watchCount || 0) + (completed && !item.progress?.completed ? 1 : 0),
      updatedAt: new Date().toISOString()
    };
    if (dur > 0 && !item.duration) {
      item.duration = dur;
    }
    this.scheduleSave();
    return item.progress;
  }

  pruneMissingFiles() {
    let removed = 0;
    for (const [id, item] of Object.entries(this.state.items)) {
      if (!fs.existsSync(item.filePath)) {
        delete this.state.items[id];
        removed++;
      }
    }
    if (removed > 0) this.saveNow();
    return removed;
  }
}

module.exports = {
  LibraryStore,
  DATA_DIR,
  THUMB_DIR,
  POSTER_DIR
};
