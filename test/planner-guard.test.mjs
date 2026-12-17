// test/planner-guard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyEpisode, EXIT_CODES, sha256File } from '../stream/guard.mjs';
import { planEpisode } from '../stream/plan.mjs';

function makeTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'codered-test-'));
  fs.mkdirSync(path.join(root, 'episodes'), { recursive: true });
  fs.mkdirSync(path.join(root, 'pools'), { recursive: true });
  fs.mkdirSync(path.join(root, 'history'), { recursive: true });
  return root;
}

function makePool(count = 40, prefix = 'clip', opts = {}) {
  return Array.from({ length: count }, (_, i) => ({
    clipKey: `${prefix}_${String(i).padStart(2, '0')}`,
    durationSec: opts.durationFn ? opts.durationFn(i) : 38 + (i % 15),
    views: 50000 - i * 900,
    vodId: opts.sameVod ? 'vod_shared' : `vod_${prefix}_${i}`,
    vodOffsetSec: opts.sameVod ? i * (opts.vodStepSec ?? 100) : 100,
  }));
}

test('reproduces and blocks the exact 30-shared-key / 4x3 short bug', () => {
  const root = makeTempWorkspace();
  const epDir = path.join(root, 'episodes', 'pubg-bad');
  fs.mkdirSync(epDir, { recursive: true });

  const shared30 = {};
  for (let i = 0; i < 30; i += 1) {
    shared30[`c_${i}`] = { clipKey: `c_${i}`, durationSec: 40 };
  }
  const longSegments = Array.from({ length: 15 }, (_, i) => ({
    index: i,
    durationSec: 36,
    left: { clipKey: `c_${i}`, start: 0, end: 36, speed: 1.0 },
    right: { clipKey: `c_${i + 15}`, start: 0, end: 36, speed: 1.0 },
  }));
  // Short uses 4 source clips (c_0..c_3) each repeated 3 times = 12 segments
  const shortSegments = Array.from({ length: 12 }, (_, i) => {
    const k = `c_${i % 4}`;
    const win = Math.floor(i / 4) * 5;
    return {
      index: i,
      durationSec: 3.25,
      left: { clipKey: k, start: win, end: win + 3.25, speed: 1.0 },
      right: null,
    };
  });

  fs.writeFileSync(path.join(epDir, 'cut-long.json'), JSON.stringify({ clips: shared30, segments: longSegments }));
  fs.writeFileSync(path.join(epDir, 'cut-short.json'), JSON.stringify({ clips: shared30, segments: shortSegments }));

  const report = verifyEpisode({
    episode: 'pubg-bad',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    mode: 'render',
  });

  assert.equal(report.ok, false);
  assert.equal(report.exitCode, EXIT_CODES.INVARIANT_VIOLATION);
  const codes = new Set(report.violations.map((v) => v.code));
  assert.ok(codes.has('UNREFERENCED_MANIFEST_CLIPS'));
  assert.ok(codes.has('CLIP_REUSED_WITHIN_VIDEO'));
  assert.ok(codes.has('SHORT_LONG_CLIP_SHARED'));
  assert.ok(codes.has('SHORT_LONG_MOMENT_OVERLAP'));
});

test('plans 40-clip pool into 12 unique Short + 28 unique Long clips with zero overlap & balanced quality', () => {
  const root = makeTempWorkspace();
  const poolPath = path.join(root, 'pools', 'ep-001.json');
  fs.writeFileSync(poolPath, JSON.stringify({ clips: makePool(40, 'ep1') }));

  const res = planEpisode({
    episode: 'ep-001',
    poolPath,
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
  });

  assert.equal(res.report.ok, true);
  assert.equal(res.report.stats.shortSegments, 12);
  assert.equal(res.report.stats.shortUniqueClips, 12);
  assert.equal(res.report.stats.shortManifestClips, 12);
  assert.equal(res.report.stats.shortDurationSec, 39.0);
  assert.equal(res.report.stats.longSegments, 14);
  assert.equal(res.report.stats.longUniqueClips, 28);
  assert.equal(res.report.stats.longManifestClips, 28);
  assert.equal(res.report.stats.sharedClipCount, 0);
  assert.ok(res.report.stats.longDurationSec >= 510 && res.report.stats.longDurationSec <= 570);
  // Both videos receive strong clips (mean quality gap bounded)
  assert.ok(Math.abs(res.allocationStats.shortMeanQuality - res.allocationStats.longMeanQuality) < 0.25);
});

test('fails closed when pool has < 40 clips or Long pairs lack duration', () => {
  const root = makeTempWorkspace();
  const smallPool = path.join(root, 'pools', 'ep-small.json');
  fs.writeFileSync(smallPool, JSON.stringify({ clips: makePool(39, 's') }));

  assert.throws(
    () =>
      planEpisode({
        episode: 'ep-small',
        poolPath: smallPool,
        episodesDir: path.join(root, 'episodes'),
        historyPath: path.join(root, 'history', 'used-clips.json'),
      }),
    /ERR_POOL_TOO_SMALL/
  );

  const shortClipsPool = path.join(root, 'pools', 'ep-shortdur.json');
  fs.writeFileSync(
    shortClipsPool,
    JSON.stringify({ clips: makePool(40, 'd', { durationFn: () => 20 }) })
  );
  assert.throws(
    () =>
      planEpisode({
        episode: 'ep-shortdur',
        poolPath: shortClipsPool,
        episodesDir: path.join(root, 'episodes'),
        historyPath: path.join(root, 'history', 'used-clips.json'),
      }),
    /ERR_POOL_INSUFFICIENT_DURATION/
  );
});

test('blocks past-episode clip reappearance and VOD/timestamp overlap tolerance boundaries', () => {
  const root = makeTempWorkspace();
  const ep1Pool = path.join(root, 'pools', 'ep-001.json');
  fs.writeFileSync(ep1Pool, JSON.stringify({ clips: makePool(40, 'ep1') }));
  planEpisode({
    episode: 'ep-001',
    poolPath: ep1Pool,
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
  });

  // Reuse 1 clip from ep-001 in ep-002 -> pool drops to 39 clean clips -> fails closed
  const ep2Clips = [...makePool(39, 'ep2'), { clipKey: 'ep1_00', durationSec: 45, views: 99999 }];
  const ep2Pool = path.join(root, 'pools', 'ep-002.json');
  fs.writeFileSync(ep2Pool, JSON.stringify({ clips: ep2Clips }));

  assert.throws(
    () =>
      planEpisode({
        episode: 'ep-002',
        poolPath: ep2Pool,
        episodesDir: path.join(root, 'episodes'),
        historyPath: path.join(root, 'history', 'used-clips.json'),
      }),
    /ERR_POOL_TOO_SMALL/
  );

  // Direct guard check on tampered ep-002 cut file reusing ep1_00 -> PAST_EPISODE_CLIP_REAPPEARED
  const ep2Dir = path.join(root, 'episodes', 'ep-002');
  fs.cpSync(path.join(root, 'episodes', 'ep-001'), ep2Dir, { recursive: true });
  const r = verifyEpisode({
    episode: 'ep-002',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    toleranceSec: 0.5,
  });
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.code === 'PAST_EPISODE_CLIP_REAPPEARED'));
  assert.ok(r.violations.some((v) => v.code === 'PAST_EPISODE_MOMENT_OVERLAP'));
});

test('publish mode blocks stale renders when cut files change after render, and passes when hashes match', () => {
  const root = makeTempWorkspace();
  const poolPath = path.join(root, 'pools', 'ep-001.json');
  fs.writeFileSync(poolPath, JSON.stringify({ clips: makePool(40, 'ep1') }));
  const { shortPath, longPath } = planEpisode({
    episode: 'ep-001',
    poolPath,
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
  });

  const epDir = path.dirname(shortPath);
  const shortMp4 = path.join(epDir, 'short.mp4');
  const longMp4 = path.join(epDir, 'long.mp4');
  fs.writeFileSync(shortMp4, 'mp4-short');
  fs.writeFileSync(longMp4, 'mp4-long');
  fs.writeFileSync(
    path.join(epDir, 'render-manifest.json'),
    JSON.stringify({
      cutShortSha256: sha256File(shortPath),
      cutLongSha256: sha256File(longPath),
      shortVideoPath: shortMp4,
      longVideoPath: longMp4,
    })
  );

  const okPublish = verifyEpisode({
    episode: 'ep-001',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    mode: 'publish',
  });
  assert.equal(okPublish.ok, true);
  assert.equal(okPublish.exitCode, EXIT_CODES.PASS);

  // Tamper manifest hash -> exitCode 4
  fs.writeFileSync(
    path.join(epDir, 'render-manifest.json'),
    JSON.stringify({
      cutShortSha256: 'deadbeef',
      cutLongSha256: sha256File(longPath),
      shortVideoPath: shortMp4,
      longVideoPath: longMp4,
    })
  );
  const stale = verifyEpisode({
    episode: 'ep-001',
    episodesDir: path.join(root, 'episodes'),
    historyPath: path.join(root, 'history', 'used-clips.json'),
    mode: 'publish',
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.exitCode, EXIT_CODES.RENDER_STALE_OR_MISSING);
});

test('guard CLI emits byte-identical deterministic JSON across invocations', () => {
  const root = makeTempWorkspace();
  const epDir = path.join(root, 'episodes', 'det');
  fs.mkdirSync(epDir, { recursive: true });
  fs.writeFileSync(path.join(epDir, 'cut-short.json'), JSON.stringify({ segments: [{ left: 'a', start: 0, end: 3 }] }));
  fs.writeFileSync(path.join(epDir, 'cut-long.json'), JSON.stringify({ segments: [{ left: 'a', right: 'a', start: 0, end: 3 }] }));

  const runGuard = () => {
    try {
      execFileSync(process.execPath, [
        path.resolve('stream/guard.mjs'),
        '--episode', 'det',
        '--episodes-dir', path.join(root, 'episodes'),
        '--history', path.join(root, 'history', 'used-clips.json'),
        '--json',
      ], { encoding: 'utf8' });
      return '';
    } catch (e) {
      return e.stdout;
    }
  };
  assert.equal(runGuard(), runGuard());
});
