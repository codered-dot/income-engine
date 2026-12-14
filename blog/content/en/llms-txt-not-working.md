Four faults explain almost every broken `llms.txt`: the file answers `404`, it comes back as `text/html`, a crawler rule or a firewall keeps clients away, or the content is stale or malformed.

All four are visible from outside with one request each: look at the response a client gets and compare it with the format the file must follow.

## Cause 1: the file is not at the root, or not there at all

`llms.txt` has one legal address: `https://example.com/llms.txt`. Not `/docs/llms.txt`, not `/llms.txt/`, not `/en/llms.txt`. A client that looks for the file at the root does not search the site for it.

Ask the server directly:

```bash
curl -sI https://example.com/llms.txt
```

Read the first line and the headers.

- `404` means the file is not served. Either it was never deployed, or the host serves it from a directory that is not the web root.
- `301` or `308` means something redirects. Follow it and use the final URL as the canonical address, or remove the redirect. Some clients follow redirects, some do not.
- `403` means a rule refuses the request. That is cause 3, not a missing file.

A common mistake with static site generators: the file lands in the repository root, not the output directory. The file exists in Git and returns `404` in production.

## Cause 2: the content type is HTML

The file must be served as `text/plain; charset=utf-8`. If the request runs through the page renderer, the body looks correct in a browser while the header says `text/html`.

Check it:

```bash
curl -sI https://example.com/llms.txt | grep -i '^content-type'
```

If the answer is `text/html`, the fix is at the route, not in the text. Three typical cases:

- **Nginx or Apache.** Add a MIME type for `txt` if it is missing, and confirm that no rewrite sends `.txt` to the application.
- **A Cloudflare Worker or another function.** Set the header on the response object, for example `new Response(body, { headers: { "content-type": "text/plain; charset=utf-8" } })`.
- **A framework route.** A route that renders Markdown to HTML returns HTML. Return the raw string with the text header instead.

The same check catches `application/octet-stream`, which some hosts send when they do not recognise the extension. It is also wrong.

## Cause 3: the request never reaches the file

A file can be correct and still unreachable. Three layers sit between a client and your text file, and each one can say no.

1. **`robots.txt`.** A `Disallow: /` for the client's user agent stops a well-behaved crawler before it fetches anything, including `llms.txt`.
2. **Bot protection.** A challenge page, a JavaScript check or a country rule can answer `403` to a client that does not look like a browser.
3. **The edge cache or a redirect rule.** A rule that sends every unknown path to `/` turns a missing file into a `200` home page, which looks like success in a browser and is useless to a parser.

Test with the user agent of the client you care about, not with your browser:

```bash
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" \
  -A "GPTBot" https://example.com/llms.txt
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" \
  -A "Mozilla/5.0 (compatible; Googlebot/2.1)" https://example.com/llms.txt
```

If one agent gets `200` and another gets `403`, the file is fine and the access layer is the problem. Fix the rule, not the text.

## Cause 4: the content is stale or malformed

The response is `200 text/plain` and the client still cannot use the file. At that point the problem is inside the document. The failures repeat:

- **Links to pages that moved.** The file was written at launch. The docs were restructured later, and the links now answer `404`.
- **Relative links.** `[Docs](docs/start)` resolves against the client's base, not yours. Use absolute URLs.
- **No summary line.** A file that starts with a list and no `#` heading and no `>` summary gives the client no idea what the site is.
- **The whole sitemap pasted in.** A list of every URL with no notes is a worse sitemap. The file is a short reading list.
- **HTML or a frontmatter block at the top.** A `---` block or a `<div>` wrapper makes the first lines unreadable as Markdown.
- **A blockquote used for the wrong thing.** The `>` line is the one-sentence summary of the site. Several paragraphs of marketing copy there are not a summary.

A quick content check that needs no tool: fetch the body and read the first ten lines. They should be a `#` title, a `>` sentence, then a `##` section with annotated links.

```bash
curl -s https://example.com/llms.txt | head -n 12
```

If the first line is not a heading, the file is malformed regardless of its headers.

The four causes map onto the symptom you see. Keep the table for the next report.

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `404` on `/llms.txt` | File missing from the web root | Deploy it to the output directory, not the repo root |
| `200` but `text/html` | Served through the page renderer | Set `text/plain; charset=utf-8` on the route |
| `301` to another URL | Redirect rule | Serve the file directly at the root |
| `403` for a crawler, `200` for a browser | Bot protection or `robots.txt` | Allow the agent, or move the file outside the challenge |
| `200 text/plain`, wrong content | Stale links, relative URLs, no summary | Regenerate from the page list and re-check the links |
| Home page content instead of the file | Catch-all rewrite | Exclude `/llms.txt` from the rewrite |

## How to do it with the llms.txt generator

The [llms.txt generator](https://tools.codered-engine.workers.dev/llms-txt-generator) produces a file with the structure already correct, which removes cause 4 before you debug the rest.

1. Open the generator and enter the project name and the one-sentence summary.
2. Add the pages you want a client to read first, with absolute URLs, a title and a short note each.
3. Generate the file and save it as `llms.txt` in the directory your host serves at the root.
4. Deploy, then run the header check from cause 2 and the status check from cause 1.
5. Fetch the body and confirm the first line is the `#` heading.

If the file is correct and a client still ignores it, ask instead whether that client can read the site. [How to check whether AI crawlers can reach your site](/how-to-check-ai-crawler-access/) covers that step. Whether the file earns its place is in [Do you need an llms.txt file?](/llms-txt-needed/), and a framework setup is in [How to add llms.txt to a Next.js site](/add-llms-txt-to-nextjs/).

For a repeatable check, the [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) reads this file and ten other signals at $0.03 per site. [The AI readiness hub](/ai-readiness/) lists every article and tool.

## FAQ

### Should llms.txt be at /llms.txt or in the sitemap directory?

At the root: `https://example.com/llms.txt`. The location is part of the convention. A file in another directory is not found by clients that look for the root path.

### Why does my browser show the file but a client reports 404?

Browsers follow redirects, run JavaScript and carry cookies. A client often does none of that. Test with `curl`, with no cookies and with the client's user agent, and you will see the response the client sees.

### Does the file need a trailing newline?

It is good practice and some parsers are happier with it, but a missing final newline is not what breaks a file. A wrong content type, a `404` or a stale link are the causes worth checking first.
