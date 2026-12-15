import { PLANS } from "./plans.mjs";

/**
 * The one place every Codered Watch limit is decided.
 *
 * The sign-up workflow asks `monitorRefusal`, the scheduled runner asks
 * `checkIntervalMs`, the snapshot asks `historyMs`, the pages ask
 * `staleAfterMs`. Nothing compares plan numbers itself.
 */

export const UPGRADE_PATH = "pricing/";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** A run that has not reported for this long is stale on every page. */
export const RUN_STALE_AFTER_MS = 45 * MINUTE_MS;
/** The scheduled runner writes a heartbeat at least this often. */
export const HEARTBEAT_MS = 15 * MINUTE_MS;
/** Pages rebuilds are heavy; ask for one at most this often. */
export const DISPATCH_MIN_INTERVAL_MS = 15 * MINUTE_MS;
/** Full-resolution history is always kept for at least this long. */
export const DENSE_HISTORY_MS = 7 * DAY_MS;

/** Null when a GitHub login may add one more monitor, a refusal otherwise. */
export function monitorRefusal(plan, used) {
  if (used < plan.monitors) return null;
  return {
    code: "monitors",
    limit: plan.monitors,
    used,
    upgradePath: UPGRADE_PATH,
    message:
      `The ${plan.name} plan allows ${plan.monitors} monitors. ` +
      `Pro is $${PLANS.pro.priceUsd} per month for ${PLANS.pro.monitors} monitors, ` +
      `a check every ${PLANS.pro.intervalMinutes} minutes, 1 year of history ` +
      `and alerts on your GitHub issue.`,
  };
}

export function checkIntervalMs(plan) {
  return plan.intervalMinutes * MINUTE_MS;
}

export function historyMs(plan) {
  return plan.historyDays * DAY_MS;
}

/**
 * How old a result may be before its page calls it stale: two check intervals
 * plus 15 minutes of slack for GitHub's scheduler.
 */
export function staleAfterMs(plan) {
  return checkIntervalMs(plan) + 15 * MINUTE_MS;
}

/** The consent sentence shown with the pricing button on every page. */
export function pricePromise(plan = PLANS.pro) {
  return `Pro is $${plan.priceUsd} per month for ${plan.monitors} monitors, a check every ${plan.intervalMinutes} minutes, 1 year of history and alerts on your GitHub issue.`;
}
