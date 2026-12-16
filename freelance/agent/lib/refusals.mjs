// Stage 5 refusal breakdown. Seven public codes, plus the five largest
// sub-reasons inside fit_reject. The codes must add up to the jobs we saw
// minus the drafts we kept, with raw within-source duplicates reported apart.
// Stage 6 adds source health fields and dropped/dead source notes.

export const REFUSAL_CODES = [
  { code: 'fit_reject', label: 'Fit reject' },
  { code: 'below_floor', label: 'Below floor' },
  { code: 'too_old', label: 'Too old' },
  { code: 'closed', label: 'Closed' },
  { code: 'duplicate', label: 'Duplicate' },
  { code: 'cap', label: 'Cap' },
  { code: 'other', label: 'Other' }
];

export function classifyRefusal({ stage = '', reason = '' } = {}) {
  const s = String(stage || '').toLowerCase();
  const r = String(reason || '').toLowerCase();
  if (s === 'score' || s === 'filter' || s === 'listing_policy' || r.includes('fit score') || r.includes('no real service match') || r.includes('outside our delivery ability') || r.includes('stack_not_offered') || r.includes('employment_or_leasing') || r.includes('job_board_not_project') || r.includes('no_project_signal')) return 'fit_reject';
  if (r.includes('below_floor') || r.includes('below floor') || (s === 'price' && r.includes('floor'))) return 'below_floor';
  if (r.includes('older_than') || r.includes('too_old') || r.includes('expired')) return 'too_old';
  if (r.includes('job_closed') || r === 'closed' || r.includes('already closed')) return 'closed';
  if (r.includes('duplicate') || s === 'duplicate' || r.includes('already_seen') || r.includes('already seen') || r.includes('dedupe')) return 'duplicate';
  if (s === 'cap' || r.includes('daily_cap') || r.includes('weekly_cap') || r.includes('cap_reached') || r.includes('min_interval')) return 'cap';
  return 'other';
}

export function emptyCodeCounts() {
  return Object.fromEntries(REFUSAL_CODES.map(({ code }) => [code, 0]));
}

export function addCode(counts, code) {
  counts[code] = (counts[code] || 0) + 1;
  return counts;
}

export function topFitSubReasons(subReasons = {}, limit = 5) {
  return Object.entries(subReasons)
    .map(([reason, count]) => ({ reason, count: Number(count) || 0 }))
    .filter((row) => row.reason && row.count > 0)
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
    .slice(0, limit);
}

export function buildRefusalBreakdown({
  generatedAt, date, totals, sourceRows = [], fitSubReasons = {},
  historyProposalsBySource = {}, unavailableSources = [], refusedSources = []
}) {
  const codes = REFUSAL_CODES.map(({ code, label }) => {
    const count = sourceRows.reduce((sum, row) => sum + Number(row.refusedByCode?.[code] || 0), 0);
    return { code, label, count };
  });
  const byCode = Object.fromEntries(codes.map((row) => [row.code, row.count]));
  const fitRejectTotal = byCode.fit_reject || 0;
  const top = topFitSubReasons(fitSubReasons, 5);
  const topSum = top.reduce((sum, row) => sum + row.count, 0);
  const otherFitRejects = Math.max(0, fitRejectTotal - topSum);

  const sources = sourceRows.map((row) => {
    const status = row.status || (row.dropped ? 'dropped' : row.dead ? 'dead' : 'active');
    return {
      id: row.id,
      name: row.name,
      status,
      dead: status === 'dead',
      dropped: status === 'dropped',
      seen: Number(row.seen || 0),
      fresh: Number(row.fresh ?? row.newJobs ?? 0),
      rawItems: Number(row.rawItems || 0),
      duplicatesWithinSource: Number(row.duplicatesWithinSource || 0),
      eligible: Number(row.eligible || 0),
      drafts: Number(row.drafts || 0),
      drafted: Number(row.drafts || 0),
      refused: Number(row.refused || 0),
      refusedByCode: Object.fromEntries(REFUSAL_CODES.map(({ code }) => [code, Number(row.refusedByCode?.[code] || 0)])),
      dedupeReasons: row.dedupeReasons || {},
      lastFetchAt: row.lastFetchAt || null,
      lastJobAt: row.lastJobAt || null,
      dropReason: row.dropReason || null,
      droppedAt: row.droppedAt || null,
      consecutiveEmptyRuns: Number(row.consecutiveEmptyRuns || 0),
      runs: Number(row.runs || 0),
      errors: row.errors || []
    };
  });

  const unusableSources = sources
    .filter((row) => row.drafts === 0)
    .map((row) => {
      const history = Number(historyProposalsBySource?.[row.id] || 0);
      let detail;
      if (row.dropped) detail = `dropped after two runs with nothing usable (${row.dropReason || 'two empty runs'})`;
      else if (row.seen === 0) detail = 'feed returned no jobs this run';
      else if (row.eligible === 0) detail = `${row.seen} seen, 0 eligible, 0 drafts — keeps producing nothing usable`;
      else detail = `${row.seen} seen, ${row.eligible} eligible, 0 drafts — no draft passed price, gate or cap`;
      return {
        id: row.id, name: row.name, seen: row.seen, eligible: row.eligible, drafts: 0,
        historyDrafts: history, status: row.status, dropped: row.dropped, dead: row.dead,
        dropReason: row.dropReason, detail
      };
    });

  const droppedSources = sources
    .filter((row) => row.dropped)
    .map((row) => ({ id: row.id, name: row.name, droppedAt: row.droppedAt, reason: row.dropReason || 'two runs with no usable job' }));
  const deadSources = sources
    .filter((row) => row.dead)
    .map((row) => ({
      id: row.id, name: row.name, lastJobAt: row.lastJobAt,
      detail: row.lastJobAt ? `no job returned since ${row.lastJobAt}` : 'no job returned in the last 24 hours'
    }));

  return {
    schema: 'income-engine/refusals-v1',
    generatedAt,
    date,
    codes,
    byCode,
    fitRejectTotal,
    topFitSubReasons: top,
    refusedSources,
    otherFitRejects,
    duplicatesWithinSource: Number(totals?.duplicatesWithinSource || 0),
    totals: {
      seen: Number(totals?.seen || 0),
      eligible: Number(totals?.eligible || 0),
      drafts: Number(totals?.drafts || 0),
      refused: codes.reduce((sum, row) => sum + row.count, 0)
    },
    unusableSources,
    droppedSources,
    deadSources,
    unavailableSources: Array.isArray(unavailableSources) ? unavailableSources : [],
    sources
  };
}
