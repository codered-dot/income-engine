When an AI agent fails on a page, the cause is almost always one of five things: the crawler is blocked, the text arrives after JavaScript, the URL does not answer `200`, the content sits behind an interaction, or the markup hides the text from a parser. None of these is exotic. All of them are visible from the response, if you look at the response instead of the browser.

## Start with the response, not the page

Your browser is a bad test client. It has cookies, a referrer, a warm cache and a JavaScript engine. A crawler has none of that by default. Fetch the page the way a crawler does:

```bash
curl -sS -o /tmp/page.html -D /tmp/headers.txt \
  -A 'Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)' \
  https://example.com/article

head -20 /tmp/headers.txt
wc -c /tmp/page.html
grep -c '<p' /tmp/page.html
```

Read four values: the status code, the `Content-Type`, the body size and the number of paragraphs. A `200` with a large body and no paragraphs points at rendering. A `403` points at access. A `200` with a small body points at a redirect, a soft error page or a client-side shell. Each one has a different fix.

## Cause 1: the crawler is blocked

The page loads in your browser and returns `403`, `429` or a challenge page to `curl`. Common sources:

- A WAF or bot-management rule that scores requests by fingerprint and blocks anything without a browser-like header set.
- A rate limit counted per IP, tripped by a crawler that fetches a sitemap and then many pages.
- A geo rule that blocks the region where the crawler's egress sits.
- A `robots.txt` rule that names the crawler and disallows it. This does not cause the `403`, but it does stop well-behaved clients before the request.

Confirm the cause by testing the same URL with two user agents and from two networks. If the answer changes with the user agent, the rule matches on headers. If it changes with the network, the rule matches on IP. Fix it with an explicit exception for the crawler, or by serving the same content to every client.

## Cause 2: the text arrives after JavaScript

This is the most common failure on modern sites. The HTML response contains a shell, a script bundle and a JSON payload, and the article appears only after the client renders it.

```bash
curl -sS https://example.com/article | grep -c 'The sentence you expect'
```

Zero matches means the text is not in the response. Some AI clients execute JavaScript, but many do not, and the ones that do run with a time limit and a headless browser that fails more often than a real one. Do not plan around it.

Three fixes, in order of durability:

1. **Render on the server.** Server-side rendering or static generation puts the text in the first response. This is the fix that keeps working.
2. **Render at the edge.** A Worker or edge function can return a pre-rendered HTML version to clients that do not run scripts. Useful when the app cannot change quickly.
3. **Pre-render a static copy.** Build an HTML snapshot at deploy time and serve it to crawlers. It works, but it drifts unless the build runs on every content change.

Also check lazy loading. An image with `loading="lazy"` is fine; a paragraph that is fetched when it scrolls into view is not. Infinite scroll hides every item after the first screen from a client that does not scroll.

## Cause 3: the URL answers something other than 200

A crawler follows the URL it was given. If that URL redirects three times, ends on a soft 404, or returns a `200` page that says "not found", the agent gets the wrong document or none.

Check the chain:

```bash
curl -sS -o /dev/null -w '%{http_code} %{num_redirects} %{url_effective}\n' -L https://example.com/old-page
```

Look for these patterns:

- **Redirect chains.** `http` to `https`, `www` to apex, trailing slash added, then a locale redirect. Each hop costs a request and some clients stop after one.
- **Soft 404s.** The server returns `200` with an error template. The agent treats the error text as content.
- **Canonical mismatch.** The page says `200` but its canonical points at a different URL. An agent that respects canonicals may drop the page.
- **Duplicate variants.** `/page`, `/page/`, `/Page` and `?utm_source=...` all return the same content with different canonicals. Pick one and redirect the rest.

The fix is boring and effective: one canonical URL per document, a single redirect to it, and a real `404` for missing pages.

## Cause 4: the content is behind an interaction

Cookie walls, newsletter modals, tabs, accordions and "load more" buttons all hide text from a client that does not click. A parser sees the DOM, not the intent.

- **Cookie consent overlays** that cover the article are the worst case. The text may be in the DOM, but extraction heuristics often pick the overlay as the main content because it is first and dense.
- **Tabs and accordions** that mount content only when opened leave the closed panels empty in the response.
- **"Load more"** pagination hides everything after the first batch.

Fix the default state. Render the article text in the DOM, put the consent banner after the content in source order, and use `<details>` and `<summary>` for collapsible sections so the text exists whether or not the element is open. If content must be gated, gate it with a clear `401` or a paywall marker, not with a layout trick.

## Cause 5: the content is there but not extractable

The response has the text, the status is `200`, and the agent still returns nothing useful. The usual reasons:

- **No headings.** A wall of `<div>` and `<span>` gives the parser no outline.
- **Text inside images or a canvas.** A chart with labels baked into a PNG is invisible. Add a text summary or a data table.
- **Text inside an iframe** from another origin. The client may not follow it.
- **A PDF as the only version** of the content. Some clients read PDFs, many do not, and the extraction quality varies.
- **Huge navigation blocks** that dominate the text-to-markup ratio, so the extractor picks the menu and drops the article.

The fixes are the semantic markup pass: one `main`, one `h1`, real paragraphs, lists and links. If the page is mostly images, add the text version next to them.

## How to do it with AgentReady Audit

The [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) checks a page for these failure modes and returns the findings with fixes, so you do not have to guess which cause applies. If you want the same checks through a browser form, the [AgentReady site](https://agentready.codered-engine.workers.dev/) runs an audit on a public URL and shows the score with the fixes.

1. Open the Actor page and run it on the failing URL.
2. Read the findings in order: access, rendering, status, structure, structured data.
3. Fix the first binary failure. Re-run before touching the graded items, so you can see the effect of one change.
4. Keep the report next to the deploy that caused the problem. A regression is easier to explain with two reports than with one.

If the audit shows access problems, work through [An AI crawler access checklist for any site](/ai-crawler-access-checklist/). If it shows structural problems, the wider model in [What agent readiness means for a website](/what-is-agent-readiness/) explains how the gates fit together.

## FAQ

### Does Cloudflare or another CDN block AI crawlers by default?

Not by default, but bot-management features can block them once enabled, and some managed rules score non-browser clients as suspicious. Check the response with a crawler user agent after any change to firewall or bot settings.

### Can I test this without a special tool?

Yes. `curl` with a crawler user agent shows the status, the headers and the body. If the expected sentence is missing from the body, the problem is rendering or access, and the response tells you which.

### Why does the page work in Google but not in an AI client?

Google renders JavaScript and has a large crawl infrastructure. An AI client may not render, may have a shorter timeout and may be blocked by a rule that Googlebot is exempt from. A page can be indexed and still be unreadable to an agent.
