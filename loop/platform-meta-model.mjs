// Exact per-platform metadata matrix from
// plans/AI-STUDIO-VIDEO-QUALITY-ANSWER-2026-12-17.md section D.
// Placeholders: {GAME}, {GAME_TAG}, {CLIP_COUNT}, {HOOK}, {CREATOR},
// {ENTRY_PAGE_LINE}. Fill real subject data at render time; never invent stats.
import { START_LINE } from "../stream/seo.mjs";
import { LONG_CHAPTERS } from "../stream/lib/law.mjs";

export const MODEL_HOOK_TITLE = "Zero Margin Left";
export const MODEL_HOOK_SHORT = "Zero Margin";
export const ENTRY_PAGE_LINE = START_LINE;
export const YOUTUBE_DESCRIPTION_MAX_CHARS = 500;

export const MODEL_PLACEHOLDERS = Object.freeze([
  "{GAME}", "{GAME_TAG}", "{CLIP_COUNT}", "{HOOK}", "{CREATOR}", "{ENTRY_PAGE_LINE}",
]);

export const MODEL_TEMPLATES = Object.freeze({
  youtube: Object.freeze({
    short: Object.freeze({
      title: "{GAME}: {HOOK} #Shorts",
      description: "{CLIP_COUNT} distinct {GAME} raw gameplay cuts locked to a 120 BPM pace with original in-repo synthesized audio and SFX. Zero commentary, pure mechanical execution from {CREATOR}. Every frame pushes forward with zero repeated clips.\n\n#Shorts #{GAME_TAG} #Gaming #RawGameplay\n\n{ENTRY_PAGE_LINE}",
      hashtags: ["#Shorts", "#{GAME_TAG}", "#Gaming", "#RawGameplay"],
    }),
    long: Object.freeze({
      title: "{GAME} Raw Cuts: {HOOK} ({CLIP_COUNT} Clips)",
      description: "{CLIP_COUNT} non-repeating {GAME} raw gameplay segments cut to a 120 BPM pace with original in-repo synthesized audio and SFX. Sourced from {CREATOR} highlights across four escalation acts with zero dead air and no timestamps.\n\n#{GAME_TAG} #Gaming #RawGameplay #NoCommentary #GameplayEdit #HighTempo\n\n{ENTRY_PAGE_LINE}",
      hashtags: ["#{GAME_TAG}", "#Gaming", "#RawGameplay", "#NoCommentary", "#GameplayEdit", "#HighTempo"],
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
      title: "{GAME} Short Cuts: {HOOK} Across {CLIP_COUNT} Rapid Clips",
      description: "This raw {GAME} short-form edit packs {CLIP_COUNT} distinct gameplay moments from {CREATOR} into a continuous 120 BPM sequence with zero repeated clips and zero dead air. Every segment starts inside the action window, cutting strictly between 1.0 and 2.5 seconds across full-bleed vertical framing so the focal target stays clear from the opening frame to the final reset.\n\nRather than looping a handful of clips, the edit builds through four distinct beats: an immediate three-clip opening hook, rapid positioning context, rising multi-angle pressure, and a clean closing payoff that loops seamlessly back into frame zero. Subtle speed and camera-motion rotation keeps consecutive cuts visually distinct without distracting overlays or static lobby screens.\n\nAudio uses only the raw diegetic gameplay mix paired with an original in-repo synthesized pulse, rhythmic tick grid, tension pad, and beat-locked cut accents, mastered to -14 LUFS with true peaks capped at -1.0 dBTP. Watch the top-left cut counter advance across all {CLIP_COUNT} moments as the pace tightens into the final second.",
      hashtags: [],
      tags: ["{GAME}", "raw gameplay", "short cuts", "{CREATOR}", "high tempo", "gaming highlights"],
    }),
    long: Object.freeze({
      title: "{GAME} Full Sequence: {HOOK} Inside {CLIP_COUNT} Action Chapters",
      description: "This extended {GAME} compilation sequences {CLIP_COUNT} non-repeating raw gameplay segments from {CREATOR} into a high-tempo 16:9 showcase built without static lobby stalls or audio lulls. Every chapter stays under twelve seconds and transitions on a 120 BPM grid, rotating subtle crop motion and playback cadence so each confrontation reads clearly from start to finish.\n\nOpening with a three-second cold hook pulled from late-session intensity, the sequence steps through early positioning pressure, escalating mid-match engagements, tight-angle clutches, and a decisive final act. All segments are sourced from windows kept strictly separate from our vertical cut, ensuring a fresh viewing path across the full runtime.\n\nOriginal in-repo synthesized bass pulse, rhythmic percussive ticks, and transient cut accents reinforce the raw diegetic game sound at a steady -14 LUFS with true peaks limited to -1.0 dBTP and zero clipped samples.\n\nTimeline:\n{TIMELINE}",
      hashtags: [],
      tags: ["{GAME}", "raw gameplay", "full sequence", "{CREATOR}"],
    }),
  }),
  odysee: Object.freeze({
    short: Object.freeze({
      title: "{GAME} Fast Cut Reel: {HOOK} Through {CLIP_COUNT} Unique Clips",
      description: "Built exclusively from {CLIP_COUNT} unique {GAME} gameplay clips recorded by {CREATOR}, this vertical reel removes every pause between engagements to maintain non-stop forward momentum. Each cut runs on a half-second beat grid in full-bleed 9:16 framing, keeping action centered away from platform interface margins while tracking progression in the top-left corner.\n\nThe pacing moves deliberately from a three-cut opening hook into setup context, sustained escalation, and a clean closing strike engineered to loop back into the first frame. Alternating subtle push-ins, lateral pans, and slight tempo shifts keeps every transition crisp while preserving clear target readability throughout the sequence.\n\nSound design pairs raw in-game transients with an original synthesized sub pulse, rhythmic clock layer, filtered pad, and beat-aligned impact hits generated in-repo. Normalized to -14 LUFS with true peaks held below -1.0 dBTP, the mix stays punchy across mobile speakers and headphones alike with zero commentary and zero repeated source footage.",
      hashtags: [],
      tags: ["{GAME}", "vertical gaming", "raw cuts", "{CREATOR}", "gameplay reel", "120 bpm"],
    }),
    long: Object.freeze({
      title: "{GAME} Extended Run: {HOOK} Over {CLIP_COUNT} Raw Gameplay Cuts",
      description: "Across {CLIP_COUNT} distinct {GAME} gameplay cuts contributed by {CREATOR}, this full-length 16:9 edit eliminates dead air, idle menus, and repeated segments in favor of sustained tactical momentum. Every chapter runs twelve seconds or less and advances across four escalating acts while a live cut counter tracks progress in the upper-left corner.\n\nThe video opens with three rapid-fire peak clips before settling into early map control, multi-angle pressure chains, and late-round survival plays. Every source window is reserved exclusively for this widescreen release, avoiding any overlap with short-form cuts while keeping visual activity high from the first second to the final resolution.\n\nSound relies solely on raw game audio reinforced by an in-repo synthesized rhythmic bed, harmonic tension sweep, and cut-impact accents, cleanly mastered to -14 LUFS and capped at -1.0 dBTP with zero clipped samples.\n\nTimeline:\n{TIMELINE}",
      hashtags: [],
      tags: ["{GAME}", "extended gameplay", "raw cuts", "{CREATOR}"],
    }),
  }),
  dailymotion: Object.freeze({
    short: Object.freeze({
      title: "{GAME} Rapid Reel: {HOOK} Across {CLIP_COUNT} Distinct Moments",
      description: "Experience {CLIP_COUNT} distinct {GAME} moments from {CREATOR} condensed into one continuous vertical cut with zero repeated clips and zero idle frames. Every transition hits on a 120 BPM tempo inside full-bleed 9:16 framing, locking viewer focus onto the active engagement zone while keeping all screen edges clear for clean playback.\n\nThe edit opens with three rapid peak-action cuts inside the first three seconds, then steps through setup, rising threat density, and a sharp closing payoff engineered to loop back into frame zero. Subtle camera pans and slight speed variations differentiate consecutive engagements without cluttering the frame.\n\nAudio blends raw gameplay sound with an original in-repo synthesized pulse, rhythmic grid, atmospheric pad, and transient cut hits mastered to -14 LUFS at -1.0 dBTP true peak ceiling, delivering crisp clarity with zero narration.\n\n#{GAME_TAG} #Gaming #RawGameplay #ShortForm #HighTempo #GameplayCuts",
      hashtags: ["#{GAME_TAG}", "#Gaming", "#RawGameplay", "#ShortForm", "#HighTempo", "#GameplayCuts"],
      paused: true,
    }),
    long: Object.freeze({
      title: "{GAME} Widescreen Edit: {HOOK} With {CLIP_COUNT} Action Cuts",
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

export function fillModelCopy({ platform, kind, game, gameTag, clipCount, hookTitle = MODEL_HOOK_TITLE, creator = "Twitch" }) {
  const k = kind === "short" ? "short" : "long";
  const spec = MODEL_TEMPLATES[platform]?.[k];
  if (!spec) throw new Error(`NO_MODEL_TEMPLATE ${platform}:${k}`);
  const hook = game.length > 19 && platform === "youtube" ? MODEL_HOOK_SHORT : hookTitle;
  const vars = {
    GAME: game,
    GAME_TAG: gameTag,
    CLIP_COUNT: clipCount,
    HOOK: hook,
    CREATOR: creator,
    ENTRY_PAGE_LINE,
    TIMELINE: timelineText(),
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
  const title = fillTemplate(spec.title, vars);
  let description = fillTemplate(spec.description, vars);
  if (platform === "youtube" && description.length > YOUTUBE_DESCRIPTION_MAX_CHARS) {
    throw new Error(`YOUTUBE_DESCRIPTION_OVER_500: ${description.length}`);
  }
  let tags;
  if (platform === "rumble" || platform === "odysee") tags = (spec.tags || []).map((t) => fillTemplate(t, vars));
  else if (platform === "dailymotion") tags = hashtags.map((h) => h.slice(1));
  else tags = hashtags.map((h) => h.slice(1));
  return {
    title,
    description,
    hashtags,
    tags,
    ...(spec.paused ? { paused: true } : {}),
  };
}

export function validateModelCopy(meta) {
  const failures = [];
  const p = meta?.platform;
  const kind = meta?.kind;
  const title = String(meta?.title ?? "");
  const description = String(meta?.description ?? "");
  const hashtags = Array.isArray(meta?.hashtags) ? meta.hashtags : [];
  const tags = Array.isArray(meta?.tags) ? meta.tags : [];
  if (p === "youtube" && kind === "short") {
    if (title.length >= 48) failures.push(`youtube short title ${title.length} chars, need <48`);
    if (!title.endsWith("#Shorts")) failures.push("youtube short title must end with #Shorts");
    if (description.length > YOUTUBE_DESCRIPTION_MAX_CHARS) failures.push(`youtube short description ${description.length} chars >500`);
    if (hashtags.length !== 4) failures.push(`youtube short hashtags ${hashtags.length}, need 4`);
  }
  if (p === "youtube" && kind === "long") {
    if (title.length < 42 || title.length > 58) failures.push(`youtube long title ${title.length} outside 42-58`);
    if (description.length > YOUTUBE_DESCRIPTION_MAX_CHARS) failures.push(`youtube long description ${description.length} chars >500`);
    if (hashtags.length !== 6) failures.push(`youtube long hashtags ${hashtags.length}, need 6`);
  }
  if (p === "tiktok") {
    const hook = String(meta?.caption_hook ?? "");
    if (hook.length < 60 || hook.length > 120) failures.push(`tiktok caption hook ${hook.length} outside 60-120`);
    if (hashtags.length !== 4) failures.push(`tiktok hashtags ${hashtags.length}, need 4`);
  }
  if (["rumble", "odysee", "dailymotion"].includes(p)) {
    if (title.length < 55 || title.length > 75) failures.push(`${p} title ${title.length} outside 55-75`);
    const words = (description.match(/\S+/g) || []).length;
    if (words < 120 || words > 300) failures.push(`${p} description ${words} words outside 120-300 (exact model template)`);
    if (kind === "long" && (description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length < 3) failures.push(`${p} long description needs Timeline with >=3 timestamps`);
  }
  if (p === "rumble") {
    if (hashtags.length !== 0) failures.push("rumble uses tags, not hashtags");
    const want = kind === "short" ? 6 : 4;
    if (tags.length !== want) failures.push(`rumble ${kind} tags ${tags.length}, need ${want}`);
  }
  if (p === "odysee") {
    if (hashtags.length !== 0) failures.push("odysee uses tags, not hashtags");
    const want = kind === "short" ? 6 : 4;
    if (tags.length !== want) failures.push(`odysee ${kind} tags ${tags.length}, need ${want}`);
  }
  if (p === "dailymotion") {
    if (hashtags.length !== 6) failures.push(`dailymotion hashtags ${hashtags.length}, need 6`);
    if (tags.length !== 6) failures.push(`dailymotion tags ${tags.length}, need 6`);
    if (description.length > 3000) failures.push(`dailymotion description ${description.length} >3000`);
  }
  return failures;
}
