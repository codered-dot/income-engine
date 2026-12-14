A page is easy for an AI assistant to quote when each key sentence stands on its own: it names its subject, makes one claim, gives the number, the unit and the date, and sits under a heading that says what the claim is about. You do not need a special format to be quotable. You need text that keeps its meaning when a reader lifts one sentence out of the page.

## What a quotable sentence contains

A quote is a sentence without its neighbours. If the meaning depends on the paragraph above, the sentence survives the copy and loses the point. Six habits carry most of the work.

| Habit | Weak | Strong |
| --- | --- | --- |
| Name the subject | It costs $149 and takes one day. | The CodeRed audit costs $149 and the report arrives within 24 hours. |
| One claim per sentence | The file is optional, it has no permission rules, and a missing file costs nothing, which surprises people. | An llms.txt file is optional. It grants no permission. A missing file costs nothing. |
| Number, unit, date | The re-check happens soon after. | A report paid on 13 December 2026 gets its re-check by 20 December 2026. |
| Define, then explain | That is why the crawler stops. | Cloaking is serving different facts to a crawler than to a visitor. A crawler that receives a different page stops trusting the site. |
| Say the scope | Most sites fail this check. | Of the 167 home pages our index scored on 11 December 2026, all 167 failed the sitemap check. |
| Keep the date visible | (no date on the page) | Checked 13 December 2026. |

The right column is not shorter or more technical. It is more liftable.

## Put the answer in the first paragraph

An assistant that reads a page has to decide what the page is about before it can quote it. A first paragraph that answers the question gives it a sentence to use. A first paragraph that introduces the topic gives it nothing.

Compare:

- "In this article we look at llms.txt and why it matters for AI search."
- "An llms.txt file is optional. No search engine requires it, and a missing file costs nothing."

The second version can be quoted as it stands. The first cannot, because it describes the article instead of answering the question.

The same rule applies to every section. Open with the claim, then give the evidence, then the exception. A reader who stops after one sentence should still have the answer.

## Write numbers so they survive the copy

A number without a unit, a date and a scope is a rumour. "Most sites fail the sitemap check" is not checkable; "all 167 home pages scored on 11 December 2026 failed the sitemap check" is, because the table is published in [the December 2026 report](/state-of-ai-readiness-december-2026/).

Three habits make a number usable:

1. **Unit and currency.** Write `$149`, `24 hours`, `50,000 URLs`, not "a low price", "fast" or "a lot".
2. **Date.** Put the date next to the figure, in the text, not only in a metadata field. A quote that carries the date stays true after the number changes.
3. **Scope.** Say what was measured and on how many items. One page, 167 pages, one run, a daily series: each one is a different claim.

This is the rule we apply to our own pages. The [free AI-readiness score](https://freetools.codered-engine.workers.dev/score) reports a number out of 100 for one URL, and the result names the checks behind it, so the number can be repeated with its context.

## Keep the facts in the HTML, and copy them into JSON-LD

An assistant can quote text it can fetch. Facts that exist only in JSON-LD are claims without a visible source, and facts that exist only in an image cannot be copied at all.

The order that works:

1. Write the fact once, in a sentence, in the HTML.
2. Repeat the same value in JSON-LD: `headline`, `datePublished`, `price`, `name`, `address`.
3. Keep every value identical to the visible page. A price in the markup and another price in the text is a reason to quote neither.

Structured data does not make an assistant quote a page. It removes a reason not to, because the parser gets the same values the reader sees. The details are in [structured data that helps agents understand a page](/structured-data-for-agent-discovery/).

## Make the page easy to keep, not only easy to read

An assistant that quotes a page usually links to it. A stable URL with a visible date is easier to cite than a page that moves.

- One canonical URL per page, and redirects that point at it.
- A visible publication date and, when the page changes, an updated date.
- Headings that name the subject, so a section can be quoted with its label.
- A table for comparison, because a row keeps its header when it is extracted.

Tables are the most underused tool on a normal content page. A comparison written as five paragraphs becomes five strings; the same comparison as a table keeps the row and the column with it.

## How to do it with the JSON-LD checker

The [JSON-LD checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) parses every structured-data block on a URL and reports the fields it could not read.

1. Paste the page URL and run the check.
2. Read the parsed nodes. If a block does not parse, fix the syntax before you change any value.
3. Compare three values with the visible page: the headline, the date and the entity name.
4. Correct the HTML first, then the markup. A block that is right and a page that is wrong is still a wrong page.
5. Run the checker again after the deploy, because a template change can drop the block.

The markup side of the same job is in [semantic HTML that AI agents can actually use](/semantic-html-for-ai-agents/). If the page never reaches the assistant at all, the cause is earlier, and [why an AI agent sees a different page than your browser](/why-ai-agent-sees-different-page/) covers it.

## FAQ

### Does structured data make an assistant quote my page?

No vendor documents that, and we have seen no evidence of it. JSON-LD gives a parser typed facts that match the page. The sentence an assistant quotes still has to exist in the text.

### Should I write short sentences for machines?

Write short sentences for readers. A sentence that names its subject and carries one claim is easier for a person to scan and easier to lift without context. The two goals point the same way, and a page written for a machine alone reads badly to the customer.

### Can an assistant quote a page behind a login?

Only if it can reach the page. A login wall, a consent gate or a bot challenge stops the fetch, and no wording helps after that. Make the page fetchable first. [Why AI agents cannot read your site](/why-ai-agents-cannot-read-your-site/) lists the ways that fetch fails.
