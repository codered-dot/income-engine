// Stage 4 hard limits shared by the live runner and tests.
import { GLOBAL_DRAFT_CAP } from '../config/sources.mjs';

export function remainingGlobalDrafts({ draftedToday = 0, maxDaily = GLOBAL_DRAFT_CAP.daily } = {}) {
  return Math.max(0, maxDaily - Math.max(0, draftedToday));
}

export function sortDraftCandidates(candidates = []) {
  return [...candidates].sort((a, b) =>
    (Number(b.score?.score) || 0) - (Number(a.score?.score) || 0)
    || (Number(b.price?.amountEur) || 0) - (Number(a.price?.amountEur) || 0)
    || String(a.sourceId || '').localeCompare(String(b.sourceId || ''))
    || String(a.job?.title || '').localeCompare(String(b.job?.title || ''))
  );
}
