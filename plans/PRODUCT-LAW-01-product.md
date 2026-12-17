# PRODUCT-LAW-01 — Product, build, risk and distribution detail

Companion to `plans/PRODUCT-LAW-01.md` (same decision record, sections 4–7).

## 4. The chosen product

### 4.1 What MandateScope is

An open standard (**MS/1**) plus a reference implementation and policy (**MS-POLICY-1**):

1. **Signed mandate** — the principal signs (Ed25519) the scope: merchants (allow/deny patterns), currency, per-transaction and total caps, maximum transactions, item and category allow lists, validity window, approval threshold.
2. **Pre-flight check** — `evaluatePurchase` returns `WITHIN_MANDATE`, `HUMAN_APPROVAL_REQUIRED`, `PARTIAL_EXCESS`, `OUTSIDE_MANDATE` or `INSUFFICIENT_EVIDENCE` with findings, rule ids, usage and checks.
3. **Approval and agent receipt** — a principal-signed approval bound to this mandate and purchase (required above threshold, never postdating the purchase); an optional agent-signed receipt pinned to the mandate key.
4. **Sealed evidence bundle** — one SHA-256 `bundle_hash` over mandate, purchase, approvals, receipts and prior charges. Tampering returns `HUMAN_REVIEW` with `BUNDLE_SEAL_INVALID`.
5. **Dispute determination** — policy MS-POLICY-1 maps the evaluation to `PRINCIPAL_BEARS`, `MERCHANT_BEARS`, `SPLIT` (cap vs excess) or `HUMAN_REVIEW`, with reasons, amounts and citations.
6. **Anonymised precedent register** — append-only JSONL: outcome, amounts, reason codes, rules, coarse facts. Never mandate ids, purchase ids, merchant hosts, keys, signatures or hashes. `createPrecedent` and `RegisterStore` enforce this: they reject unknown record members, forged outcomes/codes/rules, control characters and notes/facts containing ids, host-like tokens, keys, JWS, `sha256:` or URLs; the register validates every record on append and read.

### 4.2 How it differs from the neighbours

| Neighbour | What it does | What MandateScope adds |
| --- | --- | --- |
| Mandata MMF (S11, v0.3.24 docs; PyPI `mandata` 0.4.26 on 12 Dec 2026) | Signed, bounded spending authority; deterministic gate before payment; hash-chained evidence log; 92 conformance vectors in the earlier docs | Vendor-neutral evaluation of any mandate record; approval/receipt binding; sealed bundle; cap-split dispute policy; anonymised precedent register. It does not allocate who pays |
| ProveTheBuy (S12) | Merchant-side checkout layer (repo created 13 Oct 2026): verifies Web Bot Auth, binds orders, writes a hash-chained evidence record, builds evidence pack | Works for either side and for PSPs/platforms; published rules-as-code; split allocations; no need to sit in the checkout path |
| Warrant (S13) | PayPal-hackathon merchant defense demo (sandbox only; repo 4 Oct 2026); four possible responses, but the docs say partial-refund was never exercised live | Neutral open standard with spec, conformance vectors, MCP tools, HTTP API, precedent register |
| Keelson (S14) | Proof-before-payment with a bond operator; labels its runs "Synthetic demonstration" | No bond/operator capital; deterministic evidence and allocation after the fact, plus approvals and totals |
| Entpoind mandate.witness (S15), Enruta dispute packet (S16) | Neutral signed witness receipt (docs; restricted beta); dispute packet for existing chargeback tools | Full policy and determination engine; split at cap; tamper rules; public precedent register |
| AP2 v0.2 (S4) | Mandate/receipt verification in its Dispute Evidence section; says dispute-resolution details are outside scope; v0.1 liability table was a nonbinding guide | Complements the protocol: evidence standard, determination policy and runnable reference with conformance vectors |
| ACP / ATDRP (S5, S66) | ACP keeps settlement/refunds/chargebacks with merchant and PSP; ATDRP issue #303 / PR #316 is an open proposal with a deterministic per-line rule, clocks and loser-pays fee, awaiting sponsor | Runs today as an executable standalone standard and engine; adds sealed bundle, approval/receipt binding, conformance vectors and anonymised register; fields can be aligned to ATDRP if adopted |
| Verifiable Intent (S65), x402 (S67), IETF RAR draft (S70) | Verifiable Intent excludes dispute choreography; x402 covers HTTP payment requirements; the individual IETF draft covers payment mandates and receipts | Supplies the missing allocation policy, evidence bundle and register; compatible with signed mandate artifacts from these formats |
| TruceHQ (S68), People's Court (S69) | Live neutral dispute services: non-binding mediation inside private limits; binding AI arbitration for a fee (5.67%) | Not a mediator or arbitrator; gives both sides an open standard, MIT engine, sealed bundle and public register they can cite before or beside any forum; defers to law and network rules |
| Visa / Mastercard rules (S8) | Network rules | Defers to them explicitly; gives parties a shared first answer before or beside the network process |

### 4.3 Moat (honest)

Copyable: the engine code (MIT). Not copyable overnight: the **precedent register** (every opted-in case adds a citable outcome; no one can backfill history), the **conformance suite and format adoption** (if PSPs, merchants and agent platforms emit or check MS/1 bundles, switching cost grows), and the **open-source neutral package** (either side can run it without asking the other side's vendor; TruceHQ also claims neutrality for mediation and People's Court offers arbitration, but neither ships an open evidence standard, executable cap-split policy, vectors and register). This is the same moat structure as a standards body plus a data register; the code is the entry ticket, not the moat.

### 4.4 Law check

1. **Big, novel, creative, non-repetitive.** Direct money problem named as open by Anthemis and SUERF in December 2026; not an audit, scanner or wrapper; new artefacts: MS/1, MS-POLICY-1, sealed bundle, precedent register.
2. **Not easy to copy.** Code is open on purpose; the defensible position is neutral evidence authority plus the register and format adoption. Corrected claim: no adopted standard or network rule performs deterministic who-pays allocation from signed mandates; the closest prior art is the unadopted ACP ATDRP proposal plus mediation/arbitration services. The package of standard + policy + reference + vectors + register is what is new (section 3, row 1).
3. **Deepest research.** Live-source survey of 15 candidates and ten crowded layers, with primary sources for the decision (section 2 and section 9).
4. **Very many platforms.** 39 platforms across developer, registries, social, commerce and Germany/Europe, plus two bonus channels, each with its own copy and steps (section 7; `mandatescope/distribution/`).

## 5. What is on main

All files are under `mandatescope/` unless noted; root `package.json` and existing rails are untouched.

| Area | Files | Notes |
| --- | --- | --- |
| Policy and sources | `src/citations.js` | MS-POLICY-1 rules MS-RULE-1..6 with source URLs, dates and the fixed disclaimer |
| Crypto and format | `src/canonical.js`, `src/crypto.js`, `src/envelope.js`, `src/mandate.js`, `src/purchase.js`, `src/evidence.js` | Canonical JSON (integers only), Ed25519 JWK handling, compact envelopes, mandate and purchase validation, approval and receipt helpers |
| Engine | `src/evaluator.js`, `src/bundle.js`, `src/dispute.js`, `src/precedent.js` | Deterministic evaluation, SHA-256 bundle seal, dispute determination, anonymised precedent and JSONL register |
| Delivery | `src/server.js`, `src/x402.js`, `src/mcp.js`, `src/cli.js`, `src/index.js` | HTTP API with pay door, x402 v2 verify/settle client, stdio MCP server (5 tools), CLI (9 commands), library exports |
| Spec and data | `spec/mandate-scope-1.md`, `conformance/vectors.json`, `scripts/make-vectors.mjs` | Normative spec; 9 deterministic vectors with public fixed-seed test keys; generator self-checks every vector |
| Site | `site/index.html` | Static landing page, no scripts, no external requests, CSP-friendly |
| Tests | `test/*.test.mjs`, `test/helpers.mjs` | 102 tests, all passing on Node 24.22.1 (including `redteam.test.mjs`) |
| Pages wiring | `migrate/lib/mandatescope-page.mjs`, `migrate/build.mjs`, `scripts/smoke.mjs`, `.github/workflows/pages.yml` | Writes `public/mandatescope/index.html` with canonical URL and og:url, adds `/mandatescope/` to root sitemap, inventory, build report and smoke list; no placeholders |
| Red-team record | `plans/PRODUCT-LAW-01-redteam.md` | Prior-art table, citation check with quotes, code/policy holes and fixes, deploy proof |
| Distribution | `distribution/README.md`, `01`–`04` | 39-platform kit with exact copy and steps |
| Decision | `plans/PRODUCT-LAW-01.md`, `PRODUCT-LAW-01-product.md` | Decision record, scorecard, sources, actions |

### 5.1 Verification (run 2026-12-17)

- `node --test "test/*.test.mjs"` in `mandatescope/`: **102 tests, 102 pass, 0 fail** (2.4 s), including 15 red-team tests.
- `npm pack --dry-run`: 22 files, package size 55.2 kB (unpacked 194.5 kB); name `mandatescope` was free on the registry (HTTP 404 on 2026-12-17).
- Site build: `node migrate/build.mjs` passes and prints `mandatescope page: /mandatescope/ (sitemap added)`; `node --test test/site.test.mjs test/inbox.test.mjs`: 32 pass, 0 fail; local `scripts/serve.mjs` + `SMOKE_BASE=http://127.0.0.1:3999 node scripts/smoke.mjs`: 76 URLs ok.
- `node src/cli.js demo` (real Ed25519 keys, real signatures, no mocks):

```
1. within_mandate       ord_A  PRINCIPAL_BEARS principal=7400 merchant=0 (no findings)
2. approved_purchase    ord_B  PRINCIPAL_BEARS principal=9400 merchant=0 (no findings)
3. split_at_total_cap   ord_C  SPLIT           principal=3200 merchant=2800 (AMOUNT_EXCEEDS_TOTAL)
4. merchant_not_allowed ord_D  MERCHANT_BEARS  principal=0 merchant=2500 (MERCHANT_NOT_ALLOWED)
```

- API tests start a real HTTP server and a stub facilitator on localhost, then exercise: 402 challenge shape, team API key, x402 verify→review→settle with response headers, 402 challenge shape, team API key, x402 verify→review→settle with response headers, facilitator rejection, settlement failure, precedent publish/read/filter, 413/400/404, and evaluator key loading.
- MCP tests spawn the real stdio server and speak JSON-RPC lines (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`, unknown method).
- The conformance test regenerates `conformance/vectors.json` by running `scripts/make-vectors.mjs` and compares byte for byte with the committed file.

### 5.2 Money path (wired, not published)

- Free: engine, CLI, MCP server, `/v1/verify`, `/v1/evaluate`, `/v1/bundles`, register reads.
- Paid: `POST /v1/disputes/review` at **$2.00 per review**. Two rails: x402 v2 `exact` (USDC on Base default; `X402_PAY_TO` + `X402_FACILITATOR_URL`) and team API keys (`MANDATESCOPE_API_KEYS`). Optional Stripe checkout link via `STRIPE_PAYMENT_LINK`, shown on `/v1/pricing` and in 402 bodies with a `Link: rel="payment"` header.
- No Stripe payment link was created in this work. No secrets are in the repo. No live endpoint is deployed. `node src/cli.js serve` is the local entry point.
- Pricing logic: $2 per case is under 1% of the $233 average agentic order and small next to a chargeback fee; teams self-host the engine free and pay only for the neutral hosted determination and precedent publication.

## 6. Risks and counterarguments

- **Entrants can move fast.** A funded merchant-side tool could publish a "neutral" policy, or ACP could adopt ATDRP (issue #303 / PR #316) with a deterministic per-line rule. Mitigation: open spec + conformance + register now; credit ATDRP; offer to align field names and contribute vectors to the ATDRP thread; stay vendor-neutral; publish anonymised outcomes; invite PSPs and platforms to co-cite the policy.
- **Legal weight.** A private policy is not law. Mitigation: explicit disclaimer everywhere; policy defers to card-network rules and law; parties opt in; no claim of arbitration; wording ready for Master's legal review.
- **Cold-start precedent register.** An empty register has no citations at launch. Mitigation: register fills from paid reviews and opt-in submissions; vectors and spec are useful before the first precedent.
- **Embedded keys prove possession, not identity.** Mitigation: documented limitation; pin keys out of band; v1 has no registry; approval must be signed by the same principal key.
- **Merchants may not ask agents for mandates soon.** Mitigation: the pre-flight verifier is useful to agent platforms and PSPs immediately; the dispute policy works with ordinary purchase records; the engine is free.
- **Big platform owns the rules.** Visa, Mastercard or large platforms could define their own evidence formats. Mitigation: open spec is compatible with AP2/ACP mandate artifacts; a small neutral standard can become the shared reference both sides cite; being early and citable is the position.
- **Scoring subjectivity.** Scores are judgement calls; section 3 lists entrants so a reader can disagree with the verdict. The chosen wedge is the only high-score candidate whose sources explicitly call the layer open.
- **Overclaim risk in marketing.** Copy avoids "legally binding", "guaranteed" and "court-admissible". The red-team pass removed "no one holds the neutral layer", "nobody holds", "still being written" and "signed determination" wording; keep it corrected.

## 7. Distribution kit (39 platforms + 2 bonus channels)

Kit index: `mandatescope/distribution/README.md` (tokens, fire order, rules, account status legend).

| File | Platforms | Angle focus |
| --- | --- | --- |
| `01-developer-platforms.md` | GitHub, npm, Hacker News, Lobsters, dev.to, Hashnode, Reddit r/AI_Agents, Product Hunt, Indie Hackers, Peerlist (10) | Open spec, zero dependencies, runnable demo, policy critique |
| `02-registries-and-protocols.md` | ClawHub, Smithery, Glama, mcp.so, PulseMCP, Hugging Face, Kaggle Datasets, SSRN, Zenodo, AlternativeTo, SaaSHub, BetaList (12) | MCP tools for agents; citable vectors and DOI; permanent listings |
| `03-social-and-commerce.md` | LinkedIn, X, Bluesky, Mastodon, Medium, Substack, HackerNoon, Reddit r/ecommerce, Reddit r/shopify, Reddit r/fintech, Shopify Community, YouTube (12) | Liability story for merchants and payments; evidence checklist; ongoing "The Mandate" newsletter |
| `04-germany-europe.md` | XING, Entwickler.de, Onlinehändler-News, Payment & Banking, F6S, Crunchbase (6) + bonus r/legaltech and ACP GitHub Discussion #303 | German payments/e-commerce/engineering; legal-tech evidence standard; constructive contribution to ATDRP |
| `distribution/README.md` | Rules and wave plan | Tokens `{SITE}`, `{API}`, `{REPO}`, `{NPM}`, `{SPEC}`; no cold email; no vote requests; no paid placement |

Each entry has: where to post, the specific angle, exact copy, exact steps, and status (READY / NEEDS DEPLOY / NEEDS NPM / NEEDS ASSET / NEEDS ACCOUNT). Nothing was posted or sent.
