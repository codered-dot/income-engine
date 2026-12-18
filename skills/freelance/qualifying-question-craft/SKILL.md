---
name: qualifying-question-craft
description: Require 1 to 2 sharp non-yes/no technical or scope-fork closing questions at the end of every outbound proposal and forbid call-booking closers ("hop on a call", Calendly, Zoom requests).
---

# Skill 09 — Qualifying Question Craft

## Purpose & Trigger
Runs at **Stage 6d** as the final copy-craft check before `compliance-and-tos-guardrail`. Ensures every proposal ends with 1–2 concrete technical or scope questions that surface true buyer constraints without begging for calls or dropping lazy yes/no pleasantries.

## State Machine
`SKETCH_VERIFIED` -> `[Scan Call Closers]` -> `[Extract Trailing Questions]` -> `[Count 1..2 Check]` -> `[Non-Yes/No Technical Fork Check]` -> `QUESTIONS_VERIFIED`.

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
- **Count:** `1 <= questions.length <= 2` questions.
- **Position:** Questions must appear in the closing half (trailing 45% of text).
- **Non-Yes/No Craft:** Must open with an interrogative (`Which`, `What`, `How`, `Where`, `Welch*`, `Wie`, `Was`) OR present a concrete architectural `X or Y` / `X oder Y` alternative fork.
- **Zero Call Closers:** Reject `"hop on a call"`, `"quick call"`, `"Calendly"`, `"schedule a Zoom"`, `"Telefonat vereinbaren"`, etc.

## Evidence-First Self-Review Contract
- Confirm each closing question resolves a real scoping fork (write path, data volume, credential model, schema version)—never `"Does this work for you?"`.

## Gate Command
```bash
node skills/freelance/qualifying-question-craft/scripts/gate.mjs --input /tmp/questions.json --now 2026-12-18T02:00:00Z --pretty
```
