#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ledger, jobIdFor } from './lib/ledger.mjs';
import { scoreJob } from './lib/scorer.mjs';
import { priceJob } from './lib/pricer.mjs';
import { generateProposal, checkProposal } from './lib/proposal.mjs';
import { evaluateDraftGate } from './lib/compliance.mjs';
import { checkCaps } from './lib/caps.mjs';
import { PLATFORMS } from './config/platforms.mjs';
import { SERVICES } from './config/services.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
function argValue(name, fallback = null) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const now = argValue('--now', new Date().toISOString());
const stateDir = path.resolve(argValue('--state-dir', path.join(here, 'state')));
const jobsFile = path.resolve(argValue('--jobs', path.join(here, 'data', 'dry-run-jobs.json')));
const fresh = args.includes('--fresh');
const restrictions = argValue('--restrictions');

if (fresh && fs.existsSync(stateDir)) {
  for (const name of ['jobs.jsonl', 'proposals.jsonl', 'actions.jsonl', 'refusals.jsonl', 'dry-run-report.md']) {
    fs.rmSync(path.join(stateDir, name), { force: true });
  }
}

const ledger = new Ledger(stateDir);
const saved = JSON.parse(fs.readFileSync(jobsFile, 'utf8'));
const restrictionMap = restrictions ? JSON.parse(fs.readFileSync(restrictions, 'utf8')) : {};
const rows = [];

function gateCell(gate) {
  if (!gate) return 'not reached';
  if (!gate.allowedDraft) return `NO — blocked: ${gate.reason}`;
  return `YES draft only; live send NO (${gate.reason}; human confirmation required)`;
}

for (const rawJob of saved.jobs) {
  const jobId = jobIdFor(rawJob);
  const job = { ...rawJob, jobId };
  const seen = ledger.recordJobSeen(job, { now });
  if (seen.duplicate) {
    rows.push({ job, jobId, duplicate: true, decision: 'duplicate skipped (already in ledger)' });
    continue;
  }

  const score = scoreJob(job);
  if (job.quote && !job.description.includes(job.quote)) {
    ledger.updateJob(jobId, { status: 'data_error', score: score.score, reasons: ['quote is not an exact substring'] }, now);
    ledger.refuse({ jobId, ref: job.id, platform: job.platform, stage: 'data', reason: 'quote is not an exact substring of description' }, now);
    rows.push({ job, jobId, score, decision: 'data error', price: null, channel: PLATFORMS[job.platform]?.draftChannel || '—', gate: 'NO — data error, stopped before gate', proposal: null });
    continue;
  }

  if (score.status === 'rejected') {
    const reason = score.reasons.join('; ');
    ledger.updateJob(jobId, { status: 'rejected', score: score.score, serviceId: score.serviceId, reasons: score.reasons, refusalCode: score.refusalCode || null }, now);
    ledger.refuse({ jobId, ref: job.id, platform: job.platform, stage: 'score', reason, score: score.score, serviceId: score.serviceId, refusalCode: score.refusalCode || null }, now);
    rows.push({
      job, jobId, score, decision: `rejected: ${reason}`, price: null, channel: PLATFORMS[job.platform]?.draftChannel || '—',
      gate: 'NO — stopped at scorer (no proposal)', proposal: null
    });
    continue;
  }

  const service = SERVICES[score.serviceId];
  const price = priceJob(job, score.serviceId);
  const cfg = PLATFORMS[job.platform];
  const expectedChannel = cfg ? cfg.draftChannel : '—';

  if (price.refused) {
    ledger.updateJob(jobId, { status: 'refused_price', score: score.score, serviceId: score.serviceId, price: null, reason: price.reason }, now);
    ledger.refuse({
      jobId, ref: job.id, platform: job.platform, stage: 'price', reason: price.reason, floor: price.floor,
      budgetMaxEur: price.budgetMaxEur || null, score: score.score, serviceId: score.serviceId
    }, now);
    rows.push({
      job, jobId, score, decision: `price refused: ${price.reason}`, price, channel: expectedChannel,
      gate: `not reached — stopped at price floor (${price.display})`, proposal: null
    });
    continue;
  }

  // Batch dry run ignores the live spacing rule; daily/weekly caps still apply.
  const capCheck = checkCaps({ platform: job.platform, ledger, now, restrictions: restrictionMap, enforceMinInterval: false });
  if (!capCheck.allowed) {
    const detail = capCheck.detail ? ` (${capCheck.detail})` : '';
    ledger.updateJob(jobId, { status: 'refused_cap', score: score.score, serviceId: score.serviceId, price: price.formatted, reason: capCheck.reason }, now);
    ledger.refuse({
      jobId, ref: job.id, platform: job.platform, stage: 'cap', reason: capCheck.reason,
      detail: capCheck.detail || null, counts: capCheck.counts || null, caps: capCheck.caps || null,
      score: score.score, serviceId: score.serviceId, price: price.formatted
    }, now);
    rows.push({
      job, jobId, score, decision: `cap stop: ${capCheck.reason}${detail}`, price, channel: expectedChannel,
      gate: `NO — blocked before gate: ${capCheck.reason}${detail}`, proposal: null
    });
    continue;
  }

  const gate = evaluateDraftGate(job.platform);
  if (!gate.allowedDraft) {
    ledger.updateJob(jobId, { status: 'refused_gate', score: score.score, serviceId: score.serviceId, price: price.formatted, reason: gate.reason }, now);
    ledger.refuse({ jobId, ref: job.id, platform: job.platform, stage: 'gate', reason: gate.reason, score: score.score, serviceId: score.serviceId, price: price.formatted }, now);
    rows.push({
      job, jobId, score, decision: `gate refused: ${gate.reason}`, price, channel: expectedChannel,
      gate: `NO — ${gate.reason}`, proposal: null
    });
    continue;
  }

  const proposal = generateProposal(job, score.serviceId, price);
  const check = checkProposal(proposal, job, price);
  if (!check.ok) {
    const reason = check.errors.join('; ');
    ledger.updateJob(jobId, { status: 'proposal_blocked', score: score.score, serviceId: score.serviceId, price: price.formatted, reason }, now);
    ledger.refuse({ jobId, ref: job.id, platform: job.platform, stage: 'proposal_check', reason, score: score.score, serviceId: score.serviceId }, now);
    rows.push({
      job, jobId, score, decision: `proposal blocked: ${reason}`, price, channel: gate.draftChannel,
      gate: `draft channel allowed, but proposal check failed: ${reason}`, proposal: null
    });
    continue;
  }

  ledger.action({ type: 'gate_allowed_draft', platform: job.platform, jobId, channel: gate.draftChannel, requiresHuman: true }, now);
  const recorded = ledger.recordProposal(jobId, {
    ref: job.id, platform: job.platform, serviceId: score.serviceId, price: price.formatted,
    amountEur: price.amountEur, amountUsd: price.amountUsd, channel: gate.draftChannel,
    gate: { allowedDraft: true, liveSendAllowed: false, requiresHuman: true, reason: gate.reason },
    wordCount: check.wordCount, proposal
  }, now);
  if (!recorded.duplicate) {
    ledger.updateJob(jobId, {
      status: 'proposal_drafted', score: score.score, serviceId: score.serviceId,
      price: price.formatted, channel: gate.draftChannel, reasons: []
    }, now);
  }
  rows.push({
    job, jobId, score, decision: 'proposal drafted (draft only; no send)', price,
    channel: gate.draftChannel, gate: gateCell(gate), proposal: check.ok ? proposal : null
  });
}

// Per-platform cap use in this dry run.
const platformSummary = [];
for (const [id, cfg] of Object.entries(PLATFORMS)) {
  const proposals = ledger.countActions({ platform: id, since: '2000-01-01T00:00:00.000Z' });
  if (proposals === 0 && !saved.jobs.some((j) => j.platform === id)) continue;
  const refusals = ledger.refusals().filter((r) => r.platform === id);
  platformSummary.push({
    id, name: cfg.name, dailyCap: cfg.caps.daily, weeklyCap: cfg.caps.weekly,
    drafts: proposals, refusals: refusals.map((r) => `${r.stage}:${r.reason}`)
  });
}

const md = [];
md.push('# Offline dry run — Stage 2 freelance agent');
md.push('');
md.push(`Run timestamp: ${now}`);
md.push('Mode: offline only. No platform login, no outbound send, no profile edit. Every channel below is a draft queue.');
md.push(`Jobs file: \`freelance/agent/data/dry-run-jobs.json\` (${saved.jobs.length} real public jobs, collected ${saved.collectedAt}).`);
md.push('');
md.push('## Summary');
md.push('');
md.push('| Ref | Platform | Score | Service | Price | Channel | Gate | Decision |');
md.push('| --- | --- | ---: | --- | --- | --- | --- | --- |');
for (const r of rows) {
  if (r.duplicate) {
    md.push(`| ${r.job.id} | ${r.job.platform} | — | — | — | — | — | ${r.decision} |`);
    continue;
  }
  const esc = (s) => String(s).replace(/\|/g, '/');
  const price = r.price ? (r.price.refused ? r.price.display : r.price.formatted) : '—';
  const svc = r.score?.serviceName || '—';
  md.push(`| ${r.job.id} | ${r.job.platform} | ${r.score?.score ?? '—'} | ${esc(svc)} | ${esc(price)} | ${esc(r.channel)} | ${esc(r.gate)} | ${esc(r.decision)} |`);
}
md.push('');
md.push('## Per-platform cap use');
md.push('');
md.push('| Platform | Drafts used | Daily cap | Weekly cap | Refusals |');
md.push('| --- | ---: | ---: | ---: | --- |');
for (const p of platformSummary) {
  md.push(`| ${p.name} | ${p.drafts} | ${p.dailyCap} | ${p.weeklyCap} | ${p.refusals.length ? p.refusals.join('; ') : '—'} |`);
}
md.push('');
md.push('## Job details');
for (const r of rows) {
  if (r.duplicate) {
    md.push(`### ${r.job.id} — duplicate skipped`);
    md.push(`- URL: ${r.job.url}`);
    md.push('- Decision: already in ledger; no duplicate job, proposal or action written.');
    md.push('');
    continue;
  }
  md.push(`### ${r.job.id} — ${r.job.title}`);
  md.push(`- Platform: ${r.job.platform}`);
  md.push(`- URL: ${r.job.url}`);
  md.push(`- Score: ${r.score.score}/100 | Service: ${r.score.serviceName || 'none'} | Decision: ${r.decision}`);
  if (r.score.matchedKeywords?.length) md.push(`- Matched keywords: ${r.score.matchedKeywords.join(', ')}`);
  if (r.score.reasons?.length) md.push(`- Rejection reasons: ${r.score.reasons.join('; ')}`);
  const price = r.price ? (r.price.refused ? r.price.display : `${r.price.formatted} (floor €${r.price.floor}; addons: ${r.price.addons.map((a) => a.label).join(', ') || 'none'}; delivery ${r.price.deliveryLabel})`) : '—';
  md.push(`- Chosen price: ${price}`);
  md.push(`- Platform channel it would use: ${r.channel}`);
  md.push(`- Gate allows it: ${r.gate}`);
  if (r.proposal) {
    md.push('- Exact proposal text:');
    md.push('```text');
    md.push(r.proposal);
    md.push('```');
  } else {
    md.push('- Exact proposal text: none (no proposal leaves this gate).');
  }
  md.push('');
}
fs.writeFileSync(path.join(stateDir, 'dry-run-report.md'), md.join('\n') + '\n');

const counts = ledger.summary();
const proposed = rows.filter((r) => r.proposal).length;
const rejected = rows.filter((r) => !r.proposal && !r.duplicate).length;
console.log(JSON.stringify({ now, stateDir, jobs: rows.length, proposals: proposed, stopped: rejected, ledger: counts }, null, 2));
