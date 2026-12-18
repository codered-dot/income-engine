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
