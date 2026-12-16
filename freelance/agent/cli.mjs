#!/usr/bin/env node
// Local outcome + autonomous send CLI.
//
//   node freelance/agent/cli.mjs mark <draftId> new|sent|replied|won|lost <note>
//   node freelance/agent/cli.mjs send [--draft <id>] [--dry-run] [--cookie-file <jar>]
//
// `mark` appends a timestamped outcome mark to the ledger and updates the outcome
// summary (sent, replied, won, win rate, revenue won in EUR) in today.json.
// `send` checks the sent folder, reviews each draft, uses only a legal logged-in
// send path, records confirmed sends under freelance/sent/ and logs failures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ledger } from './lib/ledger.mjs';
import { OUTCOME_STATUSES, outcomeSummary } from './lib/outcomes.mjs';
import { buildDigest } from './lib/digest.mjs';
import { runSendPass, loadSentRecords, loadQueueRecords, findQueueRecord, SEND_TARGET_DAILY } from './lib/send.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const rawArgs = process.argv.slice(2);

function takeOption(args, names, fallback) {
  for (let i = 0; i < args.length; i += 1) {
    if (names.includes(args[i])) {
      const value = args[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`missing value for ${args[i]}`);
      args.splice(i, 2);
      return value;
    }
  }
  return fallback;
}

function parseAmount(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = String(value || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function usage() {
  console.error('Usage: node freelance/agent/cli.mjs mark <draftId> new|sent|replied|won|lost <note> [--proposals <file>] [--state-dir <dir>] [--now <ISO>]');
  console.error('       node freelance/agent/cli.mjs send [--draft <id>] [--dry-run] [--cookie-file <jar>] [--proposals <file>] [--state-dir <dir>] [--sent-dir <dir>] [--now <ISO>]');
}

const STAGE9_STATE = 'autonomous_send_rail';
const STAGE9_HEADLINE = 'Autonomous send rail. Platform-confirmed sends only.';
const STAGE9_NOTE = 'The rail sends a draft only through a legal logged-in path, after fit, quality, dedupe and cap checks. A draft is marked sent only when the platform confirms it. Sent proposals are locked: never edit or resend; corrections go in the next message.';

function applyStage9Header(data) {
  if (!data) return;
  data.state = STAGE9_STATE;
  data.headline = STAGE9_HEADLINE;
  data.note = STAGE9_NOTE;
}

async function main() {
  const args = [...rawArgs];
  const proposalsArg = takeOption(args, ['--proposals', '--today'], path.join(repoRoot, 'data/proposals/today.json'));
  const stateArg = takeOption(args, ['--state-dir'], path.join(here, 'state', 'live'));
  const nowArg = takeOption(args, ['--now'], new Date().toISOString());
  takeOption(args, ['--seed-dir'], null);
  const proposalsFile = path.resolve(proposalsArg);
  const stateDir = path.resolve(stateArg);
  const nowDate = new Date(nowArg);
  if (Number.isNaN(nowDate.getTime())) throw new Error(`invalid --now: ${nowArg}`);
  const nowIso = nowDate.toISOString();

  const command = args[0];
  if (command === 'send') {
    const sentDir = path.resolve(takeOption(args, ['--sent-dir'], path.join(repoRoot, 'freelance', 'sent')));
    const draftId = takeOption(args, ['--draft'], null);
    const cookieFile = takeOption(args, ['--cookie-file'], null);
    const dryRun = args.includes('--dry-run');
    if (args.includes('--help')) { usage(); return; }
    let data = null;
    if (fs.existsSync(proposalsFile)) {
      try { data = JSON.parse(fs.readFileSync(proposalsFile, 'utf8')); } catch (error) {
        throw new Error(`cannot parse ${proposalsFile}: ${error.message}`);
      }
    }
    const drafts = Array.isArray(data?.drafts) ? data.drafts : [];
    if (!drafts.length) throw new Error(`no drafts in ${proposalsFile}`);
    const ledger = new Ledger(stateDir);
    const result = await runSendPass({
      drafts, sentDir, repoRoot, proposalsFile, stateDir, ledger,
      now: nowIso, dryRun, cookieFile, env: process.env, draftId
    });
    if (data && !dryRun) {
      // runSendPass may have written new outcomes. Re-read before changing the header.
      const latest = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
      applyStage9Header(latest);
      const confirmed = loadSentRecords(sentDir);
      const queueDir = path.join(sentDir, 'queue');
      const queuedRecords = loadQueueRecords(queueDir);
      if (Array.isArray(latest.drafts)) {
        latest.drafts = latest.drafts.map((d) => {
          const queued = findQueueRecord(d, queuedRecords);
          if (queued) {
            return {
              ...d,
              sendDisposition: 'awaiting_human_hand',
              queueRecord: path.relative(repoRoot, path.join(queueDir, queued.queueFile)).replace(/\\/g, '/'),
              queueRule: queued.rule || null,
              queuedAt: queued.queuedAt
            };
          }
          const sent = confirmed.find((r) => r.draftId === d.id || (r.jobId && r.jobId === d.jobId));
          if (sent) return { ...d, sendDisposition: 'sent_confirmed', sentRecord: sent.recordFile, sentAt: sent.sentAt };
          return d;
        });
      }
      const sentToday = Array.isArray(latest.drafts)
        ? latest.drafts.filter((d) => confirmed.some((r) => r.draftId === d.id || (r.jobId && r.jobId === d.jobId))).length
        : 0;
      const byPlatform = (records) => records.reduce((acc, rec) => { acc[rec.platform] = (acc[rec.platform] || 0) + 1; return acc; }, {});
      latest.sendFunnel = {
        targetPerRun: SEND_TARGET_DAILY,
        draftsInToday: Array.isArray(latest.drafts) ? latest.drafts.length : 0,
        qualityPassedThisPass: result.sent.length + result.queued.length + result.failed.length + result.skipped.filter((x) => x.outcome === 'already_sent').length,
        sentConfirmedThisPass: result.sent.length,
        queuedForHumanThisPass: result.queued.length,
        refusedBeforeSendThisPass: result.refused.length,
        failedBeforeSendThisPass: result.failed.length,
        alreadySentInToday: sentToday,
        awaitingHumanHand: Array.isArray(latest.drafts) ? latest.drafts.filter((d) => d.sendDisposition === 'awaiting_human_hand').length : 0,
        confirmedSentRecords: confirmed.length,
        confirmedByPlatform: byPlatform(confirmed),
        sentByPlatform: byPlatform(confirmed),
        queuedByPlatform: byPlatform(queuedRecords)
      };
      latest.sendAudit = {
        at: nowIso,
        sent: result.sent,
        queued: result.queued,
        refused: result.refused,
        failed: result.failed,
        skipped: result.skipped,
        failureLog: path.relative(repoRoot, path.join(sentDir, 'failures', `${nowIso.slice(0, 10)}.jsonl`)).replace(/\\/g, '/')
      };
      fs.writeFileSync(proposalsFile, JSON.stringify(latest, null, 2) + '\n');
    }
    console.log(JSON.stringify({
      ok: true,
      command: 'send',
      dryRun,
      processed: result.processed,
      sent: result.sent,
      queued: result.queued,
      refused: result.refused,
      failed: result.failed,
      skipped: result.skipped,
      files: { proposals: proposalsFile, sentDir, ledger: path.join(stateDir, 'actions.jsonl') }
    }, null, 2));
    return;
  }

  if (command !== 'mark') {
    usage();
    process.exit(2);
  }

  const draftArg = args[1];
  const status = String(args[2] || '').toLowerCase();
  const note = args.slice(3).join(' ').trim();
  if (!draftArg) throw new Error('draftId is required');
  if (!OUTCOME_STATUSES.includes(status)) throw new Error(`status must be one of: ${OUTCOME_STATUSES.join(', ')}`);

  let data = null;
  if (fs.existsSync(proposalsFile)) {
    try { data = JSON.parse(fs.readFileSync(proposalsFile, 'utf8')); } catch (error) {
      throw new Error(`cannot parse ${proposalsFile}: ${error.message}`);
    }
  }
  const drafts = Array.isArray(data?.drafts) ? data.drafts : [];
  const draft = drafts.find((d) => String(d.id) === String(draftArg) || String(d.jobId) === String(draftArg) || String(d.ref) === String(draftArg)) || null;
  const draftId = String(draft?.id || draft?.jobId || draftArg);
  const amountEur = draft ? (draft.amountEur ?? parseAmount(draft.price)) : null;

  const ledger = new Ledger(stateDir);
  const marked = ledger.recordOutcome({
    draftId, status, note,
    amountEur,
    price: draft?.price || null,
    source: draft?.source || null,
    sourceName: draft?.sourceName || null,
    serviceId: draft?.serviceId || null,
    serviceName: draft?.serviceName || null,
    title: draft?.title || null
  }, nowIso);

  const marks = ledger.outcomeMarks();
  const outcomes = outcomeSummary(marks);

  if (data) {
    applyStage9Header(data);
    data.outcomes = outcomes;
    data.digest = buildDigest({
      generatedAt: data.generatedAt,
      totals: data.totals,
      drafts,
      outcomeMarks: marks,
      refusalBreakdown: data.refusals || data.digest?.refusals || null,
      sourceRows: data.sources || data.digest?.sourceTable || [],
      unavailableSources: data.unavailableSources || [],
      refusedSources: data.refusedSources || []
    });
    fs.mkdirSync(path.dirname(proposalsFile), { recursive: true });
    fs.writeFileSync(proposalsFile, JSON.stringify(data, null, 2) + '\n');
  }

  console.log(JSON.stringify({
    ok: true,
    command: 'mark',
    matchedDraft: Boolean(draft),
    marked,
    outcomes: {
      new: outcomes.new,
      sent: outcomes.sent,
      replied: outcomes.replied,
      won: outcomes.won,
      lost: outcomes.lost,
      winRate: outcomes.winRate,
      winRatePercent: outcomes.winRatePercent,
      winRateBasis: outcomes.winRateBasis,
      revenueWonEur: outcomes.revenueWonEur,
      pipelineValueEur: outcomes.pipelineValueEur,
      averagePrice: outcomes.averagePrice,
      averagePriceBasis: outcomes.averagePriceBasis,
      currency: outcomes.currency,
      bySource: outcomes.bySource,
      byService: outcomes.byService
    },
    files: {
      ledger: path.join(stateDir, 'actions.jsonl'),
      proposals: proposalsFile
    }
  }, null, 2));
}

main().catch((error) => {
  console.error(`cli: ${error.message}`);
  usage();
  process.exit(1);
});
