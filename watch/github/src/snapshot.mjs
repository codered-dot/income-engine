import { checkIntervalMs, historyMs, staleAfterMs, RUN_STALE_AFTER_MS, DENSE_HISTORY_MS } from "./limits.mjs";

/**
 * The committed snapshot: one result per monitor, a compact history and the
 * freshness rules. The same rules are rendered at build time and repeated by
 * the small script in the browser, so an old result is never shown as fresh.
 */

const MAX_HISTORY_ENTRIES = 20_000;
const HOUR_MS = 3_600_000;

export function emptyStatusDoc() {
  return { schema: 1, last_run: null, last_pages_at: 0, checks: {} };
}

export const FRESH_REASONS = Object.freeze({
  ok: "fresh",
  never: "no check yet",
  late: "the result is older than this plan allows",
  run_failed: "the last scheduled run failed",
  run_late: "the scheduled runner has not reported",
});

/**
 * Is this result fresh at `now`?
 *
 * fresh only when a result exists, it is younger than the plan's stale limit,
 * the scheduled runner has reported within RUN_STALE_AFTER_MS, and the last
 * run did not fail after this result was made.
 */
export function freshnessFor(check, plan, lastRun, now) {
  if (!check || !check.checked_at) {
    return { fresh: false, reason: "never", age_ms: null, run_age_ms: null };
  }
  const age = Math.max(0, now - check.checked_at);
  const runAt = Number(lastRun?.at || 0);
  const runAge = runAt > 0 ? Math.max(0, now - runAt) : null;

  if (lastRun && lastRun.ok === false && runAt >= check.checked_at) {
    return { fresh: false, reason: "run_failed", age_ms: age, run_age_ms: runAge };
  }
  if (age > staleAfterMs(plan)) {
    return { fresh: false, reason: "late", age_ms: age, run_age_ms: runAge };
  }
  if (lastRun && runAge !== null && runAge > RUN_STALE_AFTER_MS) {
    return { fresh: false, reason: "run_late", age_ms: age, run_age_ms: runAge };
  }
  return { fresh: true, reason: "ok", age_ms: age, run_age_ms: runAge };
}

/**
 * Keeps history inside the plan's window. The last 7 days stay at full
 * resolution; older entries are thinned to one per hour up to the plan's
 * history limit (7 days on Free, 365 days on Pro).
 */
export function trimHistory(history, plan, now) {
  const list = Array.isArray(history) ? history : [];
  const cutoff = now - historyMs(plan);
  const denseAfter = now - DENSE_HISTORY_MS;
  const sorted = list
    .filter((entry) => Array.isArray(entry) && Number.isFinite(entry[0]) && entry[0] >= cutoff)
    .sort((a, b) => a[0] - b[0]);

  const out = [];
  let lastHour = null;
  for (const entry of sorted) {
    if (entry[0] >= denseAfter) {
      out.push(entry);
      continue;
    }
    const hour = Math.floor(entry[0] / HOUR_MS);
    if (hour === lastHour) continue;
    lastHour = hour;
    out.push(entry);
  }
  return out.length > MAX_HISTORY_ENTRIES ? out.slice(out.length - MAX_HISTORY_ENTRIES) : out;
}

/**
 * Merges one real check into the snapshot for a monitor.
 * History entries are compact arrays: [checked_at, ok(0|1), status_code, latency_ms].
 */
export function applyCheck(statusDoc, monitor, plan, result, now = result.checked_at) {
  if (!statusDoc.checks || typeof statusDoc.checks !== "object") statusDoc.checks = {};
  const prev = statusDoc.checks[monitor.id] || null;
  const prevState = prev?.state ?? null;
  const history = Array.isArray(prev?.history) ? [...prev.history] : [];
  const entry = [result.checked_at, result.ok ? 1 : 0, result.status_code ?? null, result.latency_ms ?? null];
  if (history.length > 0 && history[history.length - 1][0] === result.checked_at) {
    history[history.length - 1] = entry;
  } else {
    history.push(entry);
  }

  const next = {
    state: result.state === "up" ? "up" : "down",
    checked_at: result.checked_at,
    ok_at: result.ok ? result.checked_at : (prev?.ok_at ?? null),
    status_code: result.status_code ?? null,
    latency_ms: result.latency_ms ?? null,
    tls_days_left: result.tls_days_left ?? null,
    title: result.title ?? null,
    final_url: result.final_url ?? null,
    summary: result.summary,
    error: result.error ?? null,
    down_since: result.ok ? null : (prev && prev.state === "down" && prev.down_since ? prev.down_since : result.checked_at),
    history: trimHistory(history, plan, now),
  };
  statusDoc.checks[monitor.id] = next;

  const transition = prevState && prevState !== next.state ? `${prevState}->${next.state}` : null;
  return { check: next, previous: prev, prevState, transition };
}

/** up / down only when the result is fresh; stale and waiting are their own states. */
export function badgeStateOf(check, fresh) {
  if (!check || !check.checked_at) return "waiting";
  if (!fresh) return "stale";
  return check.state === "up" ? "up" : "down";
}

/** Counts from the recorded history only. No number here is invented. */
export function historyStats(check) {
  const history = Array.isArray(check?.history) ? check.history : [];
  const total = history.length;
  let passed = 0;
  let firstAt = null;
  let lastAt = null;
  for (const entry of history) {
    if (!Array.isArray(entry)) continue;
    if (entry[1] === 1) passed += 1;
    if (firstAt === null || entry[0] < firstAt) firstAt = entry[0];
    if (lastAt === null || entry[0] > lastAt) lastAt = entry[0];
  }
  return { total, passed, failed: total - passed, first_at: firstAt, last_at: lastAt };
}

/** True when a monitor is due for a check at `now` under its plan. */
export function isDue(check, plan, now) {
  if (!check || !check.checked_at) return true;
  return now - check.checked_at >= checkIntervalMs(plan);
}
