/**
 * The publish path, proved with a fake uploader.
 *
 * We cannot upload without tokens, so the network call is the only part that is
 * swapped. loop/mirror.mjs runs for real, against temp copies of the queue and
 * the ledger, and the fake is handed the actual bytes from disk. Each test
 * answers one question:
 *   - does a token in the environment turn the platform on and upload the file?
 *   - does the receipt reach the log with query, evidence, duration and hash?
 *   - is the same hash refused the second time?
 *   - is an upload refused when the credential, the evidence or a good title is
 *     missing? Nothing may reach the uploader in those cases.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { titleProblem } from "../loop/receipt.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const MIRROR = join(ROOT, "loop", "mirror.mjs");
const FAKE = join(ROOT, "test", "fake-uploader.mjs");

const GOOD = {
  query: "Octopus",
  evidence: "https://www.youtube.com/results?search_query=octopus&sp=CAI%3D",
  demand: "TRENDING_NOW",
  title: "Octopus: 5 facts in 30 seconds",
  duration: 24.5,
};

function episode(overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), "mirror-test-"));
  const file = join(dir, "short.mp4");
  const buf = Buffer.alloc(8192, 7);
  writeFileSync(file, buf);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const row = {
    id: "2026-12-14-octopus-short-1",
    kind: "short",
    status: "ready",
    licences: "cleared",
    localAsset: file,
    sha256,
    bytes: buf.length,
    episode: `${dir}/`,
    tags: ["octopus"],
    description: "An octopus is a soft-bodied mollusc. #octopus",
    ...GOOD,
    ...overrides,
  };
  writeFileSync(join(dir, "queue.json"), JSON.stringify({ items: [row] }, null, 2));
  writeFileSync(join(dir, "ledger.json"), JSON.stringify({ records: [] }, null, 2));
  return { dir, sha256, row };
}

function run(dir, { credential = true, extraEnv = {} } = {}) {
  const env = { ...process.env, LOOP_ALLOW_DEPOSIT: "", ...extraEnv };
  for (const name of ["DAILYMOTION_CLIENT_ID", "DAILYMOTION_CLIENT_SECRET", "RUMBLE_ACCESS_TOKEN"]) delete env[name];
  if (credential) {
    env.DAILYMOTION_CLIENT_ID = "test-client-id";
    env.DAILYMOTION_CLIENT_SECRET = "test-client-secret";
  }
  env.FAKE_UPLOAD_LOG = join(dir, "calls.jsonl");
  const stdout = execFileSync(process.execPath, [
    MIRROR,
    "--episode", dir,
    "--platforms", "dailymotion",
    "--max", "1",
    "--uploader", FAKE,
    "--queue", join(dir, "queue.json"),
    "--ledger", join(dir, "ledger.json"),
    "--report", join(dir, "report.json"),
    "--log", join(dir, "publish-log.jsonl"),
  ], { encoding: "utf8", env });
  const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
  const calls = existsSync(env.FAKE_UPLOAD_LOG)
    ? readFileSync(env.FAKE_UPLOAD_LOG, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
  const ledger = JSON.parse(readFileSync(join(dir, "ledger.json"), "utf8"));
  const log = existsSync(join(dir, "publish-log.jsonl"))
    ? readFileSync(join(dir, "publish-log.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
  return { stdout, report, calls, ledger, log };
}

test("a secret in the environment turns the platform on and the file leaves disk", () => {
  const { dir, sha256 } = episode();
  const run1 = run(dir);
  assert.equal(run1.report.uploads, 1);
  assert.equal(run1.report.report[0].ok, true);
  assert.equal(run1.calls.length, 1, "the uploader must be called once");
  assert.equal(run1.calls[0].platform, "dailymotion");
  assert.equal(run1.calls[0].sha256, sha256, "the uploader must get the bytes from disk");
  assert.equal(run1.calls[0].title, GOOD.title);
  assert.equal(run1.ledger.records.length, 1);
  assert.equal(run1.ledger.records[0].sha256, sha256);
  assert.equal(run1.ledger.records[0].query, "Octopus");
});

test("the receipt is printed and stored with all six facts", () => {
  const { dir, sha256 } = episode();
  const run1 = run(dir);
  for (const line of ["query: Octopus", "demand: TRENDING_NOW", `sha256: ${sha256}`, "duration: 24.5 s", "uploads in last 24h: 0"]) {
    assert.ok(run1.stdout.includes(line), `stdout must show "${line}"`);
  }
  assert.equal(run1.log.length, 1);
  const record = run1.log[0];
  assert.equal(record.query, "Octopus");
  assert.equal(record.evidence, GOOD.evidence);
  assert.equal(record.duration, 24.5);
  assert.equal(record.sha256, sha256);
  assert.equal(record.uploads24h, 0);
  assert.equal(record.ok, true);
  assert.equal(record.url, "https://example.com/fake/dailymotion/1");
});

test("the same hash is never sent twice", () => {
  const { dir } = episode();
  run(dir);
  rmSync(join(dir, "calls.jsonl"), { force: true });
  const run2 = run(dir);
  assert.equal(run2.report.uploads, 0);
  assert.equal(run2.report.report[0].skipped, "ALREADY_PUBLISHED");
  assert.equal(run2.calls.length, 0, "the uploader must not be called again");
});

test("no credential means no call and the exact names are named", () => {
  const { dir } = episode();
  const run1 = run(dir, { credential: false });
  assert.equal(run1.report.uploads, 0);
  assert.equal(run1.report.report[0].skipped, "NO_CREDENTIAL");
  assert.deepEqual(run1.report.report[0].missing, ["DAILYMOTION_CLIENT_ID", "DAILYMOTION_CLIENT_SECRET"]);
  assert.equal(run1.calls.length, 0);
});

test("a row with no demand evidence is refused before the uploader", () => {
  const { dir } = episode({ evidence: "" });
  const run1 = run(dir);
  assert.equal(run1.report.uploads, 0);
  assert.equal(run1.report.report[0].skipped, "RECEIPT_INCOMPLETE");
  assert.ok(run1.report.report[0].missing.includes("evidence"));
  assert.equal(run1.calls.length, 0);
  assert.equal(run1.log[0].refused, "RECEIPT_INCOMPLETE");
});

test("a row with no duration is refused before the uploader", () => {
  const { dir } = episode({ duration: 0 });
  const run1 = run(dir);
  assert.equal(run1.report.uploads, 0);
  assert.equal(run1.report.report[0].skipped, "RECEIPT_INCOMPLETE");
  assert.ok(run1.report.report[0].missing.includes("duration"));
  assert.equal(run1.calls.length, 0);
});

test("a riddle title is refused and a query-led title passes", () => {
  assert.match(titleProblem("Waterfall: what the record shows", "Waterfall"), /RIDDLE/);
  assert.match(titleProblem("What the record shows: waterfall", "Waterfall"), /LEAD_WITH_QUERY/);
  assert.match(titleProblem("Waterfall: a look", "Waterfall"), /HOOK_MISSING/);
  assert.equal(titleProblem("Waterfall: 5 facts in 30 seconds", "Waterfall"), null);

  const { dir } = episode({ title: "Octopus: what the record shows" });
  const run1 = run(dir);
  assert.equal(run1.report.uploads, 0);
  assert.equal(run1.report.report[0].skipped, "TITLE_WEAK");
  assert.equal(run1.calls.length, 0);
});

test("the daily cap counts uploads in the last 24 hours", () => {
  const { dir } = episode();
  const now = new Date().toISOString();
  const rows = Array.from({ length: 12 }, (_, i) => ({
    sha256: String(i).padStart(64, "a"), platform: "dailymotion", ok: true, at: now, url: `https://example.com/${i}`,
  }));
  writeFileSync(join(dir, "ledger.json"), JSON.stringify({ records: rows }, null, 2));
  const run1 = run(dir);
  assert.equal(run1.report.uploads, 0);
  assert.equal(run1.report.report[0].skipped, "DAY_CAP");
  assert.equal(run1.report.report[0].published, 12);
  assert.equal(run1.calls.length, 0);
});
