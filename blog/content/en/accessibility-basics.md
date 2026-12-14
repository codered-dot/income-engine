An accessible page is a page a person can operate without a mouse, read with text at 200 percent, and understand through a screen reader. That also happens to be a page a machine can parse: real headings, real labels, real buttons and text that is present in the HTML. The overlap is not a coincidence.

## Structure before styling

Assistive technology builds a document outline from the markup. Start with the elements that carry meaning:

- **One `h1` per page.** It names the page. Additional sections use `h2` and `h3` in order; do not pick a heading level for its size.
- **Landmarks.** `<header>`, `<nav>`, `<main>`, `<footer>` and `<aside>` let a screen reader jump to a region. A page with three `<nav>` elements should label each one with `aria-label`.
- **Lists for lists.** A group of links in a `<div>` has no count and no item boundaries. A `<ul>` does.
- **Buttons and links.** A `<button>` activates an action on the page. An `<a href>` navigates. A clickable `<div>` does neither: it is not focusable, not announced, and not reachable by keyboard.

Semantic elements also give a parser a reliable shape. If the document outline is broken for a screen reader, it is usually broken for an automated reader too.

## Give every control a name

Every input, button and link needs a name that a person can hear and a machine can extract.

- **Inputs.** Use `<label for="email">` with a matching `id`. A placeholder is not a label: it disappears when typing starts and has poor contrast.
- **Buttons.** The text inside the button is its name. An icon-only button needs `aria-label`, for example `aria-label="Close dialog"`.
- **Links.** "Read more" tells a screen reader nothing when it lists all links on the page. "Read the uptime guide" does.
- **Images.** An informative image needs alt text that states its content. A decorative image needs `alt=""`, not a missing attribute. Alt text has its own rules, covered in [alt text that carries information](/alt-text-guide/).

If a control has a visible label, the accessible name must match it. Speech input users say what they see, and a mismatch breaks voice control.

## Keyboard first, focus visible

Unplug the mouse and use the site. That single test finds most blocking defects.

The expected behaviour is simple: `Tab` moves forward through interactive elements in an order that matches the visual layout, `Shift+Tab` moves back, `Enter` or `Space` activates the focused control, and the focus indicator is always visible. A full script for that test is in [a keyboard navigation audit you can finish](/keyboard-navigation-audit/).

What breaks it:

- **`outline: none` without a replacement.** Custom focus styles are fine, but there must be one. `:focus-visible` keeps the ring for keyboard users and hides it for mouse clicks.
- **A skip link that goes nowhere.** The first focusable element should be a link to `#main`, and activating it should move focus into the main region.
- **A focus trap.** Custom dialogs and menus must release focus. A dialog should move focus inside when it opens, keep `Tab` inside while open, close on `Escape`, and return focus to the trigger.
- **Focus behind a sticky header.** If the focused element scrolls under a fixed bar, the user cannot see where they are. Add scroll padding so focus stays visible.

Order matters too. CSS can place a button at the top of the screen while it sits near the end of the DOM. Keyboard users follow the DOM. Check that both paths make sense.

## Contrast, text and zoom

WCAG 2.2 level AA is the common target. Two numbers cover most text:

- Normal text needs a contrast ratio of at least 4.5:1 against its background.
- Large text, roughly 18 point or 14 point bold, needs at least 3:1.

Placeholders, disabled controls and text over images are the usual failures. Test the text in its real context, not the hex values in a design file. A photo background can ruin contrast in one part of an image and look fine in another.

Also check:

- **Colour is not the only signal.** An error shown only in red is invisible to some users. Add text or an icon.
- **Zoom to 200 percent.** Content must remain usable and must not need horizontal scrolling at a 320 CSS pixel viewport, apart from data tables and similar exceptions.
- **Text spacing overrides.** If a user increases line height or letter spacing, text should not clip or overlap.

## Forms, errors and feedback

A form is where accessibility and correctness meet:

1. Label every field and mark required fields in text, not only with an asterisk colour.
2. Put the error next to the field and connect it with `aria-describedby`, so a screen reader reads the message with the input.
3. Move focus to the first error on submit, or provide an error summary with links to each field.
4. Do not rely on a toast that disappears. Announce status changes with `role="status"` or `aria-live="polite"`.

These same details help automated clients fill and submit forms. A field with a real label and a described error is easier for a browser agent than a `div` with a placeholder.

## How to do it with Site Health Audit

The two numbers worth watching are missing alt text and the H1 count, and [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) reports both for every URL you give it, at $10 per 1,000 pages.

1. Open the Actor page and paste the page list.
2. Read the row per page: HTTP status, H1 count, missing alt text and broken internal links.
3. Fix the structural issues first: a second H1, images without alt text, links that no longer resolve.
4. Run it again and compare the two rows for the same URL. A count that moved is the regression.
5. Keep the run in the release routine so a template change cannot reopen a fixed issue.

A scanner finds a subset of problems. It reports a missing alt attribute; it cannot tell you whether the alt text is useful, whether the focus order is logical or whether a widget traps the keyboard. Pair the run with the manual checks above.

## FAQ

### Is WCAG 2.2 AA required by law?

Requirements depend on the jurisdiction and the organisation. Many public sector and regulated sites are held to WCAG 2.1 or 2.2 level AA. For a private site, treat AA as the practical baseline for quality, and check the rules that apply to you.

### Can automated tools make a site accessible?

No. Automated checks catch a useful subset, often stated as a minority of success criteria. They cannot judge whether text is clear, whether alt text is meaningful, or whether a keyboard path is logical. Use them to remove mechanical errors, then test by hand.

### Do I need ARIA for everything?

No. Native HTML elements already expose roles, states and keyboard behaviour. ARIA changes semantics and can make a working control worse when it is wrong. Start with native elements, then add ARIA only for patterns HTML does not cover.
