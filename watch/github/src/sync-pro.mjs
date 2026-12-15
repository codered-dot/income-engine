import { LIVE_SUBSCRIPTION_STATUSES } from "./plans.mjs";
import { loadData, saveData } from "./store.mjs";
import { STRIPE_API, stripeHeaders, subscriptionPeriodEnd } from "./stripe.mjs";

/**
 * Daily Pro sync with Stripe: renewals extend Pro, a cancelled subscription
 * stays Pro until its paid period ends, a dead subscription ends it.
 *
 * Runs from watch-pro-sync.yml once a day with STRIPE_SECRET_KEY. Without the
 * secret it reports "skipped" and changes nothing, so the job never invents a
 * subscription state.
 */
export async function handleProSync({ dataDir, now = Date.now(), fetchImpl = fetch, stripeKey, api = STRIPE_API } = {}) {
  const data = await loadData(dataDir);
  if (!stripeKey) return { status: "skipped", reason: "STRIPE_SECRET_KEY is not set", changed: [], touched: 0 };

  const grants = data.pro.grants;
  let touched = 0;
  let changedGrants = 0;

  for (const grant of grants) {
    if (!grant.subscription_id) continue;
    let sub = null;
    try {
      const res = await fetchImpl(`${api}/v1/subscriptions/${encodeURIComponent(grant.subscription_id)}`, {
        headers: stripeHeaders(stripeKey),
      });
      if (res.status === 404) {
        if (grant.active_until !== 0 || grant.status !== "ended") {
          grant.status = "ended";
          grant.active_until = 0;
          grant.last_sync_at = now;
          changedGrants += 1;
        }
        touched += 1;
        continue;
      }
      if (!res.ok) continue;
      sub = await res.json();
    } catch {
      continue; // Stripe unreachable: keep the grant as it is and try tomorrow
    }
    if (!sub) continue;
    touched += 1;

    const status = String(sub.status || "unknown");
    const periodEnd = subscriptionPeriodEnd(sub);
    const before = JSON.stringify([grant.status, grant.period_end, grant.active_until]);

    if (LIVE_SUBSCRIPTION_STATUSES.includes(status)) {
      grant.status = status;
      if (periodEnd) {
        grant.period_end = periodEnd;
        grant.active_until = periodEnd;
      }
    } else if (status === "canceled") {
      grant.status = "canceled";
      if (periodEnd) {
        grant.period_end = periodEnd;
        // A cancellation keeps Pro until the paid period ends, never longer.
        const current = Number(grant.active_until || 0);
        grant.active_until = current > 0 ? Math.min(current, periodEnd) : periodEnd;
      }
      if (!(grant.active_until > now)) {
        grant.active_until = 0;
        grant.status = "ended";
      }
    } else {
      // incomplete, incomplete_expired, unpaid: no live subscription.
      grant.status = "ended";
      grant.active_until = 0;
    }
    grant.last_sync_at = now;
    if (JSON.stringify([grant.status, grant.period_end, grant.active_until]) !== before) changedGrants += 1;
  }

  if (changedGrants === 0) {
    if (touched > 0) await saveData(dataDir, data); // last_sync_at moved
    return { status: "unchanged", touched, changed: [], wantsDispatch: false };
  }
  data.status.last_pages_at = now;
  const changed = await saveData(dataDir, data);
  return { status: "synced", touched, changed_grants: changedGrants, changed, wantsDispatch: true };
}
