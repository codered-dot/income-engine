import { describe, expect, it } from 'vitest';
import { checkExtractability } from '../../src/checks/extractability.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext } from '../helpers.js';

describe('check: content extractability', () => {
  it('passes static, substantial content', async () => {
    const check = checkExtractability(await getContext());
    expect(check.score).toBe(12);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'JavaScript dependency')?.ok).toBe(true);
  });

  it('fails an app shell with little HTML text', async () => {
    const check = checkExtractability(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBeLessThan(4);
    expect(check.evidence.find((item) => item.label === 'JavaScript dependency')?.value).toContain('app shell');
  });

  it('uses a provided renderer to compare raw and rendered text', async () => {
    const context = await getContext({ renderer: async () => 'x'.repeat(100) });
    const check = checkExtractability(context);
    expect(context.render.attempted).toBe(true);
    expect(check.evidence.find((item) => item.label === 'JavaScript dependency')?.value).toContain('rendered text');
    expect(check.score).toBe(12);
  });
});
