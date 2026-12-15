/**
 * Browser-free tests for the unattended pool step.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { buildPoolFromQueue, longSecondsFor, poolTrendFromQueue, queuedSubjects } from "../loop/pool.mjs";

function queueFixture(games) {
  return {
    day: "2026-12-15",
    checked_at: "2026-12-15T12:35:09.524Z",
    blocked_sources: [{ source: "tiktok", url: "https://www.tiktok.com/search?q=test", reason: "login wall" }],
    queue: games.map((game, i) => ({
      position: i + 1,
      id: String(100 + i),
      game,
      slug: game.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      episode_slug: `clip-2026-12-15-${game.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      eligible: true,
      viewers: 12000,
      steam: null,
      score: 0.5,
      source_mix: ["twitch"],
      why: ["12,000 viewers on Twitch now"],
      evidence: [{ source: "twitch", url: "https://www.twitch.tv/directory", endpoint: "https://gql.twitch.tv/gql", checked_at: "2026-12-15T12:35:09.524Z" }],
    })),
  };
}

function fakeClips(count = 30) {
  return Array.from({ length: count }, (_, i) => ({
    key: `twitch-${1000 + i}`,
    file_id: String(1000 + i),
    source: "twitch",
    title: `highlight ${i}`,
    creator: `creator${i}`,
    author: `Creator ${i}`,
    page: `https://clips.twitch.tv/slug-${i}`,
    views: 1000 - i,
    posted_at: "2026-12-15T10:00:00Z",
    seconds: 30,
    width: 1920,
    height: 1080,
    download_url: `https://example.test/clip-${i}.mp4`,
    licence: "Twitch highlight clip — creator keeps the rights; credited highlight",
    licence_url: `https://clips.twitch.tv/slug-${i}`,
  }));
}

test("queue trend evidence keeps attribution, readers and blocked sources", () => {
  const queue = queueFixture(["VALORANT"]);
  const trend = poolTrendFromQueue(queue, queue.queue[0], "2026-12-15");
  assert.equal(trend.pick.name, "VALORANT");
  assert.equal(trend.blocked_sources[0].source, "tiktok");
  assert.ok(trend.readers.twitch.url);
  assert.equal(trend.top[0].name, "VALORANT");
});

test("queuedSubjects skips subjects that already have an episode folder", () => {
  const root = mkdtempSync(join(tmpdir(), "pool-queue-"));
  mkdirSync(join(root, "stream/episodes/clip-2026-12-15-used-game"), { recursive: true });
  const queue = queueFixture(["Used Game", "Fresh Game"]);
  const subjects = queuedSubjects(queue, root);
  assert.deepEqual(subjects.map((s) => s.game), ["Fresh Game"]);
});

test("blocked source is recorded and the next queued subject is built with a valid pool", async () => {
  const root = mkdtempSync(join(tmpdir(), "pool-build-"));
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, "stream/trends/queue.json"), JSON.stringify(queueFixture(["Blocked Game", "Good Game"])));
  const calls = [];
  const result = await buildPoolFromQueue({
    root,
    day: "2026-12-15",
    ledger: { clips: [] },
    fetchClips: async (game) => {
      calls.push(game);
      if (game === "Blocked Game") throw new Error("twitch clips HTTP 403 (login wall)");
      return fakeClips(30);
    },
    writeClip: async (clip, dest) => writeFileSync(dest, `fake-${clip.key}`),
    probe: () => ({ width: 1920, height: 1080, seconds: 30 }),
  });
  assert.equal(result.ok, true, result.detail);
  assert.deepEqual(calls, ["Blocked Game", "Good Game"]);
  assert.equal(result.attempts[0].status, "source_blocked");
  assert.ok(result.attempts[0].reason.includes("403"));
  assert.ok(result.blocked.some((b) => b.source === "twitch_clips" && b.game === "Blocked Game"));
  assert.ok(result.blocked.some((b) => b.source === "tiktok" && b.stage === "queue"));
  assert.equal(result.pool.ok, true);
  assert.equal(result.pool.game.name, "Good Game");
  assert.equal(result.pool.clips.length, 30);
  assert.ok(longSecondsFor(result.pool.clips) >= 555);
  assert.deepEqual(result.pool.gate.duplicates, []);
  assert.ok(result.pool.clips.every((c) => c.creator && c.page && c.licence.includes("credited highlight")));
  assert.ok(existsSync(result.poolPath));
  assert.ok(existsSync(result.trendPath));
  const pool = JSON.parse(readFileSync(result.poolPath, "utf8"));
  assert.equal(pool.trend_path, result.trendRel);
  assert.equal(pool.slug, "clip-2026-12-15-good-game");
  const trend = JSON.parse(readFileSync(result.trendPath, "utf8"));
  assert.equal(trend.pick.name, "Good Game");
});

test("when every subject fails, the reason and attempts are recorded clearly", async () => {
  const root = mkdtempSync(join(tmpdir(), "pool-fail-"));
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, "stream/trends/queue.json"), JSON.stringify(queueFixture(["Broken One"])));
  const result = await buildPoolFromQueue({
    root,
    day: "2026-12-15",
    ledger: { clips: [] },
    fetchClients: async () => { throw new Error("source blocked: HTTP 403"); },
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "POOL_BUILD_FAILED");
  assert.equal(result.attempts[0].status, "source_blocked");
  assert.equal(result.blocked.some((b) => b.source === "twitch_clips"), true);
  const state = JSON.parse(readFileSync(join(root, "loop/render-state.json"), "utf8"));
  assert.equal(state.ok, false);
  assert.equal(state.reason, "POOL_BUILD_FAILED");
  assert.equal(state.attempts.length, 1);
});
