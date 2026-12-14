# blog

The CodeRed Engineering blog. One Cloudflare Worker, no database, no cron.

Live at https://blog.codered-engine.workers.dev.

## What it is

- 42 English articles under `/slug/` and 13 German articles under `/de/slug/`
- 9 topic indexes, a product index, both home pages
- `/ai-readiness`: the hub for the twelve question pages, the three German
  guides, the free tools and the AI Readiness Index
- `/ai-readiness-report` and `/de/ai-readiness-report`: the living report, which
  reads the index API with a one hour cache
- `/state-of-ai-readiness-december-2026` and
  `/de/stand-der-ki-lesbarkeit-dezember-2026`: the fixed December 2026 data
  report. Every number is computed at build time from the data API
  (`/v1/scores`, `/v1/domain/{domain}`) and printed next to the snapshot date.
  The dataset is at
  https://huggingface.co/datasets/codered-engine/ai-readiness-index
- `/rss.xml`, `/de/rss.xml`, `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/health`
- `/go/<partner>`: the counted outbound hop for the referral links (302, no cookie)
- `/b0f3....txt` and `/google<hex>.html`: the IndexNow key and the Google Search
  Console verification files. They come from one map in `../static-files/index.js`,
  shared with five other Workers; see `static-files/README.md`
- Article page: one H1, a short answer, a table of contents, a "How to do it with
  a tool" section that links the product page, and Article + FAQPage +
  BreadcrumbList JSON-LD

The article bodies are Markdown in `content/`. `src/catalog.js` holds every
title, date, topic, product link and related-article link. The build step turns
the Markdown into `src/articles.generated.js`, which the Worker bundles, and
`affiliate/links.json` into `src/affiliate.generated.js`. No runtime fetch of
content. Every path the build reads is inside this folder, so the folder is the
deployable pack.

One KV namespace (`AFFILIATE_KV`) counts affiliate clicks: one key per partner
per day, no cookie, no IP, no user agent. It is the only write path.

## Static export for GitHub Pages

The blog also ships without a server. `scripts/export-static.mjs` renders every
route once, writes it under the given folder, and rewrites every link, canonical
and sitemap entry to the Pages base URL. `scripts/check-static.mjs` then proves
that every internal URL maps to a file, and `scripts/check-carry.mjs` checks the
`?site=` click path on both audit pages.

```bash
node scripts/export-static.mjs ../../public/blog
node scripts/check-static.mjs ../../public/blog
node scripts/check-carry.mjs ../../public/blog
```

The base URL is `https://codered-dot.github.io/income-engine/blog` unless
`BLOG_STATIC_ORIGIN` says otherwise. Partner hops (`/go/<partner>`) become plain
links with the referral tag; the click counters become `affiliate/counters.json`
and stop counting, because a static host has no server.

## Commands

```bash
cd blog
npm install                       # wrangler only
npm test                          # build, content gate, worker tests
npm run gate                      # content gate alone
npm run dev                       # local preview
npm run deploy                    # build, gate, wrangler deploy
npm run verify                    # live checks against the deployed worker
```

`npm run deploy` reads the Cloudflare token from `CLOUDFLARE_API_TOKEN`. The
account ID comes from `CLOUDFLARE_ACCOUNT_ID` and is optional. The token is a
secret and is never printed. `bash deploy.sh` runs install, build, gate and
deploy as one command.

`npm run build` also rebuilds the December report. It reads
`https://data.codered-engine.workers.dev` with a free key from
`CODERED_API_KEY` or from `.scratch/data-api-key` inside this folder (both
never printed, the file is gitignored). Without a key the baked snapshot is
used, so a clean pack still builds. The script reuses a snapshot for one
hour, so build, test and deploy do not spend the free quota three times. Run
`node scripts/build-state-report.mjs --force` to pull fresh data. Without a key
the previous snapshot stays and the build prints how old it is. A failed pull
recomputes the summary from the last raw API answer in
`.scratch/state-raw.json`, so a fix to the summary does not need the free quota
again.

## Content gate

`scripts/content-gate.mjs` fails when an article:

- is under 900 or over 1400 words
- has an H1 in the body (the template owns the H1 and there must be exactly one)
- misses the how-to section, the FAQ, or the JSON-LD
- has fewer than two links to other articles or no product link
- links to an internal page that does not resolve
- has a canonical URL that does not match its own URL
- is not listed in the sitemap, the RSS feed or `llms.txt`

It also fails when any product page in `src/catalog.js` is linked by no article,
when a `/go/` link names no partner, or when a page carries an affiliate link
without its disclosure line and `rel="sponsored nofollow"`.

## Live verify

`scripts/verify.mjs` checks the deployed Worker: every sitemap URL returns 200
and keeps its canonical, both RSS feeds parse and are complete, `llms.txt` lists
all 40 articles and every product page, every product URL resolves, and both
December report pages carry the figures and the date of the deployed snapshot.

## Rules the content follows

- No customer, revenue, award or testimonial claims. No invented numbers.
- No email, no cold contact, no sales pitch.
- German articles are original German, not translations, and not regional.

## Layout

```
content/en/*.md      42 English bodies
content/de/*.md      13 German bodies
DEMAND.md            the 30 candidate queries, the 12 kept and why
src/catalog.js       articles, topics, products, URLs
src/state-report.js  the December 2026 report: figures, tables, inline SVG
src/state-report.generated.js  the fixed API snapshot, written at build time
src/markdown.js      the small Markdown renderer
src/site.js          page shell, cards, JSON-LD
src/pages.js         routes, feeds, sitemap, llms.txt
src/worker.js        fetch handler and headers
src/affiliate.js     partner blocks, /go redirect, disclosure
src/clicks.js        per-partner per-day click counters
src/ownership.js     the IndexNow key and the Google verification file
scripts/indexnow.mjs submits the new URLs after a deploy
scripts/indexnow-new-urls.json  the four new URLs
affiliate/links.json partners, placements and the referral disclosure
scripts/             build, state report build, content gate, deploy, live verify
test/                node:test checks of the routes and the redirect
```

## Affiliate links

`affiliate/links.json` is the only place a partner or a placement is
defined. It maps each partner to an outbound URL and each article to at most one
partner block. `npm run build` copies it into `src/affiliate.generated.js` and
fails on an unknown partner, an unknown article or a missing disclosure line.

Every page link points at `/go/<partner>`, never at the partner directly. The
worker counts the hop (one KV key per partner per day), then sends a 302 to the
partner URL with the referral tag. `DNT: 1` or `Sec-GPC: 1` gets the plain URL and
no count; a bot user agent gets the tag and no count.

To change a partner URL or add a page, edit `affiliate/links.json`, then run
`npm run deploy`.
