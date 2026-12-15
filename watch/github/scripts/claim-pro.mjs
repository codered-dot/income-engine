#!/usr/bin/env node
/**
 * watch-pro: turns one "Activate Watch Pro" issue into Pro for its author.
 *
 * Needs STRIPE_SECRET_KEY as a repository secret. Without it nothing is
 * granted, the issue gets an honest comment, and the run fails so the operator
 * sees the missing secret.
 */
import { readFile } from "node:fs/promises";
import { handleProClaim } from "../src/claim-pro.mjs";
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
  const stripeKey = String(process.env.STRIPE_SECRET_KEY || "").trim();
  // STRIPE_API_BASE is for the local test-mode proof only; set it to the local
  // stand-in URL. In GitHub Actions it is unset and Stripe's real API is used.
  const api = String(process.env.STRIPE_API_BASE || "").trim() || undefined;
  const canUseGitHub = gh.actions && !gh.dryRun && Boolean(gh.token) && Boolean(gh.repo);

  let result;
  try {
    result = await handleProClaim({ dataDir, issue, now, stripeKey, api });
  } catch (error) {
    console.error("[watch] pro claim failed:", error?.stack || error);
    const text = `**The Pro claim could not run.** ${String(error?.message || error).slice(0, 200)}\n\nNothing was changed.`;
    if (canUseGitHub) await postIssueComment({ token: gh.token, repo: gh.repo, api: gh.api, issueNumber: issue.number, body: text });
    else console.log(`--- comment (local run) ---\n${text}\n--- end comment ---`);
    process.exit(1);
  }

  console.log(`[watch] pro claim: ${result.status}${result.reason ? ` (${result.reason})` : ""}`);

  if (result.changed && result.changed.length > 0) {
    commitAndPush({ message: `watch: Pro claim for #${issue.number} (${result.status})` });
  }

  if (result.wantsDispatch && canUseGitHub && gh.ref) {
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

  if (result.reason === "no_key") process.exit(1);
}

main().catch((error) => {
  console.error("[watch] claim-pro failed:", error?.stack || error);
  process.exit(1);
});
