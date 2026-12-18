/**
 * Virality briefing deterministic checklist gate (fail-closed).
 *
 * Implements the 10 gates G1..G10 from
 * plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md section 3.2.
 *
 * Stage A (pre-render): G1..G5
 * Stage B (pre-publish): G1..G10 (G1 included so stale evidence cannot publish)
 *
 * The briefing's literal schema bodies (3.1/4.1/4.3) were stripped from the
 * captured plan. The checks use the derived fields that the briefing text
 * names and record that gap in open questions; no gate invents metrics.
 *
 *   node scripts/gates/verify-pipeline.mjs --stage pre-render --episode <dir> \
 *        --briefing stream/trends/virality-briefing.json [--pool stream/pools/x.json]
 *   node scripts/gates/verify-pipeline.mjs --stage pre-publish --episode <dir> \
 *        --briefing stream/trends/virality-briefing.json
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { parseCliArgs } from "../../os/core/cli-args.mjs";
import { hammingDistanceHex } from "../analyze-clips.mjs";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateBriefing } from "../briefing/collect-briefing.mjs";
import { broadcasterEntropy, evaluateAcceptance, freshnessProblems, STALE_AFTER_HOURS } from "../briefing/heat.mjs";
import { checkEpisodePlaybook, loadViralityPlaybooks, validatePlatformCopy } from "../../loop/virality-playbook.mjs";
import { loadSourceWeights } from "../briefing/heat.mjs";
import { avdStretch618Eligibility, AVD_STRETCH_618_ARM, CANONICAL_LONG_DURATION_S, LONG_DURATION_TOLERANCE_S } from "../../loop/virality-weights.mjs";
import { verifyDailymotionUnpauseProof } from "./verify-dailymotion-unpause.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT_DEFAULT = resolve(HERE, "../..");
const FFMPEG = process.env.FFMPEG_BIN || process.env.FFMPEG || (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");
const FFPROBE = process.env.FFPROBE_BIN || process.env.FFPROBE || (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");
const BANNED_CAPTION_WORDS = ["fuck", "fucking", "shit", "bitch", "asshole", "nigger", "cunt"];

// AI Studio 2026-12-17 answers: Q4/Q6/Q8/Q10/Q13/Q14 exact constants.
export const Q10_PLATFORM_FLOORS = Object.freeze({
  youtube_shorts: 52.0,
  youtube_long: 52.0,
  tiktok: 52.0,
  rumble: 35.0,
  odysee: 32.0,
  dailymotion: 35.0,
});
export const Q8_WATERMARK_METADATA_RE = /(\btiktok\b|\bcapcut\b|\binstagram\b|\breels\b|\byoutu\.?be\b|\bfunnymate\b|\binshot\b|\bkinemaster\b|\bwatermark\b|\brepost\b|@[a-z0-9_.]{3,})/i;
export const Q13_MIN_KEYFRAME_HAMMING = 8;
export const Q13_TIEBREAK_MIN_MEAN_HAMMING = 10;
export const Q14_MAX_CLIPS_PER_BROADCASTER = 11;
export const Q14_MIN_DISTINCT_BROADCASTERS = 12;
export const Q14_SHORT_DISTINCT_BROADCASTERS_MIN = 6;
export const Q14_SHORT_MAX_CLIPS_PER_BROADCASTER = 4;
export const Q14_ELASTIC_MAX_PER_BROADCASTER = 15;
export const Q14_ELASTIC_ENTROPY_MIN = 0.78;
export const Q14_MIN_CROP_AREA_RATIO = 0.65;
export const Q8_STATIC_WATERMARK_TEMPORAL_MAX = 2.5;
export const Q8_STATIC_WATERMARK_SOBEL_MIN = 18.0;
export const Q6_G9_BOUNDS = Object.freeze({
  short: Object.freeze({ xMin: 70, xMax: 890, yMin: 1080, yMax: 1320 }),
  long: Object.freeze({ xMin: 160, xMax: 1760, yMin: 840, yMax: 975 }),
});
export const Q6_TELEMETRY_BADGE_PX = Object.freeze({
  short: Object.freeze({ xMin: 90, xMax: 880, yMin: 250, yMax: 330 }),
  long: Object.freeze({ xMin: 96, xMax: 640, yMin: 56, yMax: 120 }),
});
export const Q5_LONG_RELEASE_ASSET_MAX_BYTES = 1610612736; // 1536 MiB
export const Q5_SHORT_RELEASE_ASSET_MAX_BYTES = 64 * 1024 * 1024; // 64 MiB
export const Q9_STRETCH_LONG_ACCEPTED_RANGE_S = [616.0, 620.0];

const readJson = (file, fallback = null) => {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};
const num = (v) => Number(v);
const round = (v, d = 3) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(d)) : null);
const isFile = (p) => Boolean(p) && existsSync(p) && statSync(p).isFile();

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: opts.timeout ?? 120000, maxBuffer: 32 * 1024 * 1024 });
  return { status: r.status ?? 1, stdout: String(r.stdout || ""), stderr: String(r.stderr || ""), error: r.error || null };
}

function parseFps(stream) {
  const raw = stream?.avg_frame_rate || stream?.r_frame_rate || "0/1";
  const [a, b] = String(raw).split("/").map(Number);
  if (Number.isFinite(a) && Number.isFinite(b) && b > 0) return a / b;
  return Number(raw) || 0;
}

export function probeMedia(file) {
  const r = run(FFPROBE, ["-v", "error", "-show_format", "-show_streams", "-of", "json", file], { timeout: 30000 });
  if (r.status !== 0) throw new Error(`ffprobe failed for ${file}: ${r.stderr.slice(0, 200)}`);
  const info = JSON.parse(r.stdout);
  const v = (info.streams || []).find((s) => s.codec_type === "video") || {};
  const a = (info.streams || []).find((s) => s.codec_type === "audio") || {};
  const duration = Number(info.format?.duration || v.duration || 0);
  const bitrate = Number(info.format?.bit_rate || 0) / 1e6;
  const freeze = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-vf", "freezedetect=n=0.003:d=1.5", "-an", "-f", "null", "-"], { timeout: 120000 });
  const freezeHits = (freeze.stderr.match(/freeze_start\s*:/g) || []).length;
  return {
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    fps: parseFps(v),
    duration,
    bitrateMbps: bitrate,
    hasAudio: Boolean(a.codec_type),
    freezeHits,
  };
}

export function probeHookCuts(file) {
  const r = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-t", "3.2", "-vf", "select='gt(scene,0.28)',showinfo", "-an", "-f", "null", "-"], { timeout: 60000 });
  const times = [];
  for (const line of r.stderr.split(/\r?\n/)) {
    if (!/showinfo/i.test(line)) continue;
    const m = /pts_time:\s*([0-9.]+)/.exec(line);
    if (!m) continue;
    const t = Number(m[1]);
    if (Number.isFinite(t) && t <= 3.0 && !times.some((x) => Math.abs(x - t) < 0.02)) times.push(t);
  }
  return { transitions: times, count_including_entry: 1 + times.length };
}

export function probeCrop(file, seconds = 1) {
  const r = run(FFMPEG, ["-hide_banner", "-nostats", "-ss", String(seconds), "-i", file, "-t", "3", "-vf", "cropdetect=limit=24:round=2:skip=0", "-an", "-f", "null", "-"], { timeout: 60000 });
  const matches = [...r.stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!matches.length) return null;
  const [, w, h, x, y] = matches[matches.length - 1].map(Number);
  return { w, h, x, y };
}

/** Q8 cropdetect black-border check at 2.0s, 0.5*duration, duration-5.0s. */
export function probeCropSamples(file, duration, cropProbe = null) {
  const dur = Number(duration) || 0;
  const points = [2.0, Math.max(0, dur * 0.5), Math.max(0, dur - 5.0)];
  const runs = [];
  for (const t of points) {
    let crop = null;
    try {
      crop = cropProbe ? cropProbe(file, t) : probeCrop(file, t);
    } catch {
      crop = null;
    }
    if (Array.isArray(crop)) crop = crop[crop.length - 1] || null;
    runs.push({ t: Number(t.toFixed(2)), crop });
  }
  return runs;
}

/** Q8 pre-render metadata watermark regex check on the five named fields. */
export function watermarkMetadataViolations(clips = []) {
  const failures = [];
  for (const [idx, clip] of (clips || []).entries()) {
    if (!clip || typeof clip !== "object") continue;
    const fields = {
      title: clip.title,
      url: clip.url ?? clip.page,
      broadcaster_name: clip.broadcaster_name ?? clip.broadcasterName ?? clip.creator,
      description: clip.description,
      tags: Array.isArray(clip.tags) ? clip.tags.join(" ") : clip.tags,
    };
    for (const [field, value] of Object.entries(fields)) {
      if (value === undefined || value === null) continue;
      const m = Q8_WATERMARK_METADATA_RE.exec(String(value));
      if (m) failures.push(`clip[${idx}] ${clip.key || clip.clip_id || clip.clip_key || "?"}: metadata ${field} matches banned watermark/repost pattern ${JSON.stringify(m[0])}`);
    }
  }
  return failures;
}

/** Q6/Q8 ASS safe-zone AST check over PlayRes, styles and Dialogue overrides. */
export function assSafeZoneViolations(assText, kind) {
  const bounds = Q6_G9_BOUNDS[kind];
  const failures = [];
  if (!bounds) return ["unknown ASS kind"];
  const text = String(assText || "");
  const px = Number((/PlayResX:\s*(\d+)/i.exec(text) || [])[1]);
  const py = Number((/PlayResY:\s*(\d+)/i.exec(text) || [])[1]);
  if (!Number.isFinite(px) || !Number.isFinite(py) || !px || !py) {
    failures.push(`${kind}: ASS missing PlayResX/PlayResY`);
    return failures;
  }
  const styles = new Map();
  const styleLines = text.split(/\r?\n/).filter((line) => /^Style:/i.test(line.trim()));
  for (const line of styleLines) {
    const parts = line.slice(line.indexOf(":") + 1).split(",").map((s) => s.trim());
    if (parts.length < 22) continue;
    // V4+ Styles Format: Name,Fontname,Fontsize,...,Alignment(18),MarginL(19),MarginR(20),MarginV(21),Encoding(22)
    const name = parts[0];
    const fontSize = Number(parts[2]) || 0;
    const alignment = Number(parts[18]) || 2;
    const marginL = Number(parts[19]) || 0;
    const marginR = Number(parts[20]) || 0;
    const marginV = Number(parts[21]) || 0;
    styles.set(name, { fontName: parts[1], fontSize, marginL, marginR, marginV, alignment });
  }
  const dialogueLines = text.split(/\r?\n/).filter((line) => /^Dialogue:/i.test(line.trim()));
  if (!dialogueLines.length) failures.push(`${kind}: ASS has no Dialogue lines`);
  for (const [idx, line] of dialogueLines.entries()) {
    const parts = line.slice(line.indexOf(":") + 1).split(",");
    if (parts.length < 10) continue;
    const styleName = (parts[3] || "Default").trim();
    const st = styles.get(styleName) || { fontSize: 60, marginL: bounds.xMin, marginR: px - bounds.xMax, marginV: 0, alignment: 2 };
    const rawText = parts.slice(9).join(",");
    const override = /\{([^}]*)\}/.exec(rawText)?.[1] || "";
    const body = rawText.replace(/\{[^}]*\}/g, "").trim();
    const pos = /\\pos\(\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*\)/.exec(override);
    const an = /\\an(\d)/.exec(override)?.[1];
    const estWidth = Math.max(1, body.length) * Math.max(st.fontSize, 1) * 0.55;
    const lineH = Math.max(st.fontSize, 1) * 1.2;
    let x0, x1, y0, y1;
    if (pos) {
      const cx = Number(pos[1]);
      const cy = Number(pos[2]);
      const align = Number(an || st.alignment || 5);
      const halfW = Math.min(estWidth / 2, (px - st.marginL - st.marginR) / 2 || estWidth / 2);
      const halfH = lineH / 2;
      if (align === 1 || align === 4 || align === 7) { x0 = cx; x1 = cx + estWidth; } else if (align === 3 || align === 6 || align === 9) { x0 = cx - estWidth; x1 = cx; } else { x0 = cx - halfW; x1 = cx + halfW; }
      if (align === 1 || align === 2 || align === 3) { y0 = cy - lineH; y1 = cy; } else if (align === 4 || align === 5 || align === 6) { y0 = cy - halfH; y1 = cy + halfH; } else { y0 = cy; y1 = cy + lineH; }
    } else {
      x0 = st.marginL;
      x1 = px - st.marginR;
      const base = py - st.marginV;
      y1 = base;
      y0 = base - lineH * 2;
    }
    if (x0 < bounds.xMin - 0.01 || x1 > bounds.xMax + 0.01 || y0 < bounds.yMin - 0.01 || y1 > bounds.yMax + 0.01) {
      failures.push(`${kind}: ASS dialogue[${idx}] box x=${x0.toFixed(1)}..${x1.toFixed(1)} y=${y0.toFixed(1)}..${y1.toFixed(1)} outside Q6 bounds x=${bounds.xMin}..${bounds.xMax} y=${bounds.yMin}..${bounds.yMax}`);
    }
  }
  return failures;
}

function inscribedArea(width, height, aspectNum, aspectDen) {
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const ar = aspectNum / aspectDen;
  let w;
  let h;
  if (W / H > ar) { h = H; w = Math.max(1, Math.round(h * ar)); }
  else { w = W; h = Math.max(1, Math.round(w / ar)); }
  return { w, h, area: w * h };
}

function rectOf(value) {
  if (!value || typeof value !== "object") return null;
  const w = Number(value.w ?? value.width);
  const h = Number(value.h ?? value.height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { x: Number(value.x ?? 0) || 0, y: Number(value.y ?? 0) || 0, w, h };
}

/**
 * Q14 safe crop geometry. Ratios are relative to the maximum inscribed
 * target-aspect rectangle (16:9 or 9:16), not the raw frame area.
 * Missing rects get a deterministic centered fallback from clip dimensions.
 */
export function deriveCropGeometry(clip = {}) {
  const W = Number(clip.width ?? clip.video_width ?? 1920) || 1920;
  const H = Number(clip.height ?? clip.video_height ?? 1080) || 1080;
  const bar = clip.letterbox_bar_px && typeof clip.letterbox_bar_px === "object" ? clip.letterbox_bar_px : {};
  const top = Number(bar.top ?? bar.y ?? bar.y_top ?? 0) || 0;
  const bottom = Number(bar.bottom ?? bar.y_bottom ?? 0) || 0;
  const left = Number(bar.left ?? bar.x_left ?? 0) || 0;
  const right = Number(bar.right ?? bar.x_right ?? 0) || 0;
  const usableW = Math.max(1, W - left - right);
  const usableH = Math.max(1, H - top - bottom);
  const fallbackRect = (num, den) => {
    const ar = num / den;
    let w; let h;
    if (usableW / usableH > ar) { h = usableH; w = Math.max(1, Math.round(h * ar)); }
    else { w = usableW; h = Math.max(1, Math.round(w / ar)); }
    return { x: Math.round(left + (usableW - w) / 2), y: Math.round(top + (usableH - h) / 2), w, h };
  };
  const c169 = rectOf(clip.safe_crop_rect_16_9) || rectOf(clip.safe_crop_rect && !clip.safe_crop_rect_9_16 ? clip.safe_crop_rect : null) || fallbackRect(16, 9);
  const c916 = rectOf(clip.safe_crop_rect_9_16) || fallbackRect(9, 16);
  const max169 = inscribedArea(W, H, 16, 9);
  const max916 = inscribedArea(W, H, 9, 16);
  const clampRatio = (v) => Math.max(0, Math.min(1, v));
  const computed169 = clampRatio((c169.w * c169.h) / max169.area);
  const computed916 = clampRatio((c916.w * c916.h) / max916.area);
  const stored169 = Number(clip.crop_area_ratio_16_9);
  const stored916 = Number(clip.crop_area_ratio_9_16);
  const ratio169 = rectOf(clip.safe_crop_rect_16_9) || rectOf(clip.safe_crop_rect) ? computed169 : (Number.isFinite(stored169) ? stored169 : computed169);
  const ratio916 = rectOf(clip.safe_crop_rect_9_16) ? computed916 : (Number.isFinite(stored916) ? stored916 : computed916);
  return {
    rect_16_9: c169, rect_9_16: c916,
    crop_area_ratio_16_9: Number(ratio169.toFixed(4)),
    crop_area_ratio_9_16: Number(ratio916.toFixed(4)),
    max_inscribed_16_9_px: `${max169.w}x${max169.h}`,
    max_inscribed_9_16_px: `${max916.w}x${max916.h}`,
  };
}

/** Normalize and validate a 64-bit dHash hex string. */
export function normDHash(value) {
  const s = String(value ?? "").toLowerCase().trim();
  return /^[0-9a-f]{16}$/.test(s) ? s : null;
}

/** Mean Hamming across entry/mid/exit 4-point dHash telemetry (Q13 tiebreaker). */
export function meanPointHamming(a, b) {
  const phases = ["entry", "mid", "exit"];
  const distances = [];
  for (const phase of phases) {
    const ha = normDHash(a?.[phase]);
    const hb = normDHash(b?.[phase]);
    if (!ha || !hb) return { ok: false, mean: null, missing: phases.filter((_, i) => !normDHash(a?.[phases[i]]) || !normDHash(b?.[phases[i]])) };
    distances.push(hammingHex(ha, hb));
  }
  return { ok: true, mean: distances.reduce((s, n) => s + n, 0) / distances.length, distances };
}

/** Q8 static-corner watermark probe over the four 18%w x 10%h corners. */
export function probeStaticWatermark(file, duration, kind, { badge = Q6_TELEMETRY_BADGE_PX[kind] || null, ffmpeg = FFMPEG } = {}) {
  const dims = kind === "short" ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 };
  const cw = Math.round(dims.w * 0.18);
  const ch = Math.round(dims.h * 0.10);
  const corners = [
    { id: "TL", x: 0, y: 0 }, { id: "TR", x: dims.w - cw, y: 0 },
    { id: "BL", x: 0, y: dims.h - ch }, { id: "BR", x: dims.w - cw, y: dims.h - ch },
  ].filter((c) => {
    if (!badge) return true;
    const overlapX = c.x < badge.xMax && badge.xMin < c.x + cw;
    const overlapY = c.y < badge.yMax && badge.yMin < c.y + ch;
    return !(overlapX && overlapY);
  });
  const dur = Number(duration) || 0;
  const stamps = [0.10, 0.30, 0.50, 0.70, 0.90].map((r) => Number((dur * r).toFixed(2)));
  const rows = [];
  let triggered = false;
  const parseYavg = (text) => {
    const vals = [...String(text).matchAll(/lavfi\.signalstats\.YAVG=([0-9.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  for (const corner of corners) {
    for (const t of stamps) {
      const crop = `crop=${cw}:${ch}:${corner.x}:${corner.y}`;
      const temp = run(ffmpeg, ["-hide_banner", "-nostats", "-ss", String(t), "-i", file, "-frames:v", "5", "-vf", `${crop},tblend=all_mode=difference128,signalstats,metadata=print`, "-an", "-f", "null", "-"], { timeout: 30000 });
      const edge = run(ffmpeg, ["-hide_banner", "-nostats", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", `${crop},sobel,signalstats,metadata=print`, "-an", "-f", "null", "-"], { timeout: 30000 });
      const temporal = parseYavg(temp.stderr);
      const sobel = parseYavg(edge.stderr);
      const hit = temporal !== null && sobel !== null && temporal < Q8_STATIC_WATERMARK_TEMPORAL_MAX && sobel > Q8_STATIC_WATERMARK_SOBEL_MIN;
      if (hit) triggered = true;
      rows.push({ corner: corner.id, t, temporal_diff_yavg: temporal, sobel_edge_yavg: sobel, triggered: hit });
    }
  }
  return { triggered, corners_checked: corners.map((c) => c.id), timestamps: stamps, rows };
}

export async function measureGateAudio(file, report) {
  const loud = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { timeout: 180000 });
  let integratedLufs = null;
  let truePeakDbfs = null;
  const block = /"input_i"\s*:\s*"(-?[0-9.]+)"/.exec(loud.stderr);
  if (block) integratedLufs = Number(block[1]);
  const tp = /"input_tp"\s*:\s*"(-?[0-9.]+)"/.exec(loud.stderr);
  if (tp) truePeakDbfs = Number(tp[1]);
  // loudnorm input_tp can differ from true peak; ebur128 reports the true peak directly.
  const ebu = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"], { timeout: 180000 });
  const ebuBlock = ebu.stderr.slice(ebu.stderr.lastIndexOf("Summary:"));
  const iMatch = /I:\s*(-?[0-9.]+)\s*LUFS/.exec(ebuBlock);
  const tpMatch = /Peak:\s*(-?[0-9.]+)\s*dBFS/.exec(ebuBlock);
  if (iMatch) integratedLufs = Number(iMatch[1]);
  if (tpMatch) truePeakDbfs = Number(tpMatch[1]);
  const silent = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=n=-45dB:d=0.8", "-f", "null", "-"], { timeout: 180000 });
  const silences = (silent.stderr.match(/silence_start\s*:/g) || []).length;
  const rmsRaw = Number(report?.audio?.score_short?.rms ?? report?.audio?.score_long?.rms);
  const synthRmsDbfs = Number.isFinite(rmsRaw) && rmsRaw > 0 ? (rmsRaw <= 1.5 ? 20 * Math.log10(rmsRaw) : rmsRaw) : null;
  return { integratedLufs, truePeakDbfs, silences, synthRmsDbfs };
}

/** 64-bit dHash of one frame: 9x8 grayscale, horizontal neighbor comparison. */
export function computeDHash(file, seconds) {
  const args = ["-v", "error"];
  if (Number.isFinite(Number(seconds))) args.push("-ss", String(Math.max(0, Number(seconds))));
  args.push("-i", file, "-frames:v", "1", "-vf", "scale=9:8,format=gray", "-f", "rawvideo", "-");
  const r = spawnSync(FFMPEG, args, { timeout: 20000, maxBuffer: 1024 });
  if (r.status !== 0 || !r.stdout || r.stdout.length < 72) return null;
  const px = r.stdout;
  let bits = 0n;
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const a = px[row * 9 + col];
      const b = px[row * 9 + col + 1];
      bits = (bits << 1n) | (a > b ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

function hammingHex(a, b) {
  if (!a || !b) return null;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x) {
    x &= x - 1n;
    count += 1;
  }
  return count;
}

function episodeFiles(episodeDir, slug) {
  const rec = readJson(join(episodeDir, "record.json"), null);
  const direct = (p) => (p && isFile(p) ? p : null);
  const short = direct(rec?.files?.short) || direct(join(episodeDir, `${slug}-short.mp4`)) || direct(join(episodeDir, "short.mp4"));
  const long = direct(rec?.files?.long) || direct(join(episodeDir, `${slug}-long.mp4`)) || direct(join(episodeDir, "long.mp4"));
  return { short, long };
}

function segmentsOf(cut) {
  if (!cut || !Array.isArray(cut.segments)) return [];
  return cut.segments.flatMap((seg) => {
    const key = seg.clip || seg.clipsUsed?.[0] || seg.left?.clipKey || seg.render?.clipKey || null;
    return [{ ...seg, _key: key }];
  });
}

function gate(id, name, failures, details = {}) {
  return { id, name, ok: failures.length === 0, failures, details };
}

function checkG1({ briefing, now, root }) {
  const failures = [];
  const details = {};
  if (!briefing) return gate("G1", "Evidence & Freshness Audit", ["briefing file missing/unreadable"], details);
  const schema = validateBriefing(briefing, { now, requireFresh: true });
  if (!schema.ok) for (const e of schema.errors) failures.push(`${e.code}: ${e.detail}`);
  const weights = loadSourceWeights(root);
  details.source_weights = weights;

  // Q1/Q10 hybrid_platform_gated_master briefing shape.
  if (briefing.platform_briefings && typeof briefing.platform_briefings === "object") {
    const meta = briefing.run_meta || {};
    const checkedMs = Date.parse(meta.checked_at_utc || briefing.checked_at_utc || "");
    if (!Number.isFinite(checkedMs)) failures.push("run_meta.checked_at_utc missing/invalid");
    else {
      const ageHours = (now - checkedMs) / 3_600_000;
      if (ageHours > STALE_AFTER_HOURS) failures.push(`briefing stale: ${round(ageHours, 2)}h > ${STALE_AFTER_HOURS}h`);
    }
    let maxAge = 0;
    let maxAgeSource = null;
    const visitEvidence = (list, label) => {
      for (const e of list || []) {
        const at = Date.parse(e?.checked_at_utc || "");
        if (!Number.isFinite(at)) { failures.push(`${label}: evidence missing checked_at_utc`); continue; }
        const age = (now - at) / 3_600_000;
        if (age > maxAge) { maxAge = age; maxAgeSource = label; }
        if (age > STALE_AFTER_HOURS) failures.push(`${label}: evidence stale ${round(age, 2)}h > ${STALE_AFTER_HOURS}h`);
        if (age < 0) failures.push(`${label}: evidence checked_at_utc is in the future`);
      }
    };
    const globalEvidence = Array.isArray(briefing.global_evidence_sources) ? briefing.global_evidence_sources : [];
    if (globalEvidence.length < 4) failures.push(`global_evidence_sources ${globalEvidence.length} < 4 free sources/day`);
    const freshGlobal = new Set(globalEvidence.filter((e) => e && e.http_status >= 200 && e.http_status < 400 && !freshnessProblems([e], now).length).map((e) => e.source_name));
    if (freshGlobal.size < 4) failures.push(`only ${freshGlobal.size} fresh free global source(s); need >=4`);
    visitEvidence(globalEvidence, "global_evidence_sources");
    const enabled = [];
    const skipped = [];
    for (const platform of Object.keys(Q10_PLATFORM_FLOORS)) {
      const pb = briefing.platform_briefings?.[platform];
      if (!pb) { failures.push(`platform_briefings.${platform} missing`); continue; }
      visitEvidence(pb.evidence || [], `platform_briefings.${platform}.evidence`);
      const floor = Q10_PLATFORM_FLOORS[platform];
      const heat = Number(pb.heat_score);
      const dispatch = Number.isFinite(heat) && heat >= floor && pb.upload_enabled === true;
      if (dispatch) {
        enabled.push(platform);
        if (!pb.selected_subject) failures.push(`platform_briefings.${platform}: enabled platform has no selected_subject`);
        else if (pb.selected_subject.platform_trend_supported !== true) failures.push(`platform_briefings.${platform}: selected_subject.platform_trend_supported is not true`);
        if (!(pb.candidates || []).some((c) => c && c.accepted === true)) failures.push(`platform_briefings.${platform}: no accepted candidate`);
      } else {
        skipped.push(platform);
      }
      details[platform] = { heat_score: heat, floor, upload_enabled: pb.upload_enabled, dispatch };
    }
    if (enabled.length < 1) failures.push("SKIP_NO_PLATFORM_TREND: no platform passes its Q10 floor with upload_enabled=true (minimum 1 platform)");
    details.platforms_dispatch_enabled = enabled;
    details.platforms_skipped = skipped;
    details.max_signal_age_hours = round(maxAge, 3);
    details.max_signal_age_source = maxAgeSource;
    const decision = briefing.master_broadcast_decision || {};
    if (decision.pass_evidence_gate !== true) failures.push("master_broadcast_decision.pass_evidence_gate is not true");
    const plan = briefing.clip_allocation_plan || {};
    if (Number(plan.pool_size) < 76) failures.push(`clip_allocation_plan.pool_size ${plan.pool_size} < 76`);
    if (Number(plan.distinct_broadcasters) < Q14_MIN_DISTINCT_BROADCASTERS) failures.push(`clip_allocation_plan.distinct_broadcasters ${plan.distinct_broadcasters} < ${Q14_MIN_DISTINCT_BROADCASTERS}`);
    if (plan.disjoint_verified !== true) failures.push("clip_allocation_plan.disjoint_verified is not true");
    if (plan.cc_by_sa_verified !== true) failures.push("clip_allocation_plan.cc_by_sa_verified is not true");
    return gate("G1", "Evidence & Freshness Audit", failures, details);
  }

  // Legacy briefing shape fallback (pre-Q1 fixtures).
  const candidates = Array.isArray(briefing.candidates) ? briefing.candidates : [];
  const eligible = candidates.filter((c) => {
    const acc = evaluateAcceptance({
      heat_score: c.heat_score,
      P_sat: c.components?.P_sat ?? c.components?.p_saturation ?? 0,
      non_twitch_sources: c.evidence || [],
      now,
    });
    return acc.accepted;
  });
  if (!candidates.length) failures.push("no candidate topics in briefing");
  else if (!eligible.length && !candidates.some((c) => c.accepted === true)) failures.push("no candidate topic meets heat >=62 or fallback >=52 with P_sat<=7 and 2 fresh non-Twitch sources >=25");
  let maxAge = 0;
  for (const c of candidates) {
    for (const e of c.evidence || []) {
      const at = Date.parse(e.checked_at_utc || "");
      if (Number.isFinite(at)) maxAge = Math.max(maxAge, (now - at) / 3_600_000);
    }
  }
  details.max_signal_age_hours = round(maxAge, 3);
  if (maxAge > STALE_AFTER_HOURS) failures.push(`oldest evidence ${round(maxAge, 2)}h > ${STALE_AFTER_HOURS}h`);
  for (const platform of Object.keys(Q10_PLATFORM_FLOORS)) {
    const p = briefing.platforms?.[platform];
    if (!p) continue;
    if (!p.selected) failures.push(`platforms.${platform} has no selected topic from its own evidence`);
    const fresh = (p.candidates || []).filter((c) => !(c.evidence || []).some((e) => freshnessProblems([e], now).length));
    if (p.selected && !fresh.length && (p.candidates || []).length) failures.push(`platforms.${platform} selected topic has no fresh evidence`);
  }
  if (briefing.ok === false) failures.push(`briefing self-check failed: ${briefing.reason || "not ok"}`);
  return gate("G1", "Evidence & Freshness Audit", failures, details);
}

function checkG2({ episodeDir, pool, options }) {
  const failures = [];
  const details = {};
  const cs = readJson(join(episodeDir, "cut-short.json"), null);
  const cl = readJson(join(episodeDir, "cut-long.json"), null);
  if (!cs || !cl) {
    failures.push("cut-short.json or cut-long.json missing");
    return gate("G2", "Strict Disjoint & Zero-Repeat Check", failures, details);
  }
  const ss = segmentsOf(cs);
  const sl = segmentsOf(cl);
  const shortKeys = ss.map((s) => s._key).filter(Boolean);
  const longKeys = sl.map((s) => s._key).filter(Boolean);
  const shared = shortKeys.filter((k) => new Set(longKeys).has(k));
  if (shared.length) failures.push(`shared clip ids short/long: ${[...new Set(shared)].join(", ")}`);
  for (const [name, segs, keys] of [["short", ss, shortKeys], ["long", sl, longKeys]]) {
    if (keys.length !== segs.length) failures.push(`${name}: ${segs.length - keys.length} segments without clip id`);
    if (new Set(keys).size !== keys.length) failures.push(`${name}: repeated clip id inside ${name}`);
    if (segs.length === 0) failures.push(`${name}: no segments`);
  }
  if (shortKeys.length !== 22) failures.push(`short cuts ${shortKeys.length} != 22 (Q1/Q14 22 Short clips)`);
  if (longKeys.length !== 54) failures.push(`long cuts ${longKeys.length} != 54 (Q1/Q14 54 Long clips)`);
  details.short_segments = ss.length;
  details.long_segments = sl.length;
  details.distinct_short = new Set(shortKeys).size;
  details.distinct_long = new Set(longKeys).size;
  // VOD interval overlap: same source clip + overlapping source timestamps.
  const intervals = [...ss, ...sl].map((s) => ({
    kind: s._key && shortKeys.includes(s._key) ? "short" : "long",
    key: s._key,
    start: Number(s.source_start ?? s.start ?? s.left?.start ?? 0),
    end: Number(s.source_end ?? (Number(s.source_start ?? s.start ?? s.left?.start ?? 0) + Number(s.source_span ?? s.seconds ?? 0))),
  })).filter((i) => i.key && Number.isFinite(i.start) && Number.isFinite(i.end) && i.end > i.start);
  const overlaps = [];
  for (let i = 0; i < intervals.length; i += 1) {
    for (let j = i + 1; j < intervals.length; j += 1) {
      const a = intervals[i];
      const b = intervals[j];
      if (a.key !== b.key) continue;
      if (a.start < b.end && b.start < a.end) overlaps.push(`${a.kind}/${a.key} ${a.start}-${a.end} overlaps ${b.kind}/${b.key} ${b.start}-${b.end}`);
    }
  }
  if (overlaps.length) failures.push(...overlaps.slice(0, 5).map((o) => `vod interval overlap: ${o}`));
  details.vod_interval_overlap = overlaps.length;

  const poolClips = new Map((pool?.clips || []).map((c) => [c.key ?? c.clip_id ?? c.clip_key, c]));
  const clipOf = (seg) => poolClips.get(seg._key) || (pool?.clips || []).find((c) => c.key === seg._key || c.clip_id === seg._key || c.clip_key === seg._key) || null;
  const segTimes = (seg) => {
    const start = Number(seg.source_start ?? seg.left?.start ?? seg.start ?? 0);
    const span = Math.max(0.05, Number(seg.source_span ?? seg.seconds ?? seg.durationSec ?? 1));
    return { start, mid: start + span / 2, end: start + span };
  };
  const computeAt = (clip, seg, phase) => {
    const path = clip?.path;
    if (!path || !isFile(path)) return null;
    const times = segTimes(seg);
    const t = phase === "entry" ? times.start : phase === "exit" ? Math.max(0, times.end - 0.05) : times.mid;
    try { return normDHash(computeDHash(path, t)); } catch { return null; }
  };
  const hashFor = (seg, phase) => {
    const clip = clipOf(seg);
    try {
      if (phase === "keyframe" && typeof options?.dhashFor === "function") {
        const v = normDHash(options.dhashFor(seg));
        if (v) return v;
      }
      if (phase !== "keyframe" && typeof options?.dhashForPhase === "function") {
        const v = normDHash(options.dhashForPhase(seg, phase));
        if (v) return v;
      }
    } catch { /* fall through to telemetry */ }
    const field = phase === "keyframe" ? ["keyframe_dhash_hex", "dhash_hex"] : phase === "entry" ? ["entry_dhash_hex"] : phase === "mid" ? ["mid_dhash_hex"] : ["exit_dhash_hex"];
    for (const f of field) {
      const v = normDHash(clip?.[f]);
      if (v) return v;
    }
    if (phase === "keyframe" && typeof options?.dhashFor === "function") return null;
    return computeAt(clip, seg, phase);
  };
  const hashes = [];
  for (const seg of [...ss, ...sl]) {
    const keyframe = hashFor(seg, "keyframe");
    const points = {
      entry: hashFor(seg, "entry"),
      mid: hashFor(seg, "mid"),
      exit: hashFor(seg, "exit"),
    };
    hashes.push({ key: seg._key, kind: shortKeys.includes(seg._key) ? "short" : "long", seg, clip: clipOf(seg), hash: keyframe, points });
  }
  const withHash = hashes.filter((h) => h.hash);
  details.dhash_computed = withHash.length;
  details.dhash_needed = hashes.length;
  details.dhash_min_hamming_floor = Q13_MIN_KEYFRAME_HAMMING;
  if (withHash.length < hashes.length) failures.push(`dHash unavailable for ${hashes.length - withHash.length}/${hashes.length} selected cuts; cannot prove Hamming >=${Q13_MIN_KEYFRAME_HAMMING}`);
  let minDist = 64;
  let below = 0;
  let tiebreakChecked = 0;
  let tiebreakFailed = 0;
  for (let i = 0; i < withHash.length; i += 1) {
    for (let j = i + 1; j < withHash.length; j += 1) {
      const a = withHash[i];
      const b = withHash[j];
      const d = hammingHex(a.hash, b.hash);
      if (d === null) continue;
      minDist = Math.min(minDist, d);
      if (d < Q13_MIN_KEYFRAME_HAMMING) {
        below += 1;
        if (below <= 5) failures.push(`${a.key}~${b.key} keyframe dHash Hamming ${d} < ${Q13_MIN_KEYFRAME_HAMMING}`);
      } else if (d <= 11) {
        tiebreakChecked += 1;
        const vodA = String(a.clip?.vod_id ?? a.clip?.vodId ?? a.seg?.vod_id ?? "").trim();
        const vodB = String(b.clip?.vod_id ?? b.clip?.vodId ?? b.seg?.vod_id ?? "").trim();
        const offA = Number(a.clip?.vod_offset_s ?? a.clip?.vod_offset ?? a.seg?.vod_offset_s ?? segTimes(a.seg).start);
        const offB = Number(b.clip?.vod_offset_s ?? b.clip?.vod_offset ?? b.seg?.vod_offset_s ?? segTimes(b.seg).start);
        const separated = Boolean(vodA && vodB && vodA !== vodB) || (Number.isFinite(offA) && Number.isFinite(offB) && Math.abs(offA - offB) >= 15.0);
        const mean = meanPointHamming(a.points, b.points);
        const pass = separated && mean.ok && mean.mean >= Q13_TIEBREAK_MIN_MEAN_HAMMING;
        if (!pass) {
          tiebreakFailed += 1;
          if (tiebreakFailed <= 5) failures.push(`${a.key}~${b.key} Hamming ${d} in 8..11 fails Q13 tiebreaker (vod_separated=${separated}, mean_entry_mid_exit=${mean.mean ?? "missing"}, need >=${Q13_TIEBREAK_MIN_MEAN_HAMMING})`);
        }
      }
    }
  }
  details.dhash_pairs_checked = (withHash.length * (withHash.length - 1)) / 2;
  details.dhash_min_hamming = withHash.length ? minDist : null;
  details.dhash_below_floor_pairs = below;
  details.tiebreak_pairs = tiebreakChecked;
  details.tiebreak_failed = tiebreakFailed;
  if (below > 5) failures.push(`... ${below - 5} more keyframe dHash pair(s) below Hamming ${Q13_MIN_KEYFRAME_HAMMING}`);
  details.using_pool_clips = poolClips.size;
  return gate("G2", "Strict Disjoint & Zero-Repeat Check", failures, details);
}

function checkG3({ episodeDir, pool, briefing }) {
  const failures = [];
  const details = {};
  const cs = readJson(join(episodeDir, "cut-short.json"), null);
  const cl = readJson(join(episodeDir, "cut-long.json"), null);
  if (!pool && !cs && !cl) failures.push("no pool or cuts available for diversity check");
  const clips = Array.isArray(pool?.clips) ? pool.clips : [];
  const broadcasterOf = (c) => String(c?.broadcaster_id ?? c?.broadcaster_name ?? c?.creator ?? c?.author ?? c?.channel ?? "").trim();
  const countBy = (rows) => {
    const m = new Map();
    for (const row of rows) {
      const b = broadcasterOf(row);
      if (!b) continue;
      m.set(b, (m.get(b) || 0) + 1);
    }
    return m;
  };
  const clipMap = new Map(clips.map((c) => [c.key ?? c.clip_id ?? c.clip_key, c]));
  const ss = segmentsOf(cs);
  const sl = segmentsOf(cl);
  const selected = [...ss.map((s) => ({ seg: s, kind: "short" })), ...sl.map((s) => ({ seg: s, kind: "long" }))]
    .map(({ seg, kind }) => {
      const clip = clipMap.get(seg._key) || { key: seg._key, creator: seg.left?.creator || seg.creator, broadcaster_name: seg.left?.broadcaster_name || seg.left?.creator || seg.creator };
      return { ...clip, key: seg._key, kind, seg };
    });
  const selectedCounts = countBy(selected);
  const selectedShort = selected.filter((s) => s.kind === "short");
  const shortCounts = countBy(selectedShort);
  const distinctSelected = selectedCounts.size;
  const maxSelected = Math.max(0, ...selectedCounts.values());
  const maxShort = Math.max(0, ...shortCounts.values());
  details.pool_clips = clips.length;
  details.selected_clips = selected.length;
  details.distinct_broadcasters = distinctSelected;
  details.distinct_broadcasters_short = shortCounts.size;
  details.max_clips_per_broadcaster = maxSelected;
  details.max_clips_per_broadcaster_short = maxShort;
  details.top_broadcasters = [...selectedCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (selected.length) {
    if (distinctSelected < Q14_MIN_DISTINCT_BROADCASTERS) failures.push(`distinct broadcasters ${distinctSelected} < ${Q14_MIN_DISTINCT_BROADCASTERS}`);
    if (maxSelected > Q14_MAX_CLIPS_PER_BROADCASTER) failures.push(`one broadcaster has ${maxSelected} selected clips > ${Q14_MAX_CLIPS_PER_BROADCASTER}`);
    if (shortCounts.size < Q14_SHORT_DISTINCT_BROADCASTERS_MIN) failures.push(`short distinct broadcasters ${shortCounts.size} < ${Q14_SHORT_DISTINCT_BROADCASTERS_MIN}`);
    if (maxShort > Q14_SHORT_MAX_CLIPS_PER_BROADCASTER) failures.push(`one broadcaster has ${maxShort} selected short clips > ${Q14_SHORT_MAX_CLIPS_PER_BROADCASTER}`);
  }
  // Q14 pool capacity with cap=11 and bounded elasticity.
  const poolCounts = countBy(clips);
  const distinctPool = poolCounts.size;
  const capSum = (cap) => [...poolCounts.values()].reduce((sum, n) => sum + Math.min(n, cap), 0);
  const capacityCap11 = capSum(Q14_MAX_CLIPS_PER_BROADCASTER);
  const entropy = clips.length ? broadcasterEntropy(clips) : 0;
  let elasticityAllowed = false;
  let capacityUsed = capacityCap11;
  details.pool_distinct_broadcasters = distinctPool;
  details.pool_capacity_cap_11 = capacityCap11;
  details.pool_broadcaster_entropy = entropy;
  if (clips.length) {
    if (capacityCap11 < 76) {
      const elasticCap = Math.min(Q14_ELASTIC_MAX_PER_BROADCASTER, Math.ceil(0.20 * 76));
      if (distinctPool >= Q14_MIN_DISTINCT_BROADCASTERS && entropy >= Q14_ELASTIC_ENTROPY_MIN) {
        elasticityAllowed = true;
        capacityUsed = capSum(elasticCap);
        details.elastic_cap = elasticCap;
        if (capacityUsed < 76) failures.push(`ERR_POOL_TOO_SMALL: clean pool capacity ${capacityUsed} < 76 even with elastic cap ${elasticCap} (entropy ${entropy} >= ${Q14_ELASTIC_ENTROPY_MIN})`);
      } else {
        failures.push(`ERR_POOL_TOO_SMALL: clean pool capacity ${capacityCap11} < 76 at cap ${Q14_MAX_CLIPS_PER_BROADCASTER} (distinct ${distinctPool}, entropy ${entropy}); widen window 48h->72h->168h or merge secondary CC-BY-SA tag query`);
      }
    }
    if (distinctPool < Q14_MIN_DISTINCT_BROADCASTERS) failures.push(`pool distinct broadcasters ${distinctPool} < ${Q14_MIN_DISTINCT_BROADCASTERS}`);
  }
  details.pool_capacity_used = capacityUsed;
  details.pool_elasticity_allowed = elasticityAllowed;
  // Q14 aspect-normalized crop ratio with deterministic geometry fallback.
  const cropRows = (clips.length ? clips : selected).map((c) => {
    const geom = deriveCropGeometry(c);
    return { key: c.key, ...geom };
  });
  details.safe_crop_verified = cropRows.length;
  const badCrops = cropRows.filter((r) => !(r.crop_area_ratio_16_9 >= Q14_MIN_CROP_AREA_RATIO && r.crop_area_ratio_9_16 >= Q14_MIN_CROP_AREA_RATIO));
  if (badCrops.length) failures.push(`${badCrops.length} clip(s) have aspect-normalized crop_area_ratio < ${Q14_MIN_CROP_AREA_RATIO}: ${badCrops.slice(0, 5).map((r) => `${r.key} (16:9=${r.crop_area_ratio_16_9}, 9:16=${r.crop_area_ratio_9_16})`).join(", ")}`);
  details.crop_ratio_min_16_9 = cropRows.length ? Math.min(...cropRows.map((r) => r.crop_area_ratio_16_9)) : null;
  details.crop_ratio_min_9_16 = cropRows.length ? Math.min(...cropRows.map((r) => r.crop_area_ratio_9_16)) : null;
  if (briefing?.platforms) details.briefing_platforms = Object.keys(briefing.platforms);
  if (briefing?.platform_briefings) details.briefing_platforms = Object.keys(briefing.platform_briefings);
  return gate("G3", "Broadcaster Diversity & Anti-Facecam Verification", failures, details);
}

function attrVector(record, seo, report) {
  const grade = record?.grade && typeof record.grade === "object" ? record.grade : {};
  const anti = record?.anti_template_fingerprint || record?.anti_template || report?.anti_template_fingerprint || report?.anti_template || {};
  return {
    lut_id: grade.lut_id ?? record?.lut_id ?? anti.lut_id ?? null,
    caption_palette_id: anti.caption_palette_id ?? record?.caption_palette_id ?? report?.text?.short?.captions?.palette ?? null,
    synth_key: anti.synth_key ?? record?.synth_key ?? report?.audio?.score_short?.synth_key ?? null,
    hook_cut_pattern_id: anti.hook_cut_pattern_id ?? record?.hook_cut_pattern_id ?? report?.edit?.short?.hook_pattern ?? null,
  };
}

function checkG4({ root, episodeDir, now }) {
  const failures = [];
  const details = {};
  const history = readJson(join(root, "state/episode-history.json"), { episodes: [] });
  const episodes = Array.isArray(history?.episodes) ? history.episodes : [];
  const record = readJson(join(episodeDir, "record.json"), null);
  const seo = readJson(join(episodeDir, "seo.json"), null);
  const report = readJson(join(episodeDir, "report.json"), null);
  const attrs = attrVector(record, seo, report);
  const anti = record?.anti_template_fingerprint || record?.anti_template || report?.anti_template_fingerprint || report?.anti_template || {};
  const synthBpm = Number(anti.synth_bpm ?? record?.synth_bpm ?? record?.grade?.synth_bpm ?? report?.audio?.score_short?.synth_bpm ?? report?.audio?.score_long?.synth_bpm);
  details.current_attrs = attrs;
  details.current_synth_bpm = Number.isFinite(synthBpm) ? synthBpm : null;
  const missing = Object.entries(attrs).filter(([, v]) => !v).map(([k]) => k);
  if (!Number.isFinite(synthBpm)) missing.push("synth_bpm");
  if (missing.length) details.missing_attrs = missing;
  const episodeName = basename(episodeDir);
  const prior = episodes
    .filter((e) => e && e.slug !== episodeName && e.episode_id !== episodeName && e.episode !== episodeName)
    .sort((a, b) => Date.parse(b.published_at_utc || b.checked_at_utc || b.published_at || b.at || 0) - Date.parse(a.published_at_utc || a.checked_at_utc || a.published_at || a.at || 0))
    .slice(0, 10);
  details.history_compared = prior.length;
  const tupleHashOf = (a) => createHash("sha256").update(`${a.lut_id}|${a.caption_palette_id}|${a.synth_key}|${a.hook_cut_pattern_id}`).digest("hex");
  details.current_tuple_hash = missing.length ? null : tupleHashOf(attrs);
  if (!prior.length) return gate("G4", "Anti-Template Diversity Gate", failures, { ...details, note: "no prior episodes in state/episode-history.json" });
  if (missing.length) {
    failures.push(`current episode lacks Q3 anti-template attrs: ${missing.join(", ")}`);
    return gate("G4", "Anti-Template Diversity Gate", failures, details);
  }
  const attrsOf = (e) => {
    const f = e.anti_template_fingerprint || e.anti_template || {};
    const a = e.attrs || {
      lut_id: f.lut_id ?? e.lut_id,
      caption_palette_id: f.caption_palette_id ?? e.caption_palette_id,
      synth_key: f.synth_key ?? e.synth_key,
      hook_cut_pattern_id: f.hook_cut_pattern_id ?? e.hook_cut_pattern_id,
    };
    const bpm = Number(f.synth_bpm ?? e.synth_bpm ?? e.attrs?.synth_bpm);
    return { ...a, synth_bpm: Number.isFinite(bpm) ? bpm : null, tuple_hash: f.tuple_hash ?? e.tuple_hash ?? null };
  };
  const diffCount = (a, b) => Object.keys(attrs).filter((k) => a[k] && a[k] !== b[k]).length;
  const last = attrsOf(prior[0]);
  const d1 = diffCount(attrs, last);
  details.diff_from_last = d1;
  if (d1 < 3) failures.push(`differs in ${d1}/4 attrs from last episode; need >=3`);
  if (last.synth_bpm === null) failures.push("last episode lacks synth_bpm; cannot prove |bpm diff| >= 6");
  else if (Math.abs(synthBpm - last.synth_bpm) < 6) failures.push(`|synth_bpm diff| ${Math.abs(synthBpm - last.synth_bpm)} < 6 vs last episode`);
  details.diff_from_t_minus_1 = d1;
  details.bpm_diff_from_last = last.synth_bpm === null ? null : Math.abs(synthBpm - last.synth_bpm);
  prior.slice(1, 5).forEach((e, i) => {
    const p = attrsOf(e);
    const d = diffCount(attrs, p);
    details[`diff_from_t_minus_${i + 2}`] = d;
    if (d < 2) failures.push(`differs in ${d}/4 attrs from episode t-${i + 2}; need >=2`);
  });
  const currentTuple = tupleHashOf(attrs);
  const cooldown = prior.slice(0, 10).filter((e) => {
    const p = attrsOf(e);
    const stored = /^[a-f0-9]{64}$/.test(String(p.tuple_hash || "")) ? p.tuple_hash : null;
    const tuple = stored || (Object.values(p).slice(0, 4).every(Boolean) ? tupleHashOf(p) : null);
    return tuple === currentTuple;
  });
  details.tuple_cooldown_occurrences = cooldown.length;
  if (cooldown.length) failures.push(`exact Q3 tuple lut|captions|key|pattern occurs ${cooldown.length} time(s) in last ${Math.min(prior.length, 10)} episodes (need 0)`);
  return gate("G4", "Anti-Template Diversity Gate", failures, details);
}

function checkG5({ episodeDir }) {
  const failures = [];
  const details = {};
  const seo = readJson(join(episodeDir, "seo.json"), null);
  const report = readJson(join(episodeDir, "report.json"), null);
  const cs = readJson(join(episodeDir, "cut-short.json"), null);
  const cl = readJson(join(episodeDir, "cut-long.json"), null);
  if (!cs || !cl) failures.push("cut files missing for caption/chapter plan AST");
  const checkCards = (kind, cards, errors) => {
    if (!Array.isArray(cards) || !cards.length) {
      errors.push(`${kind}: no caption_cards in report.json`);
      return;
    }
    let lastEnd = -Infinity;
    cards.forEach((cue, i) => {
      const text = String(cue?.text ?? "").trim();
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length < 1 || words.length > 4) errors.push(`${kind} cue ${i + 1}: ${words.length} words outside 1-4 ("${text.slice(0, 32)}")`);
      if (words.some((w) => BANNED_CAPTION_WORDS.includes(w.toLowerCase().replace(/[^a-z]/g, "")))) errors.push(`${kind} cue ${i + 1}: banned word in "${text}"`);
      const s = Number(cue.start);
      const e = Number(cue.end);
      if (Number.isFinite(s) && Number.isFinite(e)) {
        if (e <= s) errors.push(`${kind} cue ${i + 1}: end <= start`);
        if (s < lastEnd - 1e-6) errors.push(`${kind} cue ${i + 1}: overlaps previous cue (${s} < ${lastEnd})`);
        lastEnd = Math.max(lastEnd, e);
      } else errors.push(`${kind} cue ${i + 1}: missing numeric start/end`);
    });
  };
  const sf = [];
  const lf = [];
  checkCards("short", report?.text?.short?.caption_cards, sf);
  checkCards("long", report?.text?.long?.caption_cards, lf);
  failures.push(...sf.slice(0, 8), ...lf.slice(0, 8));
  if (sf.length > 8) failures.push(`short: ${sf.length - 8} more caption problems`);
  if (lf.length > 8) failures.push(`long: ${lf.length - 8} more caption problems`);
  const hookCuts = (segs) => segs.filter((s) => Number(s.start) <= 3.0 && Number(s.start) < 3.0).length;
  const ss = segmentsOf(cs);
  const sl = segmentsOf(cl);
  if (hookCuts(ss) < 3) failures.push(`short hook cuts inside [0,3.00]s = ${hookCuts(ss)}, need >=3`);
  if (hookCuts(sl) < 3) failures.push(`long hook cuts inside [0,3.00]s = ${hookCuts(sl)}, need >=3`);
  const chapters = Array.isArray(seo?.chapters) ? seo.chapters : [];
  if (chapters.length !== 5) failures.push(`long chapter markers ${chapters.length} != 5 (Q2/Q4 5 chapters required)`);
  details.short_hook_cuts = hookCuts(ss);
  details.long_hook_cuts = hookCuts(sl);
  details.short_cues = report?.text?.short?.caption_cards?.length ?? 0;
  details.long_cues = report?.text?.long?.caption_cards?.length ?? 0;
  details.chapters = chapters.length;
  return gate("G5", "Caption & Prompt Plan AST Validation", failures, details);
}

function checkG6({ episodeDir, slug, options = {} }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  if (!files.short) failures.push("short mp4 not found");
  if (!files.long) failures.push("long mp4 not found");
  const probe = options.mediaProbe || probeMedia;
  const stretchEnabled = options.banditArm === AVD_STRETCH_618_ARM || options.bandit_arm === AVD_STRETCH_618_ARM;
  for (const [kind, file] of [["short", files.short], ["long", files.long]]) {
    if (!file) continue;
    let p;
    try {
      p = probe(file);
    } catch (err) {
      failures.push(`${kind}: media probe failed: ${String(err.message || err).slice(0, 160)}`);
      continue;
    }
    const bytes = existsSync(file) ? statSync(file).size : 0;
    details[kind] = { ...p, bytes };
    if (kind === "short") {
      if (p.width !== 1080 || p.height !== 1920) failures.push(`short resolution ${p.width}x${p.height}, need 1080x1920`);
      if (!(p.fps >= 59.94 || Math.abs(p.fps - 30) < 0.5 || Math.abs(p.fps - 60) < 0.5 || p.fps >= 29.5 && p.fps < 30.5)) failures.push(`short fps ${round(p.fps, 2)} not 30/60/>=59.94`);
      if (p.duration < 36 || p.duration > 45) failures.push(`short duration ${round(p.duration, 2)}s outside 36-45s`);
      if (p.bitrateMbps < 6) failures.push(`short bitrate ${round(p.bitrateMbps, 2)} Mbps < 6 Mbps`);
      if (bytes > Q5_SHORT_RELEASE_ASSET_MAX_BYTES) failures.push(`short file ${bytes} bytes > 64 MiB release asset cap (${Q5_SHORT_RELEASE_ASSET_MAX_BYTES})`);
    } else {
      if (p.width < 1920 || p.height < 1080) failures.push(`long resolution ${p.width}x${p.height} below 1920x1080`);
      const stdMin = CANONICAL_LONG_DURATION_S - LONG_DURATION_TOLERANCE_S;
      const stdMax = CANONICAL_LONG_DURATION_S + LONG_DURATION_TOLERANCE_S;
      const inStd = p.duration >= stdMin && p.duration <= stdMax;
      const inStretch = stretchEnabled && p.duration >= Q9_STRETCH_LONG_ACCEPTED_RANGE_S[0] && p.duration <= Q9_STRETCH_LONG_ACCEPTED_RANGE_S[1];
      if (!inStd && !inStretch) {
        failures.push(`long duration ${round(p.duration, 2)}s outside canonical ${CANONICAL_LONG_DURATION_S}s +/-${LONG_DURATION_TOLERANCE_S}s (574-578)${stretchEnabled ? " or enabled 618s bandit arm (616-620)" : ""}`);
      }
      if (p.bitrateMbps < 8) failures.push(`long bitrate ${round(p.bitrateMbps, 2)} Mbps < 8 Mbps`);
      if (bytes > Q5_LONG_RELEASE_ASSET_MAX_BYTES) failures.push(`long file ${bytes} bytes > 1536 MiB release asset cap (${Q5_LONG_RELEASE_ASSET_MAX_BYTES})`);
    }
    if (p.freezeHits > 0) failures.push(`${kind}: freezedetect hits ${p.freezeHits} (must be 0 for >=1.5s)`);
  }
  details.q9_stretch_arm_enabled = stretchEnabled;
  details.q9_bandit_arm = stretchEnabled ? AVD_STRETCH_618_ARM : "canonical_576s";
  details.q9_bandit_eligibility = avdStretch618Eligibility({ youtubeLong7dAvd: options.youtubeLong7dAvd, youtubeLongViewShare: options.youtubeLongViewShare });
  return gate("G6", "Container, Resolution, FPS & Duration Probe", failures, details);
}

function checkG7({ episodeDir, slug, options }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  const probe = options.hookProbe || probeHookCuts;
  for (const [kind, file] of [["short", files.short], ["long", files.long]]) {
    if (!file) {
      failures.push(`${kind} mp4 not found`);
      continue;
    }
    try {
      const r = probe(file);
      details[kind] = r;
      if (r.count_including_entry < 3) failures.push(`${kind}: ${r.count_including_entry} hook cuts inside 3.00s (need >=3 incl t=0 entry)`);
    } catch (err) {
      failures.push(`${kind}: hook probe failed: ${String(err.message || err).slice(0, 160)}`);
    }
  }
  return gate("G7", "3-Second Hook Scene-Cut Proof", failures, details);
}

async function checkG8({ episodeDir, slug, options }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  const report = readJson(join(episodeDir, "report.json"), null);
  const probe = options.audioProbe || measureGateAudio;
  for (const [kind, file] of [["short", files.short], ["long", files.long]]) {
    if (!file) {
      failures.push(`${kind} mp4 not found`);
      continue;
    }
    try {
      const a = await probe(file, report);
      details[kind] = a;
      if (a.integratedLufs === null || a.integratedLufs < -15.5 || a.integratedLufs > -12.5) failures.push(`${kind}: integrated ${a.integratedLufs} LUFS outside -15.5..-12.5`);
      if (a.truePeakDbfs === null || a.truePeakDbfs > -1.0) failures.push(`${kind}: true peak ${a.truePeakDbfs} dBFS > -1.0`);
      if (a.silences > 0) failures.push(`${kind}: ${a.silences} dead silence span(s) >=0.8s at -45dB`);
      if (a.synthRmsDbfs === null || a.synthRmsDbfs < -28) failures.push(`${kind}: original synth RMS ${a.synthRmsDbfs} dBFS < -28 dBFS`);
    } catch (err) {
      failures.push(`${kind}: audio probe failed: ${String(err.message || err).slice(0, 160)}`);
    }
  }
  return gate("G8", "Audio Integrity & Originality Mix", failures, details);
}

function checkG9({ episodeDir, slug, pool, options = {} }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  const report = readJson(join(episodeDir, "report.json"), null);
  const seo = readJson(join(episodeDir, "seo.json"), null);
  for (const [kind, file, needW, needH] of [["short", files.short, 1080, 1920], ["long", files.long, 1920, 1080]]) {
    const bounds = Q6_G9_BOUNDS[kind];
    const row = { bounds };
    details[kind] = row;
    if (!file) {
      failures.push(`${kind} mp4 not found`);
      continue;
    }
    let dims = null;
    try {
      dims = options.mediaProbe ? options.mediaProbe(file) : probeMedia(file);
    } catch { /* crop below catches missing */ }
    const duration = Number(dims?.duration) || 0;
    row.dims = dims ? { width: dims.width, height: dims.height, duration } : null;
    // Q8 cropdetect black-border check at 2.0s, 0.5*duration, duration-5.0s.
    const samples = probeCropSamples(file, duration, options.cropProbe || null);
    row.crop_samples = samples;
    for (const sample of samples) {
      const crop = sample.crop;
      if (!crop) {
        failures.push(`${kind}: cropdetect produced no crop at t=${sample.t}s cannot prove black border <=1%`);
        continue;
      }
      const w = dims?.width || needW;
      const h = dims?.height || needH;
      const borderPct = ((w * h - crop.w * crop.h) / Math.max(1, w * h)) * 100;
      sample.black_border_pct = round(borderPct, 3);
      if (borderPct > 1.0) failures.push(`${kind}: black border ${round(borderPct, 3)}% > 1.0% at t=${sample.t}s`);
      if (!(crop.w >= needW - 8 && crop.h >= needH - 8)) {
        failures.push(`${kind}: cropdetect ${crop.w}x${crop.h} at t=${sample.t}s below ${needW - 8}x${needH - 8} (Q8 black border)`);
      }
    }
    // Q6 caption safe-zone box bounds (report layout or ASS AST).
    const layout = report?.text?.[kind]?.layout || null;
    const box = layout?.caption_box || report?.text?.[kind]?.caption_box || null;
    if (box) {
      const bx = Number(box.x);
      const by = Number(box.y);
      const bw = Number(box.w ?? box.width);
      const bh = Number(box.h ?? box.height);
      row.caption_box = { x: bx, y: by, w: bw, h: bh };
      if (![bx, by, bw, bh].every(Number.isFinite)) failures.push(`${kind}: caption box has non-numeric geometry`);
      else if (bx < bounds.xMin || bx + bw > bounds.xMax || by < bounds.yMin || by + bh > bounds.yMax) {
        failures.push(`${kind}: caption box x=${bx}..${bx + bw} y=${by}..${by + bh} outside Q6 bounds x=${bounds.xMin}..${bounds.xMax} y=${bounds.yMin}..${bounds.yMax}`);
      }
    } else {
      let assFound = false;
      try {
        const assFiles = readdirSync(episodeDir).filter((f) => /\.ass$/i.test(f));
        for (const f of assFiles) {
          if (!new RegExp(kind === "short" ? "short|9x16|vertical" : "long|16x9|horizontal", "i").test(f) && assFiles.length > 1) continue;
          assFound = true;
        }
      } catch { /* fail below */ }
      if (!assFound) failures.push(`${kind}: caption layout box missing and no ASS file for safe-zone AST`);
    }
    // Parse any ASS file present even when a report box exists.
    try {
      for (const f of readdirSync(episodeDir).filter((n) => /\.ass$/i.test(n))) {
        if (!new RegExp(kind === "short" ? "short|9x16|vertical" : "long|16x9|horizontal", "i").test(f)) continue;
        for (const v of assSafeZoneViolations(readFileSync(join(episodeDir, f), "utf8"), kind)) failures.push(`${kind}: ${f}: ${v}`);
      }
    } catch { /* none */ }
    // Q8 static-corner temporal persistence / edge watermark check on final render.
    try {
      const probeResult = typeof options.watermarkProbe === "function"
        ? options.watermarkProbe(file, kind, duration, dims)
        : probeStaticWatermark(file, duration, kind);
      const triggered = typeof probeResult === "boolean" ? probeResult : Boolean(probeResult?.triggered);
      row.static_watermark = typeof probeResult === "object" ? probeResult : { triggered };
      if (triggered) failures.push(`${kind}: static corner watermark detected outside codered telemetry badge coords (temporal_diff_yavg < ${Q8_STATIC_WATERMARK_TEMPORAL_MAX} && sobel_edge_yavg > ${Q8_STATIC_WATERMARK_SOBEL_MIN})`);
    } catch (err) {
      failures.push(`${kind}: static watermark probe failed closed: ${String(err?.message || err).slice(0, 160)}`);
    }
  }
  // Q8 pre-render metadata watermark regex over source pool clips.
  const metadataClips = [...(Array.isArray(pool?.clips) ? pool.clips : [])];
  if (seo && typeof seo === "object" && Array.isArray(seo.source_clips)) metadataClips.push(...seo.source_clips);
  const metaFailures = watermarkMetadataViolations(metadataClips);
  failures.push(...metaFailures);
  details.watermark_metadata_flagged = metaFailures.length;
  // Q8 input pool clips: isolate/crop out static corner watermark via safe_crop_rect if ratio >= 0.65 else reject.
  const suspect = [];
  const isolated = [];
  for (const clip of Array.isArray(pool?.clips) ? pool.clips : []) {
    const heur = clip.edge_crop_heuristics || {};
    const flagged = clip.static_corner_box_detected === true || heur.static_corner_box_detected === true
      || (Array.isArray(clip.watermark_suspect_corners) && clip.watermark_suspect_corners.length > 0)
      || (Array.isArray(heur.watermark_suspect_corners) && heur.watermark_suspect_corners.length > 0);
    if (!flagged) continue;
    const geom = deriveCropGeometry(clip);
    const ok = geom.crop_area_ratio_16_9 >= Q14_MIN_CROP_AREA_RATIO && geom.crop_area_ratio_9_16 >= Q14_MIN_CROP_AREA_RATIO;
    if (ok) isolated.push({ key: clip.key ?? clip.clip_id ?? clip.clip_key, geom });
    else {
      suspect.push({ key: clip.key ?? clip.clip_id ?? clip.clip_key, geom });
      failures.push(`clip ${(clip.key ?? clip.clip_id ?? clip.clip_key) || "?"}: static corner watermark suspected and safe crop ratio < ${Q14_MIN_CROP_AREA_RATIO} (16:9=${geom.crop_area_ratio_16_9}, 9:16=${geom.crop_area_ratio_9_16}); reject clip`);
    }
  }
  details.watermark_corner_suspects = suspect.length;
  details.watermark_corner_isolated = isolated.length;
  details.watermark_check = "Q8: metadata regex + ffmpeg cropdetect samples + ASS safe-zone AST + corner temporal-persistence/edge probe";
  return gate("G9", "Safe-Zone & Watermark / Black-Bar Audit", failures, details);
}

function checkG10({ episodeDir, root, now = Date.now() }) {
  const failures = [];
  const details = {};
  const playbooks = loadViralityPlaybooks(root);
  const result = checkEpisodePlaybook(episodeDir, playbooks);
  failures.push(...result.failures);
  details.failures = result.failures.length;
  const seo = readJson(join(episodeDir, "seo.json"), null);
  if (!seo) failures.push("seo.json missing");
  const thumbBytes = [];
  for (const [kind, info] of Object.entries(seo?.thumbnails || {})) {
    const rows = Array.isArray(info?.variants) ? info.variants : Array.isArray(info) ? info : [info];
    for (const row of rows) {
      if (!row) continue;
      const file = row.path ? resolve(episodeDir, row.path) : null;
      if (file && isFile(file)) {
        const bytes = statSync(file).size;
        thumbBytes.push({ kind, path: row.path, bytes });
        if (bytes >= 2 * 1024 * 1024) failures.push(`${kind} thumbnail ${basename(file)} ${bytes} bytes >= 2 MB`);
      }
    }
  }
  details.thumbnails_checked = thumbBytes.length;
  const dmPause = readJson(join(root, "loop/dailymotion-pause.json"), null);
  const dmCopy = seo?.platforms?.dailymotion;
  const dmUploadEnabled = seo?.upload_enabled?.dailymotion === true || dmCopy?.short?.upload_enabled === true || dmCopy?.long?.upload_enabled === true;
  // Q11: upload_enabled stays false unless verify-dailymotion-unpause proof is valid
  // (unpause_approved true, verified_at_utc <=24h, episode_streak_sha256 matches history).
  const dmProof = verifyDailymotionUnpauseProof({ root, now });
  details.dailymotion_unpause_proof = { ok: dmProof.ok, failures: dmProof.failures };
  if (dmUploadEnabled && !dmProof.ok) {
    failures.push(`Dailymotion upload_enabled=true without valid Q11 unpause proof: ${dmProof.failures.join("; ")}`);
  }
  details.dailymotion_paused = !dmProof.ok || dmPause?.paused === true || dmCopy?.short?.paused === true || dmCopy?.long?.paused === true;
  if (!dmProof.ok && dmUploadEnabled) { /* already failed above */ }
  if (dmUploadEnabled && dmCopy?.short?.paused === true) failures.push("Dailymotion copy is paused while upload_enabled=true; fail closed");
  // Explicit per-platform copy validation (already included via checkEpisodePlaybook,
  // kept here so G10 never depends on a future refactor of that helper).
  if (seo?.platforms) {
    const rows = [];
    for (const [platform, kinds] of Object.entries(seo.platforms)) {
      for (const kind of ["short", "long"]) {
        const copy = kinds?.[kind];
        if (!copy) continue;
        const key = platform === "youtube" ? `youtube_${kind}` : platform;
        rows.push({ platform, key, kind, copy });
      }
    }
    const titles = rows.filter((r) => r.copy?.title && r.key !== "dailymotion" && r.key !== "tiktok").map((r) => ({ platform: r.key, title: r.copy.title }));
    for (const row of rows) {
      const spec = playbooks.platforms[row.key];
      if (!spec) continue;
      const v = validatePlatformCopy(row.key, row.kind, row.copy, {
        comparisonTitles: titles.filter((t) => t.platform !== row.key),
        language: row.copy.language || seo.metadata?.language,
        category: row.copy.category,
        uploadEnabled: row.key === "dailymotion" ? dmUploadEnabled : undefined,
      }, playbooks);
      for (const f of v.failures) if (!failures.includes(`${row.platform}/${row.kind}: ${f}`)) failures.push(`${row.platform}/${row.kind}: ${f}`);
    }
  }
  return gate("G10", "Per-Platform Metadata & Publish Safety Check", failures, details);
}

/**
 * Run the checklist gate.
 * options: { stage, root, episodeDir, briefingPath, poolPath, now, ...probe overrides }
 * Probe overrides allow offline unit tests: mediaProbe, hookProbe, audioProbe,
 * cropProbe, dhashFor.
 */
export async function runPipelineGate(options = {}) {
  const root = resolve(options.root || ROOT_DEFAULT);
  const stage = options.stage || "pre-publish";
  const now = options.now ?? Date.now();
  const episodeDir = options.episodeDir ? resolve(options.episodeDir) : null;
  if (!episodeDir) throw new Error("episodeDir is required");
  const slug = basename(episodeDir);
  const briefingPath = resolve(options.briefingPath || join(root, "stream/trends/virality-briefing.json"));
  const briefing = readJson(briefingPath, null);
  const record = readJson(join(episodeDir, "record.json"), null);
  const poolPath = options.poolPath ? resolve(options.poolPath) : record?.pool ? resolve(root, record.pool) : null;
  const pool = poolPath ? readJson(poolPath, null) : null;
  const probeOptions = { ...options, ...(options.options || {}) };
  const ctx = { root, episodeDir, slug, briefing, pool, poolPath, now, options: probeOptions };
  const gates = [];
  gates.push(checkG1({ briefing, now, root }));
  gates.push(checkG2({ episodeDir, pool, options: probeOptions }));
  gates.push(checkG3({ episodeDir, pool, briefing }));
  gates.push(checkG4({ root, episodeDir, now }));
  gates.push(checkG5({ episodeDir }));
  if (stage !== "pre-render") {
    gates.push(checkG6({ episodeDir, slug, options: probeOptions }));
    gates.push(checkG7({ episodeDir, slug, options: probeOptions }));
    gates.push(await checkG8({ episodeDir, slug, options: probeOptions }));
    gates.push(checkG9({ episodeDir, slug, pool, options: probeOptions }));
    gates.push(checkG10({ episodeDir, root, now }));
  }
  const failures = [];
  for (const g of gates) for (const f of g.failures) failures.push(`${g.id}: ${f}`);
  const result = {
    gate: "virality-briefing-checklist",
    stage,
    episode: slug,
    checked_at_utc: new Date(now).toISOString(),
    briefing: briefingPath ? briefingPath.replace(`${root}/`, "") : null,
    note: "Updated from AI Studio answers 2026-12-17 (Q1-Q14 + S1-S7): Q4 limits, Q5 8.5/6.5 Mbps + 1536 MiB release cap, Q6 caption bounds, Q8 3-check watermark audit, Q9 576/618 s Long, Q10 hybrid dispatch, Q11 Dailymotion unpause proof, Q13 Hamming >=8 + tiebreaker, Q14 cap 11 + aspect-normalized crop ratio.",
    ok: failures.length === 0,
    gates_run: gates.length,
    gates_passed: gates.filter((g) => g.ok).length,
    failure_count: failures.length,
    failures,
    gates,
    warnings: [
      "AJV is not a repo dependency; validation is the deterministic validateBriefing() implementation.",
      "G9 implements the approved Q8 deterministic 3-check watermark audit (metadata regex, cropdetect + ASS AST, corner temporal-persistence/edge probe); no external OCR.",
    ],
  };
  return result;
}

function resolveEpisodeDir(epArg) {
  if (!epArg) return null;
  if (fs.existsSync(epArg) && fs.statSync(epArg).isDirectory()) return epArg;
  for (const candidate of [`os/state/runs/${epArg}`, `runs/${epArg}`, `out/${epArg}`]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return `os/state/runs/${epArg}`;
}

function readJsonIfExists(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function realReadJsonIfExists(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return null; }
}

function realProbeMedia(filePath) {
  const raw = execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath], { encoding: 'utf8' });
  const info = JSON.parse(raw);
  const vs = (info.streams || []).find((s) => s.codec_type === 'video');
  const [num, den] = String(vs?.r_frame_rate || '30/1').split('/').map(Number);
  return {
    width: Number(vs?.width || 0),
    height: Number(vs?.height || 0),
    fps: den ? num / den : 30,
    duration_s: Number(info.format?.duration || 0),
    bitrate_bps: Number(info.format?.bit_rate || 0),
    size_bytes: fs.statSync(filePath).size
  };
}

export function parseHookSceneCutTimes(text, windowSec = 3.15) {
  const times = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = /pts_time:([0-9.]+)/.exec(line);
    if (m && Number(m[1]) <= windowSec) times.push(Number(m[1]));
  }
  return times;
}

export function parseLoudnessSummary(text) {
  const src = String(text || "");
  const end = src.lastIndexOf("Integrated loudness:");
  const tail = end >= 0 ? src.slice(end) : src;
  const matchesI = Array.from(tail.matchAll(/I:\s*(-?[0-9.]+)\s*LUFS/g));
  const matchesTp = Array.from(tail.matchAll(/Peak:\s*(-?[0-9.]+)\s*dBFS/g));
  const lufs = matchesI.length ? Number(matchesI[0][1]) : -99;
  const tp = matchesTp.length ? Number(matchesTp[0][1]) : 0;
  return { lufs, true_peak_db: tp };
}

function realCountHookSceneCuts(filePath, windowSec = 3.2) {
  const r = run(FFMPEG, [
    "-hide_banner", "-nostats", "-v", "info", "-i", filePath, "-t", String(windowSec),
    "-vf", "select='gt(scene,0.14)',showinfo", "-an", "-f", "null", "-",
  ], { timeout: 120000 });
  if (r.error || r.status !== 0) throw new Error(`hook probe failed for ${filePath}: ${(r.stderr || String(r.error || "")).slice(0, 200)}`);
  return parseHookSceneCutTimes(r.stderr, 3.15);
}

function realMeasureLoudness(filePath) {
  const r = run(FFMPEG, [
    "-hide_banner", "-nostats", "-v", "info", "-i", filePath, "-t", "120",
    "-af", "ebur128=peak=true", "-vn", "-f", "null", "-",
  ], { timeout: 180000 });
  if (r.error || r.status !== 0) throw new Error(`loudness probe failed for ${filePath}: ${(r.stderr || String(r.error || "")).slice(0, 200)}`);
  return parseLoudnessSummary(r.stderr);
}

function realCheckBlackBorders(filePath, expectedW, expectedH) {
  const r = run(FFMPEG, [
    "-hide_banner", "-nostats", "-v", "info", "-ss", "1.5", "-i", filePath, "-t", "2",
    "-vf", "cropdetect=limit=24:round=2:skip=0", "-an", "-f", "null", "-",
  ], { timeout: 120000 });
  if (r.error || r.status !== 0) return false;
  const matches = Array.from(r.stderr.matchAll(/crop=([0-9]+):([0-9]+):([0-9]+):([0-9]+)/g));
  if (!matches.length) return false;
  const last = matches[matches.length - 1];
  const cw = Number(last[1]), ch = Number(last[2]);
  return cw >= expectedW - 12 && ch >= expectedH - 12;
}

function realCheckThumbNonBlack(thumbPath) {
  if (!fs.existsSync(thumbPath)) return { ok: false, reason: `missing ${thumbPath}` };
  const size = fs.statSync(thumbPath).size;
  if (size < 10240 || size >= 2000000) return { ok: false, reason: `thumb size=${size} out of [10240, 2000000)` };
  const stats = execFileSync('ffmpeg', ['-v', 'info', '-i', thumbPath, '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const m = /lavfi\.signalstats\.YAVG=([0-9.]+)/.exec(stats);
  const yavg = m ? Number(m[1]) : 0;
  if (yavg < 35 || yavg > 220) return { ok: false, reason: `thumb YAVG=${yavg} out of [35..220]` };
  return { ok: true, size, yavg };
}


export async function runVerifyPipeline({ stage = 'pre-render', episodeDir, dryRun = false }) {
  if (!episodeDir) throw new Error('ERR_USAGE: provide --stage pre-render|pre-publish --episode <id_or_dir>');
  const epId = path.basename(path.resolve(episodeDir));
  const briefing = readJsonIfExists(path.join(episodeDir, 'virality-briefing.json')) || readJsonIfExists('state/virality-briefing.json');
  const cutShort = readJsonIfExists(path.join(episodeDir, 'cut-short.json'));
  const cutLong = readJsonIfExists(path.join(episodeDir, 'cut-long.json'));
  const poolCuts = readJsonIfExists(path.join(episodeDir, 'pool', 'cuts.json')) || readJsonIfExists(path.join(episodeDir, 'pool.json'));
  const captionPlan = readJsonIfExists(path.join(episodeDir, 'caption-plan.json'));
  const chapterPlan = readJsonIfExists(path.join(episodeDir, 'chapter-plan.json'));
  const hookCuts = readJsonIfExists(path.join(episodeDir, 'hook-cuts.json'));
  const renderPlan = readJsonIfExists(path.join(episodeDir, 'render-plan.json'));
  const gates = {};

  // G1: Briefing schema, freshness <=6h, >=4 fresh global sources, heat >= 52
  const g1Errors = [];
  if (!briefing) g1Errors.push('missing virality-briefing.json');
  else {
    try {
      const schema = JSON.parse(fs.readFileSync('schemas/virality-briefing.schema.json', 'utf8'));
      const ajv = new Ajv2020({ allErrors: true });
      addFormats(ajv);
      const v = ajv.compile(schema);
      if (!v(briefing)) g1Errors.push(`schema_invalid: ${ajv.errorsText(v.errors)}`);
    } catch (e) { g1Errors.push(`schema_load_err: ${e.message}`); }
    const freshSources = new Set((briefing.global_evidence_sources || []).filter((s) => s.http_status >= 200 && s.http_status < 300 && (Date.now() - Date.parse(s.checked_at_utc)) <= 6 * 3600000).map((s) => s.source_name));
    if (freshSources.size < 4) g1Errors.push(`fresh_global_sources=${freshSources.size} < 4`);
    if ((briefing.master_broadcast_decision?.heat_score || 0) < 52) g1Errors.push('heat_score < 52');
  }
  gates.G1 = { pass: g1Errors.length === 0, errors: g1Errors };

  // G2: 22 Short + 54 Long disjoint clips, 0 VOD overlap, dHash >= 8
  const g2Errors = [];
  const sCuts = cutShort?.cuts || [];
  const lCuts = cutLong?.cuts || [];
  if (sCuts.length !== 22) g2Errors.push(`cut-short count ${sCuts.length} !== 22`);
  if (lCuts.length !== 54) g2Errors.push(`cut-long count ${lCuts.length} !== 54`);
  if (!poolCuts) g2Errors.push('missing pool/cuts.json');
  const allCuts = [...sCuts, ...lCuts];
  const idSet = new Set(allCuts.map((c) => c.clip_id));
  if (idSet.size !== allCuts.length) g2Errors.push(`duplicate_or_shared_clip_id: unique=${idSet.size} total=${allCuts.length}`);
  for (let i = 0; i < allCuts.length; i += 1) {
    for (let j = i + 1; j < allCuts.length; j += 1) {
      if (allCuts[i].keyframe_dhash_hex && allCuts[j].keyframe_dhash_hex && hammingDistanceHex(allCuts[i].keyframe_dhash_hex, allCuts[j].keyframe_dhash_hex) < 8) {
        g2Errors.push(`dHash_collision: ${allCuts[i].clip_id} vs ${allCuts[j].clip_id}`);
        break;
      }
    }
    if (g2Errors.length > 5) break;
  }
  gates.G2 = { pass: g2Errors.length === 0, errors: g2Errors };

  // G3: Broadcaster diversity >= 12, cap <= 11, crop_area_ratio >= 0.65
  const g3Errors = [];
  const bCounts = new Map();
  for (const c of allCuts) {
    const b = c.broadcaster_id || 'unknown';
    bCounts.set(b, (bCounts.get(b) || 0) + 1);
    if (c.crop_area_ratio !== undefined && c.crop_area_ratio < 0.65) g3Errors.push(`crop_area_ratio < 0.65 on ${c.clip_id}`);
  }
  if (bCounts.size < 12) g3Errors.push(`distinct_broadcasters=${bCounts.size} < 12`);
  for (const [b, cnt] of bCounts) if (cnt > 11) g3Errors.push(`broadcaster_${b}_count=${cnt} > 11`);
  gates.G3 = { pass: g3Errors.length === 0, errors: g3Errors };

  // G4: Anti-template rotation
  const g4Errors = [];
  const hist = readJsonIfExists('state/episode-history.json') || [];
  const recent = (Array.isArray(hist) ? hist : (hist.episodes || [])).slice(-5);
  const curFp = briefing?.anti_template_fingerprint;
  if (!curFp) g4Errors.push('missing anti_template_fingerprint');
  else if (recent.length > 0) {
    const prev = recent[recent.length - 1].anti_template_fingerprint || {};
    const diffs = ['lut_id', 'caption_palette_id', 'synth_key', 'hook_cut_pattern_id'].filter((k) => prev[k] && prev[k] !== curFp[k]).length;
    if (Object.keys(prev).length >= 4 && diffs < 3) g4Errors.push(`rotation_vs_t1_diffs=${diffs} < 3`);
  }
  gates.G4 = { pass: g4Errors.length === 0, errors: g4Errors };

  // G5: Caption (1-4 words), chapter (5), and hook cuts (3 in 3s)
  const g5Errors = [];
  if (!captionPlan || !chapterPlan || !hookCuts || !renderPlan) g5Errors.push('missing caption-plan/chapter-plan/hook-cuts/render-plan');
  else {
    if ((chapterPlan.chapters || []).length !== 5) g5Errors.push(`chapters=${chapterPlan.chapters?.length} !== 5`);
    if ((hookCuts.short_hook_3s || []).length < 3 || (hookCuts.long_hook_3s || []).length < 3) g5Errors.push('hook_3s < 3 cuts');
    for (const cue of captionPlan.cues || []) {
      const wc = String(cue.text || '').trim().split(/\s+/).filter(Boolean).length;
      if (wc < 1 || wc > 4) g5Errors.push(`caption_words=${wc} out of [1..4]: ${cue.text}`);
    }
  }
  gates.G5 = { pass: g5Errors.length === 0, errors: g5Errors };

  const stageGates = ['G1', 'G2', 'G3', 'G4', 'G5'];
  if (stage === 'pre-publish') {
    const mediaDir = `tmp/${epId}`;
    const shortMp4 = path.join(mediaDir, 'short.mp4');
    const longMp4 = path.join(mediaDir, 'long.mp4');
    const metrics = realReadJsonIfExists(path.join(episodeDir, 'video-metrics.json'));

    const g6Errors = [];
    let sMeta = null, lMeta = null;
    if (!fs.existsSync(shortMp4)) g6Errors.push(`missing ${shortMp4}`);
    else {
      sMeta = realProbeMedia(shortMp4);
      if (sMeta.width !== 1080 || sMeta.height !== 1920) g6Errors.push(`short res ${sMeta.width}x${sMeta.height} !== 1080x1920`);
      if (sMeta.duration_s < 36 || sMeta.duration_s > 45) g6Errors.push(`short dur=${sMeta.duration_s}s out of [36..45]`);
      if (sMeta.bitrate_bps < 6000000) g6Errors.push(`short bitrate=${sMeta.bitrate_bps} < 6000000`);
      if (sMeta.size_bytes > 64 * 1024 * 1024) g6Errors.push(`short size=${sMeta.size_bytes} > 64 MiB`);
    }
    if (!fs.existsSync(longMp4)) g6Errors.push(`missing ${longMp4}`);
    else {
      lMeta = realProbeMedia(longMp4);
      if (lMeta.width < 1920 || lMeta.height < 1080) g6Errors.push(`long res ${lMeta.width}x${lMeta.height} < 1920x1080`);
      if (lMeta.duration_s < 540) g6Errors.push(`long dur=${lMeta.duration_s}s < 540s`);
      if (lMeta.bitrate_bps < 8000000) g6Errors.push(`long bitrate=${lMeta.bitrate_bps} < 8000000`);
      if (lMeta.size_bytes > 1536 * 1024 * 1024) g6Errors.push(`long size=${lMeta.size_bytes} > 1536 MiB`);
    }
    gates.G6 = { pass: g6Errors.length === 0, errors: g6Errors, measured: { short: sMeta, long: lMeta } };

    const g7Errors = [];
    const g7Measured = {};
    for (const [lbl, meta, mp] of [['short', sMeta, shortMp4], ['long', lMeta, longMp4]]) {
      if (!meta) continue;
      try {
        const cuts = realCountHookSceneCuts(mp);
        g7Measured[lbl] = { cut_times: cuts, count_including_entry: cuts.length + 1 };
        if (cuts.length + 1 < 3) g7Errors.push(`${lbl} hook scene cuts ${cuts.length} + entry < 3 inside 3.15s`);
      } catch (err) {
        g7Errors.push(`${lbl} hook probe failed: ${String(err.message || err).slice(0, 160)}`);
      }
    }
    gates.G7 = { pass: g7Errors.length === 0, errors: g7Errors, measured: g7Measured };

    const g8Errors = [];
    if (!dryRun) {
      if (!metrics || !metrics.ok) g8Errors.push(`video-metrics.json missing or ok=false (${JSON.stringify(metrics?.failures || [])})`);
      if (Number(metrics?.short?.vmaf || 0) < 88) g8Errors.push(`short.vmaf=${metrics?.short?.vmaf} < 88`);
      if (Number(metrics?.long?.vmaf || 0) < 88) g8Errors.push(`long.vmaf=${metrics?.long?.vmaf} < 88`);
      if (Number(metrics?.short?.speech_prob_max ?? 1) >= 0.05) g8Errors.push(`short.speech_prob_max=${metrics?.short?.speech_prob_max} >= 0.05`);
      if (Number(metrics?.long?.speech_prob_max ?? 1) >= 0.05) g8Errors.push(`long.speech_prob_max=${metrics?.long?.speech_prob_max} >= 0.05`);
    }
    const g8Measured = {};
    for (const [lbl, mp] of [['short', shortMp4], ['long', longMp4]]) {
      if (fs.existsSync(mp)) {
        try {
          const ld = realMeasureLoudness(mp);
          g8Measured[lbl] = ld;
          if (ld.lufs < -15.5 || ld.lufs > -12.5) g8Errors.push(`${lbl} LUFS=${ld.lufs} out of [-15.5, -12.5]`);
          if (ld.true_peak_db > -1.0) g8Errors.push(`${lbl} true_peak=${ld.true_peak_db} > -1.0`);
        } catch (err) {
          g8Errors.push(`${lbl} loudness probe failed: ${String(err.message || err).slice(0, 160)}`);
        }
      }
    }
    gates.G8 = {
      pass: g8Errors.length === 0,
      errors: g8Errors,
      measured: g8Measured,
      metrics_summary: metrics ? {
        short: { vmaf: metrics.short?.vmaf, speech_prob_max: metrics.short?.speech_prob_max },
        long: { vmaf: metrics.long?.vmaf, speech_prob_max: metrics.long?.speech_prob_max }
      } : null
    };

    const g9Errors = [];
    if (sMeta && !realCheckBlackBorders(shortMp4, 1080, 1920)) g9Errors.push('short black border > 1%');
    if (lMeta && !realCheckBlackBorders(longMp4, 1920, 1080)) g9Errors.push('long black border > 1%');
    for (const cue of captionPlan?.cues || []) {
      if (cue.format === 'short' && (cue.y_band?.[0] < 1080 || cue.y_band?.[1] > 1320)) g9Errors.push('short caption y_band out of [1080..1320]');
      if (cue.format === 'long' && (cue.y_band?.[0] < 840 || cue.y_band?.[1] > 975)) g9Errors.push('long caption y_band out of [840..975]');
    }
    gates.G9 = { pass: g9Errors.length === 0, errors: g9Errors };

    const g10Errors = [];
    const pm = renderPlan?.platform_metadata || {};
    if ((pm.youtube_shorts?.title || '').length > 50) g10Errors.push('yt_shorts title > 50');
    if ((pm.youtube_long?.title || '').length > 58) g10Errors.push('yt_long title > 58');
    for (const p of ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee']) {
      const tr = realCheckThumbNonBlack(path.join(mediaDir, `thumb-${p}.jpg`));
      if (!tr.ok) g10Errors.push(`${p}: ${tr.reason}`);
    }
    gates.G10 = { pass: g10Errors.length === 0, errors: g10Errors };
    stageGates.push('G6', 'G7', 'G8', 'G9', 'G10');
  }

  const failed = stageGates.filter((g) => !gates[g]?.pass);
  const summary = { episode_dir: episodeDir, stage, passed_count: stageGates.length - failed.length, total_count: stageGates.length, all_pass: failed.length === 0, gates };
  const outFile = stage === 'pre-render' ? '04-pre-render-gates.json' : '05-pre-publish-proof.json';
  await fsp.mkdir(episodeDir, { recursive: true });
  await fsp.writeFile(path.join(episodeDir, outFile), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  if (!summary.all_pass) throw new Error(`ERR_VERIFY_PIPELINE_FAILED_${stage}: ${JSON.stringify(failed)}`);
  return summary;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (key === "help") { out.help = true; continue; }
    out[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = argv[i + 1];
    i += 1;
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { flags, positionals } = parseCliArgs(process.argv);
  const epArg = flags.episode || flags['episode-id'] || flags.dir || positionals[0];
  if (flags.help || !epArg) {
    console.log("usage: node scripts/gates/verify-pipeline.mjs --stage pre-render|pre-publish --episode <id_or_dir> [--briefing <json>] [--pool <json>] [--out <json>] [--now ISO]");
    process.exit(flags.help ? 0 : 2);
  }
  const stage = String(flags.stage || "pre-render");
  const legacy = Boolean(flags.briefing || flags.pool || flags.out || flags.now || flags.root);
  if (legacy) {
    const root = resolve(flags.root || ROOT_DEFAULT);
    const episodeDir = isAbsolute(epArg) ? epArg : resolve(root, epArg);
    const result = await runPipelineGate({
      stage,
      root,
      episodeDir,
      briefingPath: flags.briefing,
      poolPath: flags.pool,
      now: flags.now ? Date.parse(flags.now) : Date.now(),
    });
    const outPath = flags.out ? resolve(flags.out) : join(episodeDir, stage === "pre-render" ? "virality-pre-render.json" : "virality-pre-publish.json");
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`VIRALITY_GATE ${stage} ${result.episode}: ${result.gates_passed}/${result.gates_run} gates passed, ${result.failure_count} failure(s) -> ${outPath}`);
    for (const f of result.failures.slice(0, 25)) console.log(`  FAIL ${f}`);
    if (result.failures.length > 25) console.log(`  ... ${result.failures.length - 25} more failure(s) in ${outPath}`);
    process.exit(result.ok ? 0 : 1);
  }
  const res = await runVerifyPipeline({
    stage,
    episodeDir: resolveEpisodeDir(String(epArg)),
    dryRun: Boolean(flags['dry-run']),
  });
  console.log(JSON.stringify(res, null, 2));
}

export { checkG1, checkG2, checkG3, checkG4, checkG5, checkG6, checkG7, checkG8, checkG9, checkG10, realCountHookSceneCuts, realMeasureLoudness, realCheckBlackBorders };
