// Every article, topic and product page in one place.
// Nothing here is generated: the content gate and the worker both read it.

export const SITE = {
  name: "CodeRed Engineering",
  title: "CodeRed Engineering Blog",
  origin: "https://blog.codered-engine.workers.dev",
  description:
    "Practical writing about agent readiness, llms.txt, MCP, structured data, security headers, accessibility, uptime and sitemap hygiene.",
  language: "en",
  author: "CodeRed Engineering",
  // The only channel that works today: the message page of the paid gig.
  contact: "https://www.fiverr.com/codered_engine/audit-your-website-for-ai-search-and-deliver-a-scored-report-in-24h",
  built: "2026-12-11",
};

// Topics in menu order. Each topic gets an index page at /topic/<slug>/.
export const TOPICS = [
  {
    slug: "agent-readiness",
    name: "Agent readiness",
    de: "Agent-Readiness",
    description:
      "How to make a site readable and usable for AI crawlers and agents: crawler access, semantic HTML, extractable answers and repeatable checks.",
  },
  {
    slug: "llms-txt",
    name: "llms.txt",
    de: "llms.txt",
    description:
      "The llms.txt file, what belongs in it, how it differs from robots.txt, the common mistakes, and how to test the result.",
  },
  {
    slug: "mcp",
    name: "MCP",
    de: "MCP",
    description:
      "The Model Context Protocol: servers, tools, discovery, and what a working MCP endpoint must return.",
  },
  {
    slug: "structured-data",
    name: "Structured data",
    de: "Strukturierte Daten",
    description:
      "JSON-LD that machines can trust: Article, FAQPage, Organization, validation errors and the schema that agents actually read.",
  },
  {
    slug: "security-headers",
    name: "Security headers",
    de: "Security-Header",
    description:
      "Response headers that protect a site and tell agents it is safe to use: CSP, HSTS, frame rules and how to grade them.",
  },
  {
    slug: "accessibility",
    name: "Accessibility",
    de: "Barrierefreiheit",
    description:
      "Accessible markup that helps people first and machines second: headings, alt text, keyboard paths and audits that catch real errors.",
  },
  {
    slug: "uptime",
    name: "Uptime",
    de: "Verfügbarkeit",
    description:
      "Monitoring that reports the truth: checks, intervals, status pages, badges and what to do when a check fails.",
  },
  {
    slug: "sitemaps",
    name: "Sitemaps and feeds",
    de: "Sitemaps und Feeds",
    description:
      "Sitemap hygiene, broken link audits, sitemap diffs and RSS feeds that stay valid.",
  },
  {
    slug: "change-watching",
    name: "Change watching",
    de: "Änderungen überwachen",
    description:
      "Watching a page you do not own: policy sentences, search signals and the checks that catch a quiet change before a customer or a traffic report does.",
  },
  {
    slug: "developer-api",
    name: "API and tools",
    de: "API und Werkzeuge",
    description:
      "How to call the audit API, run checks from a script, and use the free browser tools.",
  },
];

// Real product pages. `url` is the English page, `urlDe` the German one when
// the product site has one. The content gate checks every one of these.
export const PRODUCTS = [
  {
    key: "agentready-audit",
    name: "AgentReady Audit",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/agentready-audit",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/agentready-audit",
    summary:
      "Apify Actor that scores one page for AI agent readiness and returns fixes.",
  },
  {
    key: "site-health-audit",
    name: "Site Health Audit",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/site-health-audit",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/site-health-audit",
    summary:
      "Apify Actor that runs the technical checks a site needs in one pass.",
  },
  {
    key: "website-uptime-monitor",
    name: "Website Uptime Monitor",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/website-uptime-monitor",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/website-uptime-monitor",
    summary:
      "Apify Actor that checks URLs on a schedule and records status and latency.",
  },
  {
    key: "dmarc-monitor",
    name: "DMARC Monitor",
    kind: "actor",
    url: "https://apify.com/codered_engine/email-auth-drift-monitor",
    summary:
      "Apify Actor that checks SPF, DKIM, DMARC, BIMI and MTA-STS for each domain and reports the drift since the last run.",
  },
  {
    key: "status-page-monitor",
    name: "Status Page Monitor",
    kind: "actor",
    url: "https://apify.com/codered_engine/status-page-watch",
    summary:
      "Apify Actor that watches public status pages and reports new incidents, resolutions and component changes.",
  },
  {
    key: "api-contract-drift-monitor",
    name: "API Contract Drift Monitor",
    kind: "actor",
    url: "https://apify.com/codered_engine/api-contract-drift-monitor",
    summary:
      "Apify Actor that compares an API description with the previous run and reports removed fields and changed types.",
  },
  {
    key: "policy-change-watch",
    name: "Policy Change Monitor",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/policy-change-watch",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/policy-change-watch",
    summary:
      "Apify Actor that compares a public policy page with the last run and reports the sentences that appeared or vanished, with a risk label.",
  },
  {
    key: "seo-regression-watch",
    name: "SEO Regression Monitor",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/seo-regression-watch",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/seo-regression-watch",
    summary:
      "Apify Actor that reads the head of a page on a schedule and reports a lost canonical, noindex, title, hreflang or JSON-LD block.",
  },
  {
    key: "sitemap-broken-link-checker",
    name: "Sitemap Broken Link Checker",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/sitemap-broken-link-checker",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/sitemap-broken-link-checker",
    summary:
      "Apify Actor that reads a sitemap and reports every URL that does not return 200.",
  },
  {
    key: "feed-watch",
    name: "Feed Watch",
    kind: "actor",
    url: "https://actorlanding.codered-engine.workers.dev/en/feed-watch",
    urlDe: "https://actorlanding.codered-engine.workers.dev/de/feed-watch",
    summary:
      "Apify Actor that parses RSS and Atom feeds and reports new items.",
  },
  {
    key: "audit-api",
    name: "AgentReady Audit API",
    kind: "api",
    url: "https://audit-api.codered-engine.workers.dev/",
    summary:
      "HTTP API with one endpoint per check: audit, headers, MCP, sitemap diff.",
  },
  {
    key: "data-api",
    name: "Codered Data API",
    kind: "api",
    url: "https://data.codered-engine.workers.dev/",
    summary:
      "JSON API over the AI Readiness Index: every scored domain with its grade, rank and 11 checks, refreshed daily.",
  },
  {
    key: "codered-watch",
    name: "Codered Watch",
    kind: "service",
    url: "https://codered-watch.codered-engine.workers.dev/",
    summary:
      "Hosted uptime and change monitoring with a public status page, webhook alerts and four monitor types.",
  },
  {
    key: "mcp-server",
    name: "AgentReady MCP server",
    kind: "mcp",
    url: "https://agentready-mcp.codered-engine.workers.dev/mcp",
    summary:
      "Streamable HTTP MCP server with four tools: audit_site, check_llms_txt, check_ai_crawlers, compare_sites.",
  },
  {
    key: "freetools-llms-txt-checker",
    name: "llms.txt checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/llms-txt-checker",
    summary: "Browser tool that fetches and validates an llms.txt file.",
  },
  {
    key: "freetools-robots-ai-checker",
    name: "AI crawler robots checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/robots-ai-checker",
    summary: "Browser tool that shows which AI crawlers a robots.txt allows.",
  },
  {
    key: "freetools-security-headers-grader",
    name: "Security headers grader",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/security-headers-grader",
    summary: "Browser tool that grades the response headers of one URL.",
  },
  {
    key: "freetools-json-ld-checker",
    name: "JSON-LD checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/json-ld-checker",
    summary: "Browser tool that parses JSON-LD blocks and reports invalid fields.",
  },
  {
    key: "freetools-sitemap-checker",
    name: "Sitemap checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/sitemap-checker",
    summary: "Browser tool that reads a sitemap and shows URL problems.",
  },
  {
    key: "freetools-chatgpt-visibility-checker",
    name: "ChatGPT visibility checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/chatgpt-visibility-checker",
    summary: "Browser tool that applies robots.txt to GPTBot, OAI-SearchBot and ChatGPT-User, then reads the home page.",
  },
  {
    key: "freetools-sitemap-schema-checker",
    name: "Sitemap and schema checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/ai-sitemap-schema-checker",
    summary: "Browser tool that reads a sitemap and the JSON-LD of a home page for agent use.",
  },
  {
    key: "freetools-agent-task-checker",
    name: "AI agent task checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/ai-agent-task-checker",
    summary: "Browser tool that checks whether a home page has the parts of a task an agent can complete.",
  },
  {
    key: "freetools-ai-readability-checker",
    name: "AI readability checker",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/ai-readability-checker",
    summary: "Browser tool that shows what a fetch returns from one page: text, headings, alt text and meta.",
  },
  {
    key: "freetools-score",
    name: "AI readiness score",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/score",
    summary: "Free check that reads one URL and returns a score out of 100 with one line of evidence per check.",
  },
  {
    key: "freetools-competitor-compare",
    name: "Competitor AI readiness compare",
    kind: "free-tool",
    url: "https://freetools.codered-engine.workers.dev/tools/competitor-ai-compare",
    summary: "Browser tool that runs five free checks on two domains and names where one is ahead.",
  },
  {
    key: "tools-robots-txt-generator",
    name: "robots.txt generator",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/robots-txt-generator",
    urlDe: "https://tools.codered-engine.workers.dev/de/robots-txt-generator",
    summary: "Form that builds a robots.txt with AI crawler rules.",
  },
  {
    key: "tools-llms-txt-generator",
    name: "llms.txt generator",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/llms-txt-generator",
    urlDe: "https://tools.codered-engine.workers.dev/de/llms-txt-generator",
    summary: "Form that builds a clean llms.txt from a list of pages.",
  },
  {
    key: "tools-json-ld-generator",
    name: "JSON-LD generator",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/json-ld-generator",
    urlDe: "https://tools.codered-engine.workers.dev/de/json-ld-generator",
    summary: "Form that builds Article, FAQPage and Organization JSON-LD.",
  },
  {
    key: "tools-security-headers",
    name: "Security headers builder",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/security-headers",
    urlDe: "https://tools.codered-engine.workers.dev/de/security-headers",
    summary: "Form that writes CSP, HSTS and related header values.",
  },
  {
    key: "tools-sitemap-checker",
    name: "Sitemap checker",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/sitemap-checker",
    urlDe: "https://tools.codered-engine.workers.dev/de/sitemap-checker",
    summary: "Tool that reads a sitemap and lists URL problems.",
  },
  {
    key: "tools-mcp-checker",
    name: "MCP checker",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/mcp-checker",
    urlDe: "https://tools.codered-engine.workers.dev/de/mcp-checker",
    summary: "Tool that sends an MCP initialize request and shows the answer.",
  },
  {
    key: "tools-feed-preview",
    name: "Feed preview",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/feed-preview",
    urlDe: "https://tools.codered-engine.workers.dev/de/feed-preview",
    summary: "Tool that parses RSS or Atom and shows the items.",
  },
  {
    key: "tools-uptime-badge",
    name: "Uptime badge",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/uptime-badge",
    urlDe: "https://tools.codered-engine.workers.dev/de/uptime-badge",
    summary: "Tool that makes an SVG uptime badge for a page.",
  },
  {
    key: "tools-agent-readiness",
    name: "Agent readiness checker",
    kind: "tool",
    url: "https://tools.codered-engine.workers.dev/agent-readiness",
    urlDe: "https://tools.codered-engine.workers.dev/de/agent-readiness",
    summary: "Tool that checks a page for the signals agents need.",
  },
  {
    key: "agentready-site",
    name: "AgentReady site",
    kind: "site",
    url: "https://agentready.codered-engine.workers.dev/",
    summary: "Product site for the AgentReady audit and its reports.",
  },
];

export const PRODUCT_BY_KEY = Object.fromEntries(PRODUCTS.map((p) => [p.key, p]));

// Every article. Bodies live in content/<lang>/<slug>.md and hold no
// metadata, so the catalog stays the single source of truth.
// `product` is the main product page the "How to do it" section links to.
// `related` must be linked in the body; the gate checks both directions.
export const ARTICLES = [
  {
    slug: "what-is-agent-readiness",
    lang: "en",
    topic: "agent-readiness",
    title: "What agent readiness means for a website",
    description:
      "Agent readiness is the set of signals that let an AI crawler or agent find, parse, trust and use a page. Here is what counts and what does not.",
    date: "2026-11-06",
    product: "agentready-audit",
    related: ["ai-crawler-access-checklist", "semantic-html-for-ai-agents"],
  },
  {
    slug: "ai-crawler-access-checklist",
    lang: "en",
    topic: "agent-readiness",
    title: "An AI crawler access checklist for any site",
    description:
      "A short, ordered checklist for server rules, robots.txt, bot protection and response codes that decide whether AI crawlers can read a site at all.",
    date: "2026-11-07",
    product: "freetools-robots-ai-checker",
    related: ["what-is-agent-readiness", "why-ai-agents-cannot-read-your-site"],
  },
  {
    slug: "semantic-html-for-ai-agents",
    lang: "en",
    topic: "agent-readiness",
    title: "Semantic HTML that AI agents can actually use",
    description:
      "Landmarks, headings, lists and real links carry meaning that a parser can keep. A practical pass over the markup agents depend on.",
    date: "2026-11-08",
    product: "tools-agent-readiness",
    related: ["what-is-agent-readiness", "why-ai-agents-cannot-read-your-site"],
  },
  {
    slug: "why-ai-agents-cannot-read-your-site",
    lang: "en",
    topic: "agent-readiness",
    title: "Why AI agents cannot read your site",
    description:
      "Most failures are mundane: JavaScript-only content, a blocked crawler, a broken status code or a page that starts with a cookie wall. How to find the cause.",
    date: "2026-11-09",
    product: "agentready-audit",
    related: ["what-is-agent-readiness", "ai-crawler-access-checklist"],
  },
  {
    slug: "llms-txt-guide",
    lang: "en",
    topic: "llms-txt",
    title: "llms.txt: a practical guide for site owners",
    description:
      "What llms.txt is, where it goes, what belongs in it and how to keep it correct. Includes a worked example and a validation step.",
    date: "2026-11-10",
    product: "tools-llms-txt-generator",
    related: ["llms-txt-examples", "llms-txt-vs-robots-txt"],
  },
  {
    slug: "llms-txt-examples",
    lang: "en",
    topic: "llms-txt",
    title: "llms.txt examples that follow the format",
    description:
      "Three complete llms.txt files for a documentation site, a product site and a small blog, with notes on each section and what to leave out.",
    date: "2026-11-11",
    product: "freetools-llms-txt-checker",
    related: ["llms-txt-guide", "llms-txt-mistakes"],
  },
  {
    slug: "llms-txt-vs-robots-txt",
    lang: "en",
    topic: "llms-txt",
    title: "llms.txt vs robots.txt: different jobs",
    description:
      "robots.txt sets crawl permission. llms.txt gives context. They do not replace each other, and mixing the two causes real mistakes.",
    date: "2026-11-12",
    product: "tools-robots-txt-generator",
    related: ["llms-txt-guide", "llms-txt-mistakes"],
  },
  {
    slug: "llms-txt-mistakes",
    lang: "en",
    topic: "llms-txt",
    title: "Common llms.txt mistakes and how to fix them",
    description:
      "Wrong media type, missing links, absolute paths that 404, a stale file and a file that repeats the sitemap. Each one is easy to check.",
    date: "2026-11-13",
    product: "freetools-llms-txt-checker",
    related: ["llms-txt-guide", "llms-txt-examples"],
  },
  {
    slug: "what-is-mcp",
    lang: "en",
    topic: "mcp",
    title: "What an MCP server does, in plain terms",
    description:
      "The Model Context Protocol gives an AI client a standard way to list and call tools. A short tour of the handshake, the tool list and the transport.",
    date: "2026-11-14",
    product: "mcp-server",
    related: ["test-your-mcp-server", "mcp-tools-list-explained"],
  },
  {
    slug: "test-your-mcp-server",
    lang: "en",
    topic: "mcp",
    title: "How to test an MCP server before you publish it",
    description:
      "A test sequence for MCP endpoints: transport, initialize, tools/list, one real call and the error paths that break clients.",
    date: "2026-11-15",
    product: "tools-mcp-checker",
    related: ["what-is-mcp", "mcp-tools-list-explained"],
  },
  {
    slug: "mcp-tools-list-explained",
    lang: "en",
    topic: "mcp",
    title: "The MCP tools/list response, field by field",
    description:
      "What a client reads from tools/list: name, description, inputSchema and the details that decide whether a tool is called at all.",
    date: "2026-11-16",
    product: "tools-mcp-checker",
    related: ["what-is-mcp", "test-your-mcp-server"],
  },
  {
    slug: "audit-api-quickstart",
    lang: "en",
    topic: "developer-api",
    title: "The audit API in ten minutes",
    description:
      "Create a key, call the audit endpoint, read the report and store the result. A short start guide with curl, JSON and the error codes to expect.",
    date: "2026-11-17",
    product: "audit-api",
    related: ["what-is-mcp", "what-is-agent-readiness"],
  },
  {
    slug: "structured-data-for-agent-discovery",
    lang: "en",
    topic: "structured-data",
    title: "Structured data that helps agents understand a page",
    description:
      "JSON-LD gives a parser typed facts. Article, Organization and BreadcrumbList cover the basics, if the values match the visible page.",
    date: "2026-11-18",
    product: "freetools-json-ld-checker",
    related: ["article-schema-guide", "faq-schema-guide"],
  },
  {
    slug: "article-schema-guide",
    lang: "en",
    topic: "structured-data",
    title: "Article schema without the guesswork",
    description:
      "The properties an Article or BlogPosting block needs, which ones search and AI systems use, and the dates that are most often wrong.",
    date: "2026-11-19",
    product: "tools-json-ld-generator",
    related: ["structured-data-for-agent-discovery", "json-ld-validation-errors"],
  },
  {
    slug: "faq-schema-guide",
    lang: "en",
    topic: "structured-data",
    title: "FAQPage schema that stays valid",
    description:
      "The FAQPage rules that matter: text that matches the page, one main entity per question, and what to do when answers are collapsed.",
    date: "2026-11-20",
    product: "freetools-json-ld-checker",
    related: ["structured-data-for-agent-discovery", "json-ld-validation-errors"],
  },
  {
    slug: "json-ld-validation-errors",
    lang: "en",
    topic: "structured-data",
    pair: "json-ld-fehler",
    title: "JSON-LD validation errors and what they mean",
    description:
      "Invalid JSON, wrong value types, missing required fields and URLs that do not match the canonical. A field guide to the errors you will see.",
    date: "2026-11-21",
    product: "freetools-json-ld-checker",
    related: ["article-schema-guide", "faq-schema-guide"],
  },
  {
    slug: "security-headers-explained",
    lang: "en",
    topic: "security-headers",
    title: "Security headers explained without the noise",
    description:
      "What each response header prevents, which ones are safe to add first, and how to read a grade without chasing a perfect score.",
    date: "2026-11-22",
    product: "freetools-security-headers-grader",
    related: ["csp-guide", "hsts-and-transport-security"],
  },
  {
    slug: "csp-guide",
    lang: "en",
    topic: "security-headers",
    title: "A Content Security Policy you can ship",
    description:
      "Start in report-only, collect real violations, then enforce a policy that fits the site. The order matters more than the exact directives.",
    date: "2026-11-23",
    product: "tools-security-headers",
    related: ["security-headers-explained", "hsts-and-transport-security"],
  },
  {
    slug: "hsts-and-transport-security",
    lang: "en",
    topic: "security-headers",
    title: "HSTS and transport security, step by step",
    description:
      "Strict-Transport-Security has one long-lived effect. How to add it safely, what preload costs, and why redirects come first.",
    date: "2026-11-24",
    product: "freetools-security-headers-grader",
    related: ["security-headers-explained", "csp-guide"],
  },
  {
    slug: "accessibility-basics",
    lang: "en",
    topic: "accessibility",
    title: "Accessibility basics that also help machines",
    description:
      "Labels, focus order, contrast and error messages. The accessible version of a page is usually the version an agent can parse.",
    date: "2026-11-25",
    product: "site-health-audit",
    related: ["alt-text-guide", "keyboard-navigation-audit"],
  },
  {
    slug: "alt-text-guide",
    lang: "en",
    topic: "accessibility",
    title: "Alt text that carries information",
    description:
      "When an image needs alt text, when it needs an empty alt, and why a filename is not a description. With patterns for charts and screenshots.",
    date: "2026-11-26",
    product: "site-health-audit",
    related: ["accessibility-basics", "keyboard-navigation-audit"],
  },
  {
    slug: "keyboard-navigation-audit",
    lang: "en",
    topic: "accessibility",
    title: "A keyboard navigation audit you can finish",
    description:
      "Tab through the page, watch focus, open every menu, close it with Escape and log what breaks. A test plan that needs no special hardware.",
    date: "2026-11-27",
    product: "site-health-audit",
    related: ["accessibility-basics", "alt-text-guide"],
  },
  {
    slug: "uptime-monitoring-guide",
    lang: "en",
    topic: "uptime",
    title: "Uptime monitoring that reports the truth",
    description:
      "Choose intervals, locations and failure thresholds that match the site. A check that fires once is noise, not an incident.",
    date: "2026-11-28",
    product: "website-uptime-monitor",
    related: ["status-page-guide", "uptime-badge-guide"],
  },
  {
    slug: "status-page-guide",
    lang: "en",
    topic: "uptime",
    title: "A status page without ceremony",
    description:
      "What a small status page needs: current state, recent incidents and a plain explanation. What it must never do: hide a failure.",
    date: "2026-11-29",
    product: "website-uptime-monitor",
    related: ["uptime-monitoring-guide", "uptime-badge-guide"],
  },
  {
    slug: "uptime-badge-guide",
    lang: "en",
    topic: "uptime",
    title: "Uptime badges: useful, easy to fake",
    description:
      "A badge is a claim about monitoring. How to generate one, what it should show, and why a stale badge is worse than no badge.",
    date: "2026-11-30",
    product: "tools-uptime-badge",
    related: ["uptime-monitoring-guide", "status-page-guide"],
  },
  {
    slug: "sitemap-hygiene",
    lang: "en",
    topic: "sitemaps",
    title: "Sitemap hygiene for sites that change",
    description:
      "Canonical URLs only, accurate lastmod, no redirects, no error pages and a size limit that holds. A short pass over a sitemap that drifted.",
    date: "2026-12-01",
    product: "freetools-sitemap-checker",
    related: ["broken-link-audit", "sitemap-diff-watching"],
  },
  {
    slug: "broken-link-audit",
    lang: "en",
    topic: "sitemaps",
    title: "Run a broken link audit from the sitemap",
    description:
      "The sitemap is the list of URLs you claim to own. Check each one, then check the links inside each page. A repeatable method with a small script.",
    date: "2026-12-02",
    product: "sitemap-broken-link-checker",
    related: ["sitemap-hygiene", "rss-feed-hygiene"],
  },
  {
    slug: "sitemap-diff-watching",
    lang: "en",
    topic: "sitemaps",
    title: "Watch sitemap differences, not just totals",
    description:
      "A sitemap can return 200 and still lose a third of its URLs. Compare snapshots to see what appeared, what vanished and what changed.",
    date: "2026-12-03",
    product: "sitemap-broken-link-checker",
    related: ["sitemap-hygiene", "rss-feed-hygiene"],
  },
  {
    slug: "rss-feed-hygiene",
    lang: "en",
    topic: "sitemaps",
    title: "RSS feed hygiene for a small site",
    description:
      "Absolute links, stable GUIDs, valid dates, correct content type and a feed that stays in sync with the pages. The details parsers fail on.",
    date: "2026-12-04",
    product: "feed-watch",
    related: ["sitemap-hygiene", "broken-link-audit"],
  },
  {
    slug: "site-health-audit-guide",
    lang: "en",
    topic: "agent-readiness",
    title: "A site health audit you can repeat monthly",
    description:
      "One pass over status codes, headers, structured data, agent access and uptime. What to record so the next audit compares like with like.",
    date: "2026-12-05",
    product: "site-health-audit",
    related: ["uptime-monitoring-guide", "broken-link-audit"],
  },
  {
    slug: "agent-readiness-pruefen",
    lang: "de",
    topic: "agent-readiness",
    title: "Agent Readiness einer Website prüfen",
    description:
      "Was Agent Readiness bedeutet, welche Signale zählen und wie Sie eine Seite Schritt für Schritt prüfen, ohne Werkzeuge zu raten.",
    date: "2026-11-27",
    product: "agentready-audit",
    related: ["llms-txt-erstellen", "ki-crawler-robots-txt"],
  },
  {
    slug: "llms-txt-erstellen",
    lang: "de",
    topic: "llms-txt",
    title: "llms.txt erstellen: Format, Inhalt und Pflege",
    description:
      "Wohin die Datei gehört, welche Abschnitte sinnvoll sind und wie Sie prüfen, ob Ihr llms.txt korrekt ausgeliefert wird.",
    date: "2026-11-29",
    product: "tools-llms-txt-generator",
    related: ["agent-readiness-pruefen", "ki-crawler-robots-txt"],
  },
  {
    slug: "mcp-server-testen",
    lang: "de",
    topic: "mcp",
    title: "MCP-Server testen: Handshake, Tools, Fehlerfälle",
    description:
      "Eine Testreihe für MCP-Endpunkte: Transport, initialize, tools/list, ein echter Aufruf und die Fehler, die Clients abbrechen lassen.",
    date: "2026-12-01",
    product: "tools-mcp-checker",
    related: ["agent-readiness-pruefen", "audit-api-nutzen"],
  },
  {
    slug: "strukturierte-daten-json-ld",
    lang: "de",
    topic: "structured-data",
    title: "Strukturierte Daten mit JSON-LD richtig einsetzen",
    description:
      "Article, FAQPage und BreadcrumbList decken die Grundlagen ab. Worauf es ankommt, damit die Daten zur sichtbaren Seite passen.",
    date: "2026-12-02",
    product: "freetools-json-ld-checker",
    related: ["agent-readiness-pruefen", "audit-api-nutzen"],
  },
  {
    slug: "security-header-setzen",
    lang: "de",
    topic: "security-headers",
    title: "Security-Header setzen, ohne die Seite zu brechen",
    description:
      "CSP, HSTS und Frame-Regeln in der richtigen Reihenfolge einführen. Erst beobachten, dann erzwingen, dann bewerten.",
    date: "2026-12-03",
    product: "tools-security-headers",
    related: ["barrierefreiheit-grundlagen", "sitemap-pruefen"],
  },
  {
    slug: "barrierefreiheit-grundlagen",
    lang: "de",
    topic: "accessibility",
    title: "Barrierefreiheit: die Grundlagen, die zählen",
    description:
      "Überschriften, Fokus, Kontrast und Fehlermeldungen. Warum die barrierefreie Seite meist auch die maschinenlesbare Seite ist.",
    date: "2026-12-04",
    product: "site-health-audit",
    related: ["security-header-setzen", "uptime-ueberwachen"],
  },
  {
    slug: "uptime-ueberwachen",
    lang: "de",
    topic: "uptime",
    title: "Uptime überwachen: Intervalle, Standorte, Schwellen",
    description:
      "Wie Sie Prüfintervalle und Fehlerschwellen wählen, die zur Website passen, und wie aus einem einzelnen Fehler kein Alarm wird.",
    date: "2026-12-05",
    product: "website-uptime-monitor",
    related: ["barrierefreiheit-grundlagen", "sitemap-pruefen"],
  },
  {
    slug: "sitemap-pruefen",
    lang: "de",
    topic: "sitemaps",
    title: "Sitemap prüfen: die Fehler, die man übersieht",
    description:
      "Weiterleitungen, Fehlerseiten, falsche lastmod-Werte und doppelte URLs. Eine Prüfliste mit klaren Befehlen.",
    date: "2026-12-06",
    product: "sitemap-broken-link-checker",
    related: ["security-header-setzen", "uptime-ueberwachen"],
  },
  {
    slug: "ki-crawler-robots-txt",
    lang: "de",
    topic: "llms-txt",
    title: "KI-Crawler in robots.txt: erlauben oder sperren",
    description:
      "Welche User-Agents zählen, wie Sie Ausnahmen sauber formulieren und wie Sie das Ergebnis testen, bevor es live bleibt.",
    date: "2026-12-07",
    product: "agentready-audit",
    related: ["agent-readiness-pruefen", "llms-txt-erstellen"],
  },
  {
    slug: "chatgpt-not-see-site",
    lang: "en",
    topic: "agent-readiness",
    title: "Why ChatGPT does not see your site",
    description:
      "The usual causes are a blocked crawler, a JavaScript-only page or a page that answers with the wrong status code. How to confirm each one.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["make-site-readable-by-ai-agents", "how-to-check-ai-crawler-access"],
    cluster: true,
    indexNote: true,
    pair: "chatgpt-sieht-website-nicht",
  },
  {
    slug: "llms-txt-needed",
    lang: "en",
    topic: "llms-txt",
    title: "Do you need an llms.txt file?",
    description:
      "A straight answer for a site owner: when the file helps, when it changes nothing, and the five lines worth writing if you do publish one.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["llms-txt-not-working", "llms-txt-for-small-business"],
    cluster: true,
    pair: "llms-txt-brauche-ich",
  },
  {
    slug: "make-site-readable-by-ai-agents",
    lang: "en",
    topic: "agent-readiness",
    title: "How to make your site readable by AI agents",
    description:
      "Three layers decide the result: the fetch, the parse and the trust signals. A pass you can run on one page today, with the command for each check.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["chatgpt-not-see-site", "spa-readable-by-ai-crawlers"],
    cluster: true,
    indexNote: true,
    pair: "website-fuer-ki-agenten",
  },
  {
    slug: "faqpage-schema-example",
    lang: "en",
    topic: "structured-data",
    title: "FAQPage schema example you can paste",
    description:
      "A complete FAQPage JSON-LD block that matches the visible page, plus the three rules that decide whether a parser accepts it.",
    date: "2026-12-10",
    product: "freetools-json-ld-checker",
    related: ["json-ld-article-example", "how-to-check-ai-crawler-access"],
    cluster: true,
    pair: "faq-schema-beispiel",
  },
  {
    slug: "how-to-check-ai-crawler-access",
    lang: "en",
    topic: "agent-readiness",
    title: "How to check whether AI crawlers can reach your site",
    description:
      "Five checks in ten minutes: DNS and TLS, robots.txt, firewall rules, server rendering and the status code. Each one has a command and a pass condition.",
    date: "2026-12-10",
    product: "site-health-audit",
    related: ["block-gptbot-keep-googlebot", "chatgpt-not-see-site"],
    cluster: true,
  },
  {
    slug: "block-gptbot-keep-googlebot",
    lang: "en",
    topic: "llms-txt",
    title: "How to block GPTBot and keep Googlebot",
    description:
      "A robots.txt that blocks one crawler without touching another, how to prove Googlebot still gets 200, and what a block does not do.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["how-to-check-ai-crawler-access", "llms-txt-not-working"],
    cluster: true,
  },
  {
    slug: "llms-txt-not-working",
    lang: "en",
    topic: "llms-txt",
    title: "llms.txt not working: the four causes",
    description:
      "404, HTML content type, a blocked crawler or stale content. Each cause has a one-command test and a fix for the host.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["llms-txt-needed", "add-llms-txt-to-nextjs"],
    cluster: true,
  },
  {
    slug: "add-llms-txt-to-nextjs",
    lang: "en",
    topic: "llms-txt",
    title: "How to add llms.txt to a Next.js site",
    description:
      "A static file in public/ or a route handler that returns text/plain. Both work; the choice depends on how often the page list changes.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["llms-txt-for-small-business", "llms-txt-not-working"],
    cluster: true,
  },
  {
    slug: "how-to-check-ai-readability",
    lang: "en",
    topic: "agent-readiness",
    title: "How to check whether AI can read your website, and what to fix first",
    description:
      "The eleven checks that decide whether a crawler can read a site, what each failure costs, and the exact fix. With four plain requests you can run today and a free score.",
    date: "2026-12-13",
    product: "freetools-score",
    related: ["llms-txt-guide", "sitemap-hygiene"],
  },
  {
    slug: "llms-txt-for-small-business",
    lang: "en",
    topic: "llms-txt",
    title: "What an llms.txt should contain for a small business",
    description:
      "Services, prices, opening hours, the contact page and the policies. A five-section example file for a local business, with what to leave out.",
    date: "2026-12-10",
    product: "site-health-audit",
    related: ["llms-txt-needed", "add-llms-txt-to-nextjs"],
    cluster: true,
  },
  {
    slug: "json-ld-article-example",
    lang: "en",
    topic: "structured-data",
    title: "JSON-LD Article schema example, field by field",
    description:
      "One Article block with every property explained: which ones search and AI systems use, which are optional, and the dates that are usually wrong.",
    date: "2026-12-10",
    product: "freetools-json-ld-checker",
    related: ["faqpage-schema-example", "make-site-readable-by-ai-agents"],
    cluster: true,
    pair: "article-schema-beispiel",
  },
  {
    slug: "test-mcp-server-with-curl",
    lang: "en",
    topic: "developer-api",
    title: "How to test an MCP server with curl",
    description:
      "initialize, then tools/list, with the session header kept between the calls. The JSON bodies to send and what a passing answer looks like.",
    date: "2026-12-10",
    product: "tools-mcp-checker",
    related: ["make-site-readable-by-ai-agents", "spa-readable-by-ai-crawlers"],
    cluster: true,
  },
  {
    slug: "spa-readable-by-ai-crawlers",
    lang: "en",
    topic: "agent-readiness",
    title: "How to make a single-page app readable by AI crawlers",
    description:
      "What a crawler sees when the page is built in the browser, the three ways to put content in the HTML, and the curl test that proves it worked.",
    date: "2026-12-10",
    product: "site-health-audit",
    related: ["make-site-readable-by-ai-agents", "test-mcp-server-with-curl"],
    cluster: true,
  },
  {
    slug: "chatgpt-sieht-website-nicht",
    lang: "de",
    topic: "agent-readiness",
    title: "Warum ChatGPT meine Website nicht sieht",
    description:
      "Meist sind es drei Ursachen: ein gesperrter Crawler, eine Seite ohne Inhalt im HTML oder ein falscher Statuscode. So prüfen Sie jede davon.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["website-fuer-ki-agenten", "llms-txt-brauche-ich"],
    cluster: true,
    indexNote: true,
    pair: "chatgpt-not-see-site",
  },
  {
    slug: "llms-txt-brauche-ich",
    lang: "de",
    topic: "llms-txt",
    title: "Brauche ich eine llms.txt? Eine klare Antwort",
    description:
      "Wann die Datei hilft, wann sie nichts ändert und welche fünf Zeilen sich lohnen, wenn Sie sie veröffentlichen.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["chatgpt-sieht-website-nicht", "website-fuer-ki-agenten"],
    cluster: true,
    pair: "llms-txt-needed",
  },
  {
    slug: "website-fuer-ki-agenten",
    lang: "de",
    topic: "agent-readiness",
    title: "Website für KI-Agenten lesbar machen",
    description:
      "Abruf, Auswertung und Vertrauen entscheiden, ob ein Agent eine Seite nutzen kann. Eine Prüfung mit Befehl und Erfolgskriterium pro Ebene.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["chatgpt-sieht-website-nicht", "llms-txt-brauche-ich"],
    cluster: true,
    indexNote: true,
    pair: "make-site-readable-by-ai-agents",
  },
  {
    slug: "audit-api-nutzen",
    lang: "de",
    topic: "developer-api",
    title: "Audit-API nutzen: Schlüssel, Aufruf, Auswertung",
    description:
      "Ein Schlüssel, ein Aufruf, ein Bericht. Wie Sie die Audit-API in ein Skript einbauen und die Antwort richtig lesen.",
    date: "2026-12-08",
    product: "audit-api",
    related: ["mcp-server-testen", "strukturierte-daten-json-ld"],
  },
  {
    slug: "openai-crawler-pruefen",
    lang: "de",
    topic: "agent-readiness",
    title: "OpenAI-Crawler erkennen: User-Agent, IP-Datei, Logzeile",
    description:
      "Vier OpenAI-Agenten, vier veröffentlichte IP-Listen und ein Ablauf, mit dem Sie echte von gefälschten Crawler-Aufrufen im Server-Log unterscheiden.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["ki-crawler-robots-txt", "chatgpt-sieht-website-nicht"],
    cluster: true,
  },
  {
    slug: "llms-txt-wordpress",
    lang: "de",
    topic: "llms-txt",
    title: "llms.txt in WordPress: Plugin, Datei oder Code",
    description:
      "Yoast, Rank Math und AIOSEO bringen die Datei mit. Drei Wege im Vergleich, das Minimum an Inhalt und die Prüfung nach dem Einbau.",
    date: "2026-12-10",
    product: "tools-llms-txt-generator",
    related: ["llms-txt-erstellen", "llms-txt-brauche-ich"],
    cluster: true,
  },
  {
    slug: "faq-schema-beispiel",
    lang: "de",
    topic: "structured-data",
    title: "FAQPage-Schema als JSON-LD: ein Beispiel zum Einfügen",
    description:
      "Ein vollständiger FAQPage-Block, die vier Regeln dahinter und was das Markup leistet, nachdem Google die FAQ-Snippets am 7. Mai 2026 abgeschaltet hat.",
    date: "2026-12-10",
    product: "freetools-json-ld-checker",
    related: ["strukturierte-daten-json-ld", "json-ld-fehler"],
    cluster: true,
    pair: "faqpage-schema-example",
  },
  {
    slug: "article-schema-beispiel",
    lang: "de",
    topic: "structured-data",
    title: "Article-Schema als JSON-LD: Feld für Feld erklärt",
    description:
      "Ein Article-Block mit jedem Feld, die Angaben, die Such- und KI-Systeme tatsächlich lesen, und die zwei Datumswerte, die am häufigsten falsch sind.",
    date: "2026-12-10",
    product: "tools-json-ld-generator",
    related: ["strukturierte-daten-json-ld", "faq-schema-beispiel"],
    cluster: true,
    pair: "json-ld-article-example",
  },
  {
    slug: "json-ld-fehler",
    lang: "de",
    topic: "structured-data",
    title: "JSON-LD-Fehler lesen und beheben",
    description:
      "Syntaxfehler, falsche Werttypen, fehlende Pflichtfelder und URLs, die nicht zur kanonischen Adresse passen. Was die Meldungen bedeuten.",
    date: "2026-12-10",
    product: "freetools-json-ld-checker",
    related: ["article-schema-beispiel", "faq-schema-beispiel"],
    cluster: true,
    pair: "json-ld-validation-errors",
  },
  {
    slug: "google-ai-overviews",
    lang: "de",
    topic: "agent-readiness",
    title: "In Google AI Overviews erscheinen: was den Unterschied macht",
    description:
      "Eine KI-Übersicht verlinkt Seiten aus dem Google-Index, nicht nur die ersten drei Treffer. Was eine Seite mitbringen muss und was nicht hilft.",
    date: "2026-12-10",
    product: "site-health-audit",
    related: ["website-fuer-ki-agenten", "ki-sichtbarkeit-messen"],
    cluster: true,
  },
  {
    slug: "bytespider-blockieren",
    lang: "de",
    topic: "llms-txt",
    title: "Bytespider blockieren: robots.txt und Serverregel",
    description:
      "Der Crawler von ByteDance dokumentiert keine IP-Bereiche und hält sich nicht zuverlässig an robots.txt. Was trotzdem hilft und was eine Sperre kostet.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["ki-crawler-robots-txt", "openai-crawler-pruefen"],
    cluster: true,
  },
  {
    slug: "ki-sichtbarkeit-messen",
    lang: "de",
    topic: "agent-readiness",
    title: "KI-Sichtbarkeit messen: vier Zahlen, die ohne Tool gehen",
    description:
      "Crawler-Zugriffe, Verweise aus KI-Diensten, ein fester Fragensatz und der Index-Score. Vier Messungen, die Sie selbst erheben können, mit Grenzen.",
    date: "2026-12-10",
    product: "agentready-audit",
    related: ["chatgpt-sieht-website-nicht", "google-ai-overviews"],
    cluster: true,
  },
  {
    slug: "check-dmarc-record",
    lang: "en",
    topic: "security-headers",
    title: "How to check a DMARC record, with real DNS answers",
    description:
      "The TXT lookup, the tags that matter, the difference between p=none, quarantine and reject, and the SPF lookup limit that quietly breaks a policy.",
    date: "2026-12-10",
    product: "dmarc-monitor",
    related: ["statuspage-api", "security-headers-explained"],
    cluster: true,
    pair: "dmarc-eintrag-pruefen",
  },
  {
    slug: "statuspage-api",
    lang: "en",
    topic: "uptime",
    title: "How to read a vendor status page from code",
    description:
      "The JSON behind Statuspage, Instatus and Better Stack, the two endpoints worth polling, a component-level incident, and how often to ask.",
    date: "2026-12-10",
    product: "status-page-monitor",
    related: ["status-page-guide", "uptime-monitoring-guide"],
    cluster: true,
  },
  {
    slug: "openapi-diff-breaking-changes",
    lang: "en",
    topic: "developer-api",
    title: "Catching a breaking API change before your client breaks",
    description:
      "A diff of two OpenAPI documents, the four changes that break a client, the ones that only look safe, and a schedule that watches for them.",
    date: "2026-12-10",
    product: "api-contract-drift-monitor",
    related: ["audit-api-quickstart", "statuspage-api"],
    cluster: true,
  },
  {
    slug: "dmarc-eintrag-pruefen",
    lang: "de",
    topic: "security-headers",
    title: "DMARC-Eintrag prüfen: echte Records lesen",
    description:
      "Die TXT-Abfrage, die Tags, die zählen, der Unterschied zwischen p=none, quarantine und reject und das SPF-Limit, das eine Policy still bricht.",
    date: "2026-12-10",
    product: "dmarc-monitor",
    related: ["security-header-setzen", "uptime-ueberwachen"],
    cluster: true,
    pair: "check-dmarc-record",
  },
  {
    slug: "terms-of-service-change-monitor",
    lang: "en",
    topic: "change-watching",
    title: "How to watch a vendor's terms of service for changes",
    description:
      "A terms of service change monitor compares the sentences that carry obligations, not the markup, and names the clause that moved and the risk it touches.",
    date: "2026-12-10",
    product: "policy-change-watch",
    related: ["seo-regression-monitor", "statuspage-api"],
    relatedProducts: ["policy-change-watch", "seo-regression-watch"],
    pair: "agb-aenderungen-ueberwachen",
  },
  {
    slug: "seo-regression-monitor",
    lang: "en",
    topic: "change-watching",
    title: "SEO regressions that cost money and stay invisible",
    description:
      "A lost canonical, a noindex from a CMS update, an overwritten title, a broken hreflang or a changed status code: how to catch each one on a schedule.",
    date: "2026-12-10",
    product: "seo-regression-watch",
    related: ["terms-of-service-change-monitor", "site-health-audit-guide"],
    relatedProducts: ["policy-change-watch", "seo-regression-watch"],
    pair: "seo-regression-erkennen",
  },
  {
    slug: "agb-aenderungen-ueberwachen",
    lang: "de",
    topic: "change-watching",
    title: "AGB und Datenschutzerklärung von Anbietern überwachen",
    description:
      "Nutzungsbedingungen überwachen heißt Sätze vergleichen, nicht Markup: welche Klausel sich bewegt hat und welche Art von Risiko sie berührt.",
    date: "2026-12-10",
    product: "policy-change-watch",
    related: ["seo-regression-erkennen", "sitemap-pruefen"],
    relatedProducts: ["policy-change-watch", "seo-regression-watch"],
    pair: "terms-of-service-change-monitor",
  },
  {
    slug: "seo-regression-erkennen",
    lang: "de",
    topic: "change-watching",
    title: "SEO-Regressionen erkennen, bevor der Traffic fällt",
    description:
      "Verlorener Canonical, noindex aus einem CMS-Update, überschriebener Titel, defekter hreflang oder geänderter Statuscode: jede Änderung nach Zeitplan finden.",
    date: "2026-12-10",
    product: "seo-regression-watch",
    related: ["agb-aenderungen-ueberwachen", "ki-sichtbarkeit-messen"],
    relatedProducts: ["policy-change-watch", "seo-regression-watch"],
    pair: "seo-regression-monitor",
  },
  {
    slug: "ai-readiness-index-api",
    lang: "en",
    topic: "developer-api",
    title: "The AI readiness index, as an API",
    description:
      "One call returns a domain's score, grade, rank and all 11 checks. What the index holds, what a real response contains, and three builds that fit in an afternoon.",
    date: "2026-12-10",
    product: "data-api",
    related: ["audit-api-quickstart", "make-site-readable-by-ai-agents"],
    hubApi: true,
    pair: "ki-readiness-index-api",
  },
  {
    slug: "ki-readiness-index-api",
    lang: "de",
    topic: "developer-api",
    title: "Der AI-Readiness-Index als JSON-API",
    description:
      "Ein Aufruf liefert Punktzahl, Note, Rang und alle 11 Prüfungen einer Domain. Was im Index steht, was eine echte Antwort enthält und drei Projekte für einen Nachmittag.",
    date: "2026-12-10",
    product: "data-api",
    related: ["ki-sichtbarkeit-messen", "audit-api-nutzen"],
    hubApi: true,
    pair: "ai-readiness-index-api",
  },
  {
    slug: "can-ai-agents-read-your-site",
    lang: "en",
    topic: "agent-readiness",
    title: "Can AI agents read your site? The 11 checks",
    description:
      "What an AI crawler needs from a page, the 11 checks our index runs with the points each one carries, and the free way to see your own score without an account.",
    date: "2026-12-11",
    product: "agentready-audit",
    related: ["check-page-ai-readability-60-seconds", "make-site-readable-by-ai-agents"],
    hubLive: true,
    pair: "ist-ihre-website-ki-lesbar",
  },
  {
    slug: "check-page-ai-readability-60-seconds",
    lang: "en",
    topic: "agent-readiness",
    title: "How to check if a page is readable by AI in 60 seconds",
    description:
      "One open endpoint, one real record and one number to start with. A 60-second walkthrough of the free preview, using netlify.com as the worked example.",
    date: "2026-12-11",
    product: "data-api",
    related: ["can-ai-agents-read-your-site", "accessibility-regression-monitoring"],
    hubLive: true,
  },
  {
    slug: "accessibility-regression-monitoring",
    lang: "en",
    topic: "accessibility",
    title: "Accessibility regressions: why one audit is not enough",
    description:
      "A single audit is a photograph of one day. What changes between two runs, how to diff the results, and the limits of what a scanner can see.",
    date: "2026-12-11",
    product: "site-health-audit",
    related: ["accessibility-basics", "keyboard-navigation-audit"],
    hubLive: true,
    pair: "barrierefreiheit-ueberwachen",
  },
  {
    slug: "codered-watch-status-page",
    lang: "en",
    topic: "uptime",
    title: "Codered Watch: the public status page, explained",
    description:
      "What Codered Watch checks, what its public status page shows, the plans as they stand today, and the limits of a check from one network.",
    date: "2026-12-11",
    product: "codered-watch",
    related: ["status-page-guide", "uptime-monitoring-guide"],
    hubLive: true,
  },
  {
    slug: "ist-ihre-website-ki-lesbar",
    lang: "de",
    topic: "agent-readiness",
    title: "Ist Ihre Website für KI-Agenten lesbar?",
    description:
      "Was ein KI-Crawler braucht, die 11 Prüfungen unseres Index mit ihren Punkten und der kostenlose Weg zur eigenen Punktzahl ohne Anmeldung.",
    date: "2026-12-11",
    product: "agentready-audit",
    related: ["website-fuer-ki-agenten", "agent-readiness-pruefen"],
    hubLive: true,
    pair: "can-ai-agents-read-your-site",
  },
  {
    slug: "barrierefreiheit-ueberwachen",
    lang: "de",
    topic: "accessibility",
    title: "Barrierefreiheit überwachen statt einmal prüfen",
    description:
      "Eine Prüfung ist ein Foto. Was sich zwischen zwei Läufen ändert, wie Sie die Ergebnisse vergleichen und was ein Scanner grundsätzlich nicht sehen kann.",
    date: "2026-12-11",
    product: "site-health-audit",
    related: ["barrierefreiheit-grundlagen", "uptime-ueberwachen"],
    hubLive: true,
    pair: "accessibility-regression-monitoring",
  },
  {
    slug: "can-chatgpt-read-your-website",
    lang: "en",
    topic: "agent-readiness",
    title: "Can ChatGPT read your website? What actually stops it",
    description:
      "Three OpenAI agents fetch different things, and any one can be blocked by robots.txt, a noindex tag or a bot challenge. Test the path that matters.",
    date: "2026-12-11",
    product: "freetools-chatgpt-visibility-checker",
    related: ["sitemap-schema-ai-agents", "can-an-agent-complete-a-task"],
    guide: true,
    pair: "kann-chatgpt-website-lesen",
  },
  {
    slug: "sitemap-schema-ai-agents",
    lang: "en",
    topic: "sitemaps",
    title: "Why your sitemap and schema mean nothing to an agent if these three things are wrong",
    description:
      "An agent needs a sitemap it can find, markup that names an entity, and markup the page backs up. Three failures, three tests and the limits of a checker.",
    date: "2026-12-11",
    product: "freetools-sitemap-schema-checker",
    related: ["can-chatgpt-read-your-website", "can-an-agent-complete-a-task"],
    guide: true,
    pair: "sitemap-schema-agenten",
  },
  {
    slug: "can-an-agent-complete-a-task",
    lang: "en",
    topic: "agent-readiness",
    title: "Can an AI agent actually complete a task on your site? Test it in five minutes",
    description:
      "A form, a label, a live endpoint and a readable reply decide whether an agent can finish a task. Six steps to test one task, and the limits of a page check.",
    date: "2026-12-11",
    product: "freetools-agent-task-checker",
    related: ["can-chatgpt-read-your-website", "sitemap-schema-ai-agents"],
    guide: true,
    pair: "ki-agent-aufgabe-testen",
  },
  {
    slug: "kann-chatgpt-website-lesen",
    lang: "de",
    topic: "agent-readiness",
    title: "Kann ChatGPT meine Website lesen? Was den Abruf wirklich stoppt",
    description:
      "Drei OpenAI-Agenten holen Seiten ab, und jeder kann einzeln scheitern. So prüfen Sie robots.txt, Bot-Schutz, noindex und den HTML-Inhalt in fünf Minuten.",
    date: "2026-12-11",
    product: "freetools-chatgpt-visibility-checker",
    related: ["sitemap-schema-agenten", "ki-agent-aufgabe-testen"],
    guide: true,
    pair: "can-chatgpt-read-your-website",
  },
  {
    slug: "sitemap-schema-agenten",
    lang: "de",
    topic: "sitemaps",
    title: "Warum Sitemap und Schema für Agenten wertlos sind, wenn drei Dinge fehlen",
    description:
      "Ein Agent braucht eine auffindbare Sitemap, eine benannte Entität im JSON-LD und Markup, das zur Seite passt. Drei Fehler, ihre Prüfung und die Grenzen.",
    date: "2026-12-11",
    product: "freetools-sitemap-schema-checker",
    related: ["kann-chatgpt-website-lesen", "ki-agent-aufgabe-testen"],
    guide: true,
    pair: "sitemap-schema-ai-agents",
  },
  {
    slug: "ki-agent-aufgabe-testen",
    lang: "de",
    topic: "agent-readiness",
    title: "Kann ein KI-Agent eine Aufgabe auf Ihrer Website abschließen?",
    description:
      "Formular, Label, echter Endpunkt, lesbare Antwort: So testen Sie in fünf Minuten, ob ein Agent eine Aufgabe abschließen kann, und wo die Grenzen liegen.",
    date: "2026-12-11",
    product: "freetools-agent-task-checker",
    related: ["kann-chatgpt-website-lesen", "sitemap-schema-agenten"],
    guide: true,
    pair: "can-an-agent-complete-a-task",
  },
  {
    slug: "why-cant-chatgpt-read-my-website",
    lang: "en",
    topic: "agent-readiness",
    title: "Why can't ChatGPT read my website?",
    description:
      "Most of the time the fetch never reaches your text: a robots.txt rule, a firewall or a page built by JavaScript. The four parts that decide it, a five-minute check and what our December measurement found.",
    date: "2026-12-11",
    product: "freetools-ai-readability-checker",
    related: ["chatgpt-not-see-site", "can-chatgpt-read-your-website"],
    indexNote: true,
    pair: "warum-kann-chatgpt-meine-website-nicht-lesen",
  },
  {
    slug: "warum-kann-chatgpt-meine-website-nicht-lesen",
    lang: "de",
    topic: "agent-readiness",
    title: "Warum kann ChatGPT meine Website nicht lesen?",
    description:
      "Meist scheitert der Abruf, bevor der Text ankommt: robots.txt, Firewall oder JavaScript. Die vier Teile, die zählen, eine Prüfung in fünf Minuten und was unsere Messung vom Dezember ergab.",
    date: "2026-12-11",
    product: "freetools-ai-readability-checker",
    related: ["chatgpt-sieht-website-nicht", "kann-chatgpt-website-lesen"],
    indexNote: true,
    pair: "why-cant-chatgpt-read-my-website",
  },
  {
    slug: "why-ai-agent-sees-different-page",
    lang: "en",
    topic: "agent-readiness",
    title: "Why an AI agent sees a different page than your browser",
    description:
      "A bot challenge, an A/B test, a consent wall, a geo rule, a cache variant or a client-side render can answer a crawler with different bytes. How to find which one, with two requests and one hash.",
    date: "2026-12-13",
    product: "freetools-ai-readability-checker",
    related: ["spa-readable-by-ai-crawlers", "write-a-page-ai-can-quote"],
  },
  {
    slug: "write-a-page-ai-can-quote",
    lang: "en",
    topic: "structured-data",
    title: "How to write a page that an AI assistant can quote correctly",
    description:
      "Six habits that keep a sentence whole when a reader lifts it: a named subject, one claim, a number with its unit and date, and a visible scope. With before-and-after examples.",
    date: "2026-12-13",
    product: "freetools-json-ld-checker",
    related: ["why-ai-agent-sees-different-page", "semantic-html-for-ai-agents"],
  },
  {
    slug: "llms-txt-checker",
    lang: "en",
    topic: "llms-txt",
    title: "llms.txt checker: what it tests, and what it cannot tell you",
    description:
      "A checker proves the file is reachable, correctly shaped and free of dead links. Three questions it cannot answer, and the three requests that test the file by hand.",
    date: "2026-12-14",
    product: "freetools-llms-txt-checker",
    related: ["llms-txt-guide", "llms-txt-not-working"],
  },
  {
    slug: "aeo-audit",
    lang: "en",
    topic: "agent-readiness",
    title: "AEO audit: what it checks, what it costs, and what it cannot promise",
    description:
      "The four questions under the label, the six layers an audit tests with one request each, the four things a one-time report cannot prove, and a self-check you can run in an hour.",
    date: "2026-12-14",
    product: "freetools-score",
    related: ["how-to-check-ai-readability", "llms-txt-guide"],
  },
  {
    slug: "do-ai-crawlers-visit-your-site",
    lang: "en",
    topic: "agent-readiness",
    title: "How to see whether AI crawlers actually visit your site",
    description:
      "A user agent in a log is a claim. Count the requests, check the source address against the list the vendor publishes, and know what a hit does not prove.",
    date: "2026-12-13",
    product: "freetools-chatgpt-visibility-checker",
    related: ["how-to-check-ai-crawler-access", "why-ai-agent-sees-different-page"],
  },
];

export function articlesByTopic(topic) {
  return ARTICLES.filter((a) => a.topic === topic);
}

export function articlesByLang(lang) {
  return ARTICLES.filter((a) => a.lang === lang);
}

export function articlePath(article) {
  return article.lang === "de" ? `/de/${article.slug}/` : `/${article.slug}/`;
}

export function articleUrl(article) {
  return `${SITE.origin}${articlePath(article)}`;
}

export function topicPath(topicSlug, lang = "en") {
  return lang === "de" ? `/de/topic/${topicSlug}/` : `/topic/${topicSlug}/`;
}
