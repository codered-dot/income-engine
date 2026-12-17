/**
 * Disjoint pool planner + allocator tests (plans/AI-STUDIO-ANTIDUPE-2026-12-17.md).
 * A 40-clip pool becomes 12 unique Short clips + 28 unique Long clips
 * (14 dual-pane cuts): zero shared keys, zero shared moments, fail closed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { allocateAndBuildEpisode, normalizePoolClips } from "../stream/lib/allocate.mjs";
import { planEpisode } from "../stream/plan.mjs";
import { verifyEpisode, EXIT_CODES } from "../stream/guard.mjs";

function makeTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "codered-plan-"));
  fs.mkdirSync(path.join(root, "episodes"), { recursive: true });
  fs.mkdirSync(path.join(root, "pools"), { recursive: true });
  fs.mkdirSync(path.join(root, "history"), { recursive: true });
  return root;
}

function makePool(count = 40, prefix = "clip", opts = {}) {
  return Array.from({ length: count }, (_, i) => ({
    key: `${prefix}-${String(i).padStart(2, "0")}`,
    title: `clip ${i}`,
    creator: `creator${i}`,
    page: `https://clips.twitch.tv/${prefix}-${i}`,
    seconds: opts.durationFn ? opts.durationFn(i) : 38 + (i % 15),
    views: 50000 - i * 900,
    posted_at: "2026-12-17T09:00:00Z",
    ...(opts.sameVod ? { vodId: "vod_shared", vodOffsetSec: i * (opts.vodStepSec ?? 100) } : {}),
  }));
}

test("normalizePoolClips reads the real pool schema (key, seconds, posted_at)", () => {
  const clips = normalizePoolClips({ clips: makePool(2, "real") });
  assert.equal(clips.length, 2);
  assert.equal(clips[0].clipKey, "real-00");
  assert.equal(clips[0].durationMs, 38000);
  assert.ok(clips[0].createdAtMs > 0);
});

test("allocator builds 12 unique Short clips + 14 dual-pane Long cuts from 40 real-schema clips", () => {
  const pool = { clips: makePool(40, "ep1") };
  const out = allocateAndBuildEpisode({
    episodeId: "ep-001",
    rawPool: pool,
    historyIndex: { byClipKey: new Map(), byHash: new Map(), byVod: new Map() },
  });
  assert.equal(out.cutShort.segments.length, 12);
  assert.equal(out.cutLong.segments.length, 14);
  assert.ok(Math.abs(out.cutShort.segments.reduce((s, x) => s + x.durationSec, 0) - 39) < 1e-6);
  const shortKeys = Object.keys(out.cutShort.clips);
  const longKeys = Object.keys(out.cutLong.clips);
  assert.equal(shortKeys.length, 12);
  assert.equal(longKeys.length, 28);
  assert.deepEqual(shortKeys.filter((k) => longKeys.includes(k)), []);
  for (const seg of out.cutShort.segments) {
    assert.equal(seg.right, null);
    assert.equal(seg.left.speed, 1);
  }
  for (const seg of out.cutLong.segments) {
    assert.ok(seg.left.clipKey);
    assert.ok(seg.right.clipKey);
    assert.notEqual(seg.left.clipKey, seg.right.clipKey);
    assert.ok(Math.abs((seg.left.end - seg.left.start) - (seg.right.end - seg.right.start)) <= 0.002);
  }
  assert.ok(out.allocationStats.longNaturalCapSec >= 510);
});

test("planEpisode writes tight manifests, passes the guard and shares zero keys/moments", () => {
  const root = makeTempWorkspace();
  const poolPath = path.join(root, "pools", "ep-001.json");
  fs.writeFileSync(poolPath, JSON.stringify({ clips: makePool(40, "ep1") }));
  const res = planEpisode({
    episode: "ep-001",
    poolPath,
    episodesDir: path.join(root, "episodes"),
    historyPath: path.join(root, "history", "used-clips.json"),
  });
  assert.equal(res.report.ok, true);
  assert.equal(res.report.stats.shortSegments, 12);
  assert.equal(res.report.stats.shortUniqueClips, 12);
  assert.equal(res.report.stats.shortManifestClips, 12);
  assert.equal(res.report.stats.shortDurationSec, 39);
  assert.equal(res.report.stats.longSegments, 14);
  assert.equal(res.report.stats.longUniqueClips, 28);
  assert.equal(res.report.stats.longManifestClips, 28);
  assert.equal(res.report.stats.sharedClipCount, 0);
  assert.ok(res.report.stats.longDurationSec >= 510 && res.report.stats.longDurationSec <= 570);
  const short = JSON.parse(fs.readFileSync(res.shortPath, "utf8"));
  const long = JSON.parse(fs.readFileSync(res.longPath, "utf8"));
  assert.deepEqual(Object.keys(short.clips).sort(), short.segments.map((s) => s.left.clipKey).sort());
  assert.deepEqual(Object.keys(long.clips).sort(), long.segments.flatMap((s) => [s.left.clipKey, s.right.clipKey]).sort());
  assert.equal(Object.keys(short.clips).filter((k) => k in long.clips).length, 0);
  assert.equal(verifyEpisode({
    episode: "ep-001",
    episodesDir: path.join(root, "episodes"),
    historyPath: path.join(root, "history", "used-clips.json"),
    mode: "render",
  }).ok, true);
});

test("fails closed when pool has fewer than 40 clean clips or Long capacity is too low", () => {
  const root = makeTempWorkspace();
  const small = path.join(root, "pools", "small.json");
  fs.writeFileSync(small, JSON.stringify({ clips: makePool(39, "s") }));
  assert.throws(
    () => planEpisode({ episode: "small", poolPath: small, episodesDir: path.join(root, "episodes"), historyPath: path.join(root, "history", "used-clips.json") }),
    /ERR_POOL_TOO_SMALL/,
  );
  const shortDur = path.join(root, "pools", "shortdur.json");
  fs.writeFileSync(shortDur, JSON.stringify({ clips: makePool(40, "d", { durationFn: () => 20 }) }));
  assert.throws(
    () => planEpisode({ episode: "shortdur", poolPath: shortDur, episodesDir: path.join(root, "episodes"), historyPath: path.join(root, "history", "used-clips.json") }),
    /ERR_POOL_INSUFFICIENT_DURATION/,
  );
});

test("blocks past-episode clip reuse and VOD overlap tolerance; old 30-shared-key bug fails closed", () => {
  const root = makeTempWorkspace();
  const ep1Pool = path.join(root, "pools", "ep-001.json");
  fs.writeFileSync(ep1Pool, JSON.stringify({ clips: makePool(40, "ep1") }));
  planEpisode({
    episode: "ep-001",
    poolPath: ep1Pool,
    episodesDir: path.join(root, "episodes"),
    historyPath: path.join(root, "history", "used-clips.json"),
  });
  // Reuse 1 clip from ep-001 in ep-002: only 39 clean clips remain -> fail closed.
  const ep2Clips = [...makePool(39, "ep2"), { ...makePool(1, "ep1")[0], seconds: 45, views: 99999 }];
  const ep2Pool = path.join(root, "pools", "ep-002.json");
  fs.writeFileSync(ep2Pool, JSON.stringify({ clips: ep2Clips }));
  assert.throws(
    () => planEpisode({ episode: "ep-002", poolPath: ep2Pool, episodesDir: path.join(root, "episodes"), historyPath: path.join(root, "history", "used-clips.json") }),
    /ERR_POOL_TOO_SMALL/,
  );

  // Copied cut files with the same clip key are blocked as past-episode reuse.
  const ep2Dir = path.join(root, "episodes", "ep-002");
  fs.cpSync(path.join(root, "episodes", "ep-001"), ep2Dir, { recursive: true });
  const r = verifyEpisode({
    episode: "ep-002",
    episodesDir: path.join(root, "episodes"),
    historyPath: path.join(root, "history", "used-clips.json"),
    toleranceSec: 0.5,
  });
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, EXIT_CODES.INVARIANT_VIOLATION);
  assert.ok(r.violations.some((v) => v.code === "PAST_EPISODE_CLIP_REAPPEARED"));
  assert.ok(r.violations.some((v) => v.code === "PAST_EPISODE_MOMENT_OVERLAP"));
});

test("VOD overlap tolerance (2.0 s) blocks near-overlapping clips from the same VOD", () => {
  const root = makeTempWorkspace();
  const poolPath = path.join(root, "pools", "vod.json");
  // 28 long clips share one VOD spaced 100 s apart (no overlap) plus 12 short-only.
  fs.writeFileSync(poolPath, JSON.stringify({ clips: makePool(40, "v", { sameVod: true, vodStepSec: 100 }) }));
  const res = planEpisode({ episode: "vod-ep", poolPath, episodesDir: path.join(root, "episodes"), historyPath: path.join(root, "history", "used-clips.json") });
  assert.equal(res.report.ok, true);
  // Two clips on the same VOD with starts only 1 s apart must collapse to one clean clip.
  const dupPool = {
    clips: [
      { key: "a", seconds: 40, views: 100, vodId: "v1", vodOffsetSec: 100 },
      { key: "b", seconds: 40, views: 200, vodId: "v1", vodOffsetSec: 130 }, // 30 s gap, overlapping usable window? offset differs by 30 < 40+2
      ...makePool(39, "x"),
    ],
  };
  const out = allocateAndBuildEpisode({ episodeId: "vod2", rawPool: dupPool, historyIndex: { byClipKey: new Map(), byHash: new Map(), byVod: new Map() } });
  assert.equal(out.allocationStats.cleanPoolSize, 40);
  assert.ok(out.allocationStats.rejectedCount >= 1);
});
