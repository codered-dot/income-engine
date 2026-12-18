---
name: reply-triage-and-scope-defense
description: Classify client replies, enforce < 15 min draft SLA when live connectors are healthy (failing closed when cookie/IMAP connectors are dead or attestation-only), refuse illegal asks, and defend margin with Phase 2 change-order math (1.25x buffer, exact +EUR/+days, zero free scope).
---

# Skill 11 — Reply Triage & Scope Defense

## Purpose & Trigger
Runs at **Stage 7 (`SENT / FOLLOWED_UP -> REPLIED -> SCOPING`)** on every reply check and incoming message draft. Prevents silent SLA blind spots when cookies/IMAP are broken and prevents margin erosion from unquoted scope creep.

## State Machine
`REPLY_POLL` -> `[Connector & Unknown State Check]` -> `[< 15m SLA Verification]` -> `[Intent Classification]` -> `[Illegal Refusal or 1.25x Change-Order Math]` -> `REPLY_DRAFT_READY` (or `HUMAN_ACTION_REQUIRED`).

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
- **Fail-Closed Unknown / Dead Connector:** `replyStatus` containing `'unknown'` (`unknown_session_dead`) or `liveConnectorActive !== true` (missing `GMAIL_APP_PASSWORD` or spent `FREELANCERMAP_COOKIE`) halts immediately.
- **Draft SLA:** `draftCreatedAt - replyDetectedAt <= 15` minutes (6–12 cron passes/hr when connector live).
- **Zero Free Scope Absorption:** On `SCOPE_EXPANSION`, `freeAbsorbedHours === 0`; `addedHours >= 1`; `addedCents >= max(9500, ceil500(addedHours * quotedHourlyCents * 1.25))`; `addedDays >= max(1, ceil(addedHours / 4))`; draft offers **Option A** (original delivery + Phase 2 cost/days) & **Option B** (combined scope).
- **Floor Protection:** `PRICE_HAGGLE` cannot discount below `serviceFloorCents` unless scope shrinks proportionally.

## Evidence-First Self-Review Contract
- Never claim `< 15m` SLA compliance if `liveConnectorActive` is false or `FREELANCERMAP_COOKIE` is dead; log exact connector state and halt.

## Gate Command
```bash
node skills/freelance/reply-triage-and-scope-defense/scripts/gate.mjs --input /tmp/reply.json --now 2026-12-18T02:00:00Z --pretty
```
