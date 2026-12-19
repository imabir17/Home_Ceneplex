const TMDB_GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi',
  10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
  10759: 'Action & Adventure', 10765: 'Sci-Fi & Fantasy', 10768: 'War & Politics'
};

const GENRE_PATTERNS = [
  [/\b(science fiction|sci-fi|cyberpunk|dystopian|space opera)\b/i, 'Sci-Fi'],
  [/\b(action|martial arts|superhero|heist)\b/i, 'Action'],
  [/\b(adventure|swashbuckler|survival)\b/i, 'Adventure'],
  [/\b(animated|animation|anime|computer-animated)\b/i, 'Animation'],
  [/\b(comedy|comedic|satire|satirical|rom-com|slapstick)\b/i, 'Comedy'],
  [/\b(thriller|psychological|suspense)\b/i, 'Thriller'],
  [/\b(horror|slasher|supernatural horror|zombie)\b/i, 'Horror'],
  [/\b(crime|gangster|noir|detective|police)\b/i, 'Crime'],
  [/\b(mystery|whodunit)\b/i, 'Mystery'],
  [/\b(fantasy|magical|fairy tale)\b/i, 'Fantasy'],
  [/\b(romance|romantic)\b/i, 'Romance'],
  [/\b(documentary)\b/i, 'Documentary'],
  [/\b(biographical|biopic|historical)\b/i, 'History'],
  [/\b(drama|dramatic)\b/i, 'Drama']
];

const tvSeriesCache = new Map();

function stripHtml(html) {
  if (!html) return '';
  return String(html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function normalizeStr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreTitleMatch(queryTitle, queryYear, candidateTitle, candidateYear) {
  const q = normalizeStr(queryTitle);
  const c = normalizeStr(candidateTitle);
  if (!q || !c) return 0;

  let score = 0;
  if (q === c) {
    score += 100;
  } else if (c.startsWith(q) || q.startsWith(c)) {
    score += 75;
  } else if (c.includes(q) || q.includes(c)) {
    score += 55;
  } else {
    const qWords = q.split(' ');
    const cWords = new Set(c.split(' '));
    const hits = qWords.filter((w) => cWords.has(w)).length;
    score += Math.round((hits / Math.max(1, qWords.length)) * 50);
  }

  if (queryYear && candidateYear) {
    const diff = Math.abs(Number(queryYear) - Number(candidateYear));
    if (diff === 0) score += 45;
    else if (diff === 1) score += 25;
    else if (diff > 3) score -= 25;
  }

  return score;
}

function optimizeImdbPoster(url) {
  if (!url) return null;
  return url.replace(/\._V1_.*\.(jpg|png)$/i, '._V1_QL85_UX780_.$1');
}

function inferGenresFromSummary(summary) {
  if (!summary) return [];
  const firstSentence = summary.slice(0, 260);
  const genres = [];
  for (const [re, label] of GENRE_PATTERNS) {
    if (re.test(firstSentence) && !genres.includes(label)) {
      genres.push(label);
      if (genres.length >= 3) break;
    }
  }
  return genres;
}

function inferDirectorFromSummary(summary) {
  if (!summary) return null;
  const m = summary.match(/directed by ([A-Z][A-Za-z.'\- ]+?)(?:,|\.| and written| from a| who | starring| with )/i);
  return m ? m[1].trim() : null;
}

async function fetchJson(url, timeoutMs = 9000, extraHeaders = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'HomeCineplex/2.1 (LocalCinemaApp)', ...extraHeaders }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Supports BOTH the 32-char TMDB API Key (v3) AND the long eyJ... Read Access Token (v4 Bearer).
 */
async function fetchTmdbJson(apiPath, credential) {
  const token = String(credential || '').trim().replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const isBearer = token.startsWith('eyJ') || token.length > 60;
  const sep = apiPath.includes('?') ? '&' : '?';
  const url = isBearer
    ? `https://api.themoviedb.org/3${apiPath}`
    : `https://api.themoviedb.org/3${apiPath}${sep}api_key=${encodeURIComponent(token)}`;
  const headers = isBearer ? { Authorization: `Bearer ${token}` } : {};
  return fetchJson(url, 9000, headers);
}

/**
 * Resolves exact Wikipedia plot synopsis from an IMDb tt-ID via Wikidata P345.
 */
async function fetchPlotByImdbId(imdbId, fallbackTitle, fallbackYear) {
  try {
    if (imdbId && /^tt\d+$/.test(imdbId)) {
      const wdSearch = await fetchJson(
        `https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=haswbstatement:P345=${imdbId}&format=json`
      );
      const qid = wdSearch?.query?.search?.[0]?.title;
      if (qid) {
        const entityRes = await fetchJson(
          `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=sitelinks&sitefilter=enwiki&format=json`
        );
        const wikiTitle = entityRes?.entities?.[qid]?.sitelinks?.enwiki?.title;
        if (wikiTitle) {
          const sum = await fetchJson(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle.replace(/ /g, '_'))}`
          );
          if (sum?.extract) return sum.extract;
        }
      }
    }

    if (fallbackTitle) {
      const q = encodeURIComponent(`${fallbackTitle} ${fallbackYear || ''} film`.trim());
      const ws = await fetchJson(
        `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&srsearch=${q}`
      );
      const title = ws?.query?.search?.[0]?.title;
      if (title) {
        const sum = await fetchJson(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`
        );
        if (sum?.extract) return sum.extract;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

/**
 * Fetches Movie or TV metadata via TMDB if an API key is configured.
 */
async function fetchFromTmdb(parsed, tmdbApiKey) {
  if (!tmdbApiKey) return null;
  const isEp = parsed.type === 'episode';
  const endpoint = isEp ? 'tv' : 'movie';

  let best = null;
  if (!isEp && parsed.tmdbId) {
    best = await fetchTmdbJson(`/movie/${encodeURIComponent(parsed.tmdbId)}`, tmdbApiKey);
  }
  if (!best) {
    const query = encodeURIComponent(isEp ? parsed.seriesTitle : parsed.title);
    const yearParam = !isEp && parsed.year ? `&year=${parsed.year}` : '';
    const data = await fetchTmdbJson(`/search/${endpoint}?query=${query}${yearParam}`, tmdbApiKey);
    if (!data || !Array.isArray(data.results) || data.results.length === 0) return null;

    best = data.results[0];
    let bestScore = -999;
    for (const r of data.results.slice(0, 6)) {
      const rTitle = r.title || r.name || '';
      const rYear = (r.release_date || r.first_air_date || '').slice(0, 4);
      const sc = scoreTitleMatch(isEp ? parsed.seriesTitle : parsed.title, parsed.year, rTitle, rYear);
      if (sc > bestScore) {
        bestScore = sc;
        best = r;
      }
    }
  }

  const genres = (best.genre_ids || []).map((id) => TMDB_GENRES[id]).filter(Boolean);
  const posterUrl = best.poster_path ? `https://image.tmdb.org/t/p/w780${best.poster_path}` : null;
  const backdropUrl = best.backdrop_path ? `https://image.tmdb.org/t/p/original${best.backdrop_path}` : null;
  const releaseYear = parseInt((best.release_date || best.first_air_date || '').slice(0, 4), 10) || parsed.year || null;

  if (isEp && parsed.season != null && parsed.episode != null) {
    const tvCacheKey = `tmdb:tv:credits:${best.id}`;
    let showDetail = tvSeriesCache.get(tvCacheKey);
    if (showDetail === undefined) {
      showDetail = await fetchTmdbJson(`/tv/${best.id}?append_to_response=credits`, tmdbApiKey);
      tvSeriesCache.set(tvCacheKey, showDetail || null);
    }
    const epData = await fetchTmdbJson(`/tv/${best.id}/season/${parsed.season}/episode/${parsed.episode}`, tmdbApiKey);
    const people = [];
    for (const cr of (showDetail?.created_by || []).slice(0, 2)) {
      people.push({
        name: cr.name,
        role: 'Creator',
        photoUrl: cr.profile_path ? `https://image.tmdb.org/t/p/w185${cr.profile_path}` : null
      });
    }
    for (const c of (showDetail?.credits?.cast || []).slice(0, 30)) {
      if (!people.some((p) => p.name === c.name)) {
        people.push({
          name: c.name,
          role: c.character || 'Cast',
          photoUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null
        });
      }
    }
    return {
      source: 'tmdb',
      externalId: `tmdb:tv:${best.id}`,
      seriesTitle: best.name || parsed.seriesTitle,
      title: epData?.name || parsed.title,
      overview: epData?.overview || best.overview || '',
      seriesOverview: best.overview || '',
      posterUrl,
      backdropUrl: epData?.still_path ? `https://image.tmdb.org/t/p/w1280${epData.still_path}` : backdropUrl,
      seriesBackdropUrl: backdropUrl,
      year: releaseYear,
      rating: best.vote_average ? Number(best.vote_average.toFixed(1)) : null,
      cast: (showDetail?.credits?.cast || []).slice(0, 10).map((c) => c.name),
      people,
      genres
    };
  }

  const detail = await fetchTmdbJson(`/movie/${best.id}?append_to_response=credits,release_dates,videos`, tmdbApiKey);
  const dirEntries = (detail?.credits?.crew || []).filter((c) => c.job === 'Director');
  const director = dirEntries.map((d) => d.name).join(', ') || null;
  const castEntries = (detail?.credits?.cast || []).slice(0, 30);
  const cast = castEntries.map((c) => c.name);
  const people = [];
  for (const dirEntry of dirEntries) {
    if (!people.some((p) => p.name === dirEntry.name)) {
      people.push({
        name: dirEntry.name,
        role: 'Director',
        photoUrl: dirEntry.profile_path ? `https://image.tmdb.org/t/p/w185${dirEntry.profile_path}` : null
      });
    }
  }
  for (const c of castEntries) {
    if (!people.some((p) => p.name === c.name)) {
      people.push({
        name: c.name,
        role: c.character || 'Cast',
        photoUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null
      });
    }
  }
  const usRel = detail?.release_dates?.results?.find((r) => r.iso_3166_1 === 'US');
  const contentRating = usRel?.release_dates?.find((d) => d.certification)?.certification || null;
  const videos = detail?.videos?.results || [];
  const ytTrailer =
    videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ||
    videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer') ||
    videos.find((v) => v.site === 'YouTube' && v.type === 'Teaser');

  return {
    source: 'tmdb',
    externalId: `tmdb:movie:${best.id}`,
    title: best.title || parsed.title,
    tagline: detail?.tagline || '',
    overview: best.overview || detail?.overview || '',
    posterUrl,
    backdropUrl,
    year: releaseYear,
    rating: best.vote_average ? Number(best.vote_average.toFixed(1)) : null,
    contentRating,
    director,
    cast,
    people,
    trailerUrl: ytTrailer ? `https://www.youtube-nocookie.com/embed/${ytTrailer.key}` : null,
    genres: detail?.genres?.map((g) => g.name) || genres
  };
}

/**
 * Zero-key global movie metadata fetcher powered by IMDb CDN + Wikidata/Wikipedia summary.
 */
async function fetchMovieZeroConfig(parsed) {
  const cleanQuery = encodeURIComponent(parsed.title.slice(0, 60));
  const data = await fetchJson(`https://v3.sg.media-imdb.com/suggestion/x/${cleanQuery}.json`);
  const candidates = (data?.d || []).filter((x) => x.id && x.id.startsWith('tt'));
  if (!candidates.length) return null;

  let best = null;
  let bestScore = -999;
  for (const c of candidates) {
    // Prefer movies over TV series when matching a movie file
    const typeBonus = /feature|movie|video/i.test(c.q || c.qid || '') ? 18 : /tv/i.test(c.q || '') ? -15 : 0;
    const sc = scoreTitleMatch(parsed.title, parsed.year, c.l, c.y) + typeBonus;
    if (sc > bestScore) {
      bestScore = sc;
      best = c;
    }
  }

  if (!best || bestScore < 35) return null;

  const overview = await fetchPlotByImdbId(best.id, best.l, best.y);
  const genres = inferGenresFromSummary(overview);
  const director = inferDirectorFromSummary(overview);
  const cast = best.s ? best.s.split(',').map((s) => s.trim()).filter(Boolean) : [];

  return {
    source: 'imdb',
    externalId: best.id,
    title: best.l || parsed.title,
    overview,
    posterUrl: optimizeImdbPoster(best.i?.imageUrl),
    backdropUrl: null, // Paired with authentic 16:9 FFmpeg cinema frame backdrop from the film!
    year: best.y || parsed.year,
    director,
    cast,
    genres
  };
}

/**
 * Zero-key TV series & episode metadata fetcher powered by TVMaze API.
 */
async function fetchTvFromTvMaze(parsed) {
  const cacheKey = normalizeStr(parsed.seriesTitle);
  let showData = tvSeriesCache.get(cacheKey);

  if (showData === undefined) {
    const q = encodeURIComponent(parsed.seriesTitle);
    showData = await fetchJson(`https://api.tvmaze.com/singlesearch/shows?q=${q}&embed[]=episodes&embed[]=cast`);
    tvSeriesCache.set(cacheKey, showData || null);
  }

  if (!showData) return null;

  const episodes = showData._embedded?.episodes || [];
  const castRaw = showData._embedded?.cast || [];
  const people = [];
  for (const c of castRaw.slice(0, 12)) {
    if (c.person?.name && !people.some((p) => p.name === c.person.name)) {
      people.push({
        name: c.person.name,
        role: c.character?.name || 'Cast',
        photoUrl: c.person.image?.medium || c.person.image?.original || null
      });
    }
  }
  const epMatch = episodes.find(
    (e) => Number(e.season) === Number(parsed.season) && Number(e.number) === Number(parsed.episode)
  );

  const showPoster = showData.image?.original || showData.image?.medium || null;
  const epStill = epMatch?.image?.original || epMatch?.image?.medium || null;
  const year = showData.premiered ? parseInt(showData.premiered.slice(0, 4), 10) : parsed.year;
  const network = showData.webChannel?.name || showData.network?.name || null;

  return {
    source: 'tvmaze',
    externalId: `tvmaze:${showData.id}`,
    seriesTitle: showData.name || parsed.seriesTitle,
    title: epMatch?.name || parsed.title,
    overview: stripHtml(epMatch?.summary) || stripHtml(showData.summary) || '',
    seriesOverview: stripHtml(showData.summary) || '',
    posterUrl: showPoster,
    backdropUrl: epStill || null,
    year,
    rating: showData.rating?.average || null,
    network,
    cast: people.map((p) => p.name),
    people,
    genres: Array.isArray(showData.genres) ? showData.genres : []
  };
}

/**
 * Unified auto-metadata resolver.
 */
async function fetchAutoMetadata(parsed, settings = {}) {
  if (settings.tmdbApiKey) {
    const tmdb = await fetchFromTmdb(parsed, settings.tmdbApiKey);
    if (tmdb) return tmdb;
  }
  if (parsed.type === 'episode') {
    return await fetchTvFromTvMaze(parsed);
  }
  return await fetchMovieZeroConfig(parsed);
}

/**
 * Interactive search for "Fix Match" modal in UI.
 */
async function searchMetadataCandidates(query, type = 'movie', settings = {}) {
  const results = [];
  if (!query || !query.trim()) return results;
  const q = encodeURIComponent(query.trim());

  if (settings.tmdbApiKey) {
    const endpoint = type === 'episode' || type === 'tv' ? 'tv' : 'movie';
    const data = await fetchTmdbJson(`/search/${endpoint}?query=${q}`, settings.tmdbApiKey);
    if (data?.results) {
      for (const r of data.results.slice(0, 10)) {
        results.push({
          source: 'tmdb',
          externalId: `tmdb:${endpoint}:${r.id}`,
          title: r.title || r.name,
          year: parseInt((r.release_date || r.first_air_date || '').slice(0, 4), 10) || null,
          overview: r.overview || '',
          posterUrl: r.poster_path ? `https://image.tmdb.org/t/p/w780${r.poster_path}` : null,
          backdropUrl: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : null,
          rating: r.vote_average ? Number(r.vote_average.toFixed(1)) : null,
          genres: (r.genre_ids || []).map((id) => TMDB_GENRES[id]).filter(Boolean)
        });
      }
      if (results.length) return results;
    }
  }

  if (type === 'episode' || type === 'tv') {
    const data = await fetchJson(`https://api.tvmaze.com/search/shows?q=${q}`);
    if (Array.isArray(data)) {
      for (const row of data.slice(0, 10)) {
        const s = row.show;
        if (!s) continue;
        results.push({
          source: 'tvmaze',
          externalId: `tvmaze:${s.id}`,
          title: s.name,
          seriesTitle: s.name,
          year: s.premiered ? parseInt(s.premiered.slice(0, 4), 10) : null,
          overview: stripHtml(s.summary),
          posterUrl: s.image?.original || s.image?.medium || null,
          backdropUrl: null,
          rating: s.rating?.average || null,
          genres: s.genres || []
        });
      }
    }
    return results;
  }

  const data = await fetchJson(`https://v3.sg.media-imdb.com/suggestion/x/${q}.json`);
  const list = (data?.d || []).filter((x) => x.id && x.id.startsWith('tt')).slice(0, 8);
  await Promise.all(
    list.map(async (c) => {
      const overview = await fetchPlotByImdbId(c.id, c.l, c.y);
      results.push({
        source: 'imdb',
        externalId: c.id,
        title: c.l,
        year: c.y || null,
        overview: overview || (c.s ? `Starring ${c.s}` : ''),
        posterUrl: optimizeImdbPoster(c.i?.imageUrl),
        backdropUrl: null,
        director: inferDirectorFromSummary(overview),
        genres: inferGenresFromSummary(overview)
      });
    })
  );
  return results;
}

/**
 * On-demand cast & crew photo enrichment for already-scanned items.
 * Uses TMDB credits if configured, TVMaze cast for TV shows, or Wikipedia portraits as zero-key fallback.
 */
async function fetchCreditsForItem(item, settings = {}) {
  if (!item) return null;

  // 1) TMDB credits (fast single call!)
  if (settings.tmdbApiKey) {
    const isEp = item.type === 'episode';
    let tmdbId = null;
    const extMatch = String(item.externalId || '').match(/^tmdb:(?:movie|tv):(\d+)$/);
    if (extMatch) {
      tmdbId = extMatch[1];
    } else {
      const q = encodeURIComponent(isEp ? (item.seriesTitle || item.title) : item.title);
      const yr = !isEp && item.year ? `&year=${item.year}` : '';
      const search = await fetchTmdbJson(`/search/${isEp ? 'tv' : 'movie'}?query=${q}${yr}`, settings.tmdbApiKey);
      tmdbId = search?.results?.[0]?.id || null;
    }

    if (tmdbId) {
      const endpoint = isEp ? 'tv' : 'movie';
      const detail = await fetchTmdbJson(`/${endpoint}/${tmdbId}?append_to_response=credits,videos`, settings.tmdbApiKey);
      if (detail?.credits) {
        const people = [];
        if (!isEp) {
          const dirs = (detail.credits.crew || []).filter((c) => c.job === 'Director');
          for (const dir of dirs) {
            if (!people.some((p) => p.name === dir.name)) {
              people.push({
                name: dir.name,
                role: 'Director',
                photoUrl: dir.profile_path ? `https://image.tmdb.org/t/p/w185${dir.profile_path}` : null
              });
            }
          }
        } else {
          for (const cr of (detail.created_by || []).slice(0, 3)) {
            people.push({
              name: cr.name,
              role: 'Creator',
              photoUrl: cr.profile_path ? `https://image.tmdb.org/t/p/w185${cr.profile_path}` : null
            });
          }
        }
        for (const c of (detail.credits.cast || []).slice(0, 30)) {
          if (!people.some((p) => p.name === c.name)) {
            people.push({
              name: c.name,
              role: c.character || 'Cast',
              photoUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null
            });
          }
        }
        const videos = detail?.videos?.results || [];
        const yt =
          videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer' && v.official) ||
          videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer');

        const dirNames = people.filter((p) => p.role === 'Director').map((p) => p.name).join(', ');
        return {
          people,
          cast: (detail.credits.cast || []).slice(0, 20).map((c) => c.name),
          director: dirNames || item.director,
          trailerUrl: item.trailerUrl || (yt ? `https://www.youtube-nocookie.com/embed/${yt.key}` : null)
        };
      }
    }
  }

  // 2) TVMaze cast for TV episodes (zero-key)
  if (item.type === 'episode' && item.seriesTitle) {
    const q = encodeURIComponent(item.seriesTitle);
    const showData = await fetchJson(`https://api.tvmaze.com/singlesearch/shows?q=${q}&embed=cast`);
    const castRaw = showData?._embedded?.cast || [];
    if (castRaw.length) {
      const people = castRaw.slice(0, 30).map((c) => ({
        name: c.person?.name,
        role: c.character?.name || 'Cast',
        photoUrl: c.person?.image?.medium || c.person?.image?.original || null
      })).filter((p) => p.name);
      return { people, cast: people.map((p) => p.name) };
    }
  }

  // 3) Zero-key Wikipedia headshot lookup for existing director + cast names
  const names = [];
  if (item.director) names.push({ name: item.director, role: 'Director' });
  for (const actor of (item.cast || []).slice(0, 8)) {
    if (actor && actor !== item.director) names.push({ name: actor, role: 'Cast' });
  }
  if (!names.length) return null;

  const people = await Promise.all(
    names.map(async (entry) => {
      const sum = await fetchJson(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(entry.name.replace(/ /g, '_'))}`,
        4500
      );
      const isPerson = sum && sum.type === 'standard' && sum.thumbnail?.source;
      return {
        name: entry.name,
        role: entry.role,
        photoUrl: isPerson ? sum.thumbnail.source : null
      };
    })
  );
  return { people };
}

module.exports = {
  fetchAutoMetadata,
  searchMetadataCandidates,
  fetchCreditsForItem
};
