import { Actor, log } from 'apify';
import { auditSite, describeAuditError, isAuditError } from '@agentready/core';
import type { CheckResult } from '@agentready/core';
import { normalizeInput, type ActorInput } from './input.js';

type DatasetCheck = Pick<CheckResult, 'id' | 'title' | 'score' | 'maxScore' | 'status' | 'summary'> & {
  evidence?: CheckResult['evidence'];
};

interface DatasetReport {
  url: string;
  finalUrl: string;
  score: number;
  grade: string;
  topFix: string | null;
  checks: DatasetCheck[];
  fixes: unknown;
  stats: unknown;
  auditedAt: string;
}

let stopping = false;

function errorCode(error: unknown): string {
  return isAuditError(error) ? error.code : 'internal';
}

async function chargeAudit(): Promise<void> {
  const charge = (
    Actor as unknown as {
      charge?: (options: { eventName: string; count: number }) => Promise<unknown>;
    }
  ).charge;
  if (typeof charge !== 'function') return;
  try {
    await charge({ eventName: 'site-audited', count: 1 });
  } catch (error) {
    // Local runs and actors without pay-per-event enabled have nothing to charge.
    log.debug(`Pay-per-event charge skipped: ${describeAuditError(error)}`);
  }
}

function toDatasetReport(report: Awaited<ReturnType<typeof auditSite>>, includeEvidence: boolean): DatasetReport {
  return {
    url: report.url,
    finalUrl: report.finalUrl,
    score: report.score,
    grade: report.grade,
    topFix: report.fixes[0]?.title ?? null,
    checks: report.checks.map((check) => ({
      id: check.id,
      title: check.title,
      score: check.score,
      maxScore: check.maxScore,
      status: check.status,
      summary: check.summary,
      ...(includeEvidence ? { evidence: check.evidence } : {}),
    })),
    fixes: report.fixes,
    stats: report.stats,
    auditedAt: report.fetchedAt,
  };
}

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    for (;;) {
      if (stopping) return;
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index] as T);
    }
  });
  await Promise.all(runners);
}

async function main(): Promise<void> {
  await Actor.init();

  process.once('SIGTERM', () => {
    if (!stopping) {
      stopping = true;
      log.warning('SIGTERM received. No new audits will start; finishing the current ones.');
    }
  });

  const raw = await Actor.getInput<ActorInput>();
  if (!raw) {
    throw new Error('No input. Add a "urls" array with at least one public website address.');
  }

  const input = normalizeInput(raw);
  if (input.urls.length === 0) {
    throw new Error('No valid public URLs in input. Use http or https addresses that resolve to public sites.');
  }

  log.info(
    `Auditing ${input.urls.length} site(s). Skipped ${input.invalid} invalid, ${input.duplicates} duplicate, ${input.overLimit} over the 500 limit.`,
  );

  let completed = 0;
  let saved = 0;
  let failed = 0;
  let filtered = 0;
  const startedAt = Date.now();

  await runPool(input.urls, input.maxConcurrency, async (url) => {
    completed += 1;
    try {
      const report = await auditSite(url, {
        timeoutMs: input.timeoutSecs * 1000,
        totalTimeoutMs: (input.timeoutSecs + 5) * 1000,
      });

      if (input.minScore !== null && report.score < input.minScore) {
        filtered += 1;
      } else {
        await Actor.pushData(toDatasetReport(report, input.includeEvidence));
        await chargeAudit();
        saved += 1;
      }
    } catch (error) {
      failed += 1;
      await Actor.pushData({ url, error: describeAuditError(error), code: errorCode(error) });
      log.warning(`Audit failed for ${url}: ${describeAuditError(error)} (${errorCode(error)})`);
    } finally {
      await Actor.setStatusMessage(
        `Audited ${completed}/${input.urls.length} · ${saved} saved · ${failed} failed${filtered > 0 ? ` · ${filtered} below min score` : ''}`,
      );
    }
  });

  const summary = {
    total: input.urls.length,
    completed,
    saved,
    failed,
    filtered,
    skipped: input.urls.length - completed,
    invalid: input.invalid,
    duplicates: input.duplicates,
    overLimit: input.overLimit,
    minScore: input.minScore,
    durationMs: Date.now() - startedAt,
  };
  await Actor.setValue('SUMMARY', summary);
  await Actor.setStatusMessage(
    `Done: ${saved} report(s), ${failed} failed, ${filtered} below min score${stopping ? ' (stopped early)' : ''}.`,
  );
  log.info('Run summary', summary);
}

main()
  .then(async () => {
    await Actor.exit();
  })
  .catch(async (error: unknown) => {
    log.exception(
      error instanceof Error ? error : new Error(describeAuditError(error)),
      'AgentReady Actor failed',
    );
    await Actor.fail(`AgentReady Actor failed: ${describeAuditError(error)}`);
  });
