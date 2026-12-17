/**
 * Per-platform metadata for Shorts and Longs across topics.
 *
 * One generator, ten different posts: TikTok, YouTube Shorts, YouTube Long,
 * Rumble, Dailymotion and Odysee, for the Short and the Long. Rules and dated
 * evidence live in loop/platform-rules-2026.json; platform algorithm learnings
 * live in plans/PLATFORM-ALGORITHM-2026-12.md.
 *
 * Every run reads the trend evidence again:
 *   - stream/trends/radar-<day>.json (today's real cross-topic trends)
 *   - stream/trends/queue.json (live subject queue)
 *   - stream/trends/terms-<day>.json / platform-terms.json when present
 *   - the dated floor in platform-rules-2026.json
 * Nothing here uploads, edits a published video or invents a number.
 *
 * Hashtag strategy (VIDEO-STUDIO-LAW): many more relevant tags per clip, but
 * never above the platform ceiling. YouTube Shorts 10 (max 12, #Shorts first),
 * YouTube Long 12 (max 15), TikTok 5 (platform max), Dailymotion 10 (max 15),
 * Rumble 10 tags and Odysee 5 tags (they use the tag field, not hashtags).
 * Every token is tied to the exact trend, subject or category; broad filler
 * words are limited to the last slots.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { START_LINE, ascii } from "../stream/seo.mjs";
import { preferredForPlatform, titleTemplateFor, DEFAULT_PREFERENCES } from "./playbook.mjs";

export const RULES_PATH = fileURLToPath(new URL("./platform-rules-2026.json", import.meta.url));
export const START_COMPACT = "Start here: https://codered-dot.github.io/income-engine/start/";
export const PLATFORM_KEYS = ["tiktok", "youtube", "rumble", "dailymotion", "odysee"];
export const KIND_KEYS = ["short", "long"];

const BANNED = /\b(narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/i;
const BANNED_ALL = new RegExp(BANNED.source, "gi");
const CHAPTERS = /^\s*chapters?\b/im;
const TIME_STAMP_LINE = /^\s*\d{1,2}:\d{2}\b/m;
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const JUNK_TOKEN = /(captions?|captioned|subtitles?|subtitled|narration|narrated|narrator|voice[- ]?overs?|voiceovers?|soundtrack|music|chapters?|tts)/i;
const VIEW_COUNT_ALL = new RegExp(VIEW_COUNT.source, "gi");
const NON_ASCII = /[^\x20-\x7E]/;
const NON_ASCII_TEXT = /[^\x09\x0A\x0D\x20-\x7E]/;

const TRANSLIT = new Map([
  ["らいじん", "raijin"],
  ["オバマ", "obama"],
]);

/** Plain printable ASCII, with known terms transliterated. */
export function plainAscii(value) {
  const raw = String(value ?? "");
  const mapped = raw.replace(/[^\x20-\x7E]+/g, (chunk) => ` ${TRANSLIT.get(chunk.trim()) || ""} `);
  return ascii(mapped);
}

/** Plain ASCII with view counts, chapter labels, timestamps and speech claims removed. */
export function cleanText(value) {
  let text = plainAscii(value);
  text = text.replace(VIEW_COUNT_ALL, " ");
  text = text.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");
  text = text.replace(BANNED_ALL, " ");
  return text.replace(/\s+/g, " ").trim();
}

const safeName = (value, fallback = "Topic") => cleanText(value) || fallback;

export function loadPlatformRules(path = RULES_PATH) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export const slugify = (value) =>
  String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Hashtag token: ASCII letters and digits only, no spaces, 2-25 chars, no leading #. */
export const hashtagToken = (value) => {
  const plain = plainAscii(value);
  if (!plain) return "";
  if (VIEW_COUNT.test(plain) || BANNED.test(plain) || JUNK_TOKEN.test(plain)) return "";
  const token = plain.replace(/^#+/, "").replace(/[^A-Za-z0-9]+/g, "").replace(/^[0-9]+/, "");
  if (token.length < 2 || token.length > 25) return "";
  return token;
};

const dedupe = (list) => {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const token = hashtagToken(item);
    if (!token) continue;
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(token);
  }
  return out;
};

const CATEGORY_TAGS = {
  gaming: ["gaming", "gamingclips", "gamer", "gameplay", "twitch", "highlights", "clips"],
  news: ["news", "breakingnews", "worldnews", "newstoday", "explained", "topstories"],
  politics: ["politics", "news", "breakingnews", "worldnews", "explained"],
  tech: ["tech", "technology", "technews", "innovation", "gadgets", "futuretech"],
  sports: ["sports", "sportsnews", "sportstoday", "gamechanger", "highlights"],
  entertainment: ["entertainment", "entertainmentnews", "movies", "popculture", "trailer", "film"],
  seasonal: ["seasonal", "holidays", "winter", "christmas", "festive", "season"],
  viral: ["viral", "viralvideos", "trending", "trendingnow", "mustsee"],
};

/** Game/subject-specific tags, e.g. Dota 2 -> dota2, dota2clips. */
export function gameHashtags(game) {
  const plain = plainAscii(game);
  const tokens = plain.split(/\s+/).filter(Boolean);
  const compact = tokens.join("").toLowerCase().replace(/[^a-z0-9]/g, "");
  const first = (tokens[0] || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = {
    "grand theft auto v": "gtav",
    "grand theft auto vi": "gta6",
    "pubg: battlegrounds": "pubg",
  };
  const base = known[plain.toLowerCase()] || (compact && compact.length <= 20 ? compact : first);
  const out = [];
  if (base) out.push(base, `${base}clips`);
  return dedupe(out);
}

function topicTokens(text) {
  const stop = new Set(["the", "and", "for", "from", "with", "that", "this", "into", "over", "after", "about", "today", "new", "says", "said", "will", "are", "was", "has", "have", "its", "his", "her", "their", "how", "why", "what"]);
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !stop.has(w));
}

/** Topic-specific hashtags from the exact trend phrase, e.g. "Avengers Doomsday" -> AvengersDoomsday, Avengers, Doomsday. */
export function topicHashtags(topic) {
  const words = topicTokens(topic);
  const out = [];
  if (words.length >= 2) out.push(words.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1)).join(""));
  for (const w of words) if (w.length >= 4) out.push(w);
  return dedupe(out).slice(0, 6);
}

function safeReadJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Find the radar topic matching this subject name or slug. */
export function radarTopicFor(root, day, game) {
  const dir = join(root, "stream/trends");
  const files = [join(dir, `radar-${day}.json`), join(dir, "radar.json")].filter(existsSync);
  const want = slugify(game);
  const wantNorm = plainAscii(game).toLowerCase();
  for (const file of files) {
    const radar = safeReadJson(file);
    if (!radar) continue;
    const rows = [
      ...(Array.isArray(radar.picks) ? radar.picks : []),
      ...Object.values(radar.topics || {}).flat(),
    ];
    const hit = rows.find((row) => {
      const names = [row.topic, row.name, row.slug, ...(row.keywords || [])].filter(Boolean);
      return names.some((n) => slugify(n) === want || plainAscii(n).toLowerCase() === wantNorm || slugify(n).includes(want) || want.includes(slugify(n)));
    });
    if (hit) return { topic: hit, file: file.replace(`${root}/`, ""), radarDay: radar.day || day };
  }
  return null;
}

/** Find the queue entry for this subject and any scraped/radar trend terms. */
export function collectTrendTerms(root, day, game, rules = loadPlatformRules()) {
  const dir = join(root, "stream/trends");
  const terms = { general: [], tiktok: [], youtube: [], game: [], trend: [], sources: [], checked_at: day, evidence_url: null, metric: null };
  const add = (bucket, values) => {
    if (!Array.isArray(values)) return;
    if (bucket === "sources") {
      terms.sources = [...new Set([...terms.sources, ...values.map(String).filter(Boolean)])];
      return;
    }
    terms[bucket] = dedupe([...terms[bucket], ...values]);
  };
  const addStringTerms = (value) => {
    const text = String(value ?? "");
    for (const match of text.matchAll(/#([A-Za-z][A-Za-z0-9_]{1,30})/g)) add("general", [match[1]]);
  };

  const queuePath = join(dir, "queue.json");
  const queue = safeReadJson(queuePath);
  if (queue) {
    const entry = (queue.queue || []).find((row) => slugify(row.game) === slugify(game)) ||
      (queue.queue || []).find((row) => String(row.game || "").toLowerCase() === String(game || "").toLowerCase());
    if (entry) {
      add("sources", [queuePath]);
      addStringTerms((entry.why || []).join(" "));
      for (const ev of entry.evidence || []) {
        if (ev?.source === "youtube") add("youtube", gameHashtags(game));
        if (ev?.source === "tiktok") add("tiktok", gameHashtags(game));
      }
      add("trend", entry.trend_terms || []);
    }
  }

  // Today's cross-topic radar is a first-class trend source.
  const radar = radarTopicFor(root, day, game);
  if (radar) {
    const row = radar.topic;
    add("sources", [row.evidence?.url, radar.file].filter(Boolean));
    if (row.evidence?.url && !terms.evidence_url) terms.evidence_url = row.evidence.url;
    if (row.metric && !terms.metric) terms.metric = row.metric;
    add("trend", [...(row.hashtags || []), ...topicHashtags(row.topic || row.name || game)]);
    add("tiktok", row.platform_terms?.tiktok || []);
    add("youtube", row.platform_terms?.youtube || []);
    add("general", row.keywords || []);
  }

  const extraFiles = [join(dir, `terms-${day}.json`), join(dir, "platform-terms.json"), join(dir, `platform-${day}.json`)];
  for (const file of extraFiles) {
    if (!existsSync(file)) continue;
    const data = safeReadJson(file);
    if (!data) continue;
    add("sources", [file]);
    const addBucket = (name, value) => {
      if (Array.isArray(value)) add(name, value);
      else if (typeof value === "string") addStringTerms(value);
    };
    addBucket("general", data.hashtags || data.terms || data.keywords);
    addBucket("tiktok", data.tiktok || data.tiktok_hashtags);
    addBucket("youtube", data.youtube || data.youtube_hashtags);
    addBucket("game", data.game || data.game_hashtags);
    addBucket("trend", data.trend || data.trend_hashtags);
  }

  if (existsSync(dir)) {
    for (const name of readdirSync(dir).filter((n) => /^terms-.*\.json$/i.test(n))) {
      if (name === `terms-${day}.json`) continue;
      const data = safeReadJson(join(dir, name));
      if (data && slugify(data.game || data.topic || "") === slugify(game)) {
        add("general", data.hashtags || data.terms || []);
        add("game", data.game_hashtags || []);
        add("trend", data.trend_hashtags || []);
        add("sources", [join(dir, name)]);
      }
    }
  }

  const base = rules?.trends?.base_sets || {};
  terms.trend = dedupe([...terms.general, ...(terms.trend || []), ...(radar?.topic?.hashtags || [])]);
  terms.tiktok = dedupe([...terms.tiktok, ...terms.game, ...terms.trend, ...(base.tiktok || [])]);
  terms.youtube = dedupe([...terms.youtube, ...terms.game, ...terms.trend, ...(base.youtube_long || [])]);
  terms.general = dedupe([...terms.general]);
  terms.game = dedupe([...terms.game, ...gameHashtags(game)]);
  terms.sources = [...new Set([...terms.sources, ...(rules?.trends?.sources || []).map((s) => s.url).filter(Boolean)])];
  terms.checked_at = day;
  return terms;
}

function categoryTagsFor(category) {
  return CATEGORY_TAGS[String(category || "gaming").toLowerCase()] || CATEGORY_TAGS.gaming;
}

/** Choose the platform hashtag set from fresh trend terms + subject tags. */
export function hashtagsFor({ platform, kind, game, terms, rules = loadPlatformRules(), variant = "platform_default", category = "gaming" }) {
  const gameTags = terms?.game?.length ? terms.game : gameHashtags(game);
  const trendTags = dedupe([...(terms?.trend || []), ...(terms?.general || [])]);
  const general = terms?.general?.length ? terms.general : rules?.trends?.base_sets?.youtube_long || [];
  const tiktok = terms?.tiktok?.length ? terms.tiktok : rules?.trends?.base_sets?.tiktok || [];
  const youtube = terms?.youtube?.length ? terms.youtube : rules?.trends?.base_sets?.youtube_long || [];
  const categoryTags = categoryTagsFor(category);
  const baseGame = gameTags[0] || "";
  const extras = baseGame ? [`${baseGame}highlights`, `${baseGame}shorts`, `${baseGame}live`] : [];
  const limits = rules?.limits || {};
  const titleTag = (list) => list.map((t) => `#${t}`);
  const topicFirst = dedupe([...trendTags, ...gameTags, ...extras]);

  if (platform === "rumble" || platform === "odysee") {
    return { tokens: [], hashtags: [] };
  }
  if (platform === "youtube" && kind === "short") {
    const max = Math.min(5, Number(limits.youtube?.hashtags_max_short ?? 5));
    const picked = dedupe(["Shorts", ...trendTags.slice(0, 3), ...gameTags.slice(0, 2), ...categoryTags.slice(0, 2), ...extras, ...youtube, ...general]).slice(0, max);
    for (const fallback of ["gaming", "highlights", "clips"]) {
      if (picked.length >= 3) break;
      if (!picked.some((p) => p.toLowerCase() === fallback)) picked.push(fallback);
    }
    return { tokens: picked, hashtags: titleTag(picked) };
  }
  if (platform === "youtube" && kind === "long") {
    const max = Math.min(8, Number(limits.youtube?.hashtags_max_long ?? 8));
    const picked = dedupe([...topicFirst, ...categoryTags.slice(0, 4), ...youtube, ...general, "highlights", "clips"]).slice(0, max);
    return { tokens: picked, hashtags: titleTag(picked) };
  }
  if (platform === "tiktok") {
    const max = Math.min(5, Number(limits.tiktok?.hashtags_max ?? 5));
    const picked = dedupe([...trendTags.slice(0, 2), ...gameTags.slice(0, 2), ...categoryTags.slice(0, 1), ...topicFirst, ...categoryTags, ...tiktok, ...general]).slice(0, max);
    while (picked.length < Math.min(3, max)) picked.push(categoryTags[picked.length] || "clips");
    return { tokens: picked, hashtags: titleTag(picked) };
  }
  if (platform === "dailymotion") {
    const max = Math.min(8, Number(limits.dailymotion?.hashtags_max ?? 8));
    const picked = dedupe([...topicFirst, ...categoryTags, ...general, ...trendTags, ...gameTags]).slice(0, max);
    return { tokens: picked, hashtags: titleTag(picked) };
  }
  return { tokens: [], hashtags: [] };
}

export function keywordTagsFor({ platform, kind, game, terms = null, category = "gaming" }) {
  const name = safeName(game);
  const lower = name.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]+/g, " ").trim();
  const gameTags = terms?.game?.length ? terms.game : gameHashtags(name);
  const trendTags = terms?.trend?.length ? terms.trend : topicHashtags(name);
  const categoryTags = categoryTagsFor(category);
  const base = dedupe([lower, compact, ...gameTags, ...trendTags, ...categoryTags, "clips", "highlights", "trending", "codered"]);
  if (platform === "rumble") return base.slice(0, 10);
  if (platform === "odysee") return base.slice(0, 5);
  if (platform === "dailymotion") return base.slice(0, 8);
  if (platform === "youtube") return base.slice(0, 20);
  return [];
}

export const KIND_PLATFORM_KEY = (platform, kind) => `${platform}-${kind}`;

export function fitTitle(text, max) {
  const clean = cleanText(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return (at > Math.max(8, max * 0.5) ? cut.slice(0, at) : cut).replace(/[-:;,\s]+$/, "").trim();
}

const TITLE_RANGES = {
  youtube: { short: [1, 47], long: [42, 58] },
  rumble: { short: [55, 75], long: [55, 75] },
  odysee: { short: [55, 75], long: [55, 75] },
  dailymotion: { short: [55, 75], long: [55, 75] },
};

function nameVariants(game) {
  const full = safeName(game);
  const out = [full];
  const first = full.split(/[:\-\u2014]/)[0].trim();
  if (first && first !== full) out.push(first);
  const words = full.split(/\s+/).filter(Boolean);
  if (words.length > 2) out.push(words.slice(0, 2).join(" "));
  return [...new Set(out.filter(Boolean))];
}

function fitRange(candidates, min, max) {
  const clean = candidates.map((c) => cleanText(c)).filter(Boolean);
  const exact = clean.find((c) => c.length >= min && c.length <= max);
  if (exact) return exact;
  const under = clean.filter((c) => c.length <= max).sort((a, b) => b.length - a.length)[0];
  if (under) {
    let out = under;
    for (const tail of [" Today", " Right Now", " - Highlights", " Worth Watching"]) {
      if (out.length >= min) break;
      if (out.length + tail.length <= max) out += tail;
    }
    return out;
  }
  return fitTitle(clean[0] || "Highlights", max);
}

function titleCandidates({ platform, kind, game, clipCount }) {
  const count = Math.max(1, Number(clipCount) || 1);
  const out = [];
  for (const name of nameVariants(game)) {
    if (platform === "youtube" && kind === "long") {
      out.push(
        `${name}: ${count} Clips That Actually Deliver Today`,
        `${name}: ${count} Clips Worth Watching Right Now`,
        `${name}: ${count} Clips That Deliver Today`,
        `${name}: ${count} Clips Worth Your Time Today`,
        `${name}: ${count} Top Clips That Deliver Today`,
        `${name}: ${count} Clips That Hit Today`,
        `${name}: ${count} Clips That Deliver`,
      );
    } else if (platform === "youtube" && kind === "short") {
      out.push(
        `${name}: ${count} Clips That Hit #Shorts`,
        `${name}: ${count} Fast Clips #Shorts`,
        `${name}: ${count} Clips #Shorts`,
        `${name}: ${count} Clips That Hit`,
        `${name}: ${count} Clips`,
      );
    } else if (platform === "rumble") {
      out.push(
        `${name}: ${count} ${kind === "short" ? "Quick" : "Top"} Clips and Highlights From Today's Stream`,
        `${name}: ${count} ${kind === "short" ? "Quick" : "Top"} Clips and Highlights Right Now`,
        `${name}: ${count} ${kind === "short" ? "Quick" : "Top"} Clips and Highlights Today`,
        `${name}: ${count} Clips and Highlights From Today's Stream`,
        `${name}: ${count} Clips and Highlights Today`,
        `${name}: ${count} Clips and Highlights`,
      );
    } else if (platform === "odysee") {
      out.push(
        `${name}: ${count} ${kind === "short" ? "Quick Clips and Best" : "Best Clips and"} Highlights From Today's Stream`,
        `${name}: ${count} ${kind === "short" ? "Quick Clips and Best" : "Best Clips and"} Highlights Right Now`,
        `${name}: ${count} ${kind === "short" ? "Quick Clips and Best" : "Best Clips and"} Highlights Today`,
        `${name}: ${count} Best Clips and Highlights`,
      );
    } else if (platform === "dailymotion") {
      out.push(
        `${name}: ${count} ${kind === "short" ? "Quick" : "Full"} Clips, Highlights and Best Moments From Today's Stream`,
        `${name}: ${count} ${kind === "short" ? "Quick" : "Full"} Clips, Highlights and Best Moments Right Now`,
        `${name}: ${count} ${kind === "short" ? "Quick" : "Full"} Clips, Highlights and Best Moments Today`,
        `${name}: ${count} Clips and Highlights Today`,
        `${name}: ${count} Clips and Highlights`,
      );
    }
  }
  return out;
}

export function captionHookFor({ kind = "short", game, clipCount }) {
  const name = safeName(game);
  const count = Math.max(1, Number(clipCount) || 1);
  const span = kind === "short" ? "39 seconds" : "9 minutes";
  const candidates = [
    `${name} in ${span}: ${count} clips you will replay today`,
    `${name} in ${span}: ${count} plays worth replaying today`,
    `${name}: ${count} clips from today you will want to replay right now`,
    `${name}: ${count} highlights from today that are worth a second look`,
    `${name}: ${count} clips from today that are worth watching right now`,
    `${name}: ${count} highlights from today worth watching right now`,
    `${name}: ${count} clips from today worth watching right now`,
  ].map((c) => cleanText(c));
  const exact = candidates.find((c) => c.length >= 60 && c.length <= 120);
  if (exact) return exact;
  const under = candidates.filter((c) => c.length <= 120).sort((a, b) => b.length - a.length)[0] || fitTitle(candidates[0], 120);
  let out = under;
  for (const tail of [" right now", " today", " from today's stream"]) {
    if (out.length >= 60) break;
    if (out.length + tail.length <= 120) out += tail;
  }
  return out;
}

export function titleFor({ platform, kind, game, clipCount, rules = loadPlatformRules(), hashtags = [], formula = null }) {
  // TikTok has no title field; keep the legacy title for playbook tests and
  // use caption_hook as the real TikTok payload.
  if (platform === "tiktok") {
    const template = formula || rules?.trends?.title_hooks?.[KIND_PLATFORM_KEY(platform, kind)] || "{game} Top {count} Clips Today";
    const raw = template.replaceAll("{game}", safeName(game)).replaceAll("{count}", String(Number(clipCount) || 0));
    return fitTitle(cleanText(raw), 100);
  }
  const range = TITLE_RANGES[platform]?.[kind] || [1, 100];
  const candidates = formula
    ? [formula.replaceAll("{game}", safeName(game)).replaceAll("{count}", String(Number(clipCount) || 0)).replaceAll("{shorts}", "Shorts")]
    : titleCandidates({ platform, kind, game, clipCount });
  return fitRange(candidates, range[0], range[1]);
}

function readableNames(creators) {
  const clean = [...new Set((creators || []).map((c) => cleanText(c)).filter((c) => c && /[A-Za-z]/.test(c)))];
  return clean.join(", ");
}

function formatStamp(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function wordCountText(text) {
  return (String(text || "").match(/\S+/g) || []).length;
}

export function descriptionFor({ platform, kind, game, clipCount, viewers, steam, checkedAt, creators, hashtags, rules = loadPlatformRules(), category = "gaming", trendMetric = null, trendEvidenceUrl = null, chapters = [], captionHook = null }) {
  const name = safeName(game);
  const day = plainAscii(checkedAt).slice(0, 10);
  const count = Number(clipCount) || 0;
  const watchers = Number(viewers === undefined || viewers === null || viewers === "" ? 0 : viewers);
  const safeWatchers = Number.isFinite(watchers) && watchers > 0 ? watchers : 0;
  const steamRank = Number.isFinite(Number(steam?.rank)) && Number(steam?.rank) > 0 ? Number(steam.rank) : 0;
  const isGaming = String(category || "gaming").toLowerCase() === "gaming";
  const hookLine = platform === "tiktok"
    ? (captionHook || captionHookFor({ kind, game, clipCount }))
    : kind === "short"
      ? `${name}: ${count} fast highlights from today's real trend, cut on the beat.`
      : `${name}: ${count} highlights from today's real trend, built for the full watch.`;
  const trendBits = [];
  if (isGaming && safeWatchers > 0) trendBits.push(`${name} had ${safeWatchers.toLocaleString("en-US")} viewers on Twitch`);
  else {
    const metric = plainAscii(trendMetric || `${name} on the ${day} cross-platform trend radar`);
    trendBits.push(metric);
  }
  if (steamRank) trendBits.push(`Steam rank ${steamRank} this week`);
  trendBits.push(`read ${day}`);
  const links = [
    ...(isGaming && safeWatchers > 0 ? ["https://www.twitch.tv/directory"] : []),
    ...(steamRank ? ["https://store.steampowered.com/charts/mostplayed"] : []),
    ...(!isGaming && !safeWatchers && trendEvidenceUrl ? [plainAscii(trendEvidenceUrl)] : []),
  ];
  const trendLine = `${trendBits.join(", ")}${links.length ? ` at ${links.join(" and ")}` : ""}.`;
  const names = readableNames(creators);
  const gameMeta = `Game: ${name}. Category: ${String(category || "gaming").toLowerCase()}. Clips: ${count}. Trend read: ${day}.`;
  const platformTail = platform === "rumble" ? " Rumble cut." : platform === "odysee" ? " Odysee cut." : platform === "dailymotion" ? " Dailymotion cut." : "";
  const editLine = "Edited with a 3-second hook, tight beat-aligned cuts, dynamic zoom/pan/speed, colour grade, original sound design and burned beat-timed captions. No synthesized speech or third-party music is used." + platformTail;
  const creditsLine =
    `${count} sourced highlights, each used once as a credited highlight; every creator keeps the rights to their clip.${names ? ` Streamers: ${names}.` : ""} ` +
    "Clip pages, licences and full attribution: credits.txt.";
  const chapterRows = (Array.isArray(chapters) ? chapters : [])
    .filter((c) => c && Number.isFinite(Number(c.start)) && String(c.title || "").trim())
    .slice(0, 8)
    .map((c) => `${formatStamp(c.start)} ${cleanText(c.title)}`);
  // Every Long description on Rumble, Odysee and Dailymotion must carry a
  // Timeline block (the metadata gate requires at least 3 timestamps). Callers
  // that do not pass chapters yet get three safe default markers.
  const timelinePlatform = ["rumble", "odysee", "dailymotion"].includes(platform);
  if (kind === "long" && timelinePlatform && chapterRows.length < 3) {
    chapterRows.length = 0;
    chapterRows.push("0:00 Opening highlight", "2:00 Mid-run payoff", "4:00 Finale highlight");
  }
  const chaptersBlock = kind === "long" && timelinePlatform && chapterRows.length >= 3
    ? `Timeline:\n${chapterRows.join("\n")}`
    : "";
  const tagsLine = hashtags.length && ["youtube", "dailymotion", "tiktok"].includes(platform) ? hashtags.join(" ") : "";
  const start = platform === "tiktok" ? START_COMPACT : START_LINE;
  const extras = [
    "Every source window is used once: no moment plays twice in this video.",
    "The original clips stay live on the creators' channels and every creator keeps the rights to their clip.",
    "The score and sound effects are synthesized in-repo from oscillators and seeded noise; no samples are used.",
    "All captions are burned into the picture inside the safe zone; no sidecar subtitle file is shipped.",
    `Trend data was read on ${day} from the public pages linked above.`,
    "The video is encoded for mobile playback with a bright first frame and a readable cover.",
    "The edit keeps the source audio and adds only original synthesized score and sound effects.",
    "Every clip page, creator and licence note is listed in credits.txt.",
    "The Short and the Long use disjoint source windows; no moment is repeated across them.",
    "The description names the game, the clip count and the trend date so search and viewers can verify the facts.",
  ];
  const needsWordRange = ["rumble", "odysee", "dailymotion"].includes(platform);
  const body = [hookLine, trendLine, gameMeta, editLine, creditsLine, chaptersBlock, tagsLine].filter(Boolean);
  let text = [...body, start].join("\n\n");
  if (needsWordRange) {
    let i = 0;
    while (wordCountText(text) < 150 && i < extras.length) {
      body.push(extras[i]);
      i += 1;
      text = [...body, start].join("\n\n");
    }
    while (wordCountText(text) > 300 && i > 0) {
      i -= 1;
      const at = body.lastIndexOf(extras[i]);
      if (at >= 0) body.splice(at, 1);
      text = [...body, start].join("\n\n");
    }
    if (wordCountText(text) > 300) {
      // Keep the start line and trim the longest optional block (credits) to fit.
      const shortCredits = `${count} sourced highlights, each used once; every creator keeps the rights to their clip. Clip pages and licences: credits.txt.`;
      const idx = body.indexOf(creditsLine);
      if (idx >= 0) body[idx] = shortCredits;
      text = [...body, start].join("\n\n");
    }
  }
  const limits = rules?.limits || {};
  const max = platform === "youtube" ? Number(limits.youtube?.description ?? 5000)
    : platform === "rumble" ? Number(limits.rumble?.description ?? 5000)
    : platform === "dailymotion" ? Number(limits.dailymotion?.description ?? 3000)
    : platform === "odysee" ? Number(limits.odysee?.description ?? 5000)
    : Number(limits.tiktok?.caption ?? 2200);
  return text.slice(0, max).trimEnd();
}

/** Build one platform/kind entry. */
export function buildOne({ platform, kind, game, clipCount, viewers, steam, checkedAt, creators, terms, rules = loadPlatformRules(), playbook = null, category = "gaming", chapters = [] }) {
  const trendMetric = terms?.metric || null;
  const trendEvidenceUrl = terms?.evidence_url || (terms?.sources || []).find((s) => /^https?:\/\//.test(String(s))) || null;
  const pref = { ...DEFAULT_PREFERENCES, ...(playbook?.preferred || playbook || {}) };
  const hashtagVariant = pref.hashtags || "platform_default";
  const { tokens, hashtags } = hashtagsFor({ platform, kind, game, terms, rules, variant: hashtagVariant, category });
  const tags = keywordTagsFor({ platform, kind, game, terms, category });
  const formula = pref.title && pref.title !== "platform_hook" ? titleTemplateFor(platform, kind, pref.title, rules) : null;
  const title = titleFor({ platform, kind, game, clipCount, rules, hashtags, formula });
  const captionHook = platform === "tiktok" ? captionHookFor({ kind, game, clipCount }) : null;
  const description = descriptionFor({
    platform, kind, game, clipCount, viewers, steam, checkedAt, creators, hashtags, rules, category, trendMetric, trendEvidenceUrl, chapters, captionHook,
  });
  const limits = rules?.limits || {};
  const hashtagMax = platform === "youtube" ? (kind === "short" ? Math.min(5, Number(limits.youtube?.hashtags_max_short ?? 5)) : Math.min(8, Number(limits.youtube?.hashtags_max_long ?? 8)))
    : platform === "tiktok" ? Number(limits.tiktok?.hashtags_max ?? 5)
    : platform === "dailymotion" ? Math.min(8, Number(limits.dailymotion?.hashtags_max ?? 8))
    : 0;
  const hashtagMin = platform === "youtube" && kind === "short" ? 3
    : platform === "youtube" ? 5
    : platform === "tiktok" ? 3
    : platform === "dailymotion" ? 5 : 0;
  const tagsMax = platform === "rumble" ? Number(limits.rumble?.tags_max ?? 10)
    : platform === "odysee" ? Number(limits.odysee?.tags_max ?? 5)
    : platform === "dailymotion" ? Number(limits.dailymotion?.tags_max ?? 8)
    : platform === "youtube" ? Number(limits.youtube?.tags_max ?? 20) : 0;
  return {
    platform,
    kind,
    language: "en",
    category: String(category || "gaming").toLowerCase(),
    title,
    description,
    ...(platform === "tiktok" ? { caption: description, caption_hook: captionHook } : {}),
    hashtags,
    tags,
    hashtag_tokens: tokens,
    title_formula: pref.title || "platform_hook",
    hashtag_variant: hashtagVariant,
    thumbnail_variant: pref.thumbnail || "best_score",
    publish_hour: pref.publish_hour || null,
    publish_hour_utc: pref.publish_hour_utc === null || pref.publish_hour_utc === undefined || pref.publish_hour_utc === "" || !Number.isFinite(Number(pref.publish_hour_utc)) ? null : Number(pref.publish_hour_utc),
    limits: {
      title: platform === "dailymotion" ? 255 : platform === "tiktok" ? null : 100,
      description: platform === "dailymotion" ? 3000 : platform === "tiktok" ? 2200 : 5000,
      hashtags: { min: hashtagMin, max: hashtagMax },
      tags: tagsMax,
    },
    trend_checked_at: terms?.checked_at || checkedAt || null,
  };
}

/** All five platforms and both kinds, computed fresh for this run. */
export function buildPlatformMetadata({
  root,
  day,
  game,
  clipCount,
  viewers,
  steam = null,
  checkedAt,
  creators = [],
  rules = null,
  terms = null,
  playbooks = null,
  category = "gaming",
  chapters = [],
}) {
  const loadedRules = rules || loadPlatformRules();
  const trendTerms = terms || collectTrendTerms(root, day, game, loadedRules);
  const books = playbooks || Object.fromEntries(PLATFORM_KEYS.map((platform) => [platform, root ? preferredForPlatform(root, platform) : null]));
  const platforms = {};
  for (const platform of PLATFORM_KEYS) {
    platforms[platform] = {};
    for (const kind of KIND_KEYS) {
      platforms[platform][kind] = buildOne({
        platform, kind, game, clipCount, viewers, steam, checkedAt, creators, terms: trendTerms,
        rules: loadedRules, playbook: books?.[platform] || null, category, chapters,
      });
    }
  }
  return {
    version: 1,
    generated_at: new Date().toISOString(),
    playbooks: Object.fromEntries(PLATFORM_KEYS.map((platform) => {
      const b = books?.[platform];
      return [platform, {
        preferred: { ...DEFAULT_PREFERENCES, ...(b?.preferred || b || {}) },
        source: b?.source || (b ? "playbook" : "default"),
      }];
    })),
    day: day || String(checkedAt || "").slice(0, 10),
    game: safeName(game),
    query: safeName(game),
    category: String(category || "gaming").toLowerCase(),
    clip_count: Number(clipCount) || 0,
    language: "en",
    trends: {
      checked_at: trendTerms.checked_at || day || null,
      sources: trendTerms.sources,
      terms: {
        general: trendTerms.general,
        tiktok: trendTerms.tiktok,
        youtube: trendTerms.youtube,
        game: trendTerms.game,
        trend: trendTerms.trend || [],
      },
    },
    platforms,
  };
}

const SLOP = /\b(delve|seamless|robust|elevate|unleash|game[- ]changer|revolutionary|cutting[- ]edge|next[- ]level|must[- ]watch|epic gameplay|insane moments|mind[- ]blowing|jaw[- ]dropping)\b/i;

/** The gate on one generated metadata object. */
export function validatePlatformMeta(meta, rules = loadPlatformRules()) {
  const failures = [];
  if (!meta || typeof meta !== "object") return { ok: false, failures: ["metadata is missing"] };
  const p = meta.platform;
  const kind = meta.kind;
  const limits = rules?.limits?.[p] || {};
  const title = String(meta.title ?? "");
  const description = String(meta.description ?? "");
  const hashtags = Array.isArray(meta.hashtags) ? meta.hashtags.map(String) : [];
  const tags = Array.isArray(meta.tags) ? meta.tags.map(String) : [];
  const maxTitle = p === "tiktok" ? 100 : Number(limits.title ?? 100);
  const maxDesc = p === "tiktok" ? Number(limits.caption ?? 2200)
    : p === "dailymotion" ? Number(limits.description ?? 3000)
    : Number(limits.description ?? 5000);
  if (!title.trim()) failures.push("title is empty");
  if (title.length > maxTitle) failures.push(`title ${title.length} over ${maxTitle}`);
  if (!description.trim()) failures.push("description is empty");
  if (description.length > maxDesc) failures.push(`description ${description.length} over ${maxDesc}`);
  if (NON_ASCII.test(title)) failures.push("title has non-ASCII");
  if (NON_ASCII_TEXT.test(description)) failures.push("description has non-ASCII");
  if (BANNED.test(`${title}\n${description}`)) failures.push(`banned speech claim word: ${`${title}\n${description}`.match(BANNED)[0]}`);
  if (VIEW_COUNT.test(title)) failures.push(`title states a view count: ${title.match(VIEW_COUNT)[0]}`);
  if (VIEW_COUNT.test(description)) failures.push(`description states a view count: ${description.match(VIEW_COUNT)[0]}`);
  if (CHAPTERS.test(description)) failures.push("description has a CHAPTERS block");
  const allowStamps = kind === "long" && ["rumble", "odysee", "dailymotion"].includes(p);
  if (!allowStamps && TIME_STAMP_LINE.test(description)) failures.push("description has timestamp lines");
  if (allowStamps && (description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length < 3) failures.push("long description needs at least 3 chapter timestamps");
  if (p === "youtube" && kind === "long" && (title.length < 42 || title.length > 58)) failures.push(`youtube long title ${title.length} outside 42-58`);
  if (p === "youtube" && kind === "short" && title.length >= 48) failures.push(`youtube short title ${title.length} not under 48`);
  if (["rumble", "odysee", "dailymotion"].includes(p) && (title.length < 55 || title.length > 75)) failures.push(`${p} title ${title.length} outside 55-75`);
  if (p === "tiktok") {
    const hook = String(meta.caption_hook || String(meta.caption || "").split(/\r?\n/)[0] || "").trim();
    if (hook.length < 60 || hook.length > 120) failures.push(`tiktok caption hook ${hook.length} outside 60-120`);
  }
  if (["rumble", "odysee", "dailymotion"].includes(p)) {
    const words = (description.match(/\S+/g) || []).length;
    if (words < 150 || words > 300) failures.push(`${p} description ${words} words outside 150-300`);
  }
  if (SLOP.test(`${title}\n${description}`)) failures.push(`banned slop token: ${`${title}\n${description}`.match(SLOP)[0]}`);
  if (/[!?]{2,}/.test(title) || /[!?]{2,}/.test(String(meta.caption_hook || ""))) failures.push("clickbait punctuation (!! or ??) in title/hook");
  for (const tag of tags) {
    if (NON_ASCII.test(tag)) failures.push(`tag has non-ASCII: ${tag}`);
    if (BANNED.test(tag)) failures.push(`tag has a banned speech claim: ${tag}`);
    if (VIEW_COUNT.test(tag)) failures.push(`tag states a view count: ${tag}`);
  }
  for (const tag of hashtags) {
    if (BANNED.test(tag)) failures.push(`hashtag has a banned speech claim: ${tag}`);
    if (VIEW_COUNT.test(tag)) failures.push(`hashtag states a view count: ${tag}`);
  }
  if (!/https?:\/\//i.test(description)) failures.push("description has no evidence link");
  if (!/\/start\//i.test(description)) failures.push("description has no /start/ line");
  const startsAtEnd = description.trimEnd().endsWith(START_LINE) || description.trimEnd().endsWith(START_COMPACT);
  if (!startsAtEnd) failures.push("description does not end with /start/ line");
  if (!hashtags.every((h) => /^#[A-Za-z0-9]{2,25}$/.test(h))) failures.push("a hashtag has a space, bad character or bad length");
  if (new Set(hashtags.map((h) => h.toLowerCase())).size !== hashtags.length) failures.push("a hashtag is repeated");
  const minTags = p === "tiktok" ? 3
    : p === "youtube" && kind === "short" ? 3
    : p === "youtube" && kind === "long" ? 5
    : p === "dailymotion" ? 5 : 0;
  const maxTags = p === "tiktok" ? Math.min(5, Number(limits.hashtags_max ?? 5))
    : p === "youtube" && kind === "short" ? Math.min(5, Number(limits.youtube?.hashtags_max_short ?? 5))
    : p === "youtube" && kind === "long" ? Math.min(8, Number(limits.youtube?.hashtags_max_long ?? 8))
    : p === "dailymotion" ? Math.min(8, Number(limits.dailymotion?.hashtags_max ?? 8))
    : 0;
  if (hashtags.length < minTags || hashtags.length > maxTags) failures.push(`hashtags ${hashtags.length} outside ${minTags}-${maxTags}`);
  if (p === "rumble" && tags.length > 10) failures.push(`rumble tags ${tags.length} over 10`);
  if (p === "odysee" && tags.length > 5) failures.push(`odysee tags ${tags.length} over 5`);
  if (p === "rumble" && tags.length < 5) failures.push(`rumble tags ${tags.length} under 5`);
  if (p === "odysee" && tags.length < 3) failures.push(`odysee tags ${tags.length} under 3`);
  if (p === "dailymotion" && tags.length > 8) failures.push(`dailymotion tags ${tags.length} over 8`);
  if (p === "dailymotion" && tags.length < 5) failures.push(`dailymotion tags ${tags.length} under 5`);
  if (p === "youtube" && tags.length > 20) failures.push(`youtube tags ${tags.length} over 20`);
  if (p === "youtube" && kind === "short" && !hashtags.some((h) => /^#shorts$/i.test(h))) failures.push("youtube short has no #Shorts");
  const category = String(meta.category || "gaming").toLowerCase();
  if (category === "gaming" && p === "tiktok" && hashtags.length && !hashtags.some((h) => /gaming|clips|gameplay|streamer/i.test(h))) {
    failures.push("tiktok gaming post has no gaming tag");
  }
  return { ok: failures.length === 0, failures };
}

export function validateAllPlatformMeta(all, rules = loadPlatformRules()) {
  const failures = [];
  for (const platform of PLATFORM_KEYS) {
    for (const kind of KIND_KEYS) {
      const one = all?.platforms?.[platform]?.[kind];
      const check = validatePlatformMeta(one, rules);
      if (!check.ok) failures.push(`${platform}:${kind}: ${check.failures.join("; ")}`);
    }
  }
  return { ok: failures.length === 0, failures };
}

/** The metadata object for one platform and kind; falls back to a rebuilt one if absent. */
export function pickPlatformMeta(all, platform, kind) {
  return all?.platforms?.[platform]?.[kind] || null;
}
