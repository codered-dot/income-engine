A scored website report is a dated measurement of one site: a score out of 100, the raw value behind every check, and a fix list in the order to do the work. Without a date and the raw values it is a sales page, not a measurement.

Here is the anatomy, using the sample run of `https://www.netlify.com/` on 14 December 2026 at 10:07 UTC.

## The score and the request

The cover holds one number and the facts behind it.

- **94.5 of 100 points**, shown as 95, grade A.
- **HTTP 200**, 197,936 bytes of HTML, 11 requests, 22 ms to first byte, HTTPS yes.
- **The date of the run**, to the minute, in UTC.

A score without a date is not a measurement. The sample report page and the PDF both print the run they came from, so you can see when a number got old.

## The eleven checks, with points

Each check has a maximum. Together they make 100. The split is deliberate: the checks you can fix with a file are worth less than the checks that decide whether a machine can read you at all.

| Check | Points | 14 Dec score | What it proves |
| --- | --- | --- | --- |
| AI crawler access | 10 | 10 | The named agents may fetch the site |
| `llms.txt` | 10 | 8 | The file exists, has links, has the long version |
| MCP discovery | 6 | 6 | A server card answers with the fields a client needs |
| Markdown negotiation | 8 | 8 | `Accept: text/markdown` returns Markdown |
| Sitemap presence and freshness | 6 | 6 | URLs, a recent `lastmod`, a declared format |
| Structured data | 12 | 10 | JSON-LD parses and covers the core types |
| Semantic HTML | 12 | 12 | One `h1`, ordered headings, landmarks, alt text |
| Content extractability | 12 | 12 | The text is in the raw HTML |
| Answer-engine signals | 12 | 12 | Title, description, canonical, Open Graph, Q&A |
| Machine interfaces | 6 | 5 | OpenAPI, a feed, a discovery link |
| Performance and safety basics | 6 | 5.5 | HTTPS, TTFB, weight, compression, headers |


## Before and after: two dated runs of the same URL

The same home page was measured twice with the same eleven checks and the same weights: 12 December 2026 at 10:17 UTC, and 14 December 2026 at 10:07 UTC.

| What the report recorded | 12 Dec 2026 | 14 Dec 2026 |
| --- | --- | --- |
| Total points | 83.5 / 100 (shown as 84, grade B) | 94.5 / 100 (shown as 95, grade A) |
| Sitemap check | 0 / 6: "This page needs too many requests to audit. Try a smaller page." | 6 / 6: `sitemap-index.xml`, newest `lastmod` 2026-12-11 |
| Machine interfaces | 1 / 6: OpenAPI not found, no feed | 5 / 6: valid OpenAPI, feed at `/feed.xml` |
| Performance and safety | 4.5 / 6: TTFB 195 ms, no compression | 5.5 / 6: TTFB 22 ms, `br` compression |
| `llms.txt` | 8 / 10: 2,889 bytes, 27 links, no `/llms-full.txt` | 8 / 10: unchanged |
| Structured data | 10 / 12: 12 types, no `FAQPage` | 10 / 12: unchanged |
| The other six checks | Full marks in both runs | Full marks in both runs |

Eight of the eleven checks printed the same score in both reports. The 11-point move sits in three checks around the page: the HTML was 197,936 bytes in both runs and extractability scored 12 of 12 in both. The earlier sitemap line is a fetch refusal; we do not claim the site changed between dates, and the later report records what the second measurement saw.

## The raw value behind every finding

For each check, the report prints what was read and where.

- `llms.txt` was found at 2,889 bytes with 27 Markdown links, and `/llms-full.txt` was **not found**.
- The sitemap is a `sitemap-index.xml` with one child sitemap and a newest `lastmod` of 2026-12-11, three days old at the time of the run.
- The JSON-LD covers 12 schema.org types including `Organization`, `WebSite`, `BreadcrumbList` and `Offer`, and misses `FAQPage`.
- The page carries 4,713 characters in 44 paragraphs, 73% outside nav, header, footer and aside; 69 of 69 images have alt text.
- 2 of 6 security headers were present.

A finding with a file path, a header name or a byte count is a finding you can check yourself. "Improve your structured data" is not.

## The fix list, in order

A report that lists 30 problems is a report nobody finishes. Ours is ordered by points first, cost second. The four items from the 14 December run add up to the 5.5 points left:

1. **2 points, one file:** add `/llms-full.txt` next to the `llms.txt` that already exists.
2. **2 points, one block:** add `FAQPage` JSON-LD to a page that already shows questions and answers.
3. **1 point, one file and a link:** publish an OpenAPI description and a feed at discoverable paths, and link the API from the page.
4. **0.5 points, one header block:** add the four missing security headers (HSTS, CSP, nosniff, referrer policy); compression was already on.

Four items, 5.5 points, and none needs a redesign. Cheap points first, decisions last.

## The re-check and what could not be measured

A score is a claim; a second score is evidence. The re-check runs the same eleven checks within 7 days and prints both numbers with what moved and what did not. If a fix did nothing, it says so.

The last section is the one most reports leave out. On the 14 December run it is empty: all eleven checks returned a value. When it is not empty it names the check, the URL and the reason: a timeout, a 403, a login, a file over the fetch cap. A gap is printed as a gap, never counted as a pass.

## What a report should not contain

- **A ranking promise.** Nobody can promise a position in an AI answer. We do not.
- **A traffic claim.** "Sites like yours get 10x more traffic" is not a measurement.
- **A customer quote.** Ours has none, because we would have to invent one.

## How to do it with the free AI-readiness score

The [free AI-readiness score](https://freetools.codered-engine.workers.dev/score) runs five checks on one URL and returns a number out of 100 with one line of evidence per check. [AEO audit](/aeo-audit/) explains the four questions under the label, [a site health audit you can repeat](/site-health-audit-guide/) shows how to compare two runs, and [checking a page's AI readability in 60 seconds](/check-page-ai-readability-60-seconds/) is the single-page version. The deliverable is [piece by piece](/what-you-get/).

## FAQ

### What do I get for $149?

One PDF report for one site of up to ten pages: the score out of 100, the eleven checks with their points, the raw value behind every finding, a written `llms.txt`, the exact `robots.txt` lines, the fix list in order, and a re-check within 7 days. Payment is by card and the report is emailed within 24 hours of the site being reachable.

### Can I see a real report before paying?

Yes. [The sample report](/sample-report/) is a full run on a public site with every raw value, and [what you get](/what-you-get/) shows a crop of the PDF plus its sections. Nothing on either page is a mock.

### What is not in the report?

No ranking promise, no placement in an AI answer, no content writing, no fixes applied on your server, and no customer quotes. The report gives the lines and their place; the edit is yours.

If you want that report for your own site, [the audit is $149](/audit/) for one site of up to ten pages: one payment by card, the PDF with every check, raw value and fix in order within 24 hours of the site being reachable, and a free re-check within 7 days that prints both scores.
