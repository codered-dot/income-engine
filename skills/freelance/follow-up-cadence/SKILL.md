---
name: follow-up-cadence
description: Enforce strict freelance follow-up governance (72h minimum wait, 14d max window, max 1 follow-up, strict same-thread/conversation continuity, <= 30m fresh pre-check, finality-promise lock, <= 180 words, zero guilt-trip phrasing).
---

# Skill 12 — Follow-Up Cadence

## Purpose & Trigger
Runs at **Stage 8 (`SENT -> FOLLOWED_UP`)** before generating or sending any follow-up on email (`invited_email`) or platform threads (`freelancermap`, etc.). Eliminates bursty 2-hour follow-ups, split threads, broken `"no follow-up"` promises, and blind sends when reply checks are stale or dead.

## State Machine
`SENT_AWAITING` -> `[Pre-Check <= 30m & Stop Conditions]` -> `[Count < 1 & Finality Lock]` -> `[72h <= Elapsed <= 336h]` -> `[Same Thread / Conversation ID]` -> `[Brand & Copy <= 180w]` -> `FOLLOWUP_COMPLIANT`.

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
- **Timing Window:** `72h <= (now - originalSentAt) <= 336h` (3 to 14 days).
- **Max Follow-Ups:** `existingFollowUpsCount === 0` (hard cap **1** follow-up total unless client invites further replies).
- **Same-Thread Continuity:** Email requires `threadId === originalThreadId` AND `inReplyToMessageId === originalMessageId`; platform requires matching `conversationId`.
- **Finality Promise Lock:** Any finality promise in `originalText` (`"no follow-up"`, `"will not follow up"`, `"kein weiteres Nachfassen"`) permanently locks follow-ups to `0`.
- **Pre-Check Freshness:** `preSendCheck.checkedAt` **≤ 30 minutes** before send, with `replied === false`, `replyStatusUnknown === false`, `jobClosed === false`, `doNotContact === false`.
- **Copy Discipline:** `20 <= words <= 180`; `0` guilt phrases (`"just bumping"`, `"circling back"`, `"checking if you saw"`); `0` checkout links; `codered` sender identity.

## Evidence-First Self-Review Contract
- Paste `elapsedHours`, `threadId === originalThreadId`, `preSendCheck.checkedAt`, and confirm zero finality promises before sending any follow-up.

## Gate Command
```bash
node skills/freelance/follow-up-cadence/scripts/gate.mjs --input /tmp/followup.json --now 2026-12-18T02:00:00Z --pretty
```
