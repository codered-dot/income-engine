/**
 * Renderer for both formats, from fresh clips, our own script and our own voice.
 *
 *   node loop/render.mjs --episode <dir> --mode short|long \
 *        --voice <en_US-*.onnx> --font <Inter.ttf> [--piper <piper binary>]
 *
 * The episode folder holds script.json:
 *   {
 *     "id": "...", "mode": "short",
 *     "hook": "TEXT ON SCREEN FOR THE FIRST 1.5 s",
 *     "lines": [{"text": "spoken words", "caption": "ON SCREEN", "clips": [0]}],
 *     "clips": [{"file": "/abs/clip.webm", "in": 3.0}],
 *     "title": "...", "description": "...", "tags": []
 *   }
 *
 * Short: 1080x1920, 20-45 s, hook card first, caption under every line.
 * Long:  1920x1080, 3-6 min.
 *
 * Output: <dir>/short.mp4 or <dir>/long.mp4, plus <dir>/render-report.json
 * with duration, resolution, audio, hashes and the timeline.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const PIPER = process.env.PIPER || "piper";

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const episodeDir = arg("episode");
const mode = arg("mode", "short");
const voice = arg("voice");
const font = arg("font");

if (!episodeDir || !voice || !font) {
  console.log(JSON.stringify({ error: "usage: render.mjs --episode <dir> --mode short|long --voice <onnx> --font <ttf>" }, null, 2));
  process.exit(1);
}

const SHORT = {
  w: 1080, h: 1920, minSeconds: 20, maxSeconds: 45, gap: 0.30,
  captionSize: 68, hookSize: 104, hookSeconds: 1.5,
};
const LONG = {
  w: 1920, h: 1080, minSeconds: 150, maxSeconds: 380, gap: 0.55,
  captionSize: 54, hookSize: 84, hookSeconds: 6.0,
};
const spec = mode === "long" ? LONG : SHORT;

const ff = (args, options = {}) =>
  execFileSync(FFMPEG, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...args], { encoding: "utf8", ...options });

function probe(file) {
  const run = spawnSync(FFMPEG, ["-hide_banner", "-i", file], { encoding: "utf8" });
  const text = `${run.stderr || ""}${run.stdout || ""}`;
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  const video = /Stream #0:\d+.*?Video: .*?,\s(\d{2,5})x(\d{2,5})/.exec(text);
  const audio = /Stream #0:\d+.*?Audio:\s*([a-zA-Z0-9._]+)/.exec(text);
  return {
    seconds: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0,
    width: video ? Number(video[1]) : 0,
    height: video ? Number(video[2]) : 0,
    audio: audio ? audio[1] : null,
  };
}

const tstamp = (seconds) => {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = (s % 60).toFixed(2).padStart(5, "0");
  return `${h}:${String(m).padStart(2, "0")}:${rest}`;
};

const esc = (text) =>
  String(text).replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, "\\N");

const script = JSON.parse(await readFile(join(episodeDir, "script.json"), "utf8"));
const clips = script.clips || [];
if (!clips.length) throw new Error("script.json has no clips");
if (!(script.lines || []).length) throw new Error("script.json has no lines");

const work = join(episodeDir, `.render-${mode}`);
await mkdir(work, { recursive: true });
await mkdir(join(work, "audio"), { recursive: true });
await mkdir(join(work, "video"), { recursive: true });

// --- 1. voice: one wav per line, so caption timing is exact ------------------
const timings = [];
for (const [i, line] of script.lines.entries()) {
  const wav = join(work, "audio", `line-${String(i).padStart(2, "0")}.wav`);
  execFileSync(PIPER, ["--model", voice, "--output_file", wav], { input: `${line.text}\n`, encoding: "utf8" });
  const { seconds } = probe(wav);
  if (!(seconds > 0.2)) throw new Error(`voice line ${i} produced no audio`);
  timings.push({ index: i, wav, seconds, caption: line.caption || line.text, clips: line.clips || [i % clips.length] });
}

// --- 2. video segments -------------------------------------------------------
const segments = [];
let t = 0;
const hookSegmentSeconds = spec.hookSeconds;
const useHookCard = mode === "short" && Boolean(script.hook);

if (useHookCard) {
  const card = join(work, "video", "hook.mp4");
  ff([
    "-f", "lavfi", "-i", `color=c=0x101418:size=${spec.w}x${spec.h}:rate=30:duration=${hookSegmentSeconds}`,
    "-vf", `scale=${spec.w}:${spec.h}:force_original_aspect_ratio=increase,crop=${spec.w}:${spec.h},setsar=1`,
    "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", card,
  ]);
  segments.push({ file: card, seconds: hookSegmentSeconds, kind: "hook" });
  t += hookSegmentSeconds;
}

let clipCursor = 0;
for (const timing of timings) {
  const clip = clips[timing.clips[0] % clips.length];
  const seconds = Number((timing.seconds + spec.gap).toFixed(2));
  const startAt = Number(clip.in || 0) + (clipCursor % 3) * 0.7;
  const file = join(work, "video", `seg-${String(timing.index).padStart(2, "0")}.mp4`);
  const zoom = mode === "long"
    ? "zoompan=z='min(zoom+0.0004,1.10)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=30"
    : "zoompan=z='min(zoom+0.0009,1.16)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30";
  ff([
    "-ss", String(startAt), "-t", String(seconds + 0.4), "-i", clip.file,
    "-vf", `scale=${spec.w}:${spec.h}:force_original_aspect_ratio=increase,crop=${spec.w}:${spec.h},${zoom},setsar=1`,
    "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", "30",
    "-t", String(seconds), file,
  ]);
  const got = probe(file).seconds;
  segments.push({ file, seconds: got, kind: "clip", line: timing.index });
  timings[timing.index].start = t;
  timings[timing.index].videoSeconds = got;
  t += got;
  clipCursor += 1;
}

// --- 3. captions ------------------------------------------------------------
const ass = [];
ass.push("[Script Info]", "ScriptType: v4.00+", `PlayResX: ${spec.w}`, `PlayResY: ${spec.h}`, "WrapStyle: 0", "");
ass.push("[V4+ Styles]");
ass.push("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding");
ass.push(`Style: Caption,Inter,${spec.captionSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&HA0000000,-1,0,0,0,100,100,0,0,1,4,2,2,70,70,${mode === "long" ? 90 : 260},1`);
ass.push(`Style: Hook,Inter,${spec.hookSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&HA0000000,-1,0,0,0,100,100,0,0,1,5,2,5,40,40,40,1`);
ass.push(`Style: Chapter,Inter,${mode === "long" ? 92 : 72},&H00FFFFFF,&H00FFFFFF,&H00000000,&HA0000000,-1,0,0,0,100,100,0,0,1,5,2,5,60,60,60,1`);
ass.push("", "[Events]");
ass.push("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text");

if (useHookCard && script.hook) {
  // The hook is the whole Short: it grows in, holds, then leaves.
  const hookText = `{\\fad(150,180)\\fscx88\\fscy88\\t(0,260,\\fscx100\\fscy100)}${esc(script.hook)}`;
  ass.push(`Dialogue: 0,${tstamp(0)},${tstamp(hookSegmentSeconds)},Hook,,0,0,0,,${hookText}`);
}
// Shorts are read, not only heard: each caption is cut into two-word beats so it
// changes with the voice, and the last word of a beat is tinted, which keeps an
// eye moving across the frame. Long keeps four words a beat so it stays readable.
const ACCENT = "&H0033D9FF&"; // ASS colours are BGR: amber
function captionBeats(caption, from, to, per) {
  const words = String(caption).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const chunks = [];
  for (let i = 0; i < words.length; i += per) chunks.push(words.slice(i, i + per));
  const span = Math.max(0.3, to - from);
  const slice = span / chunks.length;
  const events = [];
  chunks.forEach((chunk, index) => {
    const start = from + index * slice;
    const last = chunk[chunk.length - 1];
    const emphasise = last.length > 2 && !/^(the|and|but|for|with|from|that|this|you|are|was|its)$/i.test(last);
    // esc() escapes backslashes, so it wraps the words only and never the tags.
    const body = chunk
      .map((w, i) => (emphasise && i === chunk.length - 1
        ? `{\\c${ACCENT}\\b1}${esc(w).toUpperCase()}{\\c&H00FFFFFF&\\b1}`
        : esc(w)))
      .join(" ");
    const text = `{\\fad(60,0)\\fscx108\\fscy108\\t(0,120,\\fscx100\\fscy100)}${body}`;
    events.push(`Dialogue: 1,${tstamp(start)},${tstamp(start + slice)},Caption,,0,0,0,,${text}`);
  });
  return events;
}
for (const timing of timings) {
  const from = timing.start ?? 0;
  const to = from + (timing.videoSeconds ?? timing.seconds + spec.gap);
  ass.push(...captionBeats(timing.caption, from, to, mode === "long" ? 4 : 2));
}
await writeFile(join(work, "captions.ass"), `${ass.join("\n")}\n`);

// --- 4. join the video, burn the captions, add the voice --------------------
const videoList = join(work, "video.txt");
await writeFile(videoList, `${segments.map((s) => `file '${s.file}'`).join("\n")}\n`);
const silent = join(work, "silent.mp4");
ff(["-f", "concat", "-safe", "0", "-i", videoList, "-c", "copy", silent]);

const burned = join(work, "burned.mp4");
ff([
  "-i", silent,
  "-vf", `ass=${join(work, "captions.ass")}:fontsdir=${join(font, "..")}`,
  "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", "30", burned,
]);

const audioList = join(work, "audio.txt");
await writeFile(audioList, `${timings.map((x) => `file '${x.wav}'`).join("\n")}\n`);
const narration = join(work, "narration.wav");
ff(["-f", "concat", "-safe", "0", "-i", audioList, "-c", "copy", narration]);

const outFile = join(episodeDir, mode === "long" ? "long.mp4" : "short.mp4");
// Pad or trim the voice to the picture, with an explicit length so the muxer
// cannot wait on an endless pad.
const pictureSeconds = probe(burned).seconds;
ff([
  "-i", burned, "-i", narration,
  "-map", "0:v:0", "-map", "1:a:0",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
  "-af", `apad=whole_dur=${pictureSeconds.toFixed(3)}`,
  "-t", pictureSeconds.toFixed(3),
  "-movflags", "+faststart", outFile,
]);

// --- 5. check what came out -------------------------------------------------
const final = probe(outFile);
const bytes = (await readFile(outFile)).length;
const sha256 = createHash("sha256").update(await readFile(outFile)).digest("hex");
const report = {
  mode,
  file: outFile,
  at: new Date().toISOString(),
  seconds: Number(final.seconds.toFixed(2)),
  width: final.width,
  height: final.height,
  audio: final.audio,
  bytes,
  sha256,
  hookSeconds: useHookCard ? hookSegmentSeconds : 0,
  captions: timings.length + (useHookCard ? 1 : 0),
  segments: segments.length,
  timeline: timings.map((x) => ({ line: x.index, caption: x.caption, start: Number((x.start ?? 0).toFixed(2)), seconds: Number((x.videoSeconds ?? 0).toFixed(2)) })),
};
// The report is written after the checks, so the file that survives a failed run
// names what failed instead of leaving a clean looking render behind.
const problems = [];
if (final.seconds < spec.minSeconds || final.seconds > spec.maxSeconds) problems.push(`DURATION_${final.seconds}s_OUT_OF_RANGE_${spec.minSeconds}-${spec.maxSeconds}`);
if (final.width !== spec.w || final.height !== spec.h) problems.push(`RESOLUTION_${final.width}x${final.height}`);
if (!final.audio) problems.push("NO_AUDIO_STREAM");
report.pass = problems.length ? false : report.audio;
report.problems = problems;
await writeFile(join(episodeDir, "render-report.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (problems.length) console.error(`render-check failed: ${problems.join(", ")}`);
process.exit(problems.length ? 1 : 0);
