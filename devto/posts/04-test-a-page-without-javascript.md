---
title: "How to test whether a page works without JavaScript"
published: false
description: "Four curl commands answer the question most site owners skip: is my content in the HTML, or does it only appear after hydration? With the measured result from a production site and the failures that matter."
tags: javascript, webdev, http, html
# No cover image is shipped with this post. Publish without one, or upload your own before you publish.
canonical_url: https://codered-dot.github.io/income-engine/blog/how-to-check-ai-readability/
slug: test-a-page-without-javascript
---

Your page works in your browser. That proves your browser can run the JavaScript. It does not prove a crawler gets the content, because most crawlers do not run your JavaScript, and the ones that do run it with limits: no cookies, no session, a short timeout, and often no retry.

The test is not complicated. Four commands, one terminal, two minutes.

## 1. What comes back for a plain request

```bash
curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download} bytes %{time_starttransfer}s\n" https://example.com/
```

Read the four values:

- **Status.** Anything but 200 means the content is not coming. 403 and 429 are the two that stop a crawler dead.
- **Content type.** `text/html; charset=utf-8` is what you want. If an API or a proxy answers `application/json` for a page URL, you have a routing problem, not a content problem.
- **Size.** This is the number that exposes the shell. A marketing page with a paragraph of content is rarely under 20 KB of HTML.
- **Time to first byte.** Over one second is a risk on every fetch, not just a slow one.

## 2. Is there text, or only a mount point?

```bash
curl -s https://example.com/ | grep -c "<p"
curl -s https://example.com/ | sed 's/<[^>]*>//g' | wc -w
```

The first number is how many paragraphs the response contains. The second is roughly how many words of text remain once you strip the tags.

Zero paragraphs and 120 words is a shell: a header, a footer, a cookie notice and nothing else. The words your visitors read are being fetched by a second request that a crawler will not make.

## 3. Do the crawler's own files answer?

```bash
for path in robots.txt sitemap.xml llms.txt; do
  printf "%-12s %s\n" "$path" "$(curl -s -o /dev/null -w '%{http_code}' https://example.com/$path)"
done
```

Three 200s are not proof of a good site, but a 403 or a 404 on `sitemap.xml` is a concrete, fixable gap, and it is one an audit will charge you points for.

## 4. What happens when the client asks for Markdown

Some servers negotiate: send `Accept: text/markdown` and get Markdown back instead of HTML an agent has to parse.

```bash
curl -s -H "Accept: text/markdown" -o /tmp/page.md -w "%{http_code} %{content_type} %{size_download} bytes\n" https://example.com/
head -20 /tmp/page.md
```

On our sample run of `https://www.netlify.com/` (14 December 2026, 10:07 UTC) this returned `200`, `text/markdown; charset=utf-8`, 7,734 bytes, with real Markdown structure. That is worth 8 of 100 points in our scoring, and it is the cheapest way to make a page readable without parsing HTML at all.

If the server ignores the header and returns HTML, that is normal. It is one missing feature, not a failure. The failure is when the HTML has no text either.

## What a page that passes looks like

The same run, measured with our eleven checks:

| What was read | Value |
| --- | --- |
| Text in the raw HTML | 4,713 characters in 44 paragraphs |
| Share of text outside nav, header, footer, aside | 73% |
| Average paragraph length | 11 words |
| Images with `alt` | 69 of 69 |
| JavaScript dependency | none detected |
| HTML received | 197,936 bytes |

The check reported: "Content is present in the raw HTML. No headless comparison was needed." That is the sentence you want for your own site. It is also the reason the site scored 12 of 12 on extractability while a site with a beautiful React app and an empty shell scores 0.

## The five failures, ranked by cost

1. **The content is client-rendered and there is no server-rendered fallback.** Every crawler that does not execute JavaScript gets an empty page. Fix: server-render, or pre-render the important routes.
2. **A bot challenge or a WAF rule returns 403.** Fix: identify the agent and allow it, rather than allowing "browsers" only.
3. **A cookie wall covers the text in the DOM and the content is loaded after consent.** Fix: render the text in the initial response and gate only the cookie-requiring parts.
4. **The page is one big canvas or an image of text.** Fix: put the words in the markup and keep the visual as decoration.
5. **The HTML is technically readable but weighs 1.3 MB.** It parses, it costs time and money on every fetch. Fix: compress, and stop shipping the whole design system to a text page.

Only the last one is a performance problem. The first four are availability problems: the content does not exist for the reader that matters.

## Test your own page

The [guide to checking whether AI can read your site](https://codered-dot.github.io/income-engine/blog/how-to-check-ai-readability/) walks the same four steps with the interpretation for each number, and the free checker on that page runs the readable-text part in the browser without sending anything anywhere.

If you want the full eleven checks with the raw values and the fix order, that is the [audit](https://codered-dot.github.io/income-engine/blog/audit/): $149 for one site, up to ten pages, PDF within 24 hours of the site being reachable, plus a free re-check within 7 days.

*CodeRed Engineering. The measurements above are from a dated run of a public site; the raw values are on the sample report page.*
