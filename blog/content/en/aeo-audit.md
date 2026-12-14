An AEO audit is a written measurement of whether an answer engine can fetch a site, read the page, and trust what the page says, followed by a list of fixes in the order they should be done. AEO here means answer engine optimisation: the same site work that matters for search, aimed at systems that answer a question instead of listing ten links. An audit reports what it found and where. It does not promise that an AI will name you.

That distinction is the one worth paying for. Anyone can ask ChatGPT about their own business and get an answer; that answer changes between runs and tells you nothing about the cause. An audit reads the site the way a crawler does, records the evidence for each finding, and leaves you with work you can check. Below is what an audit can test, what it cannot, and how to run the technical half yourself before you buy anything.

## What an AEO audit measures

Four questions sit under the label, and each one has a test that returns a fact rather than an opinion.

1. **Can an answer engine reach the page?** A `200` from a plain client, after `robots.txt` and any firewall in front of the site, is the pass. A blocked crawler makes every later fix worthless, which is why this check comes first.
2. **Can it read the page?** The text a fetch returns without JavaScript is the text a model can use. Headings, lists, tables and links that survive that fetch are the structure it can follow.
3. **Can it tell what the page is about?** A title, a description, one H1, and JSON-LD that matches the visible page. This is where a page stops being a wall of text and becomes an entity with an author, a date and a price.
4. **Can it trust the page?** A named organisation, a date, a source for each number and a policy page are the signals a cautious reader uses, and a model reads the same ones.

Everything else in the market, from a dashboard that tracks mentions to a report that ranks you against competitors, is built on top of these four.

## The six layers, and the request that tests each

An audit splits the work into parts so a failure can be named. Six parts cover the site as a machine sees it.

| Layer | What is tested | The request or file |
| --- | --- | --- |
| Access | Which agents may fetch, and what the edge returns | `GET /robots.txt`, then `GET /` with an agent user agent |
| Files | `llms.txt`, `llms-full.txt`, the sitemap | `GET /llms.txt`, `GET /sitemap.xml` |
| Machine interfaces | MCP, an API, markdown content negotiation | `GET /.well-known/mcp.json`, `Accept: text/markdown` |
| The page | Words in the HTML, headings, landmarks, title, description | `GET /` with no JavaScript |
| Structured data | JSON-LD types, values and their match to the page | The `application/ld+json` blocks |
| Response headers | CSP, HSTS, `nosniff`, referrer policy | `curl -sI https://example.com/` |

Two of these deserve a note. `robots.txt` is defined by [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html), and a crawler that finds a matching rule for its own name stops. OpenAI publishes the crawlers it runs at [platform.openai.com/docs/bots](https://platform.openai.com/docs/bots), and states that a site which blocks its search crawler is not shown in search answers. Google documents its AI features in Search at [developers.google.com/search/docs/appearance/ai-features](https://developers.google.com/search/docs/appearance/ai-features); those features draw on indexed pages, so a page that is not in the index has nothing to draw on.

## What a one-time audit cannot prove

An audit is a measurement on a date. Four things sit outside it, and a report that hides them is selling you a feeling.

- **It cannot promise a citation.** No vendor publishes the list of pages it will quote, and the answer to the same question changes between runs. Anyone who guarantees a mention is guessing.
- **It cannot see the model's current opinion of you.** That needs repeated sampling across engines, which is a different product with a monthly cost. An audit measures the site, not the market.
- **It cannot fix the site.** A report names the change and the points it wins back; the deploy is yours or your developer's.
- **It cannot see behind a login or a paywall.** Every check reads a public page. That is a limit, and it is also the reason the work needs no access to your accounts.

The practical value is in the second half of the report: a fix list ordered by impact, with the evidence for each row, so a developer can work without a meeting.

## Do the technical half yourself in an hour

Before you pay anyone, run the four requests that answer the access and file questions.

```bash
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://example.com/
curl -s https://example.com/robots.txt | grep -iE 'user-agent|disallow|allow|sitemap'
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://example.com/llms.txt
curl -s https://example.com/ | grep -oE '<h[12][^>]*>[^<]+' | head -20
```

Read them as a crawler would. The first line is the page a client gets. The second is the access rule. The third is the file, with its type. The fourth is the heading structure that survives without JavaScript. If the fourth prints nothing, the page is built in the browser and most of the text is invisible to a fetch; the [eleven checks](/how-to-check-ai-readability/) explain what to do about that.

Then record what you found, with the date. An audit that is not dated cannot be compared with the next one, and the comparison is the part that shows progress.

## What an audit costs

Prices in this market are set per site, per page or per month. The first question to ask is what a report contains, not what it costs. Our own offer is fixed and public: one site of up to ten pages, eleven checks in six parts, a score out of 100, the evidence behind every finding, a fix list in order, a finished `llms.txt`, the exact `robots.txt` lines and a re-check within 7 days, for $149 once, delivered within 24 hours.

That is a one-time price for a written report, not a subscription. The trade is simple: you get a dated measurement and a list, not a dashboard and not a guarantee. If the free checks above already show a blocked crawler or a page with no text, fix those first; they are free and they move the score most.

## How to do it with the free AI-readiness score

The [free AI-readiness score](https://freetools.codered-engine.workers.dev/score) runs five of the checks on one URL and returns a number out of 100, with one line of evidence per check. It reads `robots.txt`, `llms.txt`, `sitemap.xml`, the JSON-LD and the security headers of the home page. No account, no key, and the same rules the paid audit uses.

Use it as a first pass, then read the lines rather than the number. A score in the eighties with a blocked agent is worse than a score in the sixties with every agent allowed, because the first one hides the problem that costs traffic. The [llms.txt checker](/llms-txt-checker/) covers the file on its own, and the format is in [the llms.txt guide](/llms-txt-guide/).

When the free result is not enough, the offer at the end of this page is the paid version: the same measurement, by hand, on up to ten pages, with the evidence and the fixes, in 24 hours for $149.

## FAQ

### Is an AEO audit the same as an SEO audit?

No. An SEO audit measures a page against a search engine's ranking systems. An AEO audit measures whether an answer engine can fetch the page, read the text and trust the facts, and it adds the machine files, the JSON-LD and the crawler rules to the list.

### How long does an audit take?

Our report arrives within 24 hours of payment. The work itself is a set of requests and a written report; the 24 hours is the delivery window, not the time you spend.

### Can an audit guarantee that ChatGPT will cite my site?

No. OpenAI publishes its crawlers and the rules it applies, and no vendor promises placement. An audit can prove that a page is reachable and readable, which is the part you control.
