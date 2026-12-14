A browser shows you a page. A parser shows an agent a tree. Semantic HTML is what keeps the second view close to the first: landmarks say which region is which, headings give the outline, lists keep items together, and real links say where they go. When those signals are missing, an agent has to guess, and guesses lose content.

## What semantic HTML means in practice

Semantic markup uses an element for what it is, not for how it looks. In practice that is a short list of choices made once per page:

- `<main>` wraps the content that exists for this URL. One per page.
- `<header>`, `<nav>`, `<footer>` and `<aside>` mark the regions around it. A `<nav>` inside the header is fine; a second nav for a table of contents is fine too.
- `<article>` holds a self-contained unit: a blog post, a card, a comment. `<section>` groups a heading and its content.
- `<h1>` to `<h6>` form the outline. One `<h1>` per page, no skipped levels that hide structure.
- `<p>` for paragraphs, `<ul>` and `<ol>` for lists, `<blockquote>` for quotes, `<time datetime="...">` for dates.
- `<a href>` for navigation, `<button>` for actions. An anchor with no `href` is not a link.
- `<label>` tied to its input, `<table>` with `<th>` for tabular data only.

Everything else is layout. A `<div>` is fine for layout, as long as the meaning is carried by the elements around it.

## Why agents depend on it more than browsers do

A browser has CSS, a paint pipeline and a human who can see the result. A parser has none of that. Content extraction is largely a judgement about where the main text is, and that judgement uses tags, density and link ratios as evidence.

- **Readability algorithms look for the container.** A page whose article lives in `<main>` is easier to extract than the same text spread over eight siblings inside a `<div id="page">` with a sidebar inside it.
- **Navigation is built from links.** An agent that wants to go deeper follows `<a href>` values. A card implemented as a clickable `<div>` with a JavaScript handler is not a link; it is a dead end.
- **Headings become the document outline.** A page with no headings, or with every heading set at `h3` for visual size, gives a parser a flat blob. Summaries and quote selection work better against a real outline.
- **Lists survive serialisation.** A price table made of floated divs becomes an unordered set of strings. A `<ul>` with one item per row keeps the association.
- **Accessible names help both readers.** An icon button with `aria-label="Close dialog"` is usable by a screen reader and clear to an agent. An icon with no accessible name is a mystery square.

This is why the accessible version of a page is usually the machine-readable version as well. Both need the same structural facts.

## A five-minute markup pass

Open the page source, not the rendered inspector, and check these items in order.

**One `main`, one `h1`.** Confirm the article is inside `<main>` and that the `h1` matches the page title.

```html
<body>
  <header>
    <nav aria-label="Main">
      <a href="/">Home</a>
      <a href="/docs/">Docs</a>
    </nav>
  </header>
  <main>
    <article>
      <h1>Rotate an API key</h1>
      <p>...</p>
    </article>
  </main>
  <footer>...</footer>
</body>
```

**Headings in order.** Read the `h1`–`h6` tags as a list. If the sequence jumps from `h2` to `h4`, or if a heading is really a label ("Free plan"), change the element.

**Real links.** Search the source for `onclick` and for anchors without `href`. Each one should be a `<button>` or a real link. This matters most for navigation and for cards.

**Descriptive anchor text.** "Read the pricing guide" tells a parser what is on the other side. "Click here" and "Read more" do not, and a list of five "Read more" links is unusable without the surrounding card text.

**Lists for lists.** Steps, features, requirements and menu items belong in `<ul>` or `<ol>`. If the source has ten sibling `<p>` tags that begin with a dash, the parser sees ten paragraphs, not a list.

**One source of order.** The reading order should follow the DOM. If the visual order comes from CSS `order` or from a grid reflow, the text arrives in a different sequence than a person reads.

## Patterns that look fine and are not

Some habits break extraction in ways that a screenshot never shows.

- **Clickable divs.** Add a real `<a>` inside, or make the whole element an anchor. Keep the click handler if you like, but keep the link.
- **Icon-only controls with no name.** Add `aria-label`, or visually hidden text. A `<button><svg ...></svg></button>` with no name is announced as "button".
- **Headings chosen by size.** Use CSS to size text. Use heading levels to structure the document.
- **ARIA instead of HTML.** `<div role="heading" aria-level="2">` works in some tools, but native elements work everywhere. ARIA should repair, not replace.
- **A nav built from a `<ul>` of `<li>` with `role="presentation"`.** The roles remove the list semantics that were the point.
- **Content inside `<template>`, `<noscript>` fallbacks or a modal that is always in the DOM.** An extractor may keep hidden text out, or may pull it into the wrong section. Put the main text in the main flow.

None of these requires a redesign. They are edits to a handful of elements.

## Test with a parser, not a screenshot

Two cheap checks catch most of it.

```bash
curl -sS https://example.com/page | grep -oE '<(main|article|h1|h2|nav|ul|a )[^>]*>' | head -40
curl -sS https://example.com/page | sed 's/<[^>]*>/ /g' | tr -s ' \n' ' \n' | head -60
```

The first shows whether the semantic elements exist in the payload. The second shows what is left when the tags are removed: if that text reads as a coherent article, an extractor will probably do well. If it starts with a cookie banner, a menu and a newsletter box, the main content is buried.

A screen reader pass adds the other half: tab through the page and confirm that the focus order matches the reading order and that each control has a name.

The [Agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) runs the structural checks on one URL: headings, landmarks, link text, server-rendered text and structured data.

The markup also decides whether one sentence can be lifted without its neighbours, and [how to write a page an AI assistant can quote](/write-a-page-ai-can-quote/) covers that side of the same work.

## How to do it with Agent readiness checker

1. Open the [Agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) and enter the page URL.
2. Read the structural findings first. Fix anything about missing `main`, missing `h1`, skipped heading levels or anchors without `href`.
3. Re-run the checker after each batch of edits. Markup changes are cheap; a broken template is not.
4. If the page is part of a template, fix the template, not the single page. The same missing `main` usually appears on hundreds of URLs.

For the full chain around this work, start with [What agent readiness means for a website](/what-is-agent-readiness/). If the content is missing from the response entirely, the cause is usually outside the markup, and [Why AI agents cannot read your site](/why-ai-agents-cannot-read-your-site/) lists those causes.

## FAQ

### Does semantic HTML change how the page looks?

No. The elements carry meaning; CSS decides appearance. Swapping a `<div>` for `<main>` or a clickable div for an anchor needs a small style check, but the layout does not change by itself.

### Are ARIA attributes a substitute for semantic elements?

No. Native elements have behaviour and meaning that ARIA only describes. Use `<button>`, `<nav>`, `<main>` and real headings first. Add ARIA when a custom widget genuinely has no native equivalent.

### Can a page be agent-ready without perfect HTML?

Yes. Many pages work well with a few flaws. The problems that matter most are missing main content in the response, a missing outline and links that are not links. Fix those first, then the smaller issues.
