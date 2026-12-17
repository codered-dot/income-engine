// stream/lib/allocate.mjs
export const ALLOC_DEFAULTS = Object.freeze({
  shortClipCount: 12,
  longPairCount: 14,          // 14 dual-pane pairs = 28 unique clips; 12 + 28 = 40
  shortMinClipMs: 4_500,
  longMinClipMs: 18_000,
  shortTargetMs: 39_000,
  hookDurationMs: 3_000,
  longTargetMs: 540_000,
  longMinTotalMs: 510_000,
  longMinSegmentMs: 18_000,
  longMinSpeed: 0.95,
  vodOverlapTolSec: 2.0,
});

function toMs(sec) {
  return Math.round(Number(sec) * 1000);
}

function msToSec(ms) {
  return Number((ms / 1000).toFixed(3));
}

export function normalizePoolClips(rawPool) {
  const arr = Array.isArray(rawPool) ? rawPool : rawPool?.clips || [];
  return arr
    .map((c) => {
      const clipKey = String(c.clipKey ?? c.key ?? c.id ?? c.slug ?? '').trim();
      const durationSec = Number(c.durationSec ?? c.duration ?? c.seconds ?? 0);
      const durationMs = toMs(durationSec);
      const usableStartMs = toMs(c.usableStartSec ?? 0);
      const usableEndMs = c.usableEndSec != null ? toMs(c.usableEndSec) : durationMs;
      const views = Number(c.views ?? c.viewCount ?? c.view_count ?? 0);
      const createdAtMs = c.createdAt || c.posted_at ? Date.parse(c.createdAt ?? c.posted_at) : 0;
      const peakSec = Number.isFinite(Number(c.peakSec)) ? Number(c.peakSec) : null;
      return {
        raw: c,
        clipKey,
        durationSec,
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

  // Sort deterministically by views DESC, createdAt DESC, clipKey ASC before clustering
  eligible.sort((a, b) => (b.views - a.views) || (b.createdAtMs - a.createdAtMs) || a.clipKey.localeCompare(b.clipKey));

  // Cluster intra-pool duplicates (same clipKey, sha256, or overlapping VOD span)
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

function optimalLongPairs(longClips) {
  const sorted = [...longClips].sort((a, b) => b.usableMs - a.usableMs || b.qualityScore - a.qualityScore);
  const pairs = [];
  for (let i = 0; i < sorted.length; i += 2) {
    const a = sorted[i];
    const b = sorted[i + 1];
    // Put higher-quality clip on left pane
    const [left, right] = a.qualityScore >= b.qualityScore ? [a, b] : [b, a];
    pairs.push({
      left,
      right,
      capMs: Math.min(left.usableMs, right.usableMs),
      avgQ: (left.qualityScore + right.qualityScore) / 2,
    });
  }
  const totalCapMs = pairs.reduce((acc, p) => acc + p.capMs, 0);
  return { pairs, totalCapMs };
}

function extractSingleWindowMs(clip, srcDurMs) {
  if (srcDurMs > clip.usableMs) {
    throw new Error(`Clip ${clip.clipKey} usableMs=${clip.usableMs} < required ${srcDurMs}`);
  }
  const centerMs =
    clip.peakSec !== null
      ? toMs(clip.peakSec)
      : clip.usableStartMs + Math.round(clip.usableMs * 0.45);
  let startMs = Math.round(centerMs - srcDurMs / 2);
  if (startMs < clip.usableStartMs) startMs = clip.usableStartMs;
  if (startMs + srcDurMs > clip.usableEndMs) startMs = clip.usableEndMs - srcDurMs;
  const endMs = startMs + srcDurMs;
  return { start: msToSec(startMs), end: msToSec(endMs) };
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

export function allocateAndBuildEpisode({ episodeId, rawPool, historyIndex, config = {} }) {
  const cfg = { ...ALLOC_DEFAULTS, ...config };
  const requiredTotal = cfg.shortClipCount + cfg.longPairCount * 2; // 12 + 28 = 40

  const normalized = normalizePoolClips(rawPool);
  const { clean, rejected } = filterAndDedupePool(normalized, historyIndex, cfg);

  if (clean.length < requiredTotal) {
    const err = new Error(
      `ERR_POOL_TOO_SMALL: Need >= ${requiredTotal} clean unique clips after history/VOD dedup, got ${clean.length} (rejected ${rejected.length}).`
    );
    err.code = 'ERR_POOL_TOO_SMALL';
    err.details = { requiredTotal, cleanCount: clean.length, rejected };
    throw err;
  }

  const scored = scoreQuality(clean);
  const byQuality = (a, b) => (b.qualityScore - a.qualityScore) || a.clipKey.localeCompare(b.clipKey);
  const shortOnly = scored.filter((c) => c.usableMs < cfg.longMinClipMs).sort(byQuality);
  const longEligible = scored.filter((c) => c.usableMs >= cfg.longMinClipMs).sort(byQuality);

  if (longEligible.length < cfg.longPairCount * 2) {
    const err = new Error(
      `ERR_INSUFFICIENT_LONG_CLIPS: Need >= ${cfg.longPairCount * 2} clips >= ${cfg.longMinClipMs}ms, got ${longEligible.length}.`
    );
    err.code = 'ERR_INSUFFICIENT_LONG_CLIPS';
    throw err;
  }

  // Reserve short-only clips (up to 12, highest quality first)
  const shortReserved = shortOnly.slice(0, cfg.shortClipCount);
  const needShort = cfg.shortClipCount - shortReserved.length;
  const activeCount = needShort + cfg.longPairCount * 2;

  // Keep top activeCount from longEligible by quality; retain extra as swap reserve
  const activeLongEligible = longEligible.slice(0, activeCount);
  const surplus = longEligible.slice(activeCount);

  let shortHook = null;
  let longAnchor = null;
  const shortChosen = [...shortReserved];
  const longChosen = [];

  if (needShort === 0) {
    shortHook = shortChosen[0];
    longChosen.push(...activeLongEligible);
    longAnchor = longChosen[0];
  } else {
    // Top-2 viral opener lock: shorter goes to Short hook, longer goes to Long anchor
    const [top0, top1, ...rest] = activeLongEligible;
    if (shortReserved.length > 0 && shortReserved[0].qualityScore >= top1.qualityScore) {
      shortHook = shortReserved[0];
      longAnchor = top0;
      longChosen.push(top0);
      rest.unshift(top1);
    } else {
      if (top0.usableMs <= top1.usableMs) {
        shortHook = top0;
        longAnchor = top1;
      } else {
        shortHook = top1;
        longAnchor = top0;
      }
      shortChosen.push(shortHook);
      longChosen.push(longAnchor);
    }

    const remShort = cfg.shortClipCount - shortChosen.length;
    if (remShort > 0) {
      const pickedIndices = new Set();
      for (let j = 0; j < remShort; j += 1) {
        const lo = Math.floor((j * rest.length) / remShort);
        const hi = Math.floor(((j + 1) * rest.length) / remShort);
        let bestIdx = lo;
        let bestScore = -Infinity;
        for (let idx = lo; idx < hi; idx += 1) {
          const cand = rest[idx];
          const s = 0.65 * cand.qualityScore - 0.35 * cand.durNorm;
          if (s > bestScore) {
            bestScore = s;
            bestIdx = idx;
          }
        }
        pickedIndices.add(bestIdx);
        shortChosen.push(rest[bestIdx]);
      }
      rest.forEach((c, idx) => {
        if (!pickedIndices.has(idx)) longChosen.push(c);
      });
    } else {
      longChosen.push(...rest);
    }
  }

  // Bounded quality-preserving duration swap if Long pairs fall below target
  let { pairs, totalCapMs } = optimalLongPairs(longChosen);
  if (totalCapMs < cfg.longTargetMs) {
    // First try upgrading shortest Long clips with longer Surplus clips
    surplus.sort((a, b) => b.usableMs - a.usableMs);
    for (const sup of surplus) {
      if (totalCapMs >= cfg.longTargetMs) break;
      longChosen.sort((a, b) => a.usableMs - b.usableMs);
      if (sup.usableMs > longChosen[0].usableMs && longChosen[0].clipKey !== longAnchor.clipKey) {
        longChosen[0] = sup;
        ({ pairs, totalCapMs } = optimalLongPairs(longChosen));
      }
    }

    // Then bounded swaps between non-hook Short and Long within +/- 0.35 quality band
    let improved = true;
    while (totalCapMs < cfg.longTargetMs && improved) {
      improved = false;
      let bestSwap = null;
      let bestGain = 0;
      for (let si = 0; si < shortChosen.length; si += 1) {
        const sClip = shortChosen[si];
        if (sClip.clipKey === shortHook.clipKey) continue;
        for (let li = 0; li < longChosen.length; li += 1) {
          const lClip = longChosen[li];
          if (lClip.clipKey === longAnchor.clipKey) continue;
          if (lClip.usableMs < cfg.shortMinClipMs) continue;
          if (sClip.usableMs <= lClip.usableMs) continue;
          if (Math.abs(sClip.qualityScore - lClip.qualityScore) > 0.35) continue;

          const trialLong = [...longChosen];
          trialLong[li] = sClip;
          const trial = optimalLongPairs(trialLong);
          const gain = trial.totalCapMs - totalCapMs;
          if (gain > bestGain) {
            bestGain = gain;
            bestSwap = { si, li };
          }
        }
      }
      if (bestSwap) {
        const tmp = shortChosen[bestSwap.si];
        shortChosen[bestSwap.si] = longChosen[bestSwap.li];
        longChosen[bestSwap.li] = tmp;
        ({ pairs, totalCapMs } = optimalLongPairs(longChosen));
        improved = true;
      }
    }
  }

  // Fail closed if natural Long pair capacity cannot reach minimum duration
  const maxReachableAtMinSpeed = Math.floor(totalCapMs / cfg.longMinSpeed);
  if (maxReachableAtMinSpeed < cfg.longMinTotalMs) {
    const err = new Error(
      `ERR_POOL_INSUFFICIENT_DURATION: Optimal 14 Long pairs yield ${msToSec(totalCapMs)}s ` +
        `(max ${msToSec(maxReachableAtMinSpeed)}s @ ${cfg.longMinSpeed}x), below required ${msToSec(cfg.longMinTotalMs)}s.`
    );
    err.code = 'ERR_POOL_INSUFFICIENT_DURATION';
    throw err;
  }

  // Assert strict disjointness before building segment timelines
  const shortSet = new Set(shortChosen.map((c) => c.clipKey));
  const longSet = new Set(longChosen.map((c) => c.clipKey));
  if (shortSet.size !== cfg.shortClipCount || longSet.size !== cfg.longPairCount * 2) {
    throw new Error(`ERR_ALLOC_SIZE_INVARIANT: short=${shortSet.size}, long=${longSet.size}`);
  }
  for (const k of shortSet) {
    if (longSet.has(k)) throw new Error(`ERR_ALLOC_DISJOINT_INVARIANT: shared key ${k}`);
  }

  // Build SHORT timeline (Segment 0 = 3.0s hook, Segments 1..11 = 3.273s -> 39.000s)
  const shortRest = shortChosen
    .filter((c) => c.clipKey !== shortHook.clipKey)
    .sort((a, b) => b.qualityScore - a.qualityScore);
  // Retention pacing wave: alternate higher/lower ranks, keeping strong closer at end
  const wavedShort = [];
  let lo = 0;
  let hi = shortRest.length - 1;
  while (lo <= hi) {
    if (lo === hi) wavedShort.push(shortRest[lo]);
    else {
      wavedShort.push(shortRest[hi], shortRest[lo]);
    }
    lo += 1;
    hi -= 1;
  }
  const shortOrdered = [shortHook, ...wavedShort];
  const nonHookCount = shortOrdered.length - 1;
  const remMs = cfg.shortTargetMs - cfg.hookDurationMs;
  const baseSegMs = Math.floor(remMs / nonHookCount);
  const shortSegments = shortOrdered.map((clip, idx) => {
    const outMs =
      idx === 0
        ? cfg.hookDurationMs
        : idx === shortOrdered.length - 1
          ? remMs - baseSegMs * (nonHookCount - 1)
          : baseSegMs;
    const speed = 1.0;
    const win = extractSingleWindowMs(clip, outMs);
    return {
      index: idx,
      durationSec: msToSec(outMs),
      left: { clipKey: clip.clipKey, start: win.start, end: win.end, speed },
      right: null,
    };
  });

  // Build LONG timeline (Water-fill to 540s if totalCapMs >= 540s; else gentle speed >= 0.95)
  const anchorIdx = pairs.findIndex(
    (p) => p.left.clipKey === longAnchor.clipKey || p.right.clipKey === longAnchor.clipKey
  );
  const anchorPair = pairs[anchorIdx];
  const otherPairs = pairs.filter((_, i) => i !== anchorIdx).sort((a, b) => b.avgQ - a.avgQ);
  const finalePair = otherPairs.shift();
  const midPairs = [];
  let pLo = 0;
  let pHi = otherPairs.length - 1;
  while (pLo <= pHi) {
    if (pLo === pHi) midPairs.push(otherPairs[pLo]);
    else midPairs.push(otherPairs[pLo], otherPairs[pHi]);
    pLo += 1;
    pHi -= 1;
  }
  const orderedPairs = [anchorPair, ...midPairs, finalePair].filter(Boolean);

  let segOutDurationsMs;
  let pairSpeed = 1.0;

  if (totalCapMs >= cfg.longTargetMs) {
    // Water-fill above floor so every segment stays within [minSeg, pair.capMs] and sums to 540,000ms
    const bases = orderedPairs.map((p) => Math.min(p.capMs, cfg.longMinSegmentMs));
    const baseSum = bases.reduce((a, b) => a + b, 0);
    const slacks = orderedPairs.map((p, i) => Math.max(0, p.capMs - bases[i]));
    const slackSum = Math.max(1, slacks.reduce((a, b) => a + b, 0));
    const needExtra = Math.max(0, cfg.longTargetMs - baseSum);

    let running = 0;
    segOutDurationsMs = orderedPairs.map((p, i) => {
      if (i === orderedPairs.length - 1) {
        return Math.min(p.capMs, cfg.longTargetMs - running);
      }
      const add = Math.floor((needExtra * slacks[i]) / slackSum);
      const val = Math.min(p.capMs, bases[i] + add);
      running += val;
      return val;
    });
  } else if (totalCapMs >= cfg.longMinTotalMs) {
    // Already in [510s, 540s) at 1.0x natural speed; use full non-repeating clip capacities
    segOutDurationsMs = orderedPairs.map((p) => p.capMs);
  } else {
    // Between totalCapMs/0.95 >= 510s: apply uniform subtle speed >= 0.95
    pairSpeed = Number(Math.max(cfg.longMinSpeed, totalCapMs / cfg.longTargetMs).toFixed(3));
    segOutDurationsMs = orderedPairs.map((p) => Math.floor(p.capMs / pairSpeed));
  }

  const longSegments = orderedPairs.map((pair, idx) => {
    const outMs = segOutDurationsMs[idx];
    const srcMs = Math.min(pair.capMs, Math.round(outMs * pairSpeed));
    const actualOutMs = Math.round(srcMs / pairSpeed);
    const wLeft = extractSingleWindowMs(pair.left, srcMs);
    const wRight = extractSingleWindowMs(pair.right, srcMs);
    return {
      index: idx,
      durationSec: msToSec(actualOutMs),
      left: { clipKey: pair.left.clipKey, start: wLeft.start, end: wLeft.end, speed: pairSpeed },
      right: { clipKey: pair.right.clipKey, start: wRight.start, end: wRight.end, speed: pairSpeed },
    };
  });

  const cutShort = {
    version: 2,
    episodeId,
    kind: 'short',
    aspect: '9:16',
    clips: buildClipsManifest(shortChosen),
    segments: shortSegments,
  };

  const cutLong = {
    version: 2,
    episodeId,
    kind: 'long',
    aspect: '16:9',
    clips: buildClipsManifest(longChosen),
    segments: longSegments,
  };

  return {
    cutShort,
    cutLong,
    allocationStats: {
      cleanPoolSize: clean.length,
      rejectedCount: rejected.length,
      shortMeanQuality: Number(
        (shortChosen.reduce((s, c) => s + c.qualityScore, 0) / shortChosen.length).toFixed(4)
      ),
      longMeanQuality: Number(
        (longChosen.reduce((s, c) => s + c.qualityScore, 0) / longChosen.length).toFixed(4)
      ),
      longNaturalCapSec: msToSec(totalCapMs),
    },
  };
}
