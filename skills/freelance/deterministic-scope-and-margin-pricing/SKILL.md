---
name: deterministic-scope-and-margin-pricing
description: Enforce Codered EUR canonical service floors, integer-cent margin math (1.25x risk buffer, >= €65/hr effective net hourly after platform fees), Fiverr fee-adjusted pricing ($150 min; $320/$760/$1,420 flagship), <= 4 milestones summing to 100%, and >= 2 out-of-scope exclusions.
---

# Skill 05 — Deterministic Scope & Margin Pricing

## Purpose & Trigger
Runs at **Stage 5 (`PROOF_MATCHED -> SCOPED_AND_PRICED`)** before any proposal, inbound gig tier, or Phase 2 change order is drafted. Anchors every quote in integer minor units (cents) against `references/service-catalog.json`.

## State Machine
`PROOF_MATCHED` -> `[Catalog Floor Lookup]` -> `[1.25x Risk Buffer & Fee-Net Hourly >= €65]` -> `[Milestones <= 4 & Sum 100%]` -> `[Exclusions >= 2]` -> `SCOPED_AND_PRICED` (or `REJECTED_GATE`).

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
- **Integer Cents:** Every price/milestone operates strictly in integer cents (`€1 = 100`).
- **Service Floors:** Must meet or exceed canonical EUR floor in `references/service-catalog.json` (plus `tech_writing_en_de` €0.12/word over 1,200 words).
- **Risk-Buffered Formula:** `baseCents = estimatedHours * max(6500, requestedHourlyCents)`; `riskBuffered = ceil500(baseCents * 1.25)`; `quotedCents >= max(floorCents, riskBuffered)`.
- **Effective Net Hourly:** `(quotedCents * (1 - feePct)) / estimatedHours >= 6500` (`€65.00/hr` net after Fiverr 20% or Freelancer 10% fees).
- **Fiverr Surface Policy:** Non-flagship gigs `>= 15000` USD cents ($150 listed / $120 net); flagship Agent-Proof Sheet mapping exact `$320 / $760 / $1,420`.
- **Milestones & Exclusions:** `1..4` milestones summing to `100%` and `quotedCents`; `>= 2` concrete `outOfScope` items.

## Evidence-First Self-Review Contract
- Show `floorCents`, `riskBufferedCents`, `effectiveHourlyNetCents`, and milestone sum check before writing any price in text.
- Never discount below catalog floor or omit platform fee math on Fiverr.

## Gate Command
```bash
node skills/freelance/deterministic-scope-and-margin-pricing/scripts/gate.mjs --input /tmp/pricing.json --now 2026-12-18T02:00:00Z --pretty
```
