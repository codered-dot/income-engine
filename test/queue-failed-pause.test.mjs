import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  claimQueueItem,
  emptyQueue,
  ensureEpisodeQueue,
  failQueueItem,
  finishQueueItem,
  queueHasActionableVideoWork,
  queueKey,
  readDailymotionPause,
  readUploadQueue,
  syncQueueWithLimits,
  writeUploadQueue,
} from "../loop/upload-queue.mjs";
import { ORDER } from "../loop/browser/index.mjs";

const HASH_SHORT = "a".repeat(64);
const HASH_LONG = "b".repeat(64);
const VALORANT = "clip-2026-12-15-valorant";
const NOW = Date.parse("2026-12-15T18:02:43.000Z");

function tempRoot() {
  return mkdtempSync(join(tmpdir(), "upload-queue-"));
}

function seedQueue() {
  const queue = emptyQueue();
  ensureEpisodeQueue(queue, {
    episode: VALORANT,
    platforms: ORDER,
    videos: [
      { kind: "short", sha256: HASH_SHORT },
      { kind: "long", sha256: HASH_LONG },
    ],
    thumbnails: true,
  });
  return queue;
}

test("NO_VIDEO_ID_AFTER_UPLOAD ends the queue row failed with the page's words and no automatic retry", async () => {
  const root = tempRoot();
  const queue = seedQueue();
  const key = queueKey(VALORANT, "dailymotion", "short");
  queue.items[key].state = "uploading";
  queue.items[key].attempts = 1;
  await writeUploadQueue(root, queue);

  const failed = await failQueueItem(root, key, {
    now: NOW + 5000,
    reason: "NO_VIDEO_ID_AFTER_UPLOAD",
    detail: 'dailymotion: no video id came back; page said "Upload videos Save"',
  });
  assert.equal(failed.state, "failed");
  assert.equal(failed.reason, "NO_VIDEO_ID_AFTER_UPLOAD");
  assert.match(failed.detail, /page said "Upload videos Save"/);
  assert.equal(failed.needsHuman, true);
  assert.equal(failed.earliestAllowedUtc, null);

  const claimed = await claimQueueItem(root, key, { now: NOW + 6000, claimId: "run-after-fail" });
  assert.equal(claimed.ok, false);
  assert.equal(claimed.reason, "FAILED");
  assert.equal(queueHasActionableVideoWork(await readUploadQueue(root), VALORANT, { now: NOW + 6000 }), true, "other platforms still have work");

  const onlyDm = seedQueue();
  for (const item of Object.values(onlyDm.items)) item.state = "uploaded";
  onlyDm.items[key].state = "failed";
  onlyDm.items[key].reason = "NO_VIDEO_ID_AFTER_UPLOAD";
  onlyDm.items[queueKey(VALORANT, "dailymotion", "long")].state = "pending";
  assert.equal(queueHasActionableVideoWork(onlyDm, VALORANT, { now: NOW + 6000 }), true, "the other Dailymotion kind is still pending");
  onlyDm.items[queueKey(VALORANT, "dailymotion", "long")].state = "uploaded";
  assert.equal(queueHasActionableVideoWork(onlyDm, VALORANT, { now: NOW + 6000 }), false);

  for (const reason of ["NOT_A_PUBLIC_LINK", "READBACK_FAILED", "READBACK_MISMATCH", "READBACK_NOT_PUBLIC"]) {
    const r2 = tempRoot();
    const q2 = seedQueue();
    const key2 = queueKey(VALORANT, "dailymotion", "short");
    q2.items[key2].state = "uploading";
    await writeUploadQueue(r2, q2);
    const f2 = await failQueueItem(r2, key2, { now: NOW + 5000, reason, detail: `read-back said ${reason}` });
    assert.equal(f2.state, "failed", reason);
    assert.equal(f2.reason, reason);
  }
});

test("a withheld row moves to uploaded only on a passing read-back", async () => {
  const root = tempRoot();
  const queue = seedQueue();
  const key = queueKey(VALORANT, "dailymotion", "short");
  queue.items[key].state = "withheld";
  queue.items[key].reason = "DAILYMOTION_APPEAL_PAUSED";
  await writeUploadQueue(root, queue);

  await assert.rejects(
    () => finishQueueItem(root, key, { now: NOW + 1000, id: "x8fresh1", url: "https://www.dailymotion.com/video/x8fresh1" }),
    /FINISH_REQUIRES_READBACK/,
  );
  assert.equal((await readUploadQueue(root)).items[key].state, "withheld");

  const finished = await finishQueueItem(root, key, {
    now: NOW + 2000, id: "x8fresh1", url: "https://www.dailymotion.com/video/x8fresh1",
    uploadedAt: new Date(NOW + 2000).toISOString(), readBack: true, verified: true,
  });
  assert.equal(finished.state, "uploaded");
  assert.equal(finished.id, "x8fresh1");
  assert.equal(finished.url, "https://www.dailymotion.com/video/x8fresh1");
  assert.equal(finished.readBack, true);
});

test("the Dailymotion appeal pause keeps every row withheld and the removed file is never re-uploaded", async () => {
  const root = tempRoot();
  const pause = {
    paused: true,
    reason: "DAILYMOTION_APPEAL_PAUSED",
    detail: "Nothing published on Dailymotion today (2026-12-16). Paused until the appeal answer.",
    removed: { key: queueKey(VALORANT, "dailymotion", "short"), episode: VALORANT, platform: "dailymotion", kind: "short", sha256: HASH_SHORT, detail: "removed; never re-upload" },
  };
  mkdirSync(join(root, "loop"), { recursive: true });
  writeFileSync(join(root, "loop/dailymotion-pause.json"), `${JSON.stringify(pause, null, 2)}\n`);
  assert.equal((await readDailymotionPause(root))?.paused, true);
  assert.equal(await readDailymotionPause(tempRoot()), null);

  const queue = seedQueue();
  for (const kind of ["short", "long"]) {
    queue.items[queueKey(VALORANT, "dailymotion", kind)].state = "pending";
    queue.items[queueKey(VALORANT, "dailymotion", kind)].waitingFor = kind === "long" ? queueKey(VALORANT, "dailymotion", "short") : null;
  }
  syncQueueWithLimits(queue, { now: NOW, ledger: { records: [] }, dmPause: pause });
  const removedKey = queueKey(VALORANT, "dailymotion", "short");
  const otherKey = queueKey(VALORANT, "dailymotion", "long");
  assert.equal(queue.items[removedKey].state, "withheld");
  assert.equal(queue.items[removedKey].reason, "DAILYMOTION_REMOVED_NEVER_REUPLOAD");
  assert.equal(queue.items[removedKey].neverReupload, true);
  assert.equal(queue.items[removedKey].needsHuman, true);
  assert.equal(queue.items[otherKey].state, "withheld");
  assert.equal(queue.items[otherKey].reason, "DAILYMOTION_APPEAL_PAUSED");
  assert.equal(queue.items[otherKey].neverReupload, false);

  await writeUploadQueue(root, queue);
  const removedClaim = await claimQueueItem(root, removedKey, { now: NOW, claimId: "removed-claim" });
  assert.equal(removedClaim.ok, false);
  assert.equal(removedClaim.reason, "NEVER_REUPLOAD");
  const otherClaim = await claimQueueItem(root, otherKey, { now: NOW, claimId: "other-claim" });
  assert.equal(otherClaim.ok, false);
  assert.equal(otherClaim.reason, "WITHHELD");

  // Lifting the pause restores the non-removed row; the removed sha never returns.
  syncQueueWithLimits(queue, { now: NOW + 1000, ledger: { records: [] }, dmPause: null });
  assert.equal(queue.items[removedKey].state, "withheld");
  assert.equal(queue.items[removedKey].reason, "DAILYMOTION_REMOVED_NEVER_REUPLOAD");
  assert.equal(queue.items[removedKey].neverReupload, true);
  assert.equal(queue.items[otherKey].state, "pending");
  assert.equal(queue.items[otherKey].reason, null);

  const pausedOnly = seedQueue();
  syncQueueWithLimits(pausedOnly, { now: NOW, ledger: { records: [] }, dmPause: pause });
  assert.equal(queueHasActionableVideoWork(pausedOnly, VALORANT, { now: NOW }), true, "other platforms still run");
  for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
    for (const kind of ["short", "long"]) pausedOnly.items[queueKey(VALORANT, platform, kind)].state = "uploaded";
  }
  assert.equal(queueHasActionableVideoWork(pausedOnly, VALORANT, { now: NOW }), false, "no Dailymotion work while paused");
});
