---
name: verified-proof-matching
description: Enforce canonical proof-index attribution (1-2 real items, tag match >= 0.80, permanent host allowlist, zero invented metrics) and codered-only brand identity rules across proposals and profile assets.
---

# Skill 04 — Verified Proof Matching & Brand Identity

## Purpose & Trigger
Runs at **Stage 4 (`DECONSTRUCTED -> PROOF_MATCHED`)** and whenever updating profile proof assets. Guarantees every cited URL, repository, test count, or case-study metric exists in `references/proof-index.json`, uses permanent hosting, matches ≥ 80% of brief tags, and preserves `codered` identity.

## State Machine
`DECONSTRUCTED` -> `[1-2 Index Entries Check]` -> `[Tag Overlap >= 0.80]` -> `[Language Compatibility]` -> `[Permanent Host & No Ephemeral Links]` -> `[Zero Invented Metrics]` -> `[Brand Identity Audit]` -> `PROOF_MATCHED`.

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
- **Proof Count:** `1 <= selectedProofIds.length <= 2` valid entries from `references/proof-index.json`.
- **Tag Overlap:** At least one selected item matches **≥ 0.80** of `briefTags`.
- **Standalone Root Ban:** `proof_income_engine_site` (`codered-dot.github.io/income-engine/`) cannot be used as the sole proof item without a concrete vertical artifact.
- **Host Allowlist:** Permanent hosts (`github.com`, `codered-dot.github.io`, `apify.com`, `dev.to`) ONLY; ephemeral hosts (`pomf2.lain.la`, `catbox.moe`, `tmpfiles.org`, URL shorteners) strictly rejected.
- **Metric Integrity:** Numeric claims (`X/100`, `N passing tests`, `N clients`, `N years`) must match verified strings inside `verifiedMetrics`.
- **Brand Identity:** `codered` only on outbound signatures/senders (`codered.engine@gmail.com`); zero `Tasdit`, `tasdit44@gmail.com`, `alirezaarmon`, or `Alireza` outside recorded Fiverr/LinkedIn profile exceptions.

## Evidence-First Self-Review Contract
- Confirm every URL pasted into `draftText` matches `references/proof-index.json` byte for byte.
- Never claim dev.to reactions, non-existent client counts, or unverified audit scores (e.g., `91,4/100` on temporary PDFs).

## Gate Command
```bash
node skills/freelance/verified-proof-matching/scripts/gate.mjs --input /tmp/proof.json --now 2026-12-18T02:00:00Z --pretty
```
