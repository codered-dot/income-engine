---
name: lead-qualification-and-fit-scoring
description: Deterministically score validated opportunities (pass >= 75/100) and apply hard auto-reject filters for unverified payment, hire rate < 35%, hourly < €25/hr, fixed < 0.7x floor, crowded stale posts, vague specs, restricted markets, and unsellable services.
---

# Skill 02 — Lead Qualification & Fit Scoring

## Purpose & Trigger
Runs at **Stage 2 (`SOURCE_VALIDATED -> QUALIFIED`)** immediately after `tos-safe-job-discovery` succeeds. Converts raw opportunity signals into an auditable 0–100 integer score and enforces non-negotiable reject rules.

## State Machine
`SOURCE_VALIDATED` -> `[Hard Reject Sweep]` -> `[100-Point Deterministic Rubric]` -> `[Score >= 75 Check]` -> `QUALIFIED` (or `REJECTED_GATE`).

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
- **Pass Threshold:** `fitScore >= 75` out of `100`.
- **Hard Auto-Rejects:**
  - `paymentVerified === false` (or `null`/missing on platforms that expose payment status).
  - `hireRatePct < 35` on platforms exposing client hire rate.
  - `budgetType === 'hourly'` with rate `< 2500` cents (`€25/$25/hr`).
  - `budgetType === 'fixed'` with budget `< 0.70 * serviceFloorCents`.
  - `ageHours > 12 && proposalCount > 25` OR `ageHours > 72 && !confirmedStillOpen` OR `ageHours > 168`.
  - Vague spec: `< 15` words OR `0` deliverable + stack clues.
  - Unsellable category (design, marketing copy, paid ads, mobile apps, WP themes, e-commerce, ML, blockchain, bookkeeping, certified translation, login scraping, CAPTCHA bypass, fake reviews, ranking guarantees).
  - Required language outside `en` / `de`.
- **Rubric:** Catalog/Deliverable (30) + Budget/Floor (25) + Buyer Quality (20) + Freshness/Competition (15) + Proof Match (10) = 100.

## Evidence-First Self-Review Contract
- Verify `serviceId` exists in `SERVICE_CATALOG` and matches explicit brief deliverables—never force-fit an unrelated Sheet pitch onto a voice-agent or non-EN/DE role.
- Never inflate missing client telemetry; on portals omitting `paymentVerified`/`hireRate`, explicitly record `platformExposes*: false`.

## Gate Command
```bash
node skills/freelance/lead-qualification-and-fit-scoring/scripts/gate.mjs --input /tmp/qualify.json --now 2026-12-18T02:00:00Z --pretty
```
