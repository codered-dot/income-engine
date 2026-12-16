# AI-readiness audit: Netlify (public site sample)

Site: https://www.netlify.com/  
Measured: 2026-12-16  
Pages measured: 3  
Score: **90/100** (Grade A)

> Snapshot audit of saved public files. No ranking, traffic or AI citation is promised.

## Checks

| Part | Check | Score | Status | Evidence |
| --- | --- | ---: | --- | --- |
| Crawler access | AI crawlers allowed in robots.txt | 15/15 | pass | Allowed: GPTBot, ClaudeBot, PerplexityBot, Google-Extended. Blocked by Disallow: /: none. |
| llms.txt | llms.txt is published and useful | 10/10 | pass | 27 link(s); title present; blockquote summary present. |
| Agent interfaces | MCP endpoint or manifest is linked | 5/5 | pass | An MCP reference or endpoint was found in the saved HTML. |
| Agent interfaces | Markdown negotiation for agents | 5/5 | pass | Input records that Accept: text/markdown returns Markdown. |
| Agent interfaces | Machine interfaces are linked | 5/10 | partial | OpenAPI link: not found. RSS/Atom feed: found. |
| Sitemap | Sitemap exists, is listed in robots.txt and includes the measured pages | 10/10 | pass | 2757 URL(s) in sitemap.xml; robots.txt Sitemap line present; 0 measured page(s) missing. |
| Structured data | Valid JSON-LD names the business and page types | 15/15 | pass | 3 block(s), 0 invalid; valid types: Organization, WebSite, WebPage, BreadcrumbList, SoftwareApplication. |
| The page and its delivery | Semantic HTML landmarks are present | 10/10 | pass | <main> on 3/3 page(s); exactly one <h1> on 3/3; header/nav present; footer present. |
| The page and its delivery | Main content is in server-rendered text | 10/10 | pass | 7385 words and 291 paragraph(s) in the saved HTML across 3 page(s). |
| The page and its delivery | Direct answers for common questions | 5/5 | pass | A FAQ block, question heading or FAQPage markup was found. |
| The page and its delivery | Basic browser security headers are present | 0/5 | fail | None of the four checked headers were recorded. |

**Total:** 90/100 (Grade A); points lost: 10.

## Fix list in order

1. **Machine interfaces are linked** (-5 points): Link /openapi.json and an RSS or Atom feed from the site if agents or readers should use them.
2. **Basic browser security headers are present** (-5 points): Send Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy and X-Frame-Options on HTML responses.

## What was measured

- https://www.netlify.com/ — Where apps come to life | Netlify
- https://www.netlify.com/about/ — About Netlify
- https://www.netlify.com/pricing/ — Pricing and Plans | Netlify

## Limits

- This is a snapshot audit of saved public HTML, robots.txt, sitemap.xml and recorded headers, not a live ranking test.
- No ranking, traffic or AI citation is promised.
- Passing a check means the saved evidence met the rule on this date; it is not a guarantee about any AI product.
- Private pages and pages behind a login are out of scope.

Method: Eleven checks in six parts, weighted to 100 points. Every check prints the evidence it used.
