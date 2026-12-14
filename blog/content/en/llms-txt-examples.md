Three complete `llms.txt` files cover most sites: a documentation site, a product site and a small blog. They share the same skeleton, and the differences show what to put in each section. Copy the structure, not the content.

## Example 1: a documentation site

Documentation is the easiest case. The client wants the start page, the reference and the guides, in that order.

```text
# Acme Queue

> Durable job queue with a REST API and SDKs for Node, Python and Go.

## Start here

- [Quickstart](https://acme.dev/docs/quickstart): install the SDK, create a queue, enqueue one job.
- [Concepts](https://acme.dev/docs/concepts): queues, workers, retries and visibility timeouts.
- [Self-hosting](https://acme.dev/docs/self-hosting): Docker and Compose setup with Postgres.

## Reference

- [REST API](https://acme.dev/docs/api): every endpoint, payload and error code.
- [Node SDK](https://acme.dev/docs/sdk-node): client methods and typed options.
- [CLI](https://acme.dev/docs/cli): commands for local runs and migrations.

## Optional

- [Changelog](https://acme.dev/changelog): dated releases, newest first.
- [Status](https://status.acme.dev/): current state of the hosted service.
```

Why it works: the summary says what the product is in one line, the sections follow the order a developer needs them, and each note starts with a verb. The reference section uses one page per SDK because a client that wants the Python client should not have to read the Node page first.

## Example 2: a product site

A product site has more pages that are not docs: pricing, security, a status page. Keep those out of the documentation section. A client that reads `llms.txt` to answer "what does this cost" should find the pricing page immediately.

```text
# Northwind Analytics

> Web analytics for teams that want event-level data without a third-party script on every page.

## Product

- [Overview](https://northwind.example/): what the product does and how data flows.
- [Pricing](https://northwind.example/pricing): plans, event limits and overage rules.
- [Security](https://northwind.example/security): data regions, retention and subprocessors.
- [Status](https://status.northwind.example/): current service state and recent incidents.

## Documentation

- [Install](https://northwind.example/docs/install): add the tracker to a site or a server.
- [Event schema](https://northwind.example/docs/events): required fields and naming rules.
- [API](https://northwind.example/docs/api): query and export endpoints.
- [Limits](https://northwind.example/docs/limits): rate limits, payload sizes and quotas.

## Optional

- [Blog](https://northwind.example/blog): product and engineering posts.
- [Changelog](https://northwind.example/changelog): dated changes.
```

Two details matter here. The pricing page is linked with its real URL, not a marketing path that redirects. The status page sits on its own subdomain, which is normal, and it is listed because "is it up right now" is a question a client may need to answer.

## Example 3: a small blog

A blog does not need every post in the file. It needs the index, the about page, the feed and a few evergreen articles.

```text
# Studio Notes

> Writing about web performance, static sites and small tools.

## Main

- [Home](https://notes.example/): index of all posts, newest first.
- [About](https://notes.example/about): who writes here and what the blog covers.
- [RSS](https://notes.example/rss.xml): full feed of posts.

## Start with these

- [Why static sites still win](https://notes.example/static-sites): hosting, builds and trade-offs.
- [A checklist for Core Web Vitals](https://notes.example/cwv-checklist): what to measure and in which order.
- [Writing docs that answer one question](https://notes.example/docs-one-question): structure and examples.

## Optional

- [Archive](https://notes.example/archive): every post by year.
```

Note the RSS link. A feed is a machine-readable index that a client can follow, and listing it costs one line. The "Start with these" section is the useful part: it gives a client a short path into the site instead of a wall of links.

## What the three examples have in common

- **One H1 and one blockquote.** The name, then a summary a person could repeat.
- **Sections named by purpose.** "Start here", "Reference", "Product". Not "Links" or "More".
- **Absolute URLs.** Every link works when copied out of the file.
- **One sentence per link.** The note says what the page gives, not how good it is.
- **A short file.** Between ten and twenty links. The rest belongs in the sitemap.
- **No HTML, no tables, no tracking parameters.** Plain Markdown, stable URLs.

Two anti-patterns appear in most broken examples. The first is a file that repeats the sitemap: hundreds of links with no notes, which is harder to use than the sitemap itself. The second is a file that lists pages which no longer exist, usually because it was written once by hand and never updated.

## How to check an example against a live site

Fetch the file as a client would, then check the links:

```bash
curl -sS -D - https://example.com/llms.txt -o /tmp/llms.txt
grep -oE 'https?://[^) ]+' /tmp/llms.txt | while read -r u; do
  printf '%s %s\n' "$(curl -sS -o /dev/null -w '%{http_code}' -L "$u")" "$u"
done
```

A link that answers anything other than `200` is a fix, not a warning. So is a file served with `text/html`, or one that requires a cookie.

## How to do it with llms.txt checker

The [llms.txt checker](https://freetools.codered-engine.workers.dev/tools/llms-txt-checker) fetches the file, checks the content type and parses the links, which is the fastest way to see whether a copied example actually works.

1. Open the checker and enter the site URL or the direct path to `llms.txt`.
2. Confirm the file is served as plain text and starts with an H1.
3. Read the link results. Fix every non-200 target, then re-run.
4. Compare the sections with your site map. Remove anything that is not a page a client would open.

If you have not written the file yet, [llms.txt: a practical guide for site owners](/llms-txt-guide/) covers the format and the server details. If you already have one and it underperforms, [Common llms.txt mistakes and how to fix them](/llms-txt-mistakes/) lists the usual causes.

## FAQ

### Can llms.txt link to pages on other domains?

Yes, links can point anywhere. Keep them to pages that belong to the same product or documentation set. A file full of external links is a bookmark list, not a map of the site.

### Should the llms.txt file list every blog post?

No. Link the index, the feed and a few evergreen posts. A client that wants the full list can read the sitemap or the RSS feed, and those stay current without editing the file.

### Do the notes after each link need to be full sentences?

No. A short phrase is enough, as long as it says what the page contains. "Endpoints, payloads and error codes" is a good note. "Great docs" is not.
