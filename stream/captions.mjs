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
 *   2. Safe-zone layout: Short text stays inside x 120-888, y 288-1248 and
 *      never enters TikTok's lower-right button column (x 780-960, y 840-1260).
 *      Long text stays inside 5% title-safe margins.
 *   3. ASS script generation: bold, outlined white captions with an orange
 *      hook style, burned into the final encode with FFmpeg's libass filter.
 *      The script is written under work/ and deleted after the encode; the
 *      episode folder never carries a sidecar caption file.
 *
 * Text comes only from clip titles and the category hook bank. Nothing is
 * invented about the clip contents.
 */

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
  if (kind === "short") {
    const w = Number(width) || 1080;
    const h = Number(height) || 1920;
    const bodySize = Math.round(Math.min(w, h) * 0.056);
    const boxHeight = Math.round(bodySize * 2.4);
    const bottom = 1248;
    return {
      width: w,
      height: h,
      safe_zone: { xMin: 120, xMax: 888, yMin: 288, yMax: 1248 },
      tiktok_column: { xMin: 780, xMax: 960, yMin: 840, yMax: 1260 },
      tiktok_column_avoided: true,
      boxes: [
        { name: "captions", xMin: 120, xMax: 780, yMin: bottom - boxHeight, yMax: bottom },
        { name: "progress", xMin: 120, xMax: 320, yMin: 288, yMax: 288 + Math.round(Math.min(w, h) * 0.032) + 16 },
      ],
    };
  }
  const w = Number(width) || 1920;
  const h = Number(height) || 1080;
  const bodySize = Math.round(Math.min(w, h) * 0.056);
  const boxHeight = Math.round(bodySize * 2.4);
  const bottom = Math.round(h * 0.85);
  return {
    width: w,
    height: h,
    safe_zone: { xMin: 96, xMax: 1824, yMin: 54, yMax: 972 },
    tiktok_column: null,
    tiktok_column_avoided: true,
    boxes: [
      { name: "captions", xMin: 96, xMax: 1824, yMin: bottom - boxHeight, yMax: bottom },
      { name: "progress", xMin: 96, xMax: 320, yMin: 54, yMax: 54 + Math.round(Math.min(w, h) * 0.032) + 16 },
    ],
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
 * Captions for the disjoint-pool cut schema (12 single-pane Short segments,
 * 14 dual-pane Long segments). Segments carry integer beat_start / beat_end on
 * the 120 BPM grid. The first 3 seconds always carry three one-word hook cues,
 * followed by beat-aligned body (Short) or chapter (Long) cards and one
 * progress cue per actual segment.
 */
export function buildSpecCaptionCues({ kind = "short", segments = [], clips = [], name = "", category = "gaming", bpm = CAPTION_BPM }) {
  const beat = 60 / Number(bpm);
  const titles = new Map((clips || []).map((c) => [c.key, c.title]));
  const cues = [];
  const hookWords = hookWordsFor(category);
  for (let i = 0; i < 3; i += 1) {
    cues.push({
      kind: "hook",
      index: cues.length + 1,
      start: Number((i * 2 * beat).toFixed(3)),
      end: Number(((i + 1) * 2 * beat).toFixed(3)),
      beat_start: i * 2,
      beat_end: (i + 1) * 2,
      text: sanitizeCaptionText(hookWords[i % hookWords.length], "WATCH"),
      style: "Hook",
    });
  }
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const startBeat = Number(seg.beat_start ?? 0);
    let endBeat = Number(seg.beat_end ?? startBeat + 2);
    if (kind === "long") {
      const cueStart = i === 0 ? 6 : startBeat;
      const cueEnd = Math.min(endBeat, cueStart + 6);
      const text = sanitizeCaptionText(titles.get(seg.clip) || seg.caption || "", `${name || "TODAY"} HIGHLIGHT`);
      cues.push({
        kind: "chapter",
        index: cues.length + 1,
        start: Number((cueStart * beat).toFixed(3)),
        end: Number((cueEnd * beat).toFixed(3)),
        beat_start: cueStart,
        beat_end: cueEnd,
        text: truncateWords(text, 4),
        style: "Chapter",
      });
      continue;
    }
    if (i === 0) continue; // 3 s hook is covered by the three Hook cues
    const totalBeats = Math.max(1, Math.round(endBeat - startBeat));
    const text = sanitizeCaptionText(titles.get(seg.clip) || seg.caption || "", `${name || "TODAY"} CLIP`);
    const chunks = splitCaptionChunks(text, 3);
    const usable = chunks.length <= totalBeats ? chunks : [truncateWords(chunks.slice(0, totalBeats).join(" "), 4)];
    let cursorBeat = startBeat;
    usable.forEach((chunk, j) => {
      const remainingChunks = usable.length - j;
      const beatsLeft = endBeat - cursorBeat;
      const allotted = j === usable.length - 1 ? beatsLeft : Math.max(1, Math.floor(beatsLeft / remainingChunks));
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
  const total = segments.length;
  segments.forEach((seg, i) => {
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

/** True when every cue starts and ends on a whole beat of the grid. */
export function cuesOnBeat(cues, bpm = CAPTION_BPM, tolerance = 0.002) {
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
 * Build a complete ASS script for the burned captions. Sizes scale from the
 * short side of the frame so 1080x1920 and 1920x1080 both stay readable.
 * Margins keep Short text inside x 120-780 (clear of the TikTok column) and
 * Long text inside 5% title-safe margins.
 */
export function buildAss({ cues = [], width = 1080, height = 1920, title = "CodeRed", kind = null }) {
  const k = kind || (Number(height) > Number(width) ? "short" : "long");
  const base = Math.min(Number(width), Number(height));
  const hookSize = Math.round(base * 0.088);
  const bodySize = Math.round(base * 0.056);
  const chapterSize = Math.round(base * 0.05);
  const progressSize = Math.round(base * 0.032);
  const outline = Math.max(4, Math.round(base * 0.0055));
  const shadow = Math.max(2, Math.round(base * 0.0025));
  const layout = captionLayout(k, width, height);
  const sideL = k === "short" ? 120 : 96;
  const sideR = k === "short" ? 300 : 96;
  const marginV = k === "short" ? 1920 - 1248 : Math.round(Number(height) * 0.15);
  const progressL = k === "short" ? 120 : 96;
  const progressV = k === "short" ? 288 : 54;
  const header = [
    "[Script Info]",
    `Title: ${String(title).replace(/[\r\n]/g, " ")} captions`,
    "ScriptType: v4.00+",
    `PlayResX: ${Number(width)}`,
    `PlayResY: ${Number(height)}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Hook,DejaVu Sans,${hookSize},&H001A8CFF,&H001A8CFF,&H00000000,&H80000000,-1,0,0,0,100,100,1,0,1,${outline + 1},${shadow + 1},2,${sideL},${sideR},${marginV},1`,
    `Style: Body,DejaVu Sans,${bodySize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},2,${sideL},${sideR},${marginV},1`,
    `Style: Chapter,DejaVu Sans,${chapterSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${outline},${shadow},2,${sideL},${sideR},${marginV},1`,
    `Style: Progress,DejaVu Sans,${progressSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,${Math.max(2, outline - 1)},${Math.max(1, shadow - 1)},7,${progressL},${sideR},${progressV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const lines = cues.map(
    (cue) => `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},${cue.style || "Body"},,0,0,0,,${assEscape(cue.text)}`,
  );
  return `${[...header, ...lines].join("\n")}\n`;
}
