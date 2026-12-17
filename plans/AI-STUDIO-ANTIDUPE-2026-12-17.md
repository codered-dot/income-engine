# AI Studio — Gemini 4 Hydrogen (Extra High): anti-duplication fix design for the video pipeline, 2026-12-17

# Automated Video Pipeline Fix Specification: Disjoint Pool Allocation, Deterministic Gate (`stream/guard.mjs`), Planner/Render/Queue Hardening & Pre-Upload Verification

> **Scope & Truthfulness Note:** Because the repository source files (`stream/plan.mjs`, `stream/edit.mjs`, `stream/run.mjs`, `stream/queue.mjs`, `stream/guard.mjs`, `stream/pools/*`, `stream/episodes/*`) were not attached in this environment, line-by-line existing internals were not directly inspected and no tests were executed here. The root-cause reconstruction is derived strictly from the observed cut-file artifacts (`30` shared source clip keys, `12` short segments built from `4` clips repeated `3×`, matching the first `4` `left`-side clips of `cut-long.json`), and all code below includes explicit schema-normalization adapters so it drops cleanly into your Node ESM (`*.mjs`) pipeline.

---

## Executive Diagnosis & The 40-Clip Capacity Theorem

Before designing the allocator, prove the mathematical capacity bounds of a **40-clip Twitch pool** under the hard invariants:
1. A source clip may appear in **at most 1 segment** across the entire episode (`cut-short.json` $\cup$ `cut-long.json`).
2. `left` and `right` within the same segment must be **distinct** clips (`left !== right`).
3. Twitch clips have a platform-enforced hard maximum duration of **60.0 s** (typically 20–45 s usable).
4. Target durations: **SHORT $\approx 39\text{ s}$** (with 3 s hook), **LONG $\approx 540\text{ s}$ (9 min)**.

### Pigeonhole Proof Why Short Must Be Single-Clip Segments (12) While Long Is Dual-Pane (14 Pairs = 28)

Let $S$ be the number of Short segments and $L$ be the number of dual-pane (`left` + `right`) Long segments:

- **If Short used 2 distinct clips per segment (`left` + `right`):**
  $$S = 12 \implies 24\text{ clips consumed by Short}$$
  $$40 - 24 = 16\text{ clips remaining for Long} \implies L \le 8\text{ dual-pane segments}$$
  Even in the impossible case where all 16 remaining Twitch clips are the maximum **60.0 s**, $8 \times 60\text{ s} = 480\text{ s} = 8.0\text{ min} < 9\text{ min}$ (and with typical 30–35 s clips, only 4.0–4.7 min). **Mathematically impossible.**

- **Optimal Exact Partition (`12 + 28 = 40`):**
  - **SHORT (`12` clips):** **12 single-pane 9:16 segments** ($1\text{ clip/segment} = 12\text{ clips}$). Segment 0 is the `3.0 s` hook; segments 1–11 average `3.273 s` = **`39.000 s`** total. Every Short segment needs only $\ge 4.5\text{ s}$ of source clip duration. (Matches the existing 12-segment Short format.)
  - **LONG (`28` clips):** **14 dual-pane (`left` + `right`) 16:9 segments** ($2\text{ clips/segment} = 28\text{ clips}$). Average pair duration needed to hit $540\text{ s}$ is $540 / 14 \approx 38.57\text{ s}$ (or $\ge 36.4\text{ s}$ at `0.95x` gentle pacing; minimum acceptable total `510.0 s` = 8.5 min).
  - **Alternative if `stream/edit.mjs` strictly forces dual-pane (`left` + `right`) on 9:16 Shorts:** Short must drop from `12` segments to **`6` dual-pane segments (`12` clips)** (`3.0 s` hook + `5 × 7.2 s = 39.0 s`), preserving `28` clips (`14` dual-pane segments) for Long. The code below supports this via a single config flag (`SHORT_DUAL_PANE = false` default, `true` if required).

---

## 1. Disjoint Pool Allocation Algorithm (`40 -> 12 SHORT + 28 LONG`)

### 1.1 Pre-Partition Canonical Deduplication & History Scrubbing

Two different Twitch clip slugs can represent the **exact same live broadcast moment** clipped by two viewers. Deduping solely by `clipKey` would allow the same moment (under two slugs) to slip into Short and Long. Before partitioning:

1. **Canonicalize every clip $c$ in `stream/pools/<ep>.json`**:
   - Primary key: `clipKey` (Twitch clip slug/ID).
   - Secondary content identity: `sha256` of downloaded media file (if available) + `vodId` and `[vodOffsetSec, vodOffsetSec + clipDurationSec]` (from Twitch Helix clip metadata).
   - Usable source span `[usableStartMs, usableEndMs]` (defaults to `[0, durationMs]`).
2. **History Exclusion (Fail-Safe against past episodes)**:
   - Reject $c$ if `c.clipKey` $\in \text{HistoryKeys}$ OR `c.sha256` $\in \text{HistoryHashes}$.
   - Reject $c$ if `c.vodId` matches any historical clip and its VOD span $[v_s, v_e]$ overlaps within tolerance $\tau_{\text{vod}}$ (default `2.0 s`, i.e., $\min(v_{e1}, v_{e2}) - \max(v_{s1}, v_{s2}) > -\tau_{\text{vod}}$).
3. **Intra-Pool VOD / Content Clustering**:
   - Within the candidate pool itself, group any clips sharing the same `sha256` OR sharing `vodId` with overlapping `[vodOffset, vodOffset + dur]` within $\tau_{\text{vod}}$. Keep **only the highest-view, longest clip** per cluster; discard duplicates.
4. **Media Health Filter**:
   - Reject any clip missing a verified file/duration or with `usableDuration < SHORT_MIN_CLIP_MS` (`4500 ms`).

> **Operational Recommendation (Zero Spend):** Have the upstream Twitch fetcher pull **50–55 raw clips** (Twitch Helix API is free) and apply steps 1–4 before writing `stream/pools/<ep>.json` with $\ge 40$ clean clips. That guarantees history attrition never starves `stream/plan.mjs`.

### 1.2 Exact Partition Budgets & Fail-Closed Thresholds

| Parameter | Value | Enforcement |
|---|---:|---|
| Minimum clean post-dedup pool size (`MIN_POOL_CLIPS`) | `40` | **Fail closed** (`ERR_POOL_TOO_SMALL`) if `< 40` |
| Short clip allocation (`SHORT_CLIPS`) | `12` | Exact (`12` segments $\times$ `1` clip; `0` reuse) |
| Long clip allocation (`LONG_CLIPS`) | `28` | Exact (`14` dual-pane segments $\times$ `2` clips; `0` reuse) |
| Short minimum clip duration (`SHORT_MIN_CLIP_MS`) | `4,500 ms` | Clips `< 4,500 ms` rejected in Step 1 |
| Long minimum clip duration (`LONG_MIN_CLIP_MS`) | `18,000 ms` | Clips `< 18,000 ms` cannot enter Long |
| Short target output duration (`SHORT_TARGET_MS`) | `39,000 ms` | Hook `3,000 ms` + 11 $\times$ `3,273 ms` (exact) |
| Long acceptable output duration (`[LONG_MIN_MS, LONG_MAX_MS]`) | `[510,000, 570,000] ms` | Target `540,000 ms`; **fail closed** (`ERR_POOL_INSUFFICIENT_DURATION`) if optimal `min`-pairing $< 510,000\text{ ms}$ |
| Speed bounds (`[MIN_SPEED, MAX_SPEED]`) | `[0.94, 1.20]` | Prevents stretching short clips via extreme slow-mo |

### 1.3 Quality / Views Division: Duration-Aware Stratified Partitioning

Why naive splits fail:
- **Top-12 by views $\to$ Short, Bottom-28 $\to$ Long:** Starves the 9-minute video of all viral clips, destroying Long retention.
- **Top-28 $\to$ Long, Bottom-12 $\to$ Short:** Kills Short's 3-second swipe-away rate with low-quality clips.
- **Random split:** Unreproducible and can trap 55 s clips in Short while leaving 19 s clips in Long.

Instead, use a **4-phase deterministic algorithm**:

1. **Composite Quality Score $Q(c) \in [0, 1]$**:
   - Rank clean clips deterministically by `(views DESC, createdAt DESC, clipKey ASC)`.
   - Assign percentile quality rank $q_{\text{rank}}(c) = 1 - \frac{\text{rank}(c)}{\max(1, N - 1)}$.
   - Optionally blend view velocity $\log(1 + \text{views/ageHours})$ if `createdAt` is present:
     $$Q(c) = 0.75 \cdot q_{\text{rank}}(c) + 0.25 \cdot q_{\text{velocity}}(c)$$
   - Normalize duration within the pool: $d_{\text{norm}}(c) = \frac{\text{dur}(c) - d_{\min}}{\max(1, d_{\max} - d_{\min})}$.

2. **Short-Only Duration Bucket (`4.5 s <= dur < 18.0 s`)**:
   - Any clip too short for Long ($< 18\text{ s}$) goes straight into `shortReserved` (up to `12`, highest $Q(c)$ first).
   - Check remaining `longEligible` clips ($\text{dur} \ge 18\text{ s}$): if `longEligible.length < 28`, **fail closed** (`ERR_INSUFFICIENT_LONG_CLIPS`).
   - If `longEligible.length > (12 - shortReserved.length) + 28` (surplus clips from an over-40 pool), keep the top `needShort + 28` by $0.75 Q(c) + 0.25 d_{\text{norm}}(c)$ as `activePool`, and hold extras as `surplusPool` for fallback swaps.

3. **Top-2 Viral Opener Lock + Stratified Bucket Split**:
   - Let `needShort = 12 - shortReserved.length`.
   - Sort `activePool` by $Q(c)$ descending.
   - **Opener Lock (if `needShort >= 1`):** Compare `activePool[0]` and `activePool[1]` (the two highest-quality clips):
     - Assign the **shorter** one to `shortHook` (unless `shortReserved[0]` already beats `activePool[1]` in $Q$), and assign the **longer** one to `longAnchor` (guaranteed segment 0 of Long!).
     - Both videos receive a top-2 viral opener, and Long keeps the longer clip.
   - **Stratified Remainder (`remShort = needShort - 1`):**
     - Partition the remaining `M = activePool.length - 2` clips evenly into `remShort` contiguous quality strata (every ~3 clips).
     - From each stratum $j$, pick 1 clip for Short maximizing:
       $$\text{shortPick}(c) = 0.65 \cdot Q(c) - 0.35 \cdot d_{\text{norm}}(c)$$
       Within each narrow quality tier, this prefers shorter high-view clips for Short (which only needs ~3.3 s) while leaving 45–60 s high-view clips for Long—keeping $\mathbb{E}[Q(\text{Short})] \approx \mathbb{E}[Q(\text{Long})]$.
   - All unselected clips (`28` total) form `longClips`.

4. **Optimal Long Pairing (Rearrangement Inequality) & Bounded Swap Safeguard**:
   - **Theorem:** To maximize $\sum_{i=0}^{13} \min(\text{dur}(\text{left}_i), \text{dur}(\text{right}_i))$ over 28 clips without repeating any clip, sort `longClips` by `usableDuration DESC` and pair adjacent items: `(0,1), (2,3), ..., (26,27)`.
   - Compute natural dual-pane capacity $T_{\text{nat}} = \sum_{i=0}^{13} \min(\text{dur}(L_i), \text{dur}(R_i))$.
   - **If $T_{\text{nat}} < 510\text{ s}$:** Perform greedy bounded swaps between non-hook `shortClips` and `longClips` (within quality delta $|\Delta Q| \le 0.35$ where `short.dur > long.dur >= 4.5 s`) maximizing $\Delta T_{\text{nat}}$ (and pulling longer high-quality clips from `surplusPool` if present) until $T_{\text{nat}} \ge 540\text{ s}$ or no improving swap exists.
   - **Fail Closed:** Compute `maxReachableMs = Math.floor(T_nat / LONG_MIN_SPEED)` (with `LONG_MIN_SPEED = 0.95`, i.e., at most 5% pacing adjustment). If `maxReachableMs < 510_000`, **fail closed** (`ERR_POOL_INSUFFICIENT_DURATION`).
   - **Moment Allocation & Pacing:**
     - **Long:** If $T_{\text{nat}} \ge 540\text{ s}$, use `speed = 1.0` and water-fill/trim each pair proportionally down to exact `540,000 ms` (never exceeding `min(left.usable, right.usable)`). If $510\text{ s} \le T_{\text{nat}} < 540\text{ s}$, keep `speed = 1.0` at full $T_{\text{nat}}$ (already inside `[510 s, 570 s]`, or gentle `speed >= 0.95` to reach `540 s` if configured). Place the `longAnchor` pair at **Segment 0**; order remaining 13 pairs in a wave arc (strong peaks at 25%, 50%, 75%, and finale at Segment 13).
     - **Short:** **Segment 0** = `shortHook` (`outDur = 3,000 ms`). Segments 1–11 = remaining 11 clips ordered in a retention wave (`3,273 ms` each, `3,270 ms` on seg 11 $\implies$ exact `39,000 ms`). Each segment extracts **exactly 1** climax window `[startMs, endMs]` of length `round(outDurMs * speed)` using exact integer millisecond math.
   - **Partition Assert:** Explicitly verify `shortKeys ∩ longKeys === ∅` and scope `cut-short.json`'s `clips` map strictly to those 12 keys and `cut-long.json`'s `clips` map strictly to those 28 keys before writing.

---

## 2. Planner Invariants & Deterministic Gate Script (`stream/guard.mjs`)

### 2.1 Formal Invariants (`I1`–`I8`)

Let $S$ = `cut-short.json`, $L$ = `cut-long.json`, $H$ = all prior episodes in `stream/episodes/*` $\cup$ `stream/history/used-clips.json`, and $\tau$ = `--tolerance` (default `0.5 s` / `500 ms` start/end overlap padding).

Two source intervals $[s_1, e_1]$ and $[s_2, e_2]$ collide under tolerance $\tau$ iff:
$$\min(e_1, e_2) - \max(s_1, s_2) > -\tau$$
*(Equivalently, any overlap OR gap strictly smaller than $\tau$ seconds is blocked.)*

1. **`I1` — Schema, Bounds & Tight Manifest:** Valid JSON, finite $0 \le \text{start} < \text{end} \le \text{sourceDuration} + 0.05\text{ s}$, `speed` $\in [0.80, 1.35]$, and if `clips` manifest exists: $\text{Set}(\text{Object.keys}(cut.\text{clips})) \equiv \text{Set}(\text{segmentClipKeys}(cut))$ (catches the 30-key dictionary leak in `cut-short.json`!).
2. **`I2` — Intra-Video Single-Use Clip:** Within $S$ and within $L$, every clip key appears in **at most 1 segment** and never in both `left` and `right` of the same segment (`left !== right`).
3. **`I3` — Intra-Video Unique Moments:** Within $S$ and within $L$, no two slots collide on `(clipKey, start, end)`, `(sha256, start, end)`, or `(vodId, vodStart, vodEnd)` within $\tau$.
4. **`I4` — Short $\cap$ Long Disjoint Clips:** $\text{Clips}(S) \cap \text{Clips}(L) = \emptyset$ (checking **both** `segments` keys and top-level `clips` keys, plus `sha256` hashes).
5. **`I5` — Short $\cap$ Long Disjoint Moments:** Zero interval overlap within $\tau$ between $S$ and $L$ on `(clipKey, start, end)`, `(sha256, start, end)`, or `(vodId, vodStart, vodEnd)`.
6. **`I6` — Past Episode Non-Reappearance:** Zero clip keys or `sha256` hashes from any past episode in `stream/episodes/<other>` or `stream/history/used-clips.json` may reappear in $S$ or $L$, and zero `[start, end]` / VOD intervals overlap within $\tau$.
   - *Operational handling for the 7 already-published buggy episodes (`never delete published videos`):* They remain indexed in $H$ to permanently retire all their clips from future episodes. Only `--all-episodes` historical audit accepts an explicit `legacy-allowlist.json` for those immutable past folders while still blocking any new violation.
7. **`I7` — Format, Segment Count, Hook & Sync Bounds:**
   - Short: `segments.length === 12` (or `6` if dual-pane), `segments[0]` duration $\in [2.7\text{ s}, 3.3\text{ s}]$ (`3 s` hook), total output duration $\in [36.0\text{ s}, 42.0\text{ s}]$.
   - Long: `segments.length >= 12` (nominal `14`), `left` and `right` output durations synced within `0.10 s`, total output duration $\in [510.0\text{ s}, 570.0\text{ s}]$.
8. **`I8` — Publish Hash Integrity (`--mode publish`):** `stream/episodes/<ep>/render-manifest.json` must exist, rendered `short` and `long` video files must exist and be non-empty, and `cutShortSha256` / `cutLongSha256` must match the exact SHA-256 of the current `cut-short.json` and `cut-long.json` (prevents publishing pre-fix stale renders!).

### 2.2 Gate Script Contract (`stream/guard.mjs`)

- **CLI Usage:**
  ```bash
  node stream/guard.mjs --episode <ep> [--mode plan|render|publish] [--tolerance 0.5] \
    [--episodes-dir stream/episodes] [--history stream/history/used-clips.json] \
    [--pool stream/pools/<ep>.json] [--json] [--deterministic]
  ```
  Or explicit file paths:
  ```bash
  node stream/guard.mjs --short path/to/cut-short.json --long path/to/cut-long.json --mode render --json
  ```
- **Exit Codes:**
  - `0` (`PASS`): All invariants verified; safe to proceed.
  - `2` (`INVARIANT_VIOLATION`): One or more uniqueness, overlap, cross-video, past-episode, manifest-bloat, or duration invariants failed. **Hard block on render and publish.**
  - `3` (`INPUT_OR_SCHEMA_ERROR`): Missing/unparseable JSON, invalid timestamps/schema, or corrupt history ledger. **Fail closed.**
  - `4` (`RENDER_STALE_OR_MISSING`): In `--mode publish`, `render-manifest.json` or MP4 files are missing or SHA-256 hashes do not match the validated cut files.
- **Deterministic JSON Output Schema:**
  ```json
  {
    "ok": false,
    "status": "INVARIANT_VIOLATION",
    "exitCode": 2,
    "mode": "render",
    "episode": "ep-042",
    "toleranceSec": 0.5,
    "hashes": {
      "cutShortSha256": "...",
      "cutLongSha256": "..."
    },
    "stats": {
      "shortSegments": 12,
      "shortUniqueClips": 4,
      "shortManifestClips": 30,
      "shortDurationSec": 39.0,
      "longSegments": 15,
      "longUniqueClips": 30,
      "longManifestClips": 30,
      "longDurationSec": 540.0,
      "sharedClipCount": 30,
      "pastEpisodeOverlapCount": 0
    },
    "violations": [
      {
        "code": "CLIP_REUSED_WITHIN_VIDEO",
        "severity": "FATAL",
        "video": "short",
        "segmentIndex": 4,
        "slot": "left",
        "clipKey": "clip_01",
        "relatedVideo": "short",
        "relatedEpisode": "ep-042",
        "relatedSegmentIndex": 0,
        "overlapSec": null,
        "toleranceSec": 0.5,
        "message": "Clip \"clip_01\" appears in multiple segments within short (seg 0 and seg 4).",
        "detail": { "firstSlot": "left", "secondSlot": "left" }
      }
    ]
  }
  ```

### 2.3 Drop-In Implementation: `stream/guard.mjs`

```javascript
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
  shortMaxDurationSec: 42.0,
  shortExpectedSegments: 12,
  shortDualPane: false,
  hookMinSec: 2.7,
  hookMaxSec: 3.3,
  longMinDurationSec: 510.0,
  longMaxDurationSec: 570.0,
  longMinSegments: 12,
  minSpeed: 0.80,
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
  if (shortData.segmentCount !== options.shortExpectedSegments) {
    violations.push({
      code: 'DURATION_OUT_OF_BOUNDS',
      severity: 'FATAL',
      video: 'short',
      segmentIndex: null,
      slot: null,
      clipKey: null,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: null,
      message: `short expected ${options.shortExpectedSegments} segments, got ${shortData.segmentCount}.`,
      detail: { expected: options.shortExpectedSegments, actual: shortData.segmentCount },
    });
  }
  if (
    shortData.totalDurationSec < options.shortMinDurationSec ||
    shortData.totalDurationSec > options.shortMaxDurationSec
  ) {
    violations.push({
      code: 'DURATION_OUT_OF_BOUNDS',
      severity: 'FATAL',
      video: 'short',
      segmentIndex: null,
      slot: null,
      clipKey: null,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: null,
      message: `short total duration ${shortData.totalDurationSec}s outside [${options.shortMinDurationSec}, ${options.shortMaxDurationSec}]s.`,
      detail: { totalDurationSec: shortData.totalDurationSec },
    });
  }
  const hookSlot = shortData.slots.find((s) => s.segmentIndex === 0);
  if (
    hookSlot &&
    hookSlot.outDurSec !== null &&
    (hookSlot.outDurSec < options.hookMinSec || hookSlot.outDurSec > options.hookMaxSec)
  ) {
    violations.push({
      code: 'HOOK_DURATION_INVALID',
      severity: 'FATAL',
      video: 'short',
      segmentIndex: 0,
      slot: hookSlot.side,
      clipKey: hookSlot.clipKey,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: null,
      message: `short hook segment[0] duration ${hookSlot.outDurSec.toFixed(3)}s outside [${options.hookMinSec}, ${options.hookMaxSec}]s.`,
      detail: { hookDurationSec: hookSlot.outDurSec },
    });
  }

  if (longData.segmentCount < options.longMinSegments) {
    violations.push({
      code: 'DURATION_OUT_OF_BOUNDS',
      severity: 'FATAL',
      video: 'long',
      segmentIndex: null,
      slot: null,
      clipKey: null,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: null,
      message: `long expected >= ${options.longMinSegments} segments, got ${longData.segmentCount}.`,
      detail: { min: options.longMinSegments, actual: longData.segmentCount },
    });
  }
  if (
    longData.totalDurationSec < options.longMinDurationSec ||
    longData.totalDurationSec > options.longMaxDurationSec
  ) {
    violations.push({
      code: 'DURATION_OUT_OF_BOUNDS',
      severity: 'FATAL',
      video: 'long',
      segmentIndex: null,
      slot: null,
      clipKey: null,
      relatedVideo: null,
      relatedEpisode: null,
      relatedSegmentIndex: null,
      overlapSec: null,
      toleranceSec: null,
      message: `long total duration ${longData.totalDurationSec}s outside [${options.longMinDurationSec}, ${options.longMaxDurationSec}]s.`,
      detail: { totalDurationSec: longData.totalDurationSec },
    });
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
```

---

## 3. Root Cause Analysis, Code-Level Changes & Test Suite

### 3.1 Why the Current Planner Allowed This (Deduced from Cut-File Artifacts)

Every symptom in the recent 7 episodes (PUBG, WoW, GTA V, GTA VI, ARK, LoL, Hollow Knight) points to four compounding design flaws:

1. **No Disjoint Pool Partitioning (Shared 30-Clip Slice & Shared Manifest):**
   Both `cut-short.json` and `cut-long.json` contain the **exact same 30 source clip keys**. The planner sliced/capped the 40-clip pool down to 30 usable clips once (e.g., 15 `left` + 15 `right` = 30) and handed that exact same 30-key pool/dictionary to both the Short builder and the Long builder without removing consumed clips via an exclusive allocator lock, and serialized the entire 30-clip `clips` dictionary into both JSON files.
2. **Short Segment Builder Cycled/Sub-Sliced `top4` (`4 × 3 = 12`):**
   Both Long and Short sorted the pool deterministically by the same score (e.g., `views DESC`). Long assigned `left` clips starting at rank 0 (`long.segments[0..3].left`). Short took only `clips.slice(0, 4)` (or `long.segments.slice(0, 4).map(s => s.left)`) and produced 12 segments (`~3.25 s` $\times$ `12` = `39 s`) by repeating or extracting 3 sub-windows (`[t0, t0+3.25]`, `[t1, t1+3.25]`, `[t2, t2+3.25]`) from each of those 4 clips (`4 × 3 = 12`).
3. **Naive Moment-Only or Missing Guard Check in `stream/guard.mjs`:**
   Checking only `(clipKey, start, end)` tuple equality allows the **same source clip** to appear in 3 segments as long as `[start, end]` shifts by a few seconds, and never caught Short $\cap$ Long sharing, unreferenced manifest bloat, `vodId` overlap, or past-episode reuse.
4. **Un-gated `edit.mjs` $\to$ `run.mjs` $\to$ `queue.mjs` Handoff:**
   `stream/edit.mjs` rendered whatever JSON existed without running `guard`, and `stream/queue.mjs` uploaded to YouTube, Rumble, TikTok, Odysee, and Dailymotion without verifying `guard --mode publish` or binding rendered MP4s to validated cut-file hashes.

### 3.2 Exact Code-Level Changes

#### A. New Core Disjoint Allocator: `stream/lib/allocate.mjs`

```javascript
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
      const durationSec = Number(c.durationSec ?? c.duration ?? 0);
      const durationMs = toMs(durationSec);
      const usableStartMs = toMs(c.usableStartSec ?? 0);
      const usableEndMs = c.usableEndSec != null ? toMs(c.usableEndSec) : durationMs;
      const views = Number(c.views ?? c.viewCount ?? c.view_count ?? 0);
      const createdAtMs = c.createdAt ? Date.parse(c.createdAt) : 0;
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
  const shortOnly = scored.filter((c) => c.usableMs < cfg.longMinClipMs);
  const longEligible = scored.filter((c) => c.usableMs >= cfg.longMinClipMs);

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
```

#### B. Updated Planner Entrypoint: `stream/plan.mjs`

```javascript
// stream/plan.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { allocateAndBuildEpisode } from './lib/allocate.mjs';
import { assertValidEpisode, loadHistoryIndex } from './guard.mjs';

function writeJsonAtomic(targetPath, obj) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmp = `${targetPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, targetPath);
}

export function planEpisode({
  episode,
  poolPath = `stream/pools/${episode}.json`,
  episodesDir = 'stream/episodes',
  historyPath = 'stream/history/used-clips.json',
  toleranceSec = 0.5,
}) {
  if (!episode) throw new Error('planEpisode requires an episode identifier.');
  if (!fs.existsSync(poolPath)) throw new Error(`Missing pool file: ${poolPath}`);

  const rawPool = JSON.parse(fs.readFileSync(poolPath, 'utf8'));
  const epDir = path.join(episodesDir, episode);
  const shortPath = path.join(epDir, 'cut-short.json');
  const longPath = path.join(epDir, 'cut-long.json');

  const historyIndex = loadHistoryIndex({
    episodesDir,
    historyPath,
    currentEpisode: episode,
    currentShortPath: shortPath,
    currentLongPath: longPath,
  });

  const { cutShort, cutLong, allocationStats } = allocateAndBuildEpisode({
    episodeId: episode,
    rawPool,
    historyIndex,
  });

  // Write to staging files first, validate via guard before atomic promotion
  const stageShort = `${shortPath}.stage.json`;
  const stageLong = `${longPath}.stage.json`;
  writeJsonAtomic(stageShort, cutShort);
  writeJsonAtomic(stageLong, cutLong);

  let report;
  try {
    report = assertValidEpisode({
      episode,
      shortPath: stageShort,
      longPath: stageLong,
      episodesDir,
      historyPath,
      poolPath,
      toleranceSec,
      mode: 'plan',
    });
    fs.renameSync(stageShort, shortPath);
    fs.renameSync(stageLong, longPath);
  } catch (err) {
    if (fs.existsSync(stageShort)) fs.rmSync(stageShort, { force: true });
    if (fs.existsSync(stageLong)) fs.rmSync(stageLong, { force: true });
    throw err;
  }

  return { shortPath, longPath, allocationStats, report };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const epIdx = process.argv.indexOf('--episode');
  const episode = epIdx >= 0 ? process.argv[epIdx + 1] : process.argv[2];
  try {
    const res = planEpisode({ episode });
    console.log(JSON.stringify({ ok: true, episode, ...res.allocationStats, stats: res.report.stats }, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ ok: false, code: err.code || 'PLAN_FAILED', message: err.message, report: err.report || null }, null, 2));
    process.exit(err.exitCode || 2);
  }
}
```

#### C. Render / Verify / Queue / Runner Integration Changes

1. **`stream/edit.mjs` (Pre-Render Gate + Single-Pane 9:16 Short + Render Hash Manifest):**
   - At the start of `renderEpisode(episode)`:
     ```javascript
     import { assertValidEpisode } from './guard.mjs';
     import fs from 'node:fs';
     import path from 'node:path';

     const guardReport = assertValidEpisode({ episode, mode: 'render' });
     ```
     This blocks `ffmpeg` from ever starting on a duplicate/shared/history-colliding cut file.
   - In the Short segment filtergraph builder, handle `seg.right === null` by cropping/scaling `seg.left` full-bleed `1080x1920` (9:16) with zoom/pan/speed/color-grade/burned captions (no duplicate pane). Keep dual-pane side-by-side (`960x1080` + `960x1080` $\to$ `1920x1080`) for Long segments where both `left` and `right` are populated.
   - Immediately upon `ffmpeg` finishing both outputs, write `stream/episodes/<ep>/render-manifest.json` atomically:
     ```javascript
     const manifest = {
       episode,
       renderedAt: new Date().toISOString(),
       cutShortSha256: guardReport.hashes.cutShortSha256,
       cutLongSha256: guardReport.hashes.cutLongSha256,
       shortVideoPath: path.resolve(shortOutPath),
       longVideoPath: path.resolve(longOutPath),
     };
     fs.writeFileSync(
       path.join('stream/episodes', episode, 'render-manifest.json'),
       `${JSON.stringify(manifest, null, 2)}\n`
     );
     ```

2. **`stream/queue.mjs` (Last-Line Pre-Publish Gate + Idempotent Ledger Lock):**
   - Before uploading to **any** platform (YouTube, Rumble, TikTok, Odysee, Dailymotion):
     ```javascript
     import { assertValidEpisode } from './guard.mjs';

     // Fails with exitCode 2 (cut invalid) or 4 (stale/missing render vs cut hash)
     assertValidEpisode({ episode, mode: 'publish' });
     ```
   - Track per-platform publish receipt (`publish-state.json`) so partial network failures retry only missing platforms without re-uploading or deleting published videos.

3. **`stream/run.mjs` (Fail-Closed Pipeline + Append-Only History Commit):**
   - Orchestrate strictly in order:
     1. `planEpisode({ episode })` (already enforces in-process `guard --mode plan`)
     2. Spawn/run `stream/edit.mjs` (enforces `guard --mode render` + writes `render-manifest.json`)
     3. Run `assertValidEpisode({ episode, mode: 'publish' })`
     4. Call `stream/queue.mjs`
     5. **Append** all 40 used clip records (`episode`, `video`, `segmentIndex`, `clipKey`, `start`, `end`, `sha256`, `vodId`, `vodOffsetSec`) atomically to `stream/history/used-clips.json` (never removing prior entries). If any step throws, abort immediately with `process.exit(err.exitCode || 1)`.

4. **`.github/workflows/` CI Hardening:**
   - Add `concurrency: { group: stream-episode-pipeline, cancel-in-progress: false }` so parallel cron/dispatch runs cannot race on the same pools or `used-clips.json`.
   - Run `node --test test/*.test.mjs` on every PR/push, and run `node stream/guard.mjs --episode "$EP" --mode publish --json` as a mandatory step gating the upload job.

---

### 3.3 Automated Test Suite (`test/planner-guard.test.mjs`, Zero-Dependency `node:test`)

```javascript
// test/planner-guard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyEpisode, EXIT_CODES, sha256File } from '../stream/guard.mjs';
import { planEpisode } from '../stream/plan.mjs';

function makeTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'codered-test-'));
  fs.mkdirSync(path.join(root, 'episodes'), { recursive: true });
  fs.mkdirSync(path.join(root, 'pools'), { recursive: true });
  fs.mkdirSync(path.join(root, 'history'), { recursive: true });
  return root;
}

function makePool(count = 40, prefix = 'clip', opts = {}) {
  return Array.from({ length: count }, (_, i) => ({
    clipKey: `${prefix}_${String(i).padStart(2, '0')}`,
    durationSec: opts.durationFn ? opts.durationFn(i) : 38 + (i % 15),
    views: 50000 - i * 900,
    vodId: opts.sameVod ? 'vod_shared' : `vod_${prefix}_${i}`,
    vodOffsetSec: opts.sameVod ? i * (opts.vodStepSec ?? 100) : 100,
  }));
}

test('reproduces and blocks the exact 30-shared-key / 4x3 short bug', () => {
  const root = makeTempWorkspace();
  const epDir = path.join(root, 'episodes', 'pubg-bad');
  fs.mkdirSync(epDir, { recursive: true });

  const shared30 = {};
  for (let i = 0; i < 30; i += 1) {
    shared30[`c_${i}`] = { clipKey: `c_${i}`, durationSec: 40 };
  }
  const longSegments = Array.from({ length: 15 }, (_, i) => ({
    index: i,
    durationSec: 36,
    left: { clipKey: `c_${i}`, start: 0, end: 36, speed: 1.0 },
    right: { clipKey: `c_${i + 15}`, start: 0, end: 36, speed: 1.0 },
  }));
  // Short uses 4 source clips (c_0..c_3) each repeated 3 times = 12 segments
  const shortSegments = Array.from({ length: 12 }, (_, i) => {
    const k = `c_${i % 4}`;
    const win = Math.floor(i / 4) * 5;
    return {
      index: i,
      durationSec: 3.25,
      left: { clipKey: k, start: win, end: win + 3.25, speed: 1.0 },
      right: null,
    };
  });

  fs.writeFileSync(path.join(epDir, 'cut-long.json'), JSON.stringify({ clips: shared30, segments: longSegments }));
  fs.writeFileSync(path.join(epDir, 'cut-short.json'), JSON.stringify({ clips: shared30, segments: shortSegments }));

  const report = verifyEpisode({
    episode: 'pubg-bad',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    mode: 'render',
  });

  assert.equal(report.ok, false);
  assert.equal(report.exitCode, EXIT_CODES.INVARIANT_VIOLATION);
  const codes = new Set(report.violations.map((v) => v.code));
  assert.ok(codes.has('UNREFERENCED_MANIFEST_CLIPS'));
  assert.ok(codes.has('CLIP_REUSED_WITHIN_VIDEO'));
  assert.ok(codes.has('SHORT_LONG_CLIP_SHARED'));
  assert.ok(codes.has('SHORT_LONG_MOMENT_OVERLAP'));
});

test('plans 40-clip pool into 12 unique Short + 28 unique Long clips with zero overlap & balanced quality', () => {
  const root = makeTempWorkspace();
  const poolPath = path.join(root, 'pools', 'ep-001.json');
  fs.writeFileSync(poolPath, JSON.stringify({ clips: makePool(40, 'ep1') }));

  const res = planEpisode({
    episode: 'ep-001',
    poolPath,
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
  });

  assert.equal(res.report.ok, true);
  assert.equal(res.report.stats.shortSegments, 12);
  assert.equal(res.report.stats.shortUniqueClips, 12);
  assert.equal(res.report.stats.shortManifestClips, 12);
  assert.equal(res.report.stats.shortDurationSec, 39.0);
  assert.equal(res.report.stats.longSegments, 14);
  assert.equal(res.report.stats.longUniqueClips, 28);
  assert.equal(res.report.stats.longManifestClips, 28);
  assert.equal(res.report.stats.sharedClipCount, 0);
  assert.ok(res.report.stats.longDurationSec >= 510 && res.report.stats.longDurationSec <= 570);
  // Both videos receive strong clips (mean quality gap bounded)
  assert.ok(Math.abs(res.allocationStats.shortMeanQuality - res.allocationStats.longMeanQuality) < 0.25);
});

test('fails closed when pool has < 40 clips or Long pairs lack duration', () => {
  const root = makeTempWorkspace();
  const smallPool = path.join(root, 'pools', 'ep-small.json');
  fs.writeFileSync(smallPool, JSON.stringify({ clips: makePool(39, 's') }));

  assert.throws(
    () =>
      planEpisode({
        episode: 'ep-small',
        poolPath: smallPool,
        episodesDir: path.join(root, 'episodes'),
        historyPath: path.join(root, 'history', 'used-clips.json'),
      }),
    /ERR_POOL_TOO_SMALL/
  );

  const shortClipsPool = path.join(root, 'pools', 'ep-shortdur.json');
  fs.writeFileSync(
    shortClipsPool,
    JSON.stringify({ clips: makePool(40, 'd', { durationFn: () => 20 }) })
  );
  assert.throws(
    () =>
      planEpisode({
        episode: 'ep-shortdur',
        poolPath: shortClipsPool,
        episodesDir: path.join(root, 'episodes'),
        historyPath: path.join(root, 'history', 'used-clips.json'),
      }),
    /ERR_POOL_INSUFFICIENT_DURATION/
  );
});

test('blocks past-episode clip reappearance and VOD/timestamp overlap tolerance boundaries', () => {
  const root = makeTempWorkspace();
  const ep1Pool = path.join(root, 'pools', 'ep-001.json');
  fs.writeFileSync(ep1Pool, JSON.stringify({ clips: makePool(40, 'ep1') }));
  planEpisode({
    episode: 'ep-001',
    poolPath: ep1Pool,
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
  });

  // Reuse 1 clip from ep-001 in ep-002 -> pool drops to 39 clean clips -> fails closed
  const ep2Clips = [...makePool(39, 'ep2'), { clipKey: 'ep1_00', durationSec: 45, views: 99999 }];
  const ep2Pool = path.join(root, 'pools', 'ep-002.json');
  fs.writeFileSync(ep2Pool, JSON.stringify({ clips: ep2Clips }));

  assert.throws(
    () =>
      planEpisode({
        episode: 'ep-002',
        poolPath: ep2Pool,
        episodesDir: path.join(root, 'episodes'),
        historyPath: path.join(root, 'history', 'used-clips.json'),
      }),
    /ERR_POOL_TOO_SMALL/
  );

  // Direct guard check on tampered ep-002 cut file reusing ep1_00 -> PAST_EPISODE_CLIP_REAPPEARED
  const ep2Dir = path.join(root, 'episodes', 'ep-002');
  fs.cpSync(path.join(root, 'episodes', 'ep-001'), ep2Dir, { recursive: true });
  const r = verifyEpisode({
    episode: 'ep-002',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    toleranceSec: 0.5,
  });
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.code === 'PAST_EPISODE_CLIP_REAPPEARED'));
  assert.ok(r.violations.some((v) => v.code === 'PAST_EPISODE_MOMENT_OVERLAP'));
});

test('publish mode blocks stale renders when cut files change after render, and passes when hashes match', () => {
  const root = makeTempWorkspace();
  const poolPath = path.join(root, 'pools', 'ep-001.json');
  fs.writeFileSync(poolPath, JSON.stringify({ clips: makePool(40, 'ep1') }));
  const { shortPath, longPath } = planEpisode({
    episode: 'ep-001',
    poolPath,
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
  });

  const epDir = path.dirname(shortPath);
  const shortMp4 = path.join(epDir, 'short.mp4');
  const longMp4 = path.join(epDir, 'long.mp4');
  fs.writeFileSync(shortMp4, 'mp4-short');
  fs.writeFileSync(longMp4, 'mp4-long');
  fs.writeFileSync(
    path.join(epDir, 'render-manifest.json'),
    JSON.stringify({
      cutShortSha256: sha256File(shortPath),
      cutLongSha256: sha256File(longPath),
      shortVideoPath: shortMp4,
      longVideoPath: longMp4,
    })
  );

  const okPublish = verifyEpisode({
    episode: 'ep-001',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    mode: 'publish',
  });
  assert.equal(okPublish.ok, true);
  assert.equal(okPublish.exitCode, EXIT_CODES.PASS);

  // Tamper manifest hash -> exitCode 4
  fs.writeFileSync(
    path.join(epDir, 'render-manifest.json'),
    JSON.stringify({
      cutShortSha256: 'deadbeef',
      cutLongSha256: sha256File(longPath),
      shortVideoPath: shortMp4,
      longVideoPath: longMp4,
    })
  );
  const stale = verifyEpisode({
    episode: 'ep-001',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    mode: 'publish',
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.exitCode, EXIT_CODES.RENDER_STALE_OR_MISSING);
});

test('guard CLI emits byte-identical deterministic JSON across invocations', () => {
  const root = makeTempWorkspace();
  const epDir = path.join(root, 'episodes', 'det');
  fs.mkdirSync(epDir, { recursive: true });
  fs.writeFileSync(path.join(epDir, 'cut-short.json'), JSON.stringify({ segments: [{ left: 'a', start: 0, end: 3 }] }));
  fs.writeFileSync(path.join(epDir, 'cut-long.json'), JSON.stringify({ segments: [{ left: 'a', right: 'a', start: 0, end: 3 }] }));

  const runGuard = () => {
    try {
      execFileSync(process.execPath, [
        path.resolve('stream/guard.mjs'),
        '--episode', 'det',
        '--episodes-dir', path.join(root, 'episodes'),
        '--history', path.join(root, 'history', 'used-clips.json'),
        '--json',
      ], { encoding: 'utf8' });
      return '';
    } catch (e) {
      return e.stdout;
    }
  };
  assert.equal(runGuard(), runGuard());
});
```

---

## 4. Copy-Pasteable Pre-Upload Episode Check (`cut-short.json` & `cut-long.json` Alone)

Run this directly from your repo root (replace `stream/episodes/<ep>` with the episode directory to verify, or set `SHORT_JSON` / `LONG_JSON` explicitly). It uses **only built-in Node.js**, supports both nested `{ clipKey, start, end }` and flat `{ left, right, start, end }` segment layouts, checks intra-video uniqueness, `left !== right`, manifest tightness (catches the 30-key bloat), Short $\cap$ Long clip/moment overlap within `TOL=0.5s`, hook bounds, and target durations—and exits `0` only if every check passes:

```bash
EP_DIR="stream/episodes/<ep>" TOL=0.5 node --input-type=module <<'EOF'
import fs from 'node:fs';
import path from 'node:path';

const epDir = process.env.EP_DIR || '.';
const shortPath = process.env.SHORT_JSON || path.join(epDir, 'cut-short.json');
const longPath = process.env.LONG_JSON || path.join(epDir, 'cut-long.json');
const tol = Number(process.env.TOL ?? 0.5);

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function manifestKeys(doc) {
  const raw = doc?.clips ?? doc?.sources;
  if (!raw) return null;
  if (Array.isArray(raw)) return new Set(raw.map((x) => str(typeof x === 'string' ? x : x?.clipKey ?? x?.key ?? x?.id)).filter(Boolean));
  if (typeof raw === 'object') return new Set(Object.keys(raw).map(str).filter(Boolean));
  return new Set();
}

function slotsOf(seg) {
  const out = [];
  for (const side of ['left', 'right']) {
    const v = seg?.[side];
    const alt = seg?.[`${side}Key`] ?? seg?.[`${side}Clip`] ?? seg?.[`${side}ClipKey`];
    if ((v === null || v === undefined) && !alt) continue;
    const o = v && typeof v === 'object' ? v : null;
    const key = str(typeof v === 'string' ? v : o?.clipKey ?? o?.key ?? o?.id ?? o?.slug ?? alt);
    const start = num(o?.start ?? o?.startSec ?? seg?.[`${side}Start`] ?? seg?.start ?? seg?.startSec);
    const speed = num(o?.speed ?? seg?.[`${side}Speed`] ?? seg?.speed) ?? 1.0;
    const dur = num(seg?.duration ?? seg?.durationSec ?? seg?.outDurationSec);
    let end = num(o?.end ?? o?.endSec ?? seg?.[`${side}End`] ?? seg?.end ?? seg?.endSec);
    if (start !== null && end === null && dur !== null) end = Number((start + dur * speed).toFixed(4));
    const outDur = start !== null && end !== null && end > start ? (end - start) / speed : dur;
    out.push({ side, key, start, end, speed, outDur });
  }
  if (out.length === 0) {
    const key = str(seg?.clipKey ?? seg?.clip ?? seg?.key ?? seg?.id);
    if (key) {
      const start = num(seg?.start ?? seg?.startSec);
      const speed = num(seg?.speed) ?? 1.0;
      const dur = num(seg?.duration ?? seg?.durationSec ?? seg?.outDurationSec);
      let end = num(seg?.end ?? seg?.endSec);
      if (start !== null && end === null && dur !== null) end = Number((start + dur * speed).toFixed(4));
      out.push({ side: 'single', key, start, end, speed, outDur: start !== null && end !== null ? (end - start) / speed : dur });
    }
  }
  return out;
}

const errors = [];
const analyze = (name, doc) => {
  if (!Array.isArray(doc?.segments) || doc.segments.length === 0) {
    errors.push(`${name}: missing or empty segments`);
    return { slots: [], keys: new Set(), mKeys: new Set(), totalSec: 0, segCount: 0 };
  }
  const slots = [];
  const seen = new Map();
  let totalSec = 0;

  doc.segments.forEach((seg, idx) => {
    const ss = slotsOf(seg);
    if (ss.length === 0) { errors.push(`${name} seg[${idx}]: no clip slots`); return; }
    if (ss.length === 2 && ss[0].key && ss[0].key === ss[1].key) {
      errors.push(`${name} seg[${idx}]: left === right (${ss[0].key})`);
    }
    totalSec += ss[0].outDur ?? 0;
    for (const s of ss) {
      if (!s.key) { errors.push(`${name} seg[${idx}].${s.side}: missing clipKey`); continue; }
      if (s.start === null || s.end === null || s.end <= s.start) {
        errors.push(`${name} seg[${idx}].${s.side} (${s.key}): invalid [start, end] (${s.start}, ${s.end})`);
      }
      if (seen.has(s.key)) {
        const prev = seen.get(s.key);
        errors.push(`${name}: clip "${s.key}" reused across segments (${prev.idx} & ${idx})`);
        if (prev.start !== null && prev.end !== null && s.start !== null && s.end !== null) {
          const ov = Math.min(prev.end, s.end) - Math.max(prev.start, s.start);
          if (ov > -tol) errors.push(`${name}: moment overlap on "${s.key}" (overlap=${ov.toFixed(3)}s, tol=${tol}s)`);
        }
      } else {
        seen.set(s.key, { idx, start: s.start, end: s.end });
      }
      slots.push({ ...s, idx });
    }
  });

  const mKeys = manifestKeys(doc);
  if (mKeys) {
    const unused = [...mKeys].filter((k) => !seen.has(k));
    if (unused.length > 0) errors.push(`${name}: top-level clips manifest has ${unused.length} unreferenced keys (e.g. ${unused.slice(0, 5).join(', ')})`);
  }
  return { slots, keys: new Set(seen.keys()), mKeys: mKeys || new Set(), totalSec: Number(totalSec.toFixed(2)), segCount: doc.segments.length };
};

const S = analyze('short', read(shortPath));
const L = analyze('long', read(longPath));

const sharedSeg = [...S.keys].filter((k) => L.keys.has(k));
if (sharedSeg.length > 0) errors.push(`SHORT & LONG share ${sharedSeg.length} segment clip(s): ${sharedSeg.slice(0, 10).join(', ')}`);

const sharedMan = [...S.mKeys].filter((k) => L.mKeys.has(k));
if (sharedMan.length > 0) errors.push(`SHORT & LONG share ${sharedMan.length} manifest clip key(s)`);

for (const s of S.slots) {
  for (const l of L.slots) {
    if (s.key !== l.key) continue;
    if (s.start !== null && s.end !== null && l.start !== null && l.end !== null) {
      const ov = Math.min(s.end, l.end) - Math.max(s.start, l.start);
      if (ov > -tol) errors.push(`SHORT/LONG moment overlap on "${s.key}" (overlap=${ov.toFixed(3)}s, tol=${tol}s)`);
    }
  }
}

if (S.segCount !== 12) errors.push(`short segments=${S.segCount} (expected 12)`);
if (S.totalSec < 36 || S.totalSec > 42) errors.push(`short duration=${S.totalSec}s (expected 36..42s)`);
if (S.slots[0]?.outDur != null && (S.slots[0].outDur < 2.7 || S.slots[0].outDur > 3.3)) errors.push(`short hook=${S.slots[0].outDur}s (expected ~3.0s)`);
if (L.totalSec < 510 || L.totalSec > 570) errors.push(`long duration=${L.totalSec}s (expected 510..570s)`);

const summary = {
  ok: errors.length === 0,
  short: { segments: S.segCount, uniqueClips: S.keys.size, manifestClips: S.mKeys.size, durationSec: S.totalSec },
  long: { segments: L.segCount, uniqueClips: L.keys.size, manifestClips: L.mKeys.size, durationSec: L.totalSec },
  sharedSegmentClips: sharedSeg.length,
  sharedManifestClips: sharedMan.length,
  errors,
};
console.log(JSON.stringify(summary, null, 2));
if (errors.length > 0) process.exit(2);
EOF
```
edit
content_copy
more_vert
thumb_up
thumb_down
6:39 PM
·
5m9s
Google AI-Modelle können Fehler machen. Überprüfen Sie daher die Ausgaben.
Use Arrow Up and Arrow Down to select a turn, Enter to jump to it, and Escape to return to the chat.
close
add_circle
key_off
widgets
mic
Run
Ctrl
keyboard_return