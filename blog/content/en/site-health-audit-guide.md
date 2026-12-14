A site health audit is one pass over the things that quietly break: status codes, redirects, security headers, structured data, crawler access and links. The value is not the first run. It is the second run, with the same URL list and the same rules, so you can see what changed. A monthly pass of an hour catches the drift that daily monitoring misses because monitoring only checks whether the site answers.

## Freeze the URL list first

Start with a list, not a crawler. Pick the pages that carry the site's job: home, pricing, signup, login, documentation entry, API reference, status page, and one page per product. Ten to thirty URLs is enough for most sites.

Store the list in the repository, one URL per line. That list is the audit's scope. When a page is removed, remove it in a separate commit with a reason, so the next diff shows a decision rather than an accident.

If the site has a sitemap, compare the list with the sitemap once. URLs in the sitemap that are not on the list are a signal: either the sitemap is too broad or the audit is too narrow. Fix the smaller problem.

## Check status codes and redirects

For each URL, record three facts: the final status, the number of redirects, and whether the final URL matches the canonical.

```bash
while read -r url; do
  curl -sS -o /dev/null -L --max-redirs 5 \
    -w "%{http_code} %{num_redirects} %{url_effective}\n" "$url"
done < urls.txt
```

Read the output with three rules:

- **200 is the only pass.** A 301 that ends at 200 is a redirect chain, not a failure, but a page that redirects to a different page is often a content problem.
- **404 on a page you listed is a finding.** Either the page moved or the list is stale. Both need a decision.
- **403 and 429 are not "down".** They are access decisions. A 403 on a page that should be public is usually a bot rule or a WAF, and it matters for agents as much as for people.

Do not check only the homepage. The most expensive failures are on pricing, documentation and legal pages, because those are the pages people and agents need before they commit.

## Check headers and structured data

Headers are cheap to audit and slow to notice in production. For each URL, look at the security headers and the content type:

```bash
curl -sSI https://example.com/ | grep -Ei '^(strict-transport|content-security|x-frame|referrer|permissions|content-type)'
```

Record what is present and what is missing. A site can be fine without every header, but the same gap on every page is a policy, not an accident. Decide which headers are required, write the decision down, and check that the edge and the origin agree.

For structured data, parse the JSON-LD blocks and confirm four things: the JSON is valid, the types match the page, the required fields are present, and the URLs match the canonical. A `BreadcrumbList` that points at the wrong path is worse than none, because it gives a machine a false map.

If you want a fixed checklist for the agent-facing side of this pass, [what agent readiness means for a website](/what-is-agent-readiness/) covers the checks that apply to crawlers and agents rather than browsers.

## Check crawler access and agent files

Fetch `robots.txt` and read the rules that apply to AI user agents. Then fetch `llms.txt`, if it exists, and test every link in it. Two failures are common:

- A `User-agent: *` block with `Disallow: /` that also catches the AI crawlers. The site looks open in a browser and closed to machines.
- A bot challenge in front of the whole domain. The HTML is readable in a browser because JavaScript runs; a crawler without JavaScript sees the challenge page.

Also check that the response is not a login wall for the pages agents need. Pricing and documentation are the usual casualties.

## Check links, sitemaps and feeds

Run a link check inside each page, not only on the list. Internal links break when a route changes, and the page that still returns 200 can be full of dead links.

The sitemap and the feed deserve their own pass:

- Every URL in the sitemap should answer 200 directly.
- `lastmod` should change only when the content changes.
- The feed should parse, with absolute links and stable item ids.

A sitemap check and a broken link check are separate jobs. A page can be missing from the sitemap and still work, or be in the sitemap and return 404. [Run a broken link audit from the sitemap](/broken-link-audit/) describes the second case in detail.

## Record a baseline and compare

An audit without a record is a one-off. Write the result down in a file with the date, the URL list version and one line per finding: URL, check, status, owner. Keep it in the repository next to the URL list.

On the next run, compare four numbers: URLs checked, URLs passing, findings by check, and findings still open from last time. The last number is the useful one. A site can add new findings while fixing old ones, and the total hides that.

Set a small rule for what counts as a regression, for example: a new 404, a removed security header, a worse audit score, or a sitemap URL that stopped answering 200. Regressions get fixed before new work. If the monthly pass is the part you keep postponing, [the audit](/audit) runs the agent-facing part once, on one site, and writes the findings down for you.

## How to do it with the Site Health Audit

1. Open the [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) on Apify and read the input fields on the actor page.
2. Paste the URLs from your list, one per line, and start the run.
3. Read the output per URL: status, response facts, header findings and the checks that failed.
4. Copy the findings into the baseline file, with the run date.
5. Re-run on the same list next month and compare the open findings.

For the availability side of the same job, [uptime monitoring that reports the truth](/uptime-monitoring-guide/) explains interval and threshold choices. The audit answers "is this page correct", monitoring answers "is it up right now", and a site needs both.

## FAQ

### How often should a site health audit run?

Monthly for most sites, weekly for a site that deploys often. The audit is a review, not an alert. Daily monitoring covers outages; the audit covers drift in headers, links and structured data.

### Should the audit crawl the whole site?

Start with a fixed list and add a bounded crawl later. A full crawl produces duplicates and redirect variants, and the findings get harder to compare between runs.

### What is the first thing to fix after an audit?

The regression with the widest reach: a broken page that agents and people both need, or a header or crawler rule that affects every URL. Cosmetic findings can wait for the next pass.
