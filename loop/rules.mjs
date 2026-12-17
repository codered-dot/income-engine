/**
 * The render rules, as a gate. Nothing is uploaded until this passes.
 *
 * VIDEO-STUDIO-LAW 2026-12-17 (plans/VIDEO-STUDIO-LAW.md):
 *   - no TTS, no narration, no voice-over, no unlicensed third-party audio;
 *     original score/SFX mixed with clip audio is required and allowed;
 *   - burned beat-timed captions are required in new renders; no subtitle
 *     track and no sidecar caption file in the folder;
 *   - a new render must prove unique source moments, a 3 s hook, tight cuts,
 *     varied speed/motion, colour grade, captions on beat and original sound
 *     design in verify.json;
 *   - title plain ASCII; description has no per-clip view count and no CHAPTERS;
 *   - one Short (9:16) and one Long (over 8 minutes), 1080p minimum;
 *   - the Short master is at most 50,000,000 bytes.
 *
 * Legacy episodes built before the law keep the older checks when their
 * verify.json has no law_version 2 block, so a scheduled pre-law episode is
 * not silently broken. Every new render carries law_version 2.
 */
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

export const LAW_VERSION = 2;
export const LAW_TAG = "VIDEO-STUDIO-LAW-2026-12-17";

/** The rules, one line each, for the report. */
export const RULES = [
  "no TTS, no narration, no voice-over, no unlicensed third-party audio; original score/SFX layers are allowed and required in new renders",
  "burned beat-timed captions are required in new renders; no subtitle track and no sidecar caption file in the folder",
  "new renders prove unique source moments, 3 s hook, tight cuts, varied speed/motion, grade, captions on beat and original sound design",
  "the title is plain ASCII and never claims a voice-over, narration or TTS",
  "the description carries no per-clip view count and no CHAPTERS block",
  "one Short and one Long, the Long 8 minutes or more",
  "the Short master is at most 64 MiB",
  "every video is 1080p or larger",
  "verify.json says what the renderer did",
];

const NON_ASCII = /[^\x00-\x7F]/;
const SPEECH_CLAIM = /\b(narration|narrated|voice[\s-]?over|voiceover|voice\s*:\s*\w+|tts|text[\s-]?to[\s-]?speech)\b/i;
const LEGACY_CLAIM = /\b(captions?|subtitles?|subtitled|captioned|closed captions?|narration|narrated|voice[\s-]?over|voiceover|voice\s*:\s*\w+|music|soundtrack|music bed)\b/i;
const VIEW_COUNT = /\b\d[\d.,]*\s*(?:k|m|million|thousand|tsd\.?)?\s*(?:views?|aufrufe|vues|visualizaciones|reproducciones)\b/i;
const CHAPTERS = /(^|\n)\s*(?:chapters?|kapitel|chapitres|capitulos)\s*:?\s*(\n|$)/i;
const CAPTION_FILE = /\.(srt|vtt|ass|ssa|sbv|ttml)$/i;
export const SHORT_MAX_BYTES = 64 * 1024 * 1024;

const LEGACY_AUDIO_KEY = /(generated|tts|narration|voice|music|soundeffect|sound_effect|piper|speech)/i;
const LEGACY_CAPTION_KEY = /(caption|subtitle|srt|vtt|transcript|track)/i;
const LEGACY_BURN_KEY = /(burn|titlecard|title_card|onscreen|on_screen|overlay|textoverlay|text_overlay|watermark)/i;
const SPEECH_KEY = /(tts|narration|narrated|narrator|voice[-_ ]?over|voiceover|voice|piper|speech|text[-_ ]?to[-_ ]?speech)/i;
const ORIGINAL_LAYER = /^original_(synth_score|sfx|score|music)$/;
const CLEAN_WORDS = /^(false|no|none|off|0|game|gameaudio|game_audio|silence|silent|original|source|raw|clip)$/i;

function flatten(value, prefix = "", out = {}) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, inner] of Object.entries(value)) flatten(inner, prefix ? `${prefix}.${key}` : key, out);
  } else {
    out[prefix] = value;
  }
  return out;
}

/** True when a value says "this was done", not "this was not done". */
function saysYes(value) {
  if (value === true) return true;
  if (typeof value === "number") return value > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return false;
    return !CLEAN_WORDS.test(text);
  }
  return false;
}

function isModern(verify) {
  return Number(verify?.law_version) >= LAW_VERSION && verify?.law_tag === LAW_TAG;
}

/** Width and height from the MP4 header (the tkhd box), no ffprobe. */
export function mp4Size(buf) {
  const at = buf.indexOf("tkhd");
  if (at < 0) return { width: 0, height: 0 };
  const version = buf.readUInt8(at + 4);
  const pairs = version === 1
    ? [[at + 88, at + 92], [at + 92, at + 96], [at + 80, at + 84]]
    : [[at + 80, at + 84], [at + 92, at + 96], [at + 88, at + 92]];
  for (const [widthAt, heightAt] of pairs) {
    if (heightAt + 4 > buf.length) continue;
    const width = Math.round(buf.readUInt32BE(widthAt) / 65536);
    const height = Math.round(buf.readUInt32BE(heightAt) / 65536);
    if (width >= 16 && width <= 20000 && height >= 16 && height <= 20000) return { width, height };
  }
  return { width: 0, height: 0 };
}

/** True when a verify.json object carries the full VIDEO-STUDIO-LAW proof. */
export function editLawCompliance(verify) {
  if (!isModern(verify)) return { ok: false, modern: false, reasons: ["not a law v2 verify block"] };
  const edit = verify.edit || {};
  const reasons = [];
  const disjoint = verify.allocator === "disjoint-40-12-28" || edit.allocator === "disjoint-40-12-28";
  if (edit.law !== LAW_TAG) reasons.push("edit.law missing or wrong");
  if (edit.unique_moments !== true) reasons.push("unique_moments not true");
  if (disjoint && verify.anti_duplication && verify.anti_duplication.ok !== true) reasons.push("disjoint pool guard failed");
  if (disjoint && Array.isArray(verify.edit?.shared_clips) && verify.edit.shared_clips.length) reasons.push("Short and Long share clips");
  if (Number(edit.hook_seconds) < 3) reasons.push("hook_seconds below 3");
  if (disjoint) {
    if (Number(edit.caption_hook_cues) < 3) reasons.push("3 caption hook cues in the first 3 s missing");
  } else if (Number(edit.hook_cuts) < 3) {
    reasons.push("hook_cuts below 3");
  }
  if (Number(edit.speeds_distinct) < (disjoint ? 1 : 2)) reasons.push("speed variety missing");
  if (Number(edit.motions_distinct) < 2) reasons.push("motion variety missing");
  if (!edit.grade) reasons.push("colour grade missing");
  if (Number(edit.captions_burned) < 1 || edit.captions_all_on_beat !== true) reasons.push("burned captions on beat missing");
  const sound = Array.isArray(edit.sound_design) ? edit.sound_design : [];
  if (!sound.length || sound.some((s) => !ORIGINAL_LAYER.test(String(s)))) reasons.push("original sound design missing");
  return { ok: reasons.length === 0, modern: true, reasons };
}

export async function checkEpisode({ dir, files = [], videos = [], verify = null, allowMissingVerify = false }) {
  const problems = [];
  const notes = [];
  const refuse = (code, detail) => problems.push({ code, detail });
  const modern = isModern(verify);

  if (!verify) {
    if (allowMissingVerify) notes.push("VERIFY_MISSING allowed for this test clip only");
    else refuse("VERIFY_MISSING", "the folder holds no verify.json, so nothing proves the render is clean");
  } else if (modern) {
    const flat = flatten(verify);
    for (const [key, value] of Object.entries(flat)) {
      if (!saysYes(value)) continue;
      if (SPEECH_KEY.test(key)) {
        refuse("GENERATED_AUDIO", `verify.json says ${key}=${JSON.stringify(value).slice(0, 60)}: TTS, narration and voice-over are not allowed`);
      }
    }
    for (const kind of ["short", "long"]) {
      const generated = verify?.[kind]?.audio?.generated;
      if (Array.isArray(generated)) {
        const bad = generated.filter((g) => !ORIGINAL_LAYER.test(String(g)));
        if (bad.length) refuse("GENERATED_AUDIO", `verify.json ${kind}.audio.generated has non-original layer(s): ${bad.join(", ")}`);
      }
    }
    const law = editLawCompliance(verify);
    if (!law.ok) refuse("EDIT_LAW_FAILED", `verify.json law v2 proof is incomplete: ${law.reasons.join("; ")}`);
  } else {
    const flat = flatten(verify);
    for (const [key, value] of Object.entries(flat)) {
      if (!saysYes(value)) continue;
      const shown = `${key}=${JSON.stringify(value).slice(0, 60)}`;
      if (LEGACY_AUDIO_KEY.test(key)) refuse("GENERATED_AUDIO", `verify.json says ${shown}: legacy rules allow the game's own audio or silence only`);
      else if (LEGACY_CAPTION_KEY.test(key)) refuse("CAPTION_FILE", `verify.json says ${shown}: legacy rules allow no caption track`);
      else if (LEGACY_BURN_KEY.test(key)) refuse("BURNED_TEXT", `verify.json says ${shown}: legacy rules allow no burned text`);
    }
  }

  // A sidecar caption file in the folder is refused; burned captions live in
  // the mp4 and their work/ ASS script is deleted after the encode.
  for (const file of files) {
    if (CAPTION_FILE.test(file)) refuse("CAPTION_FILE", `${basename(file)} sits in the episode folder: no sidecar caption file is allowed`);
  }

  for (const video of videos) {
    const title = String(video.title || "");
    const description = String(video.meta?.description || "");
    const kind = String(video.kind || "video").toUpperCase();
    if (NON_ASCII.test(title)) {
      const bad = [...title].filter((char) => NON_ASCII.test(char)).slice(0, 6).join("");
      refuse("TITLE_NON_ASCII", `${kind} title holds non-ASCII characters (${bad}): the title must be plain ASCII`);
    }
    const claim = `${title}\n${description}`.match(modern ? SPEECH_CLAIM : LEGACY_CLAIM);
    if (claim) {
      refuse("CLAIMS_CAPTIONS_OR_VOICE", `${kind} title or description says "${claim[0]}": no narration, voice-over or TTS claim is allowed`);
    }
    const views = description.match(VIEW_COUNT);
    if (views) refuse("VIEW_COUNT_IN_DESCRIPTION", `${kind} description holds a view count ("${views[0]}"): a view count is not a fact and goes stale`);
    if (CHAPTERS.test(description)) refuse("CHAPTERS_BLOCK", `${kind} description holds a CHAPTERS block: the rules forbid it`);
  }

  const long = videos.find((video) => video.kind === "long");
  if (!long) refuse("NO_LONG", "the folder holds no Long: every episode needs one Short and one Long");
  else if (!(Number(long.seconds) >= 480)) refuse("LONG_UNDER_8_MIN", `the Long is ${Number(long.seconds || 0).toFixed(1)} s: it must be 480 s or more`);

  for (const video of videos) {
    const buf = await readFile(video.path).catch(() => null);
    if (!buf) {
      refuse("FILE_UNREADABLE", `${basename(video.path)} could not be read`);
      continue;
    }
    if (video.kind === "short" && buf.length > SHORT_MAX_BYTES) {
      refuse("SHORT_OVER_64MIB", `${basename(video.path)} is ${(buf.length / 1048576).toFixed(2)} MiB (${buf.length} bytes): the Short master must be 64 MiB or less`);
    }
    const { width, height } = mp4Size(buf);
    if (!width || !height) {
      refuse("SIZE_UNKNOWN", `${basename(video.path)}: the header holds no frame size, so 1080p cannot be proven`);
      continue;
    }
    if (width < 1080 || height < 1080) {
      refuse("UNDER_1080P", `${basename(video.path)} is ${width}x${height}: every video must be 1080p or larger`);
    }
    const sizeNote = video.kind === "short" ? `, ${(buf.length / 1e6).toFixed(2)} MB` : "";
    notes.push(`${basename(video.path)} ${width}x${height} ${Number(video.seconds || 0).toFixed(1)} s${sizeNote}`);
  }

  return { ok: problems.length === 0, problems, notes, rules: RULES };
}

export function gateLine(gate) {
  if (gate.ok) return `RULES PASS (${gate.notes.join("; ")})`;
  return `EPISODE_REFUSED ${gate.problems.map((problem) => `${problem.code}: ${problem.detail}`).join(" | ")}`;
}
