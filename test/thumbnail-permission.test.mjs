/**
 * Custom-thumbnail permission handling.
 *
 * A provider permission error (403 insufficient scope on YouTube, or the same
 * class of permanent permission error on another provider) is a typed
 * unavailable state with its required scope. It is never retried in a loop and
 * never marked verified. The video upload stays successful and the run exits
 * green. Transient errors (5xx, 408, 429, timeouts, network faults) still fail
 * the run.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  THUMBNAIL_FAILED,
  THUMBNAIL_PERMISSION_DENIED,
  THUMBNAIL_TRANSIENT_ERROR,
  THUMBNAIL_UNAVAILABLE,
  YOUTUBE_READ_SCOPE,
  YOUTUBE_UPLOAD_SCOPE,
  classifyThumbnailFailure,
  classifyThumbnailOutcome,
  isThumbnailUnavailable,
  summarizeThumbnails,
  thumbnailStepExitCode,
} from "../loop/thumbnail-errors.mjs";
import {
  emptyQueue,
  ensureEpisodeQueue,
  processDueThumbnails,
  queueKey,
  readUploadQueue,
  writeUploadQueue,
} from "../loop/upload-queue.mjs";
import { broadcastExitCode, thumbnailOutcomeRow } from "../loop/broadcast.mjs";
import { publishWindowExitCode, updateRetryState } from "../loop/auto-policy.mjs";
import { ORDER } from "../loop/browser/index.mjs";

const EPISODE = "clip-2026-12-17-pubg-battlegrounds";
const HASH = "c".repeat(64);
const NOW = Date.parse("2026-12-17T13:15:00.000Z");
const SCOPE_403 = JSON.stringify({
  error: {
    code: 403,
    message: "Request had insufficient authentication scopes.",
    errors: [{ message: "Insufficient Permission", domain: "global", reason: "insufficientPermissions" }],
    status: "PERMISSION_DENIED",
  },
});

function tempRoot() {
  return mkdtempSync(join(tmpdir(), "thumbnail-permission-"));
}

function seedUploadedThumb(root, { platform = "youtube", kind = "short" } = {}) {
  const dir = join(root, "stream/episodes", EPISODE, "thumbs");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${platform}-${kind}.jpg`), "fake-jpeg-bytes");
  const queue = emptyQueue();
  ensureEpisodeQueue(queue, { episode: EPISODE, platforms: ORDER, videos: [{ kind, sha256: HASH }], thumbnails: true });
  const videoKey = queueKey(EPISODE, platform, kind);
  const thumbKey = queueKey(EPISODE, platform, kind, "thumbnail");
  queue.items[videoKey] = {
    ...queue.items[videoKey],
    state: "uploaded",
    id: "yt-video-pubg",
    url: "https://www.youtube.com/watch?v=yt-video-pubg",
    uploadedAt: "2026-12-17T13:10:05.000Z",
    readBack: true,
    verified: true,
  };
  queue.items[thumbKey] = {
    ...queue.items[thumbKey],
    state: "pending",
    videoId: "yt-video-pubg",
    url: "https://www.youtube.com/watch?v=yt-video-pubg",
    thumbPath: `thumbs/${platform}-${kind}.jpg`,
    waitingForVideo: false,
    attempts: 0,
  };
  return { queue, videoKey, thumbKey };
}

test("classifier: YouTube 403 insufficient scope is a permission error with the required scope", () => {
  const readBack = classifyThumbnailFailure(
    { status: 403, body: SCOPE_403, detail: SCOPE_403 },
    { platform: "youtube", failedCall: "videos.list" },
  );
  assert.equal(readBack.kind, "permission");
  assert.equal(readBack.code, THUMBNAIL_PERMISSION_DENIED);
  assert.equal(readBack.requiredScope, YOUTUBE_READ_SCOPE);
  assert.equal(readBack.retryable, false);

  const setCall = classifyThumbnailFailure(
    { status: 403, body: SCOPE_403 },
    { platform: "youtube", failedCall: "thumbnails.set" },
  );
  assert.equal(setCall.kind, "permission");
  assert.equal(setCall.requiredScope, YOUTUBE_UPLOAD_SCOPE);

  const outcome = classifyThumbnailOutcome({
    state: "set",
    bytes: 15,
    verified: false,
    readBack: false,
    readBackStatus: 403,
    detail: SCOPE_403,
    failedCall: "videos.list",
  });
  assert.equal(outcome.kind, "permission");
  assert.equal(outcome.requiredScope, YOUTUBE_READ_SCOPE);
  assert.equal(outcome.failedCall, "videos.list");
});

test("classifier: another provider's permanent 403/401 permission error has the same class", () => {
  const forbidden = classifyThumbnailFailure(
    { status: 403, body: JSON.stringify({ error: "forbidden", message: "Access denied for this account" }) },
    { platform: "rumble", failedCall: "thumbnail" },
  );
  assert.equal(forbidden.kind, "permission");
  assert.equal(forbidden.requiredScope, null, "no YouTube scope is invented for another provider");

  const unauthorized = classifyThumbnailFailure({ status: 401, message: "Unauthorized" }, { platform: "odysee" });
  assert.equal(unauthorized.kind, "permission");
  assert.equal(unauthorized.retryable, false);
});

test("classifier: YouTube channel-verification 403 stays the existing known-limit path", () => {
  const limit = classifyThumbnailFailure(
    { state: "refused", status: 403, detail: "The authenticated user doesn't have permissions to upload and set custom video thumbnails." },
    { platform: "youtube", failedCall: "thumbnails.set" },
  );
  assert.equal(limit.kind, "known_limit");
  assert.equal(limit.code, "YOUTUBE_THUMBNAIL_403");
  assert.notEqual(limit.code, THUMBNAIL_PERMISSION_DENIED);
});

test("classifier: transient 5xx, timeouts, 408, 429 and network faults are transient, not permission", () => {
  for (const input of [
    { status: 500, detail: "Internal Server Error" },
    { status: 503, detail: "Service unavailable" },
    { status: 408, detail: "Request timeout" },
    { status: 429, detail: "Too many requests" },
  ]) {
    const cls = classifyThumbnailFailure(input, { platform: "youtube", failedCall: "thumbnails.set" });
    assert.equal(cls.kind, "transient", JSON.stringify(input));
    assert.equal(cls.code, THUMBNAIL_TRANSIENT_ERROR);
  }
  for (const err of [new Error("fetch failed"), Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" })]) {
    const cls = classifyThumbnailFailure(err, { platform: "youtube", failedCall: "videos.list" });
    assert.equal(cls.kind, "transient", err.message);
    assert.equal(cls.retryable, true);
  }
});

test("classifier: a quota 403 is not a permanent permission error", () => {
  const quota = classifyThumbnailFailure(
    {
      status: 403,
      body: JSON.stringify({
        error: {
          code: 403,
          message: "The request cannot be completed because you have exceeded your quota.",
          errors: [{ reason: "quotaExceeded" }],
        },
      }),
    },
    { platform: "youtube", failedCall: "videos.list" },
  );
  assert.equal(quota.kind, "other");
  assert.equal(quota.code, THUMBNAIL_FAILED);
  assert.equal(quota.retryable, false);
});

test("processDueThumbnails: a 403 insufficient-scope read-back becomes typed unavailable and is not retried", async () => {
  const root = tempRoot();
  const { queue, thumbKey, videoKey } = seedUploadedThumb(root);
  await writeUploadQueue(root, queue);

  let calls = 0;
  const mockSet = async () => {
    calls += 1;
    return {
      state: "set",
      bytes: 15,
      verified: false,
      readBack: false,
      readBackStatus: 403,
      detail: SCOPE_403,
      failedCall: "videos.list",
    };
  };

  const first = await processDueThumbnails({ root, now: NOW, setThumbnail: mockSet });
  assert.equal(calls, 1, "one thumbnail call, no loop");
  assert.equal(first.rows.length, 1);
  const row = first.rows[0];
  assert.equal(row.ok, false);
  assert.equal(row.skipped, THUMBNAIL_UNAVAILABLE);
  assert.equal(row.unavailable, true);
  assert.equal(row.errorClass, "permission");
  assert.equal(row.fatal, false);
  assert.equal(row.reason, THUMBNAIL_PERMISSION_DENIED);
  assert.equal(row.requiredScope, YOUTUBE_READ_SCOPE);
  assert.equal(row.failedCall, "videos.list");
  assert.equal(thumbnailStepExitCode(first.rows), 0, "a permission skip does not fail the run");

  const after = await readUploadQueue(root);
  const saved = after.items[thumbKey];
  assert.equal(saved.state, "withheld");
  assert.equal(saved.reason, THUMBNAIL_PERMISSION_DENIED);
  assert.equal(saved.unavailable, true);
  assert.equal(saved.requiredScope, YOUTUBE_READ_SCOPE);
  assert.equal(saved.failedCall, "videos.list");
  assert.equal(saved.providerStatus, 403);
  assert.equal(saved.needsHuman, false, "no human retry cap is needed");
  assert.notEqual(saved.verified, true, "the thumbnail is never marked verified");
  assert.notEqual(saved.readBack, true);
  assert.equal(saved.earliestAllowedUtc ?? null, null, "no wake time means no retry loop");
  assert.equal(after.items[videoKey].state, "uploaded", "the video stays successful");
  assert.equal(after.items[videoKey].verified, true);
  assert.equal(isThumbnailUnavailable(saved), true);

  const later = await processDueThumbnails({ root, now: NOW + 24 * 60 * 60 * 1000, setThumbnail: mockSet });
  assert.equal(calls, 1, "an unavailable thumbnail is not retried on a later run");
  assert.equal(later.rows.length, 0);

  const summary = summarizeThumbnails({ retryRows: first.rows });
  assert.equal(summary.total, 1);
  assert.equal(summary.verified, 0);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.failed, 0);
  assert.equal(summary.skippedReasons[THUMBNAIL_PERMISSION_DENIED], 1);
  assert.deepEqual(summary.requiredScopes, [YOUTUBE_READ_SCOPE]);
});

test("processDueThumbnails: a transient 503 still fails the run and stays retryable", async () => {
  const root = tempRoot();
  const { queue, thumbKey } = seedUploadedThumb(root, { kind: "long" });
  await writeUploadQueue(root, queue);

  const mockSet = async () => ({ state: "error", status: 503, detail: "Service unavailable", failedCall: "thumbnails.set" });
  const run = await processDueThumbnails({ root, now: NOW, setThumbnail: mockSet });
  assert.equal(run.rows.length, 1);
  assert.equal(run.rows[0].fatal, true);
  assert.equal(run.rows[0].errorClass, "transient");
  assert.equal(run.rows[0].reason, THUMBNAIL_TRANSIENT_ERROR);
  assert.equal(run.rows[0].ok, false);
  assert.equal(thumbnailStepExitCode(run.rows), 1, "a transient thumbnail error is fatal");

  const after = await readUploadQueue(root);
  assert.equal(after.items[thumbKey].state, "pending");
  assert.notEqual(after.items[thumbKey].unavailable, true);
  assert.notEqual(after.items[thumbKey].verified, true);
  assert.equal(after.items[thumbKey].earliestAllowedUtc ?? null, null);

  const summary = summarizeThumbnails({ retryRows: run.rows });
  assert.equal(summary.skipped, 0);
  assert.equal(summary.failed, 1);
  assert.equal(summary.failedReasons[THUMBNAIL_TRANSIENT_ERROR], 1);
});

test("processDueThumbnails: a thrown timeout fails the run as transient", async () => {
  const root = tempRoot();
  const { queue } = seedUploadedThumb(root, { kind: "short" });
  await writeUploadQueue(root, queue);

  const run = await processDueThumbnails({
    root,
    now: NOW,
    setThumbnail: async () => { throw new Error("request timed out"); },
  });
  assert.equal(run.rows.length, 1);
  assert.equal(run.rows[0].fatal, true);
  assert.equal(run.rows[0].errorClass, "transient");
  assert.equal(run.rows[0].reason, THUMBNAIL_TRANSIENT_ERROR);
  assert.equal(thumbnailStepExitCode(run.rows), 1);
});

test("processDueThumbnails: a quota 403 is not a permission skip and stays fatal", async () => {
  const root = tempRoot();
  const { queue } = seedUploadedThumb(root, { kind: "long" });
  await writeUploadQueue(root, queue);

  const run = await processDueThumbnails({
    root,
    now: NOW,
    setThumbnail: async () => ({
      state: "refused",
      status: 403,
      detail: JSON.stringify({ error: { code: 403, message: "The request cannot be completed because you have exceeded your quota.", errors: [{ reason: "quotaExceeded" }] } }),
    }),
  });
  assert.equal(run.rows.length, 1);
  assert.equal(run.rows[0].fatal, true);
  assert.equal(run.rows[0].errorClass, "other");
  assert.equal(run.rows[0].reason, THUMBNAIL_FAILED);
  assert.equal(thumbnailStepExitCode(run.rows), 1);
});

test("setThumbnailAndVerify: videos.list 403 insufficient scope returns permission fields, not verified", async () => {
  const root = tempRoot();
  const file = join(root, "thumb.jpg");
  writeFileSync(file, "fake-jpeg-bytes");
  const saved = { ...process.env };
  const oldFetch = globalThis.fetch;
  process.env.YOUTUBE_CLIENT_ID = "id";
  process.env.YOUTUBE_CLIENT_SECRET = "secret";
  process.env.YOUTUBE_REFRESH_TOKEN = "refresh";
  globalThis.fetch = async (url) => {
    const textUrl = String(url);
    if (textUrl.includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "tok" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (textUrl.includes("thumbnails/set")) return new Response("", { status: 200 });
    if (textUrl.includes("youtube/v3/videos")) {
      return new Response(SCOPE_403, { status: 403, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected fetch ${textUrl}`);
  };
  try {
    const { setThumbnailAndVerify } = await import("../loop/browser/youtube.mjs");
    const out = await setThumbnailAndVerify({ id: "yt-video-pubg", thumbPath: file, title: "PUBG clips", skipProcessingWait: true });
    assert.equal(out.state, "set");
    assert.equal(out.verified, false);
    assert.equal(out.readBack, false);
    assert.equal(out.readBackStatus, 403);
    assert.equal(out.failedCall, "videos.list");
    assert.equal(out.errorClass, "permission");
    assert.equal(out.code, THUMBNAIL_PERMISSION_DENIED);
    assert.equal(out.requiredScope, YOUTUBE_READ_SCOPE);
  } finally {
    globalThis.fetch = oldFetch;
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test("exit codes: a permission-skipped thumbnail row is green, a fatal thumbnail row is red", () => {
  const okVideo = { platform: "youtube", kind: "short", scope: "video", ok: true, url: "https://www.youtube.com/watch?v=x", verified: true };
  const permission = thumbnailOutcomeRow({ kind: "short" }, {
    kind: "permission",
    requiredScope: YOUTUBE_READ_SCOPE,
    failedCall: "videos.list",
    message: "Request had insufficient authentication scopes.",
  });
  assert.equal(permission.scope, "thumbnail");
  assert.equal(permission.ok, false);
  assert.equal(permission.skipped, THUMBNAIL_UNAVAILABLE);
  assert.equal(permission.unavailable, true);
  assert.equal(permission.fatal, false);
  assert.equal(permission.requiredScope, YOUTUBE_READ_SCOPE);

  const transient = thumbnailOutcomeRow({ kind: "long" }, {
    kind: "transient",
    status: 503,
    failedCall: "videos.list",
    message: "Service unavailable",
  });
  assert.equal(transient.ok, false);
  assert.equal(transient.fatal, true);
  assert.equal(transient.reason, THUMBNAIL_TRANSIENT_ERROR);

  const otherProvider = thumbnailOutcomeRow({ kind: "short" }, { kind: "permission", failedCall: "thumbnail", message: "Access denied" });
  assert.equal(otherProvider.skipped, THUMBNAIL_UNAVAILABLE);
  assert.equal(otherProvider.requiredScope, null);
  assert.equal(otherProvider.fatal, false);

  assert.equal(broadcastExitCode([okVideo, permission]), 0, "every video upload succeeded and the thumbnail is a visible skip");
  assert.equal(broadcastExitCode([okVideo, transient]), 1, "a real thumbnail failure fails the run");
  assert.equal(publishWindowExitCode({ rows: [okVideo, permission], childExit: 1 }), 0);
  assert.equal(publishWindowExitCode({ rows: [okVideo, transient], childExit: 0 }), 1);
});

test("summarizeThumbnails reports verified, skipped and failed counts with reasons and scopes", () => {
  const permissionRow = thumbnailOutcomeRow({ kind: "short" }, {
    kind: "permission",
    requiredScope: YOUTUBE_READ_SCOPE,
    failedCall: "videos.list",
    message: "Request had insufficient authentication scopes.",
  });
  const okBroadcastRow = {
    platform: "youtube",
    kind: "long",
    ok: true,
    thumb: { state: "set", verified: true, readBack: true },
  };
  const transientRow = {
    platform: "youtube",
    kind: "short",
    scope: "thumbnail",
    ok: false,
    fatal: true,
    errorClass: "transient",
    reason: THUMBNAIL_TRANSIENT_ERROR,
  };
  const summary = summarizeThumbnails({ retryRows: [permissionRow], broadcastRows: [okBroadcastRow, transientRow] });
  assert.equal(summary.total, 3);
  assert.equal(summary.verified, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.skippedReasons[THUMBNAIL_PERMISSION_DENIED], 1);
  assert.equal(summary.failedReasons[THUMBNAIL_TRANSIENT_ERROR], 1);
  assert.deepEqual(summary.requiredScopes, [YOUTUBE_READ_SCOPE]);
});

test("updateRetryState records an unavailable thumbnail row without adding a failed attempt", () => {
  const report = {
    episode: EPISODE,
    rows: [
      { platform: "youtube", kind: "short", scope: "thumbnail", ok: false, skipped: THUMBNAIL_UNAVAILABLE, reason: THUMBNAIL_PERMISSION_DENIED, requiredScope: YOUTUBE_READ_SCOPE },
    ],
  };
  const state = updateRetryState({ version: 1, rows: {} }, report, NOW);
  const key = `${EPISODE}|youtube|short|thumbnail`;
  const row = state.rows[key];
  assert.equal(row.status, "unavailable");
  assert.equal(row.attempts, 0);
  assert.equal(row.lastReason, THUMBNAIL_PERMISSION_DENIED);
  assert.equal(row.requiredScope, YOUTUBE_READ_SCOPE);
});
