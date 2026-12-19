const path = require('path');

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.mkv', '.avi', '.m4v', '.mov', '.webm', '.wmv', '.flv', '.ts', '.m2ts', '.mpg', '.mpeg', '.ogv'
]);

const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt', '.ass', '.ssa']);

const JUNK_TOKENS_REGEX = /\b(2160p|1080p|720p|480p|4k|uhd|hdr|hdr10|hdr10plus|dolby\.?vision|dv|bluray|blu-ray|bdrip|brrip|web-dl|webdl|webrip|hdrip|dvdrip|hdtv|remux|proper|repack|extended|unrated|directors\.?cut|theatrical|imax|x264|x265|h\.?264|h\.?265|hevc|avc|av1|xvid|divx|10bit|8bit|aac|aac5\.?1|ac3|eac3|ddp5\.?1|dd5\.?1|dts|dts-hd|truehd|atmos|flac|mp3|dual\.?audio|multi|subs|subbed|dubbed|yify|yts|rarbg|tigole|qxr|psa|galaxy|etrg|evo|sparks|amiable|ntb|flux)\b/gi;

function isVideoFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!VIDEO_EXTENSIONS.has(ext)) return false;
  const base = path.basename(filePath).toLowerCase();
  // Skip tiny sample files or macOS resource forks
  if (base.startsWith('._') || base === 'sample.mkv' || base === 'sample.mp4' || /\bsample\b/i.test(base) && base.length < 22) {
    return false;
  }
  return true;
}

function isSubtitleFile(filePath) {
  return SUBTITLE_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function cleanTitleText(raw) {
  if (!raw) return '';
  let s = raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/[._]+/g, ' ');

  // Remove trailing release group like -RARBG or -YTS.MX
  s = s.replace(/-[A-Za-z0-9.]+$/, ' ');
  s = s.replace(JUNK_TOKENS_REGEX, ' ');
  // Clean empty parens
  s = s.replace(/\(\s*\)/g, ' ');
  s = s.replace(/[-–—]+$/g, ' ');
  s = s.replace(/\s{2,}/g, ' ').trim();
  // Title-case if all lowercase
  if (s && s === s.toLowerCase()) {
    s = s.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return s;
}

function detectQualityBadge(rawName) {
  if (/\b(2160p|4k|uhd)\b/i.test(rawName)) return '4K';
  if (/\b1080p\b/i.test(rawName)) return '1080p';
  if (/\b720p\b/i.test(rawName)) return '720p';
  return null;
}

function detectHdr(rawName) {
  return /\b(hdr|hdr10|dolby\.?vision)\b/i.test(rawName);
}

/**
 * Parses a video file path into structured movie or TV episode info.
 */
function parseMediaFilename(filePath) {
  const ext = path.extname(filePath);
  const rawBase = path.basename(filePath, ext);
  const parentDir = path.basename(path.dirname(filePath));
  const grandParentDir = path.basename(path.dirname(path.dirname(filePath)));

  const qualityBadge = detectQualityBadge(rawBase) || detectQualityBadge(parentDir);
  const isHdr = detectHdr(rawBase) || detectHdr(parentDir);
  const tmdbTag = (rawBase + ' ' + parentDir).match(/[\[{]tmdb[-=](\d+)[\]}]/i);
  const imdbTag = (rawBase + ' ' + parentDir).match(/[\[{]imdb[-=](tt\d+)[\]}]/i);
  const tmdbId = tmdbTag ? tmdbTag[1] : null;
  const imdbId = imdbTag ? imdbTag[1] : null;

  // Check TV Episode patterns: S01E02, s1e02, 1x02, Season 1 Episode 2
  let tvMatch =
    rawBase.match(/^(.*?)[.\s_-]*[Ss](\d{1,2})[.\s_-]*[Ee](\d{1,3})(?:[Ee-]?\d{1,3})?(.*)$/) ||
    rawBase.match(/^(.*?)[.\s_-]*(\d{1,2})x(\d{2,3})\b(.*)$/i) ||
    rawBase.match(/^(.*?)[.\s_-]*Season\s*(\d{1,2})\s*Episode\s*(\d{1,3})(.*)$/i);

  if (tvMatch) {
    let rawShow = tvMatch[1];
    const season = parseInt(tvMatch[2], 10);
    const episode = parseInt(tvMatch[3], 10);
    const remainder = tvMatch[4] || '';

    // If filename started directly with S01E02, infer show name from parent or grandparent directory
    if (!rawShow || cleanTitleText(rawShow).length < 2) {
      if (/^season\s*\d+/i.test(parentDir) || /^s\d+$/i.test(parentDir)) {
        rawShow = grandParentDir;
      } else {
        rawShow = parentDir;
      }
    }

    // Extract optional year from show name
    const yearMatch = rawShow.match(/\b(19[2-9]\d|20[0-3]\d)\b/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    if (yearMatch) {
      rawShow = rawShow.slice(0, yearMatch.index);
    }

    const seriesTitle = cleanTitleText(rawShow) || cleanTitleText(parentDir) || 'Unknown Series';
    // Try to extract episode title from remainder before quality tags
    let epStub = remainder.split(/\b(2160p|1080p|720p|480p|4k|web-dl|webrip|bluray|hdtv|x264|x265|hevc)\b/i)[0] || '';
    epStub = cleanTitleText(epStub.replace(/^[-.\s_]+/, ''));

    return {
      type: 'episode',
      title: epStub || `Episode ${episode}`,
      seriesTitle,
      season,
      episode,
      year,
      qualityBadge,
      isHdr,
      rawName: rawBase
    };
  }

  // Also check if parent folder is "Season X" and filename has E02 or 02 - Title
  const seasonFolderMatch = parentDir.match(/^Season\s*(\d{1,2})/i);
  const looseEpMatch = seasonFolderMatch && rawBase.match(/^(?:[Ee]p?(?:isode)?\s*)?(\d{1,3})\b[-.\s_]*(.*)$/);
  if (seasonFolderMatch && looseEpMatch) {
    const season = parseInt(seasonFolderMatch[1], 10);
    const episode = parseInt(looseEpMatch[1], 10);
    const seriesTitle = cleanTitleText(grandParentDir) || 'Unknown Series';
    let epStub = looseEpMatch[2].split(/\b(2160p|1080p|720p|480p|4k|web-dl|webrip|bluray|hdtv|x264|x265|hevc)\b/i)[0] || '';
    epStub = cleanTitleText(epStub);
    return {
      type: 'episode',
      title: epStub || `Episode ${episode}`,
      seriesTitle,
      season,
      episode,
      year: null,
      qualityBadge,
      isHdr,
      rawName: rawBase
    };
  }

  // Movie parsing: find release year (usually last 4-digit year before resolution/codec tokens)
  let working = rawBase.replace(/\[[^\]]*\]/g, ' ');
  // Look for year like (2023) or .2023.
  const yearMatches = [...working.matchAll(/(?:^|[.\s_(-])(19[2-9]\d|20[0-3]\d)(?:$|[.\s_)-])/g)];
  let year = null;
  let titlePart = working;

  if (yearMatches.length > 0) {
    // Pick the first year that isn't at index 0 (so "2001 A Space Odyssey (1968)" picks 1968, and "1917 (2019)" picks 2019!)
    let chosen = yearMatches.find((m) => m.index > 1) || (yearMatches.length > 1 ? yearMatches[1] : null);
    if (!chosen && yearMatches[0].index > 0) {
      chosen = yearMatches[0];
    }
    if (chosen) {
      year = parseInt(chosen[1], 10);
      titlePart = working.slice(0, chosen.index);
    }
  }

  // If no year cut off the junk, cut at the first resolution/source token
  const cutoffMatch = titlePart.match(/\b(2160p|1080p|720p|480p|4k|uhd|hdr|bluray|blu-ray|bdrip|brrip|web-dl|webdl|webrip|hdrip|dvdrip|hdtv|remux|x264|x265|hevc)\b/i);
  if (cutoffMatch && cutoffMatch.index > 1) {
    titlePart = titlePart.slice(0, cutoffMatch.index);
  }

  let title = cleanTitleText(titlePart);
  // Fallback if filename was something generic like "movie.mkv" inside "Inception (2010)/movie.mkv"
  if (!title || /^(movie|video|film|stream|full)$/i.test(title)) {
    const parentYear = parentDir.match(/\b(19[2-9]\d|20[0-3]\d)\b/);
    if (parentYear && !year) year = parseInt(parentYear[1], 10);
    const parentClean = cleanTitleText(parentYear ? parentDir.slice(0, parentYear.index) : parentDir);
    if (parentClean && parentClean.length > 1) {
      title = parentClean;
    }
  }

  return {
    type: 'movie',
    title: title || rawBase,
    seriesTitle: null,
    season: null,
    episode: null,
    year,
    qualityBadge,
    isHdr,
    tmdbId,
    imdbId,
    rawName: rawBase
  };
}

module.exports = {
  isVideoFile,
  isSubtitleFile,
  parseMediaFilename,
  cleanTitleText,
  VIDEO_EXTENSIONS,
  SUBTITLE_EXTENSIONS
};
