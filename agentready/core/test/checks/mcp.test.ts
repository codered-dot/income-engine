import { describe, expect, it } from 'vitest';
import { checkMcp } from '../../src/checks/mcp.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: MCP discovery', () => {
  it('passes a complete server card', async () => {
    const check = checkMcp(await getContext());
    expect(check.score).toBe(6);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Server card fields')?.ok).toBe(true);
  });

  it('fails when no discovery file exists', async () => {
    const check = checkMcp(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(0);
    expect(check.fix?.code).toContain('streamable-http');
  });

  it('gives 3 points for a file that is not valid JSON', async () => {
    const routes = withRoutes({
      'https://good.example/.well-known/mcp.json': {
        body: '{ "name": "x", }',
        headers: { 'content-type': 'application/json' },
      },
      'https://good.example/.well-known/mcp/server-card.json': { status: 404, body: 'missing' },
    });
    const check = checkMcp(await getContext({ routes }));
    expect(check.score).toBe(3);
    expect(check.status).toBe('partial');
  });

  it('accepts the SEP-1649 server-card location', async () => {
    const routes = withRoutes({
      'https://good.example/.well-known/mcp.json': { status: 404, body: 'missing' },
    });
    const check = checkMcp(await getContext({ routes }));
    expect(check.score).toBe(6);
    expect(check.evidence[1]?.label).toBe('/.well-known/mcp/server-card.json');
  });
});
