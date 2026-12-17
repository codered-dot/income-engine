/**
 * Durable upload queue: states, platform wake-up times, duplicate safety and
 * the YouTube custom-thumbnail retry verified by videos.list read-back.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  DAY_MS,
  HANDED_OFF_TO_HUMAN_QUEUE,
  HUMAN_PUBLISH_QUEUE_FILE,
  UPLOAD_QUEUE_FILE,
  applyPlatformLimit,
  readHumanPublishQueue,
  claimQueueItem,
  emptyQueue,
  ensureEpisodeQueue,
  failQueueItem,
  finishQueueItem,
  nextLoopRunUtc,
  planDailymotionOrder,
  planQueue,
  processDueThumbnails,
  queueHasActionableVideoWork,
  queueKey,
  readUploadQueue,
  syncQueueFromLedger,
  syncQueueWithLimits,
  writeUploadQueue,
} from "../loop/upload-queue.mjs";
import { appendCreatedRecord } from "../loop/ledger-guard.mjs";
import { berlinTime } from "../loop/auto-policy.mjs";
import { youtubeUploadLimit } from "../loop/broadcast.mjs";
import { ORDER } from "../loop/browser/index.mjs";

const HASH_SHORT = "a".repeat(64);
const HASH_LONG = "b".repeat(64);
const VALORANT = "clip-2026-12-15-valorant";
const GTA = "clip-2026-12-15-grand-theft-auto-v";
const NOW = Date.parse("2026-12-15T18:02:43.000Z");
const NEXT_RUN = "2026-12-15T18:15:00.000Z";

function tempRoot() {
  return mkdtempSync(join(tmpdir(), "upload-queue-"));
}

function seedQueue(root, episode = VALORANT) {
  const queue = emptyQueue();
  ensureEpisodeQueue(queue, {
    episode,
    platforms: ORDER,
    videos: [
      { kind: "short", sha256: HASH_SHORT },
      { kind: "long", sha256: HASH_LONG },
    ],
    thumbnails: true,
  });
  return queue;
}

test("queue creates one record per episode, platform and kind, plus YouTube thumbnails", () => {
  const queue = seedQueue(tempRoot());
  const items = Object.values(queue.items);
  assert.equal(items.length, 12, "5 platforms x 2 kinds + 2 YouTube thumbnail records");
  for (const platform of ORDER) {
    for (const kind of ["short", "long"]) {
      const item = queue.items[queueKey(VALORANT, platform, kind)];
      assert.ok(item, `${platform} ${kind}`);
      assert.equal(item.state, "pending");
      assert.equal(item.attempts, 0);
      assert.equal(item.earliestAllowedUtc, null);
    }
  }
  for (const kind of ["short", "long"]) {
    const thumb = queue.items[queueKey(VALORANT, "youtube", kind, "thumbnail")];
    assert.ok(thumb);
    assert.equal(thumb.scope, "thumbnail");
    assert.equal(thumb.waitingForVideo, true);
  }

  // YouTube daily cap withholds all YouTube video records; other platforms stay pending.
  applyPlatformLimit(queue, {
    platform: "youtube",
    code: "YOUTUBE_DAILY_UPLOAD_LIMIT",
    nextAllowedUtc: "2026-12-16T03:53:57.923Z",
    detail: "daily upload limit",
    scope: "video",
  });
  for (const kind of ["short", "long"]) {
    const yt = queue.items[queueKey(VALORANT, "youtube", kind)];
    assert.equal(yt.state, "withheld");
    assert.equal(yt.reason, "YOUTUBE_DAILY_UPLOAD_LIMIT");
    assert.equal(yt.earliestAllowedUtc, "2026-12-16T03:53:57.923Z");
    assert.match(yt.earliestAllowedBerlin, /^2026-12-16 04:53:57 CET$/);
    const rumble = queue.items[queueKey(VALORANT, "rumble", kind)];
    assert.equal(rumble.state, "pending");
  }

  // Thumbnail 403 withholds only thumbnail records.
  applyPlatformLimit(queue, {
    platform: "youtube",
    code: "YOUTUBE_THUMBNAIL_403",
    nextAllowedUtc: "2026-12-16T00:42:00.000Z",
    scope: "thumbnail",
  });
  assert.equal(queue.items[queueKey(VALORANT, "youtube", "short", "thumbnail")].state, "withheld");
  assert.equal(queue.items[queueKey(VALORANT, "youtube", "short", "thumbnail")].reason, "YOUTUBE_THUMBNAIL_403");
  assert.equal(queue.items[queueKey(VALORANT, "youtube", "short")].reason, "YOUTUBE_DAILY_UPLOAD_LIMIT");
});

test("next allowed time comes from the platform response or the actual last upload, not a fixed midnight guess", () => {
  const err = new Error("YOUTUBE_INIT_403: uploadLimitExceeded");
  err.body = JSON.stringify({ error: { code: 403, message: "The user has exceeded the number of videos they may upload.", errors: [{ reason: "uploadLimitExceeded" }] } });
  err.youtubeError = JSON.parse(err.body);
  err.apiReason = "uploadLimitExceeded";
  const atA = Date.parse("2026-12-15T03:53:57.923Z");
  const atB = Date.parse("2026-12-15T11:17:04.000Z");
  const limitA = youtubeUploadLimit(err, atA);
  const limitB = youtubeUploadLimit(err, atB);
  assert.equal(limitA.nextAllowedUtc, "2026-12-16T03:53:57.923Z");
  assert.equal(limitB.nextAllowedUtc, "2026-12-16T11:17:04.000Z");
  assert.notEqual(limitA.nextAllowedUtc, limitB.nextAllowedUtc);

  const queue = seedQueue(tempRoot());
  syncQueueWithLimits(queue, {
    now: NOW,
    ytLimit: { ...limitB, nextAllowedBerlin: berlinTime(limitB.nextAllowedUtc) },
    ledger: { records: [] },
  });
  assert.equal(queue.items[queueKey(VALORANT, "youtube", "short")].earliestAllowedUtc, "2026-12-16T11:17:04.000Z");

  // Dailymotion: 24 h from the last real upload timestamp, not a UTC midnight.
  const lastAt = "2026-12-15T20:15:07.000Z";
  const ledger = {
    records: [{
      platform: "dailymotion", kind: "short", sha256: HASH_SHORT, id: "dm-1",
      url: "https://www.dailymotion.com/video/dm-1", at: lastAt, ok: true, readBack: true,
    }],
  };
  const dmQueue = seedQueue(tempRoot());
  syncQueueWithLimits(dmQueue, { now: NOW, ytLimit: null, thumbLimit: null, ledger });
  assert.equal(dmQueue.items[queueKey(VALORANT, "dailymotion", "short")].state, "uploaded", "the ledger row wins over the queue");
  const dmLong = dmQueue.items[queueKey(VALORANT, "dailymotion", "long")];
  assert.equal(dmLong.state, "withheld");
  assert.equal(dmLong.reason, "DAILYMOTION_DAILY_UPLOAD_LIMIT");
  // NOW is before the last upload time in this fixture, so the window is still closed.
  assert.equal(dmLong.earliestAllowedUtc, "2026-12-16T20:15:07.000Z");
  const openQueue = seedQueue(tempRoot());
  syncQueueWithLimits(openQueue, {
    now: Date.parse("2026-12-16T20:15:07.000Z"),
    ytLimit: null,
    thumbLimit: null,
    ledger,
  });
  assert.equal(openQueue.items[queueKey(VALORANT, "dailymotion", "short")].state, "uploaded");
  assert.equal(openQueue.items[queueKey(VALORANT, "dailymotion", "long")].state, "pending");
});

test("duplicate safety: two overlapping claims cannot both win, and the ledger blocks a second upload", async () => {
  const root = tempRoot();
  const queue = seedQueue(root);
  await writeUploadQueue(root, queue);
  const key = queueKey(VALORANT, "rumble", "short");

  const [first, second] = await Promise.all([
    claimQueueItem(root, key, { now: NOW, claimId: "run-a" }),
    claimQueueItem(root, key, { now: NOW, claimId: "run-b" }),
  ]);
  const winners = [first, second].filter((res) => res.ok);
  const losers = [first, second].filter((res) => !res.ok);
  assert.equal(winners.length, 1, "exactly one overlapping run may claim the item");
  assert.equal(losers.length, 1);
  assert.equal(losers[0].reason, "IN_FLIGHT");
  const claimed = await readUploadQueue(root);
  assert.equal(claimed.items[key].state, "uploading");
  assert.equal(claimed.items[key].attempts, 1);

  // Upload succeeds and the hash ledger records it.
  const ledger = { records: [] };
  await finishQueueItem(root, key, {
    now: NOW + 1000, id: "v1", url: "https://rumble.com/v1.html",
    uploadedAt: new Date(NOW + 1000).toISOString(), readBack: true, verified: true,
  });
  appendCreatedRecord(ledger, {
    platform: "rumble", kind: "short", sha256: HASH_SHORT, item: `${VALORANT}-short`,
    id: "v1", url: "https://rumble.com/v1.html", at: new Date(NOW + 1000).toISOString(),
    ok: true, dryRun: false, readBack: true,
  });
  const after = await claimQueueItem(root, key, { now: NOW + 2000, claimId: "run-c" });
  assert.equal(after.ok, false);
  assert.equal(after.reason, "ALREADY_UPLOADED");
  assert.equal(ledger.records.filter((row) => row.platform === "rumble" && row.sha256 === HASH_SHORT).length, 1);

  // A ledger row always wins over a stale pending queue record.
  const root2 = tempRoot();
  const pending = seedQueue(root2);
  await writeUploadQueue(root2, pending);
  syncQueueFromLedger(pending, ledger);
  assert.equal(pending.items[key].state, "uploaded");
  await writeUploadQueue(root2, pending);
  const blocked = await claimQueueItem(root2, key, { now: NOW + 3000, claimId: "run-d" });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "ALREADY_UPLOADED");
});

test("a withheld item stays put until its wake-up time, then the next claim releases it", async () => {
  const root = tempRoot();
  const queue = seedQueue(root);
  const key = queueKey(VALORANT, "youtube", "short");
  queue.items[key].state = "withheld";
  queue.items[key].reason = "YOUTUBE_DAILY_UPLOAD_LIMIT";
  queue.items[key].earliestAllowedUtc = "2026-12-16T03:53:57.923Z";
  await writeUploadQueue(root, queue);

  const early = await claimQueueItem(root, key, { now: Date.parse("2026-12-16T03:53:57.922Z") });
  assert.equal(early.ok, false);
  assert.equal(early.reason, "WITHHELD");
  const due = await claimQueueItem(root, key, { now: Date.parse("2026-12-16T03:53:57.923Z") });
  assert.equal(due.ok, true);
  assert.equal(due.item.state, "uploading");
});

test("two failed attempts cap a queue item and mark it for a person", async () => {
  const root = tempRoot();
  const queue = seedQueue(root);
  const key = queueKey(VALORANT, "odysee", "long");
  await writeUploadQueue(root, queue);
  const one = await claimQueueItem(root, key, { now: NOW, claimId: "c1" });
  assert.equal(one.ok, true);
  await failQueueItem(root, key, { now: NOW + 1000, reason: "ODYSEE_FAILED", detail: "first" });
  let saved = await readUploadQueue(root);
  assert.equal(saved.items[key].state, "pending");
  assert.equal(saved.items[key].attempts, 1);
  const two = await claimQueueItem(root, key, { now: NOW + 2000, claimId: "c2" });
  assert.equal(two.ok, true);
  await failQueueItem(root, key, { now: NOW + 3000, reason: "ODYSEE_FAILED", detail: "second" });
  saved = await readUploadQueue(root);
  assert.equal(saved.items[key].state, "withheld");
  assert.equal(saved.items[key].reason, "RETRY_CAP");
  assert.equal(saved.items[key].needsHuman, true);
  assert.equal(saved.items[key].attempts, 2);
  const third = await claimQueueItem(root, key, { now: NOW + 4000, claimId: "c3" });
  assert.equal(third.ok, false);
  assert.equal(third.reason, "NEEDS_HUMAN");
});

test("YouTube thumbnail retry is due after the 403 window, sets through the API, and verifies by read-back", async () => {
  const root = tempRoot();
  const dir = join(root, "stream/episodes", VALORANT, "thumbs");
  mkdirSync(dir, { recursive: true });
  const thumbFile = join(dir, "youtube-short.jpg");
  writeFileSync(thumbFile, "fake-jpeg-bytes");
  const queue = seedQueue(root);
  const videoKey = queueKey(VALORANT, "youtube", "short");
  const thumbKey = queueKey(VALORANT, "youtube", "short", "thumbnail");
  queue.items[videoKey] = {
    ...queue.items[videoKey],
    state: "uploaded",
    id: "yt-video-1",
    url: "https://www.youtube.com/watch?v=yt-video-1",
    uploadedAt: "2026-12-15T18:23:30.000Z",
    readBack: true,
    verified: true,
  };
  queue.items[thumbKey] = {
    ...queue.items[thumbKey],
    state: "withheld",
    reason: "YOUTUBE_THUMBNAIL_403",
    earliestAllowedUtc: "2026-12-16T00:42:00.000Z",
    earliestAllowedBerlin: berlinTime("2026-12-16T00:42:00.000Z"),
    videoId: "yt-video-1",
    url: "https://www.youtube.com/watch?v=yt-video-1",
    thumbPath: "thumbs/youtube-short.jpg",
    waitingForVideo: false,
  };
  await writeUploadQueue(root, queue);

  let calls = 0;
  const mockSet = async ({ id, thumbPath }) => {
    calls += 1;
    assert.equal(id, "yt-video-1");
    assert.match(thumbPath, /thumbs[\\/]youtube-short\.jpg$/);
    return { state: "set", verified: true, readBack: true, bytes: 15, detail: "thumbnails.set ok; videos.list read-back ok" };
  };

  const early = await processDueThumbnails({ root, now: Date.parse("2026-12-16T00:41:59.999Z"), setThumbnail: mockSet });
  assert.equal(early.rows.length, 0);
  assert.equal(calls, 0, "no API call before the 403 window opens");

  const due = await processDueThumbnails({ root, now: Date.parse("2026-12-16T00:42:00.000Z"), setThumbnail: mockSet });
  assert.equal(calls, 1, "the queue releases the thumbnail exactly at the wake-up time");
  assert.equal(due.rows.length, 1);
  assert.equal(due.rows[0].ok, true);
  assert.equal(due.rows[0].verified, true);
  assert.equal(due.rows[0].id, "yt-video-1");
  const after = await readUploadQueue(root);
  assert.equal(after.items[thumbKey].state, "uploaded");
  assert.equal(after.items[thumbKey].verified, true);
  assert.equal(after.items[thumbKey].readBack, true);
  assert.equal(after.items[thumbKey].url, "https://www.youtube.com/watch?v=yt-video-1");
  assert.equal(after.items[videoKey].state, "uploaded", "the video record is unchanged");
});

test("a second 403 from the thumbnail retry waits 24 more hours and then retries", async () => {
  const root = tempRoot();
  const dir = join(root, "stream/episodes", VALORANT, "thumbs");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "youtube-long.jpg"), "fake-jpeg-bytes");
  const queue = seedQueue(root);
  const videoKey = queueKey(VALORANT, "youtube", "long");
  const thumbKey = queueKey(VALORANT, "youtube", "long", "thumbnail");
  queue.items[videoKey] = {
    ...queue.items[videoKey],
    state: "uploaded", id: "yt-video-2", url: "https://www.youtube.com/watch?v=yt-video-2",
    uploadedAt: "2026-12-15T18:23:30.000Z", readBack: true, verified: true,
  };
  queue.items[thumbKey] = {
    ...queue.items[thumbKey],
    state: "pending", videoId: "yt-video-2", url: "https://www.youtube.com/watch?v=yt-video-2",
    thumbPath: "thumbs/youtube-long.jpg", waitingForVideo: false,
  };
  await writeUploadQueue(root, queue);

  const start = Date.parse("2026-12-16T00:42:00.000Z");
  let calls = 0;
  let refuse = true;
  const mockSet = async () => {
    calls += 1;
    if (refuse) return { state: "refused", status: 403, detail: "The authenticated user doesn't have permissions to upload and set custom video thumbnails." };
    return { state: "set", verified: true, readBack: true, bytes: 15, detail: "verified" };
  };
  const first = await processDueThumbnails({ root, now: start, setThumbnail: mockSet });
  assert.equal(calls, 1);
  assert.equal(first.rows[0].ok, false);
  assert.equal(first.rows[0].skipped, "PLATFORM_LIMIT");
  assert.equal(first.rows[0].reason, "YOUTUBE_THUMBNAIL_403");
  const afterFirst = await readUploadQueue(root);
  assert.equal(afterFirst.items[thumbKey].state, "withheld");
  assert.equal(afterFirst.items[thumbKey].earliestAllowedUtc, "2026-12-17T00:42:00.000Z");

  const early = await processDueThumbnails({ root, now: start + 23 * 60 * 60 * 1000, setThumbnail: mockSet });
  assert.equal(calls, 1);
  assert.equal(early.rows.length, 0);
  refuse = false;
  const second = await processDueThumbnails({ root, now: start + DAY_MS, setThumbnail: mockSet });
  assert.equal(calls, 2);
  assert.equal(second.rows[0].ok, true);
  const afterSecond = await readUploadQueue(root);
  assert.equal(afterSecond.items[thumbKey].state, "uploaded");
  assert.equal(afterSecond.items[thumbKey].verified, true);
});

test("setThumbnailAndVerify reads the video back from the YouTube API before verifying", async () => {
  const root = tempRoot();
  const file = join(root, "thumb.jpg");
  writeFileSync(file, "fake-jpeg-bytes");
  const saved = { ...process.env };
  const oldFetch = globalThis.fetch;
  process.env.YOUTUBE_CLIENT_ID = "id";
  process.env.YOUTUBE_CLIENT_SECRET = "secret";
  process.env.YOUTUBE_REFRESH_TOKEN = "refresh";
  const calls = [];
  let videoTitle = "VALORANT clips";
  let includeItem = true;
  globalThis.fetch = async (url, options = {}) => {
    const textUrl = String(url);
    calls.push({ url: textUrl, method: options.method || "GET" });
    if (textUrl.includes("oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "tok" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (textUrl.includes("thumbnails/set")) {
      return new Response("", { status: 200 });
    }
    if (textUrl.includes("youtube/v3/videos")) {
      const item = includeItem ? {
        id: "yt-video-9",
        snippet: { title: videoTitle, thumbnails: { high: { url: "https://i.ytimg.com/vi/yt-video-9/hqdefault.jpg" } } },
        status: { privacyStatus: "public" },
      } : null;
      return new Response(JSON.stringify({ items: item ? [item] : [] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected fetch ${textUrl}`);
  };
  try {
    const { setThumbnailAndVerify } = await import("../loop/browser/youtube.mjs");
    const ok = await setThumbnailAndVerify({ id: "yt-video-9", thumbPath: file, title: videoTitle, skipProcessingWait: true });
    assert.equal(ok.state, "set");
    assert.equal(ok.verified, true);
    assert.equal(ok.readBack, true);
    assert.equal(ok.video.id, "yt-video-9");
    assert.equal(ok.video.title, videoTitle);
    assert.ok(calls.some((call) => call.url.includes("thumbnails/set")));
    assert.ok(calls.some((call) => call.url.includes("youtube/v3/videos")));

    includeItem = false;
    const missing = await setThumbnailAndVerify({ id: "yt-video-9", thumbPath: file, title: videoTitle, skipProcessingWait: true });
    assert.equal(missing.verified, false);
    assert.equal(missing.readBack, false);
  } finally {
    globalThis.fetch = oldFetch;
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
});

test("queue plan for both waiting episodes uses the live limits and shows exact fire times", () => {
  const queue = emptyQueue();
  for (const episode of [VALORANT, GTA]) {
    ensureEpisodeQueue(queue, { episode, platforms: ORDER, videos: [], thumbnails: true });
  }
  const ytLimit = {
    code: "YOUTUBE_DAILY_UPLOAD_LIMIT",
    nextAllowedUtc: "2026-12-16T03:53:57.923Z",
    nextAllowedBerlin: "2026-12-16 04:53:57 CET",
  };
  const thumbLimit = {
    code: "YOUTUBE_THUMBNAIL_403",
    nextAllowedUtc: "2026-12-16T00:42:00.000Z",
    nextAllowedBerlin: "2026-12-16 01:42:00 CET",
  };
  syncQueueWithLimits(queue, { now: NOW, ytLimit, thumbLimit, ledger: { records: [] } });
  planDailymotionOrder(queue, [VALORANT, GTA]);
  const rows = planQueue(queue, {
    now: NOW,
    runAt: NEXT_RUN,
    episodes: [VALORANT, GTA],
    episodeOrder: [VALORANT, GTA],
  });
  const row = (episode, platform, kind, scope = "video") => rows.find((item) => (
    item.episode === episode && item.platform === platform && item.kind === kind && item.scope === scope
  ));

  for (const episode of [VALORANT, GTA]) {
    for (const kind of ["short", "long"]) {
      const yt = row(episode, "youtube", kind);
      assert.equal(yt.state, "withheld");
      assert.equal(yt.reason, "YOUTUBE_DAILY_UPLOAD_LIMIT");
      assert.equal(yt.action, "wait");
      assert.equal(yt.earliestAllowedUtc, "2026-12-16T03:53:57.923Z");
      assert.equal(yt.fireAtUtc, "2026-12-16T04:00:00.000Z");
      assert.match(yt.fireAtBerlin, /^2026-12-16 05:00:00 CET$/);

      const thumb = row(episode, "youtube", kind, "thumbnail");
      assert.equal(thumb.state, "withheld");
      assert.equal(thumb.reason, "YOUTUBE_THUMBNAIL_403");
      assert.equal(thumb.earliestAllowedUtc, "2026-12-16T00:42:00.000Z");
      assert.equal(thumb.action, "wait_video");
      assert.equal(thumb.fireAtUtc, "2026-12-16T04:00:00.000Z", "thumbnail cannot fire before its video uploads");

      for (const platform of ["rumble", "tiktok", "odysee"]) {
        const item = row(episode, platform, kind);
        assert.equal(item.state, "pending");
        assert.equal(item.action, "due");
        assert.equal(item.fireAtUtc, NEXT_RUN);
      }
    }
  }

  const dmFirst = row(VALORANT, "dailymotion", "short");
  assert.equal(dmFirst.state, "pending");
  assert.equal(dmFirst.action, "due");
  assert.equal(dmFirst.fireAtUtc, NEXT_RUN);
  const dmSecond = row(VALORANT, "dailymotion", "long");
  assert.equal(dmSecond.state, "withheld");
  assert.equal(dmSecond.reason, "DAILYMOTION_ONE_FILE_PER_DAY");
  assert.equal(dmSecond.projected, true);
  assert.equal(dmSecond.fireAtUtc, "2026-12-16T18:30:00.000Z", "24 h after the first upload, on the next loop run");
  for (const item of [row(GTA, "dailymotion", "short"), row(GTA, "dailymotion", "long")]) {
    assert.equal(item.state, "withheld");
    assert.equal(item.reason, "DAILYMOTION_ONE_FILE_PER_DAY");
    assert.equal(item.projected, true);
    assert.ok(Date.parse(item.fireAtUtc) > Date.parse(dmSecond.fireAtUtc));
  }

  // A dry-run for one episode must not rewire the other episode's chain.
  const before = JSON.stringify(queue.items[queueKey(GTA, "dailymotion", "short")]);
  planDailymotionOrder(queue, [VALORANT]);
  assert.equal(JSON.stringify(queue.items[queueKey(GTA, "dailymotion", "short")]), before);
});

test("the next loop run follows cron minutes 0, 15, 30 and 45 every hour UTC", () => {
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-15T18:02:43.000Z")), "2026-12-15T18:15:00.000Z");
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-15T18:11:00.000Z")), "2026-12-15T18:15:00.000Z");
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-16T00:42:00.000Z")), "2026-12-16T00:45:00.000Z");
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-16T00:56:00.000Z")), "2026-12-16T01:00:00.000Z");
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-16T03:53:57.923Z")), "2026-12-16T04:00:00.000Z");
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-17T04:20:30.000Z")), "2026-12-17T04:30:00.000Z");
});

test("queueHasActionableVideoWork is false while every item is future-withheld or done", () => {
  const queue = seedQueue(tempRoot());
  applyPlatformLimit(queue, {
    platform: "youtube",
    code: "YOUTUBE_DAILY_UPLOAD_LIMIT",
    nextAllowedUtc: "2026-12-16T03:53:57.923Z",
    scope: "video",
  });
  for (const platform of ["rumble", "tiktok", "odysee", "dailymotion"]) {
    for (const kind of ["short", "long"]) {
      const item = queue.items[queueKey(VALORANT, platform, kind)];
      item.state = "uploaded";
    }
  }
  assert.equal(queueHasActionableVideoWork(queue, VALORANT, { now: NOW }), false);
  assert.equal(queueHasActionableVideoWork(queue, VALORANT, { now: Date.parse("2026-12-16T03:53:57.923Z") }), true);
  const root = tempRoot();
  assert.equal(existsSync(join(root, UPLOAD_QUEUE_FILE)), false);
});

test("S7: persistent bot guard / Cloudflare / CAPTCHA on Rumble or Odysee hands off to os/state/human-publish-queue.json", async () => {
  const root = tempRoot();
  const queue = seedQueue(root);
  const key = queueKey(VALORANT, "odysee", "long");
  const item = queue.items[key];
  item.metadata = {
    title: "ROB RUN Long Meta Breakdown",
    description: "CC BY-SA 4.0 attribution list",
    tags: ["gaming", "gameplay", "rob-run", "fps", "clutch"],
    hashtags: [],
    attribution_text: "Created with CC BY-SA 4.0 clips",
  };
  item.thumbPath = "stream/episodes/valorant/thumbs/odysee-long.jpg";
  item.thumbnailDownloadUrl = "https://github.com/codered-dot/income-engine/releases/download/ep-1/odysee-long.jpg";
  item.filePath = "stream/episodes/valorant/odysee-long.mp4";
  item.videoDownloadUrl = "https://github.com/codered-dot/income-engine/releases/download/ep-1/odysee-long.mp4";
  await writeUploadQueue(root, queue);
  const claim = await claimQueueItem(root, key, { now: NOW, claimId: "human-c1" });
  assert.equal(claim.ok, true);
  const handed = await failQueueItem(root, key, {
    now: NOW + 1000,
    reason: "ODYSEE_UPLOAD_BLOCKED",
    detail: "Cloudflare challenge forced a human click",
    humanQueue: {
      postWindowUtc: "14:00-20:00",
      bundleAssets: {
        release_tag: "ep-1",
        thumbnail_sha256: "c".repeat(64),
      },
      copyPasteMetadata: {
        category: "Gaming",
        licensing: "",
        claim_slug: "rob-run-long-meta-breakdown",
        attribution_text: "Created with CC BY-SA 4.0 clips from creators",
      },
    },
  });
  assert.equal(handed.state, HANDED_OFF_TO_HUMAN_QUEUE);
  assert.equal(handed.reason, "cloudflare_challenge");
  assert.equal(handed.needsHuman, true);
  assert.equal(handed.nextAction.includes("https://odysee.com/$/upload"), true);
  const saved = await readUploadQueue(root);
  assert.equal(saved.items[key].state, HANDED_OFF_TO_HUMAN_QUEUE);
  const human = await readHumanPublishQueue(root);
  assert.equal(human.length, 1);
  const rec = human[0];
  assert.equal(rec.schema_version, "2026.12.1");
  assert.match(rec.queue_id, /^hpq_[0-9]{8}_[a-z0-9_-]+$/);
  assert.equal(rec.episode_id, VALORANT);
  assert.equal(rec.platform, "odysee");
  assert.equal(rec.format, "long");
  assert.equal(rec.fallback_mode, "ODYSEE_STAGED_HUMAN_UPLOAD");
  assert.equal(rec.trigger_reason, "cloudflare_challenge");
  assert.equal(rec.status, "PENDING_HUMAN");
  assert.equal(rec.one_tap_upload_url, "https://odysee.com/$/upload");
  assert.equal(rec.bundle_assets.video_sha256, HASH_LONG);
  assert.equal(rec.bundle_assets.thumbnail_sha256, "c".repeat(64));
  assert.equal(rec.copy_paste_metadata.claim_slug, "rob-run-long-meta-breakdown");
  assert.equal(rec.copy_paste_metadata.category, "Gaming");
  assert.equal(rec.human_completion_receipt, null);
  assert.ok(Date.parse(rec.expires_at_utc) > Date.parse(rec.created_at_utc));
  // The automated worker cannot claim or retry a handed-off item.
  const again = await claimQueueItem(root, key, { now: NOW + 5000, claimId: "human-c2" });
  assert.equal(again.ok, false);
  assert.equal(again.reason, HANDED_OFF_TO_HUMAN_QUEUE);
  const plan = planQueue(saved, { now: NOW + 6000, episodes: [VALORANT] });
  const row = plan.find((r) => r.key === key);
  assert.ok(row, "plan includes the handed-off row");
  assert.equal(row.action, "handed_off_to_human");
  assert.equal(existsSync(join(root, HUMAN_PUBLISH_QUEUE_FILE)), true);
  // Rumble bot guard 403 maps to the Rumble Studio drop bundle.
  const rQueue = seedQueue(root);
  const rKey = queueKey(VALORANT, "rumble", "short");
  await writeUploadQueue(root, rQueue);
  await claimQueueItem(root, rKey, { now: NOW + 7000, claimId: "rumble-c1" });
  const rHanded = await failQueueItem(root, rKey, { now: NOW + 8000, reason: "RUMBLE_403", detail: "Cloudflare bot guard 403", humanQueue: { bundleAssets: { video_sha256: HASH_SHORT, thumbnail_sha256: "d".repeat(64) } } });
  assert.equal(rHanded.state, HANDED_OFF_TO_HUMAN_QUEUE);
  const all = await readHumanPublishQueue(root);
  const rumbleRec = all.find((r) => r.platform === "rumble");
  assert.ok(rumbleRec);
  assert.equal(rumbleRec.fallback_mode, "RUMBLE_STUDIO_DROP_BUNDLE");
  assert.equal(rumbleRec.one_tap_upload_url, "https://rumble.com/upload.php");
  assert.equal(rumbleRec.copy_paste_metadata.licensing, "non_exclusive");
});
