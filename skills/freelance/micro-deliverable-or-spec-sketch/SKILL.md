---
name: micro-deliverable-or-spec-sketch
description: Require a 3-5 bullet architectural blueprint or <= 15-line code/schema snippet for jobs or quotes >= €1,000 ($1,000) within <= 260 proposal words, with zero placeholders or unprompted multi-tier dumps.
---

# Skill 08 — Micro-Deliverable or Spec Sketch

## Purpose & Trigger
Runs at **Stage 6c** on every outbound proposal. For scopes or budgets **≥ €1,000 ($1,000)** (e.g., Agent-Proof Back Office €1,290), enforces concrete upfront engineering proof via a compact 3–5 step blueprint or ≤15-line snippet while keeping total proposal length ≤ 260 words.

## State Machine
`HOOK_VERIFIED` -> `[Check >= €1,000 / $1,000 Threshold]` -> `[Validate 3-5 Bullet Blueprint or <= 15-Line Snippet]` -> `[Word Budget <= 260 & 0 Placeholders]` -> `SKETCH_VERIFIED`.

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
- **Mandatory Threshold:** Required whenever `max(quotedCents, jobBudgetCents) >= 100000` (`€1,000` / `$1,000`).
- **Blueprint Bounds:** `3 <= bullets <= 5` concrete implementation steps (each ≥ 15 chars), OR
- **Snippet Bounds:** Fenced code/schema block `1 <= lines <= 15`.
- **Total Word Budget:** Full proposal **`<= 260` words**.
- **Zero Placeholders / Multi-Tier Dumps:** Zero unfinished placeholder markers, stub comments, or ellipsis omissions; zero multi-tier upsell menus.

## Evidence-First Self-Review Contract
- Confirm any `>= €1,000` proposal contains an actionable 3–5 bullet blueprint or ≤15-line snippet specific to the client's stack, leaving total words ≤260.

## Gate Command
```bash
node skills/freelance/micro-deliverable-or-spec-sketch/scripts/gate.mjs --input /tmp/sketch.json --now 2026-12-18T02:00:00Z --pretty
```
