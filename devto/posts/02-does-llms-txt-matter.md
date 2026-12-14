---
title: "Does llms.txt matter? What four production sites actually ship"
published: false
description: "We measured the llms.txt files of four large public sites on 13 and 14 December 2026. One of them is 98 KB with 961 links. Here is what the file buys you, what it does not, and the seven checks that separate a real file from a link dump."
tags: llm, seo, webdev, ai
# No cover image is shipped with this post. Publish without one, or upload your own before you publish.
canonical_url: https://codered-dot.github.io/income-engine/blog/llms-txt-checker/
slug: does-llms-txt-matter
---

`llms.txt` is a Markdown file at the root of a site that tells a language model what the site is and which pages matter. It is a proposal, not a standard, and no vendor guarantees that any model reads it. So the honest answer to "does it matter?" is: we can measure the file, we cannot measure the model's use of it.

What we *can* do is look at what real sites ship, and at what a useful file contains. We measured four.

## Four real files, 13 and 14 December 2026

| Site | Date of run | `llms.txt` | Links | `llms-full.txt` | Check score |
| --- | --- | --- | --- | --- | --- |
| supabase.com | 13 Dec 2026, 00:08 UTC | 98,954 bytes | 961 | present, at least 2 MB | 10 / 10 |
| developers.cloudflare.com | 13 Dec 2026, 00:17 UTC | present | 113 | present | 10 / 10 |
| linear.app | 13 Dec 2026, 00:06 UTC | present | 186 | present | 10 / 10 |
| netlify.com | 14 Dec 2026, 10:07 UTC | 2,889 bytes | 27 | **missing** | 8 / 10 |

All four sites are public. None of them is a customer, none paid for the measurement, and none asked for it. The raw values behind the table are in the [case studies](https://codered-dot.github.io/income-engine/blog/case-studies/) for three of them and in [the sample report](https://codered-dot.github.io/income-engine/blog/sample-report/) for netlify.com.

Three observations from the table:

1. **Everyone who has the file also has the long version** — except one. The missing `llms-full.txt` is exactly the 2 points netlify.com lost on this check.
2. **Size is not the point.** 2,889 bytes and 27 links scored 8 of 10; 98,954 bytes and 961 links scored 10 of 10. Supabase's file is a map of a documentation site with hundreds of pages. A site with twelve pages does not need to imitate it.
3. **A link dump is not a file.** Our check only rewards a title line, at least three Markdown links, real content, and the long version next to it. It cannot tell you whether the descriptions are any good. You can.

## What the check actually tests

The llms.txt check is worth 10 of the 100 points in our audit. Inside it:

- **The file answers 200 at `/llms.txt`.** Not a redirect to a docs page, not a soft 404.
- **The first line is an H1 with the project name.** `# Acme Docs`, not a paragraph.
- **There is a blockquote summary above the first section.** One line, greater-than sign, what the thing is for.
- **There are at least three Markdown links**, each one line, each with a description after the URL.
- **The file has real content** — sections, not placeholder text.
- **`/llms-full.txt` exists too.** The long-form companion.

Six things. No magic. A person can check all six in a minute by opening the URL.

## The format that works

The shape that gets read cleanly is small:

```markdown
# Acme Docs

> Acme builds inventory software for independent bike shops.

Acme is based in Leeds, UK. Support: support@acme.com.

## Docs
- [Getting started](https://acme.com/docs/start): install and first sync
- [API reference](https://acme.com/docs/api): REST endpoints and auth
- [Pricing](https://acme.com/pricing): plans and limits

## Company
- [About](https://acme.com/about): team and history
- [Contact](https://acme.com/contact): sales and support
```

That is a complete, useful file. Absolute URLs. One sentence per link. The facts a support agent would need, written down once.

Two rules that are easy to break:

- **Relative URLs do nothing.** A listener that has the text of the file may not have your base URL. Write `https://`.
- **A byte order mark or Windows line endings** make naive parsers read a broken first heading. Save as UTF-8 without BOM, with LF.

## When llms.txt does not matter

Be honest about the cases where the file is not your problem:

- **Your site has five pages and it is all in the HTML.** The crawler already has everything.
- **Your content is behind a login.** A map of pages nobody may read is not a map.
- **You have a duplicate of your sitemap.** If the file is 900 links with no descriptions, a model gets the same information from `sitemap.xml`.
- **You want a ranking effect.** There is no measured ranking effect. We do not claim one.

The order of work is: crawler access first, then the text in the HTML, then the files. A perfect `llms.txt` on a site that answers a bot with a 403 scores zero on the check that comes before it.

## Check your own file in the browser

The [llms.txt checker](https://codered-dot.github.io/income-engine/blog/llms-txt-checker/) runs in the page: paste the text of your file and it reports the seven things a parser trips over, including the byte order mark and duplicate links. No sign-in, no upload, no request leaves the browser. The article around it explains what each check cannot tell you.

If you want the file written for your site, with the links taken from your own sitemap and the crawler rules you actually have, that is part of the [audit](https://codered-dot.github.io/income-engine/blog/audit/): $149 for one site, up to ten pages, delivered as a PDF with the files ready to publish.

*CodeRed Engineering. Every number in this post comes from a dated run on a public site, not from a study we cannot show you.*
