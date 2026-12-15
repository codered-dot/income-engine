import { runCheck } from "./check.mjs";
import { alertComment } from "./issue.mjs";
import { DISPATCH_MIN_INTERVAL_MS, HEARTBEAT_MS } from "./limits.mjs";
import { planForOwner } from "./plans.mjs";
import { applyCheck, isDue } from "./snapshot.mjs";
import { loadData, saveData } from "./store.mjs";

/** Small concurrency limiter: one runner should not fire 500 requests at once. */
async function mapLimit(items, limit, worker) {
  const size = Math.max(1, Math.min(32, Number(limit) || 1));
  const out = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, () => next()));
  return out;
}

/**
 * One scheduled run: checks every monitor that is due under its owner's plan,
 * merges the results into the committed snapshot and builds the alert
 * comments for Pro owners on state changes.
 *
 * `recordRunFailure` is what the CLI calls when the run itself breaks, so the
 * snapshot says "the last run failed" instead of keeping an old result fresh.
 */
export async function handleScheduled({
  dataDir,
  now = Date.now(),
  fetchImpl,
  tlsProbe,
  timeoutMs,
  monitorFilter = "",
  concurrency = 6,
} = {}) {
  const data = await loadData(dataDir);
  const monitors = data.monitors.monitors;
  const filter = String(monitorFilter || "").trim();
  const force = filter !== "";

  const due = [];
  for (const monitor of monitors) {
    const plan = planForOwner(data.pro, monitor.owner, now);
    const check = data.status.checks[monitor.id];
    const forced = force && (filter === monitor.id || filter === "all");
    if (forced || isDue(check, plan, now)) due.push({ monitor, plan });
  }

  const prevLastRun = data.status.last_run || null;
  const heartbeatDue = !prevLastRun?.at || now - prevLastRun.at >= HEARTBEAT_MS;
  if (due.length === 0 && !heartbeatDue) {
    return { status: "idle", due: 0, checked: 0, alerts: [], changed: [], wantsDispatch: false };
  }

  const results = await mapLimit(due, concurrency, async ({ monitor, plan }) => {
    const result = await runCheck(monitor.url, { now, fetchImpl, tlsProbe, timeoutMs });
    const applied = applyCheck(data.status, monitor, plan, result, now);
    return { monitor, plan, result, check: applied.check, previous: applied.previous, transition: applied.transition };
  });

  const alerts = [];
  for (const row of results) {
    if (!row.transition) continue;
    if (!row.plan.alerts) continue;
    if (!row.monitor.issue) continue;
    if (row.transition !== "up->down" && row.transition !== "down->up") continue;
    alerts.push({
      issue: Number(row.monitor.issue),
      monitor_id: row.monitor.id,
      body: alertComment({
        monitor: row.monitor,
        check: row.check,
        previous: row.previous,
        plan: row.plan,
        config: data.config,
      }),
    });
  }

  data.status.last_run = { at: now, ok: true, kind: "scheduled", checked: results.length, error: null };

  const lastPages = Number(data.status.last_pages_at || 0);
  const wantsDispatch =
    force || (results.length > 0 && (!lastPages || now - lastPages >= DISPATCH_MIN_INTERVAL_MS));
  if (wantsDispatch) data.status.last_pages_at = now;

  const changed = await saveData(dataDir, data);
  return {
    status: "ran",
    due: due.length,
    checked: results.length,
    results: results.map((row) => ({
      id: row.monitor.id,
      state: row.check.state,
      transition: row.transition,
    })),
    alerts,
    changed,
    wantsDispatch,
  };
}

/** The run itself failed. Keep the old results, mark the run failed, save. */
export async function recordRunFailure({ dataDir, now = Date.now(), error, kind = "scheduled" } = {}) {
  const data = await loadData(dataDir);
  const message = String(error?.message || error || "The run failed").replace(/\s+/g, " ").slice(0, 300);
  data.status.last_run = { at: now, ok: false, kind, checked: 0, error: message };
  data.status.last_pages_at = now;
  const changed = await saveData(dataDir, data);
  return { changed, wantsDispatch: true, error: message };
}
