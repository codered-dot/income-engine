#!/usr/bin/env node
/**
 * Cut the run: one Short (9:16, 36-45 s) and one Long (16:9, 9 min or more)
 * from the clips of one game.
 *
 *   node stream/edit.mjs --pool stream/pools/<day>-<game>.json
 *
 * Master's law of 15 December 2026, and this file obeys it:
 *   - PICTURE is raw gameplay. No title cards, no stat cards, no captions, no
 *     text of any kind drawn on the frame. Only the game's own UI shows.
 *   - SOUND is the clip's own track, and nothing else. No voice-over, no TTS,
 *     no music bed, no sound effects. No mixing of a second track over it.
 *   - The cut that is left is the cut: peak moment first, punch-in on every
 *     clip, 1.02x with the pitch kept, a light colour grade.
 *
 * The masters are written to stream/episodes/<slug>/. The ledger is written only
 * after both files exist.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { decodePcm, probe } from "../video/pipeline/lib/audio.mjs";
import { loadLedger, recordEpisode } from "../footage/ledger.mjs";
import { buildPlan } from "./plan.mjs";
import { buildSeoMeta, checkSeoMeta } from "./seo.mjs";
import { checkOutputGuard, guardSummary } from "./guard.mjs";
import { buildPlatformMetadata, validateAllPlatformMeta } from "../loop/platform-meta.mjs";
import { assertFirstFrameBright, frameStatsAt, generateThumbnails, isFrameUsable, thumbnailSummary } from "../loop/thumbnails.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const FFPROBE = process.env.FFPROBE ?? (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");
const FFMPEG = process.env.FFMPEG ?? (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");

const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const noLedger = argv.includes("--no-ledger");
const poolPath = resolve(ROOT, flag("pool", ""));
if (!existsSync(poolPath)) {
  console.error("give: --pool stream/pools/<day>-<game>.json");
  process.exit(1);
}
const pool = JSON.parse(readFileSync(poolPath, "utf8"));
const day = flag("day", pool.day);
if (!pool.ok) {
  console.error("this pool did not pass the clip gate; nothing is cut");
  process.exit(3);
}
// The evidence file: the day's trend file, or the scout file given with --trend.
const trendFile = flag("trend") ? resolve(ROOT, flag("trend")) : join(HERE, "trends", `${day}.json`);
if (!existsSync(trendFile)) {
  console.error(`no trend evidence at ${trendFile}`);
  process.exit(1);
}
const trend = JSON.parse(readFileSync(trendFile, "utf8"));
const suffix = flag("suffix", "") ? String(flag("suffix", "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
const plan = buildPlan({ trend, pool, day, slugSuffix: suffix });
const outDir = join(HERE, "episodes", plan.slug);
mkdirSync(outDir, { recursive: true });
const work = join(outDir, "work");
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "short"), { recursive: true });
mkdirSync(join(work, "long"), { recursive: true });

const W = 1080;
const H = 1920;
const TOP = 1152;
const FPS = 30;
const SPEED = 1.02;
const GRADE = plan.record.grade;
const run = (args, opts = {}) => execFileSync(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 512 * 1024 * 1024, ...opts });
const secondsOf = (file) => Number(JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" })).format.duration);

/**
 * A fingerprint of the delivered audio stream, so the gate can show that the
 * sound of the file is the sound that was cut: decoded PCM, hashed.
 */
function audioFingerprint(file) {
  const pcm = execFileSync(FFMPEG, ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  return createHash("sha256").update(pcm).digest("hex");
}

const byKey = new Map(pool.clips.map((c) => [c.key, c]));
const clipOf = (key) => {
  const c = byKey.get(key);
  if (!c) throw new Error(`clip ${key} is not in the pool`);
  return c;
};

// ---- 1. silence cut: keep the loud windows, drop the quiet ones ------------
const energyCache = new Map();
function energyWindows(file, seconds) {
  if (energyCache.has(file)) return energyCache.get(file);
  const pcm = decodePcm(FFMPEG, file, 16000);
  const step = 1600; // 0.1 s
  const levels = [];
  for (let i = 0; i + step <= pcm.length; i += step) {
    let sum = 0;
    for (let k = 0; k < step; k++) {
      const s = pcm[i + k] / 32768;
      sum += s * s;
    }
    levels.push(Math.sqrt(sum / step));
  }
  const out = { levels, seconds };
  energyCache.set(file, out);
  return out;
}

/** The N loudest non-overlapping windows of length `len`, in the order they play. */
function loudWindows(clip, len, count) {
  const { levels } = energyWindows(clip.path, clip.seconds);
  const frames = Math.max(1, Math.round(len * 10));
  const candidates = [];
  for (let f = 0; f + frames <= levels.length; f += 5) {
    let sum = 0;
    for (let k = 0; k < frames; k++) sum += levels[f + k];
    candidates.push({ at: f / 10, score: sum / frames });
  }
  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= count) break;
    if (picked.some((p) => Math.abs(p.at - c.at) < len + 0.1)) continue;
    picked.push(c);
  }
  // The best window is the peak moment: it plays first. The rest follow in time.
  const peak = picked.shift() ?? { at: 0 };
  const rest = picked.sort((a, b) => a.at - b.at);
  return [peak.at, ...rest.map((p) => p.at)];
}

// ---- 2. segments ---------------------------------------------------------
function punch(w, h) {
  // No fade from black and no fade to black. A fade made t=0 mean luma 16, and
  // platforms that use the first frame (or a random frame on Rumble Shorts)
  // showed a black thumbnail. The cut is raw gameplay from the first frame.
  return `,zoompan=z='1+0.07*min(on/${Math.round(FPS * 0.4)},1)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${w}x${h}:fps=${FPS}`;
}
const panel = (w, h, seconds) => `fps=${FPS},scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,${GRADE},setpts=PTS/${SPEED}${punch(w, h).replace("__OUT__", Math.max(0, seconds - 0.08).toFixed(2))}`;

/**
 * The only audio filter in this file. It takes the clip's own track, keeps the
 * pitch when the picture is sped up, and pads the tail so the sound covers the
 * cut. It never mixes in a second track.
 */
const clipAudio = (index) => `[${index}:a]atempo=${SPEED},aresample=48000,aformat=channel_layouts=stereo,apad[a]`;

/** Keep a window inside the clip, with a margin so the encoder always has frames. */
function safeStart(at, clip, length) {
  const total = Number(clip?.seconds || 0);
  if (!(total > length + 0.8)) return 0;
  return Math.max(0, Math.min(Number(at) || 0, total - length - 0.8));
}

/** Pick a start whose frame is bright and not flat; fall back to the loudest. */
function brightStart(clip, candidates, span, label = "first segment") {
  for (const candidate of candidates || []) {
    const at = safeStart(candidate, clip, span);
    if (isFrameUsable(clip.path, Number((at + 0.2).toFixed(2)))) return at;
  }
  console.log(`   ${label}: no bright window found in ${clip.path}; first-frame gate will decide`);
  return safeStart(candidates?.[0] ?? 0, clip, span);
}

function shortSegment(seg, i) {
  const topClip = clipOf(seg.top);
  const botClip = clipOf(seg.bottom);
  const need = Number((seg.seconds * SPEED + 0.3).toFixed(2));
  const span = Number((seg.seconds * SPEED + 0.2).toFixed(2));
  const tops = loudWindows(topClip, need, 6);
  const bots = loudWindows(botClip, need, 6);
  const inTop = i === 0 ? brightStart(topClip, tops, span, "short top") : safeStart(tops[i % 6] ?? 0, topClip, span);
  const inBot = i === 0 ? brightStart(botClip, bots, span, "short bottom") : safeStart(bots[i % 6] ?? 0, botClip, span);
  const out = join(work, "short", `seg-${String(seg.index).padStart(2, "0")}.mp4`);
  const graph =
    `[0:v]${panel(W, TOP, seg.seconds)}[t];` +
    `[1:v]${panel(W, H - TOP, seg.seconds)}[b];` +
    `[t][b]vstack=inputs=2,pad=${W}:${H}:0:0:black,drawbox=x=0:y=${TOP - 3}:w=${W}:h=6:color=0xFF7A1A@0.95:t=fill[v];` +
    clipAudio(0);
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(Number((inTop + 0.2).toFixed(2))), "-t", String(span), "-i", topClip.path,
    "-ss", String(Number((inBot + 0.2).toFixed(2))), "-t", String(span), "-i", botClip.path,
    "-filter_complex", graph, "-map", "[v]", "-map", "[a]",
    "-t", String(seg.seconds), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
    out,
  ]);
  return { out, inTop, inBot, topClip, botClip };
}

function longSegment(seg) {
  const clip = clipOf(seg.clip);
  const need = Number((seg.seconds * SPEED + 0.3).toFixed(2));
  const span = Number((seg.seconds * SPEED + 0.2).toFixed(2));
  const wins = loudWindows(clip, need, 8);
  const at = seg.index === 1
    ? brightStart(clip, wins, span, "long first chapter")
    : safeStart(wins[seg.index % Math.max(1, wins.length)] ?? 0, clip, span);
  const out = join(work, "long", `seg-${String(seg.index).padStart(2, "0")}.mp4`);
  const graph =
    `[0:v]fps=${FPS},scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,${GRADE},setpts=PTS/${SPEED}${punch(1920, 1080).replace("__OUT__", Math.max(0, seg.seconds - 0.08).toFixed(2))}[v];` +
    clipAudio(0);
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(Number((at + 0.2).toFixed(2))), "-t", String(span), "-i", clip.path,
    "-filter_complex", graph, "-map", "[v]", "-map", "[a]",
    "-t", String(seg.seconds), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
    out,
  ]);
  return { out, at, clip };
}

// ---- 3. final encode ------------------------------------------------------
// No filter graph and one input: the picture and the sound of the joined cut go
// into the file as they are. Nothing can be added at this step.
function finish({ joined, total, file, width, height, preset, crf, bitrate, maxRate }) {
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", joined,
    "-map", "0:v:0", "-map", "0:a:0",
    "-t", String(total), "-r", String(FPS),
    "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p",
    // A cap on the video bitrate, so a long file still fits the repository and
    // the platform limits. Without a cap the Long lands far over 100 MB.
    ...(maxRate ? ["-maxrate", maxRate, "-bufsize", `${Number(String(maxRate).replace(/k$/, "")) * 2}k`] : []),
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", bitrate, "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
    file,
  ]);
  const bytes = readFileSync(file);
  return {
    file,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    seconds: Number(probe(FFPROBE, file).seconds.toFixed(3)),
    audioFingerprint: audioFingerprint(file),
  };
}

// ======================= the Short =======================================
console.log(`\n== ${plan.slug} — ${plan.record.game.name}`);
console.log(`   trend: ${plan.record.game.twitch_viewers} Twitch viewers, Steam ${plan.record.game.steam?.rank ?? "?"} (was ${plan.record.game.steam?.last_week_rank ?? "?"})`);
console.log(`   short: ${plan.short.segments.length} segments of ${plan.short.segments[0].seconds}s, game audio only, no text`);

const shortParts = [];
let shortClock = 0;
for (const [i, seg] of plan.short.segments.entries()) {
  const part = shortSegment(seg, i);
  shortParts.push(part.out);
  shortClock += seg.seconds;
  process.stdout.write(`   short segment ${i + 1}/${plan.short.segments.length} top ${part.topClip.creator} bed ${part.botClip.creator}\n`);
}
const shortTotal = Number(shortClock.toFixed(2));
const shortList = join(work, "short-list.txt");
writeFileSync(shortList, `${shortParts.map((p) => `file '${p}'`).join("\n")}\n`);
const shortJoined = join(work, "short-joined.mp4");
run(["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", shortList, "-c", "copy", shortJoined]);

const shortFile = join(outDir, `${plan.slug}-short.mp4`);
// GitHub's recommended file size is 50 MB. A 1080x1920 Short at 30 fps fits
// well under it with an 8500k video cap and CRF 18, without losing quality.
const SHORT_LIMIT_BYTES = 50 * 1000 * 1000;
let shortCapKbps = 8500;
let shortOut = finish({
  joined: shortJoined,
  total: shortTotal,
  file: shortFile,
  width: 1080,
  height: 1920,
  preset: "slow",
  crf: 18,
  bitrate: "192k",
  maxRate: `${shortCapKbps}k`,
});
for (let guard = 0; guard < 3 && shortOut.bytes > SHORT_LIMIT_BYTES; guard += 1) {
  shortCapKbps = Math.floor(shortCapKbps * 0.85);
  console.log(`   short: ${(shortOut.bytes / 1e6).toFixed(1)} MB is over 50 MB, encoding again at ${shortCapKbps}k`);
  shortOut = finish({
    joined: shortJoined,
    total: shortTotal,
    file: shortFile,
    width: 1080,
    height: 1920,
    preset: "slow",
    crf: 19,
    bitrate: "192k",
    maxRate: `${shortCapKbps}k`,
  });
}
if (shortOut.bytes > SHORT_LIMIT_BYTES) {
  console.error(`\nSHORT MASTER REFUSED: ${shortOut.bytes} bytes is over 50 MB`);
  process.exit(5);
}
const shortKbps = Math.round((shortOut.bytes * 8) / shortOut.seconds / 1000);
console.log(`   short: ${shortOut.seconds}s ${(shortOut.bytes / 1e6).toFixed(2)} MB, ${shortKbps} kbps total, video cap ${shortCapKbps}k`);

// ======================= the Long ========================================
console.log(`   long: ${plan.long.segments.length} chapters, ${plan.long.seconds}s planned`);
const longParts = [];
let longClock = 0;
for (const seg of plan.long.segments) {
  const part = longSegment(seg);
  longParts.push(part.out);
  longClock += seg.seconds;
  process.stdout.write(`   long chapter ${seg.index}/${plan.long.segments.length} ${seg.chapter.title}\n`);
}
const longTotal = Number(longClock.toFixed(2));
const longList = join(work, "long-list.txt");
writeFileSync(longList, `${longParts.map((p) => `file '${p}'`).join("\n")}\n`);
const longJoined = join(work, "long-joined.mp4");
run(["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", longList, "-c", "copy", longJoined]);

const longFile = join(outDir, `${plan.slug}-long.mp4`);
// 100 MB is GitHub's hard ceiling for one file. The Long is also kept near
// 50 MB, GitHub's recommended size, with a 640k video cap and 96k audio at
// 1080p; the cap is lowered if an encode lands over the hard ceiling.
const CAP_BYTES = 99 * 1024 * 1024;
let capKbps = 640;
let longOut = finish({
  joined: longJoined,
  total: longTotal,
  file: longFile,
  width: 1920,
  height: 1080,
  preset: "fast",
  crf: 24,
  bitrate: "96k",
  maxRate: `${capKbps}k`,
});
for (let guard = 0; guard < 2 && longOut.bytes > CAP_BYTES; guard += 1) {
  capKbps = Math.floor(capKbps * 0.85);
  console.log(`   long: ${(longOut.bytes / 1e6).toFixed(1)} MB is over the cap, encoding again at ${capKbps}k`);
  longOut = finish({
    joined: longJoined,
    total: longTotal,
    file: longFile,
    width: 1920,
    height: 1080,
    preset: "fast",
    crf: 26,
    bitrate: "96k",
    maxRate: `${capKbps}k`,
  });
}
const longKbps = Math.round((longOut.bytes * 8) / longOut.seconds / 1000);
console.log(`   long: ${longOut.seconds}s ${(longOut.bytes / 1e6).toFixed(1)} MB, ${longKbps} kbps total, video cap ${capKbps}k`);

// The first frame is what TikTok, Rumble, Odysee and Dailymotion default to.
// A near-black t=0 is a hard refuse, not a warning.
try {
  const shortFirst = assertFirstFrameBright(shortFile, "short");
  const longFirst = assertFirstFrameBright(longFile, "long");
  console.log(`   first frame: short mean luma ${shortFirst.measured.meanLuma} variance ${shortFirst.measured.variance}, long mean luma ${longFirst.measured.meanLuma} variance ${longFirst.measured.variance} (bright and not flat)`);
} catch (err) {
  console.error(`\nFIRST FRAME GATE REFUSED THE EPISODE: ${String(err.message || err)}`);
  process.exit(6);
}

// ======================= evidence, SEO, credits ==========================
const usedKeys = new Set([...plan.short.segments.flatMap((s) => [s.top, s.bottom]), ...plan.long.segments.map((s) => s.clip)]);
const usedClips = plan.record.clips.filter((c) => usedKeys.has(c.key));
const creators = [...new Set(usedClips.map((c) => c.creator))];

/** What the sound of a delivered file is, in one block the gate can read. */
const audioBlock = (out) => ({
  source: "clip",
  generated: [],
  mixed: false,
  pitch: "unchanged (atempo 1.02 keeps the pitch of the game's track)",
  streams: 1,
  fingerprint: out.audioFingerprint,
  note: "the audio of this file is the game's own track from each clip; no voice, no music, no effect",
});
const textBlock = { burned_in: [], on_screen: "none — only what the game renders", captions: null, subtitles: null };

const cutShort = {
  slug: plan.slug,
  file: shortOut.file,
  bytes: shortOut.bytes,
  sha256: shortOut.sha256,
  seconds: shortOut.seconds,
  width: 1080,
  height: 1920,
  fps: FPS,
  speed: SPEED,
  grade: GRADE,
  audio: audioBlock(shortOut),
  text: textBlock,
  segments: plan.short.segments.map((s, i) => ({
    index: s.index,
    start: Number((i * s.seconds).toFixed(2)),
    seconds: s.seconds,
    left: { key: s.top, creator: clipOf(s.top).creator, page: clipOf(s.top).page },
    right: { key: s.bottom, creator: clipOf(s.bottom).creator, page: clipOf(s.bottom).page },
  })),
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at })),
};
writeFileSync(join(outDir, "cut-short.json"), `${JSON.stringify(cutShort, null, 2)}\n`);

const cutLong = {
  slug: plan.slug,
  file: longOut.file,
  bytes: longOut.bytes,
  sha256: longOut.sha256,
  seconds: longOut.seconds,
  width: 1920,
  height: 1080,
  fps: FPS,
  speed: SPEED,
  grade: GRADE,
  hashOfShort: shortOut.sha256,
  audio: audioBlock(longOut),
  text: textBlock,
  segments: plan.long.segments.map((s) => ({
    index: s.index,
    start: s.chapter.start,
    seconds: s.seconds,
    chapter: s.chapter,
    clipsUsed: [s.clip],
    left: { key: s.clip, creator: clipOf(s.clip).creator, page: clipOf(s.clip).page },
  })),
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at })),
};
writeFileSync(join(outDir, "cut-long.json"), `${JSON.stringify(cutLong, null, 2)}\n`);

const creditLines = usedClips.map((c) => `${c.title} — ${c.creator} — ${c.page} — ${c.views.toLocaleString("en-US")} views — posted ${c.posted_at}`);
writeFileSync(
  join(outDir, "credits.txt"),
  [
    `Clips — ${usedClips.length} (all posted in the last 24 hours, all from Twitch)`,
    ...creditLines,
    "",
    "Picture: each clip is trimmed, punched in, colour-graded and sped to 1.02x. No titles, no captions, no overlays, no text is drawn on the frame.",
    "Sound: the game's own audio from each clip, with the pitch kept. No narration, no voice-over, no music, no sound effects — nothing is mixed over it.",
    "The original clip stays live on the creator's channel and is credited here, in the description and in the run report.",
    // The numbers of THIS game, never the numbers of the trend pick: a different
    // game was the pick on the day this episode was made.
    `Game: ${plan.record.game.name}. Trend evidence: ${plan.record.game.twitch_viewers.toLocaleString("en-US")} viewers on Twitch now${plan.record.game.steam ? `; Steam rank ${plan.record.game.steam.rank} this week (${plan.record.game.steam.last_week_rank} last week)` : ""}; read ${trend.checked_at}.`,
  ].join("\n") + "\n",
);

// The metadata template is in stream/seo.mjs: a plain ASCII title, one short
// paragraph with the real trend numbers, and a credits line of names. No
// CHAPTERS list, no timestamps, no per-clip view counts, no per-clip URLs, no
// word about captions, narration, voice-over or music. Licences and clip pages
// live in credits.txt. The title still leads with the game name, which is what
// loop/receipt.mjs asks for before any upload.
const meta = buildSeoMeta({
  game: plan.record.game.name,
  viewers: plan.record.game.twitch_viewers,
  steam: plan.record.game.steam,
  checkedAt: trend.checked_at,
  clips: usedClips,
});
const metaCheck = checkSeoMeta({ ...meta, game: plan.record.game.name, streamers: creators });
if (!metaCheck.ok) {
  console.error(`metadata gate refused the episode: ${metaCheck.failures.join("; ")}`);
  process.exit(5);
}

// Real thumbnails: a bright action frame from EACH delivered file, 1080x1920
// for the Short and 1280x720 for the Long, plus one copy per platform. No text
// is drawn on the picture.
let thumbnails;
try {
  thumbnails = generateThumbnails({ episodeDir: outDir, shortFile, longFile });
  console.log(`   thumbnails: ${thumbnailSummary(thumbnails)}`);
} catch (err) {
  console.error(`\nTHUMBNAIL GATE REFUSED THE EPISODE: ${String(err.message || err)}`);
  process.exit(7);
}

// Fresh per-platform metadata for all five platforms and both kinds. The trend
// terms come from the live queue and the dated rules file.
const platformMeta = buildPlatformMetadata({
  root: ROOT,
  day,
  game: plan.record.game.name,
  clipCount: usedClips.length,
  viewers: plan.record.game.twitch_viewers,
  steam: plan.record.game.steam,
  checkedAt: trend.checked_at,
  creators,
});
const platformCheck = validateAllPlatformMeta(platformMeta);
if (!platformCheck.ok) {
  console.error(`platform metadata gate refused the episode: ${platformCheck.failures.join("; ")}`);
  process.exit(5);
}

const seo = {
  slug: plan.slug,
  game: plan.record.game.name,
  /** The phrase people search: the receipt rules require the title to lead with it. */
  query: plan.record.game.name,
  streamers: creators,
  clipCount: usedClips.length,
  viewers: plan.record.game.twitch_viewers,
  steam: plan.record.game.steam || null,
  title: meta.title,
  titleLength: meta.title.length,
  description: meta.description,
  tags: meta.tags,
  trend: { term: plan.record.game.name, evidence_url: trend.readers.twitch.url, steam_url: trend.readers.steam.url, checked_at: trend.checked_at },
  audio: "game audio only",
  on_screen_text: "none",
  thumbnail: thumbnails.long?.path || thumbnails.short?.path || null,
  thumbnails,
  platforms: platformMeta.platforms,
  metadata: {
    version: platformMeta.version,
    generated_at: platformMeta.generated_at,
    language: platformMeta.language,
    trends: platformMeta.trends,
    rules_file: "loop/platform-rules-2026.json",
  },
};
writeFileSync(join(outDir, "seo.json"), `${JSON.stringify(seo, null, 2)}\n`);

writeFileSync(join(outDir, "trend.json"), `${JSON.stringify(trend, null, 2)}\n`);
const record = {
  ...plan.record,
  clips: usedClips,
  files: { short: shortFile, long: longFile },
  ledger_policy: noLedger ? "not modified by this render (--no-ledger); the publisher owns footage/used.json" : "recorded by edit.mjs",
  written_at: new Date().toISOString(),
};
writeFileSync(join(outDir, "record.json"), `${JSON.stringify(record, null, 2)}\n`);

const report = {
  slug: plan.slug,
  game: plan.record.game,
  trend: { pick: trend.pick, checked_at: trend.checked_at, readers: trend.readers, top: trend.top.slice(0, 5) },
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at, licence: c.licence })),
  files: {
    short: { path: shortFile, bytes: shortOut.bytes, seconds: shortOut.seconds, sha256: shortOut.sha256 },
    long: { path: longFile, bytes: longOut.bytes, seconds: longOut.seconds, sha256: longOut.sha256 },
    thumbnails,
  },
  audio: { short: audioBlock(shortOut).fingerprint, long: audioBlock(longOut).fingerprint, generated: [] },
  text: { burned_in: [], captions: null, subtitles: null },
  ledger: noLedger ? { written: false, reason: "--no-ledger: the publisher owns footage/used.json" } : { written: true },
  at: new Date().toISOString(),
};
writeFileSync(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);

// The guard runs in the render path, before the ledger or subject log is
// touched. A bad output fails the build here and never reaches the repository.
const guard = checkOutputGuard(outDir, { requireVerify: false });
if (!guard.ok) {
  console.error(`\noutput guard refused the episode: ${guardSummary(guard)}`);
  for (const f of guard.failures) console.error(`  FAIL ${f.code} ${f.detail}`);
  process.exit(5);
}

// The ledger is written only now, after both files exist. With --no-ledger the
// file is read for its count and left untouched: the publisher owns it.
let ledger;
if (noLedger) {
  const current = loadLedger();
  ledger = { added: [], refused: [], path: "footage/used.json", total: current.clips.length, skipped: true };
} else {
  ledger = recordEpisode({ episode: plan.slug, clips: usedClips.map((c) => ({ ...c, path: byKey.get(c.key)?.path })), title: meta.title });
}
// The subject log: one line per game that became an episode, so the 14-day
// no-repeat rule can be checked without reading every episode folder.
const subjectsPath = join(HERE, "subjects.json");
const subjects = existsSync(subjectsPath) ? JSON.parse(readFileSync(subjectsPath, "utf8")) : [];
const evidenceRows = Array.isArray(trend.evidence) ? trend.evidence : Array.isArray(trend.pick?.evidence) ? trend.pick.evidence : [];
const primaryEvidence = evidenceRows.find((e) => e?.source === "twitch") ?? evidenceRows[0] ?? null;
const trendEvidenceUrl = primaryEvidence?.url ?? trend.readers?.twitch?.url ?? null;
const trendCheckedAt = trend.checked_at ?? primaryEvidence?.checked_at ?? null;
if (!subjects.some((s) => s.slug === plan.slug)) {
  subjects.push({
    day,
    game: plan.record.game.name,
    gameId: plan.record.game.id,
    slug: plan.slug,
    trend_evidence_url: trendEvidenceUrl,
    trend_checked_at: trendCheckedAt,
    evidence_url: trendEvidenceUrl,
    checked_at: trendCheckedAt,
    trend_evidence: primaryEvidence,
    at: new Date().toISOString(),
  });
  writeFileSync(subjectsPath, `${JSON.stringify(subjects, null, 2)}\n`);
}

console.log(`\n   ledger: ${noLedger ? `NOT written (--no-ledger); ${ledger.total} clips already recorded` : `${ledger.added.length} new clips (${ledger.total} total)`}`);
console.log(`   short: ${shortOut.file}\n   long:  ${longOut.file}\n   thumb: ${thumbnailSummary(thumbnails)}`);
console.log(`   audio: game track only, fingerprint ${shortOut.audioFingerprint.slice(0, 16)}… / ${longOut.audioFingerprint.slice(0, 16)}…`);
console.log(`   next: node stream/verify.mjs --episode ${outDir}`);
