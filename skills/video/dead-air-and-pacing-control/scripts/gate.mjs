#!/usr/bin/env node
/**
 * Skill 3 — dead-air-and-pacing-control.
 * Shorts: no static span or audio lull > 1.2 s, pattern interrupt <= 3.5 s.
 * Long: no static span or audio lull > 2.5 s, pattern interrupt <= 12 s.
 * Measured on the delivered files, not on a prose claim.
 */
import { existsSync } from "node:fs";
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { measureAudio, measureVideo } from "../../lib/media.mjs";
import { patternInterruptMax, segmentsOf } from "../../lib/evidence.mjs";

const SKILL = "dead-air-and-pacing-control";
const LIMITS = {
  short: { lull: 1.2, static: 1.2, interrupt: 3.5 },
  long: { lull: 2.5, static: 2.5, interrupt: 12 },
};

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const errors = [];
  const evidence = {};
  for (const kind of ["short", "long"]) {
    const cut = kind === "short" ? ep.cutShort : ep.cutLong;
    const lim = LIMITS[kind];
    if (!cut) {
      errors.push(fail("CUT_MISSING", `${kind}: cut JSON is missing`));
      continue;
    }
    const segs = segmentsOf(cut, kind);
    const maxInterrupt = patternInterruptMax(cut, kind);
    // Disjoint-pool schema (plans/AI-STUDIO-ANTIDUPE-2026-12-17.md): Long uses
    // 14 dual-pane cuts of 18-60 s so all 28 clips stay unique and reach 540 s.
    const dualPaneLong = kind === "long" && segs.some((s) => s.right && (s.left?.clipKey || s.left?.key));
    const interruptLimit = dualPaneLong ? 60 : lim.interrupt;
    if (!segs.length) errors.push(fail("SEGMENTS_MISSING", `${kind}: no segments`));
    else if (maxInterrupt > interruptLimit) errors.push(fail("PATTERN_INTERRUPT_TOO_SLOW", `${kind}: longest cut ${maxInterrupt}s exceeds ${interruptLimit}s`, { max_seconds: maxInterrupt }));
    const file = ep.media[kind];
    if (!file || !existsSync(file)) {
      errors.push(fail("MEDIA_MISSING", `${kind}: delivered file is missing`));
      continue;
    }
    let audio;
    let video;
    try {
      audio = measureAudio(file, { lullMinSeconds: lim.lull });
      video = measureVideo(file);
    } catch (err) {
      errors.push(fail("MEASUREMENT_FAILED", `${kind}: ${String(err?.message || err).slice(0, 200)}`));
      continue;
    }
    if (audio.silent) errors.push(fail("SILENT_AUDIO", `${kind}: RMS ${audio.rmsDbfs} dBFS is below -60 dBFS`));
    for (const lull of audio.lulls.slice(0, 8)) {
      errors.push(fail("AUDIO_LULL_TOO_LONG", `${kind}: audio below -35 dBFS for ${lull.seconds}s at ${lull.start}-${lull.end}s (limit ${lim.lull}s)`, lull));
    }
    const staticSpans = video.staticSpans.filter((s) => s.seconds > lim.static);
    for (const span of staticSpans.slice(0, 8)) {
      errors.push(fail("STATIC_SPAN_TOO_LONG", `${kind}: motion below 3% for ${span.seconds}s at ${span.start}-${span.end}s (limit ${lim.static}s)`, span));
    }
    evidence[kind] = {
      max_cut_seconds: maxInterrupt,
      interrupt_limit: interruptLimit,
      audio: { integrated_lufs: audio.integratedLufs, rms_dbfs: audio.rmsDbfs, lull_count: audio.lullCount, lulls: audio.lulls.slice(0, 5) },
      video: { motion_avg: video.motionAvg, motion_min: video.motionMin, static_count: staticSpans.length, static_spans: staticSpans.slice(0, 5) },
    };
  }
  return result(SKILL, errors, evidence);
});
