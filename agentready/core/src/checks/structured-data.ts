import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';

function collectTypes(value: unknown, types: Set<string>, depth = 0): void {
  if (depth > 6 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const item of value) collectTypes(item, types, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  const type = record['@type'];
  if (typeof type === 'string') types.add(type);
  if (Array.isArray(type)) {
    for (const item of type) if (typeof item === 'string') types.add(item);
  }
  for (const nested of Object.values(record)) collectTypes(nested, types, depth + 1);
}

function hasSchemaContext(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasSchemaContext);
  if (value === null || typeof value !== 'object') return false;
  const context = (value as Record<string, unknown>)['@context'];
  if (typeof context === 'string') return context.toLowerCase().includes('schema.org');
  if (Array.isArray(context)) return context.some((entry) => typeof entry === 'string' && entry.toLowerCase().includes('schema.org'));
  return false;
}

const ORGANIZATION_TYPES = new Set(['Organization', 'LocalBusiness', 'Corporation', 'OnlineBusiness', 'NGO']);
const OFFER_TYPES = new Set(['Product', 'Service', 'SoftwareApplication', 'Offer', 'Course', 'Event']);
const FAQ_TYPES = new Set(['FAQPage', 'QAPage']);
const BREADCRUMB_TYPES = new Set(['BreadcrumbList']);

/**
 * 12 points: valid schema.org JSON-LD (4), Organization (2), Product/Service
 * (2), FAQ (2) and Breadcrumb (2). @graph and nested nodes are traversed.
 */
export function checkStructuredData(context: SiteContext): CheckResult {
  const blocks = context.dom.jsonLd;
  const invalid = blocks.filter((block) => block.error !== null);
  const valid = blocks.filter((block) => block.error === null && hasSchemaContext(block.value));
  const types = new Set<string>();
  for (const block of valid) collectTypes(block.value, types);

  const hasOrganization = [...types].some((type) => ORGANIZATION_TYPES.has(type));
  const hasOffer = [...types].some((type) => OFFER_TYPES.has(type));
  const hasFaq = [...types].some((type) => FAQ_TYPES.has(type));
  const hasBreadcrumb = [...types].some((type) => BREADCRUMB_TYPES.has(type));

  let score = 0;
  if (valid.length > 0) score += 4;
  if (hasOrganization) score += 2;
  if (hasOffer) score += 2;
  if (hasFaq) score += 2;
  if (hasBreadcrumb) score += 2;

  const missing = [
    !hasOrganization && 'Organization',
    !hasOffer && 'Product or Service',
    !hasFaq && 'FAQPage',
    !hasBreadcrumb && 'BreadcrumbList',
  ].filter((value): value is string => Boolean(value));

  const evidence = [
    {
      label: 'JSON-LD blocks',
      value: `${blocks.length} found, ${valid.length} valid with schema.org context`,
      ok: valid.length > 0,
    },
    {
      label: 'Types found',
      value: types.size > 0 ? [...types].slice(0, 12).join(', ') : 'none',
      ok: types.size > 0,
    },
    {
      label: 'Coverage',
      value:
        missing.length === 0
          ? 'Organization, Product/Service, FAQ, Breadcrumb'
          : `missing ${missing.join(', ')}`,
      ok: missing.length === 0,
    },
    {
      label: 'Invalid blocks',
      value: invalid.length === 0 ? 'none' : `${invalid.length} block(s) failed to parse`,
      ok: invalid.length === 0,
    },
  ];

  const summary =
    valid.length === 0
      ? invalid.length > 0
        ? 'JSON-LD found but it does not parse as valid schema.org data.'
        : 'No JSON-LD. An agent must infer the business, offer and answers from prose.'
      : `Valid JSON-LD covers ${missing.length === 0 ? 'all four core types' : `${4 - missing.length} of 4 core types`}.`;

  const fix: Fix | undefined = score >= 12
    ? undefined
    : {
        title: 'Add complete schema.org JSON-LD',
        detail:
          'Put one JSON-LD script in the head. Use @graph to connect Organization, WebSite, Product/Service, FAQPage and BreadcrumbList with stable @id values. Every page should describe itself and point to the organization.',
        language: 'html',
        code: [
          '<script type="application/ld+json">',
          JSON.stringify(
            {
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'Organization',
                  '@id': 'https://example.com/#org',
                  name: 'Example Inc',
                  url: 'https://example.com/',
                  logo: 'https://example.com/logo.png',
                },
                {
                  '@type': 'Product',
                  name: 'Example Inventory',
                  description: 'Stock and order software for bike shops.',
                  brand: { '@id': 'https://example.com/#org' },
                  offers: { '@type': 'Offer', price: '49', priceCurrency: 'GBP' },
                },
                {
                  '@type': 'FAQPage',
                  mainEntity: [
                    {
                      '@type': 'Question',
                      name: 'Does Example work offline?',
                      acceptedAnswer: { '@type': 'Answer', text: 'Yes. The mobile app syncs when the connection returns.' },
                    },
                  ],
                },
                {
                  '@type': 'BreadcrumbList',
                  itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com/' },
                    { '@type': 'ListItem', position: 2, name: 'Pricing', item: 'https://example.com/pricing' },
                  ],
                },
              ],
            },
            null,
            2,
          ),
          '</script>',
        ].join('\n'),
      };

  return makeCheck('structured-data', score, summary, evidence, fix);
}
