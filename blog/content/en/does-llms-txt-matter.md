`llms.txt` is a Markdown file at the root of a site that tells a language model what the site is and which pages matter. It is a proposal, not a standard, and no vendor guarantees that any model reads it, so the honest answer is that the file matters when it is accurate and cheap to keep, and not as a ranking trick.

What we can do is look at what real sites ship, and at what a useful file contains. We measured four public sites on 13 and 14 December 2026.

## Four real files, 13 and 14 December 2026

| Site | Date of run | `llms.txt` | Links | `llms-full.txt` | Check score |
| --- | --- | --- | --- | --- | --- |
| supabase.com | 13 Dec 2026, 00:08 UTC | 98,954 bytes | 961 | present | 10 / 10 |
| developers.cloudflare.com | 13 Dec 2026, 00:17 UTC | 17,008 bytes | 113 | present | 10 / 10 |
| linear.app | 13 Dec 2026, 00:06 UTC | 18,250 bytes | 186 | present, 42,082 bytes | 10 / 10 |
| netlify.com | 14 Dec 2026, 10:07 UTC | 2,889 bytes | 27 | **missing** | 8 / 10 |

All four sites are public. None of them is a customer, none paid for the measurement, and none asked for it. The raw values behind the three 13 December runs are in [the case studies](/case-studies/), and the netlify.com run is on [the sample report](/sample-report/).

Three observations from the table:

1. **Everyone who has the file also has the long version — except one.** The missing `llms-full.txt` is exactly the 2 points netlify.com lost on this check.
2. **Size is not the point.** 2,889 bytes and 27 links scored 8 of 10; 98,954 bytes and 961 links scored 10 of 10. Supabase's file maps a documentation site with hundreds of pages. A site with twelve pages does not need to imitate it.
3. **A link dump is not a file.** Our check rewards a title line, at least three Markdown links, real content, and the long version next to it. It cannot tell you whether the descriptions are any good. You can.

## What the check actually tests

The `llms.txt` check is worth 10 of the 100 points in our audit. Inside it:

- **The file answers 200 at `/llms.txt`.** Not a redirect to a docs page, not a soft 404.
- **The first line is an H1 with the project name.** `# Acme Docs`, not a paragraph.
- **There is a blockquote summary in the first section.** One line, greater-than sign, what the thing is for.
- **There are at least three Markdown links**, each one line, each with a description after the URL.
- **The file has real content** — sections, not placeholder text.
- **`/llms-full.txt` exists too.** The long-form companion.

Six things. No magic. A person can check all six in a minute by opening the URL.

## The format that works

The shape that gets read cleanly is small:

```markdown
# Acme Docs

> Acme builds inventory software for independent bike shops.

## Docs
- [Getting started](https://acme.com/docs/start): install and first sync
- [API reference](https://acme.com/docs/api): REST endpoints and auth
- [Pricing](https://acme.com/pricing): plans and limits

## Company
- [About](https://acme.com/about): team and history
- [Contact](https://acme.com/contact): sales and support
```

Absolute URLs. One sentence per link. The facts a support agent would need, written down once. The full format is in [the llms.txt guide](/llms-txt-guide/), and the cases where a file is not your problem are in [do you need an llms.txt file](/llms-txt-needed/).

Two rules that are easy to break:

- **Relative URLs do nothing.** A listener that has the text of the file may not have your base URL. Write `https://`.
- **A byte order mark or Windows line endings** make naive parsers read a broken first heading. Save as UTF-8 without BOM, with LF.

## Before and after: the check that did not move

netlify.com was measured twice, on 12 December 2026 at 10:17 UTC and on 14 December 2026 at 10:07 UTC, with the same eleven checks and the same weights. Its total moved from 83.5 points to 94.5 points (shown as 84 and 95, grade B to grade A). The `llms.txt` check stayed at **8 of 10** in both runs: `/llms.txt` was 2,889 bytes with 27 Markdown links both times, and `/llms-full.txt` was missing both times. The 11 points that moved came from other checks: sitemap 0 to 6, machine interfaces 1 to 5, performance 4.5 to 5.5.

That is the honest before-and-after: adding other fixes did not move the `llms.txt` score by a point. The file's own gap was the same 2 points in both dated reports, and the fix is one file next to the existing one. A second comparison: supabase.com scored 10 of 10 on 13 December because its `llms.txt` was 98,954 bytes with 961 links and a `/llms-full.txt` companion; netlify.com's shorter file already earned 8 of those 10 points. The missing companion cost it the other 2.

## When llms.txt does not matter

Be honest about the cases where the file is not your problem:

- **Your site has five pages and it is all in the HTML.** The crawler already has everything.
- **Your content is behind a login.** A map of pages nobody may read is not a map.
- **You have a duplicate of your sitemap.** If the file is 900 links with no descriptions, a model gets the same information from `sitemap.xml`.
- **You want a ranking effect.** There is no measured ranking effect. We do not claim one.

The order of work is: crawler access first, then the text in the HTML, then the files. A perfect `llms.txt` on a site that answers a bot with a 403 scores zero on the check that comes before it.

## How to do it with the llms.txt checker

The [llms.txt checker](/llms-txt-checker/) runs in the page: paste the text of your file and it reports the seven things a parser trips over, including the byte order mark and duplicate links. No sign-in, no upload, no request leaves the browser. The article around it explains what each check cannot tell you.

## FAQ

### Does ChatGPT or Google actually read llms.txt?

No vendor guarantees that it does. [llmstxt.org](https://llmstxt.org/) calls the format a proposal, and no crawler is obliged to fetch it. Treat it as a cheap map for the pages you want quoted, not as a switch that turns on citations.

### Why did my score stay at 8 of 10 after other fixes?

Because the check only rewards its own six conditions. In the netlify.com runs, the total rose by 11 points between 12 and 14 December while the `llms.txt` score stayed at 8 of 10. The missing `/llms-full.txt` was still the two points on the table.

### Is it worth paying someone to write the file?

Not as a standalone purchase. If your site is small, the format above is enough. The paid audit writes the file for your site from your own pages and sitemap, but it is one part of the report, not the whole reason to buy.

If you would rather have the file written for your site than assemble it yourself, [the $149 audit](/audit/) covers one site of up to ten pages: eleven checks, a PDF report with the evidence, a written `llms.txt` (or your existing one extended), the exact `robots.txt` lines and the fix list in order, emailed within 24 hours of the site being reachable and paid once by card.
