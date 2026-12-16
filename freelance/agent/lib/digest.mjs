// Person-readable digest stored in today.json and rendered at the top of /inbox/.
// Stage 6 adds the per-source yield table, dead sources and dropped sources.
import { latestOutcomeByDraft } from './outcomes.mjs';

function compactRefusals(breakdown) {
  if (!breakdown) return null;
  return {
    codes: Array.isArray(breakdown.codes) ? breakdown.codes.map((row) => ({ code: row.code, label: row.label, count: row.count })) : [],
    fitRejectTotal: Number(breakdown.fitRejectTotal || breakdown.byCode?.fit_reject || 0),
    topFitSubReasons: Array.isArray(breakdown.topFitSubReasons) ? breakdown.topFitSubReasons : [],
    otherFitRejects: Number(breakdown.otherFitRejects || 0),
    duplicatesWithinSource: Number(breakdown.duplicatesWithinSource || 0),
    unusableSources: Array.isArray(breakdown.unusableSources) ? breakdown.unusableSources : [],
    droppedSources: Array.isArray(breakdown.droppedSources) ? breakdown.droppedSources : [],
    deadSources: Array.isArray(breakdown.deadSources) ? breakdown.deadSources : []
  };
}

function sourceTableRow(row) {
  const refusedByCode = Object.fromEntries(
    Object.entries(row.refusedByCode || {}).filter(([, count]) => Number(count) > 0)
  );
  return {
    id: row.id,
    name: row.name || row.id,
    status: row.status || (row.dropped ? 'dropped' : row.dead ? 'dead' : 'active'),
    dead: Boolean(row.dead),
    dropped: Boolean(row.dropped),
    seen: Number(row.seen || 0),
    fresh: Number(row.fresh ?? row.newJobs ?? 0),
    eligible: Number(row.eligible || 0),
    drafted: Number(row.drafts ?? row.drafted ?? 0),
    refused: Number(row.refused || 0),
    refusedByCode,
    lastFetchAt: row.lastFetchAt || null,
    lastJobAt: row.lastJobAt || null,
    droppedAt: row.droppedAt || null,
    dropReason: row.dropReason || null,
    consecutiveEmptyRuns: Number(row.consecutiveEmptyRuns || 0),
    runs: Number(row.runs || 0)
  };
}

export function buildDigest({
  generatedAt, totals, drafts = [], outcomeMarks = [], refusalBreakdown = null,
  sourceRows = [], unavailableSources = []
}) {
  const list = Array.isArray(drafts) ? drafts : [];
  const marked = latestOutcomeByDraft(outcomeMarks);
  const waiting = list.filter((draft) => !marked.has(String(draft.id ?? draft.jobId)));
  const best = list.slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))[0] || null;

  let bestDraft = null;
  let bestDraftReason = 'No draft passed the quality gate on this run.';
  if (best) {
    const service = best.serviceName || best.serviceId || 'service';
    const source = best.sourceName || best.source || 'source';
    const price = best.price || 'price on request';
    const score = best.score == null ? '—' : best.score;
    bestDraft = {
      id: best.id || null,
      jobId: best.jobId || null,
      title: best.title || 'Untitled job',
      url: best.url || null,
      source: best.source || null,
      sourceName: source,
      price,
      score: best.score ?? null,
      serviceId: best.serviceId || null,
      serviceName: service
    };
    bestDraftReason = `Highest fit score (${score}/100) for ${service} at ${price}, from ${source}.`;
  }

  const sourceTable = (Array.isArray(sourceRows) ? sourceRows : []).map(sourceTableRow);
  const droppedSources = sourceTable
    .filter((row) => row.dropped || row.status === 'dropped')
    .map((row) => ({
      id: row.id, name: row.name, droppedAt: row.droppedAt,
      reason: row.dropReason || 'two runs with no usable job'
    }));
  const deadSources = sourceTable
    .filter((row) => row.status === 'dead')
    .map((row) => ({
      id: row.id, name: row.name, lastJobAt: row.lastJobAt,
      detail: row.lastJobAt ? `no job returned since ${row.lastJobAt}` : 'no job returned in the last 24 hours'
    }));

  return {
    date: String(generatedAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    generatedAt: generatedAt || null,
    jobsSeen: Number(totals?.seen ?? 0),
    freshJobs: Number(totals?.newJobs ?? 0),
    draftsReady: list.length,
    waitingOnMe: waiting.length,
    bestDraft,
    bestDraftReason,
    sourceTable,
    droppedSources,
    deadSources,
    unavailableSources: Array.isArray(unavailableSources) ? unavailableSources : [],
    refusals: compactRefusals(refusalBreakdown)
  };
}
