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
  const livePublish = Boolean(executePublish && !dryRun && !noRender);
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
        runNode('scripts/briefing/collect-briefing.mjs', bArgs);
      },
      provenance: async () => {
        const pArgs = [`--briefing=${runDir}/virality-briefing.json`, '--registry=PROVENANCE_REGISTRY.jsonl', '--history=state/episode-history.json', `--out=${runDir}/prompt-pack-request.json`];
        if (dryRun) pArgs.push('--dry-run');
        runNode('scripts/analyze-clips.mjs', pArgs);
      },
      allocate: async () => {},
      plan: async () => {
        runNode('stream/edit.mjs', ['--plan-only', `--request=${runDir}/prompt-pack-request.json`, `--out=${runDir}/render-plan.json`]);
        runNode('scripts/gates/verify-pipeline.mjs', ['--stage=pre-render', `--episode=${episodeId}`]);
      },
      render: async () => {
        if (noRender) return;
        const rArgs = ['--render', `--episode=${episodeId}`];
        if (dryRun) rArgs.push('--dry-run');
        runNode('stream/edit.mjs', rArgs);
      },
      gateVerify: async () => {
        if (noRender || dryRun) return;
        const shortRef = `tmp/${episodeId}/short_ref.mkv`;
        const longRef = `tmp/${episodeId}/long_ref.mkv`;
        execFileSync('python3', [
          'os/video_metrics.py',
          `--short=tmp/${episodeId}/short.mp4`,
          `--long=tmp/${episodeId}/long.mp4`,
          `--short-ref=${shortRef}`,
          `--long-ref=${longRef}`,
          `--out=${runDir}/video-metrics.json`
        ], { stdio: 'inherit' });
        runNode('scripts/gates/verify-pipeline.mjs', ['--stage=pre-publish', `--episode=${episodeId}`]);
        fs.rmSync(shortRef, { force: true });
        fs.rmSync(longRef, { force: true });
      },
      releaseStage: async () => (livePublish ? stageEpisodeToGitHubRelease({ episodeId, runDir }) : null),
      upload: async () => (noRender || dryRun ? null : publishEpisodeAllPlatforms({ episodeId, execute: livePublish, runDir })),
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