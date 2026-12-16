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
- `run-live.mjs` — Stage 3 pass: fetch, dedupe, score, price, gate, cap, draft, write `data/proposals/today.json` and `data/proposals/last-run.json`.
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
| remoteok | 100 | 97 | 1 |
| himalayas | 20 | 20 | 0 |
| workingnomads | 40 | 38 | 0 |
| weworkremotely | 99 | 79 | 0 |
| berlinstartupjobs | 12 | 10 | 0 |

Outputs: `data/proposals/today.json` (drafts + counts, committed) and `data/proposals/last-run.json` (local run summary without proposal text). Runtime cache and JSONL ledgers stay in `state/live/` and are not committed.

## Safety rules

- No browser automation, no cookies, no scrapers on platforms. Only public feeds/APIs and public pages readable without an account.
- No spend, no paid credits/bids, no profile edits and no outbound send in this stage.
- No Arbeitnow API (its terms require a paid arrangement for commercial use).
- A live send can only use `assertSendAllowed` after platform approval or human confirmation. Public feed drafts never call it.
- Do not commit real credentials or customer data.
