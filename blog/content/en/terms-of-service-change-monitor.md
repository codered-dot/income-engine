A vendor changed one sentence in a privacy policy. The page still answers 200, no deploy ran on your side, and nothing in your stack looks at the text. A terms of service change monitor exists for that one sentence: it holds a clean copy of the page, compares the words on the next run, and hands back what appeared or vanished. The useful part is not the diff. It is knowing which sentence moved and what kind of risk it touches.

## What actually changes in a policy page

Most of a policy never changes. The parts that do fall into four groups, and each one breaks a promise you already made.

- **A new subprocessor.** A name appears in a list, or one sentence names a new recipient. Article 28 of the [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj) makes the controller responsible for authorising each processor, so a new name is a new decision with a paper trail.
- **A retention clause.** A fixed period becomes a vague one, or the other way round. The deletion promise in your own privacy notice may stop being true.
- **A dispute clause.** Arbitration replaces court jurisdiction, a waiver appears, or the governing law changes. Few words move; the legal effect does not.
- **A price term.** Renewal, overage, notice period or an automatic increase. Procurement is now reading a number that did not exist last quarter.

None of these need an outage, an error or a ticket. That is the whole problem: the change is correct from the vendor's side, and your answer to a customer is now wrong.

## Why a diff of the raw HTML tells you nothing

A markup diff fails in three ways. It fires on noise, it drowns in template work, and it cannot tell weight.

Noise comes first: a CSRF token, a session id, an asset hash, shifted whitespace and the "Last updated" line. The date alone guarantees a diff on every release, and a weekly "changed" with no sentence is an alert people filter into a folder within a month.

Template work comes next. A redesign rewrites thousands of lines and changes no obligation, and a paragraph that moves between sections is a delete plus an insert in the markup.

Weight comes last. Markup has no idea that "we may share data with service providers" and "we may share data with our advertising partners" are different promises. Both are one line, so the owner reads a wall of changed lines, closes the tab, and keeps relying on the version in their head.

## Why a screenshot archive ages badly

A screenshot is a record of layout, not of text. Three problems follow from that.

It cannot be searched. When counsel asks in month six what the retention clause said, you have thirty images and no index.

It differs for reasons that do not matter: a cookie banner, a late font, a viewport, a promotional bar. Comparing two images is a human task, and the human compares the wrong region.

And it cannot be quoted. What you need in a dispute is the clause and the day you read it. A retyped clause is a new version with new mistakes.

Keep screenshots if your process demands a visual record. Do not use them as the comparison.

## What a good check compares

A check that survives a year of reading does five things, in this order.

1. **Reduce the page to text.** Drop navigation, scripts, headers, footers and cookie banners. What remains is the document.
2. **Remove what always moves.** Dates, version labels such as "Version 2.1", and a plain list of phrases you add yourself, such as "Effective date".
3. **Compare sentences, not lines.** A paragraph that moves keeps its identity. A menu that reorders is not a change at all.
4. **Report only what passes a threshold.** Any whole sentence added or removed counts, and smaller edits count once the cleaned text moves by at least 80 characters.
5. **Name the kind of risk.** A sentence is evidence; a label is a route. Subprocessors go to procurement, arbitration to counsel, retention to whoever answers security questionnaires.

Keep the counts next to the text: characters of cleaned text, the share of the page that moved, words and sentences added or removed. A twelve-word edit and a rewritten section are different problems, and the numbers separate them before anyone opens the page.

## A schedule and an honest limit

Weekly is the right interval for most legal pages. A vendor that publishes often, or a subprocessor list that moves during a funding round, justifies a daily run.

A quiet run still costs something, because the page was fetched and compared. At $0.002 per document, six documents checked weekly is about 26 checks a month, or roughly $0.05. A failed fetch costs nothing and keeps the last good copy, so one bad hour does not erase the baseline.

The limit matters: this compares HTML. A policy that exists only as a PDF, behind a login, or with text built in the browser comes back thin or not at all. The print view usually works.

## How to do it with Policy Change Monitor

The [Policy Change Monitor](https://actorlanding.codered-engine.workers.dev/en/policy-change-watch) runs those five steps and writes one row per page. It costs $0.002 per document checked, with no subscription.

1. Give it public pages: a privacy policy, terms, a data processing addendum, a subprocessor list.
2. Run it once. That run stores the baseline and reports `changed: false`, because there is nothing to compare against yet.
3. Add the phrases that only make noise to `ignorePatterns`, for example the date label your vendor uses.
4. Put the run on a weekly schedule. Read `changed`, then `categories`, then the sentences.
5. Paste the added or removed sentence into the vendor ticket before you write the question.

This is a real row from a baseline run on `https://stripe.com/privacy` on 10 December 2026, run id `3rGwPGWVBkyBOzpKn`:

```json
{
  "url": "https://stripe.com/privacy",
  "label": "Stripe privacy policy",
  "statusCode": 200,
  "ok": true,
  "baseline": true,
  "changed": false,
  "chars": 96249,
  "changeRatio": 0,
  "wordsAdded": 0,
  "wordsRemoved": 0,
  "sentencesAdded": 0,
  "sentencesRemoved": 0,
  "categories": [],
  "addedSentences": [],
  "removedSentences": [],
  "checkedAt": "2026-12-10T07:37:14.156Z",
  "error": null
}
```

`chars` is the cleaned text the run actually read: about 96,000 characters in this one document. That is why a person cannot keep up, and why the date is not the signal. The next run compares against that copy, and only a real sentence change fills `addedSentences` or `removedSentences`. The `categories` array is a reading aid, not a legal opinion; the sentence itself is the evidence.

This page is also [available in German](/de/agb-aenderungen-ueberwachen/). If the vendor also runs a status page, read its JSON rather than a screenshot: [how to read a vendor status page from code](/statuspage-api/). For the other half of the same job, see [SEO regressions that cost money and stay invisible](/seo-regression-monitor/).

## FAQ

### Does the first run tell me what changed?

No. It stores a baseline and reports `baseline: true` with an empty diff, because there is no earlier copy to compare. The second run is the first one that can report a change, so start the schedule a week before you need the answer.

### Is a policy monitor a legal review?

No. It quotes the sentence that moved and labels the area, which is what a reviewer needs to start. Whether a clause is acceptable is a decision for counsel.

### Can it read a policy that is only a PDF?

No. It reads HTML and does not parse PDF files. Use the HTML or print version of the same document; a policy whose text is built in the browser may also return little content, because no JavaScript runs.
