/**
 * The plan table for the GitHub-only Codered Watch.
 *
 * This is the one place the numbers live. The pages, the issue comments, the
 * limits and the scheduled runner all read this file, so a plan limit cannot
 * be enforced in one place and forgotten in another.
 *
 * The Pro interval is 5 minutes, not 2: GitHub Actions starts scheduled
 * workflows at most every 5 minutes and can delay them. The page says so.
 */

export const PLANS = Object.freeze({
  free: Object.freeze({
    id: "free",
    name: "Free",
    monitors: 5,
    intervalMinutes: 15,
    historyDays: 7,
    priceUsd: 0,
    alerts: false,
    publicStatusPage: true,
    pitch: "5 monitors, a check every 15 minutes, 7 days of history. No card.",
  }),
  pro: Object.freeze({
    id: "pro",
    name: "Pro",
    monitors: 50,
    intervalMinutes: 5,
    historyDays: 365,
    priceUsd: 9,
    alerts: true,
    publicStatusPage: true,
    pitch:
      "50 monitors, a check every 5 minutes, 1 year of history and an alert comment on your GitHub issue when a site goes down or comes back.",
  }),
});

/** The plans that are sold. Free and Pro only. */
export const SOLD_PLAN_ORDER = Object.freeze(["free", "pro"]);

export function planFor(id) {
  return id === "pro" ? PLANS.pro : PLANS.free;
}

/** Stripe subscription states that still mean "a paying customer". */
export const LIVE_SUBSCRIPTION_STATUSES = Object.freeze(["active", "trialing", "past_due"]);

/**
 * The active Pro grant for a GitHub login, or null.
 *
 * A grant is active while `active_until` is in the future and the status is not
 * one of the dead states. A subscription cancelled in Stripe stays active until
 * the end of the paid period (`active_until` = Stripe's period end).
 */
export function activeGrant(proDoc, owner, now) {
  const login = String(owner || "").toLowerCase();
  if (!login) return null;
  const grants = Array.isArray(proDoc?.grants) ? proDoc.grants : [];
  const grant = grants.find((entry) => String(entry?.owner || "").toLowerCase() === login);
  if (!grant) return null;
  const until = Number(grant.active_until ?? grant.period_end ?? 0);
  if (!(until > now)) return null;
  if (grant.status === "ended" || grant.status === "incomplete_expired" || grant.status === "unpaid") return null;
  return grant;
}

/** The plan of a GitHub login, from the committed grants file. */
export function planForOwner(proDoc, owner, now) {
  return activeGrant(proDoc, owner, now) ? PLANS.pro : PLANS.free;
}

export function priceLine(plan) {
  return plan.priceUsd === 0 ? "$0" : `$${plan.priceUsd} per month`;
}

/** What the Pro buy button does. Empty when no Stripe link is configured. */
export function proBuyLink(config) {
  const url = String(config?.stripe?.pro_payment_link_url || "").trim();
  return /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/.test(url) ? url : "";
}

/** True when the configured Stripe amount equals the plan price. */
export function priceMatchesConfig(config, plan = PLANS.pro) {
  return Number(config?.stripe?.pro_amount_cents) === plan.priceUsd * 100;
}
