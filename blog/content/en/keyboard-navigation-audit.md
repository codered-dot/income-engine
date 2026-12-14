A keyboard navigation audit is a manual pass through a page with no mouse: `Tab`, `Shift+Tab`, `Enter`, `Space`, arrow keys and `Escape`. It takes about thirty minutes per template and finds problems that automated tools cannot see, such as focus that disappears, a dialog that traps the user, or a menu that only responds to hover.

## Set up the test

You do not need special hardware or a screen reader for the first pass, though a screen reader is worth adding later.

1. Use a normal browser with a fresh profile, so extensions and saved focus state do not interfere.
2. Open the page, click once in the address bar, and press `Tab`.
3. Do not touch the mouse again until the pass is finished.
4. Note the browser, operating system and page URL in the log. Focus behaviour differs slightly between platforms, and the note makes a bug reproducible.

Test one template at a time: home, article, form, search results, account settings, checkout. Each has its own interactive components, and each can fail differently. If this is the first accessibility pass on the site, start with [accessibility basics that also help machines](/accessibility-basics/), which covers structure, names and contrast.

## The first pass: focus and order

Start at the top and work down. For every stop, record three things: what is focused, whether you can see it, and what happens when you activate it.

- **The skip link.** The first `Tab` should reveal a "Skip to content" link. `Enter` should move focus into the main region, not just scroll the page.
- **Visible focus.** Every focused element needs an indicator with enough contrast. If you cannot tell which element is focused, the pass stops being useful. Check `:focus-visible` styles and look for `outline: none` in the CSS.
- **Order.** Focus should follow the visual order. A common defect is a button that appears above the form in the layout but comes last in the DOM.
- **Focus under sticky elements.** If the page has a fixed header, confirm the focused element is not hidden behind it. Scroll padding or a scroll margin on focus targets fixes this.
- **No surprises.** Focus should not jump to the top of the page, open a popup, or submit a form when you only tab to a control.

A quick way to see the whole path is to take a screenshot after each `Tab`, or to log `document.activeElement` in the console. The log makes the order visible without guessing. Image and label problems are a different pass: [alt text that carries information](/alt-text-guide/) covers what a screen reader hears in place of a picture.

## The second pass: components

Static pages are the easy part. The defects usually live in components:

**Menus and dropdowns.** A menu button should open with `Enter` or `Space`, move focus into the menu, allow arrow-key navigation, close with `Escape`, and return focus to the button. A menu that opens on hover only is unreachable.

**Dialogs.** Opening a dialog should move focus into it. `Tab` should cycle inside while it is open. `Escape` should close it, and focus should return to the element that opened it. Background content should not be focusable while the dialog is open, which usually means `inert` on the rest of the page.

**Tabs.** Arrow keys should move between tabs, and `Tab` should move out of the tab list into the panel. A tab list that requires `Tab` for every tab adds stops for no benefit.

**Forms.** `Enter` in a text input should submit or do nothing predictable. Custom selects should support typing, arrows and `Escape`. A date picker should have a text input alternative.

**Carousels and sliders.** Every control needs a keyboard path: previous, next, pause. Auto-advancing content should pause on focus and provide a stop control.

**Links that are buttons.** An `<a href="#">` with a click handler does not respond to `Space`, does not show as a button, and breaks the browser's link menu. Use `<button>`.

For each component, the question is the same: can I do everything with the keyboard that a mouse user can do, without a hidden trick?

## Log it so someone can fix it

A useful finding has five fields:

- **Page and step.** "Checkout, step 2" plus the `Tab` count.
- **Expected.** "Focus moves into the dialog."
- **Actual.** "Focus stays on the page behind the dialog."
- **Severity.** Blocking, serious, or minor.
- **Evidence.** A screenshot or a short recording. Focus problems are hard to describe and easy to show.

Severity keeps the list actionable. A keyboard trap in a dialog is blocking. A focus ring with low contrast is serious. A tab order that is slightly odd but still usable is minor.

Fix structural problems first: missing labels, non-semantic buttons, traps. Those usually clear several findings at once. Then polish focus styles and order.

## Add it to the release routine

One audit is a snapshot. Components change, and a new modal can reintroduce a trap.

- Add a keyboard pass to the checklist for any change that adds or edits an interactive component.
- Keep a small set of test pages that cover the main templates.
- Run an automated accessibility scan in continuous integration to catch the mechanical errors between manual passes.
- Re-test the fixes with the keyboard, not only with the scanner.

Automation is a filter, not a replacement. It can find a missing label or a contrast failure on a static element. It cannot tell you that `Escape` closes the wrong layer or that focus returns to the wrong button.

## How to do it with Site Health Audit

The keyboard pass is manual: no scanner can press Tab for you. Use the automated run to clear the markup that breaks it.

1. Open [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) and give it the page URL.
2. Use the report to clear structural errors before the manual pass: a second H1, links that do not resolve, images without alt text.
3. Run the keyboard pass on the same page, starting with `Tab` from the address bar.
4. Fix findings in order of severity and re-test each one with the keyboard.
5. Keep the final report and the keyboard log together, so the next pass starts from a known baseline.

The Actor covers the markup a machine can check; the keyboard pass covers the behaviour a person experiences. Both are needed for a page that works.

## FAQ

### How long does a keyboard audit take?

About thirty minutes for a simple page and longer for a form-heavy template. The first pass on a new site is slower because every component is new. Later passes on the same templates are much faster.

### Do I need a screen reader too?

A keyboard pass finds focus and order problems. A screen reader adds announcements, reading order and form behaviour. Test with at least one screen reader, such as NVDA on Windows or VoiceOver on macOS, before calling a component done.

### Is a focus outline required by WCAG?

Yes. WCAG 2.2 requires a visible focus indicator for keyboard-operable components, and the indicator must be visible enough not to be missed. Removing the outline without a replacement fails the criterion.
