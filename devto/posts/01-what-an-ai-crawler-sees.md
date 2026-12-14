---
title: "What an AI crawler actually sees when it fetches your page"
published: false
description: "A crawler does not see your site the way a browser does. Here is the exact list of things it receives, what our engine measured on a public site, and the three commands that show you your own gaps."
tags: ai, webdev, html, seo
# No cover image is shipped with this post. Publish without one, or upload your own before you publish.
canonical_url: https://codered-dot.github.io/income-engine/blog/sample-report/
slug: what-an-ai-crawler-sees
---

A crawler does not get your page. It gets a response: a status line, some headers, and a body of bytes. Everything an assistant can say about your site has to survive that trip. Anything that only exists after your JavaScript runs has to be rendered, by a machine that may not run it.

That is the whole question behind "AI readiness". Not ranking. Not keywords. Whether the bytes your server sends contain the sentence the assistant needs.

## What arrives in one request

When a named AI crawler fetches a page, it normally sends a plain GET with no cookies and no stored state. What comes back:

- **A status code.** A 200 with HTML is the good case. A 403 is the end of the story: nothing after it matters.
- **The headers.** `Content-Type` tells the crawler what it got. `Content-Encoding: br` tells it the body is compressed. Security headers do not block a parser, but a missing set is one of the signals we score.
- **The raw HTML.** Not the DOM. If your product text lives in a client-side component and the server sends an empty shell, the crawler reads a shell.
- **Separate files, if it asks for them:** `robots.txt` before it starts, and often `sitemap.xml`, `llms.txt` and a feed.

Nothing else. No scroll events, no hover states, no cookie banner interaction.

## What one real run looked like

On 14 December 2026 our engine measured `https://www.netlify.com/` with the same eleven checks we sell as an audit. The subset that answers this question:

| What was measured | Value |
| --- | --- |
| HTTP status | 200 |
| HTML received | 197,936 bytes (193.3 KB) |
| Time to first byte | 22 ms |
| Readable text in the raw HTML | 4,713 characters in 44 paragraphs |
| Share of text outside nav, header, footer, aside | 73% |
| Images with an `alt` attribute | 69 of 69 |
| Headings | one `h1`, in order |
| Compression | brotli |

That site scored 12 of 12 on content extractability, and the reason is boring: the text was in the response. Our check says so in one line, "Content is present in the raw HTML. No headless comparison was needed." Eleven checks and 100 points in total; that one check is worth 12.

The full run is public, with every raw value and the four fixes it produced: [the sample report](https://codered-dot.github.io/income-engine/blog/sample-report/). The site is not a customer, did not pay, and did not ask for the run.

## The three commands that show your own gaps

You do not need a scanner to answer the first question. Open a terminal.

```bash
# 1. Can a plain client even get the page?
curl -s -o /dev/null -w "%{http_code} %{size_download} bytes\n" https://example.com/

# 2. Is there text in the response, or only a script tag?
curl -s https://example.com/ | grep -c "<p"

# 3. What do the headers say about type and compression?
curl -sI https://example.com/ | grep -iE "content-type|content-encoding|strict-transport|content-security"
```

Read the numbers:

- **0 paragraphs and a small body** means the crawler gets a shell. Your visitors see content; the crawler does not.
- **A 403 or a challenge page** means the request never reached your content. That is a different problem, and no amount of markup fixes it.
- **`content-type: text/html` and no compression** is fine, but it costs bytes on every fetch. 193 KB uncompressed is roughly 40 KB with brotli.

## The mistake that costs the most

The expensive mistake is not missing `llms.txt` or a missing schema type. It is shipping a page whose text only appears after hydration. It is invisible in a browser, it passes your own manual check, and it fails every crawler that does not render.

The second most expensive: no `h1`, or three of them, or a heading order that jumps from `h1` to `h4` because the design system said so. A parser can recover, but the recovered outline is not the one you meant.

The cheap fixes are real. On this run, 2 of the 100 points were waiting in a single file: `/llms-full.txt` next to the `/llms.txt` that already existed (2,889 bytes, 27 Markdown links). Another 1 point was a machine-readable interface the site half had: an OpenAPI description and a feed, with no link from the page.

## What this does not tell you

It does not tell you whether an assistant will cite you. Nobody can promise that, and we do not sell it. It tells you whether the assistant *can* read the page at all, and which of the eleven checks is costing you points. Everything after that is your content and your reputation.

If you want the numbers for your own site first, the free check runs in the browser, with no sign-in: [how to check whether AI can read your website](https://codered-dot.github.io/income-engine/blog/how-to-check-ai-readability/). If you want the full report with the raw values and the fixes in order, that is the [audit](https://codered-dot.github.io/income-engine/blog/audit/): one site, up to ten pages, $149.

*CodeRed Engineering publishes these measurements. Every number above comes from a run we can point at, and every run carries its date.*
