Agent readiness is the measure of how well a page can be found, fetched, parsed and trusted by an AI client with no human in the loop. It is not one setting. It is a chain of small conditions, and the chain breaks at the weakest link. A page can be beautiful, fast and full of useful text and still be unreadable to an agent because a bot wall answered `403`, or because the content only appears after a client-side fetch.

## The four gates every agent passes through

An agent that wants to use your page does not browse it. It runs through a fixed sequence, and each step can fail on its own.

1. **Discovery.** The agent needs the URL. It may come from a search index, a sitemap, a link on another page, or an `llms.txt` file. If the page is not linked and not in the sitemap, it is invisible no matter how good it is.
2. **Access.** The agent sends a request with its own user agent. The server may allow it, may return a challenge page, or may block it. `robots.txt` is a request, not a lock, but a well-behaved crawler follows it. A firewall or bot-protection rule is a lock.
3. **Extraction.** The agent receives HTML or Markdown. It needs the main text in the response, in a structure it can follow: headings, paragraphs, lists, links. Content that is rendered only by JavaScript may never reach the parser.
4. **Trust.** The agent decides whether the facts are usable. A clear title, a canonical URL, structured data that matches the visible page and a dated `lastmod` all help. Contradictions hurt: a schema price that differs from the page price, or a title that does not match the H1.

A readiness score is a summary of these four gates. It is useful as a checklist and as a trend. It is not a guarantee that a specific model will cite the page. If you want the checks run on your own site and written up by someone else, that is the paid part: [an audit of one site for $149](/audit), six checks and a PDF in 24 hours.

## What a readiness check looks at

A practical audit looks at signals that are visible from the outside, with one HTTP request and one parse:

- **Status and canonical.** The page returns `200`, serves over HTTPS, and its canonical URL points to itself, not to a different page.
- **Crawler rules.** `robots.txt` does not block the common AI user agents, and it points at the sitemap.
- **Server-rendered content.** The main text is present in the first response, without executing scripts.
- **Heading structure.** One `h1`, a small number of `h2` sections, no skipped levels that hide the outline.
- **Links with meaning.** Anchors describe the target ("pricing details"), not "click here".
- **Structured data.** JSON-LD parses, uses the right types, and its values agree with the page.
- **An `llms.txt` file.** Present, valid, and pointing at pages that still exist.
- **Transport and headers.** A valid certificate, no mixed content, and headers that do not contradict the page's claims.

Most of these are cheap to check by hand. All of them are cheap to check in a loop.

## What does not count

The phrase "AI SEO" attracts advice that does nothing. These items do not make a page more readable to an agent:

- **Keyword density.** A parser does not reward repetition. It extracts statements. Repeating a phrase makes extraction worse.
- **Meta keywords.** Search engines ignored them long ago, and AI clients do not read them.
- **Hidden text.** Text behind `display: none` or in the same colour as the background is either ignored or treated as spam.
- **A schema block with no matching content.** Markup that claims an FAQ the page does not show is a trust problem, not a feature.
- **An `llms.txt` file alone.** It points at pages. If those pages are blocked or empty, the file changes nothing.

Agent readiness is about the page as a document, not about tricks around it.

## Binary failures and graded quality

It helps to separate the two kinds of problems, because they need different fixes.

A **binary failure** stops everything. The page returns `403` to every non-browser client. The content is only available after login. The HTML is an empty shell with a script tag. The certificate is invalid. No amount of copywriting fixes these; the server or the render path has to change.

A **graded problem** reduces quality. The headings are present but vague. The JSON-LD is valid but incomplete. The `lastmod` values are all identical, so the sitemap cannot show what changed. These are worth fixing, but the page still works.

Fix binary failures first. A site with three graded problems and no binary failures is in better shape than a site with a perfect score on the pages that a crawler cannot reach.

## Checking a page by hand

You can test the main gates with `curl` before you reach for a tool.

```bash
curl -sS -o /dev/null -D - https://example.com/page
curl -sS -o /dev/null -w '%{http_code}\n' \
  -A 'Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)' \
  https://example.com/page
curl -sS https://example.com/page | grep -c '<p'
curl -sS https://example.com/robots.txt
```

If step 2 returns `403` or a challenge page while step 1 returns `200`, the problem is access, not content. If step 3 finds no paragraphs, the problem is rendering. Each result points at a different fix.

Do the same check after a deploy, not just once. The most common regression is a new firewall rule, a new CDN setting or a framework upgrade that moves content behind hydration. A page that was readable last month can be unreadable today with no content change.

## How to do it with AgentReady Audit

[AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) scores up to 500 pages in one run and returns the failed checks with the fix for each one, at $30 per 1,000 sites.

1. Open the Actor page and start a run with the page URL and the pages around it.
2. Read the first report as a baseline. Note the binary failures separately from the graded ones.
3. Fix the binary failures, then run it again. The score should move by a clear step, not by a point.
4. Keep each dataset and run it again after a deploy that touches templates, robots.txt or headers. The useful signal later is the change between two runs, not the absolute number.
5. Put the run in the release checklist for the pages that carry money.

If you prefer a guided first pass before setting a schedule, start with the crawler checklist in [An AI crawler access checklist for any site](/ai-crawler-access-checklist/) and the markup review in [Semantic HTML that AI agents can actually use](/semantic-html-for-ai-agents/). Those two cover the failures that a monitor will keep reporting until they are fixed.

## FAQ

### Is agent readiness the same as SEO?

No. SEO targets a ranking system that returns links. Agent readiness targets a client that reads one page and extracts facts. They share basics such as clear titles, fast responses and valid markup, but the failure modes differ: a bot block or a JavaScript-only body hurts agents far more than it hurts classic search.

### Does my site need JavaScript to be agent-ready?

No, and server-rendered HTML is the safer default. Some clients execute scripts, but many do not, and a page that needs a browser to show its main text is fragile. Render the content on the server and use JavaScript for interaction, not for the text itself.

### How often should I re-check agent readiness?

After every deploy that touches routing, headers or the render path, and on a fixed schedule in between. Weekly is a reasonable default. Daily is worth it during a migration, when a new CDN rule or framework version is most likely to break access without anyone noticing.
