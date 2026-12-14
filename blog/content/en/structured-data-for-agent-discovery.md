JSON-LD gives a machine a set of typed facts about a page: what the page is, who published it, when it changed, where it sits in the site. An AI crawler that already parsed the visible text can use those facts without guessing. Article, Organization and BreadcrumbList cover the basics for most sites. The one rule that decides whether the data is useful is simple: every value must match what a person sees on the page.

## What structured data gives a machine

A page is mostly prose. A parser can read the prose, but it has to infer things a person sees at a glance: this is an article, this is the author, this is the publisher, this page is one level below the documentation index.

JSON-LD states those things directly. It is a block of JSON inside a `script` tag with the type `application/ld+json`. It sits next to the content it describes, and it does not change how the page looks.

Three properties make it worth the effort:

- **Typed entities.** `Article` is not a guess from the word "article" in a heading. It is a declared type.
- **Stable identifiers.** `@id` and `mainEntityOfPage` point at one URL, so two pages that describe the same thing can be linked.
- **Machine-readable relations.** `author`, `publisher` and `isPartOf` become edges in a graph, not sentences to interpret.

Search engines read JSON-LD. AI systems may read it too, and many parsers extract it because it is the cheapest way to get facts with low ambiguity. No vendor promises that a citation follows from a schema block. The gain is clarity, not a rank.

## The three blocks most sites need

A small site rarely needs more than three blocks.

**Article or BlogPosting** for a written page. The required properties for a useful block are `headline`, `datePublished`, `dateModified`, `author` and `publisher`. `mainEntityOfPage` ties the block to the URL. `image` is expected by search systems that show a thumbnail.

**Organization** for the publisher. One block, usually on the home page, with `name`, `url` and `logo`. Article blocks then point at it with `publisher`. The `@id` of the organization is a good anchor for that reference.

**BreadcrumbList** for position. Each `ListItem` has a `position`, a `name` and an `item` URL. The last item is the current page and may omit `item`. This is the block that tells a parser where the page sits, which is hard to infer from a flat sitemap.

A documentation site may also want `TechArticle` or `WebPage`. A shop wants `Product` and `Offer`. Add types when the page really is that thing, not because a list of types exists.

## Keep the values true to the page

Structured data is easy to fill with values that look right and are not. The common ones:

- **A headline that differs from the H1.** The head line in the block should be the headline a reader sees, not a longer title written for a search result.
- **A publisher logo that 404s.** The logo URL is fetched by consumers. A broken image makes the block weaker than no block.
- **A date that changes on every deploy.** `dateModified` should move when the content moves. If a template writes `new Date()` at render time, every page claims to be fresh, and the signal becomes noise.
- **An author who does not exist.** A `Person` with a name and no page is acceptable. A `Person` with a fake profile URL is not.
- **A breadcrumb that does not match the visible path.** If the page shows no breadcrumb, the list can still describe the hierarchy, but it must describe the real one.

The test is a comparison: open the page, read the block, and ask whether a reader would agree with each value. A block that passes that test is worth more than a larger block that does not.

## Where the block goes and how it is delivered

Put the JSON-LD in the `head` or at the end of the `body`. Both work. Keep it server-rendered: a block that only appears after client-side JavaScript runs is invisible to a crawler that does not execute scripts.

Three delivery details matter:

- **Use `https://schema.org` as `@context`.** The bare `schema.org` string works in practice, but the full URL is unambiguous.
- **One block per entity is fine.** Several `script` tags are valid. A single `@graph` is also valid. Pick one style and keep it consistent.
- **Escape closing tags.** If an answer contains `</script>`, the block ends early and the JSON breaks. The safe form is `\u003c/script\u003e`.

If a templating layer builds the JSON, build it from the same data that fills the page title, the author byline and the publish date. When both come from one source, they cannot disagree.

## Test what you publish

Validation has three levels, and each catches a different class of error.

1. **JSON syntax.** Parse the block. A trailing comma or an unescaped quote is the most common failure, and a parser reports the exact position.
2. **Schema shape.** Check that required properties exist and have the right types: a date as an ISO 8601 string, an author as an object, a URL as an absolute URL.
3. **Consistency with the page.** Compare the headline, the dates and the canonical URL with the rendered page. This is the check that a validator cannot do for you.

Run all three on every page template you have, not only on one example. A blog index, an article page and a category page often use different templates, and each can break in its own way. The free [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) runs the syntax and shape checks for a URL and lists the properties that are missing or wrongly typed.

For a wider view of how the block fits into agent access, read [Article schema without the guesswork](/article-schema-guide/), which goes property by property, and [FAQPage schema that stays valid](/faq-schema-guide/) for the question-and-answer case.

## How to do it with the JSON-LD checker

The [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) is free and needs no account.

1. Open the checker.
2. Enter the URL of a page that already publishes JSON-LD.
3. Read the report: block count, types found, invalid values and missing required properties.
4. Fix the template, not the rendered HTML, so every page that uses it gets the fix.
5. Run the check again on the page and on one more page from a different template.

If the checker reports no blocks at all, check the page source rather than the rendered view. A block injected by client-side code is the usual cause.

## FAQ

### Does structured data make AI systems cite my page?

No one can promise that. JSON-LD gives a parser clean facts, which can help it understand and reuse a page. Whether a system cites the page depends on its own rules and the quality of the content.

### Do I need the same JSON-LD on every page?

No. Each page describes itself. Article pages get an Article block, the home page gets the Organization block, and a page with a visible hierarchy can add BreadcrumbList. Repeating the Organization block on every page is allowed but not necessary.

### Can I use Microdata or RDFa instead?

Both are supported formats. JSON-LD is easier to generate from a template, easier to validate, and does not mix with the visible markup. For new work, JSON-LD is the simpler choice.
