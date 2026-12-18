import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { runVerifyPipeline } from "../scripts/gates/verify-pipeline.mjs";

test("runVerifyPipeline pre-publish derives the episode id from episodeDir and writes 05-pre-publish-proof.json", async () => {
  const root = mkdtempSync(join(tmpdir(), "ep_prepublish_"));
  const episodeDir = join(root, "ep_test_prepublish");
  await assert.rejects(
    () => runVerifyPipeline({ stage: "pre-publish", episodeDir, dryRun: true }),
    (err) => {
      assert.match(err.message, /ERR_VERIFY_PIPELINE_FAILED_pre-publish/);
      assert.doesNotMatch(err.message, /epId is not defined/);
      return true;
    }
  );
  const proofPath = join(episodeDir, "05-pre-publish-proof.json");
  assert.equal(existsSync(proofPath), true);
  const proof = JSON.parse(readFileSync(proofPath, "utf8"));
  assert.equal(proof.stage, "pre-publish");
  assert.equal(basename(episodeDir), "ep_test_prepublish");
  for (const g of ["G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8", "G9", "G10"]) {
    assert.ok(proof.gates[g], `missing gate ${g}`);
  }
});

import { parseHookSceneCutTimes, parseLoudnessSummary } from "../scripts/gates/verify-pipeline.mjs";

test("parseHookSceneCutTimes reads showinfo pts_time from ffmpeg stderr and counts only cuts inside 3.15s", () => {
  const stderr = [
    "[Parsed_showinfo_1 @ 0x1] n:   0 pts:      0 pts_time:0       duration_time:0.033333",
    "[Parsed_showinfo_1 @ 0x1] n:  30 pts:  30000 pts_time:1.0     duration_time:0.033333",
    "[Parsed_showinfo_1 @ 0x1] n:  60 pts:  60000 pts_time:2.0     duration_time:0.033333",
    "[Parsed_showinfo_1 @ 0x1] n: 120 pts: 120000 pts_time:4.0     duration_time:0.033333",
  ].join("\n");
  const times = parseHookSceneCutTimes(stderr);
  assert.deepEqual(times, [0, 1.0, 2.0]);
});

test("parseLoudnessSummary reads the ebur128 summary from stderr", () => {
  const stderr = [
    "Parsed_ebur128_0 @ 0x1] t: 1.0 TARGET:-14 LUFS M: -20.0 S:-20.0 I: -20.0 LUFS LRA: 0.0 LUFS Peak: -3.0 dBFS",
    "Integrated loudness:",
    "  I:         -14.2 LUFS",
    "  Threshold: -24.2 LUFS",
    "Loudness range:",
    "  LRA:         3.1 LUFS",
    "True peak:",
    "  Peak:       -1.3 dBFS",
  ].join("\n");
  assert.deepEqual(parseLoudnessSummary(stderr), { lufs: -14.2, true_peak_db: -1.3 });
});

test("parseLoudnessSummary fails closed to -99 / 0 when no measurement is present", () => {
  assert.deepEqual(parseLoudnessSummary(""), { lufs: -99, true_peak_db: 0 });
});
