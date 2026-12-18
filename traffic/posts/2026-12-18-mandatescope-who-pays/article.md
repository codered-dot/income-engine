# The €60 cart with €32 left under the cap: who pays when an AI agent buys the wrong thing?

A shopping agent has a signed mandate from its principal: €100.00 per transaction, €200.00 in total. Two purchases are already inside it, €74.00 and €94.00. Then the agent checks out a third cart for €60.00. The purchase is at an allowed merchant, for an allowed item, in the right currency, by the right agent. It breaks one limit: only €32.00 of the total cap is left.

Who pays the €60.00?

**AI disclosure:** I used an AI assistant to draft this article and check it against the engine. Every number and command output below comes from running the MandateScope v1.0.0 code; the spec is the normative text where a sentence here is shorter than it should be.

## The short answer

Under the open policy MS-POLICY-1, the signed spending mandate decides — not the prompt, not the agent's log and not a model's summary of either.

A purchase inside a valid mandate is the principal's: the principal bears the amount. A purchase outside the mandate is the merchant's: the merchant bears the amount. Above a cap, the two sides split at the cap: the principal bears the capped part and the merchant bears the excess. Without a valid principal approval where the mandate requires one, the merchant bears the amount. Incomplete, inconsistent or tampered evidence goes to human review.

For the €60.00 cart, the split is **principal €32.00, merchant €28.00**.

## The six rules in one table

| Rule | When it applies | Verdict | Who bears the amount |
| --- | --- | --- | --- |
| 1 · Signed authority | Authority comes from a valid signed mandate. Agent claims, tool responses and model output never prove it. | No valid mandate: not authorized under this policy. | The merchant bears. |
| 2 · Inside the mandate | Purchase fits every limit: merchant, currency, items, agent, validity window, transaction count and caps. | `WITHIN_MANDATE` | The principal bears. The merchant may contest with the mandate and evidence. |
| 3 · Outside the mandate | Purchase breaks a rule: disallowed merchant or item, wrong currency or agent, expired mandate, too many charges, duplicate purchase. | `OUTSIDE_MANDATE` | The merchant bears. |
| 4 · Split at the cap | Amount exceeds a per-transaction or total cap. | `PARTIAL_EXCESS` | Split at the cap: the principal bears the capped part and the merchant bears the excess. |
| 5 · Human approval threshold | The mandate requires human approval for this amount, and no valid principal approval is bound to this mandate and purchase. | `HUMAN_APPROVAL_REQUIRED` before payment; merchant bears after. | The merchant bears. |
| 6 · Incomplete or tampered evidence | Evidence is missing, inconsistent or changed. | `HUMAN_REVIEW` | A person decides. Never an automatic guess. |

The policy is published as code with rule citations to public sources. The rules are not a chargeback process and not legal advice; card-network rules, merchant terms and applicable law prevail.

## The €60 cart, step by step

The arithmetic is deliberately small:

- Signed mandate: `shop.example`, EUR, `max_amount_per_txn: 10000` (€100.00), `max_amount_total: 20000` (€200.00), `approval_over_amount: 8000` (€80.00), four transactions maximum.
- Prior authorized purchases: `ord_A` €74.00 (`7400`) and `ord_B` €94.00 (`9400`) with a valid approval. Total already authorized: €168.00 (`16800`).
- Remaining total cap: €32.00 (`3200`).
- New cart `ord_C`: €60.00 (`6000`). The per-transaction cap is fine (€60.00 ≤ €100.00); the total cap is not.
- Finding: `AMOUNT_EXCEEDS_TOTAL`, rule `MS-RULE-4`. The principal bears €32.00 and the merchant bears €28.00.

That scenario is one of four in the engine's built-in demo. Run it from the v1.0.0 release tag (Node 20+, nothing to install):

```bash
git clone --depth 1 --branch v1.0.0 https://github.com/codered-dot/income-engine.git mandatescope-v1
cd mandatescope-v1
node mandatescope/src/cli.js demo
```

Real output from that command:

```text
MandateScope demo (MS-POLICY-1)

1. within_mandate       ord_A  PRINCIPAL_BEARS principal=7400 merchant=0
2. approved_purchase    ord_B  PRINCIPAL_BEARS principal=9400 merchant=0
3. split_at_total_cap   ord_C  SPLIT           principal=3200 merchant=2800
4. merchant_not_allowed ord_D  MERCHANT_BEARS  principal=0 merchant=2500
```

Amounts are integer minor units of one currency: `3200` is €32.00 and `2800` is €28.00. The demo signs real Ed25519 keys, seals real bundles with SHA-256 and calls the real evaluator and dispute review; nothing is mocked and no model is called.

| Scenario | Rule exercised | Decision | Outcome | Allocation |
| --- | --- | --- | --- | --- |
| `ord_A` €74.00, no threshold crossed | Rule 2 | `WITHIN_MANDATE` | `PRINCIPAL_BEARS` | principal 7400, merchant 0 |
| `ord_B` €94.00, valid principal approval over €80 | Rule 5 | `WITHIN_MANDATE` | `PRINCIPAL_BEARS` | principal 9400, merchant 0 |
| `ord_C` €60.00, €32.00 left under the total cap | Rule 4 | `PARTIAL_EXCESS` | `SPLIT` | principal 3200, merchant 2800 |
| `ord_D` €25.00 at `not-allowed.example` | Rule 3 | `OUTSIDE_MANDATE` | `MERCHANT_BEARS` | principal 0, merchant 2500 |

## Why a cap is a split and not a refusal

A hard decline feels simpler, but it moves the whole problem to the parties. The principal did authorize spending up to the cap. The merchant did deliver an allowed product to an allowed agent at an allowed shop. Refusing the whole amount would put an authorized €32.00 loss on the merchant and an unauthorized €28.00 gain on the principal.

MS-POLICY-1 allocates the amount where the authority ends: the principal bears up to the cap (€32.00), and the merchant carries what it charged beyond the signed limit (€28.00). Deterministic dispute rules are not new. The Agentic Commerce Protocol issue #303 (ATDRP) is an open, not-adopted proposal with a per-line rule of its own. The contribution claimed here is the standalone executable package: an open evidence format (MS/1), policy as code with citations, conformance vectors, and a sealed bundle that both sides can recompute.

## What changes the verdict: approval and tampering

Two rules do most of the work in real disputes.

**Rule 5 — human approval threshold.** Below an approval threshold, an inside-the-mandate purchase is the principal's (Rule 2). Above it, the signed mandate says "ask me first". An approval is not a free-text yes: it is signed by the principal's Ed25519 key and bound by hash to the mandate and the purchase. If the merchant or agent cannot produce that approval, the pre-payment state is `HUMAN_APPROVAL_REQUIRED`, and in dispute review the merchant bears the amount. A valid approval unlocks the threshold only; it never overrides a denied merchant, an expired mandate or a cap.

**Rule 6 — weak evidence.** A sealed bundle carries one `bundle_hash` over the mandate, purchase, approvals, receipts and prior ledger. Change one byte and the seal fails: review returns `HUMAN_REVIEW` with `BUNDLE_SEAL_INVALID` instead of guessing. Missing data, a purchase total that does not match its items, or a bad agent receipt end the same way.

Rule 1 closes the other door: an agent's claim that it was allowed, a tool response, or a model's summary of what the user wanted never proves authority. A valid signed mandate does.

## What MandateScope is, and is not

MandateScope is an open evidence standard (MS/1), a zero-dependency Node 20+ engine, a CLI, a library, a stdio MCP server with five tools, and a small HTTP server with free verify/evaluate/bundle routes and a wired pay door. The spec, engine and tests are MIT. It runs offline: evaluation, bundle sealing and dispute review are pure functions plus Node's built-in crypto.

It is not a wallet, a mandate issuer or an escrow. No funds are held or moved. It is not legal advice, not a court and not a chargeback process. Keys prove possession, not identity: who controls the principal's key is out of scope for v1, so pin keys out of band for high-value use and always set a total cap, a transaction count and a short validity window. The hosted review API is not open yet and the npm package is not published; the v1.0.0 release tag is the current install path.

## Method and sources

- Spec and policy: `mandatescope/spec/mandate-scope-1.md` (MS/1, policy MS-POLICY-1; rule text in §11, evaluation in §9).
- Engine: `mandatescope/src/` from the v1.0.0 release tag. The repository test suite passes 110 of 110 tests on Node 24.22.1. The demo output above was produced by `node mandatescope/src/cli.js demo` from the v1.0.0 tag on 2026-12-18.
- Conformance vectors: `mandatescope/conformance/vectors.json` has nine signed vectors; the generator recomputes every expected verdict from the engine.
- Policy sources, as cited in the spec: Anthemis, *Agentic Commerce: Demand Has Been Proven, Execution Has Not* (9 Dec 2026) names "who pays when an authorized agent buys the wrong thing" as an open layer; SUERF Policy Brief No. 1635 (10 Dec 2026) proposes signed mandates and a route to put a wrong purchase right; AP2 v0.2 leaves liability and dispute routing to payment networks; Forter's live network data (15 Dec 2026) puts agentic orders at 9.4× their first-week level over the latest 90 days. I did not re-measure those figures for this post.
- No site was crawled, no model was called and no payment was made for this post.

## Limits

- **Not legal advice and not binding arbitration.** Courts, card networks and contracts decide real disputes. MS-POLICY-1 is an opt-in evidence-allocation policy; card-network rules (for example Visa Core Rules 4.1.23.10, Mastercard Agent Pay), merchant terms and law prevail.
- **Deterministic, not omniscient.** The verdict is a function of the supplied evidence and the clock. Missing, inconsistent or tampered evidence goes to `HUMAN_REVIEW`.
- **Integers only, one currency per mandate.** No floats, rounding or currency conversion in signed data.
- **Not hosted or on npm yet.** Self-host the server or run the CLI and MCP server from the release tag.

## Where to check it

- Direct answer page with the six-rule table, FAQ and worked example: https://codered-dot.github.io/income-engine/mandatescope/ai-agent-purchase-dispute/
- MandateScope overview and CLI quickstart: https://codered-dot.github.io/income-engine/mandatescope/
- Release v1.0.0: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0
- Spec MS/1: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md
- Source, tests and vectors (MIT): https://github.com/codered-dot/income-engine/tree/main/mandatescope

One question for people who handle real disputes: would you rather see Rule 4 split the cart at the cap, as above, or hold the whole charge and put the €60.00 on one side? The engine is free and open source, so the rule text and the vectors are there to argue against.
