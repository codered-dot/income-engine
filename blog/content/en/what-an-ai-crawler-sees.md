An AI crawler gets a status line, a few headers and the raw HTML; it does not get the page your browser paints. If your words appear only after JavaScript runs, the crawler receives the title and an empty shell, and nothing else on your site can make up for that.

## What arrives in one request

A named AI crawler normally sends a plain GET with no cookies and no stored state. What comes back is short enough to list:

- **A status code.** A 200 with HTML is the good case. A 403 or a challenge page is the end of the story: nothing after it matters.
- **The headers.** `Content-Type` says what arrived. `Content-Encoding` says whether it was compressed. Security headers do not block a parser, but a missing set is one of the signals our checks score.
- **The raw HTML.** Not the DOM. If your product text lives in a client-side component and the server sends an empty shell, the crawler reads a shell.
- **Separate files, if it asks for them:** `robots.txt` before it starts, then often `sitemap.xml`, `llms.txt` and a feed.

No scroll events, no hover states, no cookie banner interaction.

## What one real run received

On 14 December 2026 at 10:07 UTC our engine measured `https://www.netlify.com/` with the same eleven checks we sell as an audit. The part that answers this question:

| What was measured | Value |
| --- | --- |
| HTTP status | 200 |
| HTML received | 197,936 bytes (193.3 KB) |
| Time to first byte | 22 ms |
| Readable text in the raw HTML | 4,713 characters in 44 paragraphs |
| Share of text outside nav, header, footer, aside | 73% |
| Images with an `alt` attribute | 69 of 69 |
| Headings | one `h1`, in order |
| Markdown requested with `Accept: text/markdown` | 200, `text/markdown; charset=utf-8`, 7,734 bytes |
| Compression | br |

The site scored 12 of 12 on content extractability, 12 of 12 on semantic HTML, 12 of 12 on answer signals, and 8 of 8 on Markdown negotiation. The reason is boring: the text was already in the response. The site is not a customer, did not pay, and did not ask for the run. The whole run is public on [the sample report](/sample-report/), with every raw value and the four fixes it produced.

## Before and after: the same site, two dated runs

The same URL was measured twice with the same eleven checks and the same 100-point weights. The earlier run is the PDF of 12 December 2026 at 10:17 UTC; the later one is the sample report of 14 December 2026 at 10:07 UTC.

| Check | 12 Dec | 14 Dec |
| --- | --- | --- |
| AI crawler access | 10 | 10 |
| `llms.txt` | 8 | 8 |
| MCP discovery | 6 | 6 |
| Markdown negotiation | 8 | 8 |
| Sitemap presence and freshness | 0 | 6 |
| Structured data | 10 | 10 |
| Semantic HTML | 12 | 12 |
| Content extractability | 12 | 12 |
| Answer-engine signals | 12 | 12 |
| Machine interfaces | 1 | 5 |
| Performance and safety basics | 4.5 | 5.5 |
| **Total points** | **83.5** | **94.5** |

Eight of the eleven checks were identical in both runs, including every check that reads the page itself. The HTML was 197,936 bytes in both. What moved was around the page: the sitemap check went from 0 to 6, machine interfaces from 1 to 5, and performance from 4.5 to 5.5 as time to first byte fell from 195 ms to 22 ms and compression appeared. The earlier sitemap result carried the message "This page needs too many requests to audit. Try a smaller page." We do not claim the site changed between the dates; a dated report records what the second run received, and that is the point of a re-check.

## The three commands that show your own gaps

You do not need a scanner to answer the first question. Open a terminal.

```bash
# 1. Can a plain client get the page?
curl -s -o /dev/null -w "%{http_code} %{size_download} bytes\n" https://example.com/

# 2. Is there text in the response, or only a script tag?
curl -s https://example.com/ | grep -c "<p"

# 3. What do the headers say about type and compression?
curl -sI https://example.com/ | grep -iE "content-type|content-encoding|strict-transport|content-security"
```

Read the numbers:

- **0 paragraphs and a small body** means the crawler gets a shell. Your visitors see content; the crawler does not.
- **A 403 or a challenge page** means the request never reached your content. That is a different problem, and no amount of markup fixes it.
- **`content-type: text/html` and no compression** is fine, but it costs bytes on every fetch. 193.3 KB uncompressed is the same page at a fraction of the transfer once brotli is on.

## How to do it with the AI readability checker

The [AI readability checker](https://freetools.codered-engine.workers.dev/tools/ai-readability-checker) shows the text a fetch returns from one page, without sending the page anywhere. It covers the readable-text part of this article. The full list of checks and what each failure costs is in [how to check whether AI can read your website](/how-to-check-ai-readability/), and the fetch-level picture is in [how to make your site readable by AI agents](/make-site-readable-by-ai-agents/). If two clients see different bytes for the same URL, [why an AI agent sees a different page than your browser](/why-ai-agent-sees-different-page/) names the usual causes.

## FAQ

### Can I see what an AI crawler sees without paying?

Yes. `curl` is the same HTTP client a crawler uses for the first request. Fetch your home page, count the paragraphs and strip the tags. If the words are there, a non-rendering crawler can read them.

### Does a crawler need JavaScript to read my site?

It should not have to. The main text, headings and links belong in the HTML the server sends. Some crawlers can render a page, but they do it with limits: no cookies, a short timeout and often no retry. Do not make your content depend on that.

### Will a crawler-friendly page make ChatGPT cite me?

No one can promise that. You control whether the page can be fetched, read and trusted. You do not control which page a model quotes in a given answer, and we do not sell placement.

If you want the same eleven checks run on your own site, with the raw values behind every finding and the fixes in order, [the audit is $149](/audit/) for one site of up to ten pages. You pay by card; the PDF report, a written `llms.txt` and the exact `robots.txt` lines arrive within 24 hours of your site being reachable, and the re-check within 7 days is free.
