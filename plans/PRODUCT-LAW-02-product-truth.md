# PRODUCT-LAW-02 — Second product deep research: Product Truth Profile (PTP/1)

- Date: 2026-12-17
- Status: **research only.** Nothing was built, published, deployed, posted or spent. Working name `Product Truth Profile (PTP/1)` is not cleared for trademark or domain use.
- Mandate: find the next trust gap in agent commerce that is not MandateScope and not a generic audit; shallow research everywhere; real money at stake; an open standard plus reference engine that is hard for another AI to replicate; check against current 2026 standards and proposals with dated sources; one recommendation with evidence, novelty, first version and first paid surface.

## 0. Recommendation in one box

| Item | Answer |
| --- | --- |
| Recommended candidate | **Product Truth Profile (PTP/1)** — an open profile and zero-dependency reference engine for machine-checkable product identity, issuer/licence authority and GPSR/DPP compliance at agent checkout. |
| The question it answers | **"What exactly is this product, and who may speak for it?"** W3C/GS1's December 2026 workshop report says agent protocols answer who is acting, but not what is being bought; "Similarity is not identity"; "Product identity is absent from agent protocols; authority to speak for a product is not machine-checkable." |
| Buyer and money at stake | Agent platforms and merchants selling in the EU (GPSR distance-sales disclosures apply since 13 Dec 2024); brands and licensees facing counterfeit and unauthorised sellers (EU seizures: 196M items, EUR 6.3B in 2025, +67% year on year); marketplaces and payment platforms that need a product-level evidence record before an agent pays. |
| Why now | W3C/GS1 report published 10 Dec 2026 names the authority gap; EU Digital Product Passport Registry went live 20 Jul 2026 and battery passports become mandatory 18 Feb 2027; agent checkout feeds still treat GTIN as optional; no open, machine-checkable authority profile plus reference engine found. |
| First version | Open `PTP/1` spec + zero-dep Node verifier (CLI, local HTTP API, MCP tool) + conformance vectors. Verifier states: `VERIFIED` / `PARTIAL` / `UNVERIFIED` / `CONFLICT`, with reason codes. It checks GS1 GTIN/Digital Link shape, issuer signature, licence/authority chain, GPSR Art. 19 fields, optional DPP link, recall/safety state and conflicts. **No unit-level authenticity claim.** |
| First paid surface | **Hosted signed verification receipts API** for agent platforms and merchants: send a product record/link and context, get a signed, timestamped receipt with the state, checks and authority-chain result; durable receipt log. Free open engine, CLI and MCP tool drive adoption. Pricing hypothesis: usage-based per receipt (validate price after 10 buyer interviews). |
| Novelty (honest) | Not "the first product-data standard": GS1, GS1 Digital Link, Verified by GS1, EU DPP, W3C VCs and proprietary KYP registries exist. What does not exist in the sources checked: an open, free, machine-checkable profile that binds **authority to speak for a GTIN** (brand → licensee → seller roles) to GPSR/DPP fields, explicit unknown/conflict states, conformance vectors and signed verification receipts for agent checkout. W3C/GS1 participants propose the entitlement check; no open reference engine + receipts was found. |
| Moat (honest) | Code is MIT and copyable. Hard to copy quickly: authority attestations and licence-chain data, signed receipt history, conformance suite, brand/licensee and platform relationships, and standards credibility. Same structure as a standards body plus a trust register. |
| Law check | Big money problem named by a W3C/GS1 workshop (Dec 2026) and EU regulation; new open layer, not an audit or wrapper; deep dated research below; distribution channels overlap MandateScope's buyer side plus GS1/DPP/compliance channels. |
| First next step (no build yet) | 10 buyer interviews (agent platforms, EU merchants, brands/licensees), field mapping test on 50 public product records, legal review of GPSR vs "verification" wording, name check, then a spec draft only on Master's go. |

## 1. Method and scoring

Searched live public sources on 2026-12-17: W3C/GS1 workshop report and position statements, GS1 architecture findings, European Commission DPP pages, EUR-Lex (GPSR, PLD), EUIPO/OECD enforcement data, OpenAI/ACP product feed spec, UCP/AP2/x402/ERC-8183 proposals, RAND insurance research, and agent-returns proposals. Candidate scores are judgement calls, shown with entrants so a reader can disagree.

Rubric (1–5): **P** problem size and urgency; **N** novelty (new layer vs feature); **M** moat (data, authority network, standard adoption); **B** free build feasibility; **€** money path; **D** distribution reach.

| # | Candidate | P | N | M | B | € | D | Total | Entrants / gap | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **Product Truth Profile (PTP/1)** — product identity + authority chain + GPSR/DPP at agent checkout | 5 | 5 | 5 | 4 | 4 | 4 | **27** | W3C/GS1 report names missing authority layer; GS1 Digital Link and DPP exist as data/resolution; Fabacus KYP is proprietary; no open authority profile + reference engine + signed receipts found | **CHOSEN** |
| 2 | Agent returns / refunds evidence | 5 | 3 | 3 | 4 | 4 | 4 | 23 | NRF 2025: $849.9B returns, 9% fraudulent; UCP returns proposal #544 (24 Jun 2026) and signed receipts #1063 (18 Nov 2026) active; Mastercard guide; Happy Returns proprietary MCP | Rejected: platform-owned return rails and UCP itself are moving into this; less open white space |
| 3 | A2A sub-delegation accountability | 4 | 3 | 2 | 3 | 3 | 3 | 18 | AP2 excludes A2A delegation; ERC-8183 draft (25 Feb 2026) has "No dispute resolution or arbitration; reject/expire is final"; agent identity/delegation crowded | Rejected: moving standards, crowded identity layer, buyer budget unclear |
| 4 | Insurance claim evidence for agent failures | 4 | 3 | 2 | 2 | 3 | 3 | 17 | EU AI Liability Directive withdrawn 6 Oct 2025; PLD excludes pure economic loss; RAND (15 Sep 2026) finds broad AI exclusions and silence; enterprise sales | Rejected: regulated enterprise sales, no admitted product, long cycle, poor solo build fit |

### Why the other three were rejected

- **Agent returns/refunds.** The money is large: NRF projects $849.9B in US retail returns for 2025 and reports 9% of returns are fraudulent (15 Oct 2025). But UCP already has an open proposal `dev.ucp.returns` (#544, 24 Jun 2026, milestone 2027-03-30) and signed refund receipts work (#1063 / PR #1109, 18 Nov 2026, business-signed). Mastercard publishes returns guidance and Happy Returns runs a proprietary MCP. A new entrant would fight the protocol owners and merchant platforms; the open gap is narrower than product authority.
- **A2A sub-delegation accountability.** Real problem, but AP2's scope excludes A2A delegation, ERC-8183's own security section says "No dispute resolution or arbitration; reject/expire is final" (25 Feb 2026), and identity/delegation is crowded (agent identity providers, VC/DID stacks, AP2, Verifiable Intent, x402 auth-capture). The buyer is diffuse and the payment for "delegation proof" is unclear.
- **Insurance claim evidence.** EU AILD was withdrawn on 6 Oct 2025; the Product Liability Directive (EU) 2024/2853 excludes pure economic loss from its scope; RAND's 15 Sep 2026 report finds many carriers excluding AI losses and most remaining silent. Insurance Insider (1 Sep 2026) reported small limits ($5–25M) and no claims history. This is a regulated, enterprise, long-cycle sale with no admitted product; poor fit for a zero-spend launch.

## 2. What is still shallow everywhere (dated evidence)

### 2.1 The standards gap is now explicit

The W3C/GS1 Workshop on E-Commerce for Humans and AI Agents was held 8–9 September 2026 in Zurich and online (94 in-person, ~80 remote, 25 presentations, eight breakout sessions). The report was announced on **10 December 2026**. It is a workshop report, not a standard; it records directions and took no formal decisions. Its own key takeaway:

> "**Agent protocols say who is acting, but not what is being bought.** None of the protocols presented defines product identity. 'Similarity is not identity': an agent can do everything right and still deliver the wrong product. GS1 identifiers expressed as GS1 Digital Link URIs were proposed as the open, brand-controlled, extensible identity that protocols could reference."

Its layer table names the gap directly:

> Product identity and data — "What exactly is this product, and who may speak for it?" — main gap: **"Product identity is absent from agent protocols; authority to speak for a product is not machine-checkable."**

The report's principal directions include: reference open, brand-controlled product identity in agent protocols; make brand-authoritative product data easier for agents to discover and verify; bind agent identity to a responsible party; preserve standard evidence for disputes. The W3C news page (10 Dec 2026) lists these as workshop outcomes, not adopted standards.

### 2.2 Resolution is not authority

A presentation at the workshop (Sven Böckelmann, "Trusted Resolution", 9 Sep 2026) separated three layers:

- **Resolution** — "Where is the data?" Digital Link resolves a GTIN; "Any domain will do."
- **Verification** — "Who signed it?" A signature and identity anchor prove the signer; "Neither mentions the GTIN."
- **Authority** — "May the signer speak about this GTIN? And may it say this?"

Digital Link's own summary of the report (2 Dec 2026) states it plainly: "Anyone can host a valid Digital Link for any GTIN, and a retailer announcing a recall is not the same as the brand announcing it." A W3C position statement from benelog (issue #31, 10 Jul 2026) makes the same point: "Resolution is not authority. TLS proves the domain, not authority for the GTIN. `attacker.example/01/<gtin>` resolves fine." and "Verification is not authority either. A VC verifier proves the signature ... It does not prove the issuer may speak for this GTIN."

This is the white space: not another resolver or signature checker, but an **open, machine-checkable authority profile** that tells an agent whether a signer is entitled to speak for this product, and what it may say.

### 2.3 What already exists (credit and boundaries)

| Existing piece | What it does | What it leaves open |
| --- | --- | --- |
| **GS1 Digital Link** | Open standard identifier/URI; resolves GTIN/batch/serial to brand data and linksets | Anyone can host a valid Digital Link for any GTIN; resolution says where data is, not who may speak for the product |
| **Verified by GS1** | GS1 lookup for brand/company/GTIN data; limited public surface and attributes | Not an agent-facing authority-chain proof; brand-company/licensee authority ambiguity; no signed verification receipt for a checkout decision |
| **GS1 licence registry / entitlement check** | GS1 knows the holder; workshop report records proposals for machine-checkable entitlement using the GS1 licence registry, licence-chain verifiable credentials and published roles | Proposal stage (workshop report, Dec 2026); no open profile + reference engine + signed receipts found in this pass |
| **EU Digital Product Passport (DPP)** | EU registry for unique product identifiers and mandatory data under ESPR delegated acts; Registry operational 20 Jul 2026 | Sector-by-sector rollout (batteries mandatory 18 Feb 2027; transition at least 18 months after delegated acts); a registry/data source, not an agent authority-verification protocol or checkout receipt |
| **W3C Verifiable Credentials / DID / OpenID4VCI** | Credential and signature plumbing; issuer identity anchors | Generic; no product-truth vocabulary, GS1 authority rules, GPSR fields or conflict states |
| **Fabacus Know Your Product / Verifiable Product Registry** | Position statement at W3C/GS1 (10 Jul 2026): licensor-governed product identity, authorised licensed products, rights context, evidence of market presence | Proprietary registry; demonstrates real demand and is prior art, not an open standard + free reference engine |
| **OpenAI / ACP product feed** | Product feed for ChatGPT/ACP commerce; nine required basic fields | `gtin` is Optional (8–14 digits, valid check digit recommended if present); no issuer authority chain, no GPSR proof, no signed verification receipt |
| **AP2 / UCP / ACP / x402** | Mandates, checkout, orders, payments | They define who acts and how payment happens, not what is being bought or who may speak for the product |
| **Brand authentication services** | Physical/item authentication, proprietary tags and scans | Unit-level authentication is a different claim; PTP/1 must not pretend to verify a physical unit |

GS1's Architecture Finding "GS1 Identification and Data – Integrity and Security" (Release 1.0, Final, Feb 2026) frames integrity as ensuring identifiers and data are accurate and correctly applied, and security as ensuring only authorised parties may act. That is the right problem statement; a machine-checkable authority profile is the missing developer-facing layer.

### 2.4 Law and money: why buyers will pay

- **GPSR applies from 13 December 2024.** Article 19 requires online/distance-sale offers to clearly and visibly indicate at least: manufacturer name/trade mark and postal/electronic address; where the manufacturer is not established in the EU, the responsible person under Article 16(1) or Regulation (EU) 2019/1020; information identifying the product, including a picture, type and any other identifier; and any warning or safety information. An agent checkout that drops or misstates these fields creates regulatory exposure for the seller/platform. PTP/1 can check presence, structure and issuer authority without giving legal advice.
- **DPP timing creates a deadline.** The DPP Registry became operational on 20 July 2026. DPP becomes mandatory for certain battery types on 18 February 2027; after delegated acts, operators have at least an 18-month transition. Battery sellers and their agents need to link products and passports before that date.
- **Counterfeit scale.** EU enforcement authorities detained over **196 million counterfeit items** worth an estimated **EUR 6.3 billion** in 2025, 67% more items than 2024 and 29% above the previous record (EUIPO/DG TAXUD, 22 Oct 2026). OECD/EUIPO estimate global counterfeit trade at **USD 467 billion** (2.3% of world imports) and EU imports at USD 117 billion / 4.7% (7 May 2025). Agents cannot inspect a physical unit; they can at least check whether the product claim and the party speaking for it are authorised.
- **Agent protocols leave the object undefined.** W3C/GS1: "An agent can do everything right and still deliver the wrong product" — one GTIN may cover a reformulation, promo pack or different sourcing. OpenAI's feed spec still lists `gtin` as optional. A cheap, deterministic product-truth check before payment addresses a gap that neither payment mandates nor checkout protocols close.

## 3. Recommended candidate: Product Truth Profile (PTP/1)

### 3.1 What PTP/1 is

An open profile for a signed **Product Truth Record** plus a deterministic verifier:

1. **Product identity** — GTIN (8/12/13/14 digits with valid check digit) and/or GS1 Digital Link URI; product name, brand, variant/model; optional batch/serial scope (explicitly model/batch/item level, never a claim that a physical unit is genuine).
2. **Who may speak for it** — issuer identity (organisation, domain, key); role (`manufacturer`, `brand_owner`, `licensee`, `authorised_reseller`, `marketplace`, `safety_authority`); licence/authority chain: who granted the right, scope (brand, territory, product range, time window), revocation status; policy for conflicts (for example, brand recall beats reseller listing).
3. **What must be disclosed** — GPSR Art. 19 fields for the target market: manufacturer name/trademark and contact address; EU responsible person when the manufacturer is outside the EU; product identification fields (type, picture URL, identifiers); warnings/safety information and language; optional DPP link, battery passport fields when applicable, recall/safety notices.
4. **What the agent gets** — signed verification receipt with state, per-check results, authority-chain result, evidence references, timestamp, verifier key id and receipt hash.
5. **What it never claims** — not unit-level authentication, not a legal compliance certificate, not a replacement for the official DPP registry or market surveillance, not a guarantee that a physical item matches a record.

### 3.2 Deterministic output states

- `VERIFIED` — identity valid, issuer and authority chain valid for the stated role/scope, required GPSR fields present for the market, no conflict, no active recall in the supplied records.
- `PARTIAL` — identity and some fields valid, but required fields, DPP link, authority scope or market coverage are incomplete; reason codes list what is missing. An agent can choose a policy for `PARTIAL` (for example, block checkout or require human review).
- `UNVERIFIED` — issuer signature, authority chain or identity check cannot be verified (unknown issuer, expired/revoked licence, wrong GTIN check digit, missing signature).
- `CONFLICT` — two authoritative-looking records disagree (recall vs in-stock; licensee outside territory; brand vs reseller claims; mismatched GTIN/DPP link).

No model in the decision path. Same inputs, keys and time give the same state and reasons.

### 3.3 Why it is novel and hard to copy fast

- **The gap is named by the standards community itself** (W3C/GS1, 10 Dec 2026): product identity is absent from agent protocols and authority to speak for a product is not machine-checkable.
- **Existing pieces do not combine into this:** GS1 Digital Link resolves; Verified by GS1 looks up; DPP stores; W3C VCs verify signatures; Fabacus sells a proprietary KYP registry; OpenAI/ACP feeds omit required authority and GPSR checks. The open profile + zero-dep verifier + conformance vectors + signed receipt log is the new package. Credit the W3C/GS1 proposals and Fabacus explicitly; do not claim to have invented product identity or licence registries.
- **Moat is authority and trust, not code:** a copy can reproduce the JSON format, but not the signed authority attestations from brands/licensees, the receipt history that platforms rely on, the conformance suite both sides test against, or the standards relationships. That is the same "open code, compounding register" structure that makes MandateScope defensible, applied to a bigger pre-payment market.
- **Hard for another AI to replicate quickly:** requires GS1/DPP domain mapping, licence-chain semantics, GPSR field rules, conflict policy, real issuer attestations and legal care about "verification" wording; a generic wrapper or audit cannot produce those.

### 3.4 First version (do not build yet)

1. **Spec `PTP/1`** — normative JSON schema, canonical JSON (reuse the integer-only/canonical conventions proven in MandateScope, but keep PTP a separate product), Ed25519 signed credentials (W3C VC-compatible envelope optional), authority-chain rules, GPSR field matrix for at least footwear/apparel and batteries, conflict and unknown rules, receipt format and verifier keys.
2. **Zero-dependency Node reference engine** — `src/ptp.js` with `verifyProductTruth({ record, market, now, trustedIssuers, authorityPolicy })` returning `state`, `reasons`, `checks`, `authority_chain`, `receipt_hash`; GTIN check-digit validation; Digital Link parsing (offline; optional HTTPS resolve behind an explicit flag); explicit `unknown` handling; no network by default.
3. **Conformance vectors** — at least: valid brand record; valid licensee within scope; licensee outside territory; expired/revoked licence; unknown issuer; bad GTIN check digit; missing manufacturer contact; missing EU responsible person; missing warning; recall active vs conflicting in-stock listing; DPP link mismatch; lookalike domain; item-scope claim rejected. Fixed public test keys only.
4. **Delivery surfaces** — CLI `ptp verify`, `ptp inspect`; local HTTP API `POST /v1/product-truth/verify`; MCP tool `verify_product_truth` for agent clients; static landing page only after Master's go.
5. **Explicit limits in the spec and every UI** — model/batch/item-level claims only; no unit authenticity; not legal advice; official DPP/market surveillance and consumer law prevail; revocation/recall data only as current as supplied records.

### 3.5 First paid surface

**Hosted signed verification receipts API** for agent platforms and merchants:

- Input: product record or Digital Link + target market + context (agent id, merchant domain, checkout session id).
- Output: a signed receipt (Ed25519 verifier key, `kid`, `issued_at`, receipt hash, state, reason codes, authority-chain result, checked fields, expiry for caching) and an append-only durable receipt log keyed by receipt id.
- Why a buyer pays: an evidence trail for GPSR distance-sales checks, a gate an agent can enforce before checkout, a dispute/recall record, and a cacheable signed answer from a neutral verifier. The free engine/CLI/MCP lets brands and platforms generate and test records themselves; the paid API is for platforms that need an independent signed receipt and audit log.
- Pricing hypothesis (not committed): usage-based per receipt with a free monthly allowance; validate with 10 buyer interviews before setting a price. No spend, no build, no accounts now.
- Later (not first): authority registry listing/subscription for brands/licensees, DPP connector marketplace, recall feed. Do not start these before the receipts API has design partners.

## 4. Risks, objections and kill criteria

| Risk | Why it matters | Mitigation / test |
| --- | --- | --- |
| GS1 or EU standards absorb the layer | GS1 owns the licence registry and DPP is official; a W3C/GS1 working group could publish an entitlement-check format | Be GS1-compatible; ship an open profile and conformance vectors early; offer the engine as a test suite for their proposals; do not claim to replace GS1/DPP |
| Fabacus or incumbents already own authority data | Fabacus presented a licensor-governed registry at the same workshop (10 Jul 2026) | Differentiate on open spec + free engine + receipts any side can verify; consider partnership/data licensing only if it does not require spend |
| Brands/licensees will not issue authority records | Without issuer attestations the verifier can only return `PARTIAL`/`UNVERIFIED` | Start with 3 design partners (one brand, one licensee, one marketplace); provide a simple signing CLI; accept existing GS1/Verified by GS1 data as partial evidence |
| Authority is legally ambiguous | Brand vs licensee vs reseller vs marketplace rights vary by contract and territory | Publish role/scope policy; make conflicts explicit; never guess authority; get legal review before launch |
| "Verified" overclaim | A product truth verification is not unit authentication or a legal certificate | Fixed wording: "records checked, not a physical unit"; `VERIFIED` only for the profile checks; disclaimers everywhere; no "authentic" claim |
| DPP timing/scope | DPP is not mandatory for all products yet; batteries are first (18 Feb 2027) | Wedge on GPSR Art. 19 (already applicable) + batteries DPP; do not wait for universal DPP |
| Liability for wrong receipt | A platform may rely on `VERIFIED` and lose money | Receipt states exactly what was checked and against which records; no warranty of legality; limit use to evidence; insurance/legal review before paid launch |
| Cold-start | Empty authority registry and no receipts | Free engine + public conformance vectors + test fixtures; demo records for public brands only if accurate; design partners before build |

**Kill criteria (check before building):**

1. GS1 publishes an open, free, agent-facing authority verification API with signed receipts before our v1 draft.
2. Ten buyer interviews produce no willingness to pay for signed receipts or audit logs.
3. Legal review says signed product-truth receipts create unacceptable liability without an insurance or licensed-verifier structure.
4. Fewer than three design partners will supply or sign authority records within 30 days.

**What not to claim:** not unit-level authentication; not "first product standard"; not a DPP registry replacement; not legal advice or a compliance guarantee; not "solves counterfeits".

## 5. Next steps (research only; wait for Master's go)

1. Interview 10 targets: 3 agent platforms, 3 EU merchants/marketplaces, 4 brands/licensees (footwear + batteries first).
2. Field-mapping test: take 50 public product records and check GPSR Art. 19 fields + GS1 identifiers; measure how many produce `VERIFIED` / `PARTIAL` / `UNVERIFIED` / `CONFLICT`. Do not publish claims until measured.
3. Legal review: GPSR wording, "verification receipt" liability, no legal advice, DPP relation.
4. Name check: `PTP/1` and product name; domain and trademark check before public use.
5. Write a spec draft only after steps 1–4 and Master's explicit go. No code, accounts, deploy, npm or spend yet.

## 6. Sources (checked 2026-12-17)

| ID | Source and URL | Date | Fact used |
| --- | --- | --- | --- |
| S1 | W3C, "Report — Workshop: E-Commerce for humans and AI Agents" — https://www.w3.org/2026/ecommerce-agents/report.html | workshop 8–9 Sep 2026; report announced 10 Dec 2026 | "Agent protocols say who is acting, but not what is being bought"; "Product identity is absent from agent protocols; authority to speak for a product is not machine-checkable"; directions; draft, no formal decisions |
| S2 | W3C news, "W3C/GS1 Workshop Report: E-commerce for Humans and AI Agents" — https://www.w3.org/news/2026/w3c-gs1-workshop-report-e-commerce-for-humans-and-ai-agents/ | 10 Dec 2026 | Publication date; 94 in-person, ~80 remote; outcome directions |
| S3 | Sven Böckelmann, "Trusted Resolution" (workshop slides) — https://www.w3.org/2026/09/ecommerce-agents/slides/Sven_Boeckelmann.pdf | 9 Sep 2026 | Resolution vs verification vs authority; "Neither mentions the GTIN"; "nothing anywhere says what a party is entitled to say" |
| S4 | Digital Link, "W3C/GS1 workshop report: product identity for AI agents" — https://digital-link.com/news/w3c-gs1-workshop-report-product-identity/ | 2 Dec 2026 | "Anyone can host a valid Digital Link for any GTIN"; report marked draft; proposals for GS1 licence registry entitlement checks, licence-chain VCs, published roles |
| S5 | benelog position statement, W3C/GS1 workshop issue #31 — https://github.com/w3c/ecommerce-for-humans-and-AI-Agents-workshop/issues/31 | 10 Jul 2026 | "Resolution is not authority. TLS proves the domain, not authority for the GTIN"; "Verification is not authority either" |
| S6 | Fabacus position statement, "Verifiable Brand/IP Licensed-Product Identity..." — https://w3c.github.io/ecommerce-for-humans-and-AI-Agents-workshop/position_statement/Fabacus_W3C_GS1_Position_Statement_vFinal.pdf | 10 Jul 2026 | Know Your Product; Verifiable Product Registry; proprietary prior art |
| S7 | GS1 Architecture Finding, "GS1 Identification and Data – Integrity and Security", Release 1.0 Final — https://ref.gs1.org/architecture/findings/integrity-and-security/1.0.0 | Feb 2026 (published 16 Feb 2026) | Integrity = identifiers and data accurate/correctly applied; security = only authorised parties |
| S8 | Regulation (EU) 2023/988 (GPSR), Article 19 — https://eur-lex.europa.eu/eli/reg/2023/988/art_19/oj/eng ; application date — https://eur-lex.europa.eu/eli/reg/2023/988/oj/eng | applies from 13 Dec 2024 | Distance-sales disclosures: manufacturer name/address, EU responsible person, product identification, warnings/safety information |
| S9 | European Commission, "Digital Product Passport" — https://single-market-economy.ec.europa.eu/single-market/digital-product-passport_en ; "The Digital Product Passport Registry is now live" — https://single-market-economy.ec.europa.eu/news/digital-product-passport-registry-now-live-2026-07-20_en | Registry live 20 Jul 2026; page updated 2026 | DPP Registry operational 20 Jul 2026; batteries mandatory 18 Feb 2027; transition at least 18 months after delegated acts |
| S10 | EUIPO, "Detentions of counterfeit goods in the EU reached an all-time high in 2025" — https://www.euipo.europa.eu/en/news/detentions-of-counterfeit-goods-in-the-eu-reached-an-all-time-high-in-2025 ; DG TAXUD — https://taxation-customs.ec.europa.eu/news/eu-detains-record-196-million-counterfeit-items-worth-eur-63-billion-2025-2026-10-22_en | 22 Oct 2026 (joint report) | 196M counterfeit items, EUR 6.3B, +67% vs 2024, +29% above 2023 record |
| S11 | OECD/EUIPO, "Global trade in fake goods reached USD 467 billion..." — https://www.oecd.org/en/about/news/press-releases/2025/05/global-trade-in-fake-goods-reached-USD-467-billion-posing-risks-to-consumer-safety-and-compromising-intellectual-property.html ; EUIPO report page — https://www.euipo.europa.eu/en/publications/mapping-global-trade-in-fakes-2025 | 7 May 2025 | USD 467B (2.3% of world imports, 2021 data); EU imports USD 117B / 4.7% (EUIPO: EUR 99B) |
| S12 | OpenAI, "Products — Agentic Commerce" / product feed spec — https://developers.openai.com/commerce/product-feeds/spec ; https://developers.openai.com/commerce/specs/file-upload/products | checked 17 Dec 2026 | Nine required basic fields; `gtin` Optional (8–14 digits) |
| S13 | Agentic Commerce Protocol specification — https://github.com/agentic-commerce-protocol/agentic-commerce-protocol | 17 Apr 2026 | Checkout/cart/order/payment; settlement/refunds/chargebacks remain with merchant/PSP; no product authority |
| S14 | AP2 specification — https://ap2-protocol.org/ap2/specification | v0.2, 2026 | Mandate/receipt verification; dispute-resolution details outside scope; no product identity layer |
| S15 | x402 v2 specification — https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md | 2025-12-09 | HTTP payment requirements; no product truth or mandate rules |
| S16 | NRF, "2025 Retail Returns Landscape" — https://nrf.com/research/2025-retail-returns-landscape | 15 Oct 2025 | $849.9B projected US returns in 2025; 9% of returns fraudulent |
| S17 | UCP returns proposal #544 — https://github.com/Universal-Commerce-Protocol/ucp/issues/544 ; evidence links proposal #1203 — https://github.com/Universal-Commerce-Protocol/ucp/issues/1203 | 24 Jun 2026; 6 Dec 2026 | Open `dev.ucp.returns` proposal; #1063 signed receipts referenced by #1203 (18 Nov 2026) |
| S18 | ERC-8183: Agentic Commerce — https://eips.ethereum.org/EIPS/eip-8183 | 25 Feb 2026 | "No dispute resolution or arbitration; reject/expire is final"; evaluator trusted |
| S19 | EUR-Lex, withdrawal of Commission proposals — https://eur-lex.europa.eu/eli/C/2025/5423/oj/eng ; procedure 2022/0303 — https://eur-lex.europa.eu/procedure/EN/2022_303 | 6 Oct 2025 | AI Liability Directive proposal withdrawn |
| S20 | Directive (EU) 2024/2853, Product Liability Directive — https://eur-lex.europa.eu/eli/dir/2024/2853/oj/eng | 18 Nov 2024 (applies from 8 Dec 2026) | Recital 24: pure economic loss does not by itself trigger liability; scope excludes pure economic loss |
| S21 | RAND, "The Insurability of Artificial Intelligence" — https://www.rand.org/pubs/research_reports/RRA5130-1.html | 15/16 Sep 2026 | Carriers excluding AI losses or silent; coverage untested and disputed |
| S22 | CSIS, "The Insurance Industry's Retreat from AI..." — https://www.csis.org/analysis/insurance-industrys-retreat-ai-threatens-slow-innovation-and-adoption | 4 Sep 2026 | Secondary: 80%+ of exclusion requests approved; Aon matrix: 90 of 112 cells "Excluded" |
