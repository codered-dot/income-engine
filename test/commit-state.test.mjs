/**
 * Real git conflict tests for loop/commit-state.mjs:
 *  - a rebase conflict on generated state (loop/last-auto.json, loop/reports/*)
 *    is resolved and pushed, and the ledger row in the same commit survives;
 *  - a conflict on a non-generated file is NOT resolved; the commit stays on
 *    the branch and the line says blocked;
 *  - a detached HEAD still pushes with HEAD:main and says so.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ALLOWED_GENERATED, commitState } from "../loop/commit-state.mjs";

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "Test Runner",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test Runner",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
  GIT_TERMINAL_PROMPT: "0",
};

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", env: gitEnv });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed in ${cwd}: ${res.stdout || ""}${res.stderr || ""}`);
  }
  return String(res.stdout || "").trim();
}

function initOriginAndClones() {
  const root = mkdtempSync(join(tmpdir(), "commit-state-"));
  const origin = join(root, "origin.git");
  mkdirSync(origin);
  git(origin, ["init", "--bare", "--initial-branch=main"]);

  const seed = join(root, "seed");
  git(root, ["clone", origin, seed]);
  git(seed, ["config", "user.name", "Test Runner"]);
  git(seed, ["config", "user.email", "test@example.invalid"]);
  mkdirSync(join(seed, "loop", "reports"), { recursive: true });
  writeFileSync(join(seed, "loop", "ledger.json"), `${JSON.stringify({ records: [{ id: "base", platform: "rumble" }] }, null, 2)}\n`);
  writeFileSync(join(seed, "loop", "last-auto.json"), `${JSON.stringify({ at: "base" }, null, 2)}\n`);
  writeFileSync(join(seed, "loop", "reports", "base.json"), `${JSON.stringify({ run: "base" })}\n`);
  git(seed, ["add", "."]);
  git(seed, ["commit", "-m", "seed"]);
  git(seed, ["push", "-u", "origin", "main"]);

  const clone = (name) => {
    const dir = join(root, name);
    git(root, ["clone", origin, dir]);
    git(dir, ["config", "user.name", "Test Runner"]);
    git(dir, ["config", "user.email", "test@example.invalid"]);
    return dir;
  };
  return { root, origin, clone };
}

function committedFile(origin, ref, path) {
  return git(origin, ["show", `${ref}:${path}`]);
}

test("only loop/last-auto.json and loop/reports/* count as generated conflict files", () => {
  assert.equal(ALLOWED_GENERATED("loop/last-auto.json"), true);
  assert.equal(ALLOWED_GENERATED("loop/reports/2026-12-16T09-00-00Z.json"), true);
  assert.equal(ALLOWED_GENERATED("loop/reports/sub/run.json"), true);
  assert.equal(ALLOWED_GENERATED("loop/ledger.json"), false);
  assert.equal(ALLOWED_GENERATED("loop/upload-queue.json"), false);
  assert.equal(ALLOWED_GENERATED("loop/last-auto.json.bak"), false);
  assert.equal(ALLOWED_GENERATED("loop/reports"), false);
});

test("a rebase conflict on generated files resolves, pushes, and keeps the ledger row", () => {
  const { origin, clone } = initOriginAndClones();
  const writer = clone("writer");
  const upstream = clone("upstream");

  // Upstream changes the same generated files first.
  writeFileSync(join(upstream, "loop", "last-auto.json"), `${JSON.stringify({ at: "upstream-run" }, null, 2)}\n`);
  writeFileSync(join(upstream, "loop", "reports", "same-run.json"), `${JSON.stringify({ run: "upstream" })}\n`);
  git(upstream, ["add", "."]);
  git(upstream, ["commit", "-m", "upstream: generated state"]);
  git(upstream, ["push", "origin", "main"]);

  // Writer adds a ledger row and changes the same generated files.
  const ledger = JSON.parse(readFileSync(join(writer, "loop", "ledger.json"), "utf8"));
  ledger.records.push({ id: "x8fresh1", platform: "dailymotion", url: "https://www.dailymotion.com/video/x8fresh1" });
  writeFileSync(join(writer, "loop", "ledger.json"), `${JSON.stringify(ledger, null, 2)}\n`);
  writeFileSync(join(writer, "loop", "last-auto.json"), `${JSON.stringify({ at: "writer-run" }, null, 2)}\n`);
  writeFileSync(join(writer, "loop", "reports", "same-run.json"), `${JSON.stringify({ run: "writer" })}\n`);
  git(writer, ["add", "loop/ledger.json", "loop/last-auto.json", "loop/reports/same-run.json"]);

  const lines = [];
  const result = commitState({ cwd: writer, message: "auto: writer run", log: (line) => lines.push(line), retryDelayMs: 0 });

  assert.equal(result.ok, true);
  assert.equal(result.path, "branch_push");
  assert.equal(result.pushed, "yes");
  assert.equal(lines.length, 1, "exactly one COMMIT_PATH line");
  assert.match(lines[0], /^COMMIT_PATH path=branch_push /);
  assert.match(lines[0], /pushed=yes/);

  // Branch is clean on main, no rebase or detached HEAD left behind.
  assert.equal(git(writer, ["symbolic-ref", "--short", "HEAD"]), "main");
  assert.equal(git(writer, ["status", "--porcelain"]), "");
  assert.equal(git(writer, ["rev-parse", "--git-path", "rebase-merge"]).includes("rebase"), true);
  assert.equal(git(writer, ["log", "-1", "--pretty=%s", "main"]), "auto: writer run");

  // The pushed main has the ledger row and the writer's generated state.
  const pushedLedger = JSON.parse(committedFile(origin, "main", "loop/ledger.json"));
  assert.deepEqual(pushedLedger.records.map((row) => row.id), ["base", "x8fresh1"]);
  assert.equal(pushedLedger.records[1].url, "https://www.dailymotion.com/video/x8fresh1");
  assert.match(committedFile(origin, "main", "loop/last-auto.json"), /writer-run/);
  assert.match(committedFile(origin, "main", "loop/reports/same-run.json"), /writer/);
});

test("a conflict on a non-generated file is not resolved and the commit stays on the branch", () => {
  const { origin, clone } = initOriginAndClones();
  const writer = clone("writer");
  const upstream = clone("upstream");

  writeFileSync(join(upstream, "loop", "ledger.json"), `${JSON.stringify({ records: [{ id: "upstream", platform: "rumble" }] }, null, 2)}\n`);
  git(upstream, ["add", "loop/ledger.json"]);
  git(upstream, ["commit", "-m", "upstream: ledger"]);
  git(upstream, ["push", "origin", "main"]);

  writeFileSync(join(writer, "loop", "ledger.json"), `${JSON.stringify({ records: [{ id: "writer", platform: "dailymotion" }] }, null, 2)}\n`);
  git(writer, ["add", "loop/ledger.json"]);

  const lines = [];
  const result = commitState({ cwd: writer, message: "auto: writer ledger", log: (line) => lines.push(line), retryDelayMs: 0 });

  assert.equal(result.ok, false);
  assert.equal(result.path, "blocked_non_generated_conflict");
  assert.match(result.files, /loop\/ledger\.json/);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^COMMIT_PATH path=blocked_non_generated_conflict /);

  // Commit is intact on main, the working tree is not left mid-rebase, and origin is untouched.
  assert.equal(git(writer, ["symbolic-ref", "--short", "HEAD"]), "main");
  assert.equal(git(writer, ["status", "--porcelain"]), "");
  assert.equal(git(writer, ["log", "-1", "--pretty=%s", "main"]), "auto: writer ledger");
  const localLedger = JSON.parse(committedFile(writer, "main", "loop/ledger.json"));
  assert.equal(localLedger.records[0].id, "writer");
  const originLedger = JSON.parse(committedFile(origin, "main", "loop/ledger.json"));
  assert.equal(originLedger.records[0].id, "upstream");
});

test("a detached HEAD still pushes with HEAD:main and prints detached_head_push", () => {
  const { origin, clone } = initOriginAndClones();
  const writer = clone("writer");
  git(writer, ["checkout", "--detach", "HEAD"]);

  const ledger = JSON.parse(readFileSync(join(writer, "loop", "ledger.json"), "utf8"));
  ledger.records.push({ id: "x8detach", platform: "dailymotion" });
  writeFileSync(join(writer, "loop", "ledger.json"), `${JSON.stringify(ledger, null, 2)}\n`);
  git(writer, ["add", "loop/ledger.json"]);

  const lines = [];
  const result = commitState({ cwd: writer, message: "auto: detached run", log: (line) => lines.push(line), retryDelayMs: 0 });

  assert.equal(result.ok, true);
  assert.equal(result.path, "detached_head_push");
  assert.equal(result.ref, "HEAD:main");
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^COMMIT_PATH path=detached_head_push /);
  assert.match(lines[0], /ref=HEAD:main/);

  const pushedLedger = JSON.parse(committedFile(origin, "main", "loop/ledger.json"));
  assert.deepEqual(pushedLedger.records.map((row) => row.id), ["base", "x8detach"]);
});
