import { describe, expect, it } from 'vitest';
import { checkStructuredData } from '../../src/checks/structured-data.js';
import type { Routes } from '../mock.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

function pageWithJsonLd(value: unknown): string {
  return `<!doctype html><html lang="en"><head><title>Schema test page</title>
  <script type="application/ld+json">${JSON.stringify(value)}</script></head>
  <body><main><h1>Schema test</h1><p>Some text for the parser to read.</p></main></body></html>`;
}

describe('check: structured data', () => {
  it('passes full Organization, Product, FAQ and Breadcrumb coverage', async () => {
    const check = checkStructuredData(await getContext());
    expect(check.score).toBe(12);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Coverage')?.ok).toBe(true);
  });

  it('fails when JSON-LD is missing or broken', async () => {
    const check = checkStructuredData(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(0);
    expect(check.evidence.find((item) => item.label === 'Invalid blocks')?.value).toContain('1');
  });

  it('gives 6 points for Organization only', async () => {
    const routes: Routes = {
      ...withRoutes({
        'https://good.example/': {
          body: pageWithJsonLd({
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: 'Example Inc',
            url: 'https://good.example/',
          }),
          headers: { 'content-type': 'text/html' },
        },
      }),
    };
    const check = checkStructuredData(await getContext({ routes }));
    expect(check.score).toBe(6);
    expect(check.status).toBe('partial');
    expect(check.fix?.code).toContain('@graph');
  });

  it('rejects JSON-LD without a schema.org context', async () => {
    const routes = withRoutes({
      'https://good.example/': {
        body: pageWithJsonLd({ '@context': 'https://example.com/schema', '@type': 'Organization' }),
        headers: { 'content-type': 'text/html' },
      },
    });
    const check = checkStructuredData(await getContext({ routes }));
    expect(check.score).toBe(0);
  });
});
