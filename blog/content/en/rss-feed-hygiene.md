A feed is a contract with every reader, podcast app and agent that subscribes to it. The contract has five parts: valid XML, absolute links, stable identifiers, correct dates, and items that still match the live pages.

## Know which format you publish

RSS 2.0 and Atom are both fine. They have different required elements, and mixing their rules is a common source of broken feeds.

An RSS 2.0 channel needs `title`, `link` and `description`. Each item needs at least a `title` or a `description`, and a `link` if the item points somewhere. `guid` and `pubDate` are optional in the spec and essential in practice.

Atom needs a feed-level `id`, `title` and `updated`, plus a `link` with `rel="alternate"`. Each entry needs `id`, `title` and `updated`, and a link. Atom dates use RFC 3339; RSS dates use RFC 822. Both are strict.

Pick one format and validate it. A feed that is neither valid RSS nor valid Atom is parsed by luck. The [Feed preview](https://tools.codered-engine.workers.dev/feed-preview) shows the last ten items with their dates and links, and warns when the feed is broken or stale, which is usually the first sign that a parser will drop it.

## Keep the identifier stable

The `guid` (RSS) or `id` (Atom) is how a reader knows it has seen an item before. Change it and every subscriber gets the post again. Use one of two options:

- **The absolute permalink**, for example `https://example.com/posts/feed-hygiene/`. With `<guid isPermaLink="true">` the permalink is the identifier.
- **A stable opaque ID** that never changes, for example a UUID stored with the post.

Never use the title, the publish date or a counter as the identifier. Titles get edited. A counter changes when the database is rebuilt. Both produce duplicates.

Do not reuse a GUID for different content, and do not issue a new GUID because a post was updated. An update is the same item with a new `updated` value.

## Get the dates right

A wrong date is visible in every reader, and it changes the order of the list.

- **RSS `pubDate`:** RFC 822, for example `Tue, 01 Dec 2026 10:00:00 +0000`. Include the day of the week and the offset.
- **Atom `updated`:** RFC 3339, for example `2026-12-01T10:00:00Z`.
- **No future dates.** A post dated tomorrow sorts above everything and looks broken.
- **Newest first.** Readers usually sort themselves, but a feed in the wrong order confuses anything that takes the first item as the latest.

If a post is edited, change `updated` and leave `pubDate` alone. That keeps the order stable and tells a consumer what changed.

## Use absolute URLs and escape the XML

Every `link`, `guid` and image URL must be absolute. A relative link resolves against the feed URL in some readers and against nothing in others.

XML has five characters that must be escaped in text: `&`, `<`, `>`, `"` and `'`. The ampersand is the one that breaks feeds: a URL with `?a=1&b=2` inside a `<link>` element produces a parse error unless it is written as `?a=1&amp;b=2`.

If an item contains HTML, put it in a `CDATA` section or escape it fully. Do not mix the two in one element.

## Serve it with the right headers

- **Content type:** `application/rss+xml; charset=utf-8` for RSS, `application/atom+xml; charset=utf-8` for Atom. `text/xml` works, `text/html` does not.
- **Status:** `200` directly. A feed behind a login, a challenge page or a redirect to HTML is a missing feed.
- **Caching:** send `ETag` or `Last-Modified`, and respect `If-None-Match` with a `304`. Feeds are fetched often and change rarely.
- **Encoding:** UTF-8 without a byte order mark.

Announce the feed in the page `<head>` with a `link rel="alternate"` element. That is how a reader finds it from the site, and how a crawler discovers it without guessing the URL.

## Keep the feed in sync with the site

The feed is a view of the content, not a copy of it. Generate it from the same source as the pages and the sitemap.

- **Limit the items.** Twenty to fifty is normal. A feed with every post ever written is slow and rarely needed.
- **Full text or summary?** Either is valid. If you publish a summary, the link must open the full page.
- **Removed posts.** If a post is deleted, it can fall out of the window, but a link in the feed must not point to a `404`. Check the item links like any other link.
- **Feed and sitemap disagree.** If the feed lists a page that the sitemap does not, one of the two is wrong. Both should come from the same content store.

A feed that stops updating is easy to miss, because the file still returns `200` with old items. Record the newest `pubDate` on each fetch and alert when it has not moved in longer than your publishing rhythm.

## How to do it with Feed Watch

1. Open the [Feed Watch](https://actorlanding.codered-engine.workers.dev/en/feed-watch) Actor and start a run with your feed URL.
2. Check that it parses. A parse error is the first thing to fix.
3. Read the item list: titles, links and dates. Open two links to confirm they resolve.
4. Run it again after your next post and confirm the new item appears once, with the expected date.
5. Schedule the run and compare the newest item between runs to catch a feed that stopped updating.

For the URL list behind the site, the [sitemap hygiene](/sitemap-hygiene/) article covers the same rules from the other side. If an item link is dead, the [broken link audit](/broken-link-audit/) shows how to find every page that points at it.

## FAQ

### How many items should a feed contain?

Twenty to fifty for most sites. The feed needs to be useful to a new subscriber and cheap to fetch. Older posts stay reachable through the archive and the sitemap.

### Should the feed carry full articles or summaries?

Both work. Full text is convenient for readers; a summary keeps the click on your site. Either way, the link must open the full page and the item must keep the same GUID when you change the format.

### Why do subscribers see every post again?

The GUID changed. A rebuild, a URL rewrite or an edited title used as the identifier all cause it. Fix the identifier and keep it stable from then on.
