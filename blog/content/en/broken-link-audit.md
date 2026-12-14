A broken link audit starts from the sitemap, requests every URL, records the final status, and then checks the links inside each page that answered `200`. Most dead links are on pages that load fine, so a check of the sitemap alone misses them.

## Start from the sitemap, then go inside

The sitemap is your own list of pages you want indexed. It is the right starting point because it is finite and it should be clean. Use it in two passes:

1. **URL pass.** Request every `<loc>` and record the final status, the redirect chain and the response time.
2. **Link pass.** For each URL that returns `200`, parse the HTML and collect the `href` values. Resolve relative URLs against the page URL, then request the internal targets.

The second pass finds the links that matter to readers and crawlers: a moved documentation page, a deleted article in a "related" block, a footer link to a page that no longer exists. If you run only the first pass, the site looks healthy while every article points at a dead page.

Keep the crawl shallow. Links on the sitemap pages, one level deep, catch almost everything for a content site. Going deeper costs time and finds links in places nobody maintains.

## The status codes and what they mean

- **`200`** is fine. A `204` on a page URL is not: a page that returns no content is a broken page.
- **`301` and `308`** are permanent moves. Not broken, but every internal link should point at the final URL. A chain of three redirects wastes time and splits signals.
- **`302` and `307`** are temporary. Treat an internal link to a temporary redirect as a problem, because it will break when the temporary target goes away.
- **`404`** is missing. Either the page is gone for good, or the link is wrong.
- **`410`** says the page was removed on purpose. It is the honest answer for deleted content.
- **`401` and `403`** usually mean access control or bot protection. Check whether a browser can open the page; a `403` for your checker alone is not a broken link.
- **`429`** means your checker is too fast. Slow down and read `Retry-After`; do not count it as a failure.
- **`5xx` and timeouts** are server problems. Retry once after a short pause before you report them.

A timeout is not a `404`. Mixing them sends people to fix the wrong thing.

## A method that does not hammer the site

A checker is a small crawler and should behave like one:

- **Concurrency of five to ten requests**, not fifty. A content site does not need more, and shared hosting will rate-limit you.
- **A real user agent** with a contact URL, so an operator can see who you are.
- **A timeout of 10 to 15 seconds** per request, with one retry on a network error.
- **`HEAD` first, `GET` on failure.** Some servers reject `HEAD` or answer it from a different path. If `HEAD` fails, confirm with `GET` before you record it.
- **Cache-busting off.** Do not add query parameters, and do not follow `noindex` pages into the report. You are testing the URL as published.

Run the audit from one machine on a normal connection. Results from a datacenter IP can differ because of a WAF, so record where the audit ran.

## Check links inside the page, not only the top level

When you parse an HTML page, three details cause false results:

- **`<base href>`** changes how relative URLs resolve. The HTML parser handles it; a naive string join does not.
- **Fragment links** (`/docs/api/#limits`) point to an ID on the target page. The page can return `200` and the anchor can be missing. Check the `id` if the anchor matters.
- **Non-HTTP schemes** (`mailto:`, `tel:`, `javascript:`) are not links to test.

Store the source page with each broken target. A report that says "`/pricing` is `404`" is less useful than "`/pricing` is `404`, linked from 14 pages, first seen 2026-11-02".

## Fix in the right order

Work by status class, not by page order:

1. **`410` and `404` with no replacement.** Remove the link or point it to the closest live page. If the content moved, redirect the old URL and update the internal link to the new one.
2. **Redirect chains.** Change every internal link to the final URL, then check whether the redirect can be removed.
3. **`403` and `429`.** Investigate before calling them broken. These are often access rules, not missing pages.
4. **Anchors.** Add the missing `id` or change the fragment.

After the fixes, rerun the same audit with the same settings. Comparing two runs is how you see that a fix worked and that nothing new broke.

## Schedule it and keep the history

Links break on a schedule you do not control: a vendor deletes a page, a contributor edits a URL, a section is renamed. A monthly audit is enough for a small site, weekly for documentation with many external links.

Save each run as a dated file with the URL, status and source page. Then the diff between runs answers the question that matters: which links broke since last time. That is also the habit that keeps a sitemap honest; [sitemap hygiene](/sitemap-hygiene/) covers the URL list itself, and [RSS feed hygiene](/rss-feed-hygiene/) covers the feed links that point at the same pages.

## How to do it with Sitemap Broken Link Checker

1. Open the [Sitemap Broken Link Checker](https://actorlanding.codered-engine.workers.dev/en/sitemap-broken-link-checker) and start a run with your sitemap URL.
2. Let it read the sitemap and request every URL. Read the count first: it should match what you expect.
3. Review the failures by status class, and confirm the `403` and `429` entries by hand before you change anything.
4. Export the result and keep it with the date, so the next run has a baseline.
5. Fix the links, deploy, and run it again. Then compare the two files.

For the pages themselves, open the free [sitemap checker](https://freetools.codered-engine.workers.dev/tools/sitemap-checker) first; a sitemap that never parsed makes a broken link report meaningless.

## FAQ

### Is a redirect a broken link?

Not by itself. A permanent redirect that ends at `200` works for readers. It is still a link to fix, because the internal link should point at the final URL, and long chains are slow.

### Should I use 404 or 410 for removed pages?

Use `410` when the removal is permanent and you are sure the page will not return. Use `404` when the content may come back or you are not certain. Both remove the page from a crawl; `410` states the intent.

### How often should I run a broken link audit?

Monthly for a small site, weekly for documentation with many external links, and after every large content migration. The comparison between runs is more useful than a single result.
