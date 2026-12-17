#!/usr/bin/env node
/**
 * Skill 9 — anti-duplication-fingerprinting.
 * Perceptual video hash must be Hamming distance > 12 from the last 100
 * published clips; Short needs >= 85% distinct source clips (model answer
 * 2026-12-17; previous bar 40%); Long keeps >= 40% unique source time. Both
 * kinds need >= 40% unique source frames vs any prior upload on the channel.
 */
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fail, loadEpisode, readJson, result, runGate, SKILLS_ROOT } from "../../lib/gate.mjs";
import { hammingDistanceHex, videoPHash } from "../../lib/media.mjs";
import { clipKeysOf } from "../../lib/evidence.mjs";

const SKILL = "anti-duplication-fingerprinting";
const MIN_HAMMING = 12;
const MIN_UNIQUE = { short: 0.85, long: 0.4 };

function windowsOf(cut, kind) {
  const segs = kind === "short" ? cut?.segments || [] : [...(cut?.hook || []), ...(cut?.segments || [])];
  const out = [];
  for (const s of segs) {
    for (const side of ["left", "right"]) {
      const slot = s?.[side];
      const clip = slot?.clipKey || slot?.key;
      if (!clip) continue;
      const start = Number(slot.start ?? s.source_start);
      const end = Number(slot.end ?? s.source_end);
      if (Number.isFinite(start) && Number.isFinite(end)) out.push({ clip, start, end });
    }
    if (!s.left && !s.right) {
      for (const clip of clipKeysOf(s)) {
        if (Number.isFinite(Number(s.source_start)) && Number.isFinite(Number(s.source_end))) {
          out.push({ clip, start: Number(s.source_start), end: Number(s.source_end) });
        }
      }
    }
  }
  return out;
}

function overlapSeconds(a, b) {
  let overlap = 0;
  for (const x of a) {
    for (const y of b) {
      if (x.clip !== y.clip) continue;
      overlap += Math.max(0, Math.min(x.end, y.end) - Math.max(x.start, y.start));
    }
  }
  return overlap;
}

function totalSeconds(w) {
  return w.reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0);
}

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const root = resolve(SKILLS_ROOT, "..", "..");
  const priorPath = join(root, "loop", "fingerprints.json");
  const prior = readJson(priorPath, null);
  const priorRows = Array.isArray(prior?.items) ? prior.items.slice(-100) : Array.isArray(prior) ? prior.slice(-100) : [];
  const errors = [];
  const evidence = { prior_count: priorRows.length, fingerprints_file: "loop/fingerprints.json", kinds: {} };
  for (const kind of ["short", "long"]) {
    const cut = kind === "short" ? ep.cutShort : ep.cutLong;
    if (!cut) {
      errors.push(fail("CUT_MISSING", `${kind}: cut JSON is missing`));
      continue;
    }
    const segs = kind === "short" ? cut.segments || [] : [...(cut.hook || []), ...(cut.segments || [])];
    const distinct = new Set(segs.flatMap((s) => clipKeysOf(s))).size;
    const uniqueInternal = segs.length ? distinct / segs.length : 0;
    if (kind === "short" && uniqueInternal < MIN_UNIQUE.short) {
      errors.push(fail("UNIQUE_SOURCE_FRAMES_LOW", `${kind}: only ${distinct}/${segs.length} distinct source clips (${(uniqueInternal * 100).toFixed(1)}%), need ${(MIN_UNIQUE.short * 100).toFixed(0)}%`, { distinct, segments: segs.length }));
    }
    const windows = windowsOf(cut, kind);
    const totalSourceSeconds = totalSeconds(windows);
    const byClipTime = new Map();
    for (const w of windows) {
      if (!byClipTime.has(w.clip)) byClipTime.set(w.clip, []);
      byClipTime.get(w.clip).push([Math.min(w.start, w.end), Math.max(w.start, w.end)]);
    }
    let unionSourceSeconds = 0;
    for (const spans of byClipTime.values()) {
      spans.sort((a, b) => a[0] - b[0]);
      let curStart = null;
      let curEnd = null;
      for (const [a, b] of spans) {
        if (curStart === null || a > curEnd) {
          if (curStart !== null) unionSourceSeconds += curEnd - curStart;
          curStart = a;
          curEnd = b;
        } else {
          curEnd = Math.max(curEnd, b);
        }
      }
      if (curStart !== null) unionSourceSeconds += curEnd - curStart;
    }
    const uniqueSourceRatio = totalSourceSeconds > 0 ? unionSourceSeconds / totalSourceSeconds : 0;
    if (uniqueSourceRatio < MIN_UNIQUE[kind]) {
      errors.push(fail("UNIQUE_SOURCE_FRAMES_LOW", `${kind}: only ${(uniqueSourceRatio * 100).toFixed(1)}% unique source time across cuts (need ${(MIN_UNIQUE[kind] * 100).toFixed(0)}%)`, { unique_source_ratio: Number(uniqueSourceRatio.toFixed(3)), distinct, segments: segs.length }));
    }
    const file = ep.media[kind];
    if (!file || !existsSync(file)) {
      errors.push(fail("MEDIA_MISSING", `${kind}: delivered file is missing`));
      continue;
    }
    let phash;
    try {
      phash = cut.fingerprint?.hash || videoPHash(file).hash;
    } catch (err) {
      errors.push(fail("PHASH_FAILED", `${kind}: ${String(err?.message || err).slice(0, 200)}`));
      continue;
    }
    if (!phash) errors.push(fail("PHASH_MISSING", `${kind}: no perceptual hash`));
    const sameKind = priorRows.filter((r) => r.kind === kind || !r.kind);
    let nearest = null;
    for (const old of sameKind) {
      const d = hammingDistanceHex(phash, old.hash);
      if (d === null) continue;
      if (!nearest || d < nearest.distance) nearest = { distance: d, episode: old.episode || null, hash: old.hash };
      if (d <= MIN_HAMMING) errors.push(fail("PHASH_TOO_CLOSE", `${kind}: Hamming distance ${d} <= ${MIN_HAMMING} vs ${old.episode || "prior upload"}`, { distance: d, prior_episode: old.episode || null }));
      const priorWindows = Array.isArray(old.source_windows) ? old.source_windows : [];
      const total = totalSeconds(windows);
      if (total > 0 && priorWindows.length) {
        const overlap = overlapSeconds(windows, priorWindows);
        const uniqueRatio = Math.max(0, 1 - overlap / total);
        if (uniqueRatio < MIN_UNIQUE[kind]) errors.push(fail("SOURCE_FRAME_OVERLAP", `${kind}: only ${(uniqueRatio * 100).toFixed(1)}% unique source frames vs ${old.episode || "prior upload"}`, { unique_ratio: Number(uniqueRatio.toFixed(3)), prior_episode: old.episode || null }));
      }
    }
    evidence.kinds[kind] = {
      hash: phash, bits: String(phash).length * 4, nearest_hamming: nearest,
      distinct_source_clips: distinct, source_segments: segs.length, internal_unique_ratio: Number(uniqueInternal.toFixed(3)),
    };
  }
  return result(SKILL, errors, evidence);
});
