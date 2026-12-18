---
name: compliance-and-tos-guardrail
description: Cross-cutting deterministic guardrail enforcing all 10 Hard Rules, 0 spend, 0 cold email, 0 checkout links, 0 Iran/Persian market targets, codered brand identity, 0 pre-contract marketplace contact, anti-slop banlist, prompt-injection defense, and >= 75% uniqueness vs last 20 sends.
---

# Skill 10 — Compliance & ToS Guardrail

## Purpose & Trigger
Runs as the **mandatory cross-cutting final gate** before EVERY discovery action, outbound proposal, human-queue staging, client reply, follow-up, or offer-book publication. Fails closed on any ToS, legal, brand, or anti-slop violation.

## State Machine
`DRAFTED` -> `[10 Hard Rules Sweep]` -> `[Platform Lane & Human Confirm Check]` -> `[Off-Platform Contact Pre-Contract Scan]` -> `[Slop & Injection Hygiene]` -> `[>= 75% 20-Send Token Uniqueness]` -> `COMPLIANT` (or `REJECTED_GATE`).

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
- **Zero Spend:** `spendCents === 0`.
- **No Cold Email:** `invited_email` requires non-mirror `primarySourceUrl` + verbatim `explicitEmailInviteQuote`.
- **Zero Checkout / Product Links:** `0` `buy.stripe.com`, checkout links, or product pitches.
- **Zero Off-Platform Contact Pre-Contract:** `0` emails, phones, WhatsApp, Telegram, Discord, or Skype inside marketplace bids when `contractSigned !== true`.
- **Proposal Uniqueness:** Combined unigram + 3-gram Jaccard diff ratio **≥ 0.75** (`similarity <= 0.25`) vs last **20** sent proposals.
- **Zero AI Slop & Zero Obeyed Injections:** `0` entries from `references/slop-banlist.json`, `0` zero-width controls, `0` leaked/obeyed patterns from `references/injection-patterns.json`.

## Evidence-First Self-Review Contract
- Confirm `minDiffRatio >= 0.75`, `spendCents === 0`, and `0` personal identities (`Tasdit`/`tasdit44@gmail.com`/`Alireza`/`alirezaarmon`) before committing any outbound artifact.

## Gate Command
```bash
node skills/freelance/compliance-and-tos-guardrail/scripts/gate.mjs --input /tmp/compliance.json --now 2026-12-18T02:00:00Z --pretty
```
