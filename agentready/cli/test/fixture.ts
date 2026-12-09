import { buildFixList, CHECK_DEFINITIONS, makeCheck } from '@agentready/core';
import type { CheckId, CheckResult, Report } from '@agentready/core';

const SCORES: Record<CheckId, number> = {
  'robots-ai': 10,
  'llms-txt': 5,
  mcp: 0,
  'markdown-negotiation': 8,
  sitemap: 6,
  'structured-data': 6,
  'semantic-html': 12,
  extractability: 6,
  'answer-signals': 8,
  'machine-interfaces': 3,
  'performance-safety': 6,
};

function buildChecks(): CheckResult[] {
  return CHECK_DEFINITIONS.map((definition) =>
    makeCheck(
      definition.id,
      SCORES[definition.id],
      `${definition.title} summary for the fixture.`,
      [
        { label: 'Signal', value: 'present', ok: true },
        { label: 'Problem', value: 'missing or incomplete', ok: false },
      ],
      {
        title: `Fix ${definition.title}`,
        detail: `Make the ${definition.title.toLowerCase()} part of the page complete so agents can use it without guessing. This detail is long enough to wrap onto a second line in the text report.`,
        language: 'html',
        code: '<meta name="example" content="value">\n<script type="application/ld+json">{}</script>\n<!-- third line -->\n<!-- fourth line -->\n<!-- fifth line -->',
      },
    ),
  );
}

export function makeReport(overrides: Partial<Report> = {}): Report {
  const checks = buildChecks();
  const score = Math.round(checks.reduce((total, check) => total + check.score, 0));
  return {
    schemaVersion: 1,
    version: '0.1.0',
    url: 'https://example.com/',
    finalUrl: 'https://example.com/',
    host: 'example.com',
    fetchedAt: '2026-12-09T12:00:00.000Z',
    score,
    grade: 'C-',
    status: 'ok',
    page: {
      title: 'Example page for the CLI tests',
      description: 'A page description used by the CLI format tests.',
    },
    checks,
    fixes: buildFixList(checks),
    stats: {
      statusCode: 200,
      ttfbMs: 120,
      totalMs: 900,
      htmlBytes: 42_000,
      requests: 9,
      https: true,
    },
    limits: {
      timeoutMs: 8_000,
      maxBytes: 2_097_152,
      userAgent: 'AgentReadyBot/0.1.0 (+https://github.com/codered-dot/income-engine)',
      robotsRespected: true,
    },
    ...overrides,
  };
}
