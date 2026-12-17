/**
 * VIDEO-STUDIO-LAW planner: unique source moments, 3 s hook, tight beat cuts,
 * disjoint windows across Short and Long, no repeated clip in the Short.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { freeGaps, pickWindow, allocateUniqueWindows, assertUniqueMoments, buildPlan, BEAT_BPM, LAW_TAG, SHORT_HOOK_CUTS, SHORT_HOOK_SECONDS, LONG_MIN_SECONDS } from "../stream/plan.mjs";

function clips(count = 24, seconds = 50) {
  return Array.from({ length: count }, (_, i) => ({
    key: `twitch-${1000 + i}`,
    title: `clip ${i} highlight`,
    creator: `creator${i}`,
    page: `https://clips.twitch.tv/synth-${i}`,
    views: 1000 - i,
    posted_at: "2026-12-17T09:00:00Z",
    seconds,
    width: 1920,
    height: 1080,
    source: "twitch",
    licence: "credited highlight",
  }));
}

function pool(count = 24, seconds = 50) {
  return {
    subject: { name: "Synthetic Test Game", id: "1" },
    category: "gaming",
    gate: { ok: true, duplicates: [] },
    clips: clips(count, seconds),
  };
}

test("freeGaps returns usable holes around occupied windows with a margin", () => {
  const gaps = freeGaps(30, [[10, 20]], 4);
  assert.deepEqual(gaps, [[0.15, 9.85], [20.15, 29.85]]);
  assert.deepEqual(freeGaps(10, [], 12), []);
});

test("pickWindow never overlaps an occupied window and respects frameOk", () => {
  const a = pickWindow({ duration: 30, occupied: [], span: 5, anchors: [12] });
  assert.ok(a.start <= 12.001 && a.end >= 12 - 0.001);
  const b = pickWindow({ duration: 30, occupied: [[a.start, a.end]], span: 5, anchors: [12] });
  assert.ok(b);
  assert.ok(b.end <= a.start + 0.001 || b.start >= a.end - 0.001, "second window is disjoint from first");
  const bright = pickWindow({ duration: 60, occupied: [], span: 1, frameOk: (start) => start >= 10 });
  assert.ok(bright.start >= 10);
  assert.equal(pickWindow({ duration: 2, occupied: [], span: 5 }), null);
});

test("allocateUniqueWindows gives every request its own disjoint window and refuses impossible growth", () => {
  const c = clips(3, 10);
  const requests = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, clipKey: c[0].key, seconds: 1, speed: 1, index: i }));
  const out = allocateUniqueWindows({ clips: c, requests });
  const windows = [...out.values()].sort((a, b) => a.start - b.start);
  for (let i = 1; i < windows.length; i += 1) assert.ok(windows[i].start >= windows[i - 1].end - 0.001);
  assert.throws(
    () => allocateUniqueWindows({ clips: c, requests: [...requests, { id: "too-many", clipKey: c[0].key, seconds: 5, speed: 1 }] }),
    /NO_UNIQUE_WINDOW/,
  );
});

test("assertUniqueMoments catches a repeated source window", () => {
  const bad = assertUniqueMoments({
    shortSegments: [{ clip: "a", source_start: 1, source_end: 4 }, { clip: "b", source_start: 0, source_end: 3 }],
    longHook: [{ clip: "a", source_start: 3.5, source_end: 4.5 }],
    longSegments: [],
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.overlaps.length, 1);
  const good = assertUniqueMoments({
    shortSegments: [{ clip: "a", source_start: 1, source_end: 4 }],
    longHook: [{ clip: "a", source_start: 4.2, source_end: 5.2 }],
    longSegments: [],
  });
  assert.equal(good.ok, true);
});

test("buildPlan makes a 39 s Short with 19 unique cuts and a >=555 s Long with zero overlaps", () => {
  const plan = buildPlan({ pool: pool(), trend: { checked_at: "2026-12-17T12:00:00Z" }, day: "2026-12-17", slugSuffix: "law" });
  assert.equal(plan.record.law.tag, LAW_TAG);
  assert.equal(plan.short.seconds, 39);
  assert.equal(plan.short.segments.length, 19);
  const hook = plan.short.segments.slice(0, SHORT_HOOK_CUTS);
  assert.equal(hook.length, 3);
  assert.equal(hook.reduce((s, seg) => s + seg.seconds, 0), SHORT_HOOK_SECONDS);
  assert.equal(new Set(hook.map((s) => s.clip)).size, 3);
  assert.equal(new Set(plan.short.segments.map((s) => s.clip)).size, 19, "no clip repeats in the Short");
  assert.ok(plan.long.seconds >= LONG_MIN_SECONDS);
  assert.ok(plan.long.segments.length >= 3);
  assert.equal(plan.long.hook.length, 3);
  assert.equal(plan.audit.ok, true);
  assert.equal(plan.audit.overlaps.length, 0);
  assert.ok(plan.audit.moments >= 19 + 3 + 3);
  for (const seg of [...plan.short.segments, ...plan.long.hook, ...plan.long.segments]) {
    assert.ok(seg.source_end > seg.source_start);
    assert.ok(seg.beat_end > seg.beat_start);
    assert.equal(seg.beat_start * (60 / BEAT_BPM) * 2, Math.round(seg.beat_start * (60 / BEAT_BPM) * 2), "starts on a 0.5 s beat");
  }
  for (const seg of plan.long.segments) {
    assert.ok(seg.seconds >= 8 && seg.seconds <= 20, "Long chapters are 8-20 s");
    assert.ok(seg.chapter.start >= 3.0);
  }
  assert.ok(new Set(plan.short.segments.map((s) => s.speed)).size >= 3);
  assert.ok(new Set(plan.short.segments.map((s) => s.motion)).size >= 4);
});

test("buildPlan refuses a pool with fewer than 19 distinct clips instead of repeating footage", () => {
  assert.throws(
    () => buildPlan({ pool: pool(10, 60), trend: {}, day: "2026-12-17" }),
    /POOL_TOO_SMALL_FOR_UNIQUE_SHORT/,
  );
});

test("buildPlan refuses when there is not enough unique source time for a 9:15 Long", () => {
  assert.throws(
    () => buildPlan({ pool: pool(21, 18), trend: {}, day: "2026-12-17" }),
    /LONG_TOO_SHORT/,
  );
});
