An accessibility audit is a photograph. It says what the markup looked like on the day the scanner ran, on the pages you gave it, with the rules that scanner knew. A week later a theme update ships, a form is rebuilt, a plugin loads a new widget, and the photograph is out of date with no warning.

That is not an argument against audits. It is an argument for the second run, and for treating the difference between two runs as the output you actually watch.

## Why one audit is not enough

Accessibility lives in the rendered markup, and the rendered markup changes on every deploy. A template edit can drop a label, a design token can push a colour below the contrast limit, a rich-text block can add an image with no alt text, and a new third-party script can put a keyboard trap in the middle of a checkout.

None of those changes break the page for a mouse user, so nothing alerts you. The page still looks right, the status code is still 200, and the analytics still count visits. The people who cannot use it are a minority you may not hear from, because the feedback channel is often the thing that broke.

A single audit also has a structural problem: it produces a list, not a baseline. When the next audit arrives, nobody can say which of the 40 findings are new and which were accepted two years ago. Without that comparison, every audit starts from zero and the same issues get fixed twice while a fresh regression waits.

## What a scanner sees, and what it cannot

A scanner reads the rendered document and applies rules. It is very good at things a machine can decide: an image with no alt attribute, a form field with no accessible name, a button with no text, a page with no language, a heading level that skips from one to three, a contrast ratio below the threshold, a duplicate id.

It cannot decide whether the alt text is any good. A scanner accepts `alt="image"` and rejects nothing about it. It cannot tell whether the focus order follows the visual order, whether a dialog traps focus, whether an error message explains how to fix the field, whether a caption describes the chart, or whether a page is understandable in plain language. Those need a person with a keyboard and, ideally, a screen reader.

So the honest design is two layers. Automated runs catch the mechanical part on every deploy, which is where regressions actually happen. A human review covers meaning on the pages that matter, on a slower cycle. Neither replaces the other, and the automated layer is cheap enough to run far more often.

## What actually changes between two runs

The changes worth watching are mundane and repeatable.

- **Template and theme updates.** A new header component loses its landmark, or a decorative icon gains a tab stop.
- **CMS and plugin updates.** A form builder changes its error markup, or an editor stops adding alt attributes.
- **Design changes.** A brand refresh moves a grey to a lighter grey, and the contrast on secondary buttons drops under the limit.
- **Content edits.** A marketing page is rebuilt with an image carousel, and the carousel has no pause control.
- **New embeds.** A chat widget, a cookie banner or a video player arrives from a third party with its own keyboard behaviour.
- **Localisation.** A translation doubles the length of a button label and the layout clips it at 200 percent zoom.

Every one of these is a small, ordinary change made by someone with good intentions. The regression is not a mistake in the audit; it is the normal cost of shipping.

## How to set up the second run

The mechanics are simple enough to do with any scanner, and the discipline matters more than the tool.

1. Fix the URL list. Use the pages that carry money and the pages that carry forms. Keep the same list for every run, so a count of findings is comparable.
2. Fix the rule set. If the scanner supports WCAG tags, keep the tags stable. Changing the rules between runs makes the diff meaningless.
3. Store each run. Keep the raw output, not a screenshot of a summary. You need the rule id and the element selector to compare properly.
4. Diff by rule and element. A new violation is a new rule on an element, or the same rule on an element that did not exist before. A count that goes from 40 to 42 with the same two rules is noise; a new `label` violation on the checkout button is a regression.
5. Run it on a schedule and after deploys. Weekly catches slow drift; a run after a release catches the deploy that caused it while the change is still fresh.
6. Keep one human pass per quarter on the top pages. The scanner will never tell you that the alt text is wrong, only that it is missing.

One more rule: do not treat a clean run as proof of conformance. A scanner that finds nothing has found nothing, which is a different statement, and the difference matters if you publish an accessibility statement.

## How to do it with Site Health Audit

[Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) is the live Apify Actor that carries the accessible-markup signals in our set. It returns one row per page with the HTTP status, redirect chain, response time, title, meta description, H1 count, missing alt text and broken internal links, at $10 per 1,000 pages. The missing-alt and H1 counts are the two numbers that move most often after a template change, and they are the ones worth diffing between runs.

To make it a monitor rather than an audit, run it as an Apify task on a schedule, keep each dataset, and compare the alt-text and heading counts per URL. Our own accessibility Actor is not on the Apify store yet; until it is, this is the tool that runs today, and it is honest about its scope.

For the page-level checks it does not cover, the [free agent readiness scan](https://tools.codered-engine.workers.dev/scan) reports semantic HTML and content extractability, which overlap with the structural half of accessibility. For the meaning half, the [keyboard navigation audit](/keyboard-navigation-audit/) is a one-hour manual test you can repeat each quarter, and [Accessibility basics that also help machines](/accessibility-basics/) explains the markup the scanner is reading.

If the goal is to catch the deploy that breaks a page, the same logic applies to SEO: [SEO regressions that cost money and stay invisible](/seo-regression-monitor/) covers the head of the page the way this page covers the body.

## FAQ

### How often should the automated run happen?

Weekly for a stable site, and after every release that touches templates, forms or the design system. A daily run is cheap at $0.01 per page and turns a regression into a same-day finding, but it only helps if someone reads the diff.

### Can a scanner catch a keyboard trap?

Partly. Some rules flag focusable elements that are hidden or unreachable, and some flag a page that scrolls when it should not. A real trap, where focus enters a widget and cannot leave, usually needs a person to reproduce it with the Tab key.

### Does a clean scan mean the site is accessible?

No. It means the rules in that scan found nothing on those pages. Alt text quality, focus order, error guidance, plain language and screen-reader behaviour are outside what an automated rule can decide, which is why the two-layer setup exists.
