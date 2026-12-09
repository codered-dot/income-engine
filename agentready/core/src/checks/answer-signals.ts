import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';
import { resolveUrl } from '../util.js';

function hasFaqPage(context: SiteContext): boolean {
  return context.dom.jsonLd.some(
    (block) => block.error === null && /"@type"\s*:\s*"FAQPage"/.test(JSON.stringify(block.value)),
  );
}

/**
 * 12 points: title (2), meta description (2), canonical (2), Open Graph (2),
 * language signal (1), Q&A block (2) and question headings (1).
 */
export function checkAnswerSignals(context: SiteContext): CheckResult {
  const { dom } = context;
  const title = dom.title?.trim() ?? '';
  const description = (dom.meta.description ?? '').trim();
  const canonical = dom.links.find((link) => link.rel.split(/\s+/).includes('canonical'));
  const canonicalUrl = canonical ? resolveUrl(canonical.href, context.finalUrl) : null;
  const ogKeys = ['og:title', 'og:description', 'og:image'].filter((key) => Boolean(dom.meta[key]));
  const hreflangs = dom.links.filter((link) => link.rel.includes('alternate') && Boolean(link.hreflang));
  const faqPage = hasFaqPage(context);
  const visibleQa = dom.detailsCount >= 2;
  const questionHeadings = dom.questionHeadings;

  let score = 0;
  if (title.length >= 15 && title.length <= 65) score += 2;
  else if (title.length > 0) score += 1;

  if (description.length >= 50 && description.length <= 160) score += 2;
  else if (description.length > 0) score += 1;

  if (canonical && canonicalUrl) score += canonical.href.startsWith('http') ? 2 : 1;

  if (ogKeys.length === 3) score += 2;
  else if (ogKeys.length === 2) score += 1;

  if (dom.lang || hreflangs.length > 0) score += 1;

  if (faqPage || visibleQa) score += 2;
  else if (questionHeadings >= 2) score += 1;

  if (questionHeadings >= 2) score += 1;

  const missing = [
    !title && 'title',
    !description && 'meta description',
    !canonical && 'canonical',
    ogKeys.length < 3 && 'Open Graph image/description',
    !faqPage && !visibleQa && 'Q&A block',
  ].filter((value): value is string => Boolean(value));

  const evidence = [
    {
      label: 'Title',
      value: title ? `${title.length} characters: "${title}"` : 'missing',
      ok: title.length >= 15 && title.length <= 65,
    },
    {
      label: 'Meta description',
      value: description ? `${description.length} characters` : 'missing',
      ok: description.length >= 50 && description.length <= 160,
    },
    {
      label: 'Canonical',
      value: canonicalUrl ?? 'missing',
      ok: Boolean(canonicalUrl),
    },
    {
      label: 'Open Graph',
      value: ogKeys.length > 0 ? ogKeys.join(', ') : 'no Open Graph tags',
      ok: ogKeys.length === 3,
    },
    {
      label: 'Language',
      value: dom.lang ? `html lang="${dom.lang}"` : hreflangs.length > 0 ? `${hreflangs.length} hreflang links` : 'no language signal',
      ok: Boolean(dom.lang) || hreflangs.length > 0,
    },
    {
      label: 'Q&A block',
      value: faqPage ? 'FAQPage schema' : visibleQa ? `${dom.detailsCount} question/answer blocks` : `${questionHeadings} question headings`,
      ok: faqPage || visibleQa || questionHeadings >= 2,
    },
  ];

  const summary =
    score >= 12
      ? 'Answer-engine signals are complete: title, description, canonical, Open Graph, language and Q&A.'
      : `Missing or weak: ${missing.join(', ') || 'some fields are out of the recommended range'}.`;

  const fix: Fix | undefined = score >= 12
    ? undefined
    : {
        title: 'Complete the head and add a Q&A block',
        detail:
          'Write a unique title of 15–65 characters and a description of 50–160 characters that answers the page question. Add a self-referencing canonical, Open Graph title, description and a 1200×630 image. Put at least two real questions with short answers in the body and mark them up as FAQPage.',
        language: 'html',
        code: [
          '<title>Inventory software for bike shops | Example</title>',
          '<meta name="description" content="Track stock, orders and purchasing for independent bike shops. Works offline and syncs with your till. Plans from £49.">',
          '<link rel="canonical" href="https://example.com/inventory">',
          '<meta property="og:title" content="Inventory software for bike shops">',
          '<meta property="og:description" content="Stock, orders and purchasing in one place.">',
          '<meta property="og:image" content="https://example.com/og/inventory.png">',
          '',
          '<section>',
          '  <h2>Frequently asked questions</h2>',
          '  <h3>Does Example work offline?</h3>',
          '  <p>Yes. The mobile app queues changes and syncs when the connection returns.</p>',
          '  <h3>Can I import my current stock list?</h3>',
          '  <p>Yes. Upload a CSV and Example matches SKUs in under a minute.</p>',
          '</section>',
        ].join('\n'),
      };

  return makeCheck('answer-signals', score, summary, evidence, fix);
}
