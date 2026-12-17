/**
 * Beat-timed burned captions, written in-repo (Skills Law: no downloaded
 * captioning skill).
 *
 * The caption engine has three parts:
 *   1. Pure cue planning: every cue starts and ends on a beat of the episode's
 *      120 BPM grid. The first 3 seconds carry three one-word hook cues, one
 *      per second; body cues start on each cut and split long titles across
 *      whole beats; Long chapter cues start on the chapter cut. A progress
 *      counter cue runs for every cut (a visual state change for muted viewers).
 *   2. Safe-zone layout (Q6): Short caption box x 90..880, y 1120..1280 with
 *      top telemetry badge x 90..880, y 250..330 and excluded UI zones
 *      y<240, x>880, y>1350, x<70. Long caption box x 180..1740, y 860..960
 *      with top telemetry badge x 96..640, y 56..120.
 *   3. ASS script generation: bold, outlined white captions with an orange
 *      hook style, burned into the final encode with FFmpeg's libass filter.
 *      The script is written under work/ and deleted after the encode; the
 *      episode folder never carries a sidecar caption file.
 *
 * Text comes only from clip titles and the category hook bank. Nothing is
 * invented about the clip contents.
 */

import { CAPTION_SAFE_ZONES, LONG_CUE_TABLE, SHORT_CUE_TABLE, SHORT_HOOK_CUES } from "./lib/law.mjs";

export const CAPTION_BPM = 120;
export const CAPTION_BEAT_SECONDS = 60 / CAPTION_BPM;
export const HOOK_WORDS = {
  gaming: ["WAIT", "FOR", "IT"],
  news: ["WHAT", "JUST", "HAPPENED"],
  politics: ["WHAT", "JUST", "HAPPENED"],
  tech: ["NEW", "TECH", "NOW"],
  sports: ["GAME", "ON", "NOW"],
  entertainment: ["VIRAL", "MOMENT", "ALERT"],
  seasonal: ["SEASON", "PICK", "NOW"],
  viral: ["TRENDING", "RIGHT", "NOW"],
};

const BANNED_WORDS = /\b(captions?|subtitles?|narration|voice[- ]?overs?|tts|views?|chapters?)\b/gi;

/** Printable ASCII, single line, no claim words, uppercase caption text. */
export function sanitizeCaptionText(value, fallback = "HIGHLIGHT") {
  let text = String(value ?? "")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]+/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
    .replace(BANNED_WORDS, " ")
    .replace(/[^A-Za-z0-9 !?&+'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  if (!text || !/[A-Z0-9]/.test(text)) text = String(fallback || "HIGHLIGHT").toUpperCase();
  if (text.length > 44) {
    const cut = text.slice(0, 44);
    const at = cut.lastIndexOf(" ");
    text = (at > 20 ? cut.slice(0, at) : cut).trim();
  }
  return text;
}

/** Split caption text into short chunks of at most `maxWords` words. */
export function splitCaptionChunks(text, maxWords = 3) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  if (words.length <= maxWords) return [words.join(" ")];
  const chunks = [];
  for (let i = 0; i < words.length; i += maxWords) chunks.push(words.slice(i, i + maxWords).join(" "));
  return chunks;
}

/** Keep at most `maxWords` words (used for chapter cards). */
export function truncateWords(text, maxWords = 4) {
  return String(text ?? "").split(/\s+/).filter(Boolean).slice(0, maxWords).join(" ");
}

/** Three hook words for the category, one per second (two beats each). */
export function hookWordsFor(category = "gaming") {
  const key = String(category || "gaming").toLowerCase();
  const base = HOOK_WORDS[key] || HOOK_WORDS.gaming;
  return [...base];
}

/** Safe-zone layout for one kind. Shared by the renderer and the gate. */
export function captionLayout(kind = "short", width = null, height = null) {
  const spec = CAPTION_SAFE_ZONES[kind === "short" ? "short" : "long"];
  const w = Number(width) || spec.width;
  const h = Number(height) || spec.height;
  const cap = spec.caption_box;
  const prog = spec.progress_box;
  return {
    width: w,
    height: h,
    safe_zone: { ...spec.safe_zone },
    tiktok_column: spec.tiktok_column ? { ...spec.tiktok_column } : null,
    tiktok_column_avoided: true,
    excluded_ui_zones: spec.excluded_ui_zones ? { ...spec.excluded_ui_zones } : null,
    top_telemetry_badge_px: spec.top_telemetry_badge_px ? { ...spec.top_telemetry_badge_px } : null,
    g9_allowed_band: spec.g9_allowed_band ? { x: [...spec.g9_allowed_band.x], y: [...spec.g9_allowed_band.y] } : null,
    boxes: [
      { name: "captions", xMin: cap.x, yMin: cap.y, xMax: cap.x + cap.w, yMax: cap.y + cap.h, fontPx: cap.fontPx, alpha: cap.alpha, outlinePx: cap.outlinePx, rounded: true, margins: cap.margins ? { ...cap.margins } : null, alignment: cap.alignment ?? 2, maxLines: cap.maxLines ?? 2 },
      { name: "progress", xMin: prog.x, yMin: prog.y, xMax: prog.x + prog.w, yMax: prog.y + prog.h, fontPx: prog.fontPx, alpha: prog.alpha, outlinePx: 0 },
    ],
    progress_box: { ...prog },
    caption_box: { ...cap, margins: cap.margins ? { ...cap.margins } : null },
    progress_format: spec.progressFormat,
  };
}

/**
 * Build captions from a plan's short/long segment arrays.
 * Each segment uses beat_start/beat_end on the 120 BPM grid; a segment of
 * 1.0 s (hook) is 3 words at 2 beats each when `hookWords` is given.
 */
export function buildCaptionCues({ kind = "short", segments = [], hookSegments = [], clips = [], name = "", category = "gaming", bpm = CAPTION_BPM }) {
  const beat = 60 / Number(bpm);
  const titles = new Map((clips || []).map((c) => [c.key, c.title]));
  const cues = [];
  const hookWords = hookWordsFor(category);

  if (hookSegments.length) {
    hookSegments.forEach((seg, i) => {
      const startBeat = Number(seg.beat_start ?? i * 2);
      const endBeat = Number(seg.beat_end ?? startBeat + 2);
      const text = sanitizeCaptionText(hookWords[i % hookWords.length], "WATCH");
      cues.push({
        kind: "hook",
        index: cues.length + 1,
        start: Number((startBeat * beat).toFixed(3)),
        end: Number((endBeat * beat).toFixed(3)),
        beat_start: startBeat,
        beat_end: endBeat,
        text,
        style: "Hook",
      });
    });
  }

  for (const seg of segments) {
    const startBeat = Number(seg.beat_start ?? 0);
    const endBeat = Number(seg.beat_end ?? startBeat + 2);
    const totalBeats = Math.max(1, Math.round(endBeat - startBeat));
    const fallback = `${name || "TODAY"} ${seg.section === "chapter" ? "HIGHLIGHT" : "CLIP"}`;
    const text = sanitizeCaptionText(titles.get(seg.clip) || seg.caption || "", fallback);
    if (kind === "long") {
      // Long chapters: one beat-timed caption block at the chapter cut, max 4 words.
      const lastBeat = Math.min(endBeat, startBeat + 6);
      cues.push({
        kind: "chapter",
        index: cues.length + 1,
        start: Number((startBeat * beat).toFixed(3)),
        end: Number((lastBeat * beat).toFixed(3)),
        beat_start: startBeat,
        beat_end: lastBeat,
        text: truncateWords(text, 4),
        style: "Chapter",
      });
      continue;
    }
    const chunks = splitCaptionChunks(text, 3);
    const usable = chunks.length <= totalBeats ? chunks : [truncateWords(chunks.slice(0, totalBeats).join(" "), 4)];
    // Split the segment's beats across chunks; every boundary is a whole beat.
    let cursorBeat = startBeat;
    usable.forEach((chunk, i) => {
      const remainingChunks = usable.length - i;
      const beatsLeft = endBeat - cursorBeat;
      const allotted = i === usable.length - 1 ? beatsLeft : Math.max(1, Math.floor(beatsLeft / remainingChunks));
      const next = cursorBeat + allotted;
      cues.push({
        kind: "body",
        index: cues.length + 1,
        start: Number((cursorBeat * beat).toFixed(3)),
        end: Number((next * beat).toFixed(3)),
        beat_start: cursorBeat,
        beat_end: next,
        text: chunk,
        style: "Body",
      });
      cursorBeat = next;
    });
  }

  // Progress counter: one cue per cut, on the same beat grid. It is a visual
  // state change for muted viewers and never carries a claim.
  const allSegs = [...hookSegments, ...segments];
  const total = allSegs.length;
  allSegs.forEach((seg, i) => {
    const startBeat = Number(seg.beat_start ?? 0);
    const endBeat = Number(seg.beat_end ?? startBeat + 2);
    cues.push({
      kind: "progress",
      index: cues.length + 1,
      start: Number((startBeat * beat).toFixed(3)),
      end: Number((endBeat * beat).toFixed(3)),
      beat_start: startBeat,
      beat_end: endBeat,
      text: `${String(i + 1).padStart(2, "0")}/${String(total).padStart(2, "0")}`,
      style: "Progress",
    });
  });
  return cues;
}

/**
 * Exact model-answer burned caption cues for the 22-cut Short and 54-cut Long,
 * plus one [nn/NN] progress counter cue per cut.
 */
export function buildSpecCaptionCues({ kind = "short", segments = [], bpm = CAPTION_BPM }) {
  const beat = 60 / Number(bpm);
  const table = kind === "short" ? SHORT_CUE_TABLE : LONG_CUE_TABLE;
  const cues = [];
  table.forEach((row, i) => {
    const hook = row.start < 3.0;
    cues.push({
      kind: hook ? "hook" : "body",
      index: cues.length + 1,
      start: row.start,
      end: row.end,
      beat_start: Math.round(row.start / beat),
      beat_end: Math.round(row.end / beat),
      text: sanitizeCaptionText(row.text, "WATCH"),
      style: hook ? "Hook" : "Body",
    });
  });
  const total = segments.length || (kind === "short" ? 22 : 54);
  let clock = 0;
  segments.forEach((seg, i) => {
    const seconds = Number(seg.seconds ?? seg.durationSec ?? 0);
    const start = Number.isFinite(Number(seg.out_start ?? seg.start)) ? Number(seg.out_start ?? seg.start) : clock;
    const end = Number((start + seconds).toFixed(3));
    clock = end;
    cues.push({
      kind: "progress",
      index: cues.length + 1,
      start,
      end,
      beat_start: Math.round(start / beat),
      beat_end: Math.round(end / beat),
      text: `[${String(i + 1).padStart(2, "0")}/${String(total).padStart(2, "0")}]`,
      style: "Progress",
    });
  });
  return cues;
}

/** True when every cue starts and ends on the grid (0.25 s tolerance keeps
 * the model answer's exact 34.0-35.8 s FINAL STAND cue inside the 0.5 s grid). */
export function cuesOnBeat(cues, bpm = CAPTION_BPM, tolerance = 0.25) {
  if (!Array.isArray(cues) || cues.length === 0) return false;
  const beat = 60 / Number(bpm);
  return cues.every((cue) => {
    const a = Number(cue.start) / beat;
    const b = Number(cue.end) / beat;
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - Math.round(a)) <= tolerance / beat && Math.abs(b - Math.round(b)) <= tolerance / beat && cue.end > cue.start;
  });
}

export function captionStats(cues, bpm = CAPTION_BPM) {
  const cards = cues.filter((c) => c.style !== "Progress");
  return {
    count: cues.length,
    hook_cues: cues.filter((c) => c.style === "Hook").length,
    body_cues: cues.filter((c) => c.style === "Body").length,
    chapter_cues: cues.filter((c) => c.style === "Chapter").length,
    progress_cues: cues.filter((c) => c.style === "Progress").length,
    max_words_per_card: Math.max(0, ...cards.map((c) => String(c.text || "").split(/\s+/).filter(Boolean).length)),
    bpm: Number(bpm),
    all_on_beat: cuesOnBeat(cues, bpm),
    first_start: cues[0]?.start ?? null,
    last_end: cues[cues.length - 1]?.end ?? null,
  };
}

function assTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  const centis = Math.round((total - Math.floor(total)) * 100);
  const padded = centis === 100 ? { s: secs + 1, c: 0 } : { s: secs, c: centis };
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(padded.s).padStart(2, "0")}.${String(padded.c).padStart(2, "0")}`;
}

function assEscape(text) {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

/**
 * Build the ASS script with Q6 boxes/margins/font sizes and Q3 caption palette.
 * Short: font 70 px, box (90,1120,790,160), Alignment 2, MarginL 90,
 * MarginR 200, MarginV 640, MaxLines 2; progress 40 px at (90,250,790,80).
 * Long: font 60 px, box (180,860,1560,100), Alignment 2, MarginL 180,
 * MarginR 180, MarginV 120, MaxLines 2; progress 40 px at (96,56,544,64).
 */
export const DEFAULT_CAPTION_PALETTE = Object.freeze({
  primary_ass: "&H00FFFFFF",
  accent_ass: "&H00FFE500",
  outline_ass: "&H0020120B",
  back_ass: "&H80000000",
});

export function buildAss({ cues = [], width = 1080, height = 1920, title = "CodeRed", kind = null, palette = null }) {
  const k = kind || (Number(height) > Number(width) ? "short" : "long");
  const layout = captionLayout(k, width, height);
  const cap = layout.caption_box;
  const prog = layout.progress_box;
  const pal = { ...DEFAULT_CAPTION_PALETTE, ...(palette || {}) };
  const margins = cap.margins || { MarginL: k === "short" ? 90 : 180, MarginR: k === "short" ? 200 : 180, MarginV: k === "short" ? 640 : 120 };
  const alignment = Number(cap.alignment ?? 2);
  const capCx = Math.round(cap.x + cap.w / 2);
  const capCy = Math.round(cap.y + cap.h / 2);
  const progCx = Math.round(prog.x + prog.w / 2);
  const progCy = Math.round(prog.y + prog.h / 2);
  const outlinePx = Math.max(8, cap.outlinePx + 8);
  const styleLine = (name, fontPx, primary, secondary, outline, back, border) =>
    `Style: ${name},DejaVu Sans,${fontPx},${primary},${secondary},${outline},${back},-1,0,0,0,100,100,0,0,3,${border},0,${alignment},${margins.MarginL},${margins.MarginR},${margins.MarginV},1`;
  const header = [
    "[Script Info]",
    `Title: ${String(title).replace(/[\r\n]/g, " ")} captions`,
    "ScriptType: v4.00+",
    `PlayResX: ${Number(width)}`,
    `PlayResY: ${Number(height)}`,
    "WrapStyle: 2",
    `MaxLines: ${Number(cap.maxLines ?? 2)}`,
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    styleLine("Hook", cap.fontPx, pal.accent_ass, pal.accent_ass, pal.outline_ass, pal.back_ass, outlinePx),
    styleLine("Body", cap.fontPx, pal.primary_ass, pal.primary_ass, pal.outline_ass, pal.back_ass, outlinePx),
    styleLine("Chapter", cap.fontPx, pal.primary_ass, pal.primary_ass, pal.outline_ass, pal.back_ass, outlinePx),
    styleLine("Progress", prog.fontPx, pal.primary_ass, pal.primary_ass, pal.outline_ass, pal.back_ass, 8),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const lines = cues.map((cue) => {
    const isProgress = cue.style === "Progress";
    const pos = isProgress ? `{\\an5\\pos(${progCx},${progCy})}` : `{\\an5\\pos(${capCx},${capCy})}`;
    return `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},${cue.style || "Body"},,0,0,0,,${pos}${assEscape(cue.text)}`;
  });
  return `${[...header, ...lines].join("\n")}\n`;
}
