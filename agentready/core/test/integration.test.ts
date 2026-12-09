import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auditSite } from '../src/index.js';
import { goodRoutes } from './fixtures/good.js';
import { resolveRoute } from './mock.js';

let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer((request, response) => {
    // Fixtures are keyed by the canonical https host; map the request path onto it.
    const url = new URL(request.url ?? '/', 'https://good.example');
    const route = resolveRoute(goodRoutes, url, String(request.headers.accept ?? ''));
    if (route === undefined) {
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('Not found');
      return;
    }
    const config = typeof route === 'string' ? { body: route } : route;
    if (config.location) {
      response.writeHead(config.status ?? 302, { location: config.location });
      response.end();
      return;
    }
    const headers: Record<string, string> = { ...(config.headers ?? { 'content-type': 'text/html; charset=utf-8' }) };
    // Node's fetch decompresses responses itself, so the fixture header would lie.
    delete headers['content-encoding'];
    response.writeHead(config.status ?? 200, headers);
    response.end(config.body ?? '');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});

describe('local mock server integration', () => {
  it('audits a real HTTP server end to end', async () => {
    const report = await auditSite(`${base}/`, { allowPrivate: true, now: new Date('2026-12-09T12:00:00Z') });
    expect(report.score).toBeGreaterThanOrEqual(95);
    expect(report.checks).toHaveLength(11);
    expect(report.stats.requests).toBeGreaterThan(0);
    expect(report.stats.https).toBe(false);
    expect(report.url).toBe(`${base}/`);
  });

  it('reports a 404 as an http-error', async () => {
    await expect(
      auditSite(`${base}/missing`, { allowPrivate: true, now: new Date('2026-12-09T12:00:00Z') }),
    ).rejects.toMatchObject({ code: 'http-error' });
  });
});
