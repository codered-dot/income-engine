Article schema is a JSON-LD block that tells a machine the headline, publish date, author and publisher of a written page. The type is `Article`, or `BlogPosting`, `NewsArticle` or `TechArticle` when the page is one of those. Get the headline, both dates, the author and the publisher right before you add anything else. Most broken Article blocks fail on a date that moves at render time or a headline that does not match the page.

## The properties that carry the weight

An Article block does not need to be large. It needs to be complete in the parts that a consumer reads.

- `headline`: the one line that names the article.
- `datePublished`: when the article first went live, as ISO 8601.
- `dateModified`: when the text last changed, as ISO 8601.
- `author`: a `Person` or `Organization` who wrote it.
- `publisher`: the `Organization` responsible for it.
- `mainEntityOfPage`: the URL or `WebPage` this block describes.

`image` is also expected by systems that show a preview. `description` is useful but optional. `articleSection`, `keywords` and `wordCount` are optional and cheap to add when the values are already known.

`BlogPosting` is a subtype of `Article`. A blog post can use either type. `NewsArticle` says the page is news, and a consumer may treat it differently. Use the type that is true.

## A complete example

```json
{
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  "headline": "How to review a sitemap in ten minutes",
  "description": "A short review routine for sitemaps that drifted.",
  "datePublished": "2026-11-04T09:00:00Z",
  "dateModified": "2026-11-19T15:30:00Z",
  "author": {
    "@type": "Person",
    "name": "Alex Meyer",
    "url": "https://example.com/team/alex"
  },
  "publisher": {
    "@type": "Organization",
    "name": "Example Engineering",
    "url": "https://example.com",
    "logo": {
      "@type": "ImageObject",
      "url": "https://example.com/logo.png"
    }
  },
  "image": "https://example.com/images/sitemap-review.png",
  "mainEntityOfPage": {
    "@type": "WebPage",
    "@id": "https://example.com/blog/sitemap-review"
  }
}
```

That block covers every required property, uses absolute URLs, and names the same article the page shows.

## Author and publisher are different entities

`author` is the person or team who wrote the text. `publisher` is the organization that owns the page. They are often the same company, and they are still two roles.

Three mistakes follow from mixing them:

- **A company as the author of a personal article.** If a named person wrote it, a `Person` is more accurate. If the byline is a team, an `Organization` is fine.
- **A logo inside the author.** The logo belongs to the publisher. An author needs a name, and optionally a URL and `sameAs` links.
- **A publisher with no URL.** The name alone leaves a consumer unable to resolve the entity. Add `url`.

When several articles share one publisher, put the full `Organization` block on the home page, give it an `@id` such as `https://example.com/#organization`, and reference that `@id` from each article. The graph stays small and every reference resolves.

## Dates that stay honest

`datePublished` and `dateModified` are the properties most often wrong, and the cause is rarely a typo.

A common pattern writes `dateModified` from the current time in the template. The result is a site where every page claims to have changed in the last minute, on every request. Consumers that compare dates across a site see a pattern that cannot be true.

Four rules keep dates usable:

1. Store the publish date with the article, not in the layout.
2. Update `dateModified` only when the body changes, and record the change in the commit.
3. Use ISO 8601 with a timezone: `2026-11-19T15:30:00Z` or `2026-11-19T16:30:00+01:00`.
4. Keep `dateModified` greater than or equal to `datePublished`. A modified time before the publish time is a data error.

If the page shows a "last updated" label, the label and `dateModified` must be the same date. A reader who sees one date and a parser that reads another is a mismatch worth fixing.

## Images and the canonical URL

`image` should point at a real file that returns 200 and has a sensible aspect ratio for a preview. A relative path works in some parsers and fails in others, so use an absolute URL.

`mainEntityOfPage` should point at the canonical URL, not at a tracking variant or an AMP copy. If the page declares a canonical link in the head, the two must agree. A block that describes `/blog/post?ref=newsletter` while the canonical is `/blog/post` splits the entity in two.

The same rule applies to the URL inside `publisher` and `author`: absolute, stable, and the page a person can open.

## How to do it with the JSON-LD generator

1. Open the [JSON-LD generator](https://tools.codered-engine.workers.dev/json-ld-generator).
2. Choose `Article` or `BlogPosting`.
3. Fill in the headline, description, both dates, the author and the publisher.
4. Add the canonical URL and an image URL that returns 200.
5. Copy the block into the article template, inside a `script` tag with `type="application/ld+json"`.
6. Check one live page with a validator and confirm the values match what the page shows.

The generator writes the structure. The template still has to fill it per page. The usual failure is a correct block pasted into a layout and never connected to the page fields, so every article describes the same example.

A related read is [Structured data that helps agents understand a page](/structured-data-for-agent-discovery/), which covers how the Article block sits next to Organization and BreadcrumbList. When a validator reports a failure, [JSON-LD validation errors and what they mean](/json-ld-validation-errors/) lists the common causes.

## FAQ

### Is Article schema required for a blog post?

No. A page with clear headings, a byline and a date is readable without it. The block makes those facts explicit for machines and is cheap to add, which is why most publishing templates include it.

### Should dateModified change on every deploy?

No. Change it when the article text changes. A deploy that only touches CSS or a menu has not modified the article, and a date that moves anyway weakens the signal.

### Can one page have both Article and FAQPage blocks?

Yes. Separate `script` blocks are valid, and each describes a different thing. Link them only if the relation is real, for example by giving both the same `mainEntityOfPage`.
