import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';

/**
 * 12 points: exactly one H1 (4), heading order without skipped levels (3),
 * landmarks (3) and image alt coverage (2).
 */
export function checkSemanticHtml(context: SiteContext): CheckResult {
  const { h1, headings, landmarks, images } = context.dom;

  let h1Score = 0;
  if (h1.length === 1) h1Score = 4;
  else if (h1.length > 1) h1Score = 1;

  let skipCount = 0;
  for (let index = 1; index < headings.length; index += 1) {
    const previous = headings[index - 1];
    const current = headings[index];
    if (previous && current && current.level - previous.level > 1) skipCount += 1;
  }
  let orderScore = 0;
  if (headings.length >= 2) {
    if (skipCount === 0) orderScore = 3;
    else if (skipCount <= 1) orderScore = 1.5;
  }

  const hasMain = (landmarks.main ?? 0) > 0;
  const hasNav = (landmarks.nav ?? 0) > 0;
  const hasFrame = (landmarks.header ?? 0) > 0 || (landmarks.footer ?? 0) > 0;
  const landmarkScore = (hasMain ? 1.5 : 0) + (hasNav ? 0.75 : 0) + (hasFrame ? 0.75 : 0);

  const visibleImages = images.filter((image) => !image.hidden);
  const withAlt = visibleImages.filter((image) => image.alt !== null).length;
  const altRatio = visibleImages.length === 0 ? 1 : withAlt / visibleImages.length;
  let altScore = 0;
  if (visibleImages.length === 0) altScore = 2;
  else if (altRatio >= 0.95) altScore = 2;
  else if (altRatio >= 0.8) altScore = 1;

  const score = h1Score + orderScore + landmarkScore + altScore;
  const missingLandmarks = [
    !hasMain && 'main',
    !hasNav && 'nav',
    !hasFrame && 'header/footer',
  ].filter((value): value is string => Boolean(value));

  const evidence = [
    {
      label: 'H1',
      value: h1.length === 1 ? `1: "${h1[0]}"` : h1.length === 0 ? 'none' : `${h1.length} H1 elements`,
      ok: h1.length === 1,
    },
    {
      label: 'Heading order',
      value:
        headings.length === 0
          ? 'no headings'
          : `${headings.map((heading) => `h${heading.level}`).slice(0, 14).join(' → ')}${headings.length > 14 ? ' …' : ''}${skipCount > 0 ? ` (${skipCount} skipped level${skipCount === 1 ? '' : 's'})` : ''}`,
      ok: skipCount === 0 && headings.length >= 2,
    },
    {
      label: 'Landmarks',
      value: missingLandmarks.length === 0 ? 'main, nav, header/footer present' : `missing ${missingLandmarks.join(', ')}`,
      ok: missingLandmarks.length === 0,
    },
    {
      label: 'Image alt text',
      value:
        visibleImages.length === 0
          ? 'no content images'
          : `${withAlt} of ${visibleImages.length} images have an alt attribute (${Math.round(altRatio * 100)}%)`,
      ok: altRatio >= 0.95,
    },
  ];

  const summary =
    score >= 12
      ? 'Clean semantic structure: one H1, ordered headings, landmarks and alt text.'
      : `Semantic gaps: ${h1.length !== 1 ? 'H1, ' : ''}${skipCount > 0 ? 'heading order, ' : ''}${missingLandmarks.length > 0 ? 'landmarks, ' : ''}${altRatio < 0.95 ? 'alt text' : ''}`.replace(/, $/, '.') || 'Semantic structure is incomplete.';

  const fix: Fix | undefined = score >= 12
    ? undefined
    : {
        title: 'Use one H1 and real landmarks',
        detail:
          'Wrap the page in header, nav and main. Use footer for the end matter. Put the page answer in one H1. Step through h2 and h3 in order without skipping. Give every content image a short alt attribute; use alt="" only for decoration.',
        language: 'html',
        code: [
          '<header>',
          '  <nav aria-label="Main"><a href="/">Home</a></nav>',
          '</header>',
          '<main>',
          '  <h1>Inventory software for bike shops</h1>',
          '  <p>Stock, orders and purchasing in one place.</p>',
          '  <h2>How it works</h2>',
          '  <img src="/sync.png" alt="Stock levels syncing from the shop till">',
          '</main>',
          '<footer>© Example Inc</footer>',
        ].join('\n'),
      };

  return makeCheck('semantic-html', score, summary, evidence, fix);
}
