/**
 * Self-measure: pull real view numbers for every published item.
 *
 *   node loop/perf.mjs --due
 *   node loop/perf.mjs --all
 *
 * YouTube: Data API v3 videos.list statistics (views, likes, comments), using
 *          the same YOUTUBE_CLIENT_ID/SECRET/REFRESH_TOKEN as the uploader.
 *          The refresh token must carry youtube.readonly (or youtube.force-ssl).
 *          If OAuth cannot read (for example the token only has youtube.upload),
 *          the public watch page is read as an honest fallback and the exact
 *          OAuth error is saved next to the real public numbers. No number is
 *          ever invented; if neither path returns an integer the row is unknown.
 * Odysee:  api.odysee.com/file/view_count (views) with ODYSEE_AUTH_TOKEN and the
 *          resolved 40-character claim id. If the token fails, the public video
 *          page is read through Playwright as a fallback and the exact reason is
 *          saved. Both paths return real integers or `unknown`.
 * Dailymotion: public API /video/<id>?fields=views_total,likes_total,comments_total.
 * TikTok:  public video page embedded `stats`/`statsV2` JSON (plain fetch, then
 *          Playwright with TIKTOK_COOKIES if the page did not embed stats).
 * Rumble:  public watch page through Playwright with RUMBLE_COOKIES (plain fetch
 *          first); a Cloudflare challenge or missing integer stays `unknown`
 *          with the exact reason.
 *
 * Each item records platform, kind, episode, topic, title, hashtags, thumbnail
 * variant, published_at, id, url, and a history of checks. A new item is
 * checked shortly after publish, and once more at +6 h. Errors retry after
 * 30 minutes. loop/perf.json is the durable store. After a check the playbooks
 * in loop/playbooks/<platform>.json are updated from the real measurements.
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const PERF = join(ROOT, "loop/perf.json");
const EPISODES = join(ROOT, "stream/episodes");
const UA = "CodeRed-perf-loop/1.0 (+https://blog.codered-engine.workers.dev/)";
const BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
export const ERROR_RETRY_MS = 30 * 60 * 1000;
export const MEASURED_PLATFORMS = ["youtube", "odysee", "dailymotion", "tiktok", "rumble"];
export const UNKNOWN_PLATFORMS = [];
export const COOKIE_SECRET = {
  rumble: "RUMBLE_COOKIES",
  tiktok: "TIKTOK_COOKIES",
  odysee: "ODYSEE_COOKIES",
};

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
export function buildPerfItem(record, seo = null, existing = null, published = null) {
  const platform = String(record?.platform || "").toLowerCase();
  const kind = kindOf(record);
  const episode = episodeOf(record);
  const doc = seo || {};
  const pmeta = doc.platforms?.[platform]?.[kind] || {};
  const thumb = doc.thumbnails?.[kind] || null;
  const pub = published || {};
  const rawTags = (Array.isArray(existing?.hashtags) && existing.hashtags.length ? existing.hashtags : null)
    ?? (Array.isArray(pub.hashtags) && pub.hashtags.length ? pub.hashtags : null)
    ?? pmeta.hashtags ?? pmeta.tags ?? doc.hashtags ?? doc.tags ?? [];
  const hashtags = Array.isArray(rawTags) ? rawTags.map(String) : [];
  return {
    ...(existing || {}),
    platform,
    kind,
    episode,
    topic: doc.game || doc.query || existing?.topic || null,
    title: existing?.title || pub.title || pmeta.title || record?.title || doc.title || null,
    hashtags,
    thumbnailVariant: existing?.thumbnailVariant ?? pub.thumbnail_variant ?? pmeta.thumbnail_variant ?? pmeta.thumbnail ?? (thumb?.platforms?.[platform] || thumb?.path || null),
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
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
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
  cache.youtubeScope = json.scope || null;
  return cache.youtubeToken;
}

/** Real views/likes parsed from a public YouTube watch page (fallback only). */
export function parseYouTubePublicStatsHtml(html) {
  const text = String(html || "");
  const read = (name) => {
    const match = text.match(new RegExp(`"${name}":"(\\d+)"`));
    return match ? numberOrNull(match[1]) : null;
  };
  const views = read("viewCount");
  const likes = read("likeCount");
  if (views === null && likes === null) return null;
  return { views, likes, comments: null };
}

/** Balanced JSON object after `"stats":` or `"statsV2":` on a TikTok page. */
export function parseTikTokStatsHtml(html) {
  const text = String(html || "");
  const pick = (raw) => {
    const out = {};
    for (const [from, to] of [
      ["playCount", "views"], ["viewCount", "views"], ["diggCount", "likes"],
      ["likeCount", "likes"], ["commentCount", "comments"], ["shareCount", "shares"],
    ]) {
      if (raw[from] === undefined || raw[from] === null || raw[from] === "") continue;
      const n = numberOrNull(raw[from]);
      if (n !== null) out[to] = n;
    }
    return out;
  };
  for (const key of ["stats", "statsV2"]) {
    const marker = `"${key}":`;
    const at = text.indexOf(marker);
    if (at < 0) continue;
    const start = text.indexOf("{", at + marker.length);
    if (start < 0) continue;
    let depth = 0;
    let quote = "";
    let escaped = false;
    let end = -1;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === quote) quote = "";
        continue;
      }
      if (ch === '"') { quote = ch; continue; }
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    if (end < 0) continue;
    try {
      const parsed = JSON.parse(text.slice(start, end));
      const counts = pick(parsed);
      if (counts.views !== undefined) return counts;
    } catch {
      /* try the next object or the visible page */
    }
  }
  return null;
}

/** Exact integer counts from Rumble HTML/visible text, or null. */
export function parseRumbleHtml(html, visibleText = "") {
  const raw = String(html || "");
  const text = String(visibleText || "");
  const challenge = /just a moment|performing security verification|cf-chl|checking your browser/i.test(`${raw.slice(0, 4000)} ${text.slice(0, 1000)}`);
  const out = { views: null, likes: null, comments: null, challenge };
  const exact = (value) => {
    if (/^\d+$/.test(String(value))) return Number(value);
    if (/^\d{1,3}(,\d{3})+$/.test(String(value))) return Number(String(value).replace(/,/g, ""));
    return null;
  };
  const json = (names) => {
    for (const name of names) {
      const match = raw.match(new RegExp(`"${name}"\\s*:\\s*"?([0-9][0-9,]*)"?`, "i"));
      if (match) {
        const n = exact(match[1]);
        if (n !== null) return n;
      }
    }
    return null;
  };
  const textCount = (labels) => {
    for (const label of labels) {
      const match = text.match(new RegExp(`(\\d{1,3}(?:,\\d{3})+|\\d+)\\s+${label}\\b`, "i"));
      if (match) {
        const n = exact(match[1]);
        if (n !== null) return n;
      }
    }
    return null;
  };
  if (/\bno views?\b/i.test(text)) out.views = 0;
  out.views = out.views ?? textCount(["views?"]) ?? json(["views", "viewCount", "view_count", "views_count", "num_views", "playCount", "plays", "video_views"]);
  out.likes = textCount(["rumbles?", "likes?"]) ?? json(["rumbles", "rumbleCount", "likeCount", "likes"]);
  out.comments = textCount(["comments?"]) ?? json(["comments", "commentCount", "comments_count"]);
  return out;
}

function parseCookiesEnv(env, platform) {
  const name = COOKIE_SECRET[platform];
  const raw = name ? env?.[name] : "";
  if (!raw || !String(raw).trim()) return { name, cookies: [], missing: Boolean(name) };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { name, cookies: [], badJson: true };
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cookies) ? parsed.cookies : [];
  const sameSiteMap = { no_restriction: "None", unspecified: "Lax", lax: "Lax", strict: "Strict", none: "None", "": "Lax" };
  const cookies = [];
  for (const item of list) {
    if (!item || !item.name || item.domain === undefined) continue;
    const sameSite = sameSiteMap[String(item.sameSite ?? "").toLowerCase()] ?? "Lax";
    let expires = Number(item.expires ?? item.expirationDate ?? -1);
    if (!Number.isFinite(expires) || expires <= 0) expires = -1;
    cookies.push({
      name: String(item.name), value: String(item.value ?? ""), domain: String(item.domain),
      path: String(item.path || "/"), secure: Boolean(item.secure) || sameSite === "None",
      httpOnly: Boolean(item.httpOnly), sameSite, expires,
    });
  }
  return { name, cookies };
}

async function readPageWithBrowser({ url, env, platform, waitMs = 2500, timeout = 60_000 }) {
  const { chromium } = await import("playwright");
  const { cookies } = parseCookiesEnv(env, platform);
  const browser = await chromium.launch({
    headless: process.env.BROADCAST_HEADLESS !== "0",
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-blink-features=AutomationControlled", "--lang=en-US"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }, locale: "en-US", timezoneId: "UTC", userAgent: BROWSER_UA,
    });
    if (cookies.length) await context.addCookies(cookies);
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout });
    await page.waitForTimeout(waitMs);
    const html = await page.content().catch(() => "");
    const text = await page.locator("body").innerText().catch(() => "");
    return { html, text, url: page.url(), status: response?.status() ?? null };
  } finally {
    await browser.close();
  }
}

async function resolveOdyseeClaimId(id, fetchImpl) {
  const raw = String(id || "").trim().split("?")[0];
  const tail = raw.split(":").pop();
  if (/^[0-9a-f]{40}$/i.test(tail)) return tail.toLowerCase();
  const res = await fetchImpl("https://api.na-backend.odysee.com/api/v1/proxy", {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA },
    body: JSON.stringify({ method: "resolve", params: { urls: [`lbry://${raw}`] } }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Odysee resolve HTTP ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  const key = `lbry://${raw}`;
  const entry = json?.result?.[key] || Object.values(json?.result || {})[0];
  const claimId = entry?.claim_id || entry?.claim?.claim_id || entry?.claim?.claimId;
  if (!/^[0-9a-f]{40}$/i.test(String(claimId || ""))) throw new Error(`Odysee resolve returned no 40-char claim id for ${raw}`);
  return String(claimId).toLowerCase();
}

async function fetchYouTubeMetrics(id, env, fetchImpl, cache) {
  let oauthError = null;
  try {
    const token = await youtubeAccessToken(env, fetchImpl, cache);
    const res = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(id)}`, {
      headers: { authorization: `Bearer ${token}`, "user-agent": UA },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const body = JSON.stringify(json).slice(0, 260);
      if (res.status === 403 && /insufficient|scope|permission/i.test(body)) {
        oauthError = `videos.list HTTP 403: ${body}`;
      } else {
        throw new Error(`videos.list HTTP ${res.status}: ${body}`);
      }
    } else {
      const stats = json?.items?.[0]?.statistics;
      if (!stats) throw new Error(`videos.list returned no statistics for ${id}`);
      return {
        status: "ok",
        views: numberOrNull(stats.viewCount),
        likes: numberOrNull(stats.likeCount),
        comments: numberOrNull(stats.commentCount),
        shares: null,
        source: "YouTube Data API v3 videos.list statistics (OAuth refresh, youtube.readonly)",
        ...(cache.youtubeScope ? { oauth_scope: cache.youtubeScope } : {}),
      };
    }
  } catch (err) {
    if (err?.unknown) oauthError = err.message;
    else oauthError = err?.message || String(err);
  }
  // Honest fallback: read real integers from the public watch page. The OAuth
  // failure is preserved verbatim so the missing readonly scope is visible.
  try {
    const res = await fetchImpl(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, {
      headers: { "user-agent": BROWSER_UA, "accept-language": "en-US,en;q=0.9" },
    });
    const html = await res.text();
    const parsed = parseYouTubePublicStatsHtml(html);
    if (parsed && parsed.views !== null) {
      return {
        status: "ok",
        views: parsed.views,
        likes: parsed.likes,
        comments: parsed.comments,
        shares: null,
        source: "YouTube public watch page fallback (views/likes embedded JSON)",
        oauth_error: `videos.list unavailable: ${String(oauthError || "unknown OAuth error").slice(0, 260)}`,
      };
    }
    return unknownMetrics("youtube", `OAuth videos.list failed (${oauthError || "no token"}); public watch page returned no viewCount (HTTP ${res.status})`);
  } catch (err) {
    return unknownMetrics("youtube", `OAuth videos.list failed (${oauthError || "no token"}); public watch page fallback failed: ${String(err?.message || err).slice(0, 200)}`);
  }
}

async function fetchOdyseeMetrics(record, id, env, fetchImpl) {
  const token = String(env.ODYSEE_AUTH_TOKEN || "").trim();
  let authError = null;
  if (token) {
    try {
      const claimId = await resolveOdyseeClaimId(id, fetchImpl);
      const res = await fetchImpl(`https://api.odysee.com/file/view_count?auth_token=${encodeURIComponent(token)}&claim_id=${encodeURIComponent(claimId)}`, {
        headers: { "user-agent": UA },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(`view_count HTTP ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
      const first = Array.isArray(json.data) ? json.data[0] : json.data;
      const views = numberOrNull(first);
      if (views === null) throw new Error(`view_count returned no number: ${JSON.stringify(json).slice(0, 180)}`);
      return {
        status: "ok",
        views,
        likes: null,
        comments: null,
        shares: null,
        source: "api.odysee.com/file/view_count (ODYSEE_AUTH_TOKEN, resolved 40-char claim id)",
      };
    } catch (err) {
      authError = err?.message || String(err);
    }
  } else {
    authError = "ODYSEE_AUTH_TOKEN is not set";
  }
  const pageUrl = record?.url || `https://odysee.com/@coderedengine:9/${id}`;
  try {
    const page = await readPageWithBrowser({ url: pageUrl, env, platform: "odysee", waitMs: 2500 });
    const match = String(page.text || "").match(/(\d{1,3}(?:,\d{3})+|\d+)\s+views?\b/i);
    const zero = /\b0\s+views?\b/i.test(page.text || "") ? 0 : null;
    const views = match ? numberOrNull(match[1]) : zero;
    if (views !== null) {
      return {
        status: "ok",
        views,
        likes: null,
        comments: null,
        shares: null,
        source: "Odysee public video page fallback (Playwright visible text)",
        auth_error: `ODYSEE_AUTH_TOKEN path failed: ${String(authError).slice(0, 200)}`,
      };
    }
    return unknownMetrics("odysee", `ODYSEE_AUTH_TOKEN path failed (${String(authError).slice(0, 160)}); public page (${page.url}, HTTP ${page.status}) showed no exact view count`);
  } catch (err) {
    return unknownMetrics("odysee", `ODYSEE_AUTH_TOKEN path failed (${String(authError).slice(0, 160)}); public page fallback failed: ${String(err?.message || err).slice(0, 180)}`);
  }
}

async function fetchTikTokMetrics(record, id, env, fetchImpl) {
  const url = record?.url || `https://www.tiktok.com/@coderedengine/video/${id}`;
  let fetchError = null;
  try {
    const res = await fetchImpl(url, {
      headers: { "user-agent": BROWSER_UA, "accept-language": "en-US,en;q=0.9" },
    });
    const html = await res.text();
    const parsed = parseTikTokStatsHtml(html);
    if (parsed && parsed.views !== undefined) {
      return {
        status: "ok",
        views: parsed.views,
        likes: parsed.likes ?? null,
        comments: parsed.comments ?? null,
        shares: parsed.shares ?? null,
        source: "TikTok public video page embedded stats",
      };
    }
    fetchError = `public page HTTP ${res.status} had no stats JSON`;
  } catch (err) {
    fetchError = `public page fetch failed: ${String(err?.message || err).slice(0, 160)}`;
  }
  try {
    const page = await readPageWithBrowser({ url, env, platform: "tiktok", waitMs: 3500 });
    const parsed = parseTikTokStatsHtml(page.html) || parseTikTokStatsHtml(page.text);
    if (parsed && parsed.views !== undefined) {
      return {
        status: "ok",
        views: parsed.views,
        likes: parsed.likes ?? null,
        comments: parsed.comments ?? null,
        shares: parsed.shares ?? null,
        source: "TikTok public video page embedded stats (Playwright fallback)",
      };
    }
    return unknownMetrics("tiktok", `${fetchError}; Playwright page (${page.url}, HTTP ${page.status}) embedded no stats`);
  } catch (err) {
    return unknownMetrics("tiktok", `${fetchError}; Playwright fallback failed: ${String(err?.message || err).slice(0, 180)}`);
  }
}

async function fetchRumbleMetrics(record, id, env, fetchImpl) {
  const url = record?.url || (String(record?.item || record?.kind || "").endsWith("short")
    ? `https://rumble.com/shorts/${id}`
    : `https://rumble.com/${id}`);
  let fetchError = null;
  try {
    const res = await fetchImpl(url, { headers: { "user-agent": BROWSER_UA, "accept-language": "en-US,en;q=0.9" } });
    const html = await res.text();
    const parsed = parseRumbleHtml(html, "");
    if (!parsed.challenge && parsed.views !== null) {
      return {
        status: "ok",
        views: parsed.views,
        likes: parsed.likes,
        comments: parsed.comments,
        shares: null,
        source: "Rumble public watch page HTML",
      };
    }
    fetchError = parsed.challenge ? `public page returned a Cloudflare challenge (HTTP ${res.status})` : `public page HTTP ${res.status} had no exact view count`;
  } catch (err) {
    fetchError = `public page fetch failed: ${String(err?.message || err).slice(0, 160)}`;
  }
  try {
    const page = await readPageWithBrowser({ url, env, platform: "rumble", waitMs: 4500 });
    const parsed = parseRumbleHtml(page.html, page.text);
    if (!parsed.challenge && parsed.views !== null) {
      return {
        status: "ok",
        views: parsed.views,
        likes: parsed.likes,
        comments: parsed.comments,
        shares: null,
        source: "Rumble public watch page (Playwright visible text/HTML)",
      };
    }
    const reason = parsed.challenge
      ? `${fetchError}; Playwright public page (${page.url}, HTTP ${page.status}) still returned a Cloudflare challenge`
      : `${fetchError}; Playwright public page (${page.url}, HTTP ${page.status}) showed no exact integer view count`;
    return unknownMetrics("rumble", reason);
  } catch (err) {
    return unknownMetrics("rumble", `${fetchError}; Playwright fallback failed: ${String(err?.message || err).slice(0, 180)}`);
  }
}

async function fetchMetrics(platform, record, env, fetchImpl, cache) {
  const id = String(record?.id || "").trim();
  if (!id) return errorMetrics(platform, "no video id on the ledger record");
  if (platform === "youtube") return fetchYouTubeMetrics(id, env, fetchImpl, cache);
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
        shares: null,
        source: "Dailymotion API /video fields=views_total,likes_total,comments_total",
      };
    } catch (err) {
      return errorMetrics(platform, err?.message || err);
    }
  }
  if (platform === "odysee") return fetchOdyseeMetrics(record, id, env, fetchImpl);
  if (platform === "tiktok") return fetchTikTokMetrics(record, id, env, fetchImpl);
  if (platform === "rumble") return fetchRumbleMetrics(record, id, env, fetchImpl);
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
  updatePlaybooks = true,
} = {}) {
  const ledger = await readJson(join(root, "loop/ledger.json"), { records: [] });
  const records = Array.isArray(ledger) ? ledger : (ledger.records || []);
  const publishedMeta = await readJson(join(root, "loop/published-meta.json"), { items: {} });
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
    const published = publishedMeta?.items?.[`${episode}|${platform}|${kindOf(record)}`] || null;
    const item = buildPerfItem(record, seoCache.get(episode), existing, published);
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
  let playbooks = null;
  if (updatePlaybooks && (checked || !existsSync(join(root, "loop/playbooks/youtube.json")))) {
    const { updatePlaybooksFromPerf } = await import("./playbook.mjs");
    playbooks = updatePlaybooksFromPerf({ root, perf, now });
    for (const [platform, info] of Object.entries(playbooks)) log(`PLAYBOOK ${platform}: ${info.why}`);
  }
  log(`PERF_DONE checked=${checked} recorded=${Object.keys(perf.items).length} due=${dueCount}`);
  return { file: perfPath, checked, due: dueCount, recorded: Object.keys(perf.items).length, playbooks };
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
