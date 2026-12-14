No, you do not need an `llms.txt` file. No search engine requires one, no AI vendor documents that its assistant reads one, and a missing file costs you nothing in ranking. It is a convention with a published format, not a rule with an enforcement path.

That answer surprises people because the file is discussed as if it were a second `robots.txt`. It is not. It is closer to a hand-written table of contents for machines: useful when a site is large and a client chooses to look, useless when the client does not.

## What the file actually is

`llms.txt` is a plain Markdown file at the root of a site. It has a title, a one-line summary, a few sections, and a list of links with a short note on each. The format was proposed in 2024 and is documented at [llmstxt.org](https://llmstxt.org/).

Three properties matter more than the format:

- **It is optional.** Nothing breaks when it is absent. A crawler that ignores it still reads the sitemap and the pages.
- **It has no permission semantics.** A link in the file does not allow a crawler that `robots.txt` blocks, and a missing entry does not hide a page.
- **It is curated, not complete.** Ten to twenty annotated links is the useful size. A list of every URL is a sitemap with extra steps.

So the real question is not "do I need one". It is "does a client that reads it get a better picture of my site than it would get from the sitemap alone".

## When the file earns its place

It earns its place when selection is the hard part. Four cases:

1. **A documentation site with hundreds of pages.** The sitemap lists everything at equal weight. The file says which twelve pages answer the common questions.
2. **A product site with both marketing and reference material.** The file can point at pricing, limits and the API reference, and leave the campaign pages out.
3. **A site with a large archive.** Old posts stay in the sitemap for search, while the file points at the current guides.
4. **A site whose pages need context.** One line per link explains what a page contains. A sitemap cannot carry that.

In each case the file is small, maintained, and written by someone who knows which pages matter. That is the whole value: judgement, written down.

## When it does not

Most sites that add the file get nothing from it, for one of four reasons:

- **The site is small.** If the sitemap has twelve URLs, a client that reads the sitemap already sees the whole site.
- **The crawler is blocked.** A file that is never fetched cannot help. Check access first, not last.
- **The pages are not readable.** A link to a page that renders its content only after JavaScript gives the client an empty shell. The file is correct and the result is still nothing.
- **The file is stale.** A link that 404s is worse than no link, because it costs the client a request and returns an error.

There is also a measurement problem. Requests for `llms.txt` are rare in most server logs, and a file that is fetched once a week is hard to justify as a project. Treat it as a small, cheap addition, not as a launch item.

| Site type | Does it help | What to put in it |
| --- | --- | --- |
| Documentation, 100 or more pages | Yes, the clearest case | Start section, API reference, three common tasks |
| Product site with a public API | Yes | Pricing, limits, auth, status page |
| Blog with 30 or more posts | Sometimes | The ten guides that answer real questions |
| Small business site, under 20 pages | No | Nothing beyond the sitemap |
| Site behind a login or firewall | No | Fix access first |
| Site that is one long landing page | No | The page itself is the summary |

The right column matters as much as the middle one. A file with a product pitch in every line is a brochure; a client that reads it learns less than it would from the pages.

## A five-minute decision and a short file

Run this test in order. Stop at the first "no".

1. Can a crawler fetch my pages without a login, a challenge or a JavaScript requirement? If not, fix that first.
2. Does my sitemap have more URLs than a person could read in an hour? If not, skip the file.
3. Can I name the ten pages that answer the most common questions? If not, the site needs an information architecture pass, not a file.
4. Can I keep the file current when a URL changes? If not, write it once and delete it later, or build it from the same list that builds the sitemap.
5. Is there a client I can test with? If not, the file is unverifiable. Add it anyway if it is cheap, but do not claim a result.

If all five pass, the file looks like this:

```text
# Example Docs

> Documentation for a hosted search API with SDKs and a REST endpoint.

## Start

- [Quickstart](https://example.com/docs/quickstart): index a first collection and run a query.
- [API reference](https://example.com/docs/api): endpoints, auth, errors and rate limits.

## Product

- [Pricing](https://example.com/pricing): plans and query limits.
- [Status](https://example.com/status): current service state.

## Optional

- [Changelog](https://example.com/changelog): dated changes, newest first.
```

Serve it as `text/plain; charset=utf-8` at `/llms.txt`, directly, with a `200`. A redirect or an HTML error page is the most common delivery mistake.

## How to do it with the llms.txt generator

The [llms.txt generator](https://tools.codered-engine.workers.dev/llms-txt-generator) builds the file from a list of pages, so the structure and the absolute links are correct before you publish.

1. Enter the project name and the one-sentence summary.
2. Add the pages that matter, with title and note. Keep the list under twenty.
3. Generate the file and save it as `llms.txt` in the web root.
4. Fetch the live URL and check the content type and the first line.
5. Put the page list in the repository, so the next person edits the list and not the text file.

If you want a score for the whole page rather than the file alone, the [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) checks access, markup and files together and returns a score with the fixes. It runs on Apify and costs $0.03 per site.

## FAQ

### Will an llms.txt make my site rank higher?

No. Google and Bing do not use it for ranking, and no AI vendor publishes a ranking effect. Ranking still comes from the page content, the links to it and the technical health of the site.

### Should I use llms.txt instead of a sitemap?

No. The sitemap is the complete list of canonical URLs and every crawler looks for it. `llms.txt` is a short, annotated selection. A site can have both, and the two should not contradict each other.

### Does a missing llms.txt hurt my site?

No. The file has no default behaviour and no penalty for absence. A missing file is the normal state of the web, and a wrong file is worse than none.

If you decide to write one, [llms.txt not working](/llms-txt-not-working/) covers the four ways the file fails after deploy, and [what an llms.txt should contain for a small business](/llms-txt-for-small-business/) shows the short version. The [AI readiness hub](/ai-readiness/) keeps every article and tool in this set together.
