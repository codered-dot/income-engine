import { describe, expect, it } from 'vitest';
import { checkAnswerSignals } from '../../src/checks/answer-signals.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: answer-engine signals', () => {
  it('passes complete head and Q&A signals', async () => {
    const check = checkAnswerSignals(await getContext());
    expect(check.score).toBe(12);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Q&A block')?.value).toBe('FAQPage schema');
  });

  it('fails when only a short title exists', async () => {
    const check = checkAnswerSignals(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(1);
    expect(check.status).toBe('fail');
    expect(check.evidence.find((item) => item.label === 'Canonical')?.value).toBe('missing');
  });

  it('penalises a description outside the useful range', async () => {
    const routes = withRoutes({
      'https://good.example/': (_url, accept) => {
        if (accept.includes('text/markdown')) {
          return { body: '# Markdown', headers: { 'content-type': 'text/markdown' } };
        }
        return {
          body: `<!doctype html><html lang="en"><head>
            <title>Short title for the test</title>
            <meta name="description" content="Too short">
            <link rel="canonical" href="https://good.example/">
            <meta property="og:title" content="OG">
            <meta property="og:description" content="OG">
            <meta property="og:image" content="https://good.example/og.png">
          </head><body><main><h1>Title</h1><p>Body text.</p></main></body></html>`,
          headers: { 'content-type': 'text/html' },
        };
      },
    });
    const check = checkAnswerSignals(await getContext({ routes }));
    expect(check.score).toBe(8);
    expect(check.evidence.find((item) => item.label === 'Meta description')?.ok).toBe(false);
  });
});
