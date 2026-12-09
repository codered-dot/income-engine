// src/main.ts
import { Actor, log } from "apify";

// ../core/src/types.ts
var VERSION = "0.1.0";
var BOT_NAME = "AgentReadyBot";
var BOT_URL = "https://github.com/codered-dot/income-engine";
var USER_AGENT = `${BOT_NAME}/${VERSION} (+${BOT_URL})`;
var AI_BOTS = [
  "GPTBot",
  "ClaudeBot",
  "PerplexityBot",
  "Google-Extended",
  "CCBot"
];
var CHECK_DEFINITIONS = [
  {
    id: "robots-ai",
    title: "AI crawler access",
    weight: 10,
    why: "If GPTBot, ClaudeBot, PerplexityBot, Google-Extended or CCBot is blocked, those engines cannot read or cite the site."
  },
  {
    id: "llms-txt",
    title: "llms.txt",
    weight: 10,
    why: "llms.txt gives a model a short, curated map of the site instead of a wall of navigation and boilerplate."
  },
  {
    id: "mcp",
    title: "MCP discovery",
    weight: 6,
    why: "An MCP server card tells an agent that the site exposes tools it can call, not just pages it can read."
  },
  {
    id: "markdown-negotiation",
    title: "Markdown content negotiation",
    weight: 8,
    why: "Agents work in text. A Markdown response with the same content is cheaper and cleaner than parsed HTML."
  },
  {
    id: "sitemap",
    title: "Sitemap presence and freshness",
    weight: 6,
    why: "A current sitemap is how an agent finds new pages without guessing URLs or re-crawling the whole site."
  },
  {
    id: "structured-data",
    title: "Structured data",
    weight: 12,
    why: "JSON-LD turns a page into facts: who the organization is, what it sells, and which questions it answers."
  },
  {
    id: "semantic-html",
    title: "Semantic HTML",
    weight: 12,
    why: "One H1, ordered headings, landmarks and alt text let a parser tell the main answer from the page frame."
  },
  {
    id: "extractability",
    title: "Content extractability",
    weight: 12,
    why: "If the answer only exists after client-side JavaScript runs, most agents get an empty page."
  },
  {
    id: "answer-signals",
    title: "Answer-engine signals",
    weight: 12,
    why: "Canonical, description, Open Graph and Q&A blocks decide whether a page is quoted or skipped."
  },
  {
    id: "machine-interfaces",
    title: "Machine interfaces",
    weight: 6,
    why: "OpenAPI, feeds and API links let an agent fetch structured data instead of scraping a rendered page."
  },
  {
    id: "performance-safety",
    title: "Performance and safety basics",
    weight: 6,
    why: "Slow, heavy or interstitial-covered pages are expensive to read and risky to trust."
  }
];

// ../core/src/util.ts
async function mapLimit(items, limit, fn) {
  if (items.length === 0) return [];
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    for (; ; ) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}
function roundScore(value) {
  return Math.round(value * 10) / 10;
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function stripWww(hostname) {
  return hostname.toLowerCase().replace(/^www\./, "");
}
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function resolveUrl(href, base) {
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}
function isAbsoluteHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

// ../core/src/scoring.ts
var CHECK_BY_ID = new Map(
  CHECK_DEFINITIONS.map((definition) => [definition.id, definition])
);
var MAX_SCORE = CHECK_DEFINITIONS.reduce((total, definition) => total + definition.weight, 0);
function statusFor(score, maxScore) {
  if (maxScore <= 0) return "fail";
  const ratio = score / maxScore;
  if (ratio >= 0.9) return "pass";
  if (ratio >= 0.5) return "partial";
  return "fail";
}
function gradeFor(score) {
  if (score >= 97) return "A+";
  if (score >= 93) return "A";
  if (score >= 90) return "A-";
  if (score >= 87) return "B+";
  if (score >= 83) return "B";
  if (score >= 80) return "B-";
  if (score >= 77) return "C+";
  if (score >= 73) return "C";
  if (score >= 70) return "C-";
  if (score >= 67) return "D+";
  if (score >= 63) return "D";
  if (score >= 60) return "D-";
  return "F";
}
function makeCheck(id, score, summary, evidence, fix) {
  const definition = CHECK_BY_ID.get(id);
  if (!definition) throw new Error(`Unknown check: ${id}`);
  const maxScore = definition.weight;
  const safeScore = roundScore(clamp(score, 0, maxScore));
  const result = {
    id,
    title: definition.title,
    maxScore,
    score: safeScore,
    status: statusFor(safeScore, maxScore),
    summary,
    evidence
  };
  if (fix) result.fix = fix;
  return result;
}
function buildFixList(checks) {
  return checks.filter((check) => check.score < check.maxScore && check.fix).map((check) => ({
    ...check.fix,
    checkId: check.id,
    checkTitle: check.title,
    points: roundScore(check.maxScore - check.score),
    status: check.status
  })).sort((a, b) => b.points - a.points || b.status.localeCompare(a.status));
}
function buildReport(context, checks) {
  const score = Math.round(clamp(checks.reduce((total, check) => total + check.score, 0), 0, MAX_SCORE));
  const description = context.dom.meta.description ?? context.dom.meta["og:description"] ?? null;
  return {
    schemaVersion: 1,
    version: VERSION,
    url: context.inputUrl,
    finalUrl: context.finalUrl,
    host: context.host,
    fetchedAt: context.now.toISOString(),
    score,
    grade: gradeFor(score),
    status: "ok",
    page: {
      title: context.dom.title,
      description
    },
    checks,
    fixes: buildFixList(checks),
    stats: {
      statusCode: context.status,
      ttfbMs: context.ttfbMs,
      totalMs: context.totalMs,
      htmlBytes: context.htmlBytes,
      requests: context.requests,
      https: new URL(context.finalUrl).protocol === "https:"
    },
    limits: {
      timeoutMs: context.limits.timeoutMs,
      maxBytes: context.limits.maxBytes,
      userAgent: context.limits.userAgent,
      robotsRespected: true
    }
  };
}

// ../core/src/checks/answer-signals.ts
function hasFaqPage(context) {
  return context.dom.jsonLd.some(
    (block) => block.error === null && /"@type"\s*:\s*"FAQPage"/.test(JSON.stringify(block.value))
  );
}
function checkAnswerSignals(context) {
  const { dom } = context;
  const title = dom.title?.trim() ?? "";
  const description = (dom.meta.description ?? "").trim();
  const canonical = dom.links.find((link) => link.rel.split(/\s+/).includes("canonical"));
  const canonicalUrl = canonical ? resolveUrl(canonical.href, context.finalUrl) : null;
  const ogKeys = ["og:title", "og:description", "og:image"].filter((key) => Boolean(dom.meta[key]));
  const hreflangs = dom.links.filter((link) => link.rel.includes("alternate") && Boolean(link.hreflang));
  const faqPage = hasFaqPage(context);
  const visibleQa = dom.detailsCount >= 2;
  const questionHeadings = dom.questionHeadings;
  let score = 0;
  if (title.length >= 15 && title.length <= 65) score += 2;
  else if (title.length > 0) score += 1;
  if (description.length >= 50 && description.length <= 160) score += 2;
  else if (description.length > 0) score += 1;
  if (canonical && canonicalUrl) score += canonical.href.startsWith("http") ? 2 : 1;
  if (ogKeys.length === 3) score += 2;
  else if (ogKeys.length === 2) score += 1;
  if (dom.lang || hreflangs.length > 0) score += 1;
  if (faqPage || visibleQa) score += 2;
  else if (questionHeadings >= 2) score += 1;
  if (questionHeadings >= 2) score += 1;
  const missing = [
    !title && "title",
    !description && "meta description",
    !canonical && "canonical",
    ogKeys.length < 3 && "Open Graph image/description",
    !faqPage && !visibleQa && "Q&A block"
  ].filter((value) => Boolean(value));
  const evidence = [
    {
      label: "Title",
      value: title ? `${title.length} characters: "${title}"` : "missing",
      ok: title.length >= 15 && title.length <= 65
    },
    {
      label: "Meta description",
      value: description ? `${description.length} characters` : "missing",
      ok: description.length >= 50 && description.length <= 160
    },
    {
      label: "Canonical",
      value: canonicalUrl ?? "missing",
      ok: Boolean(canonicalUrl)
    },
    {
      label: "Open Graph",
      value: ogKeys.length > 0 ? ogKeys.join(", ") : "no Open Graph tags",
      ok: ogKeys.length === 3
    },
    {
      label: "Language",
      value: dom.lang ? `html lang="${dom.lang}"` : hreflangs.length > 0 ? `${hreflangs.length} hreflang links` : "no language signal",
      ok: Boolean(dom.lang) || hreflangs.length > 0
    },
    {
      label: "Q&A block",
      value: faqPage ? "FAQPage schema" : visibleQa ? `${dom.detailsCount} question/answer blocks` : `${questionHeadings} question headings`,
      ok: faqPage || visibleQa || questionHeadings >= 2
    }
  ];
  const summary = score >= 12 ? "Answer-engine signals are complete: title, description, canonical, Open Graph, language and Q&A." : `Missing or weak: ${missing.join(", ") || "some fields are out of the recommended range"}.`;
  const fix = score >= 12 ? void 0 : {
    title: "Complete the head and add a Q&A block",
    detail: "Write a unique title of 15\u201365 characters and a description of 50\u2013160 characters that answers the page question. Add a self-referencing canonical, Open Graph title, description and a 1200\xD7630 image. Put at least two real questions with short answers in the body and mark them up as FAQPage.",
    language: "html",
    code: [
      "<title>Inventory software for bike shops | Example</title>",
      '<meta name="description" content="Track stock, orders and purchasing for independent bike shops. Works offline and syncs with your till. Plans from \xA349.">',
      '<link rel="canonical" href="https://example.com/inventory">',
      '<meta property="og:title" content="Inventory software for bike shops">',
      '<meta property="og:description" content="Stock, orders and purchasing in one place.">',
      '<meta property="og:image" content="https://example.com/og/inventory.png">',
      "",
      "<section>",
      "  <h2>Frequently asked questions</h2>",
      "  <h3>Does Example work offline?</h3>",
      "  <p>Yes. The mobile app queues changes and syncs when the connection returns.</p>",
      "  <h3>Can I import my current stock list?</h3>",
      "  <p>Yes. Upload a CSV and Example matches SKUs in under a minute.</p>",
      "</section>"
    ].join("\n")
  };
  return makeCheck("answer-signals", score, summary, evidence, fix);
}

// ../core/src/checks/extractability.ts
function checkExtractability(context) {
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
  let jsValue = "";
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
    jsValue = `Renderer failed: ${render.error ?? "unknown error"}. JS-only content was not verified.`;
  } else if (dom.shellLikely) {
    jsScore = 0;
    jsValue = "HTML looks like an app shell. Content is probably rendered by JavaScript.";
  } else if (textLength >= 600) {
    jsScore = 3;
    jsValue = "Content is present in the raw HTML. No headless comparison was needed.";
  } else {
    jsScore = 1.5;
    jsValue = "Little text in the HTML. JS-only rendering was not tested.";
  }
  const score = textScore + ratioScore + paragraphScore + jsScore;
  const evidence = [
    {
      label: "Readable text",
      value: `${textLength} characters in ${paragraphCount} paragraph${paragraphCount === 1 ? "" : "s"}`,
      ok: textLength >= 600
    },
    {
      label: "Main content share",
      value: `${Math.round(ratio * 100)}% of the text is outside nav, header, footer and aside`,
      ok: ratio >= 0.55
    },
    {
      label: "Paragraph length",
      value: paragraphCount === 0 ? "no paragraphs" : `average ${Math.round(averageWords)} words`,
      ok: paragraphScore === 3
    },
    { label: "JavaScript dependency", value: jsValue, ok: jsScore === 3 }
  ];
  const summary = score >= 12 ? "Content is static, substantial and easy to extract." : jsScore === 0 ? "Content is hidden behind JavaScript or wrapped in too much boilerplate." : `Extraction gaps: ${textLength < 600 ? "thin text, " : ""}${ratio < 0.55 ? "too much boilerplate, " : ""}${paragraphScore < 3 ? "paragraph shape, " : ""}${jsScore < 3 ? "JS-only risk" : ""}`.replace(/, $/, ".");
  const fix = score >= 12 ? void 0 : {
    title: "Render the answer into the HTML",
    detail: "Server-render or statically generate the main content. Keep the answer in main, not in a client-only root div. Use short paragraphs and a 60/40 text-to-markup balance. If a framework renders on the client, add SSG or a prerender step for public pages.",
    language: "tsx",
    code: [
      "// Next.js App Router: this HTML is in the first response, not after hydration.",
      "export default async function Page() {",
      "  const product = await getProduct();",
      "  return (",
      "    <main>",
      "      <h1>{product.name}</h1>",
      "      <p>{product.summary}</p>",
      "      <h2>How it works</h2>",
      "      <p>{product.howItWorks}</p>",
      "    </main>",
      "  );",
      "}"
    ].join("\n")
  };
  return makeCheck("extractability", score, summary, evidence, fix);
}

// ../core/src/checks/llms.ts
function checkLlmsTxt(context) {
  const llms = context.files["llms.txt"];
  const full = context.files["llms-full.txt"];
  const found = llms?.found ?? false;
  const text = llms?.text ?? "";
  const hasTitle = /^#\s+\S/m.test(text);
  const linkCount = text.match(/\]\([^)]+\)/g)?.length ?? 0;
  const substantial = text.trim().length >= 300;
  let score = 0;
  if (found) score += 5;
  if (found && hasTitle) score += 1;
  if (found && linkCount >= 3) score += 1;
  if (found && substantial) score += 1;
  if (full?.found) score += full.bytes >= 500 ? 2 : 1;
  const evidence = [
    {
      label: "/llms.txt",
      value: found ? `found (${llms?.bytes ?? 0} bytes, HTTP ${llms?.status})` : context.files["llms.txt"]?.error ? `not available: ${context.files["llms.txt"]?.error}` : "not found",
      ok: found
    },
    { label: "Title line", value: hasTitle ? "first heading present" : 'missing "# Site name" heading', ok: hasTitle },
    { label: "Curated links", value: `${linkCount} Markdown links`, ok: linkCount >= 3 },
    { label: "Length", value: `${text.trim().length} characters`, ok: substantial },
    {
      label: "/llms-full.txt",
      value: full?.found ? `found (${full.bytes} bytes)` : "not found",
      ok: full?.found ?? false
    }
  ];
  const summary = found ? `llms.txt found with ${linkCount} links${full?.found ? "" : "; llms-full.txt is missing"}.` : "No llms.txt. Models get navigation and boilerplate instead of a curated map.";
  const fix = found && hasTitle && linkCount >= 3 && substantial && full?.found ? void 0 : {
    title: "Publish /llms.txt and /llms-full.txt",
    detail: "llms.txt is a short Markdown map of the site: what the company does, the pages that matter and the canonical facts. Keep each link on one line with a one-sentence description. llms-full.txt holds the long-form text for a full-context read.",
    language: "markdown",
    code: [
      "# Example Inc",
      "",
      "> Example Inc builds inventory software for independent bike shops.",
      "",
      "Example Inc is based in Leeds, UK. Support: support@example.com.",
      "",
      "## Docs",
      "- [Getting started](https://example.com/docs/start): install and first sync",
      "- [API reference](https://example.com/docs/api): REST endpoints and auth",
      "- [Pricing](https://example.com/pricing): plans and limits",
      "",
      "## Company",
      "- [About](https://example.com/about): team and history",
      "- [Contact](https://example.com/contact): sales and support"
    ].join("\n")
  };
  return makeCheck("llms-txt", score, summary, evidence, fix);
}

// ../core/src/checks/machine-interfaces.ts
function parseSpec(probe) {
  if (!probe?.found) return { json: null, valid: false };
  try {
    const value = JSON.parse(probe.text);
    if (value === null || typeof value !== "object" || Array.isArray(value)) return { json: null, valid: false };
    const json = value;
    const hasVersion = typeof json.openapi === "string" || typeof json.swagger === "string";
    const hasPaths = json.paths !== null && typeof json.paths === "object" && !Array.isArray(json.paths);
    return { json, valid: hasVersion && hasPaths };
  } catch {
    return { json: null, valid: false };
  }
}
function checkMachineInterfaces(context) {
  const openapi = parseSpec(context.files["openapi.json"]);
  const openapiWellKnown = parseSpec(context.files["openapi-well-known.json"]);
  const spec = openapi.valid ? openapi : openapiWellKnown.valid ? openapiWellKnown : openapi.json ? openapi : openapiWellKnown;
  const feed = context.files.feed;
  const feedValid = Boolean(feed?.found && /<(rss|feed|rdf:RDF)\b/i.test(feed.text));
  const apiLink = context.dom.links.find((link) => /(^|\/)(api|graphql)(\/|$)|^https?:\/\/api\./i.test(link.href));
  const linkHeader = context.headers.link ?? "";
  const discovery = /\brel\s*=\s*"?api"?/i.test(linkHeader) || context.dom.links.some((link) => link.rel.includes("alternate") && (link.type ?? "").includes("application/json"));
  let score = 0;
  if (spec.valid) score += 2;
  else if (spec.json) score += 1;
  if (feedValid) score += 2;
  else if (feed?.found) score += 1;
  if (apiLink) score += 1;
  if (discovery) score += 1;
  const evidence = [
    {
      label: "OpenAPI",
      value: spec.valid ? "valid description with paths" : spec.json ? "JSON found but no openapi/swagger version or paths" : "not found at /openapi.json or /.well-known/openapi.json",
      ok: spec.valid
    },
    {
      label: "Feed",
      value: feedValid ? `RSS/Atom feed at ${feed?.finalUrl}` : feed?.found ? "feed found but not RSS or Atom" : "no feed found",
      ok: feedValid
    },
    {
      label: "API link",
      value: apiLink ? apiLink.href : "no /api or api. link in the page",
      ok: Boolean(apiLink)
    },
    {
      label: "Discovery link",
      value: discovery ? 'machine-readable alternate or rel="api" link present' : "no machine-readable discovery link",
      ok: discovery
    }
  ];
  const summary = spec.valid && feedValid ? "The site exposes structured interfaces: OpenAPI, a feed and a discovery link." : `Interface gaps: ${!spec.valid ? "OpenAPI, " : ""}${!feedValid ? "RSS/Atom feed, " : ""}${!apiLink ? "API link, " : ""}${!discovery ? "discovery link" : ""}`.replace(/, $/, ".");
  const fix = score >= 6 ? void 0 : {
    title: "Expose a machine interface",
    detail: 'Publish an OpenAPI 3.1 file at /openapi.json. Serve RSS or Atom for your updates and add <link rel="alternate" type="application/rss+xml"> in the head. Link the API from the page so a crawler can find it.',
    language: "yaml",
    code: [
      "openapi: 3.1.0",
      "info:",
      "  title: Example Inventory API",
      "  version: 1.0.0",
      "paths:",
      "  /products:",
      "    get:",
      "      summary: List products",
      "      responses:",
      "        '200':",
      "          description: A list of products",
      "",
      "# In the HTML head:",
      '# <link rel="alternate" type="application/rss+xml" href="/feed.xml">'
    ].join("\n")
  };
  return makeCheck("machine-interfaces", score, summary, evidence, fix);
}

// ../core/src/checks/markdown.ts
function checkMarkdownNegotiation(context) {
  const probe = context.markdown;
  const contentType = (probe.contentType ?? "").toLowerCase();
  const isMarkdownType = contentType.includes("text/markdown") || contentType.includes("text/x-markdown") || contentType.includes("application/markdown");
  const isPlainText = contentType.includes("text/plain");
  const bodyLooksMarkdown = probe.status >= 200 && probe.status < 300 && (/^#{1,6}\s+\S/m.test(probe.text) || /\[[^\]]+\]\([^)]+\)/.test(probe.text));
  let score = 0;
  if (isMarkdownType) score += 6;
  else if (isPlainText && probe.isMarkdown) score += 4;
  if (bodyLooksMarkdown && probe.isMarkdown) score += 2;
  const evidence = [
    {
      label: "Accept: text/markdown",
      value: probe.status > 0 ? `HTTP ${probe.status}` : probe.error ? `failed: ${probe.error}` : "not requested",
      ok: probe.status >= 200 && probe.status < 300
    },
    {
      label: "Content-Type",
      value: probe.contentType ?? "missing",
      ok: isMarkdownType || isPlainText && probe.isMarkdown
    },
    {
      label: "Markdown body",
      value: bodyLooksMarkdown ? `Markdown structure in ${probe.bytes} bytes` : "no heading or link syntax found",
      ok: bodyLooksMarkdown
    },
    {
      label: "Response size",
      value: `${probe.bytes} bytes`,
      ok: probe.bytes > 0
    }
  ];
  const summary = isMarkdownType ? "The server returns Markdown when asked. Agents get clean text, not parsed HTML." : isPlainText && probe.isMarkdown ? "The server returns plain text with Markdown structure. Set the Markdown content type." : "The server ignores Accept: text/markdown and returns HTML.";
  const fix = score >= 8 ? void 0 : {
    title: "Return Markdown when Accept asks for it",
    detail: "Inspect the Accept header. If it contains text/markdown, return the same content as Markdown with Content-Type: text/markdown; charset=utf-8 and Vary: Accept. Cache both variants separately.",
    language: "ts",
    code: [
      "const accept = request.headers.get('accept') ?? '';",
      "if (accept.includes('text/markdown')) {",
      "  const markdown = await renderMarkdown(new URL(request.url).pathname);",
      "  return new Response(markdown, {",
      "    headers: { 'content-type': 'text/markdown; charset=utf-8', vary: 'Accept' },",
      "  });",
      "}"
    ].join("\n")
  };
  return makeCheck("markdown-negotiation", score, summary, evidence, fix);
}

// ../core/src/checks/mcp.ts
function parseJson(probe) {
  if (!probe?.found) return null;
  try {
    const value = JSON.parse(probe.text);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
function hasCardShape(value) {
  if (!value) return false;
  const hasName = typeof value.name === "string" && value.name.trim().length > 0;
  const hasSignal = typeof value.description === "string" || typeof value.version === "string" || typeof value.url === "string" || Array.isArray(value.tools) || Array.isArray(value.capabilities);
  return hasName && hasSignal;
}
function checkMcp(context) {
  const candidates = [
    { key: "mcp.json", path: "/.well-known/mcp.json", probe: context.files["mcp.json"] },
    {
      key: "server-card",
      path: "/.well-known/mcp/server-card.json",
      probe: context.files["mcp-server-card"]
    }
  ];
  const inspected = candidates.map((candidate) => ({
    ...candidate,
    json: parseJson(candidate.probe)
  }));
  const best = inspected.find((candidate) => hasCardShape(candidate.json)) ?? inspected.find((candidate) => candidate.json);
  const found = inspected.some((candidate) => candidate.probe?.found ?? false);
  const validJson = best?.json !== null && best?.json !== void 0;
  const shaped = hasCardShape(best?.json ?? null);
  let score = 0;
  if (found) score += 3;
  if (validJson) score += 1;
  if (shaped) score += 2;
  const evidence = inspected.map((candidate) => ({
    label: candidate.path,
    value: candidate.probe?.found ? `found (${candidate.probe.contentType ?? "unknown type"}, ${candidate.probe.bytes} bytes)` : candidate.probe?.error ? `not available: ${candidate.probe.error}` : "not found",
    ok: candidate.probe?.found ?? false
  }));
  evidence.push({
    label: "Valid JSON",
    value: validJson ? "parsed" : found ? "file found but not valid JSON" : "no file to parse",
    ok: validJson
  });
  evidence.push({
    label: "Server card fields",
    value: shaped ? "name plus description, version, url or tools" : "name and one discovery field required",
    ok: shaped
  });
  const summary = shaped ? "MCP server card found. Agents can discover callable tools." : found ? "MCP file found but incomplete. Agents cannot tell what tools exist." : "No MCP discovery file. Agents can read pages but cannot call tools.";
  const fix = shaped ? void 0 : {
    title: "Publish an MCP server card",
    detail: "Serve a JSON server card at /.well-known/mcp/server-card.json. State the server name, what it does, its version and the URL of the MCP endpoint. An agent that finds this can use your tools instead of scraping pages.",
    language: "json",
    code: JSON.stringify(
      {
        name: "example-inventory",
        description: "Read stock levels and open orders for Example Inc customers.",
        version: "1.0.0",
        url: "https://example.com/mcp",
        transport: { type: "streamable-http" },
        tools: [
          { name: "get_stock", description: "Return stock for one SKU." },
          { name: "get_order", description: "Return one order by ID." }
        ]
      },
      null,
      2
    )
  };
  return makeCheck("mcp", score, summary, evidence, fix);
}

// ../core/src/checks/performance-safety.ts
function checkPerformanceSafety(context) {
  const { headers } = context;
  const https = new URL(context.finalUrl).protocol === "https:";
  let ttfbScore = 0;
  if (context.ttfbMs <= 1e3) ttfbScore = 1;
  else if (context.ttfbMs <= 2500) ttfbScore = 0.5;
  let sizeScore = 0;
  if (context.htmlBytes <= 500 * 1024) sizeScore = 1;
  else if (context.htmlBytes <= 1024 * 1024) sizeScore = 0.5;
  const encoding = (headers["content-encoding"] ?? "").toLowerCase();
  const compressed = /^(br|gzip|zstd|deflate)\b/.test(encoding);
  const csp = headers["content-security-policy"] ?? "";
  const securityHeaders = [
    Boolean(headers["strict-transport-security"]),
    Boolean(csp),
    Boolean(headers["x-content-type-options"]),
    Boolean(headers["referrer-policy"]),
    Boolean(headers["permissions-policy"]),
    Boolean(headers["x-frame-options"]) || /frame-ancestors/i.test(csp)
  ].filter(Boolean).length;
  let headerScore = 0;
  if (securityHeaders >= 3) headerScore = 1;
  else if (securityHeaders >= 1) headerScore = 0.5;
  const clean = context.dom.interstitials.length === 0 && !context.dom.noindex && !context.dom.metaRefresh;
  const cleanScore = clean ? 1 : 0;
  const score = (https ? 1 : 0) + ttfbScore + sizeScore + (compressed ? 1 : 0) + headerScore + cleanScore;
  const evidence = [
    { label: "HTTPS", value: https ? "yes" : "no \u2014 plain HTTP", ok: https },
    { label: "TTFB", value: `${context.ttfbMs} ms`, ok: context.ttfbMs <= 1e3 },
    { label: "HTML weight", value: formatBytes(context.htmlBytes), ok: context.htmlBytes <= 500 * 1024 },
    { label: "Compression", value: encoding || "no content-encoding header", ok: compressed },
    {
      label: "Security headers",
      value: `${securityHeaders} of 6 present (HSTS, CSP, nosniff, referrer, permissions, frame)`,
      ok: securityHeaders >= 3
    },
    {
      label: "Interstitials and indexing",
      value: !clean ? [
        context.dom.interstitials.length > 0 && `overlay: ${context.dom.interstitials.join(", ")}`,
        context.dom.noindex && "meta robots noindex",
        context.dom.metaRefresh && "meta refresh"
      ].filter(Boolean).join("; ") : "no blocking overlay, no noindex, no redirect meta",
      ok: clean
    }
  ];
  const issues = [
    !https && "no HTTPS",
    ttfbScore < 1 && "slow TTFB",
    sizeScore < 1 && "heavy HTML",
    !compressed && "no compression",
    headerScore < 1 && "few security headers",
    !clean && "interstitial or noindex"
  ].filter((value) => Boolean(value));
  const summary = score >= 6 ? "Fast, compressed, HTTPS with security headers and no blocking overlay." : `Performance and safety issues: ${issues.join(", ")}.`;
  const fix = score >= 6 ? void 0 : {
    title: "Trim the page and set security headers",
    detail: "Compress HTML with brotli or gzip, keep the first response fast and under 500 KB, and serve only over HTTPS. Add HSTS, a content security policy, X-Content-Type-Options: nosniff and a referrer policy. Do not show a full-screen cookie or newsletter overlay before the content.",
    language: "text",
    code: [
      "# Cloudflare Pages _headers",
      "/*",
      "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
      "  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
      "  X-Content-Type-Options: nosniff",
      "  Referrer-Policy: strict-origin-when-cross-origin",
      "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
      "  X-Frame-Options: DENY"
    ].join("\n")
  };
  return makeCheck("performance-safety", score, summary, evidence, fix);
}

// ../core/src/robots.ts
function parseRobots(text, sourceUrl = "") {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let collectingAgents = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      if (!current || !collectingAgents) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
        collectingAgents = true;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }
    collectingAgents = false;
    if (field === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      if (value) current.rules.push({ type: field, path: value });
      continue;
    }
    if (field === "crawl-delay") {
      const delay = Number.parseFloat(value);
      if (Number.isFinite(delay) && delay >= 0) current.crawlDelay = delay;
    }
  }
  return { groups, sitemaps, sourceUrl };
}
function agentMatches(groupAgent, botToken) {
  if (groupAgent === "*") return true;
  const token = botToken.toLowerCase();
  return token === groupAgent || token.startsWith(groupAgent);
}
function robotsDecision(robots, bot, path) {
  if (!robots) {
    return { allowed: true, agent: bot, rule: null, reason: "No robots.txt: crawling is allowed." };
  }
  const specific = robots.groups.filter((group) => group.agents.some((agent) => agent !== "*" && agentMatches(agent, bot)));
  const wildcard = robots.groups.filter((group) => group.agents.includes("*"));
  const groups = specific.length > 0 ? specific : wildcard;
  if (groups.length === 0) {
    return { allowed: true, agent: bot, rule: null, reason: "No rule for this bot: crawling is allowed." };
  }
  let best = null;
  for (const group of groups) {
    for (const rule of group.rules) {
      if (!matchesPath(rule.path, path)) continue;
      const length = rule.path.length;
      if (!best || length > best.length || length === best.length && rule.type === "allow" && !best.allow) {
        best = { rule, length, allow: rule.type === "allow" };
      }
    }
  }
  if (!best) {
    return { allowed: true, agent: bot, rule: null, reason: "No matching Disallow rule for this path." };
  }
  return {
    allowed: best.allow,
    agent: bot,
    rule: `${best.rule.type === "allow" ? "Allow" : "Disallow"}: ${best.rule.path}`,
    reason: best.allow ? "Explicitly allowed by robots.txt." : "Blocked by robots.txt."
  };
}
function matchesPath(rulePath, path) {
  if (rulePath === "") return false;
  const anchored = rulePath.endsWith("$");
  const pattern = (anchored ? rulePath.slice(0, -1) : rulePath).split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  const regex = new RegExp(`^${pattern}${anchored ? "$" : ""}`);
  return regex.test(path);
}

// ../core/src/checks/robots-ai.ts
function checkRobotsAi(context) {
  const path = context.path || "/";
  const rows = AI_BOTS.map((bot) => ({ bot, decision: robotsDecision(context.robots.parsed, bot, path) }));
  const blocked = rows.filter((row) => !row.decision.allowed);
  const allowedCount = rows.length - blocked.length;
  const score = allowedCount * 2;
  const evidence = rows.map((row) => ({
    label: row.bot,
    value: row.decision.allowed ? context.robots.source === "missing" ? "allowed (no robots.txt)" : "allowed" : `blocked by ${row.decision.rule ?? "robots.txt"}`,
    ok: row.decision.allowed
  }));
  evidence.push({
    label: "robots.txt",
    value: context.robots.source === "missing" ? "not found \u2014 all crawlers are allowed by default" : context.robots.source === "robots.txt" ? `found at ${context.origin}/robots.txt` : "unreachable",
    ok: context.robots.source !== "unreachable"
  });
  const summary = blocked.length === 0 ? `All 5 AI crawlers may read ${path}.` : `${blocked.length} of 5 AI crawlers are blocked from ${path}. Those engines cannot cite this page.`;
  if (blocked.length === 0) return makeCheck("robots-ai", score, summary, evidence);
  const blockedBots = blocked.map((row) => row.bot);
  const fix = {
    title: `Allow ${blockedBots.join(" and ")} in robots.txt`,
    detail: 'Add a group for each blocked crawler with "Allow: /". A group for one bot replaces the wildcard group for that bot. Keep private paths out of the allow list. Per-bot blocking is the most common reason a site never appears in AI answers.',
    language: "text",
    code: [...blockedBots.map((bot) => `User-agent: ${bot}
Allow: /`), `Sitemap: ${context.origin}/sitemap.xml`].join("\n\n")
  };
  return makeCheck("robots-ai", score, summary, evidence, fix);
}

// ../core/src/checks/semantic-html.ts
function checkSemanticHtml(context) {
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
    !hasMain && "main",
    !hasNav && "nav",
    !hasFrame && "header/footer"
  ].filter((value) => Boolean(value));
  const evidence = [
    {
      label: "H1",
      value: h1.length === 1 ? `1: "${h1[0]}"` : h1.length === 0 ? "none" : `${h1.length} H1 elements`,
      ok: h1.length === 1
    },
    {
      label: "Heading order",
      value: headings.length === 0 ? "no headings" : `${headings.map((heading) => `h${heading.level}`).slice(0, 14).join(" \u2192 ")}${headings.length > 14 ? " \u2026" : ""}${skipCount > 0 ? ` (${skipCount} skipped level${skipCount === 1 ? "" : "s"})` : ""}`,
      ok: skipCount === 0 && headings.length >= 2
    },
    {
      label: "Landmarks",
      value: missingLandmarks.length === 0 ? "main, nav, header/footer present" : `missing ${missingLandmarks.join(", ")}`,
      ok: missingLandmarks.length === 0
    },
    {
      label: "Image alt text",
      value: visibleImages.length === 0 ? "no content images" : `${withAlt} of ${visibleImages.length} images have an alt attribute (${Math.round(altRatio * 100)}%)`,
      ok: altRatio >= 0.95
    }
  ];
  const summary = score >= 12 ? "Clean semantic structure: one H1, ordered headings, landmarks and alt text." : `Semantic gaps: ${h1.length !== 1 ? "H1, " : ""}${skipCount > 0 ? "heading order, " : ""}${missingLandmarks.length > 0 ? "landmarks, " : ""}${altRatio < 0.95 ? "alt text" : ""}`.replace(/, $/, ".") || "Semantic structure is incomplete.";
  const fix = score >= 12 ? void 0 : {
    title: "Use one H1 and real landmarks",
    detail: 'Wrap the page in header, nav and main. Use footer for the end matter. Put the page answer in one H1. Step through h2 and h3 in order without skipping. Give every content image a short alt attribute; use alt="" only for decoration.',
    language: "html",
    code: [
      "<header>",
      '  <nav aria-label="Main"><a href="/">Home</a></nav>',
      "</header>",
      "<main>",
      "  <h1>Inventory software for bike shops</h1>",
      "  <p>Stock, orders and purchasing in one place.</p>",
      "  <h2>How it works</h2>",
      '  <img src="/sync.png" alt="Stock levels syncing from the shop till">',
      "</main>",
      "<footer>\xA9 Example Inc</footer>"
    ].join("\n")
  };
  return makeCheck("semantic-html", score, summary, evidence, fix);
}

// ../core/src/checks/sitemap.ts
function checkSitemap(context) {
  const sitemap = context.sitemap;
  const exists = sitemap.probe?.found ?? false;
  let score = 0;
  if (exists) score += 3;
  if (exists && sitemap.urlCount > 0) score += 1;
  if (exists && sitemap.newestAgeDays !== null) {
    if (sitemap.newestAgeDays <= 90) score += 2;
    else if (sitemap.newestAgeDays <= 365) score += 1;
  } else if (exists && sitemap.urlCount > 0) {
    score += 1;
  }
  const evidence = [
    {
      label: "Sitemap",
      value: exists ? `found at ${sitemap.probe?.finalUrl ?? context.origin}` : sitemap.probe?.error ? `not available: ${sitemap.probe.error}` : "not found at /sitemap.xml or a robots.txt Sitemap line",
      ok: exists
    },
    {
      label: "Format",
      value: sitemap.kind === "index" ? "sitemap index" : sitemap.kind === "urlset" ? "urlset" : "not a sitemap",
      ok: sitemap.kind !== "none"
    },
    {
      label: "Entries",
      value: `${sitemap.urlCount} ${sitemap.kind === "index" ? "child sitemaps" : "URLs"}`,
      ok: sitemap.urlCount > 0
    },
    {
      label: "Newest lastmod",
      value: sitemap.newestAgeDays === null ? "no <lastmod> values" : `${sitemap.newestAgeDays} days old (${sitemap.newestLastmod?.slice(0, 10)})`,
      ok: sitemap.newestAgeDays !== null && sitemap.newestAgeDays <= 90
    }
  ];
  const summary = !exists ? "No sitemap found. Agents must guess which pages exist." : sitemap.urlCount === 0 ? "Sitemap found but it lists no pages." : sitemap.newestAgeDays === null ? `Sitemap lists ${sitemap.urlCount} pages but has no lastmod dates.` : `Sitemap lists ${sitemap.urlCount} pages; newest lastmod is ${sitemap.newestAgeDays} days old.`;
  const fix = exists && sitemap.urlCount > 0 && sitemap.newestAgeDays !== null && sitemap.newestAgeDays <= 90 ? void 0 : {
    title: "Publish a fresh sitemap.xml",
    detail: "List every public page with a real lastmod date, update it on deploy, and point to it from robots.txt with a Sitemap: line. Keep it under 50,000 URLs per file and split larger sites into an index.",
    language: "xml",
    code: [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      "  <url>",
      `    <loc>${context.finalUrl}</loc>`,
      `    <lastmod>${context.now.toISOString().slice(0, 10)}</lastmod>`,
      "  </url>",
      "</urlset>"
    ].join("\n")
  };
  return makeCheck("sitemap", score, summary, evidence, fix);
}

// ../core/src/checks/structured-data.ts
function collectTypes(value, types, depth = 0) {
  if (depth > 6 || value === null || value === void 0) return;
  if (Array.isArray(value)) {
    for (const item of value) collectTypes(item, types, depth + 1);
    return;
  }
  if (typeof value !== "object") return;
  const record = value;
  const type = record["@type"];
  if (typeof type === "string") types.add(type);
  if (Array.isArray(type)) {
    for (const item of type) if (typeof item === "string") types.add(item);
  }
  for (const nested of Object.values(record)) collectTypes(nested, types, depth + 1);
}
function hasSchemaContext(value) {
  if (Array.isArray(value)) return value.some(hasSchemaContext);
  if (value === null || typeof value !== "object") return false;
  const context = value["@context"];
  if (typeof context === "string") return context.toLowerCase().includes("schema.org");
  if (Array.isArray(context)) return context.some((entry) => typeof entry === "string" && entry.toLowerCase().includes("schema.org"));
  return false;
}
var ORGANIZATION_TYPES = /* @__PURE__ */ new Set(["Organization", "LocalBusiness", "Corporation", "OnlineBusiness", "NGO"]);
var OFFER_TYPES = /* @__PURE__ */ new Set(["Product", "Service", "SoftwareApplication", "Offer", "Course", "Event"]);
var FAQ_TYPES = /* @__PURE__ */ new Set(["FAQPage", "QAPage"]);
var BREADCRUMB_TYPES = /* @__PURE__ */ new Set(["BreadcrumbList"]);
function checkStructuredData(context) {
  const blocks = context.dom.jsonLd;
  const invalid = blocks.filter((block) => block.error !== null);
  const valid = blocks.filter((block) => block.error === null && hasSchemaContext(block.value));
  const types = /* @__PURE__ */ new Set();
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
    !hasOrganization && "Organization",
    !hasOffer && "Product or Service",
    !hasFaq && "FAQPage",
    !hasBreadcrumb && "BreadcrumbList"
  ].filter((value) => Boolean(value));
  const evidence = [
    {
      label: "JSON-LD blocks",
      value: `${blocks.length} found, ${valid.length} valid with schema.org context`,
      ok: valid.length > 0
    },
    {
      label: "Types found",
      value: types.size > 0 ? [...types].slice(0, 12).join(", ") : "none",
      ok: types.size > 0
    },
    {
      label: "Coverage",
      value: missing.length === 0 ? "Organization, Product/Service, FAQ, Breadcrumb" : `missing ${missing.join(", ")}`,
      ok: missing.length === 0
    },
    {
      label: "Invalid blocks",
      value: invalid.length === 0 ? "none" : `${invalid.length} block(s) failed to parse`,
      ok: invalid.length === 0
    }
  ];
  const summary = valid.length === 0 ? invalid.length > 0 ? "JSON-LD found but it does not parse as valid schema.org data." : "No JSON-LD. An agent must infer the business, offer and answers from prose." : `Valid JSON-LD covers ${missing.length === 0 ? "all four core types" : `${4 - missing.length} of 4 core types`}.`;
  const fix = score >= 12 ? void 0 : {
    title: "Add complete schema.org JSON-LD",
    detail: "Put one JSON-LD script in the head. Use @graph to connect Organization, WebSite, Product/Service, FAQPage and BreadcrumbList with stable @id values. Every page should describe itself and point to the organization.",
    language: "html",
    code: [
      '<script type="application/ld+json">',
      JSON.stringify(
        {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://example.com/#org",
              name: "Example Inc",
              url: "https://example.com/",
              logo: "https://example.com/logo.png"
            },
            {
              "@type": "Product",
              name: "Example Inventory",
              description: "Stock and order software for bike shops.",
              brand: { "@id": "https://example.com/#org" },
              offers: { "@type": "Offer", price: "49", priceCurrency: "GBP" }
            },
            {
              "@type": "FAQPage",
              mainEntity: [
                {
                  "@type": "Question",
                  name: "Does Example work offline?",
                  acceptedAnswer: { "@type": "Answer", text: "Yes. The mobile app syncs when the connection returns." }
                }
              ]
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: "https://example.com/" },
                { "@type": "ListItem", position: 2, name: "Pricing", item: "https://example.com/pricing" }
              ]
            }
          ]
        },
        null,
        2
      ),
      "</script>"
    ].join("\n")
  };
  return makeCheck("structured-data", score, summary, evidence, fix);
}

// ../core/src/checks/index.ts
var CHECK_RUNNERS = {
  "robots-ai": checkRobotsAi,
  "llms-txt": checkLlmsTxt,
  mcp: checkMcp,
  "markdown-negotiation": checkMarkdownNegotiation,
  sitemap: checkSitemap,
  "structured-data": checkStructuredData,
  "semantic-html": checkSemanticHtml,
  extractability: checkExtractability,
  "answer-signals": checkAnswerSignals,
  "machine-interfaces": checkMachineInterfaces,
  "performance-safety": checkPerformanceSafety
};
function runChecks(context) {
  return CHECK_DEFINITIONS.map((definition) => CHECK_RUNNERS[definition.id](context));
}

// ../core/src/errors.ts
var AuditError = class extends Error {
  code;
  url;
  detail;
  constructor(code, message, options = {}) {
    super(message, options.cause === void 0 ? void 0 : { cause: options.cause });
    this.name = "AuditError";
    this.code = code;
    this.url = options.url ?? null;
    this.detail = options.detail ?? null;
  }
};
function isAuditError(error) {
  return error instanceof AuditError;
}
function describeAuditError(error) {
  if (isAuditError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return "The audit failed for an unknown reason.";
}

// ../core/src/html.ts
var ENTITY_MAP = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  rsquo: "\u2019",
  lsquo: "\u2018",
  ldquo: "\u201C",
  rdquo: "\u201D",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  euro: "\u20AC",
  pound: "\xA3",
  deg: "\xB0",
  middot: "\xB7",
  bull: "\u2022",
  laquo: "\xAB",
  raquo: "\xBB",
  times: "\xD7",
  check: "\u2713",
  rarr: "\u2192",
  larr: "\u2190"
};
function decodeEntities(input) {
  return input.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, code) => {
    if (code.startsWith("#")) {
      const hex = code[1]?.toLowerCase() === "x";
      const value = Number.parseInt(hex ? code.slice(2) : code.slice(1), hex ? 16 : 10);
      if (Number.isFinite(value) && value > 0 && value <= 1114111) {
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
function collapseWhitespace(input) {
  return input.replace(/\s+/g, " ").trim();
}
function parseAttrs(tag) {
  const attrs = {};
  const body = tag.replace(/^<\s*[^\s/>]+/, "").replace(/\/?>\s*$/, "");
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = pattern.exec(body)) !== null) {
    const name = match[1]?.toLowerCase();
    if (!name || name in attrs) continue;
    attrs[name] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return attrs;
}
function innerText(fragment) {
  const withoutTags = fragment.replace(/<[^>]*>/g, " ");
  return collapseWhitespace(decodeEntities(withoutTags));
}
function countMatches(input, pattern) {
  return input.match(pattern)?.length ?? 0;
}
function getTagHtml(html, tag) {
  const match = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(html);
  return match?.[1] ?? null;
}
function removeElements(html, tags) {
  let output = html;
  for (const tag of tags) {
    output = output.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi"), " ");
  }
  return output;
}
function readHeadings(body) {
  const headings = [];
  const pattern = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match;
  while ((match = pattern.exec(body)) !== null) {
    const level = Number(match[1]);
    const text = innerText(match[2] ?? "");
    if (text) headings.push({ level, text });
  }
  return headings;
}
function readMeta(head) {
  const meta = {};
  const pattern = /<meta\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(head)) !== null) {
    const attrs = parseAttrs(match[0]);
    const key = (attrs.name ?? attrs.property ?? attrs["http-equiv"] ?? (attrs.charset ? "charset" : void 0))?.toLowerCase();
    if (!key) continue;
    const value = attrs.charset ?? attrs.content ?? "";
    if (!(key in meta)) meta[key] = value;
  }
  return meta;
}
function readLinks(head) {
  const links = [];
  const pattern = /<link\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(head)) !== null) {
    const attrs = parseAttrs(match[0]);
    const rel = (attrs.rel ?? "").toLowerCase();
    if (!rel || !attrs.href) continue;
    links.push({
      rel,
      href: attrs.href,
      type: attrs.type ?? null,
      hreflang: attrs.hreflang ?? null,
      title: attrs.title ?? null
    });
  }
  return links;
}
function readJsonLd(html) {
  const blocks = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = parseAttrs(`<script ${match[1] ?? ""}>`);
    if ((attrs.type ?? "").toLowerCase() !== "application/ld+json") continue;
    const raw = (match[2] ?? "").trim();
    if (!raw) continue;
    try {
      blocks.push({ raw, value: JSON.parse(raw), error: null });
    } catch (error) {
      blocks.push({ raw, value: null, error: error instanceof Error ? error.message : "Invalid JSON" });
    }
  }
  return blocks;
}
function readImages(html) {
  const images = [];
  const pattern = /<img\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    const attrs = parseAttrs(match[0]);
    const alt = attrs.alt === void 0 ? null : attrs.alt.trim();
    images.push({
      src: attrs.src ?? attrs["data-src"] ?? "",
      alt,
      decorative: alt === "",
      hidden: (attrs["aria-hidden"] ?? "").toLowerCase() === "true" || "hidden" in attrs
    });
  }
  return images;
}
function readLandmarks(body) {
  const landmarks = {
    main: countMatches(body, /<main\b/gi),
    nav: countMatches(body, /<nav\b/gi),
    header: countMatches(body, /<header\b/gi),
    footer: countMatches(body, /<footer\b/gi),
    article: countMatches(body, /<article\b/gi),
    aside: countMatches(body, /<aside\b/gi),
    section: countMatches(body, /<section\b/gi)
  };
  const roleMap = {
    main: "main",
    navigation: "nav",
    banner: "header",
    contentinfo: "footer",
    complementary: "aside",
    article: "article",
    region: "section"
  };
  const rolePattern = /role\s*=\s*["']([^"']+)["']/gi;
  let match;
  while ((match = rolePattern.exec(body)) !== null) {
    const mapped = roleMap[(match[1] ?? "").toLowerCase()];
    if (mapped) landmarks[mapped] = (landmarks[mapped] ?? 0) + 1;
  }
  return landmarks;
}
function readInterstitials(body) {
  const labels = /* @__PURE__ */ new Set();
  const tagPattern = /<[a-z][^>]*>/gi;
  let match;
  while ((match = tagPattern.exec(body)) !== null) {
    const tag = match[0];
    const attrs = parseAttrs(tag);
    const marker = `${attrs.class ?? ""} ${attrs.id ?? ""}`.toLowerCase();
    const isDialog = /^(dialog|alertdialog)$/i.test(attrs.role ?? "") || (attrs["aria-modal"] ?? "").toLowerCase() === "true";
    const looksLikeCompliance = /(cookie[-_ ]?(banner|consent|notice|wall)|consent[-_ ]?(banner|modal|wall)|gdpr[-_ ]?(banner|modal)|newsletter[-_ ]?(modal|popup)|interstitial|age[-_ ]?(gate|verification)|paywall[-_ ]?(modal|overlay))/.test(
      marker
    );
    if (/onetrust|cookiebot|osano|didomi|trustarc|usercentrics|consentmanager/i.test(marker)) {
      labels.add("consent manager");
    } else if (isDialog && looksLikeCompliance) {
      labels.add(attrs.id || attrs.class || "dialog");
    } else if (looksLikeCompliance) {
      labels.add(attrs.id || attrs.class || "overlay");
    }
  }
  return [...labels].slice(0, 4);
}
function parseHtml(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, " ");
  const head = getTagHtml(clean, "head") ?? clean.slice(0, 2e5);
  const body = getTagHtml(clean, "body") ?? clean;
  const htmlTag = /<html\b[^>]*>/i.exec(clean)?.[0] ?? "";
  const htmlAttrs = parseAttrs(htmlTag);
  const meta = readMeta(head);
  const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? null;
  const title = titleRaw ? innerText(titleRaw) : null;
  const links = readLinks(head);
  const jsonLd = readJsonLd(clean);
  const scriptTags = clean.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? [];
  const scriptCount = scriptTags.length;
  const inlineScriptBytes = scriptTags.reduce((total, tag) => {
    if (/\bsrc\s*=/i.test(tag.slice(0, tag.indexOf(">")))) return total;
    return total + tag.length;
  }, 0);
  const bodyClean = removeElements(body, ["script", "style", "noscript", "template", "svg", "iframe", "object", "embed"]);
  const headings = readHeadings(bodyClean);
  const images = readImages(bodyClean);
  const landmarks = readLandmarks(bodyClean);
  const paragraphs = [...bodyClean.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => innerText(match[1] ?? "")).filter((text) => text.length > 0);
  const totalText = innerText(bodyClean);
  const mainHtml = getTagHtml(bodyClean, "main") ?? getTagHtml(bodyClean, "article");
  const mainText = mainHtml ? innerText(mainHtml) : innerText(removeElements(bodyClean, ["nav", "header", "footer", "aside"]));
  const frameMarker = /id\s*=\s*["'](root|app|__next|__nuxt|svelte)["']|data-reactroot|data-server-rendered|ng-version/i.test(body);
  const shellLikely = totalText.length < 600 && (frameMarker || scriptCount >= 3 && totalText.length < 250);
  const robotsMeta = (meta.robots ?? "").toLowerCase();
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
    questionHeadings: headings.filter((heading) => heading.text.endsWith("?")).length,
    interstitials: readInterstitials(bodyClean),
    passwordFields: countMatches(bodyClean, /<input\b[^>]*type\s*=\s*["']?password/gi),
    noindex,
    metaRefresh: Object.prototype.hasOwnProperty.call(meta, "refresh")
  };
}

// ../core/src/url.ts
var BLOCKED_HOSTS = /* @__PURE__ */ new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "instance-data",
  "kubernetes.default",
  "kubernetes.default.svc"
]);
var BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".svc", ".cluster.local"];
function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host)) return true;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (isIpv4(host)) {
    const [a = 0, b = 0] = host.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (host.includes(":")) {
    if (host === "::" || host === "::1") return true;
    if (host.startsWith("fc") || host.startsWith("fd")) return true;
    if (host.startsWith("fe8") || host.startsWith("fe9") || host.startsWith("fea") || host.startsWith("feb")) return true;
    if (host.startsWith("::ffff:")) return isPrivateHost(host.slice(7));
    return false;
  }
  return false;
}
function isIpv4(host) {
  const parts = host.split(".");
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
function normalizeUrl(input) {
  const trimmed = input.trim();
  if (!trimmed) throw new AuditError("invalid-url", "Enter a website address, for example example.com.");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    throw new AuditError("invalid-url", `"${input}" is not a valid website address.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AuditError("invalid-url", "Only http and https addresses can be audited.");
  }
  if (url.username || url.password) {
    throw new AuditError("invalid-url", "Addresses with a username or password are not supported.");
  }
  url.hash = "";
  return url;
}
function validateTargetUrl(url, allowPrivate = false) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AuditError("blocked-url", "Only http and https addresses can be audited.", { url: url.toString() });
  }
  if (url.username || url.password) {
    throw new AuditError("blocked-url", "Addresses with a username or password are not supported.", { url: url.toString() });
  }
  if (!allowPrivate) {
    if (isPrivateHost(url.hostname)) {
      throw new AuditError("blocked-url", "Private and local addresses cannot be audited.", { url: url.toString() });
    }
    if (url.port && url.port !== "80" && url.port !== "443") {
      throw new AuditError("blocked-url", "Only standard web ports are allowed.", { url: url.toString() });
    }
  }
  if (url.href.length > 2048) {
    throw new AuditError("invalid-url", "The address is too long.", { url: url.toString() });
  }
}

// ../core/src/http.ts
var HTML_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
var REDIRECT_STATUSES = /* @__PURE__ */ new Set([301, 302, 303, 307, 308]);
function headersToObject(headers) {
  const output = {};
  headers.forEach((value, key) => {
    output[key.toLowerCase()] = value;
  });
  return output;
}
function createHttpClientOptions(options = {}) {
  return {
    timeoutMs: options.timeoutMs ?? 8e3,
    totalTimeoutMs: options.totalTimeoutMs ?? 25e3,
    maxBytes: options.maxBytes ?? 2 * 1024 * 1024,
    maxRequests: options.maxRequests ?? 14,
    userAgent: options.userAgent ?? "AgentReadyBot/0.1 (+https://github.com/codered-dot/income-engine)",
    allowPrivate: options.allowPrivate ?? false,
    fetcher: options.fetcher ?? ((input, init) => globalThis.fetch(input, init))
  };
}
var HttpClient = class {
  options;
  deadline;
  cache = /* @__PURE__ */ new Map();
  requestCount = 0;
  guard = null;
  constructor(options) {
    this.options = options;
    this.deadline = Date.now() + options.totalTimeoutMs;
  }
  get requests() {
    return this.requestCount;
  }
  /**
   * Run a check before every request, including each redirect hop. The collector
   * uses this to enforce robots.txt on the first fetch and on redirects.
   */
  setGuard(guard) {
    this.guard = guard;
  }
  async get(url, config = {}, cacheKey) {
    const accept = config.accept ?? HTML_ACCEPT;
    const maxBytes = config.maxBytes ?? this.options.maxBytes;
    const key = cacheKey ?? `${url}
${accept}`;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const promise = this.request(url, { accept, maxBytes });
    this.cache.set(key, promise);
    return promise;
  }
  async request(url, config) {
    if (this.requestCount >= this.options.maxRequests) {
      throw new AuditError("too-many-requests", "This page needs too many requests to audit. Try a smaller page.");
    }
    this.requestCount += 1;
    let current;
    try {
      current = new URL(url);
    } catch {
      throw new AuditError("invalid-url", "The address is not valid.", { url });
    }
    const startedAt = Date.now();
    for (let hop = 0; hop <= 5; hop += 1) {
      validateTargetUrl(current, this.options.allowPrivate);
      if (this.guard) await this.guard(current);
      const remaining = this.deadline - Date.now();
      if (remaining <= 0) {
        throw new AuditError("timeout", "The site took too long to answer. Try again or raise the timeout.", { url });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error("timeout")), Math.min(this.options.timeoutMs, remaining));
      let response;
      const requestStart = Date.now();
      try {
        response = await this.options.fetcher(current.toString(), {
          method: "GET",
          redirect: "manual",
          headers: {
            "user-agent": this.options.userAgent,
            accept: config.accept,
            "accept-language": "en;q=0.9,*;q=0.5",
            "cache-control": "no-cache"
          },
          signal: controller.signal
        });
      } catch (error) {
        clearTimeout(timeout);
        if (controller.signal.aborted) {
          throw new AuditError("timeout", "The site did not answer in time.", { url: current.toString(), cause: error });
        }
        throw new AuditError("network", "Could not connect to the site. Check the address and try again.", {
          url: current.toString(),
          cause: error
        });
      }
      const ttfbMs = Date.now() - requestStart;
      const location = response.headers.get("location");
      if (REDIRECT_STATUSES.has(response.status) && location) {
        clearTimeout(timeout);
        await response.body?.cancel().catch(() => void 0);
        try {
          current = new URL(location, current);
        } catch {
          throw new AuditError("http-error", "The site redirected to an invalid address.", { url });
        }
        continue;
      }
      const headers = headersToObject(response.headers);
      let body;
      try {
        body = await readBody(response, config.maxBytes);
      } catch (error) {
        clearTimeout(timeout);
        if (controller.signal.aborted) {
          throw new AuditError("timeout", "The site started to answer but did not finish in time.", {
            url: current.toString(),
            cause: error
          });
        }
        throw new AuditError("network", "The connection dropped while reading the page.", {
          url: current.toString(),
          cause: error
        });
      }
      clearTimeout(timeout);
      const found = response.status >= 200 && response.status < 300 && body.text.trim().length > 0;
      return {
        url,
        path: current.pathname + current.search,
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        found,
        contentType: headers["content-type"] ?? null,
        headers,
        bytes: body.bytes,
        text: body.text,
        ms: Date.now() - startedAt,
        ttfbMs,
        finalUrl: current.toString(),
        truncated: body.truncated,
        error: null
      };
    }
    throw new AuditError("http-error", "The site redirected too many times.", { url });
  }
};
async function readBody(response, maxBytes) {
  if (!response.body) return { text: "", bytes: 0, truncated: false };
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  let truncated = false;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (bytes + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, maxBytes - bytes));
        bytes = maxBytes;
        truncated = true;
        await reader.cancel().catch(() => void 0);
        break;
      }
      chunks.push(value);
      bytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder("utf-8", { fatal: false }).decode(merged), bytes, truncated };
}

// ../core/src/collect.ts
var ROBOTS_ACCEPT = "text/plain,text/*;q=0.9,*/*;q=0.5";
var JSON_ACCEPT = "application/json,text/plain;q=0.8,*/*;q=0.5";
var TEXT_ACCEPT = "text/plain,text/markdown;q=0.9,*/*;q=0.5";
var FILE_PROBES = [
  { key: "llms.txt", path: "/llms.txt", accept: TEXT_ACCEPT, maxBytes: 512 * 1024 },
  { key: "llms-full.txt", path: "/llms-full.txt", accept: TEXT_ACCEPT, maxBytes: 2 * 1024 * 1024 },
  { key: "mcp.json", path: "/.well-known/mcp.json", accept: JSON_ACCEPT, maxBytes: 256 * 1024 },
  { key: "mcp-server-card", path: "/.well-known/mcp/server-card.json", accept: JSON_ACCEPT, maxBytes: 256 * 1024 },
  { key: "openapi.json", path: "/openapi.json", accept: JSON_ACCEPT, maxBytes: 512 * 1024 },
  { key: "openapi-well-known.json", path: "/.well-known/openapi.json", accept: JSON_ACCEPT, maxBytes: 512 * 1024 }
];
function unavailableProbe(url, error) {
  let path = url;
  try {
    path = new URL(url).pathname;
  } catch {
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
    text: "",
    ms: 0,
    ttfbMs: 0,
    finalUrl: url,
    truncated: false,
    error
  };
}
function parseSitemap(probe, now) {
  if (!probe || !probe.found) {
    return {
      probe,
      kind: "none",
      urlCount: 0,
      newestLastmod: null,
      newestAgeDays: null,
      sample: []
    };
  }
  const text = probe.text;
  const kind = /<sitemapindex\b/i.test(text) ? "index" : /<urlset\b/i.test(text) ? "urlset" : "none";
  const entryPattern = kind === "index" ? /<sitemap\b/gi : /<url\b/gi;
  const urlCount = kind === "none" ? 0 : text.match(entryPattern)?.length ?? 0;
  const lastmods = [...text.matchAll(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/gi)].map((match) => new Date(match[1] ?? "")).filter((date) => !Number.isNaN(date.getTime()));
  const newest = lastmods.length > 0 ? new Date(Math.max(...lastmods.map((date) => date.getTime()))) : null;
  const sample = [...text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((match) => (match[1] ?? "").trim()).filter((value) => value.length > 0).slice(0, 3);
  return {
    probe,
    kind,
    urlCount,
    newestLastmod: newest ? newest.toISOString() : null,
    newestAgeDays: newest ? Math.max(0, Math.floor((now.getTime() - newest.getTime()) / 864e5)) : null,
    sample
  };
}
function markdownProbe(probe) {
  const contentType = (probe.contentType ?? "").toLowerCase();
  const typeIsMarkdown = contentType.includes("text/markdown") || contentType.includes("text/x-markdown") || contentType.includes("application/markdown");
  const bodyLooksMarkdown = /^#{1,6}\s+\S/m.test(probe.text) || /\[[^\]]+\]\([^)]+\)/.test(probe.text);
  const isMarkdown = typeIsMarkdown || !contentType.includes("html") && bodyLooksMarkdown;
  return {
    status: probe.status,
    contentType: probe.contentType,
    text: probe.text.slice(0, 4e3),
    bytes: probe.bytes,
    ms: probe.ms,
    isMarkdown,
    error: probe.error
  };
}
async function renderProbe(options, finalUrl, html, rawLength) {
  if (!options.renderer) {
    return { attempted: false, textLength: null, rawTextLength: rawLength, error: null };
  }
  try {
    const result = await options.renderer(finalUrl, html);
    const text = typeof result === "string" ? result : result.html ? innerText(result.html) : result.text;
    return {
      attempted: true,
      textLength: collapseWhitespace(text).length,
      rawTextLength: rawLength,
      error: null
    };
  } catch (error) {
    return { attempted: true, textLength: null, rawTextLength: rawLength, error: describeAuditError(error) };
  }
}
async function collectSiteContext(input, options = {}) {
  const startedAt = Date.now();
  const target = normalizeUrl(input);
  validateTargetUrl(target, options.allowPrivate ?? false);
  const origin = target.origin;
  const now = options.now ?? /* @__PURE__ */ new Date();
  const client = new HttpClient(createHttpClientOptions(options));
  let robotsProbe = null;
  let robotsUnreachable = false;
  try {
    robotsProbe = await client.get(`${origin}/robots.txt`, { accept: ROBOTS_ACCEPT, maxBytes: 256 * 1024 }, `robots:${origin}`);
  } catch (error) {
    if (error instanceof AuditError && error.code === "too-many-requests") throw error;
    robotsUnreachable = true;
  }
  const robotsBlockedStatus = robotsUnreachable || robotsProbe !== null && (robotsProbe.status === 401 || robotsProbe.status === 403 || robotsProbe.status >= 500);
  const parsedRobots = robotsProbe && robotsProbe.ok && robotsProbe.text.trim() ? parseRobots(robotsProbe.text, robotsProbe.finalUrl) : null;
  const targetPath = `${target.pathname}${target.search}`;
  const initialDecision = robotsBlockedStatus ? {
    allowed: false,
    agent: BOT_NAME,
    rule: null,
    reason: "robots.txt is unreachable or refused. RFC 9309 requires treating this as a full disallow."
  } : robotsDecision(parsedRobots, BOT_NAME, targetPath);
  if (!initialDecision.allowed) {
    throw new AuditError(
      "robots-blocked",
      robotsBlockedStatus ? "The site did not return a usable robots.txt, so the audit stopped to respect its crawl rules." : `robots.txt blocks ${BOT_NAME} from ${targetPath}${initialDecision.rule ? ` (${initialDecision.rule})` : ""}.`,
      { url: target.toString(), detail: initialDecision.reason }
    );
  }
  const robotsState = {
    probe: robotsProbe,
    parsed: parsedRobots,
    source: robotsBlockedStatus ? "unreachable" : robotsProbe?.ok ? "robots.txt" : "missing",
    decision: initialDecision
  };
  const otherRobots = /* @__PURE__ */ new Map();
  client.setGuard(async (url) => {
    if (url.pathname === "/robots.txt") return;
    const path = `${url.pathname}${url.search}`;
    if (url.origin === origin) {
      const decision2 = robotsDecision(parsedRobots, BOT_NAME, path);
      if (!decision2.allowed) {
        throw new AuditError("robots-blocked", `robots.txt blocks ${BOT_NAME} from ${path}.`, { url: url.toString() });
      }
      return;
    }
    if (stripWww(url.hostname) !== stripWww(target.hostname)) {
      throw new AuditError("blocked-url", "The site redirected to a different domain, so the audit stopped.", {
        url: url.toString()
      });
    }
    let destinationRobots = otherRobots.get(url.origin);
    if (destinationRobots === void 0) {
      const probe = await client.get(
        `${url.origin}/robots.txt`,
        { accept: ROBOTS_ACCEPT, maxBytes: 256 * 1024 },
        `robots:${url.origin}`
      );
      if (probe.status === 401 || probe.status === 403 || probe.status >= 500) {
        throw new AuditError("robots-blocked", "The redirected site does not allow automated crawlers.", {
          url: url.toString()
        });
      }
      destinationRobots = probe.ok && probe.text.trim() ? parseRobots(probe.text, probe.finalUrl) : null;
      otherRobots.set(url.origin, destinationRobots);
    }
    const decision = robotsDecision(destinationRobots, BOT_NAME, path);
    if (!decision.allowed) {
      throw new AuditError("robots-blocked", `robots.txt on ${url.host} blocks ${BOT_NAME} from ${path}.`, {
        url: url.toString()
      });
    }
  });
  let page;
  try {
    page = await client.get(target.toString(), { accept: HTML_ACCEPT }, "page");
  } catch (error) {
    if (error instanceof AuditError) throw error;
    throw new AuditError("network", "Could not read the page.", { url: target.toString(), cause: error });
  }
  if (page.status === 401) {
    throw new AuditError("login-required", "This page needs a login. AgentReady only audits public pages.", {
      url: target.toString()
    });
  }
  if (page.status === 403) {
    throw new AuditError("http-error", "The site refused the request (HTTP 403).", { url: target.toString() });
  }
  if (page.status === 429) {
    throw new AuditError("rate-limited", "The site is rate limiting requests right now. Try again later.", {
      url: target.toString()
    });
  }
  if (page.status < 200 || page.status >= 300) {
    throw new AuditError("http-error", `The page returned HTTP ${page.status}.`, { url: target.toString() });
  }
  if (page.found === false && page.text.trim().length === 0) {
    throw new AuditError("unsupported-content", "The page returned an empty body.", { url: target.toString() });
  }
  const contentType = (page.contentType ?? "").toLowerCase();
  if (contentType && !contentType.includes("html") && !contentType.includes("text/plain") && !contentType.includes("xml")) {
    throw new AuditError("unsupported-content", "The address does not return an HTML page.", { url: target.toString() });
  }
  const dom = parseHtml(page.text);
  if (dom.passwordFields > 0 && dom.totalText.length < 200) {
    throw new AuditError("login-required", "This page looks like a login screen. AgentReady only audits public pages.", {
      url: target.toString()
    });
  }
  const finalOrigin = new URL(page.finalUrl).origin;
  const sitemapUrl = parsedRobots?.sitemaps[0] ? resolveUrl(parsedRobots.sitemaps[0], page.finalUrl) ?? `${finalOrigin}/sitemap.xml` : `${finalOrigin}/sitemap.xml`;
  const feedLink = dom.links.find(
    (link) => link.rel.split(/\s+/).includes("alternate") && /(rss|atom)\+xml/i.test(link.type ?? "")
  );
  const feedUrl = feedLink ? resolveUrl(feedLink.href, page.finalUrl) : `${finalOrigin}/feed.xml`;
  const specs = [
    ...FILE_PROBES,
    { key: "sitemap", path: "", accept: "application/xml,text/xml;q=0.9,*/*;q=0.5", maxBytes: 2 * 1024 * 1024 },
    ...feedUrl && isAbsoluteHttpUrl(feedUrl) ? [{ key: "feed", path: "", accept: "application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.5", maxBytes: 512 * 1024 }] : []
  ];
  const probeOne = async (spec) => {
    const url = spec.key === "sitemap" ? sitemapUrl : spec.key === "feed" ? feedUrl : `${finalOrigin}${spec.path}`;
    if (!url) return unavailableProbe(finalOrigin, "No URL to probe.");
    try {
      return await client.get(
        url,
        { accept: spec.accept, maxBytes: spec.maxBytes ?? 512 * 1024 },
        `${spec.key}:${url}`
      );
    } catch (error) {
      if (error instanceof AuditError && (error.code === "blocked-url" || error.code === "robots-blocked")) {
        return unavailableProbe(url, error.message);
      }
      return unavailableProbe(url, describeAuditError(error));
    }
  };
  const markdownPromise = (async () => {
    try {
      const probe = await client.get(
        target.toString(),
        { accept: "text/markdown,text/plain;q=0.6,text/html;q=0.5", maxBytes: 64 * 1024 },
        "markdown"
      );
      return markdownProbe(probe);
    } catch (error) {
      return {
        status: 0,
        contentType: null,
        text: "",
        bytes: 0,
        ms: 0,
        isMarkdown: false,
        error: describeAuditError(error)
      };
    }
  })();
  const [probeResults, markdown] = await Promise.all([mapLimit(specs, 3, probeOne), markdownPromise]);
  const files = {};
  for (let index = 0; index < specs.length; index += 1) {
    const spec = specs[index];
    const probe = probeResults[index];
    if (!spec || !probe) continue;
    if (spec.key !== "sitemap") files[spec.key] = probe;
  }
  const sitemapProbe = specs.findIndex((spec) => spec.key === "sitemap");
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
      timeoutMs: options.timeoutMs ?? 8e3,
      maxBytes: options.maxBytes ?? 2 * 1024 * 1024,
      userAgent: options.userAgent ?? createHttpClientOptions(options).userAgent
    }
  };
}

// ../core/src/index.ts
async function auditSite(input, options = {}) {
  const context = await collectSiteContext(input, options);
  const checks = runChecks(context);
  return buildReport(context, checks);
}

// src/input.ts
var MAX_URLS = 500;
var DEFAULT_TIMEOUT_SECS = 15;
var DEFAULT_CONCURRENCY = 2;
function readUrl(entry) {
  if (typeof entry === "string") return entry;
  if (entry !== null && typeof entry === "object" && !Array.isArray(entry)) {
    const value = entry.url;
    if (typeof value === "string") return value;
  }
  return null;
}
function clampInteger(value, fallback, min, max) {
  const number = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}
function normalizeInput(raw) {
  const list = Array.isArray(raw.urls) ? raw.urls : typeof raw.urls === "string" ? [raw.urls] : [];
  const seen = /* @__PURE__ */ new Set();
  const urls = [];
  let duplicates = 0;
  let invalid = 0;
  let overLimit = 0;
  for (const entry of list) {
    const candidate = readUrl(entry);
    if (candidate === null) {
      invalid += 1;
      continue;
    }
    let url;
    try {
      url = normalizeUrl(candidate);
      validateTargetUrl(url, false);
    } catch {
      invalid += 1;
      continue;
    }
    const key = url.toString();
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    if (urls.length >= MAX_URLS) {
      overLimit += 1;
      continue;
    }
    seen.add(key);
    urls.push(key);
  }
  const minScoreRaw = typeof raw.minScore === "number" ? raw.minScore : Number.NaN;
  const minScore = Number.isFinite(minScoreRaw) ? Math.min(100, Math.max(0, Math.round(minScoreRaw))) : null;
  return {
    urls,
    timeoutSecs: clampInteger(raw.timeoutSecs, DEFAULT_TIMEOUT_SECS, 5, 60),
    maxConcurrency: clampInteger(raw.maxConcurrency, DEFAULT_CONCURRENCY, 1, 5),
    minScore,
    includeEvidence: raw.includeEvidence !== false,
    duplicates,
    invalid,
    overLimit
  };
}

// src/main.ts
var stopping = false;
function errorCode(error) {
  return isAuditError(error) ? error.code : "internal";
}
async function chargeAudit() {
  const charge = Actor.charge;
  if (typeof charge !== "function") return;
  try {
    await charge({ eventName: "site-audited", count: 1 });
  } catch (error) {
    log.debug(`Pay-per-event charge skipped: ${describeAuditError(error)}`);
  }
}
function toDatasetReport(report, includeEvidence) {
  return {
    url: report.url,
    finalUrl: report.finalUrl,
    score: report.score,
    grade: report.grade,
    topFix: report.fixes[0]?.title ?? null,
    checks: report.checks.map((check) => ({
      id: check.id,
      title: check.title,
      score: check.score,
      maxScore: check.maxScore,
      status: check.status,
      summary: check.summary,
      ...includeEvidence ? { evidence: check.evidence } : {}
    })),
    fixes: report.fixes,
    stats: report.stats,
    auditedAt: report.fetchedAt
  };
}
async function runPool(items, limit, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    for (; ; ) {
      if (stopping) return;
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}
async function main() {
  await Actor.init();
  process.once("SIGTERM", () => {
    if (!stopping) {
      stopping = true;
      log.warning("SIGTERM received. No new audits will start; finishing the current ones.");
    }
  });
  const raw = await Actor.getInput();
  if (!raw) {
    throw new Error('No input. Add a "urls" array with at least one public website address.');
  }
  const input = normalizeInput(raw);
  if (input.urls.length === 0) {
    throw new Error("No valid public URLs in input. Use http or https addresses that resolve to public sites.");
  }
  log.info(
    `Auditing ${input.urls.length} site(s). Skipped ${input.invalid} invalid, ${input.duplicates} duplicate, ${input.overLimit} over the 500 limit.`
  );
  let completed = 0;
  let saved = 0;
  let failed = 0;
  let filtered = 0;
  const startedAt = Date.now();
  await runPool(input.urls, input.maxConcurrency, async (url) => {
    completed += 1;
    try {
      const report = await auditSite(url, {
        timeoutMs: input.timeoutSecs * 1e3,
        totalTimeoutMs: (input.timeoutSecs + 5) * 1e3
      });
      if (input.minScore !== null && report.score < input.minScore) {
        filtered += 1;
      } else {
        await Actor.pushData(toDatasetReport(report, input.includeEvidence));
        await chargeAudit();
        saved += 1;
      }
    } catch (error) {
      failed += 1;
      await Actor.pushData({ url, error: describeAuditError(error), code: errorCode(error) });
      log.warning(`Audit failed for ${url}: ${describeAuditError(error)} (${errorCode(error)})`);
    } finally {
      await Actor.setStatusMessage(
        `Audited ${completed}/${input.urls.length} \xB7 ${saved} saved \xB7 ${failed} failed${filtered > 0 ? ` \xB7 ${filtered} below min score` : ""}`
      );
    }
  });
  const summary = {
    total: input.urls.length,
    completed,
    saved,
    failed,
    filtered,
    skipped: input.urls.length - completed,
    invalid: input.invalid,
    duplicates: input.duplicates,
    overLimit: input.overLimit,
    minScore: input.minScore,
    durationMs: Date.now() - startedAt
  };
  await Actor.setValue("SUMMARY", summary);
  await Actor.setStatusMessage(
    `Done: ${saved} report(s), ${failed} failed, ${filtered} below min score${stopping ? " (stopped early)" : ""}.`
  );
  log.info("Run summary", summary);
}
main().then(async () => {
  await Actor.exit();
}).catch(async (error) => {
  log.exception(
    error instanceof Error ? error : new Error(describeAuditError(error)),
    "AgentReady Actor failed"
  );
  await Actor.fail(`AgentReady Actor failed: ${describeAuditError(error)}`);
});
