#!/usr/bin/env node
// Stage 7 live pass: read public feeds (plus the owner's logged-in freelancermap
// session when configured), keep per-source health, score, pick the tier that
// fits the stated budget, quote in the listing currency, write proposals with
// a next-tier line, pick up to 5 drafts with tier and source variety, add a
// send-ready pack and keep the ledger. No outbound send, no profile edit.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LIVE_SOURCES, LIVE_SOURCE_IDS, GLOBAL_DRAFT_CAP, DRAFT_MAX_AGE_HOURS, UNAVAILABLE_SOURCES, REFUSED_SOURCES
} from './config/sources.mjs';
import { PAYMENT_LINE_EN, PAYMENT_LINE_DE } from './config/payments.mjs';
import { projectListingFilter, stackRefusal } from './lib/listing-policy.mjs';
import { SERVICES, POLICY_VERSION } from './config/services.mjs';
import { scoreJob, detectLanguage } from './lib/scorer.mjs';
import { priceJob } from './lib/pricer.mjs';
import { generateProposal, checkProposal, extractQuote } from './lib/proposal.mjs';
import { evaluateDraftGate } from './lib/compliance.mjs';
import { checkCaps } from './lib/caps.mjs';
import { Ledger, jobIdFor } from './lib/ledger.mjs';
import { collectSource, freshnessRefusal, draftFreshnessRefusal } from './lib/live-ingest.mjs';
import {
  loadSourceHealth, saveSourceHealth, ensureSourceHealthEntry, recordSourceRun, refreshDeadFlags, isSourceDead
} from './lib/source-health.mjs';
import { RHYTHM, nextPassDelayMs, passesPerHourRange } from './lib/rhythm.mjs';
import { archiveExistingToday } from './lib/archive.mjs';
import { outcomeSummary } from './lib/outcomes.mjs';
import { buildDigest } from './lib/digest.mjs';
import { sortDraftCandidates } from './lib/draft-policy.mjs';
import { classifyRefusal, emptyCodeCounts, buildRefusalBreakdown } from './lib/refusals.mjs';
import { loadSentRecords, loadQueueRecords, findQueueRecord, findSentRecord, sendPolicyFor, SEND_TARGET_DAILY } from './lib/send.mjs';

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

const hasExplicitNow = args.includes('--now');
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
const rebuildToday = boolFlag('rebuild-today');

const ledger = new Ledger(stateDir, { seedDir });
const sentRoot = path.join(repoRoot, 'freelance', 'sent');
const confirmedSentRecords = loadSentRecords(sentRoot);
const queuedSendRecords = loadQueueRecords(path.join(sentRoot, 'queue'));

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

function normalizeTodayDraft(draft) {
  // A proposal already sent and confirmed by the platform is locked: never edit,
  // rewrite or remove it on a later pass. The send record under freelance/sent/
  // is the authority.
  if (draft && findSentRecord(draft, confirmedSentRecords)) return draft;
  // A manual-safe queue draft is also locked: keep the exact text untouched and
  // carry the rule/queue metadata so the human hand sees the same send.
  const queued = draft && findQueueRecord(draft, queuedSendRecords);
  if (queued) {
    return {
      ...draft,
      sendDisposition: 'awaiting_human_hand',
      queueRecord: path.relative(repoRoot, path.join(sentRoot, 'queue', queued.queueFile)).replace(/\\/g, '/'),
      queueRule: queued.rule || null,
      queuedAt: queued.queuedAt
    };
  }
  if (draft && draft.sendDisposition === 'awaiting_human_hand') return draft;
  if (!draft || !draft.jobId || !LIVE_SOURCE_IDS.includes(draft.source)) return null;
  if (!SERVICES[draft.serviceId]) return null;
  const expectedPayment = draft.language === 'de' ? PAYMENT_LINE_DE : PAYMENT_LINE_EN;
  const checkJob = {
    title: draft.title, description: draft.quote || '', platform: draft.source,
    budget: { currency: draft.currency, min: draft.amountLocal, max: draft.amountLocal, basis: 'fixed' }
  };
  if (!projectListingFilter(checkJob).ok) return null;
  if (stackRefusal(checkJob, draft.serviceId)) return null;
  if (scoreJob(checkJob).status !== 'eligible') return null;
  let proposal = String(draft.proposal || '').trim();
  if (!proposal.endsWith(expectedPayment)) {
    // An older draft that still matches the client's stack gets the new
    // payment line. A stack mismatch is dropped so the live pass logs it.
    proposal = `${proposal}\n\n${expectedPayment}`;
  }
  return { ...draft, proposal };
}

function buildTodayFunnel({ drafts, sameDayManualQueue, existingToday, sameDay, effectiveNowIso }) {
  const sentDraftCount = drafts.filter((draft) => findSentRecord(draft, confirmedSentRecords)).length;
  const awaitingInDrafts = drafts.filter((draft) => draft.sendDisposition === 'awaiting_human_hand');
  const byPlatform = (records) => Object.fromEntries(
    Object.entries(
      records.reduce((acc, rec) => {
        const key = rec.platform || rec.source;
        if (key) acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {})
    ).sort((a, b) => a[0].localeCompare(b[0]))
  );
  const sentByPlatform = byPlatform(confirmedSentRecords);
  const queuedByPlatform = byPlatform(queuedSendRecords);
  const sendAudit = (sameDay && existingToday?.sendAudit && Array.isArray(existingToday.sendAudit.queued))
    ? existingToday.sendAudit
    : {
        at: effectiveNowIso,
        sent: [],
        refused: [],
        failed: [],
        skipped: [],
        failureLog: `freelance/sent/failures/${effectiveNowIso.slice(0, 10)}.jsonl`,
        queued: []
      };
  const queuedForHumanThisPass = sendAudit.queued.length;
  const platformList = [...drafts, ...sameDayManualQueue].map((draft) => draft.source);
  const sendFunnel = {
    targetPerRun: SEND_TARGET_DAILY,
    draftsInToday: drafts.length,
    draftsReady: drafts.length,
    alreadySentInToday: sentDraftCount,
    awaitingHumanHand: awaitingInDrafts.length,
    awaitingSendRail: Math.max(0, drafts.length - sentDraftCount - awaitingInDrafts.length),
    queuedForHumanThisPass,
    confirmedSentRecords: confirmedSentRecords.length,
    confirmedByPlatform: sentByPlatform,
    sentByPlatform,
    queuedByPlatform,
    sendablePlatforms: [...new Set(platformList.filter((id) => sendPolicyFor(id).autoSendSupported))],
    manualOnlyPlatforms: [...new Set(platformList.filter((id) => !sendPolicyFor(id).autoSendSupported && sendPolicyFor(id).manualQueueAllowed))],
    automationBlockedPlatforms: [...new Set(platformList.filter((id) => !sendPolicyFor(id).autoSendSupported && sendPolicyFor(id).manualQueueAllowed))]
  };
  return { sendFunnel, sendAudit };
}

if (rebuildToday) {
  if (!fs.existsSync(proposalsFile)) {
    throw new Error(`--rebuild-today requires existing proposals file: ${proposalsFile}`);
  }
  const existingToday = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
  const effectiveNowIso = hasExplicitNow ? nowIso : (existingToday.generatedAt || nowIso);
  const drafts = (Array.isArray(existingToday.drafts) ? existingToday.drafts : [])
    .map(normalizeTodayDraft)
    .filter(Boolean);
  const manualQueue = (Array.isArray(existingToday.manualQueue) ? existingToday.manualQueue : [])
    .map((draft) => {
      const queued = findQueueRecord(draft, queuedSendRecords);
      if (!queued) return null;
      return {
        ...draft,
        sendDisposition: 'awaiting_human_hand',
        queueRecord: path.relative(repoRoot, path.join(sentRoot, 'queue', queued.queueFile)).replace(/\\/g, '/'),
        queueRule: queued.rule || null,
        queuedAt: queued.queuedAt
      };
    })
    .filter(Boolean);
  const outcomeMarks = ledger.outcomeMarks();
  const outcomes = outcomeSummary(outcomeMarks);
  const totals = { ...(existingToday.totals || {}), drafts: drafts.length };
  const digest = buildDigest({
    generatedAt: effectiveNowIso,
    totals,
    drafts,
    outcomeMarks,
    refusalBreakdown: existingToday.refusals || existingToday.digest?.refusals || null,
    sourceRows: existingToday.sources || existingToday.digest?.sourceTable || [],
    unavailableSources: existingToday.unavailableSources || UNAVAILABLE_SOURCES,
    refusedSources: existingToday.refusedSources || REFUSED_SOURCES
  });
  const sameDay = String(existingToday.generatedAt || '').slice(0, 10) === effectiveNowIso.slice(0, 10);
  const { sendFunnel, sendAudit } = buildTodayFunnel({
    drafts, sameDayManualQueue: manualQueue, existingToday, sameDay, effectiveNowIso
  });
  const rebuiltToday = {
    ...existingToday,
    generatedAt: effectiveNowIso,
    sendFunnel,
    sendAudit,
    digest,
    totals,
    outcomes,
    drafts,
    manualQueue
  };
  writeJson(proposalsFile, rebuiltToday);
  if (fs.existsSync(summaryFile)) {
    const existingSummary = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
    writeJson(summaryFile, {
      ...existingSummary,
      generatedAt: effectiveNowIso,
      sendFunnel,
      sendAudit,
      digest,
      totals,
      outcomes: {
        new: outcomes.new, sent: outcomes.sent, replied: outcomes.replied, won: outcomes.won, lost: outcomes.lost,
        winRate: outcomes.winRate, winRatePercent: outcomes.winRatePercent,
        revenueWonEur: outcomes.revenueWonEur, pipelineValueEur: outcomes.pipelineValueEur,
        averagePrice: outcomes.averagePrice
      }
    });
  }
  console.log(JSON.stringify({
    rebuiltToday: true,
    generatedAt: effectiveNowIso,
    proposals: path.relative(repoRoot, proposalsFile),
    sendFunnel,
    sendAuditQueued: sendAudit.queued.length
  }, null, 2));
  process.exit(0);
}

function sourceTemplate(source) {
  return {
    id: source.id, name: source.name, homepage: source.homepage, kind: source.kind,
    termsNote: source.termsNote, requestBudget: source.requestBudget, draftCap: source.draftCap,
    seen: 0, rawItems: 0, duplicatesWithinSource: 0, newJobs: 0, ledgerDuplicates: 0,
    dedupeReasons: {}, staleRefused: 0, rechecked: 0, eligible: 0, drafts: 0, refused: 0,
    refusalReasons: {}, refusedByCode: emptyCodeCounts(), networkRequests: 0, downloaded: 0, cached: 0, errors: [],
    priorDraftedDuplicates: 0,
    status: 'active', dead: false, dropped: false, droppedAt: null, dropReason: null,
    lastFetchAt: null, lastJobAt: null, runs: 0, consecutiveEmptyRuns: 0, lastError: null
  };
}

function applyHealth(st, h) {
  if (!h) return;
  st.status = h.dropped ? 'dropped' : (h.dead || isSourceDead(h, nowIso) ? 'dead' : 'active');
  st.dead = Boolean(!h.dropped && (h.dead || isSourceDead(h, nowIso)));
  st.dropped = Boolean(h.dropped);
  st.droppedAt = h.droppedAt || null;
  st.dropReason = h.dropReason || null;
  st.lastFetchAt = h.lastFetchAt || null;
  st.lastJobAt = h.lastJobAt || null;
  st.runs = Number(h.runs || 0);
  st.consecutiveEmptyRuns = Number(h.consecutiveEmptyRuns || 0);
  st.lastError = h.lastError || null;
}

function sortedObject(obj) {
  return Object.fromEntries(Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

function sendPackFor(draft) {
  const platform = draft.sourceName || draft.source || 'Public job source';
  const language = draft.language === 'de' ? 'German' : 'English';
  return [
    `SEND-READY PACK — ${draft.id ? `${draft.id} · ` : ''}${platform}`,
    `Job: ${draft.title || ''}`,
    `URL: ${draft.url || ''}`,
    `Price: ${draft.price || ''}${draft.currency && draft.currency !== 'EUR' && draft.amountEur != null ? ` (€${draft.amountEur} EUR)` : ''}`,
    `Tier: ${draft.tierName || draft.tier || '—'}`,
    `Currency: ${draft.currency || '—'}`,
    `Platform: ${platform}`,
    `Delivery: ${draft.delivery || '—'}`,
    `Language: ${language}`,
    '--- PROPOSAL (copy everything below this line) ---',
    draft.proposal || '',
    '--- END PROPOSAL ---',
    'The autonomous rail sends only through a legal logged-in path after fit, quality, dedupe and cap checks. Sent proposals are locked and never resent.'
  ].join('\n');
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
const sourceHealth = loadSourceHealth(stateDir, nowIso);
for (const id of LIVE_SOURCE_IDS) ensureSourceHealthEntry(sourceHealth, id, nowIso);
refreshDeadFlags(sourceHealth, nowIso);
const candidates = [];
const fitSubReasons = {};

// Keep today's already-drafted jobs as candidates while the UTC day is the same.
// Stage 6 re-selects the active set for source diversity instead of freezing
// five drafts from one source for the whole day.
let existingToday = null;
try {
  if (fs.existsSync(proposalsFile)) existingToday = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
} catch { /* ignore a bad old file; the archive step preserves it */ }
// Stage 8: carry only drafts that still pass today's source/policy rules. A
// draft from a dropped source (arbeitnow) or an older draft without the
// payment-line ending is not carried forward; it gets re-evaluated or logged.
const sameDay = existingToday && String(existingToday.generatedAt || '').slice(0, 10) === nowIso.slice(0, 10);
const sameDayBase = sameDay
  ? (Array.isArray(existingToday.drafts) ? existingToday.drafts : []).map(normalizeTodayDraft).filter(Boolean)
  : [];
const sameDayManualQueue = sameDay
  ? (Array.isArray(existingToday.manualQueue) ? existingToday.manualQueue : [])
    .map((draft) => {
      const queued = findQueueRecord(draft, queuedSendRecords);
      if (!queued) return null;
      return {
        ...draft,
        sendDisposition: 'awaiting_human_hand',
        queueRecord: path.relative(repoRoot, path.join(sentRoot, 'queue', queued.queueFile)).replace(/\\/g, '/'),
        queueRule: queued.rule || null,
        queuedAt: queued.queuedAt
      };
    })
    .filter(Boolean)
  : [];
const baseDraftJobIds = new Set(sameDayBase.map((draft) => draft.jobId).filter(Boolean));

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
    status: stage === 'price' ? 'refused_price' : stage === 'gate' ? 'refused_gate' : stage === 'cap' ? 'refused_cap' : (stage === 'score' || stage === 'filter') ? 'rejected' : 'refused_quality',
    score: extra.score ?? null, serviceId: extra.serviceId ?? null, price: extra.price ?? null,
    reason, refusalCode: extra.refusalCode || null, policyVersion: POLICY_VERSION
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
  const healthEntry = ensureSourceHealthEntry(sourceHealth, sourceId, nowIso);
  if (healthEntry.dropped) {
    applyHealth(st, healthEntry);
    continue;
  }
  const sinceDay = new Date(nowDate.getTime() - 86400000).toISOString();
  const usedToday = ledger.countActions({ platform: sourceId, type: 'source_fetch', since: sinceDay });
  if (usedToday >= source.requestBudget.perDay) {
    markRefused(st, 'ingest', 'source_daily_request_budget_exhausted');
    ledger.refuse({ stage: 'ingest', platform: sourceId, source: sourceId, reason: 'source_daily_request_budget_exhausted', usedToday, perDay: source.requestBudget.perDay }, nowIso);
    applyHealth(st, healthEntry);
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
  const sendPolicy = sendPolicyFor(sourceId);
  let usableCandidates = 0;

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

    let jobId = null;
    const prior = ledger.findExactLiveJob(job);
    if (prior && prior.platform === sourceId) {
      if (prior.status === 'proposal_drafted' || ledger.hasProposal(prior.jobId)) {
        if (baseDraftJobIds.has(prior.jobId)) {
          st.priorDraftedDuplicates += 1;
          continue;
        }
        // Stage 8: a prior draft that was removed from today.json is re-checked
        // once under current policy, so a stack mismatch is logged explicitly.
        const priorListing = projectListingFilter(job);
        if (!priorListing.ok) {
          markRefused(st, 'filter', priorListing.code);
          ledger.updateJob(prior.jobId, { status: 'rejected', refusalCode: priorListing.code, reason: priorListing.reason, policyVersion: POLICY_VERSION }, nowIso);
          ledger.refuse({ stage: 'filter', platform: sourceId, source: sourceId, jobId: prior.jobId, title: job.title, url: job.url, reason: priorListing.code, detail: priorListing.reason, refusalCode: priorListing.code, filter: priorListing }, nowIso);
          continue;
        }
        const priorScore = scoreJob(job);
        if (priorScore.status !== 'eligible') {
          const priorReasons = Array.isArray(priorScore.reasons) && priorScore.reasons.length ? priorScore.reasons : ['scorer_rejected'];
          markRefused(st, 'score', priorReasons.join('; '));
          for (const reason of priorReasons) { st.refusalReasons[reason] = (st.refusalReasons[reason] || 0) + 1; }
          fitSubReasons[priorScore.refusalCode || priorReasons[0]] = (fitSubReasons[priorScore.refusalCode || priorReasons[0]] || 0) + 1;
          ledger.updateJob(prior.jobId, { status: 'rejected', score: priorScore.score, serviceId: priorScore.serviceId, reasons: priorReasons, refusalCode: priorScore.refusalCode || null, policyVersion: POLICY_VERSION }, nowIso);
          ledger.refuse({ stage: 'score', platform: sourceId, source: sourceId, jobId: prior.jobId, title: job.title, url: job.url, score: priorScore.score, serviceId: priorScore.serviceId, reason: priorReasons.join('; '), reasons: priorReasons, refusalCode: priorScore.refusalCode || null }, nowIso);
          continue;
        }
        st.ledgerDuplicates += 1;
        st.priorDraftedDuplicates += 1;
        st.dedupeReasons.proposal_already_drafted = (st.dedupeReasons.proposal_already_drafted || 0) + 1;
        markRefused(st, 'duplicate', 'proposal_already_drafted');
        ledger.refuse({ stage: 'duplicate', platform: sourceId, source: sourceId, jobId: prior.jobId, title: job.title, url: job.url, reason: 'proposal_already_drafted' }, nowIso);
        continue;
      }
      const priorRefused = String(prior.status || '').startsWith('rejected') || String(prior.status || '').startsWith('refused');
      const capRecheck = prior.status === 'refused_cap' && prior.reason === 'global_daily_cap_reached';
      if (priorRefused && (prior.policyVersion !== POLICY_VERSION || capRecheck)) {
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

    const tooOldOrClosed = draftFreshnessRefusal(job, nowIso, DRAFT_MAX_AGE_HOURS);
    if (tooOldOrClosed) {
      refuseJob(sourceId, job, jobId, 'quality', tooOldOrClosed);
      continue;
    }

    const listingCheck = projectListingFilter(job);
    if (!listingCheck.ok) {
      refuseJob(sourceId, job, jobId, 'filter', `${listingCheck.code}: ${listingCheck.reason}`, {
        refusalCode: listingCheck.code, detail: listingCheck.reason, filter: listingCheck
      });
      continue;
    }

    const score = scoreJob(job);
    if (score.status !== 'eligible') {
      const rawReasons = Array.isArray(score.reasons) && score.reasons.length ? score.reasons : [score.reason || 'scorer_rejected'];
      const reasons = rawReasons.map((r) => (/^low fit score/i.test(r) ? 'low fit score (below 65)' : r));
      st.refused += 1;
      const code = classifyRefusal({ stage: 'score', reason: score.refusalCode || '' });
      st.refusedByCode[code] = (st.refusedByCode[code] || 0) + 1;
      for (const reason of reasons) {
        st.refusalReasons[reason] = (st.refusalReasons[reason] || 0) + 1;
        const key = score.refusalCode === 'STACK_NOT_OFFERED' ? 'STACK_NOT_OFFERED' : (/^low fit score/i.test(reason) ? 'low fit score (below 65)' : reason);
        fitSubReasons[key] = (fitSubReasons[key] || 0) + 1;
      }
      ledger.updateJob(jobId, { status: 'rejected', score: score.score, serviceId: score.serviceId, reasons, refusalCode: score.refusalCode || null, policyVersion: POLICY_VERSION }, nowIso);
      ledger.refuse({
        stage: 'score', platform: sourceId, source: sourceId, jobId, title: job.title, url: job.url,
        score: score.score, serviceId: score.serviceId, reason: reasons.join('; '), reasons, refusalCode: score.refusalCode || null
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

    const language = job.language || score.language || detectLanguage(job);
    job.language = language;
    job.quote = extractQuote(job, service);
    const proposal = generateProposal(job, score.serviceId, price);
    const check = checkProposal(proposal, job, price);
    if (!check.ok) {
      refuseJob(sourceId, job, jobId, 'proposal_check', 'proposal_check_failed', {
        detail: check.errors.join('; '), errors: check.errors, score: score.score, serviceId: score.serviceId
      });
      continue;
    }

    usableCandidates += 1;
    candidates.push({
      alreadyDrafted: false,
      jobId, sourceId, source, job, score, price, gate, service, proposal, check, language
    });
  }

  const updatedHealth = recordSourceRun({
    health: sourceHealth, sourceId, nowIso,
    rawItems: st.rawItems, jobsSeen: st.seen,
    usable: usableCandidates + st.priorDraftedDuplicates,
    errors: st.errors
  });
  applyHealth(st, updatedHealth);
}

function baseCandidateFromDraft(draft) {
  const source = LIVE_SOURCES[draft.source] || {
    id: draft.source, name: draft.sourceName || draft.source || 'Public job source',
    homepage: draft.sourceHomepage || null,
    attribution: draft.attribution || '', termsNote: draft.termsNote || ''
  };
  const service = SERVICES[draft.serviceId] || { name: draft.serviceName || draft.serviceId || 'service' };
  return {
    alreadyDrafted: true,
    jobId: draft.jobId,
    sourceId: draft.source,
    source,
    job: {
      title: draft.title, company: draft.company || null, url: draft.url,
      publishedAt: draft.publishedAt || null
    },
    score: { score: Number(draft.score) || 0, serviceId: draft.serviceId, serviceName: draft.serviceName || service.name },
    price: {
      formatted: draft.price, amountEur: draft.amountEur, amountLocal: draft.amountLocal, amountUsd: draft.amountUsd,
      currency: draft.currency, tier: draft.tier, tierName: draft.tierName, nextTierName: draft.nextTierName,
      upsellEn: draft.upsell, upsellDe: draft.upsell,
      deliveryLabel: draft.delivery || null, deliveryDays: null
    },
    service,
    proposal: draft.proposal,
    check: { wordCount: draft.wordCount || String(draft.proposal || '').trim().split(/\s+/).filter(Boolean).length },
    language: draft.language || 'en',
    draft
  };
}

// Stage 7 selection: keep at most 5 active drafts, reserve the best candidate
// from each tier that has supply, then the best from up to three distinct
// sources, then fill by score. This proves small, middle and high drafts when
// the day's supply supports all three.
const candidateByJobId = new Map();
for (const cand of [...sameDayBase.map(baseCandidateFromDraft), ...candidates]) {
  const existing = candidateByJobId.get(cand.jobId);
  if (!existing || (existing.alreadyDrafted && !cand.alreadyDrafted)) candidateByJobId.set(cand.jobId, cand);
}
// Localized boards sometimes post the same role twice (English and German).
// Keep one candidate per role and prefer the German listing when both exist.
function localizedRoleKey(cand) {
  const job = cand.job || {};
  const company = String(job.company || '').trim().toLowerCase();
  const title = String(job.title || '').replace(/\s*[\(|–-].*$/, '').trim().toLowerCase();
  const day = String(job.publishedAt || '').slice(0, 10);
  const serviceId = cand.price?.serviceId || cand.score?.serviceId || '';
  return company && title ? `${cand.sourceId}|${company}|${title}|${serviceId}|${day}` : null;
}
const localizedRoles = new Map();
const uniqueCandidates = [];
for (const cand of candidateByJobId.values()) {
  const key = localizedRoleKey(cand);
  if (!key) { uniqueCandidates.push(cand); continue; }
  const prev = localizedRoles.get(key);
  if (!prev) { localizedRoles.set(key, cand); continue; }
  const scoreGap = (Number(prev.score?.score) || 0) - (Number(cand.score?.score) || 0);
  if (cand.language === 'de' && prev.language !== 'de' && scoreGap <= 10) localizedRoles.set(key, cand);
  else if (cand.language !== 'de' && prev.language === 'de') { /* keep German */ }
  else if (scoreGap < 0) localizedRoles.set(key, cand);
}
uniqueCandidates.push(...localizedRoles.values());
const allCandidates = uniqueCandidates;
const sorted = sortDraftCandidates(allCandidates);
const bestByTier = new Map();
for (const tierId of ['small', 'middle', 'high']) {
  const found = sorted.find((cand) => (cand.price?.tier || 'small') === tierId);
  if (found) bestByTier.set(tierId, found);
}
const bestBySource = new Map();
for (const cand of sorted) {
  const current = bestBySource.get(cand.sourceId);
  if (!current) bestBySource.set(cand.sourceId, cand);
  else if (cand.language === 'de' && current.language !== 'de') bestBySource.set(cand.sourceId, cand);
}
const reserves = [...bestByTier.values(), ...[...bestBySource.values()].slice(0, Math.min(3, bestBySource.size))];
const ordered = [];
const orderedIds = new Set();
for (const cand of [...reserves, ...sorted]) {
  if (orderedIds.has(cand.jobId)) continue;
  orderedIds.add(cand.jobId);
  ordered.push(cand);
}

const handled = new Set();
const drafts = [];
for (const cand of ordered) {
  if (drafts.length >= GLOBAL_DRAFT_CAP.daily) break;
  if (handled.has(cand.jobId)) continue;
  handled.add(cand.jobId);
  const { jobId, sourceId, source, job, score, price, gate, service, proposal, check, language } = cand;
  const st = stats[sourceId];
  if (cand.alreadyDrafted) {
    drafts.push(cand.draft);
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
    price: price.formatted, amountLocal: price.amountLocal, amountEur: price.amountEur, amountUsd: price.amountUsd,
    currency: price.currency, tier: price.tier, tierName: price.tierName, nextTierName: price.nextTierName,
    channel: gate.draftChannel,
    gate: { allowedDraft: true, liveSendAllowed: gate.liveSendAllowed, requiresHuman: gate.requiresHuman, reason: gate.reason },
    sendChannel: gate.liveSendAllowed ? sendPolicy.channel : null,
    wordCount: check.wordCount, language, proposal
  }, nowIso);
  if (recorded.duplicate) continue;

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
    price: price.formatted, amountLocal: price.amountLocal, amountEur: price.amountEur,
    currency: price.currency, tier: price.tier, tierName: price.tierName, nextTierName: price.nextTierName,
    upsell: language === 'de' ? price.upsellDe : price.upsellEn,
    delivery: price.deliveryLabel || null, wordCount: check.wordCount,
    language,
    proposal, quote: job.quote,
    attribution: source.attribution, termsNote: source.termsNote,
    channel: gate.draftChannel,
    state: gate.liveSendAllowed ? 'ready_for_autonomous_send' : 'manual_send_required',
    stateLabel: gate.liveSendAllowed ? 'READY — send rail' : 'MANUAL — platform/session blocker',
    gateReason: gate.reason, liveSendAllowed: gate.liveSendAllowed, requiresHuman: gate.requiresHuman,
    sendChannel: gate.liveSendAllowed ? sendPolicy.channel : null
  });
  st.drafts += 1;
}

for (const cand of ordered) {
  if (handled.has(cand.jobId)) continue;
  if (cand.alreadyDrafted) {
    ledger.action({
      type: 'draft_superseded', jobId: cand.jobId, platform: cand.sourceId, source: cand.sourceId,
      reason: 'replaced_by_higher_fit_or_source_diversity'
    }, nowIso);
    continue;
  }
  handled.add(cand.jobId);
  refuseJob(cand.sourceId, cand.job, cand.jobId, 'cap', 'global_daily_cap_reached', {
    detail: `active daily limit ${GLOBAL_DRAFT_CAP.daily} reached by diversity selection`,
    counts: { activeDrafts: drafts.length, limit: GLOBAL_DRAFT_CAP.daily },
    caps: { daily: GLOBAL_DRAFT_CAP.daily },
    score: cand.score.score, serviceId: cand.score.serviceId, price: cand.price.formatted
  });
}

drafts.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
drafts.forEach((draft, index) => {
  draft.rank = index + 1;
  draft.id = `D${String(index + 1).padStart(2, '0')}`;
  draft.language = draft.language || 'en';
  draft.sendPack = sendPackFor(draft);
});
for (const st of Object.values(stats)) {
  st.drafts = drafts.filter((draft) => draft.source === st.id).length;
  if (st.drafts > st.eligible) st.eligible = st.drafts;
}
refreshDeadFlags(sourceHealth, nowIso);
for (const id of LIVE_SOURCE_IDS) applyHealth(stats[id], sourceHealth.sources[id]);
saveSourceHealth(stateDir, sourceHealth, nowIso);

const outcomeMarks = ledger.outcomeMarks();
const outcomes = outcomeSummary(outcomeMarks);

const sourceRows = LIVE_SOURCE_IDS.map((id) => {
  const st = stats[id];
  return {
    ...st,
    fresh: st.newJobs,
    refusedByCode: { ...st.refusedByCode },
    refusalReasons: sortedObject(st.refusalReasons),
    dedupeReasons: sortedObject(st.dedupeReasons)
  };
});
const totals = {
  sources: LIVE_SOURCE_IDS.length,
  activeSources: sourceRows.filter((st) => st.status === 'active').length,
  deadSources: sourceRows.filter((st) => st.status === 'dead').length,
  droppedSources: sourceRows.filter((st) => st.status === 'dropped').length,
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
  fitSubReasons, historyProposalsBySource, unavailableSources: UNAVAILABLE_SOURCES,
  refusedSources: REFUSED_SOURCES
});
const rhythmInfo = {
  minMinutes: RHYTHM.minMinutes, maxMinutes: RHYTHM.maxMinutes,
  targetPassesPerHour: passesPerHourRange(), nextPassAt: nextRunAt,
  delayMinutes, randomized: true
};
const digest = buildDigest({
  generatedAt: nowIso, totals, drafts, outcomeMarks, refusalBreakdown,
  sourceRows, unavailableSources: UNAVAILABLE_SOURCES, refusedSources: REFUSED_SOURCES
});
const { sendFunnel, sendAudit } = buildTodayFunnel({
  drafts, sameDayManualQueue, existingToday, sameDay, effectiveNowIso: nowIso
});

const today = {
  schema: 'income-engine/proposals-v1',
  generatedAt: nowIso,
  state: 'autonomous_send_rail',
  headline: 'Autonomous send rail. Platform-confirmed sends only.',
  note: 'The rail sends a draft only through a legal logged-in path, after fit, quality, dedupe and cap checks. A draft is marked sent only when the platform confirms it. Sent proposals are locked: never edit or resend; corrections go in the next message.',
  rhythm: rhythmInfo,
  sendFunnel,
  sendAudit,
  digest,
  totals,
  outcomes,
  refusalReasons,
  refusals: refusalBreakdown,
  unavailableSources: UNAVAILABLE_SOURCES,
  refusedSources: REFUSED_SOURCES,
  sourceHealth: { schema: sourceHealth.schema, generatedAt: sourceHealth.generatedAt, sources: sourceHealth.sources },
  sources: sourceRows,
  drafts,
  manualQueue: sameDayManualQueue
};

const summary = {
  schema: 'income-engine/live-run-v1',
  generatedAt: nowIso,
  state: 'autonomous_send_rail',
  sendFunnel,
  sendAudit,
  rhythm: rhythmInfo,
  digest,
  totals,
  outcomes: {
    new: outcomes.new, sent: outcomes.sent, replied: outcomes.replied, won: outcomes.won, lost: outcomes.lost,
    winRate: outcomes.winRate, winRatePercent: outcomes.winRatePercent,
    revenueWonEur: outcomes.revenueWonEur, pipelineValueEur: outcomes.pipelineValueEur,
    averagePrice: outcomes.averagePrice
  },
  refusalReasons,
  refusals: refusalBreakdown,
  unavailableSources: UNAVAILABLE_SOURCES,
  refusedSources: REFUSED_SOURCES,
  sources: sourceRows.map((st) => ({
    id: st.id, name: st.name, status: st.status, dead: st.dead, dropped: st.dropped,
    seen: st.seen, fresh: st.fresh, newJobs: st.newJobs, rawItems: st.rawItems,
    duplicatesWithinSource: st.duplicatesWithinSource, ledgerDuplicates: st.ledgerDuplicates,
    dedupeReasons: st.dedupeReasons, staleRefused: st.staleRefused, rechecked: st.rechecked,
    eligible: st.eligible, drafts: st.drafts, refused: st.refused, refusedByCode: st.refusedByCode,
    refusalReasons: st.refusalReasons, lastFetchAt: st.lastFetchAt, lastJobAt: st.lastJobAt,
    dropReason: st.dropReason, droppedAt: st.droppedAt, consecutiveEmptyRuns: st.consecutiveEmptyRuns,
    runs: st.runs, networkRequests: st.networkRequests, downloaded: st.downloaded, cached: st.cached,
    errors: st.errors
  })),
  drafts: drafts.map((d) => ({
    id: d.id, rank: d.rank, jobId: d.jobId, source: d.source, sourceName: d.sourceName,
    title: d.title, company: d.company, url: d.url, score: d.score, serviceId: d.serviceId,
    price: d.price, amountEur: d.amountEur, currency: d.currency, tier: d.tier, tierName: d.tierName,
    delivery: d.delivery, wordCount: d.wordCount, language: d.language,
    state: d.state, liveSendAllowed: d.liveSendAllowed, requiresHuman: d.requiresHuman
  }))
};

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
    new: outcomes.new, sent: outcomes.sent, replied: outcomes.replied, won: outcomes.won, lost: outcomes.lost,
    winRate: outcomes.winRate, revenueWonEur: outcomes.revenueWonEur, averagePrice: outcomes.averagePrice
  },
  nextPassAt: rhythmInfo.nextPassAt,
  sources: sourceRows.map((st) => ({
    id: st.id, status: st.status, seen: st.seen, fresh: st.newJobs, eligible: st.eligible,
    drafted: st.drafts, refused: st.refused, lastFetchAt: st.lastFetchAt, errors: st.errors.length
  })),
  drafts: drafts.map((d) => ({
    rank: d.rank, id: d.id, score: d.score, source: d.source, language: d.language,
    service: d.serviceId, price: d.price, amountEur: d.amountEur, currency: d.currency, tier: d.tier, title: d.title
  })),
  refusalReasons,
  refusals: { codes: refusalBreakdown.byCode, topFitSubReasons: refusalBreakdown.topFitSubReasons, unusableSources: refusalBreakdown.unusableSources },
  files: {
    proposals: path.relative(repoRoot, proposalsFile),
    refusals: path.relative(repoRoot, refusalsFile),
    summary: path.relative(repoRoot, summaryFile),
    sourceHealth: path.relative(repoRoot, path.join(stateDir, 'source-health.json'))
  }
};
console.log(JSON.stringify(output, null, 2));
if (totals.newJobs < totals.freshTarget) {
  if (autopilot) console.error(`Autopilot: fresh target not met (${totals.newJobs} < ${totals.freshTarget}); continuing.`);
  else {
    console.error(`Fresh target not met: ${totals.newJobs} new jobs, need ${totals.freshTarget}.`);
    process.exitCode = 1;
  }
}
