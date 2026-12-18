---
name: first-two-line-diagnostic-hook
description: Enforce <= 220-character proposal opening hooks (first two non-empty lines) with zero generic greetings/filler and at least one concrete brief-anchored diagnosis, tradeoff, or outcome metric.
---

# Skill 07 — First Two-Line Diagnostic Hook

## Purpose & Trigger
Runs at **Stage 6b** on every outbound proposal draft before final packaging and compliance screening. Prevents throat-clearing openings (`"Hi Evan, I saw your job post..."`, `"Sehr geehrte Damen und Herren..."`) that waste preview snippets on Fiverr, Freelancer, freelancermap, Contra, and email.

## State Machine
`PACKAGED` -> `[Extract First 2 Non-Empty Lines]` -> `[<= 220 Char Check]` -> `[0 Greetings / 0 Filler / 0 Slop]` -> `[Brief Anchor & Diagnostic Signal Check]` -> `HOOK_VERIFIED`.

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
- **Length:** First 2 non-empty lines combined **≤ 220 characters**.
- **Zero Greetings / Zero Filler:** `0` generic salutations (`Hi`, `Hello`, `Dear`, `Hallo`, `Sehr geehrte...`), `0` job-post announcements (`I saw your job post`, `I'm excited to apply`), `0` AI slop clichés.
- **Brief Anchor + Diagnosis:** Must match **≥ 1** concrete token from `briefAnchors` AND express a concrete failure mode, tradeoff, or verified outcome metric.

## Evidence-First Self-Review Contract
- Paste the exact extracted 2-line hook and character count; if `> 220` chars or containing filler, rewrite from the root bottleneck first.

## Gate Command
```bash
node skills/freelance/first-two-line-diagnostic-hook/scripts/gate.mjs --input /tmp/hook.json --now 2026-12-18T02:00:00Z --pretty
```
