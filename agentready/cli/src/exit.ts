export const EXIT = {
  ok: 0,
  auditFailed: 1,
  belowMinimum: 2,
  usage: 64,
} as const;

/** 0 when there is no threshold or the score meets it, 2 when it does not. */
export function exitCodeForScore(score: number, minScore: number | null): number {
  if (minScore !== null && score < minScore) return EXIT.belowMinimum;
  return EXIT.ok;
}
