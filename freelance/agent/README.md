# Freelance agent — Stage 3 live ingestion and drafts

Reads public job feeds without an account, dedupes against the ledger, scores fit, prices the work, applies caps and a randomised pass rhythm, and drafts proposals for human review. It never logs in, never edits a profile and never sends a message. The human step is `/inbox/`: a static page that reads `data/proposals/today.json`; a person copies the draft and sends it from the job link.

## Layout

- `config/platforms.mjs` — Stage 1 platform rules plus generated entries for every live source. All live sources are manual-only drafts.
- `config/sources.mjs` — nine legal public sources, each with a request budget, cache TTL, attribution/terms note and daily/weekly draft cap.
- `config/services.mjs` — real services, floors, scope add-ons and keyword lists.
- `lib/ledger.mjs` — JSONL ledger in `state/`: `jobs.jsonl`, `proposals.jsonl`, `actions.jsonl`, `refusals.jsonl`. Dedupe checks URL, content hash and title against the live ledger and the Stage 2 seed ledger.
- `lib/live-ingest.mjs` — adapters + parsers for Freelancer public RSS, Hacker News Who is hiring (Algolia API), Remotive, Jobicy, Remote OK, Himalayas, Working Nomads, We Work Remotely RSS and Berlin Startup Jobs RSS. Each response is cached raw under `state/live/cache/`.
- `lib/caps.mjs` — daily/weekly/monthly caps, minimum spacing, platform restriction hard stop. Refusals go to `refusals.jsonl` with the reason.
- `lib/rhythm.mjs` — randomised 5-10 minute pass spacing (6-12 passes/hour).
- `lib/scorer.mjs` — 0-100 fit score. Rejects incomplete, out-of-scope, full-time employment, location-restricted, off-platform, personal-data and creative-video jobs before any proposal.
- `lib/pricer.mjs` — floors from the architecture, scope add-ons, EUR/USD 1:1, conservative FX for GBP/INR/CHF/CAD/AUD, and a hard refusal below floor.
- `lib/proposal.mjs` — natural first-person proposal generator plus checker (client quote, price, one question, concrete proof, no generic filler, no hype).
- `lib/compliance.mjs` — draft gate and live-send guard. Public feed drafts are manual-only and never sent by code.
- `lib/delivery.mjs` — delivery queue with `do`, `deliver`, `revise`, `close` phases and a checklist for every service type.
- `run-live.mjs` — Stage 3 pass plus Stage 4 autopilot: fetch, dedupe, quality gate, score, price, gate, cap, draft, archive the old `today.json`, write `data/proposals/today.json` and `data/proposals/last-run.json`.
- `cli.mjs` — local outcome CLI: `mark <draftId> sent|won|lost <note>` appends a timestamped mark to the ledger and updates the outcome summary in `today.json`.
- `lib/outcomes.mjs` — sent, won, lost, win rate and average price summary, overall and by source/service.
- `lib/digest.mjs` — top-of-inbox digest: date, jobs seen, drafts ready, waiting on me, best draft and the reason it was picked.
- `lib/archive.mjs` — keeps the previous `today.json` as `data/proposals/archive/YYYY-MM-DD.json`.
- `lib/draft-policy.mjs` — sorts candidates best-scored first and enforces the hard cap of 5 drafts per UTC day across all sources.
- `run-dry-run.mjs` — Stage 2 dry run on `data/dry-run-jobs.json`.
- `data/dry-run-jobs.json` — 20 real public jobs collected 2026-12-16.

## Live run

```bash
cd freelance/agent
node run-live.mjs --now 2026-12-16T04:00:00.000Z
```

- Per-source request budgets are enforced before each fetch and again per day from `actions.jsonl`.
- Raw responses are cached for the source TTL (30-60 minutes); a cache hit does not spend the request budget.
- One pass uses a fresh random delay of 5-10 minutes and stores `nextPassAt`. A second pass before `nextPassAt` is refused with `rhythm_wait` unless `--force-rhythm` is passed.
- A lead is skipped if the URL, content hash or normalized title/company is already in the ledger, including the Stage 2 `state/` ledger (`--seed-dir state`, use `--no-seed` to turn this off).
- A draft is refused if the scorer rejects it, the budget is below the price floor, the draft gate blocks it, the source daily/weekly cap is reached, or the proposal checker fails.
- The run exits 0 only when at least 200 fresh jobs were added and `today.json` was written.

## Stage 3 live run result

Run date: 2026-12-16. Sources: 9. Raw items: 1,163. Unique seen: 997. Fresh jobs added: 958. Ledger duplicates: 16. Stale refused: 23. Drafts: 3.

| Source | Seen | Fresh added | Drafts |
| --- | ---: | ---: | ---: |
| freelancer_rss | 385 | 374 | 2 |
| hn_who_is_hiring | 230 | 230 | 0 |
| remotive | 11 | 11 | 0 |
| jobicy | 100 | 99 | 0 |
| remoteok | 100 | 97 | 0 |
| himalayas | 20 | 20 | 0 |
| workingnomads | 40 | 38 | 0 |
| weworkremotely | 99 | 79 | 0 |
| berlinstartupjobs | 12 | 10 | 0 |

Outputs: `data/proposals/today.json` (drafts + counts, committed) and `data/proposals/last-run.json` (local run summary without proposal text). Runtime cache and JSONL ledgers stay in `state/live/`.

## Stage 4 autopilot

`.github/workflows/freelance-inbox.yml` runs every 4 hours with a 0-35 minute random wait (every gap stays below 6 hours). It restores `state/live/cache` with `actions/cache@v4`, runs the agent tests, runs `run-live.mjs --autopilot`, archives the previous `today.json` under `data/proposals/archive/YYYY-MM-DD.json`, commits `today.json`, the archive and `state/live/*.jsonl`, then dispatches the existing `pages.yml` workflow with the built-in `GITHUB_TOKEN`. No new secret, account or paid API is needed. The raw cache is kept between runs by the Actions cache; the ledger is committed.

Quality rules in the generator: a draft is killed if the job is older than 36 hours or closed, if it mentions our tooling names or internal file names in prose, if it has no exact client quote, if it does not end with exactly one question, or if any price is below the service floor. Public proof URLs are allowed. At most 5 drafts per UTC day are kept across all sources, best-scored first; per-source caps still apply.

`today.json` includes a `digest` object (date, jobs seen, drafts ready, waiting on me, best draft and reason) and an `outcomes` summary (sent, won, lost, win rate, average price, by source and by service). The `/inbox/` page reads only that committed JSON and shows the digest at the top.

Local outcome CLI:

```bash
node freelance/agent/cli.mjs mark D01 sent "sent from the job page"
node freelance/agent/cli.mjs mark D01 won "paid fixed price"
```

Use `--proposals <file> --state-dir <dir> --now <ISO>` to test on a copy without touching the committed JSON. `winRate` is `won / (won + lost)` and `averagePrice` is the average EUR price of won drafts.

## Safety rules

- No browser automation, no cookies, no scrapers on platforms. Only public feeds/APIs and public pages readable without an account.
- No spend, no paid credits/bids, no profile edits and no outbound send in this stage.
- No Arbeitnow API (its terms require a paid arrangement for commercial use).
- A live send can only use `assertSendAllowed` after platform approval or human confirmation. Public feed drafts never call it.
- Do not commit real credentials or customer data.
