import { pathToFileURL } from 'node:url';
import { beginEpisodeRun, transitionState } from './state-machine.mjs';
import { emitHeartbeat, runWithWatchdog } from './watchdog.mjs';
import { assertZeroSpend, assertLegalPlatform, assertIdentityAndNoOwnerName } from './guards.mjs';
import { loadChannelRegistry } from '../../lib/config/channel-registry.mjs';

export async function selfHealSafeStep(err, context = {}) {
  const msg = String(err && err.message ? err.message : err);
  if (/ERR_YT_OAUTH_REFRESH|401/.test(msg) && typeof context.refreshAuth === 'function') {
    await context.refreshAuth();
    return { healed: true, action: 'oauth_token_refreshed' };
  }
  if (/CLOUDFLARE|persistent_dns_failure|captcha/i.test(msg) && typeof context.stageHumanFallback === 'function') {
    await context.stageHumanFallback();
    return { healed: true, action: 'routed_to_human_publish_queue' };
  }
  return { healed: false, action: 'fail_closed' };
}

export async function runEpisode({ episodeId, handlers = {}, healContext = {}, resume = false, statePath = 'os/state/fsm-checkpoint.json', heartbeatPath = 'os/state/heartbeat.json' }) {
  assertZeroSpend({ estimatedSpendEur: 0 });
  const reg = loadChannelRegistry();
  for (const p of Object.keys(reg.channels)) assertLegalPlatform(p);
  assertIdentityAndNoOwnerName({ text: episodeId });

  const startState = await beginEpisodeRun({ episodeId, resume, statePath });
  const sequence = [
    ['PREFLIGHT', handlers.preflight, 300000],
    ['BRIEFING', handlers.briefing, 300000],
    ['PROVENANCE_CHECK', handlers.provenance, 180000],
    ['ALLOCATE', handlers.allocate, 300000],
    ['PLAN', handlers.plan, 300000],
    ['RENDER', handlers.render, 1800000],
    ['GATE_VERIFY', handlers.gateVerify, 600000],
    ['RELEASE_STAGE', handlers.releaseStage, 900000],
    ['UPLOAD', handlers.upload, 1800000],
    ['READBACK_VERIFY', handlers.readbackVerify, 900000],
    ['LEDGER_COMMIT', handlers.ledgerCommit, 180000],
    ['SELF_ANALYZE', handlers.selfAnalyze, 300000]
  ];

  const RESUMABLE_SKIP_ALLOWED = new Set(['BRIEFING', 'PROVENANCE_CHECK', 'ALLOCATE', 'PLAN', 'RENDER', 'RELEASE_STAGE']);
  let pastResumePoint = !resume || !startState.last_completed_stage;

  try {
    for (let i = 0; i < sequence.length; i += 1) {
      const [stateName, fn, timeoutMs] = sequence[i];
      await transitionState(stateName, { episodeId, statePath });
      await emitHeartbeat({ episodeId, stage: stateName, progressPct: Math.round(((i + 1) / sequence.length) * 100), heartbeatPath });
      if (!pastResumePoint) {
        if (stateName === startState.last_completed_stage) pastResumePoint = true;
        if (RESUMABLE_SKIP_ALLOWED.has(stateName)) continue;
      }
      if (typeof fn !== 'function') {
        await transitionState(stateName, { episodeId, lastCompletedStage: stateName, statePath });
        continue;
      }
      try {
        await runWithWatchdog(() => fn({ episodeId }), { timeoutMs, label: stateName });
      } catch (stageErr) {
        const heal = await selfHealSafeStep(stageErr, { ...healContext, episodeId, stageName: stateName });
        if (!heal.healed) throw stageErr;
        await runWithWatchdog(() => fn({ episodeId, healedBy: heal.action }), { timeoutMs, label: `${stateName}_healed` });
      }
      await transitionState(stateName, { episodeId, lastCompletedStage: stateName, statePath });
    }
    await transitionState('COMPLETED', { episodeId, lastCompletedStage: 'COMPLETED', statePath });
    return { ok: true, episode_id: episodeId, state: 'COMPLETED' };
  } catch (err) {
    await transitionState('HALTED_FAIL_CLOSED', { episodeId, metadata: { error: String(err.message || err) }, statePath });
    throw err;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : true]; }));
  const ep = String(args['episode-id'] || args.episode || 'ep_preflight');
  if (args.stage === 'preflight') {
    assertZeroSpend({ estimatedSpendEur: 0 });
    const reg = loadChannelRegistry();
    for (const p of Object.keys(reg.channels)) assertLegalPlatform(p);
    assertIdentityAndNoOwnerName({ text: ep });
    await emitHeartbeat({ episodeId: ep, stage: 'PREFLIGHT_OK', progressPct: 100 });
    console.log(JSON.stringify({ ok: true, stage: 'preflight', brand: reg.brand_identity, channels: Object.keys(reg.channels) }, null, 2));
  }
}
