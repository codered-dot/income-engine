#!/usr/bin/env node
/**
 * Deterministic synthetic smoke clip generator (AI Studio S5).
 *
 * S5 forbids real .mp4 binaries in git. Live FFmpeg filtergraph/encode smoke
 * tests instead generate a zero-byte-in-git synthetic clip with lavfi
 * testsrc2 + sine/anoisesrc into /tmp.
 *
 *   node scripts/evals/generate-smoke-clip.mjs --out /tmp/codered-smoke-clip.mp4 --seconds 2
 *   node scripts/evals/generate-smoke-clip.mjs --kind long --seconds 3
 *
 * Fail-closed: exits non-zero with a clear message if ffmpeg is absent or the
 * generated file is missing/empty.
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const DEFAULT_OUT = "/tmp/codered-smoke-clip.mp4";
export const DEFAULT_SECONDS = 2;
export const KIND_DIMS = Object.freeze({
  short: Object.freeze({ width: 1080, height: 1920, fps: 30 }),
  long: Object.freeze({ width: 1920, height: 1080, fps: 30 }),
});

export function findFfmpeg() {
  const candidates = [process.env.FFMPEG_BIN, process.env.FFMPEG, "/tmp/bin/ffmpeg", "/usr/bin/ffmpeg", "ffmpeg"].filter(Boolean);
  for (const bin of candidates) {
    const probe = spawnSync(bin, ["-hide_banner", "-version"], { encoding: "utf8", timeout: 15000 });
    if (probe.status === 0) return bin;
  }
  return null;
}

export function buildSmokeClipArgs({ outPath = DEFAULT_OUT, seconds = DEFAULT_SECONDS, kind = "short", fps = null, width = null, height = null } = {}) {
  const dims = KIND_DIMS[kind];
  if (!dims) throw new Error(`unknown kind ${kind}; expected short or long`);
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0 || s > 30) throw new Error(`seconds must be > 0 and <= 30, got ${seconds}`);
  const w = width ? Number(width) : dims.width;
  const h = height ? Number(height) : dims.height;
  const rate = fps ? Number(fps) : dims.fps;
  if (!Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(rate) || w <= 0 || h <= 0 || rate <= 0) throw new Error("invalid width/height/fps");
  const args = [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `testsrc2=size=${w}x${h}:rate=${rate}:duration=${s}`,
    "-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${s}`,
    "-f", "lavfi", "-i", `anoisesrc=color=pink:amplitude=0.05:sample_rate=48000:duration=${s}`,
    "-filter_complex", "[1:a][2:a]amix=inputs=2:duration=first[aout]",
    "-map", "0:v:0", "-map", "[aout]",
    "-t", String(s),
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-r", String(rate),
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart",
    outPath,
  ];
  return { args, width: w, height: h, fps: rate, seconds: s, kind };
}

export function generateSmokeClip(options = {}) {
  const outPath = resolve(options.outPath || DEFAULT_OUT);
  const ffmpeg = options.ffmpegBin || findFfmpeg();
  if (!ffmpeg) {
    return { ok: false, error: "FFMPEG_NOT_FOUND", message: "ffmpeg is missing; synthetic smoke clip generator fails closed (no download, no spend)" };
  }
  let plan;
  try {
    plan = buildSmokeClipArgs({ ...options, outPath });
  } catch (err) {
    return { ok: false, error: "INVALID_ARGS", message: String(err.message || err) };
  }
  mkdirSync(dirname(outPath), { recursive: true });
  const proc = spawnSync(ffmpeg, plan.args, { encoding: "utf8", timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  if (proc.status !== 0) {
    return { ok: false, error: "FFMPEG_FAILED", message: (proc.stderr || proc.stdout || "").slice(0, 600), exit: proc.status };
  }
  if (!existsSync(outPath) || statSync(outPath).size <= 0) {
    return { ok: false, error: "OUTPUT_MISSING", message: `ffmpeg returned 0 but ${outPath} is missing or empty` };
  }
  return { ok: true, outPath, bytes: statSync(outPath).size, ffmpeg, width: plan.width, height: plan.height, fps: plan.fps, seconds: plan.seconds, kind: plan.kind, command: [ffmpeg, ...plan.args] };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (key === "help") { out.help = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = value;
      i += 1;
    }
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("usage: node scripts/evals/generate-smoke-clip.mjs [--out /tmp/codered-smoke-clip.mp4] [--seconds 2] [--kind short|long] [--fps 30]");
    process.exit(0);
  }
  const res = generateSmokeClip({
    outPath: args.out || DEFAULT_OUT,
    seconds: args.seconds ? Number(args.seconds) : DEFAULT_SECONDS,
    kind: args.kind || "short",
    fps: args.fps ? Number(args.fps) : null,
  });
  if (!res.ok) {
    console.error(`SMOKE_CLIP_FAILED ${res.error}: ${res.message}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, outPath: res.outPath, bytes: res.bytes, kind: res.kind, width: res.width, height: res.height, fps: res.fps, seconds: res.seconds }));
}
