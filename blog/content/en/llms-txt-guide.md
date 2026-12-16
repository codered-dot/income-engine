`llms.txt` is a plain text file at the root of a site that gives an AI client a short, curated map of the pages that matter. It uses Markdown: a title, one summary line, then sections of links with a note on each. It is a convention, not a rule that a crawler must follow. It costs almost nothing to add, and it is easy to get subtly wrong.

## Where the file goes and how it is served

The file lives at `https://example.com/llms.txt`. It must answer `200 OK` directly, with `Content-Type: text/plain; charset=utf-8`, and it must not redirect to a login page or to an HTML page that mentions the file.

Three details decide whether a client can use it:

- **Encoding.** UTF-8, with no byte order mark. A BOM turns the first heading into part of a broken line.
- **Redirects.** If `/llms.txt` answers `301` to `/docs/llms.txt`, some clients will follow it and some will give up. Serve the file at the root and let it be the final URL.
- **Access.** The file must be readable without cookies, JavaScript or a challenge page. A bot wall in front of the file is the same as no file.

You can serve it as a static asset, from a Worker route, or from the same template that builds your sitemap. The last option is the one that stays correct, because the list of pages then comes from the same source as the pages themselves.

## What belongs in the file

The shape is deliberately plain:

- One H1 with the project name.
- One blockquote with a summary of what the site or product is.
- A few H2 sections, each a list of links.
- Each item: `- [Page title](https://example.com/page): one sentence on what the page gives.

The link text should name the page, not repeat the site name. The note after the colon should say what a reader gets, not how good it is. "Create and rotate API keys" is useful. "The best API key page on the internet" is noise.

Keep the file to the pages a client would actually open: product documentation, a getting-started guide, reference pages, pricing, and a support or status page. A list of every blog post belongs in the sitemap, not in `llms.txt`.

## A minimal working example

```text
# Example Analytics

> Privacy-friendly analytics for small teams. Script tag or HTTP API.

## Docs

- [Quickstart](https://example.com/docs/quickstart): install the script and send the first event.
- [HTTP API](https://example.com/docs/api): endpoints, payloads and rate limits.
- [Self-hosting](https://example.com/docs/self-host): run the server with Docker.

## Product

- [Pricing](https://example.com/pricing): plans, limits and what each one includes.
- [Status](https://example.com/status): current state of the hosted service.

## Optional

- [Changelog](https://example.com/changelog): dated changes, newest first.
```

That is the whole format. No HTML, no tables, no front matter, no schema.

## What llms.txt does not do

The file is often described as if it controls AI access. It does not.

- **It is not permission.** Crawl rules belong in `robots.txt`. If you block a crawler there, a link in `llms.txt` does not undo the block.
- **It is not a ranking signal.** No search engine has promised to read it. It helps a client that already fetches it, and many tools do.
- **It is not a sitemap.** A sitemap lists URLs for indexing. `llms.txt` gives context to a reader. Do not paste one into the other.
- **It does not replace the page.** A clear page with real headings and text is still the main thing. The file only points at it.

The distinction matters for expectations. Adding the file is a small, cheap improvement to how a machine reads your site. It is not a switch that brings traffic.

## Keep it correct after launch

A stale `llms.txt` is worse than none, because it sends clients to pages that moved or disappeared. Four habits keep it usable:

1. **Generate it, do not hand-edit it.** Build the file from the same list that builds the sitemap. When a page is added, both change.
2. **Link to canonical URLs only.** If a page redirects, put the final URL in the file.
3. **Check every link on each deploy.** A short script that fetches each URL and fails on a non-200 catches the real errors.
4. **Keep it short.** A file that lists fifty pages is a sitemap in disguise. Ten to twenty lines is enough for most sites.

Test the result as a client would: fetch the root URL with no cookies, read the content type, and parse the links. If a link is relative, resolve it and check the target. A browser checker does this for one URL. If you do not want to write the file yourself, [the audit](/audit) includes a finished `llms.txt` for the site, next to the other checks. What a checker can and cannot prove, and the three requests that test the file by hand, are in [what an llms.txt checker tests](/llms-txt-checker/).

Check it yourself: open the [llms.txt checker](https://codered-dot.github.io/income-engine/tools/llms-txt-checker/) on the live URL. It reads the file in your browser and names each missing part.

If the file is part of a larger agent-readiness pass, compare it with the crawler rules and the structured data at the same time. Those three together decide whether an AI client can find a page, read it, and trust what it says. A related read is [llms.txt vs robots.txt: different jobs](/llms-txt-vs-robots-txt/), which covers the boundary in more detail.

## How to do it with the llms.txt generator

1. Open the [llms.txt generator](https://codered-dot.github.io/income-engine/tools/llms-txt-generator/).
2. Enter the project name, the one-line summary, and the pages you want grouped under each section.
3. Use absolute URLs. Copy them from the live site, not from a local build.
4. Generate the file, save it as `llms.txt`, and deploy it at the site root.
5. Fetch `https://your-site/llms.txt` and confirm the content type and the first line.
6. Run the checker from the line above on the live URL and fix every broken link.

For a site with many pages, the generator is the quick path to a correct first version. The build step is the long-term fix: generate the file on deploy so it can never drift from the site it describes. More complete examples, including a documentation site and a product site, are in [llms.txt examples that follow the format](/llms-txt-examples/).

## FAQ

### Does llms.txt improve rankings in search?

No search engine has said that it reads `llms.txt` or uses it for ranking. It is a file for AI clients that choose to fetch it. Treat it as a clarity improvement, not an SEO lever.

### Should I put every page in llms.txt?

No. List the pages a client would open to do something: start, reference, pricing, status. Put the full URL list in the sitemap. A short file is easier to keep correct and easier for a client to use.

### What content type should llms.txt use?

`text/plain; charset=utf-8`. HTML content type is a common mistake when a framework renders the file through its page pipeline, and some clients treat that as a missing file.
