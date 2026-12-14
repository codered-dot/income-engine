/**
 * Trend supply, from free public endpoints only.
 *
 * Master's rule: the engine must never run short of a subject, and it may not
 * spend a cent or need a paid API key to find one. So this file reads as many
 * free, keyless signals as it can, all at once, and returns one merged list:
 *
 *   { topic, source, evidenceUrl, views, checkedAt }
 *
 * Providers, and what each is actually good at:
 *   piped        YouTube trending, per region, through a public Piped instance.
 *                This is the free stand-in for the YouTube trending page, which
 *                serves an empty shell to server addresses. It carries view
 *                counts, so a subject arrives with demand attached.
 *   trends       Google Trends daily searches per country (RSS, no key).
 *   onthisday    Wikimedia feed: what happened on this date, a real hook even on
 *                a slow news day.
 *   hackernews   Hacker News front page: tech subjects with a real audience.
 *   tiktok       TikTok oEmbed for a given public video URL (metadata only: the
 *                caption and the author). It turns a clip into a subject; it is
 *                never used to download someone else's video.
 *
 *   node loop/supply.mjs [--limit 40] [--region US,GB,DE] [--json]
 *
 * A provider may fail: a dead instance, a block, a timeout. That is one empty
 * slot, not an error. Exit 0 whenever anything came back at all.
 */
import { setTimeout as sleep } from "node:timers/promises";
import { execFileSync } from "node:child_process";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : fallback;
};

const limit = Number(arg("limit", "40")) || 40;
const regions = arg("region", "US,GB,DE").split(",").map((r) => r.trim()).filter(Boolean);

const clean = (text) =>
  String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

async function get(url, options = {}) {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "*/*", ...(options.headers || {}) },
      signal: AbortSignal.timeout(options.timeout || 20_000),
    });
    if (!res.ok) return null;
    return res;
  } catch {
    return null;
  }
}

// --- one URL in, one subject out, through yt-dlp ------------------------------
// yt-dlp is the free ready-made scraper Master asked for: it reads the public
// metadata of a TikTok, Instagram, Twitch or YouTube link without a key and
// without an account. This mode only reads metadata (title, author, views,
// duration); it never downloads the video, because the footage we publish has to
// be licence-clear and someone else's clip is not.
const YTDLP = process.env.YTDLP_BIN || "yt-dlp";

function ytDlpSubject(url) {
  const raw = execFileSync(
    YTDLP,
    ["--dump-single-json", "--no-warnings", "--no-playlist", "--skip-download", url],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 60_000 },
  );
  const json = JSON.parse(raw);
  const title = clean(json.title || json.description || "");
  if (!title) return null;
  return {
    topic: title.slice(0, 120),
    source: `yt-dlp:${json.extractor_key || json.extractor || "unknown"}`,
    evidenceUrl: json.webpage_url || url,
    views: Number(json.view_count) || 0,
    checkedAt: new Date().toISOString(),
    author: json.uploader || json.channel || "",
    seconds: Number(json.duration) || 0,
    uploadedOn: json.upload_date ? `${json.upload_date.slice(0,4)}-${json.upload_date.slice(4,6)}-${json.upload_date.slice(6,8)}` : "",
  };
}

const singleUrl = arg("url");
if (singleUrl) {
  let item = null;
  try {
    item = ytDlpSubject(singleUrl);
  } catch (err) {
    console.error(`[supply] yt-dlp could not read ${singleUrl}: ${String(err.message || err).slice(0, 160)}`);
  }
  if (!item) process.exit(1);
  console.log(JSON.stringify({ at: new Date().toISOString(), items: [item] }, null, 2));
  process.exit(0);
}

// --- YouTube trending through public Piped instances --------------------------
const PIPED = [
  "https://api.piped.private.coffee",
  "https://pipedapi.drgns.space",
  "https://pipedapi.ducks.party",
  "https://api.piped.projectsegfau.lt",
];

async function pipedTrending(region) {
  for (const host of PIPED) {
    const res = await get(`${host}/trending?region=${encodeURIComponent(region)}`, { timeout: 18_000 });
    if (!res) continue;
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows) || !rows.length) continue;
    return rows.slice(0, 25).map((row) => ({
      topic: clean(row.title),
      source: "piped-trending",
      evidenceUrl: row.url ? `https://www.youtube.com${row.url}` : `${host}/trending?region=${region}`,
      views: Number(row.views) || 0,
      checkedAt: new Date().toISOString(),
      region,
    }));
  }
  return [];
}

// --- Google Trends daily searches --------------------------------------------
async function googleTrends(geo) {
  const res = await get(`https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`);
  if (!res) return [];
  const xml = await res.text();
  const items = xml.split("<item>").slice(1);
  const out = [];
  for (const item of items) {
    const title = clean((item.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
    if (!title) continue;
    const link = clean((item.match(/<link>([\s\S]*?)<\/link>/) || [])[1]);
    const traffic = clean((item.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/) || [])[1]);
    out.push({
      topic: title,
      source: "google-trends",
      evidenceUrl: link || `https://trends.google.com/trending/rss?geo=${geo}`,
      views: Number(String(traffic).replace(/[^0-9]/g, "")) || 0,
      checkedAt: new Date().toISOString(),
      region: geo,
    });
  }
  return out.slice(0, 25);
}

// --- What happened on this date ----------------------------------------------
async function onThisDay() {
  const now = new Date();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const url = `https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/selected/${mm}/${dd}`;
  const res = await get(url);
  if (!res) return [];
  const json = await res.json().catch(() => ({}));
  const out = [];
  for (const event of json.selected || []) {
    const text = clean(event.text);
    if (!text) continue;
    for (const page of event.pages || []) {
      const topic = clean(String(page.title || "").replace(/_/g, " "));
      if (!topic) continue;
      out.push({
        topic,
        source: "onthisday",
        evidenceUrl: url,
        views: 0,
        checkedAt: new Date().toISOString(),
        hook: text.slice(0, 200),
        year: event.year || null,
      });
      break;
    }
  }
  return out.slice(0, 30);
}

// --- Hacker News front page ---------------------------------------------------
async function hackerNews() {
  const top = await get("https://hacker-news.firebaseio.com/v0/topstories.json");
  if (!top) return [];
  const ids = await top.json().catch(() => []);
  const out = [];
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 12)) {
    const item = await get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
    if (!item) continue;
    const story = await item.json().catch(() => null);
    if (!story?.title) continue;
    out.push({
      topic: clean(story.title),
      source: "hackernews",
      evidenceUrl: story.url || `https://news.ycombinator.com/item?id=${id}`,
      views: Number(story.score) * 100 || 0,
      checkedAt: new Date().toISOString(),
    });
  }
  return out;
}

// --- TikTok: metadata for a public URL, nothing downloaded --------------------
export async function tiktokMeta(url) {
  const res = await get(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
  if (!res) return null;
  const json = await res.json().catch(() => null);
  if (!json?.title) return null;
  return {
    topic: clean(json.title),
    source: "tiktok-oembed",
    evidenceUrl: url,
    views: 0,
    checkedAt: new Date().toISOString(),
    author: json.author_name || "",
  };
}

// --- merge -------------------------------------------------------------------
const mergeKey = (topic) => clean(topic).toLowerCase().replace(/[^a-z0-9 ]/g, "").slice(0, 70);

function merge(all) {
  const byKey = new Map();
  for (const item of all) {
    if (!item.topic || item.topic.length < 4) continue;
    const key = mergeKey(item.topic);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...item, sources: [item.source] });
      continue;
    }
    existing.sources.push(item.source);
    existing.views = Math.max(existing.views || 0, item.views || 0);
    if (!existing.hook && item.hook) existing.hook = item.hook;
  }
  const merged = [...byKey.values()];
  // A subject two independent providers agree on outranks a loud single one.
  merged.sort((a, b) => b.sources.length - a.sources.length || (b.views || 0) - (a.views || 0));
  return merged;
}

const providers = [
  ["piped", () => Promise.all(regions.map(pipedTrending)).then((rows) => rows.flat())],
  ["trends", () => Promise.all(regions.map(googleTrends)).then((rows) => rows.flat())],
  ["onthisday", onThisDay],
  ["hackernews", hackerNews],
];

const collected = [];
const report = [];
await Promise.all(
  providers.map(async ([name, run]) => {
    const rows = await run().catch(() => []);
    report.push({ provider: name, rows: rows.length });
    collected.push(...rows);
  }),
);
await sleep(50);

const merged = merge(collected).slice(0, limit);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ at: new Date().toISOString(), regions, providers: report, items: merged }, null, 2));
} else {
  for (const item of merged) {
    console.log(`${String(item.views || 0).padStart(9)}  ${item.sources.join("+").padEnd(22)} ${item.topic}`);
  }
  console.error(`[supply] ${merged.length} subjects from ${report.map((r) => `${r.provider}:${r.rows}`).join(" ")}`);
}

process.exit(merged.length ? 0 : 1);
