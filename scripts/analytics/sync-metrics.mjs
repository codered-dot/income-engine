#!/usr/bin/env node
/**
 * Zero-spend analytics sync and weekly weight optimizer.
 *
 *   node scripts/analytics/sync-metrics.mjs [--now ISO] [--weekly] [--dry-run] [--root PATH]
 *
 * Sources (free, no paid API):
 *   YouTube Data API v3 with env key/token, public watch-page fallback for views;
 *   YouTube Analytics API + Reporting API only when OAuth env exists;
 *   TikTok public page hydration + optional CSV exports in analytics/imports/;
 *   Rumble public HTML counters; Odysee keyless view_count; Dailymotion public API.
 *
 * Every record keeps its source URL, checked_at_utc, HTTP status and raw numbers.
 * Missing credentials, blocked pages or failed requests record "unavailable" /
 * "error" and never invent a metric value.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  advanceChannelHealth,
  episodeSuccessScore,
  initialAlgoWeights,
  initialChannelHealth,
  isWeeklyRunTime,
  isoWeekKey,
  weeklyWeightUpdate,
} from "../../loop/virality-weights.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, "../..");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 codered-analytics/1.0 (+https://codered-engine.workers.dev)";
const YT_API = "https://www.googleapis.com/youtube/v3/videos";
const YT_ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";
const YT_REPORTING = "https://youtubereporting.googleapis.com/v1";
const ODYSEE_VIEWS = "https://api.odysee.com/file/view_count";
const DAILYMOTION_VIDEO = "https://api.dailymotion.com/video";

// Q12 TikTok Studio CSV contracts (AI Studio answer 2026-12-17).
export const TIKTOK_STUDIO_IMPORT_GLOB = "analytics/imports/tiktok-studio-*.csv";
export const TIKTOK_STUDIO_POST_LEVEL_COLUMNS = Object.freeze([
  "Video title", "Video link", "Time posted", "Total views", "Total likes", "Total comments",
  "Total shares", "Total saves", "Average watch time", "Watched full video", "Reached audience", "For You",
]);
export const TIKTOK_STUDIO_OVERVIEW_DAILY_COLUMNS = Object.freeze([
  "Date", "Video views", "Profile views", "Likes", "Comments", "Shares",
]);
export const TIKTOK_STUDIO_HEADER_ALIASES = Object.freeze({
  title: ["Video title", "Post title"],
  url: ["Video link", "Post link"],
  posted_at: ["Time posted", "Post time"],
  views: ["Total views", "Video views"],
  likes: ["Total likes", "Likes"],
  comments: ["Total comments", "Comments"],
  shares: ["Total shares", "Shares"],
  saves: ["Total saves", "Favorites", "Adds to Favorites"],
  avg_watch_time_s: ["Average watch time", "Average watch time (s)"],
  completion_pct: ["Watched full video", "Watched full video (%)"],
  reached_audience: ["Reached audience", "Total viewers"],
  fyp_share_pct: ["For You", "Traffic source: For You", "For You (%)"],
});

function readJson(path, fallback = null) {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(tmp, path);
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function firstNumber(...values) {
  for (const value of values) {
    const n = finiteNumber(value);
    if (n !== null) return n;
  }
  return null;
}

function parseCount(text) {
  const match = /(\d+(?:\.\d+)?)\s*(k|m|b)?/i.exec(String(text ?? "").replace(/,/g, ""));
  if (!match) return null;
  const n = Number(match[1]);
  const unit = String(match[2] || "").toLowerCase();
  if (unit === "k") return Math.round(n * 1000);
  if (unit === "m") return Math.round(n * 1e6);
  if (unit === "b") return Math.round(n * 1e9);
  return Math.round(n);
}

function firstCount(...values) {
  for (const value of values) {
    const n = parseCount(value);
    if (n !== null) return n;
  }
  return null;
}

function walkObjects(node, visit, depth = 0) {
  if (!node || typeof node !== "object" || depth > 30) return;
  if (Array.isArray(node)) {
    for (const item of node) walkObjects(item, visit, depth + 1);
    return;
  }
  visit(node);
  for (const value of Object.values(node)) walkObjects(value, visit, depth + 1);
}

async function fetchWithRecord(fetchImpl, url, { headers = {}, method = "GET", body, env = process.env } = {}) {
  try {
    const res = await fetchImpl(url, {
      method,
      headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", ...headers },
      body,
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined,
    });
    const text = await res.text();
    return { ok: Boolean(res.ok), status: Number(res.status), text, url };
  } catch (error) {
    return { ok: false, status: null, text: "", url, error: String(error?.message || error).slice(0, 300) };
  }
}

function baseRecord(item, nowIso) {
  return {
    platform: item.platform,
    kind: item.kind,
    episode: item.episode,
    id: item.id || null,
    url: item.url || null,
    published_at: item.published_at || null,
    checked_at_utc: nowIso,
    source_url: null,
    http_status: null,
    status: "unavailable",
    reason: null,
    raw: null,
    metrics: {
      views: null,
      engagedViews: null,
      estimatedMinutesWatched: null,
      averageViewDuration: null,
      averageViewPercentage: null,
      AVP: null,
      CTR: null,
      hold_3s: null,
      hold_30s: null,
      likes: null,
      comments: null,
      shares: null,
      saves: null,
      subscribersGained: null,
      views_24h: null,
      views_48h: null,
      views_72h: null,
      views_7d: null,
      reactions_fire: null,
      lbc_supports_received: null,
    },
  };
}

function unavailable(record, reason) {
  record.status = "unavailable";
  record.reason = reason;
  return record;
}

/** Collect unique published video rows from repo records. Missing files are fine. */
export function publishedItems(root) {
  const items = new Map();
  const add = (row) => {
    const platform = String(row.platform || "").toLowerCase();
    if (!platform) return;
    const kind = String(row.kind || "short").toLowerCase();
    const id = row.id || row.video_id || row.claim_id || null;
    const url = row.url || null;
    const episode = row.episode || row.slug || row.item || null;
    if (!id && !url && !episode) return;
    const key = `${platform}|${kind}|${episode || ""}|${id || url || ""}`;
    const prev = items.get(key) || {};
    items.set(key, {
      ...prev,
      platform,
      kind,
      episode: episode || prev.episode || null,
      id: id || prev.id || null,
      url: url || prev.url || null,
      title: row.title || prev.title || null,
      published_at: row.published_at || row.publishedAt || row.at || prev.published_at || null,
      hashtags: row.hashtags || prev.hashtags || [],
      attributes: { ...(prev.attributes || {}), ...(row.attributes || {}) },
    });
  };
  const meta = readJson(join(root, "loop/published-meta.json"), { items: {} });
  for (const row of Object.values(meta?.items || {})) add(row);
  const perf = readJson(join(root, "loop/perf.json"), { items: {} });
  for (const row of Object.values(perf?.items || {})) {
    const checks = Array.isArray(row.checks) ? row.checks : [];
    const latest = [...checks].reverse().find((c) => c?.about || c?.at);
    add({ ...row, published_at: row.publishedAt || row.published_at || latest?.about || null });
  }
  const logPath = join(root, "loop/publish-log.jsonl");
  if (existsSync(logPath)) {
    for (const line of readFileSync(logPath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        add(JSON.parse(line));
      } catch {
        /* skip malformed log line; never invent a row */
      }
    }
  }
  return [...items.values()];
}

function publicYouTubeViewCount(html) {
  const patterns = [
    /"viewCount":"(\d+)"/,
    /"viewCount":\{"simpleText":"([^"]+)"/,
    /"viewCount":\{"runs":\[\{"text":"([^"]+)"/,
    /<meta\s+itemprop="interactionCount"\s+content="(\d+)"/i,
  ];
  for (const re of patterns) {
    const m = re.exec(html);
    if (m) {
      const n = parseCount(m[1]);
      if (n !== null) return n;
    }
  }
  return null;
}

function interpolateRetention(headerIndex, rows, ratioTarget) {
  const points = [];
  for (const row of rows || []) {
    const ratio = finiteNumber(row?.[headerIndex.elapsedVideoTimeRatio]);
    const watch = finiteNumber(row?.[headerIndex.audienceWatchRatio]);
    if (ratio !== null && watch !== null) points.push([ratio, watch]);
  }
  points.sort((a, b) => a[0] - b[0]);
  if (points.length < 2 || ratioTarget < 0 || ratioTarget > 1) return null;
  if (ratioTarget <= points[0][0]) return points[0][1];
  if (ratioTarget >= points[points.length - 1][0]) return points[points.length - 1][1];
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (ratioTarget >= x0 && ratioTarget <= x1) {
      if (x1 === x0) return y1;
      return y0 + ((ratioTarget - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return null;
}

async function youtubeAnalytics(record, item, { fetchImpl, env, nowIso }) {
  const token = env.YOUTUBE_ANALYTICS_TOKEN || env.YOUTUBE_ACCESS_TOKEN || "";
  if (!token) {
    record.analytics = { status: "unavailable", reason: "YOUTUBE_ANALYTICS_TOKEN / YOUTUBE_ACCESS_TOKEN not set; retention, engagedViews and CTR are not available", checked_at_utc: nowIso };
    record.reporting = { status: "unavailable", reason: "OAuth token not set; channel_reach_basic_a1 CTR is not available", checked_at_utc: nowIso };
    return;
  }
  if (!item.id) {
    record.analytics = { status: "unavailable", reason: "no YouTube video id", checked_at_utc: nowIso };
    return;
  }
  const end = new Date(nowIso).toISOString().slice(0, 10);
  const start = new Date(Date.parse(nowIso) - 28 * 86_400_000).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    ids: "channel==MINE",
    startDate: start,
    endDate: end,
    metrics: "engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained",
    filters: `video==${item.id}`,
  });
  const coreUrl = `${YT_ANALYTICS}?${params}`;
  const core = await fetchWithRecord(fetchImpl, coreUrl, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (core.ok) {
    try {
      const data = JSON.parse(core.text);
      const headers = (data.columnHeaders || []).map((h) => h.name);
      const row = data.rows?.[0] || [];
      const val = (name) => {
        const i = headers.indexOf(name);
        return i >= 0 ? finiteNumber(row[i]) : null;
      };
      const map = {
        engagedViews: val("engagedViews"),
        estimatedMinutesWatched: val("estimatedMinutesWatched"),
        averageViewDuration: val("averageViewDuration"),
        averageViewPercentage: val("averageViewPercentage"),
        likes: val("likes"),
        comments: val("comments"),
        shares: val("shares"),
        subscribersGained: val("subscribersGained"),
      };
      for (const [key, value] of Object.entries(map)) if (value !== null) record.metrics[key] = value;
      if (map.averageViewPercentage !== null) record.metrics.AVP = map.averageViewPercentage > 1 ? map.averageViewPercentage / 100 : map.averageViewPercentage;
      record.analytics = { status: "ok", source_url: coreUrl, series_url: null, http_status: core.status, checked_at_utc: nowIso, raw: { columnHeaders: headers, row }, metrics: map };
    } catch (error) {
      record.analytics = { status: "error", source_url: coreUrl, http_status: core.status, checked_at_utc: nowIso, reason: `analytics JSON parse: ${String(error?.message || error).slice(0, 160)}` };
    }
  } else {
    record.analytics = { status: core.ok ? "error" : (core.status ? "error" : "unavailable"), source_url: coreUrl, http_status: core.status, checked_at_utc: nowIso, reason: core.error || `YouTube Analytics HTTP ${core.status}` };
  }

  // Retention curve: elapsedVideoTimeRatio -> audienceWatchRatio; interpolate at 3s and 30s.
  const duration = finiteNumber(item.duration);
  const retParams = new URLSearchParams({
    ids: "channel==MINE",
    startDate: start,
    endDate: end,
    metrics: "audienceWatchRatio",
    dimensions: "elapsedVideoTimeRatio",
    filters: `video==${item.id}`,
  });
  const retUrl = `${YT_ANALYTICS}?${retParams}`;
  const ret = await fetchWithRecord(fetchImpl, retUrl, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (ret.ok) {
    try {
      const data = JSON.parse(ret.text);
      const headers = (data.columnHeaders || []).map((h) => h.name);
      const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
      record.analytics.series_url = retUrl;
      if (duration && duration > 0 && idx.elapsedVideoTimeRatio !== undefined && idx.audienceWatchRatio !== undefined) {
        const hold3 = interpolateRetention(idx, data.rows, 3 / duration);
        const hold30 = interpolateRetention(idx, data.rows, 30 / duration);
        if (hold3 !== null) record.metrics.hold_3s = Number(hold3.toFixed(6));
        if (hold30 !== null) record.metrics.hold_30s = Number(hold30.toFixed(6));
      }
      record.retention = { status: "ok", source_url: retUrl, http_status: ret.status, checked_at_utc: nowIso, raw: { columnHeaders: headers, rows: data.rows || [] } };
    } catch (error) {
      record.retention = { status: "error", source_url: retUrl, http_status: ret.status, checked_at_utc: nowIso, reason: String(error?.message || error).slice(0, 160) };
    }
  } else {
    record.retention = { status: ret.status ? "error" : "unavailable", source_url: retUrl, http_status: ret.status, checked_at_utc: nowIso, reason: ret.error || `YouTube Analytics retention HTTP ${ret.status}` };
  }

  // Reporting API channel_reach_basic_a1 CTR.
  const jobsUrl = `${YT_REPORTING}/jobs`;
  const jobs = await fetchWithRecord(fetchImpl, jobsUrl, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (!jobs.ok) {
    record.reporting = { status: jobs.status ? "error" : "unavailable", source_url: jobsUrl, http_status: jobs.status, checked_at_utc: nowIso, reason: jobs.error || `YouTube Reporting API HTTP ${jobs.status}` };
    return;
  }
  try {
    const jobList = JSON.parse(jobs.text).jobs || [];
    const job = jobList.find((j) => j.reportTypeId === "channel_reach_basic_a1");
    if (!job) {
      record.reporting = { status: "unavailable", source_url: jobsUrl, http_status: jobs.status, checked_at_utc: nowIso, reason: "no channel_reach_basic_a1 reporting job exists" };
      return;
    }
    const reportsUrl = `${YT_REPORTING}/jobs/${encodeURIComponent(job.id)}/reports`;
    const reports = await fetchWithRecord(fetchImpl, reportsUrl, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
    if (!reports.ok) {
      record.reporting = { status: "error", source_url: reportsUrl, http_status: reports.status, checked_at_utc: nowIso, reason: reports.error || `YouTube Reporting reports HTTP ${reports.status}` };
      return;
    }
    const latest = (JSON.parse(reports.text).reports || []).sort((a, b) => String(b.startTime || "").localeCompare(String(a.startTime || "")))[0];
    if (!latest?.downloadUrl) {
      record.reporting = { status: "unavailable", source_url: reportsUrl, http_status: reports.status, checked_at_utc: nowIso, reason: "report job has no generated report yet" };
      return;
    }
    const csv = await fetchWithRecord(fetchImpl, latest.downloadUrl, { headers: { authorization: `Bearer ${token}` } });
    if (!csv.ok) {
      record.reporting = { status: "error", source_url: latest.downloadUrl, http_status: csv.status, checked_at_utc: nowIso, reason: csv.error || `report download HTTP ${csv.status}` };
      return;
    }
    const lines = csv.text.split(/\r?\n/).filter(Boolean);
    const header = (lines[0] || "").split(",").map((h) => h.trim());
    const idIdx = header.findIndex((h) => ["video_id", "video"].includes(h));
    const impIdx = header.findIndex((h) => h === "video_thumbnail_impressions");
    const ctrIdx = header.findIndex((h) => h === "video_thumbnail_impressions_ctr");
    let found = null;
    for (const line of lines.slice(1)) {
      const cols = line.split(",");
      if (idIdx >= 0 && cols[idIdx] === item.id) {
        found = cols;
        break;
      }
    }
    if (found && ctrIdx >= 0) {
      const rawCtr = finiteNumber(found[ctrIdx]);
      const impressions = impIdx >= 0 ? finiteNumber(found[impIdx]) : null;
      if (rawCtr !== null) record.metrics.CTR = rawCtr > 1 ? rawCtr / 100 : rawCtr;
      if (impressions !== null) record.metrics.impressions = impressions;
      record.reporting = { status: "ok", source_url: latest.downloadUrl, http_status: csv.status, checked_at_utc: nowIso, report_type: "channel_reach_basic_a1", raw: { video_id: item.id, impressions, ctr: rawCtr } };
    } else {
      record.reporting = { status: "unavailable", source_url: latest.downloadUrl, http_status: csv.status, checked_at_utc: nowIso, reason: "video not present in latest channel_reach_basic_a1 report" };
    }
  } catch (error) {
    record.reporting = { status: "error", source_url: jobsUrl, http_status: jobs.status, checked_at_utc: nowIso, reason: String(error?.message || error).slice(0, 160) };
  }
}

async function collectYouTube(item, { fetchImpl, env, nowIso }) {
  const record = baseRecord(item, nowIso);
  if (!item.id) return unavailable(record, "no YouTube video id");
  record.duration = finiteNumber(item.duration) ?? null;
  const apiKey = env.YOUTUBE_API_KEY || "";
  const accessToken = env.YOUTUBE_ACCESS_TOKEN || env.YOUTUBE_ANALYTICS_TOKEN || "";
  if (apiKey || accessToken) {
    const url = `${YT_API}?part=statistics,contentDetails&id=${encodeURIComponent(item.id)}${apiKey ? `&key=${encodeURIComponent(apiKey)}` : ""}`;
    const res = await fetchWithRecord(fetchImpl, url, { headers: accessToken ? { authorization: `Bearer ${accessToken}`, accept: "application/json" } : { accept: "application/json" } });
    record.source_url = url;
    record.http_status = res.status;
    if (res.ok) {
      try {
        const data = JSON.parse(res.text);
        const v = data.items?.[0];
        if (!v) return unavailable(record, "YouTube Data API returned no item");
        const st = v.statistics || {};
        record.raw = { statistics: st, duration: v.contentDetails?.duration ?? null };
        record.metrics.views = finiteNumber(st.viewCount);
        record.metrics.likes = finiteNumber(st.likeCount);
        record.metrics.comments = finiteNumber(st.commentCount);
        record.status = "ok";
        record.reason = null;
      } catch (error) {
        record.status = "error";
        record.reason = `YouTube Data API JSON parse: ${String(error?.message || error).slice(0, 160)}`;
      }
    } else {
      record.status = res.status ? "error" : "unavailable";
      record.reason = res.error || `YouTube Data API HTTP ${res.status}`;
    }
  } else {
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`;
    const res = await fetchWithRecord(fetchImpl, url);
    record.source_url = url;
    record.http_status = res.status;
    if (res.ok) {
      const views = publicYouTubeViewCount(res.text);
      if (views !== null) {
        record.metrics.views = views;
        record.raw = { public_viewCount: views };
        record.status = "ok";
        record.reason = "public watch-page fallback (Data API key not set)";
      } else {
        record.status = "unavailable";
        record.reason = "public page had no readable view count; Data API key not set";
      }
    } else {
      record.status = res.status ? "error" : "unavailable";
      record.reason = res.error || `public watch page HTTP ${res.status}`;
    }
  }
  await youtubeAnalytics(record, item, { fetchImpl, env, nowIso });
  return record;
}

function findTikTokStats(text) {
  const match = /<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i.exec(text);
  if (!match) return null;
  try {
    const data = JSON.parse(match[1]);
    let found = null;
    walkObjects(data, (node) => {
      if (found) return;
      if (node && typeof node === "object" && ("playCount" in node || "stats" in node)) {
        const s = node.stats && typeof node.stats === "object" ? node.stats : node;
        if ("playCount" in s && finiteNumber(s.playCount) !== null) found = s;
      }
    });
    return found;
  } catch {
    return null;
  }
}

function normalizeHeaderName(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

/** RFC 4180 style CSV row parser (quoted commas, escaped quotes, CRLF). */
export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const input = String(text ?? "").replace(/^\ufeff/, "");
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ",") { row.push(field); field = ""; continue; }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }
  row.push(field);
  if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
  return rows;
}

function parsePercentOrNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const cleaned = String(value).trim().replace(/%$/, "");
  return finiteNumber(cleaned);
}

function parseWatchSeconds(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const raw = String(value).trim().toLowerCase();
  if (raw.includes(":")) {
    const parts = raw.split(":").map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n))) return null;
    return parts.reduce((sum, n) => sum * 60 + n, 0);
  }
  const m = /^([0-9]+(?:\.[0-9]+)?)\s*(s|sec|secs|seconds)?$/.exec(raw);
  return m ? Number(m[1]) : null;
}

function tiktokVideoIdFromUrl(url) {
  const m = /\/video\/([A-Za-z0-9_-]+)/.exec(String(url || ""));
  return m ? m[1] : "";
}

/**
 * Q12 TikTok Studio CSV importer. Reads analytics/imports/tiktok-studio-*.csv
 * with the exact header aliases and canonical columns from the AI Studio
 * answer. Missing columns stay null; no value is invented.
 */
export function readTikTokStudioImports(root) {
  const dir = join(root, "analytics/imports");
  const rows = [];
  if (!existsSync(dir)) return rows;
  for (const name of readdirSync(dir).filter((f) => /^tiktok-studio-.*\.csv$/i.test(f)).sort()) {
    let text;
    try { text = readFileSync(join(dir, name), "utf8"); } catch { continue; }
    const table = parseCsvRows(text);
    if (table.length < 2) continue;
    const headers = table[0].map(normalizeHeaderName);
    const lookup = (aliases) => {
      for (const alias of aliases) {
        const idx = headers.indexOf(normalizeHeaderName(alias));
        if (idx >= 0) return idx;
      }
      return -1;
    };
    const idx = Object.fromEntries(Object.entries(TIKTOK_STUDIO_HEADER_ALIASES).map(([key, aliases]) => [key, lookup(aliases)]));
    const hasPostHeaders = idx.title >= 0 || idx.url >= 0;
    const hasOverviewHeaders = headers.includes(normalizeHeaderName("Date")) && headers.includes(normalizeHeaderName("Video views"));
    const kind = hasPostHeaders ? "post_level" : hasOverviewHeaders ? "overview_daily" : "unknown";
    for (const cols of table.slice(1)) {
      const cell = (i) => (i >= 0 && i < cols.length ? String(cols[i]).trim() : "");
      const url = cell(idx.url);
      const row = {
        file: name,
        kind,
        title: idx.title >= 0 ? cell(idx.title) : null,
        url: idx.url >= 0 ? url : null,
        posted_at: idx.posted_at >= 0 ? cell(idx.posted_at) || null : null,
        views: idx.views >= 0 ? finiteNumber(cell(idx.views).replace(/,/g, "")) : null,
        likes: idx.likes >= 0 ? finiteNumber(cell(idx.likes).replace(/,/g, "")) : null,
        comments: idx.comments >= 0 ? finiteNumber(cell(idx.comments).replace(/,/g, "")) : null,
        shares: idx.shares >= 0 ? finiteNumber(cell(idx.shares).replace(/,/g, "")) : null,
        saves: idx.saves >= 0 ? finiteNumber(cell(idx.saves).replace(/,/g, "")) : null,
        avg_watch_time_s: idx.avg_watch_time_s >= 0 ? parseWatchSeconds(cell(idx.avg_watch_time_s)) : null,
        completion_pct: idx.completion_pct >= 0 ? parsePercentOrNumber(cell(idx.completion_pct)) : null,
        reached_audience: idx.reached_audience >= 0 ? finiteNumber(cell(idx.reached_audience).replace(/,/g, "")) : null,
        fyp_share_pct: idx.fyp_share_pct >= 0 ? parsePercentOrNumber(cell(idx.fyp_share_pct)) : null,
      };
      if (hasOverviewHeaders) {
        row.date = cell(headers.indexOf(normalizeHeaderName("Date")));
        row.profile_views = headers.includes(normalizeHeaderName("Profile views")) ? finiteNumber(cell(headers.indexOf(normalizeHeaderName("Profile views"))).replace(/,/g, "")) : null;
      }
      row.id = tiktokVideoIdFromUrl(url);
      rows.push(row);
    }
  }
  return rows;
}

function readTikTokImports(root) {
  const dir = join(root, "analytics/imports");
  const rows = [];
  if (!existsSync(dir)) return rows;
  for (const name of readdirSync(dir).filter((f) => /\.csv$/i.test(f) && !/^tiktok-studio-.*\.csv$/i.test(f))) {
    let text;
    try {
      text = readFileSync(join(dir, name), "utf8");
    } catch {
      continue;
    }
    const table = parseCsvRows(text);
    if (table.length < 2) continue;
    const header = table[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_"));
    const find = (...names) => header.findIndex((h) => names.includes(h));
    const idIdx = find("video_id", "videoid", "id", "video");
    const holdIdx = find("hold_3s", "3s_hold", "3s_hold_rate", "three_second_hold");
    const completionIdx = find("completion_rate", "completion", "average_watch_percentage");
    for (const cols of table.slice(1)) {
      rows.push({
        file: name,
        id: idIdx >= 0 ? (cols[idIdx] || "").trim() : "",
        hold_3s: holdIdx >= 0 ? finiteNumber(cols[holdIdx]) : null,
        completion_rate: completionIdx >= 0 ? finiteNumber(cols[completionIdx]) : null,
      });
    }
  }
  return rows;
}

async function collectTikTok(item, { root, fetchImpl, nowIso }) {
  const record = baseRecord(item, nowIso);
  record.source_url = item.url || null;
  if (!item.url) return unavailable(record, "no TikTok video URL recorded");
  const res = await fetchWithRecord(fetchImpl, item.url);
  record.source_url = item.url;
  record.http_status = res.status;
  if (res.ok) {
    const stats = findTikTokStats(res.text);
    if (!stats) {
      record.status = "error";
      record.reason = "TikTok page returned no __UNIVERSAL_DATA_FOR_REHYDRATION__ stats (login wall or changed markup)";
    } else {
      record.raw = { ...stats };
      record.metrics.views = finiteNumber(stats.playCount);
      record.metrics.likes = finiteNumber(stats.diggCount);
      record.metrics.comments = finiteNumber(stats.commentCount);
      record.metrics.shares = finiteNumber(stats.shareCount);
      record.metrics.saves = finiteNumber(stats.collectCount);
      record.metrics.share_rate = record.metrics.views > 0 ? Number(((record.metrics.shares || 0) / Math.max(record.metrics.views, 1)).toFixed(6)) : null;
      // The briefing's 7-day score needs a 7-day view count. Only report views_7d when the
      // observation is genuinely at least 7 days old; otherwise leave it null (no guess).
      const ageHours = item.published_at ? (Date.parse(nowIso) - Date.parse(item.published_at)) / 3_600_000 : null;
      record.age_hours = Number.isFinite(ageHours) ? Number(ageHours.toFixed(2)) : null;
      if (Number.isFinite(ageHours) && ageHours >= 168 && record.metrics.views !== null) record.metrics.views_7d = record.metrics.views;
      record.status = "ok";
      record.reason = null;
    }
  } else {
    record.status = res.status ? "error" : "unavailable";
    record.reason = res.error || `TikTok page HTTP ${res.status}`;
  }
  // Optional zero-cost TikTok CSV imports. Studio exports use Q12 header aliases; legacy exports still parse.
  const legacyImports = readTikTokImports(root).filter((row) => row.id && item.id && String(row.id) === String(item.id));
  if (legacyImports.length) {
    const latest = legacyImports[legacyImports.length - 1];
    if (latest.hold_3s !== null) record.metrics.hold_3s = latest.hold_3s > 1 ? latest.hold_3s / 100 : latest.hold_3s;
    if (latest.completion_rate !== null) record.metrics.completion_rate = latest.completion_rate > 1 ? latest.completion_rate / 100 : latest.completion_rate;
    record.csv_import = { file: `analytics/imports/${latest.file}`, hold_3s: latest.hold_3s, completion_rate: latest.completion_rate };
  }
  const studioImports = readTikTokStudioImports(root).filter((row) => row.kind === "post_level" && (
    (row.url && item.url && row.url === item.url)
    || (row.id && item.id && String(row.id) === String(item.id))
  ));
  if (studioImports.length) {
    const latest = studioImports[studioImports.length - 1];
    if (latest.views !== null) record.metrics.views = latest.views;
    if (latest.likes !== null) record.metrics.likes = latest.likes;
    if (latest.comments !== null) record.metrics.comments = latest.comments;
    if (latest.shares !== null) record.metrics.shares = latest.shares;
    if (latest.saves !== null) record.metrics.saves = latest.saves;
    record.metrics.avg_watch_time_s = latest.avg_watch_time_s;
    record.metrics.completion_pct = latest.completion_pct;
    record.metrics.completion_rate = latest.completion_pct === null ? null : (latest.completion_pct > 1 ? latest.completion_pct / 100 : latest.completion_pct);
    record.metrics.reached_audience = latest.reached_audience;
    record.metrics.fyp_share_pct = latest.fyp_share_pct;
    record.csv_import = {
      ...(record.csv_import || {}),
      file: `analytics/imports/${latest.file}`,
      kind: latest.kind,
      title: latest.title,
      posted_at: latest.posted_at,
      avg_watch_time_s: latest.avg_watch_time_s,
      completion_pct: latest.completion_pct,
      reached_audience: latest.reached_audience,
      fyp_share_pct: latest.fyp_share_pct,
    };
  }
  // views_48h < 350 jail flag only from real snapshot history (not guessed).
  record.metrics["200_view_jail_flag"] = finiteNumber(record.metrics.views_48h) === null ? null : record.metrics.views_48h < 350;
  return record;
}

async function collectRumble(item, { fetchImpl, nowIso }) {
  const record = baseRecord(item, nowIso);
  if (!item.url) return unavailable(record, "no Rumble video URL recorded");
  const res = await fetchWithRecord(fetchImpl, item.url);
  record.source_url = item.url;
  record.http_status = res.status;
  if (!res.ok) {
    record.status = res.status ? "error" : "unavailable";
    record.reason = res.error || `Rumble page HTTP ${res.status}`;
    return record;
  }
  const html = res.text;
  const views = firstCount(
    /"viewCount"\s*:\s*(\d+)/.exec(html)?.[1],
    /class="[^"]*video-item--views[^"]*"[^>]*>\s*([^<]+)/i.exec(html)?.[1],
    /data-views="(\d+)"/.exec(html)?.[1],
  );
  const likes = firstCount(/"likes"\s*:\s*(\d+)/.exec(html)?.[1], /"rumbles"\s*:\s*(\d+)/.exec(html)?.[1], /class="[^"]*rumbles-up[^"]*"[^>]*>\s*([^<]+)/i.exec(html)?.[1]);
  const dislikes = firstCount(/"dislikes"\s*:\s*(\d+)/.exec(html)?.[1], /class="[^"]*rumbles-down[^"]*"[^>]*>\s*([^<]+)/i.exec(html)?.[1]);
  const comments = firstCount(/"commentCount"\s*:\s*(\d+)/.exec(html)?.[1], /class="[^"]*comments-count[^"]*"[^>]*>\s*([^<]+)/i.exec(html)?.[1]);
  if (views === null && likes === null && dislikes === null && comments === null) {
    record.status = "unavailable";
    record.reason = "Rumble page had no readable public counters (challenge or changed markup)";
    return record;
  }
  record.raw = { views, likes, dislikes, comments };
  record.metrics.views = views;
  record.metrics.likes = likes;
  record.metrics.comments = comments;
  record.metrics.rumbles_up = likes;
  record.metrics.rumbles_down = dislikes;
  record.metrics.views_7d = views;
  record.status = "ok";
  record.reason = null;
  return record;
}

async function collectOdysee(item, { fetchImpl, nowIso }) {
  const record = baseRecord(item, nowIso);
  const claimId = item.id || (/[:/]([a-f0-9]{40})(?:[/?]|$)/i.exec(item.url || "")?.[1] || null);
  if (!claimId) return unavailable(record, "no Odysee claim_id recorded");
  const url = `${ODYSEE_VIEWS}?claim_id=${encodeURIComponent(claimId)}`;
  record.source_url = url;
  const res = await fetchWithRecord(fetchImpl, url, { headers: { accept: "application/json" } });
  record.http_status = res.status;
  if (!res.ok) {
    record.status = res.status ? "error" : "unavailable";
    record.reason = res.error || `Odysee view_count HTTP ${res.status}`;
    return record;
  }
  try {
    const data = JSON.parse(res.text);
    let views = null;
    walkObjects(data, (node) => {
      if (views === null && node && typeof node === "object" && "views" in node) {
        const n = finiteNumber(node.views);
        if (n !== null) views = n;
      }
    });
    if (views === null) {
      record.status = "error";
      record.reason = "Odysee view_count returned no views number";
      return record;
    }
    record.raw = data;
    record.metrics.views = views;
    record.metrics.views_7d = views;
    const fire = firstNumber(data?.reactions_fire, data?.data?.[0]?.reactions_fire, data?.data?.[0]?.fire);
    const comments = firstNumber(data?.comments, data?.data?.[0]?.comments);
    const supports = firstNumber(data?.lbc_supports_received, data?.data?.[0]?.lbc_supports_received, data?.data?.[0]?.supports);
    if (fire !== null) record.metrics.reactions_fire = fire;
    if (comments !== null) record.metrics.comments = comments;
    if (supports !== null) record.metrics.lbc_supports_received = supports;
    record.status = "ok";
    record.reason = null;
  } catch (error) {
    record.status = "error";
    record.reason = `Odysee JSON parse: ${String(error?.message || error).slice(0, 160)}`;
  }
  return record;
}

async function collectDailymotion(item, { fetchImpl, nowIso }) {
  const record = baseRecord(item, nowIso);
  if (!item.id) return unavailable(record, "no Dailymotion video id recorded");
  const url = `${DAILYMOTION_VIDEO}/${encodeURIComponent(item.id)}?fields=views_total,views_last_hour,views_last_day`;
  record.source_url = url;
  const res = await fetchWithRecord(fetchImpl, url, { headers: { accept: "application/json" } });
  record.http_status = res.status;
  if (!res.ok) {
    record.status = res.status ? "error" : "unavailable";
    record.reason = res.error || `Dailymotion API HTTP ${res.status}`;
    return record;
  }
  try {
    const data = JSON.parse(res.text);
    const total = finiteNumber(data.views_total);
    const lastHour = finiteNumber(data.views_last_hour);
    const lastDay = finiteNumber(data.views_last_day);
    record.raw = { views_total: total, views_last_hour: lastHour, views_last_day: lastDay };
    record.metrics.views = total;
    record.metrics.views_last_hour = lastHour;
    record.metrics.views_last_day = lastDay;
    record.metrics.views_24h = lastDay;
    record.status = "ok";
    record.reason = null;
  } catch (error) {
    record.status = "error";
    record.reason = `Dailymotion JSON parse: ${String(error?.message || error).slice(0, 160)}`;
  }
  return record;
}

const COLLECTORS = {
  youtube: collectYouTube,
  tiktok: collectTikTok,
  rumble: collectRumble,
  odysee: collectOdysee,
  dailymotion: collectDailymotion,
};

/** Collect all real metrics available now; never invents missing values. */
export async function collectMetrics({ root = DEFAULT_ROOT, now = Date.now(), fetchImpl = globalThis.fetch, env = process.env } = {}) {
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const nowIso = new Date(nowMs).toISOString();
  const items = publishedItems(root);
  const records = [];
  for (const item of items) {
    const collector = COLLECTORS[item.platform];
    if (!collector) {
      records.push(unavailable(baseRecord(item, nowIso), `no free collector for platform ${item.platform}`));
      continue;
    }
    try {
      const rec = await collector(item, { root, fetchImpl, env, nowIso });
      rec.published_at = item.published_at || rec.published_at || null;
      rec.title = item.title || null;
      records.push(rec);
    } catch (error) {
      const rec = baseRecord(item, nowIso);
      rec.status = "error";
      rec.reason = String(error?.message || error).slice(0, 300);
      records.push(rec);
    }
  }
  return { generated_at_utc: nowIso, root, items: items.length, records };
}

/** Merge collected metrics with episode history into weekly samples (only real data). */
export function buildWeeklySamples({ snapshot, episodeHistory = null } = {}) {
  const history = Array.isArray(episodeHistory?.episodes) ? episodeHistory.episodes : [];
  const byKey = new Map();
  for (const ep of history) byKey.set(`${ep.episode || ""}|${ep.platform || ""}|${ep.kind || ""}`, ep);
  const grouped = new Map();
  for (const rec of snapshot?.records || []) {
    const ep = byKey.get(`${rec.episode || ""}|${rec.platform || ""}|${rec.kind || ""}`) || {};
    const publishedAt = rec.published_at || ep.published_at;
    const rows = grouped.get(rec.episode || `${rec.platform}|${rec.id}`) || [];
    const metrics = { ...(ep.metrics || {}), ...Object.fromEntries(Object.entries(rec.metrics || {}).filter(([, v]) => v !== null && v !== undefined)) };
    const E = rec.status === "ok" ? episodeSuccessScore({ platform: rec.platform, kind: rec.kind, metrics }) : null;
    rows.push({
      platform: rec.platform,
      kind: rec.kind,
      published_at: publishedAt,
      metrics,
      E,
      source_scores: ep.source_scores || rec.source_scores || null,
      attributes: { ...(ep.attributes || {}), ...(rec.attributes || {}) },
    });
    grouped.set(rec.episode || `${rec.platform}|${rec.id}`, rows);
  }
  const samples = [];
  for (const [episode, rows] of grouped) {
    const withE = rows.filter((r) => finiteNumber(r.E) !== null);
    if (!withE.length) continue;
    const weeklyMean = withE.reduce((sum, r) => sum + Number(r.E), 0) / withE.length;
    const sourceScores = rows.map((r) => r.source_scores).find((s) => s && Object.values(s).some((v) => finiteNumber(v) !== null)) || null;
    const publishedAt = rows.map((r) => r.published_at).find(Boolean) || null;
    const ytLong = rows.find((r) => r.platform === "youtube" && r.kind === "long");
    const attributes = rows.map((r) => r.attributes).find((a) => a && Object.keys(a).length) || {};
    samples.push({
      episode,
      published_at: publishedAt,
      source_scores: sourceScores,
      weekly_mean_E: Number(weeklyMean.toFixed(6)),
      E: ytLong?.E ?? Number(weeklyMean.toFixed(6)),
      platform: ytLong ? "youtube" : rows[0].platform,
      kind: ytLong ? "long" : rows[0].kind,
      metrics: ytLong?.metrics || rows[0].metrics,
      attributes,
    });
  }
  return samples;
}

/** Main sync runner; exported for tests with mocked fetch and temp root. */
export async function runSync({ root = DEFAULT_ROOT, now = Date.now(), weekly = false, dryRun = false, fetchImpl = globalThis.fetch, env = process.env } = {}) {
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const nowIso = new Date(nowMs).toISOString();
  const day = nowIso.slice(0, 10);
  const snapshot = await collectMetrics({ root, now: nowMs, fetchImpl, env });
  let weights = readJson(join(root, "state/algo-weights.json"), null) || initialAlgoWeights();
  let health = readJson(join(root, "state/channel-health.json"), null) || initialChannelHealth();
  const episodeHistory = readJson(join(root, "state/episode-history.json"), null) || { version: 1, schema: "episode-history-v1", episodes: [] };

  const eligibleRecords = snapshot.records.filter((r) => r.status === "ok" && r.published_at);
  const observations = eligibleRecords.map((r) => ({
    platform: r.platform,
    kind: r.kind,
    episode: r.episode,
    published_at: r.published_at,
    remediated: env.VIRALITY_REMEDIATED === "1" ? true : undefined,
    metrics: r.metrics,
  }));
  const nextHealth = observations.length ? advanceChannelHealth({ state: health, observations, now: nowMs }) : health;

  const weekKey = isoWeekKey(nowMs);
  const lastWeeklyWeek = weights.last_weekly_week || weights.week || null;
  const weeklySlot = isWeeklyRunTime(nowMs, { force: weekly });
  const shouldWeekly = weekly ? true : (weeklySlot && lastWeeklyWeek !== weekKey);

  let weeklyResult = { changed: false, reason: weekly ? "not_run_insufficient_data" : "not_weekly_slot" };
  if (shouldWeekly) {
    const samples = buildWeeklySamples({ snapshot, episodeHistory });
    weeklyResult = weeklyWeightUpdate({ weights, samples, now: nowMs });
    if (weeklyResult.changed) {
      weights = { ...weeklyResult.weights, week: weekKey, last_weekly_week: weekKey, updated_at: nowIso };
    } else {
      weights = { ...weights, weekly_status: weeklyResult.reason, last_weekly_attempt_week: weekKey };
    }
  }

  snapshot.summary = {
    items: snapshot.records.length,
    ok: snapshot.records.filter((r) => r.status === "ok").length,
    unavailable: snapshot.records.filter((r) => r.status === "unavailable").length,
    errors: snapshot.records.filter((r) => r.status === "error").length,
    by_platform: snapshot.records.reduce((acc, r) => {
      const k = `${r.platform}:${r.status}`;
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {}),
  };
  snapshot.weekly = {
    requested: weekly,
    slot_utc_sunday_0200: isWeeklyRunTime(nowMs),
    week: weekKey,
    ran: shouldWeekly,
    reason: weeklyResult.reason,
    eligible_samples: weeklyResult.eligible ?? null,
    source_weights: weeklyResult.weights?.source_weights || weights.source_weights,
    youtube_long_shift: weeklyResult.youtube_long_shift || null,
  };

  const payload = {
    snapshot,
    weekly: weeklyResult,
    weights,
    health: nextHealth,
    week: weekKey,
    dry_run: dryRun,
  };

  if (!dryRun) {
    writeJsonAtomic(join(root, "analytics", `metrics-${day}.json`), snapshot);
    writeJsonAtomic(join(root, "analytics", "metrics-latest.json"), snapshot);
    if (shouldWeekly) {
      writeJsonAtomic(join(root, "state/algo-weights.json"), weights);
    }
    if (observations.length || shouldWeekly) {
      writeJsonAtomic(join(root, "state/channel-health.json"), nextHealth);
    }
  }
  return payload;
}

export function parseArgs(argv = process.argv.slice(2)) {
  const args = { now: Date.now(), weekly: false, dryRun: false, root: DEFAULT_ROOT };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--weekly") args.weekly = true;
    else if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--now" && argv[i + 1]) args.now = Date.parse(argv[++i]);
    else if (argv[i] === "--root" && argv[i + 1]) args.root = resolve(argv[++i]);
  }
  return args;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = parseArgs();
  const result = await runSync(args);
  console.log(JSON.stringify({
    generated_at_utc: result.snapshot.generated_at_utc,
    dry_run: result.dry_run,
    summary: result.snapshot.summary,
    weekly: result.snapshot.weekly,
    source_weights: result.weights.source_weights,
    health_platforms: Object.fromEntries(Object.entries(result.health.platforms || {}).map(([k, v]) => [k, { upload_enabled: v.upload_enabled, pipeline_mode: v.pipeline_mode, paused_until_utc: v.paused_until_utc || null }])),
  }, null, 2));
}
