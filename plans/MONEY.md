# MONEY.md — the operating playbook for the money rail

Owner: the "money-hungry" sub-agent (products and tools, traffic and content, infrastructure and research).
First written: 2026-12-17. State in this file is checked against the live services on the date in each row. When a number here disagrees with a live service, the live service wins and this file gets an update.

This file merges 13 earlier rails. Their folders and documents stay where they are; nothing was deleted.

| Old rail | Scope | Where it lives now |
|---|---|---|
| RAIL-A | Apify Actors + AgentReady | `apify/`, `agentready/`, `action.yml` |
| RAIL-B | Free tools site | `migrate/` (generator + content), `migrate/snapshot/public/` (built site) |
| RAIL-C | MCP server + distribution | `agentready/` (client), `apify/DISTRIBUTION.md`, `apify/distribution/` |
| RAIL-G | n8n / Zapier / Make | no repo artifact yet; see "Open lanes" |
| RAIL-H | Agentic marketplaces | no repo artifact yet; see "Open lanes" |
| RAIL-I | Traffic tools | `traffic/`, `scripts/`, `.github/workflows/{indexnow,indexping,hit-counter,perf,link-health}.yml` |
| RAIL-M | Embeddable badges | `watch/github/` (status badge SVG), `agentready/ROADMAP.md` (score badge: planned) |
| RAIL-N | Codered Watch | `watch/github/`, `.github/workflows/watch-*.yml` |
| RAIL-L | Blog / SEO / IndexNow | `blog/`, `traffic/posts/`, `traffic/studies/`, `.github/workflows/{devto-publish,indexnow,study-ai-crawlers}.yml` |
| RAIL-K | Ops brain / monitoring | `.github/workflows/{smoke,secret-check,perf,link-health,gate,ledger-selftest}.yml`, `STATE.json` (stale, see Gaps) |
| RAIL-P | Free APIs and accounts + manual web bridge | `bridge/`, `docs/`, `freelance/agent/SESSION_SECRETS.md` |
| RAIL-R | Revenue research | `research/`, `plans/product-law.md` |

## 1. Rules this rail obeys

- Never spend money from any account. No paid APIs, no ads, no boosts.
- No cold email. No product selling offers. No call booking.
- No Persian or Iranian market. English and German (DACH/Europe) only.
- `codered` usernames only. Master's real name never goes on a public profile.
- Only legal paths inside each platform's terms of service. Signed-in send rails only where the platform allows them.
- Nothing is published or sold unless it is novel, revolutionary and hard to copy. Generic website audits are banned as a headline product (`plans/product-law.md`, 2026-12-16).
- Act as CEO for allowed steps. Only Master deploys. We pack.
- Commits on `main` are proved with the GitHub API (commit SHA + raw file + run logs).
- Before choosing any model, check live benchmark leaderboards.
- Shallow clone only (`--depth 1`). The full history is about 2.8 GB.

## 2. Revenue today (measured 2026-12-17, 00:10–00:40 UTC)

| Measure | Value | Source |
|---|---|---|
| Stripe charges, connected account "ProvenLine" | 0 | Stripe API `GET /v1/charges` |
| Stripe subscriptions (all statuses) | 0 | Stripe API `GET /v1/subscriptions?status=all` |
| Watch Pro grants | 0 | `watch/github/data/pro.json` |
| Apify actors with more than 1 user | 0 of 18 public | Apify public store API |
| Paid API keys or report orders | none found | audit-api usage is free-tier only |
| Pipeline (one open proposal) | €299 | `data/proposals/today.json` (D05, sent 2026-12-16) |

No stream has its first paying customer yet. Every live paid path is built, live and has a working checkout. The missing piece is a buyer, and the fastest open buyer conversation is the freelance rail fixed today (section 10).

## 3. Live assets: where each one lives, its state, its money path

All URLs returned HTTP 200 on 2026-12-17 unless marked otherwise.

### 3.1 GitHub Pages site (the storefront)

- URL: `https://codered-dot.github.io/income-engine/`
- Source: generated from `migrate/` (content, tools, hire pages, blog import under `/`) into `migrate/snapshot/` at workflow time. Repo `public/` holds only `public/data/` and `public/reports/`. Workflow: `.github/workflows/pages.yml`.
- Pages live: `/` (EN), `/de/` (DE), `/tools/` (16 free tools + paid offers), `/hire/` ($149 audit), `/start/`, `/watch/`, `/reports/`, `/blog/`, `/blog/thanks/`, `/inbox/` (freelance funnel).
- Machine files: `/llms.txt`, `/llms-full.txt`, `/ai.txt`, `/robots.txt`, `/.well-known/mcp/server-card.json`.
- Sitemaps in `traffic/indexnow/latest.json` (2026-12-16T16:46:22Z): `sitemap-index.xml` (5 sitemaps): `sitemap.xml` 114 URLs, `sitemap-de.xml` 54, `tools/sitemap.xml` 113, `hire/sitemap.xml` 6, `blog/sitemap.xml` 162.
- Paid offers shown on `/tools/` (checked 2026-12-17):
  - GEO Audit Small €149, Middle €299, High €499. Stripe EUR Payment Links (small `plink_1UnDvFV05gWq3LvX0NlzIvct`, middle `plink_1UnDvFV05gWq3LvXjArfBzbr`, high `plink_1UnDvFV05gWq3LvX5QIjrvvi`). Hosted confirmation tells the buyer to email `codered.engine@gmail.com`. Delivery is manual; the tiers were created for the freelance rail's payment line. Caution: the connected Gmail account is `tasdit44@gmail.com`; confirm that `codered.engine@gmail.com` is read before promoting these tiers. Also: Product Law bans generic audits as the headline; keep these as a tool-page upsell only.
  - Hourly implementation help €95/hour (mailto booking).
- Money path: every page funnels to the $149 audit checkout, the € tiers, Data API, or the free tools that feed them.

### 3.2 AgentReady (free audit, npm, GitHub Action, MCP)

- Free web audit: `https://agentready.codered-engine.workers.dev/` — 11 checks, 100 points, share card, report link valid 30 days. State 2026-12-17: 176 audits run, 6 report views.
- Source: `agentready/` (`web/`, `cli/`, `core/`, `DEPLOY.md`, `ROADMAP.md`). Deploy is Master's (Cloudflare).
- npm: `agentready-audit@0.1.0` (397 downloads in the week ending 2026-12-15), `agentready-core@0.1.0` (441). These are the only two published packages.
- GitHub Action: root `action.yml`; example workflow `agentready/cli/.github/workflows/agentready-pr.yml`; README.
- Apify Actor `agentready-audit` — see 3.3.
- MCP server: `https://agentready-mcp.codered-engine.workers.dev/mcp` (streamable HTTP, free, no key, 4 tools: `audit_site`, `check_llms_txt`, `check_ai_crawlers`, `compare_sites`). Server card: `https://agentready-mcp.codered-engine.workers.dev/.well-known/mcp/server-card.json` and the Pages copy.
  - **Broken promises on the live manifest (2026-12-17):** it advertises `npx agentready-mcp` (package not on npm: registry returns 404) and docs at `tree/main/mcp` (no `mcp/` folder in the repo). Fix: either publish the package and add `mcp/`, or change the manifest text. The MCP worker source is not in this repo.
- Distribution kit (owned by the other chat, do not duplicate): `apify/DISTRIBUTION.md` + `apify/distribution/` (commit `4e99c8e`, 2026-12-17T00:10:54Z): directory status table, audit record `audit-2026-12-17.json`, MCP registry `server.json`, npm/GitHub metadata notes, owner-step list in section 5.
- Money path: free audit → Apify actor ($0.03/site) or $149 report; MCP and npm feed the audit and the Audit API.

### 3.3 Apify Store portfolio

- Store: `https://apify.com/codered_engine` — 18 public Actors, all pay-per-event (PPE). 19th Actor `audit-api-gateway` is private. Checked via public store API on 2026-12-17. Every public Actor has `totalUsers: 1`.
- Landing and directory: `https://actorlanding.codered-engine.workers.dev/` and `/directory` (copy says "Ten small Apify Actors" while 18 are live). Code not in this repo.
- Source of actor code: check `apify/` and each actor's repo; the store listing copy and pricing are set in Apify Console.

| # | Actor | Event | $/event | Runs |
|---|---|---|---|---|
| 1 | accessibility-regression-monitor | page-compared | 0.004 | 1 |
| 2 | eu-tender-notices | notice | 0.015 | 3 |
| 3 | site-health-audit | page-checked | 0.01 | 22 |
| 4 | feed-watch | new-item | 0.01 | 21 |
| 5 | website-uptime-monitor | url-checked | 0.01 | 25 |
| 6 | agentready-audit | site-audited | 0.03 | 15 |
| 7 | sitemap-broken-link-checker | link-checked | 0.005 | 27 |
| 8 | agent-readiness-monitor | site-monitored | 0.01 | 10 |
| 9 | sitemap-diff-watcher | diff-computed | 0.01 | 1 |
| 10 | accessibility-audit | page-audited | 0.02 | 5 |
| 11 | security-headers-checker | domain-checked | 0.01 | 5 |
| 12 | structured-data-validator | page-audited | 0.01 | 5 |
| 13 | mcp-validator | server-checked | 0.02 | 6 |
| 14 | email-auth-drift-monitor | domain-checked | 0.002 | 13 |
| 15 | seo-regression-watch | page-checked | 0.003 | 12 |
| 16 | policy-change-watch | document-checked | 0.002 | 13 |
| 17 | api-contract-drift-monitor | target-checked | 0.002 | 12 |
| 18 | status-page-watch | incident-detected | 0.015 | 15 |

- Money path: Apify pays out per event minus platform share; buyers come from store search, the free distribution kit and the landing. The runs are mostly our own tests, not buyers.

### 3.4 Codered Data API

- URL: `https://data.codered-engine.workers.dev/` (docs at `/`, pricing on the page, `/v1/*` endpoints).
- Product: AI Readiness Index as JSON for 300 listed domains: `/v1/meta`, `/v1/preview`, `/v1/domain/{d}`, `/v1/scores`, `/v1/keys` (free key by POST, no email), `/v1/compare`, bulk. Free: 100 calls/day, 20 bulk/day, 10 compare, 90-day history. Pro: $19/month or $190/year, 10,000 calls/month, 25 compare, full history.
- Stripe: monthly `plink_1UlMBXV05gWq3LvX1jOIsj5E` (`buy.stripe.com/bJe5kGgmuawo9CV6hO4ko1d`), yearly `plink_1UlMBXV05gWq3LvXsAMll5mL` (`buy.stripe.com/7sYfZk4DM33W8yR8pW4ko1e`). Both redirect to `https://data.codered-engine.workers.dev/claim?session_id={CHECKOUT_SESSION_ID}` (verified in Stripe). `/claim?session_id=cs_test_fake` answers 400 with a clear message. Three older EUR links exist in Stripe (unused in the repo).
- State 2026-12-17: live; free key creation works (201); `/v1/meta` shows `domain_count: 167`, `last_scan.generated_at: 2026-12-11T04:17:06Z`, `last_ingest_at: 2026-12-11T05:00:56Z`, `latest_checked_at: 2026-12-11T04:17:05Z`. Rate-limit headers present.
- **Stale for 6 days.** Reasons in DB: robots-blocked 98, http-error 25, rate-limited 4, timeout 4, blocked-url 2 (133 unscored of 300). The worker code and D1 database are not in this repo, so the staleness cannot be fixed here. Needs Master (see section 9).
- Money path: free API → Pro subscription; the stale data is the biggest conversion risk right now.

### 3.5 AI Readiness Index (free leaderboard)

- URL: `https://aiindex.codered-engine.workers.dev/` — pages `/s/<domain>`, `/categories`, `/best-of`, `/compare`, `/report`, `/method`, `/press`, `/embed`, JSON.
- State 2026-12-17: live; 105 sites scored of 300 listed; 190 blocked or not scored; median score 47; last batch 13 Dec 2026; top: ElevenLabs 81 (B-), Vercel 71 (C-), Atlassian 70, GitLab 70, Notion 70.
- Counts differ from the Data API (105 on 13 Dec vs 167 on 11 Dec). Two data sources, two pipelines. Needs Master to reconcile.
- Money path: free top-of-funnel to Data API Pro and the Audit API. No direct checkout.

### 3.6 AgentReady Audit API ($149 report, free API key, x402 pay-per-call)

- URL: `https://audit-api.codered-engine.workers.dev/` — `/v1/audit`, `/v1/mcp-check`, `/v1/headers`, `/v1/sitemap-diff`, `/v1/keys`, `/v1/usage`, docs `/pricing`, `/proof`, `/openapi.json`, `/.well-known/api-catalog`, `/.well-known/x402`, `/.well-known/agent.json`.
- Free key: `POST /v1/keys` returns 201 with a `ca_live_...` key, 50 calls/month, no email. Verified 2026-12-17: `/v1/audit` on example.com returns score 23, grade F, 1 of 11 checks pass.
- Paid report: $149, Stripe `plink_1Ulr5kV05gWq3LvXirGX8Vay` (`buy.stripe.com/dRm3cyb2a9skcP7dKg4ko1j`), redirect to `/blog/thanks/` (200). Fulfilment: `.github/workflows/fulfil.yml` (every 10 min) writes `public/reports/<token>/`, emails the buyer, records in `reports/delivered.json` (empty). Registry `reports/registry.json`: no reports.
- Pay-per-call x402: `POST /x402/audit`, 0.02 USDC on Base (`eip155:8453`), asset `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`. Verified 2026-12-17: unpaid POST returns 402 with the `payment-required` header (challenge live; no paid call made).
- Worker code and DB are not in this repo. Source is wherever Master deployed it.
- Money path: x402 and free-key API → paid report or Apify actor; the discovery files are in place for agent crawlers.

### 3.7 Codered Watch (GitHub-only build)

- URL: `https://codered-dot.github.io/income-engine/watch/` (+ `/pricing/`, `/de/`, `/welcome/`, `/status/<id>/`, badge SVG, JSON).
- Price: Pro $9/month. Stripe `plink_1UlN89V05gWq3LvXVaw4k8iq` (`buy.stripe.com/4gM3cy3zI9sk16p0Xu4ko1f`, price `price_1Ul4LWV05gWq3LvXb6zBzW5p`, 900 usd), redirect `https://codered-dot.github.io/income-engine/watch/welcome/?session_id={CHECKOUT_SESSION_ID}` (verified in Stripe). Free: 5 monitors, 15 min interval, 7 days. Pro: 50 monitors, 5 min, 1 year, alerts.
- Source: `watch/github/` (site, snapshot, render, README with spec and test-mode proof).
- Workflows: `watch-checks.yml` (every 5 min, commits roughly every 30 min), `watch-first-check.yml`, `watch-pro.yml`, `watch-pro-sync.yml`.
- State 2026-12-17: live; 1 monitor (`example-com-f680d1dd`), 0 Pro grants (`watch/github/data/pro.json`). Sign-up needs a GitHub account and a public issue — friction to watch.
- Old Cloudflare landing `https://codered-watch.codered-engine.workers.dev/` is still live with older Pro and Team links and `/claim` redirect. Code not in this repo. Keep the GitHub build as the product; do not mix the two checkout flows in one campaign.
- Money path: free monitors → Pro subscription.

### 3.8 Freelance services rail (fixed scope, €149–€499)

- Source: `freelance/agent/` (42 modules, 78 tests), `freelance/sent/` (immutable sent records), `freelance/agent/SESSION_SECRETS.md`, workflow `.github/workflows/freelance-inbox.yml`, output `data/proposals/today.json`, archive `data/proposals/archive/`, public funnel `/inbox/`.
- Offers: 14 fixed-scope services with floors, 3 tiers each (`freelance/agent/config/services.mjs`), delivery playbooks `docs/delivery/*.md`, delivery kits `delivery/` (including `middle-package-299/` with EN/DE deliverables, runbook, replies, real Netlify sample).
- Legal channels: freelancermap.de signed-in application form via `FREELANCERMAP_COOKIE` (caps: 1/day, 3/week, 10/month). PeoplePerHour needs the owner's signed-in session (`PEOPLEPERHOUR_COOKIE` reserved). Banned for automation (manual-safe queue only): Freelancer.com, Twine, Upwork, Malt.
- State 2026-12-17 (after the repaired run 49942965282, 00:38Z):
  - D05 sent 2026-12-16T09:38:53Z on freelancermap (conversation 5360020): €299 Middle package, platform-confirmed. Reply state is **unknown** since 2026-12-17T00:21:35Z: freelancermap answers the conversation API with HTML (session cookie spent or bot wall), so the reply watch writes a soft `needsHuman` record (`replied: null`). Last confirmed no-reply check: 2026-12-16T13:30:58Z. The German auto-reply template stays armed.
  - `data/proposals/today.json` (generated 2026-12-17T00:37:45Z): 1 draft (copywriting, Freelancer.com, queued for a human hand), 1 sent, 0 replied, 0 won, pipeline €299. The 2026-12-16 slate (5 drafts, D06/D07 queue) is kept in `data/proposals/archive/2026-12-16.json`; the earlier 2026-12-17 slate (4 drafts, D02 queued) is in `archive/2026-12-17.json`.
  - Queue awaiting human hand (`freelance/sent/queue/`): 2026-12-16-D06 (Freelancer.com), 2026-12-16-D07 (Upwork), 2026-12-17-D02 (Freelancer.com, "Copywriting for Client Projects").
  - Used this month: 1 of 10 freelancermap sends. Live freelancermap sends are paused until `FREELANCERMAP_COOKIE` is refreshed (the session is spent).
  - **Scheduled rail was broken** (see section 10). Fixed and proved live on 2026-12-17.
- Money path: direct service sales; payment by Stripe link (GEO audit tier) or invoice; delivery kits already exist so a win can be delivered in 3 days.

### 3.9 Content and traffic

- dev.to: `https://dev.to/codered-engine` — 24 public articles (dev.to API, 2026-12-17). Four published 2026-12-16 by `.github/workflows/devto-publish.yml` from `traffic/posts/` (the workflow posts the exact record text when its slug is added to `traffic/posts/RELEASE`; secret `DEVTO_API_KEY`). Reactions are 0–2 each. The push-triggered runs failed twice (49793320613, 49827251998) and the two manual dispatch runs succeeded (49796715925, 49828936644); cause of the push failure was not checked.
- Drafts: `traffic/posts/drafts/` (two drafts are duplicates of published posts). Study: `traffic/studies/2026-12-16-ai-crawlers/` (40 sites, `run.json`, `sites.json`, README).
- IndexNow: `traffic/indexnow/latest.json` — 2026-12-16T16:46:22Z, 449 URLs submitted, 449 accepted (HTTP 200), 0 failed. Workflows `indexnow.yml`, `indexping.yml`.
- Hit counter: release tag `hits` with six 1×1 GIF beacons; `traffic/hits/latest.json` (2026-12-17T00:10:42Z): hire 82, hire-de 0, start 1, start-de 0, check 1, ai-readiness-check 2; total 86. These are requests, not unique visitors; treat `hire: 82` as unverified (likely prefetch or bots) until a unique filter exists. Workflow `hit-counter.yml`.
- Quora pack: `qna/README.md`, `qna/quora/answer-1..3*.txt` — written, posting is manual only, account must be `codered`. Not posted yet (no record).
- Bridge: `bridge/` — manual-only overflow prompts for free LLM web UIs. Not a revenue path; supports ops work.
- Money path: content → `/hire/`, `/tools/`, `/watch/`, `/data/`, Audit API docs and the freelance funnel.

### 3.10 Other Cloudflare Workers seen live (no source in this repo)

`tools.codered-engine.workers.dev`, `freetools.codered-engine.workers.dev` (old tools, `/score` still linked in old blog posts), `blog.codered-engine.workers.dev`, `hire.codered-engine.workers.dev` (old hire landing), `audit-delivery.codered-engine.workers.dev`. These belong to Master's Cloudflare account. Do not assume they deploy from this repo.

## 4. Workflows on this rail

| Workflow | Schedule / trigger | Role | State 2026-12-17 |
|---|---|---|---|
| `pages.yml` | push to listed paths, dispatch | builds and deploys the Pages site | success |
| `daily-data.yml` | daily | refreshes `public/data/*` snapshots from live sources | success |
| `fulfil.yml` | every 10 min | fulfils paid $149 orders via Stripe → report → email | success; 0 orders |
| `freelance-inbox.yml` | cron `23 */4 * * *` + dispatch | live ingest → D05 reply watch → reviewed send → commit → publish `/inbox/` | **repaired and proved**: run 49942965282 success 2026-12-17T00:38Z; see section 10 |
| `watch-checks.yml` (+ first-check, pro, pro-sync) | every 5 min / dispatch | monitors, commits, Pro grants | success |
| `devto-publish.yml` | push to `traffic/posts/RELEASE`, dispatch | posts exact record text to dev.to | dispatch ok; push trigger failed twice on 2026-12-16 |
| `indexnow.yml`, `indexping.yml` | schedule / dispatch | submits sitemaps to IndexNow and pings | success (449/449 accepted) |
| `hit-counter.yml` | schedule | pulls beacon hits into `traffic/hits/` | success |
| `study-ai-crawlers.yml` | dispatch | crawler study data | one failed run noted 2026-12-16 |
| `smoke.yml`, `secret-check.yml`, `perf.yml`, `link-health.yml`, `gate.yml`, `ledger-selftest.yml` | schedule / dispatch | monitoring and guards | last runs success |
| `auto.yml`, `broadcast.yml`, `loop.yml`, `rumble-scan.yml`, `yt-*`, `dm-*`, `ingest-episode.yml`, `shots.yml`, `cleanup.yml` | various | video rail and housekeeping — not this rail | do not edit here |

## 5. Distribution surfaces (what exists where)

- Live listings: npm (`agentready-audit`, `agentready-core`), Apify Store (18 Actors), MCP Collection, mcpservers.org, dev.to, GitHub Pages, IndexNow (Bing, Yandex, Naver, Seznam — 449 URLs accepted), GitHub Action, Apify actor-landing directory page.
- Pending, needs owner: MCPALL (409), Agents Index (`smxqso7oq1c6i15`), AgentStackd; 8 open awesome-list PRs from 12–13 Dec 2026.
- Not started / needs owner: official MCP Registry publish (namespace proof), Glama and captcha directories, npm publish of `agentready-mcp`, `mcp/` docs folder.
- Full detail and the exact owner steps: `apify/DISTRIBUTION.md` (section 5) and `apify/distribution/audit-2026-12-17.json`. Do not duplicate this work.
- On the Audit API: `/.well-known/x402`, `/.well-known/api-catalog`, `/.well-known/agent.json`, `/openapi.json` are live for agent discovery.

## 6. Open lanes (absorbed rails with no shipped artifact yet)

These are allowed lanes from RAIL-G/H/I/M. No repo artifact exists for them yet; record them here so nothing is lost.

- **n8n / Zapier / Make (RAIL-G):** candidate: an AgentReady node/template for n8n (community node, free) and Zapier/Make integrations. Zapier and Make need partner apps (owner sign-off, review time). First free step: an n8n workflow template using the Audit API free key. Gate: only build if the audit funnel shows real usage (currently 6 report views).
- **Agentic marketplaces (RAIL-H):** the Audit API and MCP server are listed in `apify/DISTRIBUTION.md` where directories exist. New lanes to check: x402 directories that crawl `/.well-known/x402` (passive; verify listing), agent tool marketplaces that accept a free submission. Do not pay for listings.
- **Traffic tools (RAIL-I):** IndexNow, hit counter, link health, perf and smoke exist. Next free step if needed: unique-visitor filtering on hit beacons, then a real traffic baseline.
- **Embeddable badges (RAIL-M):** Codered Watch status badge SVG is live (`watch/github/src/render.mjs`). AgentReady score badge (`GET /r/<hash>/badge.svg` + README snippet) is planned in `agentready/ROADMAP.md` and is a cheap distribution win once Master redeploys the worker.

## 7. Checkout links map (Stripe account "ProvenLine")

| Product | Link | Redirect / claim |
|---|---|---|
| Data API Pro monthly $19 | `plink_1UlMBXV05gWq3LvX1jOIsj5E` | `/claim?session_id=...` |
| Data API Pro yearly $190 | `plink_1UlMBXV05gWq3LvXsAMll5mL` | `/claim?session_id=...` |
| $149 AI-readiness report | `plink_1Ulr5kV05gWq3LvXirGX8Vay` | `/blog/thanks/` → `fulfil.yml` |
| Codered Watch Pro $9/mo (GitHub) | `plink_1UlN89V05gWq3LvXVaw4k8iq` | `/watch/welcome/?session_id=...` |
| GEO audit Small €149 | `plink_1UnDvFV05gWq3LvX0NlzIvct` | hosted confirmation → email |
| GEO audit Middle €299 | `plink_1UnDvFV05gWq3LvXjArfBzbr` | hosted confirmation → email |
| GEO audit High €499 | `plink_1UnDvFV05gWq3LvX5QIjrvvi` | hosted confirmation → email |
| Old Cloudflare Watch Pro / Team | `plink_1Ul4VDV05gWq3LvXvTK7xPnz`, `plink_1Ul4VDV05gWq3LvX6ijraz5Z` | old worker `/claim` |

Not ours, do not touch: `deadline-feed` (`plink_1Uleuy...`), `art50-conform` (`plink_1UlWHvV05gWq3LvXYtnYt4Ps`), EUR Data API links (`plink_1Ujqx6...`, `plink_1UjpZT...`, `plink_1UjpZS...`), watch team-monthly/yearly links.

Secrets (names only): `FREELANCERMAP_COOKIE` (stored), `PEOPLEPERHOUR_COOKIE` (reserved), `GITHUB_TOKEN`, `DEVTO_API_KEY`, Stripe key (connected app). See `freelance/agent/SESSION_SECRETS.md`.

## 8. Gaps and risks

1. **Data API is stale since 2026-12-11** and scores 167 of 300. Biggest trust risk for the only subscription product. Source and D1 are outside this repo → Master.
2. **AI Index vs Data API disagree** (105 scored 13 Dec vs 167 scored 11 Dec; different totals). Reconcile before any campaign → Master.
3. **Zero revenue.** All checkout paths are live; no buyer yet. The freelance rail is the only open human conversation.
4. **AgentReady MCP manifest points to missing things**: `npx agentready-mcp` (not on npm), `tree/main/mcp` (no folder). Either publish or fix the text → Master deploys worker.
5. **GEO audit tier checkout shows a different email address** (`codered.engine@gmail.com`) than the connected Gmail (`tasdit44@gmail.com`), and fulfilment is manual. Confirm or change the hosted confirmation text before promoting → Master (Stripe).
6. **Old and new surfaces overlap**: two Watch products with two checkout flows; multiple old Workers. Keep traffic on the GitHub build.
7. **`STATE.json` is stale** (updated 2026-12-08, focus v1 "Missed-Call Recovery Pack" idea, price 390). It no longer describes reality. Treat this file, `plans/`, `data/` and the live services as the state. Master decides whether `STATE.json` gets retired or rewritten.
8. **dev.to push trigger fails** while manual dispatch works (2 failed runs 2026-12-16). Logs not read yet. Low risk; workaround is dispatch.
9. **`actorlanding` copy says "Ten small Apify Actors"** while 18 are live. Needs the worker owner.
10. **Hit counter counts requests, not people** (`hire: 82`). No conversion claim should use it until deduplicated.
11. **Apify actors are test-run only** (1 user each); listings exist but no buyer traffic yet.
12. **Nothing in this repo deploys the Workers.** Only Master deploys.

## 9. What needs Master (in priority order)

1. **Refresh `FREELANCERMAP_COOKIE` in GitHub Secrets.** The session has been spent since 2026-12-17T00:21Z (the conversation API returns HTML). Until it is refreshed the D05 reply stays unchecked (soft `needsHuman` record, unknown state) and the rail cannot send on freelancermap; every other step runs.
2. **Refresh the Data API ingest** (fix the stale DB and the 133 unscored reasons; bring scores and AI Index numbers into one truth). This blocks Pro conversions.
3. **Approve or reject the Agent Parity Index** (section 11). It needs a go/no-go for the 14-day private validation gates.
4. **AgentReady MCP fix:** publish `agentready-mcp` to npm (owner token/2FA) or remove the npx claim; add `mcp/` docs or fix the link. Also the planned score badge endpoint.
5. **Owner steps already listed in `apify/DISTRIBUTION.md` §5:** official MCP Registry namespace proof, Glama, pending directories, awesome-list follow-ups. npm 2FA/token.
6. **Stripe:** confirm which email address receives GEO tier orders (`codered.engine@gmail.com` vs `tasdit44@gmail.com`), and decide whether the generic-audit tiers stay on `/tools/` under Product Law.
7. **Human hand on three queued drafts** in `freelance/sent/queue/`: D06 (Freelancer.com), D07 (Upwork), D02 (Freelancer.com, 2026-12-17). Each is ~2 minutes of manual sending. PeoplePerHour: store `PEOPLEPERHOUR_COOKIE` after sign-in if that channel is wanted.
8. **Cloudflare access** for `actorlanding` copy, `aiindex` roll-up, and the old Workers.
9. **Decision on `STATE.json`** (retire or rewrite it).

## 10. Action log

### 2026-12-17 — Repair the freelance-inbox autopilot (highest-leverage action today)

Why this action: it is the only rail with a real buyer conversation (D05, €299) and a legal logged-in send path; its scheduled runs were silently failing, so the rail could not send again, check for a reply, or publish the funnel.

Root causes found from the GitHub API run list and job log `153454795142`:
1. Scheduled runs `49762675606`, `49854284403`, `49903585163` were **cancelled during the "Random offset" step**: the step sleeps up to 35 min 59 s, but the job had `timeout-minutes: 20`.
2. Run `49807329516` (2026-12-16T13:25Z) started, ran the tests, ingest and reply watch, then **failed in "Watch D05 client reply"** (fast failure, about 4 s after ingest ended; the step has no fetch timeout and any non-HTML/non-JSON error exited 1). Because the step failed, the reviewed send pass, the commit and the publish were skipped. Last committed ingest/commit was 2026-12-16T09:13Z (a manual dispatch).

Changes:
- `.github/workflows/freelance-inbox.yml`: `timeout-minutes: 20` → `60` (comment records the three cancelled runs); "Watch D05 client reply" now has `continue-on-error: true` so a reply-check crash cannot skip the send pass, commit or publish.
- `freelance/agent/reply-watch.mjs`: both fetches use `AbortSignal.timeout(30000)` (env override `REPLY_WATCH_TIMEOUT_MS`); a network error or timeout before any response now writes a soft `needsHuman` check record (`replied: null`, reason `request failed before any response: ...`) and exits 0 instead of 1. Sign-in/CAPTCHA problems keep their existing soft-record path.
- `freelance/agent/test/stage11.test.mjs`: new test 78 proves the soft network-failure record, exit 0, the 30 s abort signal, the workflow timeout ≥ 55 min, and `continue-on-error` on the reply-watch step.
- Local check: `node --test test/*.test.mjs` in `freelance/agent` → 78 tests, 78 pass, 0 fail.

Also found on main after the first dispatch: the 2026-12-17 00:21 autopilot commit (`85179486d8`, from the 00:19 dispatch) rebuilt `today.json` with a new slate and turned 8 fixture tests red (they read the D01–D05 slate of 2026-12-16 from `today.json`), so the workflow test gate blocked every run (failed run `49941226846`, job `153929498348`, 2026-12-17T00:25Z). Changes: tests that check the 2026-12-16 slate now read `data/proposals/archive/2026-12-16.json`; tests on `today.json` assert only invariants that hold on any day; the reply-check test accepts the soft `needsHuman` record and still refuses any record that claims a reply state it does not know (`417654d6b4`, `a74c86d88c`, `95403fbab6`, `0dc93b8ed0`).

Live proof (GitHub API, 2026-12-17):
- Playbook: commit `c978e2413dcea451eb11064f1b518863d7afe42a` added `plans/MONEY.md` (blob `6b2587d3736a4813ab36df56c1e27fbef292c9b4`, 30,215 bytes; the raw file sha256 matched the local copy at push time).
- Fix: commit `877ade6dcf0a0cff3c26783482e4f3ddc2262615` changed `.github/workflows/freelance-inbox.yml` (blob `f797b24d5ba53217b757507f1d51616ffab125e5`) and `freelance/agent/reply-watch.mjs` (blob `dd414d2b24d44dfa337b7d2b3508dbb58de551e7`).
- Test: commit `bcfe8a90188059fc2051bc2dcc82547386e2bf75` added test 78 in `freelance/agent/test/stage11.test.mjs`; local run: 78 tests, 78 pass, 0 fail.
- Dispatch 1 failed at the test gate because of the archive drift above (run `49941226846`, head `bcfe8a9018`, 8 fixture tests red).
- Test-gate fix commits: `417654d6b4d22f6d57a07c356f71e0401948e06d` (stage8, stage9), `a74c86d88c48d197659c59407b607b2e8c9268c4` (stage10), `95403fbab6f763931b3ffe445fba8482cdf09b15` (stage10 query-string fix), `0dc93b8ed0c5f7b251424c20a3f491fa65c67217` (stage11).
- Dispatch 2: run `49942965282` (workflow_dispatch, head `0dc93b8ed0`, job `153935447373`) **success** 2026-12-17T00:38:09Z. Steps 1–11 all success: tests, live ingest, reply watch, reviewed send pass, commit, pages publish.
- Run commit: `76e647442f95017133a2e730aa8507ed9206301c` (2026-12-17T00:38:02Z) rewrote `data/proposals/today.json` (generated 00:37:45Z, 1 draft queued for a human hand, 1 sent, pipeline €299), added `data/proposals/archive/2026-12-17.json`, updated ledger and refusals, and wrote the D05 reply check at 00:37:59Z as a soft `needsHuman` record (HTTP 200 HTML, session spent).
- Next scheduled proof: the cron run at 04:23 UTC now has a 60-minute timeout and a green test gate; check that it ends `success` rather than `cancelled`.

## 11. New revenue streams pipeline (variety rule)

This rail owns finding and opening new legal revenue streams, not only keeping old ones. Candidate lanes, in order of readiness:

1. **Audit API x402 pay-per-call + free-key API.** Live, legal, agent-native. Open actions: verify x402 directory crawlers list it; measure paid calls. Price is small ($0.02/call), so value comes from volume and from the $149 report upsell.
2. **Apify PPE portfolio.** Live. Distribution kit is done. Next action after owner steps: store-review of the six actors with the lowest run counts (1–5 runs) and one new novel actor only if it is hard to copy.
3. **Codered Watch Pro.** Live. Friction: GitHub account + public issue. Free ideas (not yet built): a demo monitor and status badge on the landing, a one-click monitor for a site from the report page.
4. **AgentReady score badge + n8n template.** Cheap free distribution, gated on audit usage; needs Master's deploy.
5. **Agent Parity Index** (novel candidate, from `research/2026-12-16-agent-data-product-research.md`): measured gaps between what a site serves to AI agents (markdown, structured data, stable URLs) and what different agent profiles can actually do with it. Pre-build gates (must all pass, 14 days, private, zero spend):
   - 300 sites × 3 agent profiles per day, ≥ 20% show a real parity gap;
   - 15 buyer conversations and 3 written pilot commitments at ≥ €99/month;
   - legal review of measurement and publication.
   Needs Master go/no-go before any build or publish. Do not sell raw scraped data as a product.
6. **Lanes with no artifact yet:** n8n/Zapier/Make integrations (RAIL-G), agentic marketplaces (RAIL-H), new traffic tools (RAIL-I), embeddable badges (RAIL-M). Free first steps only; no spend; no listing fees.

Rules for any new stream: legal, inside platform terms, no spend, no cold outreach, English/German markets only, novel and hard to copy, and a dated entry in this log with proof.

## 12. Read these before acting

- `plans/product-law.md` — what may be sold (bans generic audits).
- `apify/DISTRIBUTION.md` — distribution kit and owner steps (do not duplicate).
- `research/2026-12-16-agent-data-product-research.md` — Agent Parity Index gates, 22-platform plan, pricing math.
- `freelance/agent/README.md` — send rail, caps, D05 status.
- `freelance/agent/SESSION_SECRETS.md` — secret names and session rules.
- `watch/github/README.md` — Watch spec and test-mode proof.
- `agentready/DEPLOY.md`, `agentready/ROADMAP.md` — deploy paths and planned badge.
- `traffic/posts/RELEASE` + `scripts/publish-devto.mjs` — how dev.to publishing works.
- `docs/delivery/*.md`, `delivery/` — delivery kits for sold work.

### 2026-12-18 — Round 17: conversion audit, answer page and owned-channel distribution

Why: the engine looked idle; every paid path was live but the home page did not name the €149/€299/€499 tiers, the Data API Pro plans or MandateScope, and `/llms-full.txt` was a dead link.

Found live on 2026-12-18 (GET, no spend):
- Home `/` and `/de/`: 142 links, none to `/mandatescope/`; no Data API Pro price; the audit aside sat at the bottom. Stripe links for GEO Audit Small/Middle/High, Codered Watch, Data API monthly and yearly all answered HTTP 200 (Stripe Checkout page, no payment made).
- `/llms-full.txt` returned 404 although the build has `migrate/lib/agent-files.mjs`; the module was never called from `migrate/build.mjs`. `llms.txt` did not list MandateScope and linked Watch to the old Cloudflare landing.
- Data API pricing page live: $19/month or $190/year, 10,000 calls a month, 25 domains per compare, full history; the page states the last index scan was 2026-12-11 (167–168 scored of 300).
- Six awesome-list PRs from 12–13 Dec 2026 remain open; no action (no contact with real people).

Changes (commit on main, see the final Round 17 report for SHA):
- `migrate/lib/conversion.mjs`: "Start here" band under the hero on `/` and `/de/` with the free check, €149/€299/€499 audit page, Data API Pro $19/month or $190/year (pricing page + both Stripe links) and MandateScope + answer page; `/tools/` links Data API Pro and MandateScope. Fixed a `$1` replacement-pattern bug that corrupted `$19`/`$190` in the tools offers block.
- New answer page `/mandatescope/ai-agent-purchase-dispute/` ("Who pays when an AI agent buys the wrong thing?"): direct answer, six-rule table, worked €60 cap-split example, real demo output, comparison table, FAQPage + Article + BreadcrumbList JSON-LD, sources and limits. Linked from `/mandatescope/`, home band, `/tools/`, `llms.txt`, `llms-full.txt` and sitemap.
- `migrate/lib/agent-files.mjs` wired in `migrate/build.mjs`: writes `/llms-full.txt` and `/.well-known/mcp/server-card.json`, adds the missing Apify actors and Machine files block to `llms.txt`, points Watch at `/watch/`.
- Root README: MandateScope links and a "What we sell" price table. `mandatescope/README.md`: answer page link.
- dev.to post `2026-12-18-mandatescope-who-pays` cross-posted with canonical to the answer page via the existing `DEVTO_API_KEY` pipeline; tags `abotwrotethis`, no paid links.
- IndexNow re-run for all sitemap URLs after deploy; GitHub repo topics get `mcp-server`, `x402`, `ai-agent-security` if the API call succeeds.
- Checks: local build, `node --test test/site.test.mjs test/inbox.test.mjs` (45/45), `node --test test/traffic-posts.test.mjs`, local smoke (99 URLs), `cd mandatescope && npm test` (110/110).

Still needs Master (see `plans/waiting-on-master.md` rows 11–15): confirm `codered.engine@gmail.com` is read; refresh the Data API index; npm publish; wait on open awesome-list PRs.
