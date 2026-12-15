An agent needs four schema.org types to understand a page: Organization, WebSite or WebPage, a Product or Service with an Offer, and FAQPage for the questions the page answers. Forty types that do not connect tell it less than these four.

The failure mode is not "too little schema". It is a pile of types with no links between them: a `Person` with no `worksFor`, an `Offer` with no `priceCurrency`, a `BreadcrumbList` whose items point at nothing. That parses, and it tells an agent nothing. We measured four public sites on 13 and 14 December 2026, and the spread is instructive.

## Four sites, 13 and 14 December 2026

| Site | Date of run | JSON-LD | Core types covered | Check score |
| --- | --- | --- | --- | --- |
| netlify.com | 14 Dec 2026, 10:07 UTC | 1 block, valid, 12 types | 3 of 4 — no `FAQPage` | 10 / 12 |
| supabase.com | 13 Dec 2026, 00:08 UTC | 4 blocks, all valid | 2 of 4 — no `FAQPage`, no `BreadcrumbList` | 8 / 12 |
| developers.cloudflare.com | 13 Dec 2026, 00:17 UTC | 1 block, valid | 1 of 4 — only `Organization` and `WebSite` | 6 / 12 |
| linear.app | 13 Dec 2026, 00:06 UTC | **none** | 0 of 4 | 0 / 12 |

None of these sites is a customer. The runs are public: three are in [the case studies](/case-studies/), and the netlify.com run is on [the sample report](/sample-report/).

The netlify.com block lists twelve types: `Organization`, `WebPage`, `WebSite`, `Person`, `PostalAddress`, `ContactPoint`, `BreadcrumbList`, `ListItem`, `SoftwareApplication`, `Offer`, `ImageObject` and `SpeakableSpecification`. Twelve types, one valid block, no parse errors, and still 2 points short, because there is no `FAQPage` on a page that shows four question and answer blocks.

Linear's 0 is the other end: no JSON-LD at all. The page is readable prose, and an agent has to infer the company, the product, the price and the answers from sentences.

## Before and after: the check that stayed at 10 of 12

The netlify.com home page was measured on 12 December 2026 at 10:17 UTC and again on 14 December 2026 at 10:07 UTC with the same eleven checks. The total moved from 83.5 points to 94.5 points (shown as 84 and 95, grade B to grade A), and the structured-data check was **10 of 12 in both runs**. In both, the evidence line read: one block found, one valid with a schema.org context, twelve types found, no invalid blocks, and coverage missing `FAQPage`.

The 11 points that moved between the two runs came from other checks: sitemap 0 to 6, machine interfaces 1 to 5, and performance 4.5 to 5.5. Adding files and headers did not add the missing FAQ block. That is the practical lesson of the before-and-after: a valid graph with good coverage still leaves points behind when one of the four core types is absent. The fix list of the 14 December run puts "Add complete schema.org JSON-LD" second, worth 2 points.

## The four types that carry the facts

Our check rewards coverage of four core types. Not a hundred. These four:

1. **`Organization`** — who you are. Name, URL, logo, and the same `@id` on every page.
2. **`WebSite` plus `WebPage`** — what this page is, in which language, on which site.
3. **`Product` or `Service` with an `Offer`** — what it costs, in which currency, where to buy it. This is the type an agent uses to answer "how much".
4. **`FAQPage`** — the questions you already answer on the page, in the form a machine can quote without inventing the answer.

`BreadcrumbList` is the useful fifth: it tells an agent where the page sits, which is how it decides whether a page is the canonical explanation or a sub-page of one.

## The graph to paste

One script in the head, one `@graph`, stable `@id` values, and every node connected:

```html
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[
{"@type":"Organization","@id":"https://example.com/#org","name":"Example Inc","url":"https://example.com/","logo":"https://example.com/logo.png"},
{"@type":"WebSite","@id":"https://example.com/#site","url":"https://example.com/","name":"Example Inc","publisher":{"@id":"https://example.com/#org"},"inLanguage":"en"},
{"@type":"Product","name":"Example Inventory","description":"Stock and order software for bike shops.","brand":{"@id":"https://example.com/#org"},"offers":{"@type":"Offer","price":"49","priceCurrency":"GBP","availability":"https://schema.org/InStock","url":"https://example.com/pricing"}},
{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Does Example work offline?","acceptedAnswer":{"@type":"Answer","text":"Yes. The mobile app syncs when the connection returns."}}]},
{"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"Home","item":"https://example.com/"},{"@type":"ListItem","position":2,"name":"Pricing","item":"https://example.com/pricing"}]}
]}
</script>
```

Five nodes, one graph, no orphan. The `@id` values are what make it a graph instead of a pile. A printable version with comments is in [the JSON-LD article example](/json-ld-article-example/).

## The errors that make a block worthless

- **Invalid JSON.** One trailing comma and the whole block is skipped. No warning reaches your visitors.
- **No `@context`.** Without `https://schema.org`, the types are strings a parser ignores.
- **A price without a currency.** `"price": "49"` alone is an incomplete offer.
- **An `Offer` with no URL.** An agent that wants to buy has nowhere to go.
- **The same `@id` on two different nodes.** The graph breaks where the merge happens.
- **The FAQ answer copied from a different page.** It will be quoted. Make sure it is true on this page.
- **`FAQPage` with one question and no answer text.** Common, and it scores nothing.

## What structured data does not do

It does not rank you. It does not get you into an AI answer. It removes one class of error: the machine reading your price as "contact us for details". The order of work still applies: crawler access, then text in the HTML, then the graph. A perfect `@graph` on a page that returns 403 is invisible.

## How to do it with the JSON-LD checker

The [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) finds every block on a page, confirms each parses, and shows which core types are present. The [JSON-LD validation guide](/json-ld-validation-errors/) names the common errors with the line that causes them, and [structured data for agent discovery](/structured-data-for-agent-discovery/) covers which types matter when a client is looking for more than a product.

## FAQ

### Which schema types actually matter?

For most sites, four: `Organization`, `WebSite` or `WebPage`, `Product` or `Service` with an `Offer`, and `FAQPage`. Add `BreadcrumbList` if your site has a hierarchy. Anything beyond that is useful only when it matches visible content.

### Does structured data improve AI answers or rankings?

No one can promise a citation or a ranking position from JSON-LD. What it does is make the facts explicit and consistent, so a parser does not have to guess the price, the company or the answer to a common question.

### Can the audit write the JSON-LD for me?

The audit reports which of the four core types are missing, with the exact block to add, and it scores the schema that is already there. It does not edit your site.

If you want your JSON-LD scored against those four core types and the missing block written out for you, [the audit costs $149](/audit/) for one site of up to ten pages: card payment, a PDF report with the raw evidence and fixes in order, a written `llms.txt` and `robots.txt` lines within 24 hours of the site being reachable, and a free re-check within 7 days.
