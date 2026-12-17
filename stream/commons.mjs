#!/usr/bin/env node
/**
 * Licence-clear footage pool from Wikimedia Commons for non-gaming trends.
 *
 *   node stream/commons.mjs --topic "winter storm forecast january 2027" --category seasonal --day 2026-12-17 --list
 *   node stream/commons.mjs --topic "..." --category seasonal --day 2026-12-17 --build
 *
 * Skills Law: own API client and pool builder, no downloaded skills, no paid
 * APIs. Commons is a free, keyless, licence-filtered source. Every clip keeps:
 * title, creator (Artist), licence short name, licence URL, file page, sha256
 * and a note that the episode edit is transformative (3 s hook, tight beat
 * cuts, zoom/pan/speed, colour grade, original score/SFX, burned beat-timed
 * captions, each source window used once).
 *
 * Only CC BY, CC BY-SA, CC0 and public-domain files are accepted; NC and ND
 * licences are refused. Every clip is probed before it enters the pool.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const API = "https://commons.wikimedia.org/w/api.php";
const UA = "income-engine/1.0 (https://github.com/codered-dot/income-engine)";
const MIN_CLIPS = 19;
const LONG_CAPACITY_SECONDS = 620;
const MAX_CLIPS = 40;
const FFMPEG = process.env.FFMPEG ?? (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");
const FFPROBE = process.env.FFPROBE ?? (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");

export const stripHtml = (value) =>
  String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const slugify = (value) =>
  String(value ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** CC BY, CC BY-SA, CC0 and public domain only. NC/ND are refused. */
export function licenceAllowed(shortName, usageTerms = "") {
  const text = `${shortName} ${usageTerms}`.trim();
  if (!text) return false;
  if (/\b(nc|nd|non[- ]?commercial|no[- ]?deriv)/i.test(text)) return false;
  return /\b(cc(0|[- ]?by|[- ]?zero|[- ]?attribution)|public domain|pd|no restrictions)\b/i.test(text);
}

/** Turn one Commons API page into a clip candidate, or null if not a usable HD video. */
export function parseCommonsPage(page) {
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  if (!/^video\//i.test(String(ii.mime || ""))) return null;
  const width = Number(ii.width) || 0;
  const height = Number(ii.height) || 0;
  if (Math.max(width, height) < 1920 || Math.min(width, height) < 1080) return null;
  if (!ii.url || Number(ii.size || 0) > 140 * 1024 * 1024) return null;
  const meta = ii.extmetadata || {};
  const val = (key) => stripHtml(meta[key]?.value ?? "");
  const licence = val("LicenseShortName") || val("UsageTerms") || "";
  const usage = val("UsageTerms");
  if (!licenceAllowed(licence, usage)) return null;
  const name = String(page.title || "").replace(/^File:/i, "");
  if (!name) return null;
  const creator = val("Artist") || val("Credit") || "Wikimedia Commons contributor";
  const title = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").trim();
  return {
    key: `commons-${page.pageid}`,
    file_id: String(page.pageid),
    source: "wikimedia_commons",
    title: title || "Commons video",
    creator: creator.slice(0, 120),
    author: creator.slice(0, 120),
    page: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title || "")}`,
    views: null,
    posted_at: ii.timestamp || new Date().toISOString(),
    licence: licence.slice(0, 120),
    licence_url: val("LicenseUrl") || ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title || "")}`,
    permission_note: "licence-clear Wikimedia Commons file (CC BY / CC BY-SA / CC0 / public domain); attribution kept; episode edit is transformative and each source window is used once",
    checked_at: new Date().toISOString(),
    width,
    height,
    download_url: ii.url,
    source_url: ii.descriptionurl || null,
    mime: ii.mime,
    original_bytes: Number(ii.size) || null,
  };
}

/** Search Commons for HD videos matching one query. */
export async function searchCommons(query, { limit = 40, fetchImpl = fetch } = {}) {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:video`,
    gsrnamespace: "6",
    gsrlimit: String(Math.min(50, Math.max(1, limit))),
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata|timestamp",
    format: "json",
    origin: "*",
  });
  const res = await fetchImpl(`${API}?${params}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`commons API HTTP ${res.status}`);
  const json = await res.json();
  const pages = Object.values(json?.query?.pages || {}).sort((a, b) => Number(a.index || 0) - Number(b.index || 0));
  return pages.map(parseCommonsPage).filter(Boolean);
}

/** Several query forms for one topic: exact topic, then its strongest words. */
export function commonsQueriesFor(topic, keywords = []) {
  const plain = String(topic || "").replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const words = String(plain).toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  const stop = new Set(["forecast", "january", "february", "december", "series", "moment", "moments", "battle", "battles", "debate", "family", "walk", "drops", "event", "premiere", "after", "from", "with"]);
  const strong = [...new Set([...(keywords || []), ...words])].filter((w) => w.length >= 4 && !stop.has(w));
  const queries = [plain];
  if (strong.length >= 2) queries.push(strong.slice(0, 3).join(" "));
  if (strong.length >= 2) queries.push(strong.slice(0, 2).join(" "));
  if (strong.length) queries.push(strong[0]);
  return [...new Set(queries.filter(Boolean))].slice(0, 4);
}

export function probeClip(file) {
  const info = execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", file], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  const data = JSON.parse(info);
  const video = (data.streams || []).find((s) => s.codec_type === "video") || {};
  return {
    seconds: Number(data.format?.duration) || 0,
    width: Number(video.width) || 0,
    height: Number(video.height) || 0,
    has_audio: (data.streams || []).some((s) => s.codec_type === "audio"),
  };
}

async function download(url, dest, fetchImpl = fetch) {
  mkdirSync(dirname(dest), { recursive: true });
  if (existsSync(dest) && statSync(dest).size > 1024) return;
  const res = await fetchImpl(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1024) throw new Error("download was empty");
  writeFileSync(dest, buf);
}

export function commonsCapacity(clips) {
  return Number(clips.reduce((sum, c) => sum + Math.max(0, Number(c.seconds || 0) - 2), 0).toFixed(2));
}

/** Build one licence-clear pool + trend evidence for a non-gaming radar pick. */
export async function buildCommonsPool({
  root = ROOT,
  day = new Date().toISOString().slice(0, 10),
  topic,
  category = "news",
  keywords = [],
  metric = null,
  evidenceUrl = null,
  maxClips = MAX_CLIPS,
  fetchImpl = fetch,
  probe = probeClip,
  ffmpeg = FFMPEG,
  log = () => {},
} = {}) {
  if (!topic) throw new Error("buildCommonsPool needs --topic");
  const slug = slugify(topic).slice(0, 50) || "trend";
  const queries = commonsQueriesFor(topic, keywords);
  const seen = new Map();
  const attempts = [];
  for (const query of queries) {
    try {
      const rows = await searchCommons(query, { limit: 40, fetchImpl });
      attempts.push({ query, returned: rows.length });
      for (const row of rows) if (!seen.has(row.key)) seen.set(row.key, { ...row, query });
    } catch (err) {
      attempts.push({ query, error: String(err.message || err).slice(0, 160) });
    }
  }
  const candidates = [...seen.values()];
  const fresh = [];
  const refused = [];
  const clipDir = join(root, "stream/clips", day, `commons-${slug}`);
  let capacityNow = 0;
  for (const clip of candidates) {
    if (fresh.length >= maxClips) break;
    if (fresh.length >= MIN_CLIPS && capacityNow >= LONG_CAPACITY_SECONDS) break;
    const ext = clip.download_url.toLowerCase().endsWith(".webm") || /webm/i.test(clip.mime) ? "webm" : "ogv";
    const dest = join(clipDir, `${clip.key}.${ext}`);
    try {
      await download(clip.download_url, dest, fetchImpl);
      const info = probe(dest);
      if (!info || info.width < 1080 || info.height < 1080) throw new Error(`not 1080p (${info?.width}x${info?.height})`);
      if (!(info.seconds >= 4)) throw new Error(`too short (${info?.seconds}s)`);
      const sha256 = createHash("sha256").update(readFileSync(dest)).digest("hex");
      fresh.push({
        ...clip,
        path: dest,
        sha256,
        bytes: statSync(dest).size,
        width: info.width,
        height: info.height,
        seconds: Number(info.seconds.toFixed(2)),
        has_audio: Boolean(info.has_audio),
        checked_at: new Date().toISOString(),
      });
      capacityNow = commonsCapacity(fresh);
      log(`  accepted ${clip.key} ${info.width}x${info.height} ${info.seconds.toFixed(1)}s ${clip.licence}`);
    } catch (err) {
      refused.push({ key: clip.key, title: clip.title, why: String(err.message || err).slice(0, 200) });
      log(`  refused ${clip.key}: ${refused[refused.length - 1].why}`);
    }
  }
  const capacity = commonsCapacity(fresh);
  if (fresh.length < MIN_CLIPS || capacity < LONG_CAPACITY_SECONDS) {
    return {
      ok: false,
      reason: "COMMONS_POOL_INSUFFICIENT",
      detail: `${fresh.length} licence-clear 1080p clip(s), ${capacity} s of unique footage; need ${MIN_CLIPS} clips and ${LONG_CAPACITY_SECONDS} s`,
      slug,
      queries: attempts,
      clips: fresh.length,
      capacity,
      refused,
    };
  }
  const poolRel = join("stream/pools", `${day}-${slug}.json`);
  const trendRel = join("stream/trends", `${day}-${slug}-queue-trend.json`);
  const trend = {
    day,
    checked_at: new Date().toISOString(),
    pick: {
      name: topic,
      category,
      source: "wikimedia_commons",
      url: "https://commons.wikimedia.org/wiki/Category:Videos",
      metric: metric || `${fresh.length} licence-clear HD videos on Wikimedia Commons`,
      evidence: [{
        source: "wikimedia_commons",
        url: evidenceUrl || "https://commons.wikimedia.org/wiki/Category:Videos",
        licence: "CC BY / CC BY-SA / CC0 / public domain only",
        checked_at: new Date().toISOString(),
      }],
    },
    evidence: [{
      source: "wikimedia_commons",
      url: evidenceUrl || "https://commons.wikimedia.org/wiki/Category:Videos",
      checked_at: new Date().toISOString(),
    }],
    readers: { wikimedia_commons: { url: `${API}?action=query&generator=search&gsrsearch=${encodeURIComponent(`${topic} filetype:video`)}` } },
    top: [{ name: topic, category, source: "wikimedia_commons" }],
    blocked_sources: [],
  };
  const pool = {
    day,
    slug: `clip-${day}-${slug}`,
    suffix: null,
    subject: { id: null, name: topic, category },
    category,
    game: { id: null, name: topic, twitch_viewers: 0, steam: null },
    trend_path: trendRel,
    checked_at: new Date().toISOString(),
    sources: {
      wikimedia_commons: { clips: fresh.length, candidates: candidates.length, queries: attempts, source: "Commons API filetype:video, HD, CC BY / CC BY-SA / CC0 / PD only" },
      blocked: [],
    },
    clips: fresh,
    refused,
    gate: { ok: true, duplicates: [], fresh: fresh.length, min: MIN_CLIPS, capacity_seconds: capacity, capacity_needed: LONG_CAPACITY_SECONDS },
    attribution: { licence: "Wikimedia Commons files: CC BY, CC BY-SA, CC0 or public domain; creator, licence URL and file page are in credits.txt and the description. Each edit is transformative and each source window is used once." },
    ok: true,
    note: null,
  };
  mkdirSync(join(root, "stream/pools"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, trendRel), `${JSON.stringify(trend, null, 2)}\n`);
  writeFileSync(join(root, poolRel), `${JSON.stringify(pool, null, 2)}\n`);
  return { ok: true, poolPath: join(root, poolRel), poolRel, trendPath: join(root, trendRel), trendRel, slug: pool.slug, game: topic, pool, trend, queries: attempts, capacity };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const flag = (name, fallback = null) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : fallback;
  };
  const topic = flag("topic");
  if (!topic) {
    console.error('usage: node stream/commons.mjs --topic "..." --category seasonal --day 2026-12-17 --list | --build');
    process.exit(1);
  }
  const day = flag("day", new Date().toISOString().slice(0, 10));
  const category = flag("category", "news");
  const keywords = String(flag("keywords", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (argv.includes("--build")) {
    const result = await buildCommonsPool({ root: ROOT, day, topic, category, keywords, log: (line) => console.log(line) });
    if (!result.ok) {
      console.error(`COMMONS_POOL_REFUSED: ${result.detail}`);
      console.log(JSON.stringify({ queries: result.queries, refused: result.refused.slice(0, 10) }, null, 2));
      process.exit(4);
    }
    console.log(`COMMONS_POOL ${result.poolRel}: ${result.pool.clips.length} clips, ${result.capacity} s unique capacity`);
    process.exit(0);
  }
  const seen = new Map();
  for (const query of commonsQueriesFor(topic, keywords)) {
    try {
      const rows = await searchCommons(query, { limit: 30 });
      console.log(`query "${query}": ${rows.length} licence-clear HD video(s)`);
      for (const row of rows) if (!seen.has(row.key)) seen.set(row.key, row);
    } catch (err) {
      console.log(`query "${query}": FAILED ${String(err.message || err).slice(0, 160)}`);
    }
  }
  console.log(`TOTAL ${seen.size} unique licence-clear HD video(s) for "${topic}"`);
  for (const row of [...seen.values()].slice(0, 12)) console.log(`  ${row.key} ${row.width}x${row.height} ${row.licence} — ${row.title} (${row.creator.slice(0, 60)})`);
}
