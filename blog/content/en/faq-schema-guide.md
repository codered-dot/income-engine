FAQPage schema is a JSON-LD block that lists the questions and answers a page shows, using `Question` and `Answer` entities. It stays valid when three things are true: every question appears on the page, every answer is the text a reader can see, and each question has exactly one answer. The block describes the FAQ section. It does not create one, and it does not make an answer appear in a search result.

## The shape of a valid block

The structure is short. One `FAQPage` with a `mainEntity` array. Each entry is a `Question` with a `name` and an `acceptedAnswer`, which is an `Answer` with a `text` value.

```json
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "Does a redirect keep the old URL in the sitemap?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "No. A sitemap should list the final URL. Remove the redirected one and keep only the target."
      }
    }
  ]
}
```

Three rules follow from the vocabulary:

- **`name` is the question.** Write it the way the page writes it, including the question mark if the page has one.
- **`text` is the answer.** Plain text. Line breaks are allowed; HTML is not expected, and markup inside `text` is a common source of validator errors.
- **`mainEntity` is an array.** A single question is allowed but odd. Three to eight is a normal FAQ section.

`FAQPage` describes a page whose main purpose is questions and answers, such as a help page. A blog post with an FAQ section at the end can still use the type if the section is real and visible, and many sites do exactly that.

## One question, one answer, on the page

The failure that matters most is content that exists only in the block. A page with no visible FAQ, and a JSON-LD block full of questions, is a claim that the page does not support.

A reader must be able to find each question and each answer in the rendered HTML. Two cases are usually fine:

- **Collapsible answers.** An accordion built with `details` and `summary` keeps the text in the HTML. It counts as visible.
- **Answers revealed by JavaScript.** This is risky. If the text is not in the initial HTML, a crawler that does not run scripts sees a question with no answer.

Two cases are not fine:

- **Questions copied from another page.** If two pages carry the same FAQ block with different surrounding content, at least one of them is padding.
- **Answers that do not appear.** A block that answers a question the page never asks is the same as a fake review: it looks like content and is not.

Check the rendered page, not the template. A CMS often hides an empty FAQ section while the block still renders with placeholder questions.

## What changed with rich results

FAQ rich results used to be available to almost any site. In 2023 Google narrowed them to a small set of authoritative government and health sites. That change removed a common reason to add FAQ markup, but it did not remove the markup's other uses.

Treat the block as a description, not a promotion:

- **Search systems may still read it.** The structured data is part of the page and can be parsed even when it does not produce a visual result.
- **AI systems use it.** A question-and-answer pair is easy to extract and easy to quote, which is exactly the shape a retrieval system wants.
- **Your own tooling uses it.** Docs sites, support widgets and internal search can read the same block.

The practical conclusion: add the block when the page really has a FAQ, keep it accurate, and do not expect a visual change in search.

## Where FAQ blocks go wrong

The errors are repetitive. Each one has a direct fix.

1. **A block on a page with no visible FAQ.** Remove the block or add the section. Do not leave the two out of step.
2. **An answer that is a link and nothing else.** `text` should carry the answer. A link to where the answer lives is not an answer.
3. **Duplicate questions in one block.** Combine them, or drop the weaker one. A parser that maps questions to answers has to choose.
4. **The same FAQ on many pages.** Keep it on the page that owns the topic and link to it from the others.
5. **A question that is a heading for marketing copy.** "Why choose us?" with a paragraph of claims is not a question with a factual answer. Either answer it factually or leave it out.
6. **Two FAQPage blocks on one page.** Use one block with one `mainEntity` array.

A related mistake sits outside the block: an accordion that hides answers from the DOM. If the answer is only in a JavaScript variable until a click, a non-executing crawler cannot see it. Render the answer in the HTML and hide it with CSS instead.

## Validate the block against the page

Validation is two passes. First, parse the JSON and check the schema shape: `FAQPage`, an array of `Question`, each with `name` and `acceptedAnswer.text`. Second, compare with the page: count the visible questions, count the block entries, and confirm each answer text matches.

The [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) does the first pass for a URL and shows the parsed entities. The second pass is a read-through, and it is the one that catches the errors that matter.

If a page has both an article and a FAQ, keep the blocks separate. A `FAQPage` nested inside an `Article` is not a type relation the vocabulary defines, and consumers may ignore it. Two sibling blocks with a shared `mainEntityOfPage` are simpler and valid.

For the wider picture of how the block fits with Article and Organization, read [Structured data that helps agents understand a page](/structured-data-for-agent-discovery/). When a validator rejects the block, [JSON-LD validation errors and what they mean](/json-ld-validation-errors/) covers the specific messages.

## How to do it with the JSON-LD checker

1. Open the [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker).
2. Enter the URL of the page with the FAQ.
3. Read the parsed blocks: type, question count and any invalid field.
4. Compare the question count with the visible FAQ. If they differ, fix the template.
5. Keep the answer text identical in both places, apart from markup that the block cannot carry.

Run the check after a content change, not only at launch. FAQ sections are edited more often than article bodies, and the block is easy to forget.

## FAQ

### Does FAQ schema still show in Google results?

Only for a small set of authoritative government and health sites, after the 2023 restriction. Other sites can still publish valid FAQ markup, but should not expect a visual rich result.

### Can I put FAQPage on a product page?

Yes, if the page shows a real FAQ with questions and answers. The type describes the questions, not the product. Keep the Product block separate.

### How many questions should a block have?

As many as the page answers, and no more. Three to eight is a normal range. A long list that repeats the page body adds nothing for a reader or a parser.
