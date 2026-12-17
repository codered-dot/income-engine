#!/usr/bin/env node
/**
 * Pre-run VIRALITY BRIEFING collector (keyless, zero spend).
 *
 * Specification: plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md section 1.
 * The collector reads free public sources across ALL categories, records the
 * exact evidence URL, checked timestamp, HTTP status and raw metrics for every
 * signal, and never hides a blocked or failed source behind an invented
 * number. Stale signals (> 6 h) fail closed.
 *
 * CLI:
 *   node scripts/briefing/collect-briefing.mjs [--out path] [--now ISO] [--help]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATEGORIES,
  DEFAULT_SOURCE_WEIGHTS,
  FALLBACK_MIN_HEAT,
  MIN_HEAT,
  MIN_NON_TWITCH_SOURCES,
  MIN_SOURCE_SCORE,
  STALE_AFTER_HOURS,
  altScore,
  classifyCategory,
  cooldownPenaltyForTopic,
  evaluateAcceptance,
  freshnessProblems,
  loadSourceWeights,
  round,
  saturationPenalty,
  searchScore,
  slugifyTopic,
  socialScore,
  totalHeat,
  twitchScore,
  wikiZ,
} from "./heat.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
export const ROOT_DEFAULT = resolve(HERE, "../..");
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 codered-briefing/1.0";
const WIKI_UA = "codered-briefing/1.0 (ops@yourdomain.org)";
const TWITCH_CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko";

export const PLATFORMS = Object.freeze([
  "youtube_shorts",
  "youtube_long",
  "tiktok",
  "rumble",
  "odysee",
  "dailymotion",
]);

export const SOURCE_URLS = Object.freeze({
  virlo: ["https://virlo.ai/trending", "https://virlo.ai/research-agents/gaming-esports", "https://virlo.ai/research-agents/faceless-gaming"],
  google_trends: [
    "https://trends.google.com/trending/rss?geo=US",
    "https://trends.google.com/trending/rss?geo=GB",
    "https://trends.google.com/trending/rss?geo=DE",
  ],
  hacker_news: "https://hn.algolia.com/api/v1/search_by_date",
  wikipedia: "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/all-agents",
  youtube_suggest: "https://suggestqueries.google.com/complete/search",
  youtube_search: "https://www.youtube.com/results",
  twitch_gql: "https://gql.twitch.tv/gql",
  tiktok_tag: "https://www.tiktok.com/tag",
  tiktok_creative_center: "https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/en",
  rumble: ["https://rumble.com/browse/gaming", "https://rumble.com/videos?sort=views&date=today", "https://rumble.com/shorts"],
  odysee_search: "https://lighthouse.odysee.tv/search",
  odysee_views: "https://api.odysee.com/file/view_count",
  dailymotion: "https://api.dailymotion.com/videos",
});

const SOURCE_EVIDENCE_NAMES = {
  youtube_shorts: ["youtube", "google_trends"],
  youtube_long: ["youtube", "google_trends"],
  tiktok: ["tiktok", "virlo"],
  rumble: ["rumble"],
  odysee: ["odysee"],
  dailymotion: ["dailymotion"],
};

const PLATFORM_WEIGHTS = {
  youtube_shorts: { search: 0.45, social: 0.25, twitch: 0.2, alt: 0.1 },
  youtube_long: { search: 0.45, social: 0.25, twitch: 0.2, alt: 0.1 },
  tiktok: { social: 0.5, search: 0.2, twitch: 0.2, alt: 0.1 },
  rumble: { alt: 0.45, twitch: 0.25, search: 0.2, social: 0.1 },
  odysee: { alt: 0.45, search: 0.3, twitch: 0.15, social: 0.1 },
  dailymotion: { alt: 0.55, search: 0.25, twitch: 0.1, social: 0.1 },
};

export const CATEGORY_TAXONOMY = CATEGORIES;

// ---------------------------------------------------------------------------
// Small shared helpers
// ---------------------------------------------------------------------------
export function stripHtml(value) {
  return String(value ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

export function parseCount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? "").toLowerCase().replace(/,/g, "").replace(/\s+/g, " ").trim();
  const m = /(-?\d+(?:\.\d+)?)\s*(k|m|b|million|billion|thousand)?/.exec(raw);
  if (!m) return 0;
  const n = Number(m[1]);
  const unit = m[2] || "";
  if (unit === "k" || unit === "thousand") return Math.round(n * 1e3);
  if (unit === "m" || unit === "million") return Math.round(n * 1e6);
  if (unit === "b" || unit === "billion") return Math.round(n * 1e9);
  return Math.round(n);
}

function median(values) {
  const list = (values || []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
}

function mean(values) {
  const list = (values || []).map(Number).filter(Number.isFinite);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
}

function std(values) {
  const list = (values || []).map(Number).filter(Number.isFinite);
  if (!list.length) return 0;
  const m = mean(list);
  return Math.sqrt(list.reduce((sum, x) => sum + (x - m) ** 2, 0) / list.length);
}

function compactDate(ms) {
  return new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
}

function domain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "web";
  }
}

function walkJson(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walkJson(item, visit);
    return;
  }
  visit(node);
  for (const value of Object.values(node)) walkJson(value, visit);
}

// ---------------------------------------------------------------------------
// Pure parsers (exported for offline tests)
// ---------------------------------------------------------------------------
export function parseGoogleTrendsRss(xml, geo = "US") {
  const items = [];
  const blocks = String(xml || "").match(/<item>([\s\S]*?)<\/item>/g) || [];
  for (const block of blocks) {
    const tag = (name) => {
      const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i").exec(block);
      return m ? stripHtml(m[1]) : "";
    };
    const title = tag("title");
    if (!title) continue;
    const pubRaw = tag("pubDate") || tag("ht:pubDate");
    const pub = Date.parse(pubRaw);
    const traffic = tag("ht:approx_traffic");
    const newsUrl = tag("ht:news_item_url");
    const link = newsUrl || tag("link") || `https://trends.google.com/trending/rss?geo=${geo}`;
    items.push({
      topic: title,
      approx_traffic: parseCount(traffic),
      approx_traffic_raw: traffic || null,
      pub_date_utc: Number.isFinite(pub) ? new Date(pub).toISOString() : null,
      news_url: newsUrl || null,
      evidence_url: link,
      geo,
      raw_title: title,
    });
  }
  return items;
}

export function parseVirloHtml(html, url = SOURCE_URLS.virlo[0], checkedAt = null) {
  const topics = [];
  const seen = new Set();
  const push = (row) => {
    const name = String(row?.topic_name ?? row?.topic ?? row?.name ?? row?.title ?? "").trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    topics.push({
      topic: name,
      category_hint: String(row?.category ?? row?.industry ?? row?.vertical ?? "").trim() || null,
      views_per_hour: Number.isFinite(Number(row?.views_per_hour ?? row?.viewsPerHour ?? row?.vph)) ? Number(row?.views_per_hour ?? row?.viewsPerHour ?? row?.vph) : null,
      momentum_label: row?.momentum_label ?? row?.momentum ?? row?.trend ?? null,
      outlier_hooks: Array.isArray(row?.outlier_hooks) ? row.outlier_hooks : Array.isArray(row?.hooks) ? row.hooks : [],
      example_urls: Array.isArray(row?.example_urls) ? row.example_urls : [],
      evidence_url: url,
      checked_at_utc: checkedAt,
    });
  };
  const nextData = /<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(String(html || ""));
  if (nextData) {
    try {
      const data = JSON.parse(nextData[1]);
      walkJson(data, (node) => {
        if (node && typeof node === "object" && (node.topic_name || (node.name && (node.views_per_hour !== undefined || node.viewsPerHour !== undefined)))) {
          push(node);
        }
      });
    } catch {
      /* fall through to HTML scan */
    }
  }
  if (!topics.length) {
    const text = String(html || "");
    const re = /"topic_name"\s*:\s*"([^"]+)"[\s\S]{0,400}?"views_per_hour"\s*:\s*(\d+(?:\.\d+)?)/g;
    let m;
    while ((m = re.exec(text))) {
      push({ topic_name: m[1], views_per_hour: Number(m[2]) });
    }
  }
  return topics;
}

export function parseHackerNews(json, { now = Date.now(), query = "" } = {}) {
  const hits = Array.isArray(json?.hits) ? json.hits : [];
  const out = [];
  for (const hit of hits) {
    const createdAt = Number(hit?.created_at_i);
    if (!Number.isFinite(createdAt)) continue;
    const createdMs = createdAt * 1000;
    if (createdMs < now - 48 * HOUR_MS || createdMs > now + 60_000) continue;
    const points = Number(hit.points) || 0;
    const ageHours = Math.max((now - createdMs) / HOUR_MS, 1);
    out.push({
      object_id: String(hit.objectID ?? hit.object_id ?? ""),
      title: String(hit.title ?? "").trim(),
      url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID ?? ""}`,
      points,
      num_comments: Number(hit.num_comments) || 0,
      created_at_i: createdAt,
      created_at_utc: new Date(createdMs).toISOString(),
      points_per_hour: round(points / ageHours, 4),
      query,
    });
  }
  return out;
}

export function parseYouTubeSuggest(text) {
  const raw = String(text || "").trim();
  let data = null;
  const jsonp = /^[^[(]*\(([\s\S]*)\)\s*;?$/.exec(raw);
  try {
    data = JSON.parse(jsonp ? jsonp[1] : raw);
  } catch {
    const start = raw.indexOf("[");
    const end = raw.lastIndexOf("]");
    if (start >= 0 && end > start) {
      try { data = JSON.parse(raw.slice(start, end + 1)); } catch { data = null; }
    }
  }
  if (!Array.isArray(data)) return [];
  const list = Array.isArray(data[1]) ? data[1] : [];
  return list.map((row) => (Array.isArray(row) ? String(row[0] ?? "") : String(row ?? ""))).filter(Boolean);
}

export function parseYouTubeSearch(html, { now = Date.now(), query = "" } = {}) {
  const text = String(html || "");
  const m = /var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/.exec(text)
    || /ytInitialData"?\]?\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/.exec(text);
  if (!m) return { ok: false, reason: "ytInitialData not found", items: [] };
  let data;
  try { data = JSON.parse(m[1]); } catch { return { ok: false, reason: "ytInitialData is not valid JSON", items: [] }; }
  const items = [];
  walkJson(data, (node) => {
    if (node.videoRenderer) {
      const v = node.videoRenderer;
      const title = (v.title?.runs || []).map((r) => r.text).join("") || v.title?.simpleText || "";
      const viewsText = v.viewCountText?.simpleText ?? (v.viewCountText?.runs || []).map((r) => r.text).join("") ?? "";
      const published = v.publishedTimeText?.simpleText ?? null;
      const length = v.lengthText?.simpleText ?? null;
      const id = v.videoId || null;
      const url = id ? `https://www.youtube.com/watch?v=${id}` : null;
      if (title) {
        items.push({
          video_id: id,
          title,
          url,
          views: parseCount(viewsText),
          views_raw: viewsText || null,
          published_time_text: published,
          length_text: length,
          is_shorts: /shorts/i.test(url || "") || (length ? /^0?:\d\d$/.test(length) : false),
          query,
        });
      }
    }
    if (node.shortsLockupViewModel) {
      const s = node.shortsLockupViewModel;
      const acc = String(s.accessibilityText || "");
      const bits = acc.split(",").map((x) => x.trim());
      const title = bits[0] || "";
      const viewsBit = bits.find((b) => /views?/i.test(b)) || "";
      const published = bits.find((b) => /ago/i.test(b)) || null;
      const entityId = String(s.entityId || "").replace(/^shorts-shelf-item-/, "");
      if (title) {
        items.push({
          video_id: entityId || null,
          title,
          url: entityId ? `https://www.youtube.com/shorts/${entityId}` : null,
          views: parseCount(viewsBit),
          views_raw: viewsBit || null,
          published_time_text: published,
          length_text: null,
          is_shorts: true,
          query,
        });
      }
    }
  });
  return { ok: true, items, parsed_at_utc: new Date(now).toISOString() };
}

export function parseTwitchTopGames(json) {
  const edges = json?.data?.games?.edges;
  if (!Array.isArray(edges)) return { ok: false, games: [], reason: "Twitch GQL games.edges missing" };
  const games = edges.map((edge) => {
    const node = edge?.node || {};
    return {
      id: String(node.id ?? ""),
      name: String(node.name ?? node.displayName ?? "").trim(),
      viewers: Number(node.viewersCount ?? node.viewers ?? 0) || 0,
    };
  }).filter((g) => g.name);
  return { ok: true, games };
}

export function parseTwitchClips(json, { game = null } = {}) {
  const edges = json?.data?.game?.clips?.edges;
  if (!Array.isArray(edges)) return { ok: false, clips: [], reason: "Twitch GQL game.clips.edges missing" };
  const clips = edges.map((edge) => {
    const node = edge?.node || {};
    const created = node.createdAt || node.created_at || null;
    const width = Number(node.videoWidth ?? node.width ?? 0);
    const height = Number(node.videoHeight ?? node.height ?? 0);
    return {
      id: String(node.id ?? ""),
      url: node.url || null,
      title: String(node.title ?? "").trim(),
      views: Number(node.viewCount ?? node.views ?? 0) || 0,
      duration: Number(node.duration ?? 0) || 0,
      created_at: created,
      broadcaster_id: String(node.broadcaster?.id ?? node.broadcaster_id ?? ""),
      broadcaster_name: String(node.broadcaster?.displayName ?? node.broadcaster?.login ?? node.broadcaster_name ?? ""),
      language: node.language || null,
      vod_offset: node.vodOffset ?? null,
      width: width || null,
      height: height || null,
      game,
    };
  }).filter((clip) => clip.id);
  return { ok: true, clips };
}

export function parseTikTokTag(html, url = null, checkedAt = null) {
  const text = String(html || "");
  const script = /<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i.exec(text);
  const videoList = [];
  let tagViewCount = null;
  let trendIds = [];
  if (script) {
    try {
      const data = JSON.parse(script[1]);
      walkJson(data, (node) => {
        const stats = node?.stats || node?.statistics || node?.itemStats;
        if (stats && typeof stats === "object") {
          const play = Number(stats.playCount ?? stats.play_count);
          if (Number.isFinite(play)) {
            videoList.push({
              play_count: play,
              digg_count: Number(stats.diggCount ?? 0) || 0,
              comment_count: Number(stats.commentCount ?? 0) || 0,
              share_count: Number(stats.shareCount ?? 0) || 0,
              collect_count: Number(stats.collectCount ?? 0) || 0,
              duration: Number(node?.video?.duration ?? node?.duration ?? 0) || 0,
            });
          }
        }
        const tv = node?.challengeInfo?.stats?.viewCount ?? node?.tagStats?.viewCount ?? node?.viewCount;
        if (tagViewCount === null && tv !== undefined && Number.isFinite(Number(tv))) tagViewCount = Number(tv);
        if (Array.isArray(node?.trendingTagIds)) trendIds.push(...node.trendingTagIds.map(String));
        if (typeof node?.hashtagId === "string" && node?.isTrending) trendIds.push(node.hashtagId);
      });
    } catch {
      return { ok: false, reason: "TikTok hydration JSON is invalid", tag_view_count: null, recent_video_play_counts: [], raw: null };
    }
  }
  if (!videoList.length && tagViewCount === null && !/itemList|challengeInfo/.test(text)) {
    const loginWall = /login|Log in|sign up/i.test(text);
    return {
      ok: false,
      reason: loginWall ? "login wall: no item list in the page" : "no hydration data / itemList in the page",
      tag_view_count: null,
      recent_video_play_counts: [],
      raw: null,
    };
  }
  const views = videoList.reduce((sum, v) => sum + v.play_count, 0);
  const shares = videoList.reduce((sum, v) => sum + v.share_count, 0);
  const comments = videoList.reduce((sum, v) => sum + v.comment_count, 0);
  const durations = videoList.map((v) => v.duration).filter((d) => d > 0);
  return {
    ok: true,
    tag_view_count: tagViewCount,
    recent_video_play_counts: videoList.map((v) => v.play_count),
    recent_video_share_counts: videoList.map((v) => v.share_count),
    share_to_view_ratio: views > 0 ? round(shares / views, 6) : 0,
    comment_to_view_ratio: views > 0 ? round(comments / views, 6) : 0,
    median_duration_sec: round(median(durations), 2),
    trending_tag_ids: [...new Set(trendIds)],
    evidence_url: url,
    checked_at_utc: checkedAt,
  };
}

export function parseRumbleHtml(html, url = null, checkedAt = null) {
  const text = String(html || "");
  const challenge = /Just a moment|cf-chl|Cloudflare|Performing security verification/i.test(text) && !/video-item--title/.test(text);
  if (challenge) {
    return { ok: false, reason: "Cloudflare/bot challenge; no video cards readable", items: [], top_gaming_views_24h: null, evidence_url: url, checked_at_utc: checkedAt };
  }
  const titles = [...text.matchAll(/class="[^"]*video-item--title[^"]*"[^>]*>([\s\S]*?)<\/(?:h3|a|div|span)>/gi)]
    .map((m) => stripHtml(m[1]))
    .filter(Boolean);
  const views = [...text.matchAll(/class="[^"]*video-item--views[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div)>/gi)]
    .map((m) => parseCount(stripHtml(m[1])));
  const durations = [...text.matchAll(/class="[^"]*video-item--duration[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div)>/gi)]
    .map((m) => {
      const parts = stripHtml(m[1]).split(":").map(Number);
      return parts.reduce((sum, part) => sum * 60 + (Number.isFinite(part) ? part : 0), 0);
    });
  const links = [...text.matchAll(/href="(https:\/\/rumble\.com\/[^"]+)"/gi)].map((m) => m[1]);
  const items = titles.map((title, i) => ({
    title,
    views: views[i] ?? null,
    duration_sec: durations[i] ?? null,
    url: links[i] || url,
  }));
  const keywords = ["uncut", "rage", "cheater", "tournament", "drama"];
  const highVelocityKeywords = keywords.filter((k) => new RegExp(k, "i").test(text));
  return {
    ok: titles.length > 0,
    reason: titles.length ? null : "no video cards in the page",
    items,
    top_gaming_views_24h: views.length ? Math.max(...views) : null,
    shorts_vs_long_ratio: durations.length
      ? round(durations.filter((d) => d > 0 && d <= 60).length / Math.max(durations.filter((d) => d > 60).length, 1), 4)
      : null,
    high_velocity_keywords: highVelocityKeywords,
    evidence_url: url,
    checked_at_utc: checkedAt,
  };
}

export function parseOdyseeSearch(json, { now = Date.now() } = {}) {
  const items = Array.isArray(json?.result?.items)
    ? json.result.items
    : Array.isArray(json?.items)
      ? json.items
      : Array.isArray(json?.claims)
        ? json.claims
        : null;
  if (!items) return { ok: false, reason: "Odysee search JSON has no items array", items: [] };
  const parsed = items.map((item) => {
    const value = item?.value || item || {};
    return {
      claim_id: String(item?.claim_id ?? item?.claimId ?? item?.id ?? ""),
      title: String(value.title ?? item?.title ?? item?.name ?? "").trim(),
      release_time: Number(item?.release_time ?? value.release_time ?? item?.timestamp ?? 0) || null,
      duration: Number(value.video?.duration ?? value.duration ?? item?.duration ?? 0) || null,
      canonical_url: item?.canonical_url ?? item?.permanent_url ?? null,
      effective_amount: Number(item?.meta?.effective_amount ?? item?.effective_amount ?? 0) || 0,
    };
  }).filter((item) => item.title);
  const todayCount = parsed.filter((item) => item.release_time && Number(item.release_time) * 1000 >= now - DAY_MS).length;
  return {
    ok: true,
    items: parsed,
    result_count_today: todayCount,
    competing_titles: parsed.slice(0, 10).map((p) => p.title),
    claim_ids: parsed.map((p) => p.claim_id).filter(Boolean),
  };
}

export function parseOdyseeViews(json) {
  const raw = json?.data ?? json?.result ?? json?.views ?? json;
  let views = 0;
  let found = false;
  if (raw && typeof raw === "object") {
    for (const value of Object.values(raw)) {
      const n = Number(typeof value === "object" ? (value?.views ?? value?.view_count ?? value?.count) : value);
      if (Number.isFinite(n)) {
        views += n;
        found = true;
      }
    }
  }
  return found ? { ok: true, views_24h: views } : { ok: false, reason: "no view count in Odysee response", views_24h: null };
}

export function parseDailymotion(json) {
  if (!Array.isArray(json?.list)) return { ok: false, reason: "Dailymotion list missing", items: [] };
  const items = json.list.map((v) => ({
    id: String(v.id ?? ""),
    title: String(v.title ?? "").trim(),
    views_total: Number(v.views_total ?? 0) || 0,
    views_last_hour: Number(v.views_last_hour ?? 0) || 0,
    views_last_day: Number(v.views_last_day ?? 0) || 0,
    duration: Number(v.duration ?? 0) || 0,
    tags: Array.isArray(v.tags) ? v.tags : String(v.tags || "").split(",").map((t) => t.trim()).filter(Boolean),
    channel: v.channel || null,
    created_time: Number(v.created_time ?? 0) || 0,
    url: v.id ? `https://www.dailymotion.com/video/${v.id}` : null,
  }));
  const tagCounts = new Map();
  for (const item of items) for (const tag of item.tags) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  return {
    ok: true,
    items,
    views_last_hour_total: items.reduce((sum, v) => sum + v.views_last_hour, 0),
    views_last_day_total: items.reduce((sum, v) => sum + v.views_last_day, 0),
    top_tags: [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tag]) => tag),
    median_duration: round(median(items.map((v) => v.duration)), 2),
    gaming_velocity_index: round(items.reduce((sum, v) => sum + v.views_last_hour, 0) / 10, 2),
  };
}

export function parseWikipediaPageviews(json, { now = Date.now() } = {}) {
  const items = Array.isArray(json?.items) ? json.items : [];
  if (!items.length) return { ok: false, reason: "Wikipedia pageviews items missing", views_last_24h: null, baseline_7d_mean: null, baseline_7d_std: null, wiki_z: null };
  const days = items.map((item) => ({
    date: String(item.timestamp || "").slice(0, 8),
    views: Number(item.views ?? item.views_daily ?? 0) || 0,
  })).filter((d) => d.date);
  if (!days.length) return { ok: false, reason: "Wikipedia pageviews items have no dates", views_last_24h: null, baseline_7d_mean: null, baseline_7d_std: null, wiki_z: null };
  const today = compactDate(now);
  const sorted = days.sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  const viewsLast = last.date === today ? last.views : last.views;
  const prior = sorted.slice(Math.max(0, sorted.length - 8), sorted.length - 1).map((d) => d.views);
  const baseline = prior.length ? prior : sorted.slice(0, -1).map((d) => d.views);
  const mean7 = mean(baseline);
  const std7 = std(baseline);
  return {
    ok: true,
    views_last_24h: viewsLast,
    baseline_7d_mean: round(mean7, 4),
    baseline_7d_std: round(std7, 4),
    wiki_z: round(wikiZ({ views_last_24h: viewsLast, baseline_7d_mean: mean7, baseline_7d_std: std7 }), 4),
    days: sorted.length,
    evidence_url: null,
  };
}

// ---------------------------------------------------------------------------
// Evidence session with per-source request caps
// ---------------------------------------------------------------------------
class EvidenceSession {
  constructor({ fetchImpl = globalThis.fetch, now = Date.now(), timeoutMs = 6000 } = {}) {
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.timeoutMs = timeoutMs;
    this.requests = [];
    this.counts = new Map();
  }

  async request(source, url, { method = "GET", headers = {}, body = null, cap = 3 } = {}) {
    const used = this.counts.get(source) || 0;
    if (used >= cap) {
      const rec = {
        source, url, method, http_status: null, checked_at_utc: new Date(this.now).toISOString(),
        ok: false, error: `request cap reached (${cap})`, skipped: true,
      };
      this.requests.push(rec);
      return rec;
    }
    this.counts.set(source, used + 1);
    const checked_at_utc = new Date(this.now).toISOString();
    const rec = { source, url, method, checked_at_utc, http_status: null, ok: false, text: "", json: null, error: null };
    try {
      if (typeof this.fetchImpl !== "function") throw new Error("no fetch implementation");
      const res = await this.fetchImpl(url, {
        method,
        headers: { "user-agent": source === "wikipedia" ? WIKI_UA : BROWSER_UA, "accept-language": "en-US,en;q=0.9", ...headers },
        body: body ?? undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      rec.http_status = Number(res?.status ?? 0) || null;
      rec.ok = Boolean(res?.ok);
      rec.text = await res.text();
      try { rec.json = JSON.parse(rec.text); } catch { rec.json = null; }
    } catch (err) {
      rec.error = String(err?.name === "TimeoutError" ? `timeout after ${this.timeoutMs} ms` : err?.message || err).slice(0, 300);
    }
    this.requests.push(rec);
    return rec;
  }
}

function sourceRecord({ source, url, http_status, checked_at_utc, ok, reason = null, raw = {}, evidence = [] }) {
  return {
    source,
    url,
    evidence_url: url,
    http_status: http_status ?? null,
    checked_at_utc,
    ok: Boolean(ok),
    reason: ok ? null : (reason || "unavailable"),
    raw,
    evidence: Array.isArray(evidence) ? evidence : [],
  };
}

// ---------------------------------------------------------------------------
// Candidate construction and scoring
// ---------------------------------------------------------------------------
function addCandidate(map, { topic, category = null, source, evidence = {}, now }) {
  const name = String(topic ?? "").trim();
  if (!name) return null;
  const slug = slugifyTopic(name);
  if (!slug) return null;
  const cat = category || classifyCategory(name);
  const key = `${slug}|${cat}`;
  if (!map.has(key)) {
    map.set(key, {
      topic: name,
      slug,
      category: cat,
      gaming: cat === "games",
      sources: {},
      raw_signals: {},
      evidence: [],
    });
  }
  const cand = map.get(key);
  const checked_at_utc = evidence.checked_at_utc || new Date(now).toISOString();
  const ev = {
    source,
    evidence_url: evidence.evidence_url || null,
    checked_at_utc,
    http_status: evidence.http_status ?? null,
    score: Number(evidence.score ?? 0),
    metrics: evidence.metrics || null,
  };
  if (ev.evidence_url) cand.evidence.push(ev);
  if (evidence.signal && !cand.raw_signals[source]) cand.raw_signals[source] = evidence.signal;
  if (evidence.metrics && !cand.sources[source]) cand.sources[source] = evidence.metrics;
  return cand;
}

function extractHooks(text) {
  const rules = [
    { pattern: /\b(patch|nerf|buff|bug|exploit|broken)\b/i, angle: "Forensic Meta / Patch-Break Breakdown", short_archetype: "patch_bug_expose", long_archetype: "4_act_meta_evolution" },
    { pattern: /\b(rage|fail|throw|karma)\b/i, angle: "3-Tier Escalating Disaster / Instant Karma Arc", short_archetype: "3_tier_escalation", long_archetype: "ranked_chaos_countdown" },
    { pattern: /\b(tournament|esports|clutch|final|championship|playoff)\b/i, angle: "0.1% Reaction / Clutch Forensics", short_archetype: "impossible_clutch_countdown", long_archetype: "tournament_clutch_chronicle" },
    { pattern: /\b(indie|new release|secret|strategy|mechanic|update)\b/i, angle: "Secret Strat / Unseen Mechanic Discovery", short_archetype: "secret_mechanic_reveal", long_archetype: "mechanic_deep_dive_compendium" },
  ];
  for (const rule of rules) if (rule.pattern.test(text)) return rule;
  return null;
}

function scoreCandidate(cand, { weights, now, history }) {
  const raw = cand.raw_signals;
  const tw = twitchScore({ clips: raw.twitch?.clips || [], now });
  const so = socialScore({
    virlo_views_per_hour: raw.virlo?.views_per_hour ?? 0,
    momentum_label: raw.virlo?.momentum_label ?? null,
    tiktok: raw.tiktok || null,
  });
  const se = searchScore({
    google_trends_hit: Boolean(raw.google_trends?.hit),
    wiki_z: raw.wikipedia?.wiki_z ?? 0,
    yt_suggest_velocity_hits: raw.youtube?.suggest_velocity_hits ?? 0,
    hn_points_48h: raw.hacker_news?.points_48h ?? 0,
  });
  const alt = altScore({
    rumble_views_24h: raw.rumble?.top_views_24h ?? 0,
    dailymotion_views_last_hour: raw.dailymotion?.views_last_hour ?? 0,
    odysee_result_count_today: raw.odysee?.result_count_today ?? null,
    s_twitch: tw.S_twitch,
  });
  const P_sat = saturationPenalty(raw.youtube?.saturation_count ?? 0);
  const P_cool = cooldownPenaltyForTopic(cand.topic, { history, now });
  const heat = totalHeat({
    S_twitch: tw.S_twitch, S_social: so.S_social, S_search: se.S_search, S_alt: alt.S_alt,
    P_sat, P_cool, weights,
  });
  const nonTwitch = cand.evidence.filter((e) => ["virlo", "google_trends", "wikipedia", "hacker_news", "youtube", "tiktok"].includes(e.source));
  const acceptance = evaluateAcceptance({
    heat_score: heat.heat_score,
    P_sat,
    non_twitch_sources: nonTwitch,
    now,
  });
  const hook = extractHooks(`${cand.topic} ${Object.values(raw).map((v) => JSON.stringify(v)).join(" ")}`);
  return {
    topic: cand.topic,
    slug: cand.slug,
    category: cand.category,
    gaming: cand.gaming,
    non_gaming: !cand.gaming,
    components: {
      S_twitch: tw.S_twitch,
      S_social: so.S_social,
      S_search: se.S_search,
      S_alt: alt.S_alt,
      P_sat,
      P_cool,
    },
    sub_scores: { twitch: tw, social: so, search: se, alt },
    heat_score: heat.heat_score,
    weights: heat.weights,
    evidence: cand.evidence,
    raw_signals: cand.raw_signals,
    non_twitch_evidence_count: nonTwitch.length,
    accepted: acceptance.accepted,
    rejection_reasons: acceptance.reasons,
    narrative_angle: hook?.angle || null,
    short_archetype: hook?.short_archetype || null,
    long_archetype: hook?.long_archetype || null,
  };
}

export function platformScore(candidate, platform) {
  const w = PLATFORM_WEIGHTS[platform];
  const c = candidate.components || {};
  const score = (w.twitch || 0) * (c.S_twitch || 0)
    + (w.social || 0) * (c.S_social || 0)
    + (w.search || 0) * (c.S_search || 0)
    + (w.alt || 0) * (c.S_alt || 0);
  return round(score, 4);
}

/** Pick one subject per platform from that platform's own evidence. */
export function buildPlatformPicks(candidates, { now = Date.now() } = {}) {
  const list = Array.isArray(candidates) ? candidates : [];
  const platforms = {};
  for (const platform of PLATFORMS) {
    const supported = list.filter((cand) => {
      if (!cand.accepted) return false;
      const allowed = SOURCE_EVIDENCE_NAMES[platform];
      return (cand.evidence || []).some((e) => allowed.includes(e.source)
        && Number(e.http_status) === 200
        && /^https?:\/\//.test(String(e.evidence_url || ""))
        && !freshnessProblems([e], now).length);
    });
    const ranked = supported
      .map((cand) => ({ topic: cand.topic, slug: cand.slug, category: cand.category, gaming: cand.gaming, platform_score: platformScore(cand, platform), heat_score: cand.heat_score, evidence_urls: cand.evidence.filter((e) => SOURCE_EVIDENCE_NAMES[platform].includes(e.source)).map((e) => e.evidence_url) }))
      .sort((a, b) => b.platform_score - a.platform_score
        || Number(a.gaming) - Number(b.gaming)
        || b.heat_score - a.heat_score
        || a.topic.localeCompare(b.topic));
    platforms[platform] = {
      platform: platform.split("_")[0],
      format: platform.endsWith("_shorts") ? "short" : platform.endsWith("_long") ? "long" : "short_and_long",
      selected: ranked[0] || null,
      candidates: ranked,
      gaming_leads: ranked.length ? Boolean(ranked[0].gaming) : null,
      checked_at_utc: new Date(now).toISOString(),
      reason: ranked.length ? null : `no accepted candidate with fresh ${SOURCE_EVIDENCE_NAMES[platform].join("/")} evidence and HTTP 200 URL`,
    };
  }
  return platforms;
}

// ---------------------------------------------------------------------------
// Live collection
// ---------------------------------------------------------------------------
export async function collectBriefing({
  root = ROOT_DEFAULT,
  now = Date.now(),
  fetchImpl = globalThis.fetch,
  timeoutMs = 6000,
  outPath = null,
  write = true,
  maxTopics = 6,
} = {}) {
  const session = new EvidenceSession({ fetchImpl, now, timeoutMs });
  const generated_at_utc = new Date(now).toISOString();
  const day = generated_at_utc.slice(0, 10);
  const weights = loadSourceWeights(root, DEFAULT_SOURCE_WEIGHTS);
  let history = null;
  try {
    const path = join(root, "state/episode-history.json");
    history = JSON.parse(await import("node:fs").then((fs) => fs.existsSync(path) ? fs.readFileSync(path, "utf8") : "null"));
  } catch { history = null; }
  const candidates = new Map();
  const sources = {};
  const failures = [];

  // 1) Google Trends RSS: US / GB / DE (3 requests, all categories).
  const trendRecords = [];
  for (const url of SOURCE_URLS.google_trends) {
    const geo = new URL(url).searchParams.get("geo") || "US";
    const res = await session.request("google_trends", url);
    const items = res.ok ? parseGoogleTrendsRss(res.text, geo) : [];
    const record = sourceRecord({
      source: "google_trends",
      url,
      http_status: res.http_status,
      checked_at_utc: res.checked_at_utc,
      ok: res.ok && items.length > 0,
      reason: res.error || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : "RSS has no items"),
      raw: { geo, items: items.length, approx_traffic_total: items.reduce((s, x) => s + x.approx_traffic, 0) },
      evidence: items.map((item) => ({ topic: item.topic, evidence_url: item.evidence_url, checked_at_utc: res.checked_at_utc, http_status: res.ok ? 200 : res.http_status, score: 35 })),
    });
    sources[`google_trends_${geo}`] = record;
    trendRecords.push({ res, items, geo });
    if (!record.ok) failures.push({ source: "google_trends", geo, reason: record.reason, http_status: res.http_status, url });
    for (const item of items) {
      addCandidate(candidates, {
        topic: item.topic,
        category: classifyCategory(item.topic),
        source: "google_trends",
        now,
        evidence: {
          evidence_url: item.evidence_url,
          checked_at_utc: res.checked_at_utc,
          http_status: res.ok ? 200 : res.http_status,
          score: 35,
          metrics: { approx_traffic: item.approx_traffic, geo, pub_date_utc: item.pub_date_utc },
          signal: { hit: true, approx_traffic: item.approx_traffic, geo },
        },
      });
    }
  }

  // 2) Virlo trending + research agents (up to 3 requests). Gaming & tech topics.
  const virloUrls = [SOURCE_URLS.virlo[0], `https://virlo.ai/trending/${day}`, SOURCE_URLS.virlo[1]];
  let virloCount = 0;
  for (const url of virloUrls) {
    const res = await session.request("virlo", url);
    const topics = res.ok ? parseVirloHtml(res.text, url, res.checked_at_utc) : [];
    const ok = res.ok && topics.length > 0;
    sources[`virlo_${virloCount}`] = sourceRecord({
      source: "virlo",
      url,
      http_status: res.http_status,
      checked_at_utc: res.checked_at_utc,
      ok,
      reason: res.error || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : "no SSR topic rows parsed"),
      raw: { topics: topics.length, views_per_hour_sum: topics.reduce((s, x) => s + (x.views_per_hour || 0), 0) },
      evidence: topics.map((t) => ({ topic: t.topic, evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: t.views_per_hour >= 50000 ? 75 : t.views_per_hour > 0 ? 25 : 0 })),
    });
    if (!ok) failures.push({ source: "virlo", url, reason: sources[`virlo_${virloCount}`].reason, http_status: res.http_status });
    for (const topic of topics) {
      const vph = Number(topic.views_per_hour) || 0;
      addCandidate(candidates, {
        topic: topic.topic,
        category: classifyCategory(topic.topic, topic.category_hint),
        source: "virlo",
        now,
        evidence: {
          evidence_url: url,
          checked_at_utc: res.checked_at_utc,
          http_status: res.http_status,
          score: vph >= 50000 ? 75 : vph > 0 ? 25 : 0,
          metrics: { views_per_hour: topic.views_per_hour, momentum_label: topic.momentum_label, category_hint: topic.category_hint },
          signal: { views_per_hour: topic.views_per_hour, momentum_label: topic.momentum_label, outlier_hooks: topic.outlier_hooks, example_urls: topic.example_urls },
        },
      });
    }
    virloCount += 1;
  }

  // 3) Hacker News (1 request, all categories).
  const hnQuery = "";
  const hnUrl = `${SOURCE_URLS.hacker_news}?tags=story&numericFilters=created_at_i>${Math.floor((now - 48 * HOUR_MS) / 1000)}&hitsPerPage=50${hnQuery ? `&query=${encodeURIComponent(hnQuery)}` : ""}`;
  const hnRes = await session.request("hacker_news", hnUrl, { headers: { accept: "application/json" } });
  const hnItems = hnRes.ok ? parseHackerNews(hnRes.json, { now, query: hnQuery }) : [];
  sources.hacker_news = sourceRecord({
    source: "hacker_news", url: hnUrl, http_status: hnRes.http_status, checked_at_utc: hnRes.checked_at_utc,
    ok: hnRes.ok && hnItems.length > 0,
    reason: hnRes.error || (!hnRes.ok ? `HTTP ${hnRes.http_status ?? "error"}` : "no stories in the last 48 h"),
    raw: { stories: hnItems.length, max_points: hnItems.reduce((m, x) => Math.max(m, x.points), 0) },
    evidence: hnItems.slice(0, 20).map((item) => ({ topic: item.title, evidence_url: item.url, checked_at_utc: hnRes.checked_at_utc, http_status: hnRes.http_status, score: Math.min(20, (item.points / 250) * 20) })),
  });
  if (!sources.hacker_news.ok) failures.push({ source: "hacker_news", url: hnUrl, reason: sources.hacker_news.reason, http_status: hnRes.http_status });
  for (const item of hnItems.slice(0, 12)) {
    const title = item.title.replace(/^Show HN:\s*/i, "").trim();
    const cat = classifyCategory(`${title} ${item.url || ""}`);
    addCandidate(candidates, {
      topic: title,
      category: cat,
      source: "hacker_news",
      now,
      evidence: {
        evidence_url: item.url,
        checked_at_utc: hnRes.checked_at_utc,
        http_status: hnRes.http_status,
        score: Math.min(20, (item.points / 250) * 20),
        metrics: { points: item.points, num_comments: item.num_comments, points_per_hour: item.points_per_hour, created_at_i: item.created_at_i },
        signal: { points_48h: item.points, max_points_per_hour: item.points_per_hour },
      },
    });
  }

  // 4) Twitch top games via keyless GQL (1 request), then clips for top 2 (2 requests).
  const twitchGamesQuery = "query { games(first: 25, options: { sort: VIEWER_COUNT }) { edges { node { id name viewersCount } } } }";
  const twitchGamesRes = await session.request("twitch", SOURCE_URLS.twitch_gql, {
    method: "POST",
    headers: { "client-id": TWITCH_CLIENT_ID, "content-type": "application/json", origin: "https://www.twitch.tv" },
    body: JSON.stringify({ query: twitchGamesQuery }),
  });
  const topGames = twitchGamesRes.ok ? parseTwitchTopGames(twitchGamesRes.json) : { ok: false, games: [] };
  sources.twitch_games = sourceRecord({
    source: "twitch_games", url: SOURCE_URLS.twitch_gql, http_status: twitchGamesRes.http_status, checked_at_utc: twitchGamesRes.checked_at_utc,
    ok: Boolean(twitchGamesRes.ok && topGames.ok && topGames.games.length),
    reason: twitchGamesRes.error || (!twitchGamesRes.ok ? `HTTP ${twitchGamesRes.http_status ?? "error"}` : topGames.reason || "no games returned"),
    raw: { games: topGames.games.length, top_25: topGames.games.slice(0, 25) },
  });
  if (!sources.twitch_games.ok) failures.push({ source: "twitch_games", url: SOURCE_URLS.twitch_gql, reason: sources.twitch_games.reason, http_status: twitchGamesRes.http_status });
  for (const game of topGames.games) {
    addCandidate(candidates, {
      topic: game.name,
      category: "games",
      source: "twitch",
      now,
      evidence: {
        evidence_url: "https://www.twitch.tv/directory",
        checked_at_utc: twitchGamesRes.checked_at_utc,
        http_status: twitchGamesRes.ok ? 200 : twitchGamesRes.http_status,
        score: 0,
        metrics: { twitch_viewers: game.viewers, game_id: game.id },
        signal: null,
      },
    });
    const existing = [...candidates.values()].find((c) => c.slug === slugifyTopic(game.name) && c.category === "games");
    if (existing) existing.twitch_game = game;
  }
  const clipsFor = topGames.games.slice(0, 2);
  for (const game of clipsFor) {
    const clipQuery = `query { game(name: ${JSON.stringify(game.name)}) { id name clips(first: 100, criteria: { period: LAST_WEEK, sort: VIEWS_DESC }) { edges { node { id url title viewCount duration createdAt vodOffset language broadcaster { id login displayName } } } } } }`;
    const res = await session.request("twitch", SOURCE_URLS.twitch_gql, {
      method: "POST",
      headers: { "client-id": TWITCH_CLIENT_ID, "content-type": "application/json", origin: "https://www.twitch.tv" },
      body: JSON.stringify({ query: clipQuery }),
    });
    const parsed = res.ok ? parseTwitchClips(res.json, { game: game.name }) : { ok: false, clips: [], reason: res.error || `HTTP ${res.http_status}` };
    const sc = twitchScore({ clips: parsed.clips, now });
    sources[`twitch_clips_${slugifyTopic(game.name)}`] = sourceRecord({
      source: "twitch_clips",
      url: SOURCE_URLS.twitch_gql,
      http_status: res.http_status,
      checked_at_utc: res.checked_at_utc,
      ok: Boolean(res.ok && parsed.ok && parsed.clips.length),
      reason: res.error || parsed.reason || (parsed.clips.length ? null : "no clips returned"),
      raw: { game: game.name, clips: parsed.clips.length, fresh_48h_1080p: sc.N48, vp75: sc.Vp75, broadcaster_entropy: sc.H_b },
      evidence: [{ game: game.name, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: sc.S_twitch }],
    });
    if (!sources[`twitch_clips_${slugifyTopic(game.name)}`].ok) failures.push({ source: "twitch_clips", game: game.name, url: SOURCE_URLS.twitch_gql, reason: sources[`twitch_clips_${slugifyTopic(game.name)}`].reason, http_status: res.http_status });
    const existing = [...candidates.values()].find((c) => c.slug === slugifyTopic(game.name) && c.category === "games");
    if (existing) {
      existing.evidence.push({
        source: "twitch",
        evidence_url: "https://clips.twitch.tv/",
        checked_at_utc: res.checked_at_utc,
        http_status: res.http_status,
        score: sc.S_twitch,
        metrics: { fresh_48h_1080p: sc.N48, vp75: sc.Vp75, H_b: sc.H_b },
      });
      existing.raw_signals.twitch = { clips: parsed.clips, score: sc };
    }
  }

  // 5) Rumble: 3 pages (gaming browse, today's top videos, shorts).
  const rumblePages = [];
  for (const url of SOURCE_URLS.rumble) {
    const res = await session.request("rumble", url);
    const parsed = res.ok ? parseRumbleHtml(res.text, url, res.checked_at_utc) : { ok: false, reason: res.error || `HTTP ${res.http_status ?? "error"}`, items: [], top_gaming_views_24h: null };
    const rec = sourceRecord({
      source: "rumble", url, http_status: res.http_status, checked_at_utc: res.checked_at_utc, ok: res.ok && parsed.ok,
      reason: res.error || parsed.reason || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : null),
      raw: { items: parsed.items?.length || 0, top_gaming_views_24h: parsed.top_gaming_views_24h ?? null, shorts_vs_long_ratio: parsed.shorts_vs_long_ratio ?? null, high_velocity_keywords: parsed.high_velocity_keywords || [] },
      evidence: (parsed.items || []).map((i) => ({ title: i.title, evidence_url: i.url || url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: i.views ? 25 : 0 })),
    });
    sources[`rumble_${rumblePages.length}`] = rec;
    rumblePages.push({ url, parsed, res, ok: rec.ok });
    if (!rec.ok) failures.push({ source: "rumble", url, reason: rec.reason, http_status: res.http_status });
  }
  const rumbleBest = rumblePages.reduce((best, page) => {
    const views = Number(page.parsed?.top_gaming_views_24h ?? 0) || 0;
    return views > (best?.views || 0) ? { views, page } : best;
  }, null);
  if (rumbleBest && rumbleBest.page) {
    const page = rumbleBest.page;
    for (const item of (page.parsed.items || []).slice(0, 20)) {
      const matched = [...candidates.values()].find((c) => item.title.toLowerCase().includes(c.topic.toLowerCase()) || c.topic.toLowerCase().includes(item.title.toLowerCase()));
      addCandidate(candidates, {
        topic: matched?.topic || item.title,
        category: matched?.category || classifyCategory(item.title),
        source: "rumble",
        now,
        evidence: {
          evidence_url: item.url || page.url,
          checked_at_utc: page.res.checked_at_utc,
          http_status: page.res.http_status,
          score: 25,
          metrics: { views: item.views, duration_sec: item.duration_sec },
          signal: { top_views_24h: rumbleBest.views, source_url: page.url },
        },
      });
      if (matched) {
        if (!matched.raw_signals.rumble) matched.raw_signals.rumble = { top_views_24h: rumbleBest.views, items: [] };
        matched.raw_signals.rumble.items.push(item);
      }
    }
  }

  // Choose up to maxTopics candidates to enrich with query-specific sources.
  const seedList = [...candidates.values()];
  const pickSeeds = (catFilter) => seedList.filter(catFilter).slice(0, maxTopics);
  const seeds = [...pickSeeds(() => true)].slice(0, maxTopics);

  // 6) YouTube suggest + Today search for up to 2 seed topics (3 requests max).
  const ytSeeds = seeds.slice(0, 2);
  let ytReq = 0;
  for (const cand of ytSeeds) {
    if (ytReq >= 3) break;
    const suggestUrl = `${SOURCE_URLS.youtube_suggest}?client=youtube&ds=yt&q=${encodeURIComponent(`${cand.topic} `)}`;
    const sres = await session.request("youtube", suggestUrl, { headers: { accept: "*/*" } });
    ytReq += 1;
    const suggestions = sres.ok ? parseYouTubeSuggest(sres.text) : [];
    const velocityHits = suggestions.filter((s) => /\b(clip|clips|update|bug|nerf|clutch|highlights|moments|trailer)\b/i.test(s)).length;
    sources[`youtube_suggest_${cand.slug}`] = sourceRecord({
      source: "youtube_suggest", url: suggestUrl, http_status: sres.http_status, checked_at_utc: sres.checked_at_utc,
      ok: sres.ok && suggestions.length > 0, reason: sres.error || (!sres.ok ? `HTTP ${sres.http_status ?? "error"}` : "no autocomplete modifiers"),
      raw: { suggestions: suggestions.slice(0, 12), velocity_hits: velocityHits },
      evidence: [{ topic: cand.topic, evidence_url: suggestUrl, checked_at_utc: sres.checked_at_utc, http_status: sres.http_status, score: velocityHits ? 20 : 0 }],
    });
    if (sres.ok && suggestions.length) {
      cand.evidence.push({ source: "youtube", evidence_url: suggestUrl, checked_at_utc: sres.checked_at_utc, http_status: sres.http_status, score: Math.min(20, (velocityHits / 8) * 20), metrics: { velocity_hits: velocityHits } });
      if (!cand.raw_signals.youtube) cand.raw_signals.youtube = {};
      cand.raw_signals.youtube.suggest_velocity_hits = velocityHits;
      cand.raw_signals.youtube.suggestions = suggestions;
    }
    if (ytReq >= 3) break;
    const searchUrl = `${SOURCE_URLS.youtube_search}?search_query=${encodeURIComponent(`${cand.topic} clips OR highlights OR moments`)}&sp=EgIIAg%3D%3D&hl=en&gl=US`;
    const searchRes = await session.request("youtube", searchUrl, { headers: { "accept-language": "en-US,en;q=0.9" } });
    ytReq += 1;
    const parsed = searchRes.ok ? parseYouTubeSearch(searchRes.text, { now, query: cand.topic }) : { ok: false, reason: "http error", items: [] };
    const recent = parsed.items.filter((i) => /\b(?:second|minute|hour|sec|min|h)s?\s+ago\b/i.test(String(i.published_time_text || "")));
    const saturationCount = recent.filter((i) => i.views > 10000 && /clip|highlight|moment/i.test(i.title)).length;
    const itemScore = parsed.ok && parsed.items.length ? Math.min(20, Math.log10(parsed.items.reduce((m, i) => Math.max(m, i.views), 0) + 1) * 4) : 0;
    sources[`youtube_search_${cand.slug}`] = sourceRecord({
      source: "youtube_search", url: searchUrl, http_status: searchRes.http_status, checked_at_utc: searchRes.checked_at_utc,
      ok: Boolean(searchRes.ok && parsed.ok && parsed.items.length),
      reason: searchRes.error || parsed.reason || (!searchRes.ok ? `HTTP ${searchRes.http_status ?? "error"}` : "no videos parsed"),
      raw: { videos: parsed.items.length, top_20: parsed.items.slice(0, 20).map((i) => ({ title: i.title, views: i.views, published: i.published_time_text, url: i.url })), recent_reported: recent.length, saturation_count: saturationCount },
      evidence: parsed.items.slice(0, 5).map((i) => ({ title: i.title, evidence_url: i.url || searchUrl, checked_at_utc: searchRes.checked_at_utc, http_status: searchRes.http_status, score: itemScore })),
    });
    if (parsed.ok && parsed.items.length) {
      cand.evidence.push({ source: "youtube", evidence_url: searchUrl, checked_at_utc: searchRes.checked_at_utc, http_status: searchRes.http_status, score: itemScore, metrics: { videos: parsed.items.length, saturation_count: saturationCount } });
      if (!cand.raw_signals.youtube) cand.raw_signals.youtube = {};
      cand.raw_signals.youtube.search_median_views = round(median(parsed.items.map((i) => i.views)), 2);
      cand.raw_signals.youtube.saturation_count = saturationCount;
      cand.raw_signals.youtube.search_items = parsed.items.slice(0, 20);
    }
  }

  // 7) Wikipedia pageviews for up to 2 seed topics (2 requests max).
  for (const cand of seeds.slice(0, 2)) {
    const start = compactDate(now - 8 * DAY_MS);
    const end = compactDate(now);
    const slug = encodeURIComponent(cand.topic.replace(/\s+/g, "_"));
    const url = `${SOURCE_URLS.wikipedia}/${slug}/daily/${start}/${end}`;
    const res = await session.request("wikipedia", url, { headers: { accept: "application/json" } });
    const parsed = res.ok ? parseWikipediaPageviews(res.json, { now }) : { ok: false, reason: res.error || `HTTP ${res.http_status ?? "error"}`, views_last_24h: null, wiki_z: null };
    sources[`wikipedia_${cand.slug}`] = sourceRecord({
      source: "wikipedia", url, http_status: res.http_status, checked_at_utc: res.checked_at_utc,
      ok: Boolean(res.ok && parsed.ok),
      reason: res.error || parsed.reason || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : null),
      raw: { views_last_24h: parsed.views_last_24h, baseline_7d_mean: parsed.baseline_7d_mean, baseline_7d_std: parsed.baseline_7d_std, wiki_z: parsed.wiki_z },
      evidence: parsed.ok ? [{ topic: cand.topic, evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: Math.round(25 * Math.min(1, Math.max(0, parsed.wiki_z || 0) / 4)) }] : [],
    });
    if (!sources[`wikipedia_${cand.slug}`].ok) failures.push({ source: "wikipedia", topic: cand.topic, url, reason: sources[`wikipedia_${cand.slug}`].reason, http_status: res.http_status });
    if (parsed.ok) {
      const wscore = Math.round(25 * Math.min(1, Math.max(0, parsed.wiki_z || 0) / 4));
      cand.evidence.push({ source: "wikipedia", evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: wscore, metrics: { views_last_24h: parsed.views_last_24h, baseline_7d_mean: parsed.baseline_7d_mean, baseline_7d_std: parsed.baseline_7d_std } });
      cand.raw_signals.wikipedia = { wiki_z: parsed.wiki_z, views_last_24h: parsed.views_last_24h, baseline_7d_mean: parsed.baseline_7d_mean, baseline_7d_std: parsed.baseline_7d_std };
    }
  }

  // 8) TikTok tag pages for up to 2 seeds (2 requests max, rate-limit respected by cap).
  for (const cand of seeds.slice(0, 2)) {
    const tag = slugifyTopic(cand.topic).replace(/-/g, "");
    const url = `${SOURCE_URLS.tiktok_tag}/${encodeURIComponent(tag)}`;
    const res = await session.request("tiktok", url, { headers: { accept: "text/html" } });
    const parsed = res.ok ? parseTikTokTag(res.text, url, res.checked_at_utc) : { ok: false, reason: res.error || `HTTP ${res.http_status ?? "error"}`, tag_view_count: null, recent_video_play_counts: [] };
    sources[`tiktok_${cand.slug}`] = sourceRecord({
      source: "tiktok", url, http_status: res.http_status, checked_at_utc: res.checked_at_utc,
      ok: Boolean(res.ok && parsed.ok),
      reason: res.error || parsed.reason || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : null),
      raw: { tag_view_count: parsed.tag_view_count ?? null, recent_video_play_counts: parsed.recent_video_play_counts || [], share_to_view_ratio: parsed.share_to_view_ratio ?? null, comment_to_view_ratio: parsed.comment_to_view_ratio ?? null, median_duration_sec: parsed.median_duration_sec ?? null, trending_tag_ids: parsed.trending_tag_ids || [] },
      evidence: parsed.ok ? [{ topic: cand.topic, evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: parsed.share_to_view_ratio > 0 ? Math.min(25, parsed.share_to_view_ratio * 2500) : 0 }] : [],
    });
    if (!sources[`tiktok_${cand.slug}`].ok) failures.push({ source: "tiktok", topic: cand.topic, url, reason: sources[`tiktok_${cand.slug}`].reason, http_status: res.http_status });
    if (parsed.ok) {
      const items = parsed.recent_video_play_counts || [];
      const shares = (parsed.recent_video_share_counts || []).reduce((a, b) => a + b, 0);
      const views = items.reduce((a, b) => a + b, 0);
      cand.evidence.push({ source: "tiktok", evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: parsed.share_to_view_ratio > 0 ? Math.min(25, parsed.share_to_view_ratio * 2500) : 0, metrics: { tag_view_count: parsed.tag_view_count, video_count: items.length, views: views || parsed.tag_view_count || 0, shares } });
      cand.raw_signals.tiktok = { tag_view_count: parsed.tag_view_count, video_count: items.length, views: views || parsed.tag_view_count || 0, shares, share_to_view_ratio: parsed.share_to_view_ratio, median_duration_sec: parsed.median_duration_sec };
    }
  }

  // 9) Odysee search for up to 2 seeds and view counts for first (2 requests max).
  for (const [idx, cand] of seeds.slice(0, 2).entries()) {
    const url = `${SOURCE_URLS.odysee_search}?s=${encodeURIComponent(cand.topic)}&size=20&from=0&claimType=file&mediaType=video&time_filter=today&include=channel,thumbnail_url,title,duration,release_time`;
    const res = await session.request("odysee", url, { headers: { accept: "application/json" } });
    const parsed = res.ok ? parseOdyseeSearch(res.json, { now }) : { ok: false, reason: res.error || `HTTP ${res.http_status ?? "error"}`, items: [], result_count_today: null, claim_ids: [] };
    let views = null;
    if (idx === 0 && parsed.ok && parsed.claim_ids?.length) {
      const viewUrl = `${SOURCE_URLS.odysee_views}?claim_id=${encodeURIComponent(parsed.claim_ids.slice(0, 20).join(","))}`;
      const vres = await session.request("odysee", viewUrl, { headers: { accept: "application/json" } });
      const vparsed = vres.ok ? parseOdyseeViews(vres.json) : { ok: false, views_24h: null };
      if (vparsed.ok) views = vparsed.views_24h;
      sources[`odysee_views_${cand.slug}`] = sourceRecord({
        source: "odysee_views", url: viewUrl, http_status: vres.http_status, checked_at_utc: vres.checked_at_utc,
        ok: Boolean(vres.ok && vparsed.ok), reason: vparsed.ok ? null : (vres.error || vparsed.reason || `HTTP ${vres.http_status ?? "error"}`),
        raw: { views_24h: views },
      });
    }
    sources[`odysee_${cand.slug}`] = sourceRecord({
      source: "odysee", url, http_status: res.http_status, checked_at_utc: res.checked_at_utc,
      ok: Boolean(res.ok && parsed.ok),
      reason: res.error || parsed.reason || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : null),
      raw: { result_count_today: parsed.result_count_today, competing_titles: parsed.competing_titles || [], views_24h: views },
      evidence: parsed.ok ? [{ topic: cand.topic, evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: 25 }] : [],
    });
    if (!sources[`odysee_${cand.slug}`].ok) failures.push({ source: "odysee", topic: cand.topic, url, reason: sources[`odysee_${cand.slug}`].reason, http_status: res.http_status });
    if (parsed.ok) {
      cand.evidence.push({ source: "odysee", evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: 25, metrics: { result_count_today: parsed.result_count_today, views_24h: views } });
      cand.raw_signals.odysee = { result_count_today: parsed.result_count_today, competing_titles: parsed.competing_titles, views_24h: views };
    }
  }

  // 10) Dailymotion trending search for up to 2 seeds (2 requests max).
  for (const cand of seeds.slice(0, 2)) {
    const createdAfter = Math.floor((now - 72 * HOUR_MS) / 1000);
    const url = `${SOURCE_URLS.dailymotion}?search=${encodeURIComponent(cand.topic)}&sort=trending&flags=no_live&created_after=${createdAfter}&fields=id,title,views_total,views_last_hour,views_last_day,duration,tags,channel,created_time&limit=25`;
    const res = await session.request("dailymotion", url, { headers: { accept: "application/json" } });
    const parsed = res.ok ? parseDailymotion(res.json) : { ok: false, reason: res.error || `HTTP ${res.http_status ?? "error"}`, items: [], views_last_hour_total: null, views_last_day_total: null, top_tags: [], median_duration: null, gaming_velocity_index: null };
    const rec = sourceRecord({
      source: "dailymotion", url, http_status: res.http_status, checked_at_utc: res.checked_at_utc,
      ok: Boolean(res.ok && parsed.ok),
      reason: res.error || parsed.reason || (!res.ok ? `HTTP ${res.http_status ?? "error"}` : null),
      raw: { videos: parsed.items?.length || 0, views_last_hour: parsed.views_last_hour_total, views_last_day: parsed.views_last_day_total, top_tags: parsed.top_tags || [], median_duration: parsed.median_duration, gaming_velocity_index: parsed.gaming_velocity_index },
      evidence: parsed.ok ? [{ topic: cand.topic, evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: parsed.views_last_hour_total > 0 ? 25 : 0 }] : [],
    });
    sources[`dailymotion_${cand.slug}`] = rec;
    if (!rec.ok) failures.push({ source: "dailymotion", topic: cand.topic, url, reason: rec.reason, http_status: res.http_status });
    if (parsed.ok && parsed.items?.length) {
      cand.evidence.push({ source: "dailymotion", evidence_url: url, checked_at_utc: res.checked_at_utc, http_status: res.http_status, score: parsed.views_last_hour_total > 0 ? 25 : 0, metrics: { videos: parsed.items.length, views_last_hour: parsed.views_last_hour_total, views_last_day: parsed.views_last_day_total, top_tags: parsed.top_tags, median_duration: parsed.median_duration } });
      cand.raw_signals.dailymotion = { views_last_hour: parsed.views_last_hour_total, views_last_day: parsed.views_last_day_total, items: parsed.items };
    }
  }

  // 11) Score every candidate and build per-platform picks.
  const scored = [...candidates.values()].map((cand) => scoreCandidate(cand, { weights, now, history }));
  scored.sort((a, b) => b.heat_score - a.heat_score || Number(a.gaming) - Number(b.gaming) || a.topic.localeCompare(b.topic));
  const platforms = buildPlatformPicks(scored, { now });
  const accepted = scored.filter((c) => c.accepted);
  const platformsSelected = Object.values(platforms).filter((p) => p.selected).length;
  const ok = accepted.length > 0 && platformsSelected > 0;
  const briefing = {
    version: 1,
    generated_at_utc,
    checked_at_utc: generated_at_utc,
    day,
    ok,
    policy: {
      free_only: true,
      keyless: true,
      no_spend: true,
      stale_after_hours: STALE_AFTER_HOURS,
      min_heat: MIN_HEAT,
      fallback_min_heat: FALLBACK_MIN_HEAT,
      min_non_twitch_sources: MIN_NON_TWITCH_SOURCES,
      min_source_score: MIN_SOURCE_SCORE,
      all_categories: true,
    },
    categories: CATEGORIES,
    source_weights: weights,
    source_weights_used: { path: "state/algo-weights.json", coefficients: weights },
    formula_notes: "S_twitch, S_social, S_search and H_total are exact section 1.2 formulas. S_alt uses the stated 0..40/0..30/0..30 bands with a monotone log interpolation because the briefing does not give the exact scaling curve. Section 3.1 schema body was absent; fields derive from the briefing text and question Q1 is in the prompt pack.",
    sources,
    requests: session.requests.map((r) => ({ source: r.source, url: r.url, method: r.method, http_status: r.http_status, checked_at_utc: r.checked_at_utc, ok: r.ok, error: r.error || null, skipped: Boolean(r.skipped) })),
    candidates: scored,
    platforms,
    selected_platforms: platformsSelected,
    accepted_candidates: accepted.length,
    non_gaming_accepted: accepted.filter((c) => !c.gaming).length,
    gaming_accepted: accepted.filter((c) => c.gaming).length,
    non_gaming_first: scored.length ? !scored[0].gaming || scored.filter((c) => !c.gaming).length > 0 : true,
    failures,
  };
  const validation = validateBriefing(briefing, { now, requireFresh: false });
  briefing.validation = validation;
  if (!validation.ok) {
    briefing.ok = false;
  }
  if (write && outPath) {
    const target = isAbsolute(outPath) ? outPath : resolve(root, outPath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(briefing, null, 2)}\n`);
  }
  return briefing;
}

// ---------------------------------------------------------------------------
// Pure schema validator (no external dependency)
// ---------------------------------------------------------------------------
function isIsoDate(value) {
  if (typeof value !== "string") return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value);
}

export function validateBriefing(briefing, { now = Date.now(), requireFresh = true } = {}) {
  const errors = [];
  const err = (code, detail) => errors.push({ code, detail });
  if (!briefing || typeof briefing !== "object" || Array.isArray(briefing)) {
    return { ok: false, errors: [{ code: "SCHEMA", detail: "briefing must be an object" }] };
  }
  if (Number(briefing.version) !== 1) err("SCHEMA", "version must be 1");
  if (!isIsoDate(briefing.generated_at_utc)) err("SCHEMA", "generated_at_utc must be ISO-8601 UTC");
  if (!isIsoDate(briefing.checked_at_utc)) err("SCHEMA", "checked_at_utc must be ISO-8601 UTC");
  if (!briefing.policy || briefing.policy.free_only !== true || briefing.policy.keyless !== true || briefing.policy.no_spend !== true) {
    err("SCHEMA", "policy must set free_only, keyless and no_spend to true");
  }
  if (!Array.isArray(briefing.categories) || briefing.categories.length < CATEGORIES.length) err("SCHEMA", "categories must list the full category taxonomy");
  if (!briefing.sources || typeof briefing.sources !== "object") err("SCHEMA", "sources object is required");
  if (!Array.isArray(briefing.candidates)) err("SCHEMA", "candidates array is required");
  if (!briefing.platforms || typeof briefing.platforms !== "object") err("SCHEMA", "platforms object is required");
  if (isIsoDate(briefing.checked_at_utc)) {
    const checked = Date.parse(briefing.checked_at_utc);
    const ageHours = (now - checked) / HOUR_MS;
    if (ageHours > STALE_AFTER_HOURS) err("STALE_SIGNAL", `briefing is ${round(ageHours, 2)}h old; max ${STALE_AFTER_HOURS}h`);
    if (ageHours < -0.1) err("STALE_SIGNAL", "briefing checked_at_utc is in the future");
  }
  for (const [name, src] of Object.entries(briefing.sources || {})) {
    if (!src || typeof src !== "object") { err("SCHEMA", `sources.${name} must be an object`); continue; }
    if (src.evidence_url !== null && typeof src.evidence_url !== "string") err("SCHEMA", `sources.${name}.evidence_url must be string or null`);
    if (src.http_status !== null && src.http_status !== undefined && !Number.isInteger(src.http_status)) err("SCHEMA", `sources.${name}.http_status must be integer or null`);
    if (!isIsoDate(src.checked_at_utc)) err("SCHEMA", `sources.${name}.checked_at_utc must be ISO-8601 UTC`);
    if (typeof src.ok !== "boolean") err("SCHEMA", `sources.${name}.ok must be boolean`);
    if (src.ok === false && src.reason === null) err("SCHEMA", `sources.${name} failed and must record a reason`);
  }
  (briefing.candidates || []).forEach((cand, i) => {
    const prefix = `candidates[${i}]`;
    if (!cand || typeof cand !== "object") { err("SCHEMA", `${prefix} must be an object`); return; }
    if (typeof cand.topic !== "string" || !cand.topic.trim()) err("SCHEMA", `${prefix}.topic is required`);
    if (typeof cand.category !== "string" || !CATEGORIES.includes(cand.category)) err("SCHEMA", `${prefix}.category must be one of the taxonomy`);
    if (typeof cand.gaming !== "boolean") err("SCHEMA", `${prefix}.gaming must be boolean`);
    if (typeof cand.heat_score !== "number" || !Number.isFinite(cand.heat_score) || cand.heat_score < 0 || cand.heat_score > 100) err("SCHEMA", `${prefix}.heat_score must be 0..100`);
    if (!cand.components || typeof cand.components !== "object") err("SCHEMA", `${prefix}.components is required`);
    else {
      for (const k of ["S_twitch", "S_social", "S_search", "S_alt", "P_sat", "P_cool"]) {
        if (typeof cand.components[k] !== "number" || cand.components[k] < 0) err("SCHEMA", `${prefix}.components.${k} must be a non-negative number`);
      }
    }
    if (!Array.isArray(cand.evidence)) err("SCHEMA", `${prefix}.evidence must be array`);
    else {
      for (const [j, e] of cand.evidence.entries()) {
        if (!e || typeof e !== "object") { err("SCHEMA", `${prefix}.evidence[${j}] must be object`); continue; }
        if (!isIsoDate(e.checked_at_utc)) err("SCHEMA", `${prefix}.evidence[${j}].checked_at_utc must be ISO-8601 UTC`);
        if (e.http_status !== null && !Number.isInteger(e.http_status)) err("SCHEMA", `${prefix}.evidence[${j}].http_status must be integer or null`);
        if (e.evidence_url !== null && !/^https?:\/\//.test(String(e.evidence_url || ""))) err("SCHEMA", `${prefix}.evidence[${j}].evidence_url must be http(s) or null`);
        if (typeof e.score !== "number" || e.score < 0) err("SCHEMA", `${prefix}.evidence[${j}].score must be non-negative`);
        if (requireFresh) {
          const probs = freshnessProblems([e], now, `${prefix}.evidence[${j}]`);
          for (const p of probs) err("STALE_SIGNAL", p);
        }
      }
    }
    if (requireFresh) {
      for (const [sname, sig] of Object.entries(cand.raw_signals || {})) {
        if (sig?.checked_at_utc && freshnessProblems([sig], now, `${prefix}.raw_signals.${sname}`).length) {
          err("STALE_SIGNAL", freshnessProblems([sig], now, `${prefix}.raw_signals.${sname}`).join("; "));
        }
      }
    }
  });
  for (const platform of PLATFORMS) {
    const p = briefing.platforms?.[platform];
    if (!p || typeof p !== "object") { err("SCHEMA", `platforms.${platform} is required`); continue; }
    if (!("selected" in p)) err("SCHEMA", `platforms.${platform}.selected is required`);
    if (!Array.isArray(p.candidates)) err("SCHEMA", `platforms.${platform}.candidates must be array`);
  }
  if (briefing.ok === true) {
    const accepted = (briefing.candidates || []).filter((c) => c.accepted);
    if (!accepted.length) err("GATE", "briefing.ok is true but no candidate is accepted");
    const picked = Object.values(briefing.platforms || {}).filter((p) => p?.selected);
    if (!picked.length) err("GATE", "briefing.ok is true but no platform has a selected subject");
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const out = { out: null, now: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg === "--out") out.out = argv[++i] || null;
    else if (arg === "--now") out.now = argv[++i] || null;
    else if (arg.startsWith("--out=")) out.out = arg.slice(6);
    else if (arg.startsWith("--now=")) out.now = arg.slice(6);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/briefing/collect-briefing.mjs [--out path] [--now ISO-8601]");
    console.log("Keyless, zero-spend per-platform trend briefing across all categories. Stale >6h fails closed.");
    return 0;
  }
  const now = args.now ? Date.parse(args.now) : Date.now();
  if (!Number.isFinite(now)) {
    console.error("invalid --now timestamp");
    return 1;
  }
  const out = args.out || join(ROOT_DEFAULT, "stream/trends/virality-briefing.json");
  const briefing = await collectBriefing({ root: ROOT_DEFAULT, now, outPath: out, write: true });
  console.log(`VIRALITY BRIEFING ${briefing.day}: ok=${briefing.ok} accepted=${briefing.accepted_candidates} platforms=${briefing.selected_platforms}/6 requests=${briefing.requests.length} failures=${briefing.failures.length}`);
  for (const platform of PLATFORMS) {
    const pick = briefing.platforms[platform].selected;
    console.log(`  ${platform}: ${pick ? `${pick.topic} [${pick.category}] score=${pick.platform_score}` : `NO PICK (${briefing.platforms[platform].reason})`}`);
  }
  if (!briefing.ok || !briefing.validation?.ok) {
    const errs = briefing.validation?.errors || [];
    console.error(`VIRALITY BRIEFING FAILED CLOSED: ${briefing.accepted_candidates} accepted candidate(s); ${errs.slice(0, 5).map((e) => `${e.code}: ${e.detail}`).join("; ") || "no per-platform subject"}`);
    return 1;
  }
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`VIRALITY BRIEFING ERROR: ${String(err?.message || err)}`);
    process.exit(1);
  });
}
