// stream/lib/allocate.mjs
// Model-answer allocator: Short = 40.0 s / 22 cuts / 22 distinct clips;
// Long = 576.0 s / 54 cuts / 54 distinct sources (>= 22 required, max 1 cut per
// source <= 8), zero Short/Long clip keys and zero shared moments, zero repeat
// clip keys inside a video (strict standing law). Pool < 76 clean clips fails
// closed; the model's 19-23-clip fallback is superseded by the zero-clip law.
import {
  ALLOCATOR,
  LONG_CUT_COUNT,
  LONG_CUT_RECIPE,
  LONG_MIN_DISTINCT_SOURCES,
  LONG_MAX_CUTS_PER_SOURCE,
  LONG_TARGET_SECONDS,
  LONG_MIN_SECONDS,
  MIN_CLEAN_POOL,
  SHORT_CLIP_COUNT,
  SHORT_CUT_COUNT,
  SHORT_CUT_RECIPE,
  SHORT_TARGET_SECONDS,
} from './law.mjs';
import { findSafeWindowStart, maxStaticInWindow } from './motion.mjs';

export const ALLOC_DEFAULTS = Object.freeze({
  shortClipCount: SHORT_CLIP_COUNT,
  shortCutCount: SHORT_CUT_COUNT,
  longCutCount: LONG_CUT_COUNT,
  longDistinctMin: LONG_MIN_DISTINCT_SOURCES,
  minCleanPool: MIN_CLEAN_POOL,
  longMaxCutsPerSource: LONG_MAX_CUTS_PER_SOURCE,
  shortMinClipMs: 2_500,
  longMinClipMs: 9_000,
  shortTargetMs: Math.round(SHORT_TARGET_SECONDS * 1000),
  hookDurationMs: 3_000,
  longTargetMs: Math.round(LONG_TARGET_SECONDS * 1000),
  longMinTotalMs: Math.round(LONG_MIN_SECONDS * 1000),
  vodOverlapTolSec: 2.0,
  motionCheck: null,
  clipScan: null,
});

const toMs = (sec) => Math.round(Number(sec) * 1000);
const msToSec = (ms) => Number((ms / 1000).toFixed(3));

export function normalizePoolClips(rawPool) {
  const arr = Array.isArray(rawPool) ? rawPool : rawPool?.clips || [];
  return arr
    .map((c) => {
      const clipKey = String(c.clipKey ?? c.key ?? c.id ?? c.slug ?? '').trim();
      const durationSec = Number(c.durationSec ?? c.duration ?? c.seconds ?? 0);
      const durationMs = toMs(Number.isFinite(durationSec) ? durationSec : 0);
      const usableStartMs = toMs(c.usableStartSec ?? 0);
      const usableEndMs = c.usableEndSec != null ? toMs(c.usableEndSec) : durationMs;
      const views = Number(c.views ?? c.viewCount ?? c.view_count ?? 0);
      const createdAtMs = c.createdAt || c.posted_at ? Date.parse(c.createdAt ?? c.posted_at) : 0;
      const peakSec = Number.isFinite(Number(c.peakSec)) ? Number(c.peakSec) : null;
      return {
        raw: c,
        clipKey,
        durationSec: Number.isFinite(durationSec) ? durationSec : 0,
        durationMs,
        usableStartMs,
        usableEndMs,
        usableMs: Math.max(0, usableEndMs - usableStartMs),
        views: Number.isFinite(views) ? views : 0,
        createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
        sha256: c.sha256 ? String(c.sha256).trim() : null,
        vodId: c.vodId ?? c.video_id ? String(c.vodId ?? c.video_id).trim() : null,
        vodOffsetSec: Number.isFinite(Number(c.vodOffsetSec ?? c.vod_offset))
          ? Number(c.vodOffsetSec ?? c.vod_offset)
          : null,
        peakSec,
      };
    })
    .filter((c) => c.clipKey.length > 0 && c.usableMs > 0);
}

function filterAndDedupePool(clips, historyIndex, cfg) {
  const rejected = [];
  const eligible = [];
  for (const c of clips) {
    if (c.usableMs < cfg.shortMinClipMs) {
      rejected.push({ clipKey: c.clipKey, reason: 'TOO_SHORT', usableMs: c.usableMs });
      continue;
    }
    if (historyIndex.byClipKey.has(c.clipKey)) {
      rejected.push({ clipKey: c.clipKey, reason: 'HISTORY_CLIP_KEY' });
      continue;
    }
    if (c.sha256 && historyIndex.byHash.has(c.sha256)) {
      rejected.push({ clipKey: c.clipKey, reason: 'HISTORY_SHA256' });
      continue;
    }
    if (c.vodId && c.vodOffsetSec !== null && historyIndex.byVod.has(c.vodId)) {
      const vs = c.vodOffsetSec + c.usableStartMs / 1000;
      const ve = c.vodOffsetSec + c.usableEndMs / 1000;
      const collides = historyIndex.byVod
        .get(c.vodId)
        .some((p) => Math.min(ve, p.vodEnd) - Math.max(vs, p.vodStart) > -cfg.vodOverlapTolSec);
      if (collides) {
        rejected.push({ clipKey: c.clipKey, reason: 'HISTORY_VOD_OVERLAP' });
        continue;
      }
    }
    eligible.push(c);
  }

  eligible.sort((a, b) => (b.views - a.views) || (b.createdAtMs - a.createdAtMs) || a.clipKey.localeCompare(b.clipKey));
  const clean = [];
  const seenKeys = new Set();
  const seenHashes = new Set();
  const seenVods = new Map();
  for (const c of eligible) {
    if (seenKeys.has(c.clipKey)) continue;
    if (c.sha256 && seenHashes.has(c.sha256)) {
      rejected.push({ clipKey: c.clipKey, reason: 'INTRA_POOL_SHA256_DUP' });
      continue;
    }
    if (c.vodId && c.vodOffsetSec !== null) {
      const vs = c.vodOffsetSec + c.usableStartMs / 1000;
      const ve = c.vodOffsetSec + c.usableEndMs / 1000;
      const prevs = seenVods.get(c.vodId) || [];
      if (prevs.some((p) => Math.min(ve, p.ve) - Math.max(vs, p.vs) > -cfg.vodOverlapTolSec)) {
        rejected.push({ clipKey: c.clipKey, reason: 'INTRA_POOL_VOD_DUP' });
        continue;
      }
      prevs.push({ vs, ve });
      seenVods.set(c.vodId, prevs);
    }
    seenKeys.add(c.clipKey);
    if (c.sha256) seenHashes.add(c.sha256);
    clean.push(c);
  }
  return { clean, rejected };
}

function scoreQuality(clips) {
  const n = clips.length;
  const minDur = Math.min(...clips.map((c) => c.usableMs));
  const maxDur = Math.max(...clips.map((c) => c.usableMs));
  const durSpan = Math.max(1, maxDur - minDur);
  const byVelocity = [...clips]
    .map((c) => {
      const ageHrs = c.createdAtMs > 0 ? Math.max(1, (Date.now() - c.createdAtMs) / 3_600_000) : 24;
      return { key: c.clipKey, vel: Math.log1p(c.views / ageHrs) };
    })
    .sort((a, b) => b.vel - a.vel || a.key.localeCompare(b.key));
  const velRank = new Map(byVelocity.map((x, idx) => [x.key, 1 - idx / Math.max(1, n - 1)]));
  return clips.map((c, idx) => {
    const qViews = 1 - idx / Math.max(1, n - 1);
    const qVel = velRank.get(c.clipKey) ?? qViews;
    const q = c.createdAtMs > 0 ? 0.75 * qViews + 0.25 * qVel : qViews;
    const durNorm = (c.usableMs - minDur) / durSpan;
    return { ...c, qualityScore: q, durNorm };
  });
}

function buildClipsManifest(clips) {
  const out = {};
  for (const c of [...clips].sort((a, b) => a.clipKey.localeCompare(b.clipKey))) {
    out[c.clipKey] = {
      clipKey: c.clipKey,
      durationSec: msToSec(c.durationMs),
      views: c.views,
      ...(c.sha256 ? { sha256: c.sha256 } : {}),
      ...(c.vodId ? { vodId: c.vodId } : {}),
      ...(c.vodOffsetSec !== null ? { vodOffsetSec: c.vodOffsetSec } : {}),
    };
  }
  return out;
}

/** Pick a non-overlapping window from the free intervals of a source clip. */
function takeWindow(source, spanMs) {
  let best = null;
  const peak = source.peakMs;
  for (const interval of source.free) {
    const len = interval.endMs - interval.startMs;
    if (len < spanMs) continue;
    const targetCenter = peak !== null && peak >= interval.startMs && peak <= interval.endMs
      ? peak
      : interval.startMs + Math.round(len * 0.45);
    let startMs = Math.round(targetCenter - spanMs / 2);
    startMs = Math.max(interval.startMs, Math.min(startMs, interval.endMs - spanMs));
    const center = startMs + spanMs / 2;
    const distance = Math.abs(center - targetCenter);
    if (!best || distance < best.distance || (distance === best.distance && startMs < best.startMs)) {
      best = { intervalIndex: source.free.indexOf(interval), startMs, endMs: startMs + spanMs, distance };
    }
  }
  if (!best) return null;
  const interval = source.free[best.intervalIndex];
  const next = [];
  if (best.startMs - interval.startMs > 0) next.push({ startMs: interval.startMs, endMs: best.startMs });
  if (interval.endMs - best.endMs > 0) next.push({ startMs: best.endMs, endMs: interval.endMs });
  source.free.splice(best.intervalIndex, 1, ...next);
  return { startMs: best.startMs, endMs: best.endMs };
}

function makeShortSegments(shortChosen) {
  const ordered = [...shortChosen].sort((a, b) => (b.qualityScore - a.qualityScore) || a.clipKey.localeCompare(b.clipKey));
  const segments = [];
  let clock = 0;
  SHORT_CUT_RECIPE.forEach((spec, i) => {
    const clip = ordered[i];
    if (!clip) throw new Error(`ERR_SHORT_CLIP_COUNT: missing Short clip ${i + 1}`);
    const spanMs = Math.round(spec.durationSec * spec.speed * 1000);
    if (spanMs > clip.usableMs) {
      const err = new Error(`ERR_POOL_INSUFFICIENT_DURATION: Short clip ${clip.clipKey} usableMs=${clip.usableMs} < required ${spanMs}ms.`);
      err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
      throw err;
    }
    const center = clip.peakSec !== null ? clip.usableStartMs + toMs(clip.peakSec) : clip.usableStartMs + Math.round(clip.usableMs * 0.45);
    let startMs = Math.round(center - spanMs / 2);
    startMs = Math.max(clip.usableStartMs, Math.min(startMs, clip.usableEndMs - spanMs));
    const endMs = startMs + spanMs;
    const outSeconds = msToSec(endMs - startMs);
    // Preserve exact speed: source span / speed equals the recipe duration.
    const actualOut = Number((((endMs - startMs) / 1000) / spec.speed).toFixed(3));
    segments.push({
      index: spec.index,
      durationSec: actualOut,
      state: spec.state,
      section: spec.section,
      beat: spec.beat,
      motion: spec.motion,
      speed: spec.speed,
      progress: spec.progress,
      start: Number((clock).toFixed(3)),
      left: { clipKey: clip.clipKey, start: msToSec(startMs), end: msToSec(endMs), speed: spec.speed },
      right: null,
    });
    clock = Number((clock + actualOut).toFixed(3));
  });
  return { segments, clock };
}

function makeLongSegments(longSources, cfg) {
  if (longSources.length < cfg.longCutCount) {
    const err = new Error(`ERR_LONG_DISTINCT_SOURCES: ${longSources.length} Long sources for ${cfg.longCutCount} cuts.`);
    err.code = 'ERR_LONG_DISTINCT_SOURCES';
    throw err;
  }
  const sources = longSources.slice(0, cfg.longCutCount).map((c) => ({
    ...c,
    free: [{ startMs: c.usableStartMs, endMs: c.usableEndMs }],
    peakMs: c.peakSec !== null ? c.usableStartMs + toMs(c.peakSec) : null,
    usedCuts: 0,
    usedWindows: [],
  }));
  // One cut per source: strict zero clip repeat inside the video. Match the
  // largest cuts to the largest-capacity sources (best-fit) before taking the
  // action-peak window inside each source.
  const cutsBySpan = [...LONG_CUT_RECIPE].map((spec) => ({
    spec,
    spanMs: Math.round(spec.durationSec * spec.speed * 1000),
  })).sort((a, b) => b.spanMs - a.spanMs || a.spec.index - b.spec.index);
  const available = [...sources].sort((a, b) => b.usableMs - a.usableMs || b.qualityScore - a.qualityScore || a.clipKey.localeCompare(b.clipKey));
  const assigned = new Map();
  const unused = new Set(available.map((s) => s.clipKey));
  for (const cut of cutsBySpan) {
    const fits = [...unused]
      .map((key) => sources.find((s) => s.clipKey === key))
      .filter((s) => s.usableMs >= cut.spanMs)
      .sort((a, b) => (a.usableMs - b.usableMs) || a.clipKey.localeCompare(b.clipKey));
    if (!fits.length) {
      const err = new Error(
        `ERR_POOL_INSUFFICIENT_DURATION: no unused Long source can hold cut ${cut.spec.index} ` +
          `(${cut.spec.durationSec}s @ ${cut.spec.speed}x = ${cut.spanMs}ms). Need 54 distinct Long sources covering ${cfg.longTargetMs}ms.`
      );
      err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
      throw err;
    }
    // Best fit keeps the longest sources available for the longest cuts.
    const picked = fits[0];
    unused.delete(picked.clipKey);
    assigned.set(cut.spec.index, { source: picked, spanMs: cut.spanMs, spec: cut.spec });
  }
  const segments = [];
  let clock = 0;
  for (const spec of LONG_CUT_RECIPE) {
    const row = assigned.get(spec.index);
    const picked = row.source;
    const win = takeWindow(picked, row.spanMs);
    if (!win) {
      const err = new Error(`ERR_POOL_INSUFFICIENT_DURATION: could not extract Long window for cut ${spec.index}.`);
      err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
      throw err;
    }
    picked.usedCuts += 1;
    picked.usedWindows.push({ startMs: win.startMs, endMs: win.endMs, cut: spec.index });
    const actualOut = Number((((win.endMs - win.startMs) / 1000) / spec.speed).toFixed(3));
    segments.push({
      index: spec.index,
      durationSec: actualOut,
      state: spec.state,
      section: spec.section,
      act: spec.act,
      motion: spec.motion,
      speed: spec.speed,
      progress: spec.progress,
      start: Number(clock.toFixed(3)),
      left: { clipKey: picked.clipKey, start: msToSec(win.startMs), end: msToSec(win.endMs), speed: spec.speed },
      right: null,
    });
    clock = Number((clock + actualOut).toFixed(3));
  }
  const used = sources.filter((s) => s.usedCuts > 0);
  if (used.length < cfg.longDistinctMin || used.length !== cfg.longCutCount) {
    const err = new Error(`ERR_LONG_DISTINCT_SOURCES: only ${used.length} distinct Long sources, need ${cfg.longDistinctMin} (and 54 unique cuts).`);
    err.code = 'ERR_LONG_DISTINCT_SOURCES';
    throw err;
  }
  const keys = used.map((s) => s.clipKey);
  if (new Set(keys).size !== keys.length) {
    const err = new Error('ERR_CLIP_REPEATED: Long cut source keys are not unique.');
    err.code = 'ERR_CLIP_REPEATED';
    throw err;
  }
  return { segments, clock, usedSources: used };
}

export function allocateAndBuildEpisode({ episodeId, rawPool, historyIndex, config = {} }) {
  const cfg = { ...ALLOC_DEFAULTS, ...config };
  const requiredTotal = Math.max(cfg.minCleanPool, cfg.shortClipCount + cfg.longCutCount);
  const normalized = normalizePoolClips(rawPool);
  const { clean, rejected } = filterAndDedupePool(normalized, historyIndex, cfg);

  if (clean.length < requiredTotal) {
    const err = new Error(
      `ERR_POOL_TOO_SMALL: Need >= ${requiredTotal} clean unique clips after history/VOD dedup ` +
        `(22 Short + 54 Long, zero shared/zero repeats), got ${clean.length} (rejected ${rejected.length}). ` +
        `The 19-23 clip fallback cannot be applied under the standing zero-clip law.`
    );
    err.code = 'ERR_POOL_TOO_SMALL';
    err.details = { requiredTotal, cleanCount: clean.length, rejected };
    throw err;
  }

  const scored = scoreQuality(clean);
  const byQuality = (a, b) => (b.qualityScore - a.qualityScore) || a.clipKey.localeCompare(b.clipKey);
  const longEligible = scored.filter((c) => c.usableMs >= cfg.longMinClipMs).sort((a, b) => {
    // Prefer capacity for the 54 distinct Long cuts, then quality.
    return (b.usableMs - a.usableMs) || (b.qualityScore - a.qualityScore) || a.clipKey.localeCompare(b.clipKey);
  });
  if (longEligible.length < cfg.longCutCount) {
    const err = new Error(
      `ERR_INSUFFICIENT_LONG_CLIPS: Need >= ${cfg.longCutCount} clean clips >= ${cfg.longMinClipMs}ms for 54 distinct Long cuts, got ${longEligible.length}.`
    );
    err.code = 'ERR_INSUFFICIENT_LONG_CLIPS';
    throw err;
  }

  // Choose 54 distinct Long sources with enough non-overlapping capacity for the
  // 54-cut recipe; reserve 22 other clips for the Short. Start with the 54
  // longest/highest-quality eligible clips, swapping in extra capacity if needed.
  const requiredSourceMs = LONG_CUT_RECIPE.reduce((sum, c) => sum + Math.round(c.durationSec * c.speed * 1000), 0);
  let longChosen = longEligible.slice(0, cfg.longCutCount);
  let longCapMs = longChosen.reduce((s, c) => s + c.usableMs, 0);
  const spare = longEligible.slice(cfg.longCutCount);
  if (longCapMs < requiredSourceMs) {
    for (const extra of spare) {
      if (longCapMs >= requiredSourceMs) break;
      longChosen.sort((a, b) => a.usableMs - b.usableMs);
      if (extra.usableMs > longChosen[0].usableMs) {
        longCapMs += extra.usableMs - longChosen[0].usableMs;
        longChosen[0] = extra;
      }
    }
  }
  if (longCapMs < requiredSourceMs) {
    const err = new Error(
      `ERR_POOL_INSUFFICIENT_DURATION: 54 distinct Long sources hold ${msToSec(longCapMs)}s, ` +
        `need ${msToSec(requiredSourceMs)}s of non-overlapping source time for ${LONG_TARGET_SECONDS}s of cuts.`
    );
    err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
    throw err;
  }

  const longKeySet = new Set(longChosen.map((c) => c.clipKey));
  const shortRemaining = scored.filter((c) => !longKeySet.has(c.clipKey) && c.usableMs >= cfg.shortMinClipMs).sort(byQuality);
  if (shortRemaining.length < cfg.shortClipCount) {
    const err = new Error(`ERR_POOL_TOO_SMALL: only ${shortRemaining.length} clips remain for 22 Short clips after reserving 54 Long sources.`);
    err.code = 'ERR_POOL_TOO_SMALL';
    throw err;
  }
  const shortChosen = shortRemaining.slice(0, cfg.shortClipCount);
  if (shortChosen.some((c) => c.usableMs < 2500)) {
    const err = new Error('ERR_POOL_INSUFFICIENT_DURATION: a Short clip is shorter than 2.5 s.');
    err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
    throw err;
  }

  // Strict disjointness and zero repeats within a video.
  const shortSet = new Set(shortChosen.map((c) => c.clipKey));
  if (shortSet.size !== cfg.shortClipCount) throw new Error(`ERR_ALLOC_SIZE_INVARIANT: short=${shortSet.size}`);
  if (longKeySet.size !== cfg.longCutCount) throw new Error(`ERR_ALLOC_SIZE_INVARIANT: long=${longKeySet.size}`);
  for (const k of shortSet) if (longKeySet.has(k)) throw new Error(`ERR_ALLOC_DISJOINT_INVARIANT: shared key ${k}`);

  const shortBuild = makeShortSegments(shortChosen);
  const longBuild = makeLongSegments(longChosen, cfg);

  // Motion / dead-air prevention: before rendering, check each selected source
  // window against the gate's 4 fps 3% changed-pixel rule. Static source
  // windows are moved to a safer window of the same clip, or swapped with an
  // unused clean clip; if no safe window exists, fail closed.
  let motionRepairs = 0;
  const decodePath = (clip) => clip?.raw?.path || clip?.path || null;
  if (typeof cfg.motionCheck === 'function') {
    const byKey = new Map(scored.map((c) => [c.clipKey, c]));
    const usedKeys = new Set([
      ...shortBuild.segments.map((x) => x.left.clipKey),
      ...longBuild.segments.map((x) => x.left.clipKey),
    ]);
    const spanCache = new Map();
    const spansFor = (clip) => {
      if (!spanCache.has(clip.clipKey)) {
        const spans = typeof cfg.clipScan === 'function' ? (cfg.clipScan(clip) || []) : [];
        spanCache.set(clip.clipKey, spans);
      }
      return spanCache.get(clip.clipKey);
    };
    const limitFor = (kind) => (kind === 'short' ? 0.95 : 1.6);
    const windowOk = (clip, startSec, spanSec, kind) => {
      const verdict = cfg.motionCheck(clip, startSec, spanSec, kind);
      const max = verdict && typeof verdict === 'object' ? Number(verdict.maxStaticSec) : (verdict ? 0 : Infinity);
      if (verdict && typeof verdict === 'object' && 'ok' in verdict) return Boolean(verdict.ok);
      return Number.isFinite(max) && max <= limitFor(kind);
    };
    const repairSegments = (segments, kind) => {
      for (const seg of segments) {
        const current = byKey.get(seg.left.clipKey);
        if (!current) throw new Error(`ERR_MOTION_SOURCE_MISSING: ${kind} cut ${seg.index} clip ${seg.left.clipKey}`);
        const spanMs = Math.round((Number(seg.left.end) - Number(seg.left.start)) * 1000);
        if (windowOk(current, Number(seg.left.start), spanMs / 1000, kind)) continue;
        const preferredCenterMs = ((Number(seg.left.start) + Number(seg.left.end)) / 2) * 1000;
        let nextClip = current;
        let nextWindow = findSafeWindowStart(spansFor(current), current.usableStartMs, current.usableEndMs, spanMs, kind, preferredCenterMs);
        if (!nextWindow) {
          const candidates = scored
            .filter((c) => !usedKeys.has(c.clipKey) && c.usableMs >= spanMs && decodePath(c))
            .sort((a, b) => (b.qualityScore - a.qualityScore) || a.clipKey.localeCompare(b.clipKey));
          for (const cand of candidates) {
            const center = cand.usableStartMs + Math.round((cand.usableMs - spanMs) / 2);
            const w = findSafeWindowStart(spansFor(cand), cand.usableStartMs, cand.usableEndMs, spanMs, kind, center);
            if (w) { nextClip = cand; nextWindow = w; break; }
          }
        }
        if (!nextWindow) {
          const err = new Error(
            `ERR_MOTION_UNSAFE_POOL: ${kind} cut ${seg.index} (${current.clipKey}) has no window without dead air and no unused clean clip can replace it.`
          );
          err.code = 'ERR_MOTION_UNSAFE_POOL';
          throw err;
        }
        if (nextClip.clipKey !== current.clipKey) {
          usedKeys.delete(current.clipKey);
          usedKeys.add(nextClip.clipKey);
        }
        seg.left.clipKey = nextClip.clipKey;
        seg.left.start = msToSec(nextWindow.startMs);
        seg.left.end = msToSec(nextWindow.startMs + spanMs);
        motionRepairs += 1;
      }
    };
    repairSegments(shortBuild.segments, 'short');
    repairSegments(longBuild.segments, 'long');
  }

  const finalShortKeys = shortBuild.segments.map((x) => x.left.clipKey);
  const finalLongKeys = longBuild.segments.map((x) => x.left.clipKey);
  const finalShortSet = new Set(finalShortKeys);
  const finalLongSet = new Set(finalLongKeys);
  if (finalShortSet.size !== cfg.shortClipCount) throw new Error(`ERR_ALLOC_REPEAT_INVARIANT: short=${finalShortSet.size}`);
  if (finalLongSet.size !== cfg.longCutCount) throw new Error(`ERR_ALLOC_REPEAT_INVARIANT: long=${finalLongSet.size}`);
  for (const k of finalShortSet) {
    if (finalLongSet.has(k)) throw new Error(`ERR_ALLOC_DISJOINT_INVARIANT: shared key ${k} after motion repair`);
  }

  const shortDuration = Number(shortBuild.segments.reduce((s, x) => s + x.durationSec, 0).toFixed(3));
  const longDuration = Number(longBuild.segments.reduce((s, x) => s + x.durationSec, 0).toFixed(3));
  if (Math.abs(shortDuration - SHORT_TARGET_SECONDS) > 0.05) {
    const err = new Error(`ERR_SHORT_DURATION: got ${shortDuration}s, need ${SHORT_TARGET_SECONDS}s.`);
    err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
    throw err;
  }
  if (Math.abs(longDuration - LONG_TARGET_SECONDS) > 0.05) {
    const err = new Error(`ERR_LONG_DURATION: got ${longDuration}s, need ${LONG_TARGET_SECONDS}s.`);
    err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
    throw err;
  }

  // Sanity: no repeated source clip key in either video and max 8 cuts/source.
  const longCounts = new Map();
  for (const seg of longBuild.segments) longCounts.set(seg.left.clipKey, (longCounts.get(seg.left.clipKey) || 0) + 1);
  for (const [k, n] of longCounts) {
    if (n > cfg.longMaxCutsPerSource) throw new Error(`ERR_LONG_CUTS_PER_SOURCE: ${k} has ${n} cuts > ${cfg.longMaxCutsPerSource}`);
  }

  const cutShort = {
    version: 3,
    episodeId,
    kind: 'short',
    aspect: '9:16',
    allocator: ALLOCATOR,
    canvas: { width: 1080, height: 1920 },
    grade: 'eq=contrast=1.08:saturation=1.14:brightness=0.01,unsharp=5:5:0.6:5:5:0.0',
    clips: buildClipsManifest([...finalShortKeys].map((k) => normalized.find((c) => c.clipKey === k)).filter(Boolean)),
    segments: shortBuild.segments,
  };
  const cutLong = {
    version: 3,
    episodeId,
    kind: 'long',
    aspect: '16:9',
    allocator: ALLOCATOR,
    canvas: { width: 1920, height: 1080 },
    grade: 'eq=contrast=1.08:saturation=1.14:brightness=0.01,unsharp=5:5:0.6:5:5:0.0',
    clips: buildClipsManifest([...finalLongKeys].map((k) => normalized.find((c) => c.clipKey === k)).filter(Boolean)),
    segments: longBuild.segments,
  };

  return {
    cutShort,
    cutLong,
    allocationStats: {
      cleanPoolSize: clean.length,
      rejectedCount: rejected.length,
      shortMeanQuality: Number(([...finalShortKeys].reduce((sum, k) => sum + (scored.find((c) => c.clipKey === k)?.qualityScore || 0), 0) / finalShortKeys.length).toFixed(4)),
      longMeanQuality: Number(([...finalLongKeys].reduce((sum, k) => sum + (scored.find((c) => c.clipKey === k)?.qualityScore || 0), 0) / finalLongKeys.length).toFixed(4)),
      longNaturalCapSec: msToSec(longCapMs),
      shortCuts: cutShort.segments.length,
      longCuts: cutLong.segments.length,
      shortDistinctClips: finalShortSet.size,
      longDistinctSources: finalLongSet.size,
      motionRepaired: motionRepairs,
      shortDurationSec: shortDuration,
      longDurationSec: longDuration,
      sharedClipCount: 0,
    },
  };
}
