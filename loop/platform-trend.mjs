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
  youtube: "https://www.youtube.com/results",
  tiktok: "https://www.tiktok.com/search",
  rumble: "https://rumble.com/search/video",
  dailymotion: "https://api.dailymotion.com/videos",
  odysee: "https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search",
};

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

async function youtubeTrend({ game, kind, fetchImpl }) {
  const query = queryFor(game, kind);
  const url = `${READERS.youtube}?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
  const page = await fetchText(fetchImpl, url);
  if (!page.ok) return { ok: false, source: "youtube public search page (free, no key)", url, query, reason: `YouTube -> HTTP ${page.status}` };
  const match = /var ytInitialData = (\{[\s\S]*?\});<\/script>/.exec(page.text);
  if (!match) return { ok: false, source: "youtube public search page (free, no key)", url, query, reason: "no ytInitialData on the page" };
  const data = JSON.parse(match[1]);
  const videos = [];
  walk(data, (node) => {
    if (node.videoRenderer) {
      const v = node.videoRenderer;
      const viewsRaw = v.viewCountText?.simpleText ?? v.viewCountText?.runs?.map((r) => r.text).join("") ?? "";
      videos.push({
        title: v.title?.runs?.map((r) => r.text).join("") ?? "",
        views: parseViews(viewsRaw),
        published: v.publishedTimeText?.simpleText ?? null,
        url: v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url
          ? `https://www.youtube.com${v.navigationEndpoint.commandMetadata.webCommandMetadata.url}`
          : null,
      });
    }
    if (node.shortsLockupViewModel) {
      const s = node.shortsLockupViewModel;
      const acc = String(s.accessibilityText || "");
      const parts = /^(.*?),\s*([^,]*\bviews)\b(?:,\s*([^,]*\bago))?/i.exec(acc);
      const path = s.onTap?.innertubeCommand?.commandMetadata?.webCommandMetadata?.url
        || (s.entityId ? `/shorts/${String(s.entityId).replace(/^shorts-shelf-item-/, "")}` : null);
      const title = parts?.[1]?.trim() || acc.split(",")[0].trim();
      if (title && path) {
        videos.push({
          title,
          views: parseViews(parts?.[2] || ""),
          published: parts?.[3]?.trim() || null,
          url: `https://www.youtube.com${path}`,
        });
      }
    }
  });
  const tokens = gameTokens(game);
  const top = videos.slice(0, 20);
  const relevant = top.filter((v) => relevantTo(v.title, tokens));
  const recent_24h = top.filter((v) => /\b(?:second|minute|hour|sec|min|h)s?\s+ago\b/i.test(String(v.published || ""))).length;
  return {
    ok: true,
    source: "youtube public search page (free, no key)",
    url,
    query,
    items: top.length,
    relevant: relevant.length,
    views: relevant.reduce((sum, v) => sum + v.views, 0),
    recent_24h,
    top: (relevant[0] || top[0]) ? { title: (relevant[0] || top[0]).title, views: (relevant[0] || top[0]).views, url: (relevant[0] || top[0]).url } : null,
  };
}

async function tiktokTrend({ game, kind, fetchImpl }) {
  const query = kind === "short" ? `${game} clips` : `${game} highlights`;
  const url = `${READERS.tiktok}?q=${encodeURIComponent(query)}`;
  const page = await fetchText(fetchImpl, url);
  if (!page.ok) return { ok: false, source: "tiktok public search page (free, no login)", url, query, reason: `TikTok -> HTTP ${page.status}` };
  if (!/itemList/.test(page.text)) {
    return { ok: false, source: "tiktok public search page (free, no login)", url, query, reason: "login wall: the page asks for a login and carries no item list" };
  }
  const tokens = gameTokens(game);
  const hydrated = /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([\s\S]*?)<\/script>/.exec(page.text);
  let titles = [];
  const plays = [...page.text.matchAll(/"playCount":(\d+)/g)].map((m) => Number(m[1]));
  if (hydrated) {
    try {
      const data = JSON.parse(hydrated[1]);
      walk(data, (node) => {
        const title = node?.desc || node?.title || node?.item?.desc;
        if (typeof title === "string" && title.trim()) titles.push(title.trim());
      });
    } catch {
      titles = [];
    }
  }
  titles = [...new Set(titles)];
  const relevant = titles.filter((t) => relevantTo(t, tokens));
  return {
    ok: true,
    source: "tiktok public search page (free, no login)",
    url,
    query,
    items: titles.length,
    relevant: relevant.length,
    views: plays.reduce((sum, n) => sum + n, 0),
    recent_24h: 0,
    top: relevant[0] ? { title: relevant[0], url } : null,
  };
}

async function rumbleTrend({ game, kind, fetchImpl }) {
  const query = queryFor(game, kind);
  const url = `${READERS.rumble}?q=${encodeURIComponent(query)}`;
  const page = await fetchText(fetchImpl, url);
  if (!page.ok) {
    const blocked = page.status === 403 || page.status === 429 || /Just a moment|cf-chl|Cloudflare/i.test(page.text);
    return {
      ok: false,
      source: "rumble public search page (free, no login)",
      url,
      query,
      reason: blocked ? `Cloudflare/bot challenge (HTTP ${page.status}); no item list readable` : `Rumble -> HTTP ${page.status}`,
    };
  }
  if (/Just a moment|cf-chl|Cloudflare/i.test(page.text) && !/video-item--title/.test(page.text)) {
    return { ok: false, source: "rumble public search page (free, no login)", url, query, reason: "Cloudflare/bot challenge; no item list readable" };
  }
  const tokens = gameTokens(game);
  const titles = [...page.text.matchAll(/class="[^"]*video-item--title[^"]*"[^>]*>([\s\S]*?)<\/(?:h3|a|div|span)>/gi)].map((m) => cleanText(m[1])).filter(Boolean);
  const views = [...page.text.matchAll(/class="[^"]*video-item--views[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div)>/gi)].map((m) => parseNumber(m[1]));
  const relevant = titles.filter((t) => relevantTo(t, tokens));
  return {
    ok: titles.length > 0,
    source: "rumble public search page (free, no login)",
    url,
    query,
    items: titles.length,
    relevant: relevant.length,
    views: views.reduce((sum, n) => sum + n, 0),
    recent_24h: 0,
    top: relevant[0] ? { title: relevant[0], url } : null,
    ...(titles.length ? {} : { reason: "search page returned no video item list" }),
  };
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

async function odyseeTrend({ game, kind, fetchImpl }) {
  const query = queryFor(game, kind);
  const url = READERS.odysee;
  const body = JSON.stringify({ jsonrpc: "2.0", method: "claim_search", params: { query, page: 1, page_size: 20, claim_type: ["stream"] } });
  const page = await fetchText(fetchImpl, url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body });
  if (!page.ok) return { ok: false, source: "odysee public JSON-RPC claim_search (free, no key)", url, query, reason: `Odysee API -> HTTP ${page.status}` };
  let data;
  try {
    data = JSON.parse(page.text);
  } catch {
    return { ok: false, source: "odysee public JSON-RPC claim_search (free, no key)", url, query, reason: "Odysee API returned no JSON" };
  }
  const items = Array.isArray(data.result?.items) ? data.result.items : [];
  const tokens = gameTokens(game);
  const titles = items.map((item) => String(item?.value?.title || item?.name || "").trim()).filter(Boolean);
  const relevant = items.filter((item) => relevantTo(item?.value?.title || item?.name || "", tokens));
  const nowSec = Math.floor(Date.now() / 1000);
  const recent_24h = relevant.filter((item) => Number(item.release_time || item.timestamp || 0) >= nowSec - 86400).length;
  const engagement = relevant.reduce((sum, item) => sum + Number(item.meta?.effective_amount || 0), 0);
  return {
    ok: true,
    source: "odysee public JSON-RPC claim_search (free, no key)",
    url,
    query,
    items: items.length,
    relevant: relevant.length,
    views: Math.round(engagement * 1000),
    recent_24h,
    top: relevant[0] ? { title: String(relevant[0]?.value?.title || relevant[0]?.name || ""), url: relevant[0].canonical_url || null } : null,
  };
}

async function readLiveTrend({ platform, game, kind, fetchImpl }) {
  try {
    if (platform === "youtube") return await youtubeTrend({ game, kind, fetchImpl });
    if (platform === "tiktok") return await tiktokTrend({ game, kind, fetchImpl });
    if (platform === "rumble") return await rumbleTrend({ game, kind, fetchImpl });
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
    };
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
