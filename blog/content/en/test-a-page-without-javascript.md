To test whether a page works without JavaScript, fetch it with a plain HTTP client and look for your text in the response. If the words are not in the HTML that comes back, most AI crawlers cannot read them.

Your page working in your browser proves your browser can run the JavaScript. It does not prove a crawler gets the content, because most crawlers read the response as it arrives and the ones that render do it with limits: no cookies, a short timeout and often no retry.

## 1. What comes back for a plain request

```bash
curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download} bytes %{time_starttransfer}s\n" https://example.com/
```

Read the four values:

- **Status.** Anything but 200 means the content is not coming. 403 and 429 stop a crawler.
- **Content type.** `text/html; charset=utf-8` is what you want. An API or proxy that answers `application/json` for a page URL is a routing problem, not a content problem.
- **Size.** A marketing page with a paragraph of content is rarely under 20 KB of HTML. A tiny response with a script tag is the shell.
- **Time to first byte.** Over one second is a risk on every fetch, not just a slow one.

## 2. Is there text, or only a mount point?

```bash
curl -s https://example.com/ | grep -c "<p"
curl -s https://example.com/ | sed 's/<[^>]*>//g' | wc -w
```

The first number is how many paragraphs the response contains. The second is roughly how many words remain once you strip the tags.

Zero paragraphs and 120 words is a shell: a header, a footer, a cookie notice and nothing else. The words your visitors read are being fetched by a second request that a crawler will not make.

## 3. Do the crawler's own files answer?

```bash
for path in robots.txt sitemap.xml llms.txt; do
  printf "%-12s %s\n" "$path" "$(curl -s -o /dev/null -w '%{http_code}' https://example.com/$path)"
done
```

Three 200s are not proof of a good site, but a 403 or 404 on `sitemap.xml` is a concrete, fixable gap, and an audit charges you points for it.

## 4. What happens when the client asks for Markdown

Some servers negotiate: send `Accept: text/markdown` and get Markdown back instead of HTML an agent has to parse.

```bash
curl -s -H "Accept: text/markdown" -o /tmp/page.md -w "%{http_code} %{content_type} %{size_download} bytes\n" https://example.com/
head -20 /tmp/page.md
```

On the 14 December 2026 run of `https://www.netlify.com/` this returned 200, `text/markdown; charset=utf-8`, 7,734 bytes, with real Markdown structure. That check is worth 8 of 100 points in our scoring, and it is the cheapest way to make a page readable without parsing HTML. If the server ignores the header and returns HTML, that is normal: one missing feature, not a failure. The failure is when the HTML has no text either.

## Before and after: what a passing page looks like

The same home page was measured on 12 December 2026 at 10:17 UTC and 14 December 2026 at 10:07 UTC with the same eleven checks. The values that answer the JavaScript question did not move:

| What was read | 12 Dec 2026 | 14 Dec 2026 |
| --- | --- | --- |
| HTML received | 197,936 bytes | 197,936 bytes |
| Text in the raw HTML | 4,713 characters in 44 paragraphs | 4,713 characters in 44 paragraphs |
| Share outside nav, header, footer, aside | 73% | 73% |
| Images with `alt` | 69 of 69 | 69 of 69 |
| Content extractability score | 12 / 12 | 12 / 12 |
| Time to first byte | 195 ms | 22 ms |
| Compression | none | `br` |
| Total points | 83.5 / 100 | 94.5 / 100 |

This is what a page that passes the no-JavaScript test looks like in numbers: the text was in the raw HTML in both runs, so the extractability check gave 12 of 12 both times. The before-and-after move on this URL was in the transport and machine files around it (sitemap 0 to 6, machine interfaces 1 to 5, performance 4.5 to 5.5), not in hydration. A page that fails the test would print 0 paragraphs and almost no words in step 2, and would score 0 on extractability no matter how good the other ten checks are.

## The five failures, ranked by cost

1. **The content is client-rendered and there is no server-rendered fallback.** Every crawler that does not run JavaScript gets an empty page. Fix: server-render, or pre-render the important routes.
2. **A bot challenge or a WAF rule returns 403.** Fix: identify the agent and allow it, rather than allowing "browsers" only.
3. **A cookie wall loads the text after consent.** Fix: render the text in the initial response and gate only the cookie-requiring parts.
4. **The page is one big canvas or an image of text.** Fix: put the words in the markup and keep the visual as decoration.
5. **The HTML is readable but weighs 1.3 MB.** Fix: compress, and stop shipping the whole design system to a text page.

Only the last one is a performance problem. The first four are availability problems: the content does not exist for the reader that matters.

## How to do it with the AI readability checker

The [AI readability checker](https://freetools.codered-engine.workers.dev/tools/ai-readability-checker) shows the text one fetch returns from a page, and the [guide to checking whether AI can read a site](/how-to-check-ai-readability/) walks through the same four commands with the interpretation for each number. Two related causes: [why an AI agent sees a different page than your browser](/why-ai-agent-sees-different-page/) and [how to make a JavaScript app readable by AI crawlers](/spa-readable-by-ai-crawlers/).

## FAQ

### Do AI crawlers run JavaScript?

Most read the raw HTML. Some can render a page, but they do it with limits: no cookies, no session, a short timeout and often no retry. If the text only exists after hydration, do not assume a crawler will wait for it.

### How long does the test take?

Two minutes with the four commands above. Paste the URL into a plain client, count the paragraphs, check the three files and ask for Markdown. The numbers tell you whether the problem is content, access or routing.

### What does the $149 audit add over curl?

The commands tell you whether the page is readable. The audit runs all eleven checks on up to ten pages, prints the raw value behind every finding, writes the `llms.txt` and the exact `robots.txt` lines for your site, and puts the fixes in order.

If you want a person to run the eleven checks on one site and send the written result, [the audit is $149](/audit/): up to ten pages, card payment, the PDF report with every raw value and the fix list in order within 24 hours of the site being reachable, plus a free re-check within 7 days.
