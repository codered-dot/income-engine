/**
 * Self-measure: pull real view numbers for every published item.
 *
 *   node loop/perf.mjs --due
 *   node loop/perf.mjs --all
 *
 * YouTube: Data API v3 videos.list statistics (views, likes, comments), using
 *          the same YOUTUBE_CLIENT_ID/SECRET/REFRESH_TOKEN as the uploader.
 * Odysee:  api.odysee.com/file/view_count (views) with ODYSEE_AUTH_TOKEN; if
 *          the token is absent the row is `unknown`, never a made-up number.
 * Dailymotion: public API /video/<id>?fields=views_total,likes_total,comments_total.
 * TikTok and Rumble: stay `unknown`; this loop has no public count API for them.
 *
 * Each item records platform, kind, episode, topic, title, hashtags, thumbnail
 * variant, published_at, id, url, and a history of checks. A new item is
 * checked shortly after publish, and once more at +6 h. Errors retry after
 * 30 minutes. loop/perf.json is the durable store.
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const PERF = join(ROOT, "loop/perf.json");
const EPISODES = join(ROOT, "stream/episodes");
const UA = "CodeRed-perf-loop/1.0 (+https://blog.codered-engine.workers.dev/)";

export const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
export const ERROR_RETRY_MS = 30 * 60 * 1000;
export const MEASURED_PLATFORMS = ["youtube", "odysee", "dailymotion"];
export const UNKNOWN_PLATFORMS = ["tiktok", "rumble"];

const readJson = async (path, fallback) => {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
};

export function kindOf(record) {
  const explicit = String(record?.kind || "").toLowerCase();
  if (explicit === "short" || explicit === "long") return explicit;
  const m = String(record?.item || "").match(/(?:^|[-_])(short|long)(?:[-_]|$)/i);
  return m ? m[1].toLowerCase() : null;
}

export function episodeOf(record) {
  if (record?.episode) return String(record.episode);
  const item = String(record?.item || "");
  return item.replace(/-(short|long)(?:[-_]\d+)?$/i, "") || item;
}

export function perfItemKey(record) {
  const platform = String(record?.platform || "").toLowerCase();
  const kind = kindOf(record) || "unknown";
  const episode = episodeOf(record) || "unknown";
  const id = String(record?.id || record?.url || "unknown");
  return `${platform}|${kind}|${episode}|${id}`;
}

/** Build the recorded row for one published item, keeping earlier checks. */
export function buildPerfItem(record, seo = null, existing = null) {
  const platform = String(record?.platform || "").toLowerCase();
  const kind = kindOf(record);
  const episode = episodeOf(record);
  const doc = seo || {};
  const pmeta = doc.platforms?.[platform]?.[kind] || {};
  const thumb = doc.thumbnails?.[kind] || null;
  const rawTags = pmeta.hashtags || pmeta.tags || doc.hashtags || doc.tags || [];
  const hashtags = Array.isArray(rawTags) ? rawTags.map(String) : [];
  return {
    ...(existing || {}),
    platform,
    kind,
    episode,
    topic: doc.game || doc.query || existing?.topic || null,
    title: pmeta.title || record?.title || doc.title || existing?.title || null,
    hashtags,
    thumbnailVariant: pmeta.thumbnail || thumb?.platforms?.[platform] || thumb?.path || existing?.thumbnailVariant || null,
    thumbnailFrameAt: thumb?.frame_at ?? existing?.thumbnailFrameAt ?? null,
    coverTimestampMs: thumb?.cover_timestamp_ms ?? existing?.coverTimestampMs ?? null,
    publishedAt: existing?.publishedAt || record?.at || null,
    id: record?.id || existing?.id || null,
    url: record?.url || existing?.url || null,
    checks: Array.isArray(existing?.checks) ? existing.checks : [],
    metrics: existing?.metrics || null,
    next_check_at: existing?.next_check_at || null,
  };
}

export function unknownMetrics(platform, reason = "platform does not expose public view counts to this loop") {
  return {
    status: "unknown",
    views: null,
    likes: null,
    comments: null,
    source: null,
    reason: `${platform}: ${reason}`,
  };
}

function errorMetrics(platform, message) {
  return {
    status: "error",
    views: null,
    likes: null,
    comments: null,
    source: null,
    error: `${platform}: ${String(message || "measurement failed").slice(0, 300)}`,
  };
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Decide whether an item needs a check now, and which check label it is. */
export function nextCheckPlan(item, record, now = Date.now()) {
  const published = Date.parse(item?.publishedAt || record?.at || "");
  const publishedMs = Number.isFinite(published) ? published : now;
  const checks = Array.isArray(item?.checks) ? item.checks : [];
  const last = checks[checks.length - 1] || null;
  if (last?.metrics?.status === "error" && now - Date.parse(last.at || "") >= ERROR_RETRY_MS) {
    return { due: true, label: "retry-after-error" };
  }
  if (!checks.length) {
    const label = now >= publishedMs + SIX_HOURS_MS ? "publish+6h" : "publish+short";
    return { due: true, label };
  }
  if (checks.length === 1 && now >= publishedMs + SIX_HOURS_MS) {
    return { due: true, label: "publish+6h" };
  }
  if (checks.length >= 2) return { due: false, reason: "complete" };
  return { due: false, reason: `next check at ${new Date(publishedMs + SIX_HOURS_MS).toISOString()}` };
}

async function youtubeAccessToken(env, fetchImpl, cache) {
  if (cache.youtubeToken) return cache.youtubeToken;
  const missing = ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"].filter((name) => !String(env[name] || "").trim());
  if (missing.length) throw Object.assign(new Error(`missing ${missing.join(", ")}`), { unknown: true });
  const form = new URLSearchParams({
    client_id: env.YOUTUBE_CLIENT_ID,
    client_secret: env.YOUTUBE_CLIENT_SECRET,
    refresh_token: env.YOUTUBE_REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`oauth token HTTP ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  cache.youtubeToken = json.access_token;
  return cache.youtubeToken;
}

async function fetchMetrics(platform, record, env, fetchImpl, cache) {
  if (UNKNOWN_PLATFORMS.includes(platform)) return unknownMetrics(platform);
  const id = String(record?.id || "").trim();
  if (!id) return errorMetrics(platform, "no video id on the ledger record");
  if (platform === "youtube") {
    try {
      const token = await youtubeAccessToken(env, fetchImpl, cache);
      const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(id)}`, {
        headers: { authorization: `Bearer ${token}`, "user-agent": UA },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`videos.list HTTP ${res.status}: ${JSON.stringify(json).slice(0, 240)}`);
      const stats = json?.items?.[0]?.statistics;
      if (!stats) throw new Error(`videos.list returned no statistics for ${id}`);
      return {
        status: "ok",
        views: numberOrNull(stats.viewCount),
        likes: numberOrNull(stats.likeCount),
        comments: numberOrNull(stats.commentCount),
        source: "YouTube Data API v3 videos.list statistics",
      };
    } catch (err) {
      if (err?.unknown) return unknownMetrics(platform, err.message);
      return errorMetrics(platform, err?.message || err);
    }
  }
  if (platform === "dailymotion") {
    try {
      const res = await fetchImpl(
        `https://api.dailymotion.com/video/${encodeURIComponent(id)}?fields=id,title,views_total,likes_total,comments_total`,
        { headers: { "user-agent": UA } },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.id) throw new Error(`Dailymotion API HTTP ${res.status}: ${JSON.stringify(json).slice(0, 240)}`);
      return {
        status: "ok",
        views: numberOrNull(json.views_total),
        likes: numberOrNull(json.likes_total),
        comments: numberOrNull(json.comments_total),
        source: "Dailymotion API /video fields=views_total,likes_total,comments_total",
      };
    } catch (err) {
      return errorMetrics(platform, err?.message || err);
    }
  }
  if (platform === "odysee") {
    const token = String(env.ODYSEE_AUTH_TOKEN || "").trim();
    if (!token) return unknownMetrics(platform, "ODYSEE_AUTH_TOKEN is not set; api.odysee.com/file/view_count requires authentication");
    try {
      const res = await fetchImpl(`https://api.odysee.com/file/view_count?claim_id=${encodeURIComponent(id)}`, {
        headers: {
          "user-agent": UA,
          ...(token.startsWith("eyJ") ? { authorization: `Bearer ${token}` } : {}),
          "x-lbry-auth-token": token,
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(`Odysee view_count HTTP ${res.status}: ${JSON.stringify(json).slice(0, 240)}`);
      const first = Array.isArray(json.data) ? json.data[0] : json.data;
      const views = numberOrNull(first);
      if (views === null) throw new Error(`Odysee view_count returned no number: ${JSON.stringify(json).slice(0, 200)}`);
      return {
        status: "ok",
        views,
        likes: null,
        comments: null,
        source: "api.odysee.com/file/view_count",
      };
    } catch (err) {
      return errorMetrics(platform, err?.message || err);
    }
  }
  return unknownMetrics(platform);
}

async function seoFor(root, episode) {
  if (!episode) return null;
  return readJson(join(root, "stream/episodes", episode, "seo.json"), null);
}

/**
 * Run the measurement pass. Returns a small summary for logs and tests.
 * `fetchImpl` can be replaced in tests; no network is invented.
 */
export async function runPerf({
  root = ROOT,
  all = false,
  now = Date.now(),
  env = process.env,
  fetchImpl = fetch,
  log = console.log,
} = {}) {
  const ledger = await readJson(join(root, "loop/ledger.json"), { records: [] });
  const records = Array.isArray(ledger) ? ledger : (ledger.records || []);
  const perfPath = join(root, "loop/perf.json");
  const perf = await readJson(perfPath, { version: 1, updated_at: null, items: {} });
  perf.version = 1;
  perf.items = perf.items && typeof perf.items === "object" ? perf.items : {};

  const cache = {};
  const seoCache = new Map();
  const seen = new Set();
  let checked = 0;
  let dueCount = 0;

  for (const record of records) {
    if (!record || record.ok !== true || record.dryRun === true) continue;
    const platform = String(record.platform || "").toLowerCase();
    if (![...MEASURED_PLATFORMS, ...UNKNOWN_PLATFORMS].includes(platform)) continue;
    const key = perfItemKey(record);
    if (seen.has(key)) continue;
    seen.add(key);
    const existing = perf.items[key] || null;
    const episode = episodeOf(record);
    if (!seoCache.has(episode)) seoCache.set(episode, await seoFor(root, episode));
    const item = buildPerfItem(record, seoCache.get(episode), existing);
    const plan = all ? { due: true, label: existing?.checks?.length ? "manual" : "publish+short" } : nextCheckPlan(item, record, now);
    if (!plan.due) {
      perf.items[key] = item;
      continue;
    }
    dueCount += 1;
    const metrics = await fetchMetrics(platform, record, env, fetchImpl, cache);
    const at = new Date(now).toISOString();
    item.checks = [...(item.checks || []), { at, label: plan.label, metrics }];
    item.metrics = metrics;
    const publishedMs = Date.parse(item.publishedAt || "") || now;
    if (metrics.status === "error") {
      item.next_check_at = new Date(now + ERROR_RETRY_MS).toISOString();
    } else if (item.checks.length === 1 && publishedMs + SIX_HOURS_MS > now) {
      item.next_check_at = new Date(publishedMs + SIX_HOURS_MS).toISOString();
    } else {
      item.next_check_at = null;
    }
    perf.items[key] = item;
    checked += 1;
    log(`PERF ${platform} ${item.kind || "?"} ${item.episode} ${record.id || ""}: ${metrics.status} views=${metrics.views ?? "unknown"} likes=${metrics.likes ?? "unknown"} comments=${metrics.comments ?? "unknown"}${metrics.reason ? ` (${metrics.reason})` : ""}${metrics.error ? ` (${metrics.error})` : ""}`);
  }

  if (checked || !existsSync(perfPath)) {
    perf.updated_at = new Date(now).toISOString();
    perf.items = Object.fromEntries(Object.entries(perf.items).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(perfPath, `${JSON.stringify(perf, null, 2)}\n`);
  }
  log(`PERF_DONE checked=${checked} recorded=${Object.keys(perf.items).length} due=${dueCount}`);
  return { file: perfPath, checked, due: dueCount, recorded: Object.keys(perf.items).length };
}

function parseArgs(argv) {
  const out = { all: false };
  for (const arg of argv) {
    if (arg === "--all") out.all = true;
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  runPerf({ all: args.all })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`PERF_FAILED ${err?.stack || err}`);
      process.exit(2);
    });
}
