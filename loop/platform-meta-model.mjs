// Exact per-platform metadata matrix from
// plans/AI-STUDIO-VIDEO-QUALITY-ANSWER-2026-12-17.md section D, harmonized
// word-for-word with bridge/out/2026-12-17-virality-open-questions-answer.md
// Q4 (unified_limit_table + authoritative_decisions).
// Placeholders: {GAME}, {GAME_TAG}, {CLIP_COUNT}, {HOOK}, {CREATOR},
// {ENTRY_PAGE_LINE}, {ATTRIBUTION}, {GAME_SLUG}, {GENRE}, {TOPIC_ANGLE}.
// Fill real subject data at render time; never invent stats.
import { START_LINE } from "../stream/seo.mjs";
import { LONG_CHAPTERS } from "../stream/lib/law.mjs";

export const MODEL_HOOK_TITLE = "Zero Margin Left";
export const MODEL_HOOK_SHORT = "Zero Margin";
export const ENTRY_PAGE_LINE = START_LINE;
// Q4: 500 chars cannot hold 5 chapter timestamps + CC BY-SA legal attribution.
export const YOUTUBE_DESCRIPTION_MAX_CHARS = 4800;
export const YOUTUBE_SHORT_DESCRIPTION_MAX_CHARS = 1200;
export const YOUTUBE_LONG_TAGS_CHARS_MIN = 350;
export const YOUTUBE_LONG_TAGS_CHARS_MAX = 450;
export const Q4_LIMITS = Object.freeze({
  youtube_shorts: Object.freeze({ title_min: 28, title_max: 50, title_max_hashtags: 1, desc_max: 1200, hashtag_min: 3, hashtag_max: 4, tag_min: 5, tag_max: 10, chapters_required: false }),
  youtube_long: Object.freeze({ title_min: 48, title_max: 58, title_max_hashtags: 0, desc_first_2_lines_max: 150, desc_max: 4800, hashtag_min: 0, hashtag_max: 2, tags_chars_min: 350, tags_chars_max: 450, tags_min: 10, tags_max: 16, chapters_required: true }),
  tiktok: Object.freeze({ title_min: 40, title_max: 120, desc_max: 2200, hashtag_min: 4, hashtag_max: 5, banned_tags: Object.freeze(["#fyp", "#foryou", "#foryoupage", "#viral"]) }),
  rumble: Object.freeze({ title_min: 30, title_max: 65, desc_max: 2500, hashtag_min: 4, hashtag_max: 5, category: "Gaming", licensing: "non_exclusive" }),
  odysee: Object.freeze({ title_min: 36, title_max: 75, desc_max: 3000, hashtag_min: 5, hashtag_max: 5, required_tags: Object.freeze(["gaming", "gameplay", "{game_slug}", "{genre}", "{topic_angle}"]) }),
  dailymotion: Object.freeze({ title_min: 42, title_max: 60, desc_max: 2500, hashtag_min: 6, hashtag_max: 8, channel: "videogames", language: "en" }),
});

export const MODEL_PLACEHOLDERS = Object.freeze([
  "{GAME}", "{GAME_TAG}", "{CLIP_COUNT}", "{HOOK}", "{CREATOR}", "{ENTRY_PAGE_LINE}",
  "{ATTRIBUTION}", "{GAME_SLUG}", "{GENRE}", "{TOPIC_ANGLE}",
]);

export const MODEL_TEMPLATES = Object.freeze({
  youtube: Object.freeze({
    short: Object.freeze({
      title: "{GAME}: {HOOK} #Shorts",
      description: "{CLIP_COUNT} distinct {GAME} raw gameplay cuts locked to a 120 BPM pace with original in-repo synthesized audio and SFX. Zero commentary, pure mechanical execution from {CREATOR}. Every frame pushes forward with zero repeated clips.\n\n#Shorts #{GAME_TAG} #Gaming\n\n{ENTRY_PAGE_LINE}",
      hashtags: ["#Shorts", "#{GAME_TAG}", "#Gaming"],
    }),
    long: Object.freeze({
      title: "{GAME} Raw Cuts: {HOOK} ({CLIP_COUNT} Clips)",
      description: "{CLIP_COUNT} non-repeating {GAME} raw cuts at 120 BPM.\nZero repeats, zero commentary, original in-repo audio.\n\n{TIMELINE}\n\nCC BY-SA 4.0 clip attribution: {ATTRIBUTION}\n\n#{GAME_TAG} #Gaming\n\n{ENTRY_PAGE_LINE}",
      hashtags: ["#{GAME_TAG}", "#Gaming"],
    }),
  }),
  tiktok: Object.freeze({
    short: Object.freeze({
      caption_hook: "{CLIP_COUNT} distinct {GAME} moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs.",
      full: "{CLIP_COUNT} distinct {GAME} moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs. #{GAME_TAG} #Gaming #RawGameplay #Clutch",
      hashtags: ["#{GAME_TAG}", "#Gaming", "#RawGameplay", "#Clutch"],
    }),
    long: Object.freeze({
      caption_hook: "{CLIP_COUNT} distinct {GAME} moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs.",
      full: "{CLIP_COUNT} distinct {GAME} moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs. #{GAME_TAG} #Gaming #RawGameplay #Clutch",
      hashtags: ["#{GAME_TAG}", "#Gaming", "#RawGameplay", "#Clutch"],
    }),
  }),
  rumble: Object.freeze({
    short: Object.freeze({
      title: "{GAME} Short Cuts: {HOOK} ({CLIP_COUNT} Clips)",
      description: "This raw {GAME} short-form edit packs {CLIP_COUNT} distinct gameplay moments from {CREATOR} into a continuous 120 BPM sequence with zero repeated clips and zero dead air. Every segment starts inside the action window, cutting strictly between 1.0 and 2.5 seconds across full-bleed vertical framing so the focal target stays clear from the opening frame to the final reset.\n\nRather than looping a handful of clips, the edit builds through four distinct beats: an immediate three-clip opening hook, rapid positioning context, rising multi-angle pressure, and a clean closing payoff that loops seamlessly back into frame zero. Subtle speed and camera-motion rotation keeps consecutive cuts visually distinct without distracting overlays or static lobby screens.\n\nAudio uses only the raw diegetic gameplay mix paired with an original in-repo synthesized pulse, rhythmic tick grid, tension pad, and beat-locked cut accents, mastered to -14 LUFS with true peaks capped at -1.0 dBTP. Watch the top-left cut counter advance across all {CLIP_COUNT} moments as the pace tightens into the final second.",
      hashtags: [],
      tags: ["{GAME}", "raw gameplay", "short cuts", "high tempo"],
    }),
    long: Object.freeze({
      title: "{GAME} Full Sequence: {HOOK} ({CLIP_COUNT} Cuts)",
      description: "This extended {GAME} compilation sequences {CLIP_COUNT} non-repeating raw gameplay segments from {CREATOR} into a high-tempo 16:9 showcase built without static lobby stalls or audio lulls. Every chapter stays under twelve seconds and transitions on a 120 BPM grid, rotating subtle crop motion and playback cadence so each confrontation reads clearly from start to finish.\n\nOpening with a three-second cold hook pulled from late-session intensity, the sequence steps through early positioning pressure, escalating mid-match engagements, tight-angle clutches, and a decisive final act. All segments are sourced from windows kept strictly separate from our vertical cut, ensuring a fresh viewing path across the full runtime.\n\nOriginal in-repo synthesized bass pulse, rhythmic percussive ticks, and transient cut accents reinforce the raw diegetic game sound at a steady -14 LUFS with true peaks limited to -1.0 dBTP and zero clipped samples.\n\nTimeline:\n{TIMELINE}",
      hashtags: [],
      tags: ["{GAME}", "raw gameplay", "full sequence", "{CREATOR}", "high tempo"],
    }),
  }),
  odysee: Object.freeze({
    short: Object.freeze({
      title: "{GAME} Fast Cut Reel: {HOOK} Through {CLIP_COUNT} Unique Clips",
      description: "Built exclusively from {CLIP_COUNT} unique {GAME} gameplay clips recorded by {CREATOR}, this vertical reel removes every pause between engagements to maintain non-stop forward momentum. Each cut runs on a half-second beat grid in full-bleed 9:16 framing, keeping action centered away from platform interface margins while tracking progression in the top-left corner.\n\nThe pacing moves deliberately from a three-cut opening hook into setup context, sustained escalation, and a clean closing strike engineered to loop back into the first frame. Alternating subtle push-ins, lateral pans, and slight tempo shifts keeps every transition crisp while preserving clear target readability throughout the sequence.\n\nSound design pairs raw in-game transients with an original synthesized sub pulse, rhythmic clock layer, filtered pad, and beat-aligned impact hits generated in-repo. Normalized to -14 LUFS with true peaks held below -1.0 dBTP, the mix stays punchy across mobile speakers and headphones alike with zero commentary and zero repeated source footage.",
      hashtags: [],
      tags: ["gaming", "gameplay", "{GAME_SLUG}", "{GENRE}", "{TOPIC_ANGLE}"],
    }),
    long: Object.freeze({
      title: "{GAME} Extended Run: {HOOK} Over {CLIP_COUNT} Raw Gameplay Cuts",
      description: "Across {CLIP_COUNT} distinct {GAME} gameplay cuts contributed by {CREATOR}, this full-length 16:9 edit eliminates dead air, idle menus, and repeated segments in favor of sustained tactical momentum. Every chapter runs twelve seconds or less and advances across four escalating acts while a live cut counter tracks progress in the upper-left corner.\n\nThe video opens with three rapid-fire peak clips before settling into early map control, multi-angle pressure chains, and late-round survival plays. Every source window is reserved exclusively for this widescreen release, avoiding any overlap with short-form cuts while keeping visual activity high from the first second to the final resolution.\n\nSound relies solely on raw game audio reinforced by an in-repo synthesized rhythmic bed, harmonic tension sweep, and cut-impact accents, cleanly mastered to -14 LUFS and capped at -1.0 dBTP with zero clipped samples.\n\nTimeline:\n{TIMELINE}",
      hashtags: [],
      tags: ["gaming", "gameplay", "{GAME_SLUG}", "{GENRE}", "{TOPIC_ANGLE}"],
    }),
  }),
  dailymotion: Object.freeze({
    short: Object.freeze({
      title: "{GAME} Rapid Reel: {HOOK} in {CLIP_COUNT} Moments",
      description: "Experience {CLIP_COUNT} distinct {GAME} moments from {CREATOR} condensed into one continuous vertical cut with zero repeated clips and zero idle frames. Every transition hits on a 120 BPM tempo inside full-bleed 9:16 framing, locking viewer focus onto the active engagement zone while keeping all screen edges clear for clean playback.\n\nThe edit opens with three rapid peak-action cuts inside the first three seconds, then steps through setup, rising threat density, and a sharp closing payoff engineered to loop back into frame zero. Subtle camera pans and slight speed variations differentiate consecutive engagements without cluttering the frame.\n\nAudio blends raw gameplay sound with an original in-repo synthesized pulse, rhythmic grid, atmospheric pad, and transient cut hits mastered to -14 LUFS at -1.0 dBTP true peak ceiling, delivering crisp clarity with zero narration.\n\n#{GAME_TAG} #Gaming #RawGameplay #ShortForm #HighTempo #GameplayCuts",
      hashtags: ["#{GAME_TAG}", "#Gaming", "#RawGameplay", "#ShortForm", "#HighTempo", "#GameplayCuts"],
      paused: true,
    }),
    long: Object.freeze({
      title: "{GAME} Long Edit: {HOOK} | {CLIP_COUNT} Cuts",
      description: "Featuring {CLIP_COUNT} non-overlapping {GAME} gameplay clips from {CREATOR}, this widescreen edit cuts out static downtime to deliver continuous action across four structured acts. Each chapter stays capped at twelve seconds on a 120 BPM pace, pairing crisp color grading and subtle motion shifts with a clean top-left progression counter.\n\nStarting with a three-second cold open of late-round highlights, the timeline moves systematically from early positioning into heavy mid-game pressure, rapid-fire exchanges, and a clean final resolution. None of the source segments overlap with our vertical release, providing an independent long-form viewing experience.\n\nAn original in-repo synthesized bass pulse, percussive tick layer, filtered tension pad, and impact accents back the raw gameplay audio at -14 LUFS integrated loudness and -1.0 dBTP max true peak with zero clipping.\n\nTimeline:\n{TIMELINE}\n\n#{GAME_TAG} #Gaming #RawGameplay #Widescreen #GameplayEdit #NoCommentary",
      hashtags: ["#{GAME_TAG}", "#Gaming", "#RawGameplay", "#Widescreen", "#GameplayEdit", "#NoCommentary"],
      paused: true,
    }),
  }),
});

export function timelineText() {
  const stamp = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return LONG_CHAPTERS.map((c) => `${stamp(c.start)} - ${c.title}`).join("\n");
}

export function fillTemplate(template, vars) {
  let out = String(template ?? "");
  for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
  if (/{[A-Z_]+}/.test(out)) throw new Error(`UNFILLED_PLACEHOLDER: ${out.match(/{[A-Z_]+}/)[0]}`);
  return out;
}

const slugify = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const cleanTag = (value) => String(value ?? "").replace(/[,#]+/g, " ").replace(/\s+/g, " ").trim();

/** Q4: YouTube Shorts 5-10 search tags. */
export function youtubeShortTags({ game, gameTag }) {
  const candidates = [
    game, `${game} shorts`, `${game} gameplay`, `${game} clips`, gameTag,
    `${game} raw gameplay`, `${game} highlights`, "raw gameplay", "gaming shorts", "high tempo gameplay",
  ].map(cleanTag).filter(Boolean);
  const unique = [...new Set(candidates)];
  return unique.slice(0, Math.min(8, unique.length));
}

/** Q4: YouTube Long 10-16 search tags totalling 350-450 chars. */
export function youtubeLongTags({ game, gameTag, hook, creator }) {
  const descriptors = [
    "raw gameplay highlights 2026", "no commentary gameplay edit", "high tempo clutch moments",
    "frame proof full breakdown", "ranked match best plays", "esports gameplay compilation",
    "full sequence action chapters", "moment by moment analysis", "fast paced gameplay cuts",
    "original synthesized audio", "unique clips zero repeats", "gameplay guide and tips",
    "patch meta breakdown", "best moments compilation", "full match gameplay recap",
    "intense clutch plays today", "vertical shorts raw gameplay", "widescreen gameplay edit",
  ];
  const candidates = [];
  const push = (value) => {
    const t = cleanTag(value);
    if (t && !candidates.includes(t)) candidates.push(t);
  };
  push(game);
  push(`${game} gameplay`);
  for (const d of descriptors) push(`${game} ${d}`);
  push(gameTag);
  push(cleanTag(creator));
  push(cleanTag(hook));
  const picked = [];
  for (const tag of candidates) {
    if (picked.length >= 16) break;
    const next = [...picked, tag];
    const len = next.join(",").length;
    if (len > 450) continue;
    picked.push(tag);
    if (picked.length >= 10 && picked.join(",").length >= 350) break;
  }
  if (picked.length < 10 || picked.join(",").length < 350 || picked.join(",").length > 450) {
    throw new Error(`YOUTUBE_LONG_TAGS_INVALID: ${picked.length} tags, ${picked.join(",").length} chars`);
  }
  return picked;
}

export function fillModelCopy({ platform, kind, game, gameTag, clipCount, hookTitle = MODEL_HOOK_TITLE, creator = "Twitch", creators = null, genre = "gaming", topicAngle = null, attribution = null }) {
  const k = kind === "short" ? "short" : "long";
  const spec = MODEL_TEMPLATES[platform]?.[k];
  if (!spec) throw new Error(`NO_MODEL_TEMPLATE ${platform}:${k}`);
  let hook = hookTitle;
  if (platform === "youtube" && kind === "long" && game.length > 19) {
    const probe = fillTemplate(spec.title, { GAME: game, HOOK: hookTitle, CLIP_COUNT: clipCount });
    if (probe.length > 58) hook = MODEL_HOOK_SHORT;
  }
  if (platform === "youtube" && kind === "short" && game.length > 19) hook = MODEL_HOOK_SHORT;
  const vars = {
    GAME: game,
    GAME_TAG: gameTag,
    CLIP_COUNT: clipCount,
    HOOK: hook,
    CREATOR: creator,
    ENTRY_PAGE_LINE,
    TIMELINE: timelineText(),
    GAME_SLUG: slugify(game),
    GENRE: genre || "gaming",
    TOPIC_ANGLE: topicAngle || slugify(hookTitle || "clutch-plays"),
    ATTRIBUTION: attribution || (Array.isArray(creators) && creators.length ? creators.join(", ") : creator),
  };
  const hashtags = (spec.hashtags || []).map((h) => fillTemplate(h, vars));
  if (platform === "tiktok") {
    const caption_hook = fillTemplate(spec.caption_hook, vars);
    const caption = fillTemplate(spec.full, vars);
    return {
      title: "ZERO MARGIN LEFT",
      description: caption,
      caption_hook,
      caption,
      hashtags,
      tags: [],
    };
  }
  let title = fillTemplate(spec.title, vars);
  if (platform === "youtube" && kind === "long") {
    const fit = (value) => {
      let out = value;
      if (out.length < 48) out = `${out} 2026`;
      if (out.length < 48) out = `${out} Frame Proof`;
      return out;
    };
    title = fit(title);
    if ((title.length < 48 || title.length > 58) && hook !== MODEL_HOOK_SHORT) {
      vars.HOOK = MODEL_HOOK_SHORT;
      title = fit(fillTemplate(spec.title, vars));
    }
    if (title.length < 48 || title.length > 58) throw new Error(`YOUTUBE_LONG_TITLE_LENGTH: ${title.length} "${title}"`);
  }
  let description = fillTemplate(spec.description, vars);
  if (platform === "youtube" && kind === "short" && description.length > YOUTUBE_SHORT_DESCRIPTION_MAX_CHARS) {
    throw new Error(`YOUTUBE_DESCRIPTION_OVER_${YOUTUBE_SHORT_DESCRIPTION_MAX_CHARS}: ${description.length}`);
  }
  if (platform === "youtube" && kind === "long" && description.length > YOUTUBE_DESCRIPTION_MAX_CHARS) {
    throw new Error(`YOUTUBE_DESCRIPTION_OVER_${YOUTUBE_DESCRIPTION_MAX_CHARS}: ${description.length}`);
  }
  let tags;
  if (platform === "rumble" || platform === "odysee") tags = (spec.tags || []).map((t) => fillTemplate(t, vars));
  else if (platform === "youtube" && kind === "long") tags = youtubeLongTags({ game, gameTag, hook: hookTitle, creator });
  else if (platform === "youtube" && kind === "short") tags = youtubeShortTags({ game, gameTag });
  else if (platform === "dailymotion") tags = hashtags.map((h) => h.slice(1));
  else tags = hashtags.map((h) => h.slice(1));
  const out = {
    title,
    description,
    hashtags,
    tags,
    ...(spec.paused ? { paused: true } : {}),
  };
  if (platform === "rumble") {
    out.category = "Gaming";
    out.licensing = "non_exclusive";
  }
  if (platform === "odysee") {
    out.claim_slug = slugify(`${game}-${hookTitle}`).slice(0, 60).replace(/-+$/g, "");
  }
  if (platform === "dailymotion") {
    out.channel = "videogames";
    out.category = "videogames";
    out.language = "en";
  }
  return out;
}

function countWords(text) {
  return (String(text ?? "").match(/\S+/g) || []).length;
}

export function validateModelCopy(meta) {
  const failures = [];
  const p = meta?.platform;
  const kind = meta?.kind;
  const title = String(meta?.title ?? "");
  const description = String(meta?.description ?? "");
  const hashtags = Array.isArray(meta?.hashtags) ? meta.hashtags : [];
  const tags = Array.isArray(meta?.tags) ? meta.tags : [];
  const titleTags = title.match(/#[A-Za-z0-9_]+/g) || [];
  const descHashtags = description.match(/#[A-Za-z0-9_]+/g) || [];
  const banned = new Set((Q4_LIMITS.tiktok.banned_tags || []).map((t) => t.toLowerCase()));
  for (const h of [...hashtags, ...titleTags, ...descHashtags]) {
    if (banned.has(String(h).toLowerCase())) failures.push(`banned hashtag ${h}`);
  }
  if (p === "youtube" && kind === "short") {
    const lim = Q4_LIMITS.youtube_shorts;
    if (title.length < lim.title_min || title.length > lim.title_max) failures.push(`youtube short title ${title.length} chars outside ${lim.title_min}-${lim.title_max}`);
    if (titleTags.length > 0) {
      if (titleTags.length !== 1 || !/#Shorts$/i.test(title)) failures.push("youtube short title may only carry optional #Shorts at the end");
    }
    if (description.length > lim.desc_max) failures.push(`youtube short description ${description.length} chars >${lim.desc_max}`);
    if (hashtags.length < lim.hashtag_min || hashtags.length > lim.hashtag_max) failures.push(`youtube short hashtags ${hashtags.length}, need ${lim.hashtag_min}-${lim.hashtag_max}`);
    if (tags.length < lim.tag_min || tags.length > lim.tag_max) failures.push(`youtube short tags ${tags.length}, need ${lim.tag_min}-${lim.tag_max}`);
  }
  if (p === "youtube" && kind === "long") {
    const lim = Q4_LIMITS.youtube_long;
    if (title.length < lim.title_min || title.length > lim.title_max) failures.push(`youtube long title ${title.length} outside ${lim.title_min}-${lim.title_max}`);
    if (titleTags.length > 0) failures.push(`youtube long title has ${titleTags.length} hashtag(s), need 0`);
    if (description.length > lim.desc_max) failures.push(`youtube long description ${description.length} chars >${lim.desc_max}`);
    const firstTwo = description.split(/\r?\n/).slice(0, 2).join(" ").trim();
    if (firstTwo.length > lim.desc_first_2_lines_max) failures.push(`youtube long description first two lines ${firstTwo.length} chars >${lim.desc_first_2_lines_max}`);
    const stamps = description.match(/^\s*\d{1,2}:\d{2}\b/gm) || [];
    if (stamps.length < 5) failures.push(`youtube long description chapter timestamps ${stamps.length}, need 5`);
    if (stamps.length && !/^\s*00:00\b/.test(stamps[0])) failures.push("youtube long chapter timestamps must start at 00:00");
    if (!/CC[- ]BY[- ]SA\s*4\.0/i.test(description)) failures.push("youtube long description needs a CC BY-SA 4.0 attribution list");
    if (hashtags.length < lim.hashtag_min || hashtags.length > lim.hashtag_max) failures.push(`youtube long hashtags ${hashtags.length}, need ${lim.hashtag_min}-${lim.hashtag_max}`);
    if (tags.length < lim.tags_min || tags.length > lim.tags_max) failures.push(`youtube long tags ${tags.length}, need ${lim.tags_min}-${lim.tags_max}`);
    if (tags.length) {
      const chars = tags.join(",").length;
      if (chars < lim.tags_chars_min || chars > lim.tags_chars_max) failures.push(`youtube long tags chars ${chars} outside ${lim.tags_chars_min}-${lim.tags_chars_max}`);
    }
  }
  if (p === "tiktok") {
    const hook = String(meta?.caption_hook ?? "");
    const lim = Q4_LIMITS.tiktok;
    if (hook.length < lim.title_min || hook.length > lim.title_max) failures.push(`tiktok caption hook ${hook.length} outside ${lim.title_min}-${lim.title_max}`);
    if (description.length > lim.desc_max) failures.push(`tiktok description ${description.length} chars >${lim.desc_max}`);
    if (hashtags.length < lim.hashtag_min || hashtags.length > lim.hashtag_max) failures.push(`tiktok hashtags ${hashtags.length}, need ${lim.hashtag_min}-${lim.hashtag_max}`);
  }
  if (p === "rumble") {
    const lim = Q4_LIMITS.rumble;
    if (title.length < lim.title_min || title.length > lim.title_max) failures.push(`rumble title ${title.length} outside ${lim.title_min}-${lim.title_max}`);
    if (description.length > lim.desc_max) failures.push(`rumble description ${description.length} chars >${lim.desc_max}`);
    const words = countWords(description);
    if (words < 120 || words > 300) failures.push(`rumble description ${words} words outside 120-300 (exact model template)`);
    if (kind === "long" && (description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length < 3) failures.push("rumble long description needs Timeline with >=3 timestamps");
    if (hashtags.length !== 0) failures.push("rumble uses tags, not hashtags");
    if (tags.length < lim.hashtag_min || tags.length > lim.hashtag_max) failures.push(`rumble tags ${tags.length}, need ${lim.hashtag_min}-${lim.hashtag_max}`);
    if (String(meta?.category ?? lim.category).toLowerCase() !== "gaming") failures.push(`rumble category ${meta?.category}, need Gaming`);
    if (String(meta?.licensing ?? lim.licensing).toLowerCase() !== "non_exclusive") failures.push(`rumble licensing ${meta?.licensing}, need non_exclusive`);
  }
  if (p === "odysee") {
    const lim = Q4_LIMITS.odysee;
    if (title.length < lim.title_min || title.length > lim.title_max) failures.push(`odysee title ${title.length} outside ${lim.title_min}-${lim.title_max}`);
    if (description.length > lim.desc_max) failures.push(`odysee description ${description.length} chars >${lim.desc_max}`);
    const words = countWords(description);
    if (words < 120 || words > 300) failures.push(`odysee description ${words} words outside 120-300 (exact model template)`);
    if (kind === "long" && (description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length < 3) failures.push("odysee long description needs Timeline with >=3 timestamps");
    if (hashtags.length !== 0) failures.push("odysee uses tags, not hashtags");
    if (tags.length !== 5) failures.push(`odysee tags ${tags.length}, need 5`);
    if (!tags.slice(0, 5).some((t) => String(t).toLowerCase() === "gaming")) failures.push("odysee tags missing gaming");
    if (!tags.slice(0, 5).some((t) => String(t).toLowerCase() === "gameplay")) failures.push("odysee tags missing gameplay");
    if (meta?.claim_slug !== undefined && meta?.claim_slug !== null) {
      const s = String(meta.claim_slug);
      if (s.length > 60 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) failures.push(`odysee claim_slug ${s} must be kebab-case max 60 chars`);
    }
  }
  if (p === "dailymotion") {
    const lim = Q4_LIMITS.dailymotion;
    if (title.length < lim.title_min || title.length > lim.title_max) failures.push(`dailymotion title ${title.length} outside ${lim.title_min}-${lim.title_max}`);
    if (description.length > lim.desc_max) failures.push(`dailymotion description ${description.length} chars >${lim.desc_max}`);
    const words = countWords(description);
    if (words < 120 || words > 300) failures.push(`dailymotion description ${words} words outside 120-300 (exact model template)`);
    if (kind === "long" && (description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length < 3) failures.push("dailymotion long description needs Timeline with >=3 timestamps");
    if (hashtags.length < lim.hashtag_min || hashtags.length > lim.hashtag_max) failures.push(`dailymotion hashtags ${hashtags.length}, need ${lim.hashtag_min}-${lim.hashtag_max}`);
    if (tags.length !== 6) failures.push(`dailymotion tags ${tags.length}, need 6`);
    if (String(meta?.channel ?? meta?.category ?? "").toLowerCase() !== "videogames") failures.push(`dailymotion channel ${meta?.channel ?? meta?.category}, need videogames`);
    if (String(meta?.language ?? lim.language).toLowerCase() !== "en") failures.push("dailymotion language need en");
  }
  return failures;
}
