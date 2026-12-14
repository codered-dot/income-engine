Make a page readable by working in three layers: fetchable, parseable, trustworthy. A crawler must get a `200` with the text in the HTML, a parser must find structure it can follow, and the facts must agree with what the page shows. Miss the first layer and the other two do not matter.

Most advice starts at the third layer, with schema and formatting tips. That is backwards. The common failures are mundane: a challenge page instead of HTML, a heading that exists only after hydration, a canonical that points at another URL.

## Layer 1: the fetch

An agent reads what the server sends. If your page needs a browser to become text, the agent sees an empty shell with a script tag.

Check four things:

- **Status code.** `200` only. A `302` to a login page, a `403` from a firewall, or a soft `404` all end the visit.
- **No challenge.** A JavaScript challenge returns `200` and no content. It is a block with better manners.
- **Server-rendered text.** Fetch with `curl` and search the response for a sentence you can see in the browser. If the sentence is missing, the page is client-rendered.
- **One URL per fact.** A page that loads the same content under four tracking parameters gives an agent four versions to reconcile.

Here is the test that settles most arguments:

```bash
curl -sS https://example.com/pricing | grep -c "per month"
```

A count of zero on a page that shows prices in the browser means the prices live in JSON, not in HTML. The agent gets the price list or nothing.

## Layer 2: the parse

Once the text is in the response, structure decides what the agent can keep. Markup is not decoration here; it is the outline.

- **One `h1`, then `h2` for sections and `h3` inside them.** A page that uses `div` with a large font has no outline at all.
- **Lists for lists.** Steps in a `ol`, options in a `ul`. A paragraph with dashes is a guess.
- **Real links.** An `a` with an `href` that resolves. A `div` with a click handler is invisible to a crawler and useless to a keyboard.
- **Tables for comparisons.** Prices, limits and versions belong in a `table` with a header row, not in a screenshot.
- **Text, not images.** A pricing table inside a PNG cannot be quoted, translated or checked.
- **Descriptive alt text** on images that carry information, empty `alt` on decoration.

Semantic HTML also fixes accessibility, which is not a coincidence. The structure that helps a screen reader helps a parser, because both need the same outline.

## Layer 3: the trust

A parser that can read the page still has to decide whether to use it. Trust comes from consistency, not from claims.

- **Canonical matches the URL.** The `link rel="canonical"` points at the page itself, not at a parent or a variant.
- **Dates are real.** A visible publish date and a `dateModified` that moves when the page changes. A date that resets on every deploy is a lie a machine can detect.
- **Facts agree.** The price in the JSON-LD equals the price in the text. The author in the schema is the author on the page.
- **The same page does not exist twice.** A `www` copy, an `index.html` copy and a trailing-slash copy split the evidence.
- **No `noindex` accidents.** One header from a staging plugin can remove the page from every index while the page looks perfect in a browser.

Trust is also where a small site can win. A specific page that answers one question, with a date and a named author, is easier to use than a generic page that covers everything.

## The three layers together, and a pass you can finish in an hour

| Layer | What an agent needs | How to check |
| --- | --- | --- |
| Fetch | `200`, no challenge, text in the HTML | `curl -sS <url>` and search for a known sentence |
| Parse | headings, lists, tables, real links | View the HTML source, not the rendered page |
| Trust | canonical, dates, matching facts | Compare the JSON-LD with the visible text |

If a row fails, fix that row before you touch the next. A markup rewrite on a page that returns `403` changes nothing an agent can see.

1. Pick three pages: the home page, the page that should answer your main question, and one product or price page.
2. Fetch each one with `curl` and save the response. This is what an agent gets.
3. Search each response for a heading and a fact you know is on the page. Write down what is missing.
4. Fix fetch problems first: firewall rules, challenges, client-only rendering, `noindex` headers.
5. Then fix structure: `h1` to `h3` order, lists, a real table for the price comparison, link text that names the target.
6. Then check consistency: canonical, dates, and the JSON-LD values against the page.
7. Re-fetch and repeat. Keep the saved responses and diff them, so you can see what changed.

The order is the point. Fetch, parse, trust. Each step makes the next one cheaper.

## How to do it with the agent readiness checker

The [agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) runs the three layers against one URL in a browser, without an account.

1. Paste the URL of the page that should be quoted, not the home page.
2. Read the fetch result first. If the page is blocked or empty, stop and fix that.
3. Read the structure findings. Each one names the element type to change.
4. Read the trust findings: canonical, dates, and the files an agent looks for.
5. Fix one group per run, then check again on the same URL.

For repeating the check across a site, the [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) runs eleven checks on a public URL and returns a score from 0 to 100 with the fixes that recover the most points. It costs $0.03 per site on Apify, with no subscription. Use the mount of pages you actually maintain: one run on the three pages from the list above is a better first step than a crawl of every URL.

## FAQ

### Is semantic HTML really needed if the text is in the HTML?

Yes, if you want the agent to keep the relationships. Plain text in `div` tags gives a wall of words; headings, lists and a table give the same words an outline. The outline is what lets a model quote one step or one price instead of guessing.

### Do I need JSON-LD for agents to read my page?

No, but it helps them confirm facts. Agents read the visible page first. JSON-LD adds typed values, such as a price and a currency, that a parser can check against the text. If the two disagree, the page is less trustworthy, not more.

### Which single fix helps the most?

Server-rendered text on the pages that answer a question. It is the one fix that changes the fetch and the parse at the same time, and it is the reason many sites are invisible while looking fine in a browser.

For the four causes behind a missing answer, read [why ChatGPT does not see your site](/chatgpt-not-see-site/). For pages built as a client-side app, [how to make a single-page app readable by AI crawlers](/spa-readable-by-ai-crawlers/) shows the render step. The [AI readiness hub](/ai-readiness/) lists every article and tool in this set on one page.
