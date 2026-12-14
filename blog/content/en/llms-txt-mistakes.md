Most `llms.txt` problems are mechanical, not editorial. The file exists, but it is served with the wrong content type, links to pages that moved, repeats the sitemap, or was written once and never touched again. Each fault is visible in a single request, and each one makes the file less useful than no file at all.

## Mistake 1: the wrong content type

The file must be served as `text/plain; charset=utf-8`. Many frameworks send it as `text/html` because the request runs through the normal page renderer, or as `application/octet-stream` because the server does not know the `.txt` extension.

A client that checks the media type will treat an HTML response as a missing file. A client that does not check it will read the HTML wrapper as part of the document. Both outcomes are bad.

Check it directly:

```bash
curl -sI https://example.com/llms.txt | grep -i content-type
```

If the answer is not `text/plain`, fix the route before you change a word of the content. On a static host, the fix is a header rule. On a Worker or a server function, set the header on the response object.

## Mistake 2: links that do not resolve

The file is a list of links, so a broken link is the most common failure. Three variants appear again and again:

- **Relative paths.** A link written as `- [Docs](docs/start)` is not wrong in Markdown, but clients resolve relative links against their own base, not yours. Write the absolute URL.
- **Redirects.** A link to `http://example.com/docs` that answers `301` to `https://www.example.com/docs` may work, but it wastes a hop and hides a canonical mismatch. Link the final URL.
- **Moved pages.** The file was correct at launch. The docs were restructured six months later, and nobody regenerated the file.

The fix is a build step: generate the file from the same data that builds the sitemap, and fail the deploy when a listed URL does not answer `200`. A one-off cleanup will drift again.

## Mistake 3: treating it as robots.txt or as a sitemap

`robots.txt` sets crawl permission. `llms.txt` gives context. A file that says `Disallow: /private` does nothing for an AI client that reads `llms.txt`, because the file has no permission semantics at all. The crawler rules live in the other file.

The sitemap confusion goes the other way. A sitemap is a complete list of indexable URLs. `llms.txt` is a short reading list. Pasting every URL from the sitemap into `llms.txt` produces a file of several thousand lines that no client will use well, and it duplicates a job the sitemap already does.

If you want to be precise about the boundary, read [llms.txt vs robots.txt: different jobs](/llms-txt-vs-robots-txt/). The short version: one file says who may crawl, the other says what is worth reading.

## Mistake 4: the file that never updates

A static file in a repository is correct on the day it is written. Sites change faster than hand-edited text files. The result is a document that points at renamed pages, a dead pricing URL and a docs section that no longer exists.

Two habits prevent this:

1. Build the file during deploy from the same source as the navigation or the sitemap.
2. Keep a test that fetches every link in the file and fails on a status other than `200`.

The test is cheap. It is one loop over the links, a request per URL and a non-zero exit code. Run it after every deploy, or once a day from a scheduled job.

## Mistake 5: too long, too vague, or both

A useful entry says what the page gives: `- [HTTP API](https://example.com/docs/api): endpoints, payloads and rate limits.` An unhelpful entry says `- [API](https://example.com/api): our API.` The first helps a client decide whether to open the page. The second adds nothing that the link text did not already say.

The same rule applies to the summary block. One sentence on what the site or product is, in plain language. Not a slogan, not a list of adjectives.

Length is a signal too. Ten to twenty entries cover most sites: start here, reference, pricing, status, support. If the file has sixty entries, it is probably a sitemap with extra words.

## Mistake 6: no check after deploy

The file is live, the content type is right, the links work. Then a redirect rule changes, or the site moves behind a bot challenge, and `/llms.txt` starts answering `403` to clients that do not run JavaScript.

A post-deploy check catches this:

```bash
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" https://example.com/llms.txt
```

Run it as part of the release, not by hand once a quarter. If the answer is not `200 text/plain`, the release is not done.

## How to do it with the llms.txt checker

1. Open the [llms.txt checker](https://freetools.codered-engine.workers.dev/tools/llms-txt-checker).
2. Enter the site root, for example `https://example.com`.
3. Read the result: whether the file was found, which content type came back, and which links do not resolve.
4. Fix the route or the links on the site, then run the check again on the live URL.
5. Keep the check in the release process so the next deploy cannot undo the fix.

The checker works on one URL at a time, which is the right scope for a fix. For a first correct version of the file, the [llms.txt guide](/llms-txt-guide/) covers the format and a complete example. If you want to see finished files before you write your own, [llms.txt examples that follow the format](/llms-txt-examples/) has three.

## FAQ

### Is a redirect on llms.txt a problem?

It can be. Some clients follow redirects and some do not, so the file may work in one tool and fail in another. Serve the file at the root with a direct `200` response and no redirect chain.

### Does llms.txt need to list every page?

No. List the pages a client should open to understand or use the site. The sitemap is the complete list. A short, accurate file is more useful than a long one with stale entries.

### Can I block AI crawlers and still have llms.txt?

Yes, but the two messages conflict. `robots.txt` decides whether a crawler may fetch pages; `llms.txt` describes what is worth reading. If you block the crawler, the file is only useful to clients that already have the content by another route.
