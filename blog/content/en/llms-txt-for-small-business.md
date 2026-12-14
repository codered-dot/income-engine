For a small business site, an `llms.txt` needs five things: what you sell, what it costs, when you are open, how to reach you, and the policies a customer checks before paying. A file with those five answers a question an assistant can act on; a list of every page does not.

## What the file is for

`llms.txt` is a proposed plain-text file at the site root. It gives an AI client a short, annotated list of pages: one paragraph about the site, then a handful of sections with links and a sentence on each. It is not a crawl rule, not a sitemap and not a ranking factor.

That changes what belongs in the file for a small business. The reader is not a search engine that indexes everything. The reader is a client that must answer a customer's question in one step: what do you do, what does it cost, are you open, what happens if something goes wrong.

The test is simple. Read your draft and ask whether a stranger could answer "how much is a service call?" from the file alone. If the answer needs a second page, the file has the wrong entries.

## The five sections that earn their place

- **Services.** One line per service, with the name a customer uses. "Emergency repair" is useful; "solutions" is not.
- **Prices.** A range, a starting price or a rate, with the unit: per hour, per visit, per square metre. If you cannot publish a price, say what it depends on.
- **Hours.** Opening times, plus the exceptions that matter: public holidays, the week between Christmas and New Year, the day the workshop closes.
- **Contact.** One page. A phone number, an email address and the town you work in. A map link adds a coordinate an assistant can use.
- **Policies.** Cancellation, returns, warranty, delivery area, payment methods. Three or four lines are enough.

Keep each section to five entries or fewer. A small business with forty pages does not need to list forty pages. It needs the ten that carry the business and leaves the rest to the sitemap.

## A complete file for a service business

Here is a file for a fictional bike repair shop: five sections, eleven links, one paragraph of context.

```text
# Example Cycle Works

> Bicycle repair and servicing in one workshop. Bookings by phone or email.
> Open Tuesday to Saturday. Prices are starting prices, parts extra.

## Services

- [Repair and service](https://example-cycle.test/services): brakes, gears, wheels, full service.
- [E-bike service](https://example-cycle.test/e-bike-service): motor and battery diagnostics.
- [Wheel building](https://example-cycle.test/wheel-building): hand-built wheels, spokes cut on site.

## Prices

- [Price list](https://example-cycle.test/prices): service from 65, brake pads from 25 plus fitting.
- [What changes the price](https://example-cycle.test/prices/notes): parts, rust, e-bike diagnostics.

## Hours

- [Opening hours](https://example-cycle.test/contact): Tuesday to Friday 9-18, Saturday 9-13.
- [Holiday closures](https://example-cycle.test/holidays): dates for the current year.

## Contact

- [Contact and workshop address](https://example-cycle.test/contact): phone, email and map.
- [Book a repair](https://example-cycle.test/book): form with a slot picker.

## Policies

- [Warranty](https://example-cycle.test/warranty): 12 months on work, manufacturer terms on parts.
- [Cancellation](https://example-cycle.test/cancellation): free up to 24 hours before the slot.
```

Two details make this better than a list of URLs. The summary states the service area and the booking method, which a client can quote. Every entry has a fact after the colon, not an adjective.

### What to put in each line

| Section | Include when | Example line |
| --- | --- | --- |
| Services | You sell more than one thing | `- [Repair](https://example.test/services): brakes, gears, wheels.` |
| Prices | A customer can see a number | `- [Price list](https://example.test/prices): service from 65, parts extra.` |
| Hours | You have a physical location | `- [Hours](https://example.test/contact): Tue-Fri 9-18, Sat 9-13.` |
| Contact | Always | `- [Contact](https://example.test/contact): phone, email, address.` |
| Policies | You take bookings or payments | `- [Cancellation](https://example.test/cancellation): free up to 24 hours.` |

## Write prices so a machine can quote them

A price in an image, behind a form or inside a PDF is invisible in practice. Put the number in the HTML text of the price page, and repeat the same number in the `llms.txt` line. Two different numbers on one site are worse than no number, because the client quotes the one it read first.

Use a currency and a unit. "From 65" is ambiguous across countries; "from 65 EUR per service" is not. If the price depends on the job, write the condition in the same line: "from 65 EUR, e-bike diagnostics extra". A range is honest and still useful.

Do not put a price in the file that exists only in the file. A stale number teaches a client to distrust the rest of the file.

## Keep the file true to the page

The file is a claim about pages that already exist, which gives you three rules:

- **Every link must return 200.** A moved price page leaves a dead entry. Check the file after a deploy.
- **Every fact must match the page.** Opening hours change at short notice. Change both places in the same edit.
- **Update on a schedule you keep.** A file that lists last year's holiday closure is worse than no holiday section.

A terminal check catches most of it. `curl -sS https://your-site/llms.txt` shows what a client receives. If `curl -sSI` reports `text/html`, the server is rendering your 404 page and the file does not exist.

Whether a small business needs the file at all is a separate question, and the honest answer is in [Do you need an llms.txt file?](/llms-txt-needed/). If the file should be generated at build time, [How to add llms.txt to a Next.js site](/add-llms-txt-to-nextjs/) shows the route handler.

If you want the page, its headers and its structured data checked in one pass, the [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) runs those checks for $0.01 per page and reports what the server returns.

## How to do it with the llms.txt generator

The [llms.txt generator](https://tools.codered-engine.workers.dev/llms-txt-generator) builds the file from a list of pages, so the syntax stays correct while you concentrate on the selection.

1. Open the generator and enter the business name and the one-sentence summary.
2. Add the five sections as headings, in the order a customer asks the questions.
3. Paste one URL, a short title and a fact for each entry.
4. Generate the file and save it as `llms.txt` in the site root, served as `text/plain`.
5. Fetch the live URL and read it as a client would. If a line needs a second page to make sense, rewrite the line.

The file is one part of the picture. Crawl rules, rendering, markup and schema are the others, and [the AI readiness hub](/ai-readiness/) keeps every article and tool for that work in one place.

## FAQ

### How long should an llms.txt be for a small business?

Ten to twenty entries is enough for most local businesses. The file should be read in under a minute. If it takes longer, the selection is too broad and the maintenance will slip.

### Should the prices in llms.txt match the website exactly?

Yes. The file is a summary of pages that already exist, so a different number is a contradiction. Put the price in the page text, then copy the same number and unit into the file.

### What if my site has only one page?

Then list that page and the three facts a customer needs: services, price range and contact. A one-page site with a clear summary is more readable than a ten-page site whose file lists navigation links only.
