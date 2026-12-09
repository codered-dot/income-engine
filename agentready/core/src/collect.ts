import { AuditError, describeAuditError } from './errors.js';
import { collapseWhitespace, innerText, parseHtml } from './html.js';
import { createHttpClientOptions, HttpClient, HTML_ACCEPT } from './http.js';
import { parseRobots, robotsDecision } from './robots.js';
import type {
  AuditOptions,
  MarkdownProbe,
  RenderProbe,
  ResourceProbe,
  RobotsDecision,
  RobotsState,
  RobotsTxt,
  SiteContext,
  SitemapInfo,
} from './types.js';
import { BOT_NAME } from './types.js';
import { isAbsoluteHttpUrl, mapLimit, resolveUrl, stripWww } from './util.js';
import { normalizeUrl, validateTargetUrl } from './url.js';

const ROBOTS_ACCEPT = 'text/plain,text/*;q=0.9,*/*;q=0.5';
const JSON_ACCEPT = 'application/json,text/plain;q=0.8,*/*;q=0.5';
const TEXT_ACCEPT = 'text/plain,text/markdown;q=0.9,*/*;q=0.5';

interface ProbeSpec {
  key: string;
  path: string;
  accept: string;
  maxBytes?: number;
}

const FILE_PROBES: ProbeSpec[] = [
  { key: 'llms.txt', path: '/llms.txt', accept: TEXT_ACCEPT, maxBytes: 512 * 1024 },
  { key: 'llms-full.txt', path: '/llms-full.txt', accept: TEXT_ACCEPT, maxBytes: 2 * 1024 * 1024 },
  { key: 'mcp.json', path: '/.well-known/mcp.json', accept: JSON_ACCEPT, maxBytes: 256 * 1024 },
  { key: 'mcp-server-card', path: '/.well-known/mcp/server-card.json', accept: JSON_ACCEPT, maxBytes: 256 * 1024 },
  { key: 'openapi.json', path: '/openapi.json', accept: JSON_ACCEPT, maxBytes: 512 * 1024 },
  { key: 'openapi-well-known.json', path: '/.well-known/openapi.json', accept: JSON_ACCEPT, maxBytes: 512 * 1024 },
];

function unavailableProbe(url: string, error: string): ResourceProbe {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
    // keep the original string
  }
  return {
    url,
    path,
    status: 0,
    ok: false,
    found: false,
    contentType: null,
    headers: {},
    bytes: 0,
    text: '',
    ms: 0,
    ttfbMs: 0,
    finalUrl: url,
    truncated: false,
    error,
  };
}

/** Parse a sitemap or sitemap index into counts and freshness. */
export function parseSitemap(probe: ResourceProbe | null, now: Date): SitemapInfo {
  if (!probe || !probe.found) {
    return {
      probe,
      kind: 'none',
      urlCount: 0,
      newestLastmod: null,
      newestAgeDays: null,
      sample: [],
    };
  }

  const text = probe.text;
  const kind = /<sitemapindex\b/i.test(text) ? 'index' : /<urlset\b/i.test(text) ? 'urlset' : 'none';
  const entryPattern = kind === 'index' ? /<sitemap\b/gi : /<url\b/gi;
  const urlCount = kind === 'none' ? 0 : text.match(entryPattern)?.length ?? 0;
  const lastmods = [...text.matchAll(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/gi)]
    .map((match) => new Date(match[1] ?? ''))
    .filter((date) => !Number.isNaN(date.getTime()));
  const newest = lastmods.length > 0 ? new Date(Math.max(...lastmods.map((date) => date.getTime()))) : null;
  const sample = [...text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)]
    .map((match) => (match[1] ?? '').trim())
    .filter((value) => value.length > 0)
    .slice(0, 3);

  return {
    probe,
    kind,
    urlCount,
    newestLastmod: newest ? newest.toISOString() : null,
    newestAgeDays: newest ? Math.max(0, Math.floor((now.getTime() - newest.getTime()) / 86_400_000)) : null,
    sample,
  };
}

function markdownProbe(probe: ResourceProbe): MarkdownProbe {
  const contentType = (probe.contentType ?? '').toLowerCase();
  const typeIsMarkdown =
    contentType.includes('text/markdown') ||
    contentType.includes('text/x-markdown') ||
    contentType.includes('application/markdown');
  const bodyLooksMarkdown = /^#{1,6}\s+\S/m.test(probe.text) || /\[[^\]]+\]\([^)]+\)/.test(probe.text);
  const isMarkdown = typeIsMarkdown || (!contentType.includes('html') && bodyLooksMarkdown);
  return {
    status: probe.status,
    contentType: probe.contentType,
    text: probe.text.slice(0, 4_000),
    bytes: probe.bytes,
    ms: probe.ms,
    isMarkdown,
    error: probe.error,
  };
}

async function renderProbe(
  options: AuditOptions,
  finalUrl: string,
  html: string,
  rawLength: number,
): Promise<RenderProbe> {
  if (!options.renderer) {
    return { attempted: false, textLength: null, rawTextLength: rawLength, error: null };
  }
  try {
    const result = await options.renderer(finalUrl, html);
    const text = typeof result === 'string' ? result : result.html ? innerText(result.html) : result.text;
    return {
      attempted: true,
      textLength: collapseWhitespace(text).length,
      rawTextLength: rawLength,
      error: null,
    };
  } catch (error) {
    return { attempted: true, textLength: null, rawTextLength: rawLength, error: describeAuditError(error) };
  }
}

/**
 * Fetch one site and build the evidence context that every check reads.
 * The crawl stops at the first sign that the site does not want us:
 * robots.txt is checked before the page and before every redirect hop.
 */
export async function collectSiteContext(input: string, options: AuditOptions = {}): Promise<SiteContext> {
  const startedAt = Date.now();
  const target = normalizeUrl(input);
  validateTargetUrl(target, options.allowPrivate ?? false);
  const origin = target.origin;
  const now = options.now ?? new Date();
  const client = new HttpClient(createHttpClientOptions(options));

  let robotsProbe: ResourceProbe | null = null;
  let robotsUnreachable = false;
  try {
    robotsProbe = await client.get(`${origin}/robots.txt`, { accept: ROBOTS_ACCEPT, maxBytes: 256 * 1024 }, `robots:${origin}`);
  } catch (error) {
    if (error instanceof AuditError && error.code === 'too-many-requests') throw error;
    robotsUnreachable = true;
  }

  const robotsBlockedStatus =
    robotsUnreachable ||
    (robotsProbe !== null && (robotsProbe.status === 401 || robotsProbe.status === 403 || robotsProbe.status >= 500));
  const parsedRobots: RobotsTxt | null =
    robotsProbe && robotsProbe.ok && robotsProbe.text.trim() ? parseRobots(robotsProbe.text, robotsProbe.finalUrl) : null;

  const targetPath = `${target.pathname}${target.search}`;
  const initialDecision: RobotsDecision = robotsBlockedStatus
    ? {
        allowed: false,
        agent: BOT_NAME,
        rule: null,
        reason: 'robots.txt is unreachable or refused. RFC 9309 requires treating this as a full disallow.',
      }
    : robotsDecision(parsedRobots, BOT_NAME, targetPath);

  if (!initialDecision.allowed) {
    throw new AuditError(
      'robots-blocked',
      robotsBlockedStatus
        ? 'The site did not return a usable robots.txt, so the audit stopped to respect its crawl rules.'
        : `robots.txt blocks ${BOT_NAME} from ${targetPath}${initialDecision.rule ? ` (${initialDecision.rule})` : ''}.`,
      { url: target.toString(), detail: initialDecision.reason },
    );
  }

  const robotsState: RobotsState = {
    probe: robotsProbe,
    parsed: parsedRobots,
    source: robotsBlockedStatus ? 'unreachable' : robotsProbe?.ok ? 'robots.txt' : 'missing',
    decision: initialDecision,
  };

  // Enforce robots on every request, including redirects and cross-host hops.
  const otherRobots = new Map<string, RobotsTxt | null>();
  client.setGuard(async (url) => {
    if (url.pathname === '/robots.txt') return;
    const path = `${url.pathname}${url.search}`;
    if (url.origin === origin) {
      const decision = robotsDecision(parsedRobots, BOT_NAME, path);
      if (!decision.allowed) {
        throw new AuditError('robots-blocked', `robots.txt blocks ${BOT_NAME} from ${path}.`, { url: url.toString() });
      }
      return;
    }
    if (stripWww(url.hostname) !== stripWww(target.hostname)) {
      throw new AuditError('blocked-url', 'The site redirected to a different domain, so the audit stopped.', {
        url: url.toString(),
      });
    }
    let destinationRobots = otherRobots.get(url.origin);
    if (destinationRobots === undefined) {
      const probe = await client.get(
        `${url.origin}/robots.txt`,
        { accept: ROBOTS_ACCEPT, maxBytes: 256 * 1024 },
        `robots:${url.origin}`,
      );
      if (probe.status === 401 || probe.status === 403 || probe.status >= 500) {
        throw new AuditError('robots-blocked', 'The redirected site does not allow automated crawlers.', {
          url: url.toString(),
        });
      }
      destinationRobots = probe.ok && probe.text.trim() ? parseRobots(probe.text, probe.finalUrl) : null;
      otherRobots.set(url.origin, destinationRobots);
    }
    const decision = robotsDecision(destinationRobots, BOT_NAME, path);
    if (!decision.allowed) {
      throw new AuditError('robots-blocked', `robots.txt on ${url.host} blocks ${BOT_NAME} from ${path}.`, {
        url: url.toString(),
      });
    }
  });

  let page: ResourceProbe;
  try {
    page = await client.get(target.toString(), { accept: HTML_ACCEPT }, 'page');
  } catch (error) {
    if (error instanceof AuditError) throw error;
    throw new AuditError('network', 'Could not read the page.', { url: target.toString(), cause: error });
  }

  if (page.status === 401) {
    throw new AuditError('login-required', 'This page needs a login. AgentReady only audits public pages.', {
      url: target.toString(),
    });
  }
  if (page.status === 403) {
    throw new AuditError('http-error', 'The site refused the request (HTTP 403).', { url: target.toString() });
  }
  if (page.status === 429) {
    throw new AuditError('rate-limited', 'The site is rate limiting requests right now. Try again later.', {
      url: target.toString(),
    });
  }
  if (page.status < 200 || page.status >= 300) {
    throw new AuditError('http-error', `The page returned HTTP ${page.status}.`, { url: target.toString() });
  }
  if (page.found === false && page.text.trim().length === 0) {
    throw new AuditError('unsupported-content', 'The page returned an empty body.', { url: target.toString() });
  }

  const contentType = (page.contentType ?? '').toLowerCase();
  if (contentType && !contentType.includes('html') && !contentType.includes('text/plain') && !contentType.includes('xml')) {
    throw new AuditError('unsupported-content', 'The address does not return an HTML page.', { url: target.toString() });
  }

  const dom = parseHtml(page.text);
  if (dom.passwordFields > 0 && dom.totalText.length < 200) {
    throw new AuditError('login-required', 'This page looks like a login screen. AgentReady only audits public pages.', {
      url: target.toString(),
    });
  }

  const finalOrigin = new URL(page.finalUrl).origin;
  const sitemapUrl = parsedRobots?.sitemaps[0]
    ? resolveUrl(parsedRobots.sitemaps[0], page.finalUrl) ?? `${finalOrigin}/sitemap.xml`
    : `${finalOrigin}/sitemap.xml`;

  const feedLink = dom.links.find(
    (link) => link.rel.split(/\s+/).includes('alternate') && /(rss|atom)\+xml/i.test(link.type ?? ''),
  );
  const feedUrl = feedLink
    ? resolveUrl(feedLink.href, page.finalUrl)
    : `${finalOrigin}/feed.xml`;

  const specs: ProbeSpec[] = [
    ...FILE_PROBES,
    { key: 'sitemap', path: '', accept: 'application/xml,text/xml;q=0.9,*/*;q=0.5', maxBytes: 2 * 1024 * 1024 },
    ...(feedUrl && isAbsoluteHttpUrl(feedUrl)
      ? [{ key: 'feed', path: '', accept: 'application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.5', maxBytes: 512 * 1024 }]
      : []),
  ];

  const probeOne = async (spec: ProbeSpec): Promise<ResourceProbe> => {
    const url = spec.key === 'sitemap' ? sitemapUrl : spec.key === 'feed' ? feedUrl : `${finalOrigin}${spec.path}`;
    if (!url) return unavailableProbe(finalOrigin, 'No URL to probe.');
    try {
      return await client.get(
        url,
        { accept: spec.accept, maxBytes: spec.maxBytes ?? 512 * 1024 },
        `${spec.key}:${url}`,
      );
    } catch (error) {
      if (error instanceof AuditError && (error.code === 'blocked-url' || error.code === 'robots-blocked')) {
        return unavailableProbe(url, error.message);
      }
      return unavailableProbe(url, describeAuditError(error));
    }
  };

  const markdownPromise = (async (): Promise<MarkdownProbe> => {
    try {
      const probe = await client.get(
        target.toString(),
        { accept: 'text/markdown,text/plain;q=0.6,text/html;q=0.5', maxBytes: 64 * 1024 },
        'markdown',
      );
      return markdownProbe(probe);
    } catch (error) {
      return {
        status: 0,
        contentType: null,
        text: '',
        bytes: 0,
        ms: 0,
        isMarkdown: false,
        error: describeAuditError(error),
      };
    }
  })();

  const [probeResults, markdown] = await Promise.all([mapLimit(specs, 3, probeOne), markdownPromise]);

  const files: Record<string, ResourceProbe> = {};
  for (let index = 0; index < specs.length; index += 1) {
    const spec = specs[index];
    const probe = probeResults[index];
    if (!spec || !probe) continue;
    if (spec.key !== 'sitemap') files[spec.key] = probe;
  }
  const sitemapProbe = specs.findIndex((spec) => spec.key === 'sitemap');
  const sitemap = parseSitemap(sitemapProbe >= 0 ? probeResults[sitemapProbe] ?? null : null, now);
  const render = await renderProbe(options, page.finalUrl, page.text, dom.totalText.length);

  return {
    inputUrl: target.toString(),
    finalUrl: page.finalUrl,
    origin: finalOrigin,
    host: new URL(page.finalUrl).hostname,
    path: new URL(page.finalUrl).pathname,
    status: page.status,
    headers: page.headers,
    html: page.text,
    htmlBytes: page.bytes,
    ttfbMs: page.ttfbMs,
    totalMs: Date.now() - startedAt,
    requests: client.requests,
    robots: robotsState,
    files,
    sitemap,
    markdown,
    dom,
    render,
    now,
    limits: {
      timeoutMs: options.timeoutMs ?? 8_000,
      maxBytes: options.maxBytes ?? 2 * 1024 * 1024,
      userAgent: options.userAgent ?? createHttpClientOptions(options).userAgent,
    },
  };
}
