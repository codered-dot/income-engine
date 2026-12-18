# CodeRed Engine

Free tools and paid checks for one question: **can AI agents read your website?**

We measure how well public sites can be read by ChatGPT, Claude, Perplexity and
other agents, and we sell the scored audit of one site from €149.

## Start here: the free check

Run the free five-check test on your own domain — `llms.txt`, AI crawler rules,
security headers, JSON-LD and the XML sitemap — in your browser, no account:

**https://codered-dot.github.io/income-engine/tools/ai-readiness-check/**

The 56-site stored run behind it is in
`migrate/snapshot/freetools/ai-readiness-leaderboard.json`. Data notes from the
same run are published at https://dev.to/codered-engine.

## Tools for agents and developers

| Tool | URL |
| --- | --- |
| Free five-check test: llms.txt, robots.txt, headers, JSON-LD, sitemap | https://codered-dot.github.io/income-engine/tools/ai-readiness-check/ |
| AgentReady audit: 11 checks on one public page, no account | https://agentready.codered-engine.workers.dev/ |
| AgentReady MCP server: Streamable HTTP, four tools, no key | https://agentready-mcp.codered-engine.workers.dev/mcp |
| MandateScope: open evidence standard and verifier for AI-agent purchase disputes (MIT) | https://codered-dot.github.io/income-engine/mandatescope/ |
| Who pays when an AI agent buys the wrong thing? Six rules, worked example, FAQ | https://codered-dot.github.io/income-engine/mandatescope/ai-agent-purchase-dispute/ |
| AgentReady CLI on npm | https://www.npmjs.com/package/agentready-audit |
| Free browser checks: llms.txt, robots.txt, headers, JSON-LD, sitemaps | https://codered-dot.github.io/income-engine/tools/ |
| Apify Store: 18 public Actors with pay-per-event prices | https://apify.com/codered_engine |
| Apify Actor directory: prices and one real sample row per Actor | https://actorlanding.codered-engine.workers.dev/directory |
| AI Readiness Index: public sites scored for AI agent readiness | https://aiindex.codered-engine.workers.dev/ |
| Machine index for agents | https://codered-dot.github.io/income-engine/llms.txt |

## MandateScope: prove what the human allowed

MandateScope is an open evidence standard (MS/1), a deterministic scope verifier and
policy MS-POLICY-1 for AI-agent purchase disputes. A human signs a spending mandate;
plain code decides who bears the amount when an agent buys wrong: principal, merchant,
split at the cap, or human review. MIT, Node 20+, zero runtime dependencies, no model
in the decision path.

- Overview and CLI quickstart: https://codered-dot.github.io/income-engine/mandatescope/
- Answer page: https://codered-dot.github.io/income-engine/mandatescope/ai-agent-purchase-dispute/
- Spec MS/1: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md
- Release v1.0.0: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0

The AgentReady MCP server card is at
https://agentready-mcp.codered-engine.workers.dev/.well-known/mcp/server-card.json.
The site also serves `/.well-known/mcp/server-card.json`, `/llms-full.txt` and
`/llms.txt`. The distribution checklist is in [apify/DISTRIBUTION.md](apify/DISTRIBUTION.md).

## Live site

One static site, served by GitHub Pages from this repository:

| Section | URL |
| --- | --- |
| Blog (English) | https://codered-dot.github.io/income-engine/ |
| Blog (German) | https://codered-dot.github.io/income-engine/de/ |
| Free tools | https://codered-dot.github.io/income-engine/tools/ |
| The audit (€149 / €299 / €499) | https://codered-dot.github.io/income-engine/hire/ |
| Private buyer reports | https://codered-dot.github.io/income-engine/reports/\<token\>/ |

Every page is a file in `public/`. Nothing is computed when a visitor asks for a
page. See [MIGRATION.md](MIGRATION.md) for the old URL of every page.

## What runs on GitHub, and why

| Workflow | When | What it does | Commits |
| --- | --- | --- | --- |
| `pages.yml` | push, 04:40 UTC daily, manual | builds `public/` from the committed snapshot, runs the tests and a local smoke test, deploys, then smokes the live URLs | 0 |
| `daily-data.yml` | 04:17 UTC daily, manual | writes `public/data/*.json`, one counter file per day | 1 per run |
| `fulfil.yml` | every 10 minutes, manual | the paid path: reads Stripe, writes the report, emails the buyer, commits, deploys | 1 per sale |
| `smoke.yml` | after a deploy, twice a day, manual | fetches the live URLs and fails on a bad one | 0 |

That is the whole backend. No server, no Worker, no database, no paid service.

## What we sell (all prices visible, no account needed to check)

| Offer | Price | Link |
| --- | --- | --- |
| GEO Audit Small / Middle / High (AI-readiness audit of one site) | €149 / €299 / €499 one-time | https://codered-dot.github.io/income-engine/hire/ |
| Codered Data API Pro: AI Readiness Index as JSON | $19/month or $190/year | https://data.codered-engine.workers.dev/pricing |
| Codered Watch Pro: 50 site monitors, 5-minute checks | $9/month | https://codered-dot.github.io/income-engine/watch/ |
| MandateScope engine, CLI, MCP and spec | Free, MIT; hosted review desk prepared, not open | https://codered-dot.github.io/income-engine/mandatescope/ |

## The paid path, end to end

1. **The buyer pays €149** at https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l
   (GEO Audit Small, €149 in EUR; the larger tiers on the same page are €299
   and €499). Stripe asks for email and card only; the buyer emails the site
   URL after payment, and the charge shows ProvenLine. Stripe shows its own
   receipt page, so no page of ours sits between the card and the confirmation.
2. **`fulfil.yml` asks Stripe for paid checkout sessions** from the last 30 days,
   then ignores every session id that is already in `reports/delivered.json`.
3. **The report is written** to `public/reports/<token>/`: five checks, a score
   out of 100, a grade, and a fix list in the order of points lost. The token is
   derived from the Stripe session id, so one payment always writes one folder.
   The page is `noindex`, has no script and no external request, and is listed
   nowhere.
4. **One email goes to the buyer** from `GMAIL_USER`, with the score, the
   permanent link, what is in the report, and how to reply.
5. **The report is committed and the site is deployed** in the same run, so the
   link works within a minute of the email.

One email per buyer, ever: the ledger `reports/delivered.json` is keyed by the
Stripe id, and a duplicate id cannot produce a second email or a second report.
`test/fulfil.test.mjs` proves that with a real duplicate, a real SMTP sink and a
real report folder.

Loud on purpose: a missing secret, a Stripe refusal, a buyer with no site URL or
a refused SMTP step stops the job with a clear message and a red run. It never
invents a delivery, and it never emails an address that did not come from a
frame in the Stripe response.

## Secrets you must add

Settings -> Secrets and variables -> Actions:

| Name | Type | What it is |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | secret | secret key on the live account, read access to Checkout Sessions is enough |
| `GMAIL_USER` | secret | the sending address, `tasdit44@gmail.com` |
| `GMAIL_APP_PASSWORD` | secret | a Google app password for that account, not the account password |
| `SITE_ORIGIN` | variable, optional | public origin, default `https://codered-dot.github.io/income-engine` |
| `SITE_CNAME` | variable, optional | custom domain for `public/CNAME` |
| `STRIPE_PAYMENT_LINKS` | variable, optional | comma-separated payment link ids for paid audit sessions |

Nothing else is needed. There is no paid API, no card, no database.

## Run it yourself

```bash
npm run build       # public/ from the committed snapshot
npm run data        # the JSON the pages read
npm test            # every test, including the paid path
npm run fulfil:dry  # show what the job would deliver, send nothing
npm run serve       # http://0.0.0.0:3002, the same files Pages gets
npm run smoke       # 30 URLs against a running server
```

`fulfil:dry` needs `STRIPE_SECRET_KEY` in the environment. The real
`npm run fulfil` also needs `GMAIL_USER` and `GMAIL_APP_PASSWORD`, and it sends
mail, so only run it where that is intended.

## Clone and media (important for chats)

Episode mp4 files (masters and web copies) are **not tracked in git**. They are
stored as assets in GitHub Releases, one release per episode with tag
`media/<episode-id>`. `stream/episodes/manifest.json` lists the release tag, asset
names, sizes and sha256 for every episode.

Old history still holds the mp4 blobs, so a full clone is about 3 GB. Always
clone shallow:

```bash
git clone --depth 1 https://github.com/codered-dot/income-engine.git
# even smaller, no old blobs and no episode mp4 files at all:
git clone --depth 1 --filter=blob:none --sparse https://github.com/codered-dot/income-engine.git
```

Fetch an episode's mp4 files only when you need them:

```bash
node stream/fetch-media.mjs <episode-id>          # into stream/episodes/<episode-id>/
node stream/fetch-media.mjs --all --json          # every episode in the manifest
```

The publisher (`loop/broadcast.mjs`, `loop/auto.mjs`, `loop/episode.mjs`,
`loop/episode-select.mjs`) calls the same fetch function when a local mp4 is
missing. New masters must never be committed to git: the automatic loop uploads
them with `stream/release-media.mjs` before it publishes, and
`stream/episodes/**/*.mp4` is in `.gitignore`.

## Free tools and the index

The tools section carries the checkers, the generators and the guides. The
daily job keeps `public/data/` current: page inventory, counters, saved check
results. The free GitHub traffic API is read where it answers, and
`"source": "unavailable"` is written where it does not.

## Licence

MIT. See `LICENSE`. Copyright (c) 2026 CodeRed Engineering.
