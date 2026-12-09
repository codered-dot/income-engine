import type {
  CheckId,
  CheckResult,
  CheckStatus,
  Evidence,
  Fix,
  FixItem,
  Grade,
  Report,
  SiteContext,
} from './types.js';
import { CHECK_DEFINITIONS, VERSION } from './types.js';
import { clamp, roundScore } from './util.js';

export const CHECK_BY_ID = new Map<CheckId, (typeof CHECK_DEFINITIONS)[number]>(
  CHECK_DEFINITIONS.map((definition) => [definition.id, definition]),
);

export const MAX_SCORE = CHECK_DEFINITIONS.reduce((total, definition) => total + definition.weight, 0);

export function statusFor(score: number, maxScore: number): CheckStatus {
  if (maxScore <= 0) return 'fail';
  const ratio = score / maxScore;
  if (ratio >= 0.9) return 'pass';
  if (ratio >= 0.5) return 'partial';
  return 'fail';
}

export function gradeFor(score: number): Grade {
  if (score >= 97) return 'A+';
  if (score >= 93) return 'A';
  if (score >= 90) return 'A-';
  if (score >= 87) return 'B+';
  if (score >= 83) return 'B';
  if (score >= 80) return 'B-';
  if (score >= 77) return 'C+';
  if (score >= 73) return 'C';
  if (score >= 70) return 'C-';
  if (score >= 67) return 'D+';
  if (score >= 63) return 'D';
  if (score >= 60) return 'D-';
  return 'F';
}

/** Build one check result and clamp its score to its documented weight. */
export function makeCheck(
  id: CheckId,
  score: number,
  summary: string,
  evidence: Evidence[],
  fix?: Fix,
): CheckResult {
  const definition = CHECK_BY_ID.get(id);
  if (!definition) throw new Error(`Unknown check: ${id}`);
  const maxScore = definition.weight;
  const safeScore = roundScore(clamp(score, 0, maxScore));
  const result: CheckResult = {
    id,
    title: definition.title,
    maxScore,
    score: safeScore,
    status: statusFor(safeScore, maxScore),
    summary,
    evidence,
  };
  if (fix) result.fix = fix;
  return result;
}

/** Prioritized fix list: the most points on the table come first. */
export function buildFixList(checks: CheckResult[]): FixItem[] {
  return checks
    .filter((check) => check.score < check.maxScore && check.fix)
    .map((check) => ({
      ...(check.fix as Fix),
      checkId: check.id,
      checkTitle: check.title,
      points: roundScore(check.maxScore - check.score),
      status: check.status,
    }))
    .sort((a, b) => b.points - a.points || b.status.localeCompare(a.status));
}

export function buildReport(context: SiteContext, checks: CheckResult[]): Report {
  const score = Math.round(clamp(checks.reduce((total, check) => total + check.score, 0), 0, MAX_SCORE));
  const description = context.dom.meta.description ?? context.dom.meta['og:description'] ?? null;
  return {
    schemaVersion: 1,
    version: VERSION,
    url: context.inputUrl,
    finalUrl: context.finalUrl,
    host: context.host,
    fetchedAt: context.now.toISOString(),
    score,
    grade: gradeFor(score),
    status: 'ok',
    page: {
      title: context.dom.title,
      description,
    },
    checks,
    fixes: buildFixList(checks),
    stats: {
      statusCode: context.status,
      ttfbMs: context.ttfbMs,
      totalMs: context.totalMs,
      htmlBytes: context.htmlBytes,
      requests: context.requests,
      https: new URL(context.finalUrl).protocol === 'https:',
    },
    limits: {
      timeoutMs: context.limits.timeoutMs,
      maxBytes: context.limits.maxBytes,
      userAgent: context.limits.userAgent,
      robotsRespected: true,
    },
  };
}
