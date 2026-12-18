import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  EVIDENCE_DIR,
  expectedG3,
  firstFetchWindow,
  g3Decision,
  runScheduledG3,
  verifyCompareFile,
} from "../research/ptp-field/2026-12-17/g3-due.mjs";
import { THRESHOLDS } from "../research/ptp-field/2026-12-17/lib.mjs";

const tempDirs = [];
function makeTempDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "gateb-g3-"));
  tempDirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

function makeFreshWindowDir() {
  const dir = makeTempDir();
  copyFileSync(path.join(EVIDENCE_DIR, "run.json"), path.join(dir, "run.json"));
  return dir;
}

function copyEvidenceForCompare() {
  const dir = makeTempDir();
  for (const name of ["run.json", "compare.mjs", "lib.mjs"]) {
    copyFileSync(path.join(EVIDENCE_DIR, name), path.join(dir, name));
  }
  return dir;
}

function writeRecheckWithChanges(dir, changes) {
  const run = JSON.parse(readFileSync(path.join(dir, "run.json"), "utf8"));
  const clone = structuredClone(run);
  for (let i = 0; i < changes; i += 1) {
    clone.rows[i].state = clone.rows[i].state === "PARTIAL" ? "UNVERIFIED" : "PARTIAL";
    clone.rows[i].reasons = [`synthetic_change_${i}`];
  }
  const file = "recheck-test.json";
  writeFileSync(path.join(dir, file), JSON.stringify(clone, null, 2) + "\n");
  return file;
}

function runCompare(dir, recheckFile, outFile) {
  execFileSync(process.execPath, ["compare.mjs", "run.json", recheckFile, outFile], {
    cwd: dir,
    stdio: "pipe",
  });
  return JSON.parse(readFileSync(path.join(dir, outFile), "utf8"));
}

test("G3 thresholds stay frozen: >=45 PASS, 40-44 MARGINAL, <40 FAIL", () => {
  assert.equal(THRESHOLDS.G3.pass, 45);
  assert.equal(THRESHOLDS.G3.marginal[0], 40);
  assert.equal(THRESHOLDS.G3.marginal[1], 44);
  assert.equal(THRESHOLDS.G3.failBelow, 40);
  for (const [identical, expected] of [
    [50, "PASS"],
    [45, "PASS"],
    [44, "MARGINAL"],
    [40, "MARGINAL"],
    [39, "FAIL"],
    [0, "FAIL"],
  ]) {
    assert.equal(expectedG3(identical), expected);
  }
});

test("date gate: no fetch before 2026-12-18T09:07:16Z; run at or after it", () => {
  const window = firstFetchWindow();
  assert.equal(window.rows, 50);
  assert.equal(window.firstFetchAt, "2026-12-17T09:07:16Z");
  assert.equal(window.lastFetchAt, "2026-12-17T09:08:50Z");
  assert.equal(window.windowOpenAt, "2026-12-18T09:07:16Z");
  assert.equal(window.safeOpenAt, "2026-12-18T09:08:50Z");

  const freshDir = makeFreshWindowDir();
  assert.equal(g3Decision({ now: "2026-12-17T09:07:16Z", dir: freshDir }).action, "before_window");
  assert.equal(g3Decision({ now: "2026-12-18T09:07:15.999Z", dir: freshDir }).action, "before_window");

  const atOpen = g3Decision({ now: "2026-12-18T09:07:16Z", dir: freshDir });
  assert.equal(atOpen.action, "run");
  assert.equal(atOpen.date, "2026-12-18");

  const after = g3Decision({ now: "2026-12-18T11:42:10Z", dir: freshDir });
  assert.equal(after.action, "run");
  assert.equal(after.date, "2026-12-18");

  const nextDay = g3Decision({ now: "2026-12-19T00:00:00Z", dir: freshDir });
  assert.equal(nextDay.action, "run");
  assert.equal(nextDay.date, "2026-12-19");
});

test("runner makes no fetch and writes nothing before the window or in a dry run", async () => {
  let calls = 0;
  const fake = () => {
    calls += 1;
    return 0;
  };
  const lines = [];
  const freshDir = makeFreshWindowDir();
  const before = await runScheduledG3({
    now: "2026-12-18T09:07:15Z",
    dir: freshDir,
    runRecheck: fake,
    log: (line) => lines.push(line),
    env: {},
  });
  assert.equal(before.action, "before_window");
  assert.equal(before.fetched, false);
  assert.equal(before.committed, false);
  assert.equal(calls, 0);
  assert.ok(lines.some((line) => line.includes("no fetch")));

  const dryBefore = await runScheduledG3({
    now: "2026-12-18T09:00:00Z",
    dir: freshDir,
    dryRun: true,
    runRecheck: fake,
    log: () => {},
    env: {},
  });
  assert.equal(dryBefore.fetched, false);
  assert.equal(calls, 0);

  const dryAfter = await runScheduledG3({
    now: "2026-12-18T09:15:00Z",
    dir: freshDir,
    dryRun: true,
    runRecheck: fake,
    log: () => {},
    env: {},
  });
  assert.equal(dryAfter.action, "dry_run");
  assert.equal(dryAfter.date, "2026-12-18");
  assert.equal(dryAfter.fetched, false);
  assert.equal(calls, 0);
});

test("runner waits for the last first-run fetch + 24 h before calling recheck.sh", async () => {
  let calls = 0;
  const res = await runScheduledG3({
    now: "2026-12-18T09:08:00Z",
    dir: makeFreshWindowDir(),
    runRecheck: () => {
      calls += 1;
      return 0;
    },
    log: () => {},
    env: {},
  });
  assert.equal(res.action, "waiting");
  assert.equal(res.fetched, false);
  assert.equal(calls, 0);
});

test("G3 scoring on the existing first-fetch data (no network) applies the frozen grades", () => {
  const dir = copyEvidenceForCompare();
  for (const [changes, identical, expected] of [
    [0, 50, "PASS"],
    [5, 45, "PASS"],
    [6, 44, "MARGINAL"],
    [10, 40, "MARGINAL"],
    [11, 39, "FAIL"],
  ]) {
    const recheckFile = writeRecheckWithChanges(dir, changes);
    const out = runCompare(dir, recheckFile, `compare-changes-${changes}.json`);
    assert.equal(out.total, 50);
    assert.equal(out.identical, identical);
    assert.equal(out.changed, changes);
    assert.equal(out.G3.measured, identical);
    assert.equal(out.G3.outOf, 50);
    assert.equal(out.G3.grade, expected);
    assert.equal(out.G3.grade, expectedG3(identical));
  }
  const same = JSON.parse(readFileSync(path.join(dir, "compare-changes-0.json"), "utf8"));
  assert.equal(same.diffs.length, 0);
  assert.deepEqual(same.recheckRange, same.firstFetchRange);
});

test("after the window the runner writes recheck + compare, verifies G3, and runs once", async () => {
  const dir = copyEvidenceForCompare();
  const fakeRecheck = ({ dir: d, date }) => {
    copyFileSync(path.join(d, "run.json"), path.join(d, `recheck-${date}.json`));
    writeFileSync(path.join(d, `fetch-meta-recheck-${date}.json`), JSON.stringify({ synthetic: true }) + "\n");
    mkdirSync(path.join(d, `raw-html-recheck-${date}`), { recursive: true });
    execFileSync(process.execPath, ["compare.mjs", "run.json", `recheck-${date}.json`, `compare-${date}.json`], {
      cwd: d,
      stdio: "pipe",
    });
    return 0;
  };
  const lines = [];
  const first = await runScheduledG3({
    now: "2026-12-18T09:15:00Z",
    dir,
    env: {},
    runRecheck: fakeRecheck,
    log: (line) => lines.push(line),
  });
  assert.equal(first.action, "ran");
  assert.equal(first.fetched, true);
  assert.equal(first.date, "2026-12-18");
  assert.equal(first.identical, 50);
  assert.equal(first.grade, "PASS");
  assert.equal(first.commit.skipped, true);
  assert.ok(existsSync(path.join(dir, "compare-2026-12-18.json")));
  assert.ok(existsSync(path.join(dir, "recheck-2026-12-18.json")));
  assert.ok(existsSync(path.join(dir, "fetch-meta-recheck-2026-12-18.json")));
  assert.ok(existsSync(path.join(dir, "raw-html-recheck-2026-12-18")));
  assert.equal(verifyCompareFile(dir, "2026-12-18").grade, "PASS");
  assert.ok(lines.some((line) => line.includes("G3 PASS: 50/50 identical")));

  let secondCalls = 0;
  const second = await runScheduledG3({
    now: "2026-12-18T10:15:00Z",
    dir,
    env: {},
    runRecheck: () => {
      secondCalls += 1;
      return 0;
    },
    log: () => {},
  });
  assert.equal(second.action, "done");
  assert.equal(second.decision.done, "compare-2026-12-18.json");
  assert.equal(second.fetched, false);
  assert.equal(secondCalls, 0);
});

test("verifyCompareFile rejects a grade that does not match the frozen thresholds", () => {
  const dir = copyEvidenceForCompare();
  copyFileSync(path.join(dir, "run.json"), path.join(dir, "recheck-2026-12-18.json"));
  writeFileSync(path.join(dir, "fetch-meta-recheck-2026-12-18.json"), "{}\n");
  mkdirSync(path.join(dir, "raw-html-recheck-2026-12-18"));
  execFileSync(process.execPath, ["compare.mjs", "run.json", "recheck-2026-12-18.json", "compare-2026-12-18.json"], {
    cwd: dir,
    stdio: "pipe",
  });
  const bad = JSON.parse(readFileSync(path.join(dir, "compare-2026-12-18.json"), "utf8"));
  bad.G3.grade = "FAIL";
  writeFileSync(path.join(dir, "compare-2026-12-18.json"), JSON.stringify(bad, null, 2) + "\n");
  assert.throws(() => verifyCompareFile(dir, "2026-12-18"), /does not match/);
});
