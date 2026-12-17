#!/usr/bin/env node
/**
 * Cut the run: one Short (9:16, 36-45 s) and one Long (16:9, 9 min or more)
 * from the clips of one subject, under VIDEO-STUDIO-LAW 2026-12-17.
 *
 *   node stream/edit.mjs --pool stream/pools/<day>-<game>.json
 *
 * The law (plans/VIDEO-STUDIO-LAW.md):
 *   - No source moment plays twice in one clip. Every source window is
 *     allocated once across the Short and the Long.
 *   - Every clip is genuinely edited: a 3 s hook of three fast cuts, tight
 *     beat-aligned cutting, varied speed and camera moves, colour grade,
 *     original sound design and burned captions timed to the beat.
 *   - No TTS, no narration, no third-party music, no downloaded skills.
 *
 * Masters are written to stream/episodes/<slug>/. The ledger is written only
 * after both files exist and pass the output guard.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { decodePcm, probe } from "../video/pipeline/lib/audio.mjs";
import { loadLedger, recordEpisode } from "../footage/ledger.mjs";
import {
  BEAT_BPM,
  GRADE,
  LAW_TAG,
  LAW_VERSION,
  SHORT_HOOK_CUTS,
  SHORT_HOOK_SECONDS,
  assertUniqueMoments,
  buildPlan,
} from "./plan.mjs";
import { buildAss, buildCaptionCues, captionLayout, captionStats, cuesOnBeat } from "./captions.mjs";
import { writeScoreWav } from "./sound-design.mjs";
import { buildSeoMeta, checkSeoMeta } from "./seo.mjs";
import { checkOutputGuard, guardSummary } from "./guard.mjs";
import { buildPlatformMetadata, validateAllPlatformMeta } from "../loop/platform-meta.mjs";
import { assertFirstFrameBright, generateThumbnails, hookTextFor, isFrameUsable, thumbnailSummary } from "../loop/thumbnails.mjs";
import { videoPHash } from "../skills/video/lib/media.mjs";
import { runQualityGates } from "../skills/video/lib/run-gates.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const FFMPEG = process.env.FFMPEG ?? (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");
const FFPROBE = process.env.FFPROBE ?? (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");
const FONT_DIR = join(HERE, "assets", "fonts");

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
const trendFile = flag("trend") ? resolve(ROOT, flag("trend")) : join(HERE, "trends", `${day}.json`);
if (!existsSync(trendFile)) {
  console.error(`no trend evidence at ${trendFile}`);
  process.exit(1);
}
const trend = JSON.parse(readFileSync(trendFile, "utf8"));
const suffix = flag("suffix", "") ? String(flag("suffix", "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";

const W_SHORT = 1080;
const H_SHORT = 1920;
const W_LONG = 1920;
const H_LONG = 1080;
const FPS = 30;
const SHORT_LIMIT_BYTES = 50 * 1000 * 1000;
const LONG_CAP_BYTES = 99 * 1024 * 1024;
const run = (args, opts = {}) =>
  execFileSync(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 1024 * 1024 * 1024, ...opts });
const sha256Of = (buf) => createHash("sha256").update(buf).digest("hex");
const round = (n, p = 3) => Number(Number(n || 0).toFixed(p));

const byKey = new Map(pool.clips.map((c) => [c.key, c]));
const clipOf = (key) => {
  const c = byKey.get(key);
  if (!c) throw new Error(`clip ${key} is not in the pool`);
  return c;
};

/** Fingerprint of the delivered audio stream, decoded PCM hashed. */
function audioFingerprint(file) {
  const pcm = execFileSync(FFMPEG, ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  return sha256Of(pcm);
}

// ---- 1. audio analysis: loud anchors per clip ------------------------------
const energyCache = new Map();
function energyLevels(clip) {
  if (energyCache.has(clip.key)) return energyCache.get(clip.key);
  let levels = [];
  try {
    const pcm = decodePcm(FFMPEG, clip.path, 16000);
    const step = 1600; // 0.1 s
    for (let i = 0; i + step <= pcm.length; i += step) {
      let sum = 0;
      for (let k = 0; k < step; k += 1) {
        const s = pcm[i + k] / 32768;
        sum += s * s;
      }
      levels.push(Math.sqrt(sum / step));
    }
  } catch (err) {
    console.log(`   audio analysis skipped for ${clip.key}: ${String(err.message || err).slice(0, 120)}`);
    levels = [];
  }
  energyCache.set(clip.key, levels);
  return levels;
}

/** Start seconds of the loudest non-overlapping windows, best first. */
function loudAnchors(clip, len = 1.6, count = 8) {
  const levels = energyLevels(clip);
  const frames = Math.max(1, Math.round(len * 10));
  if (levels.length < frames) return [];
  const candidates = [];
  for (let f = 0; f + frames <= levels.length; f += 2) {
    let sum = 0;
    for (let k = 0; k < frames; k += 1) sum += levels[f + k];
    candidates.push({ at: f / 10, score: sum / frames });
  }
  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= count) break;
    if (picked.some((p) => Math.abs(p.at - c.at) < len * 0.75)) continue;
    picked.push(c);
  }
  return picked.map((p) => p.at);
}

console.log(`\n== ${pool.subject?.name || pool.topic?.name || pool.game?.name || pool.slug} — planning unique moments`);
const anchors = {};
for (const clip of pool.clips) anchors[clip.key] = loudAnchors(clip);
/** Action evidence for one cut: the window must start within 0.4 s of a measured loud anchor. */
const actionFor = (seg) => {
  const start = Number(seg.source_start);
  const end = Number(seg.source_end);
  const list = (anchors[seg.clip] || []).map(Number).filter(Number.isFinite);
  const near = list
    .filter((a) => a >= start - 0.01 && a <= start + 0.4 && a <= end + 0.01)
    .sort((a, b) => Math.abs(a - start) - Math.abs(b - start))[0];
  if (near === undefined) return { anchor_used: false, anchor_at: null, lead_seconds: null, state_change: null };
  return { anchor_used: true, anchor_at: round(near), lead_seconds: round(Math.max(0, near - start)), state_change: "loud_peak" };
};
const frameOk = (clipKey, start) => {
  try {
    const clip = clipOf(clipKey);
    return isFrameUsable(clip.path, Number((start + 0.2).toFixed(2)));
  } catch {
    return true;
  }
};
let plan;
try {
  plan = buildPlan({ trend, pool, day, slugSuffix: suffix, anchors, frameOk });
} catch (err) {
  console.error(`\nPLAN REFUSED: ${err.message}`);
  process.exit(4);
}
const subjectName = plan.record.game.name;
const category = plan.record.category;
const outDir = join(HERE, "episodes", plan.slug);
mkdirSync(outDir, { recursive: true });
const work = join(outDir, "work");
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "short"), { recursive: true });
mkdirSync(join(work, "long"), { recursive: true });

const shortSegments = plan.short.segments;
const longHook = plan.long.hook;
const longSegments = plan.long.segments;
console.log(`   law ${LAW_TAG}: ${shortSegments.length} short cuts (${plan.short.seconds}s), ${longHook.length + longSegments.length} long cuts (${plan.long.seconds}s)`);
console.log(`   unique source moments: ${plan.audit.moments} across ${plan.audit.distinctClips} clips, overlaps ${plan.audit.overlaps.length}`);

// ---- 2. captions, timed to the 120 BPM grid --------------------------------
const shortCues = buildCaptionCues({
  kind: "short",
  hookSegments: plan.short.hook,
  segments: plan.short.body,
  clips: pool.clips,
  name: subjectName,
  category,
});
const longCues = buildCaptionCues({
  kind: "long",
  hookSegments: plan.long.hook,
  segments: plan.long.segments,
  clips: pool.clips,
  name: subjectName,
  category,
});
for (const [label, cues] of [["short", shortCues], ["long", longCues]]) {
  if (!cuesOnBeat(cues, BEAT_BPM)) {
    console.error(`\nCAPTION GRID REFUSED: ${label} captions are not on the ${BEAT_BPM} BPM beat grid`);
    process.exit(4);
  }
  const hookCues = cues.filter((c) => c.style === "Hook").length;
  if (hookCues !== SHORT_HOOK_CUTS) {
    console.error(`\nCAPTION GRID REFUSED: ${label} has ${hookCues} hook cues, need ${SHORT_HOOK_CUTS}`);
    process.exit(4);
  }
}
const shortAss = buildAss({ cues: shortCues, width: W_SHORT, height: H_SHORT, title: `${subjectName} short`, kind: "short" });
const longAss = buildAss({ cues: longCues, width: W_LONG, height: H_LONG, title: `${subjectName} long`, kind: "long" });
const shortAssPath = join(work, "captions-short.ass");
const longAssPath = join(work, "captions-long.ass");
writeFileSync(shortAssPath, shortAss);
writeFileSync(longAssPath, longAss);
const shortCaptionStats = captionStats(shortCues, BEAT_BPM);
const longCaptionStats = captionStats(longCues, BEAT_BPM);
console.log(`   captions: short ${shortCues.length} cues, long ${longCues.length} cues, all on the ${BEAT_BPM} BPM beat`);

// ---- 3. segment renderer ---------------------------------------------------
function motionGraph({ kind, motion, speed, seconds }) {
  const w = kind === "short" ? W_SHORT : W_LONG;
  const h = kind === "short" ? H_SHORT : H_LONG;
  const frames = Math.max(1, Math.round(seconds * FPS));
  const dur = Number(seconds).toFixed(2);
  let pre;
  if (kind === "short") {
    // 16:9 source: scale to height, pan across a wide frame, crop the 9:16 window.
    pre = `scale=3414:${h}:force_original_aspect_ratio=increase,crop=3414:${h},setsar=1,`;
    const pans = {
      pan_left: `(in_w-out_w)*(0.82-0.64*t/${dur})`,
      pan_right: `(in_w-out_w)*(0.18+0.64*t/${dur})`,
      drift_left: `(in_w-out_w)*(0.62-0.24*t/${dur})`,
      crop_up: `(in_w-out_w)/2`,
      pan_up: `(in_w-out_w)*(0.25+0.5*t/${dur})`,
    };
    const xExpr = pans[motion] || `(in_w-out_w)/2`;
    const yExpr = motion === "pan_up" || motion === "tilt_zoom" ? `(in_h-out_h)*(0.7-0.4*t/${dur})` : "0";
    pre += `crop=${w}:${h}:x='${xExpr}':y='${yExpr}',`;
  } else {
    pre = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,`;
  }
  const zooms = {
    push_in: `1+0.12*min(on/${frames}*1.15,1)`,
    punch_in: `1+0.16*min(on/${Math.max(1, Math.round(frames * 0.55))},1)`,
    pull_out: `1.14-0.11*min(on/${frames}*1.1,1)`,
    pulse: `1.06+0.045*sin(on/6)`,
    snap_zoom: `1+0.10*min(on/8,1)+0.015*sin(on/3)`,
    whip_right: `1.06+0.08*min(on/10,1)`,
    drift_left: `1.07+0.025*sin(on/12)`,
    drift_up: `1.06+0.04*sin(on/14)`,
    tilt_zoom: `1+0.09*min(on/${frames}*1.1,1)`,
  };
  const zExpr = zooms[motion] || `1+0.08*min(on/${frames},1)`;
  const xZoom = `iw/2-(iw/zoom/2)+sin(on/10)*iw*0.012`;
  const yZoom = `ih/2-(ih/zoom/2)+sin(on/13)*ih*0.006`;
  return `fps=${FPS},setpts=PTS/${speed},${pre}zoompan=z='${zExpr}':d=1:x='${xZoom}':y='${yZoom}':s=${w}x${h}:fps=${FPS},${GRADE}`;
}

function renderSegment(kind, seg, outFile) {
  const clip = clipOf(seg.clip);
  const span = Number(seg.source_span);
  const seconds = Number(seg.seconds);
  const speed = Number(seg.speed);
  const vf = motionGraph({ kind, motion: seg.motion, speed, seconds });
  const af = `atempo=${speed},aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${seconds},asetpts=PTS-STARTPTS`;
  const graph = `[0:v]${vf}[v];[0:a]${af}[a]`;
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(round(seg.source_start, 3)), "-t", String(round(span + 0.25, 3)), "-i", clip.path,
    "-filter_complex", graph, "-map", "[v]", "-map", "[a]",
    "-t", String(seconds), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
    outFile,
  ]);
  return { out: outFile, clip, seg };
}

// ---- 4. final encode with burned captions and original score --------------
function finish({ joined, total, file, width, height, videoKbps, maxKbps, audioKbps, preset, passes = 1, assFile, scoreFile, passlog }) {
  const assArg = assFile.replace(/\\/g, "/").replace(/'/g, "\\'");
  const fontArg = FONT_DIR.replace(/\\/g, "/").replace(/'/g, "\\'");
  const vGraph = `[0:v]ass=f='${assArg}':fontsdir='${fontArg}',format=yuv420p[v]`;
  const aGraph =
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=1.45[a0];` +
    `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.42[a1];` +
    `[a0][a1]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,alimiter=limit=0.84[a]`;
  const vopt = [
    "-c:v", "libx264", "-preset", preset, "-b:v", `${videoKbps}k`, "-maxrate", `${maxKbps}k`, "-bufsize", `${Math.round(maxKbps * 2)}k`,
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.2",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
  ];
  const aopt = ["-c:a", "aac", "-b:a", `${audioKbps}k`, "-ar", "48000", "-ac", "2"];
  if (passes === 2) {
    run([
      "-y", "-hide_banner", "-loglevel", "error", "-i", joined,
      "-filter_complex", vGraph, "-map", "[v]",
      "-pass", "1", "-passlogfile", passlog, ...vopt, "-an", "-f", "null", "/dev/null",
    ]);
    run([
      "-y", "-hide_banner", "-loglevel", "error", "-i", joined, "-i", scoreFile,
      "-filter_complex", `${vGraph};${aGraph}`, "-map", "[v]", "-map", "[a]",
      "-pass", "2", "-passlogfile", passlog, "-t", String(total), "-r", String(FPS), ...vopt, ...aopt,
      "-movflags", "+faststart", file,
    ]);
  } else {
    run([
      "-y", "-hide_banner", "-loglevel", "error", "-i", joined, "-i", scoreFile,
      "-filter_complex", `${vGraph};${aGraph}`, "-map", "[v]", "-map", "[a]",
      "-t", String(total), "-r", String(FPS), ...vopt, ...aopt, "-movflags", "+faststart", file,
    ]);
  }
  const buf = readFileSync(file);
  const info = probe(FFPROBE, file);
  return {
    file,
    bytes: buf.length,
    sha256: sha256Of(buf),
    seconds: Number(info.seconds.toFixed(3)),
    audioFingerprint: audioFingerprint(file),
    videoKbps,
    maxKbps,
    audioKbps,
  };
}

function concatParts(parts, listFile, joinedFile) {
  writeFileSync(listFile, `${parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n")}\n`);
  run(["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", joinedFile]);
}

// ======================= the Short ========================================
console.log(`   short: 3 s hook (${SHORT_HOOK_CUTS} cuts) + ${plan.short.body.length} unique cuts${""}`);
const shortParts = [];
for (const [i, seg] of shortSegments.entries()) {
  const out = join(work, "short", `seg-${String(seg.index).padStart(2, "0")}.mp4`);
  const part = renderSegment("short", seg, out);
  shortParts.push(part.out);
  process.stdout.write(
    `   short cut ${i + 1}/${shortSegments.length} ${seg.section} ${part.clip.creator} src ${seg.source_start}-${seg.source_end}s speed ${seg.speed}x ${seg.motion}\n`,
  );
}
const shortTotal = plan.short.seconds;
const shortJoined = join(work, "short-joined.mp4");
concatParts(shortParts, join(work, "short-list.txt"), shortJoined);
const shortCuts = shortSegments.map((s) => round(s.beat_start * (60 / BEAT_BPM))).filter((t) => t > 0.05);
const shortScore = writeScoreWav(join(work, "score-short.wav"), {
  seconds: shortTotal,
  bpm: BEAT_BPM,
  hookSeconds: SHORT_HOOK_SECONDS,
  cutTimes: shortCuts,
  kind: "short",
});
console.log(`   sound design: short original score ${shortScore.seconds}s, ${shortScore.layers.length} layers, rms ${shortScore.rms}, peak ${shortScore.peak}`);

const shortFile = join(outDir, `${plan.slug}-short.mp4`);
let shortVideoKbps = 8200;
let shortMaxKbps = 12000;
let shortOut = finish({
  joined: shortJoined,
  total: shortTotal,
  file: shortFile,
  width: W_SHORT,
  height: H_SHORT,
  videoKbps: shortVideoKbps,
  maxKbps: shortMaxKbps,
  audioKbps: 192,
  preset: "slow",
  passes: 2,
  assFile: shortAssPath,
  scoreFile: shortScore.file,
  passlog: join(work, "short-x264pass"),
});
for (let guard = 0; guard < 4 && shortOut.bytes > SHORT_LIMIT_BYTES; guard += 1) {
  const nextKbps = Math.max(3500, Math.floor((shortVideoKbps * (SHORT_LIMIT_BYTES * 0.92)) / shortOut.bytes));
  shortVideoKbps = Math.min(shortVideoKbps - 50, nextKbps);
  shortMaxKbps = Math.round(shortVideoKbps * 1.45);
  console.log(`   short: ${(shortOut.bytes / 1e6).toFixed(1)} MB is over 50 MB, encoding again at ${shortVideoKbps}k`);
  shortOut = finish({
    joined: shortJoined,
    total: shortTotal,
    file: shortFile,
    width: W_SHORT,
    height: H_SHORT,
    videoKbps: shortVideoKbps,
    maxKbps: shortMaxKbps,
    audioKbps: 192,
    preset: "slow",
    passes: 2,
    assFile: shortAssPath,
    scoreFile: shortScore.file,
    passlog: join(work, "short-x264pass"),
  });
}
if (shortOut.bytes > SHORT_LIMIT_BYTES) {
  console.error(`\nSHORT MASTER REFUSED: ${shortOut.bytes} bytes is over 50 MB after 5 encodes`);
  process.exit(5);
}
console.log(`   short: ${shortOut.seconds}s ${(shortOut.bytes / 1e6).toFixed(2)} MB, ${Math.round((shortOut.bytes * 8) / shortOut.seconds / 1000)} kbps total, video target ${shortVideoKbps}k`);

// ======================= the Long =========================================
console.log(`   long: ${longHook.length} hook cuts + ${longSegments.length} chapters, ${plan.long.seconds}s planned`);
const longParts = [];
for (const [i, seg] of [...longHook, ...longSegments].entries()) {
  const out = join(work, "long", `seg-${String(i + 1).padStart(2, "0")}.mp4`);
  const part = renderSegment("long", seg, out);
  longParts.push(part.out);
  process.stdout.write(
    `   long cut ${i + 1}/${longHook.length + longSegments.length} ${seg.section} ${part.clip.creator} src ${seg.source_start}-${seg.source_end}s speed ${seg.speed}x ${seg.motion}\n`,
  );
}
const longTotal = plan.long.seconds;
const longJoined = join(work, "long-joined.mp4");
concatParts(longParts, join(work, "long-list.txt"), longJoined);
const longCuts = [...longHook, ...longSegments].map((s) => round(s.beat_start * (60 / BEAT_BPM))).filter((t) => t > 0.05);
const longScore = writeScoreWav(join(work, "score-long.wav"), {
  seconds: longTotal,
  bpm: BEAT_BPM,
  hookSeconds: SHORT_HOOK_SECONDS,
  cutTimes: longCuts,
  kind: "long",
});
console.log(`   sound design: long original score ${longScore.seconds}s, ${longScore.layers.length} layers, rms ${longScore.rms}, peak ${longScore.peak}`);

const longFile = join(outDir, `${plan.slug}-long.mp4`);
let longVideoKbps = 1200;
let longMaxKbps = 1800;
let longOut = finish({
  joined: longJoined,
  total: longTotal,
  file: longFile,
  width: W_LONG,
  height: H_LONG,
  videoKbps: longVideoKbps,
  maxKbps: longMaxKbps,
  audioKbps: 128,
  preset: "medium",
  passes: 1,
  assFile: longAssPath,
  scoreFile: longScore.file,
  passlog: join(work, "long-x264pass"),
});
for (let guard = 0; guard < 3 && longOut.bytes > LONG_CAP_BYTES; guard += 1) {
  longVideoKbps = Math.floor(longVideoKbps * 0.85);
  longMaxKbps = Math.round(longVideoKbps * 1.5);
  console.log(`   long: ${(longOut.bytes / 1e6).toFixed(1)} MB is over the 99 MiB cap, encoding again at ${longVideoKbps}k`);
  longOut = finish({
    joined: longJoined,
    total: longTotal,
    file: longFile,
    width: W_LONG,
    height: H_LONG,
    videoKbps: longVideoKbps,
    maxKbps: longMaxKbps,
    audioKbps: 128,
    preset: "medium",
    passes: 1,
    assFile: longAssPath,
    scoreFile: longScore.file,
    passlog: join(work, "long-x264pass"),
  });
}
if (longOut.bytes > LONG_CAP_BYTES) {
  console.error(`\nLONG MASTER REFUSED: ${longOut.bytes} bytes is over the 99 MiB cap`);
  process.exit(5);
}
console.log(`   long: ${longOut.seconds}s ${(longOut.bytes / 1e6).toFixed(1)} MB, ${Math.round((longOut.bytes * 8) / longOut.seconds / 1000)} kbps total, video target ${longVideoKbps}k`);

// The first frame is what several platforms default to as cover.
try {
  const shortFirst = assertFirstFrameBright(shortFile, "short");
  const longFirst = assertFirstFrameBright(longFile, "long");
  console.log(`   first frame: short mean luma ${shortFirst.measured.meanLuma} variance ${shortFirst.measured.variance}, long mean luma ${longFirst.measured.meanLuma} variance ${longFirst.measured.variance}`);
} catch (err) {
  console.error(`\nFIRST FRAME GATE REFUSED THE EPISODE: ${String(err.message || err)}`);
  process.exit(6);
}

// ======================= evidence, cuts, credits, SEO =====================
const shortFingerprint = videoPHash(shortOut.file);
const longFingerprint = videoPHash(longOut.file);
const audit = assertUniqueMoments({ shortSegments, longHook, longSegments });
if (!audit.ok) {
  console.error(`\nUNIQUE MOMENT GATE REFUSED THE EPISODE: ${JSON.stringify(audit.overlaps.slice(0, 3))}`);
  process.exit(4);
}
const usedKeys = new Set([...shortSegments, ...longHook, ...longSegments].map((s) => s.clip));
const usedClips = plan.record.clips.filter((c) => usedKeys.has(c.key));
const creators = [...new Set(usedClips.map((c) => c.creator))];

const audioBlock = (out, score, label) => ({
  source: "clip + original score",
  generated: ["original_synth_score", "original_sfx"],
  original: true,
  mixed: true,
  tts: false,
  narration: false,
  voiceover: false,
  pitch: "kept (atempo keeps the creators' track pitch while speed changes)",
  streams: 1,
  bpm: BEAT_BPM,
  fingerprint: out.audioFingerprint,
  sound_design: {
    generator: "stream/sound-design.mjs",
    original: true,
    licence: "original, synthesized in-repo from oscillators and seeded noise; no samples",
    layers: score.layers,
    score_sha256: score.sha256,
    score_rms: score.rms,
    score_peak: score.peak,
    cut_accents: score.cut_count,
    kind: label,
  },
  note: "creators' clip audio mixed with an original score and SFX synthesized in-repo; no TTS, no narration, no third-party music",
});
const textBlock = (cues, stats, assSha, kind) => ({
  burned_in: ["beat-timed captions (ASS burned into the final encode)", "progress counter (ASS burned into the final encode)"],
  on_screen: "burned beat-timed captions and a progress counter only; no other overlay",
  captions: { ...stats, bpm: BEAT_BPM, generator: "stream/captions.mjs", ass_sha256: assSha },
  caption_cards: cues.filter((c) => c.style !== "Progress").map((c) => ({ text: c.text, style: c.style, start: c.start, end: c.end })),
  layout: captionLayout(kind, kind === "short" ? W_SHORT : W_LONG, kind === "short" ? H_SHORT : H_LONG),
  subtitles: null,
});
const shortAssSha = sha256Of(Buffer.from(shortAss));
const longAssSha = sha256Of(Buffer.from(longAss));
const shortEdit = {
  law: LAW_TAG,
  law_version: LAW_VERSION,
  hook: { seconds: SHORT_HOOK_SECONDS, cuts: SHORT_HOOK_CUTS, distinct_clips: new Set(shortSegments.slice(0, SHORT_HOOK_CUTS).map((s) => s.clip)).size },
  cut_count: shortSegments.length,
  min_cut_seconds: Math.min(...shortSegments.map((s) => s.seconds)),
  max_cut_seconds: Math.max(...shortSegments.map((s) => s.seconds)),
  distinct_clips: new Set(shortSegments.map((s) => s.clip)).size,
  speeds: [...new Set(shortSegments.map((s) => s.speed))],
  motions: [...new Set(shortSegments.map((s) => s.motion))],
  speed_variety: new Set(shortSegments.map((s) => s.speed)).size,
  motion_variety: new Set(shortSegments.map((s) => s.motion)).size,
  grade: GRADE,
  captions: { count: shortCaptionStats.count, hook_cues: shortCaptionStats.hook_cues, progress_cues: shortCaptionStats.progress_cues, max_words_per_card: shortCaptionStats.max_words_per_card, all_on_beat: shortCaptionStats.all_on_beat, bpm: BEAT_BPM },
  sound_design: { layers: shortScore.layers, generator: "stream/sound-design.mjs", original: true, bpm: BEAT_BPM },
  unique_moments: audit.ok,
  distinct_moments: audit.moments,
  moments_unique_across_episode: true,
};
const longEdit = {
  law: LAW_TAG,
  law_version: LAW_VERSION,
  hook: { seconds: SHORT_HOOK_SECONDS, cuts: SHORT_HOOK_CUTS, distinct_clips: new Set(longHook.map((s) => s.clip)).size },
  cut_count: longHook.length + longSegments.length,
  min_cut_seconds: Math.min(...longSegments.map((s) => s.seconds)),
  max_cut_seconds: Math.max(...longSegments.map((s) => s.seconds)),
  distinct_clips: new Set([...longHook, ...longSegments].map((s) => s.clip)).size,
  speeds: [...new Set([...longHook, ...longSegments].map((s) => s.speed))],
  motions: [...new Set([...longHook, ...longSegments].map((s) => s.motion))],
  speed_variety: new Set([...longHook, ...longSegments].map((s) => s.speed)).size,
  motion_variety: new Set([...longHook, ...longSegments].map((s) => s.motion)).size,
  grade: GRADE,
  captions: { count: longCaptionStats.count, hook_cues: longCaptionStats.hook_cues, progress_cues: longCaptionStats.progress_cues, max_words_per_card: longCaptionStats.max_words_per_card, all_on_beat: longCaptionStats.all_on_beat, bpm: BEAT_BPM },
  sound_design: { layers: longScore.layers, generator: "stream/sound-design.mjs", original: true, bpm: BEAT_BPM },
  unique_moments: audit.ok,
  distinct_moments: audit.moments,
  moments_unique_across_episode: true,
};

const cutShort = {
  slug: plan.slug,
  law: LAW_TAG,
  law_version: LAW_VERSION,
  file: shortOut.file,
  bytes: shortOut.bytes,
  sha256: shortOut.sha256,
  seconds: shortOut.seconds,
  width: W_SHORT,
  height: H_SHORT,
  fps: FPS,
  speed: plan.record.speed_range,
  grade: GRADE,
  layout: captionLayout("short", W_SHORT, H_SHORT),
  fingerprint: shortFingerprint,
  audio: audioBlock(shortOut, shortScore, "short"),
  text: textBlock(shortCues, shortCaptionStats, shortAssSha, "short"),
  edit: shortEdit,
  segments: shortSegments.map((s) => ({
    index: s.index,
    id: s.id,
    section: s.section,
    start: round(s.beat_start * (60 / BEAT_BPM), 2),
    seconds: s.seconds,
    clip: s.clip,
    clipsUsed: [s.clip],
    speed: s.speed,
    motion: s.motion,
    beat_start: s.beat_start,
    beat_end: s.beat_end,
    source_start: s.source_start,
    source_span: s.source_span,
    source_end: s.source_end,
    action: actionFor(s),
    left: { key: s.clip, creator: s.creator, page: s.page },
    right: null,
  })),
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at })),
};
writeFileSync(join(outDir, "cut-short.json"), `${JSON.stringify(cutShort, null, 2)}\n`);

const cutLong = {
  slug: plan.slug,
  law: LAW_TAG,
  law_version: LAW_VERSION,
  file: longOut.file,
  bytes: longOut.bytes,
  sha256: longOut.sha256,
  seconds: longOut.seconds,
  width: W_LONG,
  height: H_LONG,
  fps: FPS,
  speed: plan.record.speed_range,
  grade: GRADE,
  layout: captionLayout("long", W_LONG, H_LONG),
  fingerprint: longFingerprint,
  hashOfShort: shortOut.sha256,
  audio: audioBlock(longOut, longScore, "long"),
  text: textBlock(longCues, longCaptionStats, longAssSha, "long"),
  edit: longEdit,
  hook: longHook.map((s) => ({
    index: s.index,
    id: s.id,
    section: "hook",
    start: round(s.beat_start * (60 / BEAT_BPM), 2),
    seconds: s.seconds,
    clip: s.clip,
    clipsUsed: [s.clip],
    speed: s.speed,
    motion: s.motion,
    beat_start: s.beat_start,
    beat_end: s.beat_end,
    source_start: s.source_start,
    source_span: s.source_span,
    source_end: s.source_end,
    action: actionFor(s),
  })),
  segments: longSegments.map((s) => ({
    index: s.index,
    id: s.id,
    section: s.section,
    start: s.chapter.start,
    seconds: s.seconds,
    chapter: s.chapter,
    clip: s.clip,
    clipsUsed: [s.clip],
    speed: s.speed,
    motion: s.motion,
    beat_start: s.beat_start,
    beat_end: s.beat_end,
    source_start: s.source_start,
    source_span: s.source_span,
    source_end: s.source_end,
    action: actionFor(s),
    left: { key: s.clip, creator: s.creator, page: s.page },
    right: null,
  })),
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at })),
};
writeFileSync(join(outDir, "cut-long.json"), `${JSON.stringify(cutLong, null, 2)}\n`);

const creditLines = usedClips.map((c) => `${c.title} — ${c.creator} — ${c.page} — ${c.views === null || c.views === undefined ? `licence ${c.licence || "recorded in the pool"} (${c.licence_url || c.page})` : `${Number(c.views).toLocaleString("en-US")} views`} — posted ${c.posted_at}`);
const steamBit = plan.record.game.steam ? `; Steam rank ${plan.record.game.steam.rank} this week (${plan.record.game.steam.last_week_rank} last week)` : "";
writeFileSync(
  join(outDir, "credits.txt"),
  [
    `Clips — ${usedClips.length} used across the Short and Long (every source window unique; no moment shown twice)`,
    ...creditLines,
    "",
    "Picture: every cut is trimmed, speed-ramped, moved with dynamic zoom/pan, colour-graded and joined on a 120 BPM beat. A 3-second hook opens each video. Burned captions are timed to the beat. No other overlay or text is drawn on the frame.",
    "Sound: the creators' own clip audio is mixed with an original score and SFX synthesized in-repo (oscillators and seeded noise; no samples, no TTS, no narration, no third-party music), then loudness-normalised to -14 LUFS.",
    "Editing, captioning, sound synthesis and trend analysis are our own code in this repository (see plans/SKILLS-LAW.md and plans/VIDEO-STUDIO-LAW.md).",
    "The original clip stays live on the creator's channel and is credited here, in the description and in the run report.",
    category === "gaming"
      ? `Subject: ${subjectName} (${category}). Trend evidence: ${plan.record.game.twitch_viewers.toLocaleString("en-US")} viewers on Twitch now${steamBit}; read ${trend.checked_at}.`
      : `Subject: ${subjectName} (${category}). Trend evidence: ${trend.pick?.metric || `${subjectName} on the ${day} cross-platform trend radar`}${trend.pick?.evidence?.[0]?.url ? ` (${trend.pick.evidence[0].url})` : ""}; read ${trend.checked_at}.`,
  ].join("\n") + "\n",
);

const trendEvidence = category === "gaming" ? null : {
  metric: trend.pick?.metric || null,
  evidence_url: trend.pick?.evidence?.[0]?.url || trend.readers?.wikimedia_commons?.url || null,
  url: trend.pick?.evidence?.[0]?.url || null,
};
const meta = buildSeoMeta({
  game: subjectName,
  viewers: plan.record.game.twitch_viewers,
  steam: plan.record.game.steam,
  checkedAt: trend.checked_at,
  clips: usedClips,
  category,
  trend: trendEvidence,
});
const metaCheck = checkSeoMeta({ ...meta, game: subjectName, streamers: creators, category });
if (!metaCheck.ok) {
  console.error(`metadata gate refused the episode: ${metaCheck.failures.join("; ")}`);
  process.exit(5);
}

let thumbnails;
try {
  thumbnails = generateThumbnails({ episodeDir: outDir, shortFile, longFile, hookText: hookTextFor({ clips: usedClips, category }) });
  console.log(`   thumbnails: ${thumbnailSummary(thumbnails)}`);
} catch (err) {
  console.error(`\nTHUMBNAIL GATE REFUSED THE EPISODE: ${String(err.message || err)}`);
  process.exit(7);
}

const chapters = plan.long.segments.map((s) => ({ start: s.chapter.start, title: s.chapter.title }));
const platformMeta = buildPlatformMetadata({
  root: ROOT,
  day,
  game: subjectName,
  category,
  clipCount: usedClips.length,
  viewers: plan.record.game.twitch_viewers,
  steam: plan.record.game.steam,
  checkedAt: trend.checked_at,
  creators,
  chapters,
});
const platformCheck = validateAllPlatformMeta(platformMeta);
if (!platformCheck.ok) {
  console.error(`platform metadata gate refused the episode: ${platformCheck.failures.join("; ")}`);
  process.exit(5);
}

const seo = {
  slug: plan.slug,
  game: subjectName,
  category,
  query: subjectName,
  streamers: creators,
  chapters,
  clipCount: usedClips.length,
  viewers: plan.record.game.twitch_viewers,
  steam: plan.record.game.steam || null,
  title: meta.title,
  titleLength: meta.title.length,
  description: meta.description,
  tags: meta.tags,
  trend: {
    term: subjectName,
    evidence_url: trend.readers?.twitch?.url ?? trend.pick?.evidence?.[0]?.url ?? null,
    steam_url: trend.readers?.steam?.url ?? null,
    checked_at: trend.checked_at,
  },
  audio: "clip audio mixed with original synthesized score and SFX; no TTS, no narration",
  on_screen_text: "burned beat-timed captions",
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
  law: { version: LAW_VERSION, tag: LAW_TAG },
  edit: { short: shortEdit, long: longEdit, audit },
  trend: { pick: trend.pick, checked_at: trend.checked_at, readers: trend.readers, top: (trend.top || []).slice(0, 5) },
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at, licence: c.licence })),
  files: {
    short: { path: shortFile, bytes: shortOut.bytes, seconds: shortOut.seconds, sha256: shortOut.sha256 },
    long: { path: longFile, bytes: longOut.bytes, seconds: longOut.seconds, sha256: longOut.sha256 },
    thumbnails,
  },
  audio: { short: shortOut.audioFingerprint, long: longOut.audioFingerprint, score_short: shortScore, score_long: longScore },
  text: { short: cutShort.text, long: cutLong.text },
  ledger: noLedger ? { written: false, reason: "--no-ledger: the publisher owns footage/used.json" } : { written: true },
  at: new Date().toISOString(),
};
writeFileSync(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);

// The 10 VIDEO skill gates run on the finished folder before the guard. A
// failure is a refusal: the episode is not published.
const quality = runQualityGates(outDir);
writeFileSync(join(outDir, "quality-gates.json"), `${JSON.stringify(quality, null, 2)}\n`);
if (!quality.ok) {
  console.error(`\nQUALITY GATES REFUSED THE EPISODE: ${quality.failures.length} failure(s)`);
  for (const f of quality.failures.slice(0, 20)) console.error(`  FAIL ${f.skill} ${f.code}: ${f.message}`);
  process.exit(8);
}
console.log(`   quality gates: 10/10 passed`);

const guard = checkOutputGuard(outDir, { requireVerify: false });
if (!guard.ok) {
  console.error(`\noutput guard refused the episode: ${guardSummary(guard)}`);
  for (const f of guard.failures) console.error(`  FAIL ${f.code} ${f.detail}`);
  process.exit(5);
}

let ledger;
if (noLedger) {
  const current = loadLedger();
  ledger = { added: [], refused: [], path: "footage/used.json", total: current.clips.length, skipped: true };
} else {
  ledger = recordEpisode({ episode: plan.slug, clips: usedClips.map((c) => ({ ...c, path: byKey.get(c.key)?.path })), title: meta.title });
}
const subjectsPath = join(HERE, "subjects.json");
const subjects = existsSync(subjectsPath) ? JSON.parse(readFileSync(subjectsPath, "utf8")) : [];
const evidenceRows = Array.isArray(trend.evidence) ? trend.evidence : Array.isArray(trend.pick?.evidence) ? trend.pick.evidence : [];
const primaryEvidence = evidenceRows.find((e) => e?.source === "twitch") ?? evidenceRows[0] ?? null;
const trendEvidenceUrl = primaryEvidence?.url ?? trend.readers?.twitch?.url ?? null;
const trendCheckedAt = trend.checked_at ?? primaryEvidence?.checked_at ?? null;
if (!subjects.some((s) => s.slug === plan.slug)) {
  subjects.push({
    day,
    game: subjectName,
    category,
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

// Caption scripts and intermediates leave no sidecar caption file in the folder.
rmSync(work, { recursive: true, force: true });

console.log(`\n   ledger: ${noLedger ? `NOT written (--no-ledger); ${ledger.total} clips already recorded` : `${ledger.added.length} new clips (${ledger.total} total)`}`);
console.log(`   short: ${shortOut.file}`);
console.log(`   long:  ${longOut.file}`);
console.log(`   unique moments: ${audit.moments} windows, ${audit.distinctClips} clips, ${audit.overlaps.length} overlaps`);
console.log(`   audio: clip audio + original score; fingerprint ${shortOut.audioFingerprint.slice(0, 16)}… / ${longOut.audioFingerprint.slice(0, 16)}…`);
console.log(`   next: node stream/verify.mjs --episode ${outDir}`);
