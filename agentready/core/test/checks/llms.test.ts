import { describe, expect, it } from 'vitest';
import { checkLlmsTxt } from '../../src/checks/llms.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: llms.txt', () => {
  it('passes a full llms.txt and llms-full.txt', async () => {
    const check = checkLlmsTxt(await getContext());
    expect(check.score).toBe(10);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === '/llms-full.txt')?.ok).toBe(true);
  });

  it('fails when neither file exists', async () => {
    const check = checkLlmsTxt(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(0);
    expect(check.status).toBe('fail');
    expect(check.fix?.code).toContain('# Example Inc');
  });

  it('gives 5 points for presence without structure', async () => {
    const routes = withRoutes({
      'https://good.example/llms.txt': { body: 'hello there, no structure at all', headers: { 'content-type': 'text/plain' } },
      'https://good.example/llms-full.txt': { status: 404, body: 'missing' },
    });
    const check = checkLlmsTxt(await getContext({ routes }));
    expect(check.score).toBe(5);
    expect(check.status).toBe('partial');
  });

  it('counts llms-full.txt when llms.txt is missing', async () => {
    const routes = withRoutes({
      'https://good.example/llms.txt': { status: 404, body: 'missing' },
    });
    const check = checkLlmsTxt(await getContext({ routes }));
    expect(check.score).toBe(2);
    expect(check.status).toBe('fail');
  });
});
