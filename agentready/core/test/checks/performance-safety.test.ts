import { describe, expect, it } from 'vitest';
import { checkPerformanceSafety } from '../../src/checks/performance-safety.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: performance and safety', () => {
  it('passes HTTPS, speed, compression, headers and a clean page', async () => {
    const check = checkPerformanceSafety(await getContext());
    expect(check.score).toBe(6);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Security headers')?.ok).toBe(true);
  });

  it('fails plain HTTP with no headers and an overlay', async () => {
    const check = checkPerformanceSafety(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(2);
    expect(check.evidence.find((item) => item.label === 'HTTPS')?.ok).toBe(false);
    expect(check.evidence.find((item) => item.label === 'Interstitials and indexing')?.ok).toBe(false);
  });

  it('reports missing compression and security headers', async () => {
    const routes = withRoutes({
      'https://good.example/': { body: '<html><body><main><h1>Plain</h1></main></body></html>', headers: { 'content-type': 'text/html' } },
    });
    const check = checkPerformanceSafety(await getContext({ routes }));
    expect(check.evidence.find((item) => item.label === 'Compression')?.ok).toBe(false);
    expect(check.evidence.find((item) => item.label === 'Security headers')?.value).toContain('0 of 6');
    expect(check.score).toBe(4);
  });
});
