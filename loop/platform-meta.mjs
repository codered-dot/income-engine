/**
 * Per-platform metadata for Shorts and Longs under the 2026-12-17 model answer.
 * Exact copy templates live in loop/platform-meta-model.mjs. Trend evidence is
 * still collected and recorded in metadata for traceability, but the copy
 * itself is the model's fixed ASCII template set with placeholders filled at
 * render time ({GAME}, {GAME_TAG}, {CLIP_COUNT}, {HOOK}, {CREATOR},
 * {ENTRY_PAGE_LINE}).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { START_LINE, ascii } from "../stream/seo.mjs";
import { DEFAULT_PREFERENCES, preferredForPlatform } from "./playbook.mjs";
import {
  ENTRY_PAGE_LINE,
  MODEL_HOOK_SHORT,
  MODEL_HOOK_TITLE,
  Q4_LIMITS,
  fillModelCopy,
  validateModelCopy,
  YOUTUBE_DESCRIPTION_MAX_CHARS,
  YOUTUBE_SHORT_DESCRIPTION_MAX_CHARS,
} from "./platform-meta-model.mjs";

export const RULES_PATH = fileURLToPath(new URL("./platform-rules-2026.json", import.meta.url));
export const START_COMPACT = "Start here: https://codered-dot.github.io/income-engine/start/";
export const PLATFORM_KEYS = ["tiktok", "youtube", "rumble", "dailymotion", "odysee"];
export const KIND_KEYS = ["short", "long"];
export { ENTRY_PAGE_LINE, MODEL_HOOK_SHORT, MODEL_HOOK_TITLE, YOUTUBE_DESCRIPTION_MAX_CHARS };

const BANNED = /\b(narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/i;
const NEGATED_SPEECH = /\b(zero|no)\s+narration\b/gi;
const CHAPTERS = /^\s*chapters?\b/im;
const TIME_STAMP_LINE = /^\s*\d{1,2}:\d{2}\b/m;
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const NON_ASCII = /[^\x20-\x7E]/;
const NON_ASCII_TEXT = /[^\x09\x0A\x0D\x20-\x7E]/;
const SLOP = /\b(delve|seamless|robust|elevate|unleash|game[- ]changer|revolutionary|cutting[- ]edge|next[- ]level|must[- ]watch|epic gameplay|insane moments|mind[- ]blowing|jaw[- ]dropping)\b/i;

const TRANSLIT = new Map([["らいじん", "raijin"], ["オバマ", "obama"]]);

export function plainAscii(value) {
  const raw = String(value ?? "");
  const mapped = raw.replace(/[^\x20-\x7E]+/g, (chunk) => ` ${TRANSLIT.get(chunk.trim()) || ""} `);
  return ascii(mapped);
}

export function cleanText(value) {
  let text = plainAscii(value);
  text = text.replace(/\b\d[\d.,]*\s*[kKmM]?\s*views?\b/gi, " ");
  text = text.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");
  text = text.replace(new RegExp(BANNED.source, "gi"), " ");
  return text.replace(/\s+/g, " ").trim();
}

const safeName = (value, fallback = "Topic") => cleanText(value) || fallback;

export function loadPlatformRules(path = RULES_PATH) {
  return JSON.parse(readFileSync(path, "utf8"));
}
export const slugify = (value) =>
  String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const hashtagToken = (value) => {
  const plain = plainAscii(value);
  if (!plain) return "";
  if (VIEW_COUNT.test(plain) || BANNED.test(plain)) return "";
  if (/\b(chapters?|captioned|captions?|subtitles?|music|voice[- ]?overs?|tts)\b/i.test(plain)) return "";
  if (/\b\d{1,2}:\d{2}\b/.test(plain)) return "";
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

/** Game/subject-specific tags, e.g. Dota 2 -> dota2, dota2clips. */
export function gameHashtags(game) {
  const plain = plainAscii(game);
  const tokens = plain.split(/\s+/).filter(Boolean);
  const compact = tokens.join("").toLowerCase().replace(/[^a-z0-9]/g, "");
  const first = (tokens[0] || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = { "grand theft auto v": "gtav", "grand theft auto vi": "gta6", "pubg: battlegrounds": "pubg" };
  const base = known[plain.toLowerCase()] || (compact && compact.length <= 20 ? compact : first);
  const out = [];
  if (base) out.push(base, `${base}clips`);
  return dedupe(out);
}

function topicTokens(text) {
  const stop = new Set(["the", "and", "for", "from", "with", "that", "this", "into", "over", "after", "about", "today", "new", "says", "said", "will", "are", "was", "has", "have", "its", "his", "her", "their", "how", "why", "what"]);
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !stop.has(w));
}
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

export function radarTopicFor(root, day, game) {
  const dir = join(root, "stream/trends");
  const files = [join(dir, `radar-${day}.json`), join(dir, "radar.json")].filter(existsSync);
  const want = slugify(game);
  const wantNorm = plainAscii(game).toLowerCase();
  for (const file of files) {
    const radar = safeReadJson(file);
    if (!radar) continue;
    const rows = [...(Array.isArray(radar.picks) ? radar.picks : []), ...Object.values(radar.topics || {}).flat()];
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
    for (const match of String(value ?? "").matchAll(/#([A-Za-z][A-Za-z0-9_]{1,30})/g)) add("general", [match[1]]);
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
  terms.game = dedupe([...terms.game, ...gameHashtags(game)]);
  terms.sources = [...new Set([...terms.sources, ...(rules?.trends?.sources || []).map((s) => s.url).filter(Boolean)])];
  terms.checked_at = day;
  return terms;
}

/** Legacy helper retained for callers that inspect platform limits. */
export function hashtagsFor({ platform, kind, game }) {
  if (platform === "rumble" || platform === "odysee") return { tokens: [], hashtags: [] };
  const tag = gameHashtags(game)[0] || "Game";
  const lists = {
    "youtube:short": ["Shorts", tag, "Gaming", "RawGameplay"],
    "youtube:long": [tag, "Gaming", "RawGameplay", "NoCommentary", "GameplayEdit", "HighTempo"],
    "tiktok:short": [tag, "Gaming", "RawGameplay", "Clutch"],
    "tiktok:long": [tag, "Gaming", "RawGameplay", "Clutch"],
    "dailymotion:short": [tag, "Gaming", "RawGameplay", "ShortForm", "HighTempo", "GameplayCuts"],
    "dailymotion:long": [tag, "Gaming", "RawGameplay", "Widescreen", "GameplayEdit", "NoCommentary"],
  };
  const tokens = lists[`${platform}:${kind}`] || [];
  return { tokens, hashtags: tokens.map((t) => `#${t}`) };
}

export function keywordTagsFor({ platform, kind, game }) {
  if (platform === "rumble") return kind === "short" ? [game, "raw gameplay", "short cuts", "high tempo", "gaming highlights"] : [game, "raw gameplay", "full sequence"];
  if (platform === "odysee") return kind === "short" ? [game, "vertical gaming", "raw cuts", "gameplay reel", "120 bpm"] : [game, "extended gameplay", "raw cuts"];
  if (platform === "dailymotion") return hashtagsFor({ platform, kind, game }).tokens;
  if (platform === "youtube") return hashtagsFor({ platform, kind, game }).tokens;
  return [];
}

function readableFirstCreator(creators) {
  const row = (creators || []).map((c) => cleanText(c)).find((c) => c && /[A-Za-z]/.test(c));
  return row || "Twitch";
}

function titleFits(platform, kind, title) {
  if (platform === "youtube" && kind === "short") return title.length >= Q4_LIMITS.youtube_shorts.title_min && title.length <= Q4_LIMITS.youtube_shorts.title_max;
  if (platform === "youtube" && kind === "long") return title.length >= Q4_LIMITS.youtube_long.title_min && title.length <= Q4_LIMITS.youtube_long.title_max;
  if (platform === "rumble") return title.length >= Q4_LIMITS.rumble.title_min && title.length <= Q4_LIMITS.rumble.title_max;
  if (platform === "odysee") return title.length >= Q4_LIMITS.odysee.title_min && title.length <= Q4_LIMITS.odysee.title_max;
  if (platform === "dailymotion") return title.length >= Q4_LIMITS.dailymotion.title_min && title.length <= Q4_LIMITS.dailymotion.title_max;
  return true;
}

/** Build one platform/kind entry from the exact model matrix. */
export function buildOne({
  platform, kind, game, clipCount, viewers, steam, checkedAt, creators = [], terms, rules = loadPlatformRules(),
  playbook = null, category = "gaming", chapters = [], shortClipCount = null, longClipCount = null, hookTitle = MODEL_HOOK_TITLE,
}) {
  const name = safeName(game);
  const count = Math.max(0, Number(kind === "short" ? (shortClipCount ?? clipCount) : (longClipCount ?? clipCount)) || 0);
  const gameTag = gameHashtags(name)[0] || "Game";
  const creator = readableFirstCreator(creators);
  const pref = { ...DEFAULT_PREFERENCES, ...(playbook?.preferred || playbook || {}) };
  const candidateHooks = name.length > 19
    ? [...new Set([MODEL_HOOK_SHORT, hookTitle])]
    : [...new Set([hookTitle, MODEL_HOOK_SHORT])];
  const genre = String(category || "gaming").toLowerCase();
  const attribution = (creators || []).map((c) => cleanText(c)).filter(Boolean).join(", ") || creator;
  let filled = null;
  let lastFailures = [];
  for (const hook of candidateHooks) {
    try {
      const trial = fillModelCopy({ platform, kind, game: name, gameTag, clipCount: count, hookTitle: hook, creator, creators, genre, topicAngle: slugify(hook), attribution });
      const trialMeta = { platform, kind, ...trial };
      const check = validateModelCopy(trialMeta);
      if (check.length === 0 && titleFits(platform, kind, trial.title)) {
        filled = trial;
        break;
      }
      lastFailures = check.length ? check : [`title length ${trial.title.length} for ${platform}:${kind}`];
    } catch (err) {
      lastFailures = [String(err?.message || err)];
    }
  }
  if (!filled) {
    throw new Error(`METADATA_TEMPLATE_INVALID ${platform}:${kind} (${name}): ${lastFailures.join("; ")}`);
  }
  const hashtags = filled.hashtags;
  const tags = filled.tags;
  const hashtag_tokens = hashtags.map((h) => h.replace(/^#/, ""));
  const q4 = platform === "youtube" ? (kind === "short" ? Q4_LIMITS.youtube_shorts : Q4_LIMITS.youtube_long) : Q4_LIMITS[platform];
  return {
    platform,
    kind,
    language: filled.language || "en",
    category: filled.category || String(category || "gaming").toLowerCase(),
    ...(filled.channel ? { channel: filled.channel } : {}),
    ...(filled.licensing ? { licensing: filled.licensing } : {}),
    ...(filled.claim_slug ? { claim_slug: filled.claim_slug } : {}),
    title: filled.title,
    description: filled.description,
    ...(platform === "tiktok" ? { caption: filled.caption, caption_hook: filled.caption_hook } : {}),
    hashtags,
    tags,
    hashtag_tokens,
    title_formula: pref.title || "platform_hook",
    hashtag_variant: pref.hashtags || "model_matrix",
    thumbnail_variant: pref.thumbnail || "A",
    publish_hour: pref.publish_hour || null,
    publish_hour_utc: pref.publish_hour_utc === null || pref.publish_hour_utc === undefined || pref.publish_hour_utc === "" || !Number.isFinite(Number(pref.publish_hour_utc)) ? null : Number(pref.publish_hour_utc),
    clip_count: count,
    hook: MODEL_HOOK_TITLE,
    paused: platform === "dailymotion" ? true : Boolean(filled.paused),
    limits: {
      title: { min: q4.title_min, max: q4.title_max },
      description: q4.desc_max,
      hashtags: { min: q4.hashtag_min, max: q4.hashtag_max },
      tags: platform === "youtube" && kind === "short" ? { min: 5, max: 10 } : platform === "youtube" && kind === "long" ? { min: 10, max: 16, chars_min: 350, chars_max: 450 } : { min: q4.hashtag_min, max: q4.hashtag_max },
    },
    trend_checked_at: terms?.checked_at || checkedAt || null,
  };
}

/** All five platforms and both kinds, computed fresh for this run. */
export function buildPlatformMetadata({
  root, day, game, clipCount, shortClipCount = null, longClipCount = null, viewers, steam = null, checkedAt,
  creators = [], rules = null, terms = null, playbooks = null, category = "gaming", chapters = [], hookTitle = MODEL_HOOK_TITLE,
}) {
  const loadedRules = rules || loadPlatformRules();
  const trendTerms = terms || collectTrendTerms(root, day, game, loadedRules);
  const books = playbooks || Object.fromEntries(PLATFORM_KEYS.map((platform) => [platform, root ? preferredForPlatform(root, platform) : null]));
  const platforms = {};
  for (const platform of PLATFORM_KEYS) {
    platforms[platform] = {};
    for (const kind of KIND_KEYS) {
      platforms[platform][kind] = buildOne({
        platform, kind, game, clipCount, shortClipCount, longClipCount, viewers, steam, checkedAt, creators, terms: trendTerms,
        rules: loadedRules, playbook: books?.[platform] || null, category, chapters, hookTitle,
      });
    }
  }
  return {
    version: 1,
    model: "AI-STUDIO-VIDEO-QUALITY-ANSWER-2026-12-17",
    generated_at: new Date().toISOString(),
    playbooks: Object.fromEntries(PLATFORM_KEYS.map((platform) => {
      const b = books?.[platform];
      return [platform, { preferred: { ...DEFAULT_PREFERENCES, ...(b?.preferred || b || {}) }, source: b?.source || (b ? "playbook" : "default") }];
    })),
    day: day || String(checkedAt || "").slice(0, 10),
    game: safeName(game),
    query: safeName(game),
    category: String(category || "gaming").toLowerCase(),
    clip_count: Number(clipCount) || 0,
    clip_counts: { short: Number(shortClipCount ?? clipCount) || 0, long: Number(longClipCount ?? clipCount) || 0 },
    language: "en",
    placeholders: {
      game: safeName(game),
      game_tag: gameHashtags(safeName(game))[0] || "Game",
      short_clip_count: Number(shortClipCount ?? clipCount) || 0,
      long_clip_count: Number(longClipCount ?? clipCount) || 0,
      hook: hookTitle,
      creator: readableFirstCreator(creators),
      entry_page_line: ENTRY_PAGE_LINE,
    },
    trends: {
      checked_at: trendTerms.checked_at || day || null,
      sources: trendTerms.sources,
      terms: { general: trendTerms.general, tiktok: trendTerms.tiktok, youtube: trendTerms.youtube, game: trendTerms.game, trend: trendTerms.trend || [] },
    },
    platforms,
  };
}

function speechClaim(text) {
  return BANNED.test(String(text || "").replace(NEGATED_SPEECH, ""));
}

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
  const q4 = p === "youtube" ? (kind === "short" ? Q4_LIMITS.youtube_shorts : Q4_LIMITS.youtube_long) : Q4_LIMITS[p] || null;
  const maxTitle = q4 ? q4.title_max : Number(limits.title ?? 255);
  const maxDesc = q4 ? q4.desc_max : Number(limits.description ?? 5000);
  if (!title.trim()) failures.push("title is empty");
  if (title.length > maxTitle) failures.push(`title ${title.length} over ${maxTitle}`);
  if (!description.trim()) failures.push("description is empty");
  if (description.length > maxDesc) failures.push(`description ${description.length} over ${maxDesc}`);
  if (NON_ASCII.test(title)) failures.push("title has non-ASCII");
  if (NON_ASCII_TEXT.test(description)) failures.push("description has non-ASCII");
  if (speechClaim(`${title}\n${description}`)) failures.push(`banned speech claim word: ${`${title}\n${description}`.match(BANNED)[0]}`);
  if (VIEW_COUNT.test(title)) failures.push(`title states a view count: ${title.match(VIEW_COUNT)[0]}`);
  if (VIEW_COUNT.test(description)) failures.push(`description states a view count: ${description.match(VIEW_COUNT)[0]}`);
  if (CHAPTERS.test(description)) failures.push("description has a CHAPTERS block");
  const allowStamps = kind === "long" && ["youtube", "rumble", "odysee", "dailymotion"].includes(p);
  if (!allowStamps && TIME_STAMP_LINE.test(description)) failures.push("description has timestamp lines");
  if (allowStamps) {
    const stamps = (description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length;
    const needed = p === "youtube" ? 5 : 3;
    if (stamps < needed) failures.push(`long description needs at least ${needed} Timeline timestamps`);
  }
  if (SLOP.test(`${title}\n${description}`)) failures.push(`banned slop token: ${`${title}\n${description}`.match(SLOP)[0]}`);
  if (/[!?]{2,}/.test(title) || /[!?]{2,}/.test(String(meta.caption_hook || ""))) failures.push("clickbait punctuation (!! or ??) in title/hook");
  for (const tag of tags) {
    if (NON_ASCII.test(tag)) failures.push(`tag has non-ASCII: ${tag}`);
    if (speechClaim(tag)) failures.push(`tag has a banned speech claim: ${tag}`);
    if (VIEW_COUNT.test(tag)) failures.push(`tag states a view count: ${tag}`);
  }
  for (const tag of hashtags) {
    if (speechClaim(tag)) failures.push(`hashtag has a banned speech claim: ${tag}`);
    if (VIEW_COUNT.test(tag)) failures.push(`hashtag states a view count: ${tag}`);
  }
  if (p === "youtube") {
    if (!description.trimEnd().endsWith(ENTRY_PAGE_LINE)) failures.push("youtube description does not end with the entry-page line");
    if (!/https?:\/\//i.test(description)) failures.push("youtube description has no entry link");
  }
  if (!hashtags.every((h) => /^#[A-Za-z0-9]{2,25}$/.test(h))) failures.push("a hashtag has a space, bad character or bad length");
  if (new Set(hashtags.map((h) => h.toLowerCase())).size !== hashtags.length) failures.push("a hashtag is repeated");
  if (p === "youtube" && kind === "short" && !hashtags.some((h) => /^#shorts$/i.test(h))) failures.push("youtube short has no #Shorts");
  failures.push(...validateModelCopy(meta));
  return { ok: failures.length === 0, failures: [...new Set(failures)] };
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

export function pickPlatformMeta(all, platform, kind) {
  return all?.platforms?.[platform]?.[kind] || null;
}

export { fillModelCopy, validateModelCopy };
