// Outcome marks turn drafts into a learning loop: new, sent, replied, won, lost.
// Every mark is append-only in the ledger; the latest mark per draft wins.
export const OUTCOME_STATUSES = Object.freeze(['new', 'sent', 'replied', 'won', 'lost']);

function round2(value) { return Math.round(value * 100) / 100; }
function round4(value) { return Math.round(value * 10000) / 10000; }
function round1(value) { return Math.round(value * 10) / 10; }

export function latestOutcomeMarks(marks = []) {
  const latest = new Map();
  for (const mark of marks || []) {
    if (!mark || !mark.draftId || !OUTCOME_STATUSES.includes(mark.status)) continue;
    latest.set(String(mark.draftId), mark);
  }
  return [...latest.values()].sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
}

export function latestOutcomeByDraft(marks = []) {
  const map = new Map();
  for (const mark of latestOutcomeMarks(marks)) map.set(String(mark.draftId), mark);
  return map;
}

function emptyBreakdown() {
  return { new: 0, sent: 0, replied: 0, won: 0, lost: 0, wonValue: 0, wonPriced: 0, pipelineValue: 0 };
}

function bumpBreakdown(map, key, status, amount) {
  const name = String(key || 'unknown');
  if (!map[name]) map[name] = emptyBreakdown();
  const row = map[name];
  if (OUTCOME_STATUSES.includes(status)) row[status] += 1;
  if (Number.isFinite(amount) && amount > 0) {
    if (status === 'won') {
      row.wonValue += amount;
      row.wonPriced += 1;
    }
    if (status === 'sent' || status === 'replied') row.pipelineValue += amount;
  }
}

function finishBreakdown(map) {
  const out = {};
  for (const [key, row] of Object.entries(map)) {
    const decided = row.won + row.lost;
    out[key] = {
      new: row.new,
      sent: row.sent,
      replied: row.replied,
      won: row.won,
      lost: row.lost,
      winRate: decided ? round4(row.won / decided) : 0,
      winRatePercent: decided ? round1((row.won / decided) * 100) : 0,
      revenueWonEur: round2(row.wonValue),
      pipelineValueEur: round2(row.pipelineValue),
      averagePrice: row.wonPriced ? round2(row.wonValue / row.wonPriced) : 0,
      currency: 'EUR'
    };
  }
  return out;
}

export function outcomeSummary(marks = []) {
  const records = latestOutcomeMarks(marks);
  let fresh = 0;
  let sent = 0;
  let replied = 0;
  let won = 0;
  let lost = 0;
  let wonValue = 0;
  let wonPriced = 0;
  let pipelineValue = 0;
  let markedValue = 0;
  let markedPriced = 0;
  const bySource = {};
  const byService = {};

  for (const record of records) {
    if (record.status === 'new') fresh += 1;
    if (record.status === 'sent') sent += 1;
    if (record.status === 'replied') replied += 1;
    if (record.status === 'won') won += 1;
    if (record.status === 'lost') lost += 1;
    const amount = Number(record.amountEur ?? 0);
    if (Number.isFinite(amount) && amount > 0) {
      markedValue += amount;
      markedPriced += 1;
      if (record.status === 'won') {
        wonValue += amount;
        wonPriced += 1;
      }
      if (record.status === 'sent' || record.status === 'replied') pipelineValue += amount;
    }
    bumpBreakdown(bySource, record.source || 'unknown', record.status, amount);
    bumpBreakdown(byService, record.serviceId || 'unknown', record.status, amount);
  }

  const decided = won + lost;
  return {
    new: fresh,
    sent,
    replied,
    won,
    lost,
    winRate: decided ? round4(won / decided) : 0,
    winRatePercent: decided ? round1((won / decided) * 100) : 0,
    winRateBasis: 'won / (won + lost)',
    revenueWonEur: round2(wonValue),
    pipelineValueEur: round2(pipelineValue),
    averagePrice: wonPriced ? round2(wonValue / wonPriced) : 0,
    averagePriceBasis: 'won drafts',
    averageMarkedPrice: markedPriced ? round2(markedValue / markedPriced) : 0,
    currency: 'EUR',
    bySource: finishBreakdown(bySource),
    byService: finishBreakdown(byService),
    records
  };
}
