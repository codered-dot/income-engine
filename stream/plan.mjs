// stream/plan.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { allocateAndBuildEpisode } from './lib/allocate.mjs';
import { assertValidEpisode, loadHistoryIndex } from './guard.mjs';

function writeJsonAtomic(targetPath, obj) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmp = `${targetPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, targetPath);
}

export function planEpisode({
  episode,
  poolPath = `stream/pools/${episode}.json`,
  episodesDir = 'stream/episodes',
  historyPath = 'stream/history/used-clips.json',
  toleranceSec = 0.5,
  motionCheck = null,
  clipScan = null,
}) {
  if (!episode) throw new Error('planEpisode requires an episode identifier.');
  if (!fs.existsSync(poolPath)) throw new Error(`Missing pool file: ${poolPath}`);

  const rawPool = JSON.parse(fs.readFileSync(poolPath, 'utf8'));
  const epDir = path.join(episodesDir, episode);
  const shortPath = path.join(epDir, 'cut-short.json');
  const longPath = path.join(epDir, 'cut-long.json');

  const historyIndex = loadHistoryIndex({
    episodesDir,
    historyPath,
    currentEpisode: episode,
    currentShortPath: shortPath,
    currentLongPath: longPath,
  });

  const { cutShort, cutLong, allocationStats } = allocateAndBuildEpisode({
    episodeId: episode,
    rawPool,
    historyIndex,
    config: { motionCheck, clipScan },
  });

  // Write to staging files first, validate via guard before atomic promotion
  const stageShort = `${shortPath}.stage.json`;
  const stageLong = `${longPath}.stage.json`;
  writeJsonAtomic(stageShort, cutShort);
  writeJsonAtomic(stageLong, cutLong);

  let report;
  try {
    report = assertValidEpisode({
      episode,
      shortPath: stageShort,
      longPath: stageLong,
      episodesDir,
      historyPath,
      poolPath,
      toleranceSec,
      mode: 'plan',
    });
    fs.renameSync(stageShort, shortPath);
    fs.renameSync(stageLong, longPath);
  } catch (err) {
    if (fs.existsSync(stageShort)) fs.rmSync(stageShort, { force: true });
    if (fs.existsSync(stageLong)) fs.rmSync(stageLong, { force: true });
    throw err;
  }

  return { shortPath, longPath, allocationStats, report };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const arg = (name, fallback = null) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1] : fallback;
  };
  const episode = arg('episode', process.argv[2]);
  const poolPath = arg('pool', undefined);
  const episodesDir = arg('episodes-dir', undefined);
  const historyPath = arg('history', undefined);
  try {
    const res = planEpisode({
      episode,
      ...(poolPath ? { poolPath } : {}),
      ...(episodesDir ? { episodesDir } : {}),
      ...(historyPath ? { historyPath } : {}),
    });
    console.log(JSON.stringify({ ok: true, episode, ...res.allocationStats, stats: res.report.stats }, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ ok: false, code: err.code || 'PLAN_FAILED', message: err.message, report: err.report || null }, null, 2));
    process.exit(err.exitCode || 2);
  }
}
