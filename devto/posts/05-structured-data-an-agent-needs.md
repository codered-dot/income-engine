---
title: "Which structured data an agent actually needs (four types, not forty)"
published: false
description: "We measured the JSON-LD of four large public sites on 13 and 14 December 2026. One had none at all. Here are the four schema.org types that carry the facts an agent needs, a minimal graph you can paste, and the errors that make a block useless."
tags: json, seo, webdev, api
# No cover image is shipped with this post. Publish without one, or upload your own before you publish.
canonical_url: https://codered-dot.github.io/income-engine/blog/json-ld-validation-errors/
slug: structured-data-an-agent-needs
---

Structured data is the part of a page where you stop hoping the parser guesses right. A machine can read your prose and infer what you sell. It would rather read a `Product` with a price.

The failure mode is not "too little schema". It is forty types that do not connect: a `Person` with no `worksFor`, an `Offer` with no `priceCurrency`, a `BreadcrumbList` whose items point at nothing. That parses, and it tells an agent nothing.

We measured four public sites. The spread is instructive.

## Four sites, 13 and 14 December 2026

| Site | Date of run | JSON-LD | Core types covered | Check score |
| --- | --- | --- | --- | --- |
| netlify.com | 14 Dec 2026, 10:07 UTC | 1 block, valid, 12 types | 3 of 4 — no `FAQPage` | 10 / 12 |
| supabase.com | 13 Dec 2026, 00:08 UTC | valid | 2 of 4 | 8 / 12 |
| developers.cloudflare.com | 13 Dec 2026, 00:17 UTC | valid | 1 of 4 | 6 / 12 |
| linear.app | 13 Dec 2026, 00:06 UTC | **none** | 0 of 4 | 0 / 12 |

None of these sites is a customer. The runs are public: three are in the [case studies](https://codered-dot.github.io/income-engine/blog/case-studies/), and the netlify.com run is in [the sample report](https://codered-dot.github.io/income-engine/blog/sample-report/).

The netlify.com block lists `Organization`, `WebPage`, `WebSite`, `Person`, `PostalAddress`, `ContactPoint`, `BreadcrumbList`, `ListItem`, `SoftwareApplication`, `Offer`, `ImageObject` and `SpeakableSpecification`. Twelve types, one valid block, no errors — and still 2 points short, because there is no `FAQPage` on a page that shows questions and answers.

Linear's 0 is the other end: no JSON-LD at all. The page is fully readable prose, and an agent has to infer the company, the product, the price and the answers from sentences.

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
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://example.com/#org",
      "name": "Example Inc",
      "url": "https://example.com/",
      "logo": "https://example.com/logo.png"
    },
    {
      "@type": "WebSite",
      "@id": "https://example.com/#site",
      "url": "https://example.com/",
      "name": "Example Inc",
      "publisher": { "@id": "https://example.com/#org" },
      "inLanguage": "en"
    },
    {
      "@type": "Product",
      "name": "Example Inventory",
      "description": "Stock and order software for bike shops.",
      "brand": { "@id": "https://example.com/#org" },
      "offers": {
        "@type": "Offer",
        "price": "49",
        "priceCurrency": "GBP",
        "availability": "https://schema.org/InStock",
        "url": "https://example.com/pricing"
      }
    },
    {
      "@type": "FAQPage",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "Does Example work offline?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Yes. The mobile app syncs when the connection returns."
          }
        }
      ]
    },
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://example.com/" },
        { "@type": "ListItem", "position": 2, "name": "Pricing", "item": "https://example.com/pricing" }
      ]
    }
  ]
}
</script>
```

Five nodes, one graph, no orphan. The `@id` values are what make it a graph instead of a pile.

## The errors that make a block worthless

- **Invalid JSON.** One trailing comma and the whole block is skipped. No warning reaches your visitors.
- **No `@context`.** Without `https://schema.org`, the types are strings a parser ignores.
- **A price without a currency.** `"price": "49"` alone is an incomplete offer.
- **An `Offer` with no URL.** An agent that wants to buy has nowhere to go.
- **The same `@id` on two different nodes.** The graph breaks where the merge happens.
- **The FAQ answer copied from a different page.** It will be quoted. Make sure it is true on this page.
- **`FAQPage` with one question and no answer text.** Common, and it scores nothing.

## What structured data does not do

It does not rank you. It does not get you into an AI answer. It removes one class of error: the machine reading your price as "contact us for details".

The order of work still applies: crawler access, then text in the HTML, then the graph. A perfect `@graph` on a page that returns 403 is invisible.

## Check your own block

Paste your JSON-LD into [the JSON-LD validation guide](https://codered-dot.github.io/income-engine/blog/json-ld-validation-errors/): it names the errors above with the line that causes them, and shows the fixed block for each. The full audit scores your schema against the four core types and tells you which one is missing, with the exact block to add — one site, up to ten pages, $149: [the audit page](https://codered-dot.github.io/income-engine/blog/audit/).

*CodeRed Engineering. The four runs are dated and public; every score above can be checked against the raw values on the pages linked in this post.*
