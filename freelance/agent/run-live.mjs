#!/usr/bin/env node
// Stage 3 live pass: read public feeds, dedupe against the ledger, score, price,
// check caps and rhythm, draft, and write data/proposals/today.json.
// No login, no outbound send, no profile edit. A person sends every draft.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SOURCES, LIVE_SOURCE_IDS } from './config/sources.mjs';
import { SERVICES } from './config/services.mjs';
import { scoreJob } from './lib/scorer.mjs';
import { priceJob } from './lib/pricer.mjs';
import { generateProposal, checkProposal, extractQuote } from './lib/proposal.mjs';
import { evaluateDraftGate } from './lib/compliance.mjs';
import { checkCaps } from './lib/caps.mjs';
import { Ledger, jobIdFor } from './lib/ledger.mjs';
import { collectSource, freshnessRefusal } from './lib/live-ingest.mjs';
import { RHYTHM, nextPassDelayMs, passesPerHourRange } from './lib/rhythm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const args = process.argv.slice(2);

function argValue(name, fallback = null) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = args[i + 1];
  return value && !value.startsWith('--') ? value : fallback;
}

function boolFlag(name) {
  return args.includes(`--${name}`);
}

const rawNow = argValue('--now', new Date().toISOString());
const nowDate = new Date(rawNow);
if (Number.isNaN(nowDate.getTime())) throw new Error(`invalid --now: ${rawNow}`);
const nowIso = nowDate.toISOString();
const stateDir = path.resolve(argValue('--state-dir', path.join(here, 'state', 'live')));
const seedDir = boolFlag('no-seed') ? null : path.resolve(argValue('--seed-dir', path.join(here, 'state')));
const cacheDir = path.join(stateDir, 'cache');
const proposalsFile = path.resolve(repoRoot, argValue('--proposals-out', 'data/proposals/today.json'));
const summaryFile = path.resolve(repoRoot, argValue('--summary-out', 'data/proposals/last-run.json'));
const forceRhythm = boolFlag('force-rhythm');
const jsonOnly = boolFlag('json');

const ledger = new Ledger(stateDir, { seedDir });

function sourceTemplate(source) {
  return {
    id: source.id, name: source.name, homepage: source.homepage, kind: source.kind,
    termsNote: source.termsNote, requestBudget: source.requestBudget, draftCap: source.draftCap,
    seen: 0, rawItems: 0, duplicatesWithinSource: 0, newJobs: 0, ledgerDuplicates: 0,
    dedupeReasons: {}, staleRefused: 0, eligible: 0, drafts: 0, refused: 0,
    refusalReasons: {}, networkRequests: 0, downloaded: 0, cached: 0, errors: []
  };
}

function sortedObject(obj) {
  return Object.fromEntries(Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

// Randomised rhythm gate: one pass is one batch, next pass is 5-10 minutes later.
const previousPass = ledger.actions().filter((a) => a.type === 'pass_started').sort((a, b) => a.at.localeCompare(b.at)).at(-1);
const waitUntil = previousPass?.nextPassAt || null;
if (!forceRhythm && waitUntil && new Date(nowIso).getTime() < new Date(waitUntil).getTime()) {
  const refusal = ledger.refuse({
    stage: 'rhythm', platform: null, reason: 'rhythm_wait',
    detail: `Next randomised pass is not due until ${waitUntil}.`, nextPassAt: waitUntil
  }, nowIso);
  ledger.action({ type: 'rhythm_skip', nextPassAt: waitUntil }, nowIso);
  console.log(JSON.stringify({ skipped: true, reason: 'rhythm_wait', nextPassAt: waitUntil, refusal }, null, 2));
  process.exit(0);
}

const delayMs = nextPassDelayMs({ random: Math.random });
const delayMinutes = Number((delayMs / 60000).toFixed(2));
const nextRunAt = new Date(nowDate.getTime() + delayMs).toISOString();
ledger.action({
  type: 'pass_started', platform: null, now: nowIso, rhythm: RHYTHM,
  delayMinutes, nextPassAt: nextRunAt, forced: forceRhythm
}, nowIso);

const stats = Object.fromEntries(LIVE_SOURCE_IDS.map((id) => [id, sourceTemplate(LIVE_SOURCES[id])]));
const drafts = [];

function refusalAggregate() {
  const all = {};
  for (const st of Object.values(stats)) {
    for (const [reason, count] of Object.entries(st.refusalReasons)) all[reason] = (all[reason] || 0) + count;
  }
  return sortedObject(all);
}

for (const sourceId of LIVE_SOURCE_IDS) {
  const source = LIVE_SOURCES[sourceId];
  const st = stats[sourceId];
  const sinceDay = new Date(nowDate.getTime() - 86400000).toISOString();
  const usedToday = ledger.countActions({ platform: sourceId, type: 'source_fetch', since: sinceDay });
  if (usedToday >= source.requestBudget.perDay) {
    st.refused += 1;
    st.refusalReasons.source_daily_request_budget_exhausted = 1;
    ledger.refuse({ stage: 'ingest', platform: sourceId, source: sourceId, reason: 'source_daily_request_budget_exhausted', usedToday, perDay: source.requestBudget.perDay }, nowIso);
    continue;
  }
  const allowance = Math.min(source.requestBudget.perRun, source.requestBudget.perDay - usedToday);
  const collected = await collectSource(source, {
    cacheDir, now: nowIso, maxRequests: allowance,
    log: (type, data) => {
      ledger.action({ type, ...data }, nowIso);
      if (type === 'source_fetch') st.downloaded += 1;
      if (type === 'source_cache_hit') st.cached += 1;
    }
  });
  st.rawItems = collected.rawItems;
  st.seen = collected.jobs.length;
  st.duplicatesWithinSource = collected.duplicatesWithinSource;
  st.networkRequests = collected.requestsUsed;
  if (collected.errors.length) st.errors.push(...collected.errors);

  const gate = evaluateDraftGate(sourceId);

  for (const job of collected.jobs) {
    const stale = freshnessRefusal(job, source, nowIso);
    if (stale) {
      st.staleRefused += 1;
      st.refused += 1;
      st.refusalReasons[stale] = (st.refusalReasons[stale] || 0) + 1;
      ledger.refuse({
        stage: 'ingest', platform: sourceId, source: sourceId, jobId: jobIdFor(job),
        title: job.title, url: job.url, publishedAt: job.publishedAt || null, reason: stale
      }, nowIso);
      continue;
    }

    const seen = ledger.recordJobSeen(job, { now: nowIso, source: sourceId });
    if (seen.duplicate) {
      st.ledgerDuplicates += 1;
      st.dedupeReasons[seen.reason] = (st.dedupeReasons[seen.reason] || 0) + 1;
      continue;
    }
    st.newJobs += 1;
    const jobId = seen.jobId;

    const score = scoreJob(job);
    if (score.status !== 'eligible') {
      const rawReasons = Array.isArray(score.reasons) && score.reasons.length ? score.reasons : [score.reason || 'scorer_rejected'];
      const reasons = rawReasons.map((r) => (/^low fit score/i.test(r) ? 'low fit score (below 65)' : r));
      st.refused += 1;
      for (const reason of reasons) st.refusalReasons[reason] = (st.refusalReasons[reason] || 0) + 1;
      ledger.updateJob(jobId, { status: 'rejected', score: score.score, serviceId: score.serviceId, reasons }, nowIso);
      ledger.refuse({
        stage: 'score', platform: sourceId, source: sourceId, jobId, title: job.title, url: job.url,
        score: score.score, serviceId: score.serviceId, reason: reasons.join('; '), reasons
      }, nowIso);
      continue;
    }
    st.eligible += 1;
    const service = SERVICES[score.serviceId];
    if (!service) {
      st.refused += 1;
      st.refusalReasons.no_service_handler = (st.refusalReasons.no_service_handler || 0) + 1;
      ledger.refuse({ stage: 'score', platform: sourceId, source: sourceId, jobId, reason: 'no_service_handler', serviceId: score.serviceId }, nowIso);
      continue;
    }

    const price = priceJob(job, score.serviceId);
    if (price.refused) {
      st.refused += 1;
      st.refusalReasons[price.reason] = (st.refusalReasons[price.reason] || 0) + 1;
      ledger.updateJob(jobId, { status: 'refused_price', score: score.score, serviceId: score.serviceId, price: null, reason: price.reason }, nowIso);
      ledger.refuse({
        jobId, platform: sourceId, source: sourceId, stage: 'price', reason: price.reason,
        floor: price.floor, budgetMaxEur: price.budgetMaxEur || null, score: score.score, serviceId: score.serviceId
      }, nowIso);
      continue;
    }

    if (!gate.allowedDraft) {
      st.refused += 1;
      st.refusalReasons[gate.reason] = (st.refusalReasons[gate.reason] || 0) + 1;
      ledger.updateJob(jobId, { status: 'refused_gate', score: score.score, serviceId: score.serviceId, price: price.formatted, reason: gate.reason }, nowIso);
      ledger.refuse({ jobId, platform: sourceId, source: sourceId, stage: 'gate', reason: gate.reason, score: score.score, serviceId: score.serviceId, price: price.formatted }, nowIso);
      continue;
    }

    const capCheck = checkCaps({ platform: sourceId, ledger, now: nowIso, enforceMinInterval: false });
    if (!capCheck.allowed) {
      const detail = capCheck.detail ? ` (${capCheck.detail})` : '';
      st.refused += 1;
      st.refusalReasons[capCheck.reason] = (st.refusalReasons[capCheck.reason] || 0) + 1;
      ledger.updateJob(jobId, { status: 'refused_cap', score: score.score, serviceId: score.serviceId, price: price.formatted, reason: capCheck.reason }, nowIso);
      ledger.refuse({
        jobId, ref: jobId, platform: sourceId, source: sourceId, stage: 'cap', reason: capCheck.reason,
        detail: capCheck.detail || null, counts: capCheck.counts || null, caps: capCheck.caps || null,
        score: score.score, serviceId: score.serviceId, price: price.formatted
      }, nowIso);
      continue;
    }

    job.quote = extractQuote(job, service);
    const proposal = generateProposal(job, score.serviceId, price);
    const check = checkProposal(proposal, job, price);
    if (!check.ok) {
      const reason = check.errors.join('; ');
      st.refused += 1;
      st.refusalReasons.proposal_check_failed = (st.refusalReasons.proposal_check_failed || 0) + 1;
      ledger.updateJob(jobId, { status: 'proposal_blocked', score: score.score, serviceId: score.serviceId, price: price.formatted, reason }, nowIso);
      ledger.refuse({ stage: 'proposal_check', platform: sourceId, source: sourceId, jobId, title: job.title, reason, score: score.score, serviceId: score.serviceId }, nowIso);
      continue;
    }

    ledger.action({ type: 'gate_allowed_draft', platform: sourceId, source: sourceId, jobId, channel: gate.draftChannel, requiresHuman: true }, nowIso);
    const recorded = ledger.recordProposal(jobId, {
      ref: jobId, platform: sourceId, source: sourceId, sourceName: source.name,
      serviceId: score.serviceId, serviceName: service.name || score.serviceName || score.serviceId,
      price: price.formatted, amountEur: price.amountEur, amountUsd: price.amountUsd,
      channel: gate.draftChannel,
      gate: { allowedDraft: true, liveSendAllowed: false, requiresHuman: true, reason: gate.reason },
      wordCount: check.wordCount, proposal
    }, nowIso);
    if (!recorded.duplicate) {
      st.drafts += 1;
      ledger.updateJob(jobId, {
        status: 'proposal_drafted', score: score.score, serviceId: score.serviceId,
        price: price.formatted, channel: gate.draftChannel, reasons: []
      }, nowIso);
      drafts.push({
        jobId, source: sourceId, sourceName: source.name, sourceHomepage: source.homepage,
        title: job.title, company: job.company || null, url: job.url,
        score: score.score, serviceId: score.serviceId,
        serviceName: service.name || score.serviceName || score.serviceId,
        price: price.formatted, amountEur: price.amountEur,
        delivery: price.deliveryLabel || null, wordCount: check.wordCount,
        proposal, quote: job.quote,
        attribution: source.attribution, termsNote: source.termsNote,
        channel: gate.draftChannel, state: 'draft_you_send',
        stateLabel: 'DRAFT — you send it',
        gateReason: gate.reason, liveSendAllowed: false, requiresHuman: true
      });
    }
  }
}

drafts.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
drafts.forEach((draft, index) => { draft.rank = index + 1; draft.id = `D${String(index + 1).padStart(2, '0')}`; });

const sourceRows = LIVE_SOURCE_IDS.map((id) => {
  const st = stats[id];
  return { ...st, refusalReasons: sortedObject(st.refusalReasons), dedupeReasons: sortedObject(st.dedupeReasons) };
});
const totals = {
  sources: LIVE_SOURCE_IDS.length,
  seen: sourceRows.reduce((sum, st) => sum + st.seen, 0),
  rawItems: sourceRows.reduce((sum, st) => sum + st.rawItems, 0),
  duplicatesWithinSource: sourceRows.reduce((sum, st) => sum + st.duplicatesWithinSource, 0),
  newJobs: sourceRows.reduce((sum, st) => sum + st.newJobs, 0),
  ledgerDuplicates: sourceRows.reduce((sum, st) => sum + st.ledgerDuplicates, 0),
  staleRefused: sourceRows.reduce((sum, st) => sum + st.staleRefused, 0),
  eligible: sourceRows.reduce((sum, st) => sum + st.eligible, 0),
  drafts: drafts.length,
  refused: sourceRows.reduce((sum, st) => sum + st.refused, 0),
  networkRequests: sourceRows.reduce((sum, st) => sum + st.networkRequests, 0),
  freshTarget: 200,
  freshTargetMet: sourceRows.reduce((sum, st) => sum + st.newJobs, 0) >= 200
};
const refusalReasons = refusalAggregate();
const rhythmInfo = {
  minMinutes: RHYTHM.minMinutes, maxMinutes: RHYTHM.maxMinutes,
  targetPassesPerHour: passesPerHourRange(), nextPassAt: nextRunAt,
  delayMinutes, randomized: true
};

const today = {
  schema: 'income-engine/proposals-v1',
  generatedAt: nowIso,
  state: 'draft_you_send',
  headline: 'Draft only. You send it.',
  note: 'No proposal was sent. Open the job link, review the draft, and send it yourself.',
  rhythm: rhythmInfo,
  totals,
  refusalReasons,
  sources: sourceRows,
  drafts
};

const summary = {
  schema: 'income-engine/live-run-v1',
  generatedAt: nowIso,
  state: 'draft_you_send',
  rhythm: rhythmInfo,
  totals,
  refusalReasons,
  sources: sourceRows.map((st) => ({
    id: st.id, name: st.name, seen: st.seen, rawItems: st.rawItems,
    duplicatesWithinSource: st.duplicatesWithinSource, newJobs: st.newJobs,
    ledgerDuplicates: st.ledgerDuplicates, dedupeReasons: st.dedupeReasons,
    staleRefused: st.staleRefused, eligible: st.eligible, drafts: st.drafts,
    refused: st.refused, refusalReasons: st.refusalReasons,
    networkRequests: st.networkRequests, downloaded: st.downloaded, cached: st.cached,
    errors: st.errors
  })),
  drafts: drafts.map((d) => ({
    id: d.id, rank: d.rank, jobId: d.jobId, source: d.source, sourceName: d.sourceName,
    title: d.title, company: d.company, url: d.url, score: d.score, serviceId: d.serviceId,
    price: d.price, delivery: d.delivery, wordCount: d.wordCount,
    state: d.state, liveSendAllowed: false
  }))
};

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}
writeJson(proposalsFile, today);
writeJson(summaryFile, summary);

const output = {
  now: nowIso,
  state: today.state,
  totals,
  nextPassAt: rhythmInfo.nextPassAt,
  sources: sourceRows.map((st) => ({ id: st.id, seen: st.seen, newJobs: st.newJobs, drafts: st.drafts, refused: st.refused, errors: st.errors.length })),
  drafts: drafts.map((d) => ({ rank: d.rank, score: d.score, source: d.source, service: d.serviceId, price: d.price, title: d.title })),
  refusalReasons,
  files: { proposals: path.relative(repoRoot, proposalsFile), summary: path.relative(repoRoot, summaryFile) }
};
console.log(JSON.stringify(output, null, 2));
if (totals.newJobs < totals.freshTarget) {
  console.error(`Fresh target not met: ${totals.newJobs} new jobs, need ${totals.freshTarget}.`);
  process.exitCode = 1;
}
