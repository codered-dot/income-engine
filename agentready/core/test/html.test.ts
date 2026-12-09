import { describe, expect, it } from 'vitest';
import { decodeEntities, parseAttrs, parseHtml } from '../src/html.js';
import { goodPage } from './fixtures/good.js';

describe('HTML parser', () => {
  it('parses the head, headings, landmarks and alt text', () => {
    const dom = parseHtml(goodPage);
    expect(dom.title).toBe('Inventory software for independent bike shops | Example');
    expect(dom.lang).toBe('en');
    expect(dom.h1).toHaveLength(1);
    expect(dom.headings.map((heading) => heading.level).slice(0, 4)).toEqual([1, 2, 2, 2]);
    expect(dom.landmarks.main).toBeGreaterThan(0);
    expect(dom.landmarks.nav).toBeGreaterThan(0);
    expect(dom.images.every((image) => image.alt !== null)).toBe(true);
    expect(dom.meta['og:image']).toBe('https://good.example/og.png');
    expect(dom.detailsCount).toBe(2);
    expect(dom.questionHeadings).toBe(3);
  });

  it('parses JSON-LD and reports broken blocks', () => {
    const dom = parseHtml(goodPage);
    expect(dom.jsonLd).toHaveLength(1);
    expect(dom.jsonLd[0]?.error).toBeNull();
    expect(dom.jsonLd[0]?.value).toMatchObject({ '@context': 'https://schema.org' });

    const broken = parseHtml('<script type="application/ld+json">{ "x": }</script>');
    expect(broken.jsonLd[0]?.error).toBeTruthy();
    expect(broken.jsonLd[0]?.value).toBeNull();
  });

  it('flags app shells with little text', () => {
    const dom = parseHtml('<html><body><div id="root"></div><script src="/a.js"></script><script src="/b.js"></script><script src="/c.js"></script></body></html>');
    expect(dom.shellLikely).toBe(true);
    expect(dom.totalText).toBe('');
  });

  it('finds compliance overlays but not ordinary text', () => {
    const overlay = parseHtml('<div class="cookie-banner" role="dialog" aria-modal="true">Cookies</div>');
    expect(overlay.interstitials.length).toBeGreaterThan(0);

    const plain = parseHtml('<p>We use cookies in our recipes.</p>');
    expect(plain.interstitials).toHaveLength(0);
  });

  it('decodes entities and parses attributes', () => {
    expect(decodeEntities('Caf&eacute; &amp; Bar &#x2014; open')).toBe('Caf&eacute; & Bar — open');
    expect(parseAttrs('<img src="/a.png" alt="A bike" hidden>')).toEqual({
      src: '/a.png',
      alt: 'A bike',
      hidden: '',
    });
  });
});
