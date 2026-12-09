import { describe, expect, it } from 'vitest';
import { checkMarkdownNegotiation } from '../../src/checks/markdown.js';
import { goodPage } from '../fixtures/good.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: Markdown content negotiation', () => {
  it('passes when the server returns text/markdown', async () => {
    const check = checkMarkdownNegotiation(await getContext());
    expect(check.score).toBe(8);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Content-Type')?.value).toContain('text/markdown');
  });

  it('fails when the server always returns HTML', async () => {
    const routes = withRoutes({
      'https://good.example/': { body: goodPage, headers: { 'content-type': 'text/html; charset=utf-8' } },
    });
    const check = checkMarkdownNegotiation(await getContext({ routes }));
    expect(check.score).toBe(0);
    expect(check.evidence.find((item) => item.label === 'Content-Type')?.value).toContain('text/html');
    expect(check.fix?.code).toContain("vary: 'Accept'");
  });

  it('gives 6 points for plain text with Markdown structure', async () => {
    const routes = withRoutes({
      'https://good.example/': (_url, accept) =>
        accept.includes('text/markdown')
          ? { body: '# Title\n\n[A link](https://good.example/x)', headers: { 'content-type': 'text/plain' } }
          : { body: goodPage, headers: { 'content-type': 'text/html' } },
    });
    const check = checkMarkdownNegotiation(await getContext({ routes }));
    expect(check.score).toBe(6);
    expect(check.status).toBe('partial');
  });
});
