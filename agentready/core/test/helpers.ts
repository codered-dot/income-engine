import { collectSiteContext } from '../src/collect.js';
import { auditSite } from '../src/index.js';
import type { CheckId, CheckResult, Report, SiteContext } from '../src/types.js';
import { goodRoutes } from './fixtures/good.js';
import { createMockFetch, type Routes } from './mock.js';

export const FIXED_NOW = new Date('2026-12-09T12:00:00Z');

export interface AuditFixtureOptions {
  routes?: Routes;
  url?: string;
  renderer?: (url: string, html: string) => Promise<string>;
  timeoutMs?: number;
}

export async function auditFixture(options: AuditFixtureOptions = {}): Promise<Report> {
  return auditSite(options.url ?? 'https://good.example/', {
    fetcher: createMockFetch(options.routes ?? goodRoutes),
    now: FIXED_NOW,
    allowPrivate: true,
    timeoutMs: options.timeoutMs ?? 2_000,
    totalTimeoutMs: 10_000,
    ...(options.renderer ? { renderer: options.renderer } : {}),
  });
}

export async function getContext(options: AuditFixtureOptions = {}): Promise<SiteContext> {
  return collectSiteContext(options.url ?? 'https://good.example/', {
    fetcher: createMockFetch(options.routes ?? goodRoutes),
    now: FIXED_NOW,
    allowPrivate: true,
    timeoutMs: options.timeoutMs ?? 2_000,
    totalTimeoutMs: 10_000,
    ...(options.renderer ? { renderer: options.renderer } : {}),
  });
}

export function findCheck(report: Report, id: CheckId): CheckResult {
  const check = report.checks.find((item) => item.id === id);
  if (!check) throw new Error(`Check ${id} missing from report`);
  return check;
}

/** Replace one route without mutating the shared fixture object. */
export function withRoutes(overrides: Routes): Routes {
  return { ...goodRoutes, ...overrides };
}
