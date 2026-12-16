#!/usr/bin/env node
// Local outcome CLI. No network, no server, no send action.
//
//   node freelance/agent/cli.mjs mark <draftId> new|sent|replied|won|lost <note>
//
// Appends a timestamped outcome mark to the ledger and updates the outcome
// summary (sent, replied, won, win rate, revenue won in EUR) in today.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ledger } from './lib/ledger.mjs';
import { OUTCOME_STATUSES, outcomeSummary } from './lib/outcomes.mjs';
import { buildDigest } from './lib/digest.mjs';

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
}

try {
  const args = [...rawArgs];
  const proposalsArg = takeOption(args, ['--proposals', '--today'], path.join(repoRoot, 'data/proposals/today.json'));
  const stateArg = takeOption(args, ['--state-dir'], path.join(here, 'state', 'live'));
  const nowArg = takeOption(args, ['--now'], new Date().toISOString());
  takeOption(args, ['--seed-dir'], null);

  if (args[0] !== 'mark') {
    usage();
    process.exit(2);
  }
  const draftArg = args[1];
  const status = String(args[2] || '').toLowerCase();
  const note = args.slice(3).join(' ').trim();
  if (!draftArg) throw new Error('draftId is required');
  if (!OUTCOME_STATUSES.includes(status)) throw new Error(`status must be one of: ${OUTCOME_STATUSES.join(', ')}`);

  const nowDate = new Date(nowArg);
  if (Number.isNaN(nowDate.getTime())) throw new Error(`invalid --now: ${nowArg}`);
  const nowIso = nowDate.toISOString();
  const proposalsFile = path.resolve(proposalsArg);
  const stateDir = path.resolve(stateArg);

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
    data.outcomes = outcomes;
    data.digest = buildDigest({
      generatedAt: data.generatedAt,
      totals: data.totals,
      drafts,
      outcomeMarks: marks,
      refusalBreakdown: data.refusals || data.digest?.refusals || null,
      sourceRows: data.sources || data.digest?.sourceTable || [],
      unavailableSources: data.unavailableSources || []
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
} catch (error) {
  console.error(`cli: ${error.message}`);
  usage();
  process.exit(1);
}
