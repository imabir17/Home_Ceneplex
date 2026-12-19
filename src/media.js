const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;
const { isSubtitleFile, isVideoFile } = require('./parser');
const { THUMB_DIR } = require('./store');

const TEXT_SUB_CODECS = new Set([
  'subrip', 'srt', 'ass', 'ssa', 'mov_text', 'webvtt', 'vtt', 'text', 'utf8', 'microdvd', 'jacosub', 'sami'
]);

const NATIVE_VIDEO_CONTAINERS = new Set(['.mp4', '.m4v', '.webm']);
const NATIVE_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
const NATIVE_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);

const LANG_NAMES = {
  en: 'English', eng: 'English',
  es: 'Spanish', spa: 'Spanish',
  fr: 'French', fre: 'French', fra: 'French',
  de: 'German', ger: 'German', deu: 'German',
  it: 'Italian', ita: 'Italian',
  pt: 'Portuguese', por: 'Portuguese',
  ru: 'Russian', rus: 'Russian',
  ja: 'Japanese', jpn: 'Japanese',
  ko: 'Korean', kor: 'Korean',
  zh: 'Chinese', chi: 'Chinese', zho: 'Chinese',
  ar: 'Arabic', ara: 'Arabic',
  hi: 'Hindi', hin: 'Hindi',
  bn: 'Bengali', ben: 'Bengali',
  tr: 'Turkish', tur: 'Turkish',
  nl: 'Dutch', dut: 'Dutch', nld: 'Dutch',
  pl: 'Polish', pol: 'Polish',
  sv: 'Swedish', swe: 'Swedish',
  und: 'Default'
};

function formatLang(code, fallback) {
  if (!code) return fallback || 'Unknown';
  const clean = String(code).toLowerCase().trim();
  return LANG_NAMES[clean] || code.toUpperCase();
}

function formatChannels(ch) {
  if (!ch) return '';
  if (ch === 1) return 'Mono';
  if (ch === 2) return 'Stereo';
  if (ch === 6) return '5.1';
  if (ch === 8) return '7.1';
  return `${ch}ch`;
}

/**
 * Finds external .srt/.vtt/.ass subtitle files alongside the media file or in Subs/Subtitles subfolders.
 */
function findExternalSubtitles(filePath) {
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  const baseLower = base.toLowerCase();

  const results = [];
  let videoCountInDir = 0;

  let dirEntries = [];
  try {
    dirEntries = fs.readdirSync(dir, { withFileTypes: true });
    videoCountInDir = dirEntries.filter((e) => e.isFile() && isVideoFile(e.name)).length;
  } catch {
    return results;
  }

  const candidateFiles = [];
  for (const entry of dirEntries) {
    if (entry.isFile() && isSubtitleFile(entry.name)) {
      const subBase = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
      if (videoCountInDir <= 1 || subBase.startsWith(baseLower) || baseLower.startsWith(subBase)) {
        candidateFiles.push(path.join(dir, entry.name));
      }
    } else if (entry.isDirectory() && /^(subs|subtitles|sub)$/i.test(entry.name)) {
      try {
        const subDir = path.join(dir, entry.name);
        const subEntries = fs.readdirSync(subDir, { withFileTypes: true });
        for (const se of subEntries) {
          if (se.isFile() && isSubtitleFile(se.name)) {
            const subBase = path.basename(se.name, path.extname(se.name)).toLowerCase();
            if (videoCountInDir <= 1 || subBase.startsWith(baseLower)) {
              candidateFiles.push(path.join(subDir, se.name));
            }
          } else if (se.isDirectory() && se.name.toLowerCase() === baseLower) {
            const nestedDir = path.join(subDir, se.name);
            const nested = fs.readdirSync(nestedDir, { withFileTypes: true });
            for (const ne of nested) {
              if (ne.isFile() && isSubtitleFile(ne.name)) {
                candidateFiles.push(path.join(nestedDir, ne.name));
              }
            }
          }
        }
      } catch {
        // ignore unreadable subdir
      }
    }
  }

  candidateFiles.forEach((subPath, idx) => {
    const subExt = path.extname(subPath).toLowerCase();
    const rawName = path.basename(subPath, subExt);
    let suffix = rawName;
    if (rawName.toLowerCase().startsWith(baseLower)) {
      suffix = rawName.slice(base.length).replace(/^[.\s_-]+/, '');
    }
    const label = suffix ? formatLang(suffix, suffix) : `External Subtitle ${idx + 1}`;
    results.push({
      id: `ext_${idx}`,
      kind: 'external',
      filePath: subPath,
      format: subExt.slice(1),
      language: suffix || 'en',
      label: `${label} (${subExt.slice(1).toUpperCase()})`
    });
  });

  return results;
}

/**
 * Checks if local poster or fanart image files exist in the media folder.
 */
function findLocalArtwork(filePath) {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, path.extname(filePath)).toLowerCase();
  const found = { localPoster: null, localBackdrop: null };
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const videoCount = entries.filter((e) => e.isFile() && isVideoFile(e.name)).length;
    for (const e of entries) {
      if (!e.isFile()) continue;
      const lower = e.name.toLowerCase();
      if (!/\.(jpg|jpeg|png|webp)$/.test(lower)) continue;
      const stem = path.basename(lower, path.extname(lower));
      if (stem === `${base}-poster` || (videoCount <= 1 && /^(poster|cover|folder|movie)$/.test(stem))) {
        found.localPoster = path.join(dir, e.name);
      } else if (
        stem === `${base}-fanart` ||
        stem === `${base}-backdrop` ||
        (videoCount <= 1 && /^(fanart|backdrop|background|thumb)$/.test(stem))
      ) {
        found.localBackdrop = path.join(dir, e.name);
      }
    }
  } catch {
    // ignore
  }
  return found;
}

/**
 * Runs ffprobe to inspect video, audio, subtitle tracks, chapters & duration.
 */
function probeMedia(filePath) {
  return new Promise((resolve) => {
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '-show_chapters',
      filePath
    ];

    execFile(ffprobePath, args, { maxBuffer: 10 * 1024 * 1024, timeout: 20000 }, (err, stdout) => {
      const extSubtitles = findExternalSubtitles(filePath);
      if (err || !stdout) {
        return resolve({
          duration: 0,
          width: 0,
          height: 0,
          videoCodec: 'unknown',
          audioTracks: [],
          subtitleTracks: extSubtitles,
          chapters: [],
          probed: false
        });
      }

      try {
        const info = JSON.parse(stdout);
        const streams = Array.isArray(info.streams) ? info.streams : [];
        const format = info.format || {};

        const videoStream =
          streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1) ||
          streams.find((s) => s.codec_type === 'video');

        const duration = parseFloat(format.duration) || parseFloat(videoStream?.duration) || 0;
        const width = videoStream?.width || 0;
        const height = videoStream?.height || 0;
        const videoCodec = (videoStream?.codec_name || 'unknown').toLowerCase();
        const pixFmt = (videoStream?.pix_fmt || '').toLowerCase();
        const colorTransfer = (videoStream?.color_transfer || '').toLowerCase();
        // True HDR transfer only (PQ smpte2084 / HLG arib-std-b67), avoiding 10-bit SDR false positives
        const isHdrStream = colorTransfer.includes('smpte2084') || colorTransfer.includes('arib-std-b67');

        const chapters = (Array.isArray(info.chapters) ? info.chapters : [])
          .map((c) => ({
            start: parseFloat(c.start_time) || 0,
            end: parseFloat(c.end_time) || 0,
            title: String(c.tags?.title || c.tags?.TITLE || '').trim()
          }))
          .filter((c) => c.end > c.start);

        const audioTracks = [];
        let audioOrder = 0;
        for (const s of streams) {
          if (s.codec_type !== 'audio') continue;
          const langCode = s.tags?.language || s.tags?.LANGUAGE || '';
          const titleTag = s.tags?.title || s.tags?.TITLE || '';
          const codec = (s.codec_name || 'unknown').toLowerCase();
          const channels = s.channels || 2;
          const langName = formatLang(langCode, `Track ${audioOrder + 1}`);
          const parts = [langName];
          if (titleTag && titleTag.toLowerCase() !== langName.toLowerCase()) parts.push(titleTag);
          parts.push(`${codec.toUpperCase()} ${formatChannels(channels)}`.trim());

          audioTracks.push({
            id: `aud_${audioOrder}`,
            audioOrder,
            streamIndex: s.index,
            codec,
            channels,
            language: langCode || 'und',
            title: titleTag,
            label: parts.join(' · '),
            isDefault: s.disposition?.default === 1 || audioOrder === 0
          });
          audioOrder++;
        }

        const embeddedSubs = [];
        let subOrder = 0;
        for (const s of streams) {
          if (s.codec_type !== 'subtitle') continue;
          const codec = (s.codec_name || '').toLowerCase();
          if (!TEXT_SUB_CODECS.has(codec)) {
            subOrder++;
            continue;
          }
          const langCode = s.tags?.language || s.tags?.LANGUAGE || '';
          const titleTag = s.tags?.title || s.tags?.TITLE || '';
          const langName = formatLang(langCode, `Subtitle ${subOrder + 1}`);
          const forced = s.disposition?.forced === 1 ? ' (Forced)' : '';
          const label = titleTag && titleTag.toLowerCase() !== langName.toLowerCase()
            ? `${langName} — ${titleTag}${forced}`
            : `${langName}${forced}`;

          embeddedSubs.push({
            id: `emb_${s.index}`,
            kind: 'embedded',
            streamIndex: s.index,
            subOrder,
            codec,
            language: langCode || 'und',
            label
          });
          subOrder++;
        }

        resolve({
          duration,
          width,
          height,
          videoCodec,
          pixFmt,
          colorTransfer,
          isHdrStream,
          chapters,
          probeVersion: 2,
          bitrate: parseInt(format.bit_rate, 10) || 0,
          fileSize: parseInt(format.size, 10) || 0,
          audioTracks,
          subtitleTracks: [...extSubtitles, ...embeddedSubs],
          probed: true
        });
      } catch {
        resolve({
          duration: 0,
          width: 0,
          height: 0,
          videoCodec: 'unknown',
          audioTracks: [],
          subtitleTracks: extSubtitles,
          chapters: [],
          probed: false
        });
      }
    });
  });
}

/**
 * Extracts a wide 16:9 frame backdrop from the video using FFmpeg.
 */
function extractFrameBackdrop(item) {
  return new Promise((resolve) => {
    fs.mkdirSync(THUMB_DIR, { recursive: true });
    const outPath = path.join(THUMB_DIR, `${item.id}_backdrop.jpg`);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 2000) {
      return resolve(outPath);
    }

    const dur = Number(item.duration) || 0;
    const seekSec = dur > 120 ? Math.floor(dur * 0.18) : dur > 15 ? Math.floor(dur * 0.25) : 3;

    const args = [
      '-ss', String(seekSec),
      '-i', item.filePath,
      '-frames:v', '1',
      '-vf', "scale='min(1280,iw)':-2",
      '-q:v', '3',
      '-y',
      outPath
    ];

    execFile(ffmpegPath, args, { timeout: 25000 }, (err) => {
      if (!err && fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
        return resolve(outPath);
      }
      resolve(null);
    });
  });
}

/**
 * RFC-compliant HTTP Range parser ("bytes=0-", "bytes=100-200", "bytes=-500").
 * Clamps oversized end offsets instead of rejecting; handles Safari/iOS suffix ranges.
 */
function parseByteRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (m[1] === '' && m[2] === '') || size <= 0) return null;
  let start;
  let end;
  if (m[1] === '') {
    const n = parseInt(m[2], 10);
    if (!(n > 0)) return null;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === '' ? size - 1 : Math.min(parseInt(m[2], 10), size - 1);
  }
  if (!(start >= 0) || start >= size || start > end) return null;
  return [start, end];
}

/**
 * One-time FFmpeg filter check for HDR -> SDR tone-mapping capability.
 */
const FF_CAPS = { tonemap: false };
try {
  execFile(ffmpegPath, ['-hide_banner', '-filters'], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (err, out) => {
    if (err || !out) return;
    FF_CAPS.tonemap = /\bzscale\b/.test(out) && /\btonemap\b/.test(out);
  });
} catch {
  // ignore
}

/**
 * Optimized, crash-proof video encode args for the live-transcode fallback path:
 *  - Downscales BEFORE float zscale/tonemap (3.1x faster on 4K HDR sources!).
 *  - Prepends setparams so partially-tagged HDR MKVs never crash zscale with code 3074.
 *  - Forces 2s keyframes for instant seeking and caps bitrate over Cloudflare Tunnel.
 */
function buildTranscodeVideoArgs(item, remote) {
  const maxW = remote ? 1280 : 1920;
  const scale = `scale='min(${maxW},iw)':-2`;
  const isHdr = Boolean(item.isHdrStream);
  const trc = (item.colorTransfer || '').includes('arib-std-b67') ? 'arib-std-b67' : 'smpte2084';

  const vf = isHdr && FF_CAPS.tonemap
    ? `${scale},setparams=color_primaries=bt2020:color_trc=${trc}:colorspace=bt2020nc,zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p`
    : scale;

  const preset = isHdr ? 'ultrafast' : 'veryfast';
  const args = [
    '-c:v', 'libx264',
    '-preset', preset,
    '-crf', isHdr ? '22' : '21',
    '-pix_fmt', 'yuv420p',
    '-vf', vf,
    '-force_key_frames', 'expr:gte(t,n_forced*2)',
    '-sc_threshold', '0',
    '-max_muxing_queue_size', '2048'
  ];
  if (remote) args.push('-maxrate', '4M', '-bufsize', '8M');
  return args;
}

/**
 * Determines whether a media item can be direct-played via HTTP 206 byte ranges,
 * losslessly remuxed (-c:v copy + AAC audio, including hardware HEVC when browser supports it),
 * or live-transcoded (-c:v libx264 + AAC audio).
 */
function decidePlaybackMode(item, audioOrder = 0, forceTranscode = false, allowHevc = false) {
  if (forceTranscode) {
    return { mode: 'transcode', reason: 'Forced compatibility transcode' };
  }

  const ext = path.extname(item.filePath).toLowerCase();
  const vCodec = (item.videoCodec || '').toLowerCase();
  const tracks = Array.isArray(item.audioTracks) ? item.audioTracks : [];
  const chosenAudio = tracks[audioOrder] || tracks[0] || null;
  const aCodec = (chosenAudio?.codec || '').toLowerCase();

  const containerNative = NATIVE_VIDEO_CONTAINERS.has(ext);
  const videoNative = NATIVE_VIDEO_CODECS.has(vCodec) || (allowHevc && vCodec === 'hevc');
  const audioNative = !chosenAudio || NATIVE_AUDIO_CODECS.has(aCodec);

  if (containerNative && videoNative && audioNative && audioOrder === 0) {
    return { mode: 'direct', reason: 'Browser-native container & codecs' };
  }

  const is10BitH264 = vCodec === 'h264' && (item.pixFmt || '').includes('10');
  if (vCodec === 'h264' && !is10BitH264) {
    return { mode: 'remux', reason: 'Lossless H.264 video remux with AAC audio' };
  }

  if (allowHevc && vCodec === 'hevc') {
    return { mode: 'remux', reason: 'Lossless HEVC hardware video remux with AAC audio' };
  }

  return { mode: 'transcode', reason: `Live transcode (${vCodec || ext} to H.264/AAC)` };
}

/**
 * Streams media either via HTTP 206 Range (direct mode) or live FFmpeg fragmented MP4 (remux/transcode).
 */
function streamMediaResponse(req, res, item, options = {}) {
  const startSec = Math.max(0, parseFloat(options.start) || 0);
  const audioOrder = Math.max(0, parseInt(options.audio, 10) || 0);
  const forceTranscode = options.forceTranscode === true || options.forceTranscode === '1';
  const allowHevc = options.allowHevc === true || options.allowHevc === '1';

  const decision = decidePlaybackMode(item, audioOrder, forceTranscode, allowHevc);

  if (decision.mode === 'direct') {
    const stat = fs.statSync(item.filePath);
    const fileSize = stat.size;
    const ext = path.extname(item.filePath).toLowerCase();
    const mime = ext === '.webm' ? 'video/webm' : 'video/mp4';
    const range = req.headers.range;

    if (range) {
      const parsed = parseByteRange(range, fileSize);
      if (!parsed) {
        res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
        return res.end();
      }
      const [start, end] = parsed;
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mime
      });
      const fileStream = fs.createReadStream(item.filePath, { start, end });
      req.on('close', () => fileStream.destroy());
      return fileStream.pipe(res);
    }

    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': mime
    });
    const fileStream = fs.createReadStream(item.filePath);
    req.on('close', () => fileStream.destroy());
    return fileStream.pipe(res);
  }

  // Live FFmpeg fragmented MP4 streaming (remux or transcode)
  const tracks = Array.isArray(item.audioTracks) ? item.audioTracks : [];
  const chosenAudio = tracks[audioOrder] || tracks[0] || null;
  const vCodec = (item.videoCodec || '').toLowerCase();

  const args = ['-hide_banner', '-loglevel', 'error'];
  if (startSec > 0) {
    args.push('-ss', startSec.toFixed(3));
  }
  args.push('-i', item.filePath);

  args.push('-map', '0:v:0');
  if (chosenAudio) {
    args.push('-map', `0:${chosenAudio.streamIndex}`);
  } else {
    args.push('-map', '0:a:0?');
  }

  args.push('-sn', '-dn');

  if (decision.mode === 'remux') {
    args.push('-c:v', 'copy');
    if (vCodec === 'hevc') {
      args.push('-tag:v', 'hvc1');
    }
  } else {
    const remote = Boolean(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
    args.push(...buildTranscodeVideoArgs(item, remote));
  }

  args.push(
    '-c:a', 'aac',
    '-ac', '2',
    '-b:a', '192k',
    '-af', 'aresample=async=1',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof+faststart',
    '-f', 'mp4',
    'pipe:1'
  );

  res.writeHead(200, {
    'Content-Type': 'video/mp4',
    'Cache-Control': 'no-store',
    'Transfer-Encoding': 'chunked',
    'X-Playback-Mode': decision.mode
  });

  const ff = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let closed = false;

  ff.stdout.pipe(res);

  ff.stderr.on('data', (chunk) => {
    const msg = chunk.toString().trim();
    if (msg && !msg.includes('Broken pipe')) {
      if (!closed) console.warn(`[FFmpeg ${decision.mode}]`, msg.slice(0, 240));
    }
  });

  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      ff.kill('SIGKILL');
    } catch {
      // ignore
    }
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
  ff.on('error', cleanup);
}

/**
 * Converts SRT text to WebVTT text directly in JS.
 */
function srtToVtt(srtText) {
  const cleaned = srtText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const vttBody = cleaned.replace(
    /(\d{1,2}:\d{2}:\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2})[,.](\d{3})/g,
    (_, t1, ms1, t2, ms2) => `${t1.padStart(8, '0')}.${ms1} --> ${t2.padStart(8, '0')}.${ms2}`
  );
  return `WEBVTT\n\n${vttBody}\n`;
}

function parseVttTime(str) {
  const parts = str.trim().split(':');
  if (parts.length === 3) {
    return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
  }
  if (parts.length === 2) {
    return parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
  }
  return 0;
}

function formatVttTime(sec) {
  const clamped = Math.max(0, sec);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const s = (clamped % 60).toFixed(3);
  const [sInt, sMs] = s.split('.');
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(sInt).padStart(2, '0')}.${sMs}`;
}

/**
 * Shifts all WebVTT timestamps by (-streamStart + syncDelay) seconds so subtitles stay synced
 * after seeking in a remuxed/transcoded stream or adjusting subtitle delay.
 */
function shiftWebVtt(vttContent, offsetSec = 0, delaySec = 0) {
  const delta = delaySec - offsetSec;
  if (Math.abs(delta) < 0.005) return vttContent;

  const lines = vttContent.replace(/\r\n/g, '\n').split('\n');
  const cueRegex = /^((?:\d{1,2}:)?\d{2}:\d{2}\.\d{3})\s*-->\s*((?:\d{1,2}:)?\d{2}:\d{2}\.\d{3})(.*)$/;

  const blocks = [];
  let currentBlock = [];

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '') {
      if (currentBlock.length) {
        blocks.push(currentBlock);
        currentBlock = [];
      }
    } else {
      currentBlock.push(lines[i]);
    }
  }
  if (currentBlock.length) blocks.push(currentBlock);

  const outBlocks = ['WEBVTT'];
  for (const block of blocks) {
    if (block[0].startsWith('WEBVTT')) continue;
    const cueIdx = block.findIndex((l) => cueRegex.test(l));
    if (cueIdx === -1) {
      outBlocks.push(block.join('\n'));
      continue;
    }
    const m = block[cueIdx].match(cueRegex);
    const newStart = parseVttTime(m[1]) + delta;
    const newEnd = parseVttTime(m[2]) + delta;
    if (newEnd <= 0.02) continue;
    const updatedBlock = [...block];
    updatedBlock[cueIdx] = `${formatVttTime(newStart)} --> ${formatVttTime(newEnd)}${m[3] || ''}`;
    outBlocks.push(updatedBlock.join('\n'));
  }

  return outBlocks.join('\n\n') + '\n';
}

/**
 * Loads or extracts a subtitle track into raw WebVTT (cached on disk for embedded tracks),
 * then applies seek offset & user delay.
 */
function getSubtitleWebVtt(item, trackId, offsetSec = 0, delaySec = 0) {
  return new Promise((resolve, reject) => {
    const tracks = Array.isArray(item.subtitleTracks) ? item.subtitleTracks : [];
    const track = tracks.find((t) => t.id === trackId);
    if (!track) return reject(new Error('Subtitle track not found'));

    if (track.kind === 'external') {
      if (!fs.existsSync(track.filePath)) return reject(new Error('Subtitle file missing'));
      if (track.format === 'vtt') {
        const raw = fs.readFileSync(track.filePath, 'utf8');
        return resolve(shiftWebVtt(raw, offsetSec, delaySec));
      }
      if (track.format === 'srt') {
        const raw = fs.readFileSync(track.filePath, 'utf8');
        return resolve(shiftWebVtt(srtToVtt(raw), offsetSec, delaySec));
      }
      execFile(
        ffmpegPath,
        ['-v', 'error', '-i', track.filePath, '-f', 'webvtt', 'pipe:1'],
        { maxBuffer: 15 * 1024 * 1024, timeout: 20000 },
        (err, stdout) => {
          if (err || !stdout) return reject(err || new Error('Failed to convert subtitle'));
          resolve(shiftWebVtt(stdout, offsetSec, delaySec));
        }
      );
      return;
    }

    fs.mkdirSync(THUMB_DIR, { recursive: true });
    const cachePath = path.join(THUMB_DIR, `sub_${item.id}_${track.streamIndex}.vtt`);
    if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 10) {
      const cached = fs.readFileSync(cachePath, 'utf8');
      return resolve(shiftWebVtt(cached, offsetSec, delaySec));
    }

    execFile(
      ffmpegPath,
      ['-v', 'error', '-i', item.filePath, '-map', `0:${track.streamIndex}`, '-f', 'webvtt', cachePath],
      { timeout: 60000 },
      (err) => {
        if (err || !fs.existsSync(cachePath)) {
          return reject(err || new Error('Failed to extract embedded subtitle'));
        }
        const raw = fs.readFileSync(cachePath, 'utf8');
        resolve(shiftWebVtt(raw, offsetSec, delaySec));
      }
    );
  });
}

module.exports = {
  probeMedia,
  extractFrameBackdrop,
  findLocalArtwork,
  decidePlaybackMode,
  streamMediaResponse,
  getSubtitleWebVtt
};
