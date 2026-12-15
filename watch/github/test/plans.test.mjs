import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { activeGrant, PLANS, planForOwner, priceMatchesConfig, proBuyLink, SOLD_PLAN_ORDER } from "../src/plans.mjs";
import { checkIntervalMs, historyMs, monitorRefusal, staleAfterMs, RUN_STALE_AFTER_MS } from "../src/limits.mjs";
import { DATA_DIR } from "../src/store.mjs";

const config = JSON.parse(await readFile(join(DATA_DIR, "config.json"), "utf8"));
const monitors = JSON.parse(await readFile(join(DATA_DIR, "monitors.json"), "utf8"));

test("the plan numbers are the ones the pages promise", () => {
  assert.equal(PLANS.free.monitors, 5);
  assert.equal(PLANS.free.intervalMinutes, 15);
  assert.equal(PLANS.free.historyDays, 7);
  assert.equal(PLANS.free.priceUsd, 0);
  assert.equal(PLANS.free.alerts, false);

  assert.equal(PLANS.pro.monitors, 50);
  assert.equal(PLANS.pro.intervalMinutes, 5);
  assert.equal(PLANS.pro.historyDays, 365);
  assert.equal(PLANS.pro.priceUsd, 9);
  assert.equal(PLANS.pro.alerts, true);
  assert.deepEqual(SOLD_PLAN_ORDER, ["free", "pro"]);
});

test("one price: $9 US per month, and config agrees with the plan table", () => {
  assert.equal(PLANS.pro.priceUsd, 9);
  assert.equal(config.stripe.pro_amount_cents, PLANS.pro.priceUsd * 100);
  assert.equal(config.stripe.pro_amount_cents, 900);
  assert.equal(config.stripe.currency, "usd");
  assert.equal(config.stripe.pro_price_id, "price_1Ul4LWV05gWq3LvXb6zBzW5p");
  assert.match(config.stripe.pro_payment_link_url, /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/);
  assert.equal(proBuyLink(config), config.stripe.pro_payment_link_url);
  assert.equal(priceMatchesConfig(config), true);
  assert.equal(priceMatchesConfig({ stripe: { pro_amount_cents: 1900 } }), false);
  assert.equal(proBuyLink({ stripe: { pro_payment_link_url: "not a link" } }), "");
});

test("the committed config points at this repository and its Pages subpath", () => {
  assert.equal(config.repo, "codered-dot/income-engine");
  assert.equal(config.default_branch, "main");
  assert.equal(config.site_url, "https://codered-dot.github.io/income-engine/watch/");
  assert.ok(config.example_monitor, "config.example_monitor must name a seeded monitor");
  const example = monitors.monitors.find((m) => m.id === config.example_monitor);
  assert.ok(example, "the example monitor must exist in monitors.json");
  assert.equal(example.url, "https://example.com/");
  assert.equal(example.owner, "codered-dot");
});

test("limits are decided in one place", () => {
  assert.equal(monitorRefusal(PLANS.free, 4), null);
  const refusal = monitorRefusal(PLANS.free, 5);
  assert.ok(refusal);
  assert.equal(refusal.code, "monitors");
  assert.equal(refusal.limit, 5);
  assert.match(refusal.message, /5 monitors/);
  assert.match(refusal.message, /Pro is \$9 per month/);
  assert.equal(monitorRefusal(PLANS.pro, 49), null);
  assert.equal(monitorRefusal(PLANS.pro, 50).limit, 50);

  assert.equal(checkIntervalMs(PLANS.free), 15 * 60_000);
  assert.equal(checkIntervalMs(PLANS.pro), 5 * 60_000);
  assert.equal(historyMs(PLANS.free), 7 * 86_400_000);
  assert.equal(historyMs(PLANS.pro), 365 * 86_400_000);
  assert.equal(staleAfterMs(PLANS.free), 30 * 60_000);
  assert.equal(staleAfterMs(PLANS.pro), 20 * 60_000);
  assert.equal(RUN_STALE_AFTER_MS, 45 * 60_000);
});

test("a Pro grant is active only inside its paid period", () => {
  const now = 1_800_000_000_000;
  const pro = {
    grants: [
      { owner: "Buyer", status: "active", active_until: now + 86_400_000, period_end: now + 86_400_000 },
      { owner: "expired", status: "active", active_until: now - 1, period_end: now - 1 },
      { owner: "canceled", status: "canceled", active_until: now + 3_600_000, period_end: now + 3_600_000 },
      { owner: "dead", status: "ended", active_until: now + 86_400_000, period_end: now + 86_400_000 },
    ],
  };
  assert.equal(planForOwner(pro, "buyer", now).id, "pro", "GitHub logins compare case-insensitively");
  assert.equal(planForOwner(pro, "BUYER", now).id, "pro");
  assert.equal(planForOwner(pro, "expired", now).id, "free");
  assert.equal(planForOwner(pro, "canceled", now).id, "pro", "cancelled stays on until the paid period ends");
  assert.equal(planForOwner(pro, "dead", now).id, "free");
  assert.equal(planForOwner(pro, "stranger", now).id, "free");
  assert.equal(activeGrant(pro, "stranger", now), null);
});
