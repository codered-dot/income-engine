`robots.txt` sets crawl permission. `llms.txt` gives context. They sit at the same root, they are both plain text, and they do different jobs. Mixing them up leads to a site that either blocks the clients it wanted to invite or invites clients to pages it meant to protect.

## Two files, two jobs

`robots.txt` is a rule set for crawlers. It says which user agents may fetch which paths, and where the sitemap is. It is old, widely supported, and followed by well-behaved crawlers as a matter of convention rather than enforcement.

`llms.txt` is a map for AI clients. It lists a small set of important pages with a one-line note on each. It does not grant or deny access. It is a pointer file, written in Markdown, read by clients that choose to fetch it.

Put in one line: `robots.txt` answers "may I crawl this?", `llms.txt` answers "what is worth reading here?".

## What robots.txt controls

A `robots.txt` file is read from the site root and applies to the whole host. The parts that matter for AI traffic:

- **User-agent groups.** A group for `*` applies to everything not named separately. Named groups override the wildcard for that agent.
- **Allow and Disallow paths.** Prefix matching, with `*` and `$` for wildcards in most implementations.
- **Crawl-delay.** Supported by some crawlers, ignored by others. Do not rely on it for load control; use rate limits at the edge.
- **Sitemap.** An absolute URL to the sitemap. One line, no group needed.

A block in `robots.txt` is a request. A crawler that ignores it will still fetch the page, and a firewall that blocks the crawler makes the file irrelevant. This is why `robots.txt` is a policy statement, not a security control.

## What llms.txt provides

`llms.txt` is a curated list. It has no permission semantics. A few practical consequences follow:

- **It can point at a blocked page.** The link still appears; the fetch still fails. Nothing in the file changes the crawler's rules.
- **It can list a page a crawler cannot parse.** A link to a JavaScript-only page gives a client a URL that returns an empty shell. The file is correct and the result is still useless.
- **It is not read by search engines for ranking.** It is read by AI clients and tools that choose to look for it.
- **It has no standard enforcement.** There is no validator that every client agrees on, which is why a checker and a link test are worth running.

The value of the file is selection and context. It tells a client which pages matter and what each one contains. That is a different job from permission.

## Where they touch

The two files do overlap in one place: discovery. `robots.txt` points at the sitemap. The sitemap lists every canonical URL. `llms.txt` picks the handful that deserve a note. A healthy site has all three, each doing its part:

1. `robots.txt` states the crawl policy and names the sitemap.
2. The sitemap lists canonical URLs with `lastmod` dates.
3. `llms.txt` gives the short, annotated entry points.

The other overlap is policy. If you decide to block a crawler for training but allow it for search, the decision belongs in `robots.txt` and possibly at the firewall. It does not belong in `llms.txt`, and a line there will not enforce anything.

## Mistakes that come from mixing them

These are the ones that show up in real audits:

- **`Disallow` lines inside `llms.txt`.** They do nothing. A client that reads `llms.txt` is not looking for crawl rules there.
- **A note in `robots.txt` that points to `llms.txt` as if it were a rule.** A comment is fine, but the crawler will not act on it.
- **Blocking in `robots.txt` and expecting the pages to disappear from summaries.** Some clients respect the block; others already have the content. The block changes future crawling, not past copies.
- **Allowing everything in `robots.txt` and assuming that is enough for agents.** It is not. Access also depends on the firewall, and readability depends on the markup.
- **Using `llms.txt` as a sitemap.** A file with every URL and no notes is harder to use than the sitemap and duplicates maintenance.
- **Forgetting the sitemap line.** The most common omission in a small `robots.txt`. It costs one line and helps every crawler.

## A correct pair for one site

Here is a pair that agrees with itself. The policy allows AI crawlers, the sitemap is declared, and `llms.txt` lists the pages a client should open first.

```text
User-agent: *
Allow: /
Disallow: /admin/
Disallow: /search

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

Sitemap: https://example.com/sitemap.xml
```

```text
# Example Docs

> Documentation for a hosted search API with SDKs and a REST endpoint.

## Start

- [Quickstart](https://example.com/docs/quickstart): index a first collection and run a query.
- [API reference](https://example.com/docs/api): endpoints, auth and errors.

## Product

- [Pricing](https://example.com/pricing): plans and query limits.
- [Status](https://example.com/status): current service state.
```

Notice what is missing: no `Disallow` in `llms.txt`, no note about AI training in `robots.txt`, and no page in `llms.txt` that `robots.txt` blocks. That consistency is the point. A client that reads both files gets one story.

## How to do it with robots.txt generator

The [robots.txt generator](https://tools.codered-engine.workers.dev/robots-txt-generator) builds the rule file from the crawlers and paths you choose, so the syntax is right before you deploy it.

1. Open the generator and add the user-agent groups. Start with `*`, then add the AI crawlers you want to treat differently.
2. Add the paths to block, one prefix per line. Keep the list short and specific.
3. Add the sitemap URL.
4. Generate the file, save it as `robots.txt` and deploy it at the root.
5. Fetch `https://your-site/robots.txt` and confirm the response is `text/plain` and the rules are the ones you meant.

Then write the `llms.txt` file separately, from the same page list that builds the sitemap. The format and the server details are in [llms.txt: a practical guide for site owners](/llms-txt-guide/), and the cases that go wrong are in [Common llms.txt mistakes and how to fix them](/llms-txt-mistakes/).

## FAQ

### Does llms.txt override robots.txt?

No. `llms.txt` has no permission semantics. If `robots.txt` disallows a path, or a firewall blocks the crawler, a link in `llms.txt` does not change that.

### Do I need both files?

Yes, if you want both jobs done. `robots.txt` is the crawl policy that every crawler looks for. `llms.txt` is the curated map that AI clients may use. One does not replace the other.

### Can I block AI training but still be readable to AI search?

Sometimes, by naming the crawlers in `robots.txt` and adding firewall rules for the ones you want to stop. The result depends on which crawler each product uses, and some products share a crawler for search and training. Test each user agent separately before you publish the policy.
