/**
 * The hard one-episode-per-rolling-24-hours rule.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  EPISODE_WINDOW_MS,
  ONE_EPISODE_PER_24H,
  checkEpisodeGate,
  logEpisodeRefusal,
  markEpisodeStart,
  platformBlocker,
  readEpisodeWindow,
  readRefusals,
  resolveEpisodeWindow,
} from "../loop/episode-window.mjs";

const NOW = Date.parse("2026-12-16T02:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const at = (ms) => new Date(ms).toISOString();
const record = (episode, platform, kind, ms) => ({
  platform, kind, item: `${episode}-${kind}`, ok: true, dryRun: false, id: `${platform}-${kind}`, url: `https://example.com/${platform}/${kind}`, at: at(ms),
});

test("the newest episode start in the ledger seeds the active 24-hour owner", () => {
  const ledger = {
    records: [
      record("clip-a", "rumble", "short", NOW - 12 * HOUR),
      record("clip-a", "rumble", "long", NOW - 11 * HOUR),
      record("clip-b", "rumble", "short", NOW - 6 * HOUR),
      record("clip-b", "rumble", "long", NOW - 5 * HOUR),
    ],
  };
  const window = resolveEpisodeWindow({ ledger, now: NOW });
  assert.equal(window.active, true);
  assert.equal(window.owner, "clip-b");
  assert.equal(window.source, "ledger");

  const same = checkEpisodeGate({ ledger, episode: "clip-b", now: NOW });
  assert.equal(same.allowed, true);

  const second = checkEpisodeGate({ ledger, episode: "clip-c", now: NOW });
  assert.equal(second.allowed, false);
  assert.equal(second.code, ONE_EPISODE_PER_24H);
  assert.equal(second.owner, "clip-b");
  assert.equal(second.nextAllowedUtc, at(NOW - 6 * HOUR + EPISODE_WINDOW_MS));
});

test("a started window refuses another episode, logs the reason, and expires after 24h", () => {
  const root = mkdtempSync(join(tmpdir(), "episode-window-"));
  const start = markEpisodeStart({ root, episode: "clip-day-one", platform: "rumble", now: NOW });
  assert.equal(start.ok, true);
  assert.equal(readEpisodeWindow(root).owner, "clip-day-one");

  const blocked = checkEpisodeGate({ root, ledger: { records: [] }, episode: "clip-day-two", now: NOW + HOUR });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.code, ONE_EPISODE_PER_24H);
  const logged = logEpisodeRefusal({
    root, episode: "clip-day-two", requested: "clip-day-two", platform: "all",
    code: ONE_EPISODE_PER_24H, reason: blocked.reason,
    blocker: { episode: blocked.owner, windowStartedAt: blocked.windowStartedAt },
    nextAllowedUtc: blocked.nextAllowedUtc, now: NOW + HOUR,
  });
  const lines = readRefusals(root);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].code, ONE_EPISODE_PER_24H);
  assert.equal(lines[0].requested, "clip-day-two");
  assert.match(lines[0].reason, /ONE_EPISODE_PER_24H/);
  assert.equal(logged.nextAllowedUtc, at(NOW + EPISODE_WINDOW_MS));

  const later = checkEpisodeGate({ root, ledger: { records: [] }, episode: "clip-day-two", now: NOW + EPISODE_WINDOW_MS + 1000 });
  assert.equal(later.allowed, true);
  assert.equal(later.owner, null);
});

test("a platform that took a different episode in 24h refuses the new episode on that platform only", () => {
  const ledger = { records: [record("clip-a", "rumble", "long", NOW - HOUR)] };
  const blocked = platformBlocker({ platform: "rumble", episode: "clip-b", ledger, now: NOW });
  assert.equal(blocked.episode, "clip-a");
  assert.equal(blocked.platform, "rumble");
  assert.equal(blocked.nextAllowedUtc, at(NOW - HOUR + EPISODE_WINDOW_MS));
  assert.equal(platformBlocker({ platform: "rumble", episode: "clip-a", ledger, now: NOW }), null);
  assert.equal(platformBlocker({ platform: "tiktok", episode: "clip-b", ledger, now: NOW }), null);

  const expired = platformBlocker({ platform: "rumble", episode: "clip-b", ledger, now: NOW + EPISODE_WINDOW_MS });
  assert.equal(expired, null);
});

test("failed and dry-run rows never seed a window", () => {
  const ledger = {
    records: [
      { ...record("clip-a", "rumble", "short", NOW - HOUR), ok: false },
      { ...record("clip-a", "rumble", "long", NOW - 30 * 60 * 1000), dryRun: true },
    ],
  };
  const window = resolveEpisodeWindow({ ledger, now: NOW });
  assert.equal(window.active, false);
  assert.equal(checkEpisodeGate({ root: mkdtempSync(join(tmpdir(), "episode-window-empty-")), ledger, episode: "clip-b", now: NOW }).allowed, true);
});
