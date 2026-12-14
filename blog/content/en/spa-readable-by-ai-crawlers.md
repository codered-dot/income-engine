A single-page app is readable by AI crawlers when the first HTML response already contains the page text. Server rendering or build-time prerendering gives you that; a client-side fetch that fills the page after load does not, because most AI crawlers fetch HTML once and do not run your JavaScript.

## The test that decides it

Before you change any code, prove the problem. Fetch a page the way a crawler does and look for real text.

```bash
curl -sS -A "GPTBot" https://example.com/pricing | wc -c
curl -sS -A "GPTBot" https://example.com/pricing | grep -c "per month"
```

The first number is the size of what the crawler receives. The second is the number of times your key phrase appears in that response. A page that shows a full price table in a browser and returns `0` for the phrase to `curl` is invisible, even if it looks perfect on screen.

Compare the same URL with a browser user agent and without any agent at all. If all three responses are identical and all three contain the text, the page is fine. If only the browser-driven render contains it, the content arrives after the fetch.

Two traps in this test. Add `--compressed` if you inspect the body by eye, or a binary blob will make a working page look broken. And a `403` or a challenge page means the crawler never saw your HTML, so fix access before the render.

Also count the links in the raw HTML. A single-page app whose navigation is built by JavaScript gives a crawler one empty page and no path to the rest, which is a discovery problem on top of a content problem.

## Three rendering choices that work

Three honest ways put text in the first response. They differ in where the work happens, not in whether it happens.

| Rendering choice | What the crawler sees | Effort |
| --- | --- | --- |
| Server rendering per request | Full HTML for that URL, rendered on the server | Medium: one server or edge runtime, no extra cache |
| Prerender at build time | Static HTML files generated from the same components | Low to medium: a build step and a deploy rule |
| Edge render on request | HTML generated in a worker close to the visitor | Medium: a runtime at the edge and a cache policy |
| Client render only | An empty root element and script tags | Low, and it is the reason the page is invisible |
| Separate render for bots | A second HTML path that only crawlers receive | High: two code paths, and a cloaking risk |

Server rendering and prerendering produce one page for everyone, which makes them the safe choices. The last row is the one to avoid: when the crawler gets different HTML from the visitor, you have created a second site that no one reviews, and the difference is visible to anyone who compares the two responses.

If the app renders the shell on the server and fetches data in the client after hydration, you are half done. The shell is in the HTML; the facts are not. Move the data fetch into the server render for any page whose text matters.

## What does not work

These are common fixes that leave the page just as unreadable:

- **Meta tags only.** A good title and description describe the page; they are not the page. The crawler still gets an empty body.
- **JSON-LD only.** Structured data adds facts to a page that already has visible text. On its own it is a claim with nothing behind it.
- **An llms.txt file only.** The file points at pages. If the page returns an empty shell, the pointer leads nowhere.
- **A sitemap only.** A sitemap lists URLs. It does not make the content appear.
- **Text in a hidden element.** `display:none` text, a preload div or a template tag is not content, and using it only for crawlers is the same trick as a separate bot page.
- **A cookie wall in front of the HTML.** Consent logic that blocks the render also blocks the text. Serve the content first, then ask for consent for anything optional.

Each can be part of a good setup. None replaces HTML that carries the page text.

## Keep the rendered page honest

Once the HTML contains the content, check the parts that a static render commonly gets wrong:

- **The canonical URL.** A prerendered copy served under a second path must point at the real URL, or the two versions compete.
- **The status code.** A client-rendered 404 renders as `200` unless the server sets the status. Crawlers trust the status code more than the body.
- **Redirects.** A prerender that serves `/pricing` and `/pricing/` with different content splits the page in two.
- **Internal links.** Use real `href` values in the HTML. A link that only exists after a click handler is not a link a crawler can follow.
- **Repeat renders.** If the page is prerendered, add a step that fetches the live URL and confirms the text is still in the response. A build that silently drops the prerender is common after a framework upgrade.

The visible result should be the same for a person and a crawler. A difference beyond CSS and interaction needs a reason.

The decisions on who may fetch are in [robots.txt for AI crawlers](/block-gptbot-keep-googlebot/), and the wider checklist is in [How to make your site readable by AI agents](/make-site-readable-by-ai-agents/).

If you want the live response checked page by page, the [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) fetches each URL and reports the status, the headers and the content it finds, at $0.01 per page.

## How to do it with the agent readiness checker

The [agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) shows what a crawler receives for one URL, which is the fastest way to see whether a render is real.

1. Open the checker and paste the URL of a page that matters, for example a product or price page.
2. Run it and read what it found in the response: page text, links, metadata and the files at the root.
3. Open the same URL in a browser and compare. Differences in text are render problems; differences in status are server problems.
4. Fix the render, deploy, and run the checker again on the same URL.
5. Repeat for the ten pages that carry the business, not for every URL.

For a full audit across a site, the [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) scores one page across eleven checks and lists the fixes that recover the most points, at $0.03 per site. The [MCP checker](/test-mcp-server-with-curl/) covers the other side of the same question when the page is an endpoint rather than a document.

[The AI readiness hub](/ai-readiness/) collects the whole set: crawl access, rendering, markup, schema and the tools that test each one.

## FAQ

### Does Googlebot run JavaScript?

Yes, Googlebot renders JavaScript, usually on a second pass after the initial fetch. That does not help the AI crawlers that fetch HTML once. Treat client-only rendering as a risk for both, and as a failure for the ones that never run a browser.

### Can I just prerender the pages that matter?

Yes, and it is often the cheapest fix. Prerender the pages a customer or an assistant would quote: prices, services, documentation and contact details. Leave interactive screens that carry no unique text to the client.

### Does prerendering hurt the browser experience?

No, if hydration matches the HTML. The risk is a mismatch: the server renders one price and the client replaces it with another. Keep one data source for both renders so the page does not change after load.
