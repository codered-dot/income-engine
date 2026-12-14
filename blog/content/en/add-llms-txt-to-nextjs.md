Two routes work in the Next.js App Router: put a static `llms.txt` in `public/`, or add a route handler at `app/llms.txt/route.ts` that returns `text/plain` from your own data. Use the static file for a small site that changes rarely, and the route handler when the list must match code, a CMS or a build step.

Both give the file at `https://example.com/llms.txt`. The difference is who maintains the content and what happens when the site changes.

## The static file in public/

Create `public/llms.txt`. Next.js serves everything in `public/` from the root, so the file is available at `/llms.txt` with no code.

```text
# Example Docs

> Documentation for a hosted search API with SDKs and a REST endpoint.

## Start

- [Quickstart](https://example.com/docs/quickstart): index a first collection and run a query.
- [API reference](https://example.com/docs/api): endpoints, auth and errors.

## Product

- [Pricing](https://example.com/pricing): plans and query limits.
- [Status](https://example.com/status): current service state.
```

What you get and what you give up:

- Next serves the file with a text MIME type, because the extension is `.txt`. That is the header you need.
- The file is copied on deploy like any other asset, so there is no runtime cost.
- Nothing checks it. If a page moves, the link breaks and nobody notices until a client reports a dead end.

That last point is the reason most static files rot. The file is correct on the day it is written.

## The route handler in app/

When the list should come from data you already have, put a route handler at `app/llms.txt/route.ts`. The folder name becomes the path, so this file answers `/llms.txt`.

```ts
// app/llms.txt/route.ts
import { pages } from "@/lib/pages";

export const dynamic = "force-static";

export function GET() {
  const sections = new Map<string, typeof pages>();

  for (const page of pages) {
    const list = sections.get(page.section) ?? [];
    list.push(page);
    sections.set(page.section, list);
  }

  const body = [
    "# Example Docs",
    "",
    "> Documentation for a hosted search API with SDKs and a REST endpoint.",
    "",
    ...[...sections].flatMap(([section, items]) => [
      `## ${section}`,
      "",
      ...items.map((page) => `- [${page.title}](${page.url}): ${page.note}`),
      "",
    ]),
  ].join("\n");

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
```

Four details decide whether this works.

1. **Set the content type yourself.** A route that returns a plain string gets `text/plain; charset=utf-8` by default in the App Router, but the explicit header is what makes the intent visible and survives a refactor.
2. **Return a `Response`, not JSX.** A route that renders a component returns HTML. The header and the body must both be text.
3. **Use absolute URLs.** `page.url` must include the origin. A relative path in the list is a link a client cannot resolve against your site.
4. **Keep it static when you can.** `export const dynamic = "force-static"` lets Next render the response at build time, so the file costs nothing per request and changes only when the content does.

For the Pages Router, the same idea lives in `pages/llms.txt.ts` with a handler that calls `res.setHeader("Content-Type", "text/plain; charset=utf-8")` and `res.send(body)`. The App Router version is shorter and is the one to write for a new site.

## Which approach fits

| Approach | When to use it | Trade-off |
| --- | --- | --- |
| `public/llms.txt` | Small site, list changes a few times a year | No validation; links can rot silently |
| `app/llms.txt/route.ts` with a data file | List mirrors pages, docs or a CMS | One more file to maintain, but one source of truth |
| Route handler that reads a sitemap or API | Large site with generated pages | Needs caching and a failure path if the source is down |
| Middleware or a rewrite to an HTML page | Never for this file | The response becomes `text/html` and clients reject it |

The last row is the mistake to avoid. A rewrite that sends `/llms.txt` to a documentation page looks right in a browser and returns HTML. Some clients check the media type and treat the file as missing.

## Test the result, not the intention

Deploy, then ask the server what it sends. Three checks cover the failure modes.

```bash
curl -sI https://example.com/llms.txt | grep -iE '^(HTTP|content-type)'
curl -s https://example.com/llms.txt | head -n 8
curl -s https://example.com/llms.txt | grep -c '^- \['
```

Expect `200`, `content-type: text/plain; charset=utf-8`, a first line that starts with `#`, and a count that matches the number of entries you meant to publish. If the count is zero, the links are not in the `- [title](url): note` form the format expects.

Two Next-specific traps are worth a check of their own:

- **`public/` and a route with the same path.** A file at `public/llms.txt` and a handler at `app/llms.txt/route.ts` compete for the same URL. Keep one.
- **A catch-all route.** If `app/[...slug]/page.tsx` renders every unknown path, confirm it does not swallow `/llms.txt`. A static file in `public/` wins over the router, but a rewrite in `next.config.ts` can still send it elsewhere.

If the header comes back as `text/html`, the request is reaching a page, not your handler. That case and three others are covered in [llms.txt not working: the four causes](/llms-txt-not-working/). If you are still deciding whether the file earns its place, [Do you need an llms.txt file?](/llms-txt-needed/) gives the short answer, and [What an llms.txt should contain for a small business](/llms-txt-for-small-business/) covers the content for a site without a docs section.

## How to do it with the llms.txt generator

The [llms.txt generator](https://tools.codered-engine.workers.dev/llms-txt-generator) writes the file body, so you can paste it into `public/` or into the data file behind the route.

1. Open the generator and add the project name and the one-sentence summary.
2. Add the pages with absolute URLs, a title and a note each.
3. Generate the file and copy the text.
4. For the static route, save it as `public/llms.txt`. For the handler, paste it into the array or the data file that the route reads.
5. Deploy and run the three checks above against the live URL.
6. Add the checks to the release so the next refactor cannot turn the file into HTML.

When the file is right, the next question is whether clients can reach the pages it lists. [How to check whether AI crawlers can reach your site](/how-to-check-ai-crawler-access/) covers the access layer. A repeatable check of the same URL is the [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit), $0.03 per site, which scores the file and the other signals around it. The wider set of pages, tools and scores sits in [the AI readiness hub](/ai-readiness/).

## FAQ

### Does Next.js serve text/plain for a file in public/?

Yes. The file is served as a static asset with a MIME type based on the `.txt` extension, which gives you `text/plain`. The content type problem appears when a rewrite or a page route answers the path instead.

### Should the route be at app/llms.txt/route.ts or app/llms-txt/route.ts?

`app/llms.txt/route.ts`. The folder name is the URL segment, so the first one answers `/llms.txt`, which is the only address clients look for.

### Can I generate the file at build time instead?

Yes. A script that runs before `next build` and writes `public/llms.txt` is a good middle ground: the content comes from one data source, and the deployed file is a plain asset. Run the checks after the build, because a generate step that fails silently leaves the old file in place.
