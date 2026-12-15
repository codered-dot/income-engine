import test from "node:test";
import assert from "node:assert/strict";
import { handleScheduled, recordRunFailure } from "../src/run-checks.mjs";
import { freshnessFor } from "../src/snapshot.mjs";
import { PLANS } from "../src/plans.mjs";
import { htmlResponse, readData, stubFetch, tempDataDir, writeData } from "./helpers.mjs";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const DAY = 86_400_000;

function storedCheck({ state = "up", checkedAt = NOW - 6 * MIN, history = null } = {}) {
  return {
    state,
    checked_at: checkedAt,
    ok_at: state === "up" ? checkedAt : checkedAt - 15 * MIN,
    status_code: state === "up" ? 200 : 503,
    latency_ms: 40,
    tls_days_left: 30,
    title: "Seeded",
    final_url: null,
    summary: state === "up" ? "HTTP 200 in 40 ms" : "HTTP 503 in 40 ms",
    error: state === "up" ? null : "HTTP 503 in 40 ms",
    down_since: state === "down" ? checkedAt : null,
    history: history || [[checkedAt, state === "up" ? 1 : 0, state === "up" ? 200 : 503, 40]],
  };
}

async function seed({ free = true, pro = true, lastPages = 0, lastRun = null, checks = {} } = {}) {
  const dir = await tempDataDir();
  const monitors = { schema: 1, monitors: [] };
  if (free) monitors.monitors.push({ id: "free-1", owner: "freeuser", issue: 10, name: "Free", url: "https://free.test/", created_at: NOW - DAY });
  if (pro) monitors.monitors.push({ id: "pro-1", owner: "prouser", issue: 20, name: "Pro", url: "https://pro.test/", created_at: NOW - DAY });
  await writeData(dir, "monitors", monitors);
  if (pro) {
    await writeData(dir, "pro", {
      schema: 1,
      grants: [
        {
          owner: "prouser",
          plan: "pro",
          granted_at: NOW - DAY,
          period_end: NOW + 10 * DAY,
          active_until: NOW + 10 * DAY,
          status: "active",
          subscription_id: "sub_p",
          session_ids: ["cs_live_p"],
        },
      ],
    });
  }
  await writeData(dir, "status", { schema: 1, last_pages_at: lastPages, last_run: lastRun, checks });
  return dir;
}

test("a scheduled run checks only what is due, saves the snapshot and alerts Pro on a state change", async () => {
  const dir = await seed({
    checks: { "free-1": storedCheck({ checkedAt: NOW - 16 * MIN }), "pro-1": storedCheck({ checkedAt: NOW - 6 * MIN }) },
    lastRun: { at: NOW - 5 * MIN, ok: true, kind: "scheduled", checked: 2, error: null },
  });
  const fetchImpl = stubFetch(async (url) =>
    url.includes("pro.test") ? htmlResponse("Pro broken", 503) : htmlResponse("Free ok", 200),
  );
  const result = await handleScheduled({ dataDir: dir, now: NOW, fetchImpl, tlsProbe: async () => null });

  assert.equal(result.status, "ran");
  assert.equal(result.due, 2);
  assert.equal(result.checked, 2);
  assert.equal(result.wantsDispatch, true);
  assert.equal(result.alerts.length, 1, "only the Pro monitor alerts");
  assert.equal(result.alerts[0].issue, 20);
  assert.equal(result.alerts[0].monitor_id, "pro-1");
  assert.ok(result.alerts[0].body.includes("**Down since "));
  assert.ok(result.alerts[0].body.includes("The previous check"));
  assert.ok(result.alerts[0].body.includes("https://codered-dot.github.io/income-engine/watch/status/pro-1/"));

  const status = await readData(dir, "status");
  assert.equal(status.checks["pro-1"].state, "down");
  assert.equal(status.checks["pro-1"].down_since, NOW);
  assert.equal(status.checks["free-1"].state, "up");
  assert.equal(status.last_run.at, NOW);
  assert.equal(status.last_run.ok, true);
  assert.equal(status.last_run.checked, 2);
  assert.equal(status.last_pages_at, NOW);
  assert.equal(status.checks["free-1"].history.length, 2);
});

test("nothing due with a fresh heartbeat is idle and makes no commit", async () => {
  const dir = await seed({
    pro: false,
    checks: { "free-1": storedCheck({ checkedAt: NOW - 10 * MIN }) },
    lastRun: { at: NOW - 5 * MIN, ok: true, kind: "scheduled", checked: 1, error: null },
  });
  const before = await readData(dir, "status");
  const result = await handleScheduled({ dataDir: dir, now: NOW, fetchImpl: stubFetch(async () => htmlResponse("x")) });
  assert.equal(result.status, "idle");
  assert.deepEqual(result.changed, []);
  assert.equal(result.checked, 0);
  const after = await readData(dir, "status");
  assert.deepEqual(after, before);

  // With an old heartbeat the run still records that it reported.
  const dir2 = await seed({
    pro: false,
    checks: { "free-1": storedCheck({ checkedAt: NOW - 10 * MIN }) },
    lastRun: { at: NOW - 20 * MIN, ok: true, kind: "scheduled", checked: 0, error: null },
  });
  const heartbeat = await handleScheduled({ dataDir: dir2, now: NOW, fetchImpl: stubFetch(async () => htmlResponse("x")) });
  assert.equal(heartbeat.status, "ran");
  assert.equal(heartbeat.checked, 0);
  assert.ok(heartbeat.changed.some((file) => file.endsWith("status.json")));
  const after2 = await readData(dir2, "status");
  assert.equal(after2.last_run.at, NOW);
  assert.equal(after2.last_run.ok, true);
});

test("Pro alerts fire on the transition only, and recovery says how long it was down", async () => {
  const dir = await seed({
    pro: true,
    free: false,
    checks: { "pro-1": storedCheck({ checkedAt: NOW - 6 * MIN, state: "up" }) },
    lastRun: { at: NOW - 5 * MIN, ok: true, kind: "scheduled", checked: 1, error: null },
  });

  let statusCode = 503;
  const fetchImpl = stubFetch(async () => htmlResponse("Pro", statusCode));
  const runAt = async (now) =>
    handleScheduled({ dataDir: dir, now, fetchImpl, tlsProbe: async () => null, monitorFilter: "all" });

  const down = await runAt(NOW);
  assert.equal(down.checked, 1);
  assert.equal(down.alerts.length, 1);
  assert.ok(down.alerts[0].body.includes("**Down since "));

  const stillDown = await runAt(NOW + 5 * MIN);
  assert.equal(stillDown.checked, 1);
  assert.equal(stillDown.alerts.length, 0, "a repeated failure does not spam");

  statusCode = 200;
  const back = await runAt(NOW + 10 * MIN);
  assert.equal(back.alerts.length, 1);
  assert.ok(back.alerts[0].body.includes("**Back up at "));
  assert.ok(back.alerts[0].body.includes("It was down since "));
  assert.ok(back.alerts[0].body.includes("2027-01-15 08:00 UTC"));

  const status = await readData(dir, "status");
  assert.equal(status.checks["pro-1"].state, "up");
  assert.equal(status.checks["pro-1"].down_since, null);
});

test("an expired Pro grant drops the owner back to the Free interval", async () => {
  const dir = await seed({
    pro: true,
    free: false,
    checks: { "pro-1": storedCheck({ checkedAt: NOW - 6 * MIN }) },
    lastRun: { at: NOW - 5 * MIN, ok: true, kind: "scheduled", checked: 1, error: null },
  });
  await writeData(dir, "pro", {
    schema: 1,
    grants: [{ owner: "prouser", status: "active", period_end: NOW - 1, active_until: NOW - 1, subscription_id: "sub_old", session_ids: ["cs_live_old"] }],
  });
  const result = await handleScheduled({ dataDir: dir, now: NOW, fetchImpl: stubFetch(async () => htmlResponse("x")) });
  assert.equal(result.status, "idle", "6 minutes after a check is not due on the Free 15-minute interval");
  assert.equal(result.checked, 0);
});

test("a failed run marks the snapshot stale; the next good run clears it", async () => {
  const dir = await seed({
    pro: true,
    free: false,
    checks: { "pro-1": storedCheck({ checkedAt: NOW - 6 * MIN, state: "up" }) },
    lastRun: { at: NOW - 5 * MIN, ok: true, kind: "scheduled", checked: 1, error: null },
  });
  const good = await handleScheduled({
    dataDir: dir,
    now: NOW,
    fetchImpl: stubFetch(async () => htmlResponse("Pro", 200)),
    tlsProbe: async () => null,
    monitorFilter: "all",
  });
  assert.equal(good.checked, 1);

  const failed = await recordRunFailure({ dataDir: dir, now: NOW + MIN, error: new Error("simulated runner crash") });
  assert.ok(failed.wantsDispatch);
  assert.ok(failed.changed.some((file) => file.endsWith("status.json")));
  const afterFailure = await readData(dir, "status");
  assert.equal(afterFailure.last_run.ok, false);
  assert.equal(afterFailure.last_run.error, "simulated runner crash");
  assert.equal(afterFailure.checks["pro-1"].state, "up", "the old result is kept, not deleted");
  const fresh = freshnessFor(afterFailure.checks["pro-1"], PLANS.pro, afterFailure.last_run, NOW + 2 * MIN);
  assert.equal(fresh.fresh, false);
  assert.equal(fresh.reason, "run_failed");

  const recovered = await handleScheduled({
    dataDir: dir,
    now: NOW + 2 * MIN,
    fetchImpl: stubFetch(async () => htmlResponse("Pro", 200)),
    tlsProbe: async () => null,
    monitorFilter: "all",
  });
  assert.equal(recovered.checked, 1);
  const afterRecovery = await readData(dir, "status");
  assert.equal(afterRecovery.last_run.ok, true);
  assert.equal(freshnessFor(afterRecovery.checks["pro-1"], PLANS.pro, afterRecovery.last_run, NOW + 2 * MIN).fresh, true);
});

test("Pages rebuilds are throttled to one dispatch per window unless the run was asked for by hand", async () => {
  const dir = await seed({
    pro: false,
    checks: { "free-1": storedCheck({ checkedAt: NOW - 16 * MIN }) },
    lastRun: { at: NOW - 5 * MIN, ok: true, kind: "scheduled", checked: 1, error: null },
    lastPages: NOW - 5 * MIN,
  });
  const fetchImpl = stubFetch(async () => htmlResponse("Free", 200));
  const throttled = await handleScheduled({ dataDir: dir, now: NOW, fetchImpl, tlsProbe: async () => null });
  assert.equal(throttled.checked, 1);
  assert.equal(throttled.wantsDispatch, false, "a rebuild ran 5 minutes ago");
  const statusA = await readData(dir, "status");
  assert.equal(statusA.last_pages_at, NOW - 5 * MIN);

  const forced = await handleScheduled({ dataDir: dir, now: NOW, fetchImpl, tlsProbe: async () => null, monitorFilter: "all" });
  assert.equal(forced.wantsDispatch, true, "workflow_dispatch always asks for a fresh site");
  const statusB = await readData(dir, "status");
  assert.equal(statusB.last_pages_at, NOW);
});
