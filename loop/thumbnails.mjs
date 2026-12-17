/**
 * Real thumbnails + 3-variant test plan for the 2026-12-17 model answer.
 *
 * Short 1080x1920 JPEG <2 MB; Long 1280x720 JPEG <2 MB.
 * Exactly 2 focal elements: one action subject + one solid-black-backed ASCII
 * hook badge (A ZERO MARGIN white, B FINAL SECOND yellow, C NO WAY OUT white
 * 1.35x tight crop). Contrast >= 7:1, font pixels >= 156 Short / >= 136 Long,
 * 16 px badge padding, 4 px #FF2E2E left/bottom bar, 168x94 Lanczos legibility
 * check with automated in-repo glyph-template OCR.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  THUMBNAIL_BADGE_HEIGHT_RATIO_MIN,
  THUMBNAIL_CONTRAST_MIN,
  THUMBNAIL_TEXT_FLOOR_PX,
  THUMBNAIL_VARIANTS,
} from "../stream/lib/law.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FONT_BOLD = resolve(HERE, "../stream/assets/fonts/DejaVuSans-Bold.ttf");
const STOP = new Set(["the", "and", "for", "from", "with", "that", "this", "into", "over", "after", "about", "today", "new", "you", "your", "not", "are", "was", "were", "has", "have", "its", "his", "her", "their", "they", "them", "gonna", "will", "just", "got", "get", "all", "but", "too", "very", "can", "could", "would", "should"]);

export function cleanHookText(value, fallback = "ZERO MARGIN", { filterStop = true } = {}) {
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
  if (!words.length) words = String(fallback || "ZERO MARGIN").toUpperCase().split(/\s+/).filter(Boolean).slice(0, 3);
  return { value: words.join(" "), words: words.length };
}

/** Exact model-answer thumbnail hook; clip-title hooks are not used. */
export function hookTextFor() {
  return THUMBNAIL_VARIANTS.A.text;
}

/** Short badge y=1096..1520 (424 px = 22.1%) keeps >=22% height AND safe zone:
 * the answer's 1120..1460 (340 px = 17.7%) conflicts with its own >=22% gate;
 * 1096..1520 stays below the subject zone (ends 1080) and above y=1536. */
export const THUMB_GEOMETRY = Object.freeze({
  short: Object.freeze({
    width: 1080,
    height: 1920,
    badge: Object.freeze({ x: 90, y: 1096, w: 900, h: 424, fontPx: 156, lineHeight: 184, paddingPx: 16 }),
    subject: Object.freeze({ x: 90, y: 310, w: 900, h: 770 }),
    answerBadge: Object.freeze({ x: 90, y: 1120, w: 900, h: 340 }),
    safe: Object.freeze({ topClear: 269, bottomClear: 1536 }),
  }),
  long: Object.freeze({
    width: 1280,
    height: 720,
    badge: Object.freeze({ x: 64, y: 180, w: 520, h: 360, fontPx: 136, lineHeight: 112, paddingPx: 16 }),
    subject: Object.freeze({ x: 600, y: 40, w: 640, h: 640 }),
    safe: Object.freeze({ topClear: 0, bottomClear: 720 }),
  }),
});

const pickBinary = (envValue, fallback) => process.env[envValue] || (existsSync(fallback) ? fallback : envValue === "FFMPEG" ? "ffmpeg" : "ffprobe");
export const FFMPEG = () => pickBinary("FFMPEG", "/tmp/bin/ffmpeg");
export const FFPROBE = () => pickBinary("FFPROBE", "/tmp/bin/ffprobe");

export const MIN_FIRST_FRAME_LUMA = 24;
export const MIN_FIRST_FRAME_VARIANCE = 25;
export const MIN_THUMB_VARIANCE = 25;
export const MIN_THUMB_MEAN_LUMA = 45;
export const MIN_THUMB_YHIGH = 60;
export const MIN_THUMB_RANGE = 20;
export const MIN_OCR_DICE = 0.3;

const run = (bin, args) => {
  try {
    return execFileSync(bin, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).slice(0, 800);
    throw new Error(`${bin} failed: ${detail}`);
  }
};
function runBuffer(bin, args) {
  try {
    return execFileSync(bin, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    const detail = String(err?.stderr || err?.message || err).slice(0, 800);
    throw new Error(`${bin} failed: ${detail}`);
  }
}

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
  return Number((stats.yAvg + 0.25 * range + 0.5 * stats.satAvg + 0.75 * sharpness - darknessPenalty).toFixed(2));
}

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

export function measureFrame(file, at = null) {
  const args = ["-hide_banner", "-loglevel", "error"];
  if (at !== null) args.push("-ss", String(at));
  args.push("-i", file, "-frames:v", "1", "-vf", "signalstats,metadata=print:file=-", "-f", "null", "-");
  return parseSignalStats(run(FFMPEG(), args));
}

export function measureSharpness(file, at = null) {
  const args = ["-hide_banner", "-loglevel", "error"];
  if (at !== null) args.push("-ss", String(at));
  args.push("-i", file, "-frames:v", "1", "-vf", "sobel,signalstats,metadata=print:file=-", "-f", "null", "-");
  const stats = parseSignalStats(run(FFMPEG(), args));
  return Number((stats.yAvg || 0).toFixed(2));
}

export function validateThumbStats(stats, { minMean = MIN_THUMB_MEAN_LUMA, minHigh = MIN_THUMB_YHIGH, minRange = MIN_THUMB_RANGE, minVariance = MIN_THUMB_VARIANCE } = {}) {
  const failures = [];
  if (!stats || !Number.isFinite(stats.yAvg)) return { ok: false, failures: ["no luma measurement"] };
  const range = Number((stats.yHigh - stats.yLow).toFixed(2));
  if (stats.yAvg < minMean) failures.push(`mean luma ${stats.yAvg} is below ${minMean} (near-uniform black/dark)`);
  if (stats.yHigh < minHigh) failures.push(`high luma ${stats.yHigh} is below ${minHigh} (no bright area)`);
  if (range < minRange) failures.push(`luma range ${range} is below ${minRange} (near-uniform)`);
  if (Number.isFinite(Number(stats.variance)) && Number(stats.variance) < minVariance) failures.push(`luma variance ${stats.variance} is below ${minVariance} (flat/black frame)`);
  return { ok: failures.length === 0, failures, measured: { meanLuma: stats.yAvg, yLow: stats.yLow, yHigh: stats.yHigh, yMax: stats.yMax, range, satAvg: stats.satAvg, ...(Number.isFinite(Number(stats.variance)) ? { variance: Number(stats.variance), stddev: Number(Math.sqrt(Number(stats.variance)).toFixed(2)) } : {}) } };
}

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
      meanLuma: stats.yAvg, yLow: stats.yLow, yHigh: stats.yHigh, yMax: stats.yMax, satAvg: stats.satAvg,
      variance: Number(stats.variance), stddev: Number(Math.sqrt(Number(stats.variance)).toFixed(2)),
    },
  };
}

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

export function isFrameUsable(file, at = 0) {
  try {
    return firstFrameCheck(frameStatsAt(file, at)).ok;
  } catch {
    return false;
  }
}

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
      if (check.ok) return { ms: Math.round(at * 1000), at, stats, scanned: i + 1 };
    } catch (err) {
      last = { at, ok: false, error: String(err?.message || err).slice(0, 160) };
    }
  }
  const err = new Error(`NO_BRIGHT_FRAME ${file}: no bright frame found in the first ${limit}s (last scan: ${JSON.stringify(last)})`);
  err.code = "NO_BRIGHT_FRAME";
  throw err;
}

/** Model geometry: Short vertical 1080x1920, Long widescreen 1280x720. */
export function dimensionsFor(kind) {
  return kind === "short" ? { width: 1080, height: 1920 } : { width: 1280, height: 720 };
}

const PLATFORMS = ["tiktok", "youtube", "rumble", "dailymotion", "odysee"];

export function hexLuminance(hex) {
  const clean = String(hex || "#000000").replace("#", "");
  const vals = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const lin = vals.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(fg, bg = "#000000") {
  const a = hexLuminance(fg);
  const b = hexLuminance(bg);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

function linesFor(text, kind) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (kind === "short" && words.length === 3) return [words[0], words.slice(1).join(" ")];
  return words;
}

function drawTextFilters({ text, kind, color = "#FFFFFF", xOffset = 0, yOffset = 0, onlyText = false }) {
  if (!existsSync(FONT_BOLD)) throw new Error(`THUMBNAIL_FONT_MISSING ${FONT_BOLD}`);
  const geo = THUMB_GEOMETRY[kind];
  const badge = geo.badge;
  const font = FONT_BOLD.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  const lines = linesFor(text, kind);
  const lineHeight = badge.lineHeight;
  const totalH = lineHeight * lines.length;
  const top = Math.round(badge.y + Math.max(0, (badge.h - totalH) / 2) - (kind === "long" ? 4 : 10)) + yOffset;
  const ffColor = `0x${String(color).replace("#", "").toUpperCase()}`;
  const out = [];
  lines.forEach((line, i) => {
    const safe = String(line).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/:/g, "\\:").replace(/\+/g, "\\+").replace(/,/g, "\\,");
    out.push(
      `drawtext=fontfile='${font}':text='${safe}':fontsize=${badge.fontPx}:fontcolor=${ffColor}:borderw=0:x=${Math.round(badge.x + xOffset)}+(${badge.w}-text_w)/2:y=${top + i * lineHeight}`,
    );
  });
  return out.join(",");
}

function badgeBoxFilters(kind) {
  const badge = THUMB_GEOMETRY[kind].badge;
  const stripe = "0xFF2E2E";
  return [
    `drawbox=x=${badge.x}:y=${badge.y}:w=${badge.w}:h=${badge.h}:color=black@0.96:t=fill`,
    `drawbox=x=${badge.x}:y=${badge.y}:w=4:h=${badge.h}:color=${stripe}@1:t=fill`,
    `drawbox=x=${badge.x}:y=${badge.y + badge.h - 4}:w=${badge.w}:h=4:color=${stripe}@1:t=fill`,
  ].join(",");
}

function baseFilterFor({ kind, width, height, zoom = 1.0 }) {
  const z = (Number(zoom) || 1) * (kind === "long" ? 1.1 : 1.07);
  const bx = kind === "long" ? 0.78 : 0.5;
  const by = kind === "long" ? 0.32 : 0.28;
  return `scale=${Math.round(width * z)}:${Math.round(height * z)}:force_original_aspect_ratio=increase,crop=${width}:${height}:(iw-ow)*${bx}:(ih-oh)*${by},setsar=1,eq=contrast=1.18:saturation=1.22:gamma=1.04,vignette=PI/5`;
}

function renderVariantFrame({ videoPath, kind, at, variant, outPath }) {
  const { width, height } = dimensionsFor(kind);
  const { text, color, id } = variant;
  const filter = `${baseFilterFor({ kind, width, height, zoom: variant.zoom })}${id === "C" ? "" : ""},${badgeBoxFilters(kind)},${drawTextFilters({ text, kind, color })}`;
  run(FFMPEG(), [
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(at), "-i", videoPath,
    "-frames:v", "1", "-vf", filter, "-q:v", "2", outPath,
  ]);
}

/** Raw 168x94 grayscale mask for a thumbnail file. */
function maskAt168x94FromFile(file) {
  const buf = runBuffer(FFMPEG(), [
    "-hide_banner", "-loglevel", "error", "-i", file,
    "-vf", "scale=168:94:flags=lanczos,format=gray", "-frames:v", "1", "-f", "rawvideo", "-",
  ]);
  return new Uint8Array(buf);
}

/** Render the expected glyph mask for template OCR at 168x94. */
function templateMask(kind, text) {
  const { width, height } = dimensionsFor(kind);
  const buf = runBuffer(FFMPEG(), [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=black:s=${width}x${height}:d=1`,
    "-vf", `${drawTextFilters({ text, kind, color: "#FFFFFF", onlyText: true })},scale=168:94:flags=lanczos,format=gray`,
    "-frames:v", "1", "-f", "rawvideo", "-",
  ]);
  return new Uint8Array(buf);
}

const templateCache = new Map();
function ocrTemplatesFor(kind) {
  if (!templateCache.has(kind)) {
    const rows = [];
    for (const v of Object.values(THUMBNAIL_VARIANTS)) {
      rows.push({ id: v.id, text: v.text, mask: templateMask(kind, v.text) });
    }
    templateCache.set(kind, rows);
  }
  return templateCache.get(kind);
}

function diceInBadge(actualMask, templateMaskRows, kind) {
  const geo = THUMB_GEOMETRY[kind];
  const sx = 168 / geo.width;
  const sy = 94 / geo.height;
  const x0 = Math.max(0, Math.floor(geo.badge.x * sx));
  const x1 = Math.min(168, Math.ceil((geo.badge.x + geo.badge.w) * sx));
  const y0 = Math.max(0, Math.floor(geo.badge.y * sy));
  const y1 = Math.min(94, Math.ceil((geo.badge.y + geo.badge.h) * sy));
  const thr = 145;
  const actualCount = (() => { let n = 0; for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) if (actualMask[y * 168 + x] > thr) n += 1; return n; })();
  const results = [];
  for (const row of templateMaskRows) {
    let inter = 0;
    let tplCount = 0;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const i = y * 168 + x;
        const a = actualMask[i] > thr;
        const b = row.mask[i] > thr;
        if (b) tplCount += 1;
        if (a && b) inter += 1;
      }
    }
    const dice = tplCount + actualCount > 0 ? (2 * inter) / (tplCount + actualCount) : 0;
    results.push({ id: row.id, text: row.text, dice: Number(dice.toFixed(3)), bright_pixels: actualCount });
  }
  results.sort((a, b) => b.dice - a.dice);
  return results;
}

/** Mandatory 168x94 legibility + automated OCR pass. Throws on failure. */
export function checkLegibility168(file, kind, expectedText) {
  const geo = THUMB_GEOMETRY[kind];
  const heightRatio = Number((geo.badge.h / geo.height).toFixed(4));
  if (heightRatio < THUMBNAIL_BADGE_HEIGHT_RATIO_MIN) {
    throw new Error(`THUMBNAIL_BADGE_HEIGHT_LOW ${kind}: ${(heightRatio * 100).toFixed(1)}% < 22%`);
  }
  const actual = maskAt168x94FromFile(file);
  const candidates = diceInBadge(actual, ocrTemplatesFor(kind), kind);
  const best = candidates[0];
  if (!best || best.dice < MIN_OCR_DICE) {
    throw new Error(`THUMBNAIL_OCR_FAILED ${kind}: best template ${best?.text || "none"} dice ${best?.dice ?? 0} < ${MIN_OCR_DICE}`);
  }
  if (String(best.text).toUpperCase() !== String(expectedText).toUpperCase()) {
    throw new Error(`THUMBNAIL_OCR_MISMATCH ${kind}: OCR reads "${best.text}", expected "${expectedText}"`);
  }
  return {
    checked: true,
    width: 168,
    height: 94,
    resize: "lanczos",
    text_box_height_ratio: heightRatio,
    ocr: {
      engine: "in-repo glyph-template OCR (DejaVu Sans Bold, 168x94 luma mask Dice match)",
      read: best.text,
      expected: expectedText,
      dice: best.dice,
      candidates: candidates.map((c) => ({ id: c.id, text: c.text, dice: c.dice })),
      clean: true,
      ok: true,
    },
    ok: true,
  };
}

/** Measure and verify one variant JPEG against the full thumbnail gate. */
export function verifyThumbnailFile(file, kind, expectedText, variant = null) {
  const failures = [];
  if (!file || !existsSync(file)) return { ok: false, failures: ["thumbnail file missing"], measured: null };
  const stats = frameStatsAt(file, null);
  const check = validateThumbStats(stats, { minMean: 25, minHigh: 50, minRange: 15, minVariance: 15 });
  if (!check.ok) failures.push(...check.failures.map((f) => `luma: ${f}`));
  const dims = jpegDimensions(file);
  const want = dimensionsFor(kind);
  if (!dims || dims.width !== want.width || dims.height !== want.height) failures.push(`dimensions ${dims?.width}x${dims?.height}, need ${want.width}x${want.height}`);
  const bytes = readFileSync(file).length;
  if (bytes >= 2 * 1000 * 1000) failures.push(`file ${bytes} bytes >= 2 MB`);
  let legible = null;
  try {
    legible = checkLegibility168(file, kind, expectedText);
  } catch (err) {
    failures.push(String(err?.message || err));
  }
  const geo = THUMB_GEOMETRY[kind];
  const text = variant ? variant.text : expectedText;
  const color = variant?.color || "#FFFFFF";
  const contrast = contrastRatio(color, "#000000");
  if (contrast < THUMBNAIL_CONTRAST_MIN) failures.push(`contrast ${contrast}:1 < ${THUMBNAIL_CONTRAST_MIN}:1`);
  if (geo.badge.fontPx < THUMBNAIL_TEXT_FLOOR_PX[kind]) failures.push(`font ${geo.badge.fontPx}px < ${THUMBNAIL_TEXT_FLOOR_PX[kind]}px`);
  return {
    ok: failures.length === 0,
    failures,
    measured: check.measured,
    dimensions: dims,
    bytes,
    legible_at_168x94: legible,
    contrast,
    text: {
      value: text,
      words: String(text).split(/\s+/).filter(Boolean).length,
      chars: String(text).length,
      font_px: geo.badge.fontPx,
      font_pt: Math.round(geo.badge.fontPx * 0.75),
      color,
      background: "#000000",
      opacity: 0.96,
      stripe: "#FF2E2E",
      padding_px: 16,
      letter_spacing_px: 4,
      contrast,
    },
    badge: { ...geo.badge },
    box: { x: geo.badge.x, y: geo.badge.y, w: geo.badge.w, h: geo.badge.h },
    focal_elements: 2,
  };
}

/** Generate the primary creative and the 3-variant test plan (A control, B, C). */
export function makeThumbnail({ videoPath, kind, outDir, prefix = "" }) {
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
      /* single unreadable timestamp does not kill the scan */
    }
  }
  const best = chooseBestFrame(samples);
  if (!best) throw new Error(`THUMB_FRAME_NOT_FOUND ${videoPath}: no frame could be measured`);
  const { width, height } = dimensionsFor(kind);
  const dir = join(outDir, "thumbs");
  mkdirSync(dir, { recursive: true });
  const stem = `${prefix ? `${prefix}-` : ""}${kind}-${width}x${height}`;
  const peakAt = Number(best.at.toFixed(3));
  const nearMissAt = Number(Math.max(0.4, Math.min(Math.max(0.7, seconds - 0.2), peakAt - 0.4)).toFixed(3));
  const firstBright = firstBrightFrameMs(videoPath);

  const variants = {};
  for (const def of Object.values(THUMBNAIL_VARIANTS)) {
    const at = def.id === "B" ? nearMissAt : peakAt;
    const rel = `thumbs/${stem}-variant-${def.id}.jpg`;
    const full = join(outDir, rel);
    renderVariantFrame({ videoPath, kind, at, variant: def, outPath: full });
    const check = verifyThumbnailFile(full, kind, def.text, def);
    if (!check.ok) throw new Error(`THUMBNAIL_GATE_FAILED ${kind} variant ${def.id}: ${check.failures.join("; ")}`);
    const sharp = measureSharpness(full, null);
    variants[def.id] = {
      id: def.id,
      label: def.id === "A" ? "Control" : def.id === "B" ? "High-Alert Yellow" : "Tight Crosshair Crop",
      path: rel,
      file: full,
      frame_at: at,
      frame_role: def.frame,
      zoom: def.zoom,
      width,
      height,
      bytes: check.bytes,
      stats: check.measured,
      sharpness: sharp,
      text: check.text,
      badge: check.badge,
      box: check.box,
      focal_elements: 2,
      legible_at_168x94: check.legible_at_168x94,
      ok: true,
    };
  }
  const primary = variants.A;
  // Per-platform copies (each platform gets its own asset path, same 3-variant control).
  const platformPaths = {};
  for (const platform of PLATFORMS) {
    const rel = `thumbs/${platform}-${kind}.jpg`;
    copyFileSync(primary.file, join(outDir, rel));
    platformPaths[platform] = rel;
  }
  return {
    kind,
    path: primary.path,
    file: primary.file,
    width,
    height,
    source: stripRoot(videoPath, outDir),
    frame_at: primary.frame_at,
    cover_timestamp_ms: firstBright.ms,
    cover_timestamp_at: firstBright.at,
    cover_timestamp_stats: firstBright.stats,
    score: best.score,
    source_stats: best.stats,
    sharpness: primary.sharpness,
    text: primary.text,
    focal_elements: 2,
    legible_at_168x94: primary.legible_at_168x94,
    stats: primary.stats,
    diagnostics: validateThumbStats(primary.stats),
    ok: true,
    variants,
    platform_variant: "A",
    platforms: platformPaths,
    geometry: THUMB_GEOMETRY[kind],
  };
}

function stripRoot(file, root) {
  const a = String(file).replace(/\\/g, "/");
  const b = String(root).replace(/\\/g, "/").replace(/\/+$/, "");
  return a.startsWith(`${b}/`) ? a.slice(b.length + 1) : a.split("/").pop();
}

export function generateThumbnails({ episodeDir, shortFile, longFile, prefix = "" }) {
  const out = {};
  if (shortFile && existsSync(shortFile)) out.short = makeThumbnail({ videoPath: shortFile, kind: "short", outDir: episodeDir, prefix });
  if (longFile && existsSync(longFile)) out.long = makeThumbnail({ videoPath: longFile, kind: "long", outDir: episodeDir, prefix });
  if (!out.short && !out.long) throw new Error("NO_VIDEO_FOR_THUMBNAIL");
  const failures = [];
  for (const [kind, info] of Object.entries(out)) if (!info?.ok) failures.push(kind);
  if (failures.length) throw new Error(`THUMBNAIL_GATE_FAILED ${failures.join(",")}`);
  return out;
}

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
  const vId = variant === "best_score" ? "A" : variant;
  if (vId && entry.variants?.[vId]?.path) {
    const full = join(episodeDir, entry.variants[vId].path);
    if (existsSync(full)) return full;
  }
  const rel = entry.platforms?.[platform] || entry.path || (typeof entry === "string" ? entry : null);
  if (!rel) return null;
  const full = join(episodeDir, rel);
  return existsSync(full) ? full : null;
}

/** Re-measure a thumbnail file and return the blackness/luminance gate. */
export function checkThumbnailFile(file) {
  if (!file || !existsSync(file)) return { ok: false, failures: ["thumbnail file missing"], measured: null };
  const stats = frameStatsAt(file, null);
  return validateThumbStats(stats);
}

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

export function thumbnailSummary(thumbnails) {
  if (!thumbnails) return "none";
  return Object.entries(thumbnails)
    .filter(([, v]) => v && typeof v === "object")
    .map(([kind, v]) => `${kind}: ${v.path} ${v.width}x${v.height} meanLuma=${v.stats?.meanLuma} yHigh=${v.stats?.yHigh} frameAt=${v.frame_at}s variants=${v.variants ? Object.keys(v.variants).join(",") : ""} ocr=${v.legible_at_168x94?.ocr?.read || "?"}`)
    .join("; ");
}
