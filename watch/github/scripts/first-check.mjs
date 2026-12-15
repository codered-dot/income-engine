#!/usr/bin/env node
/**
 * watch-first-check: turns one "Watch a URL" issue into a real first result.
 *
 * Local run (no GitHub, files only):
 *   ISSUE_JSON='{"number":12,"user":{"login":"someone"},"body":"### Website URL\\n\\nhttps://example.com"}' \\
 *   WATCH_DATA_DIR=/tmp/watch-data node watch/github/scripts/first-check.mjs
 */
import { readFile } from "node:fs/promises";
import { handleFirstCheck } from "../src/first-check.mjs";
import { dispatchWorkflow, githubEnv, postIssueComment } from "../src/github.mjs";
import { commitAndPush } from "../src/publish.mjs";
import { defaultDataDir } from "../src/store.mjs";

async function readIssue() {
  if (process.env.ISSUE_JSON) return JSON.parse(process.env.ISSUE_JSON);
  const eventPath = process.env.GITHUB_EVENT_PATH || "";
  if (eventPath) {
    const event = JSON.parse(await readFile(eventPath, "utf8"));
    return event.issue || null;
  }
  const raw = process.argv[2];
  if (raw) return JSON.parse(raw);
  return null;
}

async function main() {
  const issue = await readIssue();
  if (!issue || !issue.number) {
    console.error("[watch] no issue payload. Set GITHUB_EVENT_PATH or ISSUE_JSON.");
    process.exit(2);
  }
  const gh = githubEnv();
  const dataDir = defaultDataDir();
  const now = Date.now();
  const canUseGitHub = gh.actions && !gh.dryRun && Boolean(gh.token) && Boolean(gh.repo);

  let result;
  try {
    result = await handleFirstCheck({ dataDir, issue, now });
  } catch (error) {
    console.error("[watch] first check failed:", error?.stack || error);
    const text = `**The first check could not run.** ${String(error?.message || error).slice(0, 200)}\n\nNothing was saved for this issue. A failed run is visible in the Actions log.`;
    if (canUseGitHub) await postIssueComment({ token: gh.token, repo: gh.repo, api: gh.api, issueNumber: issue.number, body: text });
    else console.log(`--- comment (local run) ---\n${text}\n--- end comment ---`);
    process.exit(1);
  }

  console.log(`[watch] first-check: ${result.status}${result.monitor ? ` monitor=${result.monitor.id}` : ""}`);

  if (result.changed && result.changed.length > 0) {
    try {
      commitAndPush({ message: `watch: first check for #${issue.number} (${result.status})` });
    } catch (error) {
      console.error("[watch] commit failed:", error.message);
      const text = `**The first check ran, but its result could not be saved.** ${String(error.message || error).slice(0, 200)}`;
      if (canUseGitHub) await postIssueComment({ token: gh.token, repo: gh.repo, api: gh.api, issueNumber: issue.number, body: text });
      process.exit(1);
    }
  }

  if (result.status === "checked" && canUseGitHub && gh.ref) {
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
  } else if (result.status === "checked") {
    console.log("[watch] local run: no Pages dispatch");
  }

  if (result.comment) {
    if (canUseGitHub) {
      const posted = await postIssueComment({
        token: gh.token,
        repo: gh.repo,
        api: gh.api,
        issueNumber: issue.number,
        body: result.comment,
      });
      console.log(`[watch] comment: ${posted.posted ? "posted" : `not posted (${posted.reason || posted.status})`}`);
      if (!posted.posted) process.exit(1);
    } else {
      console.log("--- comment (local run, not posted) ---");
      console.log(result.comment);
      console.log("--- end comment ---");
    }
  }
}

main().catch((error) => {
  console.error("[watch] first-check failed:", error?.stack || error);
  process.exit(1);
});
