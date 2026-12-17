/**
 * Durable per-window publish record: a mid-window failure leaves which
 * platform went out, which did not, and why; the next pass never duplicates.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  WINDOW_RECORD_FILE,
  WINDOW_UPLOAD_UNRESOLVED,
  applyBroadcastRowsToWindow,
  ensureWindowRecord,
  finalizeWindowRecord,
  guardWindowRow,
  readWindowRecord,
  setWindowRow,
  summarizeWindow,
  withholdOtherEpisodesForWindow,
} from "../loop/window-record.mjs";
import {
  emptyQueue,
  ensureEpisodeQueue,
  queueKey,
} from "../loop/upload-queue.mjs";
import { ORDER } from "../loop/browser/index.mjs";

const ARK = "clip-2026-12-16-ark-survival-ascended";
const GTA = "clip-2026-12-16-grand-theft-auto-v";
const HASH = (letter) => letter.repeat(64);
const NOW = Date.parse("2026-12-17T04:41:00.000Z");
const NEXT = "2026-12-18T04:41:00.000Z";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "window-record-"));
  const queue = emptyQueue();
  for (const episode of [ARK, GTA]) {
    ensureEpisodeQueue(queue, {
      episode,
      platforms: ORDER,
      videos: [
        { kind: "short", sha256: HASH(episode === ARK ? "a" : "c") },
        { kind: "long", sha256: HASH(episode === ARK ? "b" : "d") },
      ],
      thumbnails: true,
    });
  }
  return { root, queue };
}

test("a crash after one platform leaves a clear record and the next pass refuses a duplicate", () => {
  const { root, queue } = fixture();
  const started = ensureWindowRecord({
    root, episode: ARK, startedAt: new Date(NOW).toISOString(), nextAllowedUtc: NEXT,
    queue, platforms: ORDER, videos: [{ kind: "short" }, { kind: "long" }], now: NOW,
  });
  assert.equal(existsSync(join(root, WINDOW_RECORD_FILE)), true);
  assert.equal(Object.keys(started.window.rows).length, 10, "5 platforms x 2 kinds");

  // Upload starts, then the process dies before the read-back: the record says uploading.
  setWindowRow({
    root, episode: ARK, platform: "youtube", kind: "short", state: "uploading",
    detail: "upload attempt started", sha256: HASH("a"), claimId: "claim-1", now: NOW,
  });
  let record = readWindowRecord(root);
  const unresolved = guardWindowRow(record, ARK, "youtube", "short");
  assert.equal(unresolved.blocked, true);
  assert.equal(unresolved.kind, "UNRESOLVED");
  assert.equal(unresolved.reason, WINDOW_UPLOAD_UNRESOLVED);
  assert.match(unresolved.detail, /never confirmed/);

  // A confirmed upload is never overwritten by a later attempt.
  setWindowRow({
    root, episode: ARK, platform: "youtube", kind: "short", state: "uploaded",
    id: "yt-1", url: "https://www.youtube.com/watch?v=yt-1", now: NOW + 1000,
  });
  setWindowRow({
    root, episode: ARK, platform: "youtube", kind: "short", state: "uploading", now: NOW + 2000,
  });
  record = readWindowRecord(root);
  assert.equal(record.windows[ARK].rows["youtube|short"].state, "uploaded");
  const already = guardWindowRow(record, ARK, "youtube", "short");
  assert.equal(already.blocked, true);
  assert.equal(already.kind, "ALREADY_PUBLISHED");
  assert.match(already.detail, /no second upload/);

  // One platform fails, the rest never ran: finalize records not_attempted.
  setWindowRow({
    root, episode: ARK, platform: "rumble", kind: "long", state: "failed",
    reason: "RUMBLE_FAILED", detail: "upload form rejected the file", now: NOW + 3000,
  });
  const win = finalizeWindowRecord({ root, episode: ARK, now: NOW + 4000 });
  assert.equal(win.status, "partial");
  assert.equal(win.summary.counts.wentOut, 1);
  assert.equal(win.summary.counts.unresolved, 0);
  assert.equal(win.summary.wentOut[0].id, "yt-1");
  assert.ok(win.summary.didNotGoOut.some((row) => row.platform === "rumble" && row.kind === "long" && row.reason === "RUMBLE_FAILED"));
  assert.ok(win.summary.didNotGoOut.some((row) => row.state === "not_attempted"));
  assert.equal(win.rows["odysee|short"].state, "not_attempted");

  // Resuming the same window keeps the uploaded row and the failure reason.
  const resumed = ensureWindowRecord({
    root, episode: ARK, startedAt: new Date(NOW).toISOString(), nextAllowedUtc: NEXT,
    queue, platforms: ORDER, videos: [{ kind: "short" }, { kind: "long" }], now: NOW + 5000,
  });
  assert.equal(resumed.window.rows["youtube|short"].state, "uploaded");
  assert.equal(resumed.window.rows["rumble|long"].reason, "RUMBLE_FAILED");
});

test("broadcast rows fold into the record without overwriting a confirmed upload", () => {
  const { root, queue } = fixture();
  ensureWindowRecord({
    root, episode: ARK, startedAt: new Date(NOW).toISOString(), nextAllowedUtc: NEXT,
    queue, platforms: ORDER, videos: [{ kind: "short" }, { kind: "long" }], now: NOW,
  });
  applyBroadcastRowsToWindow({
    root, episode: ARK, now: NOW + 1000,
    rows: [
      { platform: "youtube", kind: "short", ok: true, id: "yt-1", url: "https://www.youtube.com/watch?v=yt-1", detail: "read-back passed" },
      { platform: "youtube", kind: "long", ok: false, skipped: "PLATFORM_LIMIT", reason: "YOUTUBE_DAILY_UPLOAD_LIMIT", detail: "daily cap", platformLimit: { nextAllowedUtc: "2026-12-18T03:00:00.000Z" } },
      { platform: "rumble", kind: "short", ok: false, reason: "RUMBLE_FAILED", detail: "form error" },
      { platform: "tiktok", kind: "short", ok: false, skipped: "PLATFORM_LIMIT", reason: "QUEUE_UPLOADING", detail: "another run holds the claim" },
    ],
  });
  let win = readWindowRecord(root).windows[ARK];
  assert.equal(win.rows["youtube|short"].state, "uploaded");
  assert.equal(win.rows["youtube|long"].state, "withheld");
  assert.equal(win.rows["youtube|long"].reason, "YOUTUBE_DAILY_UPLOAD_LIMIT");
  assert.equal(win.rows["youtube|long"].nextAllowedUtc, "2026-12-18T03:00:00.000Z");
  assert.equal(win.rows["rumble|short"].state, "failed");
  assert.equal(win.rows["rumble|short"].reason, "RUMBLE_FAILED");
  assert.equal(win.rows["tiktok|short"].state, "uploading");

  // A later failed row for the same platform/kind cannot erase the upload.
  applyBroadcastRowsToWindow({
    root, episode: ARK, now: NOW + 2000,
    rows: [{ platform: "youtube", kind: "short", ok: false, reason: "RUN_FAILED", detail: "late error" }],
  });
  win = readWindowRecord(root).windows[ARK];
  assert.equal(win.rows["youtube|short"].state, "uploaded");
  assert.equal(win.rows["youtube|short"].id, "yt-1");
});

test("a pre-publish failure moves uploading to failed and can retry; a read-back failure stays unresolved", () => {
  const { root, queue } = fixture();
  ensureWindowRecord({
    root, episode: ARK, startedAt: new Date(NOW).toISOString(), nextAllowedUtc: NEXT,
    queue, platforms: ORDER, videos: [{ kind: "short" }, { kind: "long" }], now: NOW,
  });
  setWindowRow({ root, episode: ARK, platform: "odysee", kind: "short", state: "uploading", now: NOW });
  applyBroadcastRowsToWindow({
    root, episode: ARK, now: NOW + 1000,
    rows: [{ platform: "odysee", kind: "short", ok: false, reason: "CLAIM_IDENTITY_MISSING", detail: "no claim id came back", nextAction: "retry on the next run" }],
  });
  let win = readWindowRecord(root).windows[ARK];
  assert.equal(win.rows["odysee|short"].state, "failed");
  assert.equal(win.rows["odysee|short"].reason, "CLAIM_IDENTITY_MISSING");
  assert.equal(guardWindowRow(readWindowRecord(root), ARK, "odysee", "short").blocked, false, "a retryable failure is not stuck as uploading");

  setWindowRow({ root, episode: ARK, platform: "odysee", kind: "long", state: "uploading", now: NOW + 2000 });
  applyBroadcastRowsToWindow({
    root, episode: ARK, now: NOW + 3000,
    rows: [{ platform: "odysee", kind: "long", ok: false, uploaded: true, uploadedId: "claim-x", reason: "READBACK_FAILED", detail: "public page did not show it" }],
  });
  win = readWindowRecord(root).windows[ARK];
  assert.equal(win.rows["odysee|long"].state, "uploading");
  assert.equal(win.rows["odysee|long"].reason, WINDOW_UPLOAD_UNRESOLVED);
  const guarded = guardWindowRow(readWindowRecord(root), ARK, "odysee", "long");
  assert.equal(guarded.blocked, true);
  assert.equal(guarded.reason, WINDOW_UPLOAD_UNRESOLVED);
});

test("opening one episode window holds the other episode's rows and leaves Dailymotion paused rows untouched", () => {
  const { queue } = fixture();
  for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
    for (const kind of ["short", "long"]) {
      const item = queue.items[queueKey(GTA, platform, kind)];
      item.state = "withheld";
      item.reason = "EPISODE_WINDOW";
      item.earliestAllowedUtc = "2026-12-17T04:20:20.541Z";
    }
  }
  queue.items[queueKey(GTA, "dailymotion", "short")].state = "withheld";
  queue.items[queueKey(GTA, "dailymotion", "short")].reason = "DAILYMOTION_PAUSED";
  queue.items[queueKey(GTA, "dailymotion", "long")].state = "withheld";
  queue.items[queueKey(GTA, "dailymotion", "long")].reason = "DAILYMOTION_APPEAL_PAUSED";
  const legacyKey = "clip-2026-12-15-old|youtube|short";
  queue.items[legacyKey] = { episode: "clip-2026-12-15-old", platform: "youtube", kind: "short", scope: "video", state: "pending" };
  const changed = withholdOtherEpisodesForWindow(queue, { owner: ARK, nextAllowedUtc: NEXT, now: NOW });
  assert.ok(changed.length > 0);
  for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
    for (const kind of ["short", "long"]) {
      const item = queue.items[queueKey(GTA, platform, kind)];
      assert.equal(item.state, "withheld");
      assert.equal(item.reason, "EPISODE_WINDOW");
      assert.equal(item.earliestAllowedUtc, NEXT);
    }
  }
  assert.equal(queue.items[queueKey(GTA, "dailymotion", "short")].reason, "DAILYMOTION_PAUSED");
  assert.equal(queue.items[queueKey(GTA, "dailymotion", "long")].reason, "DAILYMOTION_APPEAL_PAUSED");
  assert.equal(queue.items[legacyKey].state, "pending", "legacy pending rows are not turned into scheduled windows");
  for (const platform of ORDER) {
    for (const kind of ["short", "long"]) {
      assert.equal(queue.items[queueKey(ARK, platform, kind)].state, "pending", "owner rows are not held");
    }
  }
});

test("a window with every upload out and only Dailymotion paused is complete", () => {
  const rows = {};
  for (const platform of ORDER) {
    for (const kind of ["short", "long"]) {
      rows[`${platform}|${kind}`] = platform === "dailymotion"
        ? { platform, kind, state: "withheld", reason: "DAILYMOTION_PAUSED" }
        : { platform, kind, state: "uploaded", id: `${platform}-${kind}`, url: `https://example.com/${platform}/${kind}` };
    }
  }
  const summary = summarizeWindow({ status: "in_progress", rows });
  assert.equal(summary.status, "complete");
  assert.equal(summary.counts.wentOut, 8);
  assert.equal(summary.counts.unresolved, 0);
});
