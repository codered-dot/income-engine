A sitemap and a JSON-LD block help an agent only when it can find the file, tie the markup to a named entity, and trust that the markup matches the page. Three failures break that chain: the sitemap cannot be found or used, the schema names no entity, or the schema describes something the page does not do. Fix those three and the files start to carry weight; leave one broken and the pair adds nothing an agent can act on.

## Three failures an agent cannot work around

### 1. The sitemap cannot be found or used

The Sitemap protocol is small. URLs must be absolute and use the same host as the sitemap, the root element is `urlset` or `sitemapindex`, and `lastmod` is optional. An agent still needs two more things that the protocol does not enforce: a `Sitemap:` line in `robots.txt`, and a `lastmod` that changes when the page changes.

A sitemap that returns `200` and lists relative paths is unusable. So is one that mixes `www` and bare hostnames, or one that still lists a page after it moved. The file is a claim about which URLs you own. When the claim is wrong, an agent has no reason to prefer it over a link it found on the page.

### 2. The markup names no entity

A JSON-LD block that parses is not yet useful. Agents look for a named entity they can attach facts to: an `Organization` with `name` and `url`, a `WebSite` with `name` and `url`, and a `BreadcrumbList` that shows where the page sits. `logo` helps when a client wants to show one.

The common failure is a graph of types with no identity: `{"@type":"Organization"}` with a name that does not match the visible brand, a `url` that points at a different domain, or no `@id` to join the nodes. A parser accepts it and learns nothing it can reuse on the next page.

### 3. The markup describes something the page does not do

Agents act on `potentialAction`, `SearchAction` and `FAQPage`. A `potentialAction` that names a `target` no endpoint answers, a `SearchAction` for a search box the site does not have, or an `FAQPage` whose answers are not visible on the page are all worse than no markup. The page now makes a promise the site cannot keep, and the next step fails after the agent has already chosen it.

## Test the sitemap like an agent

Start with discovery, then read the file as data:

```bash
curl -sS https://example.com/robots.txt | grep -i "^Sitemap:"
curl -sSI https://example.com/sitemap.xml | head -n 8
curl -sS https://example.com/sitemap.xml | grep -c "<loc>"
```

A passing result has a `Sitemap:` line, a `200`, `application/xml` or `text/xml`, and a `loc` count that matches the pages you expect. Then check three properties by eye or with a small script:

- Every `loc` starts with `https://` and the same host.
- Every URL you care about has a `lastmod` in `YYYY-MM-DD` form.
- No `loc` returns a redirect or a `404`.

The third check is the one people skip. A sitemap is a list of promises, and a moved page breaks the promise even when the XML is valid.

## Test the schema like an agent

Fetch the page as a crawler, then parse every block:

```bash
curl -sS https://example.com/ | grep -o 'application/ld+json' | wc -l
```

Count the blocks, then open each one and answer four questions:

1. Does it parse as JSON with no trailing comma?
2. Is there an `Organization` or `WebSite` with `name` and `url`?
3. Does the `url` in the markup equal the page's canonical URL?
4. Does every action in the markup exist on the page?

If you cannot answer question four with a URL that answers a request, remove the action. A smaller graph that is true beats a larger one that is decorative.

## The worked example: 167 scored home pages

Our December 2026 index scored 167 home pages out of 300 listed domains. The median score was 49 out of 100, and 131 of the 167 scored pages received grade F.

Two numbers from that snapshot belong in this article, and one does not. The structured data check gave full points to none of the 167 pages and partial credit to 95, so markup that parses but names no usable entity was the normal case. The sitemap check, by contrast, gave zero points to all 167. A result that uniform says more about the rule than about the web, so the report marks it as a limit and makes no claim about sitemaps. We do not use it as evidence here.

That leaves a measured statement: in this snapshot, structured data was the check most often half-done, and the sitemap check could not tell us anything. The numbers describe one fixed date and one home page per domain. They are not a forecast for your site.

## How to do it with the sitemap and schema checker

The [sitemap and schema checker for AI](https://freetools.codered-engine.workers.dev/tools/ai-sitemap-schema-checker) reads both files with agent use in mind. Paste a domain and read the result in this order:

1. **Sitemap URLs.** Absolute `https`, one host, and a count you recognise.
2. **lastmod coverage.** Missing dates are a warning, not a failure; wrong dates are worse than none.
3. **The `Sitemap:` line.** If `robots.txt` does not name the file, find out how crawlers are expected to discover it.
4. **JSON-LD blocks.** The checker counts the blocks that parse and lists the `@type` values.
5. **Entity and action types.** `Organization` with `name` and `url`, `WebSite`, `BreadcrumbList`, `FAQPage` or `potentialAction`.

Fix the sitemap first. It is the cheaper change and it decides which pages the rest of the work applies to. Then fix one schema type at a time and re-run the check.

The [December 2026 report](https://blog.codered-engine.workers.dev/state-of-ai-readiness-december-2026) prints the figures above next to the checks that produced them, including the sitemap limit. If the crawler cannot reach the page at all, start with [can ChatGPT read your website](/can-chatgpt-read-your-website/). If the markup is fine and the task still fails, read [can an agent complete a task on your site](/can-an-agent-complete-a-task/).

## What the check cannot see

The checker reads the sitemap file and the home page's markup. It does not fetch every URL in the sitemap, so a `loc` that returns `404` can pass the file-level check. It does not render JavaScript, so markup injected in the browser is invisible to it. It parses JSON-LD; it cannot confirm that the facts are true. And it does not test an action, so a `potentialAction` that names a dead endpoint can still score as present. Use it to find the structural faults, then test the claims yourself.

## FAQ

### Is a valid sitemap enough for an agent to use it?

No. Valid XML is the minimum. An agent also needs to find the file, usually through the `Sitemap:` line in `robots.txt`, and it needs URLs it can fetch without a redirect. A valid file with relative URLs or mixed hosts fails the second test.

### Do I need Organization and WebSite markup on every page?

No. Put the `Organization` and `WebSite` nodes once, with stable `@id` values, and reference them from the pages. What matters is that `name` and `url` are correct and that the `url` matches the canonical host, so an agent can join the page to the entity.

### Should I remove schema that no longer matches the page?

Yes. Markup that promises an action the site cannot complete is worse than no markup, because the agent spends a step on a target that does not answer. Remove the block or correct it in the same change as the page.
