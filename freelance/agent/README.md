# Freelance agent — Stage 7 tiers, local currency and conversion

Reads legal job feeds, dedupes against the ledger, scores fit, prices the work in the listing currency, applies caps and drafts proposals for human review. The optional logged-in freelancermap.de project search uses the owner's own session cookie from the `FREELANCERMAP_COOKIE` secret. The agent never logs in, never bids, never sends a message. The human step is `/inbox/`: a static page that reads `data/proposals/today.json`; a person copies the draft and sends it from the job link.

## Layout

- `config/platforms.mjs` — Stage 1 platform rules plus generated entries for every live source. All live sources are manual-only drafts.
- `config/sources.mjs` — 14 legal sources, each with a request budget, cache TTL, attribution/terms note and daily/weekly draft cap. `freelancermap` uses the logged-in project search when `FREELANCERMAP_COOKIE` is set and falls back to the public page without it. Upwork stays out: no legal login-free route.
- `config/services.mjs` — 13 services, each with three tiers: small at the floor, middle around €299 (two deliverables or audit plus fixes) and high around €499 (audit, fixes and 30 days of monitoring or a second language version). Tier fields carry scope, delivery days and neutral upsell sentences in English and German.
- `lib/ledger.mjs` — JSONL ledger in `state/`: `jobs.jsonl`, `proposals.jsonl`, `actions.jsonl`, `refusals.jsonl`. Dedupe checks URL, content hash and title against the live ledger and the Stage 2 seed ledger.
- `lib/live-ingest.mjs` — adapters + parsers for Freelancer public RSS, freelancermap project search and detail budgets, Arbeitnow, Hacker News Who is hiring, Remotive, Jobicy, Remote OK, Himalayas, Working Nomads, We Work Remotely, Berlin Startup Jobs, PeoplePerHour public, Twine and Contra. Each response is cached raw under `state/live/cache/`.
- `lib/caps.mjs` — daily/weekly/monthly caps, minimum spacing, platform restriction hard stop. Refusals go to `refusals.jsonl` with the reason.
- `lib/rhythm.mjs` — randomised 5-10 minute pass spacing (6-12 passes/hour).
- `lib/scorer.mjs` — 0-100 fit score. Rejects incomplete, out-of-scope, full-time employment, location-restricted, off-platform, personal-data and creative-video jobs before any proposal.
- `lib/pricer.mjs` — picks the highest tier that fits the client's stated budget and never quotes above it. Currency follows the listing: GBP for PeoplePerHour, EUR for freelancermap and German jobs, USD for Freelancer. Amounts round to human numbers and store the euro value `amountEur`. EUR/USD 1:1; conservative FX for GBP and other currencies.
- `lib/proposal.mjs` — natural first-person proposal generator plus checker: tier scope, one clear question, concrete proof, exact price, no generic filler, no pressure language, and a final neutral sentence naming the next tier by what it delivers.
- `lib/compliance.mjs` — draft gate and live-send guard. Public feed drafts are manual-only and never sent by code.
- `lib/delivery.mjs` — delivery queue with `do`, `deliver`, `revise`, `close` phases and a checklist for every service type. `docs/delivery/*.md` holds the real scope, delivery steps and time for all three tiers per service.
- `run-live.mjs` — fetch, dedupe, quality gate, score, price, gate, cap, draft; reserves the best candidate per tier, prefers one German listing when a board posts the same role twice, archives the old `today.json`, writes `data/proposals/today.json` and the run summary.
- `cli.mjs` — outcome CLI: `mark <draftId> new|sent|replied|won|lost <note>` appends a timestamped mark and rebuilds the outcome summary and digest in `today.json`.
- `lib/outcomes.mjs` — `new`, `sent`, `replied`, `won`, `lost` counts, win rate (`won / (won + lost)`), revenue won in euro, pipeline value, average price and by-source/service breakdowns.
- `lib/digest.mjs` — top-of-inbox digest: date, jobs seen, drafts ready, waiting on me, sent/replied/won counts, win rate, revenue won in euro, best draft with its euro equivalent and the reason it was picked.
- `lib/archive.mjs` — keeps the previous `today.json` as `data/proposals/archive/YYYY-MM-DD.json`.
- `lib/draft-policy.mjs` — sorts candidates best-scored first and enforces the hard cap of 5 drafts per UTC day across all sources.
- `run-dry-run.mjs` — Stage 2 dry run on `data/dry-run-jobs.json`.
- `data/dry-run-jobs.json` — 20 real public jobs collected 2026-12-16.

## Live run

```bash
cd freelance/agent
node run-live.mjs --now 2026-12-16T08:16:37.000Z
```

- Per-source request budgets are enforced before each fetch and again per day from `actions.jsonl`.
- Raw responses are cached for the source TTL (30-60 minutes); a cache hit does not spend the request budget.
- One pass uses a fresh random delay of 5-10 minutes and stores `nextPassAt`. A second pass before `nextPassAt` is refused with `rhythm_wait` unless `--force-rhythm` is passed.
- A lead is skipped if the URL, content hash or normalized title/company is already in the ledger, including the Stage 2 `state/` ledger (`--seed-dir state`, use `--no-seed` to turn this off).
- A draft is refused if the scorer rejects it, the budget is below the price floor, the draft gate blocks it, the source daily/weekly cap is reached, or the proposal checker fails.
- The run exits 0 only when at least 200 fresh jobs were added and `today.json` was written.

## Stage 7 live run result

Run: 2026-12-16T08:16:37.000Z. Sources: 14 active, 0 dropped, 0 dead. Seen: 1,745. Fresh jobs: 1,680. Eligible: 21. Drafts: 5.

| ID | Source | Language | Tier | Price | EUR value | Title |
| --- | --- | --- | --- | ---: | ---: | --- |
| D01 | freelancer_rss | en | high | $499 USD | €499 | Creative Blazor Portfolio Website Design for a Software Developer |
| D02 | freelancer_rss | en | small | $149 USD | €149 | FlowPilot AI - SaaS Booking & Business Automation Platform |
| D03 | peopleperhour_public | en | small | £130 GBP | €149.50 | Create software to bill calls from monthly call data records |
| D04 | arbeitnow | de | middle | €299 EUR | €299 | GEO & AI Search Consultant (f/m/d) deutschsprachig |
| D05 | arbeitnow | en | small | €149 EUR | €149 | SEO Specialist |

- `freelancermap` ran with the owner's session: 21 projects fetched, 21 fresh, 0 eligible, 0 drafted, 0 errors. Detail budgets are parsed from the `ProjectShow` JSON.
- Conversion test on a temporary copy: D01 `sent`, D02 `replied`, D03 `lost`, D04 `won`, D05 left `new`. Digest: sent 1, replied 1, won 1, lost 1, win rate 50%, revenue won €299 EUR, waiting on me 2. `/inbox/` rendered one chip per status (`new`, `sent`, `replied`, `won`, `lost`) and the revenue tile.
- Untouched live data keeps every draft at `new`; test marks are never committed.

## Outcome CLI

```bash
node freelance/agent/cli.mjs mark D01 sent "sent from the job page"
node freelance/agent/cli.mjs mark D01 replied "client replied"
node freelance/agent/cli.mjs mark D01 won "paid fixed price"
node freelance/agent/cli.mjs mark D02 lost "no answer"
node freelance/agent/cli.mjs mark D02 new "reset to new"
```

Use `--proposals <file> --state-dir <dir> --now <ISO>` to test on a copy without touching the committed JSON. The `/inbox/` page reads only committed JSON and shows each draft's status chip, the sent/replied/won counts, win rate and revenue won in euro.

## Safety rules

- No new accounts, no paid APIs, no bids, no profile edits and no outbound send in this stage.
- `FREELANCERMAP_COOKIE` carries the owner's own freelancermap session only through a GitHub secret; it is never committed. Without the secret the source falls back to the public page.
- Other sources use public feeds/APIs and public pages readable without an account. Sources with no legal login-free route stay out with a reason (Upwork).
- Do not commit real credentials or customer data.
