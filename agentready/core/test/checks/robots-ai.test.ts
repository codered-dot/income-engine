import { describe, expect, it } from 'vitest';
import { checkRobotsAi } from '../../src/checks/robots-ai.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: AI crawler access', () => {
  it('passes when all five crawlers are allowed', async () => {
    const check = checkRobotsAi(await getContext());
    expect(check.score).toBe(10);
    expect(check.status).toBe('pass');
    expect(check.evidence.filter((item) => item.ok === true)).toHaveLength(6);
  });

  it('fails when every AI crawler is blocked', async () => {
    const context = await getContext({ routes: badRoutes, url: 'http://bad.example/' });
    const check = checkRobotsAi(context);
    expect(check.score).toBe(0);
    expect(check.status).toBe('fail');
    expect(check.evidence.filter((item) => item.value.startsWith('blocked'))).toHaveLength(5);
    expect(check.fix?.code).toContain('User-agent: GPTBot');
  });

  it('gives partial credit when one crawler is blocked', async () => {
    const routes = withRoutes({
      'https://good.example/robots.txt': 'User-agent: *\nAllow: /\n\nUser-agent: CCBot\nDisallow: /\n',
    });
    const check = checkRobotsAi(await getContext({ routes }));
    expect(check.score).toBe(8);
    expect(check.status).toBe('partial');
    expect(check.fix?.title).toContain('CCBot');
  });

  it('treats a missing robots.txt as allowed', async () => {
    const routes = withRoutes({
      'https://good.example/robots.txt': { status: 404, body: 'not found' },
    });
    const check = checkRobotsAi(await getContext({ routes }));
    expect(check.score).toBe(10);
    expect(check.evidence[0]?.value).toContain('no robots.txt');
  });
});
