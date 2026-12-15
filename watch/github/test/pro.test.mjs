import test from "node:test";
import assert from "node:assert/strict";
import { handleProClaim } from "../src/claim-pro.mjs";
import { planForOwner } from "../src/plans.mjs";
import { handleProSync } from "../src/sync-pro.mjs";
import { subscriptionPeriodEnd, verifyProSession } from "../src/stripe.mjs";
import { proIssue, readData, stripeRoutes, stubFetch, tempDataDir, writeData } from "./helpers.mjs";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const PERIOD_END_SEC = Math.floor((NOW + 20 * DAY) / 1000);
const KEY = "sk_test_stub";

async function config(dir) {
  return (await readData(dir, "config")).stripe;
}

test("Stripe verification accepts only a paid subscription at the Watch Pro price", async () => {
  const dir = await tempDataDir();
  const cfg = await readData(dir, "config");

  const good = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ periodEndSec: PERIOD_END_SEC })),
    now: NOW,
  });
  assert.equal(good.ok, true);
  assert.equal(good.subscriptionId, "sub_test1234567890");
  assert.equal(good.periodEnd, PERIOD_END_SEC * 1000);
  assert.equal(good.activeUntil, PERIOD_END_SEC * 1000);

  const onItems = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ periodEndSec: PERIOD_END_SEC, periodOnItems: true })),
    now: NOW,
  });
  assert.equal(onItems.ok, true, "current_period_end can live on the subscription item");

  const unpaid = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ paid: "unpaid" })),
  });
  assert.equal(unpaid.ok, false);
  assert.equal(unpaid.reason, "unpaid");
  assert.match(unpaid.message, /not marked this payment as paid/);

  const oneTime = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ mode: "payment" })),
  });
  assert.equal(oneTime.reason, "wrong_plan");

  const wrongAmount = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ amount: 100 })),
    now: NOW,
  });
  assert.equal(wrongAmount.reason, "wrong_plan");
  assert.match(wrongAmount.message, /not Watch Pro at \$9\.00 per month/);

  const wrongCurrency = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ currency: "eur" })),
    now: NOW,
  });
  assert.equal(wrongCurrency.reason, "wrong_plan");

  const wrongPrice = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ priceId: "price_something_else" })),
    now: NOW,
  });
  assert.equal(wrongPrice.reason, "wrong_plan");
  assert.match(wrongPrice.message, /another price/);

  const notFound = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ sessionStatus: 404 })),
    now: NOW,
  });
  assert.equal(notFound.reason, "not_found");

  const down = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(async () => {
      throw new Error("network down");
    }),
    now: NOW,
  });
  assert.equal(down.reason, "stripe_down");

  const canceled = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(stripeRoutes({ subStatus: "canceled", periodEndSec: PERIOD_END_SEC })),
    now: NOW,
  });
  assert.equal(canceled.reason, "not_active");

  const noKey = await verifyProSession({ sessionId: "cs_live_test1234567890", stripeKey: "", config: cfg });
  assert.equal(noKey.reason, "no_key");
  assert.match(noKey.message, /STRIPE_SECRET_KEY/);

  // Stripe test mode: a cs_test_ session matches the separate test price id; a live
  // session keeps matching the live price id even when a test price id is configured.
  const withTestPrice = { ...cfg, stripe: { ...cfg.stripe, pro_test_price_id: "price_test_watchpro" } };
  const testSession = await verifyProSession({
    sessionId: "cs_test_test1234567890",
    stripeKey: KEY,
    config: withTestPrice,
    fetchImpl: stubFetch(
      stripeRoutes({
        sessionId: "cs_test_test1234567890",
        priceId: "price_test_watchpro",
        periodEndSec: PERIOD_END_SEC,
      }),
    ),
    now: NOW,
  });
  assert.equal(testSession.ok, true, "a test session matches the test price id");

  const testWrongPrice = await verifyProSession({
    sessionId: "cs_test_test1234567890",
    stripeKey: KEY,
    config: withTestPrice,
    fetchImpl: stubFetch(
      stripeRoutes({
        sessionId: "cs_test_test1234567890",
        priceId: cfg.stripe.pro_price_id,
        periodEndSec: PERIOD_END_SEC,
      }),
    ),
    now: NOW,
  });
  assert.equal(testWrongPrice.ok, false, "a test session needs the test price id, not the live one");
  assert.equal(testWrongPrice.reason, "wrong_plan");

  const liveWithTestPrice = await verifyProSession({
    sessionId: "cs_live_test1234567890",
    stripeKey: KEY,
    config: withTestPrice,
    fetchImpl: stubFetch(stripeRoutes({ periodEndSec: PERIOD_END_SEC })),
    now: NOW,
  });
  assert.equal(liveWithTestPrice.ok, true, "a live session still matches the live price id");

  const testPriceNotConfigured = await verifyProSession({
    sessionId: "cs_test_test1234567890",
    stripeKey: KEY,
    config: cfg,
    fetchImpl: stubFetch(
      stripeRoutes({ sessionId: "cs_test_test1234567890", priceId: "price_test_watchpro", periodEndSec: PERIOD_END_SEC }),
    ),
    now: NOW,
  });
  assert.equal(testPriceNotConfigured.ok, false, "without pro_test_price_id a test price does not match the live price");

  assert.equal(subscriptionPeriodEnd({ current_period_end: 10 }), 10_000);
  assert.equal(subscriptionPeriodEnd({ items: { data: [{ current_period_end: 20 }] } }), 20_000);
  assert.equal(subscriptionPeriodEnd({}), null);
});

test("a paid claim turns on Pro for the issue author and records the Stripe ids, not an email", async () => {
  const dir = await tempDataDir();
  const fetchImpl = stubFetch(stripeRoutes({ periodEndSec: PERIOD_END_SEC }));
  const result = await handleProClaim({
    dataDir: dir,
    issue: proIssue({ number: 30, login: "buyer" }),
    now: NOW,
    fetchImpl,
    stripeKey: KEY,
  });
  assert.equal(result.status, "granted");
  assert.equal(result.wantsDispatch, true);
  const pro = await readData(dir, "pro");
  const grant = pro.grants[0];
  assert.equal(grant.owner, "buyer");
  assert.equal(grant.status, "active");
  assert.equal(grant.subscription_id, "sub_test1234567890");
  assert.deepEqual(grant.session_ids, ["cs_live_test1234567890"]);
  assert.equal(grant.active_until, PERIOD_END_SEC * 1000);
  assert.equal(grant.issue, 30);
  assert.equal(JSON.stringify(pro).includes("buyer@example.com"), false, "the Stripe email is never stored");
  assert.equal(JSON.stringify(pro).includes("card"), false);
  assert.equal(planForOwner(pro, "buyer", NOW + DAY).id, "pro");

  assert.ok(result.comment.includes("**Watch Pro is on for @buyer.**"));
  assert.ok(result.comment.includes("sub_test1234567890"));
  assert.ok(result.comment.includes("50 monitors"));
  assert.ok(result.comment.includes("2027-02-04"));
  assert.ok(result.comment.startsWith("<!-- codered-watch:pro -->"));

  const again = await handleProClaim({ dataDir: dir, issue: proIssue({ number: 31, login: "buyer" }), now: NOW + 1000, fetchImpl, stripeKey: KEY });
  assert.equal(again.status, "already");
  assert.deepEqual(again.changed, []);

  const thief = await handleProClaim({ dataDir: dir, issue: proIssue({ number: 32, login: "mallory" }), now: NOW + 2000, fetchImpl, stripeKey: KEY });
  assert.equal(thief.status, "used");
  assert.ok(thief.comment.includes("already linked to another GitHub account"));
  const proAfter = await readData(dir, "pro");
  assert.equal(proAfter.grants.length, 1);
  assert.equal(planForOwner(proAfter, "mallory", NOW).id, "free");
});

test("an unpaid, malformed or unverifiable claim changes nothing and says why", async () => {
  const dir = await tempDataDir();

  const invalid = await handleProClaim({ dataDir: dir, issue: proIssue({ session: "not-a-session" }), now: NOW, stripeKey: KEY });
  assert.equal(invalid.status, "invalid");
  assert.ok(invalid.comment.includes("not a Stripe checkout session id"));

  const noKey = await handleProClaim({ dataDir: dir, issue: proIssue({ number: 33 }), now: NOW, stripeKey: "" });
  assert.equal(noKey.status, "refused");
  assert.equal(noKey.reason, "no_key");
  assert.ok(noKey.comment.includes("STRIPE_SECRET_KEY"));

  const unpaid = await handleProClaim({
    dataDir: dir,
    issue: proIssue({ number: 34 }),
    now: NOW,
    stripeKey: KEY,
    fetchImpl: stubFetch(stripeRoutes({ paid: "unpaid" })),
  });
  assert.equal(unpaid.status, "refused");
  assert.ok(unpaid.comment.includes("Pro was not turned on"));
  assert.ok(unpaid.comment.includes("not marked this payment as paid"));

  const pro = await readData(dir, "pro");
  assert.equal(pro.grants.length, 0);
});

test("the daily sync extends renewals, keeps a cancelled plan until period end and ends a dead one", async () => {
  const dir = await tempDataDir();
  const baseGrant = {
    owner: "buyer",
    plan: "pro",
    granted_at: NOW - 30 * DAY,
    period_end: NOW - DAY,
    active_until: NOW - DAY,
    status: "active",
    subscription_id: "sub_test1234567890",
    session_ids: ["cs_live_test1234567890"],
    issue: 30,
    last_sync_at: 0,
  };

  // Renewal: Stripe shows a later period end.
  await writeData(dir, "pro", { schema: 1, grants: [{ ...baseGrant }] });
  const renewed = await handleProSync({
    dataDir: dir,
    now: NOW,
    stripeKey: KEY,
    fetchImpl: stubFetch(stripeRoutes({ subStatus: "active", periodEndSec: PERIOD_END_SEC })),
  });
  assert.equal(renewed.status, "synced");
  const afterRenew = await readData(dir, "pro");
  assert.equal(afterRenew.grants[0].active_until, PERIOD_END_SEC * 1000);
  assert.equal(planForOwner(afterRenew, "buyer", NOW + DAY).id, "pro");

  // Cancelled but still inside the paid period.
  await writeData(dir, "pro", { schema: 1, grants: [{ ...baseGrant, active_until: PERIOD_END_SEC * 1000, period_end: PERIOD_END_SEC * 1000 }] });
  const canceledInPeriod = await handleProSync({
    dataDir: dir,
    now: NOW,
    stripeKey: KEY,
    fetchImpl: stubFetch(stripeRoutes({ subStatus: "canceled", periodEndSec: PERIOD_END_SEC })),
  });
  assert.equal(canceledInPeriod.status, "synced");
  const afterCancel = await readData(dir, "pro");
  assert.equal(afterCancel.grants[0].status, "canceled");
  assert.equal(afterCancel.grants[0].active_until, PERIOD_END_SEC * 1000);
  assert.equal(planForOwner(afterCancel, "buyer", NOW + DAY).id, "pro", "paid time is kept after a cancel");

  // After the paid period ends, the same cancelled subscription ends Pro.
  const ended = await handleProSync({
    dataDir: dir,
    now: NOW + 21 * DAY,
    stripeKey: KEY,
    fetchImpl: stubFetch(stripeRoutes({ subStatus: "canceled", periodEndSec: PERIOD_END_SEC })),
  });
  assert.equal(ended.status, "synced");
  const afterEnd = await readData(dir, "pro");
  assert.equal(afterEnd.grants[0].status, "ended");
  assert.equal(afterEnd.grants[0].active_until, 0);
  assert.equal(planForOwner(afterEnd, "buyer", NOW + 21 * DAY).id, "free");

  // Stripe no longer knows the subscription: end the grant.
  await writeData(dir, "pro", { schema: 1, grants: [{ ...baseGrant, active_until: NOW + DAY }] });
  const gone = await handleProSync({
    dataDir: dir,
    now: NOW,
    stripeKey: KEY,
    fetchImpl: stubFetch(stripeRoutes({ subStatusHttp: 404 })),
  });
  assert.equal(gone.status, "synced");
  const afterGone = await readData(dir, "pro");
  assert.equal(afterGone.grants[0].status, "ended");
  assert.equal(afterGone.grants[0].active_until, 0);

  // Stripe unreachable: keep the grant untouched, do not invent a state.
  await writeData(dir, "pro", { schema: 1, grants: [{ ...baseGrant, active_until: NOW + DAY }] });
  const offline = await handleProSync({
    dataDir: dir,
    now: NOW,
    stripeKey: KEY,
    fetchImpl: stubFetch(async () => {
      throw new Error("offline");
    }),
  });
  assert.equal(offline.status, "unchanged");
  const afterOffline = await readData(dir, "pro");
  assert.equal(afterOffline.grants[0].active_until, NOW + DAY);

  // No secret: skip honestly.
  const skipped = await handleProSync({ dataDir: dir, now: NOW, stripeKey: "" });
  assert.equal(skipped.status, "skipped");
  assert.match(skipped.reason, /STRIPE_SECRET_KEY/);
});
