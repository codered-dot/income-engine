/**
 * Deterministic media measurements for the VIDEO gates.
 *
 * Loudness and true peak come from FFmpeg's EBU R128 scanner. Clipping and
 * audio lulls come from decoded 16 kHz mono PCM. Motion, active pixels and
 * static spans come from decoded 64x36 gray frames at 4 fps. Perceptual hashes
 * come from 9x8 gray frames (dHash, 64 bits per sampled frame).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { ffmpegBin, ffprobeBin, run } from "./gate.mjs";

export function probe(file) {
  const raw = run(ffprobeBin(), [
    "-v", "error", "-show_entries",
    "format=duration,size,bit_rate:stream=index,codec_type,codec_name,width,height,r_frame_rate,channels,sample_rate",
    "-of", "json", file,
  ]);
  const j = JSON.parse(raw);
  const v = (j.streams || []).find((s) => s.codec_type === "video") || {};
  const a = (j.streams || []).find((s) => s.codec_type === "audio") || {};
  return {
    seconds: Number(j.format?.duration || 0),
    bytes: Number(j.format?.size || 0),
    bitRate: Number(j.format?.bit_rate || 0),
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    videoCodec: v.codec_name || null,
    audioCodec: a.codec_name || null,
    channels: Number(a.channels || 0),
    sampleRate: Number(a.sample_rate || 0),
  };
}

export function measureLoudness(file) {
  const r = spawnSync(ffmpegBin(), ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"], {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  });
  const text = `${r.stdout || ""}\n${r.stderr || ""}`;
  const summary = text.slice(Math.max(0, text.lastIndexOf("Summary:")));
  const grab = (re) => {
    const m = summary.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    integratedLufs: grab(/I:\s*(-?[\d.]+)\s*LUFS/),
    lra: grab(/LRA:\s*(-?[\d.]+)\s*LU/),
    truePeakDbfs: grab(/Peak:\s*(-?[\d.]+)\s*dBFS/),
  };
}

export function decodePcm(file, rate = 16000) {
  return execFileSync(ffmpegBin(), ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", String(rate), "-"], {
    maxBuffer: 1024 * 1024 * 1024,
  });
}

export function measureAudio(file, { lullThresholdDb = -35, lullMinSeconds = 1.2 } = {}) {
  const loud = measureLoudness(file);
  const buf = decodePcm(file, 16000);
  const n = Math.floor(buf.length / 2);
  const step = 1600; // 0.1 s
  let clipped = 0;
  let sumSq = 0;
  const rms = [];
  for (let i = 0; i < n; i += step) {
    let s = 0;
    let c = 0;
    for (let k = 0; k < step && i + k < n; k += 1) {
      const v = buf.readInt16LE((i + k) * 2);
      if (Math.abs(v) >= 32767) clipped += 1;
      s += v * v;
      c += 1;
    }
    sumSq += s;
    rms.push(Math.sqrt(s / Math.max(1, c)) / 32768);
  }
  const rmsDbfs = n ? 20 * Math.log10(Math.max(Math.sqrt(sumSq / n) / 32768, 1e-9)) : -120;
  const lulls = [];
  let start = null;
  for (let i = 0; i < rms.length; i += 1) {
    const db = 20 * Math.log10(Math.max(rms[i], 1e-9));
    if (db < lullThresholdDb) {
      if (start === null) start = i;
    } else if (start !== null) {
      const seconds = (i - start) / 10;
      if (seconds > lullMinSeconds) lulls.push({ start: Number((start / 10).toFixed(2)), end: Number((i / 10).toFixed(2)), seconds: Number(seconds.toFixed(2)) });
      start = null;
    }
  }
  if (start !== null) {
    const seconds = (rms.length - start) / 10;
    if (seconds > lullMinSeconds) lulls.push({ start: Number((start / 10).toFixed(2)), end: Number((rms.length / 10).toFixed(2)), seconds: Number(seconds.toFixed(2)) });
  }
  return {
    ...loud,
    clippedSamples: clipped,
    rmsDbfs: Number(rmsDbfs.toFixed(2)),
    silent: rmsDbfs < -60,
    lulls,
    lullCount: lulls.length,
    lullThresholdDb,
    lullMinSeconds,
  };
}

export function measureVideo(file, { fps = 4, width = 64, height = 36, motionThreshold = 0.03, activeLuma = 12 } = {}) {
  const raw = execFileSync(ffmpegBin(), [
    "-v", "error", "-i", file, "-vf", `fps=${fps},scale=${width}:${height},format=gray`, "-f", "rawvideo", "-",
  ], { maxBuffer: 1024 * 1024 * 1024 });
  const size = width * height;
  const frames = Math.floor(raw.length / size);
  const deltas = [];
  const active = [];
  let prev = null;
  for (let f = 0; f < frames; f += 1) {
    const fr = raw.subarray(f * size, (f + 1) * size);
    let act = 0;
    for (let i = 0; i < size; i += 1) if (fr[i] > activeLuma) act += 1;
    active.push(act / size);
    if (prev) {
      let changed = 0;
      for (let i = 0; i < size; i += 1) if (Math.abs(fr[i] - prev[i]) > 8) changed += 1;
      deltas.push(changed / size);
    }
    prev = fr;
  }
  const spans = [];
  let start = null;
  for (let i = 0; i < deltas.length; i += 1) {
    if (deltas[i] < motionThreshold) {
      if (start === null) start = i;
    } else if (start !== null) {
      spans.push({ start: Number((start / fps).toFixed(2)), end: Number((i / fps).toFixed(2)), seconds: Number(((i - start) / fps).toFixed(2)) });
      start = null;
    }
  }
  if (start !== null) {
    spans.push({ start: Number((start / fps).toFixed(2)), end: Number((deltas.length / fps).toFixed(2)), seconds: Number(((deltas.length - start) / fps).toFixed(2)) });
  }
  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  return {
    frames,
    fps,
    activeAvg: Number(avg(active).toFixed(4)),
    activeMin: Number((active.length ? Math.min(...active) : 0).toFixed(4)),
    motionAvg: Number(avg(deltas).toFixed(4)),
    motionMin: Number((deltas.length ? Math.min(...deltas) : 0).toFixed(4)),
    staticSpans: spans.filter((s) => s.seconds > 1.2),
    staticCount: spans.filter((s) => s.seconds > 1.2).length,
  };
}

export function measureThumbnail(file) {
  const info = probe(file);
  const raw = execFileSync(ffmpegBin(), [
    "-v", "error", "-i", file, "-vf", "scale=168:94:force_original_aspect_ratio=decrease,pad=168:94:(ow-iw)/2:(oh-ih)/2:black,format=gray", "-f", "rawvideo", "-",
  ], { maxBuffer: 16 * 1024 * 1024 });
  let sum = 0;
  for (let i = 0; i < raw.length; i += 1) sum += raw[i];
  const mean = raw.length ? sum / raw.length : 0;
  let sq = 0;
  for (let i = 0; i < raw.length; i += 1) sq += (raw[i] - mean) ** 2;
  const variance = raw.length ? sq / raw.length : 0;
  return {
    width: info.width,
    height: info.height,
    bytes: info.bytes,
    legibleAt168x94: { meanLuma: Number(mean.toFixed(2)), variance: Number(variance.toFixed(2)), ok: variance >= 180 },
  };
}

/** 9x8 dHash of one gray frame, returned as 16 hex chars. */
function dHash64(gray, w = 9, h = 8) {
  let bits = "";
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w - 1; x += 1) bits += gray[y * w + x] > gray[y * w + x + 1] ? "1" : "0";
  }
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

/** Perceptual video hash: three 9x8 dHashes at 20%, 50%, 80% (192 bits). */
export function videoPHash(file) {
  const info = probe(file);
  const seconds = Math.max(0.2, info.seconds || 1);
  const times = [0.2, 0.5, 0.8].map((f) => Number((seconds * f).toFixed(3)));
  const parts = [];
  for (const at of times) {
    const raw = execFileSync(ffmpegBin(), [
      "-v", "error", "-ss", String(at), "-i", file, "-frames:v", "1", "-vf", "scale=9:8:flags=area,format=gray", "-f", "rawvideo", "-",
    ], { maxBuffer: 1024 * 1024 });
    if (raw.length < 72) throw new Error(`pHash frame unreadable at ${at}s`);
    parts.push(dHash64(raw));
  }
  return { hash: parts.join(""), bits: 192, times };
}

export function hammingDistanceHex(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (!x || !y || x.length !== y.length) return null;
  let dist = 0;
  for (let i = 0; i < x.length; i += 1) {
    let v = parseInt(x[i], 16) ^ parseInt(y[i], 16);
    while (v) {
      dist += v & 1;
      v >>= 1;
    }
  }
  return dist;
}

export function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}
