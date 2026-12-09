import { auditSite, AuditError, CHECK_DEFINITIONS, type Report } from '@agentready/core';
import { generateOgPng, type OgCardData } from './og.js';
import { landingMarkdown, renderLanding, renderNotFound, renderReport, renderServerError } from './pages.js';
import { createRateLimiter, type RateLimiter } from './rate-limit.js';
import { reportHash } from './share.js';
import { storeForEnv, type AppStats, type KVNamespaceLike, type ReportStore } from './store.js';

export interface Env {
  REPORTS?: KVNamespaceLike;
  SITE_URL?: string;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface WorkerModule {
  fetch(request: Request, env?: Env, ctx?: ExecutionContextLike): Promise<Response>;
}

export interface WorkerDeps {
  audit?: (url: string) => Promise<Report>;
  store?: ReportStore;
  limiter?: RateLimiter;
  now?: () => Date;
}

const GITHUB_URL = 'https://github.com/codered-dot/income-engine/tree/main/agentready';
const HASH_PATTERN = /^[a-f0-9]{12,64}$/;
const MAX_BODY_BYTES = 8 * 1024;

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

function headersFor(contentType: string, extra: Record<string, string> = {}): Headers {
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('content-type', contentType);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return headers;
}

function htmlResponse(body: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: headersFor('text/html; charset=utf-8', extra) });
}

function jsonResponse(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: headersFor('application/json; charset=utf-8', {
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      ...extra,
    }),
  });
}

function textResponse(body: string, contentType = 'text/plain; charset=utf-8', status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: headersFor(contentType, extra) });
}

function imageResponse(body: Uint8Array, extra: Record<string, string> = {}): Response {
  const headers = headersFor('image/png', extra);
  headers.set('content-length', String(body.byteLength));
  return new Response(body.buffer as ArrayBuffer, { status: 200, headers });
}

function methodNotAllowed(allow: string): Response {
  return new Response('Method not allowed', {
    status: 405,
    headers: headersFor('text/plain; charset=utf-8', { allow }),
  });
}

function resolveBaseUrl(request: Request, env?: Env): string {
  const configured = env?.SITE_URL?.trim().replace(/\/$/, '');
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('agentready.example')) {
    return configured;
  }
  return new URL(request.url).origin;
}

function clientIp(request: Request): string {
  const cf = request.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || 'local';
}

function wantsHtml(request: Request): boolean {
  const accept = request.headers.get('accept') ?? '';
  return accept.includes('text/html');
}

function errorFor(error: unknown): { status: number; message: string; code: string } {
  if (error instanceof AuditError) {
    const statusByCode: Record<string, number> = {
      'invalid-url': 400,
      'blocked-url': 400,
      'robots-blocked': 403,
      'login-required': 422,
      'unsupported-content': 422,
      'too-many-requests': 422,
      'rate-limited': 429,
      timeout: 502,
      network: 502,
      'http-error': 502,
      'too-large': 422,
      internal: 500,
    };
    return { status: statusByCode[error.code] ?? 502, message: error.message, code: error.code };
  }
  return { status: 500, message: 'The audit failed. Try again in a moment.', code: 'internal' };
}

async function readStats(store: ReportStore): Promise<AppStats> {
  try {
    return await store.stats();
  } catch {
    return { reports: 0, views: 0 };
  }
}

function robotsTxt(baseUrl: string): string {
  const bots = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'CCBot', 'AgentReadyBot'];
  return [
    '# AgentReady welcomes AI crawlers. Reports are public; audits are for humans.',
    'User-agent: *',
    'Disallow: /api/audit',
    'Allow: /',
    '',
    ...bots.flatMap((bot) => [`User-agent: ${bot}`, 'Allow: /', '']),
    `Sitemap: ${baseUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

function llmsTxt(baseUrl: string): string {
  return `# AgentReady

> AgentReady is a free, instant audit that scores how well a website can be read and used by AI agents.

AgentReady checks crawler access for GPTBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot, plus llms.txt, MCP discovery, Markdown negotiation, sitemaps, structured data, semantic HTML, extractability, answer-engine signals, machine interfaces and safety. It returns a score out of 100 with evidence and copy-paste fixes.

## Pages
- [Homepage](${baseUrl}/): start a free audit, no signup
- [API](${baseUrl}/api): JSON endpoints for audits and stored reports
- [OpenAPI description](${baseUrl}/openapi.json): machine-readable endpoint list
- [llms.txt](${baseUrl}/llms.txt): this file
- [Source code](${GITHUB_URL}): the engine, CLI and actor

## Checks
${CHECK_DEFINITIONS.map((definition) => `- ${definition.title} (${definition.weight} points): ${definition.why}`).join('\n')}

## Facts
- Free. No account, no paid service, no tracking beyond a page view counter.
- Public pages only. One request per URL, a clear AgentReadyBot user agent, and robots.txt is respected.
- Reports are public at /r/<hash> and are kept for 30 days.
`;
}

function llmsFullTxt(baseUrl: string): string {
  return `# AgentReady - full context

AgentReady is a free, instant audit for the agentic web. It fetches one public page, checks how an AI agent would read it, and returns a score out of 100 with evidence and fixes. There is no signup, no account, no email and no paid service.

## What it measures

AgentReady runs eleven checks. AI crawler access covers GPTBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot, because a block for one engine does not block the others. llms.txt and llms-full.txt show whether the site publishes a curated map for models. MCP discovery looks for /.well-known/mcp.json or the SEP-1649 server card. Markdown negotiation asks whether the server returns text/markdown when the client asks for it. Sitemap checks presence and freshness. Structured data validates JSON-LD and looks for Organization, Product or Service, FAQ and Breadcrumb. Semantic HTML checks one H1, heading order, landmarks and alt text. Extractability measures readable text, the main-content share and whether the answer exists without JavaScript. Answer signals cover title, description, canonical, Open Graph, language and Q&A blocks. Machine interfaces look for OpenAPI, feeds, an API link and a discovery link. Performance and safety cover HTTPS, TTFB, page weight, compression, security headers and blocking overlays.

## How it crawls

AgentReady sends one request per URL with the user agent AgentReadyBot/0.1. It reads robots.txt first and stops when the rules disallow the path. It never crosses a login wall. Requests time out after nine seconds, the whole audit stops after twenty seconds, and response bodies are capped at 1.5 MB. Private and local addresses are rejected. No IP address or personal data is stored. A report contains only the public page data and the score.

## Reports

Every audit gets a 16-character hash and a public page at ${baseUrl}/r/<hash>. Reports stay online for 30 days. Each report includes a generated PNG share card. The JSON version is at ${baseUrl}/api/report/<hash>. The API is documented at ${baseUrl}/api and ${baseUrl}/openapi.json.

## Limits

The audit is not a rank tracker and does not guarantee AI citations. It measures technical readiness on the day of the audit. A site can pass every check and still lose a citation to a more specific page. Re-run after changes to templates, robots.txt, schema or the build pipeline.
`;
}

function mcpCard(baseUrl: string): unknown {
  return {
    name: 'agentready-audit',
    description:
      'AgentReady audits public websites for AI agent readiness and returns a scored, shareable report. This card describes the audit service; callable MCP tools are not exposed yet.',
    version: '0.1.0',
    url: `${baseUrl}/api`,
    tools: [],
  };
}

function sitemapXml(baseUrl: string, now: Date): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${baseUrl}/</loc><lastmod>${now.toISOString().slice(0, 10)}</lastmod></url>
</urlset>`;
}

function feedXml(baseUrl: string, now: Date): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>AgentReady updates</title>
    <link>${baseUrl}/</link>
    <description>Release notes for the free AI agent readiness audit.</description>
    <lastBuildDate>${now.toUTCString()}</lastBuildDate>
    <item>
      <title>AgentReady 0.1.0: free AI agent readiness audit</title>
      <link>${baseUrl}/</link>
      <guid>${baseUrl}/#0.1.0</guid>
      <pubDate>${now.toUTCString()}</pubDate>
      <description>Score any public site out of 100 on AI crawler access, llms.txt, MCP, Markdown, schema, semantic HTML, extractability, answer signals, interfaces and safety.</description>
    </item>
  </channel>
</rss>`;
}

function openApi(baseUrl: string): unknown {
  return {
    openapi: '3.1.0',
    info: {
      title: 'AgentReady API',
      version: '0.1.0',
      description: 'Audit a public URL for AI agent readiness and read the stored report.',
    },
    servers: [{ url: baseUrl }],
    paths: {
      '/api/audit': {
        post: {
          summary: 'Audit one public URL',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['url'],
                  properties: { url: { type: 'string', format: 'uri', examples: ['example.com'] } },
                },
              },
            },
          },
          responses: {
            200: { description: 'Audit complete. Returns hash, url, score and grade.' },
            400: { description: 'Invalid or blocked URL.' },
            403: { description: 'robots.txt blocks the audit bot.' },
            422: { description: 'The page cannot be audited.' },
            429: { description: 'Rate limit reached.' },
            502: { description: 'The target site did not answer.' },
          },
        },
      },
      '/api/report/{hash}': {
        get: {
          summary: 'Read one stored report',
          parameters: [
            {
              name: 'hash',
              in: 'path',
              required: true,
              schema: { type: 'string', pattern: '^[a-f0-9]{12,64}$' },
            },
          ],
          responses: {
            200: { description: 'The full report JSON.' },
            404: { description: 'No report with that hash.' },
          },
        },
      },
    },
  };
}

function apiDocs(baseUrl: string): unknown {
  return {
    name: 'AgentReady API',
    version: '0.1.0',
    description: 'Free audit API for AI agent readiness. Rate limited, no key required.',
    openapi: `${baseUrl}/openapi.json`,
    endpoints: [
      { method: 'POST', path: '/api/audit', body: { url: 'example.com' } },
      { method: 'GET', path: '/api/report/{hash}' },
    ],
  };
}

function isStoredReport(value: Report | null): value is Report {
  return value !== null && typeof value === 'object' && typeof value.score === 'number' && Array.isArray(value.checks);
}

export function createWorker(deps: WorkerDeps = {}): WorkerModule {
  const limiter = deps.limiter ?? createRateLimiter();
  // Report cards are immutable. Keep a small per-isolate cache so repeat views
  // skip the image work; the CDN handles the rest.
  const ogCache = new Map<string, Uint8Array>();
  const renderCard = async (key: string, data: OgCardData): Promise<Uint8Array> => {
    const hit = ogCache.get(key);
    if (hit) return hit;
    const png = await generateOgPng(data);
    if (ogCache.size >= 50) {
      const oldest = ogCache.keys().next().value;
      if (oldest) ogCache.delete(oldest);
    }
    ogCache.set(key, png);
    return png;
  };
  const defaultAudit = (url: string) =>
    auditSite(url, { timeoutMs: 9_000, totalTimeoutMs: 20_000, maxBytes: 1_500_000 });
  const now = deps.now ?? (() => new Date());

  return {
    async fetch(request: Request, env?: Env, ctx?: ExecutionContextLike): Promise<Response> {
      const headRequest = request.method === 'HEAD';
      const method = headRequest ? 'GET' : request.method;
      const url = new URL(request.url);
      const path = url.pathname;
      const baseUrl = resolveBaseUrl(request, env);
      const store = deps.store ?? storeForEnv(env?.REPORTS);
      const audit = deps.audit ?? defaultAudit;
      const currentTime = now();

      const run = async (): Promise<Response> => {
        if (path === '/health') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return textResponse('ok');
        }

        if (path === '/robots.txt') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return textResponse(robotsTxt(baseUrl), 'text/plain; charset=utf-8', 200, { 'cache-control': 'public, max-age=3600' });
        }

        if (path === '/llms.txt') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return textResponse(llmsTxt(baseUrl), 'text/plain; charset=utf-8', 200, { 'cache-control': 'public, max-age=3600' });
        }

        if (path === '/llms-full.txt') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return textResponse(llmsFullTxt(baseUrl), 'text/plain; charset=utf-8', 200, { 'cache-control': 'public, max-age=3600' });
        }

        if (path === '/.well-known/mcp.json') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return jsonResponse(mcpCard(baseUrl), 200, { 'cache-control': 'public, max-age=3600' });
        }

        if (path === '/sitemap.xml') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return textResponse(sitemapXml(baseUrl, currentTime), 'application/xml; charset=utf-8', 200, {
            'cache-control': 'public, max-age=3600',
          });
        }

        if (path === '/feed.xml') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return textResponse(feedXml(baseUrl, currentTime), 'application/rss+xml; charset=utf-8', 200, {
            'cache-control': 'public, max-age=3600',
          });
        }

        if (path === '/openapi.json') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return jsonResponse(openApi(baseUrl), 200, { 'cache-control': 'public, max-age=3600' });
        }

        if (path === '/api') {
          if (method !== 'GET') return methodNotAllowed('GET');
          return jsonResponse(apiDocs(baseUrl), 200, { 'cache-control': 'public, max-age=3600' });
        }

        if (path === '/og.png') {
          if (method !== 'GET') return methodNotAllowed('GET');
          const png = await renderCard('generic', {
            headline: 'ANY PUBLIC WEBSITE',
            scoreText: 'FREE',
            gradeText: 'AUDIT',
            scoreSuffix: '',
          });
          return imageResponse(png, { 'cache-control': 'public, max-age=86400, immutable' });
        }

        if (path === '/') {
          if (method !== 'GET') return methodNotAllowed('GET');
          const accept = request.headers.get('accept') ?? '';
          if (accept.includes('text/markdown')) {
            return textResponse(landingMarkdown(baseUrl), 'text/markdown; charset=utf-8', 200, {
              vary: 'Accept',
              'cache-control': 'public, max-age=60',
            });
          }
          const stats = await readStats(store);
          return htmlResponse(renderLanding({ baseUrl, stats }), 200, {
            vary: 'Accept',
            'cache-control': 'public, max-age=60',
            link: `</api>; rel="api"; type="application/json", </feed.xml>; rel="alternate"; type="application/rss+xml"`,
          });
        }

        if (path === '/api/audit') {
          if (method === 'OPTIONS') {
            return new Response(null, {
              status: 204,
              headers: {
                'access-control-allow-origin': '*',
                'access-control-allow-methods': 'POST, OPTIONS',
                'access-control-allow-headers': 'content-type, accept',
                'access-control-max-age': '86400',
              },
            });
          }
          if (method !== 'POST') return methodNotAllowed('POST');

          const asHtml = wantsHtml(request);
          const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
          let raw: string;
          try {
            raw = await request.text();
          } catch {
            return jsonResponse({ error: 'Could not read the request body.', code: 'invalid-body' }, 400);
          }
          if (raw.length > MAX_BODY_BYTES) {
            return jsonResponse({ error: 'The request body is too large.', code: 'body-too-large' }, 413);
          }

          let target = '';
          if (contentType.includes('application/json')) {
            try {
              const body: unknown = JSON.parse(raw || '{}');
              if (body !== null && typeof body === 'object' && typeof (body as { url?: unknown }).url === 'string') {
                target = (body as { url: string }).url;
              }
            } catch {
              return jsonResponse({ error: 'Send a JSON body like {"url":"example.com"}.', code: 'invalid-json' }, 400);
            }
          } else {
            target = new URLSearchParams(raw).get('url') ?? '';
          }

          if (!target.trim()) {
            const message = 'Enter a website address, for example example.com.';
            if (asHtml) {
              const stats = await readStats(store);
              return htmlResponse(renderLanding({ baseUrl, stats, error: message, value: target }), 400, {
                'cache-control': 'no-store',
              });
            }
            return jsonResponse({ error: message, code: 'invalid-url' }, 400);
          }

          const limit = limiter.consume(clientIp(request));
          if (!limit.allowed) {
            const message = `Too many audits from this network. Try again in ${limit.retryAfter} seconds.`;
            if (asHtml) {
              const stats = await readStats(store);
              return htmlResponse(renderLanding({ baseUrl, stats, error: message, value: target }), 429, {
                'cache-control': 'no-store',
                'retry-after': String(limit.retryAfter),
              });
            }
            return jsonResponse({ error: message, code: 'rate-limited' }, 429, {
              'retry-after': String(limit.retryAfter),
            });
          }

          let report: Report;
          try {
            report = await audit(target);
          } catch (error) {
            const failure = errorFor(error);
            if (failure.status === 500) console.error('audit failed', error);
            if (asHtml) {
              const stats = await readStats(store);
              return htmlResponse(renderLanding({ baseUrl, stats, error: failure.message, value: target }), failure.status, {
                'cache-control': 'no-store',
              });
            }
            return jsonResponse({ error: failure.message, code: failure.code }, failure.status);
          }

          const hash = await reportHash(report);
          try {
            await store.put(hash, report);
          } catch (error) {
            console.error('report save failed', error);
            return jsonResponse({ error: 'The report could not be saved. Try again.', code: 'storage-error' }, 500);
          }

          if (asHtml) {
            return new Response(null, {
              status: 303,
              headers: headersFor('text/plain; charset=utf-8', {
                location: `/r/${hash}`,
                'cache-control': 'no-store',
              }),
            });
          }
          return jsonResponse({ hash, url: report.finalUrl, score: report.score, grade: report.grade });
        }

        const reportMatch = /^\/r\/([a-f0-9]{12,64})(\/og\.png)?$/i.exec(path);
        if (reportMatch) {
          if (method !== 'GET') return methodNotAllowed('GET');
          const hash = (reportMatch[1] ?? '').toLowerCase();
          if (!HASH_PATTERN.test(hash)) return htmlResponse(renderNotFound(baseUrl), 404);
          const report = await store.get(hash);
          if (!isStoredReport(report)) return htmlResponse(renderNotFound(baseUrl), 404, { 'cache-control': 'no-store' });

          if (reportMatch[2]) {
            const png = await renderCard(`report:${hash}`, {
              headline: report.host,
              scoreText: String(report.score),
              gradeText: report.grade,
              checks: report.checks.map((check) => ({ title: check.title, score: check.score, maxScore: check.maxScore })),
            });
            return imageResponse(png, { 'cache-control': 'public, max-age=86400, immutable' });
          }

          const increment = Promise.resolve(store.incrementViews()).catch(() => 0);
          if (ctx?.waitUntil) ctx.waitUntil(increment);
          else await increment;

          return htmlResponse(renderReport({ report, hash, baseUrl }), 200, {
            'cache-control': 'public, max-age=300',
          });
        }

        const apiReportMatch = /^\/api\/report\/([a-f0-9]{12,64})$/i.exec(path);
        if (apiReportMatch) {
          if (method !== 'GET') return methodNotAllowed('GET');
          const hash = (apiReportMatch[1] ?? '').toLowerCase();
          const report = await store.get(hash);
          if (!isStoredReport(report)) {
            return jsonResponse({ error: 'No report with that hash.', code: 'not-found' }, 404);
          }
          return jsonResponse(report, 200, { 'cache-control': 'public, max-age=300' });
        }

        if (path.startsWith('/api/')) {
          return jsonResponse({ error: 'Unknown API route.', code: 'not-found' }, 404);
        }

        return htmlResponse(renderNotFound(baseUrl, 'page'), 404, { 'cache-control': 'no-store' });
      };

      try {
        const response = await run();
        if (!headRequest) return response;
        return new Response(null, { status: response.status, headers: response.headers });
      } catch (error) {
        console.error('worker error', error);
        return htmlResponse(renderServerError(baseUrl), 500, { 'cache-control': 'no-store' });
      }
    },
  };
}

const worker = createWorker();

export default worker;
