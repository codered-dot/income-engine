/**
 * Per-platform cadence gate (Master order 2026-12-17): four episode slots in a
 * rolling 24 hours on YouTube/Rumble/TikTok/Odysee, one file per 24 hours on
 * Dailymotion. The old one-episode-per-24h global refusal is gone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  CADENCE_LIMIT,
  EPISODE_WINDOW_MS,
  checkEpisodeGate,
  logEpisodeRefusal,
  markEpisodeStart,
  platformBlocker,
  readEpisodeWindow,
  readRefusals,
} from "../loop/episode-window.mjs";
import { platformCapacity } from "../loop/cadence.mjs";

const NOW = Date.parse("2026-12-17T06:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const at = (ms) => new Date(ms).toISOString();
const record = (episode, platform, kind, ms) => ({
  episode, platform, kind, item: `${episode}-${kind}-1`, ok: true, dryRun: false, id: `${platform}-${kind}-${ms}`, url: `https://example.com/${platform}/${kind}/${ms}`, at: at(ms),
});

test("four episodes fit in a rolling 24h on an active platform; the fifth waits for the oldest to leave the window", () => {
  const records = [];
  for (let i = 0; i < 4; i += 1) {
    const t = NOW - (8 - i) * HOUR;
    records.push(record(`clip-ep-${i}`, "youtube", "short", t));
    records.push(record(`clip-ep-${i}`, "youtube", "long", t + 1000));
  }
  const ledger = { records };
  const cap = platformCapacity({ platform: "youtube", ledger, now: NOW });
  assert.equal(cap.allowed, false, "four full episodes fill the 8-video ceiling");
  assert.equal(cap.used, 8);
  assert.equal(cap.cap, 8);
  assert.equal(cap.nextAllowedUtc, at(records[0].at ? Date.parse(records[0].at) + EPISODE_WINDOW_MS : NOW));

  const fifth = checkEpisodeGate({ ledger, episode: "clip-ep-5", platform: "youtube", now: NOW });
  assert.equal(fifth.allowed, false);
  assert.equal(fifth.code, CADENCE_LIMIT);
  assert.equal(fifth.nextAllowedUtc, at(Date.parse(records[0].at) + EPISODE_WINDOW_MS));
  assert.match(fifth.reason, /PLATFORM_DAILY_CADENCE_LIMIT/);

  // After the oldest upload leaves the rolling window, one more episode fits.
  const later = Date.parse(records[0].at) + EPISODE_WINDOW_MS + 1000;
  assert.equal(platformCapacity({ platform: "youtube", ledger, now: later }).allowed, true);
  assert.equal(checkEpisodeGate({ ledger, episode: "clip-ep-5", platform: "youtube", now: later }).allowed, true);
});

test("a different platform keeps its own capacity; Dailymotion keeps one file per 24h", () => {
  const ledger = { records: [record("clip-a", "dailymotion", "long", NOW - HOUR)] };
  const dm = checkEpisodeGate({ ledger, episode: "clip-b", platform: "dailymotion", now: NOW });
  assert.equal(dm.allowed, false);
  assert.equal(dm.code, CADENCE_LIMIT);
  assert.equal(dm.nextAllowedUtc, at(NOW - HOUR + EPISODE_WINDOW_MS));
  assert.equal(dm.cap, 1);
  assert.equal(platformCapacity({ platform: "youtube", ledger, now: NOW }).allowed, true);
  assert.equal(platformCapacity({ platform: "rumble", ledger, now: NOW }).allowed, true);
  assert.equal(platformCapacity({ platform: "tiktok", ledger, now: NOW }).allowed, true);
  assert.equal(platformCapacity({ platform: "odysee", ledger, now: NOW }).allowed, true);
});

test("an unknown platform is refused, never guessed", () => {
  const cap = platformCapacity({ platform: "myspace", ledger: { records: [] }, now: NOW });
  assert.equal(cap.known, false);
  assert.equal(cap.allowed, false);
  assert.equal(checkEpisodeGate({ ledger: { records: [] }, episode: "clip-a", platform: "myspace", now: NOW }).allowed, false);
});

test("failed, dry-run and skipped rows never use a cadence slot", () => {
  const ledger = {
    records: [
      { ...record("clip-a", "rumble", "short", NOW - HOUR), ok: false },
      { ...record("clip-a", "rumble", "long", NOW - 30 * 60 * 1000), dryRun: true },
      { ...record("clip-a", "rumble", "short", NOW - 45 * 60 * 1000), skipped: "ALREADY_PUBLISHED" },
    ],
  };
  const cap = platformCapacity({ platform: "rumble", ledger, now: NOW });
  assert.equal(cap.used, 0);
  assert.equal(cap.allowed, true);
  assert.equal(checkEpisodeGate({ ledger, episode: "clip-b", platform: "rumble", now: NOW }).allowed, true);
});

test("markEpisodeStart records the platform without refusing another episode", () => {
  const root = mkdtempSync(join(tmpdir(), "episode-window-"));
  const first = markEpisodeStart({ root, episode: "clip-day-one", platform: "rumble", now: NOW });
  assert.equal(first.ok, true);
  const second = markEpisodeStart({ root, episode: "clip-day-two", platform: "rumble", now: NOW + HOUR });
  assert.equal(second.ok, true);
  const state = readEpisodeWindow(root);
  assert.equal(state.owner, "clip-day-two");
  assert.equal(state.platforms.rumble.episode, "clip-day-two");
});

test("a full platform reports the cadence limit through platformBlocker and the refusal log", () => {
  const records = [];
  for (let i = 0; i < 8; i += 1) records.push(record(`clip-ep-${i % 4}`, "tiktok", i % 2 ? "long" : "short", NOW - (10 - i) * HOUR));
  const ledger = { records };
  const blocked = platformBlocker({ platform: "tiktok", episode: "clip-new", ledger, now: NOW });
  assert.ok(blocked);
  assert.equal(blocked.cap, 8);
  assert.equal(blocked.used, 8);
  assert.equal(blocked.nextAllowedUtc, at(records[0].at ? Date.parse(records[0].at) + EPISODE_WINDOW_MS : NOW));
  assert.equal(platformBlocker({ platform: "tiktok", episode: "clip-new", ledger, now: NOW + 24 * HOUR }), null);

  const root = mkdtempSync(join(tmpdir(), "episode-window-log-"));
  const logged = logEpisodeRefusal({ root, episode: "clip-new", platform: "tiktok", code: CADENCE_LIMIT, reason: blocked.reason, nextAllowedUtc: blocked.nextAllowedUtc, now: NOW });
  const lines = readRefusals(root);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].code, CADENCE_LIMIT);
  assert.equal(logged.nextAllowedUtc, blocked.nextAllowedUtc);
  assert.match(lines[0].reason, /PLATFORM_DAILY_CADENCE_LIMIT/);
});
