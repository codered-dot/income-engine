// stream/guard.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const EXIT_CODES = Object.freeze({
  PASS: 0,
  INVARIANT_VIOLATION: 2,
  INPUT_OR_SCHEMA_ERROR: 3,
  RENDER_STALE_OR_MISSING: 4,
});

export const DEFAULTS = Object.freeze({
  episodesDir: 'stream/episodes',
  historyPath: 'stream/history/used-clips.json',
  toleranceSec: 0.5,
  vodToleranceSec: 2.0,
  shortMinDurationSec: 36.0,
  shortMaxDurationSec: 45.0,
  shortExpectedSegments: 22,
  shortMinSegments: 19,
  shortMaxSegments: 22,
  shortMaxCutSec: 3.5,
  shortDualPane: false,
  hookMinSec: 2.7,
  hookMaxSec: 3.3,
  hookCutCount: 3,
  longMinDurationSec: 555.0,
  longMaxDurationSec: 600.0,
  longMinSegments: 47,
  longMaxSegments: 54,
  longMaxCutSec: 12.0,
  longMinDistinctSources: 22,
  longMaxCutsPerSource: 8,
  minSpeed: 0.90,
  maxSpeed: 1.35,
  maxSyncDriftSec: 0.10,
});

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function sha256File(filePath) {
  return sha256Buffer(fs.readFileSync(filePath));
}

function readJsonStrict(filePath) {
  const raw = fs.readFileSync(filePath);
  const parsed = JSON.parse(raw.toString('utf8'));
  return { parsed, sha256: sha256Buffer(raw) };
}

function asFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function nonEmptyStr(v) {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

/**
 * Extracts normalized manifest keys & metadata from top-level `clips` / `sources` / `pool`.
 * Supports plain object `{ [clipKey]: meta }` or array `[{ clipKey|key|id, ... }]`.
 */
export function extractManifestClips(cutDoc) {
  const map = new Map();
  const raw = cutDoc?.clips ?? cutDoc?.sources ?? null;
  if (!raw) return { present: false, map };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) {
        map.set(item.trim(), {});
      } else if (item && typeof item === 'object') {
        const key = nonEmptyStr(item.clipKey ?? item.key ?? item.id ?? item.slug);
        if (key) map.set(key, item);
      }
    }
    return { present: true, map };
  }

  if (typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      const key = nonEmptyStr(k);
      if (key) map.set(key, v && typeof v === 'object' ? v : {});
    }
    return { present: true, map };
  }

  return { present: true, invalid: true, map };
}

function parseSlotSide(seg, side, manifestMap) {
  const val = seg?.[side];
  const altKey = seg?.[`${side}Key`] ?? seg?.[`${side}Clip`] ?? seg?.[`${side}ClipKey`];
  if ((val === null || val === undefined) && !altKey) return null;

  let clipKey = null;
  let obj = null;

  if (typeof val === 'string') {
    clipKey = nonEmptyStr(val);
  } else if (val && typeof val === 'object') {
    obj = val;
    clipKey = nonEmptyStr(val.clipKey ?? val.key ?? val.id ?? val.slug);
  } else if (typeof altKey === 'string') {
    clipKey = nonEmptyStr(altKey);
  }

  if (!clipKey) return { malformed: true, side };

  const meta = manifestMap.get(clipKey) || {};
  const segStart = asFiniteNum(seg?.start ?? seg?.startSec);
  const segEnd = asFiniteNum(seg?.end ?? seg?.endSec);
  const segDur = asFiniteNum(seg?.duration ?? seg?.durationSec ?? seg?.outDurationSec);

  const start = asFiniteNum(
    obj?.start ?? obj?.startSec ?? seg?.[`${side}Start`] ?? seg?.[`${side}StartSec`] ?? segStart
  );
  let end = asFiniteNum(
    obj?.end ?? obj?.endSec ?? seg?.[`${side}End`] ?? seg?.[`${side}EndSec`] ?? segEnd
  );
  const speed = asFiniteNum(obj?.speed ?? seg?.[`${side}Speed`] ?? seg?.speed) ?? 1.0;

  if (start !== null && end === null && segDur !== null) {
    end = Number((start + segDur * speed).toFixed(4));
  }

  const outDurSec =
    start !== null && end !== null && end > start && speed > 0
      ? (end - start) / speed
      : segDur;

  const sha256 = nonEmptyStr(obj?.sha256 ?? meta?.sha256);
  const vodId = nonEmptyStr(obj?.vodId ?? meta?.vodId ?? meta?.video_id);
  const vodOffsetSec = asFiniteNum(obj?.vodOffsetSec ?? meta?.vodOffsetSec ?? meta?.vod_offset);
  const sourceDurSec = asFiniteNum(obj?.sourceDurationSec ?? meta?.durationSec ?? meta?.duration);

  return {
    malformed: false,
    side,
    clipKey,
    start,
    end,
    speed,
    outDurSec,
    sha256,
    vodId,
    vodOffsetSec,
    sourceDurSec,
  };
}

/**
 * Extracts normalized slot references for any segment shape (left/right or single clip).
 */
export function extractSegmentSlots(seg, manifestMap) {
  if (!seg || typeof seg !== 'object') return { malformed: true, slots: [] };

  const left = parseSlotSide(seg, 'left', manifestMap);
  const right = parseSlotSide(seg, 'right', manifestMap);
  if (left || right) {
    const slots = [left, right].filter(Boolean);
    return { malformed: slots.some((s) => s.malformed), slots };
  }

  // Fallback for single-clip schema `{ clipKey | clip, start, end }`
  const singleKey = nonEmptyStr(seg.clipKey ?? seg.clip ?? seg.key ?? seg.id);
  if (!singleKey) return { malformed: true, slots: [] };

  const meta = manifestMap.get(singleKey) || {};
  const start = asFiniteNum(seg.start ?? seg.startSec);
  const speed = asFiniteNum(seg.speed) ?? 1.0;
  const segDur = asFiniteNum(seg.duration ?? seg.durationSec ?? seg.outDurationSec);
  let end = asFiniteNum(seg.end ?? seg.endSec);
  if (start !== null && end === null && segDur !== null) {
    end = Number((start + segDur * speed).toFixed(4));
  }
  const outDurSec =
    start !== null && end !== null && end > start && speed > 0
      ? (end - start) / speed
      : segDur;

  return {
    malformed: false,
    slots: [
      {
        malformed: false,
        side: 'single',
        clipKey: singleKey,
        start,
        end,
        speed,
        outDurSec,
        sha256: nonEmptyStr(seg.sha256 ?? meta?.sha256),
        vodId: nonEmptyStr(seg.vodId ?? meta?.vodId ?? meta?.video_id),
        vodOffsetSec: asFiniteNum(seg.vodOffsetSec ?? meta?.vodOffsetSec ?? meta?.vod_offset),
        sourceDurSec: asFiniteNum(seg.sourceDurationSec ?? meta?.durationSec ?? meta?.duration),
      },
    ],
  };
}

/**
 * Interval overlap test with tolerance:
 * Returns positive overlapSec if overlapping, or negative gap if disjoint.
 * Collision iff overlapSec > -toleranceSec.
 */
export function intervalOverlapSec(s1, e1, s2, e2) {
  return Math.min(e1, e2) - Math.max(s1, s2);
}

function intervalsCollide(s1, e1, s2, e2, toleranceSec) {
  if (s1 === null || e1 === null || s2 === null || e2 === null) {
    // Missing boundaries fail closed as collision if same source identity
    return { collides: true, overlapSec: null };
  }
  const ov = intervalOverlapSec(s1, e1, s2, e2);
  return { collides: ov > -toleranceSec, overlapSec: Number(ov.toFixed(4)) };
}

function vodSpan(slot) {
  if (!slot.vodId || slot.vodOffsetSec === null || slot.start === null || slot.end === null) {
    return null;
  }
  return {
    vodId: slot.vodId,
    start: slot.vodOffsetSec + slot.start,
    end: slot.vodOffsetSec + slot.end,
  };
}

function parseCutVideo(videoName, cutDoc, options, violations) {
  if (!cutDoc || typeof cutDoc !== 'object' || !Array.isArray(cutDoc.segments) || cutDoc.segments.length === 0) {
    violations.push({
      code: 'SCHEMA_INVALID',
      severity: 'FATAL',
      video: videoName,
      segmentIndex: null,
      slot: null,
      clipKey: null,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: options.toleranceSec,
      message: `${videoName} cut file must contain a non-empty segments array.`,
      detail: {},
    });
    return { slots: [], manifestKeys: new Set(), segmentKeys: new Set(), totalDurationSec: 0, segmentCount: 0 };
  }

  const manifest = extractManifestClips(cutDoc);
  if (manifest.invalid) {
    violations.push({
      code: 'SCHEMA_INVALID',
      severity: 'FATAL',
      video: videoName,
      segmentIndex: null,
      slot: null,
      clipKey: null,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: options.toleranceSec,
      message: `${videoName} top-level clips manifest has invalid type.`,
      detail: {},
    });
  }

  const slots = [];
  const segmentKeys = new Set();
  let totalDurationSec = 0;

  cutDoc.segments.forEach((seg, segIdx) => {
    const parsed = extractSegmentSlots(seg, manifest.map);
    if (parsed.malformed || parsed.slots.length === 0) {
      violations.push({
        code: 'SCHEMA_INVALID',
        severity: 'FATAL',
        video: videoName,
        segmentIndex: segIdx,
        slot: null,
        clipKey: null,
        relatedVideo: null,
        relatedEpisode: null,
        relatedSegmentIndex: null,
        overlapSec: null,
        toleranceSec: options.toleranceSec,
        message: `${videoName} segment[${segIdx}] has missing or malformed clip key(s).`,
        detail: {},
      });
      return;
    }

    // Check left === right within same segment
    if (parsed.slots.length === 2 && parsed.slots[0].clipKey === parsed.slots[1].clipKey) {
      violations.push({
        code: 'CLIP_DUPLICATED_IN_SEGMENT',
        severity: 'FATAL',
        video: videoName,
        segmentIndex: segIdx,
        slot: 'left/right',
        clipKey: parsed.slots[0].clipKey,
        relatedVideo: videoName,
        relatedEpisode: null,
        relatedSegmentIndex: segIdx,
        overlapSec: null,
        toleranceSec: options.toleranceSec,
        message: `${videoName} segment[${segIdx}] uses the same clip "${parsed.slots[0].clipKey}" on both left and right.`,
        detail: {},
      });
    }

    // Check left/right output duration synchronization
    if (
      parsed.slots.length === 2 &&
      parsed.slots[0].outDurSec !== null &&
      parsed.slots[1].outDurSec !== null &&
      Math.abs(parsed.slots[0].outDurSec - parsed.slots[1].outDurSec) > options.maxSyncDriftSec
    ) {
      violations.push({
        code: 'SEGMENT_DURATION_DESYNC',
        severity: 'FATAL',
        video: videoName,
        segmentIndex: segIdx,
        slot: 'left/right',
        clipKey: parsed.slots[0].clipKey,
        relatedVideo: videoName,
        relatedEpisode: null,
        relatedSegmentIndex: segIdx,
        overlapSec: null,
        toleranceSec: options.maxSyncDriftSec,
        message: `${videoName} segment[${segIdx}] left/right output durations diverge (${parsed.slots[0].outDurSec.toFixed(3)}s vs ${parsed.slots[1].outDurSec.toFixed(3)}s).`,
        detail: { leftOutSec: parsed.slots[0].outDurSec, rightOutSec: parsed.slots[1].outDurSec },
      });
    }

    const segOutDur = parsed.slots[0]?.outDurSec ?? 0;
    totalDurationSec += segOutDur;

    for (const s of parsed.slots) {
      segmentKeys.add(s.clipKey);
      if (s.start === null || s.end === null || s.end <= s.start) {
        violations.push({
          code: 'SCHEMA_INVALID',
          severity: 'FATAL',
          video: videoName,
          segmentIndex: segIdx,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: null,
          relatedEpisode: null,
          relatedSegmentIndex: null,
          overlapSec: null,
          toleranceSec: options.toleranceSec,
          message: `${videoName} segment[${segIdx}].${s.side} has invalid [start, end] (${s.start}, ${s.end}).`,
          detail: {},
        });
      }
      if (s.speed < options.minSpeed || s.speed > options.maxSpeed) {
        violations.push({
          code: 'SPEED_OUT_OF_BOUNDS',
          severity: 'FATAL',
          video: videoName,
          segmentIndex: segIdx,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: null,
          relatedEpisode: null,
          relatedSegmentIndex: null,
          overlapSec: null,
          toleranceSec: null,
          message: `${videoName} segment[${segIdx}].${s.side} speed ${s.speed} outside [${options.minSpeed}, ${options.maxSpeed}].`,
          detail: { speed: s.speed },
        });
      }
      if (s.sourceDurSec !== null && s.end !== null && s.end > s.sourceDurSec + 0.05) {
        violations.push({
          code: 'CLIP_TIME_OUT_OF_RANGE',
          severity: 'FATAL',
          video: videoName,
          segmentIndex: segIdx,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: null,
          relatedEpisode: null,
          relatedSegmentIndex: null,
          overlapSec: null,
          toleranceSec: 0.05,
          message: `${videoName} segment[${segIdx}].${s.side} end ${s.end}s exceeds clip duration ${s.sourceDurSec}s.`,
          detail: { start: s.start, end: s.end, sourceDurSec: s.sourceDurSec },
        });
      }

      slots.push({ ...s, video: videoName, segmentIndex: segIdx });
    }
  });

  // Check manifest tightness: top-level clips map must match segment keys 1:1
  if (manifest.present) {
    const extraKeys = [...manifest.map.keys()].filter((k) => !segmentKeys.has(k)).sort();
    if (extraKeys.length > 0) {
      violations.push({
        code: 'UNREFERENCED_MANIFEST_CLIPS',
        severity: 'FATAL',
        video: videoName,
        segmentIndex: null,
        slot: 'manifest',
        clipKey: extraKeys[0],
        relatedVideo: null,
        relatedEpisode: null,
        relatedSegmentIndex: null,
        overlapSec: null,
        toleranceSec: null,
        message: `${videoName} top-level clips manifest contains ${extraKeys.length} unreferenced clip key(s) not used in segments.`,
        detail: { count: extraKeys.length, sampleKeys: extraKeys.slice(0, 10) },
      });
    }
    const missingMeta = [...segmentKeys].filter((k) => !manifest.map.has(k)).sort();
    if (missingMeta.length > 0) {
      violations.push({
        code: 'MISSING_MANIFEST_CLIP_META',
        severity: 'FATAL',
        video: videoName,
        segmentIndex: null,
        slot: 'manifest',
        clipKey: missingMeta[0],
        relatedVideo: null,
        relatedEpisode: null,
        relatedSegmentIndex: null,
        overlapSec: null,
        toleranceSec: null,
        message: `${videoName} uses ${missingMeta.length} clip key(s) absent from top-level clips manifest.`,
        detail: { count: missingMeta.length, sampleKeys: missingMeta.slice(0, 10) },
      });
    }
  }

  return {
    slots,
    manifestKeys: new Set(manifest.map.keys()),
    segmentKeys,
    totalDurationSec: Number(totalDurationSec.toFixed(3)),
    segmentCount: cutDoc.segments.length,
  };
}

function checkWithinVideo(videoData, episodeId, options, violations) {
  const seenByClip = new Map();
  const seenByHash = new Map();
  const seenByVod = new Map();

  for (const s of videoData.slots) {
    // 1. Strict rule: clip cannot be used in >1 segment (or >1 slot) within a video
    const prevClip = seenByClip.get(s.clipKey);
    if (prevClip) {
      if (prevClip.segmentIndex !== s.segmentIndex) {
        violations.push({
          code: 'CLIP_REUSED_WITHIN_VIDEO',
          severity: 'FATAL',
          video: s.video,
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: s.video,
          relatedEpisode: episodeId,
          relatedSegmentIndex: prevClip.segmentIndex,
          overlapSec: null,
          toleranceSec: options.toleranceSec,
          message: `Clip "${s.clipKey}" is used in multiple segments within ${s.video} (seg ${prevClip.segmentIndex} and seg ${s.segmentIndex}).`,
          detail: { firstSlot: prevClip.side, secondSlot: s.side },
        });
      }
      // Also check temporal moment overlap explicitly
      const ov = intervalsCollide(prevClip.start, prevClip.end, s.start, s.end, options.toleranceSec);
      if (ov.collides) {
        violations.push({
          code: 'MOMENT_REPEATED_WITHIN_VIDEO',
          severity: 'FATAL',
          video: s.video,
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: s.video,
          relatedEpisode: episodeId,
          relatedSegmentIndex: prevClip.segmentIndex,
          overlapSec: ov.overlapSec,
          toleranceSec: options.toleranceSec,
          message: `Moment overlaps within ${s.video} for clip "${s.clipKey}" (seg ${prevClip.segmentIndex} & seg ${s.segmentIndex}, overlap=${ov.overlapSec}s).`,
          detail: { a: [prevClip.start, prevClip.end], b: [s.start, s.end] },
        });
      }
    } else {
      seenByClip.set(s.clipKey, s);
    }

    // 2. Content SHA-256 duplicate check (catches re-uploaded / mirrored clip slugs)
    if (s.sha256) {
      const list = seenByHash.get(s.sha256) || [];
      for (const prev of list) {
        const ov = intervalsCollide(prev.start, prev.end, s.start, s.end, options.toleranceSec);
        if (prev.clipKey !== s.clipKey || ov.collides) {
          violations.push({
            code: 'MOMENT_REPEATED_WITHIN_VIDEO',
            severity: 'FATAL',
            video: s.video,
            segmentIndex: s.segmentIndex,
            slot: s.side,
            clipKey: s.clipKey,
            relatedVideo: s.video,
            relatedEpisode: episodeId,
            relatedSegmentIndex: prev.segmentIndex,
            overlapSec: ov.overlapSec,
            toleranceSec: options.toleranceSec,
            message: `Duplicate media sha256 detected within ${s.video} (${prev.clipKey} & ${s.clipKey}).`,
            detail: { sha256: s.sha256 },
          });
        }
      }
      list.push(s);
      seenByHash.set(s.sha256, list);
    }

    // 3. Same Twitch VOD timestamp overlap check
    const vs = vodSpan(s);
    if (vs) {
      const list = seenByVod.get(vs.vodId) || [];
      for (const prev of list) {
        const ov = intervalsCollide(prev.start, prev.end, vs.start, vs.end, options.vodToleranceSec);
        if (ov.collides) {
          violations.push({
            code: 'VOD_MOMENT_COLLISION',
            severity: 'FATAL',
            video: s.video,
            segmentIndex: s.segmentIndex,
            slot: s.side,
            clipKey: s.clipKey,
            relatedVideo: s.video,
            relatedEpisode: episodeId,
            relatedSegmentIndex: prev.slot.segmentIndex,
            overlapSec: ov.overlapSec,
            toleranceSec: options.vodToleranceSec,
            message: `Clips "${prev.slot.clipKey}" and "${s.clipKey}" in ${s.video} overlap on Twitch VOD ${vs.vodId} (overlap=${ov.overlapSec}s).`,
            detail: { vodId: vs.vodId, a: [prev.start, prev.end], b: [vs.start, vs.end] },
          });
        }
      }
      list.push({ start: vs.start, end: vs.end, slot: s });
      seenByVod.set(vs.vodId, list);
    }
  }
}

function checkShortVsLong(shortData, longData, episodeId, options, violations) {
  const longSlotByKey = new Map();
  const longByHash = new Map();
  const longByVod = new Map();

  for (const l of longData.slots) {
    if (!longSlotByKey.has(l.clipKey)) longSlotByKey.set(l.clipKey, l);
    if (l.sha256) {
      const arr = longByHash.get(l.sha256) || [];
      arr.push(l);
      longByHash.set(l.sha256, arr);
    }
    const vs = vodSpan(l);
    if (vs) {
      const arr = longByVod.get(vs.vodId) || [];
      arr.push({ start: vs.start, end: vs.end, slot: l });
      longByVod.set(vs.vodId, arr);
    }
  }

  const sharedKeys = new Set();
  for (const s of shortData.slots) {
    const match = longSlotByKey.get(s.clipKey);
    if (match) {
      sharedKeys.add(s.clipKey);
      violations.push({
        code: 'SHORT_LONG_CLIP_SHARED',
        severity: 'FATAL',
        video: 'short',
        segmentIndex: s.segmentIndex,
        slot: s.side,
        clipKey: s.clipKey,
        relatedVideo: 'long',
        relatedEpisode: episodeId,
        relatedSegmentIndex: match.segmentIndex,
        overlapSec: null,
        toleranceSec: options.toleranceSec,
        message: `Clip "${s.clipKey}" is shared between short (seg ${s.segmentIndex}) and long (seg ${match.segmentIndex}).`,
        detail: { shortSlot: s.side, longSlot: match.side },
      });

      const ov = intervalsCollide(s.start, s.end, match.start, match.end, options.toleranceSec);
      if (ov.collides) {
        violations.push({
          code: 'SHORT_LONG_MOMENT_OVERLAP',
          severity: 'FATAL',
          video: 'short',
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: 'long',
          relatedEpisode: episodeId,
          relatedSegmentIndex: match.segmentIndex,
          overlapSec: ov.overlapSec,
          toleranceSec: options.toleranceSec,
          message: `Moment for "${s.clipKey}" overlaps between short and long (overlap=${ov.overlapSec}s, tol=${options.toleranceSec}s).`,
          detail: { short: [s.start, s.end], long: [match.start, match.end] },
        });
      }
    }

    if (s.sha256 && longByHash.has(s.sha256)) {
      for (const l of longByHash.get(s.sha256)) {
        const ov = intervalsCollide(s.start, s.end, l.start, l.end, options.toleranceSec);
        violations.push({
          code: 'SHORT_LONG_MOMENT_OVERLAP',
          severity: 'FATAL',
          video: 'short',
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: 'long',
          relatedEpisode: episodeId,
          relatedSegmentIndex: l.segmentIndex,
          overlapSec: ov.overlapSec,
          toleranceSec: options.toleranceSec,
          message: `Short clip "${s.clipKey}" shares media sha256 with long clip "${l.clipKey}".`,
          detail: { sha256: s.sha256 },
        });
      }
    }

    const vs = vodSpan(s);
    if (vs && longByVod.has(vs.vodId)) {
      for (const prev of longByVod.get(vs.vodId)) {
        const ov = intervalsCollide(prev.start, prev.end, vs.start, vs.end, options.vodToleranceSec);
        if (ov.collides) {
          violations.push({
            code: 'VOD_MOMENT_COLLISION',
            severity: 'FATAL',
            video: 'short',
            segmentIndex: s.segmentIndex,
            slot: s.side,
            clipKey: s.clipKey,
            relatedVideo: 'long',
            relatedEpisode: episodeId,
            relatedSegmentIndex: prev.slot.segmentIndex,
            overlapSec: ov.overlapSec,
            toleranceSec: options.vodToleranceSec,
            message: `Short clip "${s.clipKey}" and long clip "${prev.slot.clipKey}" overlap on Twitch VOD ${vs.vodId} (overlap=${ov.overlapSec}s).`,
            detail: { vodId: vs.vodId, shortVod: [vs.start, vs.end], longVod: [prev.start, prev.end] },
          });
        }
      }
    }
  }

  // Also check top-level manifest overlap even for keys absent from segments
  for (const k of shortData.manifestKeys) {
    if (longData.manifestKeys.has(k) && !sharedKeys.has(k)) {
      sharedKeys.add(k);
      violations.push({
        code: 'SHORT_LONG_CLIP_SHARED',
        severity: 'FATAL',
        video: 'short',
        segmentIndex: null,
        slot: 'manifest',
        clipKey: k,
        relatedVideo: 'long',
        relatedEpisode: episodeId,
        relatedSegmentIndex: null,
        overlapSec: null,
        toleranceSec: options.toleranceSec,
        message: `Top-level manifest key "${k}" appears in both cut-short.json and cut-long.json.`,
        detail: {},
      });
    }
  }

  return sharedKeys.size;
}

export function loadHistoryIndex({ episodesDir, historyPath, currentEpisode, currentShortPath, currentLongPath }) {
  const byClipKey = new Map(); // clipKey -> array of { episode, video, segmentIndex, start, end }
  const byHash = new Map();
  const byVod = new Map();

  const addRecord = (rec) => {
    if (rec.clipKey) {
      const arr = byClipKey.get(rec.clipKey) || [];
      arr.push(rec);
      byClipKey.set(rec.clipKey, arr);
    }
    if (rec.sha256) {
      const arr = byHash.get(rec.sha256) || [];
      arr.push(rec);
      byHash.set(rec.sha256, arr);
    }
    if (rec.vodId && rec.vodOffsetSec !== null && rec.start !== null && rec.end !== null) {
      const arr = byVod.get(rec.vodId) || [];
      arr.push({
        ...rec,
        vodStart: rec.vodOffsetSec + rec.start,
        vodEnd: rec.vodOffsetSec + rec.end,
      });
      byVod.set(rec.vodId, arr);
    }
  };

  // 1. Load persistent ledger if present
  if (historyPath && fs.existsSync(historyPath)) {
    const ledger = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
    const entries = Array.isArray(ledger?.entries) ? ledger.entries : Array.isArray(ledger) ? ledger : [];
    for (const e of entries) {
      if (currentEpisode && e.episode === currentEpisode) continue;
      addRecord({
        episode: e.episode || 'history-ledger',
        video: e.video || 'unknown',
        segmentIndex: e.segmentIndex ?? null,
        clipKey: nonEmptyStr(e.clipKey ?? e.key ?? e.id),
        start: asFiniteNum(e.start),
        end: asFiniteNum(e.end),
        sha256: nonEmptyStr(e.sha256),
        vodId: nonEmptyStr(e.vodId),
        vodOffsetSec: asFiniteNum(e.vodOffsetSec),
      });
    }
  }

  // 2. Scan all sibling episode directories directly (never trust ledger alone)
  const resShort = currentShortPath ? path.resolve(currentShortPath) : null;
  const resLong = currentLongPath ? path.resolve(currentLongPath) : null;

  if (episodesDir && fs.existsSync(episodesDir)) {
    const dirs = fs.readdirSync(episodesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    for (const epName of dirs) {
      if (currentEpisode && epName === currentEpisode) continue;
      const epDir = path.join(episodesDir, epName);
      for (const [videoName, fileName] of [['short', 'cut-short.json'], ['long', 'cut-long.json']]) {
        const fp = path.join(epDir, fileName);
        if (!fs.existsSync(fp)) continue;
        const resolvedFp = path.resolve(fp);
        if (resolvedFp === resShort || resolvedFp === resLong) continue;

        const doc = JSON.parse(fs.readFileSync(fp, 'utf8'));
        const manifest = extractManifestClips(doc);
        const segSeen = new Set();

        if (Array.isArray(doc?.segments)) {
          doc.segments.forEach((seg, segIdx) => {
            const parsed = extractSegmentSlots(seg, manifest.map);
            for (const s of parsed.slots) {
              if (!s.clipKey) continue;
              segSeen.add(s.clipKey);
              addRecord({
                episode: epName,
                video: videoName,
                segmentIndex: segIdx,
                clipKey: s.clipKey,
                start: s.start,
                end: s.end,
                sha256: s.sha256,
                vodId: s.vodId,
                vodOffsetSec: s.vodOffsetSec,
              });
            }
          });
        }
        // Also retire any clip keys listed only in manifest (covers past buggy episodes)
        for (const [k, meta] of manifest.map.entries()) {
          if (segSeen.has(k)) continue;
          addRecord({
            episode: epName,
            video: videoName,
            segmentIndex: null,
            clipKey: k,
            start: null,
            end: null,
            sha256: nonEmptyStr(meta?.sha256),
            vodId: nonEmptyStr(meta?.vodId ?? meta?.video_id),
            vodOffsetSec: asFiniteNum(meta?.vodOffsetSec ?? meta?.vod_offset),
          });
        }
      }
    }
  }

  return { byClipKey, byHash, byVod };
}

function checkAgainstHistory(allSlots, historyIndex, options, violations) {
  let hits = 0;

  for (const s of allSlots) {
    if (historyIndex.byClipKey.has(s.clipKey)) {
      hits += 1;
      for (const prev of historyIndex.byClipKey.get(s.clipKey)) {
        violations.push({
          code: 'PAST_EPISODE_CLIP_REAPPEARED',
          severity: 'FATAL',
          video: s.video,
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: prev.video,
          relatedEpisode: prev.episode,
          relatedSegmentIndex: prev.segmentIndex,
          overlapSec: null,
          toleranceSec: options.toleranceSec,
          message: `Clip "${s.clipKey}" already appeared in past episode "${prev.episode}" (${prev.video}).`,
          detail: {},
        });

        if (prev.start !== null && prev.end !== null && s.start !== null && s.end !== null) {
          const ov = intervalsCollide(prev.start, prev.end, s.start, s.end, options.toleranceSec);
          if (ov.collides) {
            violations.push({
              code: 'PAST_EPISODE_MOMENT_OVERLAP',
              severity: 'FATAL',
              video: s.video,
              segmentIndex: s.segmentIndex,
              slot: s.side,
              clipKey: s.clipKey,
              relatedVideo: prev.video,
              relatedEpisode: prev.episode,
              relatedSegmentIndex: prev.segmentIndex,
              overlapSec: ov.overlapSec,
              toleranceSec: options.toleranceSec,
              message: `Clip "${s.clipKey}" [start, end] overlaps past episode "${prev.episode}" within tolerance (overlap=${ov.overlapSec}s, tol=${options.toleranceSec}s).`,
              detail: { current: [s.start, s.end], past: [prev.start, prev.end] },
            });
          }
        }
      }
    }

    if (s.sha256 && historyIndex.byHash.has(s.sha256)) {
      hits += 1;
      for (const prev of historyIndex.byHash.get(s.sha256)) {
        if (prev.clipKey === s.clipKey) continue;
        const ov =
          prev.start !== null && prev.end !== null && s.start !== null && s.end !== null
            ? intervalsCollide(prev.start, prev.end, s.start, s.end, options.toleranceSec)
            : { collides: true, overlapSec: null };
        violations.push({
          code: 'PAST_EPISODE_CLIP_REAPPEARED',
          severity: 'FATAL',
          video: s.video,
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: prev.video,
          relatedEpisode: prev.episode,
          relatedSegmentIndex: prev.segmentIndex,
          overlapSec: ov.overlapSec,
          toleranceSec: options.toleranceSec,
          message: `Clip "${s.clipKey}" matches media sha256 from past episode "${prev.episode}" ("${prev.clipKey}").`,
          detail: { sha256: s.sha256 },
        });
      }
    }

    const vs = vodSpan(s);
    if (vs && historyIndex.byVod.has(vs.vodId)) {
      for (const prev of historyIndex.byVod.get(vs.vodId)) {
        const ov = intervalsCollide(prev.vodStart, prev.vodEnd, vs.start, vs.end, options.vodToleranceSec);
        if (ov.collides) {
          hits += 1;
          violations.push({
            code: 'PAST_EPISODE_MOMENT_OVERLAP',
            severity: 'FATAL',
            video: s.video,
            segmentIndex: s.segmentIndex,
            slot: s.side,
            clipKey: s.clipKey,
            relatedVideo: prev.video,
            relatedEpisode: prev.episode,
            relatedSegmentIndex: prev.segmentIndex,
            overlapSec: ov.overlapSec,
            toleranceSec: options.vodToleranceSec,
            message: `Clip "${s.clipKey}" overlaps Twitch VOD ${vs.vodId} used in past episode "${prev.episode}" (overlap=${ov.overlapSec}s).`,
            detail: { vodId: vs.vodId, currentVod: [vs.start, vs.end], pastVod: [prev.vodStart, prev.vodEnd] },
          });
        }
      }
    }
  }

  return hits;
}

function checkFormatBounds(shortData, longData, shortDoc, longDoc, options, violations) {
  const add = (code, video, message, detail = {}, segmentIndex = null, slot = null, clipKey = null) =>
    violations.push({
      code,
      severity: 'FATAL',
      video,
      segmentIndex,
      slot,
      clipKey,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: null,
      message,
      detail,
    });

  // Short: 22-cut recipe (19-22 allowed by model fallback, duration 36-45 s).
  if (shortData.segmentCount < options.shortMinSegments || shortData.segmentCount > options.shortMaxSegments) {
    add('DURATION_OUT_OF_BOUNDS', 'short', `short expected ${options.shortMinSegments}-${options.shortMaxSegments} segments, got ${shortData.segmentCount}.`, { min: options.shortMinSegments, max: options.shortMaxSegments, actual: shortData.segmentCount });
  }
  if (
    shortData.totalDurationSec < options.shortMinDurationSec ||
    shortData.totalDurationSec > options.shortMaxDurationSec
  ) {
    add('DURATION_OUT_OF_BOUNDS', 'short', `short total duration ${shortData.totalDurationSec}s outside [${options.shortMinDurationSec}, ${options.shortMaxDurationSec}]s.`, { totalDurationSec: shortData.totalDurationSec });
  }
  for (const s of shortData.slots) {
    if (s.outDurSec !== null && s.outDurSec > options.shortMaxCutSec + 0.001) {
      add('CUT_TOO_LONG', 'short', `short segment[${s.segmentIndex}] cut ${s.outDurSec.toFixed(3)}s exceeds ${options.shortMaxCutSec}s.`, { cutSeconds: s.outDurSec, max: options.shortMaxCutSec }, s.segmentIndex, s.side, s.clipKey);
    }
  }
  const shortUniqueRatio = shortData.segmentCount ? shortData.segmentKeys.size / shortData.segmentCount : 0;
  if (shortUniqueRatio < 0.85) {
    add('UNIQUE_SHORT_CLIPS_LOW', 'short', `short unique source clips ${shortData.segmentKeys.size}/${shortData.segmentCount} (${(shortUniqueRatio * 100).toFixed(1)}%) below 85%.`, { distinct: shortData.segmentKeys.size, segments: shortData.segmentCount });
  }
  // Hook is 3 x 1.0 s cuts for Short and Long.
  const hookSegs = [];
  for (let idx = 0; idx < Math.min(options.hookCutCount, shortData.segmentCount); idx += 1) {
    const slot = shortData.slots.find((s) => s.segmentIndex === idx);
    if (slot) hookSegs.push(slot);
  }
  const shortHookDur = hookSegs.reduce((sum, s) => sum + (s.outDurSec || 0), 0);
  if (hookSegs.length && (shortHookDur < options.hookMinSec - 0.001 || shortHookDur > options.hookMaxSec + 0.001)) {
    add('HOOK_DURATION_INVALID', 'short', `short hook first ${hookSegs.length} cuts total ${shortHookDur.toFixed(3)}s outside [${options.hookMinSec}, ${options.hookMaxSec}]s.`, { hookDurationSec: Number(shortHookDur.toFixed(3)) }, 0, hookSegs[0].side, hookSegs[0].clipKey);
  }

  // Long: 47-54 cuts, each <= 12.0 s, >= 555 s, >= 22 distinct sources,
  // zero repeated clip keys inside the video (strict law), <= 8 cuts/source.
  if (longData.segmentCount < options.longMinSegments || longData.segmentCount > options.longMaxSegments) {
    add('DURATION_OUT_OF_BOUNDS', 'long', `long expected ${options.longMinSegments}-${options.longMaxSegments} segments, got ${longData.segmentCount}.`, { min: options.longMinSegments, max: options.longMaxSegments, actual: longData.segmentCount });
  }
  if (
    longData.totalDurationSec < options.longMinDurationSec ||
    longData.totalDurationSec > options.longMaxDurationSec
  ) {
    add('DURATION_OUT_OF_BOUNDS', 'long', `long total duration ${longData.totalDurationSec}s outside [${options.longMinDurationSec}, ${options.longMaxDurationSec}]s.`, { totalDurationSec: longData.totalDurationSec });
  }
  for (const s of longData.slots) {
    if (s.outDurSec !== null && s.outDurSec > options.longMaxCutSec + 0.001) {
      add('CUT_TOO_LONG', 'long', `long segment[${s.segmentIndex}] cut ${s.outDurSec.toFixed(3)}s exceeds ${options.longMaxCutSec}s.`, { cutSeconds: s.outDurSec, max: options.longMaxCutSec }, s.segmentIndex, s.side, s.clipKey);
    }
  }
  if (longData.segmentKeys.size < options.longMinDistinctSources) {
    add('LONG_DISTINCT_SOURCES_LOW', 'long', `long has ${longData.segmentKeys.size} distinct sources, need >= ${options.longMinDistinctSources}.`, { distinct: longData.segmentKeys.size, required: options.longMinDistinctSources });
  }
  const perSource = new Map();
  for (const s of longData.slots) {
    const key = s.clipKey;
    const row = perSource.get(key) || { cuts: new Set(), count: 0 };
    row.cuts.add(s.segmentIndex);
    row.count = row.cuts.size;
    perSource.set(key, row);
    if (row.count > options.longMaxCutsPerSource) {
      add('LONG_CUTS_PER_SOURCE_HIGH', 'long', `long source "${key}" has ${row.count} cuts > ${options.longMaxCutsPerSource}.`, { cuts: row.count, max: options.longMaxCutsPerSource }, s.segmentIndex, s.side, key);
    }
  }
  const longHookSegs = [];
  for (let idx = 0; idx < Math.min(options.hookCutCount, longData.segmentCount); idx += 1) {
    const slot = longData.slots.find((s) => s.segmentIndex === idx);
    if (slot) longHookSegs.push(slot);
  }
  const longHookDur = longHookSegs.reduce((sum, s) => sum + (s.outDurSec || 0), 0);
  if (longHookSegs.length && (longHookDur < options.hookMinSec - 0.001 || longHookDur > options.hookMaxSec + 0.001)) {
    add('HOOK_DURATION_INVALID', 'long', `long hook first ${longHookSegs.length} cuts total ${longHookDur.toFixed(3)}s outside [${options.hookMinSec}, ${options.hookMaxSec}]s.`, { hookDurationSec: Number(longHookDur.toFixed(3)) }, 0, longHookSegs[0].side, longHookSegs[0].clipKey);
  }
}

function sortViolationsDeterministically(violations) {
  return [...violations].sort((a, b) => {
    const cmp = (x, y) => String(x ?? '').localeCompare(String(y ?? ''));
    return (
      cmp(a.code, b.code) ||
      cmp(a.video, b.video) ||
      ((a.segmentIndex ?? -1) - (b.segmentIndex ?? -1)) ||
      cmp(a.slot, b.slot) ||
      cmp(a.clipKey, b.clipKey) ||
      cmp(a.relatedEpisode, b.relatedEpisode) ||
      ((a.relatedSegmentIndex ?? -1) - (b.relatedSegmentIndex ?? -1))
    );
  });
}

export function verifyEpisode(params) {
  const options = { ...DEFAULTS, ...params };
  const mode = options.mode || 'render';
  const epDir = options.episode ? path.join(options.episodesDir, options.episode) : null;
  const shortPath = options.shortPath || (epDir ? path.join(epDir, 'cut-short.json') : null);
  const longPath = options.longPath || (epDir ? path.join(epDir, 'cut-long.json') : null);

  let shortFile;
  let longFile;
  let historyIndex;

  try {
    if (!shortPath || !longPath || !fs.existsSync(shortPath) || !fs.existsSync(longPath)) {
      return {
        ok: false,
        status: 'INPUT_OR_SCHEMA_ERROR',
        exitCode: EXIT_CODES.INPUT_OR_SCHEMA_ERROR,
        mode,
        episode: options.episode ?? null,
        toleranceSec: options.toleranceSec,
        hashes: null,
        stats: null,
        violations: [
          {
            code: 'MISSING_CUT_FILES',
            severity: 'FATAL',
            video: null,
            segmentIndex: null,
            slot: null,
            clipKey: null,
            relatedVideo: null,
            relatedEpisode: null,
            relatedSegmentIndex: null,
            overlapSec: null,
            toleranceSec: null,
            message: `Missing cut file(s): short=${shortPath}, long=${longPath}`,
            detail: {},
          },
        ],
      };
    }

    shortFile = readJsonStrict(shortPath);
    longFile = readJsonStrict(longPath);
    historyIndex = loadHistoryIndex({
      episodesDir: options.episodesDir,
      historyPath: options.historyPath,
      currentEpisode: options.episode,
      currentShortPath: shortPath,
      currentLongPath: longPath,
    });
  } catch (err) {
    return {
      ok: false,
      status: 'INPUT_OR_SCHEMA_ERROR',
      exitCode: EXIT_CODES.INPUT_OR_SCHEMA_ERROR,
      mode,
      episode: options.episode ?? null,
      toleranceSec: options.toleranceSec,
      hashes: null,
      stats: null,
      violations: [
        {
          code: 'JSON_OR_IO_ERROR',
          severity: 'FATAL',
          video: null,
          segmentIndex: null,
          slot: null,
          clipKey: null,
          relatedVideo: null,
          relatedEpisode: null,
          relatedSegmentIndex: null,
          overlapSec: null,
          toleranceSec: null,
          message: err instanceof Error ? err.message : String(err),
          detail: {},
        },
      ],
    };
  }

  const violations = [];
  const episodeId = options.episode || path.basename(path.dirname(shortPath));

  const shortData = parseCutVideo('short', shortFile.parsed, options, violations);
  const longData = parseCutVideo('long', longFile.parsed, options, violations);

  checkWithinVideo(shortData, episodeId, options, violations);
  checkWithinVideo(longData, episodeId, options, violations);

  const sharedClipCount = checkShortVsLong(shortData, longData, episodeId, options, violations);
  const pastEpisodeOverlapCount = checkAgainstHistory(
    [...shortData.slots, ...longData.slots],
    historyIndex,
    options,
    violations
  );

  if (options.strictDuration !== false) {
    checkFormatBounds(shortData, longData, shortFile.parsed, longFile.parsed, options, violations);
  }

  // Optional pool provenance verification
  if (options.poolPath && fs.existsSync(options.poolPath)) {
    const poolDoc = JSON.parse(fs.readFileSync(options.poolPath, 'utf8'));
    const poolArr = Array.isArray(poolDoc) ? poolDoc : poolDoc?.clips || [];
    const poolKeys = new Set(
      poolArr.map((c) => nonEmptyStr(typeof c === 'string' ? c : c?.clipKey ?? c?.key ?? c?.id)).filter(Boolean)
    );
    for (const s of [...shortData.slots, ...longData.slots]) {
      if (!poolKeys.has(s.clipKey)) {
        violations.push({
          code: 'CLIP_NOT_IN_EPISODE_POOL',
          severity: 'FATAL',
          video: s.video,
          segmentIndex: s.segmentIndex,
          slot: s.side,
          clipKey: s.clipKey,
          relatedVideo: null,
          relatedEpisode: episodeId,
          relatedSegmentIndex: null,
          overlapSec: null,
          toleranceSec: null,
          message: `Clip "${s.clipKey}" in ${s.video} is absent from episode pool ${options.poolPath}.`,
          detail: {},
        });
      }
    }
  }

  // Publish mode: bind rendered MP4 outputs to exact validated cut-file hashes
  let staleRender = false;
  if (mode === 'publish' && violations.length === 0) {
    const manifestPath = options.renderManifestPath || path.join(path.dirname(shortPath), 'render-manifest.json');
    if (!fs.existsSync(manifestPath)) {
      staleRender = true;
      violations.push({
        code: 'RENDER_MANIFEST_MISSING',
        severity: 'FATAL',
        video: null,
        segmentIndex: null,
        slot: null,
        clipKey: null,
        relatedVideo: null,
        relatedEpisode: episodeId,
        relatedSegmentIndex: null,
        overlapSec: null,
        toleranceSec: null,
        message: `Missing render-manifest.json at ${manifestPath}; refusing to publish unverified renders.`,
        detail: {},
      });
    } else {
      const rm = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (rm.cutShortSha256 !== shortFile.sha256 || rm.cutLongSha256 !== longFile.sha256) {
        staleRender = true;
        violations.push({
          code: 'RENDER_CUT_HASH_MISMATCH',
          severity: 'FATAL',
          video: null,
          segmentIndex: null,
          slot: null,
          clipKey: null,
          relatedVideo: null,
          relatedEpisode: episodeId,
          relatedSegmentIndex: null,
          overlapSec: null,
          toleranceSec: null,
          message: `Rendered videos do not match current cut-short.json / cut-long.json hashes; re-render required.`,
          detail: {
            expectedShort: shortFile.sha256,
            actualShort: rm.cutShortSha256,
            expectedLong: longFile.sha256,
            actualLong: rm.cutLongSha256,
          },
        });
      }
      for (const field of ['shortVideoPath', 'longVideoPath']) {
        const vp = rm[field];
        if (!vp || !fs.existsSync(vp) || fs.statSync(vp).size === 0) {
          staleRender = true;
          violations.push({
            code: 'RENDERED_OUTPUT_MISSING',
            severity: 'FATAL',
            video: field.startsWith('short') ? 'short' : 'long',
            segmentIndex: null,
            slot: null,
            clipKey: null,
            relatedVideo: null,
            relatedEpisode: episodeId,
            relatedSegmentIndex: null,
            overlapSec: null,
            toleranceSec: null,
            message: `Rendered output missing or empty for ${field}: ${vp}`,
            detail: {},
          });
        }
      }
    }
  }

  const sorted = sortViolationsDeterministically(violations);
  const ok = sorted.length === 0;
  const exitCode = ok
    ? EXIT_CODES.PASS
    : staleRender
      ? EXIT_CODES.RENDER_STALE_OR_MISSING
      : EXIT_CODES.INVARIANT_VIOLATION;

  const status = ok
    ? 'PASS'
    : staleRender
      ? 'RENDER_STALE_OR_MISSING'
      : 'INVARIANT_VIOLATION';

  return {
    ok,
    status,
    exitCode,
    mode,
    episode: episodeId,
    toleranceSec: options.toleranceSec,
    hashes: {
      cutShortSha256: shortFile.sha256,
      cutLongSha256: longFile.sha256,
    },
    stats: {
      shortSegments: shortData.segmentCount,
      shortUniqueClips: shortData.segmentKeys.size,
      shortManifestClips: shortData.manifestKeys.size,
      shortDurationSec: shortData.totalDurationSec,
      longSegments: longData.segmentCount,
      longUniqueClips: longData.segmentKeys.size,
      longManifestClips: longData.manifestKeys.size,
      longDurationSec: longData.totalDurationSec,
      sharedClipCount,
      pastEpisodeOverlapCount,
    },
    violations: sorted,
  };
}

export function assertValidEpisode(params) {
  const report = verifyEpisode(params);
  if (!report.ok) {
    const err = new Error(
      `Episode guard failed [${report.status}] (${report.violations.length} violation(s)): ` +
        report.violations.slice(0, 3).map((v) => `${v.code}: ${v.message}`).join(' | ')
    );
    err.report = report;
    err.exitCode = report.exitCode;
    throw err;
  }
  return report;
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--episode') args.episode = argv[++i];
    else if (a === '--short') args.shortPath = argv[++i];
    else if (a === '--long') args.longPath = argv[++i];
    else if (a === '--episodes-dir') args.episodesDir = argv[++i];
    else if (a === '--history') args.historyPath = argv[++i];
    else if (a === '--pool') args.poolPath = argv[++i];
    else if (a === '--mode') args.mode = argv[++i];
    else if (a === '--tolerance') args.toleranceSec = Number(argv[++i]);
    else if (a === '--vod-tolerance') args.vodToleranceSec = Number(argv[++i]);
    else if (a === '--no-strict-duration') args.strictDuration = false;
    else if (a === '--json') args.json = true;
  }
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  const report = verifyEpisode(opts);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    console.log(`[guard] ${report.status} episode=${report.episode} mode=${report.mode} violations=${report.violations.length}`);
    for (const v of report.violations) {
      console.error(`  - [${v.code}] ${v.message}`);
    }
  }
  process.exit(report.exitCode);
}

// Legacy render-path output guard (kept for existing callers and tests).
export { checkOutputGuard, guardSummary } from "./output-guard.mjs";
