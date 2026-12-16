An AI agent can use a page only after three things happen: it fetches the HTML, it parses meaning out of the markup, and it trusts the answer enough to repeat it. Each step is testable, and each failure looks different from a browser.

Our index runs 11 named checks over several hundred public sites and scores every site it can fetch, out of 100. The checks are public, the JSON is public, and the free view needs no account. This page lists the checks, what each one changes, and where to see your own number.

## What an AI crawler does with your page

The fetch is boring and absolute. The crawler asks for a URL with its own user agent, from its own network, and reads the status code. A 403 from a firewall, a 429 from a rate limit or a 200 that contains an empty shell all end the story there. The parse is where most sites lose points quietly. The crawler does not run your interface. It gets HTML, follows links, reads headings and lists, and looks for structured JSON. A page that renders its product text with JavaScript after load can be perfect for a person and empty for the parser.

Trust is the last step and the least visible. An agent that quotes a price, an opening time or a policy wants a typed statement it can check: JSON-LD that matches the visible page, a date, an author, a canonical URL. When those conflict, the sensible agent uses the page you did not write, or nothing.

## The 11 checks the index runs

The list below is the one the API returns for every domain. The points are the maximum each check can contribute; they add up to 100.

| Check | Points | What changes when it passes |
| --- | --- | --- |
| AI crawler access | 10 | robots.txt lets the named AI agents fetch the page instead of turning them away at the door. |
| llms.txt file | 10 | A plain-text map of the site answers at /llms.txt with the right content type and resolving links. |
| MCP endpoint | 6 | A Model Context Protocol endpoint answers a handshake and lists tools an agent can call. |
| Markdown negotiation | 8 | A request with `Accept: text/markdown` returns Markdown instead of a full HTML shell. |
| XML sitemap | 6 | A valid sitemap returns 200 and lists canonical URLs an agent can follow. |
| Structured data | 12 | JSON-LD parses and describes the page as an Article, Product, FAQPage or Organization. |
| Semantic HTML | 12 | Landmarks, a single heading order and real links give the parser a shape to keep. |
| Content extractability | 12 | The main text arrives in the HTML, not after a script, so a reader can quote it. |
| Answer signals | 12 | Short answers, question headings and dates make the page usable as an answer. |
| Machine interfaces | 6 | Machine-readable entry points beyond the HTML page are present and usable. |
| Performance and safety | 6 | HTTPS, response time and page weight stay inside the limits a crawler tolerates. |

Two notes on the table. The points are not equal on purpose: extractable content is worth twice a sitemap. And the checks are mechanical: they say what a program found, not whether the page is good.

## What the numbers say today

The API returns a live sample at `/v1/preview`, with the top five domains and one full record. The sample reports `domains_in_index`, the number of scored sites, next to `domains_listed` and `method_version: "1.0.0"`. Both counts come with the `generated_at` stamp of the response, and both move with each daily crawl. Read them there, not in a text.

The full record in that sample is netlify.com, the best-scoring site in the index: grade B, in the high eighties. It takes full points on AI crawler access, MCP, Markdown negotiation, semantic HTML, extractability and answer signals, and loses only a fraction on performance. It still fails one check completely: XML sitemap. Machine interfaces sit near the bottom of their range. The exact points move with every crawl, so read today's record from the live sample.

The lesson: the rank-one site in the index does not have a perfect page. It has a page that is easy to fetch and easy to parse, and it leaves six points of sitemap and five points of interfaces on the table. A smaller site can win those points in an afternoon. If you want that work done on your site and written down, [the one-site audit](/audit) runs six of these checks for $149 and returns a PDF in 24 hours.

## The free way to see your own score

Three routes exist, and none of them needs a signup form.

The index site at [aiindex.codered-engine.workers.dev](https://aiindex.codered-engine.workers.dev/) shows the ranking and the evidence behind each score. If your domain is in the index, the page is already written.

A free scan checks a domain you type in, with no key and no account. It is the fastest way to see whether the basics hold.

Check it yourself: run the [AI readiness check](https://codered-dot.github.io/income-engine/tools/ai-readiness-check/) on your home page. It gives a plain verdict and the three biggest fixes.

The JSON API at [data.codered-engine.workers.dev](https://data.codered-engine.workers.dev/) has a preview endpoint with no key, and a free key with 100 calls a day for the rest. The next page in this series walks through one call and one real record, field by field: [How to check if a page is readable by AI in 60 seconds](/check-page-ai-readability-60-seconds/).

## How to do it with AgentReady Audit

The free scan tells you where you stand. The paid report tells you what to change, page by page, and keeps the result so the next run can be compared with this one. [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) is an Apify Actor that scores up to 500 pages in one run, returns the failed checks and names the fix for each one. It costs $30 per 1,000 sites, so a single-page run is three cents.

The order that works: run the free scan on your home page, fix the check with the largest point gap, then run the paid audit over the pages that carry money. If the index already scores your domain, start from that record instead. It is the same check set, applied by the same engine, with a date on it.

For the markup side of the same problem, [How to make your site readable by AI agents](/make-site-readable-by-ai-agents/) walks the fetch, the parse and the trust layer with a command for each check.

For sites where the number moves week to week, run [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) again on the same URL and compare the two reports. A score that drops without a deploy is the interesting case, and it is invisible if you only look once.

## FAQ

### Do I need an llms.txt file to be readable?

No. The check gives points for it, and a good file helps an agent find the right pages, but a site with clean HTML, a valid sitemap and a permissive robots.txt is readable without one. Treat the file as an index page for machines, not as a switch.

### Does a high score mean an assistant will quote my page?

No. The score measures whether a crawler can fetch, parse and trust the page. Whether a product answers with your page depends on its own ranking, its freshness rules and the question. A high score removes the technical reasons to be skipped; it does not promise a citation.

### Why does the best site in the index fail the sitemap check?

Because the checks are independent. netlify.com serves a page that is easy to parse and a sitemap that our check could not accept, and both facts sit in the same record. That is the point of a check list instead of a single grade: it tells you which check is missing, not just that the total is in the high eighties.
