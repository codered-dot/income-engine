import { describe, expect, it } from 'vitest';
import { checkMachineInterfaces } from '../../src/checks/machine-interfaces.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: machine interfaces', () => {
  it('passes OpenAPI, feed, API link and discovery link', async () => {
    const check = checkMachineInterfaces(await getContext());
    expect(check.score).toBe(6);
    expect(check.status).toBe('pass');
  });

  it('fails when no interface exists', async () => {
    const check = checkMachineInterfaces(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(0);
    expect(check.fix?.code).toContain('openapi: 3.1.0');
  });

  it('gives 1 point for invalid OpenAPI JSON', async () => {
    const routes = withRoutes({
      'https://good.example/openapi.json': {
        body: '{ "hello": "world" }',
        headers: { 'content-type': 'application/json' },
      },
      'https://good.example/.well-known/openapi.json': { status: 404, body: 'missing' },
      'https://good.example/feed.xml': { status: 404, body: 'missing' },
    });
    const check = checkMachineInterfaces(await getContext({ routes }));
    // 1 point for unusable OpenAPI JSON, 1 for the API link, 1 for the JSON alternate link.
    expect(check.score).toBe(3);
    expect(check.evidence.find((item) => item.label === 'OpenAPI')?.ok).toBe(false);
  });
});
