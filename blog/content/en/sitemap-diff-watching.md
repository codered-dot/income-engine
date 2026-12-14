A sitemap can return `200` and still lose a third of its URLs. Watching the difference between two snapshots shows what appeared, what vanished and what changed, which a URL count alone can never tell you.

## Why totals hide problems

A count is one number. Two very different sitemaps can produce the same one:

- A deploy removes 200 old articles and adds 200 tag pages. The total is unchanged; the content is not.
- A generator bug drops the documentation section and adds the same number of duplicate URLs.
- A host change rewrites every URL from `example.com` to `www.example.com`. The count is identical and every old URL is gone.

A monitor that checks only "sitemap returns 200 with N URLs" passes all three. A diff catches each one on the first run.

## What to store in a snapshot

Store more than the URL list. A useful snapshot has:

- the fetch time and the HTTP status;
- the sorted list of URLs, deduplicated;
- a map of URL to `lastmod`, when the sitemap provides one;
- the count, and a hash of the sorted list;
- for a sitemap index, the child sitemap URLs and their status.

Write one file per run, named by date and time. Keep at least 30 days, and keep the first snapshot of each month for a longer view. A diff needs two files; a trend needs many.

## Compare sets, not strings

Normalize before you compare, or the diff will be full of noise:

- **Sort and deduplicate.** XML order is not meaningful.
- **Decode entities.** `&amp;` in the XML is `&` in the URL.
- **Normalize the trailing slash** to whatever your canonical form uses. `/docs` and `/docs/` are one page.
- **Keep the host as published.** Do not rewrite `http` to `https` in the comparison; a scheme change is a real change worth seeing.
- **Do not strip query strings** unless your site treats them as equal. A sitemap should not contain tracking parameters, but if it does, that is a finding.

Then compute three sets: added, removed, and changed `lastmod`. That is the whole report.

A compact report is enough:

```text
sitemap   https://example.com/sitemap.xml
snapshot  2026-12-02T06:00:00Z  status 200  urls 1840
baseline  2026-12-01T06:00:00Z  urls 1840
added     12   /posts/feed-hygiene/ ...
removed   3    /docs/old-api/ ...
lastmod   117
```

Three numbers and two short lists tell an operator more than a dashboard with a line chart.

## Read the diff like an operator

Each part of the diff has a likely cause:

- **Added URLs** are new content, a new section, or a generator that started listing pages it used to skip. Check a sample.
- **Removed URLs** are deleted content, a renamed section, or a broken generator. This is the part that needs a human.
- **Changed `lastmod` on many URLs at once** usually means the generator writes the deploy time. That is a bug, not an update.
- **A child sitemap that disappeared from the index** is a section that stopped being generated. The parent still returns `200`.

Set an alert threshold you can defend. For a small site, "more than 20 URLs removed" or "more than 5 percent of the sitemap removed" is a reasonable trigger. A single removed URL is normal; a hundred is a deploy problem.

## Watch the index, not only the leaves

If the site uses a sitemap index, the index is the first thing to check. A child file can return `404` while the index still lists it, and the index itself can return `200` with fewer children.

For each child:

- does it return `200` and parse;
- how many URLs does it hold;
- did that count change since the last run.

A child that drops from 4,000 URLs to 40 is a generator failure that a total count across all children might hide.

## Put the result where someone reads it

A diff is only useful if it reaches a person. Options, from simple to complete:

1. A daily text file with the counts and the first 20 added and removed URLs.
2. A webhook on a threshold, with the full lists attached.
3. A dashboard that shows the URL count over time and the last diff.

Keep the raw snapshots either way. When something goes wrong, the question is always "when did this URL disappear", and only the history answers it.

Take the first snapshot right after a deploy you trust. A baseline from a broken state makes every later diff look normal, and the one real removal gets lost in the noise.

## How to do it with Sitemap Broken Link Checker

The difference that matters is the URL that disappeared, and a check that reads every URL in the sitemap will name it.

1. Open [Sitemap Broken Link Checker](https://actorlanding.codered-engine.workers.dev/en/sitemap-broken-link-checker) and start a run with the sitemap URL.
2. Keep the output as the baseline: one row per URL with its status.
3. Run it again after the next deploy, or on an Apify schedule.
4. Compare the two lists. A URL that is gone from the sitemap, or no longer returns 200, is the change you wanted to see.
5. Confirm a sample of each against the live site, and keep the runs for at least a month.

Do the hygiene pass first: a sitemap full of redirects makes every diff noisy. [Sitemap hygiene](/sitemap-hygiene/) covers the URL rules, and [RSS feed hygiene](/rss-feed-hygiene/) covers the other list of URLs your readers and agents consume.

## FAQ

### How often should I compare sitemap snapshots?

Daily for a site that deploys often, weekly for a small blog. The comparison is cheap, and a daily baseline makes the "when did it disappear" question easy to answer.

### Is a removed URL always a problem?

No. Deleted content and renamed sections remove URLs on purpose. It is a problem when the removal was not intended, when it happens in bulk, or when the URL still receives traffic.

### Should a lastmod change count as a diff?

Yes, but as a separate category. Many `lastmod` values changing at once usually means the generator writes the deploy time, which makes the value useless to crawlers.
