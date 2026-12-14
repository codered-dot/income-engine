Before a page can be parsed, it has to be fetched. Access is the first gate of agent readiness, and it is the one most often closed by accident: a firewall rule added for bots in general, a rate limit tuned for human traffic, a challenge page that answers every client without a browser fingerprint. This checklist walks through access in the order a crawler experiences it.

## Step 1: Check the response as the crawler

Start with a request that uses a real user agent. Do not test with your browser, because your browser carries cookies, a referrer and a fingerprint that a crawler does not have.

```bash
curl -sS -o /dev/null -w '%{http_code} %{content_type}\n' \
  -A 'Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)' \
  https://example.com/
```

A `200` with `text/html` is the baseline. Three other answers usually mean a problem:

- `403` or `401`: a firewall, WAF rule or authentication layer is in front of the page.
- `429`: a rate limit that counted the crawler as abusive traffic.
- `200` with a challenge page: the body is a JavaScript or captcha screen, not the article.

Repeat the check for the crawlers you care about. Common user agents include `GPTBot`, `ClaudeBot`, `PerplexityBot`, `CCBot`, `Google-Extended` and `Bingbot`. The string matters less than the path: most protection rules treat all non-browser clients the same way, so one blocked crawler usually means all of them are blocked.

## Step 2: Read robots.txt as a rule set

`robots.txt` is served from the site root and read by well-behaved crawlers before they fetch anything. Check three things:

1. **No blanket block for AI agents.** A `User-agent: *` with `Disallow: /` blocks everything that is not named separately. Some sites add this line during a spam wave and forget it.
2. **Named groups are consistent.** If `GPTBot` is allowed but `CCBot` is blocked, be sure that is a decision, not a leftover.
3. **The sitemap is declared.** One `Sitemap:` line with an absolute URL saves a discovery step.

```text
User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

Sitemap: https://example.com/sitemap.xml
```

One caution: a `Disallow` rule does not stop a client that ignores it, and an `Allow` rule does not undo a firewall. `robots.txt` is a signal of intent. The actual access control lives at the network and application layer.

## Step 3: Check bot protection and CDN rules

This is where most accidental blocks come from. The page answers `200` to `curl` from your machine, then `403` from a datacenter IP, or the other way around. Look for:

- **Managed bot rules** that score requests by fingerprint and block anything without a browser-like header set.
- **IP reputation lists** that include cloud provider ranges, where crawlers often run.
- **Rate limits** counted per IP, which can trip a crawler that fetches a sitemap and then many pages.
- **Geo rules** that block countries where the crawler's egress sits.

Test from more than one network if you can. A request from a laptop proves little. The crawler comes from a server, and the rule that stops it may only apply to server traffic.

## Step 4: Confirm the content is in the response

Access is not only a status code. A page can return `200`, pass every firewall, and still contain no readable text because the body is rendered by a script.

```bash
curl -sS https://example.com/article | wc -c
curl -sS https://example.com/article | grep -c '<p'
```

A large HTML response with almost no paragraphs is a warning. So is a `<div id="root"></div>` with the text nowhere in the payload. If the page is a single-page app, decide whether to render on the server for crawlers or to add a static or edge-rendered version. Blocking is cheaper, but it removes the page from the agent's world entirely.

## Step 5: Check the headers that affect access

Some responses are readable but awkward for a client to handle:

- **`X-Robots-Tag`** can carry `noindex` or `noarchive` values that are not visible in the HTML.
- **`Vary`** headers, especially on `User-Agent`, tell caches that responses differ. If you serve different content to different user agents, make sure the crawler variant is the full one.
- **`Set-Cookie`** on every request forces clients to manage state they do not need.
- **`Content-Type`** without a charset can cause a client to guess the encoding, and guessing sometimes fails on non-ASCII text.

```bash
curl -sSI https://example.com/ | grep -iE 'x-robots-tag|vary|set-cookie|content-type'
```

None of these is fatal on its own. Together they decide whether a client can fetch the page cheaply and reliably.

## Step 6: Make the decision on purpose

Access rules should be a written decision, not an accumulation of defaults. For each crawler, choose one of three states:

- **Allowed**: the crawler may read the page, and the firewall does not block it.
- **Blocked by policy**: `robots.txt` names the crawler and disallows it, and the firewall may block it too. This is a real choice, for example for content behind a paywall or for a section still in beta.
- **Blocked by accident**: the state to look for. A rule meant for scrapers catches an AI crawler, nobody notices, and the page quietly leaves the set of pages that agents can use.

Write the three lists down. Review them when a CDN or WAF configuration changes, because that is when accidental blocks appear. If the lists show an accidental block and you want the other five checks done on the same site at the same time, [the audit](/audit) covers access and the rest in one report.

## How to do it with AI crawler robots checker

The [AI crawler robots checker](https://freetools.codered-engine.workers.dev/tools/robots-ai-checker) reads a site's `robots.txt` and shows which AI crawlers it allows, so you can see the gap between intent and rules in one view.

1. Open the checker and enter the site root URL.
2. Read the per-crawler result. Look for crawlers that are allowed by `*` but blocked by a named group, or the reverse.
3. Compare the result with the firewall rules from step 3. A crawler allowed in `robots.txt` and blocked at the edge is still blocked.
4. Fix the rules, then re-run the `curl` check from step 1 to confirm the response changed.

For the wider picture, read [What agent readiness means for a website](/what-is-agent-readiness/) and [Why AI agents cannot read your site](/why-ai-agents-cannot-read-your-site/). The first explains how access fits into the full chain, and the second lists the failure modes that look like access problems but are not.

## FAQ

### Should I allow all AI crawlers?

That is a business decision, not a technical one. Allowing them costs bandwidth and may expose content to summarization. Blocking them removes the chance that an agent recommends or quotes the page. Pick per crawler and write the reason down, so a later firewall change does not silently reverse it.

### Does a robots.txt block stop AI crawlers?

Only for crawlers that respect the file. It is a convention, not an access control. If a block must be enforced, apply it at the firewall or with an authenticated origin, and keep the `robots.txt` rule as a stated policy.

### Why does a page return 403 only to crawlers?

Because a protection layer matches on something other than the URL: missing browser headers, a datacenter IP, a TLS fingerprint, or a rate counter. Find the rule that fires and add an exception for the crawler, or serve the same content to all clients. When the page arrives but the facts differ, the cause is not access, and [why an AI agent sees a different page than your browser](/why-ai-agent-sees-different-page/) covers it.
