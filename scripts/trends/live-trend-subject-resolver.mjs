import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MIN_MATCHING_CANDIDATES = 36; // exact allocation floor: 12 short + 24 long
export const REQUIRED_CLIP_COUNT = 36; // 12 short + 24 long
export const MIN_DISTINCT_CREATORS = 6;
export const PLATFORMS = ['youtube', 'tiktok', 'rumble', 'odysee'];
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'into', 'over', 'your', 'what', 'why',
  'how', 'official', 'video', 'videos', 'shorts', 'live', 'new', 'best', 'top', 'full', 'watch',
  'reaction', 'podcast', 'interview', 'news', 'today', '2026', '2025', 'hd', '4k', '1080p', 'vs',
  'who', 'did', 'does', 'it', 'its', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'to', 'of', 'in',
  'on', 'at', 'by', 'as', 'or', 'if', 'then', 'than', 'so', 'but', 'not', 'no', 'yes', 'you', 'my', 'me',
  'we', 'our', 'they', 'them', 'he', 'she', 'his', 'her', 'their', 'all', 'any', 'some', 'more', 'most',
  'very', 'really', 'just', 'only', 'also', 'too', 'can', 'will', 'would', 'could', 'should', 'may',
  'might', 'must', 'do', 'done', 'have', 'has', 'had', 'get', 'got', 'gets', 'make', 'makes', 'made',
  'take', 'took', 'go', 'goes', 'went', 'come', 'came', 'look', 'looks', 'looked', 'see', 'seen',
  'show', 'shows', 'showed', 'wait', 'until', 'end', 'ending', 'believe', 'shocked', 'shocking',
  'unexpected', 'actually', 'literally', 'honestly', 'finally', 'again', 'ever', 'never', 'always',
  'everyone', 'somebody', 'someone', 'nothing', 'something', 'everything', 'anything', 'thing', 'things',
  'way', 'ways', 'day', 'days', 'time', 'times', 'first', 'last', 'next', 'back', 'out', 'up', 'down',
  'off', 'under', 'around', 'through', 'about', 'after', 'before', 'during', 'while', 'because', 'cause',
  'want', 'wants', 'need', 'needs', 'know', 'knows', 'think', 'thinks', 'say', 'says', 'said', 'tell',
  'tells', 'told', 'try', 'tries', 'trying', 'use', 'uses', 'used', 'using', 'please', 'subscribe',
  'like', 'comment', 'share', 'follow', 'part', 'episode', 'ep', 'clip', 'clips', 'short', 'shorts',
  'highlight', 'highlights', 'gaming', 'game', 'games', 'gamer', 'gamers', 'gameplay', 'funny', 'fun',
  'viral', 'trending', 'trendingnow', 'fyp', 'foryou', 'foryoupage', 'fypシ', 'ytshorts', 'shortsfeed',
  'reel', 'reels', 'compilation', 'edit', 'edits', 'challenge', 'fails', 'fail', 'moments', 'moment',
  'reaction', 'reactions', 'comedy', 'meme', 'memes', 'lol', 'epic', 'insane', 'crazy', 'amazing',
  'awesome', 'wow', 'must', 'raw', 'uncut', 'no', 'free', 'stream', 'streaming', 'streamer', 'clutch',
  'road', 'to', 'glory', 'status', 'whatsapp', 'instagram', 'tiktok', 'youtube', 'rumble', 'odysee',
  'react', 'reacts', 'reacting', 'started', 'ago', 'hour', 'hours', 'minute', 'minutes', 'second', 'seconds',
  'view', 'views', 'viewing', 'watching', 'streamed', 'premiere', 'premiered', 'posted', 'uploaded', 'updated',
  'daily', 'weekly', 'monthly', 'special', 'live', 'now', 'today', 'online', 'free', 'new', 'latest'
]);
const FIXED_SLUG_RE = /^(?:youtube|tiktok|rumble|odysee|platform|trend|clip)-trend-\d+$/i;
const NEG_VISUAL_RE = /\b(interview|podcast|podcasting|lecture|keynote|panel|webinar|symposium|conference|press\s+briefing|press\s+conference|sermon|guitar|singing|song|music\s+video|telomerase|biology|medical|foreign\s+policy|trailer|teaser|promo|commercial|pegi|gcam|esrb|age\s+rating|slideshow|presentation|chess\.js|pygame|tutorial|facecam|vlog)\b/i;

function readJsonSafe(p, fallback = null) {
  try { return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback; } catch { return fallback; }
}

function containsEntityWord(haystack, entity) {
  const h = String(haystack || '').toLowerCase();
  const e = String(entity || '').toLowerCase().trim();
  if (!e) return false;
  if (/^[a-z0-9 .-]+$/.test(e)) {
    const esc = e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, 'i').test(h);
  }
  return h.includes(e);
}

export function isValidSubjectSlug(value) {
  const slug = String(value || '').trim().toLowerCase();
  if (!slug || slug.length < 2 || slug.length > 80) return false;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return false;
  if (FIXED_SLUG_RE.test(slug)) return false;
  if (STOP_WORDS.has(slug) || STOP_WORDS.has(slug.replace(/-/g, ' '))) return false;
  const tokens = slug.split('-').filter(Boolean);
  return tokens.length > 0 && tokens.some((t) => !STOP_WORDS.has(t) && !/^\d+$/.test(t));
}

function asciiOnly(text) {
  return !/[^\x09\x0A\x0D\x20-\x7E]/.test(String(text || ''));
}

function stripNoise(raw) {
  return String(raw || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\bwww\.\S+/gi, ' ')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/[\uFE0F\u200D\u20E3]/g, ' ')
    .replace(/\p{Emoji_Modifier}/gu, ' ');
}

/** Derive a concrete subject from a raw trend title. Generic tags and filler leave zero entity tokens and are rejected. */
export function deriveTrendSubject(rawTitle, extraTerms = []) {
  const original = String(rawTitle || '').trim();
  const stripped = stripNoise(original);
  if (!asciiOnly(stripped)) return { valid: false, reason: 'non_ascii_or_non_english', subject_slug: null, subject_name: null, normalized_keywords: [], entity_tokens: [] };
  const rawTokens = stripped.match(/[#@]?[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*/g) || [];
  const kept = [];
  for (const rawToken of rawTokens) {
    const token = rawToken.replace(/^[#@]+/, '');
    const lower = token.toLowerCase();
    if (!lower || lower.length < 2) continue;
    if (/^\d+$/.test(lower)) continue;
    if (STOP_WORDS.has(lower)) continue;
    if (STOP_WORDS.has(lower.replace(/[._-]/g, ' '))) continue;
    if (!/[a-z]/.test(lower)) continue;
    kept.push({ raw: token, lower });
  }
  const extra = [];
  for (const item of extraTerms || []) {
    const t = String(item || '').replace(/^#/, '').trim();
    if (!t || !asciiOnly(t)) continue;
    for (const part of t.match(/[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*/g) || []) {
      const lower = part.toLowerCase();
      if (lower.length < 2 || /^\d+$/.test(lower) || STOP_WORDS.has(lower)) continue;
      if (!kept.some((k) => k.lower === lower) && !extra.includes(lower)) extra.push(lower);
    }
  }
  const entityTokens = [...new Set(kept.map((k) => k.lower))];
  if (!entityTokens.length) return { valid: false, reason: 'zero_specific_entity_tokens', subject_slug: null, subject_name: null, normalized_keywords: [], entity_tokens: [] };
  if (entityTokens.length === 1 && !extra.length) {
    const only = kept[0];
    const properLike = /^[A-Z]/.test(only.raw) || /\d/.test(only.lower) || (only.lower.length >= 4 && !STOP_WORDS.has(only.lower));
    if (!properLike) return { valid: false, reason: 'no_concrete_proper_noun', subject_slug: null, subject_name: null, normalized_keywords: [], entity_tokens: [] };
  }
  const slugTokens = entityTokens.slice(0, 4);
  const subject_slug = slugTokens.join('-').replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  if (!isValidSubjectSlug(subject_slug)) return { valid: false, reason: 'invalid_or_fixed_subject_slug', subject_slug: null, subject_name: null, normalized_keywords: [], entity_tokens: [] };
  const display = kept.slice(0, 5).map((k) => k.raw).join(' ').slice(0, 48) || slugTokens.join(' ');
  const words = slugTokens;
  const bigrams = [];
  for (let i = 0; i < words.length - 1; i += 1) bigrams.push(`${words[i]} ${words[i + 1]}`);
  const normalized_keywords = [...new Set([...bigrams.slice(0, 3), ...words, ...extra])].slice(0, 10);
  return { valid: true, reason: null, subject_slug, subject_name: display, normalized_keywords, entity_tokens: entityTokens };
}

export function normalizeTrendRecord({ platform, rank, region = 'US', rawTitle, extraTerms = [], evidenceUrl, itemUrl, capturedAt = new Date(), subject_slug: explicitSlug = null, subject_name: explicitName = null, normalized_keywords: explicitKeywords = null }) {
  let derived = deriveTrendSubject(rawTitle, extraTerms);
  if (!derived.valid && explicitSlug && isValidSubjectSlug(explicitSlug)) {
    const slugTokens = String(explicitSlug).toLowerCase().split('-').filter(Boolean);
    const kw = (Array.isArray(explicitKeywords) ? explicitKeywords : [])
      .map((t) => String(t || '').toLowerCase().trim())
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t) && asciiOnly(t));
    derived = {
      valid: true, reason: null, subject_slug: String(explicitSlug).toLowerCase(),
      subject_name: explicitName || slugTokens.join(' '), normalized_keywords: [...new Set([...kw, ...slugTokens])].slice(0, 10),
      entity_tokens: slugTokens
    };
  }
  if (!derived.valid) return null;
  const cleaned = stripNoise(rawTitle).replace(/\s+/g, ' ').trim();
  const iso = capturedAt instanceof Date ? capturedAt.toISOString() : String(capturedAt);
  const day = iso.slice(0, 10);
  return {
    trend_id: `${platform}:${region}:${day}:${Number(rank)}:${derived.subject_slug}`,
    platform,
    source_platform: platform,
    rank: Number(rank),
    region,
    captured_at_utc: iso,
    captured_date: day,
    raw_title: String(rawTitle || '').trim(),
    subject_slug: derived.subject_slug,
    subject_name: derived.subject_name,
    normalized_keywords: derived.normalized_keywords,
    entity_tokens: derived.entity_tokens,
    evidence_url: evidenceUrl,
    source_item_url: itemUrl || evidenceUrl
  };
}

export function assertSameDayPlatformTrend(platform, pbOrEvidence, todayUtc = new Date().toISOString().slice(0, 10)) {
  const evList = Array.isArray(pbOrEvidence) ? pbOrEvidence : (pbOrEvidence?.evidence || []);
  const valid = evList.find((e) => {
    const p = e?.platform || e?.source_platform;
    const d = String(e?.captured_date || e?.captured_at_utc || e?.checked_at_utc || '').slice(0, 10);
    const hasUrl = typeof e?.evidence_url === 'string' && /^https?:\/\//i.test(e.evidence_url);
    const hasRank = Number(e?.rank) >= 1;
    const kw = e?.normalized_keywords || e?.topic_entities || [];
    return p === platform && d === todayUtc && hasUrl && hasRank && Array.isArray(kw) && kw.length >= 1;
  });
  if (!valid) {
    throw new Error(`ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}: date=${todayUtc}`);
  }
  return valid;
}

export function matchPoolClipsToTrend(normalizedPool, trend, usedGlobal = new Set()) {
  const kw = (trend.normalized_keywords || trend.topic_entities || [trend.subject_name]).filter(Boolean);
  if (!kw.length) return [];
  const phrases = kw.filter((k) => /\s/.test(k));
  const singles = kw.filter((k) => !/\s/.test(k));
  return (normalizedPool || []).filter((c) => {
    const key = c.clip_key || c.clip_id;
    if (!key || usedGlobal.has(key) || c.retired) return false;
    if (Number(c.width || 0) < 1920 || Number(c.height || 0) < 1080) return false;
    if (Number(c.duration_s || 0) < 24.5) return false;
    if (c.visual_audit_passed !== true) return false;
    if (Number(c.speech_prob ?? 0) >= 0.05) return false;
    if (Number(c.crop_area_ratio_9_16 ?? 1) < 0.65 || Number(c.crop_area_ratio_16_9 ?? 1) < 0.65) return false;
    const text = [c.source_title, c.title, c.attribution_text, ...(c.topic_tags || [])].join(' ');
    if (NEG_VISUAL_RE.test(text)) return false;
    if (phrases.some((p) => containsEntityWord(text, p))) return true;
    const singleHits = singles.filter((s) => containsEntityWord(text, s)).length;
    return singles.length <= 1 ? singleHits >= 1 : singleHits >= 2;
  });
}

async function fetchLiveCandidatesFallback(platform, fetchImpl = fetch) {
  const out = [];
  const add = (rec) => { if (rec && rec.subject_slug) out.push(rec); };
  const get = async (url, opts = {}) => {
    const { headers = {}, ...rest } = opts;
    return fetchImpl(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(12000), ...rest });
  };
  if (platform === 'youtube') {
    const ev = 'https://www.youtube.com/gaming';
    try {
      const r = await get(ev);
      if (r.ok) {
        const html = await r.text();
        for (const m of [...html.matchAll(/"videoRenderer":\{[\s\S]{0,2000}?"videoId":"([^"]{11})"[\s\S]{0,800}?"title":\{"runs":\[\{"text":"([^"]+)"/g)].slice(0, 30)) {
          add(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: m[2], evidenceUrl: ev, itemUrl: `https://www.youtube.com/watch?v=${m[1]}` }));
        }
      }
    } catch {}
  } else if (platform === 'tiktok') {
    for (const ev of ['https://ads.tiktok.com/creative/creativeCenter/trends', 'https://www.tiktok.com/api/explore/item_list/?aid=1988&count=50']) {
      try {
        const r = await get(ev, { headers: { accept: 'application/json,text/html' } });
        if (!r.ok) continue;
        const text = await r.text();
        if (text.includes('hashtagName')) {
          for (const m of text.matchAll(/"hashtagName":"([^"]+)"/g)) {
            add(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: m[1].replace(/_/g, ' '), extraTerms: [m[1]], evidenceUrl: ev }));
            if (out.length >= 30) break;
          }
        } else if (text.includes('itemList')) {
          const data = JSON.parse(text);
          for (const it of Array.isArray(data.itemList) ? data.itemList : []) {
            add(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: it.desc || '', evidenceUrl: ev, itemUrl: it.share_url || ev }));
            if (out.length >= 30) break;
          }
        }
        if (out.length) return out;
      } catch {}
    }
  } else if (platform === 'rumble') {
    for (const ev of ['https://rumble.com/category/gaming', 'https://r.jina.ai/https://rumble.com/category/gaming']) {
      try {
        const r = await get(ev);
        if (!r.ok) continue;
        const html = await r.text();
        if (ev.includes('r.jina.ai')) {
          for (const m of html.matchAll(/\[([^\]\n]{3,})\]\((https?:\/\/(?:www\.)?rumble\.com\/v[^)\s]+)\)/g)) {
            add(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: m[1].trim(), evidenceUrl: ev, itemUrl: m[2] }));
            if (out.length >= 30) break;
          }
        } else {
          for (const m of html.matchAll(/<a\b[^>]*class="[^"]*\bvideostream__link\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)) {
            const href = /href="([^"]+)"/i.exec(m[0])?.[1] || null;
            const titleAttr = /title="([^"]+)"/i.exec(m[0])?.[1] || null;
            const title = String(titleAttr || m[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            add(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: title, evidenceUrl: ev, itemUrl: href ? new URL(href, 'https://rumble.com').href : ev }));
            if (out.length >= 30) break;
          }
        }
        if (out.length) return out;
      } catch {}
    }
  } else if (platform === 'odysee') {
    for (const ev of ['https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search', 'https://api.lbry.tv/api/v1/proxy?m=claim_search']) {
      try {
        const nowSec = Math.floor(Date.now() / 1000);
        const r = await get(ev, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'claim_search', params: { order_by: ['trending_group'], claim_type: ['stream'], stream_types: ['video'], any_tags: ev.includes('lbry') ? ['gaming', 'gameplay', 'video games', 'esports', 'gaming clips'] : ['gaming'], language: 'en', release_time: `>${nowSec - 86400}`, no_totals: true, page_size: 25 } })
        });
        if (!r.ok) continue;
        const items = (await r.json())?.result?.items || [];
        for (const it of items) {
          add(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: it.value?.title || it.name, extraTerms: it.value?.tags || [], evidenceUrl: ev, itemUrl: it.canonical_url || `https://odysee.com/${it.name}:${it.claim_id}` }));
          if (out.length >= 30) break;
        }
        if (out.length) return out;
      } catch {}
    }
  }
  return out;
}

export async function loadSameDayRankedTrends({ platform, rootDir = process.cwd(), todayUtc = new Date().toISOString().slice(0, 10), fetchImpl = fetch }) {
  const candidates = [];
  const seen = new Set();
  const addCandidate = (record) => {
    if (!record || !record.subject_slug || !isValidSubjectSlug(record.subject_slug)) return;
    const key = `${record.captured_date}|${record.subject_slug}|${record.rank}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(record);
  };

  // 1) Read same-day saved stream/trends/platform-<day>.json from loop/platform-trend.mjs.
  // A saved file whose checked_at is another day is stale and is ignored.
  const dayTrendFile = path.join(rootDir, 'stream/trends', `platform-${todayUtc}.json`);
  const dayData = readJsonSafe(dayTrendFile, null);
  const dayStamp = String(dayData?.checked_at || dayData?.captured_at_utc || dayData?.date || '').slice(0, 10);
  if (dayData && dayStamp === todayUtc) {
    const pObj = dayData.platforms?.[platform] || dayData[platform];
    const pStamp = String(pObj?.checked_at || dayData.checked_at || '').slice(0, 10);
    if (pObj && pStamp === todayUtc) {
      const records = Array.isArray(pObj?.records) ? pObj.records : [];
      for (const r of records) {
        if (r.raw_title && r.evidence_url) {
          addCandidate(normalizeTrendRecord({
            ...r, platform, rawTitle: r.raw_title, evidenceUrl: r.evidence_url,
            capturedAt: r.captured_at_utc || pObj.checked_at || `${todayUtc}T00:00:00.000Z`
          }));
        }
      }
      const kindTerms = Array.isArray(pObj?.kinds?.long?.terms)
        ? pObj.kinds.long.terms
        : (Array.isArray(pObj?.kinds?.short?.terms) ? pObj.kinds.short.terms : []);
      const rawTerms = Array.isArray(pObj?.terms) && pObj.terms.length ? pObj.terms : kindTerms;
      const evidenceUrl = pObj?.evidenceUrl
        || pObj?.kinds?.long?.evidenceUrl
        || pObj?.kinds?.short?.evidenceUrl
        || (Array.isArray(dayData.sources) ? dayData.sources.find((u) => /^https?:\/\//.test(String(u))) : null);
      if (!candidates.length && rawTerms.length && evidenceUrl) {
        rawTerms.forEach((t, idx) => addCandidate(normalizeTrendRecord({
          platform, rank: idx + 1, rawTitle: t, evidenceUrl,
          capturedAt: pObj.checked_at || dayData.checked_at
        })));
      }
    }
  }

  // 2) Read same-day checks from platform-checks.json written by the existing producer.
  const checksData = readJsonSafe(path.join(rootDir, 'stream/trends/platform-checks.json'), null);
  if (checksData?.checks && typeof checksData.checks === 'object') {
    for (const check of Object.values(checksData.checks)) {
      if (!check || check.platform !== platform) continue;
      const checkStamp = String(check.checked_at || '').slice(0, 10);
      if (checkStamp !== todayUtc) continue;
      if (typeof check.evidenceUrl !== 'string' || !/^https?:\/\//i.test(check.evidenceUrl)) continue;
      const terms = Array.isArray(check.terms) ? check.terms : [];
      terms.forEach((t, idx) => addCandidate(normalizeTrendRecord({
        platform, rank: idx + 1, rawTitle: t, evidenceUrl: check.evidenceUrl,
        itemUrl: check.metrics?.top?.url, capturedAt: check.checked_at
      })));
    }
  }

  // 3) Invoke existing loop/platform-trend.mjs checkPlatformTrend / readLiveTrend if present.
  if (!candidates.length) {
    const ptPath = path.join(rootDir, 'loop/platform-trend.mjs');
    if (fs.existsSync(ptPath)) {
      try {
        const mod = await import(pathToFileURL(ptPath).href);
        let live = null;
        if (typeof mod.checkPlatformTrend === 'function') {
          live = await mod.checkPlatformTrend({ platform, kind: 'short', game: 'trending', root: rootDir, fetchImpl, save: false });
        } else if (typeof mod.readLiveTrend === 'function') {
          live = await mod.readLiveTrend({ platform, game: 'trending', kind: 'short', fetchImpl });
        }
        const capturedAt = live?.checked_at || live?.checked_at_utc || new Date();
        const evidenceUrl = live?.evidenceUrl || live?.url || null;
        if (live?.ok && Array.isArray(live.liveTrends) && live.liveTrends.length && typeof evidenceUrl === 'string' && /^https?:\/\//i.test(evidenceUrl)) {
          for (const item of live.liveTrends.slice(0, 50)) {
            addCandidate(normalizeTrendRecord({
              platform, rank: Number(item.rank || 1), rawTitle: item.title,
              extraTerms: item.tags || [], evidenceUrl,
              itemUrl: item.url || null, capturedAt
            }));
          }
        }
        const title = live?.metrics?.top?.title || live?.top?.title;
        if (!candidates.length && live?.ok && title && typeof evidenceUrl === 'string' && /^https?:\/\//i.test(evidenceUrl)) {
          addCandidate(normalizeTrendRecord({
            platform, rank: 1, rawTitle: title,
            evidenceUrl,
            itemUrl: live?.metrics?.top?.url || live?.top?.url,
            capturedAt
          }));
        }
      } catch {}
    }
  }

  // 4) Keyless HTTP fallback readers, recorded with today's capture time and evidence URL.
  if (!candidates.length) {
    for (const item of await fetchLiveCandidatesFallback(platform, fetchImpl)) addCandidate(item);
  }

  const valid = candidates.filter((t) => {
    try { assertSameDayPlatformTrend(platform, [t], todayUtc); return !NEG_VISUAL_RE.test(t.raw_title); } catch { return false; }
  });
  if (!valid.length) throw new Error(`ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}`);
  return valid.sort((a, b) => a.rank - b.rank);
}

export function countDistinctCreators(matches = []) {
  const set = new Set();
  for (const c of matches || []) {
    const id = c?.broadcaster_id || c?.creator || c?.broadcaster_name || null;
    if (id !== null && id !== undefined && String(id).trim()) set.add(String(id));
  }
  return set.size;
}

export function writePlatformStatusMap({ rootDir = process.cwd(), todayUtc = new Date().toISOString().slice(0, 10), platforms = {}, checkedAt = new Date().toISOString() } = {}) {
  const dir = path.join(rootDir, 'stream/trends');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `platform-${todayUtc}.json`);
  const doc = readJsonSafe(file, null) || { version: 1, checked_at: checkedAt, sources: [], general: [], tiktok: [], youtube: [], platforms: {} };
  doc.version = 1;
  doc.checked_at = checkedAt;
  doc.sources = Array.isArray(doc.sources) ? doc.sources : [];
  doc.platforms = doc.platforms && typeof doc.platforms === 'object' ? doc.platforms : {};
  for (const platform of PLATFORMS) {
    const entry = platforms[platform] || { status: 'error', subject: null, source: null, rank: null, matches: 0, creators: 0, errorCode: `ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}` };
    const previous = doc.platforms[platform] && typeof doc.platforms[platform] === 'object' ? doc.platforms[platform] : {};
    doc.platforms[platform] = {
      ...previous,
      platform,
      status: entry.status,
      subject: entry.subject ?? null,
      subject_slug: entry.subject_slug ?? null,
      source: entry.source ?? null,
      source_name: entry.source_name ?? null,
      rank: entry.rank ?? null,
      matches: Number(entry.matches || 0),
      creators: Number(entry.creators || 0),
      errorCode: entry.errorCode ?? null,
      checked_at: checkedAt,
    };
    if (doc.platforms[platform].source && /^https?:/.test(String(doc.platforms[platform].source)) && !doc.sources.includes(doc.platforms[platform].source)) {
      doc.sources.push(doc.platforms[platform].source);
    }
  }
  fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
  return file;
}

/** Settle only the same-day trend candidate list for one platform, with an honest error code. */
async function loadPlatformCandidates({ platform, trendLoader, rootDir, todayUtc, fetchImpl }) {
  try {
    const ranked = await trendLoader({ platform, rootDir, todayUtc, fetchImpl });
    return { ranked: Array.isArray(ranked) ? ranked : [], errorCode: null };
  } catch (error) {
    const msg = String(error?.message || error);
    const code = (msg.match(/ERR_[A-Z0-9_]+/) || [null])[0] || `ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}`;
    return { ranked: [], errorCode: code };
  }
}

export async function resolvePlatformBriefingSubjectsSettled({
  poolPath = 'stream/pools/cc-verified-pool.json',
  retired = new Set(),
  rootDir = process.cwd(),
  dryRun = false,
  todayUtc = new Date().toISOString().slice(0, 10),
  trendLoader = loadSameDayRankedTrends,
  normalizeFn = (p) => p?.clips || [],
  allocateFn,
  harvestFn,
  fetchImpl = fetch
}) {
  const usedGlobal = new Set(retired);
  const resolved = {};
  const platforms = {};

  for (const platform of PLATFORMS) {
    const errorCodeBase = `ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`;
    const loaded = await loadPlatformCandidates({ platform, trendLoader, rootDir, todayUtc, fetchImpl });
    if (loaded.errorCode) {
      platforms[platform] = {
        status: 'error', subject: null, subject_slug: null, source: null, source_name: null,
        rank: null, matches: 0, creators: 0, errorCode: loaded.errorCode
      };
      continue;
    }

    const evaluated = [];
    let harvestUsed = false;
    for (const trend of loaded.ranked) {
      if (!trend || !isValidSubjectSlug(trend.subject_slug)) continue;
      let rawPool = readJsonSafe(path.resolve(rootDir, poolPath), { clips: [] });
      let pool = normalizeFn(rawPool);
      let matches = matchPoolClipsToTrend(pool, trend, usedGlobal);
      let creators = countDistinctCreators(matches);

      if (!dryRun && !harvestUsed && (matches.length < MIN_MATCHING_CANDIDATES || creators < MIN_DISTINCT_CREATORS) && typeof harvestFn === 'function') {
        harvestUsed = true;
        await harvestFn({
          gameQuery: trend.normalized_keywords.slice(0, 4).join('|'),
          topicSlug: trend.subject_slug,
          topicName: trend.subject_name,
          topicTerms: trend.normalized_keywords,
          targetCount: 46
        });
        rawPool = readJsonSafe(path.resolve(rootDir, poolPath), { clips: [] });
        pool = normalizeFn(rawPool);
        matches = matchPoolClipsToTrend(pool, trend, usedGlobal);
        creators = countDistinctCreators(matches);
      }

      let alloc = null;
      const meetsFloor = matches.length >= MIN_MATCHING_CANDIDATES && creators >= MIN_DISTINCT_CREATORS;
      if (dryRun || meetsFloor) {
        try {
          const candidateAlloc = allocateFn(matches, {
            retiredClipKeys: usedGlobal,
            shortCount: 12,
            longCount: 24,
            minBroadcasters: MIN_DISTINCT_CREATORS,
            maxPerBroadcaster: 8
          });
          const allocCreators = Number(candidateAlloc?.distinct_broadcasters ?? creators);
          if (candidateAlloc && (candidateAlloc.all_clips || []).length >= REQUIRED_CLIP_COUNT && allocCreators >= MIN_DISTINCT_CREATORS) {
            alloc = candidateAlloc;
          }
        } catch {
          alloc = null;
        }
      }
      evaluated.push({ trend, matches, creators, alloc, servable: Boolean(alloc) });
    }

    if (!evaluated.length) {
      platforms[platform] = {
        status: 'error', subject: null, subject_slug: null, source: null, source_name: null,
        rank: null, matches: 0, creators: 0, errorCode: `ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}`
      };
      continue;
    }

    // Servability gate first, then highest live trend rank, then distinct creators, then clean matches.
    const rankedRows = [...evaluated].sort((a, b) =>
      Number(b.servable) - Number(a.servable)
      || Number(a.trend.rank || 9999) - Number(b.trend.rank || 9999)
      || b.creators - a.creators
      || b.matches.length - a.matches.length
    );
    const winner = rankedRows.find((row) => row.servable) || null;
    if (!winner) {
      const best = rankedRows[0];
      platforms[platform] = {
        status: 'error',
        subject: best.trend.subject_name || best.trend.subject_slug,
        subject_slug: best.trend.subject_slug,
        source: best.trend.evidence_url || null,
        source_name: best.trend.source || null,
        rank: best.trend.rank ?? null,
        matches: best.matches.length,
        creators: best.creators,
        errorCode: errorCodeBase
      };
      continue;
    }
    for (const c of winner.alloc.all_clips || []) usedGlobal.add(c.clip_key || c.clip_id);
    resolved[platform] = { trend: winner.trend, alloc: winner.alloc };
    platforms[platform] = {
      status: 'resolved',
      subject: winner.trend.subject_name || winner.trend.subject_slug,
      subject_slug: winner.trend.subject_slug,
      source: winner.trend.evidence_url || null,
      source_name: winner.trend.source || null,
      rank: winner.trend.rank ?? null,
      matches: winner.matches.length,
      creators: winner.creators,
      errorCode: null
    };
  }
  return { resolved, platforms };
}

export async function resolvePlatformBriefingSubjectsWithHarvest(options = {}) {
  const todayUtc = options.todayUtc || new Date().toISOString().slice(0, 10);
  const { resolved, platforms } = await resolvePlatformBriefingSubjectsSettled(options);
  writePlatformStatusMap({ rootDir: options.rootDir || process.cwd(), todayUtc, platforms });
  const errors = PLATFORMS.filter((p) => platforms[p]?.status !== 'resolved').map((p) => `${platforms[p].errorCode} (${p})`);
  if (errors.length) {
    const error = new Error(errors.join('; '));
    error.platforms = platforms;
    error.resolved = resolved;
    throw error;
  }
  return resolved;
}
