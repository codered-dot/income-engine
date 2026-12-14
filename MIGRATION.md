# Migration off Cloudflare

The four public sites now live in this repository as static files and are served
by GitHub Pages. No page needs Cloudflare, Workers, KV or D1 at request time.

Nothing was deleted. The old Workers are still deployed and unchanged. This
document is the map you need to swap DNS and links yourself.

```
old: 4 Cloudflare Workers + D1 + KV      new: 1 GitHub Pages site, all files
```

## 1. Where each old URL went

The blog keeps its paths exactly. The tools and the hire page move under their
own prefix, because all four sites now share one origin.

### Blog — `https://blog.codered-engine.workers.dev`

| Old URL | New URL | How |
| --- | --- | --- |
| `https://blog.codered-engine.workers.dev/` | `https://codered-dot.github.io/income-engine/` | same path |
| `…/de/` and every `…/de/<slug>` | `/de/` and `/de/<slug>` | same path |
| `…/<article>/` (91 English, 54 German incl. hubs) | `/<article>/` | same path |
| `…/sitemap.xml`, `…/sitemap-de.xml` | `/sitemap.xml`, `/sitemap-de.xml` | same path |
| `…/rss.xml`, `…/llms.txt`, `…/ai.txt`, `…/robots.txt` | `/<same file>` | same path |
| `…/case-studies/evidence/<file>.json` | same path | captured as real files |
| `…/report/state-of-ai-readiness-december-2026.pdf` | same path | captured as a real file |
| `…/go/<key>` (click-counted redirects) | `/go/<key>/` | static redirect page, no counting |

### Free tools — `https://freetools.codered-engine.workers.dev`

| Old URL | New URL | How |
| --- | --- | --- |
| `…/` | `/tools/` | moved section, **no stub possible** (see 2) |
| `…/tools/<name>` (10 tools) | `/tools/<name>` | same path |
| `…/p/<slug>` (70 pages) | `/tools/p/<slug>` | redirect stub |
| `…/for/<name>` | `/tools/for/<name>` | redirect stub |
| `…/de/<slug>`, `…/de/fuer/<name>` | `/tools/de/<slug>`, `/tools/de/fuer/<name>` | redirect stub |
| `…/guides` | `/tools/guides` | redirect stub |
| `…/check` | `/tools/check` | redirect stub → new static check page |
| `…/stats` | `/tools/stats` | redirect stub → new static stats page |
| `…/ai-readiness-check` | `/tools/ai-readiness-check` | redirect stub |
| `…/sitemap.xml` | `/tools/sitemap.xml` | moved |
| `…/llms.txt`, `…/robots.txt` | `/tools/llms.txt`, `/tools/robots.txt` | moved |
| `…/admin` | — | private admin route, not published |
| `…/check/<hash>` (per-run result cache) | — | was a 24 h cache, never in a sitemap; not preserved |
| `…/og/<path>.png` (dynamic images) | `/tools/og/<path>.png` | pre-rendered at capture time |

### Hire — `https://hire.codered-engine.workers.dev`

| Old URL | New URL | How |
| --- | --- | --- |
| `…/` | `/hire/` | moved, **no stub possible** (see 2) |
| `…/de/` | `/hire/de/` | moved, **no stub possible** (see 2) |
| `…/privacy`, `…/terms`, `…/sample/` | `/hire/privacy`, `/hire/terms`, `/hire/sample/` | moved |
| `…/index.md`, `…/openapi.json`, `…/feed.xml` | `/hire/<same file>` | moved |
| `…/sitemap.xml` | `/hire/sitemap.xml` | moved |

### Audit delivery — `https://audit-delivery.codered-engine.workers.dev`

| Old URL | New URL | How |
| --- | --- | --- |
| `…/r/<token>` | `/reports/<token>/` | one folder per report, see 5 |
| `…/` (route list) | `/reports/` | small noindex page |
| `…/api/report/<hash>`, `…/webhook/stripe`, `…/health` | — | request-time compute, see 6 |

## 2. How the redirects work, and the 4 that cannot

GitHub Pages cannot send a `301` for one path to another. Every moved path
therefore gets a **redirect stub**: a small HTML file at the old path that sends
the visitor on with a meta refresh and `location.replace`, and declares the new
URL as `<link rel="canonical">` so search engines move the ranking.

Four old URLs cannot get a stub, because on the single new origin their old
path is already a different real page:

| Old URL | Reason | What to do |
| --- | --- | --- |
| `https://freetools…/` | `/` is the English blog | point the old hostname at a redirect, or let it 404 |
| `https://freetools…/de/` | `/de/` is the German blog | same |
| `https://hire…/` | `/` is the English blog | same |
| `https://hire…/de/` | `/de/` is the German blog | same |

All four are site home pages, not article or tool URLs. No indexed article,
tool page or guide breaks.

If you keep the old hostnames alive with any redirect-capable host, add these
exact rules (they are the only ones that need host-level routing):

```
https://freetools.codered-engine.workers.dev/*  ->  https://<new> /tools/ (301)
https://hire.codered-engine.workers.dev/*       ->  https://<new> /hire/ (301)
```

## 3. What you must do once, in GitHub settings

1. **Pages source.** Repository → Settings → Pages → Source: **GitHub Actions**.
2. **Workflow permissions.** Settings → Actions → General → Workflow
   permissions → **Read and write permissions**, so the daily job can commit
   `public/data/`. It uses the built-in `GITHUB_TOKEN`; no secret to add.
3. **Optional, one place for the public URL.** Actions variables → `SITE_ORIGIN`,
   for example `https://codered-engine.com`. Default if unset:
   `https://codered-dot.github.io/income-engine`.
4. **Optional, custom domain.** Add `SITE_CNAME` with the same host. The build
   writes `public/CNAME`. Set the DNS record yourself; this repo never touches DNS.

Nothing else needs a secret. No API key, no paid service, no card.

## 4. What runs on GitHub Actions now

| Workflow | When | What it writes | Commits |
| --- | --- | --- | --- |
| `pages.yml` | push to `main`, manual | builds `public/`, tests, smokes locally, deploys, smokes the live URLs | 0 (1 on the very first run, to commit the snapshot) |
| `daily-data.yml` | 04:17 UTC, manual | `public/data/stats.json`, `counters/<date>.json`, `counters/latest.json`, `check/*.json` | **1 per run** |
| `smoke.yml` | after each deploy, 05:23 and 17:23 UTC | nothing | 0 |

The old setup did work per request. This one does it once a day and the pages
read the JSON file. That is why no daily limit exists any more.

### First run only

The first run of `pages.yml` finds no `migrate/snapshot` and captures the four
live Worker sites once, then commits the snapshot. From that commit on the build
reads the committed files and Cloudflare is not needed at all. Capture never
runs again unless the snapshot is missing.

## 5. KV counters → one JSON file per day

Old: every visit and click did a KV write, and the daily KV write limit was the
warning you kept getting.

New:

- Events, if any, land in `data/counters/inbox.jsonl`.
- `scripts/daily.mjs` moves them to `data/counters/archive/YYYY-MM.jsonl` (the
  ledger) and folds the ledger into `public/data/counters/YYYY-MM-DD.json` and
  `latest.json`.
- The fold is idempotent: running it twice gives the same bytes, so a missed or
  repeated run cannot lose or double-count anything.
- Only changed files are written, so a normal day costs one commit with one or
  two files.

Counted today: page inventory (from the build), the five checks per target in
`data/check-targets.json`, and the free GitHub repository traffic API (14-day
views and unique visitors). Not counted: per-visitor page views. A static page
on GitHub Pages cannot write to the repository, so real per-visit counting needs
a third-party endpoint. Rather than invent numbers, `stats.json` says
`"source": "unavailable"` when there is no data. If you want real per-visit
counts later, write events into `inbox.jsonl` from any free counter and the same
pipeline picks them up.

## 6. What cannot be static, stated plainly

| Old Worker behaviour | Why it cannot be static | Free replacement here |
| --- | --- | --- |
| `POST /check`, `/t/<tool>`, `/api/check` — the Worker fetched your target site | A static file cannot fetch a server on your behalf | `/tools/check/` runs the same five checks **in the browser**, and answers instantly for precomputed domains. Most sites block cross-origin reads, so the page says so and offers `node scripts/check.mjs <url>` or adding the domain to `data/check-targets.json` |
| `/check/<hash>` result permalinks | a 24-hour KV cache, not content | gone; the daily precomputed results replace them |
| `/og/*.png` image generation per page | needs an image renderer per request | the existing images were captured and are served as files |
| `/stats` behind a bearer token | no auth on Pages | `/tools/stats/` is public aggregate JSON with no personal data |
| `/admin` | private, needs auth | not published |
| `POST /webhook/stripe` on audit-delivery | a webhook needs a running endpoint | write the report file at sale time and send the URL in the payment confirmation or by email. Free, no endpoint, no card |

## 7. Private buyer reports

- One folder per report: `public/reports/<token>/index.html`.
- Token: 32 random bytes as lowercase base32, **52 characters**.
- `noindex,nofollow,noarchive,nosnippet`, `referrer: no-referrer`, no scripts,
  no images, no external requests.
- `robots.txt` disallows `/reports/`, and `public/reports/index.html` lists
  nothing. GitHub Pages has no directory listing.
- The registry of tokens lives outside `public/`, so tokens are never published.
  A test enforces that.

Limit, stated plainly: GitHub Pages has no per-page auth. Anyone who has the URL
can open the report. Privacy rests on the 52-character token, the `noindex` and
the fact that nothing links to it. Do not put a token in a sitemap, an email
footer or a public page.

## 8. Still on Cloudflare (out of scope of this move)

These hosts are linked from the pages but are **not** in the four sites you
listed, so they were not moved:

`tools.`, `data.`, `aiindex.`, `agentready.`, `agentready-mcp.`, `actorlanding.`,
`audit-api.`, `codered-watch.` `codered-engine.workers.dev`

They stay live while Cloudflare does. If the account is suspended they break.
Decide per host whether to port it the same way or to drop the links. Search
`migrate/snapshot` for `workers.dev` to find every reference.

## 9. DNS swap, when you are ready

Nothing here has touched DNS. The old Workers are untouched and still serving,
so a rollback is a DNS change back.

1. Pick the hostname you want, for example `codered-engine.com`.
2. Add it as `SITE_ORIGIN` and `SITE_CNAME` (see 3), push, and let Pages publish.
3. In your DNS provider, point the hostname at GitHub Pages and enable
   "Enforce HTTPS" in Settings → Pages once the certificate is issued.
4. Only after the new host answers correctly (the `smoke` workflow proves it),
   change internal links and retire the old Workers.

Keep the old Workers deployed for at least one crawl cycle. They are your
rollback.

## 10. What was checked, and how to repeat it

```bash
node migrate/capture.mjs      # 294 pages, 101 assets from the four old sites
SITE_ORIGIN="$SITE_ORIGIN" node migrate/build.mjs   # 284 pages, 122 stubs, 0 broken links
node scripts/daily.mjs        # the data files
node --test test/*.test.mjs   # 54 tests
node scripts/serve.mjs --port 3999 &
SMOKE_BASE=http://127.0.0.1:3999 node scripts/smoke.mjs   # 30 URLs
```

On the old capture: 287 of 289 built pages were byte-identical to the original
in title, meta description, Open Graph, inline CSS, headings, text length and
tag counts. Two differ on purpose: `/tools/` (the former tools hub now serves
the tools home page) and `/tools/check/` (new static page, because the old one
needed a server).
