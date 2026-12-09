# AgentReady checks

Version 0.1.0. Eleven checks. 100 points. Every report item shows the evidence behind the score and a fix you can paste.

## How scoring works

- Each check has a fixed weight. The weights add up to 100.
- Sub-scores inside a check are fixed too. They are listed below.
- A check is **pass** at 90% of its weight or more, **partial** at 50–89%, and **fail** below 50%.
- The total is the sum of the check scores, rounded to a whole number.
- Fixes are sorted by the points they can recover. The top fix is the cheapest large gain.

| Grade | Score |
| --- | --- |
| A+ | 97–100 |
| A | 93–96 |
| A- | 90–92 |
| B+ | 87–89 |
| B | 83–86 |
| B- | 80–82 |
| C+ | 77–79 |
| C | 73–76 |
| C- | 70–72 |
| D+ | 67–69 |
| D | 63–66 |
| D- | 60–62 |
| F | below 60 |

## Crawl rules

These rules apply to every check. They are not configurable in the web app.

1. **One user agent.** `AgentReadyBot/0.1 (+https://github.com/codered-dot/income-engine)`. No browser impersonation.
2. **robots.txt first.** The engine fetches `/robots.txt`, evaluates the rules for `AgentReadyBot`, and stops if the target path is disallowed. The same check runs before every redirect hop. A 401, 403 or 5xx robots response is treated as a full disallow, as RFC 9309 requires.
3. **One request per URL and Accept variant.** The only second request to the same URL is the Markdown probe, which needs `Accept: text/markdown`.
4. **Hard cap.** 14 requests per audit. Redirects stop after 5 hops. Cross-domain redirects stop the audit.
5. **Timeouts.** 8 seconds per request and 25 seconds for the whole audit in the core. The web app uses 9 and 20 seconds.
6. **Size cap.** 2 MiB per response in the core, 1.5 MiB in the web app. Truncated bodies are marked as truncated.
7. **Public pages only.** HTTP 401 and login screens stop the audit. No cookies, no authorization headers, no form posts.
8. **No personal data.** The engine stores no IP address, no headers and no visitor data. The web app stores the report, a 30-day link and a page view counter. Nothing per visitor.
9. **SSRF protection.** Private, loopback, link-local, CGNAT and cloud metadata addresses are rejected. Non-standard ports are rejected. The check repeats on every redirect hop.
10. **No JavaScript execution by default.** A headless renderer can be injected through `AuditOptions.renderer`; without one, the engine says that the JS-only comparison was not measured.

## 1. AI crawler access — 10 points

**What it tests.** The `robots.txt` rules for the audited path, separately for GPTBot (ChatGPT), ClaudeBot (Claude), PerplexityBot (Perplexity), Google-Extended (Gemini) and CCBot (Common Crawl).

**Why an AI agent cares.** A blocked crawler cannot read the page, so the engine cannot cite it. A block on one bot does not block the others: a site can appear in ChatGPT and be invisible in Claude. Most robots files were written before these bots existed and block `*`, or block AI bots on purpose without knowing the cost.

**How it is scored.** 2 points per bot. The rule for the audited path decides access. The most specific matching group wins, then the longest path, and `Allow` wins a tie. `*` and `$` wildcards are supported. A missing robots.txt means everything is allowed, so it scores 10. Measurements are per bot, so a partial block gives partial credit.

**The fix.** Add one group per blocked crawler with `Allow: /`. Keep private paths out of the allow list. Do not rely on the wildcard group, because a specific group for a bot replaces it.

```text
# robots.txt — allow AI answer engines to read and cite the site
User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /

Sitemap: https://example.com/sitemap.xml
```

Do not add `Crawl-delay` for these bots. The engine already sends one request per URL and caps the total. A `Disallow` for an AI bot is a business decision, not an SEO trick: it removes the site from that engine's answers.

## 2. llms.txt — 10 points

**What it tests.** `/llms.txt` presence and quality, and `/llms-full.txt` presence.

**Why an AI agent cares.** A model that reads raw HTML gets navigation, cookie text, footer links and repeated calls to action. `llms.txt` is a short Markdown map: what the company does, which pages matter, and the canonical facts. `llms-full.txt` is the long-form version for a full-context read. Together they reduce ambiguity and token cost.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| `/llms.txt` returns 200 with content | 5 |
| First line is a Markdown H1 (`# Name`) | 1 |
| At least 3 Markdown links (`[text](url)`) | 1 |
| At least 300 characters | 1 |
| `/llms-full.txt` exists | 2 (1 if under 500 bytes) |

A file that is present but empty or unlinked does not earn the quality points.

**The fix.** Publish both files at the site root. Keep `llms.txt` short: a blockquote summary, then grouped links with one-line descriptions. Put the long text in `llms-full.txt`. Both should be plain UTF-8 text or Markdown, with no HTML and no login.

```markdown
# Example Inc

> Example Inc builds inventory software for independent bike shops. Track stock, orders and purchasing, online or offline.

Example Inc is based in Leeds, UK. Support: support@example.com. Plans start at £49 a month.

## Docs
- [Getting started](https://example.com/docs/start): install and first sync
- [API reference](https://example.com/docs/api): REST endpoints and auth
- [Pricing](https://example.com/pricing): plans and limits

## Company
- [About](https://example.com/about): team and history
- [Contact](https://example.com/contact): sales and support
```

## 3. MCP discovery — 6 points

**What it tests.** A published MCP discovery file at `/.well-known/mcp.json` or the SEP-1649 server card at `/.well-known/mcp/server-card.json`.

**Why an AI agent cares.** `llms.txt` says what a site is. MCP says what an agent can *do*: read stock, open an order, check a booking. A server card is the difference between "this site can be read" and "this site can be used".

**How it is scored.**

| Signal | Points |
| --- | ---: |
| Either file returns 200 with content | 3 |
| The content parses as a JSON object | 1 |
| The card has `name` and at least one of `description`, `version`, `url`, `tools`, `capabilities` | 2 |

The engine reads both locations and takes the better one. A valid file with the wrong shape gets 4.

**The fix.** Serve a JSON server card with a stable name, a plain description of the tools, the version, the endpoint URL and the tool list. If the server needs authorization, say so in the description; never put a token in the card.

```json
{
  "name": "example-inventory",
  "description": "Read stock levels and open orders for Example Inc customers.",
  "version": "1.0.0",
  "url": "https://example.com/mcp",
  "transport": { "type": "streamable-http" },
  "tools": [
    { "name": "get_stock", "description": "Return stock for one SKU." },
    { "name": "get_order", "description": "Return one order by ID." }
  ]
}
```

## 4. Markdown content negotiation — 8 points

**What it tests.** What the server returns when the same URL is requested with `Accept: text/markdown, text/plain;q=0.6, text/html;q=0.5`.

**Why an AI agent cares.** HTML costs tokens and hides the answer in markup. Markdown keeps the structure, strips the frame and is cheaper to read. An agent that gets clean Markdown can quote more pages, more accurately, inside the same context window.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| `Content-Type: text/markdown` (or `text/x-markdown`, `application/markdown`) | 6 |
| `text/plain` that actually contains Markdown structure | 4 |
| The body has a Markdown heading or a Markdown link | 2 |

A server that always returns `text/html` scores 0, even if the HTML is good.

**The fix.** Inspect `Accept` before rendering. Return the Markdown version with `Content-Type: text/markdown; charset=utf-8` and `Vary: Accept`. Cache the two variants separately so the HTML cache does not serve Markdown to a browser.

```ts
const accept = request.headers.get('accept') ?? '';
if (accept.includes('text/markdown')) {
  const markdown = await renderMarkdown(new URL(request.url).pathname);
  return new Response(markdown, {
    headers: { 'content-type': 'text/markdown; charset=utf-8', vary: 'Accept' },
  });
}
```

The audit asks for Markdown once. It does not ask for every page, and it does not bypass a cache.

## 5. Sitemap presence and freshness — 6 points

**What it tests.** A sitemap at the URL in the robots.txt `Sitemap:` line, or at `/sitemap.xml`. It reads a `urlset` or a `sitemapindex`, counts entries and finds the newest `<lastmod>`.

**Why an AI agent cares.** A sitemap is a list of URLs that exist. Without it, an agent must crawl links and guess. Fresh `<lastmod>` values tell an agent which pages changed, so it can re-read those pages instead of the whole site.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| Sitemap exists and returns 200 | 3 |
| At least one entry (URL or child sitemap) | 1 |
| Newest `<lastmod>` is 90 days old or newer | 2 |
| Newest `<lastmod>` is 91–365 days old | 1 |
| No `<lastmod>` at all, but entries exist | 1 |

A stale sitemap can still score 5. A missing one scores 0.

**The fix.** Publish `sitemap.xml` with real `<lastmod>` dates that update on deploy. List the sitemap in robots.txt. Split at 50,000 URLs per file and use an index for larger sites. Do not put redirects, 404s or noindex pages in the sitemap.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/inventory</loc>
    <lastmod>2026-12-09</lastmod>
  </url>
</urlset>
```

## 6. Structured data — 12 points

**What it tests.** Every `<script type="application/ld+json">` block. It validates the JSON, requires a schema.org `@context`, and walks the graph for entity types.

**Why an AI agent cares.** Prose is ambiguous. JSON-LD states the organization name, the product, the price, the questions and the page hierarchy as facts. An engine can use those facts without guessing, and can attach the right entity to the right page.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| At least one block parses and has a schema.org context | 4 |
| `Organization` (or LocalBusiness, Corporation, OnlineBusiness, NGO) | 2 |
| `Product`, `Service`, `SoftwareApplication`, `Offer`, `Course` or `Event` | 2 |
| `FAQPage` or `QAPage` | 2 |
| `BreadcrumbList` | 2 |

`@graph` and nested nodes are traversed. A syntactically invalid block earns nothing, but it does not remove points from valid blocks. A JSON-LD block with no schema.org context is ignored.

**The fix.** Put one JSON-LD block in the head and connect the nodes with stable `@id` values. Describe the organization once, the page entity, the questions the page answers, and the path from the home page.

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://example.com/#org",
      "name": "Example Inc",
      "url": "https://example.com/",
      "logo": "https://example.com/logo.png"
    },
    {
      "@type": "Product",
      "name": "Example Inventory",
      "description": "Stock and order software for bike shops.",
      "brand": { "@id": "https://example.com/#org" },
      "offers": { "@type": "Offer", "price": "49", "priceCurrency": "GBP" }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "Does Example work offline?",
          "acceptedAnswer": { "@type": "Answer", "text": "Yes. Changes sync when the connection returns." }
        }
      ]
    },
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://example.com/" },
        { "@type": "ListItem", "position": 2, "name": "Inventory", "item": "https://example.com/inventory" }
      ]
    }
  ]
}
</script>
```

The FAQ text must match the visible page. Marking up answers that a visitor cannot see is a trust and policy problem.

## 7. Semantic HTML — 12 points

**What it tests.** The H1 count, the heading sequence, the landmark elements and image alt coverage.

**Why an AI agent cares.** HTML is the map. One H1 names the page. Ordered headings show the structure. `main`, `nav`, `header` and `footer` separate the answer from the frame. Alt text makes images legible to a text model. Without them, a parser has to guess what matters.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| Exactly one H1 | 4 (two or more: 1; none: 0) |
| No skipped heading level with at least 2 headings | 3 (one skip: 1.5) |
| `main` landmark | 1.5 |
| `nav` landmark | 0.75 |
| `header` or `footer` landmark | 0.75 |
| At least 95% of visible images have an `alt` attribute | 2 |
| 80–94% have an `alt` attribute | 1 |

`role="main"`, `role="navigation"`, `role="banner"` and `role="contentinfo"` count as landmarks. Hidden images and `aria-hidden="true"` images are excluded. `alt=""` counts as present and marks the image as decorative.

**The fix.** Use one H1 that states the page answer. Step from h2 to h3 in order. Wrap the page in `header`, `nav` and `main`, and put the end matter in `footer`. Give every content image a short useful alt text.

```html
<header>
  <nav aria-label="Main"><a href="/">Home</a></nav>
</header>
<main>
  <h1>Inventory software for bike shops</h1>
  <p>Stock, orders and purchasing in one place.</p>
  <h2>How it works</h2>
  <img src="/sync.png" alt="Stock levels syncing from the shop till">
</main>
<footer>© Example Inc</footer>
```

## 8. Content extractability — 12 points

**What it tests.** The amount of readable text, the share of that text outside boilerplate, the shape of the paragraphs, and whether the content exists in the raw HTML.

**Why an AI agent cares.** Agents read HTML, and most do not run a full browser. A React shell with an empty `#root` is an empty page to those agents. A page that is 80% navigation and cookie text is expensive and noisy even when the answer is there.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| 1,200+ characters of readable text | 3 (600+: 2, 200+: 1) |
| Main text is 55%+ of visible text | 3 (35%+: 2, 20%+: 1) |
| 3+ paragraphs, average 8–150 words | 3 (2+ paragraphs, average up to 200: 1.5) |
| Content present without JavaScript | 3 |

Main text is the `<main>` content, then `<article>`, then the body with `nav`, `header`, `footer` and `aside` removed.

The JavaScript sub-score is the careful one:

- **With a renderer:** if raw HTML has under 400 characters and the rendered text is at least double, 0. If rendering adds more than 800 characters and doubles the text, 1.5. Otherwise 3.
- **Renderer failed:** 1.5, because the comparison was not verified.
- **No renderer:** an app shell with under 600 characters scores 0. A page with 600+ characters of static text scores 3. A page with little text but no shell signal scores 1.5.

**The fix.** Server-render or statically generate the answer. Keep the main content in `main`, not in a client-only root. Use short paragraphs. If the framework renders on the client, add SSG or a prerender step for public pages.

```tsx
// Next.js App Router: this HTML is in the first response, not after hydration.
export default async function Page() {
  const product = await getProduct();
  return (
    <main>
      <h1>{product.name}</h1>
      <p>{product.summary}</p>
      <h2>How it works</h2>
      <p>{product.howItWorks}</p>
    </main>
  );
}
```

To measure the browser view, pass a renderer:

```ts
import { auditSite } from '@agentready/core';
import { renderPage } from './your-headless-browser';

const report = await auditSite('example.com', {
  renderer: async (url) => renderPage(url),
});
```

## 9. Answer-engine signals — 12 points

**What it tests.** Title, meta description, canonical, Open Graph, language signal, FAQ-style Q&A blocks and question headings.

**Why an AI agent cares.** The title and description decide what the page claims to answer. The canonical says which URL is the real one. Open Graph gives a clean title, summary and image when the page is shared inside an AI answer or a chat. The language signal prevents the wrong language match. Q&A blocks match the shape of a user question.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| Title is 15–65 characters | 2 (other non-empty title: 1) |
| Meta description is 50–160 characters | 2 (other non-empty: 1) |
| Absolute canonical link | 2 (relative: 1) |
| `og:title`, `og:description` and `og:image` | 2 (two of three: 1) |
| `html lang` or at least one `hreflang` link | 1 |
| `FAQPage`/`QAPage` schema or 2+ `<details>` Q&A blocks | 2 |
| 2+ headings that end in a question mark | 1 |

**The fix.** Write a specific title and description. Add a self-referencing canonical and the three Open Graph tags. Put real questions with short answers in the body and mark them up as FAQPage. Keep the FAQ text identical to the visible text.

```html
<title>Inventory software for bike shops | Example</title>
<meta name="description" content="Track stock, orders and purchasing for independent bike shops. Works offline and syncs with your till. Plans from £49.">
<link rel="canonical" href="https://example.com/inventory">
<meta property="og:title" content="Inventory software for bike shops">
<meta property="og:description" content="Stock, orders and purchasing in one place.">
<meta property="og:image" content="https://example.com/og/inventory.png">

<section>
  <h2>Frequently asked questions</h2>
  <h3>Does Example work offline?</h3>
  <p>Yes. The mobile app queues changes and syncs when the connection returns.</p>
  <h3>Can I import my current stock list?</h3>
  <p>Yes. Upload a CSV and Example matches SKUs in under a minute.</p>
</section>
```

## 10. Machine interfaces — 6 points

**What it tests.** An OpenAPI description at `/openapi.json` or `/.well-known/openapi.json`, an RSS or Atom feed, an API link in the page, and a machine-readable discovery link.

**Why an AI agent cares.** An agent that can call an endpoint gets exact data. An agent that can read a feed gets changes without crawling. An API link and a discovery link are how the agent finds those interfaces in the first place.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| Valid OpenAPI with `openapi`/`swagger` and `paths` | 2 |
| OpenAPI-shaped JSON without those fields | 1 |
| Feed returns RSS or Atom | 2 (found but not a feed: 1) |
| Page contains an `/api` or `api.` or `/graphql` link | 1 |
| `Link: rel="api"` header or a JSON alternate link | 1 |

**The fix.** Publish an OpenAPI 3.1 file, a real RSS or Atom feed, and a link to both from the page. Add a JSON alternate or a `Link` header so a crawler can discover the interface without guessing URLs.

```yaml
openapi: 3.1.0
info:
  title: Example Inventory API
  version: 1.0.0
paths:
  /products:
    get:
      summary: List products
      responses:
        '200':
          description: A list of products
```

```html
<link rel="alternate" type="application/rss+xml" href="/feed.xml">
<link rel="alternate" type="application/json" href="/api">
```

## 11. Performance and safety basics — 6 points

**What it tests.** HTTPS, time to first byte, HTML weight, compression, security headers, and blocking overlays or noindex.

**Why an AI agent cares.** Agents have request budgets and timeouts. A slow or heavy page costs more to read and may not finish. HTTPS, HSTS and a content security policy make the page safer to trust. A full-screen cookie wall or newsletter modal hides the content from a text extractor. `noindex` and meta refresh tell the agent to stay away.

**How it is scored.**

| Signal | Points |
| --- | ---: |
| HTTPS | 1 |
| TTFB 1,000 ms or faster | 1 (2,500 ms or faster: 0.5) |
| HTML 500 KB or smaller | 1 (1 MB or smaller: 0.5) |
| `Content-Encoding` is br, gzip, zstd or deflate | 1 |
| At least 3 of the six security headers | 1 (at least 1: 0.5) |
| No overlay, no `noindex`, no meta refresh | 1 |

The six security headers are HSTS, CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `X-Frame-Options` (or CSP `frame-ancestors`). The overlay signal comes from dialog and consent markers such as `role="dialog"` with cookie, consent, newsletter or paywall classes, and known consent managers. Ordinary text that mentions cookies does not trigger it.

**The fix.** Compress HTML, keep the first response fast and small, and serve only over HTTPS. Add the headers at the edge. Do not block the content behind a modal.

```text
# Cloudflare Pages _headers
/*
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  X-Frame-Options: DENY
```

## Limitations

- The audit sees one page from one request. TTFB is a single sample, not a performance score.
- Without an injected renderer, the engine cannot prove what a browser would see. It reports the static text and flags app-shell pages; it does not run JavaScript itself.
- A cross-domain redirect stops the audit. That is deliberate: it prevents SSRF and crawling a site the owner did not ask for.
- The score measures readiness, not ranking. A site can pass every check and still lose a citation to a more specific page.
- The audit does not check `sitemap.xml` children beyond the first-level index. A sitemap index with stale child files can still pass if the index is fresh.
- `robots.txt` is respected for the audit bot, not for the AI bots themselves. A site can pass the crawler check and still be absent from an engine for other reasons.
