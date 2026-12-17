#!/usr/bin/env node
/**
 * watch-checks: one scheduled run.
 *
 * Checks every monitor that is due under its owner's plan, merges the results
 * into watch/github/data/status.json, commits the change, asks the Pages
 * workflow to rebuild and posts Pro alerts on state changes.
 *
 * `FORCE_MONITOR=<id|all>` checks one monitor now (used by workflow_dispatch).
 * A local run writes the files and prints the alerts instead of posting them.
 */
import { handleScheduled, recordRunFailure } from "../src/run-checks.mjs";
import { dispatchWorkflow, githubEnv, postIssueComment } from "../src/github.mjs";
import { commitAndPush } from "../src/publish.mjs";
import { defaultDataDir } from "../src/store.mjs";
// Gate B G3: date-gated one-shot 24 h re-fetch (does nothing before 2026-12-18T09:07:16Z).
import { runScheduledG3 } from "../../../research/ptp-field/2026-12-17/g3-due.mjs";

async function dispatchPages(gh, wantsDispatch) {
  if (!wantsDispatch) return false;
  if (!(gh.actions && !gh.dryRun && Boolean(gh.token) && Boolean(gh.repo) && Boolean(gh.ref))) {
    console.log("[watch] local run: no Pages dispatch");
    return false;
  }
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
  return dispatched.dispatched;
}

async function main() {
  const gh = githubEnv();
  const dataDir = defaultDataDir();
  const now = Date.now();
  const filter = String(process.env.FORCE_MONITOR || process.argv[2] || "").trim();

  // Run the Gate B G3 scheduled check before the watch work so an idle watch
  // run cannot skip it. A G3 error marks this run failed but does not stop
  // the watch checks.
  let g3Error = null;
  try {
    await runScheduledG3({ dryRun: process.env.WATCH_DRY_RUN === "1" });
  } catch (error) {
    g3Error = error;
    console.error("[gateb-g3] scheduled re-fetch failed:", error?.stack || error);
  }

  let result;
  try {
    result = await handleScheduled({ dataDir, now, monitorFilter: filter });
  } catch (error) {
    console.error("[watch] scheduled run failed:", error?.stack || error);
    const failure = await recordRunFailure({ dataDir, now, error });
    if (failure.changed && failure.changed.length > 0) {
      try {
        commitAndPush({ message: "watch: record a failed scheduled run" });
      } catch (commitError) {
        console.error("[watch] could not commit the failure record:", commitError.message);
      }
    }
    await dispatchPages(gh, failure.wantsDispatch);
    process.exit(1);
  }

  if (result.status === "idle") {
    console.log("[watch] nothing due and the heartbeat is fresh: no commit");
    if (g3Error) process.exitCode = 1;
    return;
  }

  const summary = result.results
    .map((row) => `${row.id}=${row.state}${row.transition ? `(${row.transition})` : ""}`)
    .join(", ");
  console.log(`[watch] checked ${result.checked} of ${result.due} due monitor(s)${summary ? `: ${summary}` : ""}`);

  if (result.changed && result.changed.length > 0) {
    const stamp = new Date(now).toISOString().slice(0, 16).replace("T", " ");
    commitAndPush({ message: `watch: checks at ${stamp} UTC (${result.checked} checked)` });
  }

  await dispatchPages(gh, result.wantsDispatch);

  const canUseGitHub = gh.actions && !gh.dryRun && Boolean(gh.token) && Boolean(gh.repo);
  for (const alert of result.alerts) {
    if (canUseGitHub) {
      const posted = await postIssueComment({
        token: gh.token,
        repo: gh.repo,
        api: gh.api,
        issueNumber: alert.issue,
        body: alert.body,
      });
      console.log(
        `[watch] alert on #${alert.issue} (${alert.monitor_id}): ${
          posted.posted ? "posted" : `not posted (${posted.reason || posted.status})`
        }`,
      );
    } else {
      console.log(`--- alert for #${alert.issue} (local run, not posted) ---`);
      console.log(alert.body);
      console.log("--- end alert ---");
    }
  }
  if (g3Error) process.exitCode = 1;
}

main().catch((error) => {
  console.error("[watch] check-now failed:", error?.stack || error);
  process.exit(1);
});
