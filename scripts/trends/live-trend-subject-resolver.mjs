import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MIN_MATCHING_CANDIDATES = 12; // answer 7c floor: 4 short + 8 long
export const REQUIRED_CLIP_COUNT = 12; // 4 short + 8 long
export const MIN_DISTINCT_CREATORS = 4;
export const SHORT_CLIP_COUNT = 4;
export const LONG_CLIP_COUNT = 8;
// Clip lengths in seconds stay fixed (brief 36).
export const SHORT_CLIP_SECONDS = 12;
export const LONG_CLIP_SECONDS = 24;
export const PLATFORMS = ['youtube', 'tiktok', 'rumble', 'odysee'];
export const ALLOW_SAME_DAY_PROXY_TRENDS_ENV = 'ALLOW_SAME_DAY_PROXY_TRENDS';
export const PROXY_OPTION_BY_PLATFORM = {
  tiktok: 'Google Trends US RSS + YouTube mostPopular',
  rumble: 'Google Trends US RSS + Odysee trending',
};
export const BLOCKED_DIRECT_PLATFORMS = new Set(['tiktok', 'rumble']);
export const BLOCKED_SOURCE_STATUS = 'blocked_source_unreachable_without_login_or_payment';
export function proxyTrendSourcesEnabled(env = process.env) {
  return String(env?.[ALLOW_SAME_DAY_PROXY_TRENDS_ENV] || '').toLowerCase() === 'true';
}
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
  'viral', 'trending', 'trendingnow', 'fyp', 'foryou', 'foryoupage', 'fypシ', 'ytshorts', 'shortsfeed', 'hurry', 'urgent', 'omg', 'whoa', 'exposed', 'caught', 'clickbait', 'mustsee',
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
// Brief 38: game-title entities are only derived from Odysee titles/tags of a same-day trend.
// The catalog is the recognizer; membership never makes an entity a trend by itself.
export const GAME_TITLE_CATALOG = [
  { name: 'Minecraft', slug: 'minecraft', tokens: ['minecraft'], keywords: ['minecraft', 'minecraft gameplay'], patterns: [/\bminecraft\b/i] },
  { name: 'Gran Turismo', slug: 'gran-turismo', tokens: ['gran', 'turismo'], keywords: ['gran turismo', 'gran', 'turismo'], patterns: [/\bgran\s+turismo\b/i] },
  { name: 'Zelda', slug: 'zelda', tokens: ['zelda'], keywords: ['zelda', 'legend of zelda'], patterns: [/\bzelda\b/i] },
  { name: 'Doom', slug: 'doom', tokens: ['doom'], keywords: ['doom', 'doom gameplay'], patterns: [/\bdoom\b/i] },
  { name: 'Fallout', slug: 'fallout', tokens: ['fallout'], keywords: ['fallout', 'fallout 3'], patterns: [/\bfallout\b/i] },
  { name: 'Sonic the Hedgehog', slug: 'sonic-the-hedgehog', tokens: ['sonic'], keywords: ['sonic', 'sonic the hedgehog'], patterns: [/\bsonic\b/i] },
  { name: 'Battlefield', slug: 'battlefield', tokens: ['battlefield'], keywords: ['battlefield', 'battlefield 6'], patterns: [/\bbattlefield\b/i] },
  { name: 'Grand Theft Auto', slug: 'grand-theft-auto', tokens: ['grand', 'theft', 'auto'], keywords: ['grand theft auto', 'grand', 'theft', 'auto'], patterns: [/\bgrand\s+theft\s+auto\b/i, /\bgta\b/i] }
];
// A source is expected to yield at least one clip, so fewer than 4 clean-looking sources
// cannot produce the 12-clip / 4-creator floor. Thin entities are skipped before download.
export const MIN_PREHECK_EXPECTED_CLEAN_SOURCES = 4;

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
    source_item_url: itemUrl || evidenceUrl,
    source_tags: Array.isArray(extraTerms) ? [...new Set(extraTerms.map((t) => String(t || '').trim()).filter(Boolean))].slice(0, 30) : []
  };
}

/** Derive game-title entities only from same-day Odysee trend titles/tags. */
export function deriveGameTitleEntitiesForTrend(trend) {
  if (!trend || String(trend.platform || trend.source_platform) !== 'odysee') return [];
  const tags = Array.isArray(trend.source_tags) ? trend.source_tags : (Array.isArray(trend.tags) ? trend.tags : []);
  const haystack = [trend.raw_title, ...tags, ...(Array.isArray(trend.normalized_keywords) ? trend.normalized_keywords : [])]
    .map((v) => String(v || ''))
    .join(' ');
  const out = [];
  for (const game of GAME_TITLE_CATALOG) {
    if (!game.patterns.some((re) => re.test(haystack))) continue;
    if (trend.subject_slug === game.slug || !isValidSubjectSlug(game.slug)) continue;
    const sourceRank = Number(trend.rank);
    const day = String(trend.captured_date || trend.captured_at_utc || '').slice(0, 10);
    const matched = game.patterns.find((re) => re.test(haystack));
    out.push({
      ...trend,
      trend_id: `${trend.platform || trend.source_platform}:${trend.region || 'US'}:${day}:${sourceRank}:game:${game.slug}`,
      subject_slug: game.slug,
      subject_name: game.name,
      normalized_keywords: [...new Set([...game.keywords, ...game.tokens])].slice(0, 10),
      entity_tokens: game.tokens.slice(),
      entity_kind: 'game',
      derived_from_trend: {
        rank: sourceRank,
        subject_slug: trend.subject_slug,
        subject_name: trend.subject_name,
        raw_title: trend.raw_title,
        source_tags: tags.slice(0, 20),
        matched_pattern: String(matched),
        derivation: 'same_day_odysee_trend_title_or_tag_game_title'
      },
      source_name: trend.source_name || null,
      source_tags: tags.slice(0, 30)
    });
  }
  return out;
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

function blockedPlatformEntry(platform) {
  return {
    status: BLOCKED_SOURCE_STATUS,
    subject: null, subject_slug: null, source: null, source_name: null,
    rank: null, matches: 0, creators: 0, cache_clips: 0, harvested_clips: 0,
    cc_check: 'not_run_source_unreachable_without_login_or_payment',
    errorCode: `ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`,
    ownerErrorCode: `ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`,
    status_detail: 'source_not_reachable_without_login_or_payment',
    proxy_option: `${PROXY_OPTION_BY_PLATFORM[platform] || 'none'} (switch ${ALLOW_SAME_DAY_PROXY_TRENDS_ENV}=true; default off)`,
    proxy_switch: ALLOW_SAME_DAY_PROXY_TRENDS_ENV,
    proxy_switch_state: 'off'
  };
}

function decodeXmlText(text) {
  return String(text || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

async function fetchGoogleTrendsRss({ platform, fetchImpl, todayUtc }) {
  const url = 'https://trends.google.com/trending/rss?geo=US';
  try {
    const r = await fetchImpl(url, { headers: { 'User-Agent': UA, accept: 'application/rss+xml,application/xml,text/xml' }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return [];
    const xml = await r.text();
    const out = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
      const title = decodeXmlText(/<title>([\s\S]*?)<\/title>/i.exec(m[1])?.[1]);
      if (!title) continue;
      const rec = normalizeTrendRecord({
        platform, rank: out.length + 1, rawTitle: title, evidenceUrl: url,
        capturedAt: `${todayUtc}T00:00:00.000Z`
      });
      if (rec) { rec.proxy_source = 'google_trends_us_rss'; rec.source_name = 'Google Trends US RSS (same-day proxy)'; out.push(rec); }
      if (out.length >= 25) break;
    }
    return out;
  } catch { return []; }
}

async function fetchYoutubeMostPopularProxy({ platform, fetchImpl, todayUtc }) {
  const url = 'https://www.googleapis.com/youtube/v3/videos?part=snippet&chart=mostPopular&videoCategoryId=20&regionCode=US&maxResults=25';
  const key = process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || process.env.YOUTUBE_DATA_API_KEY || '';
  try {
    if (key) {
      const r = await fetchImpl(`${url}&key=${encodeURIComponent(key)}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
      if (!r.ok) return [];
      const items = (await r.json())?.items || [];
      const out = [];
      for (const it of items) {
        const rec = normalizeTrendRecord({
          platform, rank: out.length + 1, rawTitle: it?.snippet?.title || '',
          evidenceUrl: url, itemUrl: it?.id ? `https://www.youtube.com/watch?v=${it.id}` : url,
          capturedAt: `${todayUtc}T00:00:00.000Z`
        });
        if (rec) { rec.proxy_source = 'youtube_mostPopular'; rec.source_name = 'YouTube mostPopular gaming (same-day proxy)'; out.push(rec); }
        if (out.length >= 25) break;
      }
      return out;
    }
    const r = await fetchImpl('https://www.youtube.com/gaming', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return [];
    const html = await r.text();
    const out = [];
    for (const m of [...html.matchAll(/"videoRenderer":\{[\s\S]{0,2000}?"videoId":"([^"]{11})"[\s\S]{0,800}?"title":\{"runs":\[\{"text":"([^"]+)"/g)].slice(0, 25)) {
      const rec = normalizeTrendRecord({
        platform, rank: out.length + 1, rawTitle: m[2], evidenceUrl: 'https://www.youtube.com/gaming',
        itemUrl: `https://www.youtube.com/watch?v=${m[1]}`, capturedAt: `${todayUtc}T00:00:00.000Z`
      });
      if (rec) { rec.proxy_source = 'youtube_mostPopular'; rec.source_name = 'YouTube mostPopular gaming keyless proxy'; out.push(rec); }
    }
    return out;
  } catch { return []; }
}

async function fetchOdyseeTrendingProxy({ platform, fetchImpl, todayUtc }) {
  const url = 'https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search';
  try {
    const nowSec = Math.floor(Date.parse(`${todayUtc}T00:00:00.000Z`) / 1000);
    const r = await fetchImpl(url, {
      method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'claim_search', params: { order_by: ['trending_group'], claim_type: ['stream'], stream_types: ['video'], any_tags: ['gaming'], language: 'en', release_time: `>${nowSec - 86400}`, page_size: 25, no_totals: true } }),
      signal: AbortSignal.timeout(12000)
    });
    if (!r.ok) return [];
    const items = (await r.json())?.result?.items || [];
    const out = [];
    for (const it of items) {
      const rec = normalizeTrendRecord({
        platform, rank: out.length + 1, rawTitle: it.value?.title || it.name, extraTerms: it.value?.tags || [],
        evidenceUrl: url, itemUrl: it.canonical_url || `https://odysee.com/${it.name}:${it.claim_id}`,
        capturedAt: `${todayUtc}T00:00:00.000Z`
      });
      if (rec) { rec.proxy_source = 'odysee_trending'; rec.source_name = 'Odysee trending gaming (same-day proxy)'; out.push(rec); }
      if (out.length >= 25) break;
    }
    return out;
  } catch { return []; }
}

export async function loadProxyRankedTrends({ platform, fetchImpl = fetch, todayUtc = new Date().toISOString().slice(0, 10) } = {}) {
  const batches = platform === 'tiktok'
    ? [await fetchGoogleTrendsRss({ platform, fetchImpl, todayUtc }), await fetchYoutubeMostPopularProxy({ platform, fetchImpl, todayUtc })]
    : [await fetchGoogleTrendsRss({ platform, fetchImpl, todayUtc }), await fetchOdyseeTrendingProxy({ platform, fetchImpl, todayUtc })];
  const out = [];
  const seen = new Set();
  for (const rec of batches.flat()) {
    const key = `${rec.subject_slug}|${rec.raw_title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rec.rank = out.length + 1;
    out.push(rec);
  }
  if (!out.length) throw new Error(`ERR_NO_SAME_DAY_PROXY_TREND_${platform.toUpperCase()}`);
  return out;
}

export async function loadSameDayRankedTrends({ platform, rootDir = process.cwd(), todayUtc = new Date().toISOString().slice(0, 10), fetchImpl = fetch }) {
  if (BLOCKED_DIRECT_PLATFORMS.has(platform)) {
    throw new Error(`ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}: direct source unreachable without login or payment`);
  }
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
      ownerErrorCode: entry.ownerErrorCode ?? null,
      cache_clips: Number(entry.cache_clips || 0),
      harvested_clips: Number(entry.harvested_clips || 0),
      clean_matches: Number(entry.clean_matches ?? entry.matches ?? 0),
      cc_check: entry.cc_check ?? null,
      status_detail: entry.status_detail ?? null,
      proxy_option: entry.proxy_option ?? null,
      proxy_switch: entry.proxy_switch ?? null,
      proxy_switch_state: entry.proxy_switch_state ?? 'off',
      candidate_counts: entry.candidate_counts ?? previous.candidate_counts ?? null,
      candidate_counts_by_source: entry.candidate_counts_by_source ?? previous.candidate_counts_by_source ?? null,
      download_strategy_stats: entry.download_strategy_stats ?? previous.download_strategy_stats ?? null,
      download_routes: entry.download_routes ?? previous.download_routes ?? null,
      rejection_stats: entry.rejection_stats ?? previous.rejection_stats ?? null,
      download_attempts: entry.download_attempts ?? previous.download_attempts ?? null,
      candidates_found: entry.candidates_found ?? previous.candidates_found ?? null,
      entity_selection: entry.entity_selection ?? previous.entity_selection ?? null,
      chosen_entity: entry.chosen_entity ?? previous.chosen_entity ?? null,
      chosen_entity_why: entry.chosen_entity_why ?? previous.chosen_entity_why ?? null,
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
  proxyTrendLoader = loadProxyRankedTrends,
  allowProxyTrends = undefined,
  candidateScoreFn = null,
  candidateScoreLimit = Number(process.env.TREND_CANDIDATE_SCORE_LIMIT || 8),
  normalizeFn = (p) => p?.clips || [],
  allocateFn,
  harvestFn,
  harvestTimeBudgetSec = Number(process.env.TREND_HARVEST_TIME_BUDGET_SEC || 1200),
  fetchImpl = fetch
}) {
  const usedGlobal = new Set(retired);
  const resolved = {};
  const platforms = {};
  const proxyEnabled = allowProxyTrends === undefined ? proxyTrendSourcesEnabled(process.env) : Boolean(allowProxyTrends);
  const clipKeyOf = (c) => c?.clip_key || c?.clip_id || null;
  const tryAllocate = (matches, creators) => {
    if (matches.length < MIN_MATCHING_CANDIDATES || creators < MIN_DISTINCT_CREATORS || typeof allocateFn !== 'function') return null;
    try {
      const candidateAlloc = allocateFn(matches, {
        retiredClipKeys: usedGlobal,
        shortCount: SHORT_CLIP_COUNT,
        longCount: LONG_CLIP_COUNT,
        minBroadcasters: MIN_DISTINCT_CREATORS,
        maxPerBroadcaster: 4
      });
      const allocCreators = Number(candidateAlloc?.distinct_broadcasters ?? creators);
      if (candidateAlloc && (candidateAlloc.all_clips || []).length >= REQUIRED_CLIP_COUNT && allocCreators >= MIN_DISTINCT_CREATORS) return candidateAlloc;
    } catch {}
    return null;
  };

  for (const platform of PLATFORMS) {
    const errorCodeBase = `ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`;
    const directBlocked = BLOCKED_DIRECT_PLATFORMS.has(platform);
    // Answer 7c: TikTok and Rumble leave direct trend acquisition. With the proxy switch off,
    // never call a direct or proxy loader for them and never substitute another platform's trend.
    if (directBlocked && !proxyEnabled) {
      platforms[platform] = blockedPlatformEntry(platform);
      continue;
    }
    const loaded = await loadPlatformCandidates({
      platform,
      trendLoader: directBlocked ? proxyTrendLoader : trendLoader,
      rootDir, todayUtc, fetchImpl
    });
    if (loaded.errorCode) {
      platforms[platform] = {
        status: 'error', subject: null, subject_slug: null, source: null, source_name: null,
        rank: null, matches: 0, creators: 0, cache_clips: 0, harvested_clips: 0, clean_matches: 0,
        cc_check: 'not_run_trend_load_failed', errorCode: loaded.errorCode,
        ownerErrorCode: errorCodeBase
      };
      continue;
    }

    const platformStart = Date.now();
    const harvestBudgetMs = Math.max(0, Number(harvestTimeBudgetSec) || 0) * 1000;
    let winner = null;
    let best = null;
    let abortCode = null;
    let abortDetail = null;
    const candidateCounts = [];
    const precheckSkipped = [];
    const validTrends = loaded.ranked.filter((t) => t && isValidSubjectSlug(t.subject_slug));
    // Brief 38: Odysee trends also expose same-day game-title entities from their titles/tags.
    const gameVariants = [];
    if (platform === 'odysee') {
      const seenGameSlugs = new Set();
      for (const t of validTrends) {
        for (const gameTrend of deriveGameTitleEntitiesForTrend(t)) {
          if (seenGameSlugs.has(gameTrend.subject_slug) || validTrends.some((v) => v.subject_slug === gameTrend.subject_slug)) continue;
          seenGameSlugs.add(gameTrend.subject_slug);
          gameVariants.push(gameTrend);
        }
      }
    }
    let orderedTrends = [...validTrends, ...gameVariants];
    const entitySelectionPolicy = 'metadata_visual_supply_precheck_then_next_same_day_trend_entity';
    const buildEntitySelection = (trend, harvestResult = null) => {
      const countRow = candidateCounts.find((c) => c.subject_slug === trend.subject_slug) || null;
      const derived = trend.derived_from_trend || null;
      const why = derived
        ? `same_day_odysee_trend_game_title_fallback_from_trend_${derived.subject_slug}_rank_${derived.rank}_after_precheck_skipped=${precheckSkipped.map((s) => s.subject_slug).join('|') || 'none'}`
        : (precheckSkipped.length ? `next_same_day_trend_entity_after_precheck_skipped=${precheckSkipped.map((s) => s.subject_slug).join('|')}` : 'pole_position_entity_clean_visual_supply_sufficient');
      return {
        policy: entitySelectionPolicy,
        chosen: {
          subject: trend.subject_name || trend.subject_slug,
          subject_slug: trend.subject_slug,
          rank: trend.rank ?? null,
          entity_kind: trend.entity_kind || 'primary',
          derived_from_trend: derived,
          why,
          expected_clean_candidates: countRow?.expected_clean_candidates ?? null,
          total_candidates: countRow?.total_candidates ?? null,
          candidates_by_source: countRow?.candidates_by_source || harvestResult?.candidate_counts_by_source || null,
          visual_supply: countRow?.visual_supply || null
        },
        precheck_skipped: precheckSkipped,
        fallback_used: Boolean(derived || precheckSkipped.length)
      };
    };

    // Brief 36/38: measure candidate supply, score expected clean visual supply from metadata,
    // try the cleanest measurable same-day entity first, keep live rank order on ties.
    if (typeof candidateScoreFn === 'function') {
      const limit = Math.max(1, Number(candidateScoreLimit) || 8);
      const scoreTargets = [...validTrends.slice(0, limit)];
      for (const g of gameVariants) {
        if (!scoreTargets.some((t) => t.subject_slug === g.subject_slug)) scoreTargets.push(g);
      }
      const scored = [];
      for (const t of scoreTargets) {
        let total = 0;
        let bySource = null;
        let scoreError = null;
        let expectedClean = null;
        let visualSupply = null;
        try {
          const score = await candidateScoreFn({
            platform,
            trend: t,
            entity_kind: t.entity_kind || 'primary',
            subject_name: t.subject_name || t.subject_slug,
            subject_slug: t.subject_slug,
            entity_tokens: t.entity_tokens || t.normalized_keywords || String(t.subject_slug).split('-'),
            normalized_keywords: t.normalized_keywords || String(t.subject_slug).split('-')
          });
          total = Number(score?.total ?? score?.total_candidates ?? 0) || 0;
          bySource = score?.by_source || score?.candidate_counts_by_source || null;
          const rawExpected = score?.expected_clean_candidates ?? score?.visual_supply?.expected_clean_candidates;
          expectedClean = rawExpected !== null && rawExpected !== undefined && Number.isFinite(Number(rawExpected)) ? Number(rawExpected) : null;
          visualSupply = score?.visual_supply || null;
          if (score?.error) scoreError = String(score.error);
        } catch (error) { scoreError = String(error?.message || error).slice(0, 240); }
        const row = {
          rank: t.rank ?? null, subject: t.subject_name || t.subject_slug, subject_slug: t.subject_slug,
          entity_kind: t.entity_kind || 'primary', derived_from_trend: t.derived_from_trend || null,
          total_candidates: total, expected_clean_candidates: expectedClean,
          candidates_by_source: bySource, visual_supply: visualSupply, error: scoreError
        };
        candidateCounts.push(row);
        scored.push({ trend: t, row });
      }
      const rankKey = (s) => {
        if (platform !== 'odysee' || s.row.expected_clean_candidates === null) return s.row.total_candidates;
        const cleanCreators = Number(s.row.visual_supply?.expected_clean_creators || 0);
        return cleanCreators * 1000 + s.row.expected_clean_candidates;
      };
      scored.sort((a, b) => (rankKey(b) - rankKey(a)) || (b.row.total_candidates - a.row.total_candidates) || (Number(a.trend.rank || 9999) - Number(b.trend.rank || 9999)));
      candidateCounts.splice(0, candidateCounts.length, ...scored.map((s) => s.row));
      if (platform === 'odysee') {
        for (const { trend: t, row } of scored) {
          if (row.expected_clean_candidates === null || row.expected_clean_candidates >= MIN_PREHECK_EXPECTED_CLEAN_SOURCES) continue;
          if (precheckSkipped.some((s) => s.subject_slug === t.subject_slug)) continue;
          precheckSkipped.push({
            subject: t.subject_name || t.subject_slug,
            subject_slug: t.subject_slug,
            rank: t.rank ?? null,
            source_trend_rank: t.derived_from_trend?.rank ?? t.rank ?? null,
            source_trend_slug: t.derived_from_trend?.subject_slug ?? null,
            entity_kind: t.entity_kind || 'primary',
            derivation: t.derived_from_trend?.derivation || null,
            expected_clean_candidates: row.expected_clean_candidates,
            expected_clean_creators: row.visual_supply?.expected_clean_creators ?? 0,
            total_candidates: row.total_candidates,
            threshold: MIN_PREHECK_EXPECTED_CLEAN_SOURCES,
            candidates_by_source: row.candidates_by_source,
            visual_supply: row.visual_supply,
            reason: 'metadata_precheck_expected_clean_visual_supply_thin_talking_head_or_slide_shaped'
          });
        }
      }
      const scoredSet = new Set(scored.map((s) => s.trend));
      orderedTrends = [...scored.map((s) => s.trend), ...orderedTrends.filter((t) => !scoredSet.has(t))];
    }

    // Answer 7c order for candidate k: pool cache first, then live entity harvest if short,
    // then candidate k+1 on shortfall. Brief 36/38 add supply ranking and metadata pre-check.
    for (let trendIdx = 0; trendIdx < orderedTrends.length; trendIdx += 1) {
      const trend = orderedTrends[trendIdx];
      if (!trend || !isValidSubjectSlug(trend.subject_slug)) continue;
      let rawPool = readJsonSafe(path.resolve(rootDir, poolPath), { clips: [] });
      let pool = normalizeFn(rawPool);
      let cacheMatches = matchPoolClipsToTrend(pool, trend, usedGlobal);
      let cacheCount = cacheMatches.length;
      const cacheKeys = new Set(cacheMatches.map(clipKeyOf).filter(Boolean));
      let matches = cacheMatches;
      let creators = countDistinctCreators(matches);
      let harvestedCount = 0;
      let ccCheck = dryRun ? 'not_run_dry_run' : 'not_run_cache_met_floor';
      let alloc = tryAllocate(matches, creators);
      let harvestResult = null;
      let harvestError = null;
      const scoredRow = candidateCounts.find((c) => c.subject_slug === trend.subject_slug) || null;
      const precheckThin = Boolean(platform === 'odysee' && scoredRow && scoredRow.expected_clean_candidates !== null
        && scoredRow.expected_clean_candidates < MIN_PREHECK_EXPECTED_CLEAN_SOURCES);

      if (!alloc && precheckThin) {
        if (!precheckSkipped.some((s) => s.subject_slug === trend.subject_slug)) precheckSkipped.push({
          subject: trend.subject_name || trend.subject_slug,
          subject_slug: trend.subject_slug,
          rank: trend.rank ?? null,
          source_trend_rank: trend.derived_from_trend?.rank ?? trend.rank ?? null,
          source_trend_slug: trend.derived_from_trend?.subject_slug ?? null,
          entity_kind: trend.entity_kind || 'primary',
          derivation: trend.derived_from_trend?.derivation || null,
          expected_clean_candidates: scoredRow.expected_clean_candidates,
          total_candidates: scoredRow.total_candidates,
          threshold: MIN_PREHECK_EXPECTED_CLEAN_SOURCES,
          candidates_by_source: scoredRow.candidates_by_source,
          visual_supply: scoredRow.visual_supply,
          reason: 'metadata_precheck_expected_clean_visual_supply_thin_talking_head_or_slide_shaped'
        });
        ccCheck = 'precheck_skipped_thin_clean_visual_supply';
      } else if (!alloc && !dryRun && typeof harvestFn === 'function') {
        const remainingSec = Math.floor((harvestBudgetMs - (Date.now() - platformStart)) / 1000);
        const remainingViable = platform === 'odysee'
          ? orderedTrends.slice(trendIdx + 1).filter((t) => {
              const r = candidateCounts.find((c) => c.subject_slug === t.subject_slug);
              return !r || r.expected_clean_candidates === null || r.expected_clean_candidates >= MIN_PREHECK_EXPECTED_CLEAN_SOURCES;
            }).length
          : 0;
        const candidateBudgetSec = remainingViable > 0 ? Math.max(240, Math.floor(remainingSec / Math.min(3, remainingViable + 1))) : remainingSec;
        if (remainingSec > 0) {
          try {
            harvestResult = await harvestFn({
              platform,
              entityKind: trend.entity_kind || 'primary',
              derivedFromTrend: trend.derived_from_trend || null,
              gameQuery: trend.subject_name || trend.entity_tokens.slice(0, 4).join('|'),
              entityName: trend.subject_name,
              entityTokens: trend.entity_tokens || trend.normalized_keywords || String(trend.subject_slug).split('-'),
              topicSlug: trend.subject_slug,
              topicName: trend.subject_name,
              topicTerms: trend.normalized_keywords,
              targetCount: REQUIRED_CLIP_COUNT,
              timeBudgetSec: candidateBudgetSec
            });
          } catch (error) {
            harvestError = String(error?.message || error);
            harvestResult = { error: harvestError };
          }
          const cc = harvestResult?.cc_checks_used || harvestResult?.cc_check || null;
          const ccList = Array.isArray(cc) ? cc.filter(Boolean) : (cc ? [String(cc)] : []);
          ccCheck = ccList.length ? ccList.join('; ') : (harvestError ? 'harvest_error_before_cc_check' : 'not_recorded');
          rawPool = readJsonSafe(path.resolve(rootDir, poolPath), { clips: [] });
          pool = normalizeFn(rawPool);
          matches = matchPoolClipsToTrend(pool, trend, usedGlobal);
          const newMatches = matches.filter((c) => !cacheKeys.has(clipKeyOf(c)));
          harvestedCount = newMatches.length;
          creators = countDistinctCreators(matches);
          alloc = tryAllocate(matches, creators);
          if (harvestResult?.candidate_counts_by_source && !candidateCounts.some((c) => c.subject_slug === trend.subject_slug)) {
            const bySource = harvestResult.candidate_counts_by_source;
            const total = Object.values(bySource).reduce((sum, n) => sum + (Number(n) || 0), 0);
            candidateCounts.push({
              rank: trend.rank ?? null, subject: trend.subject_name || trend.subject_slug, subject_slug: trend.subject_slug,
              entity_kind: trend.entity_kind || 'primary', derived_from_trend: trend.derived_from_trend || null,
              total_candidates: total, expected_clean_candidates: harvestResult?.visual_supply?.expected_clean_candidates ?? null,
              candidates_by_source: bySource, visual_supply: harvestResult?.visual_supply || null, error: harvestError || null
            });
          }
          const botAborted = Boolean(harvestResult?.bot_block_aborted)
            || String(harvestResult?.abort_reason || '').includes('bot_block_rate')
            || String(harvestError || '').includes('ERR_BOT_THROTTLE')
            || Number(harvestResult?.bot_block_rate || 0) > 0.30;
          if (botAborted) {
            abortCode = `ERR_BOT_THROTTLE_${platform.toUpperCase()}`;
            abortDetail = `bot_block_rate_exceeded_30_percent: attempts=${Number(harvestResult?.download_attempts || 0) + Number(harvestResult?.search_attempts || 0)}, bot_blocks=${Number(harvestResult?.bot_block_attempts || 0)}`;
          }
        } else if (!alloc) {
          ccCheck = 'not_run_harvest_time_budget_exhausted';
        }
      }

      const row = {
        trend, alloc, matches, creators, cacheCount, harvestedCount, ccCheck,
        servable: Boolean(alloc),
        harvestResult, harvestError
      };
      if (abortCode) { best = row; break; }
      if (row.servable) { winner = row; break; }
      if (!best || Number(trend.rank || 9999) < Number(best.trend.rank || 9999)) best = row;
    }

    if (winner) {
      for (const c of winner.alloc.all_clips || []) usedGlobal.add(clipKeyOf(c));
      resolved[platform] = { trend: winner.trend, alloc: winner.alloc };
      const entitySelection = buildEntitySelection(winner.trend, winner.harvestResult);
      platforms[platform] = {
        status: 'resolved',
        subject: winner.trend.subject_name || winner.trend.subject_slug,
        subject_slug: winner.trend.subject_slug,
        source: winner.trend.evidence_url || null,
        source_name: winner.trend.source_name || null,
        rank: winner.trend.rank ?? null,
        matches: winner.matches.length,
        creators: winner.creators,
        cache_clips: winner.cacheCount,
        harvested_clips: winner.harvestedCount,
        clean_matches: winner.matches.length,
        cc_check: winner.ccCheck,
        errorCode: null,
        ownerErrorCode: null,
        source_kind: BLOCKED_DIRECT_PLATFORMS.has(platform) ? 'same_day_proxy_switch_on' : 'same_platform_direct',
        proxy_switch: BLOCKED_DIRECT_PLATFORMS.has(platform) ? ALLOW_SAME_DAY_PROXY_TRENDS_ENV : null,
        proxy_switch_state: BLOCKED_DIRECT_PLATFORMS.has(platform) ? 'on' : 'off',
        candidate_counts: candidateCounts,
        candidate_counts_by_source: winner.harvestResult?.candidate_counts_by_source || null,
        download_strategy_stats: winner.harvestResult?.download_strategy_stats || null,
        download_routes: winner.harvestResult?.download_routes || null,
        rejection_stats: winner.harvestResult?.rejection_stats || null,
        download_attempts: winner.harvestResult?.download_attempts ?? null,
        candidates_found: winner.harvestResult?.candidates_found ?? null,
        entity_selection: entitySelection,
        chosen_entity: entitySelection.chosen.subject,
        chosen_entity_why: entitySelection.chosen.why
      };
      continue;
    }

    const row = best;
    if (!row) {
      platforms[platform] = {
        status: 'error', subject: null, subject_slug: null, source: null, source_name: null,
        rank: null, matches: 0, creators: 0, cache_clips: 0, harvested_clips: 0, clean_matches: 0,
        cc_check: 'not_run_no_valid_candidate', errorCode: errorCodeBase,
        ownerErrorCode: errorCodeBase
      };
      continue;
    }
    platforms[platform] = {
      status: 'error',
      subject: row.trend.subject_name || row.trend.subject_slug,
      subject_slug: row.trend.subject_slug,
      source: row.trend.evidence_url || null,
      source_name: row.trend.source_name || null,
      rank: row.trend.rank ?? null,
      matches: row.matches.length,
      creators: row.creators,
      cache_clips: row.cacheCount,
      harvested_clips: row.harvestedCount,
      clean_matches: row.matches.length,
      cc_check: row.ccCheck,
      errorCode: abortCode || errorCodeBase,
      ownerErrorCode: errorCodeBase,
      status_detail: abortDetail || row.harvestError || null,
      candidate_counts: candidateCounts,
      candidate_counts_by_source: row.harvestResult?.candidate_counts_by_source || null,
      download_strategy_stats: row.harvestResult?.download_strategy_stats || null,
      download_routes: row.harvestResult?.download_routes || null,
      rejection_stats: row.harvestResult?.rejection_stats || null,
      download_attempts: row.harvestResult?.download_attempts ?? null,
      candidates_found: row.harvestResult?.candidates_found ?? null,
      entity_selection: {
        policy: entitySelectionPolicy,
        chosen: null,
        precheck_skipped: precheckSkipped,
        fallback_used: precheckSkipped.length > 0
      },
      chosen_entity: null,
      chosen_entity_why: precheckSkipped.length ? `no_same_day_entity_cleared_floor_after_precheck_skipped=${precheckSkipped.map((s) => s.subject_slug).join('|')}` : null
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
