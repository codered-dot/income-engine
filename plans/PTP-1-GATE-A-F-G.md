# PTP/1 Gate A and Gate F — free name screen and dated standards re-check

- Date: **2026-12-17** (UTC)
- Candidate: **Product Truth Profile**, working code `PTP/1` (not for public use — see `plans/PTP-1-VALIDATION-KIT.md` §A)
- Spec: `plans/PTP-1-VALIDATION-KIT.md` §A (name check), §D (Gate A, Gate F)
- Status in one line: **Gate A OPEN** (free register screen done; 3 candidate names proposed; paid similarity search + lawyer memo still missing) · **Gate F PASS** (dated 2026-12-17; re-check by 2027-01-16) · Gate B PENDING (G3 only) · Gates C, D, E OPEN. **Overall: not GO.**
- No spend, no account, no purchase, no filing, no cold email, no product built or published. `/hire/`, dev.to posts, MandateScope and the Gate B data were not touched. Nothing here is legal advice.

## 1. Register access and method (2026-12-17)

Raw access notes: `research/ptp-gate-a/2026-12-17/register-access-and-limits.json`.

| Register | URL | Access on 2026-12-17 | Data used | Limits |
| --- | --- | --- | --- | --- |
| EUIPO eSearch | https://euipo.europa.eu/eSearch/ | **Not reachable directly.** `euipo.europa.eu` resolves to 109.232.208.177; TCP connect timed out from this VM. `www.euipo.europa.eu` answers, but `/eSearch` redirects to a marketing page. No WAF/account workaround tried. | None directly. EU trade marks were searched through the **EM pool** of DPMAregister as a fallback. | EM coverage is the DPMA data copy, not the EUIPO register itself; the EUIPO search interface was not used. |
| TMview (tmdn.org) | https://tmdn.org/tmview/api/search/results | **Not reachable.** TCP connect failed; a read returned the EUIPO WAF page "Problem detected". | None. | Not searched. |
| WIPO Global Brand Database | https://branddb.wipo.int/branddb/en/ | **Not queried by the agent.** The page returns a 1,746-byte Altcha proof-of-work captcha. WIPO's FAQ / terms of use state that automatic querying is disallowed; the developer API needs a WIPO account. | None. Recorded as **NOT QUERIED**. | A manual browser query by Master remains an option. No bypass was attempted. |
| DPMAregister (DE + EM pool + IR pool) | https://register.dpma.de/DPMAregister/smartsearch?queryString=&lt;query&gt; | **Reachable and used.** Smartsearch JSON + one-shot result page; record details parsed from the register pages. | 31 queries, 2026-12-17T10:31:31Z–10:33:55Z (`dpma-queries.json`); 17 record details (`dpma-record-details.json`). | EM/IR data is the DPMA copy; IR records show DE protection status only. |
| USPTO trademark search | https://tmsearch.uspto.gov/ | **Reachable and used** via the public site's backend JSON endpoint (undocumented; no account). | 28 queries, 2026-12-17T10:35:25Z–10:35:37Z (`uspto-queries.json`); exact-PTP set in `uspto-ptp-exact.json`. | US federal register only. No state, common-law or company-register data. |

Search timestamps are UTC. Package, GitHub and RDAP checks ran 10:36:31Z–10:37:40Z (`registry-checks.json`); second candidate screen 10:38Z–10:41Z (`candidate-screen-extra.json`); web checks on the same date (`web-collisions.json`).

## 2. Gate A part 1 — the original names

### 2.1 "Product Truth Profile" (long name)

| Register | Query | UTC time | Total hits | Exact hits with mark name, owner, status, Nice classes, record URL |
| --- | --- | --- | --- | --- |
| DPMAregister (DE/EM/IR) | `product truth profile` | 10:31:31Z | **0** | — |
| DPMAregister | `product truth` | 10:31:35Z | 1 | DE 303230657 **THE NAKED TRUTH** — owner not listed in row; status **File destroyed**; class not listed; https://register.dpma.de/DPMAregister/marke/register/303230657/DE (not a hit for the full name) |
| DPMAregister | `product truth record` | 10:31:40Z | **0** | — |
| USPTO | wordmark `product truth profile` | 10:35:26Z | **0** | — |
| USPTO | basic `product truth profile` | 10:35:26Z | **0** | — |
| USPTO | wordmark `product truth` | 10:35:29Z | 1 | Serial 85377224 **PRODUCTRUTH** — Productruth, LLC (Illinois, USA); status **dead/cancelled 2026-03-13**; IC 035; reg. 4799927 (2015-08-25); https://tsdr.uspto.gov/#caseNumber=85377224&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch |
| USPTO | basic `product truth` | 10:35:27Z | 20 | No live identical mark; all 20 are unrelated marks containing "truth" or "product" (e.g. TRUTH IN TRADE, THE FULL TRUTH DOG VITAMIN, MERIT STREET). |
| USPTO | wordmark `product truth record` | 10:35:29Z | **0** | — |
| npm / PyPI / crates | `product-truth-profile`, `product-truth`, `producttruth`, `product-truth-record` | 10:36:31Z–10:36:57Z | HTTP **404** for all 12 checks | Not registered (not reserved). |
| GitHub | user + repo search `<name>` | 10:36:31Z–10:36:57Z | user 404 / 7 repos; user 200 / 393; user 404 / 2; user 404 / 12 | Two competing projects: `Saikaushik007/ProductTruth-AI-Adversarial-Product-Intelligence-Trust-Engine` (created 2026-08-21; "Verified, Uncertain" states) and `vishal12-eng/Producttruth-Ai-proxy-` (created 2026-07-31). `product-truth-profile` repos are 7 unrelated. |
| RDAP | `.com`, `.dev`, `.io` | 10:36:31Z–10:36:57Z | product-truth-profile: 404/404/404; product-truth: 200/404/404; producttruth: 200/404/404; product-truth-record: 404/404/404 | No registry record = unregistered; 200 = registered (not bought either way). |
| Web | `"product truth"` retail / AI commerce | 2026-12-17 (earlier desk check in kit) | crowded descriptive term | Weak as a brand regardless of register hits. |

**Finding:** no identical registered mark for "Product Truth Profile" was found in DPMA (incl. EM/IR pool) or USPTO on 2026-12-17. The name is descriptive, "product truth" is crowded trade usage, and two competing GitHub projects already use "ProductTruth AI". Recommendation: **do not use it as the brand**; keep it only as the internal working title.

### 2.2 "PTP" and "PTP/1" (short code)

**DPMAregister queries:** `ptp` 10:31:44Z → **42 hits**; `ptp1` 10:31:49Z → 0; `ptp 1` 10:31:53Z → 0; `ptp/1` 10:32:08Z → 0. The 42 include the identical marks below (live) and several dead ones. Selected **live** records:

| Register / number | Mark | Owner | Status | Nice classes | Expiry | Record URL |
| --- | --- | --- | --- | --- | --- | --- |
| DE 304011703 | PTP | Ersa GmbH & Co. KG, Wertheim | Trade mark registered (live) | 9, 42 | 2034-01-31 | https://register.dpma.de/DPMAregister/marke/register/304011703/DE |
| DE 3020202089899 | PTP | Gose, Matthias, Wittmund | Trade mark registered (live) | 42, 9, 45 | 2030-03-07 | https://register.dpma.de/DPMAregister/marke/register/3020202089899/DE |
| DE 3020080505850 | PTP | Siemens Aktiengesellschaft, München | Trade mark registered (live) | 9 | 2028-08-31 | https://register.dpma.de/DPMAregister/marke/register/3020080505850/DE |
| DE 302146938 | PTP | Heinz Kurz GmbH, Dußlingen | Trade mark registered (live) | 10 | 2032-03-31 | https://register.dpma.de/DPMAregister/marke/register/302146938/DE |
| EM 017086778 | PTP | ptp-holding GmbH, Ehringshausen-Kölschhausen | Registered (live) | 35 | 2027-08-09 | https://register.dpma.de/DPMAregister/marke/registerHABM?AKZ=017086778 |
| EM 014942114 | PTP | Fitness Systems United Pty Ltd, Rosebery (AU) | Registered (live) | 28 | 2035-12-21 | https://register.dpma.de/DPMAregister/marke/registerHABM?AKZ=014942114 |
| EM 005384896 | PTP SEQUENCING | Roche Diagnostics GmbH, Mannheim | Registered (listed expiry 2026-10-13 in the DPMA copy) | 1, 9, 10, 42 | 2026-10-13 | https://register.dpma.de/DPMAregister/marke/registerHABM?AKZ=005384896 |
| EM 018993123 | PT-P | Brother Industries, Ltd., Nagoya (JP) | Registered (live) | 16 | 2034-03-01 | https://register.dpma.de/DPMAregister/marke/registerHABM?AKZ=018993123 |
| IR 1636890 | PTP | Fitness Systems United Pty Ltd, Rosebery (AU) | Trade mark registered / protection allotted | 10, 28 | not listed | https://register.dpma.de/DPMAregister/marke/registerIR?AKZ=1636890 |
| IR 1646009 | PTP Smarter Movement Better Performance | Fitness Systems United Pty Ltd, Rosebery (AU) | Trade mark registered / protection allotted | 10, 27, 28 | not listed | https://register.dpma.de/DPMAregister/marke/registerIR?AKZ=1646009 |

Dead or non-blocking records in the same set (for the record): IR 908695 PTP — Roche Diagnostics GmbH — registration cancelled / protection lapsed, cl. 9; EM 000583971 PTP — registration expired 2017-07-08, cl. 1, 19; EM 002627560 PTP — Biotage AB — application withdrawn, cl. 9, 10, 42; DE 307702634 PtP — BEIL-Registersysteme GmbH — file destroyed, cl. 7, 9; DE 3020212363705 PTP - Power Transformation Protocol — trade mark not registered, cl. 41, 3, 16; DE 3020140199718 — file destroyed, cl. 41, 25, 35.

**USPTO:** wordmark `ptp` 10:35:25Z → **114 total**, **46 exact** "PTP" / "P.T.P." (case-insensitive, exact wording), **13 live exact**, 35 live of all 114. The 13 **live exact** marks:

| Serial (TSDR link) | Mark | Owner | Classes | Reg. date |
| --- | --- | --- | --- | --- |
| [79330203](https://tsdr.uspto.gov/#caseNumber=79330203&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Fitness Systems United Pty Ltd (AU) | IC 028, 010 | 2023-06-27 |
| [79336461](https://tsdr.uspto.gov/#caseNumber=79336461&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Fitness Systems United Pty Ltd (AU) | IC 028, 010 | 2023-06-27 |
| [98050962](https://tsdr.uspto.gov/#caseNumber=98050962&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Players To Prospects Athletic Development, LLC | IC 041 | 2024-10-01 |
| [97762805](https://tsdr.uspto.gov/#caseNumber=97762805&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Pool Table Pros Franchising, LLC | IC 037 | 2024-02-06 |
| [88918296](https://tsdr.uspto.gov/#caseNumber=88918296&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Grimes, Rodney A. | IC 041 | 2020-12-08 |
| [85900076](https://tsdr.uspto.gov/#caseNumber=85900076&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | PTP Turbo Solutions, LLC | IC 017 | 2014-06-10 |
| [78894221](https://tsdr.uspto.gov/#caseNumber=78894221&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Transportation Professional Certification Board, Inc. | IC 041 | 2008-11-04 |
| [85537515](https://tsdr.uspto.gov/#caseNumber=85537515&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Piping Technology & Products, Inc. | IC 006 | 2012-09-11 |
| [86914874](https://tsdr.uspto.gov/#caseNumber=86914874&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Precision Tooling Products, LLC | IC 013 | 2016-09-27 |
| [86943780](https://tsdr.uspto.gov/#caseNumber=86943780&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | P & T Products, Inc. / P & T Products, LLC | IC 019 | 2016-11-15 |
| [88331283](https://tsdr.uspto.gov/#caseNumber=88331283&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Precision Thermal Processing, Inc. | IC 040 | 2019-09-10 |
| [88901225](https://tsdr.uspto.gov/#caseNumber=88901225&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | Property Tax Partners, LP, LLP | IC 045 | 2020-11-24 |
| [79320116](https://tsdr.uspto.gov/#caseNumber=79320116&caseSearchType=US_APPLICATION&caseType=DEFAULT&searchType=statusSearch) | PTP | POP S.R.L. (IT) | IC 017 | 2022-11-29 |

The 114 also include **live non-exact marks in technology classes**, e.g. PTP POWERTOOLS PLATFORM (86001727, Tenaska Power Services, IC 042), PTP PORTTRUCK PASS (85870644, Sustainable Terminal Services, IC 009), PTP ONECLICK / PTP ONECLICK, LLC (77392241 / 77392260, IC 009; IC 042 cancelled), PTP CONNECTS (99030143, IC 009), PTPHOMECHECK and PTPMARKETREADY / PTPMARKETREADY INSPECTIONS (98614829 / 98614832 / 98614837, Pillar to Post, IC 042). USPTO wordmark `ptp1`, `ptp 1` → 0 (10:35:25Z–10:35:26Z).

**Finding — PTP is blocked.** Live identical "PTP" marks cover classes 9, 42 and 45 in the EU/DE register (Ersa cl. 9/42; Gose cl. 42/9/45; Siemens cl. 9) and class 45 in the US (Property Tax Partners) plus many other classes. The kit's two non-register collisions also stand (PharmaLedger Product Trust Platform; IEEE 1588 Precision Time Protocol). `PTP/1` reads as a version of PTP. **Do not use `PTP` or `PTP/1` in public or semi-public material.**

## 3. Gate A part 2 — candidate names

Constraints taken from the kit (§A): no 3-letter acronym; short code as `name/1`; not descriptive of "product truth/verification"; no overclaim ("verified", "authentic", "certified", "standard"); no clash with PTP, GS1 Digital Link, PharmaLedger or IEEE; clean in the reachable registers and in npm / PyPI / crates / GitHub / RDAP; buy nothing.

Legend for the table: numbers are register hits (DPMA total / USPTO wordmark + basic total). Package cells are HTTP status for npm / PyPI / crates (404 = free). GitHub is username status (404 = free) / repository-search total. RDAP is `.com` / `.dev` / `.io` (404 = no registry record; 200 = registered; "timeout" = no answer in that run).

| Name | Registers (DPMA / USPTO w+b) | Packages | GitHub | RDAP | Web check | Result |
| --- | --- | --- | --- | --- | --- | --- |
| **Markattest** | 0 / 0+0 (`mark attest` 0) | 404 / 404 / 404 | 404 / 0 | 404 / 404 / 404 | No exact "MarkAttest" use found; **Attestmark** (reverse words) is an active company | **KEEP — candidate 1** |
| **Attestigo** | 0 / 0+0 (`attest igo` 0) | 404 / 404 / 404 | 404 / 0 | 200 / 404 / 404 | No exact use; crowded `attest-*` lookalike field | **KEEP — candidate 2** |
| **Markvoice** | 0 / 0+0 (`mark voice`: 1 dead "True Voice") | 404 / 404 / 404 | 404 / 2 | 200 / 404 / 404 | No exact product; voiceover artists; 2 small repos | **KEEP — candidate 3** |
| Speakmark | 0 / 0+0 | 404 / 404 / 404 | 404 / 6 | 200 / 404 / 404 | Live SpeakMark voice app and AI speaking coach; "speakmark" ad company | REJECT — web/product collisions |
| Attestmark | 0 / 0+0 | 404 / 404 / 404 | 200 / 0 | 200 / 404 / 404 | Active company attestmark.com (2026) | REJECT — live company |
| Attestora | 0 / 0+0 | 404 / 404 / 404 | 404 / 2 | 200 / 404 / 404 | Romanian company ATTESTORA S.R.L. (2026) | REJECT — company uses name |
| Markprove | 0 / 0+0 | 404 / 404 / 404 | 200 / 0 | 404 / 404 / 404 | No result | RESERVE — GitHub username taken (empty, 2020) |
| Veriport | 1 (IR 413318, ASCOM RADIOCOM AG, cl. 7/9/11/12, DE "No protection") | 404 / 404 / 404 | 7 repos | 200 / 404 / timeout | — | REJECT — IR mark + repos |
| Assertly | 0 | npm 200 | 200 (assertly.com) | 200 / 404 / 404 | — | REJECT |
| Verifold | 0 | npm 200, PyPI 200 | 200 | 200 / 404 / timeout | — | REJECT |
| Proofline | 5 (4 rows; EM/DE PROOFLINE) | — | — | — | US PROOFLINE alive (earlier desk check) | REJECT |
| Truemark | 8 | — | — | — | US 14 exact "TRUEMARK" (earlier desk check) | REJECT |
| Claimforge | 0 | 404 / 404 / 404 | 200 / 40 | 200 / 404 / 404 | — | REJECT |
| Prodmark | 0 | 404 / 404 / 404 | 200 / 9 | 200 / 404 / 404 | — | REJECT |
| Claimtrail | 0 | PyPI 200 | — | 404 / 200 / — | — | REJECT |
| Attestrail | 0 | — | 200 | — | — | REJECT |
| Verispeak | 0 | — | 6 repos | 200 / 404 / — | — | REJECT |
| Speakproof | 0 | — | 1 repo | 200 / 404 / — | — | REJECT |
| ptp1 | 0 / 0+0 | 404 / 404 / 404 | 200 / 78 | 200 / 404 / 404 | — | REJECT — username taken; still PTP |
| product-truth-profile | 0 / 0+0 | 404 / 404 / 404 | 404 / 7 unrelated | 404 / 404 / 404 | descriptive | REJECT as brand |
| producttruth | 0 / 0+1 (PRODUCTRUTH dead) | 404 / 404 / 404 | 404 / 2 (ProductTruth AI repos) | 200 / 404 / 404 | crowded | REJECT as brand |
| product-truth-record | 0 / 0+0 | 404 / 404 / 404 | 404 / 12 unrelated | 404 / 404 / 404 | descriptive | REJECT as brand |
| goodsmark | 0 / 0+0 | 404 / 404 / 404 | 200 / 7 | 200 / 404 / timeout | no direct hit | REJECT |
| proofsig | 0 / 0+0 | 404 / 404 / 404 | 404 / 14 (substring) | 200 / 404 / timeout | — | RESERVE — weak coinage |
| veridict | 0 / 0+0 | 200 / 200 / 200 | 200 / 77 | 200 / 200 / timeout | — | REJECT |
| trustport | 2 (EM 002397867, EM 010784239 — both expired) / 1+1 | 404 / 404 / 404 | 200 / 40 | 200 / 404 / 404 | trustport.com, trustport.ai, TrustPort security | REJECT |
| vouchport | 0 / 0+0 | 404 / 404 / 404 | 404 / 0 | 200 / 404 / 404 | live vouchport.com product | REJECT |

Full raw rows: `dpma-queries.json`, `uspto-queries.json`, `registry-checks.json`, `candidate-screen-extra.json`, `web-collisions.json`.

### 3.1 Proposed names (at most three) — none is cleared yet

| Rank | Name → short code | Registers 2026-12-17 | Packages | GitHub | RDAP `.com/.dev/.io` | Caveat for the paid search |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **Markattest** → `markattest/1` | DPMA 0 (`mark attest` 0); USPTO wordmark 0, basic 0 | npm/PyPI/crates 404 | username free; 0 repos | **404 / 404 / 404** | **Attestmark** (same two words reversed) is an active 2026 company (attestmark.com, LinkedIn, GitHub user created 2026-03-11; 0 register hits). A similarity search and lawyer view are required. |
| 2 | **Attestigo** → `attestigo/1` | DPMA 0 (`attest igo` 0); USPTO wordmark 0, basic 0 | npm/PyPI/crates 404 | username free; 0 repos | 200 / 404 / 404 (`.com` registered) | No exact use found, but the `attest-*` field is crowded with adjacent lookalikes (attestio.com, attestiq.ai/.io, attestix.io, attesto.eu, attestto.com, attestproto.com). Lawyer similarity view required. |
| 3 | **Markvoice** → `markvoice/1` | DPMA 0 (`mark voice` 1 = DE 306719320 "True Voice", file destroyed); USPTO 0, 0 | npm/PyPI/crates 404 | username free; 2 small repos | 200 / 404 / 404 (`.com` registered) | "Voice" reads as audio; `.com` registered; 2 repos. Weakest of the three. |

**Plain answer:** no name is clean yet in the only sense that counts — nothing is cleared until a professional similarity search and a lawyer memo are done. On the free checks, **Markattest** is the only name with no hit in DPMA/USPTO, no package, no GitHub username and no `.com/.dev/.io` record; its one open risk is the reversed name Attestmark. **Attestigo** is the strongest coined word, but its `.com` is registered and the `attest-*` family is crowded. **Markvoice** is a third option with a registered `.com`. If Master wants one line: send **Markattest** and **Attestigo** to the paid search; drop `PTP`, `PTP/1` and "Product Truth Profile" as public names.

## 4. What free registers can and cannot prove — and what still needs a paid search

**The free checks prove (as of 2026-12-17, with timestamps in the evidence files):**
- Whether an identical word mark (and, for USPTO, basic wordmark+owner/description matches) appears in the German national register, the EM and IR pools carried by DPMAregister, and the US federal register.
- For each hit: mark name, owner, status (live/dead), Nice classes, key dates and a public record URL.
- That no identical registered mark for `Markattest`, `Attestigo` or `Markvoice` appeared in those registers on that date; and that live identical `PTP` marks exist in classes 9, 42 and 45 (DE/EM) and class 45 (US).
- Whether a package name, GitHub username or `.com/.dev/.io` domain is already registered at registry level.

**The free checks do NOT prove:**
- **Clearance.** They do not judge similarity or likelihood of confusion: phonetic, visual or conceptual similarity, word order (Markattest vs Attestmark), families of marks, translations, or similarity of goods/services in classes 9, 42, 45.
- **Unregistered rights.** Company names, trade names, domain names, web use and common-law rights are outside the registers. Live examples from this check: **Attestmark** and **SpeakMark** are active web/company uses with 0 hits in DPMA and USPTO. `attest-*` lookalikes are not in the register hits either.
- **Coverage gaps.** EUIPO eSearch was not reachable directly; TMview was not reachable; WIPO BrandDB was not queried (captcha + terms disallow automatic queries); EM/IR coverage here is the DPMA data copy with DE protection status, not the EUIPO/WIPO registers themselves; USPTO is US federal only (no state or common-law); unpublished pending applications are not visible; no other countries (UK, etc.) were searched.
- **Legal weight.** No attorney opinion, no "freedom to operate", no bad-faith or descriptiveness judgment. "No blocking mark found in free registers" is not "trademark available".

**What a paid attorney search still needs to cover (Gate A artifact per kit §D):**
1. Professional similarity search in **EUIPO (EU trade marks) and USPTO**, Nice classes **9, 42, 45** (plus class 35 if marketplace / brand-protection services are sold), for the top 1–2 names (`Markattest`, `Attestigo`).
2. Corresponding **WIPO Madrid** search, Germany and US federal registers, plus company-register, domain and common-law web checks.
3. Phonetic / visual / conceptual similarity and word-order analysis (Markattest ↔ Attestmark; Attestigo ↔ attestio/attestiq/attestix/attesto/attestto).
4. Short **lawyer memo** with a go/no-go on the chosen name. Optional: Master runs a manual WIPO BrandDB query in a browser.
5. Only after clearance: any domain purchase or trademark filing (spend requires Master's approval).

## 5. Gate F — dated standards re-check (summary)

Full artifact with sources, dates, unverified flags and one-line meaning: `research/ptp-standards-check-2026-12-17.md`. Verdict: **PASS** on 2026-12-17. No open, free, agent-facing authority verification API with signed receipts found. Valid ≤ 30 days → **re-check by 2027-01-16**.

| Topic | Source (URL) | Date | One line for PTP/1 |
| --- | --- | --- | --- |
| GS1 Digital Link family | https://www.gs1.org/standards/gs1-digital-link | Page updated 2026-09-24; URI syntax 1.7.0 (PDF 2026-08-06, ratified Aug 2026); Resolver 1.2.0 (Jan 2026); compression 1.0.0 (Jul 2025); legacy 1.1.4 (Dec 2025/Jan 2026) | Carrier/identifier layer only; no issuer/licence authority and no signed receipts. |
| GS1 DPP provisional standard | https://www.gs1.org/standards/standards-emerging-regulations/DPP | Page updated 2026-09-24; GSCN 26-226 v2 (June 2026, PDF 2026-06-23); v1 GSCN 23-103 | Provisional DPP data guidance; no agent-facing verification API; page says first DPPs fully operational by February 2027. |
| ESPR | https://eur-lex.europa.eu/eli/reg/2024/1781/oj | OJ 13.6.2024; in force 18.7.2024 | Framework for DPP; no product-group delegated act adopted yet (secondary). |
| EU DPP page & timeline | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport_en | Page updated 2026-09-16 | Registry live 20 Jul 2026; last two standards decision expected Nov 2026; iron/steel delegated act Q4 2026; battery access-rights act Q1 2027; battery DPP mandatory **18 Feb 2027**; textiles/aluminium/tyres Q3–Q4 2027; furniture 2028; mattresses 2029; ≥ 18-month transition. |
| DPP Registry news | https://single-market-economy.ec.europa.eu/news/digital-product-passport-registry-now-live-2026-07-20_en | 20 Jul 2026 | Registry live; six of eight standards published/cited. |
| Implementing Regulation (EU) 2026/1778 | https://eur-lex.europa.eu/eli/reg_impl/2026/1778/oj | OJ 17.7.2026; in force 6 Aug 2026 | Registration/registry framework; registration is not full passport data or proof of authority. |
| Implementing Decision (EU) 2026/1736 | https://eur-lex.europa.eu/eli/dec_impl/2026/1736/oj | OJ 15.7.2026 | Cites six harmonised standards (EN 18216, 18219, 18220, 18221, 18222, 18223); EN 18239 / EN 18246 not cited yet (unverified, secondary). |
| DPP technical guidance news | https://single-market-economy.ec.europa.eu/news/digital-product-passport-registry-technical-guidance-available-2026-11-16_en | 16 Nov 2026 | OpenAPI/API guide, service accounts, self-hosted authorisation; news text has a typo ("18 February 2026" for 2027). |
| Battery passport | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport/batteries_en ; https://single-market-economy.ec.europa.eu/single-market/digital-product-passport/eu-digital-product-passport-faq-batteries_en ; https://eur-lex.europa.eu/eli/reg/2023/1542/2026-08-13 | Page 2026-08-12 (guidance PDF 19 Nov 2026); FAQ 2026-09-30; consolidated OJ 13 Aug 2026 | QR code on all batteries from 18 Feb 2027; passport via QR → unique identifier (URL), decentralised; Art. 77 QR/UID per ISO/IEC 15459-1..6 or equivalent; central registry does not hold full data; no automated proof exchange; draft QR/UID delegated act and access-rights act not final (unverified, secondary). |
| GPSR Art. 19 | https://eur-lex.europa.eu/eli/reg/2023/988/art_19/oj/eng (full act https://eur-lex.europa.eu/eli/reg/2023/988/oj/eng) | OJ 23.5.2023; applies 13 Dec 2024; consolidated 29 May 2026 | Four information duties on online/distance offers: manufacturer name/trade mark + address; EU responsible person + address; product identification; warnings/safety info. Art. 19 unchanged by the 2026 amendment. |
| GPSR distance-sales guidelines | https://eur-lex.europa.eu/eli/C/2025/6233/oj/eng | OJ C 21.11.2025 | Guidance only (Art. 17(2) GPSR). |
| CSN 2026 product safety sweep | https://api.tech.ec.europa.eu/justools-content/buckets/saga/folder/safetyProductsOnline/filename/sweep_summary_report-2026.pdf (page https://ec.europa.eu/safety-gate/screen/pages/SafetyProductsOnlineSweeps) | Published 4 Sep 2026, presented 7 Sep 2026; checks 15 May–7 Jul 2026 | 1,681 offers / 35 marketplaces: manufacturer info 19% non-compliant, EU responsible person 18%, product ID 31%; only 58% show all three. |
| European Product Act | https://ec.europa.eu/commission/presscorner/detail/en/ip_26_2738 (Q&A https://ec.europa.eu/commission/presscorner/detail/en/qanda_26_2739; proposal https://single-market-economy.ec.europa.eu/document/download/d2a8f392-f39b-422a-8ff0-fe4a551a0eea_en?filename=COM_2026_1184_1_EN_ACT_part1_v11.pdf) | Proposal 10 Dec 2026 | Proposal only, not law; would add a common DPP framework and marketplace duties; Art. 19(4) automated-check details are secondary/unverified. |
| W3C–GS1 agent-commerce workshop report | https://www.w3.org/2026/ecommerce-agents/report.html (news https://www.w3.org/news/2026/w3c-gs1-workshop-report-e-commerce-for-humans-and-ai-agents/) | 10 Dec 2026 | No standard/API shipped; report names the gap: "authority to speak for a product is not machine-checkable"; GS1 breakout suggests exploring an index of authorised Digital Links. |
| Verified by GS1 | https://www.gs1.org/services/verified-by-gs1 | Read 2026-12-17 | Public lookup; API through GS1 Member Organisations (paid); described in workshop material as rate-limited and unsigned; no signed receipts. |

## 6. Gate status per gate (2026-12-17)

| Gate | Question | Status 2026-12-17 | Evidence / what is missing |
| --- | --- | --- | --- |
| **A — Name** | Usable long name and collision-free short code? | **OPEN** | Free screen done: PTP blocked; 3 candidates proposed (Markattest, Attestigo, Markvoice); paid similarity search (EUIPO + USPTO, classes 9/42/45) + lawyer memo missing (needs Master's budget); WIPO BrandDB not queried by agent. |
| **B — Field test** | Is the data gap real and machine-checkable? | **PENDING** | `plans/PTP-1-GATE-B-RESULT.md`: G1, G2, G4, G5 PASS; G3 pending the 24 h re-fetch on/after 2026-12-18T09:07:16Z (`research/ptp-field/2026-12-17/recheck.sh 2026-12-18`). |
| **C — Demand** | Will buyers pay or pilot? | **OPEN** | No interviews yet; needs Master's warm intros (no cold email). Artifact: 10 interview notes + summary with ≥ 3 B2 signals. |
| **D — Legal** | Is a receipt acceptable wording and liability? | **OPEN** | No lawyer memo; needs Master's approval to pay an EU/DE lawyer. |
| **E — Design partners** | Will authority sources sign? | **OPEN** | No written commitments; needs Master's intros for ≥ 3 (ideally one brand, one licensee, one platform/marketplace). |
| **F — Standards** | Has GS1/W3C/EU already shipped this? | **PASS** (2026-12-17; re-check by 2027-01-16) | `research/ptp-standards-check-2026-12-17.md`: no open, free, agent-facing authority verification API with signed receipts found. Re-check before GO if later than 16 Jan 2027. |

**Overall: not GO.** One gate passes (F), one is pending on a scheduled re-fetch (B), and four are open (A, C, D, E).

## 7. What still blocks on Master

| Item | Needed from Master | Gate |
| --- | --- | --- |
| Name choice | Pick 1–2 names from §3.1 to send to the paid search; accept that the working code is not PTP and not PTP/1. | A |
| Trademark search + lawyer memo | Approve spend for a professional similarity search (EUIPO + USPTO, classes 9/42/45; WIPO/DE/US + common law) and a short lawyer memo. Optional: run a manual WIPO BrandDB query in a browser (agent cannot; captcha + terms). No domain or filing before clearance. | A |
| Interviews | Warm intros or an approved contact route for 3 agent platforms, 3 EU merchants/marketplaces and 4 brands/licensees; no cold email. | C |
| Legal memo | Approval to pay an EU/DE lawyer (GPSR Art. 19 wording, receipt liability, no-legal-advice wording, DPP relation), or Master's own counsel. | D |
| Design partners | Intros for ≥ 3 written commitments (scope, GTIN, what they will sign, date, term). | E |
| Field re-fetch | No Master action; the 24 h re-fetch runs on/after 2026-12-18T09:07:16Z. | B |
| Standards | No Master action now; re-check by 2027-01-16 if the decision is later. | F |

Carry-over items not part of this round (unchanged): Stripe currency default and URL field; npm publish token/2FA; Bing/Google owner tools.

## 8. Limits and non-actions

- Not legal advice; a free register screen cannot clear a name. Register data was read from public pages on 2026-12-17 and can change without notice.
- EUIPO eSearch and TMview were not reachable; WIPO BrandDB was not queried; EM/IR data came from the DPMA pool. USPTO was queried through an undocumented public endpoint. Web results are search-engine context only and are not exhaustive (no web hit does not prove no use).
- The `.io` RDAP check did not answer for a few rejected names (shown as "timeout"); Markattest resolved 404 on all three domains.
- Evidence files are raw JSON snapshots; `candidate-screen-extra.json` stores register totals from the second screen. No product was built, published, deployed, listed, registered or sold. No domain, package or trademark was bought or filed. No account was created. No email was sent.
- Untouched: Gate B data under `research/ptp-field/2026-12-17/`, `plans/PTP-1-GATE-B-RESULT.md`, `/hire/`, dev.to posts, MandateScope. Local untracked leftovers from earlier work were not committed.

## 9. Files and SHA-256

| File | SHA-256 |
| --- | --- |
| `plans/PTP-1-GATE-A-F-G.md` (this file) | verified on main; hash reported in the round report |
| `research/ptp-standards-check-2026-12-17.md` | `c3d6b65043f6cbdc875d3dddc69c8aab0e96d45ee23ae6a904fa188fba5f09df` |
| `research/ptp-gate-a/2026-12-17/register-access-and-limits.json` | `f5a9305ead910c6fffd04ab07042ae91d9b4ab2a10f8e286709377e900db9ee4` |
| `research/ptp-gate-a/2026-12-17/dpma-queries.json` | `c87c5f89079d32c20ede2a04788a668a3880708ca15a78aad9c9c29d831a6adb` |
| `research/ptp-gate-a/2026-12-17/dpma-record-details.json` | `f76d33d5644c40953a9a3c8ca09fb6647a37dfe5c16888b622de196cd2f5680d` |
| `research/ptp-gate-a/2026-12-17/uspto-queries.json` | `fb37df642c33b46c39f734076b2ef023ae497a73893d0402312b1b82cbf452a7` |
| `research/ptp-gate-a/2026-12-17/uspto-ptp-exact.json` | `c62117e227a53bf932d4f86aaa4c29d51b1ebeec610fbaac34e1cea5c08e1a3b` |
| `research/ptp-gate-a/2026-12-17/registry-checks.json` | `3eacbfe278e4052d9efbcd6ce4a36ca3190eaa297bc9f25cea2de6360e4ce46b` |
| `research/ptp-gate-a/2026-12-17/candidate-screen-extra.json` | `1c19da68e5dc2a17dbcdfd80620ddfc03e1f0c337a52468b328687529f649c30` |
| `research/ptp-gate-a/2026-12-17/web-collisions.json` | `5a6c865bd1007209da00aedead6f6c1fabcb7d6f2b12f40f638fbbec6f4b75bd` |

Reproduce the register queries: `curl 'https://register.dpma.de/DPMAregister/smartsearch?queryString=ptp'` (follow the one-shot result link); USPTO uses a POST to the public search backend (headers and body documented in `register-access-and-limits.json`).
