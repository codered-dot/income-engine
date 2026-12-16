#!/usr/bin/env node
/**
 * The web-ready copies: what the site serves.
 *
 *   node stream/web.mjs --episode stream/episodes/<slug>
 *
 *   web/short.mp4       the Short, 1080x1920, under 20,000,000 bytes
 *   web/long-01.mp4 …   the Long in 60 s parts, 1920x1080, each under
 *                       24,000,000 bytes, in order
 *   web/index.json      the index: every part, its order, its start time, its
 *                       length and its exact size
 *
 * The picture and the sound are the same as the masters: raw gameplay and the
 * game's own audio. No text is added and nothing is mixed in. The parts are
 * re-encoded only to meet the size limits.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureEpisodeMedia } from "./fetch-media.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const FFMPEG = process.env.FFMPEG ?? (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");
const FFPROBE = process.env.FFPROBE ?? (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");

const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
if (!flag("episode")) {
  console.error("usage: node stream/web.mjs --episode stream/episodes/<slug>");
  process.exit(1);
}
const episode = resolve(ROOT, flag("episode"));
// Make sure the masters are in the checkout before the cut files are read.
const media = await ensureEpisodeMedia(episode, { root: ROOT, log: (line) => console.error(line) });
if (!media.ok) {
  console.error(`EPISODE_MEDIA_MISSING ${episode}: ${media.failed.map((f) => `${f.path} (${f.error})`).join("; ")}`);
  process.exit(2);
}
const SHORT_LIMIT = 20_000_000; // "under 20 MB"
const PART_LIMIT = 24_000_000; // "under 24 MB"
const PART_SECONDS = 60;

const readJson = (path) => {
  if (!existsSync(path)) throw new Error(`missing ${path}`);
  return JSON.parse(readFileSync(path, "utf8"));
};
const cutShort = readJson(join(episode, "cut-short.json"));
const cutLong = readJson(join(episode, "cut-long.json"));
const record = readJson(join(episode, "record.json"));
const run = (args) => execFileSync(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 256 * 1024 * 1024 });
const secondsOf = (file) =>
  Number(JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" })).format.duration);
const dimsOf = (file) => {
  const s = JSON.parse(execFileSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", file], { encoding: "utf8" })).streams[0];
  return { width: Number(s.width), height: Number(s.height) };
};

const web = join(episode, "web");
rmSync(web, { recursive: true, force: true });
mkdirSync(web, { recursive: true });

// ---- 1. the Short, under 20 MB -------------------------------------------
// 20 MB over 39.6 s is about 4 Mbps for video plus audio. The cap keeps it under.
const shortFile = join(web, "short.mp4");
const shortSource = cutShort.file;
const shortSeconds = secondsOf(shortSource);
let shortKbps = Math.floor((SHORT_LIMIT * 8) / shortSeconds / 1000) - 200; // room for the audio track and container
shortKbps = Math.min(shortKbps, 3900);
run([
  "-y", "-hide_banner", "-loglevel", "error",
  "-i", shortSource, "-map", "0:v:0", "-map", "0:a:0",
  "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-maxrate", `${shortKbps}k`, "-bufsize", `${shortKbps * 2}k`, "-pix_fmt", "yuv420p",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
  "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
  shortFile,
]);
let shortBytes = statSync(shortFile).size;
if (shortBytes >= SHORT_LIMIT) {
  // Second try: a lower cap, so the copy is always under the line.
  shortKbps = Math.floor(shortKbps * 0.85);
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-i", shortSource, "-map", "0:v:0", "-map", "0:a:0",
    "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-maxrate", `${shortKbps}k`, "-bufsize", `${shortKbps * 2}k`, "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
    shortFile,
  ]);
  shortBytes = statSync(shortFile).size;
}
const shortDims = dimsOf(shortFile);
const shortWebSeconds = secondsOf(shortFile);
console.log(`web short: ${shortBytes} bytes, ${shortWebSeconds.toFixed(2)} s, ${shortDims.width}x${shortDims.height}, video cap ${shortKbps}k`);

// ---- 2. the Long in ordered parts, each under 24 MB ----------------------
const longSource = cutLong.file;
const longSeconds = secondsOf(longSource);
const partCount = Math.ceil(longSeconds / PART_SECONDS);
// 24 MB over 60 s is about 3.2 Mbps. 2900k video + 96k audio stays under it.
const partKbps = 2900;
const parts = [];
for (let i = 0; i < partCount; i++) {
  const order = i + 1;
  const start = Number((i * PART_SECONDS).toFixed(3));
  const seconds = Number(Math.min(PART_SECONDS, longSeconds - start).toFixed(3));
  const name = `long-${String(order).padStart(2, "0")}.mp4`;
  const out = join(web, name);
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(start), "-t", String(seconds), "-i", longSource,
    "-map", "0:v:0", "-map", "0:a:0",
    "-c:v", "libx264", "-preset", "fast", "-crf", "24", "-maxrate", `${partKbps}k`, "-bufsize", `${partKbps * 2}k`, "-pix_fmt", "yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "96k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
    out,
  ]);
  let bytes = statSync(out).size;
  if (bytes >= PART_LIMIT) {
    // A dense part can overshoot the cap. Re-encode that part lower.
    const lower = Math.floor(partKbps * 0.8);
    run([
      "-y", "-hide_banner", "-loglevel", "error",
      "-ss", String(start), "-t", String(seconds), "-i", longSource,
      "-map", "0:v:0", "-map", "0:a:0",
      "-c:v", "libx264", "-preset", "fast", "-crf", "26", "-maxrate", `${lower}k`, "-bufsize", `${lower * 2}k`, "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "80k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
      out,
    ]);
    bytes = statSync(out).size;
  }
  const dims = dimsOf(out);
  const partSeconds = secondsOf(out);
  parts.push({ order, file: name, start, seconds: Number(partSeconds.toFixed(2)), bytes, width: dims.width, height: dims.height });
  console.log(`web long part ${String(order).padStart(2, "0")}/${partCount}: ${bytes} bytes, ${partSeconds.toFixed(2)} s from ${start.toFixed(1)} s, ${dims.width}x${dims.height}`);
}

// ---- 3. the index ---------------------------------------------------------
const shortSha = execFileSync("sha256sum", [shortFile], { encoding: "utf8" }).split(/\s+/)[0];
const index = {
  slug: record.slug ?? cutShort.slug ?? cutLong.slug,
  generated_at: new Date().toISOString(),
  note: "Web-ready copies of the episode: raw gameplay, the game's own audio, no text on the frame. The masters are next to this folder.",
  short: {
    file: "short.mp4",
    order: 1,
    bytes: shortBytes,
    seconds: Number(shortWebSeconds.toFixed(2)),
    width: shortDims.width,
    height: shortDims.height,
    sha256: shortSha,
    limit_bytes: SHORT_LIMIT,
  },
  long: {
    parts: parts.length,
    part_seconds: PART_SECONDS,
    total_seconds: Number(longSeconds.toFixed(2)),
    limit_bytes_per_part: PART_LIMIT,
    index: parts.map((p) => ({ order: p.order, file: p.file, start: p.start, seconds: p.seconds, bytes: p.bytes })),
    files: parts,
  },
};
writeFileSync(join(web, "index.json"), `${JSON.stringify(index, null, 2)}\n`);

// ---- 4. the check: every limit met, or exit 4 -----------------------------
const bad = [];
if (!(shortBytes > 0 && shortBytes < SHORT_LIMIT)) bad.push(`web short is ${shortBytes} bytes, limit ${SHORT_LIMIT}`);
if (shortDims.width !== 1080 || shortDims.height !== 1920) bad.push(`web short is ${shortDims.width}x${shortDims.height}`);
for (const p of parts) {
  if (!(p.bytes > 0 && p.bytes < PART_LIMIT)) bad.push(`web ${p.file} is ${p.bytes} bytes, limit ${PART_LIMIT}`);
  if (p.width !== 1920 || p.height !== 1080) bad.push(`web ${p.file} is ${p.width}x${p.height}`);
}
const totalPartSeconds = parts.reduce((n, p) => n + p.seconds, 0);
if (Math.abs(totalPartSeconds - longSeconds) > 1.5) bad.push(`parts cover ${totalPartSeconds.toFixed(2)} s of a ${longSeconds.toFixed(2)} s Long`);
const filesInWeb = existsSync(web) ? readFileSync(join(web, "index.json"), "utf8") : "";
if (!filesInWeb.includes('"order": 1')) bad.push("index.json has no order");
console.log(`\nweb: short ${(shortBytes / 1e6).toFixed(2)} MB (limit 20), ${parts.length} long parts, largest ${(Math.max(...parts.map((p) => p.bytes)) / 1e6).toFixed(2)} MB (limit 24), total ${parts.reduce((n, p) => n + p.bytes, 0)} bytes`);
console.log(`index: ${join(web, "index.json")}`);
if (bad.length) {
  console.error(`WEB CHECK FAILED: ${bad.join("; ")}`);
  process.exit(4);
}
console.log("WEB CHECK PASS");
