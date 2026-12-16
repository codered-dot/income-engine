ChatGPT can read your site only when a fetch reaches a page and the reply contains usable HTML. Three separate OpenAI user agents do that work, and any one of them can be stopped by a `robots.txt` line, a `noindex` tag or a bot challenge at the edge. The useful test is not "is my site visible to AI" but "which of the three paths is closed, and where".

## The three fetches behind a ChatGPT answer

OpenAI publishes separate user agents for separate jobs, and `robots.txt` treats them as separate clients:

- **GPTBot** collects pages for training and for refreshing the corpus.
- **OAI-SearchBot** crawls for the search surface that feeds answers.
- **ChatGPT-User** fetches one URL when a person asks about it or when the model follows a link.

A named group in `robots.txt` overrides the wildcard group. RFC 9309, the standard for the Robots Exclusion Protocol, says a crawler applies the group that names it and ignores `User-agent: *` when a specific group exists. So a wildcard `Disallow: /` plus a named `User-agent: GPTBot` with `Allow: /` gives GPTBot access and leaves every unnamed crawler outside. That detail explains most of the confusing results site owners report.

Blocking GPTBot does not block the other two. A site can be absent from training data and still answer a live question, and the reverse is also true.

## What stops a fetch before the parser sees anything

The first failure is a reply that never reaches your application:

1. A `Disallow` line for the agent in `robots.txt`.
2. A firewall, CDN or bot-protection rule that answers `403` or `429`.
3. A JavaScript challenge that returns a "checking your browser" page with status `200`.
4. A redirect to another host, a login page or a cookie wall.
5. A TLS or DNS failure that only some networks see.

All five look different in a browser and identical in a status-code counter. Test with the real user agent:

```bash
curl -sSI -A "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)" https://example.com/ | head -n 12
curl -sS -A "Mozilla/5.0 (compatible; ChatGPT-User/1.0)" https://example.com/ | grep -c "<p"
```

The first command shows the status and the headers. The second counts paragraph tags in the HTML the server sent, without a browser. A `200` with a challenge page passes the first test and fails the second.

## What stops the parser after the fetch

If the fetch succeeds, the next failure is content the parser cannot keep:

- `<meta name="robots" content="noindex">` or an `X-Robots-Tag: noindex` header on a page you want quoted.
- A canonical that points at a different page.
- Text that exists only after JavaScript runs: prices, specs, opening hours, the answer itself.
- The same text repeated as an image with no alternative.
- A cookie banner that covers the article in the raw HTML.

The last one is common on news and shop templates. The page is fetched, the word count looks healthy, and the first two hundred words are a consent dialog.

## The five-minute test

1. Fetch `https://your-site/robots.txt` and read the groups for `GPTBot`, `OAI-SearchBot` and `ChatGPT-User`.
2. Request the page with each user agent and record the status.
3. Read the first 50 KB of the response and search for the sentence you want quoted.
4. Disable JavaScript in the browser and reload the page.
5. Read the response headers for `x-robots-tag`, `content-type` and any `location`.

One page is enough to start. Choose the page that should answer a customer's question, not the home page.

## The worked example: 167 scored home pages

Our December 2026 index measured 167 scored home pages out of 300 listed domains. The median score was 49 out of 100, and 131 of the 167 scored pages received grade F. A further 98 domains never reached a score at all: the audit stopped because the site returned no usable `robots.txt` and the crawl respected that.

The detail matters more than the headline. On those 167 pages the AI crawler access check passed 143 times, so a blocked crawler was not the usual cause. Content extractability passed only 61 times; on 99 pages it was partial. In plain terms: most of these sites let the crawler in and then gave it a page that was hard to lift text from.

That is a measured result for one fixed snapshot, not a forecast for your site. It also does not measure answers: the index reads pages, it does not ask ChatGPT questions.

## What the machine check cannot tell you

A check that fetches one URL has limits, and they are worth stating before you trust a score:

- It reads one page of one domain, not every page.
- It does not render JavaScript, so it sees what the server sends.
- It cannot prove that OpenAI will fetch the page tomorrow, or that any answer will cite it.
- It reads `robots.txt` as a rule set; it does not test whether a firewall in front of the site obeys the same rules.
- A cached result can be up to 24 hours old, so a fix may not show at once.

## How to do it with the ChatGPT visibility checker

The ChatGPT visibility checker runs the fetch-and-read part in one request. Paste a domain, then read the result in this order:

1. **The three agents.** Each line names the rule that applies and the exact `Disallow` line when one blocks it.
2. **The noindex tag.** A tag on the home page affects the home page. Check other templates separately.
3. **llms.txt.** The checker reports whether the file exists and has a title. The file is a map, not a key; it does not grant access.
4. **Visible words.** A low count usually means the text is built in the browser. Compare it with what you see with JavaScript on.
5. **Fix one item and run it again.** One change is easier to confirm than five.

Check it yourself: run the [ChatGPT visibility checker](https://codered-dot.github.io/income-engine/tools/chatgpt-visibility-checker/) on the page that should answer a customer question. It shows which of the three OpenAI agents can fetch it.

For the text side, the [AI readability checker](https://codered-dot.github.io/income-engine/tools/ai-readability-checker/) shows what a fetch returns from a single page: words, headings, alt text and meta. Run it after the access check, not instead of it.

The [December 2026 report](https://blog.codered-engine.workers.dev/state-of-ai-readiness-december-2026) prints the numbers above with their snapshot date and the limits of each check. Read [why your sitemap and schema mean nothing to an agent](/sitemap-schema-ai-agents/) if the fetch works and the page still is not used, and [test whether an agent can complete a task](/can-an-agent-complete-a-task/) when the question moves from reading to doing. The mechanism in full, from the fetch to the extraction, is in [why ChatGPT cannot read your website](/why-cant-chatgpt-read-my-website/).

## FAQ

### Does ChatGPT respect robots.txt?

OpenAI documents that its crawlers respect `robots.txt`. The rule that applies is the most specific group for the user agent, and a named group overrides `User-agent: *`. A site that blocks all crawlers in the wildcard group is invisible to every agent that follows the standard, including the three OpenAI agents.

### Is a 200 status enough to prove the page is readable?

No. A bot challenge, a consent wall or an empty app shell can all return `200`. Read the body of the response and look for the sentence you want quoted. If it is not in the HTML the server sends, a crawler that does not run JavaScript will not see it.

### Does adding llms.txt make ChatGPT read my site?

There is no OpenAI documentation that says ChatGPT reads `llms.txt`. The file can help a client that chooses to look for it, but it does not grant access and it does not replace `robots.txt`. Access and server-rendered HTML decide the result; the file is an optional map on top.
