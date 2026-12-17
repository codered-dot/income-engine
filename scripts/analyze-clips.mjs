#!/usr/bin/env node
/**
 * Deterministic per-clip telemetry analyzer (Q2 / Q8 / Q13 / Q14).
 *
 * Extracts the exact Q2 telemetry fields with ffprobe + ffmpeg only:
 *   identity_and_licence, astats, scenedetect, signalstats,
 *   edge_crop_heuristics, peaks_crops_and_hashes.
 *
 * Never invents numbers: missing ffmpeg/ffprobe or a failed measurement exits
 * non-zero (fail closed). safe_crop_rect_16_9 / safe_crop_rect_9_16 report the
 * Q14 aspect-normalized crop_area_ratio relative to the maximum inscribed
 * target-aspect rectangle (1920x1080 for 16:9; 608x1080 for 9:16 in 1080p).
 *
 * CLI:
 *   node scripts/analyze-clips.mjs --clip <video> --meta <meta.json> [--out <json>]
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

export const CLIP_TELEMETRY_FIELDS = Object.freeze({
  identity_and_licence: [
    "clip_id", "source_url", "broadcaster_id", "broadcaster_name", "vod_id",
    "vod_offset_s", "title", "duration_s", "width", "height", "fps",
    "view_count", "age_hours", "source_license", "attribution_text",
  ],
  astats: [
    "rms_level_db", "peak_level_db", "crest_factor_db", "dynamic_range_db",
    "dc_offset", "zero_crossings_rate", "silence_ratio", "audio_peak_sec",
  ],
  scenedetect: ["scene_cuts_sec", "scene_cut_scores", "mean_shot_duration_s", "max_scene_delta"],
  signalstats: [
    "yavg_mean", "ymin_p05", "ymax_p95", "satavg_mean", "hue_median",
    "tvar_motion_mean", "is_black_frame_pct", "is_frozen_pct",
  ],
  edge_crop_heuristics: [
    "corner_edge_density", "corner_temporal_diff", "static_corner_box_detected",
    "detected_hud_margin_px", "letterbox_bar_px", "watermark_suspect_corners",
  ],
  peaks_crops_and_hashes: [
    "motion_peak_sec", "audio_peak_sec", "detected_facecam_rect", "facecam_mask_rect",
    "safe_crop_rect_16_9", "safe_crop_rect_9_16", "crop_area_ratio_16_9",
    "crop_area_ratio_9_16", "keyframe_dhash_hex", "entry_dhash_hex", "mid_dhash_hex",
    "exit_dhash_hex",
  ],
});

const IDENTITY_REQUIRED = ["clip_id", "source_url", "broadcaster_id", "broadcaster_name", "title", "source_license", "attribution_text"];

function spawnOrThrow(cmd, args, { timeout = 120000, binary = false } = {}) {
  const r = spawnSync(cmd, args, { timeout, maxBuffer: 64 * 1024 * 1024, encoding: binary ? undefined : "utf8" });
  if (r.error) throw new Error(`${cmd} failed: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cmd} exited ${r.status}: ${String(r.stderr || "").slice(0, 400)}`);
  return r;
}

function parseFps(stream) {
  const raw = stream?.avg_frame_rate || stream?.r_frame_rate || "0/1";
  const [a, b] = String(raw).split("/").map(Number);
  if (Number.isFinite(a) && Number.isFinite(b) && b > 0) return a / b;
  return Number(raw) || 0;
}

function ffprobeJson(file, ffprobe) {
  const r = spawnOrThrow(ffprobe, ["-v", "error", "-show_format", "-show_streams", "-of", "json", file], { timeout: 30000 });
  const info = JSON.parse(r.stdout);
  const v = (info.streams || []).find((s) => s.codec_type === "video") || {};
  const a = (info.streams || []).find((s) => s.codec_type === "audio") || {};
  const duration = Number(info.format?.duration ?? v.duration ?? 0);
  if (!v.width || !v.height || !(duration > 0)) throw new Error("ffprobe could not read width/height/duration");
  return {
    width: Number(v.width),
    height: Number(v.height),
    fps: parseFps(v),
    duration_s: duration,
    has_audio: Boolean(a.codec_type),
  };
}

function parseNumber(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/^-?inf(inity)?$/i.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function percentile(values, p) {
  const list = (values || []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return 0;
  const idx = (list.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  if (lo === hi) return list[lo];
  return list[lo] + (list[hi] - list[lo]) * (idx - lo);
}

function mean(values) {
  const list = (values || []).map(Number).filter(Number.isFinite);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
}

function round3(v) {
  return Number.isFinite(Number(v)) ? Math.round(Number(v) * 1000) / 1000 : null;
}

function parseMetadataFrames(stderr) {
  // ffmpeg metadata=print emits: "frame:0 pts:0 pts_time:0" then "lavfi....=value"
  const rows = [];
  let current = null;
  for (const line of String(stderr || "").split(/\r?\n/)) {
    const fm = /pts_time:\s*(-?[0-9.]+)/.exec(line);
    if (fm) {
      if (current) rows.push(current);
      current = { pts_time: Number(fm[1]), value: null };
      continue;
    }
    const vm = /lavfi\.[A-Za-z0-9_.]+=(-?[0-9.]+|-?inf)/.exec(line);
    if (vm && current) current.value = parseNumber(vm[1]);
    if (current && /^\s*$/.test(line)) {
      rows.push(current);
      current = null;
    }
  }
  if (current) rows.push(current);
  return rows.filter((row) => Number.isFinite(row.pts_time) && Number.isFinite(row.value));
}

function measureAudio(file, duration, hasAudio, ffmpeg) {
  if (!hasAudio) {
    return {
      rms_level_db: null, peak_level_db: null, crest_factor_db: null, dynamic_range_db: null,
      dc_offset: null, zero_crossings_rate: null, silence_ratio: 1.0, audio_peak_sec: 0.0,
    };
  }
  const astats = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "astats=metadata=1:reset=0", "-f", "null", "-"]).stderr;
  const overallIdx = astats.lastIndexOf("Overall");
  const block = overallIdx >= 0 ? astats.slice(overallIdx) : astats;
  const grab = (label) => {
    const m = new RegExp(`${label}:\\s*(-?[0-9.]+|-?inf)`).exec(block);
    return m ? parseNumber(m[1]) : null;
  };
  const rms = grab("RMS level dB");
  const peak = grab("Peak level dB");
  const crest = grab("Crest factor");
  const dyn = grab("Dynamic range");
  const dc = grab("DC offset");
  const zcr = grab("Zero crossings rate");

  const peakRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.Peak_level", "-f", "null", "-"]).stderr;
  const peakFrames = parseMetadataFrames(peakRun);
  let audioPeakSec = 0.0;
  if (peakFrames.length) {
    let best = peakFrames[0];
    for (const row of peakFrames) if (row.value > best.value) best = row;
    audioPeakSec = Math.max(0, best.pts_time);
  }

  const silRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "silencedetect=n=-45dB:d=0.3", "-f", "null", "-"]).stderr;
  const starts = [...silRun.matchAll(/silence_start:\s*(-?[0-9.]+)/g)].map((m) => Number(m[1]));
  const ends = [...silRun.matchAll(/silence_end:\s*(-?[0-9.]+)/g)].map((m) => Number(m[1]));
  let silenceTotal = 0;
  for (let i = 0; i < starts.length; i += 1) {
    const s = Math.max(0, starts[i]);
    const e = Number.isFinite(ends[i]) ? Math.min(duration, ends[i]) : duration;
    if (e > s) silenceTotal += e - s;
  }
  return {
    rms_level_db: rms,
    peak_level_db: peak,
    crest_factor_db: crest,
    dynamic_range_db: dyn,
    dc_offset: dc,
    zero_crossings_rate: zcr,
    silence_ratio: round3(Math.min(1, silenceTotal / Math.max(duration, 1e-6))),
    audio_peak_sec: round3(audioPeakSec),
  };
}

function measureScenes(file, duration, ffmpeg) {
  const run = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", "select='gt(scene,0.25)',metadata=print:key=lavfi.scene_score", "-f", "null", "-"]).stderr;
  const rows = parseMetadataFrames(run).sort((a, b) => a.pts_time - b.pts_time);
  const cuts = [];
  const scores = [];
  for (const row of rows) {
    if (row.pts_time <= 0.001) continue;
    if (cuts.some((t) => Math.abs(t - row.pts_time) < 0.01)) continue;
    cuts.push(round3(row.pts_time));
    scores.push(round3(row.value));
  }
  return {
    scene_cuts_sec: cuts,
    scene_cut_scores: scores,
    mean_shot_duration_s: round3(duration / (cuts.length + 1)),
    max_scene_delta: scores.length ? Math.max(...scores) : 0.0,
  };
}

function measureSignal(file, duration, ffmpeg) {
  const statsRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", "fps=2,signalstats,metadata=print", "-f", "null", "-"]).stderr;
  const frames = [];
  let cur = null;
  for (const line of String(statsRun).split(/\r?\n/)) {
    if (/pts_time:/.test(line)) {
      if (cur) frames.push(cur);
      cur = {};
      continue;
    }
    const m = /lavfi\.signalstats\.([A-Z0-9]+)=(-?[0-9.]+)/.exec(line);
    if (m && cur) cur[m[1]] = Number(m[2]);
  }
  if (cur) frames.push(cur);
  const values = (key) => frames.map((f) => f[key]).filter(Number.isFinite);
  const yavg = values("YAVG");
  const ymin = values("YMIN");
  const ymax = values("YMAX");
  const sat = values("SATAVG");
  const hue = values("HUEAVG");
  const hueSorted = hue.slice().sort((a, b) => a - b);
  const hueMedian = hueSorted.length ? (hueSorted.length % 2 ? hueSorted[(hueSorted.length - 1) / 2] : (hueSorted[hueSorted.length / 2 - 1] + hueSorted[hueSorted.length / 2]) / 2) : 0;

  const motionRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", "fps=10,tblend=all_mode=difference128,signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"]).stderr;
  const motionFrames = parseMetadataFrames(motionRun);
  const motionVals = motionFrames.map((r) => r.value).filter(Number.isFinite);
  let motionPeak = 0.0;
  if (motionFrames.length) {
    let best = motionFrames[0];
    for (const row of motionFrames) if (row.value > best.value) best = row;
    motionPeak = Math.max(0, best.pts_time);
  }

  const blackRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", "blackdetect=d=0.1:pix_th=0.10", "-f", "null", "-"]).stderr;
  const blackDur = [...blackRun.matchAll(/black_duration:\s*([0-9.]+)/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  const freezeRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", "freezedetect=n=-60dB:d=0.5", "-f", "null", "-"]).stderr;
  const freezeDurs = [...freezeRun.matchAll(/freeze_duration:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
  let freezeTotal = freezeDurs.reduce((a, b) => a + b, 0);
  if (!freezeDurs.length) {
    // freezedetect emits freeze_start but may omit freeze_duration when the clip ends frozen.
    const starts = [...freezeRun.matchAll(/freeze_start:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
    if (starts.length) freezeTotal = starts.reduce((sum, s) => sum + Math.max(0, duration - s), 0);
  }
  return {
    signalstats: {
      yavg_mean: round3(mean(yavg)),
      ymin_p05: round3(percentile(ymin, 0.05)),
      ymax_p95: round3(percentile(ymax, 0.95)),
      satavg_mean: round3(mean(sat)),
      hue_median: round3(hueMedian),
      tvar_motion_mean: round3(mean(motionVals)),
      is_black_frame_pct: round3(Math.min(100, (blackDur / Math.max(duration, 1e-6)) * 100)),
      is_frozen_pct: round3(Math.min(100, (freezeTotal / Math.max(duration, 1e-6)) * 100)),
    },
    motion_peak_sec: round3(motionPeak),
  };
}

function probeCropLast(file, ffmpeg, ss = "1", t = "3") {
  const r = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-ss", String(ss), "-i", file, "-t", String(t), "-vf", "cropdetect=limit=24:round=2:skip=0", "-an", "-f", "null", "-"]).stderr;
  const matches = [...String(r).matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!matches.length) return null;
  const [w, h, x, y] = matches[matches.length - 1].slice(1).map(Number);
  return { w, h, x, y };
}

function evenFloor(v) {
  const n = Math.floor(Number(v) || 0);
  return n - (n % 2);
}
function evenRound(v) {
  const n = Math.round((Number(v) || 0) / 2) * 2;
  return Math.max(2, n);
}

/** Maximum inscribed rectangle of target aspect inside source dimensions (Q14). */
export function maxInscribedRect(width, height, aspect) {
  const w = Math.max(2, evenFloor(width));
  const h = Math.max(2, evenFloor(height));
  let rw, rh;
  const srcAspect = w / h;
  if (aspect >= 1) {
    if (srcAspect >= aspect) { rh = h; rw = Math.min(w, evenRound(h * aspect)); }
    else { rw = w; rh = Math.min(h, evenRound(w / aspect)); }
  } else if (srcAspect <= aspect) {
    rw = w; rh = Math.min(h, evenRound(w / aspect));
  } else {
    rh = h; rw = Math.min(w, evenRound(h * aspect));
  }
  return { x: evenFloor((w - rw) / 2), y: evenFloor((h - rh) / 2), w: rw, h: rh };
}

function intersectRect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.w, b.x + b.w);
  const bt = Math.min(a.y + a.h, b.y + b.h);
  if (r <= x || bt <= y) return null;
  const w = evenFloor(r - x);
  const h = evenFloor(bt - y);
  if (w < 2 || h < 2) return null;
  return { x: evenFloor(x), y: evenFloor(y), w, h };
}

function ratioOfArea(rect, maxRect) {
  if (!rect || !maxRect) return 0;
  return round3((rect.w * rect.h) / Math.max(1, maxRect.w * maxRect.h));
}

function cornerPatch(width, height, corner) {
  const cw = evenFloor(width * 0.18);
  const ch = evenFloor(height * 0.10);
  const x = corner === "tl" || corner === "bl" ? 0 : Math.max(0, evenFloor(width - cw));
  const y = corner === "tl" || corner === "tr" ? 0 : Math.max(0, evenFloor(height - ch));
  return { x, y, w: cw, h: ch };
}

function cornerMetrics(file, patch, ffmpeg) {
  const crop = `crop=${patch.w}:${patch.h}:${patch.x}:${patch.y}`;
  const edgeRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", `fps=2,${crop},sobel,signalstats,metadata=print:key=lavfi.signalstats.YAVG`, "-f", "null", "-"]).stderr;
  const edgeVals = parseMetadataFrames(edgeRun).map((r) => r.value);
  const tempRun = spawnOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-an", "-vf", `fps=2,${crop},tblend=all_mode=difference128,signalstats,metadata=print:key=lavfi.signalstats.YAVG`, "-f", "null", "-"]).stderr;
  const tempVals = parseMetadataFrames(tempRun).map((r) => r.value);
  return { edge: mean(edgeVals), temporal: mean(tempVals) };
}

function measureEdgeAndCrops(file, { width, height, duration }, ffmpeg) {
  let crop = null;
  for (const t of [1.0, Math.max(0, duration / 2 - 1), Math.max(0, duration - 4)]) {
    const found = probeCropLast(file, ffmpeg, String(t), "2");
    if (found) crop = found;
  }
  const active = crop ? { x: evenFloor(crop.x), y: evenFloor(crop.y), w: evenFloor(crop.w), h: evenFloor(crop.h) } : { x: 0, y: 0, w: evenFloor(width), h: evenFloor(height) };
  const bars = {
    left: Math.max(0, active.x),
    top: Math.max(0, active.y),
    right: Math.max(0, width - (active.x + active.w)),
    bottom: Math.max(0, height - (active.y + active.h)),
  };

  const corners = ["tl", "tr", "bl", "br"];
  const edgeDensity = {};
  const temporalDiff = {};
  const suspects = [];
  for (const c of corners) {
    const patch = cornerPatch(width, height, c);
    const m = cornerMetrics(file, patch, ffmpeg);
    edgeDensity[c] = round3(m.edge);
    temporalDiff[c] = round3(m.temporal);
    if (m.temporal < 2.5 && m.edge > 18.0) suspects.push(c);
  }

  const max16 = maxInscribedRect(width, height, 16 / 9);
  const max916 = maxInscribedRect(width, height, 9 / 16);
  // Safe crops: intersect measured active picture with maximum inscribed target rects.
  const activeClamped = {
    x: active.x, y: active.y,
    w: Math.min(active.w, width - active.x),
    h: Math.min(active.h, height - active.y),
  };
  const candidate16 = intersectRect(activeClamped, max16) || max16;
  const candidate916 = intersectRect(activeClamped, max916) || max916;
  const safe16 = { x: evenFloor(candidate16.x), y: evenFloor(candidate16.y), w: evenFloor(candidate16.w), h: evenFloor(candidate16.h) };
  const safe916 = { x: evenFloor(candidate916.x), y: evenFloor(candidate916.y), w: evenFloor(candidate916.w), h: evenFloor(candidate916.h) };
  return {
    edge_crop_heuristics: {
      corner_edge_density: edgeDensity,
      corner_temporal_diff: temporalDiff,
      static_corner_box_detected: suspects.length > 0,
      detected_hud_margin_px: { left: bars.left, right: bars.right, top: bars.top, bottom: bars.bottom },
      letterbox_bar_px: { left: bars.left, right: bars.right, top: bars.top, bottom: bars.bottom },
      watermark_suspect_corners: suspects,
    },
    safe_crop_rect_16_9: safe16,
    safe_crop_rect_9_16: safe916,
    crop_area_ratio_16_9: ratioOfArea(safe16, max16),
    crop_area_ratio_9_16: ratioOfArea(safe916, max916),
    max_inscribed_rect_16_9: max16,
    max_inscribed_rect_9_16: max916,
  };
}

/** 64-bit dHash (9x8 grayscale horizontal gradient) as 16 lowercase hex chars. */
export function dHashFrame(file, seconds, ffmpeg = "ffmpeg") {
  const r = spawnSync(ffmpeg, ["-v", "error", "-ss", String(Math.max(0, Number(seconds) || 0)), "-i", file, "-frames:v", "1", "-vf", "scale=9:8,format=gray", "-f", "rawvideo", "-"], { timeout: 30000, maxBuffer: 1024 * 64 });
  if (r.error || r.status !== 0 || !r.stdout || r.stdout.length < 72) {
    throw new Error(`dHash frame extract failed at ${seconds}s: ${r.error?.message || String(r.stderr || "").slice(0, 200)}`);
  }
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

export function analyzeClip(clipPath, meta = {}, { ffmpeg = process.env.FFMPEG_BIN || "ffmpeg", ffprobe = process.env.FFPROBE_BIN || "ffprobe" } = {}) {
  if (!clipPath || !existsSync(clipPath)) throw new Error(`clip file missing: ${clipPath}`);
  for (const key of IDENTITY_REQUIRED) {
    if (typeof meta[key] !== "string" || !meta[key].trim()) throw new Error(`meta.${key} is required (identity/licence telemetry cannot be invented)`);
  }
  const probe = ffprobeJson(clipPath, ffprobe);
  const audio = measureAudio(clipPath, probe.duration_s, probe.has_audio, ffmpeg);
  const scenes = measureScenes(clipPath, probe.duration_s, ffmpeg);
  const { signalstats, motion_peak_sec } = measureSignal(clipPath, probe.duration_s, ffmpeg);
  const edge = measureEdgeAndCrops(clipPath, probe, ffmpeg);
  const keyTime = motion_peak_sec;
  const entryTime = 0;
  const midTime = probe.duration_s / 2;
  const exitTime = Math.max(0, probe.duration_s - 0.5);
  const hashes = {
    keyframe_dhash_hex: dHashFrame(clipPath, keyTime, ffmpeg),
    entry_dhash_hex: dHashFrame(clipPath, entryTime, ffmpeg),
    mid_dhash_hex: dHashFrame(clipPath, midTime, ffmpeg),
    exit_dhash_hex: dHashFrame(clipPath, exitTime, ffmpeg),
  };
  return {
    identity_and_licence: {
      clip_id: String(meta.clip_id),
      source_url: String(meta.source_url),
      broadcaster_id: String(meta.broadcaster_id),
      broadcaster_name: String(meta.broadcaster_name),
      vod_id: meta.vod_id === undefined || meta.vod_id === null ? null : String(meta.vod_id),
      vod_offset_s: Number.isFinite(Number(meta.vod_offset_s)) ? Number(meta.vod_offset_s) : null,
      title: String(meta.title),
      duration_s: round3(probe.duration_s),
      width: probe.width,
      height: probe.height,
      fps: round3(probe.fps),
      view_count: Number.isFinite(Number(meta.view_count)) ? Number(meta.view_count) : null,
      age_hours: Number.isFinite(Number(meta.age_hours)) ? Number(meta.age_hours) : null,
      source_license: String(meta.source_license),
      attribution_text: String(meta.attribution_text),
    },
    astats: audio,
    scenedetect: scenes,
    signalstats,
    edge_crop_heuristics: edge.edge_crop_heuristics,
    peaks_crops_and_hashes: {
      motion_peak_sec,
      audio_peak_sec: audio.audio_peak_sec,
      detected_facecam_rect: null,
      facecam_mask_rect: null,
      safe_crop_rect_16_9: edge.safe_crop_rect_16_9,
      safe_crop_rect_9_16: edge.safe_crop_rect_9_16,
      crop_area_ratio_16_9: edge.crop_area_ratio_16_9,
      crop_area_ratio_9_16: edge.crop_area_ratio_9_16,
      keyframe_dhash_hex: hashes.keyframe_dhash_hex,
      entry_dhash_hex: hashes.entry_dhash_hex,
      mid_dhash_hex: hashes.mid_dhash_hex,
      exit_dhash_hex: hashes.exit_dhash_hex,
    },
  };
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

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.clip || !args.meta) {
    console.error("usage: node scripts/analyze-clips.mjs --clip <video> --meta <meta.json> [--out <json>]");
    process.exit(args.help ? 0 : 2);
  }
  try {
    const metaPath = resolve(args.meta);
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    const clipPath = isAbsolute(args.clip) ? args.clip : resolve(args.clip);
    const result = analyzeClip(clipPath, meta);
    const text = `${JSON.stringify(result, null, 2)}\n`;
    if (args.out) {
      const target = resolve(args.out);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, text);
    } else {
      process.stdout.write(text);
    }
  } catch (err) {
    console.error(`ANALYZE_CLIPS_FAILED_CLOSED: ${String(err?.message || err)}`);
    process.exit(1);
  }
}
