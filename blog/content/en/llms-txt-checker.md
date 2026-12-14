An `llms.txt` checker fetches `https://your-site/llms.txt` and tests three things: that the file answers `200` with a plain-text content type, that it has the shape the [llmstxt.org proposal](https://llmstxt.org/) describes, and that every link inside it resolves. Those are the only things a checker can prove. It cannot prove that an AI system reads the file, and no tool can, because the file is a proposal and not a rule that a client must follow.

That limit is the useful part. A checker turns a vague worry ("is my llms.txt any good?") into a list of facts you can act on: the status code, the content type, the section count, the dead links. Everything below is about reading that list correctly, and about the checks a checker cannot run for you.

## What a checker actually tests

Four properties decide whether the file is usable at all, and a good checker reports each one separately.

1. **Reachability.** The file answers `200` at the site root, without a cookie, a login or a bot challenge. A `301` to `/docs/llms.txt` is not the same file to a client that does not follow redirects.
2. **Content type.** `text/plain; charset=utf-8`. A file rendered through a page template often arrives as `text/html`, and a client that asked for text may treat that as a miss.
3. **Structure.** One H1 with the project name, one blockquote summary, then H2 sections that hold lists of links. The [llms.txt guide](/llms-txt-guide/) shows the shape, and the proposal at llmstxt.org is the only source that defines it.
4. **Links.** Every entry points at a URL that answers `200`. This is the check that finds real damage: a page moved, a section was renamed, a link was written relative instead of absolute.

A checker that reports all four is useful. A checker that reports only the first one is a 404 test with a logo.

## The five failures a checker catches

These are the problems that appear again and again on real sites. Each one has a cause and a one-line fix.

- **The file is missing.** The site was deployed from a branch that never had it, or the file sits in `src/` and not in the public directory. Fix: publish it at the root and fetch it in production.
- **The file answers with HTML.** A framework route renders the page shell around the text. Fix: return the body as `text/plain` and skip the layout.
- **The file redirects.** A trailing-slash rule or a language redirect sends `/llms.txt` somewhere else. Fix: serve the file as a final URL, not as a redirect.
- **The links are dead or relative.** Relative links resolve against the file URL, which is the root, so `/pricing` works and `pricing` does not. Fix: absolute URLs, checked after every deploy.
- **The file is stale.** It lists pages that were removed and misses the ten that were added. Fix: generate it from the same source as the sitemap.

The [four causes behind a file that does not work](/llms-txt-not-working/) go deeper on the first three, with the request that proves each one.

## What a checker cannot tell you

Three questions come up in every conversation about this file, and none of them is answered by a validator.

**Does an AI system read it?** Unknown. The llmstxt.org page calls the format "a proposal to standardise on using an `/llms.txt` file"; it is not a standard, and no vendor has published a commitment to fetch it. A validator that says "valid" means "correctly shaped", not "read by models".

**Does it improve ranking?** No search engine has said that it reads `llms.txt` or uses it for ranking. Google documents what it uses for its AI features in Search, and that documentation is about indexed pages, not about this file.

**Will it get the page quoted?** A checker cannot see the answer. Citation depends on what a model retrieves and how it samples, and no file changes that sampling. The honest claim for `llms.txt` is narrow: it gives a client that chooses to fetch it a short, correct map of the pages that matter.

If you want to know what a model actually does with a page, test the page: fetch it without JavaScript, read the text, and see whether the answer is there. That is a different job from validating a file, and it is the job the [eleven checks](/how-to-check-ai-readability/) describe.

## Check one file by hand in three requests

You do not need a browser tool to see the first two failures. Three requests answer most of it.

```bash
curl -sI https://example.com/llms.txt | head -5
curl -s https://example.com/llms.txt | head -20
curl -s https://example.com/llms.txt | grep -o 'https://[^)]*' | while read -r u; do
  printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "$u")" "$u"
done
```

Read the output in order. The first request gives the status and the content type. The second shows whether the first line is a real H1 and whether the blockquote is there. The third prints a status code next to every link, so a moved page is a number and not a guess.

Two details that the requests will not show. A byte order mark at the start of the file turns the H1 into part of a broken line, and a file served with `Content-Encoding` that a client cannot read fails after a correct `200`. If the first line of the second response begins with an invisible character, the checker is right to flag it.

## Reading the score without over-reading it

Most checkers print a number. Treat it as a count of passed checks, not as a grade of the file.

- A file that passes structure and links but lists forty pages is correct and not useful. A short file is easier to keep right.
- A file that fails one link is a file that will send a client to a dead page. Fix the link before you add a section.
- A file that passes everything can still sit behind a bot rule in `robots.txt` that blocks the agent the file was written for. The checker reads the file; the [AI crawler robots checker](https://freetools.codered-engine.workers.dev/tools/robots-ai-checker) reads the rules.

That is the pair worth running on every deploy: one tool for the file, one for the access. Either one alone leaves half the question open.

## How to do it with the llms.txt checker

1. Open the [llms.txt checker](/llms-txt-checker/), or open `https://your-site/llms.txt` in a browser tab and copy the text.
2. Paste the text into the box. The check runs in your browser: nothing is sent anywhere, and no account is needed. The optional site field only fills in the next step.
3. Read the seven results in order: the H1, the summary, the H2 sections, the links, absolute URLs, duplicates, and the line endings. Stop at the first failure and fix it before you read the rest.
4. Build a missing file with the [llms.txt guide](/llms-txt-guide/), then check the live URL, not a local copy.
5. Put the same check in the deploy script. A file that is checked by hand is checked once; a file that is checked on deploy stays correct.

The checker is free and needs no account. If you want the file written for you, with the rest of the site measured at the same time, the [$149 audit](/audit) includes a finished `llms.txt` and the exact `robots.txt` lines next to the eleven checks. The offer sits at the end of this page, with the price and the delivery time. The [delivered sample report](/sample-report/) shows the whole report before you pay.

## FAQ

### Is a passing checker result enough?

No. It proves that the file is reachable, shaped correctly and free of dead links. It says nothing about whether a client reads it, and nothing about the pages it points at.

### Should the file list every page on the site?

No. List the pages a client would open to do something: start, reference, pricing, status. The full URL list belongs in `sitemap.xml`, which search engines read by design.

### Why does my checker say the content type is wrong?

The file is being rendered by the page pipeline, so it arrives as `text/html`. Return it as `text/plain; charset=utf-8` from a static file or a route that sets the header, then fetch it again.
