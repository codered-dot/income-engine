Most of the time ChatGPT cannot read your website because the fetch never reaches your text. A `robots.txt` rule, a firewall rule or a login page stops the request, or the server sends a shell whose words arrive later through JavaScript. The model has nothing to quote, so it answers from a page it could read.

That answer has three steps behind it, and they fail in order. A crawler must be allowed to fetch the page, the reply must contain the text, and the text must survive extraction. A page can pass one step and fail the next. Work from the top: no markup change repairs a blocked fetch.

## What an AI crawler actually does

OpenAI documents three user agents for three jobs. GPTBot collects pages for training. OAI-SearchBot crawls for the search surface behind ChatGPT search answers. ChatGPT-User fetches one URL when a person asks about it. The [documentation](https://platform.openai.com/docs/bots) describes them as separate clients, and `robots.txt` treats them as separate clients too.

Each one sends a request with its own user-agent string, reads `robots.txt` first, then the page, then keeps what it can parse. There is no browser in that chain. It does not click, log in, accept a consent banner or wait for a script to finish. OpenAI publishes the IP ranges for the three agents as JSON files on openai.com. Read the log with both: a user-agent string can be copied, a range cannot.

That is why a page that looks right in your browser can arrive empty: your browser runs the script, the crawler reads the source.

## What it needs, and what it gets when a part is missing

Four parts decide the result, and each fails in its own way:

| Part | What the crawler gets without it | What you notice |
| --- | --- | --- |
| `robots.txt` that allows the agent | a refusal it must respect | the page is never fetched |
| text in the HTML the server sends | a shell and a menu | the quote is empty or generic |
| a sitemap | no map, only links it can follow | new pages take longer, orphans stay unseen |
| an `llms.txt` | the page, read as usual | nothing on its own |

The first row causes more failures than the other three together.

RFC 9309 is the rule set that crawlers implement. A group that names an agent overrides `User-agent: *`, so a wildcard `Disallow: /` with no named exception closes the site to every agent that follows the standard. The same document says a `5xx` answer on `robots.txt` must be treated as a complete disallow, while a `404` means allow. A broken `robots.txt` is therefore worse than a missing one.

A sitemap is for discovery, not permission. The sitemaps.org protocol defines it. It helps a crawler find pages no link points to. It does not make a page readable and it does not override `robots.txt`.

`llms.txt` is the weakest of the four. [llmstxt.org](https://llmstxt.org/) publishes the format, but it is a proposal and not a standard, and none of the three OpenAI agent descriptions mentions it. Publish one if you want a plain-text map for clients that look for it. Do not expect it to fix a blocked fetch or a page without text.

Cloudflare needs its own line, because the usual advice is wrong. Its documentation says AI search crawling is allowed by default for new domains, and since 15 September 2026 the defaults block training and agent bots only on pages with ads. A default is rarely why a search crawler is refused. Look for a policy someone set to Block, or a firewall rule, before you blame the platform.

## What our measurement found

We measured this on 300 public home pages for the [December 2026 report](https://blog.codered-engine.workers.dev/state-of-ai-readiness-december-2026): our own data, one run on 11 December 2026, not a survey of the web.

133 of the 300 domains had no score at all. 98 of them returned no usable `robots.txt`, and the audit stopped to respect it; 25 answered with `403`; four rate-limited the request, four timed out and two redirected to another domain. That is 44.3% of the list that no assistant can reach, and little of it is about wording.

On the 167 pages that were scored, the AI crawler access check passed 143 times. A blocked crawler was not the usual cause there. Content extractability passed 61 times and was partial on 99. Those pages let the crawler in and then gave it text that was hard to lift out. The median score was 49 out of 100, and 131 of the 167 pages graded F.

Two limits belong with those numbers. The report scores one page per domain, and its sitemap check returned zero for every site, so the report makes no claim about sitemaps. It also measures pages, not answers: it never asks ChatGPT a question.

## The five-minute check, without tools

Use the page that should answer a customer question, not the home page.

1. **Read `robots.txt`.** Type `your-domain/robots.txt` in the address bar. Find the `User-agent: *` group and every group that names `GPTBot`, `OAI-SearchBot` or `ChatGPT-User`. A named group wins. If the file returns a server error, treat it as a full block.
2. **Read the source.** Put `view-source:` in front of the page URL and search the source for a sentence you expect to be quoted. If it is not there, the text arrives through JavaScript and no other fix matters yet.
3. **Search the source for `noindex`.** A `noindex` in a meta tag or in the response headers keeps the page out of the index even when the fetch works.
4. **Open `sitemap.xml`.** Find the URL of the page you just checked. If it is missing, a crawler with no other link will not find it.
5. **Open `llms.txt`.** A 404 is fine. HTML where text is expected is a bug, usually a rewrite rule.

If step 2 passes and step 1 blocks nothing, the page is readable. The [AI readiness check](https://freetools.codered-engine.workers.dev/ai-readiness-check) asks the same questions about a domain and names the three biggest problems with the fix for each.

## How to do it with the AI readability checker

The [AI readability checker](https://freetools.codered-engine.workers.dev/tools/ai-readability-checker) shows what a fetch returns from one page: words, headings, alt text and meta. It is the machine version of step 2.

1. Paste the URL and compare the word count with the page in your browser. A large gap means client rendering.
2. Read the headings. A page with one `h1` and flat `h2`s is easier to quote than a wall of `div`s.
3. Check that the answer sentence sits in the first screen of the extracted text, not below a consent block.
4. Fix one item and run it again. One change is easier to confirm than five.

If the fetch is fine and the page is still not used, the next failure is in the markup and in what the page can prove. [Why your sitemap and schema mean nothing to an agent](/sitemap-schema-ai-agents/) covers that. Read [can ChatGPT read your website](/can-chatgpt-read-your-website/) for the three agents one at a time, and [why ChatGPT does not see your site](/chatgpt-not-see-site/) for the four causes.

## FAQ

### Can ChatGPT read a page that needs JavaScript?

Only if the text is in the HTML the server sends. None of the three OpenAI agent descriptions mentions rendering, and a fetch that returns an empty shell gives the parser nothing. Server rendering or static generation for the routes that matter is the fix.

### Why does ChatGPT describe an old version of my page?

Answers come from an index and a cache, and neither is live. Check the fetch date in your log and the `dateModified` value on the page, then ask again in a new conversation. A second URL with the same content makes it worse: the copy quoted may not be the one you update.

### Is a 403 always a deliberate block?

No. A WAF rule, a rate limit, a bot challenge or a geo rule can all produce it. Read the body of the response and compare the source IP with the published OpenAI range. A `403` from a rule you set yourself is a decision; a `403` that appears in no setting you can find is a defect.
