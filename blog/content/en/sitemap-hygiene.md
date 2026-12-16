A sitemap is a list of URLs a site wants indexed. Sitemap hygiene means that every URL in the file is canonical, indexable and returns `200`, that `lastmod` is true, that the protocol limits are respected, and that the file is generated from the same source as the pages. A sitemap that fails those conditions is a list of claims that do not hold.

## The protocol limits worth remembering

The sitemap protocol is small, and most errors come from ignoring four rules:

- **50,000 URLs and 50 MB uncompressed XML per file.** Both are hard limits. A larger site uses a sitemap index: one file that lists up to 50,000 other sitemap files.
- **Absolute URLs only.** `<loc>` needs a scheme and a host, for example `https://example.com/docs/`. A relative path is invalid.
- **One host per sitemap.** Do not mix `example.com` and `www.example.com` in one file. Pick one canonical host and redirect the other.
- **`lastmod` uses the W3C datetime format**, for example `2026-12-01T10:00:00+00:00`. A date alone is allowed, but the time zone must be clear.

`changefreq` and `priority` are still valid elements and major search engines ignore them. If you keep them for another consumer, they must not contradict the page. Most teams can drop both and lose nothing.

Compression is allowed. If you serve `sitemap.xml.gz`, the content type and the XML inside still have to be correct.

## Only canonical, indexable URLs

The common mistake is treating the sitemap as a dump of every URL the application can produce. It is not. It is a list of the pages you want a crawler to keep.

Leave out:

- URLs that redirect (the target belongs in the file, not the source);
- pages that return `404`, `410` or `5xx`;
- pages that carry `noindex` in the meta tag or the `X-Robots-Tag` header;
- search result pages, filter permutations and session URLs;
- staging, preview and internal admin pages;
- duplicates that exist only for a tracking parameter.

Language variants are a special case. If a page has an English and a German version, both can appear, each with its own canonical and the matching `hreflang` annotations. Do not list the language selector URL as if it were content.

Archive and pagination pages are the other grey area. `?page=2` of an article list is a real page for a reader and a weak one for a crawler, because the content is a variation of page one. Either give each page a canonical of its own and list it, or keep the archive out of the sitemap and let the links do the work. A sitemap that lists every filter permutation of a catalogue is a sitemap that hides its real pages.

## lastmod must be true

`lastmod` is the only element that a crawler reads as a signal about change. It has three failure modes:

- **It changes on every deploy.** A build timestamp tells a crawler that every page changed every day, which teaches it to ignore the value.
- **It never changes.** Then new content is not reflected and edits look stale.
- **It is in the future.** Clock skew or a wrong time zone produces a date that has not happened.

Set `lastmod` from the content's own modification time: the date the article was edited, the date the product data changed, the date the page's visible text changed. If you cannot produce a true value, omit the element. An absent `lastmod` is better than a false one.

To see the dates before a crawler does, a sitemap checker reads a sitemap and reports the URL count, broken entries, missing last-modified dates and the age of the newest and oldest page.

Check it yourself: run the [Sitemap checker](https://codered-dot.github.io/income-engine/tools/sitemap-checker/) on the sitemap URL. It shows the URL count, broken entries and the age of the newest page.

## Split the file before it breaks

One large sitemap works until it does not. Split by section while the site is small: articles, product pages, documentation, help centre. Each section gets its own file and its own generation step. A sitemap index ties them together:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>https://example.com/sitemaps/articles.xml</loc>
    <lastmod>2026-12-01T09:00:00+00:00</lastmod>
  </sitemap>
  <sitemap>
    <loc>https://example.com/sitemaps/docs.xml</loc>
    <lastmod>2026-11-28T16:30:00+00:00</lastmod>
  </sitemap>
</sitemapindex>
```

A split also limits the damage. If the article generator breaks, the documentation sitemap still loads.

Serve each child file as `application/xml` and let it be cached briefly, for example for ten minutes. Crawlers do not need a fresh file on every request, and a short cache protects the origin during a crawl. The index can be cached for longer, because the list of child files changes less often than the URLs inside them.

A sitemap is also an inventory. When a section is removed from the site and its child file stays in the index, the crawl reports `404` for every URL in it. Removing the child from the index is part of deleting the section.

## Declare it, then verify it

Add the sitemap location to `robots.txt`:

```text
Sitemap: https://example.com/sitemap.xml
```

Then check the four things a consumer sees:

1. The URL returns `200` with a valid XML content type, not an HTML error page.
2. The XML parses, with no unescaped `&` in a URL.
3. Every `<loc>` returns `200` and its canonical matches the URL in the file.
4. No URL is listed twice, and the count is below the limit.

Run this after each deploy, not once a quarter. A sitemap is generated output, and generated output breaks when the input changes.

## How to do it with Sitemap checker

1. Open the free Sitemap checker.
2. Enter the sitemap URL, not the site URL. For a large site, check the index and then each child file.
3. Read the parse result first. A file that does not parse cannot be judged on anything else.
4. Work through the URL list: redirects, error codes and duplicates, in that order.
5. Fix the generator, regenerate, and check again. Then compare the new file with the previous snapshot.

That last comparison is the part most teams skip. A sitemap can lose a third of its URLs while still returning `200`, which is why [watching sitemap differences](/sitemap-diff-watching/) is the next step after hygiene. For the links inside the pages, the [broken link audit](/broken-link-audit/) covers the other half of the same problem.

## FAQ

### How many URLs can one sitemap file hold?

50,000 URLs and 50 MB uncompressed. Beyond that, use a sitemap index and split the URLs across child files. The index itself can list up to 50,000 sitemaps.

### Do priority and changefreq still matter?

Major search engines ignore both. Keep them only if another consumer needs them, and make sure they match the page. `lastmod` is the element worth getting right.

### Should lastmod be the deploy time?

No. Use the time the page content changed. A deploy timestamp marks every page as changed and makes the value useless.
