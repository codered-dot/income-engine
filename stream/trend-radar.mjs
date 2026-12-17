#!/usr/bin/env node
/**
 * The daily trend radar: real trends per platform, free sources only.
 *
 *   node stream/trend-radar.mjs [--day YYYY-MM-DD] [--out stream/trends/radar-DAY.json] [--no-write]
 *
 * VIDEO-STUDIO-LAW 2026-12-17 and plans/TREND-PLAN-2026-12-17.md:
 *   - Runs before every auto run (loop/auto.mjs) and before an episode render.
 *   - Pulls each platform separately from free, keyless public sources:
 *       virlo        https://virlo.ai/trending (+ news, sports, pop-culture,
 *                    memes, gaming-tech, lifestyle, politics): TikTok/Instagram
 *                    views an hour, ranked topics by desk
 *       youtube      https://www.youtube.com/results?search_query=... (public
 *                    HTML videoRenderer results for today's top topics)
 *       google       https://trends.google.com/trending/rss?geo=US
 *       wikipedia    https://wikimedia.org/api/rest_v1/metrics/pageviews/top
 *       hackernews   https://hacker-news.firebaseio.com/v0/topstories.json
 *       dailymotion  https://api.dailymotion.com/videos?search=...&sort=visited
 *       odysee       https://api.na-backend.odysee.com/api/v1/proxy (claim_search)
 *       tiktok       direct site is a login wall; Virlo is the free public proxy
 *       rumble       direct site is a Cloudflare challenge; Google Trends + Virlo
 *                    are recorded as the free proxy and the blocker is named
 *   - Covers news, tech, sports, entertainment, viral, seasonal, politics,
 *     lifestyle and gaming; gaming is no longer the default.
 *   - Every pick names its evidence URL, metric, hashtags and the copyright
 *     rule: licence-clear source, attribution, genuinely transformative edit,
 *     no reused-content pattern.
 *   - Writes stream/trends/radar-<day>.json. A partial source failure is
 *     recorded per source and never hides the other sources.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const CATEGORY_PAGES = [
  ["", ""],
  ["news", "news"],
  ["sports", "sports"],
  ["pop-culture", "entertainment"],
  ["memes", "viral"],
  ["gaming-tech", "tech"],
  ["lifestyle", "lifestyle"],
  ["politics", "politics"],
];
const CATEGORY_WORDS = {
  seasonal: /\b(christmas|winter|holiday|holidays|new year|eve|black friday|snow|storm|blast|forecast|january|february|december|season|summer|spring|autumn|fall|valentine|thanksgiving|halloween|ramadan|eid|festive|santa|advent)\b/i,
  gaming: /\b(gaming|video game|video games|gta\s?6|gta\s?vi|grand theft auto|fortnite|valorant|league of legends|dota|pubg|esports|esport|speedrun|steam|playstation|xbox|nintendo|switch 2|twitch|minecraft|roblox|call of duty|overwatch|marvel rivals)\b/i,
  tech: /\b(tech|technology|ai|artificial intelligence|openai|chatgpt|apple|iphone|android|google|microsoft|meta|nvidia|cyber|cyberattack|hack|hacker|software|chip|robot|robotics|space|nasa|spacex|science|quantum|data|cloud|startup|device|phone|laptop|app)\b/i,
  sports: /\b(nfl|nba|mlb|nhl|soccer|football|basketball|baseball|boxing|ufc|mma|tennis|golf|cricket|formula 1|f1|olympics|premier league|champions league|world cup|match|vs\.?|game\s?\d|playoffs|cup|league|fighter|title fight)\b/i,
  entertainment: /\b(movie|film|box office|trailer|reception|actor|actress|celebrity|music|album|song|singer|concert|tour|series|season finale|netflix|disney|marvel|dc|anime|tv show|broadway|awards|grammy|oscar|bts|k-pop|kpop|dune|avengers)\b/i,
  politics: /\b(election|president|prime minister|senate|congress|parliament|government|minister|policy|bill|law|vote|summit|diplomat|sanctions|war|ceasefire|trump|biden|putin|xi jinping|modi)\b/i,
  viral: /\b(meme|memes|viral|funny|challenge|trend|tiktok|instagram|reels|awkward|fail|moment|goes viral|break the internet|debate)\b/i,
  news: /\b(bbc|police|attack|blast|shooting|weather|storm|outage|strike|crash|rescue|death|dies|killed|missing|arrest|court|trial|investigation|cyberattack|recall|warning|shutdown|protest|fire|flood|quake|earthquake|virus|health)\b/i,
};
const KNOWN_DESK = { news: "news", politics: "politics", sports: "sports", "pop culture": "entertainment", "pop-culture": "entertainment", memes: "viral", "gaming & tech": "tech", "gaming-tech": "tech", lifestyle: "lifestyle" };

export const stripTags = (html) =>
  String(html ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/\s+/g, " ")
    .trim();

export const plainText = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function parseCount(text) {
  const m = plainText(text).replace(/,/g, "").match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase()] || 1;
  return Math.round(n * mult);
}

/** Virlo table rows: 7 cells (rank, topic, desk, region, status, views/h, videos) or 6 on desk pages. */
export function parseVirloTable(html, deskSlug = "", pageUrl = "https://virlo.ai/trending") {
  const rows = [];
  const trs = [...String(html ?? "").matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).filter((row) => row.includes("<td"));
  for (const row of trs) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1]));
    if (cells.length < 5) continue;
    const rank = Number(cells[0]);
    if (!Number.isFinite(rank) || !cells[1]) continue;
    let topic = cells[1];
    let desk = deskSlug;
    let region = "";
    let status = "";
    let viewsText = "";
    if (cells.length >= 7) {
      desk = cells[2];
      region = cells[3];
      status = cells[4];
      viewsText = cells[5];
    } else {
      region = cells[2];
      status = cells[3];
      viewsText = cells[4];
    }
    const views = parseCount(viewsText);
    rows.push({
      rank,
      topic: plainText(topic),
      desk: plainText(desk || deskSlug || "overall"),
      region: plainText(region),
      status: plainText(status),
      views_per_hour: views,
      views_text: plainText(viewsText),
      page_url: pageUrl,
    });
  }
  return rows;
}

/** JSON-LD ItemList fallback: [{position, name}] for pages where the table changes. */
export function parseVirloLd(html) {
  const out = [];
  for (const match of String(html ?? "").matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(match[1]);
      const graph = Array.isArray(data) ? data : Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
      for (const node of graph) {
        if (node?.["@type"] === "ItemList" && Array.isArray(node.itemListElement)) {
          for (const item of node.itemListElement) {
            if (item?.name) out.push({ rank: Number(item.position) || out.length + 1, topic: plainText(item.name) });
          }
        }
      }
    } catch {
      /* a broken JSON-LD block is skipped */
    }
  }
  return out;
}

export function parseGoogleTrendsRss(xml) {
  const out = [];
  const items = [...String(xml ?? "").matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  for (const item of items) {
    const pick = (tag) => {
      const m = item.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
      return m ? stripTags(m[1]) : "";
    };
    const title = pick("title");
    if (!title) continue;
    const news = [...item.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/g)].map((m) => ({
      title: stripTags((m[1].match(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/) || [])[1] || ""),
      url: stripTags((m[1].match(/<ht:news_item_url>([\s\S]*?)<\/ht:news_item_url>/) || [])[1] || ""),
    })).filter((n) => n.title);
    const traffic = pick("ht:approx_traffic");
    out.push({
      rank: out.length + 1,
      topic: plainText(title),
      approx_traffic: traffic,
      approx_traffic_num: parseCount(traffic.replace(/\+/g, "")),
      pub_date: pick("pubDate"),
      news,
      url: "https://trends.google.com/trending/rss?geo=US",
    });
  }
  return out;
}

export function parseWikimediaTop(json) {
  const articles = json?.items?.[0]?.articles || [];
  const out = [];
  for (const row of articles) {
    const raw = String(row.article || "");
    if (!raw || /^(Main_Page|Special:|Wikipedia:|Portal:|Help:|Talk:|User:|File:|Category:|Template:|Module:|Draft:|Book:)/.test(raw)) continue;
    const title = plainText(raw.replace(/_/g, " "));
    if (!title) continue;
    out.push({
      rank: out.length + 1,
      topic: title,
      views: Number(row.views) || 0,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(raw)}`,
      day: `${json.items[0].year}-${String(json.items[0].month).padStart(2, "0")}-${String(json.items[0].day).padStart(2, "0")}`,
      source_url: "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access",
    });
    if (out.length >= 25) break;
  }
  return out;
}

export function parseHackerNews(items) {
  return (items || []).filter((item) => item && item.title).map((item, i) => ({
    rank: i + 1,
    topic: plainText(item.title),
    score: Number(item.score) || 0,
    comments: Number(item.descendants) || 0,
    url: item.url || `https://news.ycombinator.com/item?id=${item.id}`,
    hn_url: `https://news.ycombinator.com/item?id=${item.id}`,
    source_url: "https://hacker-news.firebaseio.com/v0/topstories.json",
  }));
}

export function parseYouTubeSearchHtml(html, query) {
  const out = [];
  const text = String(html ?? "");
  const parts = text.split('"videoRenderer":{').slice(1);
  for (const part of parts) {
    if (out.length >= 8) break;
    const chunk = part.slice(0, 3500);
    const id = (chunk.match(/^"videoId":"([^"]+)"/) || [])[1];
    if (!id) continue;
    const titleMatch = chunk.match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    if (!titleMatch) continue;
    const title = plainText(stripTags(titleMatch[1].replace(/\\u0026/g, "&").replace(/\\"/g, '"')));
    const owner = chunk.match(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
    const views = chunk.match(/"viewCountText":\{"simpleText":"([^"]+)"/);
    const published = chunk.match(/"publishedTimeText":\{"simpleText":"([^"]+)"/);
    const length = chunk.match(/"lengthText":\{[^}]*"simpleText":"([^"]+)"/);
    out.push({
      video_id: id,
      title,
      channel: owner ? plainText(owner[1]) : "",
      views_text: views ? plainText(views[1]) : "",
      views: views ? parseCount(views[1]) : null,
      published_text: published ? plainText(published[1]) : "",
      duration: length ? plainText(length[1]) : "",
      query: plainText(query),
      url: `https://www.youtube.com/watch?v=${id}`,
      search_url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    });
  }
  return out;
}

export function parseDailymotion(json) {
  return (json?.list || []).map((row, i) => ({
    rank: i + 1,
    id: row.id,
    topic: plainText(row.title),
    views: Number(row.views_total) || 0,
    owner: plainText(row["owner.screenname"] || row.owner || ""),
    created_time: row.created_time || null,
    url: row.url || `https://www.dailymotion.com/video/${row.id}`,
  }));
}

export function parseOdysee(json) {
  return (json?.result?.items || []).map((row, i) => ({
    rank: i + 1,
    claim_id: row.claim_id,
    topic: plainText(row.value?.title || row.name || ""),
    channel: plainText(row.signing_channel?.value?.title || ""),
    url: `https://odysee.com/${row.name}:${row.claim_id}`,
    source_url: "https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search",
  }));
}

/** Put one item in one of the cross-topic desks. */
export function categorize(topic, desk = "") {
  const text = `${topic} ${desk}`;
  const d = String(desk || "").toLowerCase();
  if (CATEGORY_WORDS.seasonal.test(text)) return "seasonal";
  if (d === "sports") return "sports";
  if (d === "politics") return "politics";
  if (d === "news") return "news";
  if (d === "pop culture" || d === "pop-culture" || d === "entertainment") return "entertainment";
  if (d === "memes" || d === "viral") return "viral";
  if (d === "gaming-tech" || d === "gaming & tech") return CATEGORY_WORDS.gaming.test(topic) ? "gaming" : "tech";
  if (d === "lifestyle") return CATEGORY_WORDS.viral.test(text) && !CATEGORY_WORDS.news.test(text) ? "viral" : "lifestyle";
  if (CATEGORY_WORDS.gaming.test(text)) return "gaming";
  if (CATEGORY_WORDS.tech.test(text)) return "tech";
  if (CATEGORY_WORDS.sports.test(text)) return "sports";
  if (CATEGORY_WORDS.entertainment.test(text)) return "entertainment";
  if (CATEGORY_WORDS.politics.test(text)) return "politics";
  if (CATEGORY_WORDS.seasonal.test(text)) return "seasonal";
  if (CATEGORY_WORDS.viral.test(text)) return "viral";
  if (CATEGORY_WORDS.news.test(text)) return "news";
  return KNOWN_DESK[d] || "news";
}

const STOP = new Set(["the", "and", "for", "from", "with", "that", "this", "into", "over", "after", "about", "today", "new", "says", "said", "will", "are", "was", "has", "have", "its", "his", "her", "their", "how", "why", "what", "reception", "chatter", "hype", "around", "goes", "viral", "discussion", "debate", "shift", "memes", "moment", "moments"]);
export function topicTokens(topic) {
  return plainText(topic).toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w));
}

/** Subject hashtags: CamelCase phrase (top 3 words) + individual words >= 4 letters + category. */
export function hashtagsForTopic(topic, category = "news") {
  const tokens = topicTokens(topic);
  const out = [];
  const add = (t) => {
    const clean = String(t || "").replace(/^#+/, "").replace(/[^A-Za-z0-9]/g, "");
    if (clean.length < 2 || clean.length > 25) return;
    if (out.some((x) => x.toLowerCase() === clean.toLowerCase())) return;
    out.push(clean);
  };
  const unique = [...new Set(tokens)];
  if (unique.length >= 2) add(unique.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(""));
  for (const w of unique) {
    if (w.length >= 4) add(w[0].toUpperCase() + w.slice(1));
  }
  const cat = { gaming: "Gaming", news: "News", tech: "Tech", sports: "Sports", entertainment: "Entertainment", seasonal: "Season", viral: "Viral", politics: "Politics", lifestyle: "Lifestyle" }[category] || "Trending";
  add(cat);
  add("Trending");
  return out.slice(0, 8);
}

const getText = async (url, opts = {}) => {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Accept: "*/*", ...(opts.headers || {}) },
        signal: AbortSignal.timeout(opts.timeout || 22000),
        ...(opts.body ? { method: "POST", body: opts.body } : {}),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return text;
    } catch (err) {
      lastError = err;
      if (attempt < 2) await new Promise((done) => setTimeout(done, 700 * (attempt + 1)));
    }
  }
  throw lastError;
};

/** Pull every source. Any failing source is recorded, not fatal. */
export async function pullRadar({ day, fetchImpl = null } = {}) {
  const get = fetchImpl || getText;
  const now = new Date().toISOString();
  const today = day || now.slice(0, 10);
  const sources = {};
  const platforms = {
    virlo: { status: "failed", url: "https://virlo.ai/trending", note: "TikTok + Instagram public trend proxy: views an hour by desk", items: [] },
    youtube: { status: "failed", url: "https://www.youtube.com/results", note: "public search HTML video results for today's top topics", items: [] },
    google_trends: { status: "failed", url: "https://trends.google.com/trending/rss?geo=US", items: [] },
    wikipedia: { status: "failed", url: "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access", items: [] },
    hackernews: { status: "failed", url: "https://hacker-news.firebaseio.com/v0/topstories.json", items: [] },
    dailymotion: { status: "failed", url: "https://api.dailymotion.com/videos", items: [] },
    odysee: { status: "failed", url: "https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search", items: [] },
    tiktok: { status: "proxy", url: "https://www.tiktok.com/explore", note: "direct site is a login wall (no keyless public trend API); virlo rows are the free public TikTok/Instagram proxy", items: [] },
    rumble: { status: "proxy", url: "https://rumble.com/", note: "direct site returns a Cloudflare challenge; google_trends + virlo memes/viral rows are the free proxy", items: [] },
  };

  // ---- Virlo (TikTok/Instagram views an hour) -----------------------------
  const virloRows = [];
  const virloErrors = [];
  for (const [slug, desk] of CATEGORY_PAGES) {
    const url = slug ? `https://virlo.ai/trending/${slug}` : "https://virlo.ai/trending";
    try {
      const html = await get(url);
      let rows = parseVirloTable(html, desk, url);
      if (!rows.length) rows = parseVirloLd(html).map((row) => ({ ...row, desk: desk || "overall", region: "", status: "", views_per_hour: null, views_text: "", page_url: url }));
      for (const row of rows) virloRows.push({ ...row, desk_slug: slug || "overall" });
    } catch (err) {
      virloErrors.push(`${url}: ${String(err.message || err).slice(0, 160)}`);
    }
  }
  const seenVirlo = new Map();
  for (const row of virloRows) {
    const key = row.topic.toLowerCase();
    if (!key) continue;
    const existing = seenVirlo.get(key);
    if (!existing) seenVirlo.set(key, row);
    else {
      if ((row.views_per_hour || 0) > (existing.views_per_hour || 0)) existing.views_per_hour = row.views_per_hour;
      if (existing.desk === "overall" && row.desk !== "overall") existing.desk = row.desk;
      existing.sources = [...new Set([...(existing.sources || [existing.page_url]), row.page_url])];
    }
  }
  const virlo = [...seenVirlo.values()].map((row) => ({
    ...row,
    category: categorize(row.topic, row.desk),
    hashtags: hashtagsForTopic(row.topic, categorize(row.topic, row.desk)),
    evidence_url: row.page_url,
  })).sort((a, b) => (b.views_per_hour || 0) - (a.views_per_hour || 0) || a.rank - b.rank);
  platforms.virlo.items = virlo;
  platforms.virlo.status = virlo.length ? (virloErrors.length ? "partial" : "ok") : "failed";
  if (virloErrors.length) platforms.virlo.errors = virloErrors;
  platforms.tiktok.items = virlo.slice(0, 20);
  sources.virlo = { ok: virlo.length > 0, rows: virlo.length, errors: virloErrors };

  // ---- Google Trends RSS ---------------------------------------------------
  try {
    const xml = await get("https://trends.google.com/trending/rss?geo=US");
    const rows = parseGoogleTrendsRss(xml);
    platforms.google_trends.items = rows.map((row) => ({ ...row, category: categorize(row.topic, ""), hashtags: hashtagsForTopic(row.topic, categorize(row.topic, "")) }));
    platforms.google_trends.status = rows.length ? "ok" : "empty";
    sources.google_trends = { ok: rows.length > 0, rows: rows.length };
  } catch (err) {
    platforms.google_trends.error = String(err.message || err).slice(0, 200);
    sources.google_trends = { ok: false, error: platforms.google_trends.error };
  }

  // ---- Wikipedia top pageviews (yesterday's complete day) ------------------
  try {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${y}/${m}/${dd}`;
    const data = JSON.parse(await get(url));
    const rows = parseWikimediaTop(data);
    platforms.wikipedia.items = rows.map((row) => ({ ...row, category: categorize(row.topic, ""), hashtags: hashtagsForTopic(row.topic, categorize(row.topic, "")) }));
    platforms.wikipedia.url = url;
    platforms.wikipedia.status = rows.length ? "ok" : "empty";
    sources.wikipedia = { ok: rows.length > 0, rows: rows.length, day: `${y}-${m}-${dd}` };
  } catch (err) {
    platforms.wikipedia.error = String(err.message || err).slice(0, 200);
    sources.wikipedia = { ok: false, error: platforms.wikipedia.error };
  }

  // ---- Hacker News top stories --------------------------------------------
  try {
    const ids = JSON.parse(await get("https://hacker-news.firebaseio.com/v0/topstories.json"));
    const topIds = Array.isArray(ids) ? ids.slice(0, 12) : [];
    const items = await Promise.all(topIds.map(async (id) => {
      try {
        return JSON.parse(await get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`));
      } catch {
        return null;
      }
    }));
    const rows = parseHackerNews(items);
    platforms.hackernews.items = rows.map((row) => ({ ...row, category: categorize(row.topic, ""), hashtags: hashtagsForTopic(row.topic, categorize(row.topic, "")) }));
    platforms.hackernews.status = rows.length ? "ok" : "empty";
    sources.hackernews = { ok: rows.length > 0, rows: rows.length };
  } catch (err) {
    platforms.hackernews.error = String(err.message || err).slice(0, 200);
    sources.hackernews = { ok: false, error: platforms.hackernews.error };
  }

  // ---- YouTube search for today's top topics ------------------------------
  const ytQueries = [];
  for (const row of [...virlo.slice(0, 4), ...platforms.google_trends.items.slice(0, 2)]) {
    if (row.topic && !ytQueries.some((q) => q.toLowerCase() === row.topic.toLowerCase())) ytQueries.push(row.topic);
  }
  for (const q of ["trending news today", "viral moments today", "sports highlights today", "tech news today"]) if (ytQueries.length < 7) ytQueries.push(q);
  const ytItems = [];
  const ytErrors = [];
  for (const query of ytQueries.slice(0, 6)) {
    try {
      const html = await get(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%253D%253D`);
      const rows = parseYouTubeSearchHtml(html, query);
      for (const row of rows.slice(0, 4)) ytItems.push({ ...row, category: categorize(`${query} ${row.title}`, ""), hashtags: hashtagsForTopic(query, categorize(query, "")) });
    } catch (err) {
      ytErrors.push(`${query}: ${String(err.message || err).slice(0, 120)}`);
    }
  }
  platforms.youtube.items = ytItems;
  platforms.youtube.status = ytItems.length ? (ytErrors.length ? "partial" : "ok") : "failed";
  if (ytErrors.length) platforms.youtube.errors = ytErrors;
  sources.youtube = { ok: ytItems.length > 0, rows: ytItems.length, queries: ytQueries.slice(0, 6), errors: ytErrors };

  // ---- Dailymotion search for top topic queries ---------------------------
  const dmQueries = [...new Set([...virlo.slice(0, 2).map((r) => r.topic), ...platforms.google_trends.items.slice(0, 2).map((r) => r.topic)])].slice(0, 3);
  const dmItems = [];
  const dmErrors = [];
  for (const query of dmQueries) {
    try {
      const fields = "id,title,views_total,url,created_time,owner.screenname";
      const json = JSON.parse(await get(`https://api.dailymotion.com/videos?search=${encodeURIComponent(query)}&fields=${fields}&sort=visited&limit=5`));
      for (const row of parseDailymotion(json)) dmItems.push({ ...row, query, category: categorize(query, ""), hashtags: hashtagsForTopic(query, categorize(query, "")) });
    } catch (err) {
      dmErrors.push(`${query}: ${String(err.message || err).slice(0, 120)}`);
    }
  }
  platforms.dailymotion.items = dmItems;
  platforms.dailymotion.status = dmItems.length ? (dmErrors.length ? "partial" : "ok") : "failed";
  if (dmErrors.length) platforms.dailymotion.errors = dmErrors;
  sources.dailymotion = { ok: dmItems.length > 0, rows: dmItems.length, queries: dmQueries, errors: dmErrors };

  // ---- Odysee trending ----------------------------------------------------
  try {
    const body = JSON.stringify({ method: "claim_search", params: { order_by: "trending_group", page: 1, page_size: 8, has_source: true, claim_type: ["stream"] } });
    const json = JSON.parse(await get("https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search", { body, headers: { "Content-Type": "application/json" } }));
    const rows = parseOdysee(json);
    platforms.odysee.items = rows.map((row) => ({ ...row, category: categorize(row.topic, ""), hashtags: hashtagsForTopic(row.topic, categorize(row.topic, "")) }));
    platforms.odysee.status = rows.length ? "ok" : "empty";
    sources.odysee = { ok: rows.length > 0, rows: rows.length };
  } catch (err) {
    platforms.odysee.error = String(err.message || err).slice(0, 200);
    sources.odysee = { ok: false, error: platforms.odysee.error };
  }

  platforms.rumble.items = [...platforms.google_trends.items.slice(0, 8), ...platforms.virlo.items.filter((r) => ["viral", "seasonal"].includes(r.category)).slice(0, 6)];

  // ---- Topic picks across desks -------------------------------------------
  const buckets = {};
  const addCandidate = (category, item) => {
    if (!category || !item.topic) return;
    if (!buckets[category]) buckets[category] = [];
    buckets[category].push(item);
  };
  for (const row of virlo) {
    addCandidate(row.category, {
      topic: row.topic,
      category: row.category,
      source: "virlo",
      score: Number(row.views_per_hour) || 0,
      metric: `${row.views_text || "n/a"} views an hour on TikTok/Instagram (Virlo)`,
      evidence: { source: "virlo", url: row.evidence_url, desk: row.desk, region: row.region, status: row.status },
      hashtags: row.hashtags,
    });
  }
  for (const row of platforms.google_trends.items) {
    addCandidate(row.category, {
      topic: row.topic,
      category: row.category,
      source: "google_trends",
      score: (Number(row.approx_traffic_num) || 0) * 3,
      metric: `${row.approx_traffic || "n/a"} searches (Google Trends US, ${row.pub_date || today})`,
      evidence: { source: "google_trends", url: row.url, news: row.news?.slice(0, 2) || [] },
      hashtags: row.hashtags,
    });
  }
  for (const row of platforms.wikipedia.items) {
    addCandidate(row.category, {
      topic: row.topic,
      category: row.category,
      source: "wikipedia",
      score: Math.round((Number(row.views) || 0) / 20),
      metric: `${Number(row.views || 0).toLocaleString("en-US")} pageviews on ${row.day} (English Wikipedia top)`,
      evidence: { source: "wikipedia", url: row.url, source_url: row.source_url, day: row.day },
      hashtags: row.hashtags,
    });
  }
  for (const row of platforms.hackernews.items) {
    addCandidate(row.category, {
      topic: row.topic,
      category: row.category,
      source: "hackernews",
      score: (Number(row.score) || 0) * 10,
      metric: `${row.score} points, ${row.comments} comments on Hacker News Today`,
      evidence: { source: "hackernews", url: row.hn_url, link: row.url },
      hashtags: row.hashtags,
    });
  }
  // Add YouTube/Dailymotion demand as a boost signal to existing topic rows.
  const tokenize = (text) => new Set(topicTokens(text));
  const boost = (topic, source, url, metric) => {
    const a = tokenize(topic);
    if (!a.size) return;
    for (const rows of Object.values(buckets)) {
      for (const row of rows) {
        const b = tokenize(row.topic);
        let common = 0;
        for (const t of a) if (b.has(t)) common += 1;
        if (common >= 1 && common / Math.min(a.size, b.size) >= 0.5) {
          row.cross_signals = row.cross_signals || [];
          if (!row.cross_signals.some((s) => s.source === source && s.url === url)) row.cross_signals.push({ source, url, metric });
          row.score = Math.round(row.score * 1.15);
        }
      }
    }
  };
  for (const row of ytItems.slice(0, 12)) boost(row.query, "youtube", row.url, `${row.views_text || "n/a"} on YouTube`);
  for (const row of dmItems) boost(row.query, "dailymotion", row.url, `${Number(row.views || 0).toLocaleString("en-US")} views on Dailymotion`);

  const CATEGORY_ORDER = ["news", "tech", "sports", "entertainment", "viral", "seasonal", "politics", "lifestyle", "gaming"];
  const picks = [];
  for (const category of CATEGORY_ORDER) {
    const rows = (buckets[category] || []).sort((a, b) => b.score - a.score);
    if (!rows.length) continue;
    const best = rows[0];
    picks.push({
      rank: picks.length + 1,
      topic: best.topic,
      category,
      source: best.source,
      score: best.score,
      metric: best.metric,
      evidence: best.evidence,
      cross_signals: best.cross_signals || [],
      hashtags: best.hashtags,
      keywords: [...new Set(topicTokens(best.topic))].slice(0, 8),
      copyright_rule: "licence-clear source (CC BY/CC BY-SA/CC0/public domain or credited Twitch highlight), attribution in credits.txt and description, genuinely transformative edit (3 s hook, tight beat cuts, speed/zoom/pan, colour grade, original score/SFX, burned beat-timed captions), each source window used once, no reused-content pattern",
      media_plan: category === "gaming" ? "prepared Twitch pool via loop/pool.mjs" : "Wikimedia Commons / public-domain video pool via stream/commons.mjs (or other licence-clear prepared footage)",
    });
  }
  const topics = {};
  for (const category of CATEGORY_ORDER) topics[category] = (buckets[category] || []).sort((a, b) => b.score - a.score).slice(0, 8).map(({ topic, category: c, source, score, metric, evidence, hashtags, cross_signals }) => ({ topic, category: c, source, score, metric, evidence, hashtags, cross_signals: cross_signals || [] }));
  const blockers = [];
  if (platforms.tiktok.status === "proxy") blockers.push({ platform: "tiktok", url: "https://www.tiktok.com/explore", reason: "login wall for keyless public access; Virlo TikTok/Instagram public trend table is the proxy" });
  if (platforms.rumble.status === "proxy") blockers.push({ platform: "rumble", url: "https://rumble.com/", reason: "Cloudflare challenge on public pages; Google Trends + Virlo memes/viral are the proxy" });

  return {
    version: 1,
    day: today,
    fetched_at: now,
    purpose: "Daily real trends per platform, free keyless sources, across news/tech/sports/entertainment/viral/seasonal/politics/lifestyle/gaming. Read by loop/auto.mjs before every run and by loop/platform-meta.mjs for hashtags and trend lines.",
    sources,
    platforms,
    topics,
    picks,
    blockers,
    next_step: "Pick the highest-scoring non-gaming trend that has a prepared licence-clear pool (stream/commons.mjs); build with loop/pool.mjs or stream/commons.mjs; edit with stream/edit.mjs under VIDEO-STUDIO-LAW.",
  };
}

const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const day = flag("day", new Date().toISOString().slice(0, 10));
  const out = resolve(ROOT, flag("out", join("stream", "trends", `radar-${day}.json`)));
  const radar = await pullRadar({ day });
  const okPlatforms = Object.values(radar.platforms).filter((p) => ["ok", "partial", "proxy"].includes(p.status)).length;
  if (okPlatforms === 0) {
    console.error("RADAR_FAILED: every source failed");
    process.exit(2);
  }
  if (!argv.includes("--no-write")) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(radar, null, 2)}\n`);
    try {
      writeFileSync(join(dirname(out), "radar.json"), `${JSON.stringify(radar, null, 2)}\n`);
    } catch {
      /* the dated file is the record; radar.json is a convenience copy */
    }
  }
  if (!argv.includes("--quiet")) {
    console.log(`RADAR ${radar.day}: ${radar.picks.length} topic picks, ${Object.values(radar.platforms).filter((p) => p.status === "ok").length} platform sources ok`);
    for (const p of radar.picks) console.log(`  ${p.category.padEnd(13)} ${p.topic} — ${p.metric}`);
    for (const b of radar.blockers) console.log(`  blocked ${b.platform}: ${b.reason}`);
    console.log(`  written ${out}`);
  }
}
