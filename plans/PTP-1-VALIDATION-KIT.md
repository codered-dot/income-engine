# PTP/1 validation kit — name check, 10 interviews, field test, go/no-go evidence

- Date: 2026-12-17
- Status: **validation kit only.** No product was built, published, deployed, listed, registered or sold. No spec draft, no code, no domain, no npm package, no account, no spend. Nothing here is legal advice.
- Based on: `plans/PRODUCT-LAW-02-product-truth.md` (candidate 1: Product Truth Profile, working code `PTP/1`).
- Decision owner: Master. Written go/no-go is required before any spec, code, domain, page or sale.

## 0. What is being validated

| Item | Value |
| --- | --- |
| Candidate | Open profile and zero-dependency verifier for machine-checkable product identity, issuer/licence authority and GPSR/DPP fields at agent checkout |
| Working name | **Product Truth Profile**. Do **not** use the short code `PTP/1` in public (see §A: collision with PharmaLedger PTP and IEEE 1588 PTP) |
| Buyer | Agent platforms and EU merchants/marketplaces; brands and licensees as authority sources |
| First paid surface | Hosted signed verification receipts API (the free engine, CLI and MCP tool drive adoption) |
| Output states | `VERIFIED`, `PARTIAL`, `UNVERIFIED`, `CONFLICT` plus reason codes; no unit-authenticity claim |
| Not being tested | Physical-unit authentication, legal compliance certification, or replacing GS1 / EU DPP |

The four kill criteria in `PRODUCT-LAW-02` §4 and the five next steps in §5 are the gate. This file turns them into checks with exact artifacts, so Master can say go or no-go on evidence, not on opinion.

---

## A. Name and collision check (preliminary, checked 2026-12-17)

These are desk checks only. They do not clear a trademark. A formal register search is an open gate item (Gate A in §D).

### A.1 Results

| Scope | Query / identifier | Result on 2026-12-17 | Verdict |
| --- | --- | --- | --- |
| Exact name, web | `"Product Truth Profile"` | No product, protocol or standard with this exact name in the result set. Results were adjacent ideas: GS1 Digital Link, UNTP Digital Product Passport, PharmaLedger "Product Trust Platform", W3C/GS1 workshop slides | No exact collision found; descriptive |
| Term, web | `"product truth"` retail / AI commerce | Crowded descriptive term in 2026: FeedZip "Product Truth" page, DeepLumen "product truth layer" glossary (18 Jun 2026), kn8 checklist (12 Jul 2026), Retail Technology article (28 Jul 2026), Krev guide (28 Nov 2026), rewarx (14 Dec 2026) | Weak as a brand; never claim exclusivity |
| Short code, domain | PharmaLedger **Product Trust Platform (PTP)** | Non-profit association platform on GS1 Digital Link + EU DPP, in production since 2023, "one verified source of product truth"; pages name "Product Trust Platform 2.0" and "PTP 2.0"; status page labels "PTP Production …" | **COLLISION** for `PTP` in the same buyer space |
| Short code, standard | IEEE 1588 **Precision Time Protocol (PTP)** | PTP v1 = IEEE 1588-2002, v2 = 1588-2008, v2.1 = 1588-2019; "PTP" is the standard short name | **COLLISION** for `PTP`; `PTP/1` reads like a PTP version |
| Short code, package | npm `ptp` | Exists: "PTP/IP implementation for remote controlling cameras", latest 2.1.0 | Taken |
| Long name, npm | `product-truth-profile`, `product-truth`, `producttruth`, `product-truth-record` | All HTTP 404 on registry.npmjs.org | Unclaimed; not reserved |
| Long name, PyPI / crates.io | `product-truth-profile`, `product-truth-record` | All HTTP 404 | Unclaimed; not reserved |
| GitHub repository names | `product truth profile` / `product truth record` / `ptp verify gtin` / `product truth gs1` | 8 / 12 / 0 / 1 results, all unrelated (API profile repos, analytics projects, `barcode-truth`) | No competing project found by name |
| Domains (RDAP) | producttruthprofile.com / .net / .org / .io / .dev | HTTP 404, no registry record | Unregistered at registry level; premium price unknown; not bought |
| Domains (RDAP) | producttruth.dev, producttruthrecord.com, producttruthrecord.org, ptp1.dev | HTTP 404, no registry record | Unregistered; not bought |
| Domains (RDAP) | ptp1.com | Registered 2020-09-30, expires 2029-09-30, clientTransferProhibited | Taken |
| Trademark registers | EUIPO, USPTO, WIPO | **Not searched** | Open gate item; no clearance claim |

### A.2 Verdict and rules until the name is cleared

1. **Stop using `PTP/1` as a public or semi-public short code.** PharmaLedger's PTP (Product Trust Platform) already means a GS1 Digital Link / DPP product-verification platform, and IEEE PTP is a global timing standard. Use the spelled-out working title "Product Truth Profile" in internal notes only, or pick new short-code candidates and run this same table on each.
2. **Treat the long name as descriptive.** "Product truth" is used by several 2026 AI-commerce vendors. Do not claim "first", "standard", "the product truth protocol" or any exclusive right. Any public wording must credit GS1 Digital Link, Verified by GS1, EU DPP and W3C VC, and separate the new layer (authority profile + receipts) from those.
3. **Buy nothing now.** No domain, no npm scope, no trademark filing. `ptp1.com` is taken; the 404 domains are evidence, not reservations.
4. **Gate A before public use:** professional trademark search (EUIPO + USPTO, Nice classes 9, 42, 45) and a short lawyer review, both paid only after Master's approval. Pass = no blocking mark and a short code with no collision in this table.

Reproduce the desk checks:

```sh
# npm / PyPI / crates
for n in product-truth-profile product-truth producttruth ptp ptp1 product-truth-record; do
  echo "$n npm $(curl -s -o /dev/null -w '%{http_code}' https://registry.npmjs.org/$n)"
done
# GitHub repository names (unauthenticated is rate-limited)
curl -s "https://api.github.com/search/repositories?q=ptp+verify+gtin&per_page=5"
# domain availability signal (404 = no registry record; 200 = registered)
curl -sL -o /dev/null -w '%{http_code}\n' https://rdap.org/domain/producttruthprofile.com
curl -sL https://rdap.verisign.com/com/v1/domain/ptp1.com
```

---

## B. 10-question customer interview script

### B.1 Setup

| Item | Rule |
| --- | --- |
| Length | 30–35 minutes |
| Quotas | 3 agent platforms, 3 EU merchants/marketplaces, 4 brands/licensees (first categories: footwear/apparel and batteries) |
| Access | Warm intros through Master only. No cold email, no scraped contacts, no messages sent by the agent. Master approves every name and introduction. |
| Consent | Ask before notes. No recording without a separate spoken yes. Say who will read the notes. No attribution without written OK. |
| Notes | Store under `research/ptp-interviews/<date>-<segment>.md`; anonymize names (role + company type only) unless the participant agrees to be named. |
| Rules | Learn from past behaviour, do not pitch. Do not describe the product until Q10 is answered. Do not mention MandateScope. Do not lead ("don't you think…"). Ask "what happened last time" and "show me". |
| Opening line | "I am researching how product identity and seller authority are checked before an agent pays. I am not selling anything today. I want to learn how you handle this now and what it costs you. I will take notes; is that OK?" |

### B.2 The 10 questions

Each question has the hypothesis it tests and what a strong answer sounds like. Ask the question exactly as written, then use neutral probes: "Tell me more." "What happened last time?" "Can you show me?" "Who else was involved?"

| # | Question | Tests | Strong signal |
| --- | --- | --- | --- |
| 1 | Walk me through what happens today when an AI agent, feed or marketplace lists or buys one of your products. What product data travels with it, and who owns that record? | Current workflow and owner of product data | A specific system, feed, and named owner; hand-offs are manual or inconsistent |
| 2 | In the last 12 months, when did a product get misidentified, misrepresented or listed by an unauthorised seller? What did it cost in time and money? | Problem is real and funded | A dated incident with cost (refunds, takedowns, hours, legal) |
| 3 | How do you check today that the party publishing a product page or feed is allowed to speak for the brand — licence, territory, role? Show me the last time that check failed. | Authority gap | A failed check or a known blind spot; use of contracts, emails or manual lists |
| 4 | How do you verify the GPSR Article 19 disclosures on a distance-sale listing or agent endpoint — manufacturer, EU responsible person, product identification, warnings? Who does it, and how long does one listing take? | Regulatory pain today | A real check process with hours/cost per listing; known missing fields |
| 5 | What happens today when a recall or safety notice is active for a GTIN? How does an agent or reseller find out, and how fast? | Recall conflict and propagation | A concrete delay or manual list; no machine-readable feed |
| 6 | When you receive a product record from a seller or feed, which fields do you trust without checking, and which do you verify against another source? What makes you reject it? | Existing trust rules | A named verification step or rule list; rejection reasons |
| 7 | If a third party returned a signed record with one of four states — verified, partial, unverified, conflict — which decision would it change: listing approval, blocking an agent purchase, a recall action, or dispute evidence? | Job to be done | A named decision and the cost of getting it wrong |
| 8 | What would make such a receipt unacceptable to you — legal, privacy, liability, integration? What would your legal or security team ask? | Objections and blockers | Specific constraints (liability, data residency, signature trust) |
| 9 | What do you spend today on product data, compliance checks and brand protection — tools, headcount, agencies? Who owns that budget and when is the next review? | Budget reality and timing | A budget line, an owner and a date |
| 10 | If a paid pilot existed — free tier plus a per-receipt price, price not fixed yet — would you test it on live SKUs in the next 60 days? If yes, who signs and what would you need to see? If no, what would have to change? | Willingness to pay and commitment | A named person, a date, a SKU count, or a clear "no" reason |

Do not add a price to Q10. The point is whether the participant moves to a concrete next step; the price is set after 10 interviews.

### B.3 Scoring each interview (fill in after the call)

| Code | Question | Levels |
| --- | --- | --- |
| P (problem) | Q2 | P0 no past incident · P1 anecdote without cost · P2 dated incident with cost |
| W (workaround) | Q3, Q4, Q5, Q6 | W0 nothing · W1 manual and free · W2 paid tool, headcount or agency |
| B (buying signal) | Q7, Q9, Q10 | B0 no need · B1 interest only · B2 concrete next step: person, date, pilot scope or budget owner |
| R (risk) | Q8 | Free text; list every blocker named |

Minimum evidence per interview: date, segment, role (no name unless consented), answers in note form, P/W/B/R codes, one verbatim quote, and the consent status. A call with no P2 and no W1/W2 is still recorded; it counts as demand evidence against the candidate.

---

## C. Small field-test plan (50 public product offers)

### C.1 Question the test answers

Can a deterministic verifier produce useful states and reason codes from real EU-facing product offers today, and how large is the GPSR / authority gap? The test measures data and flags, not buyers, and makes no claim about any brand.

### C.2 Sample and method

| Item | Rule |
| --- | --- |
| Size | 50 product offers |
| Mix | 25 footwear/apparel + 25 products with batteries (first DPP category; e.g. power tools, e-bikes, portable electronics) |
| Source frame | Public product detail pages of large EU marketplaces and brand webshops that sell into the EU; list all 50 URLs and save them in `research/ptp-field/<date>/sample.json` **before** scoring, so the sample cannot be cherry-picked |
| Access | One public page + its public JSON-LD and DPP/Digital Link targets only. No login, no paywall, no checkout, no purchase. Follow `robots.txt`, max 1 request per second, clear user agent |
| Fields per record | Fetched URL, final URL, UTC time, HTTP status; identifier present (GTIN/other); GTIN length and check digit valid; GS1 Digital Link present and resolves; JSON-LD `Product`/`Offer`; brand/manufacturer name; manufacturer postal or electronic address; EU responsible person when the manufacturer is outside the EU; product type and picture URL; warning/safety text and language; DPP or battery-passport link present/resolves; recall/safety notice present; signed authority/licence record present (expected 0) |
| States | Apply the planned rule set by hand and record one of `VERIFIED` / `PARTIAL` / `UNVERIFIED` / `CONFLICT` with reason codes. **Pre-registered fact:** public data has no signed issuer record, so `VERIFIED` cannot be reached in this test and must not appear; any `VERIFIED` is a defect |
| Review | A second pass over 10 randomly chosen records checks the field extraction and state; disagreements are recorded and resolved |
| Output | `research/ptp-field/<date>/sample.json`, `run.json` (50 rows), `summary.md`, `review.md`. Not published; no brand named in public; no claim that any product is fake or non-compliant, only that a field was absent or present on the fetched page at that time |
| Effort | 1 day to build the checklist sheet, 1 day to collect, 1 day to review. Cost: €0 |

### C.3 Pass / fail thresholds (fixed before data collection)

| Gate | Measure | PASS | MARGINAL | FAIL |
| --- | --- | --- | --- | --- |
| G1 identity | Product offers with a GTIN with valid check digit, or a GS1 Digital Link, in page or JSON-LD | ≥ 30 of 50 | 20–29 | < 20 |
| G2 gap is real | Records with at least one missing GPSR Art. 19 field (or missing EU responsible person where the manufacturer is outside the EU), confirmed by the second reviewer | ≥ 25 of 50 | 15–24 | < 15 |
| G3 determinism | Same state and reason codes on a repeat fetch 24 h later | ≥ 45 of 50 identical (≤ 5 changes, each explained in writing) | 40–44 | < 40 |
| G4 battery wedge | Battery products with a resolvable DPP / battery-passport link or official field set | ≥ 3 of 25 | 1–2 | 0 |
| G5 no overclaim | Every state on public data is `PARTIAL` or `UNVERIFIED` with a "no signed authority record" reason; no "authentic" wording | PASS if true | — | Any `VERIFIED` or unit-authenticity wording |

**Overall field test:** PASS when G1, G2, G3 and G5 pass and G4 is not FAIL. MARGINAL results on G1/G2/G3/G4 go to Master with the data; no gate may be FAIL.

Why these numbers: G1 needs a majority with a machine-readable identifier to justify an identity-first profile. G2 needs at least half the sample to show an actionable, reproducible gap. G3 protects against page noise. G4 tests whether the battery deadline is a real wedge. G5 protects the wording boundary (records checked, not a physical unit).

---

## D. Exact evidence needed for the go/no-go decision

GO requires **all six gates PASS**, evidenced by the artifacts below, and a written decision by Master. Any FAIL = NO-GO or PIVOT. HOLD is allowed only for a MARGINAL field test or exactly two B2 interviews, with a dated re-check.

| Gate | Question | Exact artifact | PASS rule | FAIL rule | Status 2026-12-17 |
| --- | --- | --- | --- | --- | --- |
| A — Name | Is the long name usable and is a collision-free short code chosen? | This §A table, re-run with date; plus a professional trademark search report (EUIPO + USPTO, classes 9/42/45) and a short lawyer memo | No blocking mark; short code free of PTP/PTP-1 clashes | A blocking mark, or no cleared short code | Preliminary desk check done; formal search open (needs Master's budget) |
| B — Field test | Is the data gap real and machine-checkable? | `research/ptp-field/<date>/{sample.json,run.json,summary.md,review.md}` | §C overall PASS | Any of G1, G2, G3, G5 FAIL | Not started (plan ready) |
| C — Demand | Will buyers pay or pilot? | 10 interview notes files + `research/ptp-interviews/summary.json` (10 rows with segment, P/W/B/R codes, date) + consent log | ≥ 3 of 10 with B2 (named person, date, scope or budget owner), including ≥ 1 agent platform | < 2 B2 overall, or 0 agent platforms with B2 | Not started; needs Master's warm intros (no cold email) |
| D — Legal | Is a signed receipt acceptable wording and liability? | Written memo from a qualified EU/DE lawyer: firm, date, scope, key quotes on GPSR Art. 19, "verification receipt" liability, no-legal-advice wording, DPP relation | Lawyer accepts a limited evidence receipt with disclaimers and names no blocking liability | Lawyer says liability is unacceptable without insurance or a licensed-verifier structure | Not started; paid review needs Master's approval |
| E — Design partners | Will authority sources sign? | `research/ptp-partners/lois.json`: ≥ 3 written commitments (email or letter) with name, role, GTIN/product scope, what they will sign, date, term; ideally one brand, one licensee, one platform/marketplace | ≥ 3 commitments within 30 days of the ask | < 3 within 30 days | Not started; needs Master's intros |
| F — Standards | Has GS1 / W3C / EU already shipped this? | `research/ptp-standards-check-<date>.md` with dated sources (≤ 30 days old) covering GS1, W3C/GS1 workshop follow-up, EU DPP | No open, free, agent-facing authority verification API with signed receipts found | Such a standard/API exists → stop and re-scope | One point-in-time check from `PRODUCT-LAW-02` (17 Dec 2026); re-check before GO |

### D.1 Decision sheet (Master fills in)

```text
Candidate: Product Truth Profile (short code: TBD, not PTP)
Decision date:
Decision: GO / NO-GO / HOLD
Gate A (name):     PASS / FAIL / open
Gate B (field):    PASS / FAIL / open
Gate C (demand):   PASS / FAIL / open
Gate D (legal):    PASS / FAIL / open
Gate E (partners): PASS / FAIL / open
Gate F (standards): PASS / FAIL / open
Signed by Master:
Reasons:
What would change the answer:
Next allowed action:
```

### D.2 What counts as evidence, and what does not

Counts as evidence: dated notes with verbatim quotes; a P2 incident with a cost; a named budget owner and review date; a B2 next step with a person and date; a lawyer's memo; a signed/emailed partner commitment; an RDAP/npm/registry query with a date; a pre-registered 50-row field run with a second review.

Does not count: "sounds interesting"; verbal encouragement without a date or person; our own article views, reactions or hit counts; survey answers from a panel with no budget owner; an AI-generated estimate; a forecast we wrote ourselves; a demo we built before the gates passed.

---

## E. What is blocked on Master

| Item | What is needed | Why it blocks |
| --- | --- | --- |
| 10 interviews (Gate C) | Warm intros or approval for a contact route for 3 agent platforms, 3 EU merchants/marketplaces, 4 brands/licensees | Round rules ban cold email; the agent cannot source or send outreach alone |
| Legal review (Gate D) | Approval to pay an EU/DE lawyer for a short memo, or Master's own counsel | Legal cost is spend; no spend without Master |
| Trademark search and any domain (Gate A) | Approval for a professional search; purchase only after the name is cleared | Spend and legal risk; nothing was bought or reserved |
| Calendar for the field test (Gate B) | A go-ahead to spend 3 working days on 50 public records | It is the first real work item; no product is built by it |
| Standards re-check (Gate F) | A dated reading of GS1/W3C/EU sources within 30 days of the decision | Standards move; the December check can go stale |

Until those are answered, the candidate stays a plan. No spec, code, repo, npm package, landing page, account, email or sale.

---

## F. Sources checked for this kit (2026-12-17)

| Source | URL | Use |
| --- | --- | --- |
| PharmaLedger Association, About / Product Trust Platform | https://pharmaledger.org/association/about | "Product Trust Platform (PTP)"; GS1 Digital Link product verification |
| PharmaLedger, Product Trust Platform page | https://pharmaledger.org/platform | "one verified source of product truth"; GS1 Digital Link, EU DPP, EPCIS 2.0 |
| PharmaLedger, AstraLabel launch (13 Oct 2025) | https://pharmaledger.org/insights/pharmaledger-expands-digital-trust-solutions-with-launch-of-astralabel-new-partnerships-and-key-leadership-appointments | "Product Trust Platform 2.0" |
| PharmaLedger, Trust Center | https://pharmaledger.org/trust-center | "PTP Production …" status labels |
| IEEE SA, IEEE 1588-2019 | https://standards.ieee.org/ieee/1588/6825/ | Precision Time Protocol (PTP) standard |
| IEEE 1588 Working Group documents | https://sagroups.ieee.org/1588/public-documents | PTP v1 (1588-2002), v2 (1588-2008), v2.1 (1588-2019) |
| npm registry queries | https://registry.npmjs.org/ptp (200); product-truth-profile, product-truth, producttruth, ptp1, product-truth-record (404) | package name collisions |
| PyPI and crates.io queries | https://pypi.org/pypi/product-truth-profile/json (404); https://crates.io/api/v1/crates/product-truth-profile (404); same for product-truth-record (404) | package name collisions |
| GitHub repository search | https://api.github.com/search/repositories?q=product+truth+profile (8 unrelated); q=ptp+verify+gtin (0) | project name collisions |
| RDAP queries | https://rdap.org/domain/<name>; https://rdap.verisign.com/com/v1/domain/ptp1.com | domain status (404 = no record; ptp1.com registered 2020-09-30, expires 2029-09-30) |
| FeedZip, Product Truth | https://feedzip.ai/Product-Truth | "product truth" already used as a product name |
| DeepLumen, Product Truth Layer | https://www.deeplumen.com/glossary/product-truth-layer | "product truth" descriptive use (18 Jun 2026) |
| kn8, AI shopping product data checklist | https://www.kn8.ai/blog/ai-shopping-product-data-checklist | "product truth" descriptive use (12 Jul 2026) |
| Retail Technology, Product truth: the agentic data reckoning | https://www.retailtechnology.co.uk/news/8728/product-truth:-the-agentic-data-reckoning | "product truth" trade usage (28 Jul 2026) |
| Krev, What Is Product Truth for AI Commerce | https://www.krev.ai/blog/ai-commerce-product-truth | "product truth" descriptive use (28 Nov 2026) |
| USPTO trademark search help | https://tmsearch.uspto.gov/?page=help | register search not performed; reminder that clearance search is separate |
| WIPO Global Brand Database | https://branddb.wipo.int/branddb/en/trademark | register search not performed |
