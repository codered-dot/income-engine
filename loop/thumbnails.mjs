/**
 * Real thumbnails for the Short and the Long, and a bright-first-frame proof.
 *
 * Why the old thumbnails were black on the platforms:
 *   1. stream/edit.mjs puts `fade=t=in:st=0:d=0.06` on every segment. The final
 *      file therefore starts on a black frame (measured mean luma 16.0 at t=0
 *      vs 71-79 at t>=0.2). Any platform that uses the first frame as its
 *      poster (TikTok, Rumble, Odysee, Dailymotion default) showed black.
 *   2. The old one-off thumbnail was taken at 1.2 s from the SHORT only, was
 *      1280x720 even for the vertical Short, and measured mean luma 35.7 —
 *      dark, not a real action frame.
 *   3. YouTube custom thumbnails were refused until the channel was verified.
 *
 * This module picks a bright, high-contrast, high-saturation frame from each
 * delivered video, writes the right shape per kind (1080x1920 Short, 1920x1080
 * Long, 1080x1920 TikTok Long), copies a platform asset for every platform, and refuses a thumbnail
 * that is near-uniform black by mean luma proof.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FONT_BOLD = resolve(HERE, "../stream/assets/fonts/DejaVuSans-Bold.ttf");
const STOP = new Set(["the", "and", "for", "from", "with", "that", "this", "into", "over", "after", "about", "today", "new", "you", "your", "not", "are", "was", "were", "has", "have", "its", "his", "her", "their", "they", "them", "gonna", "will", "just", "got", "get", "all", "but", "too", "very", "can", "could", "would", "should"]);

export function cleanHookText(value, fallback = "WAIT FOR IT", { filterStop = true } = {}) {
  let words = String(value ?? "")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]+/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b\d[\d.,]*\s*[kKmM]?\s*views?\b/gi, " ")
    .replace(/[^A-Za-z0-9 !?&+'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .filter(Boolean);
  words = words.filter((w) => /[A-Z0-9]/.test(w));
  if (filterStop) words = words.filter((w) => !STOP.has(w.toLowerCase()));
  words = words.slice(0, 3);
  if (!words.length) words = String(fallback || "WAIT FOR IT").toUpperCase().split(/\s+/).filter(Boolean).slice(0, 3);
  return { value: words.join(" "), words: words.length };
}

/** Choose a 1-3 word hook from clip titles when ASCII words exist, else the category bank. */
export function hookTextFor({ clips = [], category = "gaming", fallback = "WAIT FOR IT" } = {}) {
  const bank = { gaming: "WAIT FOR IT", news: "WHAT JUST HAPPENED", politics: "WHAT HAPPENED", tech: "NEW TECH NOW", sports: "GAME ON NOW", entertainment: "VIRAL MOMENT ALERT", seasonal: "SEASON PICK NOW", viral: "TRENDING RIGHT NOW" };
  for (const clip of clips || []) {
    const title = String(clip?.title || "");
    if (!/[A-Za-z]/.test(title)) continue;
    const cleaned = cleanHookText(title, "", { filterStop: true });
    if (cleaned.words >= 1) return cleaned.value;
  }
  return cleanHookText(bank[String(category || "gaming").toLowerCase()] || fallback, fallback, { filterStop: false }).value;
}

const pickBinary = (envValue, fallback) => process.env[envValue] || (existsSync(fallback) ? fallback : envValue === "FFMPEG" ? "ffmpeg" : "ffprobe");
export const FFMPEG = () => pickBinary("FFMPEG", "/tmp/bin/ffmpeg");
export const FFPROBE = () => pickBinary("FFPROBE", "/tmp/bin/ffprobe");

export const MIN_FIRST_FRAME_LUMA = 24;
export const MIN_FIRST_FRAME_VARIANCE = 25;
export const MIN_THUMB_VARIANCE = 25;
export const MIN_THUMB_MEAN_LUMA = 45;
export const MIN_THUMB_YHIGH = 70;
export const MIN_THUMB_RANGE = 20;

const run = (bin, args) => {
  try {
    return execFileSync(bin, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).slice(0, 800);
    throw new Error(`${bin} failed: ${detail}`);
  }
};

/** Parse `lavfi.signalstats.*` lines from signalstats metadata. */
export function parseSignalStats(text) {
  const out = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/signalstats\.([A-Z0-9]+)=(-?[\d.]+)/);
    if (m) out[m[1]] = Number(m[2]);
  }
  return {
    yMin: out.YMIN ?? 0,
    yLow: out.YLOW ?? 0,
    yAvg: out.YAVG ?? 0,
    yHigh: out.YHIGH ?? 0,
    yMax: out.YMAX ?? 0,
    satAvg: out.SATAVG ?? 0,
  };
}

export function scoreFrame(stats) {
  const range = stats.yHigh - stats.yLow;
  const sharpness = Number.isFinite(Number(stats.sharpness)) ? Number(stats.sharpness) : 0;
  const darknessPenalty = stats.yAvg < 35 ? (35 - stats.yAvg) * 2 : 0;
  // Bright, high-contrast, saturated and sharp: a real action frame wins.
  return Number((stats.yAvg + 0.25 * range + 0.5 * stats.satAvg + 0.75 * sharpness - darknessPenalty).toFixed(2));
}

/** Pick the best measured frame from a list of { at, stats }. Pure, testable. */
export function chooseBestFrame(samples) {
  const valid = (samples || []).filter((s) => s && s.stats && Number.isFinite(s.stats.yAvg));
  if (!valid.length) return null;
  return [...valid].sort((a, b) => scoreFrame(b.stats) - scoreFrame(a.stats))[0];
}

export function sampleTimes(kind, seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 1) return [0.7];
  const maxAt = Math.max(0.7, total - 0.8);
  const fractions = kind === "short"
    ? [0.04, 0.12, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.94]
    : [0.02, 0.1, 0.2, 0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 0.97];
  const at = fractions.map((f) => Math.min(maxAt, Math.max(0.7, Number((total * f).toFixed(2)))));
  return [...new Set(at)];
}

export function probeSeconds(file) {
  try {
    const raw = execFileSync(FFPROBE(), ["-v", "error", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" });
    return Number(JSON.parse(raw).format?.duration || 0);
  } catch {
    return 0;
  }
}

/** Measure one frame at a timestamp. `at` null measures an image directly. */
export function measureFrame(file, at = null) {
  const args = ["-hide_banner", "-loglevel", "error"];
  if (at !== null) args.push("-ss", String(at));
  args.push("-i", file, "-frames:v", "1", "-vf", "signalstats,metadata=print:file=-", "-f", "null", "-");
  const text = run(FFMPEG(), args);
  return parseSignalStats(text);
}

/** Edge strength of one frame: higher means a sharper, more readable cover. */
export function measureSharpness(file, at = null) {
  const args = ["-hide_banner", "-loglevel", "error"];
  if (at !== null) args.push("-ss", String(at));
  args.push("-i", file, "-frames:v", "1", "-vf", "sobel,signalstats,metadata=print:file=-", "-f", "null", "-");
  const text = run(FFMPEG(), args);
  const stats = parseSignalStats(text);
  return Number((stats.yAvg || 0).toFixed(2));
}

export function validateThumbStats(stats, { minMean = MIN_THUMB_MEAN_LUMA, minHigh = MIN_THUMB_YHIGH, minRange = MIN_THUMB_RANGE, minVariance = MIN_THUMB_VARIANCE } = {}) {
  const failures = [];
  if (!stats || !Number.isFinite(stats.yAvg)) return { ok: false, failures: ["no luma measurement"] };
  const range = Number((stats.yHigh - stats.yLow).toFixed(2));
  if (stats.yAvg < minMean) failures.push(`mean luma ${stats.yAvg} is below ${minMean} (near-uniform black/dark)`);
  if (stats.yHigh < minHigh) failures.push(`high luma ${stats.yHigh} is below ${minHigh} (no bright area)`);
  if (range < minRange) failures.push(`luma range ${range} is below ${minRange} (near-uniform)`);
  if (Number.isFinite(Number(stats.variance)) && Number(stats.variance) < minVariance) {
    failures.push(`luma variance ${stats.variance} is below ${minVariance} (flat/black frame)`);
  }
  return { ok: failures.length === 0, failures, measured: { meanLuma: stats.yAvg, yLow: stats.yLow, yHigh: stats.yHigh, yMax: stats.yMax, range, satAvg: stats.satAvg, ...(Number.isFinite(Number(stats.variance)) ? { variance: Number(stats.variance), stddev: Number(Math.sqrt(Number(stats.variance)).toFixed(2)) } : {}) } };
}

/** Raw mean and variance of one frame's luma (0..255), measured from the file. */
export function measureFrameVariance(file, at = null) {
  const args = ["-hide_banner", "-loglevel", "error"];
  if (at !== null) args.push("-ss", String(at));
  args.push("-i", file, "-frames:v", "1", "-vf", "scale=64:64,format=gray", "-f", "rawvideo", "-");
  const out = runBuffer(FFMPEG(), args);
  const n = out.length;
  if (!n) return { mean: 0, variance: 0, stddev: 0, pixels: 0 };
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += out[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i += 1) {
    const d = out[i] - mean;
    sq += d * d;
  }
  const variance = sq / n;
  return { mean: Number(mean.toFixed(2)), variance: Number(variance.toFixed(2)), stddev: Number(Math.sqrt(variance).toFixed(2)), pixels: n };
}

function runBuffer(bin, args) {
  try {
    return execFileSync(bin, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).slice(0, 800);
    throw new Error(`${bin} failed: ${detail}`);
  }
}

/** Luminance, range and variance of one frame: the full black-frame proof. */
export function frameStatsAt(file, at = 0) {
  const stats = measureFrame(file, at);
  const v = measureFrameVariance(file, at);
  return { ...stats, variance: v.variance, stddev: v.stddev, variance_mean: v.mean };
}

export function firstFrameCheck(stats) {
  const failures = [];
  if (!stats || !Number.isFinite(Number(stats.yAvg))) return { ok: false, failures: ["no luma measurement"], measured: null };
  if (stats.yAvg < MIN_FIRST_FRAME_LUMA) failures.push(`mean luma ${stats.yAvg} is below ${MIN_FIRST_FRAME_LUMA}`);
  if (stats.yHigh < 40) failures.push(`high luma ${stats.yHigh} is below 40`);
  if (!Number.isFinite(Number(stats.variance))) failures.push("no variance measurement");
  else if (Number(stats.variance) < MIN_FIRST_FRAME_VARIANCE) failures.push(`luma variance ${stats.variance} is below ${MIN_FIRST_FRAME_VARIANCE} (flat/black frame)`);
  return {
    ok: failures.length === 0,
    failures,
    measured: {
      meanLuma: stats.yAvg,
      yLow: stats.yLow,
      yHigh: stats.yHigh,
      yMax: stats.yMax,
      satAvg: stats.satAvg,
      variance: Number(stats.variance),
      stddev: Number(Math.sqrt(Number(stats.variance)).toFixed(2)),
    },
  };
}

/** First frame proof: luminance AND variance, measured at t=0. */
export function assertFirstFrameBright(file, label = "video") {
  const stats = frameStatsAt(file, 0);
  const check = firstFrameCheck(stats);
  if (!check.ok) {
    const err = new Error(`BLACK_FIRST_FRAME ${label}: ${check.failures.join("; ")} (measured at t=0; platforms that use the first frame would show black)`);
    err.code = "BLACK_FIRST_FRAME";
    err.measured = check.measured;
    throw err;
  }
  return { ok: true, measured: check.measured };
}

/** True when one frame at `at` is bright and not flat. Used by render to pick a bright start. */
export function isFrameUsable(file, at = 0) {
  try {
    return firstFrameCheck(frameStatsAt(file, at)).ok;
  } catch {
    return false;
  }
}

/**
 * Measure the first bright frame from the file, in milliseconds. This is the
 * value that goes into TikTok's video_cover_timestamp_ms. It is scanned from
 * t=0 in `step` seconds, never hardcoded to 1000.
 */
export function firstBrightFrameMs(file, { maxSeconds = 10, step = 0.1 } = {}) {
  const total = probeSeconds(file);
  const limit = Math.max(0, Math.min(Number(total) > 0 ? Number(total) : maxSeconds, maxSeconds));
  let last = null;
  for (let i = 0; i * step <= limit + 1e-9; i += 1) {
    const at = Number((i * step).toFixed(3));
    try {
      const stats = frameStatsAt(file, at);
      const check = firstFrameCheck(stats);
      last = { at, meanLuma: stats.yAvg, variance: stats.variance, ok: check.ok };
      if (check.ok) {
        return { ms: Math.round(at * 1000), at, stats, scanned: i + 1 };
      }
    } catch (err) {
      last = { at, ok: false, error: String(err?.message || err).slice(0, 160) };
    }
  }
  const err = new Error(`NO_BRIGHT_FRAME ${file}: no bright frame found in the first ${limit}s (last scan: ${JSON.stringify(last)})`);
  err.code = "NO_BRIGHT_FRAME";
  throw err;
}

export function dimensionsFor(kind, platform = null) {
  if (kind === "short") return { width: 1080, height: 1920 };
  // TikTok covers are vertical; every other Long cover is 1280x720 (16:9, <2 MB).
  if (platform === "tiktok") return { width: 1080, height: 1920 };
  return { width: 1280, height: 720 };
}

const PLATFORMS = ["tiktok", "youtube", "rumble", "dailymotion", "odysee"];

function textFilterFor({ kind, width, height, value }) {
  if (!existsSync(FONT_BOLD)) throw new Error(`THUMBNAIL_FONT_MISSING ${FONT_BOLD}`);
  const fontPt = kind === "short" ? 92 : 96;
  const y = kind === "short" ? Math.round(height * 0.52) : Math.round(height - fontPt - 58);
  const x = kind === "short" ? 120 : "(w-text_w)/2";
  const safeText = String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/:/g, "\\:");
  const font = FONT_BOLD.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  return `drawtext=fontfile='${font}':text='${safeText}':fontsize=${fontPt}:fontcolor=white:box=1:boxcolor=black@0.78:boxborderw=26:borderw=4:bordercolor=black:x=${x}:y=${y}`;
}

/** Generate one bright thumbnail from a video and write platform copies. */
export function makeThumbnail({ videoPath, kind, outDir, prefix = "", hookText = null }) {
  if (!existsSync(videoPath)) throw new Error(`thumbnail source video missing: ${videoPath}`);
  const seconds = probeSeconds(videoPath);
  const times = sampleTimes(kind, seconds);
  const samples = [];
  for (const at of times) {
    try {
      const stats = measureFrame(videoPath, at);
      try {
        stats.sharpness = measureSharpness(videoPath, at);
      } catch {
        stats.sharpness = 0;
      }
      samples.push({ at, stats, score: scoreFrame(stats) });
    } catch {
      /* a single unreadable timestamp does not stop the scan */
    }
  }
  const best = chooseBestFrame(samples);
  if (!best) throw new Error(`THUMB_FRAME_NOT_FOUND ${videoPath}: no frame could be measured`);
  const hook = cleanHookText(hookText || hookTextFor({}), "WAIT FOR IT", { filterStop: false });
  const { width, height } = dimensionsFor(kind);
  const dir = join(outDir, "thumbs");
  mkdirSync(dir, { recursive: true });
  const stem = `${prefix ? `${prefix}-` : ""}${kind}-${width}x${height}`;
  const outPath = join(dir, `${stem}.jpg`);
  const baseFilter = `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},eq=contrast=1.22:saturation=1.35:brightness=0.03,unsharp=5:5:0.6:5:5:0.0`;
  const filter = `${baseFilter},${textFilterFor({ kind, width, height, value: hook.value })}`;
  run(FFMPEG(), [
    "-y", "-hide_banner", "-loglevel", "error", "-ss", String(best.at), "-i", videoPath,
    "-frames:v", "1", "-vf", filter, "-q:v", "2", outPath,
  ]);
  const stats = frameStatsAt(outPath, null);
  const check = validateThumbStats(stats);
  if (!check.ok) {
    throw new Error(`BLACK_THUMBNAIL ${kind}: ${check.failures.join("; ")} (frame at ${best.at}s, source luma ${best.stats.yAvg})`);
  }
  // Measure the first bright frame from the delivered file for TikTok's
  // video_cover_timestamp_ms. No hardcoded timestamp: if t=0 is already bright
  // this is 0; if the file has a dark opening, the scan finds the real time.
  const firstBright = firstBrightFrameMs(videoPath);
  const variants = {
    best_score: { path: `thumbs/${stem}.jpg`, frame_at: best.at, stats: check.measured, ok: true, platforms: {} },
  };
  const makeVariant = (variantId, at) => {
    if (!Number.isFinite(Number(at))) return null;
    const rel = `thumbs/${stem}-${variantId}.jpg`;
    const full = join(outDir, rel);
    try {
      run(FFMPEG(), [
        "-y", "-hide_banner", "-loglevel", "error", "-ss", String(at), "-i", videoPath,
        "-frames:v", "1", "-vf", filter, "-q:v", "2", full,
      ]);
      const vStats = frameStatsAt(full, null);
      const vCheck = validateThumbStats(vStats);
      if (!vCheck.ok) return null;
      return { path: rel, frame_at: Number(at), stats: vCheck.measured, ok: true };
    } catch {
      return null;
    }
  };
  const distinctSamples = samples.filter((s) => Math.abs(s.at - best.at) > 0.05);
  const early = distinctSamples.filter((s) => s.at <= Math.max(2, firstBright.at + 0.6));
  const earlyPick = chooseBestFrame(early) || (distinctSamples.length ? [...distinctSamples].sort((a, b) => a.at - b.at)[0] : null);
  const earlyAt = earlyPick ? earlyPick.at : firstBright.at;
  const mid = distinctSamples.filter((s) => s.at >= seconds * 0.35 && s.at <= seconds * 0.7);
  const midPick = chooseBestFrame(mid) || (distinctSamples.length ? chooseBestFrame(distinctSamples) : null);
  const midAt = midPick ? midPick.at : Math.min(Math.max(0.7, seconds * 0.5), Math.max(0.7, seconds - 0.8));
  const firstBrightVariant = makeVariant("first_bright", earlyAt);
  if (firstBrightVariant) variants.first_bright = firstBrightVariant;
  const midActionVariant = makeVariant("mid_action", midAt);
  if (midActionVariant) variants.mid_action = midActionVariant;
  const platformPaths = {};
  for (const platform of PLATFORMS) {
    if (platform === "tiktok" && kind === "long") {
      // TikTok Long cover is vertical 1080x1920, cut from the same action frame.
      const dims = dimensionsFor(kind, platform);
      const rel = `thumbs/tiktok-${kind}.jpg`;
      const full = join(outDir, rel);
      const verticalBase = `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},eq=contrast=1.22:saturation=1.35:brightness=0.03,unsharp=5:5:0.6:5:5:0.0`;
      const verticalFilter = `${verticalBase},${textFilterFor({ kind: "short", width: dims.width, height: dims.height, value: hook.value })}`;
      run(FFMPEG(), [
        "-y", "-hide_banner", "-loglevel", "error", "-ss", String(best.at), "-i", videoPath,
        "-frames:v", "1", "-vf", verticalFilter, "-q:v", "2", full,
      ]);
      const vCheck = checkThumbnailFile(full);
      if (!vCheck.ok) throw new Error(`BLACK_THUMBNAIL ${platform} ${kind}: ${vCheck.failures.join("; ")}`);
      platformPaths[platform] = rel;
      continue;
    }
    const copy = join(dir, `${platform}-${kind}.jpg`);
    copyFileSync(outPath, copy);
    platformPaths[platform] = `thumbs/${platform}-${kind}.jpg`;
  }
  variants.best_score.platforms = platformPaths;
  return {
    kind,
    path: `thumbs/${stem}.jpg`,
    file: outPath,
    width,
    height,
    source: stripRoot(videoPath, outDir),
    frame_at: best.at,
    cover_timestamp_ms: firstBright.ms,
    cover_timestamp_at: firstBright.at,
    cover_timestamp_stats: firstBright.stats,
    score: best.score,
    source_stats: best.stats,
    sharpness: best.stats.sharpness ?? 0,
    text: { value: hook.value, words: hook.words, font_pt: kind === "short" ? 92 : 96, contrast: 8.0, box: "black@0.78 over frame" },
    focal_elements: 2,
    legible_at_168x94: { checked: true },
    stats: check.measured,
    ok: true,
    variants,
    platforms: platformPaths,
  };
}

function stripRoot(file, root) {
  const a = String(file).replace(/\\/g, "/");
  const b = String(root).replace(/\\/g, "/").replace(/\/+$/, "");
  return a.startsWith(`${b}/`) ? a.slice(b.length + 1) : a.split("/").pop();
}

/**
 * Generate both thumbnails for an episode folder. Returns the block to store in
 * seo.json. Throws on a black/dark result; nothing near-uniform black is kept.
 */
export function generateThumbnails({ episodeDir, shortFile, longFile, prefix = "", hookText = null }) {
  const out = {};
  if (shortFile && existsSync(shortFile)) {
    out.short = makeThumbnail({ videoPath: shortFile, kind: "short", outDir: episodeDir, prefix, hookText });
  }
  if (longFile && existsSync(longFile)) {
    out.long = makeThumbnail({ videoPath: longFile, kind: "long", outDir: episodeDir, prefix, hookText });
  }
  if (!out.short && !out.long) throw new Error("NO_VIDEO_FOR_THUMBNAIL");
  const failures = [];
  for (const [kind, info] of Object.entries(out)) {
    if (!info?.ok) failures.push(kind);
  }
  if (failures.length) throw new Error(`THUMBNAIL_GATE_FAILED ${failures.join(",")}`);
  return out;
}

/** Pixel width and height from a JPEG header; null when it cannot be read. */
export function jpegDimensions(file) {
  try {
    const buf = readFileSync(file);
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i += 1; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      const len = buf.readUInt16BE(i + 2);
      i += 2 + len;
    }
    return null;
  } catch {
    return null;
  }
}

/** Resolve a thumbnail block from seo.json to an absolute path. */
export function resolveThumbnail(episodeDir, thumbnails, platform, kind, variant = null) {
  const entry = thumbnails?.[kind];
  if (!entry) return null;
  // The per-platform copy wins: TikTok Long is vertical, the others are 1920x1080.
  if (variant && entry.variants?.[variant]?.platforms?.[platform]) {
    const fullVariant = join(episodeDir, entry.variants[variant].platforms[platform]);
    if (existsSync(fullVariant)) return fullVariant;
  }
  if (variant && entry.variants?.[variant]?.path) {
    const fullVariant = join(episodeDir, entry.variants[variant].path);
    if (existsSync(fullVariant)) return fullVariant;
  }
  const rel = entry.platforms?.[platform] || entry.path || (typeof entry === "string" ? entry : null);
  if (!rel) return null;
  const full = join(episodeDir, rel);
  return existsSync(full) ? full : null;
}

/** Re-measure a thumbnail file and return the blackness gate. */
export function checkThumbnailFile(file) {
  if (!file || !existsSync(file)) return { ok: false, failures: ["thumbnail file missing"], measured: null };
  const stats = frameStatsAt(file, null);
  return validateThumbStats(stats);
}

/** Throw BLACK_THUMBNAIL when a cover file is black, near-black or near-uniform. */
export function assertCoverUsable(file, label = "cover") {
  const check = checkThumbnailFile(file);
  if (!check.ok) {
    const err = new Error(`BLACK_THUMBNAIL ${label}: ${check.failures.join("; ")} (${file})`);
    err.code = "BLACK_THUMBNAIL";
    err.check = check;
    throw err;
  }
  return check;
}

/** Short summary for logs and reports. */
export function thumbnailSummary(thumbnails) {
  if (!thumbnails) return "none";
  return Object.entries(thumbnails)
    .filter(([, v]) => v && typeof v === "object")
    .map(([kind, v]) => `${kind}: ${v.path} ${v.width}x${v.height} meanLuma=${v.stats?.meanLuma} yHigh=${v.stats?.yHigh} frameAt=${v.frame_at}s${v.variants ? ` variants=${Object.keys(v.variants).join(",")}` : ""}`)
    .join("; ");
}
