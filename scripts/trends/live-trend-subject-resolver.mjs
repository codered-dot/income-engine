import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const MIN_MATCHING_CANDIDATES = 42;
export const REQUIRED_CLIP_COUNT = 36; // 12 short + 24 long
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'into', 'over', 'your', 'what', 'why',
  'how', 'official', 'video', 'videos', 'shorts', 'live', 'new', 'best', 'top', 'full', 'watch',
  'reaction', 'podcast', 'interview', 'news', 'today', '2026', '2025', 'hd', '4k', '1080p', 'vs'
]);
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

export function normalizeTrendRecord({ platform, rank, region = 'US', rawTitle, extraTerms = [], evidenceUrl, itemUrl, capturedAt = new Date() }) {
  const cleaned = String(rawTitle || '').replace(/https?:\/\/\S+/g, ' ').replace(/[#|[\]()/*_:"'!?]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = cleaned.toLowerCase().split(/\s+/).filter((w) => w.length >= 2 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
  const bigrams = [];
  for (let i = 0; i < words.length - 1; i += 1) bigrams.push(`${words[i]} ${words[i + 1]}`);
  const normExtra = extraTerms.map((t) => String(t).toLowerCase().trim()).filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  const normalized_keywords = [...new Set([...bigrams.slice(0, 3), ...words.slice(0, 6), ...normExtra])].slice(0, 10);
  const subject_slug = (words.slice(0, 4).join('-') || `${platform}-trend-${rank}`).replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  const subject_name = cleaned.split(/\s+/).slice(0, 5).join(' ').slice(0, 48) || subject_slug;
  const iso = capturedAt instanceof Date ? capturedAt.toISOString() : String(capturedAt);
  const day = iso.slice(0, 10);
  return {
    trend_id: `${platform}:${region}:${day}:${rank}:${subject_slug}`,
    platform,
    source_platform: platform,
    rank: Number(rank),
    region,
    captured_at_utc: iso,
    captured_date: day,
    raw_title: String(rawTitle || '').trim(),
    subject_slug,
    subject_name,
    normalized_keywords,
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
  const kw = trend.normalized_keywords || trend.topic_entities || [trend.subject_name];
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
  if (platform === 'youtube') {
    for (const host of ['https://inv.nadeko.net', 'https://yewtu.be']) {
      try {
        const ev = `${host}/api/v1/trending?region=US`;
        const r = await fetchImpl(ev, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
        if (!r.ok) continue;
        const arr = await r.json();
        if (Array.isArray(arr) && arr.length) {
          return arr.slice(0, 20).map((v, i) => normalizeTrendRecord({
            platform, rank: i + 1, rawTitle: v.title, extraTerms: v.keywords || [], evidenceUrl: ev,
            itemUrl: `https://www.youtube.com/watch?v=${v.videoId}`
          }));
        }
      } catch {}
    }
    try {
      const ev = 'https://www.youtube.com/gaming/trending';
      const r = await fetchImpl(ev, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (r.ok) {
        const html = await r.text();
        for (const m of [...html.matchAll(/"videoRenderer":\{"videoId":"([^"]{11})".*?"title":\{"runs":\[\{"text":"([^"]+)"/g)].slice(0, 20)) {
          out.push(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: m[2], evidenceUrl: ev, itemUrl: `https://www.youtube.com/watch?v=${m[1]}` }));
        }
      }
    } catch {}
  } else if (platform === 'tiktok') {
    const ccUrl = 'https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/en';
    try {
      const r = await fetchImpl(ccUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
      if (r.ok) {
        const html = await r.text();
        for (const m of html.matchAll(/"hashtagName":"([^"]+)"/g)) {
          out.push(normalizeTrendRecord({ platform, rank: out.length + 1, rawTitle: m[1].replace(/_/g, ' '), extraTerms: [m[1]], evidenceUrl: ccUrl }));
          if (out.length >= 20) break;
        }
      }
    } catch {}
  } else if (platform === 'rumble') {
    for (const ev of ['https://rumble.com/videos?sort=views&date=today', 'https://rumble.com/editor-picks']) {
      try {
        const r = await fetchImpl(ev, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12000) });
        if (!r.ok) continue;
        const html = await r.text();
        const rows = [...html.matchAll(/href="(\/v[a-z0-9-]+\.html)"[^>]*>[\s\S]{0,400}?<h3[^>]*>([^<]+)<\/h3>/gi)];
        if (rows.length) {
          return rows.slice(0, 20).map((m, i) => normalizeTrendRecord({
            platform, rank: i + 1, rawTitle: m[2].trim(), evidenceUrl: ev, itemUrl: `https://rumble.com${m[1]}`
          }));
        }
      } catch {}
    }
  } else if (platform === 'odysee') {
    const rpc = 'https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search';
    try {
      const r = await fetchImpl(rpc, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'claim_search', params: { order_by: ['trending_group'], claim_type: ['stream'], stream_types: ['video'], no_totals: true, page_size: 25 } }),
        signal: AbortSignal.timeout(12000)
      });
      if (r.ok) {
        const items = (await r.json())?.result?.items || [];
        return items.slice(0, 20).map((it, i) => normalizeTrendRecord({
          platform, rank: i + 1, rawTitle: it.value?.title || it.name, extraTerms: it.value?.tags || [],
          evidenceUrl: rpc, itemUrl: `https://odysee.com/${it.name}:${it.claim_id}`
        }));
      }
    } catch {}
  }
  return out;
}

export async function loadSameDayRankedTrends({ platform, rootDir = process.cwd(), todayUtc = new Date().toISOString().slice(0, 10), fetchImpl = fetch }) {
  const candidates = [];
  const seen = new Set();
  const addCandidate = (record) => {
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
        const title = live?.metrics?.top?.title || live?.top?.title;
        const evidenceUrl = live?.evidenceUrl || live?.url || live?.metrics?.top?.url || live?.top?.url;
        if (live?.ok && title && typeof evidenceUrl === 'string' && /^https?:\/\//i.test(evidenceUrl)) {
          addCandidate(normalizeTrendRecord({
            platform, rank: 1, rawTitle: title,
            evidenceUrl,
            itemUrl: live?.metrics?.top?.url || live?.top?.url,
            capturedAt: live.checked_at || live.checked_at_utc || new Date()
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

export async function resolvePlatformBriefingSubjectsWithHarvest({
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

  for (const platform of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    const ranked = await trendLoader({ platform, rootDir, todayUtc, fetchImpl });
    let winner = null;

    for (const trend of ranked) {
      let rawPool = readJsonSafe(path.resolve(rootDir, poolPath), { clips: [] });
      let pool = normalizeFn(rawPool);
      let matches = matchPoolClipsToTrend(pool, trend, usedGlobal);

      if (!dryRun && matches.length < MIN_MATCHING_CANDIDATES && typeof harvestFn === 'function') {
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
      }

      if (!dryRun && matches.length < MIN_MATCHING_CANDIDATES) continue;
      try {
        const alloc = allocateFn(matches, {
          retiredClipKeys: usedGlobal,
          shortCount: 12,
          longCount: 24,
          minBroadcasters: 6,
          maxPerBroadcaster: 8
        });
        if (!alloc || (alloc.all_clips || []).length < REQUIRED_CLIP_COUNT) continue;
        for (const c of alloc.all_clips) usedGlobal.add(c.clip_key || c.clip_id);
        winner = { trend, alloc };
        break;
      } catch {
        continue;
      }
    }

    if (!winner) {
      throw new Error(`ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`);
    }
    resolved[platform] = winner;
  }
  return resolved;
}
