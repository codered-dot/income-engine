import { describe, expect, it } from 'vitest';
import { AuditError } from '../src/errors.js';
import { auditSite } from '../src/index.js';
import { badRoutes } from './fixtures/bad.js';
import { goodRoutes } from './fixtures/good.js';
import { auditFixture, findCheck, withRoutes } from './helpers.js';
import { createMockFetch } from './mock.js';

describe('audit pipeline', () => {
  it('scores the good fixture 100/100', async () => {
    const report = await auditFixture();
    expect(report.score).toBe(100);
    expect(report.grade).toBe('A+');
    expect(report.checks).toHaveLength(11);
    expect(report.checks.every((check) => check.status === 'pass')).toBe(true);
    expect(report.fixes).toHaveLength(0);
    expect(report.fetchedAt).toBe('2026-12-09T12:00:00.000Z');
    expect(report.limits.robotsRespected).toBe(true);
  });

  it('scores the bad fixture under 20', async () => {
    const report = await auditFixture({ routes: badRoutes, url: 'http://bad.example/' });
    expect(report.score).toBeLessThan(20);
    expect(report.grade).toBe('F');
    expect(report.fixes.length).toBeGreaterThan(0);
    expect(report.fixes[0]?.points).toBeGreaterThan(0);
    expect(findCheck(report, 'robots-ai').score).toBe(0);
  });

  it('stops when robots.txt blocks our own bot', async () => {
    const routes = withRoutes({
      'https://good.example/robots.txt': 'User-agent: *\nDisallow: /',
    });
    await expect(auditFixture({ routes })).rejects.toMatchObject({ code: 'robots-blocked' });
  });

  it('stops at a login wall', async () => {
    const routes = withRoutes({
      'https://good.example/': { status: 401, body: 'Sign in' },
    });
    await expect(auditFixture({ routes })).rejects.toMatchObject({ code: 'login-required' });
  });

  it('stops when the page redirects to another domain', async () => {
    const routes = withRoutes({
      'https://good.example/': { status: 302, location: 'https://evil.example/' },
    });
    await expect(auditFixture({ routes })).rejects.toMatchObject({ code: 'blocked-url' });
  });

  it('times out on a server that never answers', async () => {
    const routes = withRoutes({
      'https://good.example/': { never: true },
    });
    await expect(auditFixture({ routes, timeoutMs: 50 })).rejects.toMatchObject({ code: 'timeout' });
  });

  it('makes one HTML request per URL and caps total requests', async () => {
    const fetcher = createMockFetch(goodRoutes);
    await auditSite('https://good.example/', { fetcher, now: new Date(), allowPrivate: true });
    const pageCalls = fetcher.calls.filter((call) => call.url === 'https://good.example/');
    expect(pageCalls).toHaveLength(2);
    expect(pageCalls.filter((call) => call.accept.startsWith('text/html'))).toHaveLength(1);
    expect(fetcher.calls.filter((call) => call.url.endsWith('/robots.txt'))).toHaveLength(1);
    expect(fetcher.calls.length).toBeLessThanOrEqual(14);
  });

  it('returns an AuditError for an invalid address', async () => {
    await expect(auditSite('not a url', { fetcher: createMockFetch(goodRoutes) })).rejects.toBeInstanceOf(AuditError);
  });
});
