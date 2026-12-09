import { AuditError } from '@agentready/core';
import { describe, expect, it } from 'vitest';
import { reportHash } from '../src/share.js';
import { createWorker, type ExecutionContextLike, type WorkerModule } from '../src/worker.js';
import { createMemoryStore } from '../src/store.js';
import { createRateLimiter } from '../src/rate-limit.js';
import { FIXED_NOW, makeReport } from './fixtures.js';

const ctx: ExecutionContextLike = {
  waitUntil: (promise) => {
    void promise.catch(() => undefined);
  },
};

function buildWorker(options: { report?: ReturnType<typeof makeReport>; error?: AuditError; perMinute?: number } = {}) {
  const report = options.report ?? makeReport();
  const store = createMemoryStore(() => FIXED_NOW.getTime());
  const worker = createWorker({
    audit: async () => {
      if (options.error) throw options.error;
      return report;
    },
    store,
    limiter: createRateLimiter({ perMinute: options.perMinute ?? 100, perDay: 1_000 }),
    now: () => FIXED_NOW,
  });
  return { worker, store, report };
}

function call(worker: WorkerModule, path: string, init?: RequestInit): Promise<Response> {
  return worker.fetch(new Request(`https://app.test${path}`, init), { SITE_URL: 'https://app.test' }, ctx);
}

describe('landing page', () => {
  it('renders the landing page with exactly three proof points and an accessible form', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    const html = await response.text();
    expect(html).toContain('Your website is invisible to AI agents.');
    expect(html.match(/class="proof"/g) ?? []).toHaveLength(3);
    expect(html).toContain('<label for="url">Your website</label>');
    expect(html).toContain('Audit my site — free');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('rel="canonical" href="https://app.test/"');
  });

  it('serves Markdown when Accept asks for it', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/', { headers: { accept: 'text/markdown' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/markdown');
    const markdown = await response.text();
    expect(markdown.startsWith('# AgentReady')).toBe(true);
    expect(markdown).toContain('AI crawler access');
    expect(markdown).toContain('https://app.test/api');
  });

  it('answers HEAD without a body', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/', { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });
});

describe('agent-readiness files', () => {
  it('serves robots.txt that allows AI crawlers', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/robots.txt');
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('User-agent: GPTBot');
    expect(body).toContain('Sitemap: https://app.test/sitemap.xml');
    expect(body).toContain('Disallow: /api/audit');
  });

  it('serves llms.txt, MCP card, sitemap, feed and OpenAPI', async () => {
    const { worker } = buildWorker();

    const llms = await call(worker, '/llms.txt');
    const llmsBody = await llms.text();
    expect(llms.status).toBe(200);
    expect(llmsBody.startsWith('# AgentReady')).toBe(true);
    expect(llmsBody).toContain('https://app.test/openapi.json');

    const mcp = await call(worker, '/.well-known/mcp.json');
    const mcpBody = (await mcp.json()) as { name: string; tools: unknown[] };
    expect(mcp.status).toBe(200);
    expect(mcpBody.name).toBe('agentready-audit');
    expect(Array.isArray(mcpBody.tools)).toBe(true);

    const sitemap = await call(worker, '/sitemap.xml');
    expect(await sitemap.text()).toContain('<urlset');

    const feed = await call(worker, '/feed.xml');
    expect(await feed.text()).toContain('<rss');

    const openapi = await call(worker, '/openapi.json');
    const spec = (await openapi.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe('3.1.0');
    expect(Object.keys(spec.paths)).toContain('/api/audit');

    const api = await call(worker, '/api');
    const docs = (await api.json()) as { endpoints: unknown[] };
    expect(docs.endpoints.length).toBeGreaterThan(1);
  });

  it('serves a generic OG image', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/og.png');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});

describe('audit API', () => {
  it('accepts JSON, stores the report and serves report, JSON and OG routes', async () => {
    const { worker } = buildWorker();
    const report = makeReport();
    const hash = await reportHash(report);

    const response = await call(worker, '/api/audit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ url: 'example.com' }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { hash: string; score: number; grade: string; url: string };
    expect(body).toEqual({ hash, score: 82, grade: 'B', url: 'https://example.com/' });

    const page = await call(worker, `/r/${hash}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('example.com');
    expect(html).toContain('82');
    expect(html).toContain('Fix these first');
    expect(html).toContain('/r/' + hash + '/og.png');

    const api = await call(worker, `/api/report/${hash}`);
    expect(api.status).toBe(200);
    expect(((await api.json()) as { score: number }).score).toBe(82);

    const og = await call(worker, `/r/${hash}/og.png`);
    expect(og.status).toBe(200);
    expect(og.headers.get('content-type')).toBe('image/png');
    const png = new Uint8Array(await og.arrayBuffer());
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it('redirects a form post to the report', async () => {
    const { worker } = buildWorker();
    const report = makeReport();
    const hash = await reportHash(report);
    const response = await call(worker, '/api/audit', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'text/html',
        'x-forwarded-for': '203.0.113.11',
      },
      body: new URLSearchParams({ url: 'example.com' }).toString(),
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/r/${hash}`);
  });

  it('returns a 400 for an invalid address', async () => {
    const { worker } = buildWorker({ error: new AuditError('invalid-url', 'Enter a website address.') });
    const response = await call(worker, '/api/audit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '203.0.113.12' },
      body: JSON.stringify({ url: 'nope' }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string; code: string };
    expect(body.code).toBe('invalid-url');
    expect(body.error).toContain('website address');
  });

  it('re-renders the form with an error for an HTML client', async () => {
    const { worker } = buildWorker({ error: new AuditError('robots-blocked', 'robots.txt blocks the audit bot.') });
    const response = await call(worker, '/api/audit', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'text/html',
        'x-forwarded-for': '203.0.113.13',
      },
      body: 'url=example.com',
    });
    expect(response.status).toBe(403);
    const html = await response.text();
    expect(html).toContain('robots.txt blocks the audit bot.');
    expect(html).toContain('value="example.com"');
  });

  it('rate limits repeated audits from one address', async () => {
    const { worker } = buildWorker({ perMinute: 1 });
    const request = () =>
      call(worker, '/api/audit', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '203.0.113.14' },
        body: JSON.stringify({ url: 'example.com' }),
      });

    expect((await request()).status).toBe(200);
    const limited = await request();
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
    const body = (await limited.json()) as { code: string };
    expect(body.code).toBe('rate-limited');
  });

  it('rejects an empty URL', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/api/audit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '203.0.113.15' },
      body: JSON.stringify({ url: '   ' }),
    });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe('invalid-url');
  });
});

describe('reports and errors', () => {
  it('returns 404 for an unknown report and an unknown page', async () => {
    const { worker } = buildWorker();
    const missing = await call(worker, '/r/aaaaaaaaaaaaaaaa');
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('Report not found.');

    const unknown = await call(worker, '/not-a-route');
    expect(unknown.status).toBe(404);
    expect(await unknown.text()).toContain('Page not found.');

    const missingApi = await call(worker, '/api/report/aaaaaaaaaaaaaaaa');
    expect(missingApi.status).toBe(404);
  });

  it('escapes hostile text from a stored report', async () => {
    const { worker, store } = buildWorker();
    const evil = makeReport({
      host: '<script>alert(1)</script>.example',
      page: { title: '<img src=x onerror=alert(2)>', description: null },
      checks: [
        {
          id: 'semantic-html',
          title: '<b>Bold</b> check',
          maxScore: 12,
          score: 0,
          status: 'fail',
          summary: '<script>alert(3)</script>',
          evidence: [{ label: 'Value', value: '<iframe src=evil></iframe>', ok: false }],
        },
      ],
      fixes: [
        {
          title: '<script>alert(4)</script>',
          detail: '<img src=x onerror=alert(5)>',
          code: '<script>alert(6)</script>',
          checkId: 'semantic-html',
          checkTitle: 'Semantic',
          points: 12,
          status: 'fail',
        },
      ],
    });
    await store.put('abcdef1234567890', evil);

    const response = await call(worker, '/r/abcdef1234567890');
    const html = await response.text();
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(2)&gt;');
    expect(html).toContain('&lt;iframe src=evil&gt;&lt;/iframe&gt;');
    expect(html).not.toContain('<script>alert(1)');
    expect(html).not.toContain('<img src=x onerror=alert(2)');
    expect(html).not.toContain('<iframe src=evil>');
  });

  it('counts page views without storing the visitor', async () => {
    const { worker, store } = buildWorker();
    const report = makeReport();
    const hash = await reportHash(report);
    const created = await call(worker, '/api/audit', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': '203.0.113.16' },
      body: JSON.stringify({ url: 'example.com' }),
    });
    expect(created.status).toBe(200);

    await call(worker, `/r/${hash}`);
    await call(worker, `/r/${hash}`);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const stats = await store.stats();
    expect(stats.reports).toBe(1);
    expect(stats.views).toBe(2);
  });

  it('returns 405 for a wrong method', async () => {
    const { worker } = buildWorker();
    const response = await call(worker, '/health', { method: 'POST' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
  });
});
