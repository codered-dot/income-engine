Alt text is the text alternative for an image. A screen reader reads it in place of the picture, a browser shows it when the image fails to load, and a parser that cannot see pixels uses it to understand what the image adds. The goal is not to describe the file. The goal is to pass on the information the image carries.

## Decide what the image is for

Before writing a word, classify the image. The answer decides the markup:

- **Decorative.** It adds no information: a divider, a background flourish, a stock photo next to a heading. Use `alt=""`. An empty alt tells assistive technology to skip it. A missing alt attribute makes the reader announce the filename or the URL.
- **Informative.** It shows something the text does not: a chart, a screenshot, a diagram, a product photo. Describe the information, not the pixels.
- **Functional.** It is the only content of a link or button, such as a search icon. The alt text must describe the action: `alt="Search"`.
- **Text in an image.** A logo with a wordmark, a screenshot of a code block, a poster. Repeat the text exactly in the alt attribute, and consider whether it should be real text instead.
- **Complex.** A chart with several series, a detailed diagram. Give a short alt text and a longer description nearby, in the page text or a linked page.

One image can be decorative on one page and informative on another. The classification belongs to the use, not to the file. It is one part of the wider baseline in [accessibility basics that also help machines](/accessibility-basics/).

## Write the text

Good alt text is short, specific and free of "image of". A screen reader already announces that the element is an image, so the phrase wastes the listener's time.

- **Chart.** "Revenue by quarter, 2024 to 2026. Growth is flat in 2024 and rises through 2025." The trend is the information, not the colours.
- **Screenshot of a form.** "Checkout form with email, card number and a disabled Pay button." Say what matters in the context.
- **Product photo.** "Black canvas backpack, front view, with two side pockets." A shopper cannot see the image, so describe what a shopper would check.
- **Team photo.** Usually decorative on an about page, unless the caption names people. If names matter, put them in the caption and use `alt=""`.
- **Logo in a header.** If the logo is inside the home link, `alt="Example Inc home"` describes the destination. If the company name is already in text next to it, the logo can be decorative.

Keep it under about 125 characters when you can. That is a guideline, not a limit; a complex chart may need more, and a long description may belong in the body text.

## Patterns that work

**Icons in buttons.** The button needs a name. If the icon is an `<svg>`, add `aria-hidden="true"` to the SVG and put the name on the button with `aria-label` or visible text. If it is an `<img>`, the alt text is the name.

**Avatars next to a name.** The name is already text, so the avatar is decorative: `alt=""`. Repeating the name in alt text makes the screen reader say it twice.

**Charts.** Put the takeaway in the alt text and the data in a table or a list below the chart. That serves screen reader users and anyone who wants the numbers.

**Code screenshots.** Do not use them. Paste the code as text in a `<pre><code>` block. It is selectable, searchable, translatable and readable by every client.

**Images of text in marketing.** If the text must be an image for design reasons, repeat it exactly in the alt attribute. Better: use real text with a web font.

## Mistakes to avoid

- **The filename.** `alt="hero-final-v3.jpg"` is noise. So is `alt="IMG_2043"`.
- **Keyword stuffing.** Alt text is not an SEO field. A list of search terms makes the page worse for a listener and does not help ranking.
- **"Image of" and "Picture of".** The role is already announced.
- **Empty alt on informative images.** This hides the image from assistive technology. It is correct only for decoration.
- **Missing alt on decorative images.** Some validators flag it, and some screen readers fall back to the filename.
- **Duplicating the caption.** If the caption already says it, the alt text should add something or be empty.
- **Alt text on CSS background images.** There is no alt attribute for a background image. If the image carries meaning, it belongs in an `<img>`.

## Test the result

Three checks find most problems:

1. **Turn images off.** In the browser developer tools, disable images and reload. The page should still make sense, and the alt text should read like a sentence, not a label.
2. **Inspect the accessibility tree.** The browser shows the computed name for each image. If it is the URL, the alt attribute is missing.
3. **Listen.** A screen reader reads the page in context. Alt text that looked fine in a list can sound wrong between two paragraphs.

Automated audits catch missing alt attributes and some empty ones. They cannot judge whether the text is useful. That judgement stays with the author. For the rest of the page, run [a keyboard navigation audit you can finish](/keyboard-navigation-audit/) as a separate pass.

## How to do it with Site Health Audit

1. Open [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) and give it the pages that carry images.
2. Read the column for missing alt text. It counts images without an alt attribute, page by page.
3. Fix the mechanical errors first, then rewrite the informative alt texts by hand.
4. Run it again after the fix and compare the count for the same URL.
5. Add alt text to the content checklist for new pages, so the review happens before publish.

The Actor reports that an image has no alt attribute. It cannot tell you that a chart description misses the trend, so keep the manual pass.

## FAQ

### Does alt text help SEO?

It helps when it describes the image accurately, because it is one more signal about the page content. It does not help when it is a list of keywords. Write for the person who cannot see the image, and the search benefit follows or does not.

### Should decorative images have an empty alt or no alt at all?

Use `alt=""`. An empty attribute is an explicit statement that the image is decorative. A missing attribute leaves the browser to guess, and some screen readers announce the filename.

### How long should alt text be?

As short as the information allows. Most images need one sentence under about 125 characters. A chart or diagram may need a short alt text plus a longer description in the page body.
