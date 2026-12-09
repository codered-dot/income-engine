import { describe, expect, it } from 'vitest';
import { checkSemanticHtml } from '../../src/checks/semantic-html.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

const twoH1Page = `<!doctype html><html lang="en"><head><title>Two headings page</title></head>
<body>
  <header><nav><a href="/">Home</a></nav></header>
  <main>
    <h1>First title</h1>
    <h1>Second title</h1>
    <h2>Section</h2>
    <p>Text for the page.</p>
    <img src="/a.png" alt="A bike">
  </main>
  <footer>Footer</footer>
</body></html>`;

describe('check: semantic HTML', () => {
  it('passes clean structure with one H1', async () => {
    const check = checkSemanticHtml(await getContext());
    expect(check.score).toBe(12);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Image alt text')?.ok).toBe(true);
  });

  it('fails a page with no H1, skipped headings and missing alt text', async () => {
    const check = checkSemanticHtml(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBeLessThan(4);
    expect(check.status).toBe('fail');
    expect(check.evidence.find((item) => item.label === 'H1')?.value).toBe('none');
    expect(check.evidence.find((item) => item.label === 'Landmarks')?.ok).toBe(false);
  });

  it('penalises multiple H1 elements', async () => {
    const routes = withRoutes({
      'https://good.example/': { body: twoH1Page, headers: { 'content-type': 'text/html' } },
    });
    const check = checkSemanticHtml(await getContext({ routes }));
    expect(check.score).toBe(9);
    expect(check.evidence.find((item) => item.label === 'H1')?.value).toContain('2 H1');
  });
});
