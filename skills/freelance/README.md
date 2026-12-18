# Codered Freelance Skill Suite (`skills/freelance/`)

Deterministic, fail-closed qualification, pricing, craft, compliance, reply-triage, follow-up, and contract-tracking gates for **RAIL-Q2** (`codered-dot/income-engine`).

## Canonical Policy Authority
Because `plans/freelance-agent-super.md` and `plans/three-subagents.md` do not exist on `main` (HTTP 404), canonical rail governance rests on `plans/freelance-agent-architecture.md`, `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md`, `plans/AI-STUDIO-ADVICE-2026-12-17.md`, `plans/SKILLS-LAW.md`, and this suite's deterministic gates:
1. **Cross-Rail Isolation:** RAIL-Q2 sells catalog services only under `codered` identity—never Teshne Pool product checkouts, Stripe links, or Video clips.
2. **Legal & Zero-Spend Only:** Official APIs, verified MCP drafts, single logged-in forms, or human queues. Zero deposits, paid ads, boosts, or credits.
3. **Offline & Secret-Free Gates:** Zero `fetch`, `http`, or environment secrets inside `scripts/gate.mjs` or `evals/`.
4. **Fail-Closed Execution:** Missing fields, expired attestations, unknown session cookies, or unverified accounts halt the action immediately.

## The 13 Skills
1. `tos-safe-job-discovery` — Primary-source validation, platform lanes, 7d rule freshness, caps, session health, dedupe.
2. `lead-qualification-and-fit-scoring` — Pass score ≥ 75/100 + hard reject filters.
3. `brief-deconstruction-and-pain-mining` — ≥3 `EXTRACTED`/`INFERRED` facts, screening tokens, injection isolation.
4. `verified-proof-matching` — Canonical Proof Index (`references/proof-index.json`), tag match ≥ 0.80, permanent host & brand checks.
5. `deterministic-scope-and-margin-pricing` — Service Catalog (`references/service-catalog.json`), 1.25× buffer, ≥€65/hr net, ≤4 milestones, ≥2 exclusions.
6. `platform-and-gig-offer-packaging` — Canonical Offer Book (`references/offer-book.json`), 3-tier matrices (1/2/2 revisions), Fiverr ≥$150 ($320/$760/$1,420 flagship), outbound plain text ≤260w.
7. `first-two-line-diagnostic-hook` — Opening ≤220 chars, 0 greetings/filler, specific brief-anchored diagnosis.
8. `micro-deliverable-or-spec-sketch` — Jobs ≥€1,000 require 3–5 bullet blueprint or ≤15-line snippet inside ≤260w.
9. `qualifying-question-craft` — 1–2 trailing non-yes/no technical/scope questions; 0 call closers.
10. `compliance-and-tos-guardrail` — Cross-cutting enforcement of all 10 Hard Rules, slop banlist, injection resistance, ≥75% uniqueness vs last 20 sends.
11. `reply-triage-and-scope-defense` — <15m SLA & connector honesty, illegal/unsellable refusal, Phase 2 `1.25×` change-order math.
12. `follow-up-cadence` — 72h–14d wait, max 1 follow-up, strict same-thread lock, finality-promise lock, ≤30m pre-check.
13. `pipeline-and-contract-tracker` — Evidence-backed state machine `DISCOVERED -> PAID` in integer EUR cents (`references/stage-contracts.json`).

## Running Gates & Tests
```bash
# Run all skill + suite tests (Node >= 22 / Node 24)
node --test skills/freelance/*/evals/adversarial.test.mjs skills/freelance/evals/*.test.mjs

# Run all 13 gates against the golden fixture pack
node skills/freelance/lib/run-gates.mjs --all --pack skills/freelance/fixtures/golden-pack.json --now 2026-12-18T02:00:00Z

# Run a single gate
node skills/freelance/compliance-and-tos-guardrail/scripts/gate.mjs --input /tmp/payload.json --now 2026-12-18T02:00:00Z
```
