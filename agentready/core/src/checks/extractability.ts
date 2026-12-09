import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';

/**
 * 12 points: enough text (3), main-to-boilerplate ratio (3), readable
 * paragraphs (3), and content that exists without JavaScript (3).
 */
export function checkExtractability(context: SiteContext): CheckResult {
  const { dom, render } = context;
  const textLength = dom.totalText.length;
  const ratio = textLength > 0 ? dom.mainText.length / textLength : 0;
  const paragraphCount = dom.paragraphs.length;
  const words = dom.paragraphs.map((paragraph) => paragraph.split(/\s+/).filter(Boolean).length);
  const averageWords = words.length > 0 ? words.reduce((total, count) => total + count, 0) / words.length : 0;

  let textScore = 0;
  if (textLength >= 1200) textScore = 3;
  else if (textLength >= 600) textScore = 2;
  else if (textLength >= 200) textScore = 1;

  let ratioScore = 0;
  if (ratio >= 0.55) ratioScore = 3;
  else if (ratio >= 0.35) ratioScore = 2;
  else if (ratio >= 0.2) ratioScore = 1;

  let paragraphScore = 0;
  if (paragraphCount >= 3 && averageWords >= 8 && averageWords <= 150) paragraphScore = 3;
  else if (paragraphCount >= 2 && averageWords <= 200) paragraphScore = 1.5;

  let jsScore = 0;
  let jsValue = '';
  if (render.attempted && render.textLength !== null) {
    const raw = render.rawTextLength;
    const rendered = render.textLength;
    if (raw < 400 && rendered >= Math.max(800, raw * 2)) {
      jsScore = 0;
      jsValue = `${raw} characters in HTML, ${rendered} after rendering. The answer exists only after JavaScript.`;
    } else if (rendered > raw * 2 && rendered - raw > 800) {
      jsScore = 1.5;
      jsValue = `${rendered - raw} extra characters appear after rendering. Some content is JS-only.`;
    } else {
      jsScore = 3;
      jsValue = `HTML has ${raw} characters; rendered text has ${rendered}. Content is present in the HTML.`;
    }
  } else if (render.attempted) {
    jsScore = 1.5;
    jsValue = `Renderer failed: ${render.error ?? 'unknown error'}. JS-only content was not verified.`;
  } else if (dom.shellLikely) {
    jsScore = 0;
    jsValue = 'HTML looks like an app shell. Content is probably rendered by JavaScript.';
  } else if (textLength >= 600) {
    jsScore = 3;
    jsValue = 'Content is present in the raw HTML. No headless comparison was needed.';
  } else {
    jsScore = 1.5;
    jsValue = 'Little text in the HTML. JS-only rendering was not tested.';
  }

  const score = textScore + ratioScore + paragraphScore + jsScore;

  const evidence = [
    {
      label: 'Readable text',
      value: `${textLength} characters in ${paragraphCount} paragraph${paragraphCount === 1 ? '' : 's'}`,
      ok: textLength >= 600,
    },
    {
      label: 'Main content share',
      value: `${Math.round(ratio * 100)}% of the text is outside nav, header, footer and aside`,
      ok: ratio >= 0.55,
    },
    {
      label: 'Paragraph length',
      value: paragraphCount === 0 ? 'no paragraphs' : `average ${Math.round(averageWords)} words`,
      ok: paragraphScore === 3,
    },
    { label: 'JavaScript dependency', value: jsValue, ok: jsScore === 3 },
  ];

  const summary =
    score >= 12
      ? 'Content is static, substantial and easy to extract.'
      : jsScore === 0
        ? 'Content is hidden behind JavaScript or wrapped in too much boilerplate.'
        : `Extraction gaps: ${textLength < 600 ? 'thin text, ' : ''}${ratio < 0.55 ? 'too much boilerplate, ' : ''}${paragraphScore < 3 ? 'paragraph shape, ' : ''}${jsScore < 3 ? 'JS-only risk' : ''}`.replace(/, $/, '.');

  const fix: Fix | undefined = score >= 12
    ? undefined
    : {
        title: 'Render the answer into the HTML',
        detail:
          'Server-render or statically generate the main content. Keep the answer in main, not in a client-only root div. Use short paragraphs and a 60/40 text-to-markup balance. If a framework renders on the client, add SSG or a prerender step for public pages.',
        language: 'tsx',
        code: [
          '// Next.js App Router: this HTML is in the first response, not after hydration.',
          'export default async function Page() {',
          '  const product = await getProduct();',
          '  return (',
          '    <main>',
          '      <h1>{product.name}</h1>',
          '      <p>{product.summary}</p>',
          '      <h2>How it works</h2>',
          '      <p>{product.howItWorks}</p>',
          '    </main>',
          '  );',
          '}',
        ].join('\n'),
      };

  return makeCheck('extractability', score, summary, evidence, fix);
}
