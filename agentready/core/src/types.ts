/**
 * Public types for the AgentReady audit engine.
 *
 * The engine is platform neutral: it uses only `fetch`, `URL`, `AbortController`
 * and `performance`, so the same code runs in Node, Cloudflare Workers and Apify.
 */

export const VERSION = '0.1.0';
export const BOT_NAME = 'AgentReadyBot';
export const BOT_URL = 'https://github.com/codered-dot/income-engine';
export const USER_AGENT = `${BOT_NAME}/${VERSION} (+${BOT_URL})`;

/** The five crawlers that decide whether an AI engine can cite a site. */
export const AI_BOTS = [
  'GPTBot',
  'ClaudeBot',
  'PerplexityBot',
  'Google-Extended',
  'CCBot',
] as const;

export type AiBot = (typeof AI_BOTS)[number];

export const CHECK_DEFINITIONS = [
  {
    id: 'robots-ai',
    title: 'AI crawler access',
    weight: 10,
    why: 'If GPTBot, ClaudeBot, PerplexityBot, Google-Extended or CCBot is blocked, those engines cannot read or cite the site.',
  },
  {
    id: 'llms-txt',
    title: 'llms.txt',
    weight: 10,
    why: 'llms.txt gives a model a short, curated map of the site instead of a wall of navigation and boilerplate.',
  },
  {
    id: 'mcp',
    title: 'MCP discovery',
    weight: 6,
    why: 'An MCP server card tells an agent that the site exposes tools it can call, not just pages it can read.',
  },
  {
    id: 'markdown-negotiation',
    title: 'Markdown content negotiation',
    weight: 8,
    why: 'Agents work in text. A Markdown response with the same content is cheaper and cleaner than parsed HTML.',
  },
  {
    id: 'sitemap',
    title: 'Sitemap presence and freshness',
    weight: 6,
    why: 'A current sitemap is how an agent finds new pages without guessing URLs or re-crawling the whole site.',
  },
  {
    id: 'structured-data',
    title: 'Structured data',
    weight: 12,
    why: 'JSON-LD turns a page into facts: who the organization is, what it sells, and which questions it answers.',
  },
  {
    id: 'semantic-html',
    title: 'Semantic HTML',
    weight: 12,
    why: 'One H1, ordered headings, landmarks and alt text let a parser tell the main answer from the page frame.',
  },
  {
    id: 'extractability',
    title: 'Content extractability',
    weight: 12,
    why: 'If the answer only exists after client-side JavaScript runs, most agents get an empty page.',
  },
  {
    id: 'answer-signals',
    title: 'Answer-engine signals',
    weight: 12,
    why: 'Canonical, description, Open Graph and Q&A blocks decide whether a page is quoted or skipped.',
  },
  {
    id: 'machine-interfaces',
    title: 'Machine interfaces',
    weight: 6,
    why: 'OpenAPI, feeds and API links let an agent fetch structured data instead of scraping a rendered page.',
  },
  {
    id: 'performance-safety',
    title: 'Performance and safety basics',
    weight: 6,
    why: 'Slow, heavy or interstitial-covered pages are expensive to read and risky to trust.',
  },
] as const;

export type CheckDefinition = (typeof CHECK_DEFINITIONS)[number];
export type CheckId = CheckDefinition['id'];
export type CheckStatus = 'pass' | 'partial' | 'fail';

export interface Evidence {
  label: string;
  value: string;
  /** true = good signal, false = bad signal, undefined = neutral. */
  ok?: boolean;
}

export interface Fix {
  title: string;
  detail: string;
  code?: string;
  language?: string;
}

export interface CheckResult {
  id: CheckId;
  title: string;
  maxScore: number;
  score: number;
  status: CheckStatus;
  summary: string;
  evidence: Evidence[];
  fix?: Fix;
}

export type Grade =
  | 'A+'
  | 'A'
  | 'A-'
  | 'B+'
  | 'B'
  | 'B-'
  | 'C+'
  | 'C'
  | 'C-'
  | 'D+'
  | 'D'
  | 'D-'
  | 'F';

export interface FixItem extends Fix {
  checkId: CheckId;
  checkTitle: string;
  points: number;
  status: CheckStatus;
}

export interface ReportStats {
  statusCode: number;
  ttfbMs: number;
  totalMs: number;
  htmlBytes: number;
  requests: number;
  https: boolean;
}

export interface Report {
  schemaVersion: 1;
  version: string;
  url: string;
  finalUrl: string;
  host: string;
  fetchedAt: string;
  score: number;
  grade: Grade;
  status: 'ok';
  page: {
    title: string | null;
    description: string | null;
  };
  checks: CheckResult[];
  fixes: FixItem[];
  stats: ReportStats;
  limits: {
    timeoutMs: number;
    maxBytes: number;
    userAgent: string;
    robotsRespected: true;
  };
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RenderResult {
  text: string;
  html?: string;
}

/**
 * Optional renderer. Pass a headless-browser function to compare raw HTML with
 * the text a browser sees. Without one, the engine reports that the comparison
 * was not measured instead of guessing.
 */
export type Renderer = (url: string, html: string) => Promise<string | RenderResult>;

export interface AuditOptions {
  /** Per-request timeout. Default 8000 ms. */
  timeoutMs?: number;
  /** Whole-audit deadline. Default 25000 ms. */
  totalTimeoutMs?: number;
  /** Maximum bytes read from any one response. Default 2 MiB. */
  maxBytes?: number;
  /** Maximum number of HTTP requests for one audit. Default 14. */
  maxRequests?: number;
  /** Clear, identifying user agent sent with every request. */
  userAgent?: string;
  /** Allow localhost and private IPs. Only for tests and local development. */
  allowPrivate?: boolean;
  /** Optional headless renderer for the JS-only comparison. */
  renderer?: Renderer;
  /** Injectable fetch for tests. Defaults to global fetch. */
  fetcher?: FetchLike;
  /** Clock override for deterministic tests. */
  now?: Date;
}

export interface RobotsRule {
  type: 'allow' | 'disallow';
  path: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay: number | null;
}

export interface RobotsTxt {
  groups: RobotsGroup[];
  sitemaps: string[];
  sourceUrl: string;
}

export interface RobotsDecision {
  allowed: boolean;
  agent: string;
  rule: string | null;
  reason: string;
}

export interface ResourceProbe {
  url: string;
  path: string;
  status: number;
  ok: boolean;
  found: boolean;
  contentType: string | null;
  headers: Record<string, string>;
  bytes: number;
  text: string;
  ms: number;
  ttfbMs: number;
  finalUrl: string;
  truncated: boolean;
  error: string | null;
}

export interface MetaInfo {
  [key: string]: string;
}

export interface LinkInfo {
  rel: string;
  href: string;
  type: string | null;
  hreflang: string | null;
  title: string | null;
}

export interface ImageInfo {
  src: string;
  alt: string | null;
  decorative: boolean;
  hidden: boolean;
}

export interface HeadingInfo {
  level: number;
  text: string;
}

export interface JsonLdBlock {
  raw: string;
  value: unknown;
  error: string | null;
}

export interface DomSummary {
  title: string | null;
  lang: string | null;
  meta: MetaInfo;
  links: LinkInfo[];
  headings: HeadingInfo[];
  h1: string[];
  /** Counts for main, nav, header, footer, article, aside, section. */
  landmarks: Record<string, number>;
  images: ImageInfo[];
  jsonLd: JsonLdBlock[];
  totalText: string;
  mainText: string;
  paragraphs: string[];
  scriptCount: number;
  inlineScriptBytes: number;
  shellLikely: boolean;
  detailsCount: number;
  questionHeadings: number;
  interstitials: string[];
  passwordFields: number;
  noindex: boolean;
  metaRefresh: boolean;
}

export interface SitemapInfo {
  probe: ResourceProbe | null;
  kind: 'urlset' | 'index' | 'none';
  urlCount: number;
  newestLastmod: string | null;
  newestAgeDays: number | null;
  sample: string[];
}

export interface MarkdownProbe {
  status: number;
  contentType: string | null;
  text: string;
  bytes: number;
  ms: number;
  isMarkdown: boolean;
  error: string | null;
}

export interface RenderProbe {
  attempted: boolean;
  textLength: number | null;
  rawTextLength: number;
  error: string | null;
}

export interface RobotsState {
  probe: ResourceProbe | null;
  parsed: RobotsTxt | null;
  source: 'robots.txt' | 'missing' | 'unreachable';
  decision: RobotsDecision;
}

export interface SiteContext {
  inputUrl: string;
  finalUrl: string;
  origin: string;
  host: string;
  path: string;
  status: number;
  headers: Record<string, string>;
  html: string;
  htmlBytes: number;
  ttfbMs: number;
  totalMs: number;
  requests: number;
  robots: RobotsState;
  files: Record<string, ResourceProbe>;
  sitemap: SitemapInfo;
  markdown: MarkdownProbe;
  dom: DomSummary;
  render: RenderProbe;
  now: Date;
  limits: {
    timeoutMs: number;
    maxBytes: number;
    userAgent: string;
  };
}
