import fsp from 'node:fs/promises';
import { loadChannelRegistry } from '../../lib/config/channel-registry.mjs';

const WEIGHTS = { upload_reliability: 0.25, legal_and_provenance: 0.20, video_audio_craft: 0.20, metadata_and_packaging: 0.15, ledger_and_anti_template: 0.10, early_engagement: 0.10 };

async function readJsonSafe(p, fallback = null) {
  try { return JSON.parse(await fsp.readFile(p, 'utf8')); } catch { return fallback; }
}

export async function runSelfAnalysis({ episodeId, runDir = `os/state/runs/${episodeId}`, outPath = 'os/state/self-analysis-latest.json', ticketsPath = `bridge/out/self-analysis-tickets-${episodeId}.md` }) {
  loadChannelRegistry();
  const receipts = await readJsonSafe(`${runDir}/07-publish-receipts.json`, { slots: [] });
  const metrics = await readJsonSafe(`${runDir}/video-metrics.json`, {});
  const prePublish = await readJsonSafe(`${runDir}/05-pre-publish-proof.json`, { gates: {} });
  const engagement = await readJsonSafe(`${runDir}/08-engagement-snapshot.json`, { platforms: {} });
  const ledgerAnchor = await readJsonSafe('os/state/ledger-anchor.json', {});
  const findings = [];
  const tickets = [];

  const slots = receipts.slots || [];
  const liveOrStaged = slots.filter((s) => s.status === 'published' || s.status === 'verified_live' || s.status === 'staged_human');
  const failedSlots = slots.filter((s) => s.status === 'failed');
  for (const s of failedSlots) {
    findings.push({ id: `UP_FAIL_${s.platform}_${s.format}`, severity: 'P0_BLOCKER', category: 'upload', component: `lib/upload/adapters/${s.platform}.mjs`, symptom: s.error || 'Upload failed', evidence: s, recommended_fix: 'Inspect checkpoint offset, OAuth scope, and chunk timeout.' });
  }
  for (const s of slots) {
    if ((s.retries || 0) >= 3 || (s.duration_ms && s.throughput_mbps < 1.5)) {
      findings.push({ id: `UP_SLOW_${s.platform}_${s.format}`, severity: 'P2_MEDIUM', category: 'performance', component: s.platform, symptom: `Slow upload (${s.throughput_mbps} Mbps, retries=${s.retries})`, evidence: s, recommended_fix: 'Tune chunk size or check runner egress/rate-limit window.' });
    }
  }

  const vmafShort = Number(metrics.short?.vmaf || 0);
  const vmafLong = Number(metrics.long?.vmaf || 0);
  if (vmafShort < 88 || vmafLong < 88) {
    findings.push({ id: 'VMAF_BELOW_88', severity: 'P0_BLOCKER', category: 'video_quality', component: 'stream/edit.mjs', symptom: `VMAF below floor (short=${vmafShort}, long=${vmafLong})`, evidence: metrics, recommended_fix: 'Raise bitrate preset or inspect filtergraph scaling.' });
  }
  if (Number(metrics.short?.speech_prob_max || 0) >= 0.05 || Number(metrics.long?.speech_prob_max || 0) >= 0.05) {
    findings.push({ id: 'SPEECH_PROB_ELEVATED', severity: 'P1_HIGH', category: 'standing_law', component: 'os/video_metrics.py', symptom: 'Elevated speech_prob detected in audio stem', evidence: metrics, recommended_fix: 'Reject vocal-heavy clips or attenuate voice band.' });
  }

  const gateFailures = Object.entries(prePublish.gates || {}).filter(([, v]) => !v.pass);
  for (const [g, info] of gateFailures) {
    findings.push({ id: `GATE_FAIL_${g}`, severity: 'P0_BLOCKER', category: 'quality_gate', component: 'scripts/gates/verify-pipeline.mjs', symptom: `Gate ${g} failed`, evidence: info, recommended_fix: 'Resolve root gate violation prior to publish.' });
  }

  const uploadScore = slots.length ? Math.round((liveOrStaged.length / 10) * 100) : 0;
  const craftScore = Math.max(0, Math.min(100, Math.round(((Math.min(vmafShort, vmafLong) >= 88 ? 50 : 20) + (prePublish.all_pass ? 50 : 10)))));
  const provScore = prePublish.gates?.G2?.pass && prePublish.gates?.G3?.pass ? 100 : 0;
  const metaScore = prePublish.gates?.G10?.pass ? 100 : 50;
  const ledgerScore = ledgerAnchor.head_seq > 0 ? 100 : 0;
  const engValues = Object.values(engagement.platforms || {}).map((p) => Number(p.views || 0));
  const engScore = engValues.length ? Math.min(100, Math.round((engValues.reduce((a, b) => a + b, 0) / Math.max(1, engValues.length)) / 5)) : 50;

  const dimension_scores = {
    upload_reliability: uploadScore,
    legal_and_provenance: provScore,
    video_audio_craft: craftScore,
    metadata_and_packaging: metaScore,
    ledger_and_anti_template: ledgerScore,
    early_engagement: engScore
  };
  const overall_score = Number(Object.entries(WEIGHTS).reduce((acc, [k, w]) => acc + (dimension_scores[k] * w), 0).toFixed(2));

  for (const f of findings.filter((x) => x.severity === 'P0_BLOCKER' || x.severity === 'P1_HIGH')) {
    tickets.push({
      ticket_id: `TKT_${episodeId}_${f.id}`,
      priority: f.severity.slice(0, 2),
      question_for_architect: `Diagnose and patch ${f.id} in ${f.component}: ${f.symptom}. Suggest exact fail-closed code change.`,
      context_snapshot: f.evidence
    });
  }

  const report = {
    schema_version: '2026.12.1',
    episode_id: episodeId,
    analyzed_at_utc: new Date().toISOString(),
    overall_score,
    dimension_scores,
    upload_audits: slots,
    metric_audits: metrics,
    governance_audits: { ledger_head_seq: ledgerAnchor.head_seq || 0, gate_failures: gateFailures.length },
    findings,
    ticket_questions: tickets
  };
  await fsp.mkdir('os/state', { recursive: true });
  await fsp.writeFile(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  const md = [`# Self-Analysis Tickets (${episodeId})`, `Overall Score: ${overall_score}/100`, '']
    .concat(tickets.map((t) => `## ${t.ticket_id} [${t.priority}]\n${t.question_for_architect}\n\n\`\`\`json\n${JSON.stringify(t.context_snapshot, null, 2)}\n\`\`\`\n`)).join('\n');
  await fsp.mkdir('bridge/out', { recursive: true });
  await fsp.writeFile(ticketsPath, md, 'utf8');
  return report;
}

import { pathToFileURL } from 'node:url';
import { recordEpisodeOutcome } from '../../os/core/memory-store.mjs';

function parseSelfArgs(argv) {
  const out = {};
  for (const a of argv.slice(2)) {
    if (a.startsWith('--')) {
      const [k, ...v] = a.slice(2).split('=');
      out[k] = v.length ? v.join('=') : true;
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseSelfArgs(process.argv);
  const episodeId = String(args.episode || args['episode-id'] || '');
  if (!episodeId) { console.error('Usage: node scripts/analytics/self-analyze.mjs --episode=<EP_ID>'); process.exit(1); }
  const runDir = args['run-dir'] || `os/state/runs/${episodeId}`;
  const report = await runSelfAnalysis({
    episodeId,
    runDir,
    outPath: args.out || 'os/state/self-analysis-latest.json',
    ticketsPath: args['tickets-out'] || `bridge/out/self-analysis-tickets-${episodeId}.md`
  });
  let briefing = null;
  try { briefing = JSON.parse(await fsp.readFile(`${runDir}/virality-briefing.json`, 'utf8')); } catch {}
  const dec = briefing?.master_broadcast_decision || {};
  await recordEpisodeOutcome({
    episodeId,
    gameSlug: dec.game_slug || 'unknown',
    narrativeAngle: dec.narrative_angle || 'unknown',
    retiredKeys: [...(briefing?.clip_allocation_plan?.short_clip_ids || []), ...(briefing?.clip_allocation_plan?.long_clip_ids || [])],
    overallScore: report.overall_score
  });
  console.log(JSON.stringify({ ok: true, episode_id: episodeId, overall_score: report.overall_score, findings: report.findings.length }, null, 2));
}
