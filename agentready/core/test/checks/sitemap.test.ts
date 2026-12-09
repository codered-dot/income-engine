import { describe, expect, it } from 'vitest';
import { checkSitemap } from '../../src/checks/sitemap.js';
import { badRoutes } from '../fixtures/bad.js';
import { getContext, withRoutes } from '../helpers.js';

describe('check: sitemap', () => {
  it('passes a fresh sitemap', async () => {
    const check = checkSitemap(await getContext());
    expect(check.score).toBe(6);
    expect(check.status).toBe('pass');
    expect(check.evidence.find((item) => item.label === 'Newest lastmod')?.ok).toBe(true);
  });

  it('fails when no sitemap exists', async () => {
    const check = checkSitemap(await getContext({ routes: badRoutes, url: 'http://bad.example/' }));
    expect(check.score).toBe(0);
    expect(check.fix?.language).toBe('xml');
  });

  it('gives 4 points for a stale sitemap', async () => {
    const routes = withRoutes({
      'https://good.example/sitemap.xml': {
        body: '<?xml version="1.0"?><urlset><url><loc>https://good.example/</loc><lastmod>2024-01-01</lastmod></url></urlset>',
        headers: { 'content-type': 'application/xml' },
      },
    });
    const check = checkSitemap(await getContext({ routes }));
    expect(check.score).toBe(4);
    expect(check.status).toBe('partial');
  });

  it('gives 5 points for a sitemap without lastmod dates', async () => {
    const routes = withRoutes({
      'https://good.example/sitemap.xml': {
        body: '<?xml version="1.0"?><urlset><url><loc>https://good.example/</loc></url></urlset>',
        headers: { 'content-type': 'application/xml' },
      },
    });
    const check = checkSitemap(await getContext({ routes }));
    expect(check.score).toBe(5);
    expect(check.evidence.find((item) => item.label === 'Newest lastmod')?.value).toContain('no <lastmod>');
  });
});
