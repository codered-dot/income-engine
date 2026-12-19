/**
 * Per-platform trend check for the automatic loop.
 *
 * Master rule (2026-12-17): before every video, check each platform's own
 * trend separately and build that platform's video from THAT platform's
 * current trend. Free scrapers only. No paid API. No spend.
 *
 * Platform reads:
 *   youtube     public search results page (no key, no login)
 *   tiktok      public search page; login wall is recorded as blocked
 *   rumble      public search page; a Cloudflare challenge is recorded as blocked
 *   dailymotion public Data API video search (no key)
 *   odysee      public JSON-RPC claim_search endpoint (no key)
 *
 * A blocked reader never gets an invented number. It falls back to the dated
 * platform terms and the queue evidence already in the repo, and the check
 * file records the block and the URL. The check result is written to
 * stream/trends/platform-checks.json and stream/trends/platform-<day>.json so
 * the metadata generator reads the same fresh platform terms.
 *
 * Selection: when several episodes are due for one platform, the platform's
 * own check picks the episode with the strongest signal on that platform.
 * When only one episode is due, the check still runs before each upload and
 * confirms its evidence.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { platformCapacity, CADENCE_CHECKED_AT } from "./cadence.mjs";
import { loadRefusedEpisodes } from "./episode-select.mjs";

const HERE = new URL(".", import.meta.url).pathname;
const ROOT_DEFAULT = join(HERE, "..");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 codered-clipper/1.0 (+https://codered-engine.workers.dev)";
const PLATFORM_ORDER = ["youtube", "rumble", "dailymotion", "tiktok", "odysee"];
const STOPWORDS = new Set(["the", "of", "and", "for", "from", "with", "a", "an", "to", "in", "on", "vs", "game", "clips", "clip"]);
const READERS = {
  youtube: "https://www.googleapis.com/youtube/v3/videos",
  youtube_fallback: "https://www.youtube.com/gaming",
  tiktok: "https://ads.us.tiktok.com/CreativeOne/Report/CreativeCenterGetTopContentsList",
  tiktok_fallback: "https://ads.tiktok.com/creative/creativeCenter/trends",
  tiktok_fallback2: "https://www.tiktok.com/api/explore/item_list/",
  rumble: "https://rumble.com/category/gaming",
  rumble_fallback: "https://r.jina.ai/https://rumble.com/category/gaming",
  dailymotion: "https://api.dailymotion.com/videos",
  odysee: "https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search",
  odysee_fallback: "https://api.lbry.tv/api/v1/proxy?m=claim_search",
};
const DAY_MS = 24 * 60 * 60 * 1000;

const norm = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const cleanText = (value) => String(value ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const readJson = (path, fallback) => {
  try {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};

/** Useful search tokens for a game name. */
export function gameTokens(game) {
  return norm(game).split(" ").filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

function relevantTo(text, tokens) {
  if (!tokens.length) return true;
  const hay = norm(text);
  return tokens.some((token) => hay.includes(token));
}

function queryFor(game, kind) {
  return kind === "short" ? `${game} shorts` : `${game} clips highlights`;
}

function parseNumber(value) {
  const digits = String(value ?? "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function parseViews(value) {
  const raw = String(value ?? "").toLowerCase().replace(/,/g, "");
  const match = /(\d+(?:\.\d+)?)\s*(billion|million|thousand|[kmb])?/.exec(raw);
  if (!match) return 0;
  const n = Number(match[1]);
  const unit = match[2] || "";
  if (unit === "billion" || unit === "b") return Math.round(n * 1e9);
  if (unit === "million" || unit === "m") return Math.round(n * 1e6);
  if (unit === "thousand" || unit === "k") return Math.round(n * 1e3);
  return Math.round(n);
}

async function fetchText(fetchImpl, url, { headers = {}, method = "GET", body } = {}) {
  const res = await fetchImpl(url, {
    method,
    headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", ...headers },
    body,
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  return { status: res.status, ok: res.ok, text, url };
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
    return;
  }
  visit(node);
  for (const value of Object.values(node)) walk(value, visit);
}

function asTrendRecord(title, { rank, url, tags = [], publishedAt = null, views = 0 }) {
  return { rank, title: cleanText(title), url: url || null, tags: Array.isArray(tags) ? tags : [], published_at: publishedAt, views: Number(views || 0) };
}

function recentPublished(raw, now = Date.now()) {
  if (!raw) return false;
  const text = String(raw);
  const parsed = Date.parse(text);
  if (Number.isFinite(parsed)) return parsed >= now - DAY_MS;
  return /\b(?:second|minute|hour|sec|min|h)s?\s+ago\b/i.test(text) || /\b(?:just now|today)\b/i.test(text);
}

function withRank(list) {
  return list.filter((item) => item.title).map((item, idx) => ({ ...item, rank: idx + 1 }));
}

async function youtubeTrend({ game, kind, fetchImpl }) {
  const query = queryFor(game, kind);
  const tokens = gameTokens(game);
  let fallbackReason = null;
  const apiKey = process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || process.env.YOUTUBE_DATA_API_KEY || "";
  if (apiKey) {
    const evidenceUrl = `${READERS.youtube}?part=snippet&chart=mostPopular&videoCategoryId=20&regionCode=US&maxResults=50`;
    const apiUrl = `${evidenceUrl}&key=${encodeURIComponent(apiKey)}`;
    try {
      const page = await fetchText(fetchImpl, apiUrl, { headers: { accept: "application/json" } });
      if (page.ok) {
        const data = JSON.parse(page.text);
        const items = (Array.isArray(data.items) ? data.items : [])
          .filter((it) => recentPublished(it?.snippet?.publishedAt))
          .map((it) => asTrendRecord(it?.snippet?.title || "", {
            rank: 0,
            url: it?.id ? `https://www.youtube.com/watch?v=${it.id}` : evidenceUrl,
            tags: it?.snippet?.tags || [],
            publishedAt: it?.snippet?.publishedAt || null,
          }));
        const trends = withRank(items).slice(0, 50);
        if (trends.length) {
          const relevant = trends.filter((v) => relevantTo(v.title, tokens));
          return {
            ok: true,
            source: "youtube data api mostPopular gaming (key)",
            url: evidenceUrl,
            query,
            primary: true,
            fallback_used: false,
            fallback_reason: null,
            items: trends.length,
            relevant: relevant.length,
            views: trends.reduce((sum, v) => sum + v.views, 0),
            recent_24h: trends.filter((v) => recentPublished(v.published_at)).length,
            trends,
            top: (relevant[0] || trends[0]) ? { title: (relevant[0] || trends[0]).title, views: (relevant[0] || trends[0]).views, url: (relevant[0] || trends[0]).url } : null,
          };
        }
        fallbackReason = "YouTube Data API returned no gaming items within 24h";
      } else {
        fallbackReason = `YouTube Data API -> HTTP ${page.status}`;
      }
    } catch (error) {
      fallbackReason = `YouTube Data API error: ${String(error?.message || error).slice(0, 160)}`;
    }
  } else {
    fallbackReason = "YOUTUBE_API_KEY is not set in repo secrets or environment; using keyless youtube.com/gaming fallback";
  }

  const url = READERS.youtube_fallback;
  const page = await fetchText(fetchImpl, url);
  if (!page.ok) {
    return { ok: false, source: "youtube.com/gaming ytInitialData (free, no key)", url, query, primary: false, fallback_used: true, fallback_reason: fallbackReason, reason: `YouTube gaming page -> HTTP ${page.status}` };
  }
  const match = /var ytInitialData = (\{[\s\S]*?\});<\/script>/.exec(page.text);
  if (!match) {
    return { ok: false, source: "youtube.com/gaming ytInitialData (free, no key)", url, query, primary: false, fallback_used: true, fallback_reason: fallbackReason, reason: "no ytInitialData on the YouTube gaming page" };
  }
  let data;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return { ok: false, source: "youtube.com/gaming ytInitialData (free, no key)", url, query, primary: false, fallback_used: true, fallback_reason: fallbackReason, reason: "invalid ytInitialData JSON" };
  }
  const videos = [];
  walk(data, (node) => {
    if (node.videoRenderer) {
      const v = node.videoRenderer;
      const viewsRaw = v.viewCountText?.simpleText ?? v.viewCountText?.runs?.map((r) => r.text).join("") ?? "";
      const title = v.title?.runs?.map((r) => r.text).join("") ?? v.title?.simpleText ?? "";
      const path = v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url;
      videos.push({
        title,
        views: parseViews(viewsRaw),
        published: v.publishedTimeText?.simpleText ?? null,
        url: path ? `https://www.youtube.com${path}` : (v.videoId ? `https://www.youtube.com/watch?v=${v.videoId}` : url),
      });
    }
    if (node.shortsLockupViewModel) {
      const s = node.shortsLockupViewModel;
      const acc = String(s.accessibilityText || "");
      const parts = /^(.*?),\s*([^,]*\bviews)\b(?:,\s*([^,]*\bago))?/i.exec(acc);
      const path = s.onTap?.innertubeCommand?.commandMetadata?.webCommandMetadata?.url
        || (s.entityId ? `/shorts/${String(s.entityId).replace(/^shorts-shelf-item-/, "")}` : null);
      const title = parts?.[1]?.trim() || acc.split(",")[0].trim();
      if (title && path) videos.push({ title, views: parseViews(parts?.[2] || ""), published: parts?.[3]?.trim() || null, url: `https://www.youtube.com${path}` });
    }
  });
  const seen = new Set();
  const trends = [];
  for (const v of videos) {
    if (!v.title || seen.has(v.title)) continue;
    seen.add(v.title);
    trends.push(asTrendRecord(v.title, { rank: trends.length + 1, url: v.url, publishedAt: v.published, views: v.views }));
    if (trends.length >= 50) break;
  }
  const relevant = trends.filter((v) => relevantTo(v.title, tokens));
  return {
    ok: trends.length > 0,
    source: "youtube.com/gaming ytInitialData (free, no key)",
    url,
    query,
    primary: false,
    fallback_used: true,
    fallback_reason: fallbackReason,
    items: trends.length,
    relevant: relevant.length,
    views: trends.reduce((sum, v) => sum + v.views, 0),
    recent_24h: trends.filter((v) => recentPublished(v.published_at)).length,
    trends,
    top: (relevant[0] || trends[0]) ? { title: (relevant[0] || trends[0]).title, views: (relevant[0] || trends[0]).views, url: (relevant[0] || trends[0]).url } : null,
    ...(trends.length ? {} : { reason: "YouTube gaming page returned no videoRenderer items" }),
  };
}

async function tiktokTrend({ game, kind, fetchImpl }) {
  const query = kind === "short" ? `${game} clips` : `${game} highlights`;
  const tokens = gameTokens(game);
  const reasons = [];
  let trends = [];
  let source = "tiktok creative center top contents (free, no login)";
  let url = READERS.tiktok;

  try {
    const res = await fetchText(fetchImpl, url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ materialType: 0, period: 7, page: 1, limit: 50, countryCode: "US" }),
    });
    if (res.ok) {
      const data = JSON.parse(res.text);
      const list = Array.isArray(data?.data?.list) ? data.data.list : (Array.isArray(data?.list) ? data.list : []);
      const items = [];
      for (const it of list) {
        const stamp = it?.created_at ?? it?.createdAt ?? it?.create_time ?? null;
        const created = typeof stamp === "number" ? (stamp < 1e12 ? stamp * 1000 : stamp) : Date.parse(String(stamp || ""));
        if (Number.isFinite(created) && created < Date.now() - DAY_MS) continue;
        items.push(asTrendRecord(it?.title || it?.desc || "", { rank: 0, url: it?.url || it?.share_url || url, publishedAt: Number.isFinite(created) ? new Date(created).toISOString() : null }));
      }
      trends = withRank(items).slice(0, 50);
      if (trends.length) return {
        ok: true, source, url, query, primary: true, fallback_used: false, fallback_reason: null,
        items: trends.length, relevant: trends.filter((v) => relevantTo(v.title, tokens)).length, views: 0,
        recent_24h: trends.filter((v) => recentPublished(v.published_at)).length, trends,
        top: { title: (trends.find((v) => relevantTo(v.title, tokens)) || trends[0]).title, url },
      };
      reasons.push("TikTok top contents endpoint returned no titles");
    } else {
      reasons.push(`TikTok top contents -> HTTP ${res.status}`);
    }
  } catch (error) {
    reasons.push(`TikTok top contents error: ${String(error?.message || error).slice(0, 160)}`);
  }

  // Fallback A: logged-out Creative Center trends page.
  url = READERS.tiktok_fallback;
  source = "tiktok creative center trends (free, no login fallback)";
  try {
    const res = await fetchText(fetchImpl, url);
    if (res.ok) {
      const found = [];
      for (const m of res.text.matchAll(/"hashtagName":"([^"]+)"/g)) {
        found.push(asTrendRecord(String(m[1]).replace(/_/g, " "), { rank: 0, url, tags: [m[1]] }));
        if (found.length >= 50) break;
      }
      trends = withRank(found);
      if (trends.length) return {
        ok: true, source, url, query, primary: false, fallback_used: true, fallback_reason: reasons.join("; "),
        items: trends.length, relevant: trends.filter((v) => relevantTo(v.title, tokens)).length, views: 0, recent_24h: 0, trends,
        top: { title: (trends.find((v) => relevantTo(v.title, tokens)) || trends[0]).title, url },
      };
      reasons.push("TikTok Creative Center trends page carried no hashtagName list");
    } else {
      reasons.push(`TikTok Creative Center trends -> HTTP ${res.status}`);
    }
  } catch (error) {
    reasons.push(`TikTok Creative Center trends error: ${String(error?.message || error).slice(0, 160)}`);
  }

  // Fallback B: public explore item list.
  url = READERS.tiktok_fallback2;
  source = "tiktok explore item_list (free, no login fallback)";
  try {
    const res = await fetchText(fetchImpl, `${url}?aid=1988&count=50`, { headers: { accept: "application/json" } });
    if (res.ok) {
      const text = res.text;
      if (!/itemList/.test(text)) reasons.push("login wall: TikTok explore carried no itemList");
      else {
        const data = JSON.parse(text);
        const list = Array.isArray(data?.itemList) ? data.itemList : [];
        trends = withRank(list.map((it) => asTrendRecord(it?.desc || "", { rank: 0, url: it?.share_url || url, publishedAt: it?.createTime ? new Date(Number(it.createTime) * 1000).toISOString() : null })).filter((it) => recentPublished(it.published_at) || !it.published_at)).slice(0, 50);
        if (trends.length) return {
          ok: true, source, url, query, primary: false, fallback_used: true, fallback_reason: reasons.join("; "),
          items: trends.length, relevant: trends.filter((v) => relevantTo(v.title, tokens)).length, views: 0, recent_24h: 0, trends,
          top: { title: (trends.find((v) => relevantTo(v.title, tokens)) || trends[0]).title, url },
        };
        reasons.push("TikTok explore itemList had no items");
      }
    } else {
      reasons.push(`TikTok explore item_list -> HTTP ${res.status}`);
    }
  } catch (error) {
    reasons.push(`TikTok explore item_list error: ${String(error?.message || error).slice(0, 160)}`);
  }
  const loginWall = reasons.some((r) => /login wall/i.test(r)) || /login wall/i.test(reasons.join(";"));
  return {
    ok: false, source: "tiktok creative center / explore item_list (free, no login)", url: READERS.tiktok, query,
    primary: false, fallback_used: true, fallback_reason: reasons.join("; "),
    reason: loginWall ? `login wall: TikTok returned no readable item list (${reasons.join("; ")})` : `TikTok sources failed (${reasons.join("; ")})`,
  };
}

function parseRumbleHtml(html, url) {
  const rows = [];
  const re = /<a\b[^>]*class="[^"]*\bvideostream__link\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  const matches = [...html.matchAll(re)];
  for (const m of matches) {
    const tag = m[0];
    const href = /href="([^"]+)"/i.exec(tag)?.[1] || null;
    const titleAttr = /title="([^"]+)"/i.exec(tag)?.[1] || null;
    const title = cleanText(titleAttr || m[1]);
    if (!title) continue;
    rows.push(asTrendRecord(title, { rank: rows.length + 1, url: href ? new URL(href, "https://rumble.com").href : url }));
    if (rows.length >= 50) break;
  }
  if (!rows.length) {
    for (const m of html.matchAll(/class="[^"]*videostream__link[^"]*"[^>]*href="([^"]+)"/gi)) {
      rows.push(asTrendRecord(decodeURIComponent(m[1].split("/").pop() || "").replace(/\.html$/, "").replace(/-/g, " "), { rank: rows.length + 1, url: new URL(m[1], "https://rumble.com").href }));
      if (rows.length >= 50) break;
    }
  }
  const viewNumbers = [...html.matchAll(/class="[^"]*videostream__number[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div)>/gi)].map((m) => parseNumber(cleanText(m[1])));
  rows.forEach((row, idx) => { row.views = viewNumbers[idx] || 0; });
  return rows;
}

async function rumbleTrend({ game, kind, fetchImpl }) {
  const query = queryFor(game, kind);
  const tokens = gameTokens(game);
  const primaryUrl = READERS.rumble;
  let fallbackReason = null;
  try {
    const page = await fetchText(fetchImpl, primaryUrl, { headers: { accept: "text/html,application/xhtml+xml", referer: "https://rumble.com/" } });
    if (page.ok && !(/Just a moment|cf-chl|Cloudflare/i.test(page.text) && !/videostream__link/.test(page.text))) {
      const trends = parseRumbleHtml(page.text, primaryUrl);
      if (trends.length) {
        const relevant = trends.filter((v) => relevantTo(v.title, tokens));
        return {
          ok: true, source: "rumble.com/category/gaming (TLS browser fetch)", url: primaryUrl, query,
          primary: true, fallback_used: false, fallback_reason: null,
          items: trends.length, relevant: relevant.length, views: trends.reduce((sum, v) => sum + v.views, 0), recent_24h: 0, trends,
          top: { title: (relevant[0] || trends[0]).title, views: (relevant[0] || trends[0]).views, url: (relevant[0] || trends[0]).url },
        };
      }
      fallbackReason = "rumble.com/category/gaming returned no videostream__link items";
    } else if (!page.ok) {
      const blocked = page.status === 403 || page.status === 429 || /Just a moment|cf-chl|Cloudflare/i.test(page.text);
      fallbackReason = blocked ? `Cloudflare/bot challenge (HTTP ${page.status})` : `Rumble category -> HTTP ${page.status}`;
    } else {
      fallbackReason = "Cloudflare/bot challenge; no videostream__link items readable";
    }
  } catch (error) {
    fallbackReason = `Rumble category error: ${String(error?.message || error).slice(0, 160)}`;
  }

  const url = READERS.rumble_fallback;
  try {
    const page = await fetchText(fetchImpl, url, { headers: { accept: "text/markdown,text/plain" } });
    if (page.ok) {
      const rows = [];
      for (const m of page.text.matchAll(/\[([^\]\n]{3,})\]\((https?:\/\/(?:www\.)?rumble\.com\/v[^)\s]+)\)/g)) {
        if (/^image/i.test(m[1])) continue;
        rows.push(asTrendRecord(m[1], { rank: rows.length + 1, url: m[2] }));
        if (rows.length >= 50) break;
      }
      const trends = withRank(rows);
      if (trends.length) {
        const relevant = trends.filter((v) => relevantTo(v.title, tokens));
        return {
          ok: true, source: "r.jina.ai rumble.com/category/gaming markdown (fallback)", url, query,
          primary: false, fallback_used: true, fallback_reason: fallbackReason,
          items: trends.length, relevant: relevant.length, views: 0, recent_24h: 0, trends,
          top: { title: (relevant[0] || trends[0]).title, views: 0, url: (relevant[0] || trends[0]).url },
        };
      }
      fallbackReason = `${fallbackReason}; r.jina.ai markdown carried no Rumble video links`;
    } else {
      fallbackReason = `${fallbackReason}; r.jina.ai -> HTTP ${page.status}`;
    }
  } catch (error) {
    fallbackReason = `${fallbackReason}; r.jina.ai error: ${String(error?.message || error).slice(0, 160)}`;
  }
  return { ok: false, source: "rumble.com/category/gaming + r.jina.ai fallback", url: primaryUrl, query, primary: false, fallback_used: true, fallback_reason: fallbackReason, reason: fallbackReason };
}

async function dailymotionTrend({ game, kind, fetchImpl }) {
  const query = kind === "short" ? `${game} clips` : `${game} highlights`;
  const url = `${READERS.dailymotion}?search=${encodeURIComponent(query)}&sort=recent&limit=20&fields=id,title,views_total,url,created_time`;
  const page = await fetchText(fetchImpl, url, { headers: { accept: "application/json" } });
  if (!page.ok) return { ok: false, source: "dailymotion public Data API search (free, no key)", url, query, reason: `Dailymotion API -> HTTP ${page.status}` };
  let data;
  try {
    data = JSON.parse(page.text);
  } catch {
    return { ok: false, source: "dailymotion public Data API search (free, no key)", url, query, reason: "Dailymotion API returned no JSON" };
  }
  const tokens = gameTokens(game);
  const list = Array.isArray(data.list) ? data.list : [];
  const relevant = list.filter((v) => relevantTo(v.title, tokens));
  const nowSec = Math.floor(Date.now() / 1000);
  const recent_24h = relevant.filter((v) => Number(v.created_time || 0) >= nowSec - 86400).length;
  return {
    ok: true,
    source: "dailymotion public Data API search (free, no key)",
    url,
    query,
    items: list.length,
    relevant: relevant.length,
    views: relevant.reduce((sum, v) => sum + Number(v.views_total || 0), 0),
    recent_24h,
    top: relevant[0] ? { title: relevant[0].title, views: Number(relevant[0].views_total || 0), url: relevant[0].url } : null,
  };
}

async function odyseeClaimSearch({ url, query, tags, fetchImpl }) {
  const nowSec = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    jsonrpc: "2.0", id: 1, method: "claim_search",
    params: {
      order_by: ["trending_group"], claim_type: ["stream"], stream_types: ["video"],
      any_tags: tags, language: "en", release_time: `>${nowSec - 86400}`,
      page: 1, page_size: 50, no_totals: true,
    },
  });
  const page = await fetchText(fetchImpl, url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body });
  if (!page.ok) return { ok: false, reason: `Odysee API -> HTTP ${page.status}` };
  let data;
  try {
    data = JSON.parse(page.text);
  } catch {
    return { ok: false, reason: "Odysee API returned no JSON" };
  }
  const items = Array.isArray(data.result?.items) ? data.result.items : [];
  const rows = [];
  for (const item of items) {
    const release = Number(item.release_time || item.timestamp || 0);
    if (release > 0 && release < nowSec - 86400) continue;
    const title = String(item?.value?.title || item?.name || "").trim();
    if (!title) continue;
    rows.push(asTrendRecord(title, {
      rank: rows.length + 1,
      url: item.canonical_url || (item.name && item.claim_id ? `https://odysee.com/${item.name}:${item.claim_id}` : url),
      tags: item?.value?.tags || [],
      publishedAt: release > 0 ? new Date(release * 1000).toISOString() : null,
    }));
    if (rows.length >= 50) break;
  }
  return { ok: true, trends: rows, url };
}

async function odyseeTrend({ game, kind, fetchImpl }) {
  const query = queryFor(game, kind);
  const tokens = gameTokens(game);
  const primaryUrl = READERS.odysee;
  let fallbackReason = null;
  try {
    const res = await odyseeClaimSearch({ url: primaryUrl, query, tags: ["gaming"], fetchImpl });
    if (res.ok && res.trends.length) {
      const relevant = res.trends.filter((v) => relevantTo(v.title, tokens));
      const engagement = relevant.length;
      return {
        ok: true, source: "odysee api.na-backend claim_search trending gaming (free, no key)", url: primaryUrl, query,
        primary: true, fallback_used: false, fallback_reason: null,
        items: res.trends.length, relevant: relevant.length, views: Math.round(engagement * 1000),
        recent_24h: res.trends.filter((v) => recentPublished(v.published_at)).length, trends: res.trends,
        top: { title: (relevant[0] || res.trends[0]).title, url: (relevant[0] || res.trends[0]).url },
      };
    }
    fallbackReason = res.ok ? "Odysee primary returned no gaming trends within 24h" : res.reason;
  } catch (error) {
    fallbackReason = `Odysee primary error: ${String(error?.message || error).slice(0, 160)}`;
  }
  const url = READERS.odysee_fallback;
  try {
    const res = await odyseeClaimSearch({ url, query, tags: ["gaming", "gameplay", "video games", "esports", "gaming clips"], fetchImpl });
    if (res.ok && res.trends.length) {
      const relevant = res.trends.filter((v) => relevantTo(v.title, tokens));
      return {
        ok: true, source: "odysee api.lbry.tv claim_search broader gaming tags (fallback)", url, query,
        primary: false, fallback_used: true, fallback_reason: fallbackReason,
        items: res.trends.length, relevant: relevant.length, views: Math.round(relevant.length * 1000),
        recent_24h: res.trends.filter((v) => recentPublished(v.published_at)).length, trends: res.trends,
        top: { title: (relevant[0] || res.trends[0]).title, url: (relevant[0] || res.trends[0]).url },
      };
    }
    fallbackReason = `${fallbackReason}; lbry fallback: ${res.ok ? "no items" : res.reason}`;
  } catch (error) {
    fallbackReason = `${fallbackReason}; lbry fallback error: ${String(error?.message || error).slice(0, 160)}`;
  }
  return { ok: false, source: "odysee claim_search + api.lbry.tv fallback", url: primaryUrl, query, primary: false, fallback_used: true, fallback_reason: fallbackReason, reason: fallbackReason };
}

async function readLiveTrend({ platform, game, kind, fetchImpl }) {
  try {
    if (platform === "tiktok" || platform === "rumble") {
      // Answer 7c: TikTok and Rumble leave direct trend acquisition. No direct fetch,
      // no login, no paid proxy unless the owner amends the law and enables the switch.
      return {
        ok: false,
        source: "blocked_source_unreachable_without_login_or_payment",
        url: null,
        query: queryFor(game, kind),
        primary: false,
        fallback_used: false,
        fallback_reason: null,
        reason: `${platform} source not reachable without login or payment; direct trend acquisition disabled`,
      };
    }
    if (platform === "youtube") return await youtubeTrend({ game, kind, fetchImpl });
    if (platform === "dailymotion") return await dailymotionTrend({ game, kind, fetchImpl });
    if (platform === "odysee") return await odyseeTrend({ game, kind, fetchImpl });
    return { ok: false, source: "none", url: null, reason: `no reader for ${platform}` };
  } catch (error) {
    return { ok: false, source: `${platform} free public reader`, url: READERS[platform] || null, reason: String(error?.message || error).slice(0, 300) };
  }
}

function baseSetFor(rules, platform, kind) {
  const sets = rules?.trends?.base_sets || {};
  if (platform === "youtube") return kind === "short" ? sets.youtube_short || [] : sets.youtube_long || [];
  if (platform === "tiktok") return sets.tiktok || [];
  if (platform === "dailymotion") return sets.dailymotion || [];
  return sets[platform] || [];
}

function cleanTerms(list) {
  const out = [];
  for (const raw of list || []) {
    const term = String(raw ?? "").replace(/^#/, "").toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (term.length >= 2 && term.length <= 30 && !out.includes(term)) out.push(term);
  }
  return out;
}

/** Dated platform terms + scraped platform files, never invented live numbers. */
export function savedPlatformTerms(root, platform, kind, day, rules = null) {
  const loadedRules = rules || readJson(join(root || ROOT_DEFAULT, "loop/platform-rules-2026.json"), {});
  const terms = [...baseSetFor(loadedRules, platform, kind)];
  const sources = [];
  for (const source of loadedRules?.trends?.sources || []) {
    if (source?.url) sources.push(source.url);
    if (source?.terms) terms.push(...source.terms);
  }
  for (const file of [
    join(root || ROOT_DEFAULT, "stream/trends", `platform-${day}.json`),
    join(root || ROOT_DEFAULT, "stream/trends", "platform-terms.json"),
  ]) {
    const data = readJson(file, null);
    if (!data) continue;
    sources.push(file);
    const bucket = data.platforms?.[platform]?.[kind]?.terms || data.platforms?.[platform]?.terms || data[platform] || (platform === "youtube" ? data.youtube : null) || (platform === "tiktok" ? data.tiktok : null) || [];
    if (Array.isArray(bucket)) terms.push(...bucket);
    if (Array.isArray(data.general)) terms.push(...data.general);
  }
  return { terms: cleanTerms(terms).slice(0, 40), sources: [...new Set(sources)] };
}

export function queueEntryFor(root, game) {
  const queue = readJson(join(root || ROOT_DEFAULT, "stream/trends/queue.json"), null);
  const key = norm(game);
  return (queue?.queue || []).find((entry) => norm(entry.game) === key || norm(entry.slug || entry.episode_slug) === norm(game)) || null;
}

/**
 * Run one platform+kind trend check and score it for a game. The live reader
 * is tried first. A blocked reader is recorded honestly and scored from the
 * dated platform terms and the queue evidence.
 */
export async function checkPlatformTrend({
  platform,
  kind,
  game,
  episode = null,
  root = ROOT_DEFAULT,
  now = Date.now(),
  fetchImpl = globalThis.fetch,
  save = true,
} = {}) {
  if (!platform || !kind || !game) throw new Error("checkPlatformTrend needs platform, kind and game");
  const day = new Date(now).toISOString().slice(0, 10);
  const live = await readLiveTrend({ platform, game, kind, fetchImpl });
  const saved = savedPlatformTerms(root, platform, kind, day);
  const tokens = gameTokens(game);
  const termHits = saved.terms.filter((term) => tokens.some((t) => t.length >= 3 && (term === t || term.includes(t) || t.includes(term))) || norm(game) === norm(term)).length;
  const entry = queueEntryFor(root, game);
  const queueBonus = entry ? Math.max(0, 6 - Number(entry.position ?? 99)) + Math.min(5, Number(entry.score || 0) * 5) : 0;
  const savedScore = termHits * 1.5 + queueBonus;
  const liveScore = live.ok
    ? Math.log10(Number(live.views || 0) + 10) * 8 + Number(live.relevant || 0) * 3 + Number(live.recent_24h || 0) * 2
    : 0;
  const score = Number((liveScore + savedScore * (live.ok ? 0.35 : 1)).toFixed(4));
  const check = {
    platform,
    kind,
    key: `${platform}-${kind}`,
    episode,
    game,
    query: live.query || queryFor(game, kind),
    checked_at: new Date(now).toISOString(),
    ok: Boolean(live.ok),
    blocked: live.ok ? null : (live.reason || "blocked"),
    source: live.source,
    evidenceUrl: live.url || saved.sources.find((s) => /^https?:/.test(s)) || null,
    liveUrl: live.url || null,
    metrics: live.ok
      ? {
          items: Number(live.items || 0),
          relevant: Number(live.relevant || 0),
          views: Number(live.views || 0),
          recent_24h: Number(live.recent_24h || 0),
          top: live.top || null,
        }
      : null,
    fallback: !live.ok,
    fallback_sources: live.ok ? [] : saved.sources,
    primary_source: live.primary ?? null,
    fallback_used: live.fallback_used ?? null,
    fallback_reason: live.fallback_reason || null,
    liveTrends: Array.isArray(live.trends) ? live.trends : [],
    terms: saved.terms.slice(0, 20),
    termHits,
    queueEntry: entry ? { position: entry.position ?? null, game: entry.game } : null,
    score,
    note: live.ok
      ? "live free public read before upload; no paid API"
      : `live read blocked (${live.reason}); fallback uses dated ${platform} trend terms and queue evidence; no live number was invented`,
  };
  if (save) await recordPlatformTrendChecks({ root, checks: [check], picks: [], now });
  return check;
}

/** Pick the best due candidate episode for one platform from that platform's own trend. */
export async function pickEpisodeForPlatform({
  platform,
  kind,
  candidates = [],
  root = ROOT_DEFAULT,
  now = Date.now(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const checks = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const check = await checkPlatformTrend({
      platform,
      kind,
      game: candidate.game,
      episode: candidate.episode,
      root,
      now,
      fetchImpl,
      save: false,
    });
    checks.push({ ...check, order: Number.isFinite(candidate.order) ? candidate.order : index, earliestDue: candidate.earliestDue || null });
  }
  checks.sort((a, b) => b.score - a.score || a.order - b.order || String(a.episode).localeCompare(String(b.episode)));
  return { chosen: checks[0] || null, checks };
}

function isDueQueueItem(item, { now, skipSet, queue }) {
  if (!item || item.scope !== "video") return false;
  if (item.state === "uploaded" || item.state === "uploading" || item.state === "failed" || item.needsHuman || item.neverReupload) return false;
  if (skipSet.has(`${item.platform}:${item.kind}`)) return false;
  const earliest = Date.parse(item.earliestAllowedUtc || "");
  if (item.state === "withheld") {
    if (Number.isFinite(earliest)) {
      if (earliest > now) return false;
    } else if (item.reason !== "DAILYMOTION_ONE_FILE_PER_DAY") {
      return false;
    }
    if (item.reason === "DAILYMOTION_ONE_FILE_PER_DAY" && item.waitingFor) {
      const prior = queue.items?.[item.waitingFor];
      if (prior?.state !== "uploaded" || !prior.uploadedAt) return false;
      if (Date.parse(prior.uploadedAt) + 24 * 60 * 60 * 1000 > now) return false;
    }
  }
  if (item.state === "pending" && Number.isFinite(earliest) && earliest > now) return false;
  return true;
}

/**
 * Find all due queue work across the scheduled episodes, check each platform
 * separately before upload, and return per-platform assignments. A platform
 * with capacity picks the episode that leads its own trend among the due
 * candidates. Old legacy pending rows (no release slot) are not auto-started
 * here; the loop keeps its controlled slot order. Episodes already recorded
 * in the refusal list are skipped for both due work and the next-slot hint,
 * so a dead slot cannot keep being picked on every run.
 */
export async function planDuePlatformWork({
  root = ROOT_DEFAULT,
  queue,
  ledger = null,
  now = Date.now(),
  fetchImpl = globalThis.fetch,
  skipForEpisode = () => [],
  refusedEpisodes = null,
  log = () => {},
  save = true,
} = {}) {
  const refusedList = refusedEpisodes === null
    ? Object.keys((await loadRefusedEpisodes(root)).episodes || {})
    : refusedEpisodes || [];
  const refusedSet = new Set(refusedList);
  const items = Object.values(queue?.items || {}).filter((item) => item?.scope === "video");
  const allEpisodesWithQueue = new Set(items.map((item) => item.episode));
  const scheduledEpisodes = new Set(items.filter((item) => item.releaseSlotUtc || item.reason === "EPISODE_WINDOW").map((item) => item.episode));
  // A scheduled subject may not have an episode folder yet (it is rendered
  // before its slot). Its game name comes from the trend queue so the
  // per-platform trend check can still run before the upload.
  const trendQueue = readJson(join(root, "stream/trends/queue.json"), null);
  const subjectByEpisode = new Map();
  for (const entry of trendQueue?.queue || []) {
    const episode = entry?.episode_slug || (trendQueue?.day && entry?.slug ? `clip-${trendQueue.day}-${entry.slug}` : null);
    if (episode && entry?.game) subjectByEpisode.set(episode, entry);
  }
  const due = [];
  const futureSlots = [];
  for (const item of items) {
    if (refusedSet.has(item.episode)) continue;
    const scheduled = scheduledEpisodes.has(item.episode);
    const noQueueYet = !allEpisodesWithQueue.has(item.episode);
    const earliest = Date.parse(item.earliestAllowedUtc || "");
    if (item.state === "withheld" && item.reason === "EPISODE_WINDOW" && Number.isFinite(earliest) && earliest > now) {
      futureSlots.push({ episode: item.episode, platform: item.platform, kind: item.kind, earliestAllowedUtc: item.earliestAllowedUtc });
    }
    if (!scheduled && !noQueueYet) continue;
    const skipSet = new Set(skipForEpisode(item.episode) || []);
    if (isDueQueueItem(item, { now, skipSet, queue })) due.push(item);
  }
  const nextSlot = futureSlots.sort((a, b) => Date.parse(a.earliestAllowedUtc) - Date.parse(b.earliestAllowedUtc))[0] || null;
  const byPlatform = new Map();
  for (const platform of PLATFORM_ORDER) byPlatform.set(platform, []);
  for (const item of due) {
    if (!byPlatform.has(item.platform)) byPlatform.set(item.platform, []);
    byPlatform.get(item.platform).push(item);
  }
  const assignments = [];
  const chosenChecks = [];
  const picks = [];
  const cadenceSkipped = [];
  for (const platform of PLATFORM_ORDER) {
    const platformItems = byPlatform.get(platform) || [];
    if (!platformItems.length) continue;
    if (!["youtube", "rumble", "dailymotion", "tiktok", "odysee"].includes(platform)) continue;
    const capacity = platformCapacity({ platform, ledger, now });
    if (!capacity.allowed) {
      cadenceSkipped.push({
        platform,
        reason: "PLATFORM_DAILY_CADENCE_LIMIT",
        used: capacity.used,
        cap: capacity.cap,
        nextAllowedUtc: capacity.nextAllowedUtc,
      });
      log(`CADENCE_WAIT ${platform}: ${capacity.used}/${capacity.cap} uploads in 24 h; next slot ${capacity.nextAllowedUtc}`);
      continue;
    }
    const groups = new Map();
    for (const item of platformItems) {
      if (!groups.has(item.episode)) groups.set(item.episode, { episode: item.episode, kinds: new Set(), earliestDue: item.earliestAllowedUtc || null, order: groups.size });
      const group = groups.get(item.episode);
      group.kinds.add(item.kind);
      if (item.earliestAllowedUtc && (!group.earliestDue || item.earliestAllowedUtc < group.earliestDue)) group.earliestDue = item.earliestAllowedUtc;
    }
    const candidates = [];
    let order = 0;
    for (const group of groups.values()) {
      const seoPath = join(root, "stream/episodes", group.episode, "seo.json");
      const seo = readJson(seoPath, null);
      const subject = subjectByEpisode.get(group.episode) || null;
      if (!seo && !subject) continue;
      candidates.push({
        episode: group.episode,
        game: String(seo?.game || seo?.query || subject?.game || group.episode).trim(),
        kinds: [...group.kinds].sort((a, b) => (a === "short" ? -1 : b === "short" ? 1 : a.localeCompare(b))),
        earliestDue: group.earliestDue,
        order: order++,
      });
    }
    if (!candidates.length) continue;
    const evaluated = [];
    for (const candidate of candidates) {
      const checks = [];
      for (const kind of candidate.kinds) {
        const check = await checkPlatformTrend({
          platform,
          kind,
          game: candidate.game,
          episode: candidate.episode,
          root,
          now,
          fetchImpl,
          save: false,
        });
        checks.push(check);
      }
      const score = Number((checks.reduce((sum, check) => sum + check.score, 0) / checks.length).toFixed(4));
      evaluated.push({ candidate, checks, score });
    }
    evaluated.sort((a, b) => b.score - a.score || a.candidate.order - b.candidate.order || a.candidate.episode.localeCompare(b.candidate.episode));
    const best = evaluated[0];
    assignments.push({
      episode: best.candidate.episode,
      game: best.candidate.game,
      platform,
      kinds: best.candidate.kinds,
      score: best.score,
      trend: best.checks.map((check) => ({
        platform: check.platform,
        kind: check.kind,
        ok: check.ok,
        blocked: check.blocked,
        source: check.source,
        evidenceUrl: check.evidenceUrl,
        checked_at: check.checked_at,
        score: check.score,
        fallback: check.fallback,
      })),
      candidates: evaluated.map((row) => ({ episode: row.candidate.episode, game: row.candidate.game, score: row.score })),
    });
    chosenChecks.push(...best.checks);
    picks.push(...best.checks.map((check) => ({
      platform: check.platform,
      kind: check.kind,
      episode: check.episode,
      game: check.game,
      score: check.score,
      ok: check.ok,
      blocked: check.blocked,
      source: check.source,
      evidenceUrl: check.evidenceUrl,
      checked_at: check.checked_at,
    })));
  }
  if (save && chosenChecks.length) {
    await recordPlatformTrendChecks({ root, checks: chosenChecks, picks, now });
  }
  return {
    checked_at: new Date(now).toISOString(),
    dueCount: due.length,
    futureCount: futureSlots.length,
    nextSlotUtc: nextSlot?.earliestAllowedUtc || null,
    nextSlotEpisode: nextSlot?.episode || null,
    assignments,
    cadenceSkipped,
    picks,
  };
}

/** Persist the latest checks and per-platform terms for the metadata generator. */
export async function recordPlatformTrendChecks({ root = ROOT_DEFAULT, checks = [], picks = [], now = Date.now() } = {}) {
  if (!root) return null;
  const dir = join(root, "stream/trends");
  mkdirSync(dir, { recursive: true });
  const at = new Date(now).toISOString();
  const day = at.slice(0, 10);
  const path = join(dir, "platform-checks.json");
  const state = readJson(path, null) || {
    version: 1,
    policy: { free_only: true, no_paid_api: true, before_each_upload: true, checked_at: CADENCE_CHECKED_AT },
    checks: {},
    picks: [],
    history: [],
  };
  state.version = 1;
  state.updated_at = at;
  state.checked_at = at;
  state.policy = { ...(state.policy || {}), free_only: true, no_paid_api: true, before_each_upload: true, platforms: PLATFORM_ORDER };
  state.checks = state.checks && typeof state.checks === "object" ? state.checks : {};
  state.history = Array.isArray(state.history) ? state.history : [];
  for (const check of checks) {
    state.checks[check.key || `${check.platform}-${check.kind}`] = check;
    state.history.push({
      at: check.checked_at || at,
      key: check.key || `${check.platform}-${check.kind}`,
      platform: check.platform,
      kind: check.kind,
      episode: check.episode,
      game: check.game,
      score: check.score,
      ok: check.ok,
      blocked: check.blocked,
      source: check.source,
      evidenceUrl: check.evidenceUrl,
    });
  }
  if (state.history.length > 200) state.history = state.history.slice(-200);
  if (picks.length) {
    state.picks = picks.map((pick) => ({ ...pick, at }));
    state.plans_updated_at = at;
  }
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`);

  // platform-<day>.json is already read by loop/platform-meta.mjs.
  const dayPath = join(dir, `platform-${day}.json`);
  const previous = readJson(dayPath, null) || {
    version: 1,
    checked_at: null,
    sources: [],
    general: [],
    tiktok: [],
    youtube: [],
    platforms: {},
  };
  previous.version = 1;
  previous.checked_at = at;
  previous.sources = Array.isArray(previous.sources) ? previous.sources : [];
  previous.platforms = previous.platforms && typeof previous.platforms === "object" ? previous.platforms : {};
  const addUnique = (list, values) => {
    const out = Array.isArray(list) ? [...list] : [];
    for (const value of values || []) {
      const term = cleanTerms([value])[0];
      if (term && !out.includes(term)) out.push(term);
    }
    return out;
  };
  for (const check of checks) {
    if (check.evidenceUrl && /^https?:/.test(check.evidenceUrl) && !previous.sources.includes(check.evidenceUrl)) previous.sources.push(check.evidenceUrl);
    if (!previous.platforms[check.platform]) previous.platforms[check.platform] = { kinds: {}, terms: [] };
    previous.platforms[check.platform].checked_at = check.checked_at || at;
    previous.platforms[check.platform].source = check.source;
    previous.platforms[check.platform].evidenceUrl = check.evidenceUrl || null;
    previous.platforms[check.platform].ok = check.ok;
    previous.platforms[check.platform].blocked = check.blocked || null;
    previous.platforms[check.platform].kinds[check.kind] = {
      ok: check.ok,
      blocked: check.blocked || null,
      source: check.source,
      evidenceUrl: check.evidenceUrl || null,
      checked_at: check.checked_at || at,
      score: check.score,
      terms: check.terms || [],
      fallback_used: check.fallback_used ?? null,
      fallback_reason: check.fallback_reason || null,
      live_trends: Array.isArray(check.liveTrends) ? check.liveTrends.length : 0,
    };
    if (Array.isArray(check.liveTrends) && check.liveTrends.length) {
      previous.platforms[check.platform].records = check.liveTrends.map((item) => ({
        rank: item.rank,
        raw_title: item.title,
        tags: item.tags || [],
        published_at: item.published_at || null,
        evidence_url: check.evidenceUrl || null,
        source_item_url: item.url || null,
        source: check.source || null,
        captured_at_utc: check.checked_at || at,
      }));
      previous.platforms[check.platform].checked_at = check.checked_at || at;
      previous.platforms[check.platform].evidenceUrl = check.evidenceUrl || previous.platforms[check.platform].evidenceUrl || null;
    }
    previous.platforms[check.platform].terms = addUnique(previous.platforms[check.platform].terms, check.terms || []);
    previous.general = addUnique(previous.general, check.terms || []);
    if (check.platform === "tiktok") previous.tiktok = addUnique(previous.tiktok, check.terms || []);
    if (check.platform === "youtube") previous.youtube = addUnique(previous.youtube, check.terms || []);
  }
  previous.sources = [...new Set(previous.sources)];
  writeFileSync(dayPath, `${JSON.stringify(previous, null, 2)}\n`);
  return { path, dayPath, state };
}

/** Read the latest platform check file (used by tests and the loop report). */
export function readPlatformChecks(root = ROOT_DEFAULT) {
  return readJson(join(root, "stream/trends/platform-checks.json"), null);
}

export { PLATFORM_ORDER, READERS as PLATFORM_TREND_READERS };
