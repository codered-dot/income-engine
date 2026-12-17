#!/usr/bin/env node
/**
 * Gate B G3 — the scheduled 24 h re-fetch, handled without a person.
 *
 * The watch-checks workflow runs watch/github/scripts/check-now.mjs on its
 * schedule. That script calls runScheduledG3() from here on every run:
 *
 *   before 2026-12-18T09:07:16Z (first first-run fetch + 24 h):
 *     no network fetch, no file, no commit
 *   from the window open until the last first-run fetch + 24 h (09:08:50Z):
 *     wait, because recheck.sh's own frozen 24 h guard needs the later time
 *   once, when the window is open and no compare-<date>.json exists:
 *     bash recheck.sh <YYYY-MM-DD>   (fetch + extract + compare, unchanged)
 *     verify compare-<date>.json G3 (>=45 PASS, 40-44 MARGINAL, <40 FAIL)
 *     commit raw-html-recheck-<date>/, fetch-meta-recheck-<date>.json,
 *            recheck-<date>.json and compare-<date>.json, push to main
 *   later runs: compare-<date>.json is on main, so nothing is fetched again
 *
 * This file never changes run.json, sample.json, preregistration.md,
 * fetch-meta.json, raw-html/, score.json or the thresholds in lib.mjs.
 *
 * Local check (no network, no writes):
 *   node research/ptp-field/2026-12-17/g3-due.mjs --dry-run --now 2026-12-18T09:15:00Z
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { THRESHOLDS, grade } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EVIDENCE_DIR = HERE;
export const RECHECK_GAP_MS = 24 * 60 * 60 * 1000;
export const G3_OUT_OF = 50;

const isoSeconds = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** First and last first-fetch timestamps, plus the 24 h window bounds. */
export function firstFetchWindow(dir = EVIDENCE_DIR) {
  const run = JSON.parse(readFileSync(path.join(dir, "run.json"), "utf8"));
  const times = (run.rows || []).map((row) => Date.parse(row.fetchedAt)).filter(Number.isFinite);
  if (!times.length) throw new Error("run.json has no fetchedAt timestamps");
  const first = Math.min(...times);
  const last = Math.max(...times);
  return {
    rows: run.rows.length,
    firstFetchAt: isoSeconds(first),
    lastFetchAt: isoSeconds(last),
    windowOpenAt: isoSeconds(first + RECHECK_GAP_MS),
    safeOpenAt: isoSeconds(last + RECHECK_GAP_MS),
  };
}

/** A compare-<date>.json on main is the one-shot done marker. */
export function existingCompare(dir = EVIDENCE_DIR) {
  const names = readdirSync(dir)
    .filter((name) => /^compare-\d{4}-\d{2}-\d{2}\.json$/.test(name))
    .sort();
  return names.length ? names[names.length - 1] : null;
}

/** Frozen G3 rule from preregistration.md §1 / §6 / lib.mjs: >=45 PASS, 40-44 MARGINAL, <40 FAIL. */
export function expectedG3(identical) {
  if (!Number.isInteger(identical) || identical < 0 || identical > G3_OUT_OF) {
    throw new Error(`invalid G3 identical count: ${identical}`);
  }
  return grade(identical, THRESHOLDS.G3);
}

/** Decide what this invocation should do. Pure except for reading the evidence folder. */
export function g3Decision({ now = new Date(), dir = EVIDENCE_DIR } = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new Error(`invalid time: ${now}`);
  const window = firstFetchWindow(dir);
  const done = existingCompare(dir);
  const base = { now: isoSeconds(nowMs), date: isoSeconds(nowMs).slice(0, 10), ...window };
  if (done) return { ...base, action: "done", done };
  if (nowMs < Date.parse(window.windowOpenAt)) return { ...base, action: "before_window" };
  return { ...base, action: "run" };
}

/** Check that recheck.sh wrote all four result paths and that compare.mjs applied the frozen G3 rule. */
export function verifyCompareFile(dir, date) {
  const names = {
    rawDir: `raw-html-recheck-${date}`,
    meta: `fetch-meta-recheck-${date}.json`,
    recheck: `recheck-${date}.json`,
    compare: `compare-${date}.json`,
  };
  for (const key of Object.keys(names)) {
    if (!existsSync(path.join(dir, names[key]))) throw new Error(`recheck did not write ${names[key]}`);
  }
  const cmp = JSON.parse(readFileSync(path.join(dir, names.compare), "utf8"));
  if (cmp.total !== G3_OUT_OF) throw new Error(`compare total is ${cmp.total}, expected ${G3_OUT_OF}`);
  if (!cmp.G3 || cmp.G3.outOf !== G3_OUT_OF) throw new Error("compare G3.outOf is not 50");
  const identical = cmp.G3.measured;
  if (identical !== cmp.identical) {
    throw new Error(`compare identical (${cmp.identical}) does not match G3.measured (${identical})`);
  }
  if (cmp.changed !== G3_OUT_OF - identical) {
    throw new Error(`compare changed (${cmp.changed}) does not match ${G3_OUT_OF} - ${identical}`);
  }
  const expected = expectedG3(identical);
  if (cmp.G3.grade !== expected) {
    throw new Error(`G3 grade ${cmp.G3.grade} does not match ${expected} for ${identical}/50`);
  }
  if (cmp.run !== "run.json") throw new Error(`compare run is ${cmp.run}, expected run.json`);
  if (cmp.recheck !== names.recheck) throw new Error(`compare recheck is ${cmp.recheck}, expected ${names.recheck}`);
  return { compare: cmp, identical, grade: cmp.G3.grade, names };
}

const sleepSync = (ms) => {
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

/** Commit the four result paths and push to main. In a local run it writes files and stops. */
export function gitCommitG3({
  dir = EVIDENCE_DIR,
  date,
  verdict,
  env = process.env,
  log = console.log,
  exec = spawnSync,
  sleep = sleepSync,
} = {}) {
  if (env.GITHUB_ACTIONS !== "true" || !env.GITHUB_TOKEN) {
    log("[gateb-g3] local run: result files written, no commit or push");
    return { committed: false, pushed: false, skipped: true };
  }
  const repoRoot = path.resolve(dir, "../../..");
  const rel = path.relative(repoRoot, dir).split(path.sep).join("/");
  const files = [verdict.names.rawDir, verdict.names.meta, verdict.names.recheck, verdict.names.compare].map(
    (name) => `${rel}/${name}`,
  );
  const git = (args) => {
    const res = exec("git", args, { cwd: repoRoot, encoding: "utf8", env });
    return { code: res.status ?? 1, out: `${res.stdout || ""}${res.stderr || ""}`.trim() };
  };
  git(["config", "user.name", "codered-engine"]);
  git(["config", "user.email", "codered-engine@users.noreply.github.com"]);
  const add = git(["add", "--", ...files]);
  if (add.code !== 0) throw new Error(`git add failed: ${add.out.slice(-400)}`);
  if (git(["diff", "--cached", "--quiet"]).code === 0) {
    log("[gateb-g3] no staged change (result files already committed)");
    return { committed: false, pushed: false, files };
  }
  const message = `research: Gate B G3 re-fetch ${date} (G3 ${verdict.grade} ${verdict.identical}/50 identical)`;
  const commit = git(["commit", "-m", message]);
  if (commit.code !== 0) throw new Error(`git commit failed: ${commit.out.slice(-400)}`);
  log(`[gateb-g3] committed: ${message}`);
  let last = "";
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    if (attempt > 1) {
      const pull = git(["pull", "--rebase", "--autostash", "origin", "main"]);
      if (pull.code !== 0) {
        git(["rebase", "--abort"]);
        throw new Error(`git pull --rebase failed on attempt ${attempt}: ${pull.out.slice(-400)}`);
      }
    }
    const push = git(["push", "origin", "HEAD:main"]);
    if (push.code === 0) {
      log("[gateb-g3] pushed to main");
      return { committed: true, pushed: true, message, files };
    }
    last = push.out;
    log(`[gateb-g3] push attempt ${attempt} failed: ${last.split("\n").slice(-1)[0] || "unknown"}`);
    if (attempt < 5) sleep(Math.min(4000 * attempt, 12000));
  }
  throw new Error(`git push failed after 5 attempts: ${last.slice(-400)}`);
}

/**
 * Scheduled entry point called by watch/github/scripts/check-now.mjs.
 * Returns { action, fetched, ... }; an error is thrown so the workflow run goes red and retries.
 */
export async function runScheduledG3({
  now = new Date(),
  dir = EVIDENCE_DIR,
  dryRun = false,
  env = process.env,
  log = console.log,
  runRecheck = ({ dir: d, date }) => spawnSync("bash", ["recheck.sh", date], { cwd: d, stdio: "inherit", env }).status ?? 1,
  commit = gitCommitG3,
} = {}) {
  const decision = g3Decision({ now, dir });
  if (decision.action === "before_window") {
    log(`[gateb-g3] before window (${decision.windowOpenAt}); no fetch, no write, no commit`);
    return { action: "before_window", fetched: false, committed: false, decision };
  }
  if (decision.action === "done") {
    return { action: "done", fetched: false, committed: false, decision };
  }
  // The gate opens at first fetch + 24 h, but recheck.sh needs 24 h after the
  // last first-run fetch (dataset timestamps span 94 seconds).
  if (Date.parse(decision.now) < Date.parse(decision.safeOpenAt)) {
    log(`[gateb-g3] window open (${decision.windowOpenAt}); waiting for recheck.sh guard at ${decision.safeOpenAt}; no fetch`);
    return { action: "waiting", fetched: false, committed: false, decision };
  }
  if (dryRun) {
    log(`[gateb-g3] dry run: would run bash recheck.sh ${decision.date} at ${decision.now} (window open ${decision.windowOpenAt}); no fetch, no write, no commit`);
    return { action: "dry_run", fetched: false, committed: false, date: decision.date, decision };
  }
  log(`[gateb-g3] window open (${decision.windowOpenAt}); running bash recheck.sh ${decision.date}`);
  const code = runRecheck({ dir, date: decision.date, log });
  if (code !== 0) throw new Error(`recheck.sh ${decision.date} failed with exit code ${code}`);
  const verdict = verifyCompareFile(dir, decision.date);
  log(`[gateb-g3] G3 ${verdict.grade}: ${verdict.identical}/50 identical (${decision.date})`);
  const committed = await commit({ dir, date: decision.date, verdict, env, log });
  return {
    action: "ran",
    fetched: true,
    date: decision.date,
    identical: verdict.identical,
    grade: verdict.grade,
    commit: committed,
    decision,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : null;
  };
  const dryRun = args.includes("--dry-run");
  const nowArg = flag("now");
  runScheduledG3({ now: nowArg || new Date(), dryRun })
    .then((result) => {
      if (dryRun) {
        console.log(
          JSON.stringify({
            action: result.action,
            date: result.decision.date,
            now: result.decision.now,
            windowOpenAt: result.decision.windowOpenAt,
            safeOpenAt: result.decision.safeOpenAt,
            fetched: result.fetched,
          }),
        );
      }
      if (result.action === "ran") {
        console.log(
          JSON.stringify({
            action: "ran",
            date: result.date,
            identical: result.identical,
            grade: result.grade,
            committed: result.commit?.committed ?? false,
            pushed: result.commit?.pushed ?? false,
          }),
        );
      }
    })
    .catch((error) => {
      console.error(`[gateb-g3] ${error?.stack || error}`);
      process.exit(1);
    });
}
