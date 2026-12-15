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
