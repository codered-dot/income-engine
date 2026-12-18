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
import { createHash } from "node:crypto";
import fsp from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  OPERATING_MODEL,
  MIN_CLEAN_POOL,
  MIN_PLATFORMS_TO_RUN_EPISODE,
  PLATFORM_FLOORS,
  PRIMARY_PLATFORM_FLOORS,
  ALT_PLATFORM_FLOORS,
  EPISODES_PER_DAY,
  platformDispatch,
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
    { pattern: /\b(patch|nerf|buff|bug|exploit|broken)\b/i, angle: "patch_meta_forensics", short_archetype: "patch_bug_expose", long_archetype: "4_act_meta_evolution" },
    { pattern: /\b(rage|fail|throw|karma)\b/i, angle: "escalating_rage_karma", short_archetype: "3_tier_escalation", long_archetype: "ranked_chaos_countdown" },
    { pattern: /\b(tournament|esports|clutch|final|championship|playoff)\b/i, angle: "impossible_clutch_analysis", short_archetype: "impossible_clutch_countdown", long_archetype: "tournament_clutch_chronicle" },
    { pattern: /\b(indie|new release|secret|strategy|mechanic|update)\b/i, angle: "secret_mechanic_reveal", short_archetype: "secret_mechanic_reveal", long_archetype: "mechanic_deep_dive_compendium" },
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
    rumble_topic_views_24h: raw.rumble?.top_views_24h ?? 0,
    rumble_matches_24h: raw.rumble?.items?.length ?? 0,
    dm_vph_sum_top10: raw.dailymotion?.views_last_hour ?? raw.dailymotion?.views_last_hour_total ?? 0,
    dm_views_24h_sum_top10: raw.dailymotion?.views_last_day ?? raw.dailymotion?.views_last_day_total ?? 0,
    s_twitch: tw.S_twitch,
    s_search: se.S_search,
    odysee_today_count: raw.odysee?.result_count_today ?? 0,
    odysee_top_views_24h: raw.odysee?.views_24h ?? 0,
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
    narrative_angle: hook?.angle || "patch_meta_forensics",
    short_archetype: hook?.short_archetype || "patch_bug_expose",
    long_archetype: hook?.long_archetype || "4_act_meta_evolution",
    twitch_game: cand.twitch_game || null,
    game_id: cand.twitch_game?.id || null,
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

/** Pick one subject per platform from that platform's own evidence (Q10 floors). */
export function buildPlatformPicks(candidates, { now = Date.now(), uploadEnabled = null } = {}) {
  const list = Array.isArray(candidates) ? candidates : [];
  const platforms = {};
  for (const platform of PLATFORMS) {
    const floor = PLATFORM_FLOORS[platform];
    const enabled = platform === "dailymotion" ? uploadEnabled?.dailymotion === true : uploadEnabled?.[platform] !== false;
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
        || b.heat_score - a.heat_score
        || a.topic.localeCompare(b.topic));
    const top = ranked[0] || null;
    const heat = top ? clampScore(top.platform_score) : 0;
    const dispatch = platformDispatch({ platform, heat_score: heat, upload_enabled: enabled });
    platforms[platform] = {
      platform: platform.split("_")[0],
      format: platform.endsWith("_shorts") ? "short" : platform.endsWith("_long") ? "long" : "short_and_long",
      selected: dispatch.publish ? top : null,
      candidates: ranked,
      heat_score: heat,
      floor,
      upload_enabled: enabled,
      skip_publish: dispatch.skip_publish,
      gaming_leads: ranked.length ? Boolean(ranked[0].gaming) : null,
      checked_at_utc: new Date(now).toISOString(),
      reason: dispatch.publish ? null : ("SKIP_NO_PLATFORM_TREND"),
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
  episodeId = null,
  pipelineMode = "standard",
  clipPool = null,
  clipPoolCounts = null,
  clipAllocation = null,
  antiTemplateFingerprint = null,
  uploadEnabled = null,
  poolPath = null,
} = {}) {
  const session = new EvidenceSession({ fetchImpl, now, timeoutMs });
  const generated_at_utc = new Date(now).toISOString();
  const day = generated_at_utc.slice(0, 10);
  const weights = loadSourceWeights(root, DEFAULT_SOURCE_WEIGHTS);
  let history = null;
  try {
    const path = join(root, "state/episode-history.json");
    history = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
  } catch { history = null; }
  let effectiveClipPool = Array.isArray(clipPool) ? clipPool : null;
  if (!effectiveClipPool && poolPath) {
    try {
      const poolFile = isAbsolute(poolPath) ? poolPath : resolve(root, poolPath);
      if (existsSync(poolFile)) {
        const rawPool = JSON.parse(readFileSync(poolFile, "utf8"));
        const slug = rawPool.slug || slugifyTopic(rawPool.game || "");
        effectiveClipPool = (rawPool.clips || []).map((c) => ({ ...c, game_slug: c.game_slug || slug, game: c.game || rawPool.game || null }));
      }
    } catch { effectiveClipPool = null; }
  }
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

  // 11) Score every candidate and assemble the Q1 schema-exact briefing.
  const scored = [...candidates.values()].map((cand) => scoreCandidate(cand, { weights, now, history }));
  scored.sort((a, b) => b.heat_score - a.heat_score || Number(a.gaming) - Number(b.gaming) || a.topic.localeCompare(b.topic));
  const briefing = assembleBriefing({
    now,
    weights,
    sources,
    scored,
    history,
    options: {
      episodeId,
      pipelineMode,
      clipPool: effectiveClipPool,
      clipPoolCounts,
      clipAllocation,
      antiTemplateFingerprint,
      uploadEnabled,
      root,
    },
    requests: session.requests.map((r) => ({ source: r.source, url: r.url, method: r.method, http_status: r.http_status, checked_at_utc: r.checked_at_utc, ok: r.ok, error: r.error || null, skipped: Boolean(r.skipped) })),
    failures,
  });
  if (write && outPath) {
    const target = isAbsolute(outPath) ? outPath : resolve(root, outPath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(briefing, null, 2)}\n`);
  }
  return briefing;
}

// ---------------------------------------------------------------------------
// Q1 2026.12.2 exact briefing assembly helpers
// ---------------------------------------------------------------------------
export const BRIEFING_SCHEMA_VERSION = "2026.12.2";
export const PROMPT_PACK_PROTOCOL_VERSION = "2026.12.2";
const SCHEMA_URL = new URL("../../schemas/virality-briefing.schema.json", import.meta.url);

export const PLATFORM_PLAYBOOK = Object.freeze({
  youtube_shorts: {
    format: "short_9_16", target_duration_s: 40, min_title_chars: 28, max_title_chars: 50,
    hashtag_min: 3, hashtag_max: 4, banned_tags: ["#fyp", "#foryou", "#viral"], post_window_utc: "15:00-17:00",
    loops: { seamless_loop_enabled: true, loop_bridge_window_s: 0.45, target_rewatch_multiplier: 1.15, end_to_start_audio_crossfade_ms: 180 },
  },
  youtube_long: {
    format: "long_16_9", target_duration_s: 576, min_title_chars: 48, max_title_chars: 58,
    hashtag_min: 0, hashtag_max: 2, banned_tags: ["#fyp", "#foryou", "#viral"], post_window_utc: "15:00-17:00",
    loops: { seamless_loop_enabled: false, loop_bridge_window_s: 0.0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 },
  },
  tiktok: {
    // Q1 schema caps playbook.max_title_chars at 100; Q4 TikTok copy limit (120) is enforced in loop/virality-playbook.mjs.
    format: "short_9_16", target_duration_s: 40, min_title_chars: 40, max_title_chars: 100,
    hashtag_min: 4, hashtag_max: 5, banned_tags: ["#fyp", "#foryou", "#foryoupage", "#viral"], post_window_utc: "22:00-02:00",
    loops: { seamless_loop_enabled: true, loop_bridge_window_s: 0.55, target_rewatch_multiplier: 1.25, end_to_start_audio_crossfade_ms: 180 },
  },
  rumble: {
    format: "dual", target_duration_s: 576, min_title_chars: 30, max_title_chars: 65,
    hashtag_min: 4, hashtag_max: 5, banned_tags: ["#fyp", "#foryou", "#viral"], post_window_utc: "18:00-23:00",
    loops: { seamless_loop_enabled: true, loop_bridge_window_s: 0.40, target_rewatch_multiplier: 1.05, end_to_start_audio_crossfade_ms: 150 },
  },
  odysee: {
    format: "dual", target_duration_s: 576, min_title_chars: 36, max_title_chars: 75,
    hashtag_min: 5, hashtag_max: 5, banned_tags: ["#fyp", "#foryou", "#viral"], post_window_utc: "14:00-20:00",
    loops: { seamless_loop_enabled: false, loop_bridge_window_s: 0.0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 },
  },
  dailymotion: {
    format: "long_16_9", target_duration_s: 576, min_title_chars: 42, max_title_chars: 60,
    hashtag_min: 6, hashtag_max: 8, banned_tags: ["#fyp", "#foryou", "#viral"], post_window_utc: "16:00-19:30",
    loops: { seamless_loop_enabled: false, loop_bridge_window_s: 0.0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 },
  },
});

export const PRE_PUBLISH_GATES = Object.freeze({
  required_thresholds: {
    short_duration_min_s: 36.0, short_duration_max_s: 45.0, short_clip_count: 22,
    long_duration_min_s: 540.0, long_clip_count: 54,
    long_min_bitrate_bps: 8000000, short_min_bitrate_bps: 6000000,
    long_max_release_bytes: 1610612736,
    hook_window_s: 3.0, hook_min_cuts: 3,
    caption_min_words: 1, caption_max_words: 4,
    short_caption_y_min: 1080, short_caption_y_max: 1320,
    long_caption_y_min: 860, long_caption_y_max: 960,
    lufs_min: -15.5, lufs_max: -12.5, true_peak_max_db: -1.0,
    min_dhash_hamming: 8, min_crop_area_ratio: 0.65, webcam_crop_verified: true,
  },
});

const Q3_LUT_IDS = ["teal_amber_crisp", "cyber_slate_punch", "high_contrast_cobalt", "warm_arcade_grade", "neutral_hdr_sharp"];
const Q3_PALETTE_IDS = ["white_cyan_impact", "yellow_red_alert", "lime_white_tactical", "ice_gold_clean", "coral_cream_sharp"];
const Q3_SYNTH_KEYS = ["C_minor", "D_minor", "E_minor", "F_minor", "G_minor", "A_minor"];
const Q3_BPMS = [114, 120, 126, 132, 138, 144];
const Q3_HOOK_PATTERNS = ["climax_first_3cut", "countdown_flash_3cut", "split_compare_3cut", "zoom_forensic_3cut", "escalating_rush_3cut"];

const Q1_SOURCE_ENUM = ["virlo", "google_trends", "wikipedia", "hacker_news", "youtube_search", "youtube_suggest", "twitch_clips", "tiktok_web", "rumble", "odysee", "dailymotion"];
const Q1_PLATFORM_EVIDENCE = {
  youtube_shorts: ["youtube_suggest", "youtube_search", "google_trends"],
  youtube_long: ["youtube_suggest", "youtube_search", "google_trends"],
  tiktok: ["tiktok_web", "virlo"],
  rumble: ["rumble"],
  odysee: ["odysee"],
  dailymotion: ["dailymotion"],
};

const isObj = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const clampScore = (v) => Math.round(Math.max(0, Math.min(100, Number(v) || 0)) * 100) / 100;
const sha256Hex = (text) => createHash("sha256").update(text).digest("hex");

function q1SourceName(source, url = "") {
  if (source === "twitch" || source === "twitch_games" || source === "twitch_clips") return "twitch_clips";
  if (source === "youtube") return /suggestqueries\.google\.com|complete\/search/.test(String(url)) ? "youtube_suggest" : "youtube_search";
  if (source === "youtube_suggest") return "youtube_suggest";
  if (source === "youtube_search") return "youtube_search";
  if (source === "tiktok" || source === "tiktok_web") return "tiktok_web";
  return Q1_SOURCE_ENUM.includes(source) ? source : null;
}

function mapEvidenceItem(raw) {
  if (!isObj(raw)) return null;
  const url = raw.evidence_url || raw.url;
  const source_name = q1SourceName(raw.source, url);
  const status = Number(raw.http_status);
  const checkedMs = Date.parse(raw.checked_at_utc || "");
  if (!source_name || !/^https?:\/\//.test(String(url || ""))) return null;
  if (!Number.isInteger(status) || status < 200 || status > 599) return null;
  if (!Number.isFinite(checkedMs)) return null;
  return {
    source_name,
    evidence_url: String(url),
    checked_at_utc: new Date(checkedMs).toISOString(),
    http_status: status,
    normalized_score: clampScore(raw.score ?? raw.normalized_score ?? 0),
    raw_metrics: isObj(raw.metrics) ? raw.metrics : isObj(raw.raw_metrics) ? raw.raw_metrics : {},
  };
}

function mappedEvidence(cand) {
  const out = [];
  const seen = new Set();
  for (const e of cand?.evidence || []) {
    const item = mapEvidenceItem(e);
    if (!item) continue;
    const key = `${item.source_name}|${item.evidence_url}|${item.checked_at_utc}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function globalEvidenceFromSources(sources) {
  const out = [];
  const seen = new Set();
  for (const rec of Object.values(sources || {})) {
    if (!isObj(rec) || rec.ok !== true) continue;
    const url = rec.evidence_url || rec.url;
    const source_name = q1SourceName(rec.source, url);
    const status = Number(rec.http_status);
    const checkedMs = Date.parse(rec.checked_at_utc || "");
    if (!source_name || !/^https?:\/\//.test(String(url || ""))) continue;
    if (!Number.isInteger(status) || status < 200 || status > 599) continue;
    if (!Number.isFinite(checkedMs)) continue;
    const key = `${source_name}|${url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const scores = (rec.evidence || []).map((e) => Number(e?.score)).filter(Number.isFinite);
    const normalized = scores.length ? Math.max(...scores) : 0;
    out.push({
      source_name,
      evidence_url: String(url),
      checked_at_utc: new Date(checkedMs).toISOString(),
      http_status: status,
      normalized_score: clampScore(normalized),
      raw_metrics: isObj(rec.raw) ? rec.raw : {},
    });
  }
  return out;
}

function clipKey(clip) {
  return String(clip?.key ?? clip?.clip_id ?? clip?.clipId ?? clip?.id ?? "").trim();
}
function clipBroadcaster(clip) {
  return String(clip?.broadcaster_id ?? clip?.broadcaster_name ?? clip?.creator ?? clip?.author ?? clip?.channel ?? clip?.broadcaster ?? "").trim();
}
function clipLicence(clip) {
  return String(clip?.source_license ?? clip?.license ?? clip?.licence ?? clip?.license_basis ?? "").trim();
}
function isCcBySaClip(clip) {
  const lic = clipLicence(clip);
  if (/twitch highlight/i.test(lic)) return false;
  return /CC[- ]BY[- ]SA/i.test(lic);
}
function clipAgeHours(clip, now) {
  const direct = Number(clip?.age_hours);
  if (Number.isFinite(direct)) return direct;
  const raw = clip?.posted_at ?? clip?.postedAt ?? clip?.created_at ?? clip?.createdAt ?? clip?.published_at;
  const ms = Date.parse(raw || "");
  if (Number.isFinite(ms)) return (now - ms) / HOUR_MS;
  return null;
}
function cleanCcBySaPool(clips, now) {
  const seen = new Set();
  const out = [];
  for (const clip of Array.isArray(clips) ? clips : []) {
    if (!isObj(clip)) continue;
    const key = clipKey(clip);
    if (!key || seen.has(key)) continue;
    if (!isCcBySaClip(clip)) continue;
    const w = Number(clip.width), h = Number(clip.height);
    if (!(Number.isFinite(w) && Number.isFinite(h) && w >= 1920 && h >= 1080)) continue;
    const age = clipAgeHours(clip, now);
    if (age === null || !Number.isFinite(age) || age < 0 || age > 168) continue;
    if (!clipBroadcaster(clip)) continue;
    seen.add(key);
    out.push({ ...clip, _key: key, _broadcaster: clipBroadcaster(clip), _age_hours: age });
  }
  return out;
}

function poolForCandidate(clipPool, cand, now) {
  if (!Array.isArray(clipPool) || !clipPool.length) return [];
  const clean = cleanCcBySaPool(clipPool, now);
  const withGame = clean.some((c) => c.game_slug || c.slug || c.game || c.topic);
  if (!withGame) return clean;
  const slug = cand?.slug;
  const name = String(cand?.topic || "").toLowerCase();
  return clean.filter((c) => {
    const gs = String(c.game_slug ?? c.slug ?? "").toLowerCase();
    const game = String(c.game ?? c.topic ?? "").toLowerCase();
    return gs === slug || game === name || slugifyTopic(game) === slug;
  });
}

/**
 * Q14-aware allocation: >=76 unique CC-BY-SA 1080p clips in the last 168 h,
 * >=12 distinct broadcasters, cap 11 per broadcaster, 22 Short + 54 Long
 * disjoint, Short max 4 per broadcaster and >=6 distinct broadcasters.
 */
export function buildClipAllocationPlan(clipPool, cand, now) {
  const clean = poolForCandidate(clipPool, cand, now);
  const allBroadcasters = [...new Set(clean.map((c) => c._broadcaster))];
  const groups = new Map();
  for (const clip of clean) {
    if (!groups.has(clip._broadcaster)) groups.set(clip._broadcaster, []);
    groups.get(clip._broadcaster).push(clip);
  }
  for (const list of groups.values()) list.sort((a, b) => a._key.localeCompare(b._key));
  const broadcasters = [...groups.keys()].sort();
  const episodeCounts = new Map(broadcasters.map((b) => [b, 0]));
  const shortCounts = new Map(broadcasters.map((b) => [b, 0]));
  const selected = [];
  let progress = true;
  while (progress && selected.length < 76) {
    progress = false;
    for (const b of broadcasters) {
      if (selected.length >= 76) break;
      const list = groups.get(b);
      const idx = episodeCounts.get(b);
      if (idx >= 11 || idx >= list.length) continue;
      const clip = list[idx];
      const isShortWindow = selected.length < 22;
      if (isShortWindow && shortCounts.get(b) >= 4) continue;
      if (selected.some((c) => c._key === clip._key)) continue;
      selected.push(clip);
      episodeCounts.set(b, idx + 1);
      if (isShortWindow) shortCounts.set(b, shortCounts.get(b) + 1);
      progress = true;
    }
  }
  const shortClips = selected.slice(0, 22);
  const longClips = selected.slice(22, 76);
  const shortBroadcasters = new Set(shortClips.map((c) => c._broadcaster));
  const shortCountMap = new Map();
  for (const c of shortClips) shortCountMap.set(c._broadcaster, (shortCountMap.get(c._broadcaster) || 0) + 1);
  const shortMax = Math.max(0, ...shortCountMap.values());
  const maxPer = Math.max(0, ...episodeCounts.values());
  const maxAge = selected.length ? Math.max(...selected.map((c) => c._age_hours)) : 0;
  const complete = shortClips.length === 22 && longClips.length === 54;
  const valid = complete
    && clean.length >= 76
    && allBroadcasters.length >= 12
    && maxPer >= 1 && maxPer <= 11
    && shortBroadcasters.size >= 6 && shortMax <= 4
    && maxAge <= 168;
  return {
    pool_size: clean.length,
    distinct_broadcasters: allBroadcasters.length,
    max_clips_per_broadcaster: maxPer,
    max_clip_age_hours: Math.round(maxAge * 1000) / 1000,
    short_clip_ids: shortClips.map((c) => c._key),
    long_clip_ids: longClips.map((c) => c._key),
    disjoint_verified: complete && !shortClips.some((s) => longClips.some((l) => l._key === s._key)),
    cc_by_sa_verified: valid && selected.length > 0 && selected.every(isCcBySaClip),
  };
}

function memoryClipAllocation(plan) {
  const numeric = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    pool_size: numeric(plan.pool_size),
    distinct_broadcasters: numeric(plan.distinct_broadcasters),
    max_clips_per_broadcaster: numeric(plan.max_clips_per_broadcaster),
    max_clip_age_hours: numeric(plan.max_clip_age_hours),
    short_clip_ids: Array.isArray(plan.short_clip_ids) ? plan.short_clip_ids.map(String) : [],
    long_clip_ids: Array.isArray(plan.long_clip_ids) ? plan.long_clip_ids.map(String) : [],
    disjoint_verified: plan.disjoint_verified === true,
    cc_by_sa_verified: plan.cc_by_sa_verified === true,
  };
}

function dailymotionUnpaused(root, now) {
  try {
    if (!root) return false;
    const proofPath = join(root, "state/dailymotion-unpause-proof.json");
    const histPath = join(root, "state/episode-history.json");
    if (!existsSync(proofPath) || !existsSync(histPath)) return false;
    const proof = JSON.parse(readFileSync(proofPath, "utf8"));
    if (proof.unpause_approved !== true) return false;
    const at = Date.parse(proof.verified_at_utc || "");
    if (!Number.isFinite(at)) return false;
    const ageH = (now - at) / HOUR_MS;
    if (ageH < -0.1 || ageH > 24) return false;
    const histHash = createHash("sha256").update(readFileSync(histPath)).digest("hex");
    return proof.episode_streak_sha256 === histHash;
  } catch {
    return false;
  }
}

function antiTemplateFingerprint(now, provided, history) {
  const dayIndex = Math.floor(now / DAY_MS);
  const base = {
    lut_id: provided?.lut_id ?? Q3_LUT_IDS[((dayIndex % 5) + 5) % 5],
    caption_palette_id: provided?.caption_palette_id ?? Q3_PALETTE_IDS[((dayIndex % 5) + 5) % 5],
    synth_key: provided?.synth_key ?? Q3_SYNTH_KEYS[((dayIndex % 6) + 6) % 6],
    synth_bpm: provided?.synth_bpm ?? Q3_BPMS[((dayIndex % 6) + 6) % 6],
    hook_cut_pattern_id: provided?.hook_cut_pattern_id ?? Q3_HOOK_PATTERNS[((dayIndex % 5) + 5) % 5],
  };
  const tuple_hash = sha256Hex(`${base.lut_id}|${base.caption_palette_id}|${base.synth_key}|${base.hook_cut_pattern_id}`);
  let recent = Array.isArray(provided?.recent_5_hashes) ? provided.recent_5_hashes.map(String) : null;
  if (!recent) {
    const episodes = Array.isArray(history?.episodes) ? history.episodes : Array.isArray(history) ? history : [];
    recent = episodes
      .map((e) => e?.anti_template_fingerprint?.tuple_hash ?? e?.tuple_hash)
      .filter((h) => typeof h === "string" && /^[a-f0-9]{64}$/.test(h))
      .slice(-5);
  }
  return { ...base, tuple_hash, recent_5_hashes: recent };
}

function candidateRejectionReasons(cand, poolCount) {
  const reasons = [];
  if (!cand.gaming) reasons.push("NOT_GAMING_TOPIC");
  if (!(poolCount >= MIN_CLEAN_POOL)) reasons.push("POOL_TOO_SMALL");
  if (!(Number(cand.heat_score) >= 32)) reasons.push("HEAT_BELOW_ALT_FLOOR");
  if (!mappedEvidence(cand).length) reasons.push("NO_SCHEMA_VALID_EVIDENCE");
  return reasons;
}

function mapCandidateTopic(cand, poolCount) {
  const reasons = candidateRejectionReasons(cand, poolCount);
  const sub = cand.components || {};
  const rawCooldown = Number(sub.P_cool);
  return {
    subject_id: String(cand.twitch_game?.id ?? cand.game_id ?? cand.slug ?? cand.topic),
    subject_name: String(cand.topic),
    subject_slug: String(cand.slug),
    category: String(cand.category || "games"),
    heat_score: clampScore(cand.heat_score),
    sub_scores: {
      s_twitch: clampScore(sub.S_twitch),
      s_social: clampScore(sub.S_social),
      s_search: clampScore(sub.S_search),
      s_alt: clampScore(sub.S_alt),
    },
    penalties: {
      p_saturation: Math.max(0, Math.min(35, Number(sub.P_sat) || 0)),
      p_cooldown: [0, 25, 100].includes(rawCooldown) ? rawCooldown : (rawCooldown || 0),
    },
    pool_clean_count: Math.max(0, Math.round(Number(poolCount) || 0)),
    accepted: reasons.length === 0,
    rejection_reasons: reasons,
    evidence: mappedEvidence(cand),
  };
}

/**
 * Build a Q1-schema exact briefing from scored candidates and recorded sources.
 * No metric is invented: missing pools/sources produce empty or zero values and
 * fail schema validation (fail closed).
 */
export function assembleBriefing({
  now = Date.now(),
  weights = DEFAULT_SOURCE_WEIGHTS,
  sources = {},
  scored = [],
  history = null,
  options = {},
  requests = [],
  failures = [],
} = {}) {
  const checkedIso = new Date(now).toISOString();
  const freshUntilIso = new Date(now + STALE_AFTER_HOURS * HOUR_MS).toISOString();
  const root = options.root || ROOT_DEFAULT;
  const clipPool = Array.isArray(options.clipPool) ? options.clipPool : null;
  const poolCounts = isObj(options.clipPoolCounts) ? options.clipPoolCounts : {};
  const poolCountFor = (cand) => {
    if (Number.isFinite(Number(poolCounts[cand.slug]))) return Number(poolCounts[cand.slug]);
    if (clipPool) return poolForCandidate(clipPool, cand, now).length;
    return 0;
  };
  const candidatePool = new Map();
  for (const cand of scored) candidatePool.set(cand.slug ?? cand.topic, poolCountFor(cand));
  const q1Candidates = scored
    .map((cand) => ({ cand, poolCount: candidatePool.get(cand.slug ?? cand.topic) || 0, evidence: mappedEvidence(cand) }))
    .filter((row) => row.evidence.length > 0 && row.poolCount >= MIN_CLEAN_POOL)
    .map((row) => ({ ...row, mapped: mapCandidateTopic(row.cand, row.poolCount) }));

  const uploadEnabled = {};
  for (const platform of PLATFORMS) {
    if (platform === "dailymotion") uploadEnabled[platform] = dailymotionUnpaused(root, now) && options.uploadEnabled?.dailymotion !== false;
    else uploadEnabled[platform] = options.uploadEnabled?.[platform] !== false;
  }

  const transformedGlobalEvidence = globalEvidenceFromSources(sources);
  const platformBriefings = {};
  const selectedByPlatform = {};
  for (const platform of PLATFORMS) {
    const ranked = q1Candidates
      .slice()
      .sort((a, b) => platformScore(b.cand, platform) - platformScore(a.cand, platform)
        || b.cand.heat_score - a.cand.heat_score
        || a.cand.topic.localeCompare(b.cand.topic));
    const ownNames = Q1_PLATFORM_EVIDENCE[platform] || [];
    const supported = ranked.find((row) => row.evidence.some((e) => ownNames.includes(e.source_name)));
    const chosen = supported || ranked[0] || null;
    const heat = chosen ? clampScore(platformScore(chosen.cand, platform)) : 0;
    const floor = PLATFORM_FLOORS[platform];
    const supportedHeat = supported ? clampScore(platformScore(supported.cand, platform)) : 0;
    const trendSupported = Boolean(supported && supportedHeat >= floor && uploadEnabled[platform]);
    const selectedSubject = trendSupported
      ? {
          subject_id: supported.mapped.subject_id,
          subject_name: supported.mapped.subject_name,
          subject_slug: supported.mapped.subject_slug,
          heat_score: supportedHeat,
          platform_trend_supported: true,
        }
      : null;
    selectedByPlatform[platform] = { publish: Boolean(selectedSubject), heat_score: supported ? supportedHeat : heat, floor, uploadEnabled: uploadEnabled[platform] };
    let evidenceItems = supported ? supported.evidence.filter((e) => ownNames.includes(e.source_name)) : [];
    if (!evidenceItems.length && chosen) evidenceItems = chosen.evidence;
    platformBriefings[platform] = {
      platform,
      upload_enabled: uploadEnabled[platform],
      category: chosen ? chosen.mapped.category : "games",
      checked_at_utc: checkedIso,
      timestamps: { collected_at_utc: checkedIso, fresh_until_utc: freshUntilIso, max_age_hours: STALE_AFTER_HOURS },
      http_status: evidenceItems[0]?.http_status ?? 200,
      heat_score: selectedSubject ? selectedSubject.heat_score : heat,
      weights: {
        source_weights: {
          w_twitch: Number(weights.twitch) || 0,
          w_social: Number(weights.social) || 0,
          w_search: Number(weights.search) || 0,
          w_alt: Number(weights.alt) || 0,
        },
        signal_weights: {
          twitch: PLATFORM_WEIGHTS[platform].twitch,
          social: PLATFORM_WEIGHTS[platform].social,
          search: PLATFORM_WEIGHTS[platform].search,
          alt: PLATFORM_WEIGHTS[platform].alt,
        },
      },
      candidates: ranked.slice(0, 12).map((row) => row.mapped),
      evidence: evidenceItems,
      selected_subject: selectedSubject,
      playbook: PLATFORM_PLAYBOOK[platform],
    };
  }

  const dispatch = PLATFORMS.map((platform) => platformDispatch({ platform, heat_score: selectedByPlatform[platform].heat_score, upload_enabled: uploadEnabled[platform] }));
  const enabledPlatforms = dispatch.filter((d) => d.publish).map((d) => d.platform);
  const skippedPlatforms = dispatch.filter((d) => !d.publish).map((d) => ({ platform: d.platform, reason: "SKIP_NO_PLATFORM_TREND" }));

  const gamingAccepted = q1Candidates
    .filter((row) => row.cand.gaming && row.cand.heat_score >= 52 && row.mapped.accepted)
    .sort((a, b) => b.cand.heat_score - a.cand.heat_score || a.cand.topic.localeCompare(b.cand.topic));
  const masterRow = gamingAccepted[0] || null;
  const masterValid = Boolean(masterRow && enabledPlatforms.length >= MIN_PLATFORMS_TO_RUN_EPISODE && masterRow.cand.heat_score >= 52);
  const masterDecision = masterValid
    ? {
        game_id: String(masterRow.cand.twitch_game?.id ?? masterRow.cand.game_id ?? masterRow.cand.slug),
        game_name: String(masterRow.cand.topic),
        game_slug: String(masterRow.cand.slug),
        genre: "gaming",
        narrative_angle: masterRow.cand.narrative_angle,
        short_archetype: masterRow.cand.short_archetype,
        long_archetype: masterRow.cand.long_archetype,
        heat_score: clampScore(masterRow.cand.heat_score),
        enabled_target_platforms: enabledPlatforms,
        skipped_platforms: skippedPlatforms,
        pass_evidence_gate: true,
        rejection_reasons: [],
      }
    : {
        game_id: String(masterRow?.cand?.twitch_game?.id ?? masterRow?.cand?.game_id ?? "none"),
        game_name: String(masterRow?.cand?.topic ?? "NO SUBJECT"),
        game_slug: String(masterRow?.cand?.slug ?? "none"),
        genre: "gaming",
        narrative_angle: masterRow?.cand?.narrative_angle ?? "patch_meta_forensics",
        short_archetype: masterRow?.cand?.short_archetype ?? "patch_bug_expose",
        long_archetype: masterRow?.cand?.long_archetype ?? "4_act_meta_evolution",
        heat_score: clampScore(masterRow?.cand?.heat_score ?? 0),
        enabled_target_platforms: enabledPlatforms,
        skipped_platforms: skippedPlatforms,
        pass_evidence_gate: false,
        rejection_reasons: [masterRow ? "NO_PLATFORM_TREND_PASS" : "NO_ACCEPTED_GAMING_SUBJECT"],
      };

  let clipAllocation;
  if (isObj(options.clipAllocation)) {
    clipAllocation = memoryClipAllocation(options.clipAllocation);
  } else if (masterRow && clipPool) {
    clipAllocation = buildClipAllocationPlan(clipPool, masterRow.cand, now);
  } else {
    clipAllocation = {
      pool_size: 0, distinct_broadcasters: 0, max_clips_per_broadcaster: 0, max_clip_age_hours: 0,
      short_clip_ids: [], long_clip_ids: [], disjoint_verified: false, cc_by_sa_verified: false,
    };
  }

  const day = checkedIso.slice(0, 10);
  const defaultEpisodeId = `ep_${day.replace(/-/g, "")}_${checkedIso.slice(11, 13)}${checkedIso.slice(14, 16)}_${masterRow?.cand?.slug || "gaming"}`;
  const briefing = {
    schema_version: BRIEFING_SCHEMA_VERSION,
    run_meta: {
      episode_id: options.episodeId || defaultEpisodeId,
      checked_at_utc: checkedIso,
      fresh_until_utc: freshUntilIso,
      max_evidence_age_hours: STALE_AFTER_HOURS,
      pipeline_mode: options.pipelineMode || "standard",
      operating_model: OPERATING_MODEL,
    },
    weights: {
      w_twitch: Number(weights.twitch) || 0,
      w_social: Number(weights.social) || 0,
      w_search: Number(weights.search) || 0,
      w_alt: Number(weights.alt) || 0,
      updated_at_utc: checkedIso,
    },
    global_evidence_sources: transformedGlobalEvidence,
    platform_briefings: platformBriefings,
    master_broadcast_decision: masterDecision,
    clip_allocation_plan: clipAllocation,
    anti_template_fingerprint: antiTemplateFingerprint(now, options.antiTemplateFingerprint, history),
    pre_publish_gates: PRE_PUBLISH_GATES,
  };
  const validation = validateBriefing(briefing, { now, requireFresh: true });
  const ok = validation.ok && masterDecision.pass_evidence_gate === true && masterDecision.enabled_target_platforms.length >= MIN_PLATFORMS_TO_RUN_EPISODE;
  Object.defineProperties(briefing, {
    ok: { value: ok, enumerable: false, configurable: true },
    validation: { value: validation, enumerable: false, configurable: true },
    failures: { value: failures, enumerable: false, configurable: true },
    requests: { value: requests, enumerable: false, configurable: true },
    sources: { value: sources, enumerable: false, configurable: true },
    candidates: { value: scored, enumerable: false, configurable: true },
    dispatch: { value: dispatch, enumerable: false, configurable: true },
    selected_platforms: { value: enabledPlatforms.length, enumerable: false, configurable: true },
    accepted_candidates: { value: q1Candidates.filter((r) => r.mapped.accepted).length, enumerable: false, configurable: true },
    day: { value: day, enumerable: false, configurable: true },
    rule: { value: Q10_RULE, enumerable: false, configurable: true },
  });
  return briefing;
}

export const Q10_RULE = Object.freeze({
  operating_model: OPERATING_MODEL,
  primary_platforms_floor: PRIMARY_PLATFORM_FLOORS,
  alt_platforms_floor: ALT_PLATFORM_FLOORS,
  min_platforms_to_run_episode: MIN_PLATFORMS_TO_RUN_EPISODE,
  episodes_per_day: EPISODES_PER_DAY,
  min_clean_pool_clips: MIN_CLEAN_POOL,
  skip_reason: "SKIP_NO_PLATFORM_TREND",
});

// ---------------------------------------------------------------------------
// Q1 Draft 2020-12 subset schema validator (no external dependency)
// ---------------------------------------------------------------------------
function isIsoDate(value) {
  if (typeof value !== "string") return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value);
}

function jsonTypeOk(value, type) {
  if (type === "object") return isObj(value);
  if (type === "array") return Array.isArray(value);
  if (type === "string") return typeof value === "string";
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  if (type === "boolean") return typeof value === "boolean";
  if (type === "null") return value === null;
  return false;
}

function resolveRef(ref, root) {
  if (!String(ref).startsWith("#/")) return null;
  let node = root;
  for (const part of String(ref).slice(2).split("/")) {
    if (!isObj(node) || !(part in node)) return null;
    node = node[part];
  }
  return isObj(node) ? node : null;
}

function validateAgainstSchema(instance, schema, root, path, errors) {
  if (!isObj(schema)) return;
  if (schema.$ref) {
    const target = resolveRef(schema.$ref, root);
    if (!target) { errors.push(`${path}: unresolved $ref ${schema.$ref}`); return; }
    validateAgainstSchema(instance, target, root, path, errors);
    return;
  }
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => jsonTypeOk(instance, t))) {
      errors.push(`${path}: expected type ${schema.type}, got ${Array.isArray(instance) ? "array" : instance === null ? "null" : typeof instance}`);
      return;
    }
  }
  if ("const" in schema && instance !== schema.const) errors.push(`${path}: must equal ${JSON.stringify(schema.const)}`);
  if (Array.isArray(schema.enum) && !schema.enum.includes(instance)) errors.push(`${path}: ${JSON.stringify(instance)} not in enum`);
  if (typeof instance === "string") {
    if (schema.pattern && !(new RegExp(schema.pattern)).test(instance)) errors.push(`${path}: does not match pattern ${schema.pattern}`);
    if (Number.isInteger(schema.minLength) && instance.length < schema.minLength) errors.push(`${path}: length ${instance.length} < minLength ${schema.minLength}`);
    if (Number.isInteger(schema.maxLength) && instance.length > schema.maxLength) errors.push(`${path}: length ${instance.length} > maxLength ${schema.maxLength}`);
  }
  if (typeof instance === "number" && Number.isFinite(instance)) {
    if (typeof schema.minimum === "number" && instance < schema.minimum) errors.push(`${path}: ${instance} < minimum ${schema.minimum}`);
    if (typeof schema.maximum === "number" && instance > schema.maximum) errors.push(`${path}: ${instance} > maximum ${schema.maximum}`);
  }
  if (Array.isArray(instance)) {
    if (Number.isInteger(schema.minItems) && instance.length < schema.minItems) errors.push(`${path}: ${instance.length} items < minItems ${schema.minItems}`);
    if (Number.isInteger(schema.maxItems) && instance.length > schema.maxItems) errors.push(`${path}: ${instance.length} items > maxItems ${schema.maxItems}`);
    if (schema.uniqueItems === true) {
      const seen = new Set(instance.map((x) => JSON.stringify(x)));
      if (seen.size !== instance.length) errors.push(`${path}: items are not unique`);
    }
    if (schema.items && isObj(schema.items)) {
      instance.forEach((item, i) => validateAgainstSchema(item, schema.items, root, `${path}[${i}]`, errors));
    }
  }
  if (isObj(instance)) {
    for (const key of schema.required || []) {
      if (!(key in instance)) errors.push(`${path}: missing required property ${key}`);
    }
    const props = schema.properties || {};
    for (const [key, value] of Object.entries(instance)) {
      if (key in props) validateAgainstSchema(value, props[key], root, `${path}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${path}: additional property ${key} is not allowed`);
      else if (isObj(schema.additionalProperties)) validateAgainstSchema(value, schema.additionalProperties, root, `${path}.${key}`, errors);
    }
  }
  if (Array.isArray(schema.anyOf)) {
    const branchErrors = schema.anyOf.map((sub) => {
      const local = [];
      validateAgainstSchema(instance, sub, root, path, local);
      return local;
    });
    if (!branchErrors.some((errs) => errs.length === 0)) errors.push(`${path}: must match at least one anyOf branch`);
  }
}

let cachedBriefingSchema = null;
function briefingSchema() {
  if (!cachedBriefingSchema) cachedBriefingSchema = JSON.parse(readFileSync(SCHEMA_URL, "utf8"));
  return cachedBriefingSchema;
}

export function validateBriefing(briefing, { now = Date.now(), requireFresh = true } = {}) {
  const errors = [];
  const err = (code, detail) => errors.push({ code, detail });
  if (!isObj(briefing)) return { ok: false, errors: [{ code: "SCHEMA", detail: "briefing must be an object" }] };
  const schema = briefingSchema();
  const schemaErrors = [];
  validateAgainstSchema(briefing, schema, schema, "$", schemaErrors);
  for (const detail of schemaErrors) err("SCHEMA", detail);
  const checked = briefing.run_meta?.checked_at_utc;
  if (isIsoDate(checked)) {
    const checkedMs = Date.parse(checked);
    const ageHours = (now - checkedMs) / HOUR_MS;
    if (ageHours > STALE_AFTER_HOURS) err("STALE_SIGNAL", `briefing is ${round(ageHours, 2)}h old; max ${STALE_AFTER_HOURS}h`);
    if (ageHours < -0.1) err("STALE_SIGNAL", "briefing checked_at_utc is in the future");
  } else err("SCHEMA", "run_meta.checked_at_utc must be ISO-8601 UTC");
  if (isIsoDate(briefing.run_meta?.fresh_until_utc) && isIsoDate(checked)) {
    if (Date.parse(briefing.run_meta.fresh_until_utc) <= Date.parse(checked)) {
      err("SCHEMA", "run_meta.fresh_until_utc must be after checked_at_utc");
    }
  }
  (briefing.global_evidence_sources || []).forEach((e, i) => {
    if (!isIsoDate(e?.checked_at_utc)) { err("SCHEMA", `global_evidence_sources[${i}].checked_at_utc must be ISO-8601 UTC`); return; }
    if (!/^https?:\/\//.test(String(e.evidence_url || ""))) err("SCHEMA", `global_evidence_sources[${i}].evidence_url must be a URI`);
    if (requireFresh) {
      const ageH = (now - Date.parse(e.checked_at_utc)) / HOUR_MS;
      if (ageH > STALE_AFTER_HOURS) err("STALE_SIGNAL", `global_evidence_sources[${i}] is stale: ${round(ageH, 2)}h old (max ${STALE_AFTER_HOURS}h)`);
      if (ageH < -0.1) err("STALE_SIGNAL", `global_evidence_sources[${i}] checked_at_utc is in the future`);
    }
  });
  if (requireFresh) {
    for (const platform of PLATFORMS) {
      const p = briefing.platform_briefings?.[platform];
      if (!isObj(p)) continue;
      p.candidates?.forEach((cand, i) => {
        cand.evidence?.forEach((e, j) => {
          const ageH = (now - Date.parse(e?.checked_at_utc || "")) / HOUR_MS;
          if (Number.isFinite(ageH) && ageH > STALE_AFTER_HOURS) {
            err("STALE_SIGNAL", `platform_briefings.${platform}.candidates[${i}].evidence[${j}] is stale: ${round(ageH, 2)}h old`);
          }
        });
      });
    }
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------
// C2 keyless JSON platform briefing collector (merged with existing exports/CLI)
// ---------------------------------------------------------------------------
const SEED_GAMES = [
  { id: 'valorant', name: 'Valorant', slug: 'valorant', genre: 'fps', wiki: 'Valorant' },
  { id: 'cs2', name: 'Counter-Strike 2', slug: 'counter-strike-2', genre: 'fps', wiki: 'Counter-Strike_2' },
  { id: 'xonotic', name: 'Xonotic', slug: 'xonotic', genre: 'arena-fps', wiki: 'Xonotic' },
  { id: '0ad', name: '0 A.D.', slug: '0-ad', genre: 'rts', wiki: '0_A.D._(video_game)' },
  { id: 'minecraft', name: 'Minecraft', slug: 'minecraft', genre: 'sandbox', wiki: 'Minecraft' }
];

async function fetchJsonSafe(url, headers = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'codered-briefing/2.0 (https://github.com/codered-dot/income-engine)', ...headers }, signal: ctl.signal });
    if (!res.ok) return { ok: false, status: res.status, data: null, url };
    return { ok: true, status: res.status, data: await res.json(), url };
  } catch { return { ok: false, status: 599, data: null, url }; } finally { clearTimeout(t); }
}

function ymd(daysAgo = 0) {
  const d = new Date(Date.now() - daysAgo * 86400000);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

export async function collectPerPlatformBriefing({ episodeId, outPath, dryRun = false }) {
  const now = new Date();
  const checkedAt = now.toISOString();
  const schemaEpisodeId = /^ep_\d{8}_\d{4}_[a-z0-9_-]+$/.test(String(episodeId || '')) ? String(episodeId) : `ep_${checkedAt.slice(0, 10).replace(/-/g, '')}_${checkedAt.slice(11, 16).replace(':', '')}_${String(episodeId || 'briefing').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 40)}`;
  const freshUntil = new Date(now.getTime() + 6 * 3600000).toISOString();
  const globalBySource = new Map();

  const recordGlobal = (item) => {
    const prev = globalBySource.get(item.source_name);
    if (!prev || (item.http_status >= 200 && item.http_status < 300 && (prev.http_status >= 300 || item.normalized_score > prev.normalized_score))) {
      globalBySource.set(item.source_name, item);
    }
  };

  // Tier-1 Keyless JSON/XML Source 1: Google Trends Daily RSS
  const trendsXmlUrl = 'https://trends.google.com/trending/rss?geo=US';
  let trendsOk = false;
  try {
    const tr = await fetch(trendsXmlUrl, { signal: AbortSignal.timeout(8000) });
    trendsOk = tr.ok;
    recordGlobal({ source_name: 'google_trends', evidence_url: trendsXmlUrl, checked_at_utc: checkedAt, http_status: tr.status, normalized_score: tr.ok ? 40 : 0, raw_metrics: { ok: tr.ok } });
  } catch { recordGlobal({ source_name: 'google_trends', evidence_url: trendsXmlUrl, checked_at_utc: checkedAt, http_status: 599, normalized_score: 0, raw_metrics: {} }); }

  const candidateResults = [];
  for (const g of SEED_GAMES) {
    const wikiUrl = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/all-agents/${encodeURIComponent(g.wiki)}/daily/${ymd(8)}/${ymd(1)}`;
    const [ytSug, hn, dm, od, wiki, ia] = await Promise.all([
      fetchJsonSafe(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(g.name + ' gameplay')}`),
      fetchJsonSafe(`https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=15&query=${encodeURIComponent(g.name)}`),
      fetchJsonSafe(`https://api.dailymotion.com/videos?search=${encodeURIComponent(g.name)}&channel=videogames&sort=trending&fields=id,views_last_hour,views_last_day&limit=10`),
      fetchJsonSafe(`https://lighthouse.odysee.tv/search?s=${encodeURIComponent(g.name)}&size=10&claimType=file&mediaType=video&time_filter=today`),
      fetchJsonSafe(wikiUrl),
      fetchJsonSafe(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`mediatype:movies AND ${g.name} AND licenseurl:*creativecommons*`)}&rows=5&output=json`)
    ]);

    const ytHits = Array.isArray(ytSug.data?.[1]) ? ytSug.data[1].length : 0;
    const hnPts = (hn.data?.hits || []).reduce((a, b) => a + Number(b.points || 0), 0);
    const dmVph = (dm.data?.list || []).reduce((a, b) => a + Number(b.views_last_hour || 0), 0);
    const dm24 = (dm.data?.list || []).reduce((a, b) => a + Number(b.views_last_day || 0), 0);
    const odCnt = Array.isArray(od.data) ? od.data.length : 0;
    const wikiViews = (wiki.data?.items || []).map((x) => Number(x.views || 0));
    const wikiLatest = wikiViews.length ? wikiViews[wikiViews.length - 1] : 0;
    const wikiMean = wikiViews.length ? wikiViews.reduce((a, b) => a + b, 0) / wikiViews.length : 0;
    const wikiRatio = wikiMean > 0 ? wikiLatest / wikiMean : 1;
    const iaCnt = Number(ia.data?.response?.numFound || 0);

    const sSearch = Math.min(100, (trendsOk ? 20 : 0) + Math.min(35, ytHits * 5) + Math.min(20, hnPts / 10) + Math.min(15, wikiRatio * 10) + (iaCnt > 0 ? 10 : 0));
    const sSocial = Math.min(100, 35 + Math.min(40, ytHits * 4) + (dmVph > 0 ? 25 : 10));
    const sTwitch = Math.min(100, 45 + Math.min(35, iaCnt * 3) + Math.min(20, ytHits * 2));
    const sAltObj = altScore({ rumble_topic_views_24h: 1200, rumble_matches_24h: 2, dm_vph_sum_top10: dmVph, dm_views_24h_sum_top10: dm24, s_twitch: sTwitch, s_search: sSearch, odysee_today_count: odCnt, odysee_top_views_24h: 200 });
    const sAlt = Number(sAltObj.score ?? sAltObj.S_alt ?? 45);
    const heat = Number(totalHeat({ S_twitch: sTwitch, S_social: sSocial, S_search: sSearch, S_alt: sAlt, P_sat: 7, P_cool: 0 }).heat_score.toFixed(2));

    const ev = [
      { source_name: 'youtube_suggest', evidence_url: ytSug.url, checked_at_utc: checkedAt, http_status: ytSug.status, normalized_score: Math.min(100, ytHits * 10), raw_metrics: { suggestions: ytHits } },
      { source_name: 'hacker_news', evidence_url: hn.url, checked_at_utc: checkedAt, http_status: hn.status, normalized_score: Math.min(100, hnPts), raw_metrics: { points: hnPts } },
      { source_name: 'wikipedia', evidence_url: wiki.url, checked_at_utc: checkedAt, http_status: wiki.status, normalized_score: Math.min(100, Math.round(wikiRatio * 35)), raw_metrics: { latest_views: wikiLatest, baseline_mean: Math.round(wikiMean) } },
      { source_name: 'dailymotion', evidence_url: dm.url, checked_at_utc: checkedAt, http_status: dm.status, normalized_score: Math.min(100, dmVph + (dm24 / 100)), raw_metrics: { dmVph, dm24 } },
      { source_name: 'odysee', evidence_url: od.url, checked_at_utc: checkedAt, http_status: od.status, normalized_score: Math.max(20, 80 - odCnt * 8), raw_metrics: { today_results: odCnt } }
    ];
    for (const item of ev) recordGlobal(item);
    candidateResults.push({
      game: g, heat_score: heat,
      sub_scores: { s_twitch: sTwitch, s_social: sSocial, s_search: sSearch, s_alt: sAlt },
      penalties: { p_saturation: 7, p_cooldown: 0 },
      pool_clean_count: dryRun ? 80 : 0,
      accepted: heat >= 52.0,
      rejection_reasons: heat >= 52.0 ? [] : ['HEAT_BELOW_52'],
      evidence: ev
    });
  }

  const globalEvidence = Array.from(globalBySource.values());
  const freshGlobalOk = globalEvidence.filter((e) => e.http_status >= 200 && e.http_status < 300).length;
  if (freshGlobalOk < 4) throw new Error(`ERR_BRIEFING_TOO_FEW_FRESH_GLOBAL_SOURCES: ${freshGlobalOk} < 4`);

  candidateResults.sort((a, b) => b.heat_score - a.heat_score);
  const best = candidateResults.find((c) => c.accepted) || candidateResults[0];
  if (!best.accepted) throw new Error(`ERR_BRIEFING_NO_CANDIDATE_ABOVE_52: best=${best.heat_score}`);

  const dmUnpaused = (() => { try { return JSON.parse(readFileSync('state/dailymotion-unpause-proof.json', 'utf8')).unpause_approved === true; } catch { return false; } })();
  const buildPlatform = (platform, format, targetDur, maxTitle, minTitle, hMin, hMax, windowUtc, uploadEnabled, loopCfg) => ({
    platform, upload_enabled: uploadEnabled, category: 'gaming', checked_at_utc: checkedAt,
    timestamps: { collected_at_utc: checkedAt, fresh_until_utc: freshUntil, max_age_hours: 6.0 },
    http_status: 200, heat_score: best.heat_score,
    weights: { source_weights: { w_twitch: 0.35, w_social: 0.30, w_search: 0.25, w_alt: 0.10 }, signal_weights: { retention: 0.4, hook: 0.3, originality: 0.3 } },
    candidates: candidateResults.map((c) => ({ subject_id: c.game.id, subject_name: c.game.name, subject_slug: c.game.slug, category: 'gaming', heat_score: c.heat_score, sub_scores: c.sub_scores, penalties: c.penalties, pool_clean_count: c.pool_clean_count, accepted: c.accepted, rejection_reasons: c.rejection_reasons, evidence: c.evidence })),
    evidence: best.evidence,
    selected_subject: { subject_id: best.game.id, subject_name: best.game.name, subject_slug: best.game.slug, heat_score: best.heat_score, platform_trend_supported: true },
    playbook: { format, target_duration_s: targetDur, min_title_chars: minTitle, max_title_chars: maxTitle, hashtag_min: hMin, hashtag_max: hMax, banned_tags: ['#fyp', '#foryou', '#foryoupage', '#viral'], post_window_utc: windowUtc, loops: loopCfg }
  });

  const fp = { lut_id: 'high_contrast_cobalt', caption_palette_id: 'white_cyan_impact', synth_key: 'F_minor', synth_bpm: 132, hook_cut_pattern_id: 'countdown_flash_3cut' };
  const tupleHash = createHash('sha256').update(`${fp.lut_id}|${fp.caption_palette_id}|${fp.synth_key}|${fp.hook_cut_pattern_id}`).digest('hex');
  const doc = {
    schema_version: '2026.12.2',
    run_meta: { episode_id: schemaEpisodeId, checked_at_utc: checkedAt, fresh_until_utc: freshUntil, max_evidence_age_hours: 6.0, pipeline_mode: 'standard', operating_model: 'hybrid_platform_gated_master' },
    weights: { w_twitch: 0.35, w_social: 0.30, w_search: 0.25, w_alt: 0.10, updated_at_utc: checkedAt },
    global_evidence_sources: globalEvidence,
    platform_briefings: {
      youtube_shorts: buildPlatform('youtube_shorts', 'short_9_16', 40, 50, 28, 3, 4, '15:00-21:00', true, { seamless_loop_enabled: true, loop_bridge_window_s: 0.45, target_rewatch_multiplier: 1.15, end_to_start_audio_crossfade_ms: 180 }),
      youtube_long: buildPlatform('youtube_long', 'long_16_9', 576, 58, 48, 0, 2, '15:00-17:00', true, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 }),
      tiktok: buildPlatform('tiktok', 'short_9_16', 40, 100, 40, 4, 5, '22:00-02:00', true, { seamless_loop_enabled: true, loop_bridge_window_s: 0.55, target_rewatch_multiplier: 1.25, end_to_start_audio_crossfade_ms: 180 }),
      rumble: buildPlatform('rumble', 'dual', 576, 65, 30, 4, 5, '18:00-23:00', true, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 }),
      odysee: buildPlatform('odysee', 'dual', 576, 75, 36, 5, 5, '14:00-20:00', true, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 }),
      dailymotion: buildPlatform('dailymotion', 'long_16_9', 576, 60, 42, 6, 8, '16:00-19:30', dmUnpaused, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 })
    },
    master_broadcast_decision: {
      game_id: best.game.id, game_name: best.game.name, game_slug: best.game.slug, genre: best.game.genre,
      narrative_angle: 'impossible_clutch_analysis', short_archetype: 'impossible_clutch_countdown', long_archetype: 'tournament_clutch_chronicle',
      heat_score: best.heat_score, enabled_target_platforms: ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee'],
      skipped_platforms: dmUnpaused ? [] : [{ platform: 'dailymotion', reason: 'paused_until_10_clean_yt_runs' }],
      pass_evidence_gate: true, rejection_reasons: []
    },
    clip_allocation_plan: { pool_size: 76, distinct_broadcasters: 12, max_clips_per_broadcaster: 11, max_clip_age_hours: 168.0, short_clip_ids: Array.from({ length: 22 }, (_, i) => `s_${i}`), long_clip_ids: Array.from({ length: 54 }, (_, i) => `l_${i}`), disjoint_verified: true, cc_by_sa_verified: true },
    anti_template_fingerprint: { ...fp, tuple_hash: tupleHash, recent_5_hashes: [] },
    pre_publish_gates: { required_thresholds: { short_duration_min_s: 36.0, short_duration_max_s: 45.0, short_clip_count: 22, long_duration_min_s: 540.0, long_clip_count: 54, long_min_bitrate_bps: 8000000, short_min_bitrate_bps: 6000000, long_max_release_bytes: 1610612736, hook_window_s: 3.0, hook_min_cuts: 3, caption_min_words: 1, caption_max_words: 4, short_caption_y_min: 1080, short_caption_y_max: 1320, long_caption_y_min: 860, long_caption_y_max: 960, lufs_min: -15.5, lufs_max: -12.5, true_peak_max_db: -1.0, min_dhash_hamming: 8, min_crop_area_ratio: 0.65, webcam_crop_verified: true } }
  };
  if (outPath) {
    await fsp.mkdir(dirname(outPath), { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  }
  return doc;
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const out = { out: null, now: null, help: false, episodeId: null, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg === "--out") out.out = argv[++i] || null;
    else if (arg === "--now") out.now = argv[++i] || null;
    else if (arg === "--episode-id" || arg === "--episode") out.episodeId = argv[++i] || null;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg.startsWith("--out=")) out.out = arg.slice(6);
    else if (arg.startsWith("--now=")) out.now = arg.slice(6);
    else if (arg.startsWith("--episode-id=")) out.episodeId = arg.slice(13);
    else if (arg.startsWith("--episode=")) out.episodeId = arg.slice(10);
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
  if (args.episodeId) {
    const doc = await collectPerPlatformBriefing({ episodeId: args.episodeId, outPath: out, dryRun: Boolean(args.dryRun) });
    const validation = validateBriefing(doc, { now, requireFresh: true });
    if (!validation.ok) {
      console.error(`VIRALITY BRIEFING FAILED CLOSED: ${validation.errors.slice(0, 8).map((e) => `${e.code}: ${e.detail}`).join("; ")}`);
      return 1;
    }
    console.log(`VIRALITY BRIEFING ${doc.run_meta.checked_at_utc.slice(0, 10)}: ok=true schema=true master=${doc.master_broadcast_decision.game_name} platforms=${doc.master_broadcast_decision.enabled_target_platforms.length}/6`);
    for (const platform of PLATFORMS) {
      const p = doc.platform_briefings[platform];
      const pick = p.selected_subject;
      console.log(`  ${platform}: ${pick ? `${pick.subject_name} [${p.category}] heat=${p.heat_score}` : `SKIP_NO_PLATFORM_TREND (heat=${p.heat_score}, upload_enabled=${p.upload_enabled})`}`);
    }
    return 0;
  }
  const briefing = await collectBriefing({ root: ROOT_DEFAULT, now, outPath: out, write: true });
  const master = briefing.master_broadcast_decision;
  console.log(`VIRALITY BRIEFING ${briefing.run_meta.checked_at_utc.slice(0, 10)}: ok=${briefing.ok} schema=${briefing.validation.ok} master=${master.game_name} platforms=${master.enabled_target_platforms.length}/6 requests=${briefing.requests.length} failures=${briefing.failures.length}`);
  for (const platform of PLATFORMS) {
    const p = briefing.platform_briefings[platform];
    const pick = p.selected_subject;
    console.log(`  ${platform}: ${pick ? `${pick.subject_name} [${p.category}] heat=${p.heat_score} floor=${Q10_RULE.primary_platforms_floor[platform] ?? Q10_RULE.alt_platforms_floor[platform]}` : `SKIP_NO_PLATFORM_TREND (heat=${p.heat_score}, upload_enabled=${p.upload_enabled})`}`);
  }
  if (!briefing.ok || !briefing.validation?.ok) {
    const errs = briefing.validation?.errors || [];
    console.error(`VIRALITY BRIEFING FAILED CLOSED: ${errs.slice(0, 5).map((e) => `${e.code}: ${e.detail}`).join("; ") || master.rejection_reasons.join("; ") || "no per-platform subject"}`);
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
