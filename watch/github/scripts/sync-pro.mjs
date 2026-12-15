#!/usr/bin/env node
/**
 * watch-pro-sync: once a day, ask Stripe about every Pro subscription.
 * Renewals extend Pro; a cancelled subscription stays Pro until the paid
 * period ends; a dead subscription ends it. Without STRIPE_SECRET_KEY the
 * run changes nothing and says so.
 */
import { handleProSync } from "../src/sync-pro.mjs";
import { dispatchWorkflow, githubEnv } from "../src/github.mjs";
import { commitAndPush } from "../src/publish.mjs";
import { defaultDataDir } from "../src/store.mjs";

async function main() {
  const gh = githubEnv();
  const dataDir = defaultDataDir();
  const now = Date.now();
  const stripeKey = String(process.env.STRIPE_SECRET_KEY || "").trim();
  const result = await handleProSync({ dataDir, now, stripeKey });

  if (result.status === "skipped") {
    console.log(`[watch] pro sync skipped: ${result.reason}`);
    return;
  }
  console.log(
    `[watch] pro sync: ${result.status}, subscriptions seen ${result.touched || 0}, grants changed ${result.changed_grants || 0}`,
  );
  if (result.changed && result.changed.length > 0) {
    commitAndPush({ message: "watch: sync Pro subscriptions with Stripe" });
  }
  if (result.wantsDispatch && gh.actions && !gh.dryRun && gh.token && gh.repo && gh.ref) {
    const dispatched = await dispatchWorkflow({
      token: gh.token,
      repo: gh.repo,
      api: gh.api,
      workflow: "pages.yml",
      ref: gh.ref,
    });
    console.log(
      `[watch] pages dispatch: ${dispatched.dispatched ? "queued" : `not queued (${dispatched.reason || dispatched.status})`}`,
    );
  }
}

main().catch((error) => {
  console.error("[watch] sync-pro failed:", error?.stack || error);
  process.exit(1);
});
