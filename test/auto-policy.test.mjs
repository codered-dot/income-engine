/**
 * The automatic loop's rules, browser-free.
 *
 * These tests prove the parts that decide what may be uploaded:
 *   - Dailymotion alternates Short and Long, and a waiting file is pending;
 *   - a failed row gets one retry, then the two-run cap stops it;
 *   - a platform limit waits for its own next-allowed time;
 *   - the lock refuses a second run and takes over only a stale lock;
 *   - a known-limit row is not a link and not a red failure.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  MAX_RUN_ATTEMPTS,
  acquireLock,
  chooseDailymotionVideo,
  dailymotionUploadState,
  dueBroadcastFilter,
  episodeHasActionableWork,
  latestReportRows,
  orderPoolsByQueue,
  releaseLock,
  retryDecision,
  retryKey,
  skipListForEpisode,
  updateRetryState,
} from "../loop/auto-policy.mjs";
import { enforceReport } from "../loop/report.mjs";

const HASH_SHORT = "a".repeat(64);
const HASH_LONG = "b".repeat(64);
const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

const videos = [
  { kind: "short", name: "ep-short.mp4", sha256: HASH_SHORT },
  { kind: "long", name: "ep-long.mp4", sha256: HASH_LONG },
];

const ledgerRow = (kind, hash, at) => ({
  platform: "dailymotion",
  kind,
  sha256: hash,
  id: `dm-${kind}`,
  url: `https://www.dailymotion.com/video/dm-${kind}`,
  at,
  ok: true,
  readBack: true,
});

test("Dailymotion: no history takes the Short, then alternates to the Long", () => {
  const empty = chooseDailymotionVideo(videos, { records: [] }, NOW);
  assert.equal(empty.blocked, false);
  assert.equal(empty.chosen.kind, "short");
  assert.equal(empty.preferred, "short");

  const afterShort = chooseDailymotionVideo(
    videos,
    { records: [ledgerRow("short", HASH_SHORT, new Date(NOW - DAY - 1000).toISOString())] },
    NOW,
  );
  assert.equal(afterShort.blocked, false);
  assert.equal(afterShort.chosen.kind, "long");
  assert.equal(afterShort.preferred, "long");
  assert.match(afterShort.reason, /last upload was the short/i);

  const afterLong = chooseDailymotionVideo(
    videos,
    { records: [ledgerRow("long", HASH_LONG, new Date(NOW - DAY - 1000).toISOString())] },
    NOW,
  );
  assert.equal(afterLong.blocked, false);
  assert.equal(afterLong.chosen.kind, "short");
  assert.equal(afterLong.preferred, "short");
});

test("Dailymotion: the 24-hour window blocks both files, and a waiting file is pending", () => {
  const ledger = { records: [ledgerRow("short", HASH_SHORT, new Date(NOW - 60_000).toISOString())] };
  const state = dailymotionUploadState(ledger, NOW);
  assert.equal(state.blocked, true);
  assert.equal(state.last.kind, "short");
  assert.equal(state.nextAllowedUtc, new Date(NOW - 60_000 + DAY).toISOString());

  const choice = chooseDailymotionVideo(videos, ledger, NOW);
  assert.equal(choice.blocked, true);
  assert.equal(choice.chosen, null);
});

test("Dailymotion: a capped Short does not starve the Long", () => {
  const choice = chooseDailymotionVideo([videos[1]], { records: [] }, NOW);
  assert.equal(choice.chosen.kind, "long");
  assert.match(choice.reason, /not eligible/i);
});

test("Dailymotion: a file already in the ledger is never picked again", () => {
  const ledger = {
    records: [
      ledgerRow("short", HASH_SHORT, new Date(NOW - DAY - 1000).toISOString()),
      ledgerRow("long", HASH_LONG, new Date(NOW - 2 * DAY).toISOString()),
    ],
  };
  const choice = chooseDailymotionVideo(videos, ledger, NOW);
  assert.equal(choice.chosen, null);
  assert.match(choice.reason, /already in the ledger/i);
});

test("retry lane: a real readback or an already-published row is done, not retried", () => {
  assert.equal(retryDecision({ row: { platform: "rumble", kind: "long", ok: true, id: "v1", url: "https://rumble.com/v1.html" }, state: {}, now: NOW }).action, "done");
  assert.equal(retryDecision({ row: { platform: "rumble", kind: "long", ok: true, skipped: "ALREADY_PUBLISHED" }, state: {}, now: NOW }).action, "done");
  assert.equal(retryDecision({ row: { platform: "rumble", kind: "long", ok: true, skipped: "DRY_RUN" }, state: {}, now: NOW }).action, "done");
});

test("retry lane: one more run, then the two-run cap", () => {
  const failed = { platform: "rumble", kind: "long", ok: false, reason: "RUMBLE_UPLOAD_FAILED" };
  assert.equal(retryDecision({ row: failed, state: { attempts: 0 }, now: NOW }).action, "retry");
  assert.equal(retryDecision({ row: failed, state: { attempts: 1 }, now: NOW }).action, "retry");
  assert.equal(retryDecision({ row: failed, state: { attempts: MAX_RUN_ATTEMPTS }, now: NOW }).action, "cap");
  assert.equal(retryDecision({ row: { ...failed, skipped: "RETRY_CAP" }, state: {}, now: NOW }).action, "cap");
});

test("retry lane: a platform limit waits for its next-allowed time, then retries", () => {
  const row = {
    platform: "youtube",
    kind: "short",
    ok: false,
    skipped: "PLATFORM_LIMIT",
    reason: "YOUTUBE_DAILY_UPLOAD_LIMIT",
    platformLimit: { nextAllowedUtc: new Date(NOW + 60_000).toISOString() },
  };
  const wait = retryDecision({ row, state: {}, now: NOW });
  assert.equal(wait.action, "wait");
  assert.equal(wait.nextEligibleAt, new Date(NOW + 60_000).toISOString());

  const due = retryDecision({ row, state: {}, now: NOW + 120_000 });
  assert.equal(due.action, "retry");
});

test("retry lane: a pending Dailymotion file waits while the ledger window is closed", () => {
  const ledger = { records: [ledgerRow("short", HASH_SHORT, new Date(NOW - 60_000).toISOString())] };
  const row = {
    platform: "dailymotion",
    kind: "long",
    ok: false,
    skipped: "PLATFORM_LIMIT",
    pending: true,
    reason: "DAILYMOTION_ONE_FILE_PER_DAY",
  };
  const decision = retryDecision({ row, state: {}, now: NOW, ledger });
  assert.equal(decision.action, "wait");
  assert.equal(decision.reason, "DAILYMOTION_DAILY_UPLOAD_LIMIT");
  assert.ok(decision.nextEligibleAt);
});

test("retry state: success clears, failure adds one run, a limit keeps the count", () => {
  const episode = "clip-test";
  const key = retryKey(episode, "rumble", "long");
  const state = { version: 1, rows: { [key]: { attempts: 1, status: "failed" } } };

  const failedReport = {
    episode,
    rows: [{ platform: "rumble", kind: "long", ok: false, reason: "RUMBLE_UPLOAD_FAILED" }],
  };
  const afterFailure = updateRetryState(state, failedReport, NOW);
  assert.equal(afterFailure.rows[key].attempts, 2);
  assert.equal(afterFailure.rows[key].status, "capped");
  assert.equal(skipListForEpisode(afterFailure, episode).includes("rumble:long"), true);

  const successReport = {
    episode,
    rows: [{ platform: "rumble", kind: "long", ok: true, id: "v1", url: "https://rumble.com/v1.html", readBack: true }],
  };
  const afterSuccess = updateRetryState(afterFailure, successReport, NOW);
  assert.equal(afterSuccess.rows[key], undefined);

  const alreadyReport = {
    episode,
    rows: [{ platform: "rumble", kind: "long", ok: true, skipped: "ALREADY_PUBLISHED" }],
  };
  const afterAlready = updateRetryState(state, alreadyReport, NOW);
  assert.equal(afterAlready.rows[key], undefined, "an already-published row clears the old failure");

  const dryReport = { episode, dryRun: true, rows: [{ platform: "rumble", kind: "long", ok: true, skipped: "DRY_RUN" }] };
  const afterDry = updateRetryState(state, dryReport, NOW);
  assert.equal(afterDry.rows[key].attempts, 1, "a dry run does not change the retry count");

  const limitReport = {
    episode,
    rows: [{
      platform: "youtube", kind: "short", ok: false, skipped: "PLATFORM_LIMIT",
      reason: "YOUTUBE_DAILY_UPLOAD_LIMIT",
      platformLimit: { nextAllowedUtc: new Date(NOW + DAY).toISOString() },
    }],
  };
  const afterLimit = updateRetryState({ version: 1, rows: {} }, limitReport, NOW);
  const limitKey = retryKey(episode, "youtube", "short");
  assert.equal(afterLimit.rows[limitKey].attempts, 0);
  assert.equal(afterLimit.rows[limitKey].status, "limited");
  assert.equal(afterLimit.rows[limitKey].nextEligibleAt, new Date(NOW + DAY).toISOString());
});

const ALL_PLATFORMS = ["youtube", "rumble", "dailymotion", "tiktok", "odysee"];
const publishedRow = (platform, kind, hash) => ({
  platform,
  kind,
  sha256: hash,
  ok: true,
  id: `${platform}-${kind}`,
  url: `https://example.com/${platform}/${kind}`,
  readBack: true,
});
const fullLedger = () => ({
  records: ALL_PLATFORMS.flatMap((platform) => [
    publishedRow(platform, "short", HASH_SHORT),
    publishedRow(platform, "long", HASH_LONG),
  ]),
});

test("the render hook takes the first queued subject's pool", () => {
  const pools = [
    { slug: "clip-2026-12-15-dota-2", game: "Dota 2" },
    { slug: "clip-2026-12-15-valorant", game: "VALORANT" },
  ];
  const queue = {
    queue: [
      { position: 1, game: "VALORANT", episode_slug: "clip-2026-12-15-valorant", eligible: true },
      { position: 2, game: "Dota 2", episode_slug: "clip-2026-12-15-dota-2", eligible: true },
    ],
  };
  assert.deepEqual(
    orderPoolsByQueue(pools, queue).map((pool) => pool.slug),
    ["clip-2026-12-15-valorant", "clip-2026-12-15-dota-2"],
  );
});

test("a thumbnail known-limit row has its own scope key and never hides the video row", () => {
  const episode = "clip-test";
  const state = updateRetryState({ version: 1, rows: {} }, {
    episode,
    rows: [
      { platform: "youtube", kind: "short", ok: false, reason: "YOUTUBE_UPLOAD_FAILED" },
      {
        platform: "youtube", kind: "short", scope: "thumbnail", ok: false, skipped: "PLATFORM_LIMIT",
        reason: "YOUTUBE_THUMBNAIL_403", platformLimit: { nextAllowedUtc: new Date(NOW + DAY).toISOString() },
      },
    ],
  }, NOW);
  const videoKey = retryKey(episode, "youtube", "short");
  const thumbKey = retryKey(episode, "youtube", "short", "thumbnail");
  assert.notEqual(videoKey, thumbKey);
  assert.equal(state.rows[videoKey].attempts, 1);
  assert.equal(state.rows[videoKey].status, "failed");
  assert.equal(state.rows[thumbKey].status, "limited");
  assert.equal(state.rows[thumbKey].attempts, 0);
  assert.deepEqual(skipListForEpisode(state, episode), []);
});

test("the newest report row wins, so an old failure cannot retry after a success", () => {
  const reports = [
    { episode: "ep", rows: [{ platform: "rumble", kind: "long", ok: true, id: "v1", url: "https://rumble.com/v1.html" }] },
    { episode: "ep", rows: [{ platform: "rumble", kind: "long", ok: false, reason: "RUMBLE_UPLOAD_FAILED" }] },
  ];
  const latest = latestReportRows(reports);
  assert.equal(latest.get("ep|rumble|long").ok, true);
});

test("actionable work ignores published hashes, future limits and capped rows", () => {
  const videos = [
    { kind: "short", sha256: HASH_SHORT },
    { kind: "long", sha256: HASH_LONG },
  ];
  const ledger = fullLedger();
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger, platforms: ALL_PLATFORMS, now: NOW }), false);

  const missing = { records: ledger.records.filter((row) => !(row.platform === "rumble" && row.kind === "long")) };
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger: missing, platforms: ALL_PLATFORMS, now: NOW }), true);

  const future = new Map([["ep|rumble|long", {
    platform: "rumble", kind: "long", ok: false, skipped: "PLATFORM_LIMIT",
    platformLimit: { nextAllowedUtc: new Date(NOW + DAY).toISOString() },
  }]]);
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger: missing, latestRows: future, platforms: ALL_PLATFORMS, now: NOW }), false);

  const due = new Map([["ep|rumble|long", {
    platform: "rumble", kind: "long", ok: false, skipped: "PLATFORM_LIMIT",
    platformLimit: { nextAllowedUtc: new Date(NOW - 1000).toISOString() },
  }]]);
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger: missing, latestRows: due, platforms: ALL_PLATFORMS, now: NOW }), true);

  const capped = new Map([["ep|rumble|long", {
    platform: "rumble", kind: "long", ok: false, skipped: "RETRY_CAP",
  }]]);
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger: missing, latestRows: capped, platforms: ALL_PLATFORMS, now: NOW }), false);
});

test("a pending Dailymotion file does not hold the queue while its window is closed", () => {
  const videos = [
    { kind: "short", sha256: HASH_SHORT },
    { kind: "long", sha256: HASH_LONG },
  ];
  const ledger = fullLedger();
  const records = ledger.records.filter((row) => !(row.platform === "dailymotion" && row.kind === "long"));
  const latestRows = new Map([["ep|dailymotion|long", {
    platform: "dailymotion", kind: "long", ok: false, skipped: "PLATFORM_LIMIT",
    pending: true, reason: "DAILYMOTION_ONE_FILE_PER_DAY",
  }]]);

  const closed = {
    records: records.map((row) => row.platform === "dailymotion" && row.kind === "short"
      ? { ...row, at: new Date(NOW - 60_000).toISOString() }
      : row),
  };
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger: closed, latestRows, platforms: ALL_PLATFORMS, now: NOW }), false);

  const open = {
    records: records.map((row) => row.platform === "dailymotion" && row.kind === "short"
      ? { ...row, at: new Date(NOW - 2 * DAY).toISOString() }
      : row),
  };
  assert.equal(episodeHasActionableWork({ episode: "ep", videos, ledger: open, latestRows, platforms: ALL_PLATFORMS, now: NOW }), true);
});

test("the due filter skips withheld, uploaded and capped work instead of touching it", () => {
  const episode = "clip-2026-12-15-valorant";
  const item = (platform, kind, extra = {}) => ({ episode, platform, kind, scope: "video", state: "pending", ...extra });
  const queue = {
    items: {
      [`${episode}|youtube|short`]: item("youtube", "short", { state: "withheld", reason: "YOUTUBE_DAILY_UPLOAD_LIMIT", earliestAllowedUtc: new Date(NOW + DAY).toISOString() }),
      [`${episode}|rumble|short`]: item("rumble", "short"),
      [`${episode}|tiktok|short`]: item("tiktok", "short", { state: "uploaded", url: "https://www.tiktok.com/@coderedengine/video/1" }),
      [`${episode}|dailymotion|short`]: item("dailymotion", "short"),
      [`${episode}|dailymotion|long`]: item("dailymotion", "long", { state: "withheld", reason: "DAILYMOTION_ONE_FILE_PER_DAY", waitingFor: `${episode}|dailymotion|short` }),
      [`${episode}|odysee|short`]: item("odysee", "short", { needsHuman: true }),
    },
  };
  const filter = dueBroadcastFilter(queue, episode, { now: NOW });
  assert.equal(filter.hasQueue, true);
  assert.deepEqual(filter.platforms.sort(), ["dailymotion", "rumble"]);
  assert.deepEqual(filter.kinds, ["short"]);
  assert.equal(filter.due.includes(`${episode}|dailymotion|long`), false);

  // Every row is done or waiting: the run skips the publisher completely.
  const idle = { items: { [`${episode}|rumble|short`]: item("rumble", "short", { state: "withheld", reason: "RETRY_CAP", earliestAllowedUtc: new Date(NOW + DAY).toISOString() }) } };
  const none = dueBroadcastFilter(idle, episode, { now: NOW });
  assert.equal(none.hasQueue, true);
  assert.deepEqual(none.due, []);
});

test("the lock refuses a second run and takes over only a stale lock", () => {
  const dir = mkdtempSync(join(tmpdir(), "auto-lock-"));
  const file = join(dir, "auto.lock");

  const first = acquireLock(file, { now: NOW, pid: 111 });
  assert.equal(first.ok, true);
  const second = acquireLock(file, { now: NOW + 1000, pid: 222 });
  assert.equal(second.ok, false);
  assert.equal(second.reason, "LOCKED");
  assert.equal(second.held.pid, 111);

  assert.equal(releaseLock(first), true);
  const third = acquireLock(file, { now: NOW + 2000, pid: 333 });
  assert.equal(third.ok, true);
  releaseLock(third);

  writeFileSync(file, `${JSON.stringify({ pid: 444, at: new Date(NOW - 7 * 60 * 60 * 1000).toISOString() })}\n`);
  const stale = acquireLock(file, { now: NOW, pid: 555 });
  assert.equal(stale.ok, true);
  assert.equal(stale.tookOver, true);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).pid, 555);
  releaseLock(stale);
});

test("a known-limit row is not a link and not a red failure", () => {
  const report = {
    episode: "clip-test",
    rows: [
      {
        platform: "youtube", kind: "short", ok: false, skipped: "PLATFORM_LIMIT",
        reason: "YOUTUBE_DAILY_UPLOAD_LIMIT",
        platformLimit: { nextAllowedUtc: new Date(NOW + DAY).toISOString() },
      },
      {
        platform: "dailymotion", kind: "long", ok: false, skipped: "PLATFORM_LIMIT",
        pending: true, reason: "DAILYMOTION_ONE_FILE_PER_DAY",
      },
      {
        platform: "rumble", kind: "long", ok: false, skipped: "RETRY_CAP",
        reason: "RETRY_CAP", nextAction: "needs a person",
      },
    ],
    links: [],
  };
  enforceReport(report);
  assert.equal(report.rows[0].ok, false);
  assert.equal(report.rows[0].skipped, "PLATFORM_LIMIT");
  assert.equal(report.rows[1].pending, true);
  assert.equal(report.rows[2].skipped, "RETRY_CAP");
  assert.equal(report.links.length, 0);
});
