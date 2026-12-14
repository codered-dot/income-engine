---
title: "What a scored website report contains, section by section"
published: false
description: "Ten checks are not a report. A report names the points, the raw value behind each finding, the fix in order and what it could not measure. Here is the anatomy of one, with the numbers from a real run of a public site."
tags: webdev, seo, ai, tools
# No cover image is shipped with this post. Publish without one, or upload your own before you publish.
canonical_url: https://codered-dot.github.io/income-engine/blog/what-you-get/
slug: what-a-scored-report-contains
---

Most "audits" are a list of ten green ticks and a PDF that could have been generated without visiting your site. The difference between that and a report you can act on is not the number of checks. It is whether every line can be traced back to a byte the auditor received.

Here is the anatomy of the report we deliver, part by part, with the numbers from the run we publish as our sample: `https://www.netlify.com/`, measured on 14 December 2026 at 10:07 UTC.

## Part 0: the score and the request

The cover holds one number and the facts behind it.

- **94.5 of 100 points**, rounded to 95, grade A.
- **HTTP 200**, 197,936 bytes of HTML, 11 requests, 22 ms to first byte, HTTPS yes.
- **The date of the run**, to the minute, in UTC.

The date matters more than people expect. A score without a date is not a measurement, it is an opinion. Our sample report page and the PDF both print the run they came from, so you can see when a number got old.

## Part 1: the eleven checks, with points

Each check has a maximum. Together they make 100. The split is deliberate: the checks you can fix with a file are worth less than the checks that decide whether a machine can read you at all.

| Check | Points | What it proves |
| --- | --- | --- |
| AI crawler access | 10 | The named agents may fetch the site |
| `llms.txt` | 10 | The file exists, has links, has the long version |
| MCP discovery | 6 | A server card answers with the fields a client needs |
| Markdown negotiation | 8 | `Accept: text/markdown` returns Markdown |
| Sitemap presence and freshness | 6 | URLs, a recent `lastmod`, a declared format |
| Structured data | 12 | JSON-LD parses and covers the core types |
| Semantic HTML | 12 | One `h1`, ordered headings, landmarks, alt text |
| Content extractability | 12 | The text is in the raw HTML |
| Answer-engine signals | 12 | Title, description, canonical, Open Graph, Q&A |
| Machine interfaces | 6 | OpenAPI, a feed, a discovery link |
| Performance and safety | 6 | HTTPS, TTFB, weight, compression, headers |

On the sample run the eleven checks produced: 10, 8, 6, 8, 6, 10, 12, 12, 12, 5 and 5.5. And there is the first thing a list of ticks hides: four of those are not full marks, and each one has a reason.

## Part 2: the raw value behind every finding

This is the part that makes a report worth paying for. For each check, the report prints what was read and where.

- `llms.txt` was found at 2,889 bytes with 27 Markdown links and 2,886 characters, and `/llms-full.txt` was **not found**.
- The sitemap is a `sitemap-index.xml` with one child sitemap and a newest `lastmod` of 2026-12-11, three days old at the time of the run.
- The JSON-LD covers 12 schema.org types including `Organization`, `WebSite`, `BreadcrumbList` and `Offer` — and misses `FAQPage`.
- The page carries 4,713 characters of readable text in 44 paragraphs, 73% of it outside nav, header, footer and aside, and 69 of 69 images have an `alt` attribute.
- 2 of 6 security headers were present.

A finding with a file path, a header name or a byte count is a finding you can check yourself. "Improve your structured data" is not.

## Part 3: the fix list, in order

A report that lists 30 problems is a report nobody finishes. Ours is ordered by points first, cost second. The four items from the sample run, in the order the PDF prints them:

1. **2 points, one file:** add `/llms-full.txt` next to the `llms.txt` that already exists.
2. **2 points, one block:** add `FAQPage` JSON-LD to a page that already shows questions and answers.
3. **1 point, one file:** publish an OpenAPI description and a feed, and link both from the page.
4. **0.5 points, one header block:** HSTS, CSP, `X-Content-Type-Options`, a referrer policy, and compression.

Four items, 5.5 points, and none of them needs a redesign. That is what "fixes in order" means in practice: the cheap points first, the decisions last.

## Part 4: the re-check

A score is a claim; a second score is evidence. The re-check runs the same eleven checks within 7 days and prints both numbers with what moved and what did not. If a fix did nothing, it says so. That is more useful than the first report.

## Part 5: what could not be measured

The section most reports leave out. On this run it is empty: all eleven checks returned a value. It is still printed, and when it is not empty it names the check, the URL and the reason — a timeout, a 403, a page behind a login, a file larger than the fetch cap.

A gap printed as a gap is the difference between a report and a sales page. The rule we hold to: a check that returns nothing is never counted as a pass.

## What a report should not contain

- **A ranking promise.** Nobody can promise a position in an AI answer. We do not.
- **A traffic claim.** "Sites like yours get 10x more traffic" is not a measurement.
- **A customer quote.** Ours has none, because we would have to invent one.
- **A reference number.** There is no order number; the card receipt is the record.

## See the whole thing before you pay

The deliverable is public, piece by piece: the five parts of the PDF, a real crop of page 2, the `llms.txt` with its line count and hash, the exact `robots.txt` lines, and how the fix list is ordered — [what you get for $149](https://codered-dot.github.io/income-engine/blog/what-you-get/). The full run behind every number above is [the sample report](https://codered-dot.github.io/income-engine/blog/sample-report/).

If you want that report for your own site: one site, up to ten pages, PDF within 24 hours of the site being reachable, and the re-check within 7 days costs nothing. [The audit is $149](https://codered-dot.github.io/income-engine/blog/audit/).

*CodeRed Engineering. The run is dated 14 December 2026 and the raw JSON is linked from the sample report.*
