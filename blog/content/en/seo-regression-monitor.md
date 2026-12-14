A page rarely falls out of search in one step. It loses a line in its head, keeps answering 200, and stops being indexed. Five changes cause most of it, and each is visible in the HTML before it is visible in a traffic report. An SEO regression monitor compares that HTML with the last good copy on a schedule.

## The five changes that remove a page from the index

| Change | What the page shows | Why it costs money |
| --- | --- | --- |
| Canonical moved or removed | A `rel=canonical` on a staging host, a variant, or nothing | Signals go to a URL you do not control |
| `noindex` added | A new directive inside the robots meta tag | The page stays live and leaves the index |
| Title overwritten | Every page shows the same company name | The result stays, the click does not |
| hreflang broken | Links to a URL with 404 or to the wrong market | The wrong page is served to the wrong language |
| Status code changed | 200 becomes 301, 302, 404 or 410 | Content moves, and the old URL carries the signal |

Four of those remove or weaken a page in the index. The broken hreflang does not, so a tool that calls it critical is wrong: it sends searchers in one market to the wrong page, which looks like a ranking problem and is a routing problem.

The title is the other exception. A title replaced by the template removes nothing from the index, only the reason to click, and the click is what earns the money.

## Why you find out late

Every monitor you already have reports something else. An uptime check sees 200 and calls the page healthy: right about the server, wrong about the page. A crawl report runs weekly or monthly, so a `noindex` that lived four days is invisible to it. Search Console and its equivalents lag as well: the report arrives after the crawl, the crawl after the change, and the traffic curve after the impression curve.

So compare the minute after the deploy, not the week after the drop. That needs the previous head, kept where you control it.

## What to compare, field by field

The head holds every signal that decides indexing. Read it from the server response, without a browser: `title` and meta description, the robots meta as a list of directives, `rel=canonical` as an absolute URL, the first `h1`, every `hreflang` link, the `lang` attribute, each JSON-LD block with its parse result, the Open Graph title and image, and the final URL and status code after redirects.

A page that fails to load is not a regression. A 403, a timeout or a 500 becomes an error row, and the stored copy stays as it was.

The comparison has to be one-way. After a redesign a title usually gets better and a stray `noindex` disappears; reporting that teaches the reader to ignore the report. A loss is a regression, an addition is dropped.

Severity should follow indexing, not taste:

- **Critical:** a `noindex` appeared, the title disappeared, a JSON-LD block stopped parsing, or the canonical moved to another host.
- **Warning:** the title changed, the `h1` disappeared, the meta description disappeared, or an `hreflang` set was removed.

A canonical that moves within the same host is a warning on purpose: `/pricing/` to `/pricing` is a fix, `staging.example.com` is not.

## Catch each one on a schedule

1. Store one record per URL: the fields above and the date.
2. Read the same pages daily when they change, weekly when they do not.
3. Compare the new record with the stored one and report only losses.
4. Route critical entries to the person who can revert the deploy, and warnings to a weekly list.
5. Keep `maxPages` low: fifty pages is a run, a whole sitemap is a report nobody opens twice.

Give each check its own switch: a publisher who rewrites titles weekly turns the title check off and keeps the `noindex` check on. Read the final URL after redirects too, because a campaign page that starts redirecting to a country selector is a content swap with no error.

## What the first hour costs

The first hour after a bad deploy is the cheapest hour to fix. The change is in one commit, one person remembers why, and a revert is a deploy that already worked before.

After a day, the old head exists only in a cache and in someone's memory. After a crawl, a page that left the index must be crawled and indexed again, and that is not instant. The click loss in between appears in no log.

The check is small. At $0.003 per page checked, fifty pages cost $0.15 per run, or about $4.50 for a daily run over a month. One page costs three tenths of a cent, and a failed fetch costs nothing.

What we cannot give you is the value of an hour of lost organic traffic for your site. That number is in your own analytics, and any outside figure would be a guess dressed as a benchmark. The monitor does not price the loss; it shortens the window.

## How to do it with SEO Regression Monitor

The [SEO Regression Monitor](https://actorlanding.codered-engine.workers.dev/en/seo-regression-watch) runs that comparison for a list of pages. It costs $0.003 per page checked, with no subscription.

1. List the pages that earn money: the product page, the pricing page, the landing pages of the last campaign.
2. Run once to store a baseline. That run reports `baseline: true` and no regressions.
3. Schedule a daily run behind a deploy pipeline, weekly for the rest.
4. Read `criticalCount` first. The `regressions` array is ordered with critical entries first, so an alert can quote the first item.
5. Revert, then run again. The baseline stays the last good copy, so the fix shows as clean.

This is a real row from a run on `https://apify.com/` on 10 December 2026, run id `iciIcg7aFOIYiuKDG`. The head matched the stored copy, so there was nothing to report:

```json
{
  "url": "https://apify.com/",
  "finalUrl": "https://apify.com/",
  "statusCode": 200,
  "ok": true,
  "baseline": false,
  "regressionsCount": 0,
  "criticalCount": 0,
  "warningCount": 0,
  "regressions": [],
  "title": "Apify: Marketplace of ready-to-run tools for AI",
  "titleLength": 47,
  "canonical": "https://apify.com",
  "noindex": false,
  "nofollow": false,
  "h1Count": 1,
  "jsonLdTypes": ["Organization", "SoftwareApplication", "WebSite"],
  "jsonLdValid": true,
  "hreflangCount": 0,
  "lang": "en",
  "checkedAt": "2026-12-10T07:37:24.547Z",
  "error": null
}
```

A regression row has the same shape and a different body: one entry per lost field, with the type, the severity, the value before and the value after. One line is enough to revert, and a script can route on severity without parsing English.

This page is also [available in German](/de/seo-regression-erkennen/). For the wider technical pass, see [a site health audit you can repeat monthly](/site-health-audit-guide/). When a vendor page is what changed, the other half is [watching a terms of service for changes](/terms-of-service-change-monitor/).

## FAQ

### Does this replace Search Console?

No. Search Console reports what a search engine did, with a delay. This reports what your server returned today. Use both: one for the index, one for the cause.

### How is this different from an uptime monitor?

An uptime monitor checks that the page answers. This one compares the head with the last good copy, and a page can answer 200 for months while its canonical points at a staging host.

### Will it catch a problem on a page I did not list?

No. The list is explicit and a run stops at `maxPages`. That is a feature: a report about twenty pages that earn money gets read, one about eight hundred sitemap URLs does not.
