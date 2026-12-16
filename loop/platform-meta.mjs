/**
 * Per-platform metadata for gaming Shorts and Longs.
 *
 * One generator, ten different posts: TikTok, YouTube Shorts, YouTube Long,
 * Rumble, Dailymotion and Odysee, for the Short and the Long. The rules and
 * trend evidence live in loop/platform-rules-2026.json with dated source URLs.
 *
 * Every run reads the trend evidence again:
 *   - stream/trends/queue.json (the live queue, refreshed by stream/queue.mjs)
 *   - stream/trends/terms-<day>.json or stream/trends/platform-terms.json when
 *     a scraped keyword list is present
 *   - the dated gaming trend sets in platform-rules-2026.json as the floor
 * Nothing here uploads, edits a published video or invents a number.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { START_LINE, ascii } from "../stream/seo.mjs";
import { preferredForPlatform, titleTemplateFor, DEFAULT_PREFERENCES } from "./playbook.mjs";

export const RULES_PATH = fileURLToPath(new URL("./platform-rules-2026.json", import.meta.url));
export const START_COMPACT = "Start here: https://codered-dot.github.io/income-engine/start/";
export const PLATFORM_KEYS = ["tiktok", "youtube", "rumble", "dailymotion", "odysee"];
export const KIND_KEYS = ["short", "long"];

const BANNED = /\b(captions?|captioned|captioning|closed captions?|subtitles?|subtitled|narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech|music|musical|soundtrack|sound ?effects?|sfx|chapters?)\b/i;
const BANNED_ALL = new RegExp(BANNED.source, "gi");
const CHAPTERS = /\bchapters?\b/i;
const TIME_STAMP_LINE = /^\s*\d{1,2}:\d{2}\b/m;
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const VIEW_COUNT_ALL = new RegExp(VIEW_COUNT.source, "gi");
const NON_ASCII = /[^\x20-\x7E]/;
const NON_ASCII_TEXT = /[^\x09\x0A\x0D\x20-\x7E]/;

// Known non-ASCII trend terms. Unknown non-ASCII chunks are dropped, never
// copied into a title, tag or description.
const TRANSLIT = new Map([
  ["らいじん", "raijin"],
  ["オバマ", "obama"],
]);

/** Plain printable ASCII, with known terms transliterated (らいじん -> raijin). */
export function plainAscii(value) {
  const raw = String(value ?? "");
  const mapped = raw.replace(/[^\x20-\x7E]+/g, (chunk) => ` ${TRANSLIT.get(chunk.trim()) || ""} `);
  return ascii(mapped);
}

/** Plain ASCII with view counts, chapter labels, timestamps and claim words removed. */
export function cleanText(value) {
  let text = plainAscii(value);
  text = text.replace(VIEW_COUNT_ALL, " ");
  text = text.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");
  text = text.replace(BANNED_ALL, " ");
  return text.replace(/\s+/g, " ").trim();
}

const safeName = (value, fallback = "Game") => cleanText(value) || fallback;

export function loadPlatformRules(path = RULES_PATH) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export const slugify = (value) =>
  String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Hashtag token: ASCII letters and digits only, no spaces, no leading #. */
export const hashtagToken = (value) => {
  const plain = plainAscii(value);
  if (!plain) return "";
  if (VIEW_COUNT.test(plain) || BANNED.test(plain)) return "";
  return plain.replace(/^#+/, "").replace(/[^A-Za-z0-9]+/g, "").replace(/^[0-9]+/, "");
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

/** Game-specific tags, e.g. Dota 2 -> dota2, dota2clips. */
export function gameHashtags(game) {
  const plain = plainAscii(game);
  const tokens = plain.split(/\s+/).filter(Boolean);
  const compact = tokens.join("").toLowerCase().replace(/[^a-z0-9]/g, "");
  const first = (tokens[0] || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  // Prefer the short, searchable name. Long titles like PUBG: BATTLEGROUNDS use
  // their first word (pubg) instead of a 17-character merged tag.
  const known = {
    "grand theft auto v": "gtav",
    "grand theft auto vi": "gta6",
  };
  const base = known[plain.toLowerCase()] || (compact && compact.length <= 14 ? compact : first);
  const out = [];
  if (base) out.push(base, `${base}clips`);
  return dedupe(out);
}

/** Find the queue entry for this game and any scraped hashtag/keyword terms. */
export function collectTrendTerms(root, day, game, rules = loadPlatformRules()) {
  const dir = join(root, "stream/trends");
  const terms = {
    general: [],
    tiktok: [],
    youtube: [],
    game: [],
    sources: [],
  };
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
  if (existsSync(queuePath)) {
    try {
      const queue = JSON.parse(readFileSync(queuePath, "utf8"));
      const entry = (queue.queue || []).find((row) => slugify(row.game) === slugify(game)) ||
        (queue.queue || []).find((row) => String(row.game || "").toLowerCase() === String(game || "").toLowerCase());
      if (entry) {
        add("sources", [queuePath]);
        addStringTerms((entry.why || []).join(" "));
        for (const ev of entry.evidence || []) {
          if (ev?.source === "youtube" || ev?.source === "youtube") add("youtube", gameHashtags(game));
          if (ev?.source === "tiktok") add("tiktok", gameHashtags(game));
        }
        add("game", gameHashtags(entry.game));
      }
    } catch {
      /* a broken queue is not a reason to write bad metadata; the dated floor stays */
    }
  }

  const extraFiles = [
    join(dir, `terms-${day}.json`),
    join(dir, "platform-terms.json"),
    join(dir, `platform-${day}.json`),
  ];
  for (const file of extraFiles) {
    if (!existsSync(file)) continue;
    try {
      const data = JSON.parse(readFileSync(file, "utf8"));
      const addBucket = (name, value) => {
        if (Array.isArray(value)) add(name, value);
        else if (typeof value === "string") addStringTerms(value);
      };
      addBucket("general", data.hashtags || data.terms || data.keywords);
      addBucket("tiktok", data.tiktok || data.tiktok_hashtags);
      addBucket("youtube", data.youtube || data.youtube_hashtags);
      addBucket("game", data.game || data.game_hashtags);
      add("sources", [file]);
    } catch {
      /* skip unreadable optional scraped list */
    }
  }

  // Optional per-game files written by the queue refresh.
  if (existsSync(dir)) {
    for (const name of readdirSync(dir).filter((n) => /^terms-.*\.json$/i.test(n))) {
      if (name === `terms-${day}.json`) continue;
      try {
        const data = JSON.parse(readFileSync(join(dir, name), "utf8"));
        if (data && slugify(data.game || "") === slugify(game)) {
          add("general", data.hashtags || data.terms || []);
          add("game", data.game_hashtags || []);
          add("sources", [join(dir, name)]);
        }
      } catch {
        /* ignore */
      }
    }
  }

  // The dated floor from the researched rules file. Current queue/scraped terms
  // come first so a fresh list wins over the floor.
  const base = rules?.trends?.base_sets || {};
  terms.tiktok = dedupe([...terms.tiktok, ...terms.game, ...(base.tiktok || []), ...terms.general]);
  terms.youtube = dedupe([...terms.youtube, ...terms.game, ...(base.youtube_long || []), ...terms.general]);
  terms.general = dedupe([...terms.general, ...terms.game, ...(base.youtube_long || [])]);
  terms.game = dedupe([...terms.game, ...gameHashtags(game)]);
  terms.sources = [...new Set([...terms.sources, ...(rules?.trends?.sources || []).map((s) => s.url)])];
  terms.checked_at = day;
  return terms;
}

/** Choose the platform hashtag set from fresh terms + game tags. */
export function hashtagsFor({ platform, kind, game, terms, rules = loadPlatformRules(), variant = "platform_default" }) {
  const gameTags = terms?.game?.length ? terms.game : gameHashtags(game);
  const general = terms?.general?.length ? terms.general : rules?.trends?.base_sets?.youtube_long || [];
  const tiktok = terms?.tiktok?.length ? terms.tiktok : rules?.trends?.base_sets?.tiktok || [];
  const youtube = terms?.youtube?.length ? terms.youtube : rules?.trends?.base_sets?.youtube_long || [];
  const broad = (...lists) => dedupe(lists.flat().filter((t) => !gameTags.some((g) => g.toLowerCase() === String(t).toLowerCase())));
  const limit = rules?.limits || {};
  const take = (list, n) => list.slice(0, n);
  const titleTag = (list) => list.map((t) => `#${t}`);

  if (platform === "rumble" || platform === "odysee") {
    // Platform rule: hashtags do not belong in the description; tags carry the keywords.
    return { tokens: [], hashtags: [] };
  }
  if (variant === "keyword_legacy") {
    const legacy = dedupe([...gameTags, "gaming", "gamingclips", "twitch", "gameplay", "highlights", "gamer", "codered"]);
    if (platform === "youtube" && kind === "short") {
      const picked = dedupe(["Shorts", ...gameTags, "gaming"]).slice(0, 3);
      while (picked.length < 3) picked.push(["gaming", "gamingclips", "gamer"][picked.length]);
      return { tokens: picked, hashtags: titleTag(picked) };
    }
    if (platform === "tiktok") {
      const picked = legacy.slice(0, Math.min(5, Number(limit.tiktok?.hashtags_max ?? 5)));
      while (picked.length < 3) picked.push(["gaming", "gamingclips", "gamer"][picked.length]);
      return { tokens: picked, hashtags: titleTag(picked) };
    }
    if (platform === "youtube" && kind === "long") {
      const picked = legacy.slice(0, 5);
      while (picked.length < 3) picked.push(["gaming", "gamingclips", "gamer"][picked.length]);
      return { tokens: picked, hashtags: titleTag(picked) };
    }
    if (platform === "dailymotion") {
      const picked = dedupe([...gameTags.slice(0, 1), "gaming", "gameplay"]).slice(0, Number(limit.dailymotion?.hashtags_max ?? 3));
      return { tokens: picked, hashtags: titleTag(picked) };
    }
  }
  if (platform === "youtube" && kind === "short") {
    // Exactly 3 on Shorts: #Shorts plus two game-specific tags.
    const picked = dedupe(["Shorts", ...gameTags]).slice(0, 3);
    for (const fallback of ["gaming", "gamingclips"]) {
      if (picked.length >= 3) break;
      if (!picked.some((p) => p.toLowerCase() === fallback)) picked.push(fallback);
    }
    return { tokens: picked.slice(0, 3), hashtags: titleTag(picked.slice(0, 3)) };
  }
  if (platform === "tiktok") {
    // 3-5 on TikTok: game keyword, game clip tag, two broad current terms, one gaming clip term.
    const picked = dedupe([
      ...gameTags,
      ...broad(tiktok),
      "gamingclips",
      "gaming",
      "gamer",
    ]).slice(0, Math.min(5, Number(limit.tiktok?.hashtags_max ?? 5)));
    return { tokens: picked, hashtags: titleTag(picked) };
  }
  if (platform === "youtube" && kind === "long") {
    // 3-5 broad + niche on Long.
    const picked = dedupe([...gameTags, ...broad(youtube), "gamingclips", "gaming", "gamer"]).slice(0, 5);
    while (picked.length < 3) picked.push(["gaming", "gamingclips", "gamer"][picked.length]);
    return { tokens: picked.slice(0, 5), hashtags: titleTag(picked.slice(0, 5)) };
  }
  if (platform === "dailymotion") {
    // Few hashtags in the description field, where Dailymotion reads them.
    const picked = dedupe([...gameTags.slice(0, 1), ...broad("gaming"), "gameplay"]).slice(0, Number(limit.dailymotion?.hashtags_max ?? 3));
    return { tokens: picked, hashtags: titleTag(picked) };
  }
  return { tokens: [], hashtags: [] };
}

export function keywordTagsFor({ platform, kind, game }) {
  const name = safeName(game);
  const lower = name.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]+/g, " ").trim();
  const gameTags = gameHashtags(name);
  const base = dedupe([
    lower,
    compact,
    ...gameTags,
    "twitch",
    "highlights",
    "gameplay",
    "gaming",
    "gaming clips",
    "codered",
  ]);
  if (platform === "rumble") return base.slice(0, 10).map((t) => (t.includes(" ") ? t : t));
  if (platform === "odysee") return base.slice(0, 5);
  if (platform === "dailymotion") return base.slice(0, 8);
  if (platform === "youtube") return dedupe([...gameTags, "twitch", "highlights", "gameplay", "gaming", "gaming clips", "codered"]).slice(0, 20);
  return []; // TikTok has no separate tag field; hashtags are the labels
}

export const KIND_PLATFORM_KEY = (platform, kind) => `${platform}-${kind}`;

export function fitTitle(text, max) {
  const clean = cleanText(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return (at > Math.max(8, max * 0.5) ? cut.slice(0, at) : cut).replace(/[-:;,\s]+$/, "").trim();
}

export function titleFor({ platform, kind, game, clipCount, rules = loadPlatformRules(), hashtags = [], formula = null }) {
  const template = formula || rules?.trends?.title_hooks?.[KIND_PLATFORM_KEY(platform, kind)] || "{game} Clips: {count} Twitch Highlights Today";
  const raw = template
    .replace("{game}", safeName(game))
    .replace("{count}", String(Number(clipCount) || 0))
    .replace("{shorts}", "Shorts");
  let title = cleanText(raw);
  if (platform === "youtube" && kind === "short" && !/#shorts\b/i.test(title)) {
    title = `${title} #Shorts`;
  }
  const max = platform === "youtube" ? Number(rules?.limits?.youtube?.title ?? 100)
    : platform === "rumble" ? Number(rules?.limits?.rumble?.title ?? 100)
    : platform === "dailymotion" ? Number(rules?.limits?.dailymotion?.title ?? 255)
    : platform === "odysee" ? Number(rules?.limits?.odysee?.title ?? 100)
    : 100;
  if (platform === "youtube" && kind === "short" && title.length > max) {
    const tail = " #Shorts";
    title = `${fitTitle(title.replace(/\s*#Shorts\s*$/i, ""), max - tail.length)}${tail}`;
  } else {
    title = fitTitle(title, max);
  }
  if (platform === "dailymotion" && title.length > max) title = fitTitle(title, max);
  return title;
}

function readableNames(creators) {
  const clean = [...new Set((creators || []).map((c) => cleanText(c)).filter((c) => c && /[A-Za-z]/.test(c)))];
  return clean.join(", ");
}

export function descriptionFor({ platform, kind, game, clipCount, viewers, steam, checkedAt, creators, hashtags, rules = loadPlatformRules() }) {
  const name = safeName(game);
  const day = plainAscii(checkedAt).slice(0, 10);
  const count = Number(clipCount) || 0;
  const watchers = Number(viewers === undefined || viewers === null || viewers === "" ? 0 : viewers);
  const safeWatchers = Number.isFinite(watchers) && watchers > 0 ? watchers : 0;
  const steamRank = Number.isFinite(Number(steam?.rank)) && Number(steam?.rank) > 0 ? Number(steam.rank) : 0;
  const hookLine = kind === "short"
    ? `${name} clips: ${count} fresh Twitch highlights from the last 24 hours.`
    : `${name} highlights: ${count} Twitch clips from today.`;
  const trendBits = [];
  if (safeWatchers > 0) trendBits.push(`${name} had ${safeWatchers.toLocaleString("en-US")} viewers on Twitch`);
  if (steamRank) trendBits.push(`Steam rank ${steamRank} this week`);
  trendBits.push(`read ${day}`);
  const links = [
    "https://www.twitch.tv/directory",
    ...(steamRank ? ["https://store.steampowered.com/charts/mostplayed"] : []),
  ].join(" and ");
  const trendLine = `${trendBits.join(", ")} at ${links}.`;
  const names = readableNames(creators);
  const creditsLine = `${count} Twitch highlights from the last 24 hours, used as credited highlights; every creator keeps the rights to their clip.${names ? ` Streamers: ${names}.` : ""} Clip pages and full attribution: credits.txt. Raw gameplay only; the sound is each clip's own game audio.`;

  const limits = rules?.limits || {};
  const max = platform === "youtube" ? Number(limits.youtube?.description ?? 5000)
    : platform === "rumble" ? Number(limits.rumble?.description ?? 5000)
    : platform === "dailymotion" ? Number(limits.dailymotion?.description ?? 3000)
    : platform === "odysee" ? Number(limits.odysee?.description ?? 5000)
    : Number(limits.tiktok?.caption ?? 2200);

  const start = platform === "tiktok" ? START_COMPACT : START_LINE;
  const tagsLine = hashtags.length && platform !== "rumble" && platform !== "odysee" && platform !== "tiktok"
    ? hashtags.join(" ")
    : "";
  const parts = [hookLine, "", trendLine, "", creditsLine];
  if (tagsLine) parts.push("", tagsLine);
  if (platform === "tiktok") {
    // The caption is the first line plus the body plus hashtags plus the start line. It is
    // capped below at the adapter too, but keep the object itself inside the limit.
    const body = `${hookLine}\n\n${trendLine}\n\n${creditsLine}`;
    const tail = `${hashtags.length ? `\n\n${hashtags.join(" ")}` : ""}\n\n${start}`;
    const room = Math.max(200, max - tail.length);
    return `${body.slice(0, room).trimEnd()}${tail}`;
  }
  parts.push("", start);
  return parts.join("\n").slice(0, max).trimEnd();
}

/** Build one platform/kind entry. */
export function buildOne({ platform, kind, game, clipCount, viewers, steam, checkedAt, creators, terms, rules = loadPlatformRules(), playbook = null }) {
  const pref = { ...DEFAULT_PREFERENCES, ...(playbook?.preferred || playbook || {}) };
  const hashtagVariant = pref.hashtags || "platform_default";
  const { tokens, hashtags } = hashtagsFor({ platform, kind, game, terms, rules, variant: hashtagVariant });
  const tags = keywordTagsFor({ platform, kind, game });
  const formula = pref.title && pref.title !== "platform_hook" ? titleTemplateFor(platform, kind, pref.title, rules) : null;
  const title = titleFor({ platform, kind, game, clipCount, rules, hashtags, formula });
  const description = descriptionFor({
    platform, kind, game, clipCount, viewers, steam, checkedAt, creators, hashtags, rules,
  });
  return {
    platform,
    kind,
    language: "en",
    title,
    description,
    ...(platform === "tiktok" ? { caption: description } : {}),
    hashtags,
    tags,
    hashtag_tokens: tokens,
    title_formula: pref.title || "platform_hook",
    hashtag_variant: hashtagVariant,
    thumbnail_variant: pref.thumbnail || "best_score",
    publish_hour: pref.publish_hour || null,
    publish_hour_utc: pref.publish_hour_utc === null || pref.publish_hour_utc === undefined || pref.publish_hour_utc === "" || !Number.isFinite(Number(pref.publish_hour_utc)) ? null : Number(pref.publish_hour_utc),
    limits: {
      title: platform === "youtube" || platform === "rumble" || platform === "odysee" ? 100 : platform === "dailymotion" ? 255 : null,
      description: platform === "youtube" || platform === "rumble" || platform === "odysee" ? 5000 : platform === "dailymotion" ? 3000 : 2200,
      hashtags: { min: platform === "tiktok" ? 3 : platform === "youtube" && kind === "short" ? 3 : 0, max: platform === "tiktok" ? 5 : platform === "youtube" && kind === "long" ? 5 : 3 },
      tags: platform === "rumble" ? 10 : platform === "odysee" ? 5 : platform === "dailymotion" ? 8 : platform === "youtube" ? 20 : 0,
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
}) {
  const loadedRules = rules || loadPlatformRules();
  const trendTerms = terms || collectTrendTerms(root, day, game, loadedRules);
  const books = playbooks || Object.fromEntries(PLATFORM_KEYS.map((platform) => [platform, root ? preferredForPlatform(root, platform) : null]));
  // preferredForPlatform returns the flat preference object; wrapper synthesis keeps buildOne simple.
  const platforms = {};
  for (const platform of PLATFORM_KEYS) {
    platforms[platform] = {};
    for (const kind of KIND_KEYS) {
      platforms[platform][kind] = buildOne({
        platform, kind, game, clipCount, viewers, steam, checkedAt, creators, terms: trendTerms, rules: loadedRules,
        playbook: books?.[platform] || null,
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
      },
    },
    platforms,
  };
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
  if (BANNED.test(`${title}\n${description}`)) failures.push(`banned claim word: ${`${title}\n${description}`.match(BANNED)[0]}`);
  if (VIEW_COUNT.test(title)) failures.push(`title states a view count: ${title.match(VIEW_COUNT)[0]}`);
  if (VIEW_COUNT.test(description)) failures.push(`description states a view count: ${description.match(VIEW_COUNT)[0]}`);
  if (CHAPTERS.test(description) || TIME_STAMP_LINE.test(description)) failures.push("description has a CHAPTERS block or timestamp lines");
  for (const tag of tags) {
    if (NON_ASCII.test(tag)) failures.push(`tag has non-ASCII: ${tag}`);
    if (BANNED.test(tag)) failures.push(`tag has a banned claim word: ${tag}`);
    if (VIEW_COUNT.test(tag)) failures.push(`tag states a view count: ${tag}`);
  }
  for (const tag of hashtags) {
    if (BANNED.test(tag)) failures.push(`hashtag has a banned claim word: ${tag}`);
    if (VIEW_COUNT.test(tag)) failures.push(`hashtag states a view count: ${tag}`);
  }
  if (!/https?:\/\//i.test(description)) failures.push("description has no evidence link");
  if (!/\/start\//i.test(description)) failures.push("description has no /start/ line");
  const startsAtEnd = description.trimEnd().endsWith(START_LINE) || description.trimEnd().endsWith(START_COMPACT);
  if (!startsAtEnd) failures.push("description does not end with /start/ line");
  if (!hashtags.every((h) => /^#[A-Za-z0-9]+$/.test(h))) failures.push("a hashtag has a space or bad character");
  if (new Set(hashtags.map((h) => h.toLowerCase())).size !== hashtags.length) failures.push("a hashtag is repeated");
  const minTags = p === "tiktok" ? 3 : p === "youtube" && kind === "short" ? 3 : p === "dailymotion" ? 0 : p === "youtube" && kind === "long" ? 3 : 0;
  const maxTags = p === "tiktok" ? 5 : p === "youtube" && kind === "short" ? 3 : p === "youtube" && kind === "long" ? 5 : p === "dailymotion" ? 3 : 0;
  if (hashtags.length < minTags || hashtags.length > maxTags) failures.push(`hashtags ${hashtags.length} outside ${minTags}-${maxTags}`);
  if (p === "rumble" && tags.length > 10) failures.push(`rumble tags ${tags.length} over 10`);
  if (p === "odysee" && tags.length > 5) failures.push(`odysee tags ${tags.length} over 5`);
  if (p === "youtube" && tags.length > 20) failures.push(`youtube tags ${tags.length} over 20`);
  if (p === "youtube" && kind === "short" && !/^#?Shorts$/i.test(hashtags[0] || "") && !hashtags.some((h) => /^#shorts$/i.test(h))) failures.push("youtube short has no #Shorts");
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
