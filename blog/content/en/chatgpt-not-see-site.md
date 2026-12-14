ChatGPT does not browse your site the way a person does. It answers from pages it already fetched, from a search index it can query, or from a live fetch of the one URL it needs. If your page never gets fetched, no amount of good writing will make it appear in an answer. The cause is almost always one of four things, and each one is visible from outside.

## Three ways a page reaches an answer

OpenAI runs separate user agents for separate jobs, and each one can be blocked on its own:

- **GPTBot** collects pages for training. Blocking it stops future training use, not today's answers.
- **OAI-SearchBot** crawls for the search surface that feeds answers. Blocking it removes the page from that index.
- **ChatGPT-User** fetches a single URL when a person asks about it or when the model follows a link. Blocking it stops live lookups.

A crawler can be fine for one and invisible to another. That is why "ChatGPT cannot see my site" is not one problem. It is three separate paths, and you have to test the one you care about.

The practical order is: fetch first, parse second, trust third. A page that returns a challenge page to OAI-SearchBot never gets to the parse step, and no markup fixes that.

## Check the crawler before you change anything

Start with the file every crawler reads first. Fetch `https://your-site/robots.txt` in a browser, not from memory. Look for a `User-agent: *` group with `Disallow: /`, and look for named groups for `GPTBot`, `OAI-SearchBot` and `ChatGPT-User`.

If a named group is missing, the wildcard group applies. That is how one blocked scraper takes the whole site out of every AI product.

Next, check the edge. A CDN or firewall can answer a blocked crawler with `403`, a JavaScript challenge, or a `200` page that says "checking your browser". All three look like success in a status-code counter and all three give the model nothing.

The fastest evidence is the server log or the CDN analytics panel. Filter for the three user agents over the last seven days. If there are zero requests, the crawler is blocked before your application, or it has never been told about the page. If there are requests with `403` or `429`, the block is at the edge.

## The four causes, in the order they show up

| Symptom | Usual cause | How to confirm |
| --- | --- | --- |
| The page never appears in any answer | `robots.txt` blocks all crawlers, or the firewall blocks the AI user agents | Fetch `robots.txt`, then filter edge logs for `OAI-SearchBot` |
| The page appears in Google but not in ChatGPT | A search-fed surface is blocked while the classic crawler is allowed | Compare the rules for `Googlebot` and `OAI-SearchBot` |
| A product page is quoted without its prices or specs | Prices and specs render only after JavaScript runs | Disable JavaScript and reload the page |
| The page is fetched but never quoted | `noindex`, a canonical that points elsewhere, or duplicated content | Read the headers and the `<head>` of the live page |

## Fix the cause you found

**If robots.txt blocks the crawler,** rewrite the groups so that the AI user agents you want are named and allowed, and keep the wildcard group for the rest. A correct file is short:

```text
User-agent: *
Allow: /
Disallow: /admin/
Disallow: /search

User-agent: GPTBot
Allow: /

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

Sitemap: https://example.com/sitemap.xml
```

**If the edge blocks the crawler,** allow the three user agents by name in the firewall or bot-protection rule, then re-test with a request that sends the real user agent. Keep the challenge for everything else if you want; the named allow rule runs first.

**If the content needs JavaScript,** render the text on the server. For a framework that ships a client-side app, that means server rendering, static generation, or a prerender step for the routes that matter. A model that fetches the URL gets the HTML the server sends.

**If the page is marked noindex,** remove the tag or the header for the pages you want quoted. Check the live response, not the source file: a CMS plugin or a staging setting often adds `X-Robots-Tag: noindex` to production by mistake.

After each change, test with a real fetch. Send the crawler user agent and read the reply:

```bash
curl -sSI -A "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)" https://example.com/pricing | head -n 12
curl -sS -A "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)" https://example.com/pricing | grep -o "<h1[^>]*>[^<]*</h1>"
```

The first command shows the status and headers. The second proves that the heading exists in the HTML the server sent, without a browser.

### What does not help

Three changes get recommended often and fix nothing:

- **Adding an `llms.txt` file to a blocked site.** The file is a map, not a key. If the crawler is stopped at the edge, the map is never read.
- **Rewriting the text for "AI keywords".** Assistants quote pages that answer a question clearly. They do not reward a keyword list, and there is no published ranking signal for one.
- **Adding more schema types.** Structured data helps a machine confirm facts the page already states. It does not make an unfetched page visible, and a graph that claims facts the page does not show is worse than no graph.

Fix access first. Then make the page easy to quote: one clear answer near the top and facts in text rather than in an image.

## How to do it with the agent readiness checker

The [agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) runs the outside-in checks on one URL and lists what failed, so you do not have to guess which of the four causes applies.

1. Paste the URL of the page that should appear in answers, not the home page.
2. Read the access result first. A blocked crawler stops the review there.
3. Read the parse result. Missing headings or text that only exists after JavaScript shows up here.
4. Fix one item, then run the check again on the same URL. A single change is easier to confirm than five.
5. Repeat for the two or three pages that carry the answer you want quoted.

For a scheduled version, the [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) runs the same checks on Apify and returns a score from 0 to 100 with the fixes that recover the most points. It costs $0.03 per site, with no subscription.

## FAQ

### Does blocking GPTBot remove my site from ChatGPT answers?

Not directly. GPTBot is the training crawler. Answers that use search or a live fetch go through OAI-SearchBot and ChatGPT-User, so blocking only GPTBot leaves those paths open. Blocking all three, or a wildcard block, removes the site from every path.

### How long after a fix will the page appear?

There is no published schedule, and copying a page is not indexing it. Check the logs for a successful fetch, then ask about the page again in a new conversation.

### Do I need an llms.txt file for ChatGPT to read my site?

No. No OpenAI documentation says that ChatGPT reads `llms.txt`. The file can help a client that chooses to look for it, but it does not grant access and it does not replace `robots.txt`. Access and readable HTML are the parts that decide the result.

If you want the mechanism in one place, read [why ChatGPT cannot read your website](/why-cant-chatgpt-read-my-website/). For the sequence, read [how to make your site readable by AI agents](/make-site-readable-by-ai-agents/) and [how to check whether AI crawlers can reach your site](/how-to-check-ai-crawler-access/). The [AI readiness hub](/ai-readiness/) lists every article and tool in this set.
