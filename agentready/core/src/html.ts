import type { DomSummary, HeadingInfo, ImageInfo, JsonLdBlock, LinkInfo, MetaInfo } from './types.js';

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  deg: '°',
  middot: '·',
  bull: '•',
  laquo: '«',
  raquo: '»',
  times: '×',
  check: '✓',
  rarr: '→',
  larr: '←',
};

/** Decode the named and numeric HTML entities that show up in real pages. */
export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, code: string) => {
    if (code.startsWith('#')) {
      const hex = code[1]?.toLowerCase() === 'x';
      const value = Number.parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
      if (Number.isFinite(value) && value > 0 && value <= 0x10ffff) {
        try {
          return String.fromCodePoint(value);
        } catch {
          return match;
        }
      }
      return match;
    }
    return ENTITY_MAP[code.toLowerCase()] ?? match;
  });
}

export function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

/** Read attributes from one opening tag. Attribute names are lowercased. */
export function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const body = tag
    .replace(/^<\s*[^\s/>]+/, '')
    .replace(/\/?>\s*$/, '');
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    const name = match[1]?.toLowerCase();
    if (!name || name in attrs) continue;
    attrs[name] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

export function innerText(fragment: string): string {
  const withoutTags = fragment.replace(/<[^>]*>/g, ' ');
  return collapseWhitespace(decodeEntities(withoutTags));
}

function countMatches(input: string, pattern: RegExp): number {
  return input.match(pattern)?.length ?? 0;
}

function getTagHtml(html: string, tag: string): string | null {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(html);
  return match?.[1] ?? null;
}

function removeElements(html: string, tags: string[]): string {
  let output = html;
  for (const tag of tags) {
    output = output.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi'), ' ');
  }
  return output;
}

function readHeadings(body: string): HeadingInfo[] {
  const headings: HeadingInfo[] = [];
  const pattern = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(body)) !== null) {
    const level = Number(match[1]);
    const text = innerText(match[2] ?? '');
    if (text) headings.push({ level, text });
  }
  return headings;
}

function readMeta(head: string): MetaInfo {
  const meta: MetaInfo = {};
  const pattern = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(head)) !== null) {
    const attrs = parseAttrs(match[0]);
    const key = (attrs.name ?? attrs.property ?? attrs['http-equiv'] ?? (attrs.charset ? 'charset' : undefined))?.toLowerCase();
    if (!key) continue;
    const value = attrs.charset ?? attrs.content ?? '';
    if (!(key in meta)) meta[key] = value;
  }
  return meta;
}

function readLinks(head: string): LinkInfo[] {
  const links: LinkInfo[] = [];
  const pattern = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(head)) !== null) {
    const attrs = parseAttrs(match[0]);
    const rel = (attrs.rel ?? '').toLowerCase();
    if (!rel || !attrs.href) continue;
    links.push({
      rel,
      href: attrs.href,
      type: attrs.type ?? null,
      hreflang: attrs.hreflang ?? null,
      title: attrs.title ?? null,
    });
  }
  return links;
}

function readJsonLd(html: string): JsonLdBlock[] {
  const blocks: JsonLdBlock[] = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = parseAttrs(`<script ${match[1] ?? ''}>`);
    if ((attrs.type ?? '').toLowerCase() !== 'application/ld+json') continue;
    const raw = (match[2] ?? '').trim();
    if (!raw) continue;
    try {
      blocks.push({ raw, value: JSON.parse(raw), error: null });
    } catch (error) {
      blocks.push({ raw, value: null, error: error instanceof Error ? error.message : 'Invalid JSON' });
    }
  }
  return blocks;
}

function readImages(html: string): ImageInfo[] {
  const images: ImageInfo[] = [];
  const pattern = /<img\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = parseAttrs(match[0]);
    const alt = attrs.alt === undefined ? null : attrs.alt.trim();
    images.push({
      src: attrs.src ?? attrs['data-src'] ?? '',
      alt,
      decorative: alt === '',
      hidden: (attrs['aria-hidden'] ?? '').toLowerCase() === 'true' || 'hidden' in attrs,
    });
  }
  return images;
}

function readLandmarks(body: string): Record<string, number> {
  const landmarks: Record<string, number> = {
    main: countMatches(body, /<main\b/gi),
    nav: countMatches(body, /<nav\b/gi),
    header: countMatches(body, /<header\b/gi),
    footer: countMatches(body, /<footer\b/gi),
    article: countMatches(body, /<article\b/gi),
    aside: countMatches(body, /<aside\b/gi),
    section: countMatches(body, /<section\b/gi),
  };
  const roleMap: Record<string, string> = {
    main: 'main',
    navigation: 'nav',
    banner: 'header',
    contentinfo: 'footer',
    complementary: 'aside',
    article: 'article',
    region: 'section',
  };
  const rolePattern = /role\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = rolePattern.exec(body)) !== null) {
    const mapped = roleMap[(match[1] ?? '').toLowerCase()];
    if (mapped) landmarks[mapped] = (landmarks[mapped] ?? 0) + 1;
  }
  return landmarks;
}

function readInterstitials(body: string): string[] {
  const labels = new Set<string>();
  const tagPattern = /<[a-z][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(body)) !== null) {
    const tag = match[0];
    const attrs = parseAttrs(tag);
    const marker = `${attrs.class ?? ''} ${attrs.id ?? ''}`.toLowerCase();
    const isDialog = /^(dialog|alertdialog)$/i.test(attrs.role ?? '') || (attrs['aria-modal'] ?? '').toLowerCase() === 'true';
    const looksLikeCompliance =
      /(cookie[-_ ]?(banner|consent|notice|wall)|consent[-_ ]?(banner|modal|wall)|gdpr[-_ ]?(banner|modal)|newsletter[-_ ]?(modal|popup)|interstitial|age[-_ ]?(gate|verification)|paywall[-_ ]?(modal|overlay))/.test(
        marker,
      );
    if (/onetrust|cookiebot|osano|didomi|trustarc|usercentrics|consentmanager/i.test(marker)) {
      labels.add('consent manager');
    } else if (isDialog && looksLikeCompliance) {
      labels.add(attrs.id || attrs.class || 'dialog');
    } else if (looksLikeCompliance) {
      labels.add(attrs.id || attrs.class || 'overlay');
    }
  }
  return [...labels].slice(0, 4);
}

/**
 * Parse the parts of a page that an agent must understand. This is a focused
 * parser, not a browser: it reads tags, attributes, text and JSON-LD, and it
 * never executes scripts.
 */
export function parseHtml(html: string): DomSummary {
  const clean = html.replace(/<!--[\s\S]*?-->/g, ' ');
  const head = getTagHtml(clean, 'head') ?? clean.slice(0, 200_000);
  const body = getTagHtml(clean, 'body') ?? clean;
  const htmlTag = /<html\b[^>]*>/i.exec(clean)?.[0] ?? '';
  const htmlAttrs = parseAttrs(htmlTag);
  const meta = readMeta(head);
  const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? null;
  const title = titleRaw ? innerText(titleRaw) : null;
  const links = readLinks(head);
  const jsonLd = readJsonLd(clean);

  const scriptTags = clean.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const scriptCount = scriptTags.length;
  const inlineScriptBytes = scriptTags.reduce((total, tag) => {
    if (/\bsrc\s*=/i.test(tag.slice(0, tag.indexOf('>')))) return total;
    return total + tag.length;
  }, 0);

  const bodyClean = removeElements(body, ['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object', 'embed']);
  const headings = readHeadings(bodyClean);
  const images = readImages(bodyClean);
  const landmarks = readLandmarks(bodyClean);
  const paragraphs = [...bodyClean.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => innerText(match[1] ?? ''))
    .filter((text) => text.length > 0);

  const totalText = innerText(bodyClean);
  const mainHtml = getTagHtml(bodyClean, 'main') ?? getTagHtml(bodyClean, 'article');
  const mainText = mainHtml ? innerText(mainHtml) : innerText(removeElements(bodyClean, ['nav', 'header', 'footer', 'aside']));

  const frameMarker = /id\s*=\s*["'](root|app|__next|__nuxt|svelte)["']|data-reactroot|data-server-rendered|ng-version/i.test(body);
  const shellLikely = totalText.length < 600 && (frameMarker || (scriptCount >= 3 && totalText.length < 250));

  const robotsMeta = (meta.robots ?? '').toLowerCase();
  const noindex = /\b(noindex|none)\b/.test(robotsMeta);

  return {
    title,
    lang: htmlAttrs.lang ?? null,
    meta,
    links,
    headings,
    h1: headings.filter((heading) => heading.level === 1).map((heading) => heading.text),
    landmarks,
    images,
    jsonLd,
    totalText,
    mainText,
    paragraphs,
    scriptCount,
    inlineScriptBytes,
    shellLikely,
    detailsCount: countMatches(bodyClean, /<details\b/gi),
    questionHeadings: headings.filter((heading) => heading.text.endsWith('?')).length,
    interstitials: readInterstitials(bodyClean),
    passwordFields: countMatches(bodyClean, /<input\b[^>]*type\s*=\s*["']?password/gi),
    noindex,
    metaRefresh: Object.prototype.hasOwnProperty.call(meta, 'refresh'),
  };
}
