import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';

/**
 * 6 points: the sitemap exists (3), lists pages (1), and is fresh (2).
 * Fresh means the newest lastmod is no older than 90 days.
 */
export function checkSitemap(context: SiteContext): CheckResult {
  const sitemap = context.sitemap;
  const exists = sitemap.probe?.found ?? false;
  let score = 0;
  if (exists) score += 3;
  if (exists && sitemap.urlCount > 0) score += 1;
  if (exists && sitemap.newestAgeDays !== null) {
    if (sitemap.newestAgeDays <= 90) score += 2;
    else if (sitemap.newestAgeDays <= 365) score += 1;
  } else if (exists && sitemap.urlCount > 0) {
    // No lastmod at all: presence is useful, freshness is unproven.
    score += 1;
  }

  const evidence = [
    {
      label: 'Sitemap',
      value: exists
        ? `found at ${sitemap.probe?.finalUrl ?? context.origin}`
        : sitemap.probe?.error
          ? `not available: ${sitemap.probe.error}`
          : 'not found at /sitemap.xml or a robots.txt Sitemap line',
      ok: exists,
    },
    {
      label: 'Format',
      value: sitemap.kind === 'index' ? 'sitemap index' : sitemap.kind === 'urlset' ? 'urlset' : 'not a sitemap',
      ok: sitemap.kind !== 'none',
    },
    {
      label: 'Entries',
      value: `${sitemap.urlCount} ${sitemap.kind === 'index' ? 'child sitemaps' : 'URLs'}`,
      ok: sitemap.urlCount > 0,
    },
    {
      label: 'Newest lastmod',
      value:
        sitemap.newestAgeDays === null
          ? 'no <lastmod> values'
          : `${sitemap.newestAgeDays} days old (${sitemap.newestLastmod?.slice(0, 10)})`,
      ok: sitemap.newestAgeDays !== null && sitemap.newestAgeDays <= 90,
    },
  ];

  const summary = !exists
    ? 'No sitemap found. Agents must guess which pages exist.'
    : sitemap.urlCount === 0
      ? 'Sitemap found but it lists no pages.'
      : sitemap.newestAgeDays === null
        ? `Sitemap lists ${sitemap.urlCount} pages but has no lastmod dates.`
        : `Sitemap lists ${sitemap.urlCount} pages; newest lastmod is ${sitemap.newestAgeDays} days old.`;

  const fix: Fix | undefined = exists && sitemap.urlCount > 0 && sitemap.newestAgeDays !== null && sitemap.newestAgeDays <= 90
    ? undefined
    : {
        title: 'Publish a fresh sitemap.xml',
        detail:
          'List every public page with a real lastmod date, update it on deploy, and point to it from robots.txt with a Sitemap: line. Keep it under 50,000 URLs per file and split larger sites into an index.',
        language: 'xml',
        code: [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          '  <url>',
          `    <loc>${context.finalUrl}</loc>`,
          `    <lastmod>${context.now.toISOString().slice(0, 10)}</lastmod>`,
          '  </url>',
          '</urlset>',
        ].join('\n'),
      };

  return makeCheck('sitemap', score, summary, evidence, fix);
}
