# AI-readiness audit: Northwind Dental Studio

Site: https://northwind-dental.example/  
Measured: 2026-12-16  
Pages measured: 2  
Score: **55.5/100** (Grade C)

> Snapshot audit of saved public files. No ranking, traffic or AI citation is promised.

## Checks

| Part | Check | Score | Status | Evidence |
| --- | --- | ---: | --- | --- |
| Crawler access | AI crawlers allowed in robots.txt | 7.5/15 | partial | Allowed: ClaudeBot, PerplexityBot. Blocked by Disallow: /: GPTBot, Google-Extended. |
| llms.txt | llms.txt is published and useful | 0/10 | fail | llms.txt was not captured or is not published at /llms.txt. |
| Agent interfaces | MCP endpoint or manifest is linked | 0/5 | fail | No MCP endpoint or manifest link found in the saved pages. |
| Agent interfaces | Markdown negotiation for agents | 0/5 | fail | Input records that Accept: text/markdown does not return Markdown. |
| Agent interfaces | Machine interfaces are linked | 0/10 | fail | OpenAPI link: not found. RSS/Atom feed: not found. |
| Sitemap | Sitemap exists, is listed in robots.txt and includes the measured pages | 10/10 | pass | 2 URL(s) in sitemap.xml; robots.txt Sitemap line present; 0 measured page(s) missing. |
| Structured data | Valid JSON-LD names the business and page types | 15/15 | pass | 1 block(s), 0 invalid; valid types: Organization, LocalBusiness, WebSite. |
| The page and its delivery | Semantic HTML landmarks are present | 10/10 | pass | <main> on 2/2 page(s); exactly one <h1> on 2/2; header/nav present; footer present. |
| The page and its delivery | Main content is in server-rendered text | 10/10 | pass | 472 words and 13 paragraph(s) in the saved HTML across 2 page(s). |
| The page and its delivery | Direct answers for common questions | 0/5 | fail | No FAQ block, question heading or FAQPage markup found. |
| The page and its delivery | Basic browser security headers are present | 3/5 | partial | Present: x-content-type-options, referrer-policy, x-frame-options. Missing: content-security-policy. |

**Total:** 55.5/100 (Grade C); points lost: 44.5.

## Fix list in order

1. **llms.txt is published and useful** (-10 points): Publish /llms.txt with an H1 site name, a one-line blockquote summary and sections that link the pages you want assistants to read.
2. **Machine interfaces are linked** (-10 points): Link /openapi.json and an RSS or Atom feed from the site if agents or readers should use them.
3. **AI crawlers allowed in robots.txt** (-7.5 points): Remove the blanket Disallow: / rules for GPTBot, Google-Extended and add explicit Allow: / groups for the AI crawlers you want to read the site.
4. **MCP endpoint or manifest is linked** (-5 points): Optional: publish /mcp or link an MCP manifest if you want assistants to call tools on the site.
5. **Markdown negotiation for agents** (-5 points): Return text/markdown (or link a Markdown copy) for agents that ask for it with Accept: text/markdown.
6. **Direct answers for common questions** (-5 points): Add a short FAQ with real questions and answers in visible HTML; add FAQPage JSON-LD only when the same Q&A is on the page.
7. **Basic browser security headers are present** (-2 points): Send Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy and X-Frame-Options on HTML responses.

## What was measured

- https://northwind-dental.example/ — Family dental care in Leeds
- https://northwind-dental.example/services/ — Dental check-ups and hygiene appointments

## Limits

- This is a snapshot audit of saved public HTML, robots.txt, sitemap.xml and recorded headers, not a live ranking test.
- No ranking, traffic or AI citation is promised.
- Passing a check means the saved evidence met the rule on this date; it is not a guarantee about any AI product.
- Private pages and pages behind a login are out of scope.

Method: Eleven checks in six parts, weighted to 100 points. Every check prints the evidence it used.
