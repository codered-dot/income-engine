An Article block tells a parser what this page is: a piece of writing with a headline, an author, a publication date and a main URL. The example below is complete, and every property in it is explained in the table further down.

Use `Article` for a general article and `BlogPosting` or `NewsArticle` when the page really is one of those. Pick one type per page. Declaring `Article` and `BlogPosting` on the same URL gives a parser two descriptions of one thing and no rule for which wins.

## A complete Article block

```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "@id": "https://example.com/guides/cache-headers/#article",
  "headline": "Cache headers for a static site",
  "description": "Which cache headers a static site needs, what each one does, and how to test the response.",
  "datePublished": "2026-03-04T09:00:00+00:00",
  "dateModified": "2026-11-18T11:30:00+00:00",
  "inLanguage": "en",
  "url": "https://example.com/guides/cache-headers/",
  "mainEntityOfPage": {
    "@type": "WebPage",
    "@id": "https://example.com/guides/cache-headers/"
  },
  "image": "https://example.com/img/cache-headers-cover.png",
  "author": {
    "@type": "Person",
    "name": "Sam Okafor",
    "url": "https://example.com/about/"
  },
  "publisher": {
    "@type": "Organization",
    "name": "Example Studio",
    "url": "https://example.com/",
    "logo": {
      "@type": "ImageObject",
      "url": "https://example.com/img/logo.png"
    }
  },
  "articleSection": "Performance",
  "isAccessibleForFree": true
}
```

Three details in that block matter more than the rest. `@id` is the page URL plus `#article`, so another block can reference this article instead of repeating it. `mainEntityOfPage` points at the page that carries the article. `dateModified` is the date the content changed, not the date of the last deploy.

## Property by property

| Property | Required or recommended | Example value |
| --- | --- | --- |
| `headline` | Required | `Cache headers for a static site` |
| `image` | Required for rich results | Absolute URL to a real image, at least 1200 px wide |
| `datePublished` | Required | ISO 8601 with a time zone: `2026-03-04T09:00:00+00:00` |
| `author` | Required | A `Person` or `Organization` with a `name` and a real `url` |
| `publisher` | Required for rich results | An `Organization` with `name`, `url` and `logo` |
| `dateModified` | Recommended | The last real edit, not the build time |
| `description` | Recommended | One or two sentences, matching the page summary |
| `mainEntityOfPage` | Recommended | A `WebPage` whose `@id` is the canonical URL |
| `@id` | Recommended | Canonical URL plus `#article` |
| `inLanguage` | Recommended | `en`, `de`, `fr-CA` |
| `articleSection` | Optional | The section or category name |

"Required" here means required by a validator or by the search engine's published rules. A missing required property is an error. A missing recommended property is a warning that costs you context.

## The values that are usually wrong

Four fields break more often than the others.

**The headline.** It must be the title a reader sees, not the SEO title with a brand suffix and a year. A 90-word headline is also a red flag: keep it to the actual title.

**The dates.** `datePublished` and `dateModified` must be ISO 8601 with an offset. `2026-03-04` alone is accepted by some parsers and rejected by others, and a date without a zone is ambiguous for anyone outside UTC. The most common real error is `dateModified` set to the deploy timestamp, which tells a parser the page changed when only the build ran.

**The image.** It has to be an absolute URL that returns an image, not a page. A relative path, a URL behind a login, or a file that 404s all fail. Check that the URL resolves on its own.

**The author and publisher.** Use entities you can identify. A `Person` with a name and a profile URL beats a string. An `Organization` needs a `logo`, not a text name alone, if you want rich results. Do not list authors who did not write the page. A byline that exists only in markup is a false claim, and it is easy to check.

## One block per page, more entities in one graph

A site usually needs more than an article description. Breadcrumbs, a FAQ section and an organization all belong on the same page. Put them in one `@graph` array, each with its own `@id`, rather than in several unrelated `<script>` blocks:

```json
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Article", "@id": "https://example.com/guides/cache-headers/#article", "headline": "Cache headers for a static site" },
    { "@type": "BreadcrumbList", "@id": "https://example.com/guides/cache-headers/#breadcrumb", "itemListElement": [] },
    { "@type": "Organization", "@id": "https://example.com/#org", "name": "Example Studio" }
  ]
}
```

Then reference the shared entities by `@id` from the article: `"publisher": { "@id": "https://example.com/#org" }`. One definition, used everywhere. The graph stays smaller and the values cannot drift apart between pages.

Keep the block in the HTML response. A block injected by a client-side script is invisible to anything that does not run JavaScript, and that includes some crawlers and most command-line checks.

## How to do it with the JSON-LD generator

The [JSON-LD generator](https://tools.codered-engine.workers.dev/json-ld-generator) writes the Article block from the values you enter, so the property names and the nesting are correct before you paste anything.

1. Open the generator and pick Article.
2. Enter the canonical URL and the headline exactly as the page shows them.
3. Add the published and modified dates with a time zone.
4. Add the author and the publisher, including the logo URL.
5. Generate the block, paste it into the article template and leave `@id` values stable.
6. Fetch the live URL and confirm the block is in the source, not only in the rendered page.

For a check on the page as it is served, the free [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) parses each URL you give it and reports missing properties and wrong types. It needs no account, so it fits in a release checklist. For a score across a whole site, [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) reads structured data as one of its 11 checks, at $30 per 1,000 sites.

The rest of this series is on [the AI readiness hub](/ai-readiness/), which links every article, the free tools and the daily scoring project. A FAQ block on the same page has its own rules: see [FAQPage schema example you can paste](/faqpage-schema-example/). And if the page is fine but nothing reads it, work through [How to make your site readable by AI agents](/make-site-readable-by-ai-agents/).

## FAQ

### Does the Article block have to be JSON-LD?

No, but it is the format to choose. Microdata and RDFa express the same facts and are harder to keep consistent across templates. JSON-LD sits in one place and diffs cleanly in code review.

### Can one page declare both Article and BlogPosting?

It can, but it should not. Pick the type that matches the page and keep one entity per URL. Two types for one article make the page harder to describe, not richer.

### What happens if the headline in the markup differs from the H1?

A validator reports a mismatch, and a parser has to decide which title is real. Make the two identical, and update both when the title changes.
