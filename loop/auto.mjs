import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseCliArgs } from '../os/core/cli-args.mjs';
import { runEpisode } from '../os/core/orchestrator.mjs';
import { stageEpisodeToGitHubRelease } from '../lib/media/release-store.mjs';
import { publishEpisodeAllPlatforms } from './publish-window.mjs';
import { appendEpisodeToLedger } from '../scripts/gates/verify-ledger-chain.mjs';
import { runSelfAnalysis } from '../scripts/analytics/self-analyze.mjs';

function runNode(script, args) {
  execFileSync('node', [script, ...args], { stdio: 'inherit' });
}

export async function runAutoEpisode({ episodeId, dryRun = false, noRender = false, executePublish = false, resume = false }) {
  const runDir = `os/state/runs/${episodeId}`;
  const livePublish = Boolean(executePublish && process.env.ALLOW_LIVE_PUBLISH === 'true' && !dryRun && !noRender);
  return runEpisode({
    episodeId,
    resume,
    handlers: {
      preflight: async () => {
        runNode('os/core/orchestrator.mjs', ['--stage=preflight', `--episode-id=${episodeId}`]);
      },
      briefing: async () => {
        const bArgs = [`--episode-id=${episodeId}`, `--out=${runDir}/virality-briefing.json`];
        if (dryRun) bArgs.push('--dry-run');
        runNode('scripts/briefing/collect-briefing-v3.mjs', bArgs);
      },
      provenance: async () => {
        const pArgs = [`--briefing=${runDir}/virality-briefing.json`, '--registry=PROVENANCE_REGISTRY.jsonl', '--history=state/episode-history.json', `--out=${runDir}/prompt-pack-request.json`];
        if (dryRun) pArgs.push('--dry-run');
        runNode('scripts/analyze-clips.mjs', pArgs);
      },
      allocate: async () => {},
      plan: async () => {
        runNode('stream/edit.mjs', ['--plan-only', `--request=${runDir}/prompt-pack-request.json`, `--out=${runDir}/render-plan.json`]);
        const vArgs = ['--stage=pre-render', `--episode=${episodeId}`];
        if (dryRun) vArgs.push('--dry-run');
        else vArgs.push('--require-real-pool');
        runNode('scripts/gates/verify-pipeline-v3.mjs', vArgs);
      },
      render: async () => {
        if (noRender) return;
        const rArgs = ['--render', `--episode=${episodeId}`];
        if (dryRun) rArgs.push('--dry-run');
        runNode('stream/edit.mjs', rArgs);
      },
      gateVerify: async () => {
        if (noRender) return;
        const plan = JSON.parse(fs.readFileSync(`${runDir}/render-plan.json`, 'utf8'));
        const platforms = Object.keys(plan.platform_plans || {});
        if (dryRun) {
          runNode('scripts/gates/verify-pipeline-v3.mjs', ['--stage=pre-publish', `--episode=${episodeId}`, '--dry-run']);
          return;
        }
        for (const p of platforms) {
          execFileSync('python3', [
            'os/video_metrics.py',
            `--short=tmp/${episodeId}/${p}_short.mp4`,
            `--long=tmp/${episodeId}/${p}_long.mp4`,
            `--short-ref=tmp/${episodeId}/${p}_short_ref.mkv`,
            `--long-ref=tmp/${episodeId}/${p}_long_ref.mkv`,
            `--out=${runDir}/video-metrics-${p}.json`
          ], { stdio: 'inherit' });
        }
        if (platforms.length) fs.copyFileSync(`${runDir}/video-metrics-${platforms[0]}.json`, `${runDir}/video-metrics.json`);
        runNode('scripts/gates/verify-pipeline-v3.mjs', ['--stage=pre-publish', `--episode=${episodeId}`, '--require-real-pool']);
        for (const p of platforms) {
          fs.rmSync(`tmp/${episodeId}/${p}_short_ref.mkv`, { force: true });
          fs.rmSync(`tmp/${episodeId}/${p}_long_ref.mkv`, { force: true });
        }
      },
      releaseStage: async () => (livePublish ? stageEpisodeToGitHubRelease({ episodeId, runDir }) : null),
      upload: async () => ((noRender || dryRun || !livePublish) ? null : publishEpisodeAllPlatforms({ episodeId, execute: livePublish, runDir })),
      readbackVerify: async () => {},
      ledgerCommit: async () => (livePublish ? appendEpisodeToLedger({ episodeId, runDir }) : null),
      selfAnalyze: async () => runSelfAnalysis({ episodeId, runDir })
    }
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const ep = String(flags['episode-id'] || flags.episode || `ep_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_0001_auto`);
  const dryRun = Boolean(flags['dry-run']);
  const noRender = Boolean(flags['no-render'] || flags.render === false);
  const executePublish = Boolean(flags.execute) && !dryRun && !noRender;
  await runAutoEpisode({ episodeId: ep, dryRun, noRender, executePublish, resume: Boolean(flags.resume) });
}
