---
name: tos-safe-job-discovery
description: Validate primary-source job discovery, platform ToS lanes, 7-day rule freshness, session health, quota caps, restricted markets, and 30-day dedupe across Fiverr, Freelancer, freelancermap, Contra, Hubstaff Talent, and explicitly invited email ads.
---

# Skill 01 — ToS-Safe Job Discovery

## Purpose & Trigger
Runs at **Stage 1 (`DISCOVERED -> SOURCE_VALIDATED`)** for every candidate opportunity before qualification or drafting. Blocks mirror-only guesses, uninvited cold email, expired platform sessions, stale rulebooks, disabled platforms (Upwork), and spend-gated bids (Freelancer $20 deposit).

## State Machine
`DISCOVERED` -> `[Channel & Lane Check]` -> `[Rule Freshness <= 168h]` -> `[Primary Source & Invite Check]` -> `[Session / Attestation Health]` -> `[Ad Age & Market]` -> `[Quota & 30d Dedupe]` -> `SOURCE_VALIDATED` (or fail closed -> `REJECTED_GATE` / `HUMAN_ACTION_REQUIRED`).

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
- **Primary Source:** `primarySourceUrl` must be valid `https://`, distinct from mirror aggregators (`agentopsboard.com`, etc.), read within **≤ 24h**.
- **Invited Email:** `explicitEmailInviteQuote` (≥ 10 chars verbatim from `primarySourceUrl`) + non-expired IMAP/attestation required.
- **Rule Freshness:** `ruleCheckedAt` age **≤ 168h (7 days)**.
- **Ad Freshness & Crowding:** Reject if `ageHours > 12 && proposalCount > 25`, or `ageHours > 72 && !confirmedStillOpen`, or `ageHours > 168`.
- **Platform Routing & Quotas:** `freelancermap` (1/d, 3/w, 10/m, live cookie checked ≤ 6h), `contra` (5/d MCP draft only; requires verified handle), `fiverr` (human gig/reply ≥ 60m cooldown, 1/d), `hubstaff_talent` (human queue 1/d), `freelancer` (automated blocked; $20 deposit blocked), `upwork` (disabled), `invited_email` (3/d, 10/w).
- **Language / Market:** `en` or `de` only; 0 Iran/Persian signals; 0 bot/bypass requests; 0 spend; 0 duplicate normalized keys.

## Evidence-First Self-Review Contract
- Never approve a job sourced only from an aggregator mirror; paste exact `primarySourceUrl`, `primarySourceReadAt`, and (for email) verbatim `explicitEmailInviteQuote`.
- Never override a stale cookie (`FREELANCERMAP_COOKIE`) or expiring Gmail attestation; fail closed immediately.

## Gate Command
```bash
node skills/freelance/tos-safe-job-discovery/scripts/gate.mjs --input /tmp/discovery.json --now 2026-12-18T02:00:00Z --pretty
```
