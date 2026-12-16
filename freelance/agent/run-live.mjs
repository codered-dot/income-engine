#!/usr/bin/env node
// Stage 3 live pass plus Stage 4 autopilot: read public feeds, dedupe against
// the ledger, apply the quality gate (36 hours, not closed, quote, one question,
// no internal names, price floor), score, price, pick at most 5 drafts per day
// across all sources best-scored first, write data/proposals/today.json and keep
// the previous file in data/proposals/archive/YYYY-MM-DD.json.
// No login, no outbound send, no profile edit. A person sends every draft.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SOURCES, LIVE_SOURCE_IDS, GLOBAL_DRAFT_CAP, DRAFT_MAX_AGE_HOURS } from './config/sources.mjs';
import { SERVICES, POLICY_VERSION } from './config/services.mjs';
import { scoreJob } from './lib/scorer.mjs';
import { priceJob } from './lib/pricer.mjs';
import { generateProposal, checkProposal, extractQuote } from './lib/proposal.mjs';
import { evaluateDraftGate } from './lib/compliance.mjs';
import { checkCaps, capWindows } from './lib/caps.mjs';
import { Ledger, jobIdFor } from './lib/ledger.mjs';
import { collectSource, freshnessRefusal, draftFreshnessRefusal } from './lib/live-ingest.mjs';
import { RHYTHM, nextPassDelayMs, passesPerHourRange } from './lib/rhythm.mjs';
import { archiveExistingToday } from './lib/archive.mjs';
import { outcomeSummary } from './lib/outcomes.mjs';
import { buildDigest } from './lib/digest.mjs';
import { remainingGlobalDrafts, sortDraftCandidates } from './lib/draft-policy.mjs';
import { classifyRefusal, emptyCodeCounts, buildRefusalBreakdown } from './lib/refusals.mjs';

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
const refusalsFile = path.resolve(repoRoot, argValue('--refusals-out', 'data/proposals/refusals.json'));
const autopilot = boolFlag('autopilot');
const forceRhythm = boolFlag('force-rhythm') || autopilot;

const ledger = new Ledger(stateDir, { seedDir });

function sourceTemplate(source) {
  return {
    id: source.id, name: source.name, homepage: source.homepage, kind: source.kind,
    termsNote: source.termsNote, requestBudget: source.requestBudget, draftCap: source.draftCap,
    seen: 0, rawItems: 0, duplicatesWithinSource: 0, newJobs: 0, ledgerDuplicates: 0,
    dedupeReasons: {}, staleRefused: 0, rechecked: 0, eligible: 0, drafts: 0, refused: 0,
    refusalReasons: {}, refusedByCode: emptyCodeCounts(), networkRequests: 0, downloaded: 0, cached: 0, errors: []
  };
}

function sortedObject(obj) {
  return Object.fromEntries(Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

// Randomised rhythm gate: one pass is one batch, next pass is 5-10 minutes later.
// Autopilot runs from a schedule, so it bypasses this short rhythm window.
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
  delayMinutes, nextPassAt: nextRunAt, forced: forceRhythm, autopilot
}, nowIso);

const stats = Object.fromEntries(LIVE_SOURCE_IDS.map((id) => [id, sourceTemplate(LIVE_SOURCES[id])]));
const candidates = [];
const fitSubReasons = {};

// Keep today's already-drafted jobs while the UTC day is the same, so the daily
// digest stays at the cap instead of shrinking on a second run.
let existingToday = null;
try {
  if (fs.existsSync(proposalsFile)) existingToday = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
} catch { /* ignore a bad old file; the archive step preserves it */ }
const sameDayBase = existingToday && String(existingToday.generatedAt || '').slice(0, 10) === nowIso.slice(0, 10)
  ? (Array.isArray(existingToday.drafts) ? existingToday.drafts : [])
  : [];
const baseDraftJobIds = new Set(sameDayBase.map((draft) => draft.jobId).filter(Boolean));
const drafts = [...sameDayBase];

function refusalAggregate() {
  const all = {};
  for (const st of Object.values(stats)) {
    for (const [reason, count] of Object.entries(st.refusalReasons)) all[reason] = (all[reason] || 0) + count;
  }
  return sortedObject(all);
}

function markRefused(st, stage, reason) {
  st.refused += 1;
  st.refusalReasons[reason] = (st.refusalReasons[reason] || 0) + 1;
  const code = classifyRefusal({ stage, reason });
  st.refusedByCode[code] = (st.refusedByCode[code] || 0) + 1;
  return code;
}

function refuseJob(sourceId, job, jobId, stage, reason, extra = {}) {
  const st = stats[sourceId];
  markRefused(st, stage, reason);
  ledger.updateJob(jobId, {
    status: stage === 'price' ? 'refused_price' : stage === 'gate' ? 'refused_gate' : stage === 'cap' ? 'refused_cap' : stage === 'score' ? 'rejected' : 'refused_quality',
    score: extra.score ?? null, serviceId: extra.serviceId ?? null, price: extra.price ?? null, reason,
    policyVersion: POLICY_VERSION
  }, nowIso);
  ledger.refuse({
    jobId, platform: sourceId, source: sourceId, stage, reason,
    title: job?.title || null, url: job?.url || null, publishedAt: job?.publishedAt || null,
    ...extra
  }, nowIso);
}

for (const sourceId of LIVE_SOURCE_IDS) {
  const source = LIVE_SOURCES[sourceId];
  const st = stats[sourceId];
  const sinceDay = new Date(nowDate.getTime() - 86400000).toISOString();
  const usedToday = ledger.countActions({ platform: sourceId, type: 'source_fetch', since: sinceDay });
  if (usedToday >= source.requestBudget.perDay) {
    markRefused(st, 'ingest', 'source_daily_request_budget_exhausted');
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
      markRefused(st, 'ingest', stale);
      ledger.refuse({
        stage: 'ingest', platform: sourceId, source: sourceId, jobId: jobIdFor(job),
        title: job.title, url: job.url, publishedAt: job.publishedAt || null, reason: stale
      }, nowIso);
      continue;
    }

    // Stage 5: re-check a previously refused live job once when the scorer or
    // service policy changed. Drafted jobs and current-policy refusals stay
    // deduped, so the ledger is kept and no old job is drafted twice.
    let jobId = null;
    const prior = ledger.findExactLiveJob(job);
    if (prior && prior.platform === sourceId) {
      if (prior.status === 'proposal_drafted' || ledger.hasProposal(prior.jobId)) {
        if (baseDraftJobIds.has(prior.jobId)) continue;
        st.ledgerDuplicates += 1;
        st.dedupeReasons.proposal_already_drafted = (st.dedupeReasons.proposal_already_drafted || 0) + 1;
        markRefused(st, 'duplicate', 'proposal_already_drafted');
        ledger.refuse({ stage: 'duplicate', platform: sourceId, source: sourceId, jobId: prior.jobId, title: job.title, url: job.url, reason: 'proposal_already_drafted' }, nowIso);
        continue;
      }
      const priorRefused = String(prior.status || '').startsWith('rejected') || String(prior.status || '').startsWith('refused');
      if (priorRefused && prior.policyVersion !== POLICY_VERSION) {
        jobId = prior.jobId;
        st.rechecked += 1;
      } else {
        st.ledgerDuplicates += 1;
        const dupReason = prior.reason || 'already_seen_current_policy';
        st.dedupeReasons[dupReason] = (st.dedupeReasons[dupReason] || 0) + 1;
        markRefused(st, 'duplicate', dupReason);
        ledger.refuse({ stage: 'duplicate', platform: sourceId, source: sourceId, jobId: prior.jobId, title: job.title, url: job.url, reason: dupReason }, nowIso);
        continue;
      }
    } else {
      // A dry-run seed that was refused (not drafted) must not block the same
      // real live job. Seed rows that already have a proposal still dedupe.
      const seedPrior = ledger.findExactSeedJob(job);
      const ignoreSeed = Boolean(seedPrior && seedPrior.status !== 'proposal_drafted' && !ledger.hasSeedProposal(seedPrior.jobId));
      const seen = ledger.recordJobSeen(job, { now: nowIso, source: sourceId, ignoreSeed });
      if (seen.duplicate) {
        st.ledgerDuplicates += 1;
        st.dedupeReasons[seen.reason] = (st.dedupeReasons[seen.reason] || 0) + 1;
        markRefused(st, 'duplicate', seen.reason);
        ledger.refuse({ stage: 'duplicate', platform: sourceId, source: sourceId, jobId: seen.jobId, title: job.title, url: job.url, reason: seen.reason }, nowIso);
        continue;
      }
      st.newJobs += 1;
      jobId = seen.jobId;
    }

    // Stage 4: kill drafts for jobs older than 36 hours or already closed.
    const tooOldOrClosed = draftFreshnessRefusal(job, nowIso, DRAFT_MAX_AGE_HOURS);
    if (tooOldOrClosed) {
      refuseJob(sourceId, job, jobId, 'quality', tooOldOrClosed);
      continue;
    }

    const score = scoreJob(job);
    if (score.status !== 'eligible') {
      const rawReasons = Array.isArray(score.reasons) && score.reasons.length ? score.reasons : [score.reason || 'scorer_rejected'];
      const reasons = rawReasons.map((r) => (/^low fit score/i.test(r) ? 'low fit score (below 65)' : r));
      st.refused += 1;
      const code = classifyRefusal({ stage: 'score' });
      st.refusedByCode[code] = (st.refusedByCode[code] || 0) + 1;
      for (const reason of reasons) {
        st.refusalReasons[reason] = (st.refusalReasons[reason] || 0) + 1;
        const key = /^low fit score/i.test(reason) ? 'low fit score (below 65)' : reason;
        fitSubReasons[key] = (fitSubReasons[key] || 0) + 1;
      }
      ledger.updateJob(jobId, { status: 'rejected', score: score.score, serviceId: score.serviceId, reasons, policyVersion: POLICY_VERSION }, nowIso);
      ledger.refuse({
        stage: 'score', platform: sourceId, source: sourceId, jobId, title: job.title, url: job.url,
        score: score.score, serviceId: score.serviceId, reason: reasons.join('; '), reasons
      }, nowIso);
      continue;
    }
    st.eligible += 1;
    const service = SERVICES[score.serviceId];
    if (!service) {
      refuseJob(sourceId, job, jobId, 'score', 'no_service_handler', { score: score.score, serviceId: score.serviceId });
      continue;
    }

    const price = priceJob(job, score.serviceId);
    if (price.refused) {
      refuseJob(sourceId, job, jobId, 'price', price.reason, {
        floor: price.floor, budgetMaxEur: price.budgetMaxEur || null, score: score.score, serviceId: score.serviceId
      });
      continue;
    }

    if (!gate.allowedDraft) {
      refuseJob(sourceId, job, jobId, 'gate', gate.reason, { score: score.score, serviceId: score.serviceId, price: price.formatted });
      continue;
    }

    job.quote = extractQuote(job, service);
    const proposal = generateProposal(job, score.serviceId, price);
    const check = checkProposal(proposal, job, price);
    if (!check.ok) {
      refuseJob(sourceId, job, jobId, 'proposal_check', 'proposal_check_failed', {
        detail: check.errors.join('; '), errors: check.errors, score: score.score, serviceId: score.serviceId
      });
      continue;
    }

    candidates.push({
      jobId, sourceId, source, job, score, price, gate, service, proposal, check
    });
  }
}

// Stage 4: at most 5 drafts per UTC day across all sources, best-scored first.
const dayStart = capWindows(nowIso).dayStart;
let draftedToday = ledger.countActions({ type: 'proposal_drafted', since: dayStart });

for (const cand of sortDraftCandidates(candidates)) {
  const { jobId, sourceId, source, job, score, price, gate, service, proposal, check } = cand;
  const st = stats[sourceId];

  if (remainingGlobalDrafts({ draftedToday }) <= 0) {
    refuseJob(sourceId, job, jobId, 'cap', 'global_daily_cap_reached', {
      detail: `global daily limit ${GLOBAL_DRAFT_CAP.daily} already drafted (${draftedToday})`,
      counts: { draftedToday, remaining: 0 }, caps: { daily: GLOBAL_DRAFT_CAP.daily },
      score: score.score, serviceId: score.serviceId, price: price.formatted
    });
    continue;
  }

  const capCheck = checkCaps({ platform: sourceId, ledger, now: nowIso, enforceMinInterval: false });
  if (!capCheck.allowed) {
    refuseJob(sourceId, job, jobId, 'cap', capCheck.reason, {
      detail: capCheck.detail || null, counts: capCheck.counts || null, caps: capCheck.caps || null,
      score: score.score, serviceId: score.serviceId, price: price.formatted
    });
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
  if (recorded.duplicate) continue;

  st.drafts += 1;
  draftedToday += 1;
  ledger.updateJob(jobId, {
    status: 'proposal_drafted', score: score.score, serviceId: score.serviceId,
    price: price.formatted, channel: gate.draftChannel, reasons: [], policyVersion: POLICY_VERSION
  }, nowIso);
  drafts.push({
    jobId, source: sourceId, sourceName: source.name, sourceHomepage: source.homepage,
    title: job.title, company: job.company || null, url: job.url,
    publishedAt: job.publishedAt || null,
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

drafts.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
drafts.forEach((draft, index) => { draft.rank = index + 1; draft.id = `D${String(index + 1).padStart(2, '0')}`; });
for (const st of Object.values(stats)) {
  st.drafts = drafts.filter((draft) => draft.source === st.id).length;
  if (st.drafts > st.eligible) st.eligible = st.drafts;
}

const outcomeMarks = ledger.outcomeMarks();
const outcomes = outcomeSummary(outcomeMarks);

const sourceRows = LIVE_SOURCE_IDS.map((id) => {
  const st = stats[id];
  return { ...st, refusalReasons: sortedObject(st.refusalReasons), dedupeReasons: sortedObject(st.dedupeReasons), refusedByCode: { ...st.refusedByCode } };
});
const totals = {
  sources: LIVE_SOURCE_IDS.length,
  seen: sourceRows.reduce((sum, st) => sum + st.seen, 0),
  rawItems: sourceRows.reduce((sum, st) => sum + st.rawItems, 0),
  duplicatesWithinSource: sourceRows.reduce((sum, st) => sum + st.duplicatesWithinSource, 0),
  newJobs: sourceRows.reduce((sum, st) => sum + st.newJobs, 0),
  ledgerDuplicates: sourceRows.reduce((sum, st) => sum + st.ledgerDuplicates, 0),
  staleRefused: sourceRows.reduce((sum, st) => sum + st.staleRefused, 0),
  rechecked: sourceRows.reduce((sum, st) => sum + st.rechecked, 0),
  eligible: sourceRows.reduce((sum, st) => sum + st.eligible, 0),
  drafts: drafts.length,
  refused: sourceRows.reduce((sum, st) => sum + st.refused, 0),
  networkRequests: sourceRows.reduce((sum, st) => sum + st.networkRequests, 0),
  freshTarget: 200,
  freshTargetMet: sourceRows.reduce((sum, st) => sum + st.newJobs, 0) >= 200,
  globalDraftCap: GLOBAL_DRAFT_CAP.daily,
  draftMaxAgeHours: DRAFT_MAX_AGE_HOURS
};
const refusalReasons = refusalAggregate();
const historyProposalsBySource = {};
for (const proposalRow of ledger.proposals()) {
  for (const key of [proposalRow.source, proposalRow.platform]) {
    if (key) historyProposalsBySource[key] = (historyProposalsBySource[key] || 0) + 1;
  }
}
const refusalBreakdown = buildRefusalBreakdown({
  generatedAt: nowIso, date: nowIso.slice(0, 10), totals, sourceRows,
  fitSubReasons, historyProposalsBySource
});
const rhythmInfo = {
  minMinutes: RHYTHM.minMinutes, maxMinutes: RHYTHM.maxMinutes,
  targetPassesPerHour: passesPerHourRange(), nextPassAt: nextRunAt,
  delayMinutes, randomized: true
};
const digest = buildDigest({ generatedAt: nowIso, totals, drafts, outcomeMarks, refusalBreakdown });

const today = {
  schema: 'income-engine/proposals-v1',
  generatedAt: nowIso,
  state: 'draft_you_send',
  headline: 'Draft only. You send it.',
  note: 'No proposal was sent. Open the job link, review the draft, and send it yourself.',
  rhythm: rhythmInfo,
  digest,
  totals,
  outcomes,
  refusalReasons,
  refusals: refusalBreakdown,
  sources: sourceRows,
  drafts
};

const summary = {
  schema: 'income-engine/live-run-v1',
  generatedAt: nowIso,
  state: 'draft_you_send',
  rhythm: rhythmInfo,
  digest,
  totals,
  outcomes: {
    sent: outcomes.sent, won: outcomes.won, lost: outcomes.lost,
    winRate: outcomes.winRate, averagePrice: outcomes.averagePrice
  },
  refusalReasons,
  refusals: refusalBreakdown,
  sources: sourceRows.map((st) => ({
    id: st.id, name: st.name, seen: st.seen, rawItems: st.rawItems,
    duplicatesWithinSource: st.duplicatesWithinSource, newJobs: st.newJobs,
    ledgerDuplicates: st.ledgerDuplicates, dedupeReasons: st.dedupeReasons,
    staleRefused: st.staleRefused, rechecked: st.rechecked, eligible: st.eligible, drafts: st.drafts,
    refused: st.refused, refusedByCode: st.refusedByCode, refusalReasons: st.refusalReasons,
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

// Preserve the previous today.json under data/proposals/archive/YYYY-MM-DD.json.
const archived = archiveExistingToday({ proposalsFile, now: nowIso });
writeJson(proposalsFile, today);
writeJson(refusalsFile, refusalBreakdown);
writeJson(summaryFile, summary);

const output = {
  now: nowIso,
  state: today.state,
  autopilot,
  archivedTo: archived ? path.relative(repoRoot, archived) : null,
  totals,
  digest,
  outcomes: {
    sent: outcomes.sent, won: outcomes.won, lost: outcomes.lost,
    winRate: outcomes.winRate, averagePrice: outcomes.averagePrice
  },
  nextPassAt: rhythmInfo.nextPassAt,
  sources: sourceRows.map((st) => ({ id: st.id, seen: st.seen, newJobs: st.newJobs, drafts: st.drafts, refused: st.refused, errors: st.errors.length })),
  drafts: drafts.map((d) => ({ rank: d.rank, id: d.id, score: d.score, source: d.source, service: d.serviceId, price: d.price, title: d.title })),
  refusalReasons,
  refusals: { codes: refusalBreakdown.byCode, topFitSubReasons: refusalBreakdown.topFitSubReasons, unusableSources: refusalBreakdown.unusableSources },
  files: { proposals: path.relative(repoRoot, proposalsFile), refusals: path.relative(repoRoot, refusalsFile), summary: path.relative(repoRoot, summaryFile) }
};
console.log(JSON.stringify(output, null, 2));
if (totals.newJobs < totals.freshTarget) {
  if (autopilot) console.error(`Autopilot: fresh target not met (${totals.newJobs} < ${totals.freshTarget}); continuing.`);
  else {
    console.error(`Fresh target not met: ${totals.newJobs} new jobs, need ${totals.freshTarget}.`);
    process.exitCode = 1;
  }
}
