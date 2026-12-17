import { transitionState } from './state-machine.mjs';
import { emitHeartbeat, runWithWatchdog } from './watchdog.mjs';
import { assertZeroSpend, assertLegalPlatform } from './guards.mjs';
import { loadChannelRegistry } from '../../lib/config/channel-registry.mjs';

export async function selfHealSafeStep(err, context) {
  const msg = String(err && err.message ? err.message : err);
  if (/ERR_YT_OAUTH_REFRESH|401/.test(msg) && context.refreshAuth) {
    await context.refreshAuth();
    return { healed: true, action: 'oauth_token_refreshed' };
  }
  if (/CLOUDFLARE|persistent_dns_failure|captcha/i.test(msg) && context.stageHumanFallback) {
    await context.stageHumanFallback();
    return { healed: true, action: 'routed_to_human_publish_queue' };
  }
  return { healed: false, action: 'fail_closed' };
}

export async function runEpisode({ episodeId, handlers }) {
  assertZeroSpend({ estimatedSpendEur: 0 });
  const reg = loadChannelRegistry();
  for (const p of Object.keys(reg.channels)) assertLegalPlatform(p);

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

  try {
    for (let i = 0; i < sequence.length; i += 1) {
      const [stateName, fn, timeoutMs] = sequence[i];
      await transitionState(stateName, { episodeId });
      await emitHeartbeat({ episodeId, stage: stateName, progressPct: Math.round(((i + 1) / sequence.length) * 100) });
      if (typeof fn === 'function') await runWithWatchdog(() => fn({ episodeId }), { timeoutMs, label: stateName });
    }
    await transitionState('COMPLETED', { episodeId });
  } catch (err) {
    await transitionState('HALTED_FAIL_CLOSED', { episodeId, metadata: { error: String(err.message || err) } });
    throw err;
  }
}
