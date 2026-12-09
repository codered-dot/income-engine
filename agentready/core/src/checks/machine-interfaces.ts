import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, ResourceProbe, SiteContext } from '../types.js';

function parseSpec(probe: ResourceProbe | undefined): { json: Record<string, unknown> | null; valid: boolean } {
  if (!probe?.found) return { json: null, valid: false };
  try {
    const value: unknown = JSON.parse(probe.text);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return { json: null, valid: false };
    const json = value as Record<string, unknown>;
    const hasVersion = typeof json.openapi === 'string' || typeof json.swagger === 'string';
    const hasPaths = json.paths !== null && typeof json.paths === 'object' && !Array.isArray(json.paths);
    return { json, valid: hasVersion && hasPaths };
  } catch {
    return { json: null, valid: false };
  }
}

/**
 * 6 points: a valid OpenAPI description (2), a real RSS/Atom feed (2),
 * an API link in the page (1), and a machine-readable discovery link (1).
 */
export function checkMachineInterfaces(context: SiteContext): CheckResult {
  const openapi = parseSpec(context.files['openapi.json']);
  const openapiWellKnown = parseSpec(context.files['openapi-well-known.json']);
  const spec = openapi.valid ? openapi : openapiWellKnown.valid ? openapiWellKnown : openapi.json ? openapi : openapiWellKnown;

  const feed = context.files.feed;
  const feedValid = Boolean(feed?.found && /<(rss|feed|rdf:RDF)\b/i.test(feed.text));

  const apiLink = context.dom.links.find((link) => /(^|\/)(api|graphql)(\/|$)|^https?:\/\/api\./i.test(link.href));
  const linkHeader = context.headers.link ?? '';
  const discovery =
    /\brel\s*=\s*"?api"?/i.test(linkHeader) ||
    context.dom.links.some((link) => link.rel.includes('alternate') && (link.type ?? '').includes('application/json'));

  let score = 0;
  if (spec.valid) score += 2;
  else if (spec.json) score += 1;
  if (feedValid) score += 2;
  else if (feed?.found) score += 1;
  if (apiLink) score += 1;
  if (discovery) score += 1;

  const evidence = [
    {
      label: 'OpenAPI',
      value: spec.valid
        ? 'valid description with paths'
        : spec.json
          ? 'JSON found but no openapi/swagger version or paths'
          : 'not found at /openapi.json or /.well-known/openapi.json',
      ok: spec.valid,
    },
    {
      label: 'Feed',
      value: feedValid ? `RSS/Atom feed at ${feed?.finalUrl}` : feed?.found ? 'feed found but not RSS or Atom' : 'no feed found',
      ok: feedValid,
    },
    {
      label: 'API link',
      value: apiLink ? apiLink.href : 'no /api or api. link in the page',
      ok: Boolean(apiLink),
    },
    {
      label: 'Discovery link',
      value: discovery ? 'machine-readable alternate or rel="api" link present' : 'no machine-readable discovery link',
      ok: discovery,
    },
  ];

  const summary = spec.valid && feedValid
    ? 'The site exposes structured interfaces: OpenAPI, a feed and a discovery link.'
    : `Interface gaps: ${!spec.valid ? 'OpenAPI, ' : ''}${!feedValid ? 'RSS/Atom feed, ' : ''}${!apiLink ? 'API link, ' : ''}${!discovery ? 'discovery link' : ''}`.replace(/, $/, '.');

  const fix: Fix | undefined = score >= 6
    ? undefined
    : {
        title: 'Expose a machine interface',
        detail:
          'Publish an OpenAPI 3.1 file at /openapi.json. Serve RSS or Atom for your updates and add <link rel="alternate" type="application/rss+xml"> in the head. Link the API from the page so a crawler can find it.',
        language: 'yaml',
        code: [
          'openapi: 3.1.0',
          'info:',
          '  title: Example Inventory API',
          '  version: 1.0.0',
          'paths:',
          '  /products:',
          '    get:',
          '      summary: List products',
          '      responses:',
          "        '200':",
          '          description: A list of products',
          '',
          '# In the HTML head:',
          '# <link rel="alternate" type="application/rss+xml" href="/feed.xml">',
        ].join('\n'),
      };

  return makeCheck('machine-interfaces', score, summary, evidence, fix);
}
