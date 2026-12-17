/**
 * Unit tests for pre-render motion screening (dead-air prevention).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findSafeWindowStart,
  maxStaticInWindow,
  MOTION_SCAN,
  motionDeltasFromRaw,
  staticSpansFromDeltas,
} from "../stream/lib/motion.mjs";

test("staticSpansFromDeltas finds spans below the 3% change threshold at 4 fps", () => {
  const deltas = [0.2, 0.2, 0.0, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.2, 0.02, 0.02, 0.02, 0.2];
  const spans = staticSpansFromDeltas(deltas);
  assert.equal(spans.length, 2);
  assert.equal(spans[0].start, 0.5);
  assert.equal(spans[0].end, 2.25);
  assert.equal(spans[0].seconds, 1.75);
  assert.equal(spans[1].seconds, 0.75);
  assert.equal(MOTION_SCAN.motionThreshold, 0.03);
  assert.equal(MOTION_SCAN.shortStaticLimitSec < 1.2, true);
  assert.equal(MOTION_SCAN.longStaticLimitSec < 2.0, true);
});

test("motionDeltasFromRaw measures changed-pixel ratio between consecutive frames", () => {
  const w = 4;
  const h = 2;
  const size = w * h;
  const raw = Buffer.alloc(size * 3);
  raw.fill(10, 0, size);
  raw.fill(12, size, size * 2); // difference 2 <= 8: counts as static
  raw.fill(100, size * 2, size * 3); // difference 88 > 8: active
  const { deltas, frames } = motionDeltasFromRaw(raw, { width: w, height: h });
  assert.equal(frames, 3);
  assert.equal(deltas[0], 0);
  assert.equal(deltas[1], 1);
});

test("maxStaticInWindow measures only overlap inside the window", () => {
  const spans = [{ start: 0, end: 1.5 }, { start: 4, end: 5 }];
  assert.equal(maxStaticInWindow(spans, 0.5, 3), 1.0);
  assert.equal(maxStaticInWindow(spans, 2, 3), 0);
  assert.equal(maxStaticInWindow(spans, 3.5, 4.5), 0.5);
});

test("findSafeWindowStart avoids static spans and keeps the requested span length", () => {
  const spans = [{ start: 0, end: 4 }, { start: 9, end: 11 }];
  const w = findSafeWindowStart(spans, 0, 14000, 2500, "short", 1000);
  assert.ok(w, "a safe 2.5 s window exists");
  assert.equal(w.endMs - w.startMs, 2500);
  assert.equal(maxStaticInWindow(spans, w.startMs / 1000, w.endMs / 1000) <= MOTION_SCAN.safeWindowLimitSec.short, true);
  const none = findSafeWindowStart([{ start: 0, end: 20 }], 0, 20000, 2500, "long", 5000);
  assert.equal(none, null, "a permanently static clip has no safe window");
});
