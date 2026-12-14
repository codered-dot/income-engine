FAQPage is the schema.org type for a page whose job is to answer a list of questions. The block below is complete and valid: one `FAQPage`, one `mainEntity` list, and one `Question` with an `acceptedAnswer` for each entry, with text that also appears on the page.

That last part is the whole game. A FAQPage block is a description of the page, not an addition to it. If the question is not visible, the markup describes something the page does not contain, and a parser that compares the two has no reason to trust either.

## The smallest block that works

This is a full FAQPage block for a pricing page with two questions. Paste it as one `<script>` element in the document, usually in the `<head>` or at the end of the `<body>`.

```json
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": "https://example.com/pricing/#faq",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "Can I change plan later?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes. You can move to a higher or lower plan at any time from the billing page. The change applies from the next billing date."
      }
    },
    {
      "@type": "Question",
      "name": "Do you offer an annual plan?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Yes. Annual billing is available on every plan and costs the same per month as the monthly plan."
      }
    }
  ]
}
```

What each part does:

- `@context` names the vocabulary. It is the same string on every block.
- `@type` is `FAQPage`, not `Question`. The page is the entity; the questions live inside it.
- `@id` identifies this block. Use the page URL plus `#faq`. It lets another block on the same site point at these answers instead of copying them.
- `mainEntity` is the list. Every question goes here, in the order the page shows them.
- `name` is the question text, word for word as it appears.
- `acceptedAnswer` is an `Answer` object. Its `text` field holds the answer as plain text.

Do not add `answerCount` or `author` unless you have a real value. A wrong value is worse than a missing one.

## The visible page must match

The visible markup does not need to be clever. A description list or a heading with a paragraph under it is enough:

```html
<section id="faq">
  <h2>Frequently asked questions</h2>
  <h3>Can I change plan later?</h3>
  <p>Yes. You can move to a higher or lower plan at any time from the billing page. The change applies from the next billing date.</p>
  <h3>Do you offer an annual plan?</h3>
  <p>Yes. Annual billing is available on every plan and costs the same per month as the monthly plan.</p>
</section>
```

Two things decide whether this passes a comparison:

1. The answer text is present in the HTML response, not only after a click or a script. If the answer is rendered by JavaScript, test the rendered DOM, not the source, and check what a crawler without a browser receives.
2. The wording is identical. If the page says "from the next billing date" and the JSON says "immediately", the block is wrong, even if both are plausible.

Google limits FAQ rich results to a small set of authoritative sites, so a new page should not expect the accordion in search results. The block still does work: an assistant that quotes an answer can tie it to the exact question, and a validator can check the pair without guessing which paragraph answers what.

## The rules that decide whether it validates

| Rule | What it means | What breaks it |
| --- | --- | --- |
| One `FAQPage` per page | One block, one `mainEntity` list | Two blocks with different `@id` values that describe the same questions |
| Questions must be real | A question a visitor asks, answered on the page | Marketing questions written only for the markup |
| Plain text answers | No HTML tags, no Markdown, no entities | `&quot;` and `<br>` pasted into the `text` field |
| Absolute page URL | `@id` is the canonical URL plus a fragment | A relative URL or a staging host |
| Valid JSON | Double quotes, no trailing comma, no comments | A copied block that was edited by hand |
| One level of nesting | `FAQPage` → `mainEntity` → `Question` → `acceptedAnswer` | An `ItemList` wrapped around the questions for no reason |

The table also shows the order to fix things. A block with valid JSON and real questions fails on the visible page. A block with a perfect page fails on a trailing comma. Fix syntax first, then the text, then the relationship to the page.

## The failures that come up most

These four cover most broken blocks seen on live sites:

- **Entities from the template.** A CMS escapes quotes as `&quot;` before the JSON is written, so `text` contains an entity instead of a quote. The JSON parses and the answer reads wrong.
- **Markdown left in the text.** `**annual**` inside `text` is literal asterisks to a parser. Convert bold and links to plain text, or leave the emphasis out.
- **Answers that moved.** The page was reworded and the JSON was not. Nobody notices until a validator compares the strings.
- **A site-wide block.** One FAQPage copied into the layout, with the same four questions on every URL. Every page then claims to answer questions it does not show.

A quick manual check catches all four: search the rendered HTML for the first ten words of each answer. If the string is not there, the block is fiction.

## How to do it with the JSON-LD generator

The [JSON-LD generator](https://tools.codered-engine.workers.dev/json-ld-generator) builds the FAQPage block from the questions you enter, with the types and nesting in the right order.

1. Open the generator and choose FAQPage.
2. Enter the page URL. The tool uses it for `@id` and for the canonical check.
3. Add each question and answer as plain text. Do not paste HTML.
4. Copy the generated block into the page template, next to the visible FAQ section.
5. Validate the live URL. The block and the visible text must agree.

If you want the same check on a page after a deploy, the free [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) parses the blocks the page actually serves, reports missing or invalid properties and shows the types it found. It needs no account, so it fits in a release checklist. If the check has to sit inside a wider audit, [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) scores structured data as one of its 11 checks, at $30 per 1,000 sites.

The other fixes in this series are collected on [the AI readiness hub](/ai-readiness/), together with the tools that test them. For the Article block that usually sits next to a FAQPage, read [JSON-LD Article schema example, field by field](/json-ld-article-example/). If the concern is whether a crawler reaches the page at all, start with [How to check whether AI crawlers can reach your site](/how-to-check-ai-crawler-access/).

## FAQ

### Does FAQPage markup still change search results?

Rarely. Google shows FAQ rich results only for a small set of authoritative sites, so most pages get no visual change. The markup still gives parsers a clean question and answer pair, which helps when an assistant quotes the page.

### Can I reuse one FAQPage block across many pages?

Only if every one of those pages shows the same questions and answers. Otherwise give each page its own block, or point the other pages at the original with `@id` instead of copying the text.

### Should the answers be shortened for the markup?

No. The `text` field should hold the answer a visitor reads, not a summary. A shortened answer fails the comparison, and a parser that notices the mismatch trusts the whole block less.
