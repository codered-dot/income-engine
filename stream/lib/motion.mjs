// Motion / dead-air screening used before a cut is rendered.
// Samples a source window with the same 4 fps, 64x36 gray, 3% changed-pixel
// rule as skills/video/lib/media.mjs measureVideo, so the planner can refuse
// static source windows before spending time on a full render.
import { execFileSync } from "node:child_process";

export const MOTION_SCAN = Object.freeze({
  fps: 4,
  width: 64,
  height: 36,
  motionThreshold: 0.03,
  // Source-window limits are stricter than the delivered-file gate limits
  // (Short 1.2 s, Long 2.0 s): the edit's zoom/pan can only shorten a static
  // span, never create motion that is not in the footage.
  shortStaticLimitSec: 0.95,
  longStaticLimitSec: 1.6,
  safeWindowLimitSec: Object.freeze({ short: 0.85, long: 1.45 }),
});

export function motionDeltasFromRaw(raw, { fps = MOTION_SCAN.fps, width = MOTION_SCAN.width, height = MOTION_SCAN.height } = {}) {
  const size = width * height;
  const frames = Math.floor(raw.length / size);
  const deltas = [];
  let prev = null;
  for (let f = 0; f < frames; f += 1) {
    const fr = raw.subarray(f * size, (f + 1) * size);
    if (prev) {
      let changed = 0;
      for (let i = 0; i < size; i += 1) if (Math.abs(fr[i] - prev[i]) > 8) changed += 1;
      deltas.push(changed / size);
    }
    prev = fr;
  }
  return { deltas, frames };
}

export function staticSpansFromDeltas(deltas, { fps = MOTION_SCAN.fps, motionThreshold = MOTION_SCAN.motionThreshold } = {}) {
  const spans = [];
  let start = null;
  for (let i = 0; i <= deltas.length; i += 1) {
    const low = i < deltas.length && deltas[i] < motionThreshold;
    if (low) {
      if (start === null) start = i;
    } else if (start !== null) {
      const seconds = Number(((i - start) / fps).toFixed(2));
      if (seconds >= 0.5) {
        spans.push({
          start: Number((start / fps).toFixed(2)),
          end: Number((i / fps).toFixed(2)),
          seconds,
        });
      }
      start = null;
    }
  }
  return spans;
}

function scanRaw(file, startSec, spanSec, { ffmpeg, ...opts }) {
  const { fps, width, height } = { ...MOTION_SCAN, ...opts };
  const args = ["-v", "error"];
  if (Number(startSec) > 0.05) args.push("-ss", String(Math.max(0, Number(startSec) - 0.05)));
  args.push(
    "-t", String(Number(spanSec) + 0.15),
    "-i", file,
    "-vf", `fps=${fps},scale=${width}:${height},format=gray`,
    "-f", "rawvideo", "-",
  );
  return execFileSync(ffmpeg, args, { maxBuffer: 512 * 1024 * 1024 });
}

/** Static spans measured over one source window (seconds relative to window start). */
export function scanWindowStatic(file, startSec, spanSec, { ffmpeg, ...opts } = {}) {
  const raw = scanRaw(file, startSec, spanSec, { ffmpeg, ...opts });
  const { deltas, frames } = motionDeltasFromRaw(raw, opts);
  const spans = staticSpansFromDeltas(deltas, opts);
  const maxStaticSec = Number(Math.max(0, ...spans.map((s) => s.seconds), 0).toFixed(2));
  return { frames, spans, maxStaticSec };
}

/** Static spans measured over the whole source clip (seconds from clip start). */
export function scanClipStaticSpans(file, durationSec, { ffmpeg, ...opts } = {}) {
  const raw = scanRaw(file, 0, Number(durationSec), { ffmpeg, ...opts });
  const { deltas } = motionDeltasFromRaw(raw, opts);
  return staticSpansFromDeltas(deltas, opts);
}

/** Intersect static spans with [startSec, endSec] and return the longest overlap. */
export function maxStaticInWindow(spans, startSec, endSec) {
  let max = 0;
  for (const sp of spans || []) {
    const s = Number(sp.start);
    const e = Number(sp.end);
    const overlap = Math.min(endSec, e) - Math.max(startSec, s);
    if (overlap > max) max = overlap;
  }
  return Number(max.toFixed(3));
}

/** Find a safe start inside [usableStartMs, usableEndMs - spanMs]; closest to the preferred centre. */
export function findSafeWindowStart(spans, usableStartMs, usableEndMs, spanMs, kind, preferredCenterMs) {
  const limit = MOTION_SCAN.safeWindowLimitSec[kind] ?? MOTION_SCAN.safeWindowLimitSec.short;
  const minStart = Math.round(usableStartMs);
  const maxStart = Math.round(usableEndMs - spanMs);
  if (maxStart < minStart) return null;
  let best = null;
  for (let startMs = minStart; startMs <= maxStart; startMs += 250) {
    const max = maxStaticInWindow(spans, startMs / 1000, (startMs + spanMs) / 1000);
    const distance = Math.abs(startMs + spanMs / 2 - preferredCenterMs);
    if (max <= limit && (!best || max < best.max - 1e-9 || (Math.abs(max - best.max) <= 1e-9 && distance < best.distance))) {
      best = { startMs, endMs: startMs + spanMs, max, distance };
    }
  }
  return best;
}
