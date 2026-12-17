/**
 * The plan for one run: what the Short and the Long are made of, before a frame
 * is drawn.
 *
 *   buildPlan({ trend, pool, day, anchors, frameOk })
 *
 * VIDEO-STUDIO-LAW 2026-12-17 (plans/VIDEO-STUDIO-LAW.md):
 *   - No source moment is shown twice in one clip. Every source window is
 *     allocated once across the Short and the Long. If the same source clip is
 *     used in both, its time windows are disjoint.
 *   - The Short opens with a 3 s hook: three 1 s cuts from three different
 *     clips. The body is 16 tight cuts, 2.0-2.5 s each, all on a 120 BPM beat
 *     grid. Total 39.0 s.
 *   - Every cut has its own speed, camera move, colour grade, burned caption
 *     and the original score/SFX built by stream/sound-design.mjs.
 *   - The Long has a 3 s hook and chapters of 8-20 s from distinct windows,
 *     and lasts 555 s or more.
 *
 * `anchors` maps a clip key to loud-moment start seconds (computed by edit.mjs
 * from the clip audio). When present, the allocator puts each window as close
 * to a loud moment as the free space allows. `frameOk` lets the renderer keep
 * the first hook frame bright. Both are optional so tests stay pure.
 */

export const LAW_VERSION = 2;
export const LAW_TAG = "VIDEO-STUDIO-LAW-2026-12-17";
export const BEAT_BPM = 120;
export const BEAT_SECONDS = 60 / BEAT_BPM;
export const GRADE =
  "eq=contrast=1.08:saturation=1.18:gamma=0.98,colorbalance=rs=0.035:gs=0.01:bs=-0.025,unsharp=5:5:0.7:3:3:0.3";

export const SHORT_HOOK_SECONDS = 3;
export const SHORT_HOOK_CUTS = 3;
export const SHORT_BODY_LENGTHS = [2.5, 2.0, 2.5, 2.0, 2.5, 2.0, 2.5, 2.0, 2.5, 2.0, 2.5, 2.0, 2.5, 2.0, 2.5, 2.0];
export const SHORT_BODY_SPEEDS = [1.0, 1.15, 0.9, 1.2, 1.05, 0.95, 1.12, 1.0, 1.25, 0.92, 1.1, 1.0, 1.18, 0.95, 1.08, 1.05];
export const SHORT_BODY_MOTIONS = ["push_in", "pan_left", "pull_out", "pan_right", "snap_zoom", "drift_left", "tilt_zoom", "pulse"];
export const SHORT_HOOK_SPEEDS = [1.08, 1.15, 1.05];
export const SHORT_HOOK_MOTIONS = ["punch_in", "whip_right", "pulse"];
export const LONG_MIN_SECONDS = 555;
export const LONG_CHAPTER_MAX = 12;
export const LONG_CHAPTER_MIN = 8;
export const ALLOCATION_MARGIN = 0.15;
export const MIN_SHORT_CLIPS = SHORT_HOOK_CUTS + SHORT_BODY_LENGTHS.length;

/** 11897 -> "11.9K", 940 -> "940". Chapter titles are metadata, not picture. */
export function headline(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return String(v);
}

const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const cloneSeg = (seg) => ({ ...seg });
const round = (n, places = 3) => Number(Number(n || 0).toFixed(places));

function clipDuration(clip) {
  const seconds = Number(clip?.seconds);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

/**
 * Free time gaps inside one clip after the windows already allocated to it.
 * A gap has to be at least `span` long to be usable.
 */
export function freeGaps(duration, occupied, span) {
  const min = ALLOCATION_MARGIN;
  const max = duration - ALLOCATION_MARGIN;
  if (!(max - min >= span)) return [];
  const blocked = (occupied || [])
    .map(([a, b]) => [Math.max(min, Number(a) - ALLOCATION_MARGIN), Math.min(max, Number(b) + ALLOCATION_MARGIN)])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let cursor = min;
  for (const [a, b] of blocked) {
    if (a - cursor >= span) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (max - cursor >= span) gaps.push([cursor, max]);
  return gaps;
}

/**
 * Allocate one non-overlapping source window. Loud anchors (seconds) are tried
 * first; if none fits, the largest free gap is used. All values are in source
 * seconds. Returns null when no free window of `span` seconds exists.
 */
export function pickWindow({ duration, occupied = [], span, anchors = [], frameOk = null }) {
  const need = Number(span);
  if (!(duration > 0) || !(need > 0)) return null;
  const gaps = freeGaps(duration, occupied, need);
  if (!gaps.length) return null;

  const starts = [];
  const add = (value) => {
    const v = round(value);
    if (!Number.isFinite(v)) return;
    if (!starts.some((x) => Math.abs(x - v) < 0.02)) starts.push(v);
  };
  for (const [a, b] of gaps) {
    const last = b - need;
    add(a);
    add(last);
    add(a + (last - a) / 2);
    for (const anchor of anchors || []) {
      const value = Number(anchor);
      if (!Number.isFinite(value)) continue;
      if (value >= a - 0.001 && value <= last + 0.001) add(value);
      else add(value < a ? a : last);
    }
  }
  const usable = anchors.map(Number).filter(Number.isFinite);
  const distance = (value) => {
    if (!usable.length) return 0;
    return Math.min(...usable.map((a) => Math.abs(value - a)));
  };
  const inGap = (value) => gaps.some(([a, b]) => value >= a - 0.002 && value + need <= b - 0.002 + 0.01);
  const ordered = starts
    .filter(inGap)
    .sort((a, b) => {
      const d = distance(a) - distance(b);
      if (Math.abs(d) > 1e-6) return d;
      // No anchors: prefer the earlier free window, then the middle.
      return a - b;
    });
  for (const start of ordered) {
    if (frameOk && !frameOk(start)) continue;
    return { start, span: round(need), end: round(start + need) };
  }
  return null;
}

/**
 * Allocate a list of requests in priority order. Each request:
 *   { id, clipKey, seconds, speed, priority, kind, section, index }
 * Returns a Map id -> { start, end, span } and throws if any request cannot be
 * given a unique window (never silently reuses a moment).
 */
export function allocateUniqueWindows({ clips, requests, anchors = {}, frameOk = null }) {
  const byKey = new Map((clips || []).map((c) => [c.key, c]));
  const occupied = new Map();
  const out = new Map();
  const pending = [...requests].sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) || (a.index ?? 0) - (b.index ?? 0));
  for (const request of pending) {
    const clip = byKey.get(request.clipKey);
    if (!clip) throw new Error(`clip ${request.clipKey} is not in the pool`);
    const span = round(Number(request.seconds) * Number(request.speed));
    if (!(span > 0)) throw new Error(`request ${request.id} has no positive span`);
    if (!occupied.has(clip.key)) occupied.set(clip.key, []);
    const used = occupied.get(clip.key);
    const window = pickWindow({
      duration: clipDuration(clip),
      occupied: used,
      span,
      anchors: anchors[clip.key] || [],
      frameOk: request.id === "short-hook-1" ? (start) => !frameOk || frameOk(clip.key, start) : null,
    });
    if (!window) {
      throw new Error(
        `NO_UNIQUE_WINDOW ${request.clipKey}: need ${span.toFixed(2)} s of free source, clip is ${clipDuration(clip).toFixed(2)} s`,
      );
    }
    used.push([window.start, window.end]);
    out.set(request.id, window);
  }
  return out;
}

/** Collect every source moment in an episode's cut data. */
export function momentsOf({ shortSegments = [], longHook = [], longSegments = [] }) {
  const moments = [];
  const add = (seg, where) => {
    const key = seg.clip || seg.key;
    const start = Number(seg.source_start ?? seg.sourceStart);
    const end = Number(seg.source_end ?? seg.sourceEnd);
    if (!key || !Number.isFinite(start) || !Number.isFinite(end)) return;
    moments.push({ where, id: seg.id || `${where}-${seg.index}`, clip: key, start, end });
  };
  for (const seg of shortSegments) add(seg, "short");
  for (const seg of longHook) add(seg, "long-hook");
  for (const seg of longSegments) add(seg, "long");
  return moments;
}

/**
 * The uniqueness gate on cut data. Two source windows of the same clip must
 * never overlap (a 0.01 s tolerance for rounding). Returns every overlap found.
 */
export function assertUniqueMoments(input) {
  const moments = momentsOf(input);
  const byClip = new Map();
  for (const moment of moments) {
    if (!byClip.has(moment.clip)) byClip.set(moment.clip, []);
    byClip.get(moment.clip).push(moment);
  }
  const overlaps = [];
  for (const [clip, list] of byClip) {
    const sorted = [...list].sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      if (cur.start < prev.end - 0.01) overlaps.push({ clip, a: prev, b: cur, overlap_seconds: round(prev.end - cur.start) });
    }
  }
  const distinctClips = new Set(moments.map((m) => m.clip)).size;
  const shortClips = moments.filter((m) => m.where === "short").map((m) => m.clip);
  const shortRepeats = shortClips.filter((key, i) => shortClips.indexOf(key) !== i);
  return {
    ok: moments.length > 0 && overlaps.length === 0,
    moments: moments.length,
    distinctClips,
    overlaps,
    short_repeated_clips: [...new Set(shortRepeats)],
  };
}

export function buildPlan({ trend, pool, day, slugSuffix = "", at = new Date().toISOString(), anchors = {}, frameOk = null }) {
  const subject = pool.subject || pool.topic || pool.game;
  if (!subject?.name) throw new Error("pool has no subject, topic or game name");
  const name = String(subject.name);
  const category = String(pool.category || subject.category || "gaming").toLowerCase();
  const clips = [...pool.clips].sort((a, b) => b.views - a.views || String(a.key).localeCompare(String(b.key)));
  if (clips.length < MIN_SHORT_CLIPS) {
    throw new Error(`POOL_TOO_SMALL_FOR_UNIQUE_SHORT: ${clips.length} clips, need ${MIN_SHORT_CLIPS} distinct clips`);
  }
  const viewers = subject.twitch_viewers ?? 0;

  const requests = [];
  const meta = new Map();
  const shortClips = clips.slice(0, MIN_SHORT_CLIPS);
  const hookClips = shortClips.slice(0, SHORT_HOOK_CUTS);
  const bodyClips = shortClips.slice(SHORT_HOOK_CUTS);

  // ---- Short: 3 s hook + 16 body cuts = 39.0 s, every clip used once ------
  hookClips.forEach((clip, i) => {
    const seconds = 1.0;
    const speed = SHORT_HOOK_SPEEDS[i];
    const id = `short-hook-${i + 1}`;
    requests.push({ id, clipKey: clip.key, seconds, speed, priority: 100 - i, kind: "short", section: "hook", index: i + 1 });
    meta.set(id, { clip, seconds, speed, motion: SHORT_HOOK_MOTIONS[i], section: "hook" });
  });
  bodyClips.forEach((clip, i) => {
    const seconds = SHORT_BODY_LENGTHS[i];
    const speed = SHORT_BODY_SPEEDS[i];
    const id = `short-body-${i + 1}`;
    requests.push({ id, clipKey: clip.key, seconds, speed, priority: 80 - i, kind: "short", section: "body", index: i + 4 });
    meta.set(id, { clip, seconds, speed, motion: SHORT_BODY_MOTIONS[i % SHORT_BODY_MOTIONS.length], section: "body" });
  });

  // ---- Long hook: 3 x 1 s from the top clips, disjoint from Short ---------
  let longHookCount = 0;
  const longHookRequests = [];
  for (const clip of clips) {
    if (longHookCount >= SHORT_HOOK_CUTS) break;
    const id = `long-hook-${longHookCount + 1}`;
    const seconds = 1.0;
    const speed = SHORT_HOOK_SPEEDS[longHookCount];
    const request = { id, clipKey: clip.key, seconds, speed, priority: 70 - longHookCount, kind: "long", section: "hook", index: longHookCount + 1 };
    requests.push(request);
    meta.set(id, { clip, seconds, speed, motion: SHORT_HOOK_MOTIONS[longHookCount], section: "hook" });
    longHookRequests.push(id);
    longHookCount += 1;
  }

  // Allocate Short + Long hook first. Long chapters are allocated afterwards
  // so the allocator sees the exact free space left on every clip.
  let allocated = allocateUniqueWindows({ clips, requests, anchors, frameOk });

  // ---- Long chapters: distinct windows, beat-aligned, 555 s of chapters ---
  const occupied = new Map();
  for (const request of requests) {
    const window = allocated.get(request.id);
    if (!occupied.has(request.clipKey)) occupied.set(request.clipKey, []);
    occupied.get(request.clipKey).push([window.start, window.end]);
  }
  const chapterRequests = [];
  let chapterTotal = 0;
  let chapterIndex = 0;
  const longSpeeds = [1.0, 1.06, 0.96, 1.1, 1.02, 0.94, 1.08];
  const longMotions = ["push_in", "pan_right", "pull_out", "pan_left", "snap_zoom", "drift_up"];
  for (const clip of clips) {
    if (chapterTotal >= LONG_MIN_SECONDS || chapterRequests.length >= 60) break;
    const used = occupied.get(clip.key) || [];
    // A long source clip can carry more than one chapter, as long as each
    // chapter gets its own disjoint source window.
    for (let perClip = 0; perClip < 8; perClip += 1) {
      if (chapterTotal >= LONG_MIN_SECONDS || chapterRequests.length >= 60) break;
      const speed = longSpeeds[chapterIndex % longSpeeds.length];
      const gaps = freeGaps(clipDuration(clip), used, 1);
      if (!gaps.length) break;
      const maxGap = Math.max(...gaps.map(([a, b]) => b - a));
      // Beat-aligned output seconds so cuts and captions stay on the 0.5 s grid.
      let seconds = Math.min(LONG_CHAPTER_MAX, Math.floor(((maxGap - 0.05) / speed) * 2) / 2);
      if (seconds < LONG_CHAPTER_MIN) break;
      // Do not overshoot the target by more than one beat-aligned step: trim the
      // last chapter if it would take us far past the 9:15 floor.
      const remaining = LONG_MIN_SECONDS - chapterTotal;
      if (remaining > 0 && remaining < seconds) {
        const trimmed = Math.ceil(remaining * 2) / 2;
        if (trimmed >= LONG_CHAPTER_MIN) seconds = trimmed;
      }
      const id = `long-chapter-${chapterIndex + 1}`;
      const request = { id, clipKey: clip.key, seconds, speed, priority: 50, kind: "long", section: "chapter", index: chapterIndex + 1 };
      const window = pickWindow({ duration: clipDuration(clip), occupied: used, span: round(seconds * speed), anchors: anchors[clip.key] || [] });
      if (!window) break;
      chapterRequests.push(request);
      meta.set(id, { clip, seconds, speed, motion: longMotions[chapterIndex % longMotions.length], section: "chapter" });
      used.push([window.start, window.end]);
      occupied.set(clip.key, used);
      allocated.set(id, window);
      chapterTotal += seconds;
      chapterIndex += 1;
    }
  }
  if (chapterTotal < LONG_MIN_SECONDS) {
    throw new Error(`LONG_TOO_SHORT: only ${chapterTotal.toFixed(1)} s of unique windows, need ${LONG_MIN_SECONDS} s`);
  }

  // ---- Build ordered segments --------------------------------------------
  const orderedShort = [...requests.filter((r) => r.kind === "short")].sort((a, b) => a.index - b.index);
  let shortBeat = 0;
  const shortSegments = orderedShort.map((request) => {
    const m = meta.get(request.id);
    const w = allocated.get(request.id);
    const beatStart = shortBeat;
    const beatEnd = shortBeat + Math.round(m.seconds / BEAT_SECONDS);
    shortBeat = beatEnd;
    return {
      index: request.index,
      id: request.id,
      section: m.section,
      clip: m.clip.key,
      creator: m.clip.creator,
      page: m.clip.page,
      seconds: m.seconds,
      speed: m.speed,
      motion: m.motion,
      source_start: w.start,
      source_span: w.span,
      source_end: w.end,
      beat_start: beatStart,
      beat_end: beatEnd,
    };
  });

  const orderedLongHook = [...requests].filter((r) => r.kind === "long" && r.section === "hook").sort((a, b) => a.index - b.index);
  let longBeat = 0;
  const longHook = orderedLongHook.map((request) => {
    const m = meta.get(request.id);
    const w = allocated.get(request.id);
    const beatStart = longBeat;
    const beatEnd = longBeat + Math.round(m.seconds / BEAT_SECONDS);
    longBeat = beatEnd;
    return {
      index: request.index,
      id: request.id,
      section: "hook",
      clip: m.clip.key,
      creator: m.clip.creator,
      page: m.clip.page,
      seconds: m.seconds,
      speed: m.speed,
      motion: m.motion,
      source_start: w.start,
      source_span: w.span,
      source_end: w.end,
      beat_start: beatStart,
      beat_end: beatEnd,
    };
  });

  let clock = round(longHook.reduce((sum, s) => sum + s.seconds, 0));
  const longSegments = chapterRequests.map((request, i) => {
    const m = meta.get(request.id);
    const w = allocated.get(request.id);
    const beatStart = longBeat;
    const beatEnd = longBeat + Math.round(m.seconds / BEAT_SECONDS);
    longBeat = beatEnd;
    const seg = {
      index: i + 1,
      id: request.id,
      section: "chapter",
      clip: m.clip.key,
      clipsUsed: [m.clip.key],
      creator: m.clip.creator,
      page: m.clip.page,
      seconds: m.seconds,
      speed: m.speed,
      motion: m.motion,
      source_start: w.start,
      source_span: w.span,
      source_end: w.end,
      beat_start: beatStart,
      beat_end: beatEnd,
      chapter: {
        start: round(clock),
        title: m.clip.views === null || m.clip.views === undefined ? `${m.clip.creator}` : `${m.clip.creator} — ${headline(m.clip.views)} views`,
      },
    };
    clock = round(clock + m.seconds);
    return seg;
  });

  const audit = assertUniqueMoments({ shortSegments, longHook, longSegments });
  if (!audit.ok) throw new Error(`unique-moment audit failed: ${JSON.stringify(audit.overlaps.slice(0, 3))}`);

  const suffix = String(slugSuffix ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const slug = `clip-${day}-${slugOf(name)}${suffix ? `-${suffix}` : ""}`;
  const usedClips = clips.filter((c) => new Set([...shortSegments, ...longHook, ...longSegments].map((s) => s.clip)).has(c.key));
  const record = {
    slug,
    kind: "stream-clip",
    law: { version: LAW_VERSION, tag: LAW_TAG, file: "plans/VIDEO-STUDIO-LAW.md" },
    category,
    game: { id: subject.id ?? null, name, twitch_viewers: viewers, steam: subject.steam ?? null },
    subject: { id: subject.id ?? null, name, category, twitch_viewers: viewers },
    trend,
    pool: `stream/pools/${day}-${slugOf(name)}${suffix ? `-${suffix}` : ""}.json`,
    clips: usedClips.map((c) => ({
      key: c.key,
      file_id: c.file_id ?? null,
      source: c.source,
      title: c.title,
      author: c.author ?? c.creator ?? null,
      creator: c.creator,
      page: c.page,
      views: c.views,
      posted_at: c.posted_at,
      seconds: c.seconds,
      width: c.width,
      height: c.height,
      licence: c.licence,
      licence_url: c.licence_url,
      permission_note: c.permission_note,
      checked_at: c.checked_at,
      sha256: c.sha256,
    })),
    beat_bpm: BEAT_BPM,
    speed_range: { min: Math.min(...[...shortSegments, ...longSegments].map((s) => s.speed)), max: Math.max(...[...shortSegments, ...longSegments].map((s) => s.speed)) },
    grade: GRADE,
    audio: {
      source: "clip + original score",
      generated: ["original_synth_score", "original_sfx"],
      original: true,
      mixed: true,
      bpm: BEAT_BPM,
      treatment: "creators' clip audio mixed with original score and SFX synthesized in-repo, loudness normalised to -14 LUFS; no TTS, no narration, no third-party music",
    },
    on_screen_text: "burned beat-timed captions generated in-repo from clip titles and trend hook words",
    edit_law: { version: LAW_VERSION, tag: LAW_TAG, unique_moments: true, hook_seconds: SHORT_HOOK_SECONDS, hook_cuts: SHORT_HOOK_CUTS },
    built_at: at,
    ledger: { path: "footage/used.json", gate: pool.gate },
  };

  return {
    slug,
    record,
    short: { hook: shortSegments.slice(0, SHORT_HOOK_CUTS), body: shortSegments.slice(SHORT_HOOK_CUTS), segments: shortSegments, seconds: round(shortBeat * BEAT_SECONDS) },
    long: { hook: longHook, segments: longSegments, seconds: round(clock) },
    audit,
  };
}
