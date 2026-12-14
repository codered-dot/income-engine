A site is readable by AI when three things are true: a crawler may fetch it, the text it needs is in the HTML the server sends, and the files that explain the site sit where a client expects them. Four plain requests test all three: `GET /robots.txt`, `GET /llms.txt`, `GET /sitemap.xml`, and `GET /`. Whatever the last one returns is the text every client that does not run JavaScript can see.

Below are the eleven checks a full audit runs, what each failure costs, and the exact fix. Order matters: a blocked crawler makes every later fix worth nothing.

## What a crawler actually does with your page

An AI crawler is a plain HTTP client until proven otherwise. It reads the status code, the `content-type` header, the body, and the files at the well-known paths. It does not fill in a cookie wall, and it does not wait for a single-page app to hydrate. Two standards cover most of this: [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html) defines how robots.txt is honoured, and [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html) defines the headers a server may use, including content negotiation.

## The eleven checks, and what each one costs

| # | Check | What a failure costs you | The fix |
| --- | --- | --- | --- |
| 1 | robots.txt access | A blocked crawler never requests the page, so nothing on it can be cited. | Name the AI crawlers and allow them. |
| 2 | llms.txt | An agent arrives without context and picks the wrong page, or none. | Publish a curated list at `/llms.txt`. |
| 3 | MCP endpoint | An agent that could act must scrape HTML, and most will not. | Publish or document a machine endpoint. |
| 4 | Markdown negotiation | The client re-parses HTML; tables and code lose their structure. | Serve `text/markdown` when asked. |
| 5 | Machine interfaces | A task stops at "read" because no endpoint can complete an action. | Publish an API and an OpenAPI file. |
| 6 | XML sitemap | New pages are found late, and the crawler must guess what exists. | Publish `sitemap.xml`, list it in robots.txt. |
| 7 | JSON-LD | The parser gets text but not the entity, author or price behind it. | Add JSON-LD that matches the page. |
| 8 | Semantic HTML | Landmarks and heading order are lost, so a summary flattens the page. | Use `main`, `nav`, `h1` to `h3`, real lists. |
| 9 | Words in the raw HTML | Client-rendered text is invisible to a fetch without scripts. | Render the main text on the server. |
| 10 | Title and description | A result list shows a truncated or generic title and the page is skipped. | Write one unique title and description per page. |
| 11 | Security headers | A cautious integrator can refuse to embed the page. | Send CSP, HSTS, nosniff, a referrer policy. |

## robots.txt: the six rules that decide whether the page is fetched

robots.txt is not a suggestion. A crawler that finds a matching `Disallow` for its own user agent stops. Six agents cover most AI traffic: GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot and ChatGPT-User. OpenAI documents its crawlers on [platform.openai.com/docs/bots](https://platform.openai.com/docs/bots), and Google lists Google-Extended among its [common crawlers](https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers).

```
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

User-agent: ChatGPT-User
Allow: /
```

Two mistakes are common. A wildcard group with `Disallow: /` blocks every agent without its own group, and a bot-protection rule at the edge returns 403 to a crawler that robots.txt allows. Check the response code, not only the file. The step-by-step version is in [how to check AI crawler access](/how-to-check-ai-crawler-access/).

## llms.txt: a proposal, not a standard

[llmstxt.org](https://llmstxt.org/) calls llms.txt "a proposal to standardise on using an `/llms.txt` file" and names Jeremy Howard as its author; the page is dated September 2024. It is not a standards document and no crawler is obliged to read it. Treat it as a cheap way to name the twenty pages that matter, not as a switch that turns on citations.

Format: an H1 with the site name, a blockquote summary, then lists of links with a note after each one.

```text
# Example Ltd

> Billing software for small manufacturers. Docs, pricing and status in one place.

## Start

- [Docs](https://example.com/docs): install, configure, first invoice.
- [Pricing](https://example.com/pricing): plans and limits.
- [Status](https://example.com/status): current service state.
```

Serve it as `text/plain; charset=utf-8` at the root, and re-check it when pages move. The format rules and the common mistakes are in the [llms.txt guide](/llms-txt-guide/).

## The page itself: what a fetch with no script returns

Fetch your home page with `curl` and read it. If the body is a shell that needs JavaScript, an agent sees a title and nothing else. The fix is server rendering or pre-rendering for the main text, the headings and the links you want quoted. Markup should carry meaning: one `h1`, one `h2` per section, lists as lists, links as links.

Two details. The title element and the meta description are what a result list shows, so make them specific. And the words must be in the markup, not in an image of a paragraph.

## Sitemap, JSON-LD and headers

A sitemap lists the URLs you are willing to have crawled. Keep it under 50,000 URLs and 50 MB, list only canonical URLs, and put the `Sitemap:` line in robots.txt. [Sitemap hygiene](/sitemap-hygiene/) covers the checks that catch a stale file.

JSON-LD is the structured form of the same facts. Use `Organization` on the home page and `Article` or `FAQPage` where they apply, and keep every value identical to the visible page. [JSON-LD 1.1](https://www.w3.org/TR/json-ld11/) is the format; a validator is the test.

Security headers do not change how a page is ranked or summarised. They matter when something has to embed or call your site: `Content-Security-Policy` with `frame-ancestors`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff` and `Referrer-Policy` are the four that appear in most reports. The [MDN page on CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy) is the reference.

## How to do it with the free AI-readiness score

You do not have to run four requests by hand. The [free AI-readiness score](https://freetools.codered-engine.workers.dev/score) takes one URL, fetches the home page, robots.txt, llms.txt, llms-full.txt and sitemap.xml, and returns a score out of 100 with one line of evidence per check. It covers five of the eleven checks above: AI crawler rules, llms.txt, sitemap, JSON-LD and security headers. The crawler check carries the six agent rules at ten points each, so one blocked agent shows up as a named line, not a mystery.

The free result stops at the score. For the full evidence, the checks the free tool does not run (MCP, markdown negotiation, semantic HTML, the words in the raw HTML), and the fixes ordered by how much they gain, that is the [$149 audit of one site](https://hire.codered-engine.workers.dev/): eleven checks in six parts, a scored report, a finished llms.txt, the exact robots.txt lines and a re-check within 7 days. Read a [complete sample report](https://hire.codered-engine.workers.dev/sample/) first, or take the free number and fix the first two rows yourself.

## What the free number cannot tell you

A score measures five files, once. It does not know your traffic or which pages a model quotes. A site can score 100 and stay invisible because nothing on it answers a question anyone asks. Use the number to find broken plumbing, then read your own pages as a stranger would. Before you buy an audit, read [what an AEO audit checks](/aeo-audit/).

## FAQ

### Is llms.txt required for AI search?

No. It is a proposal at llmstxt.org. robots.txt and a readable HTML page decide whether a crawler can use the site.

### Do AI crawlers run JavaScript?

Some render pages and some do not, and no vendor guarantees it for every agent. Fetch the page with a plain client and read the text. If the answer is not there, render it on the server.

### What score should a site aim for?

There is no industry threshold. The free score averages five file checks, so a high number means the files are in place, not that a model will cite the page. Fix the failing rows first and re-check after the deploy.
