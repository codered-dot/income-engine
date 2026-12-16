/**
 * The render rules, as a gate. Nothing is uploaded until this passes.
 *
 * The rules, in Master's words:
 *   - no TTS, no narration, no music bed, no sound effects: the game's own
 *     audio, or silence;
 *   - no burned-in subtitles, no caption track, no title cards, no on-screen
 *     words;
 *   - the title and the description must not claim captions or a voice-over;
 *   - one Short (9:16) and one Long (over 8 minutes), 1080p minimum;
 *   - a real trend with its evidence URL and the date checked;
 *   - licence-clear footage with attribution, codered identity, never Master's
 *     real name.
 *
 * This module checks what can be checked from the folder: verify.json (what the
 * renderer says it did), the files on disk, the title, the description and the
 * size of every video. It refuses the WHOLE episode, not one platform, because
 * a bad episode must not reach any platform at all.
 *
 * A missing verify.json is a refusal too: an episode that cannot show what the
 * renderer did is not proven clean. The throwaway test clip passes
 * --allow-missing-verify, and that flag is named in the report.
 */
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

/** The rules, one line each, for the report. */
export const RULES = [
  "no generated audio: no TTS, no narration, no music, no sound effects",
  "no caption file, no burned-in subtitles, no title cards, no on-screen words",
  "the title and the description never claim captions, subtitles, narration, a voice-over or music",
  "the title is plain ASCII",
  "the description carries no per-clip view count and no CHAPTERS block",
  "one Short and one Long, the Long 8 minutes or more",
  "the Short master is under 50 MB",
  "every video is 1080p or larger",
  "verify.json says what the renderer did",
];

const NON_ASCII = /[^\x00-\x7F]/;
const CLAIM = /\b(captions?|subtitles?|subtitled|captioned|closed captions?|narration|narrated|voice[\s-]?over|voiceover|voice\s*:\s*\w+|music|soundtrack|music bed)\b/i;
const VIEW_COUNT = /\b\d[\d.,]*\s*(?:k|m|million|thousand|tsd\.?)?\s*(?:views?|aufrufe|vues|visualizaciones|reproducciones)\b/i;
const CHAPTERS = /(^|\n)\s*(?:chapters?|kapitel|chapitres|capitulos)\s*:?\s*(\n|$)/i;
const CAPTION_FILE = /\.(srt|vtt|ass|ssa|sbv|ttml)$/i;
/** GitHub's recommended file size is 50 MB; a Short master over it is refused. */
export const SHORT_MAX_BYTES = 50 * 1000 * 1000;

const AUDIO_KEY = /(generated|tts|narration|voice|music|soundeffect|sound_effect|piper|speech)/i;
const CAPTION_KEY = /(caption|subtitle|srt|vtt|transcript|track)/i;
const BURN_KEY = /(burn|titlecard|title_card|onscreen|on_screen|overlay|textoverlay|text_overlay|watermark)/i;
const CLEAN_WORDS = /^(false|no|none|off|0|game|gameaudio|game_audio|silence|silent|original|source|raw)$/i;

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

/**
 * Width and height from the MP4 header (the tkhd box), no ffprobe.
 * The two offsets are the version 0 and version 1 layouts; the first pair that
 * gives a plausible frame size wins, so a wrong guess cannot pass a small file.
 */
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

/**
 * Check one episode folder. Returns every problem at once, so the report names
 * all of them and the next render fixes all of them.
 */
export async function checkEpisode({ dir, files = [], videos = [], verify = null, allowMissingVerify = false }) {
  const problems = [];
  const notes = [];
  const refuse = (code, detail) => problems.push({ code, detail });

  // 1. verify.json: what the renderer says it did.
  if (!verify) {
    if (allowMissingVerify) notes.push("VERIFY_MISSING allowed for this test clip only");
    else refuse("VERIFY_MISSING", "the folder holds no verify.json, so nothing proves the render is clean");
  } else {
    const flat = flatten(verify);
    for (const [key, value] of Object.entries(flat)) {
      if (!saysYes(value)) continue;
      const shown = `${key}=${JSON.stringify(value).slice(0, 60)}`;
      if (AUDIO_KEY.test(key)) refuse("GENERATED_AUDIO", `verify.json says ${shown}: the rules allow the game's own audio or silence only`);
      else if (CAPTION_KEY.test(key)) refuse("CAPTION_FILE", `verify.json says ${shown}: no caption track is allowed`);
      else if (BURN_KEY.test(key)) refuse("BURNED_TEXT", `verify.json says ${shown}: no burned text, title card or on-screen word is allowed`);
    }
  }

  // 2. A caption file on disk is a caption file, whatever verify.json says.
  for (const file of files) {
    if (CAPTION_FILE.test(file)) refuse("CAPTION_FILE", `${basename(file)} sits in the episode folder: no caption track is allowed`);
  }

  // 3. The title and the description.
  for (const video of videos) {
    const title = String(video.title || "");
    const description = String(video.meta?.description || "");
    const kind = String(video.kind || "video").toUpperCase();
    if (NON_ASCII.test(title)) {
      const bad = [...title].filter((char) => NON_ASCII.test(char)).slice(0, 6).join("");
      refuse("TITLE_NON_ASCII", `${kind} title holds non-ASCII characters (${bad}): the title must be plain ASCII`);
    }
    const claim = `${title}\n${description}`.match(CLAIM);
    if (claim) refuse("CLAIMS_CAPTIONS_OR_VOICE", `${kind} title or description says "${claim[0]}": the rules forbid claiming captions, subtitles, narration, a voice-over or music`);
    const views = description.match(VIEW_COUNT);
    if (views) refuse("VIEW_COUNT_IN_DESCRIPTION", `${kind} description holds a view count ("${views[0]}"): a view count is not a fact and goes stale`);
    if (CHAPTERS.test(description)) refuse("CHAPTERS_BLOCK", `${kind} description holds a CHAPTERS block: the rules forbid it`);
  }

  // 4. The Long is 8 minutes or more.
  const long = videos.find((video) => video.kind === "long");
  if (!long) refuse("NO_LONG", "the folder holds no Long: every episode needs one Short and one Long");
  else if (!(Number(long.seconds) >= 480)) refuse("LONG_UNDER_8_MIN", `the Long is ${Number(long.seconds || 0).toFixed(1)} s: it must be 480 s or more`);

  // 5. Every video is 1080p or larger, and the Short is under 50 MB.
  for (const video of videos) {
    const buf = await readFile(video.path).catch(() => null);
    if (!buf) {
      refuse("FILE_UNREADABLE", `${basename(video.path)} could not be read`);
      continue;
    }
    if (video.kind === "short" && buf.length > SHORT_MAX_BYTES) {
      refuse("SHORT_OVER_50MB", `${basename(video.path)} is ${(buf.length / 1e6).toFixed(2)} MB (${buf.length} bytes): the Short master must be 50 MB or less`);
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

/** One line for the report and the console. */
export function gateLine(gate) {
  if (gate.ok) return `RULES PASS (${gate.notes.join("; ")})`;
  return `EPISODE_REFUSED ${gate.problems.map((problem) => `${problem.code}: ${problem.detail}`).join(" | ")}`;
}
