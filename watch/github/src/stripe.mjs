/**
 * Stripe without the SDK and without a webhook: plain REST calls with the
 * existing secret key.
 *
 * The Pro Payment Link sends the buyer to the static welcome page with
 * `?session_id={CHECKOUT_SESSION_ID}`. The claim workflow reads that session
 * from Stripe and turns on Pro only when the session is paid, is a
 * subscription, and uses the configured Watch Pro price.
 */

export const STRIPE_API = "https://api.stripe.com";

export function stripeHeaders(stripeKey) {
  return {
    authorization: `Bearer ${stripeKey}`,
    accept: "application/json",
    "user-agent": "CoderedWatch/1.0",
  };
}

/** Stripe's period end in ms. Handles the field on the subscription or its items. */
export function subscriptionPeriodEnd(sub) {
  if (!sub || typeof sub !== "object") return null;
  let end = Number(sub.current_period_end || 0);
  const items = sub.items?.data;
  if (Array.isArray(items)) {
    for (const item of items) {
      const value = Number(item?.current_period_end || 0);
      if (value > end) end = value;
    }
  }
  return end > 0 ? end * 1000 : null;
}

function shortId(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof value.id === "string") return value.id;
  return "";
}

/**
 * Verifies one Stripe Checkout Session. Returns { ok: true, ... } or
 * { ok: false, reason, message } with a sentence fit for the issue comment.
 */
export async function verifyProSession({
  sessionId,
  stripeKey,
  config,
  fetchImpl = fetch,
  api = STRIPE_API,
  now = Date.now(),
} = {}) {
  if (!stripeKey) {
    return {
      ok: false,
      reason: "no_key",
      message:
        "Payment check is not set up on this repository yet: the STRIPE_SECRET_KEY secret is missing. The payment itself is safe in Stripe; open the claim form again after the maintainer adds the secret.",
    };
  }
  const headers = stripeHeaders(stripeKey);

  const get = async (path) => {
    let res;
    try {
      res = await fetchImpl(`${api}${path}`, { headers });
    } catch {
      return { ok: false, status: 0 };
    }
    if (res.status === 404) return { ok: false, status: 404 };
    if (!res.ok) return { ok: false, status: res.status };
    try {
      return { ok: true, status: res.status, data: await res.json() };
    } catch {
      return { ok: false, status: res.status };
    }
  };

  const sessionRes = await get(`/v1/checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!sessionRes.ok && sessionRes.status === 404) {
    return {
      ok: false,
      reason: "not_found",
      message:
        "Stripe does not know this checkout session id. Copy the whole id from the welcome page or the Stripe receipt: live mode uses `cs_live_`, Stripe test mode uses `cs_test_`.",
    };
  }
  if (!sessionRes.ok) {
    return { ok: false, reason: "stripe_down", message: "Stripe could not be reached just now. Open the claim form again in a minute." };
  }

  const session = sessionRes.data || {};
  if (session.payment_status !== "paid") {
    const state = String(session.payment_status || "unknown");
    return {
      ok: false,
      reason: "unpaid",
      message: `Stripe has not marked this payment as paid yet (payment status: ${state}). If you just paid, open the claim form again in a minute.`,
    };
  }
  if (session.mode !== "subscription") {
    return { ok: false, reason: "wrong_plan", message: "This payment is not a Watch Pro subscription, so nothing was changed." };
  }

  const wantCents = Number(config?.stripe?.pro_amount_cents || 0);
  const wantCurrency = String(config?.stripe?.currency || "usd").toLowerCase();
  const gotCents = Number(session.amount_total || 0);
  const gotCurrency = String(session.currency || "").toLowerCase();
  if (wantCents > 0 && (gotCents < wantCents || gotCurrency !== wantCurrency)) {
    return {
      ok: false,
      reason: "wrong_plan",
      message: `This payment is not Watch Pro at $${(wantCents / 100).toFixed(2)} per month, so nothing was changed.`,
    };
  }

  // A Stripe test-mode session (cs_test_) uses the separate test price id when one is
  // configured. Live sessions (cs_live_) always use pro_price_id.
  const testMode = sessionId.startsWith("cs_test_");
  const wantPrice = String(
    (testMode ? config?.stripe?.pro_test_price_id : "") || config?.stripe?.pro_price_id || "",
  ).trim();
  if (wantPrice) {
    const itemsRes = await get(`/v1/checkout/sessions/${encodeURIComponent(sessionId)}/line_items?limit=10`);
    const items = itemsRes.ok ? itemsRes.data?.data || [] : null;
    if (Array.isArray(items) && items.length > 0) {
      const priceIds = [];
      for (const item of items) {
        if (item?.price?.id) priceIds.push(item.price.id);
        if (item?.plan?.id) priceIds.push(item.plan.id);
      }
      if (priceIds.length > 0 && !priceIds.includes(wantPrice)) {
        return {
          ok: false,
          reason: "wrong_plan",
          message: "This payment uses another price, not the Watch Pro price, so nothing was changed.",
        };
      }
    }
  }

  const subscriptionId = shortId(session.subscription);
  if (!subscriptionId) {
    return { ok: false, reason: "wrong_plan", message: "This payment has no subscription, so nothing was changed." };
  }

  const subRes = await get(`/v1/subscriptions/${encodeURIComponent(subscriptionId)}`);
  if (!subRes.ok) {
    return {
      ok: false,
      reason: "stripe_down",
      message: "Stripe did not return the subscription for this payment. Open the claim form again in a minute.",
    };
  }
  const subscription = subRes.data || {};
  const status = String(subscription.status || "unknown");
  if (status === "canceled" || status === "incomplete" || status === "incomplete_expired" || status === "unpaid") {
    return {
      ok: false,
      reason: "not_active",
      message: `This subscription is not active in Stripe (status: ${status}), so nothing was changed.`,
    };
  }
  const periodEnd = subscriptionPeriodEnd(subscription) ?? now + 31 * 86_400_000;
  if (!(periodEnd > now)) {
    return {
      ok: false,
      reason: "not_active",
      message: "Stripe shows this paid period as already ended, so nothing was changed.",
    };
  }
  return {
    ok: true,
    sessionId,
    subscriptionId,
    status,
    periodEnd,
    activeUntil: periodEnd,
  };
}
