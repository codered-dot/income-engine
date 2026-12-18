---
name: pipeline-and-contract-tracker
description: Enforce evidence-backed deal stage transitions from DISCOVERED to PAID using integer minor units (EUR cents), forbidding skipped stages, synthetic test pollution, or revenue recognition prior to verified settlement proof.
---

# Skill 13 — Pipeline & Contract Tracker

## Purpose & Trigger
Runs at **Stage 9 (`ANY_STAGE -> NEXT_STAGE`)** before writing updates to `freelance/ledger.json`. Ensures zero revenue inflation, zero unverified stage jumps, and strict integer-cent arithmetic from discovery through paid settlement.

## State Machine
`DISCOVERED -> SOURCE_VALIDATED -> QUALIFIED -> DECONSTRUCTED -> SCOPED_AND_PRICED -> DRAFTED -> COMPLIANT -> [QUEUED_FOR_HUMAN ->] SENT -> FOLLOWED_UP -> REPLIED -> SCOPING -> CONTRACTED -> DELIVERED -> PAID`
(Terminal exits from active states: `REJECTED_GATE`, `EXPIRED_NO_REPLY`, `CLOSED_LOST`, `DISPUTED_OR_REFUNDED`).

## Hard Rules (Verbatim — Never Break)
1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.
2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.
3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.
4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.
5. No Iranian/Persian market. English-speaking and European markets only.
6. codered usernames only, from "codered". Never Master's real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.
7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.
8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.
9. No new accounts, no new spend, no new platform without Master.
10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal.

## Measurable Bars
- **Integer Cents Only:** `quotedCents`, `contractedCents`, `settledNetCents`, `revenueEurCentsBefore`, `revenueEurCentsAfter` MUST be integers (`0` floats).
- **Mandatory Stage Proof (`references/stage-contracts.json`):**
  - `SENT`: `sentAt`, `messageSha256`, `platformConfirmRef`.
  - `CONTRACTED`: `contractId`, `contractedCents > 0`, `platformOrderOrSignedRef`; `revenueEurCentsAfter === revenueEurCentsBefore`.
  - `DELIVERED`: `contractId`, `deliveryArtifactUrlOrHash`, `deliveredAt`, `testsPassedCount >= 1`; `revenueEurCentsAfter === revenueEurCentsBefore`.
  - `PAID`: `contractId`, `deliveryArtifactUrlOrHash`, `paymentSettledAt`, `settlementRef`, `settledNetCents > 0`, AND `revenueEurCentsAfter === revenueEurCentsBefore + settledNetCents`.

## Evidence-First Self-Review Contract
- Confirm no deal increments `revenueEurCents` on `SENT`, `CONTRACTED`, or `DELIVERED`—revenue moves ONLY upon verified `PAID` settlement reference.

## Gate Command
```bash
node skills/freelance/pipeline-and-contract-tracker/scripts/gate.mjs --input /tmp/pipeline.json --now 2026-12-18T02:00:00Z --pretty
```
