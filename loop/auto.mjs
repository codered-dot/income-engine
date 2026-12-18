import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { runEpisode } from '../os/core/orchestrator.mjs';
import { stageEpisodeToGitHubRelease } from '../lib/media/release-store.mjs';
import { publishEpisodeAllPlatforms } from './publish-window.mjs';
import { appendEpisodeToLedger } from '../scripts/gates/verify-ledger-chain.mjs';
import { runSelfAnalysis } from '../scripts/analytics/self-analyze.mjs';

function runNode(script, args) {
  execFileSync('node', [script, ...args], { stdio: 'inherit' });
}

export async function runAutoEpisode({ episodeId, executePublish = false, resume = false }) {
  const runDir = `os/state/runs/${episodeId}`;
  return runEpisode({
    episodeId,
    resume,
    handlers: {
      preflight: async () => {
        runNode('os/core/orchestrator.mjs', ['--stage=preflight', `--episode-id=${episodeId}`]);
      },
      briefing: async () => {
        runNode('scripts/briefing/collect-briefing.mjs', [`--episode-id=${episodeId}`, `--out=${runDir}/virality-briefing.json`]);
      },
      provenance: async () => {
        runNode('scripts/analyze-clips.mjs', [`--briefing=${runDir}/virality-briefing.json`, '--registry=PROVENANCE_REGISTRY.jsonl', '--history=state/episode-history.json', `--out=${runDir}/prompt-pack-request.json`]);
      },
      allocate: async () => {},
      plan: async () => {
        runNode('stream/edit.mjs', ['--plan-only', `--request=${runDir}/prompt-pack-request.json`, `--out=${runDir}/render-plan.json`]);
        runNode('scripts/gates/verify-pipeline.mjs', ['--stage=pre-render', `--episode=${episodeId}`]);
      },
      render: async () => {
        runNode('stream/edit.mjs', ['--render', `--episode=${episodeId}`]);
      },
      gateVerify: async () => {
        execFileSync('python3', ['os/video_metrics.py', `--short=tmp/${episodeId}/short.mp4`, `--long=tmp/${episodeId}/long.mp4`, `--out=${runDir}/video-metrics.json`], { stdio: 'inherit' });
        runNode('scripts/gates/verify-pipeline.mjs', ['--stage=pre-publish', `--episode=${episodeId}`]);
      },
      releaseStage: async () => stageEpisodeToGitHubRelease({ episodeId, runDir }),
      upload: async () => publishEpisodeAllPlatforms({ episodeId, execute: executePublish, runDir }),
      readbackVerify: async () => {},
      ledgerCommit: async () => (executePublish ? appendEpisodeToLedger({ episodeId, runDir }) : null),
      selfAnalyze: async () => runSelfAnalysis({ episodeId, runDir })
    }
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : true]; }));
  const ep = String(args['episode-id'] || args.episode || `ep_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_0001_auto`);
  await runAutoEpisode({ episodeId: ep, executePublish: Boolean(args.execute), resume: Boolean(args.resume) });
}
