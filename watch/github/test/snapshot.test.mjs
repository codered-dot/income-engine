import test from "node:test";
import assert from "node:assert/strict";
import { PLANS } from "../src/plans.mjs";
import { applyCheck, badgeStateOf, freshnessFor, historyStats, isDue, trimHistory } from "../src/snapshot.mjs";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const DAY = 86_400_000;

test("freshness: fresh only inside the plan window with a healthy runner", () => {
  const okRun = { at: NOW - 5 * MIN, ok: true };
  const check = { checked_at: NOW - 10 * MIN, state: "up" };

  assert.equal(freshnessFor(check, PLANS.free, okRun, NOW).fresh, true);
  assert.equal(freshnessFor(check, PLANS.free, okRun, NOW).reason, "ok");

  // Free stale after 30 min.
  const oldFree = freshnessFor({ checked_at: NOW - 31 * MIN }, PLANS.free, okRun, NOW);
  assert.equal(oldFree.fresh, false);
  assert.equal(oldFree.reason, "late");

  // Pro stale after 20 min.
  const oldPro = freshnessFor({ checked_at: NOW - 21 * MIN }, PLANS.pro, okRun, NOW);
  assert.equal(oldPro.fresh, false);
  assert.equal(oldPro.reason, "late");

  // No check yet.
  const never = freshnessFor(null, PLANS.free, okRun, NOW);
  assert.equal(never.fresh, false);
  assert.equal(never.reason, "never");

  // A failed run after the result makes it stale even when the result is young.
  const failed = freshnessFor(check, PLANS.free, { at: NOW - 1 * MIN, ok: false, error: "boom" }, NOW);
  assert.equal(failed.fresh, false);
  assert.equal(failed.reason, "run_failed");

  // A failed run before a newer check does not poison the newer result.
  const newer = freshnessFor({ checked_at: NOW - 1 * MIN }, PLANS.free, { at: NOW - 5 * MIN, ok: false }, NOW);
  assert.equal(newer.fresh, true);

  // A silent runner makes even a recent check stale after 45 min.
  const silent = freshnessFor({ checked_at: NOW - 2 * MIN }, PLANS.free, { at: NOW - 46 * MIN, ok: true }, NOW);
  assert.equal(silent.fresh, false);
  assert.equal(silent.reason, "run_late");
});

test("isDue follows the plan interval", () => {
  assert.equal(isDue(null, PLANS.free, NOW), true);
  assert.equal(isDue({ checked_at: NOW - 14 * MIN }, PLANS.free, NOW), false);
  assert.equal(isDue({ checked_at: NOW - 15 * MIN }, PLANS.free, NOW), true);
  assert.equal(isDue({ checked_at: NOW - 5 * MIN }, PLANS.pro, NOW), true);
  assert.equal(isDue({ checked_at: NOW - 4 * MIN }, PLANS.pro, NOW), false);
});

test("history is kept inside the plan window and thinned to hourly after 7 days", () => {
  const history = [];
  for (let t = NOW - 400 * DAY; t < NOW - 2 * MIN; t += 6 * 3_600_000) history.push([t, 1, 200, 50]);
  for (let i = 1; i <= 10; i += 1) history.push([NOW - i * 15 * MIN, 1, 200, 40]);
  const monitor = { id: "h1" };
  const result = { checked_at: NOW, state: "up", ok: true, status_code: 200, latency_ms: 45, summary: "HTTP 200 in 45 ms", error: null };

  const proDoc = { checks: { h1: { state: "up", checked_at: NOW - 15 * MIN, history } } };
  const pro = applyCheck(proDoc, monitor, PLANS.pro, result, NOW).check;
  const proCutoff = NOW - 365 * DAY;
  assert.ok(pro.history.every((entry) => entry[0] >= proCutoff), "nothing older than 1 year on Pro");
  assert.ok(pro.history[0][0] < NOW - 300 * DAY, "Pro keeps the old part of the year");
  const dense = pro.history.filter((entry) => entry[0] >= NOW - 7 * DAY);
  assert.ok(dense.length >= 10 + 27, "the last 7 days stay at full resolution");
  const sparse = pro.history.filter((entry) => entry[0] < NOW - 7 * DAY);
  const hours = new Set(sparse.map((entry) => Math.floor(entry[0] / 3_600_000)));
  assert.equal(hours.size, sparse.length, "older than 7 days: at most one entry per hour");
  assert.ok(sparse.length > 300, "the older year keeps hourly points");

  const freeDoc = { checks: { h1: { state: "up", checked_at: NOW - 15 * MIN, history } } };
  const free = applyCheck(freeDoc, monitor, PLANS.free, result, NOW).check;
  assert.ok(free.history.every((entry) => entry[0] >= NOW - 7 * DAY), "nothing older than 7 days on Free");
  assert.ok(!free.history.some((entry) => entry[0] === NOW - 10 * DAY));

  // The newest entry is always the result just merged.
  assert.deepEqual(pro.history[pro.history.length - 1], [NOW, 1, 200, 45]);
  assert.equal(trimHistory(history, PLANS.free, NOW).length > 0, true);
});

test("applyCheck records a failure, the down_since time and the transition", () => {
  const status = { checks: {} };
  const monitor = { id: "m1" };
  const up = { checked_at: NOW, ok: true, state: "up", status_code: 200, latency_ms: 10, tls_days_left: 5, title: "A", final_url: "https://a.test/", summary: "HTTP 200 in 10 ms", error: null };
  const first = applyCheck(status, monitor, PLANS.free, up, NOW);
  assert.equal(first.transition, null);
  assert.equal(first.check.ok_at, NOW);
  assert.equal(first.check.down_since, null);

  const down = { checked_at: NOW + 15 * MIN, ok: false, state: "down", status_code: 503, latency_ms: 20, tls_days_left: null, title: null, final_url: null, summary: "HTTP 503 in 20 ms", error: "HTTP 503 in 20 ms" };
  const second = applyCheck(status, monitor, PLANS.free, down, NOW + 15 * MIN);
  assert.equal(second.transition, "up->down");
  assert.equal(second.check.down_since, NOW + 15 * MIN);
  assert.equal(second.check.ok_at, NOW, "ok_at keeps the last good check");
  assert.equal(second.check.state, "down");
  assert.equal(second.check.checked_at, NOW + 15 * MIN);

  const downAgain = applyCheck(status, monitor, PLANS.free, { ...down, checked_at: NOW + 30 * MIN }, NOW + 30 * MIN);
  assert.equal(downAgain.transition, null);
  assert.equal(downAgain.check.down_since, NOW + 15 * MIN, "down_since does not move while still down");

  const back = applyCheck(status, monitor, PLANS.free, { ...up, checked_at: NOW + 45 * MIN }, NOW + 45 * MIN);
  assert.equal(back.transition, "down->up");
  assert.equal(back.check.down_since, null);
  assert.equal(back.check.ok_at, NOW + 45 * MIN);

  const stats = historyStats(back.check);
  assert.equal(stats.total, 4);
  assert.equal(stats.passed, 2);
  assert.equal(stats.failed, 2);
});

test("a stale or waiting result is never badged up", () => {
  assert.equal(badgeStateOf(null, false), "waiting");
  assert.equal(badgeStateOf({ checked_at: NOW, state: "up" }, true), "up");
  assert.equal(badgeStateOf({ checked_at: NOW, state: "down" }, true), "down");
  assert.equal(badgeStateOf({ checked_at: NOW, state: "up" }, false), "stale");
});
