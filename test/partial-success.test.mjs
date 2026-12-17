/**
 * Partial success rules: one failed platform row does not fail a run after
 * real uploads succeeded, as long as every row that went out was verified.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { broadcastExitCode } from "../loop/broadcast.mjs";
import { publishWindowExitCode } from "../loop/auto-policy.mjs";

const OK = { platform: "youtube", kind: "short", ok: true, id: "abc", url: "https://www.youtube.com/watch?v=abc", readBack: true };
const FAILED = { platform: "odysee", kind: "short", ok: false, reason: "CLAIM_IDENTITY_MISSING", detail: "no claim id", uploaded: false, nextAction: "retry on the next run" };
const UNVERIFIED = { platform: "odysee", kind: "short", ok: false, reason: "READBACK_FAILED", detail: "id returned, page missing", uploaded: true, uploadedId: "claim-x" };

test("broadcast exits 0 on a partial success and keeps a real failure when nothing went out", () => {
  assert.equal(broadcastExitCode([OK, FAILED]), 0, "one verified upload plus one failed row is a partial success");
  assert.equal(broadcastExitCode([FAILED]), 1, "a run with no verified row is a failure");
  assert.equal(broadcastExitCode([OK, UNVERIFIED]), 1, "an upload id without a passing read-back is never a pass");
  assert.equal(broadcastExitCode([{ platform: "youtube", kind: "short", ok: false, skipped: "PLATFORM_LIMIT" }]), 0, "a platform limit is a wait, not a failure");
  assert.equal(broadcastExitCode([{ platform: "youtube", kind: "short", ok: true, skipped: "ALREADY_PUBLISHED", id: "abc", url: "https://x" }]), 0);
  assert.equal(broadcastExitCode([OK, FAILED], { dryRun: true }), 0);
  assert.equal(broadcastExitCode([]), 2);
});

test("publish-window exits 0 on a partial success across platforms and fails on an unverified upload", () => {
  assert.equal(publishWindowExitCode({ rows: [OK, FAILED], childExit: 1 }), 0, "a failed platform sub-run does not fail the verified uploads");
  assert.equal(publishWindowExitCode({ rows: [FAILED], childExit: 1 }), 1, "no verified row at all stays a failure");
  assert.equal(publishWindowExitCode({ rows: [OK, UNVERIFIED], childExit: 1 }), 1, "an upload whose read-back failed stays a failure");
  assert.equal(publishWindowExitCode({ rows: [OK], childExit: 0, missingReport: true }), 2, "a missing broadcast report is unresolved");
  assert.equal(publishWindowExitCode({ rows: [{ platform: "odysee", kind: "short", ok: false, reason: "WINDOW_UPLOAD_UNRESOLVED" }], childExit: 0 }), 1);
  assert.equal(publishWindowExitCode({ rows: [OK, { platform: "dailymotion", kind: "short", ok: false, skipped: "PLATFORM_LIMIT" }], childExit: 0 }), 0);
});
