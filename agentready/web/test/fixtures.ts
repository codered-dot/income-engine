import type { CheckResult, Evidence, Report } from '@agentready/core';

export const FIXED_NOW = new Date('2026-12-09T12:00:00Z');

function check(
  id: CheckResult['id'],
  score: number,
  status: CheckResult['status'],
  summary: string,
  evidence: Evidence[],
): CheckResult {
  const maxScore = id === 'llms-txt' || id === 'robots-ai' ? 10 : 6;
  return {
    id,
    title: id === 'llms-txt' ? 'llms.txt' : id === 'robots-ai' ? 'AI crawler access' : 'Structured data',
    maxScore,
    score,
    status,
    summary,
    evidence,
  };
}

export function makeReport(overrides: Partial<Report> = {}): Report {
  const checks: CheckResult[] = [
    check('robots-ai', 10, 'pass', 'All 5 AI crawlers may read /.', [
      { label: 'GPTBot', value: 'allowed', ok: true },
      { label: 'CCBot', value: 'allowed', ok: true },
    ]),
    check('llms-txt', 0, 'fail', 'No llms.txt. Models get navigation and boilerplate.', [
      { label: '/llms.txt', value: 'not found', ok: false },
    ]),
    check('structured-data', 6, 'partial', 'Organization only. FAQ and Breadcrumb are missing.', [
      { label: 'Types found', value: 'Organization', ok: true },
      { label: 'Coverage', value: 'missing Product, FAQ, Breadcrumb', ok: false },
    ]),
  ];

  return {
    schemaVersion: 1,
    version: '0.1.0',
    url: 'https://example.com/',
    finalUrl: 'https://example.com/',
    host: 'example.com',
    fetchedAt: FIXED_NOW.toISOString(),
    score: 82,
    grade: 'B',
    status: 'ok',
    page: { title: 'Example site for bike shops', description: 'An example page used in tests.' },
    checks,
    fixes: [
      {
        title: 'Publish /llms.txt',
        detail: 'Give models a short map of the site.',
        code: '# Example\n\n- [Docs](https://example.com/docs)',
        language: 'markdown',
        checkId: 'llms-txt',
        checkTitle: 'llms.txt',
        points: 10,
        status: 'fail',
      },
      {
        title: 'Add FAQ and Breadcrumb schema',
        detail: 'Add FAQPage and BreadcrumbList to the JSON-LD graph.',
        checkId: 'structured-data',
        checkTitle: 'Structured data',
        points: 3,
        status: 'partial',
      },
    ],
    stats: {
      statusCode: 200,
      ttfbMs: 120,
      totalMs: 900,
      htmlBytes: 24_000,
      requests: 9,
      https: true,
    },
    limits: {
      timeoutMs: 9_000,
      maxBytes: 1_500_000,
      userAgent: 'AgentReadyBot/0.1',
      robotsRespected: true,
    },
    ...overrides,
  };
}
