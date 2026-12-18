---
name: platform-and-gig-offer-packaging
description: Enforce single-offer plain-text outbound proposal packaging (<= 260 words, <= 3 lines per paragraph, 0 multi-tier dumps, 0 checkout links) and canonical 3-tier inbound Offer Book matrices (1/2/2 revisions, Fiverr >= $150 & $320/$760/$1,420 flagship mapping).
---

# Skill 06 — Platform & Gig Offer Packaging

## Purpose & Trigger
Runs in **both** lanes:
1. **`outbound_proposal` (Stage 6a):** Before sending/queuing any proposal—prevents walls of text (`>3` lines/para), bloated bids (`>260w`), Markdown/HTML clutter, and D05/E01-style multi-tier price dumps or checkout links.
2. **`inbound_offer` (Offer Book / Gig Guard):** Before updating Fiverr gigs, Contra service offers, Hubstaff profiles, or static offer pages (`references/offer-book.json`).

## State Machine
`SCOPED_AND_PRICED` -> `[Mode Dispatch: outbound_proposal | inbound_offer]` -> `[Word / Line / Format Check or 3-Tier Matrix / Revision / Surface Floor Check]` -> `PACKAGED` (or `REJECTED_GATE`).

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
- **Outbound Proposals:** `60 <= words <= 260`; `<= 3` lines per paragraph; plain text (no `**bold**`, headings, or HTML tags); single scoped price (no multi-tier dump or upsell menu); zero checkout links; screening token retained if supplied.
- **Inbound 3-Tier Offer Matrix:** Exactly 3 monotonically escalating tiers (`Rescue/Starter`, `Core/Standard`, `Back Office/Complete`); canonical revision caps **`1` (Tier 1), `2` (Tier 2), `2` (Tier 3)**; `>= 2` exclusions; zero ranking/AI-citation guarantees; Fiverr gigs `>= $150` listed (`$320/$760/$1,420` for `agent_proof_sheet`).

## Evidence-First Self-Review Contract
- Confirm outbound drafts pitch ONE clear offer and NEVER append Stripe checkout links (`buy.stripe.com`).
- Confirm Core inbound offers carry **2 included revisions** aligned across Offer Book and surface copy.

## Gate Command
```bash
node skills/freelance/platform-and-gig-offer-packaging/scripts/gate.mjs --input /tmp/package.json --now 2026-12-18T02:00:00Z --pretty
```
