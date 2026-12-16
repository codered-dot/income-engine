// Person-readable digest stored in today.json and rendered at the top of /inbox/.
// It uses only the run totals, the drafts, the refusal table and the outcome marks.
import { latestOutcomeByDraft } from './outcomes.mjs';

function compactRefusals(breakdown) {
  if (!breakdown) return null;
  return {
    codes: Array.isArray(breakdown.codes) ? breakdown.codes.map((row) => ({ code: row.code, label: row.label, count: row.count })) : [],
    fitRejectTotal: Number(breakdown.fitRejectTotal || breakdown.byCode?.fit_reject || 0),
    topFitSubReasons: Array.isArray(breakdown.topFitSubReasons) ? breakdown.topFitSubReasons : [],
    otherFitRejects: Number(breakdown.otherFitRejects || 0),
    duplicatesWithinSource: Number(breakdown.duplicatesWithinSource || 0),
    unusableSources: Array.isArray(breakdown.unusableSources) ? breakdown.unusableSources : []
  };
}

export function buildDigest({ generatedAt, totals, drafts = [], outcomeMarks = [], refusalBreakdown = null }) {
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

  return {
    date: String(generatedAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    generatedAt: generatedAt || null,
    jobsSeen: Number(totals?.seen ?? 0),
    freshJobs: Number(totals?.newJobs ?? 0),
    draftsReady: list.length,
    waitingOnMe: waiting.length,
    bestDraft,
    bestDraftReason,
    refusals: compactRefusals(refusalBreakdown)
  };
}
