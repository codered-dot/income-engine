# Freelance agent — offline Stage 2

Offline pipeline only. It reads saved public jobs, writes a local ledger, scores fit, prices the work, applies caps and policy gates, and drafts proposals for human review. It never logs in, never edits a profile and never sends a message.

## Layout

- `config/platforms.mjs` — per-platform channel rules, daily/weekly/monthly caps and human-confirmation requirements from `plans/freelance-agent-architecture.md`.
- `config/services.mjs` — real services, floors, scope add-ons and keyword lists.
- `lib/ledger.mjs` — JSONL ledger in `state/`: `jobs.jsonl`, `proposals.jsonl`, `actions.jsonl`, `refusals.jsonl`. Jobs are keyed by platform + URL hash; proposals by job. Duplicates are skipped and logged.
- `lib/caps.mjs` — daily/weekly/monthly caps, minimum spacing, platform restriction hard stop. Refusals go to `refusals.jsonl` with the reason.
- `lib/scorer.mjs` — 0-100 fit score. Rejects incomplete, out-of-scope, location-restricted, off-platform, personal-data and creative-video jobs before any proposal.
- `lib/pricer.mjs` — floors from the architecture, scope add-ons, EUR/USD 1:1, conservative FX for GBP/INR/CHF, and a hard refusal below floor.
- `lib/proposal.mjs` — natural first-person proposal generator plus checker (client quote, price, one question, concrete proof, no generic filler, no hype).
- `lib/compliance.mjs` — draft gate and live-send guard. Manual-only platforms get a ready draft for a logged-in human; live send stays blocked unless the platform's approved path and human confirmation exist.
- `lib/delivery.mjs` — delivery queue with `do`, `deliver`, `revise`, `close` phases and a checklist for every service type.
- `lib/rhythm.mjs` — randomised 5-10 minute pass spacing (6-12 passes/hour).
- `run-dry-run.mjs` — runs `data/dry-run-jobs.json` and writes `state/dry-run-report.md`.
- `data/dry-run-jobs.json` — 20 real public jobs collected 2026-12-16 from pages readable without an account.

## Run

```bash
cd freelance/agent
node --test test/*.test.mjs
node run-dry-run.mjs --fresh --now 2026-12-16T03:30:00.000Z
```

The dry run is idempotent: run it again without `--fresh` and existing jobs/proposals are skipped.

## Current dry-run result

20 real jobs seen; 4 proposal drafts (j01, j02, j03, j05), all draft only with `liveSendAllowed: false`; 16 stopped with a reason in `state/refusals.jsonl`. No send action exists.

- Upwork: 3 drafts used, daily cap 3 reached (no more Upwork proposals today).
- Freelancer.com: 1 draft used, daily cap 1 reached; j04 stopped by cap.
- Other platforms: 0 drafts used; rejected jobs stopped at the scorer or the price floor.

## Safety rules

- No browser automation, no cookies, no scrapers on platforms.
- No spend, no paid credits/bids, no profile edits and no outbound send in this stage.
- A live send can only use `assertSendAllowed` after platform approval or human confirmation. Fiverr has no seller proposal API; manual offer only.
- Do not commit real credentials. Stage 2 connections need owner-supplied OAuth/secrets in project settings.
