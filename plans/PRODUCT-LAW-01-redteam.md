# PRODUCT-LAW-01 — Red-team record (2026-12-17)

Companion to `plans/PRODUCT-LAW-01.md`. Scope: prior-art attack, citation check, code and policy attack, and deployment wiring proof for MandateScope (MS/1 + MS-POLICY-1). No deploy, publish, post, account or spend was done.

## Verdict in one box

| Question | Answer |
| --- | --- |
| Does a novelty claim survive? | **Yes, in corrected form.** No adopted standard, card-network rule or public tool found performs deterministic who-pays allocation from signed mandates with a sealed bundle, runnable cap-split policy and anonymised register. Deterministic dispute rules themselves are not new: ACP ATDRP (issue #303 / PR #316) is an unadopted open proposal with a deterministic per-line rule. The withdrawn claim is that a "neutral layer no one holds" is unique. |
| What is MS/1's contribution? | A standalone open evidence format with a sealed bundle, a published deterministic cap-split policy (MS-POLICY-1) with runnable reference and conformance vectors, and an anonymised precedent register either side can cite. |
| Citation check | Every relied-on source was reachable and checked; 7 descriptions or dates were corrected. Reachability batch: 62 URLs, 52 ok, 10 blocked (403/503/socket) and checked by other means or marked candidate-survey-only. Details in Track 2. |
| Code and policy | 15 red-team tests added; every confirmed hole fixed; 102 of 102 tests pass. Residual risks are listed in Track 3. |
| Deploy readiness | Page wired into `migrate/build.mjs` via `migrate/lib/mandatescope-page.mjs`, built to `public/mandatescope/index.html` with canonical URL for `https://codered-dot.github.io/income-engine/mandatescope/`, added to root sitemap, inventory, site.json and smoke list; no placeholders. Build, site tests, engine tests and local 76-URL smoke pass. Not deployed. |

## Track 1 — Prior-art attack

What each neighbour covers and what it leaves open (checked 2026-12-17).

| Prior art | What it covers | What it leaves open | Source |
| --- | --- | --- | --- |
| Google AP2 v0.2 | Checkout Mandate, Payment Mandate, Receipts; Dispute Evidence section verifies mandates/receipts | Dispute-resolution, retention and retrieval are outside scope; v0.2 sets no liability table. v0.1 table said it was "a helpful guide, not a binding contract of any kind" | S4 |
| OpenAI/Stripe ACP | Checkout, cart, feed, orders, delegated payment tokens; `Order.adjustments[].type="dispute"` as status | "Settlement, refunds, chargebacks, and compliance remain with the merchant and their PSP"; no allocation rule | S66 |
| ACP issue #303 / PR #316 (ATDRP) | Open proposal with deterministic per-line rule (charge above mandate overturns excess; execution after expiry or mandate reuse overturns line), clocks, loser-pays fee, determination schema | Status "proposal (awaiting sponsor)", not adopted; no runnable reference or public register found | S5 |
| Visa Intelligent Commerce / Visa Core Rules 4.1.23.10 | Per secondary report, an enrolled Agentic Payment Provider "is considered to be the Cardholder" and responsible "as if the Cardholder initiated the Transaction" | Official rules are not fully public; network rule, not an open evidence format both sides can run; no sealed-bundle policy or register | S8 |
| Mastercard Agent Pay / Verifiable Intent | Signed intent chains and verification (v0.1-draft, 18 Feb 2026) | Security model says it "does not define the dispute choreography — chargeback routing, liability assignment, and arbitration are payment-network-specific concerns" | S65 |
| x402 v2.0 | HTTP 402 payment requirements; facilitator verify/settle | No mandate, cart or dispute rules; client-side budget management out of scope | S67 |
| Adyen | Agentic-commerce payment acceptance and risk controls (public pages checked) | No public deterministic who-pays allocation rule, open sealed evidence format or anonymised precedent register found in this pass | web check 2026-12-17 |
| IETF RAR payment-mandate draft | `draft-craig-oauth-rar-payment-mandates-00` (17 Nov 2026, individual draft, not endorsed): named payees, per-payment and per-period limits, approve_above, valid_until, reason codes, hash-chained receipts | No liability or allocation rule; not a standard | S70 |
| Mandata (MMF) | Signed, bounded spending authority; deterministic gate before payment; hash-chained evidence log; PyPI `mandata` 0.4.26 (12 Dec 2026) | No dispute allocation rule found; vendor format, not a neutral dispute policy and register | S11 |
| ProveTheBuy | Merchant-side checkout layer; Web Bot Auth; order binding; hash-chained evidence record | Merchant-side, not neutral; no cap-split policy or public register | S12 |
| Warrant | PayPal hackathon merchant defense demo; sandbox only; docs say partial-refund offer "Never exercised" | Demo, not an open standard; no register | S13 |
| Keelson | "The liability layer for AI-agent purchases on PayPal"; labels runs "Synthetic demonstration" | Synthetic; no open evidence format, runnable dispute policy or register | S14 |
| Entpoind `mandate.witness` | Signed witness receipt for agent mandates (docs; restricted beta) | Witness receipt only; no allocation policy or register | S15 |
| Enruta dispute packet | Signed dispute packet, representment PDF, evidence exports for existing chargeback tools (docs updated 23 Oct 2026) | Works with card chargeback flow; no deterministic cap-split policy or anonymised register | S16 |
| OpenEntity | Know Your Agent verification guide | Identity/KYA guidance; no dispute allocation | S17 |
| TruceHQ | Truce Agent Dispute Protocol v0.1; non-binding mediation; never holds or moves money | Mediation service, not an open evidence format or executable policy | S68 |
| People's Court | Binding AI arbitration for agentic commerce; signed Award; 5.67% fee | Arbitration service, not an open evidence standard or register | S69 |
| Amex / Chargebacks911 / insurance and legal-tech tools checked | Chargeback handling, dispute services, insurance and legal-tech evidence tools | No adopted deterministic who-pays policy with sealed bundle, conformance vectors and public register found | survey 2026-12-17 |

### EU/UK law and regulatory activity checked

- **UK PSRs regs 67, 76, 77, 90–92 (APP reimbursement):** mandatory reimbursement for authorised push payment fraud where the consumer is deceived (with exceptions such as gross negligence and smaller firms); does not allocate authorised agent purchases or poor choices.
- **EU Instant Payments Regulation (EU) 2024/886:** verification of payee and instant-payment duties; addresses wrong-payee errors, not agent authority or who-pays allocation.
- **EU Payment Services Regulation (adopted 15 Dec 2026):** no agentic-commerce liability provisions; main application around 2028.
- **PSD2 Art. 73/74:** unauthorised-transaction refund and payer liability rules; does not define signed-mandate evidence or split allocation.
- **EU AI Act Art. 50:** transparency duties for AI interaction and generated content; no payment allocation rule.
- **AI Liability Directive:** withdrawn October 2025.
- **Product Liability Directive (EU) 2024/2853:** excludes pure economic loss; does not resolve purchase disputes.
- **Digital Fairness Act Arts 26–27:** consumer-protection proposals; no adopted deterministic agent-purchase allocation rule.
- **UK HMT consultation (14 Jul 2026), FCA (30 Nov 2026), CMA/DRCF, FTC remarks, NY DFS RFI:** policy activity and requests for input; no adopted rule found that does deterministic allocation from signed mandates.

### What MS/1 actually adds

1. An open evidence format (MS/1) for signed mandates, purchases, approvals, agent receipts and prior charges, with one SHA-256 sealed bundle.
2. A published, rules-as-code policy (MS-POLICY-1) that maps an evaluation to PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT at the cap, or HUMAN_REVIEW, with reasons and cited rules.
3. A runnable zero-dependency reference implementation with CLI, HTTP API, MCP server and nine conformance vectors.
4. An anonymised precedent register whose records are validated on write and read.
5. One policy in every jurisdiction, integer minor units, no rounding or currency conversion, and an explicit limit: not legal advice, not a card-network rule, not binding arbitration; network rules and law prevail.

### Claims corrected or withdrawn

- Withdrawn: "a neutral layer no one holds" / "nobody holds" wording (README, distribution, plans, site). Replaced with the concrete package claim and ATDRP credit.
- Corrected: "signed determination" on the site; determinations are unsigned plain JSON, and the optional evaluator key at `GET /v1/keys` does not sign them.
- Corrected: ATDRP is an open, unadopted ACP proposal, not an adopted standard.
- Corrected: AP2 v0.2 sets no liability table and puts dispute-resolution details outside scope; v0.1's table was a nonbinding guide.
- Corrected: Alston & Bird says card-network rules "are not fully public" and networks "are each building their own frameworks"; the phrase "still being written" was removed. The article also says: "If an authorised purchase is simply a poor choice, the consumer must rely on consumer law."
- Corrected: Forter 9.4× is the end of the latest 90 days versus its first week (17 Sep – 15 Dec 2026), not 90-day-over-90-day growth.
- Corrected: SUERF "Policy Brief No. 1635" (not "Policy Note"); exact quote "no single, clearly identified route".
- Corrected: Visa Core Rules 4.1.23.10 is cited as a secondary report (BotRepel); read official Visa rules before relying on it.
- Corrected: Mastercard Agent Pay uses Verifiable Intent, whose security model excludes dispute choreography.
- Site copy: `https://API/` placeholder replaced by `http://localhost:8787/` with the local `serve` command; spec link points to the GitHub blob; page has no placeholders.

## Track 2 — Citation check (URL, date, quote, status)

Status meanings: VERIFIED (reachable and matches the claim), CORRECTED (claim or label fixed), PARTIAL (secondary or limited access; stated as such). URLs accessed 2026-12-17.

| ID | Source and URL | Date | Quote or checked fact | Status |
| --- | --- | --- | --- | --- |
| S1 | Anthemis, "Agentic Commerce: Demand Has Been Proven, Execution Has Not" — https://www.anthemis.com/insights/agentic-commerce-demand-has-been-proven-execution-has-not | 2026-12-09 | "deciding who pays when an authorized agent buys the wrong thing" (one of two open layers) | VERIFIED |
| S2 | SUERF Policy Brief No. 1635, "Know Your Agent: Accountability for payments made by AI agents" — https://www.suerf.org/publications/suerf-policy-notes-and-briefs/know-your-agent-accountability-for-payments-made-by-ai-agents | 2026-12-10 | "no single, clearly identified route"; proposes signed mandates and operator-first repayment within 15 business days | CORRECTED (series label) |
| S3 | Forter Intelligence, "Agentic commerce statistics, live" — https://ai.forter.com/agentic-commerce-statistics | updated 2026-12-15 | Agentic orders at end of latest 90 days were 9.4× their level in its first week (17 Sep – 15 Dec 2026); average order $233; 80% scraper vs 20% protocol agents | CORRECTED (ratio wording) |
| S4 | AP2 specification, Dispute Evidence — https://ap2-protocol.org/ap2/specification ; v0.1 table — https://raw.githubusercontent.com/google-agentic-commerce/AP2/4b632411dfc6800c6c89ba91ea59b48ca1716876/docs/specification.md | v0.2 (2026); v0.1 table | Dispute-resolution, retention and retrieval "are outside the scope of this specification"; v0.2 has no liability table; v0.1 table "only provides a helpful guide, not a binding contract of any kind" | CORRECTED |
| S5 | ACP issue #303 — https://github.com/agentic-commerce-protocol/agentic-commerce-protocol/issues/303 ; PR #316 — https://github.com/agentic-commerce-protocol/agentic-commerce-protocol/pull/316 | opened 2026-09-09, updated 2026-12-15; PR opened 2026-10-16, updated 2026-11-26 | Status "proposal (awaiting sponsor)"; deterministic per-line rule, clocks, loser-pays fee, determination schema; not adopted | CORRECTED (open proposal) |
| S6 | Alston & Bird, "Agentic Commerce in the UK: When AI Shops, Who Is Responsible?" — https://www.alston.com/en/insights/publications/2026/12/agentic-commerce-uk | 2026-12-15 | Rules "are not fully public"; networks/processors "are each building their own frameworks"; "If an authorised purchase is simply a poor choice, the consumer must rely on consumer law." | CORRECTED (removed "still being written") |
| S7 | Quinn Emanuel, "When AI Agents Do the Transaction" — https://www.quinnemanuel.com/the-firm/publications/client-alert-when-ai-agents-do-the-transaction-managing-contract-and-payment-risk | 2026-10-26 | Evidence of who authorised what "may have to come from the parties' own records"; merchant remains the seller under ACP | VERIFIED |
| S8 | BotRepel, "Who answers when AI agent payments go wrong" — https://botrepel.com/articles/ai-agent-payments | 2026-12-07 | Secondary report of Visa Core Rules 4.1.23.10 (edition 24 Oct 2026): Agentic Payment Provider "is considered to be the Cardholder"; responsible "as if the Cardholder initiated the Transaction" | PARTIAL (secondary) |
| S9 | Agnostack, "Who owns the ticket when an AI agent buys?" — https://go.agnostack.com/blog/ai-agent-purchase-disputes | 2026-12-10 | Across OpenAI, Walmart, PayPal, xAI, Mastercard, "every path ends at the brand" or ordinary card chargebacks; PayPal agentic virtual card not eligible for Seller Protection; Mastercard "agent-specific rules are still being written" | PARTIAL (secondary) |
| S10 | David L. Evans / AAA-ICDR, "Verified Delegation: Arbitration and Assent in Agentic Commerce" — https://www.adr.org/media/ma3igmwt/verified-delegation-arbitration-and-assent-in-agentic-commerce.pdf | 2026-11-16 | "The first legal task is to map the humans and entities whose separate agreements, manifestations, and records meet at the transaction." | VERIFIED |
| S11 | Mandata, Mandate Format (MMF) — https://mandataformat.dev/ ; PyPI — https://pypi.org/project/mandata/ | PyPI 0.4.26, 2026-12-12 | Signed mandate bounds, deterministic pre-payment gate, hash-chained evidence log; earlier docs had 92 conformance vectors; no dispute allocation found | VERIFIED / PARTIAL (no allocation rule found) |
| S12 | ProveTheBuy — https://github.com/noelps-git/provethebuy | repo created 2026-10-13 | "merchant-side layer"; tamper-evident evidence record and hash-chained ledger; 28 commits | VERIFIED |
| S13 | Warrant — https://github.com/electrum21/paypal-warrant ; overview — https://github.com/electrum21/paypal-warrant/blob/master/docs/01-project-overview.md | repo 2026-10-04, updated 2026-10-23 | "PayPal AI Hackathon 2026 build"; sandbox only; partial-refund offer "Never exercised" | VERIFIED |
| S14 | Keelson — https://keelson.finance/ | no page date | "The liability layer for AI-agent purchases on PayPal"; runs labelled "Synthetic demonstration" | VERIFIED |
| S15 | Entpoind mandate.witness — https://entpoind.com/tools/mandate-witness | docs, no date shown | Signed mandate witness receipt; "The Trustvice Ecosystem is in restricted beta" | VERIFIED |
| S16 | Enruta dispute packet — https://enruta.ai/docs/dispute-packet?role=platform | updated 2026-10-23 | Signed dispute packet, representment PDF, evidence exports | VERIFIED |
| S17 | OpenEntity, "Know Your Agent" — https://openentity.org/guides/know-your-agent | no page date | Agent verification before checkout (KYA) | VERIFIED |
| S48 | Business Wire, "NIQ and Similarweb Launch Agentic Commerce Measurement" — https://www.businesswire.com/news/home/20261203554038/en/NIQ-and-Similarweb-Launch-Agentic-Commerce-Measurement-Connecting-AI-Product-Recommendations-with-Online-Sales-Insights | 2026-12-03 | Launch of agentic commerce measurement connecting AI product recommendations to online sales | VERIFIED |
| S49 | Ottom, "Agentic commerce benchmark 2026: 564 stores tested" — https://ottom.io/benchmarks | 2026 | Title and store count as cited | VERIFIED |
| S50 | Microsoft Clarity, "What AI Agents Did on Black Friday and Cyber Monday 2026" — https://clarity.microsoft.com/blog/ai-agents-black-friday-cyber-monday | 2026-12-03 | 979 commerce projects, Nov 18–30: Meta Muse 3.04M sessions at 0.20% purchase rate; OpenAI 1.92M at 0.17%; Anthropic 0.71% | VERIFIED |
| S51 | DataDome, "AI Agents Outpaced Humans During Black Friday 2026" — https://datadome.co/threat-research/ai-agents-outpaced-humans-during-black-friday-2026 | 2026 (Black Friday report) | AI agent requests on checkout pages rose 77% on Black Friday | VERIFIED |
| S65 | Verifiable Intent v0.1-draft, security model — https://verifiableintent.dev/spec/security-model | 2026-02-18 | "does not define the dispute choreography — chargeback routing, liability assignment, and arbitration are payment-network-specific concerns" | VERIFIED |
| S66 | Agentic Commerce Protocol specification — https://github.com/agentic-commerce-protocol/agentic-commerce-protocol | 2026-04-17 | "Settlement, refunds, chargebacks, and compliance remain with the merchant and their PSP"; `Order.adjustments[].type="dispute"` is a status only | VERIFIED |
| S67 | x402 specification v2.0 — https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md ; docs — https://docs.x402.org | 2025-12-09 | Payment requirements and facilitator verify/settle; client-side budget management out of scope; no mandate, cart or dispute rules | VERIFIED |
| S68 | TruceHQ, Agent Dispute Protocol v0.1 — https://trucehq.com/protocol | no date displayed | Non-binding mediation; never holds or moves money | VERIFIED |
| S69 | People's Court — https://peoplescourt.ai/agents | no date displayed | Binding AI arbitration; signed Award; 5.67% fee (Epistemic Labs Inc.) | VERIFIED |
| S70 | IETF `draft-craig-oauth-rar-payment-mandates-00` — https://datatracker.ietf.org/doc/draft-craig-oauth-rar-payment-mandates/ | 2026-11-17, expires 2027-05-21 | Individual draft, not endorsed by IETF; named payees, per_payment and per_period limits, approve_above, valid_until, reason codes, hash-chained receipts; no liability rule | VERIFIED |

Reachability batch (62 URLs checked on 2026-12-17): 52 answered OK; 10 returned 403, 503 or socket failures. Blocked URLs were checked manually where relied on, or are candidate-survey-only links (S18–S64 beyond the relied-on sources) and are not used for the novelty claim. Sources S18–S64 remain survey inputs, not normative citations of MS/1.

## Track 3 — Code and policy attack

All holes below were attacked with real evaluator, bundle, precedent, API and MCP calls. File `mandatescope/test/redteam.test.mjs` adds 15 tests; total suite is 102 tests, 102 pass.

| # | Attack | Result before fix | Fix and test |
| --- | --- | --- | --- |
| 1 | Approval payload injects `issuer.key` with an attacker key; signed by attacker | Envelope key selection could pick the injected key and accept a spoofed approval | `src/envelope.js` `TYP_KEY` map: mandate→`issuer.key`, approval→`approver.key`, receipt→`agent.key`; extra payload key members cannot select a key. Test: approval spoof fails with `APPROVAL_SIGNATURE_INVALID` |
| 2 | Non-canonical base64url signature (changed unused trailing bits) or padding | Same signature bytes accepted in malleated form | `src/crypto.js` strict canonical round-trip decode rejects trailing bits and padding. Test: malleated token and `=` suffix rejected |
| 3 | Sparse arrays in canonical JSON | Sparse array could hash with null holes | `src/canonical.js` rejects sparse arrays. Test: `[1, , 3]` throws `CanonicalError` |
| 4 | Date-only or local timestamps; invalid `now` | Loose date parsing accepted non-RFC 3339 values; invalid `now` acted silently | `src/mandate.js` strict RFC 3339 regex; invalid `now` throws in library and returns 400 in API; `isIsoDate` used for approval/precedent times. Test: date-only rejected, bad `now` rejected |
| 5 | `clockSkewSeconds: NaN` | Skew comparison failed open, window unchecked | `src/mandate.js` and `src/evidence.js` fall back to 60 seconds for any non-finite skew. Test: NaN skew cannot bypass `MANDATE_NOT_YET_VALID` |
| 6 | Non-array `prior_authorized` (`{}`, string, null) | Coerced to `[]`, hiding malformed evidence | `src/evaluator.js` emits integrity `PRIOR_AUTHORIZED_MALFORMED`; `src/dispute.js`, `src/server.js`, `src/mcp.js` pass the raw ledger through. Test: direct, bundle, MCP and API all return integrity failure or `INSUFFICIENT_EVIDENCE` |
| 7 | Prior ledger sum overflows safe integer range | Sum wrapped or lost precision | `src/evaluator.js` rejects unsafe prior totals, sets `spent_before`/`spent_after` to null and returns `INSUFFICIENT_EVIDENCE`. Test: `MAX_SAFE_INTEGER` prior plus 100 rejected |
| 8 | Purchase item line totals overflow safe integer range | Item total check lost precision | `src/purchase.js` rejects totals outside safe integer range as `PURCHASE_MALFORMED`. Test: overflowing line items give `INSUFFICIENT_EVIDENCE` |
| 9 | `one_time: true` with extra prior charges | `one_time` was not enforced; multi-use allowed | `src/mandate.js` rejects `one_time` with `max_transactions > 1`; `src/evaluator.js` enforces limit 1 and reports `usage.max_transactions = 1`. Test: second transaction is `TXN_COUNT_EXCEEDED` |
| 10 | Valid approval used to exceed per-transaction cap | Held: approval did not override cap; test locks it | Test: valid approval on 12000 with per-txn cap 10000 gives `PARTIAL_EXCESS` (10000 + 2000) |
| 11 | Split arithmetic drift or rounding | Held: integer subtraction keeps invariant; test locks it | Test: prior 19999 of 20000 total, purchase 7400 gives 1 + 7399 = 7400; bundle review gives `SPLIT` with principal + merchant = disputed amount |
| 12 | Malformed purchase with supplied agent receipt | Receipt check marked verified before purchase validity stopped it | `src/evaluator.js` marks `evidence.agent_receipt` false when purchase is malformed. Test: good purchase verifies; malformed purchase does not |
| 13 | Precedent exfiltration and forged records (ids, hosts, keys, JWS, hashes, URLs, @, control chars, long tokens, extra members, forged codes/rules/outcome) | Precedent builder relied on omission; extra fields or text could leak identifiers | `src/precedent.js` rewrite with `safeText`, `cleanFact` and exported `validatePrecedentRecord`; `RegisterStore` validates on append and after reading all lines, fails closed on unsafe lines. Test: all listed leaks/forgeries rejected |
| 14 | Region-dependent allocation / jurisdiction default | Held: policy is one rule set everywhere; region is a recorded fact only | Test: EU and US records keep same outcome and amounts; region omitted is null; URL in region rejected |
| 15 | Bad API inputs: invalid `now`, malformed `%` precedent id, unsafe precedent notes | Bad `now` accepted or 500; malformed encoding could throw; unsafe notes accepted | `src/server.js` returns 400 for bad `now` on evaluate/review, 400 for bad precedent URL encoding, 400 for unsafe precedent notes; `src/evaluator/evidence/dispute` reject invalid `now`. Test: API returns 400/201 as expected |

Held attacks not requiring a fix: oversized request bodies are capped at 1,000,000 bytes (413); duplicate purchase ids in the prior ledger are rejected (`DUPLICATE_PURCHASE`); deny merchant rules beat allow rules; a missing or malformed seal returns `HUMAN_REVIEW` with no evaluation; approval bound to a different purchase does not unlock the threshold; approval postdating the purchase is rejected.

### Residual risks (documented, not hidden)

- **Embedded keys prove possession, not identity.** No key registry, attestation or revocation in v1; pin keys out of band for high-value use and set total caps, transaction limits and short windows.
- **Seal scope.** `bundle_hash` covers every bundle member except `seal`; `sealed_at` is not covered. A re-sealed bundle is a new bundle with a new hash.
- **x402 replay protection (updated 2026-12-17, Round 4: closed in the engine).** The API server is no longer stateless for payments: it keeps a durable JSONL ledger (`MANDATESCOPE_PAYMENT_LEDGER_FILE`) keyed by payment payload hash and dispute id, plus in-flight claims. A replayed payload or a second payment for the same dispute gets `409` before verify/settle. On-chain EIP-3009 nonces prevent double-spend; the ledger prevents double-delivery. Residual limits: single-host file ledger, horizontal scaling needs a shared transactional store, and `settlement_pending` needs manual reconciliation. Details and tests: `plans/MANDATESCOPE-X402-REPLAY.md`; suite is now 110 tests.
- **Determinations are not signed.** `reviewDispute` returns plain JSON. The optional evaluator key at `GET /v1/keys` identifies the evaluator only; parties can hash or sign determinations themselves.
- **One policy, no choice of law.** MS-POLICY-1 is an opt-in private evidence policy. It does not perform rounding or currency conversion and does not replace card-network rules, merchant terms or applicable law.
- **Precedent anonymity is pattern-based enforcement.** It rejects identifiers, host-like tokens, keys, JWS, `sha256:`, URLs, `@`, control characters, unknown members and invalid policy values; operators still should review free-text notes before publication.
- **Register is append-only JSONL, not a distributed ledger.** Records are validated on append and read; file integrity and backups are deployment duties.

## Track 4 — Deployment wiring and proof

- `migrate/lib/mandatescope-page.mjs` reads `mandatescope/site/index.html`, injects canonical and `og:url` for `${ORIGIN}/mandatescope/`, rejects placeholders (`https://API/`, `{SITE}`, and similar), writes `public/mandatescope/index.html`, adds `/mandatescope/` to the root sitemap, inventory (`sections.mandatescope = 1`), `site.json` and build report.
- `migrate/build.mjs` calls the page builder; `.github/workflows/pages.yml` path trigger includes `mandatescope/site/**`; `scripts/smoke.mjs` checks the page, canonical and sitemap entry (3 new checks).
- Fixed pre-existing syntax error in `scripts/smoke.mjs` line 18 introduced in earlier commit `e124bb0`; smoke would otherwise fail.
- Local checks (2026-12-17):
  - `cd mandatescope && node --test "test/*.test.mjs"` → 102 pass, 0 fail.
  - `node migrate/build.mjs` → prints `mandatescope page: /mandatescope/ (sitemap added)`; output `public/mandatescope/index.html` has canonical `https://codered-dot.github.io/income-engine/mandatescope/`, no placeholder, listed in `public/sitemap.xml`.
  - `node --test test/site.test.mjs test/inbox.test.mjs` → 32 pass, 0 fail.
  - Local `scripts/serve.mjs` with `SMOKE_BASE=http://127.0.0.1:3999 node scripts/smoke.mjs` → 76 URLs ok, including `/mandatescope/` and `/sitemap.xml`.
  - Conformance vectors regenerate byte-identical.
- GitHub API proof: changes were pushed to `codered-dot/income-engine` branch `main` through the GitHub commit API. Remote blob SHAs returned in `path_status` match local `git hash-object` for every committed source, spec, test, site and plan file. Commit list:
  - `fb4fe9a8943187db481df40ff1091a8b73357290` — pages wiring and smoke syntax fix (`migrate/lib/mandatescope-page.mjs`, `migrate/build.mjs`, `scripts/smoke.mjs`, `.github/workflows/pages.yml`).
  - `94acd9db89c3103a0e818a3f2b3308ef629246eb` — env-bound keys, canonical base64url, sparse arrays, purchase totals.
  - `16d3c6f06c2004dd422736dfc27ebef510f90da4` — evaluator prior ledger, one_time, receipt edge cases.
  - `cd871450e1ad01d11e7474d61717d01842e86971` — mandate strict timestamps, skew fallback, dispute pass-through.
  - `bb7204bbb3b944e394614c84781a84d5e9a48846` — evidence skew fallback, corrected citations.
  - `7773de1b5c0f0dcc86926eeb91375d0acd65a7f7` — precedent anonymisation enforcement, MCP raw prior ledger.
  - `baeaaab35b97dc1ebc49c0425081b5d3c96c73ae` — server 400 handling and raw prior ledger.
  - `7089784fdfe79032b4cfdd5d7ce603d742ab5bbb` — red-team regression tests.
  - `275c6177d0985bf0d8a92a0236483c743930d3bd` — static page copy, real URLs, ATDRP note.
  - `94159878e5ff8c45ed389ab1152a6f7fb01b4843` — README corrections.
  - `6089f2016fe742cf80307c432b57a9dced7344d7` — distribution 01 and 04 corrections.
  - `0955994063f0c52c07e9cc758760c8b3b2c5c15a` — distribution 02 and 03 updates.
  - `54951c94f3150ec647c1fe1964baa57900bad566` — sources and product detail.
  - `b44b0627f490363eef1d4b254652d953c6fc2978` — product detail text fix.
  - `1c7c4c7bdc45b868fbdb1de5d6a10310e66bd24d` — decision record corrections.
  - `d496a2eb9dde8c0c4ae975d41ad9c41683fbce6d` — specification corrections.
  - This red-team record is committed immediately after those commits; its SHA is listed in the final reply.
- Not deployed, not published, no account, no spend, no post.

## Exact deploy path for Master

1. Page source: `mandatescope/site/index.html` on `main`.
2. Build step: `node migrate/build.mjs` (calls `migrate/lib/mandatescope-page.mjs`) writes `public/mandatescope/index.html` and adds `/mandatescope/` to the sitemap. GitHub Actions workflow `pages.yml` runs the same build and publishes `public/`.
3. Deploy command: `gh workflow run pages.yml --ref main` (or push a commit touching `mandatescope/site/**`; workflow trigger is already wired).
4. Live URL: https://codered-dot.github.io/income-engine/mandatescope/
5. Live check: `SMOKE_BASE=https://codered-dot.github.io/income-engine node scripts/smoke.mjs`

## One go/no-go question for Master

Approve the corrected MS-POLICY-1 wording (including Rule 5: missing valid approval above the threshold means the merchant bears the amount) and deploy `/mandatescope/` via `pages.yml` — go or no-go?

## Round 4 addendum (2026-12-17)

- Paid-door idempotency is implemented and tested; see `plans/MANDATESCOPE-X402-REPLAY.md`.
- Launch runbook: `plans/MANDATESCOPE-LAUNCH.md`.
- Second-product research: `plans/PRODUCT-LAW-02-product-truth.md` (research only).
- Suite count is now **110 tests, 110 pass**; `npm pack --dry-run` is **23 files**. The 39-platform kit was left untouched, as ordered; it still says 102 tests / 22 files in a few blocks, and the runbook gives the exact corrected bodies for Waves 1–3.
