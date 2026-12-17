# PTP/1 Gate C prep — public demand evidence, channel map, invitation drafts

- Date: 2026-12-17 (UTC)
- Candidate: **Product Truth Profile** (working code `PTP/1`, internal only — see `plans/PTP-1-VALIDATION-KIT.md` §A)
- Gate C spec: `plans/PTP-1-VALIDATION-KIT.md` §B and §D (10 interviews; PASS = ≥3 of 10 with B2, including ≥1 agent platform; FAIL = <2 B2 overall, or 0 agent platforms with B2)
- Status of this file: **Gate C preparation only. Gate C is OPEN.** No interview was held. No email, message or post was sent. No account was created. Nothing was paid for. No product was built, published or sold.
- Related gates today: A **OPEN** (preliminary desk screen only), B **PENDING** (G3 re-fetch on/after 2026-12-18T09:07:16Z), C **OPEN**, D **OPEN**, E **OPEN**, F **PASS** (dated 2026-12-17; re-check by 2027-01-16).
- Gate C status (one line, updated 2026-12-17 Round 14): **OPEN** — public brief live at https://codered-dot.github.io/income-engine/research/gpsr-field-check/; three forwardable notes ready in §6.1; no interview held; still blocked on Master's 10 warm intros or an approved contact route.
- Raw evidence: `research/ptp-gate-c/2026-12-17/sources.json` (35 sources) and `research/ptp-gate-c/2026-12-17/channels.json` (18 channels).

## 0. Bottom line

1. **The buyer pain is documented in public primary sources, at official level and at scale.** The EU Consumer Safety Network's 2026 sweep found only **58%** of 1,681 checked offers showed manufacturer, EU responsible person and product identification together; **297 of 727 (41%)** named EU responsible persons did not answer authorities within 10 days; **560 orders** went to marketplaces (252 in 2025). Sweden found EU responsible-operator details missing or invented in 7 of 10 checks; Czech authorities rated **48.3%** of 87 offers non-compliant. The Commission fined Temu (€200M) and AliExpress (€550M) under the DSA in 2026.
2. **The battery passport deadline (18 Feb 2027) is close and readiness is low.** DG GROW's own webinar survey (n=91) found **27%** "advanced" or "very advanced" and only **15%** very confident that the data will be available by February 2027. KPMG's survey of 70+ organisations found **19%** well prepared and **53%** just getting started.
3. **A commercial market exists at public prices** (GPSR checks/documents €79–€1,650/yr; Shopify GPSR apps $10.99–$249/mo; battery-passport platforms €420–€790/mo or €4,900–€34,500/yr; GS1 identifier API $6,500/yr). **No vendor found sells signed issuer-authority receipts**, and no public per-receipt verification price was found.
4. **No free, open, general research-call channel for EU B2B compliance buyers was found.** r/ecommerce, r/shopify and r/AmazonSeller explicitly ban research or survey posts; Lobsters is off-topic and invitation-only; Call for Participants closed on 29 Sep 2025. The only clean route today is **Master's warm intros**. Standards/DPP channels (W3C workshop repo, W3C Agentic Web CG, CIRPASS-2, CircularData) invite on-topic participation, not recruiting.
5. **What public evidence cannot show:** whether any buyer will pay, pilot or sign. That needs the 10 interviews (P2 dated incident with cost, W2 paid workaround, B2 concrete next step). Gate C still needs 10 warm intros or Master's approval of a contact route, approved drafts, and a budget choice if paid panels are wanted.

## 1. What Gate C measures, and what desk research can cover

The kit fixes Gate C as **demand**: 10 interviews (30–35 minutes each), quotas 3 agent platforms, 3 EU merchants/marketplaces, 4 brands/licensees (first categories footwear/apparel and batteries). Each interview is coded P (problem), W (workaround), B (buying signal), R (risk).

| Question | Public desk research can answer? | Where it is answered here |
| --- | --- | --- |
| Is the regulatory duty real and dated? | Yes | §3.1 |
| Do official sources document gaps and enforcement? | Yes | §3.2 |
| Is the battery/DPP deadline a real readiness gap? | Yes, partially (self-selected surveys) | §3.3 |
| Do commercial players already charge for adjacent work? | Yes, public list prices | §3.4 |
| Do buyers have a dated incident with cost (P2)? | No | Interviews only |
| Do buyers already pay for tools/headcount/agencies (W2)? | Partly: vendors exist; buyer spend unknown | Vendor prices + interviews |
| Will a named person fund or join a pilot (B2)? | No | Interviews only |
| What legal/privacy/liability blockers exist (R)? | No | Interviews |

## 2. Method and how to read the evidence

- All sources were searched and read on **2026-12-17**. Each claim in `sources.json` carries a URL, a publication date (from the document or the search metadata) and a `type`: `primary` (official or the company's own page/document), `secondary` (trade press, NGO, comparison site), `vendor-study`, or `own-field`.
- Pages were read directly where possible. PDFs (EC sweep report, EC battery survey, KPMG report, TACD report) were read through their indexed text and official/independent summaries because no PDF text tool was available in the workspace. Where a figure rests only on a secondary summary, the row says so (notably TACD for "22% fully compliant" and "143 enforcement cases"; Agence Europe for the 2026 "560 orders" figure).
- **Primary does not mean unbiased.** A company's own pricing page proves the price is listed, not that anyone pays it. Self-selected surveys (n=91, n=70+) and vendor studies are flagged and used only as directional evidence.
- Sources are point-in-time. Community rules and prices can change; re-check before Master posts or spends.
- Nothing here is legal advice, and no claim is made that any named product, brand or company is non-compliant. Field-test findings are in `plans/PTP-1-GATE-B-RESULT.md`; Gate B data was not changed this round.

## 3. Demand evidence

### 3.1 Regulatory baseline (what the buyer has to comply with)

| ID | Source and date | What it says | Link |
| --- | --- | --- | --- |
| R1 | GPSR, Regulation (EU) 2023/988, Art. 19; OJ 23.5.2023, applies 13.12.2024, consolidated 29.5.2026 | Online offers must show: (a) manufacturer name, trade mark and postal/electronic address; (b) EU responsible person name and postal/electronic address when the manufacturer is outside the EU; (c) product identification (picture, type, other identifier); (d) warnings and safety information in a language consumers understand. Art. 19 unchanged by the 2024/2748 amendment. | https://eur-lex.europa.eu/eli/reg/2023/988/art_19/oj/eng |
| R2 | Batteries Regulation (EU) 2023/1542, consolidated 13.8.2026 | Art. 13(6): QR code on all batteries from **18 Feb 2027**; passport-by-QR applies to LMT, industrial batteries above 2 kWh and EV batteries. Art. 77: battery passport via QR to a unique identifier (ISO/IEC 15459 or equivalent). | https://eur-lex.europa.eu/eli/reg/2023/1542/2026-08-13 |
| R3 | European Commission DPP page, updated 16.9.2026 | DPP Registry live since 20 Jul 2026. Battery DPP mandatory **18 Feb 2027**; textiles, aluminium and tyres planned Q3–Q4 2027; furniture 2028; mattresses 2029. Later dates are plans, not adopted acts. | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport_en |
| R4 | Commission Battery DPP FAQ, 30.9.2026 | The central registry does not hold the full passport data; identifiers are created locally; proof of registration is available 90 days; no automated proof exchange. | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport/eu-digital-product-passport-faq-batteries_en |
| R5 | Commission news "DPP Registry now live", 20.7.2026 | Registry live; six of eight DPP standards published/cited; two still pending. | https://single-market-economy.ec.europa.eu/news/digital-product-passport-registry-now-live-2026-07-20_en |

**What this proves:** the GPSR Art. 19 disclosure duty is binding since December 2024; a battery passport becomes mandatory on 18 February 2027 for LMT, industrial (>2 kWh) and EV batteries. **Inference:** any tool that checks these fields or the authority behind them is checking a legal duty, not a nice-to-have — but the law does not create a buyer for a new receipt format.

### 3.2 Enforcement, compliance gaps and published complaints

| ID | Source, date, type | Key figures | Link |
| --- | --- | --- | --- |
| E1 | European Commission, 2025 Safety Gate report press release, 5.3.2026 (primary) | **4,671 alerts** in 2025 (highest since 2003; +13% vs 2024; >2× 2022); **5,794 follow-up actions** (+35%); eSurveillance webcrawler scanned **>1.6M websites** and found **>20,800 products** already listed in Safety Gate; **>1,200 marketplaces** registered on the Safety Gate Portal by end-2025; top categories cosmetics 36%, toys 16%, electrical 11%. | https://ec.europa.eu/commission/presscorner/detail/en/ip_26_537 |
| E2 | Consumer Safety Network **2026 sweep report**, published 4.9.2026; checks 15.5–7.7.2026 (primary) | **1,681 offers on 35 marketplaces** (1,071 childcare, 610 gym). **Only 58%** showed manufacturer, EU responsible person and product identification together. Manufacturer information non-compliant **19%** (12% partial, 7% none; 81% compliant, up from 52% in 2025). Product identification **31%** non-compliant. EU responsible person **18%** non-compliant. VLOP manufacturer compliance 89% vs 53% on smaller marketplaces. **91%** of marketplaces registered on Safety Gate Portal (53% in 2025). **727 offers** had in-depth responsible-person checks: **297 (41%) did not respond within 10 days**, 430 (59%) did. **560 orders** to marketplaces (Commission communications and Agence Europe, 7.9.2026). | https://api.tech.ec.europa.eu/justools-content/buckets/saga/folder/safetyProductsOnline/filename/sweep_summary_report-2026.pdf |
| E3 | TACD, *Unsafe and Online*, 23.11.2026 (secondary) | Summarises E2: among responsible persons who confirmed their status, **only 22% fully complied** with documentation and traceability duties; **enforcement measures in 143 cases**; 560 orders vs 252 in 2025; VLOPs outperform smaller marketplaces. | https://tacd.org/wp-content/uploads/Unsafe-By-Design-2026-Final_compressed.pdf |
| E4 | Czech Ministry of Industry and Trade, national 2026 sweep, 14.9.2026 (primary) | **87 offers** (36 sports, 51 childcare; 67.8% on VLOPs). Manufacturer information insufficient **12 offers (13.8%)**, 5 with none. Product identification insufficient 9 (10.3%). **42 offers (48.3%) non-compliant**; 23 of those on VLOPs. 67 responsible persons contacted; **32 offers (47.8%) failed** responsible-person requirements. | https://mpo.gov.cz/en/consumer-protection/market-surveillance/coordinated-surveillance-activities/simultaneous-coordinated-control-action-under-the-general-product-safety-regulation-2026-_-national-level--294590 |
| E5 | Swedish Consumer Agency + 5 authorities, 19.11.2026 (primary) | **265 products** from non-EU sellers on Amazon, AliExpress, CDON, Shein, Temu, Wish, Fyndiq; deficiencies in **9 of 10 checks** (risk-selected sample, not representative). Electrical faults in 32/40; banned substances in 104/131; toy faults 6/9. **Correct EU responsible operator details missing in 7 of 10 checks**, sometimes with invented company names and contacts. Similar products can stay on sale after removal. | https://www.konsumentverket.se/pressmeddelande/farliga-produkter-saljs-pa-stora-marknadsplatser-online |
| E6 | vzbv (DE), 4.5.2026 (primary) | DSA transparency database: five most-visited marketplaces in Germany removed **almost 70M offers** EU-wide in Nov 2025; **nearly 30M** deleted in 30 days; some Safety-Gate-warned products still online; vzbv calls for checks **before** listing. | https://www.vzbv.de/pressemitteilungen/gefaehrliche-produkte-werden-trotz-eu-warnung-auf-online-marktplaetzen-verkauft |
| E7 | European Commission, 28.5.2026 (primary) | **Temu fined €200M** under the DSA for failing to assess systemic risks of illegal products; mystery shopping showed high failure rates in chargers and baby toys. | https://ec.europa.eu/commission/presscorner/detail/en/ip_26_1178 |
| E8 | European Commission, 20.7.2026 (primary) | **AliExpress fined €550M** for failing to assess and mitigate risks of illegal, unsafe or counterfeit products. | https://ec.europa.eu/commission/presscorner/detail/en/ip_26_1654 |
| E9 | European Commission, 17.11.2026 (primary) | **Temu preliminary breach finding**: ineffective controls to check product compliance, weak content moderation, ineffective sanctions. | https://ec.europa.eu/commission/presscorner/detail/en/ip_26_2463 |
| E10 | European Commission study, *Consumer e-vulnerability and product safety*, 24.7.2026 (primary) | Consumers face significant obstacles accessing safety information online; cites 2025 sweep: nearly half of childcare listings lacked complete manufacturer details; 32% incorrect/incomplete EU responsible person. | https://api.tech.ec.europa.eu/justools-content/buckets/saga/folder/studiesReports/filename/Consumer_e-vulnerability_and_product_safety_2026.pdf |
| E11 | European Commission GPSR study, 17.7.2026 (primary) | Consumers face barriers to accessing and understanding safety information; repeats the 2025 sweep figures (≈50% missing manufacturer details; 32% faulty responsible-person data). | https://api.tech.ec.europa.eu/justools-content/buckets/saga/folder/studiesReports/filename/GPSR_final_public_report_en.pdf |
| E12 | Consumentenbond / OCU / BEUC tests, 30–31.10.2025 (secondary) | 162 Temu and SHEIN products lab-tested in four countries: **≈69% non-compliant** (Temu 65%, 52/81; SHEIN 73%). | https://www.consumentenbond.nl/acties-claims/nieuws/2025/risicovolle-koopjes-bij-temu-en-shein ; https://www.beuc.eu/reports/tests-temu-products-by-consumer-groups |
| E13 | BEUC DSA report, 17.11.2026 (secondary) | VLOP risk assessments score illegal/unsafe product risk lower than expected; mitigation measures lack precision; members keep finding illegal products. | https://www.beuc.eu/sites/default/files/publications/BEUC-X-2026-102_DSA_report_executive_summary.pdf |
| E14 | EUReady Shopify scan, 6.7.2026 (vendor study — flagged) | 960 live Shopify stores: **1.7%** showed all three GPSR elements; 98.3% missed ≥1; 2.8% named an EU responsible person; 14% safety info; 12.5% manufacturer details. Self-published, not peer-reviewed. | https://geteuready.com/guides/state-of-gpsr-compliance-shopify-2026 |
| E15 | PTP/1 Gate B first fetch, 17.12.2026 (own field data) | **49 of 49 assessable pages** missed at least one Art. 19 field (safety information 49, manufacturer address 40, manufacturer name 5); **0 of 50** signed authority records; **0 of 25** battery pages had a DPP/battery-passport link. G3 re-fetch pending. | `plans/PTP-1-GATE-B-RESULT.md` |

**What this proves:** the gap is not one study or one country. Official EU, Czech and Swedish checks, Commission studies, consumer tests and our own 50-page fetch all find missing or false Art. 19 data. Enforcement is moving from alerts to orders and fines. **Inference:** platforms and brands carry rising financial risk for bad listing data, which creates both a budget motive and a possible sales argument for a verification receipt.

### 3.3 Battery passport / DPP readiness before 18 February 2027

| ID | Source, date, type | Key figures | Link |
| --- | --- | --- | --- |
| D1 | DG GROW Battery DPP Webinar 2 survey, webinar 7.7.2026, PDF 8.7.2026 (primary; self-selected) | **91 participants**, 63% large enterprises, industrial batteries 56%, EV 47%. Preparation: 12% very advanced + 15% advanced (**27%**), 34% moderate, 29% early, 10% not started. Started: data collection/mapping 58%, supplier engagement 54%, IT build 49%, compliance assessment 41%, governance 41%, pilots 34%, none 15%. Challenges: data availability/quality **63%**, roles/responsibilities 59%, dynamic data 58%, technical/interoperability 53%. Confidence data will be available in the value chain by Feb 2027: **15% very confident**, 20% somewhat, 24% neutral, 36% not very, 5% not at all. | https://single-market-economy.ec.europa.eu/document/download/249e1422-4fad-4399-bfcf-b8e15d9bcf28_en?filename=The%20EU%20Digital%20Product%20Passport%20for%20Batteries.pdf |
| D2 | KPMG European DPP Readiness Survey, PDF 23.2.2026, fieldwork 9–12.2025 (primary; self-selected, KPMG sells advisory) | **70+ organisations, 13 countries.** 97% heard of DPP; 64% call themselves very knowledgeable, but only **33%** report high understanding. Readiness: **19% well prepared**, 53% getting started, 16% starting soon, 12% not begun. **61%** have not yet decided build vs buy. | https://assets.kpmg.com/content/dam/kpmgsites/xx/pdf/2026/02/esg-eu-digital-pps-report.pdf.coredownload.inline.pdf |
| D3 | VDE press release, 13.10.2026 (secondary) | From February 2027 the DPP is mandatory for several battery types; VDE says many affected companies are not sufficiently prepared; whitepaper Oct 2026. | https://www.vde.com/en/press/press-releases/challenges-of-eu-battery-passport |
| D4 | MyLime offer on CircularData, 20.11.2026 (primary platform post; commercial) | Vendor offers e-bike and LMT battery makers a free data checklist for the 18 Feb 2027 battery passport deadline. | https://circular-data.org/op/20c86106-d1dd-4ea1-bc7d-fda90fb4f8e3 |

**What this proves:** close to the first deadline, a large share of responding companies says it is not ready and is not confident about supply-chain data. **Inference:** the battery/LMT group is the most time-pressed buyer segment before 18 Feb 2027, and "data availability and quality" is the pain PTP/1 claims to touch. The surveys do **not** ask about willingness to pay and are self-selected; they cannot pass Gate C.

### 3.4 Existing commercial players and public pricing (read 2026-12-17)

| ID | Player / category | Public price (currency as shown) | What is sold | Link |
| --- | --- | --- | --- | --- |
| C1 | GS1 Verified by GS1 | Free lookup capped at **30 single queries / 24 h** (ToU, Dec 2025) | Public identifier lookup; bulk/API via local GS1 office | https://www.gs1.org/services/verified-by-gs1 ; https://www.gs1.org/docs/verified-by-gs1/verified-by-gs1_tou_2025.pdf |
| C2 | GS1 US Data Hub / APIs | API Add-On **$6,500/yr** flat; Data Hub from **$500/yr** | Nine APIs; identifier queries draw on the Verified by GS1 Registry | https://www.gs1us.org/tools/gs1-us-data-hub/gs1-us-apis |
| C3 | Circularise (battery passport) | **€420/mo** (1,000 passports/yr) and **€790/mo** (5,000/yr), annual; overage €5.25/€2.00 | Battery passport platform, GS1 Digital Link, QR, API | https://www.circularise.com/pricing |
| C4 | Minespider (battery passport) | **€4,900/yr** Self Service (≤5,000 passports, 3 users); **€19,700/yr** Plus; **€34,500/yr** Enterprise | Battery passport platform, API, audit trail, Catena-X from Plus | https://www.minespider.com/battery-passport-pricing |
| C5 | EUProof (GPSR documents) | **€190 / €390 / €890 per year** (1 / 10 / 50 products) | Risk assessment, technical file, declaration of conformity, warnings, 10-year storage | https://www.euproof.com/pricing |
| C6 | Händlerbund (DE) | **€79 net** per GPSR-Check (5 products), or included from Business membership | Listing check of manufacturer, safety and warning details | https://www.haendlerbund.de/de/leistungen/rechtssicherheit/produktsicherheitsverordnung-gpsr |
| C7 | eugpsr.de (DE) | **€249 / €549 / €949 / €1,650 per year** | EU Responsible Person service, technical review, Safety Gate monitoring | https://eugpsr.de/en/pricing |
| C8 | EAS | **€199 / €349 / €690 / €1,790 per year** (1 / 2 / 6 / 16 product types) | GPSR EU authorised representative + declaration | https://easproject.com/pricing |
| C9 | Shopify GPSR apps | Lektoro $19–$249/mo; GPSR Pro $19–$149/mo; GPSR Compliance Manager $19/$49/mo; Complyft $10.99/$19.99/mo | Listing scans, document generation | https://apps.shopify.com/lektoro-eu-product-compliance ; https://apps.shopify.com/gpsr-pro ; https://apps.shopify.com/gpsr-compliance-manager ; https://apps.shopify.com/complyft |
| C10 | DPP self-serve tools (comparison sites — secondary) | From ~€5–€149/mo (DPP Envoy €5, MyProductPassport €7, PassportCraft €39, Batteriepasswerk €149); T-Systems from €1,499/mo; Circulor, Spherity, osapiens, Siemens quote-only | DPP creation/hosting for SMEs and enterprise | https://www.greeninsider.org/digital-product-passport-software-smes ; https://dppera.com/blog/best-digital-product-passport-software-small-brands ; https://circuland.co.uk/en/resources/best-battery-passport-software-2026 |
| C11 | Adjacent AI-commerce tools | DeepLumen: free Agentic Page, usage-based Agentic Sales; Lumen: free scan, **$299** one-time assessment; FeedZip: no public price in snapshot | AI visibility, product content, analytics | https://www.deeplumen.com/pricing ; https://lumencommerceai.com/pricing ; https://feedzip.ai/Pricing |

Notes on the table:
- **Prices are list prices, not proof of revenue.** Secondary comparison sites may count products, users or passports differently; two figures conflicted with vendor pages (Minespider: €11,900 in a GoodsTag guide vs €4,900 on Minespider's own page → vendor page used). Verify again before citing in any deal.
- **No vendor found** sells a signed issuer-authority receipt or publishes a per-receipt verification price. GS1's public lookup is capped at 30 queries/24 h; API access is enterprise-priced ($6,500/yr at GS1 US). Existing GPSR tools mostly sell documents, checks or an EU responsible-person address, not a machine-checkable authority record.
- Price ladder for orientation: simple GPSR listing checks €79–€890/yr or $11–$249/mo; EU responsible-person services €199–€1,650/yr; battery passports €420–€790/mo (self-serve) to €4,900–€34,500/yr; GS1 US API $6,500/yr. PTP/1's proposed per-receipt model is not directly comparable to any of these.

### 3.5 Proven vs inference vs unknown

| Proven (dated public source) | Inference (our reading — not proven) | Unknown — interviews only |
| --- | --- | --- |
| GPSR Art. 19 data duty applies to EU-facing online offers since 13.12.2024 (R1); battery passport from 18.2.2027 (R2, R3). | Compliance checks on these fields address a legal duty with a hard date; battery/LMT is the first urgency window. | Whether buyers feel the deadline as a budget trigger now (Q9, Q10). |
| Official checks find large gaps: 58% all-three in CSN 2026 (E2), 48.3% non-compliant in CZ (E4), 7/10 checks with wrong/missing EU operator in SE (E5), 49/49 pages missing ≥1 field in our fetch (E15). | The gap is structural, not a one-off; sellers and platforms lack a reliable way to prove authority and data. | Whether the gap causes a **dated, costed incident** (P2, Q2) or is tolerated as background noise. |
| Enforcement is growing: 4,671 alerts, 5,794 follow-ups, >20,800 already-listed products found by crawler (E1); 560 marketplace orders in 2026 (E2); DSA fines €200M Temu and €550M AliExpress (E7, E8); new Temu breach finding (E9). | Platforms have a financial reason to want pre-listing checks and evidence of diligence; brands have a reason to want authority assertions recognised. | Which decision a receipt would change (Q7) and who would pay (Q9, Q10). |
| Readiness before 18.2.2027 is low and data quality is the top obstacle: 27% advanced+very advanced and 15% very confident (D1, n=91); 19% well prepared, 53% getting started, 61% undecided build vs buy (D2, n=70+). | DPP/battery-passport help is in demand before the deadline; a verified data/authority layer could be attached to that work. | Whether brands/DPP vendors would sign or pay for a receipt layer, or see it as a competitor (Q7–Q10, Gate E). |
| A paid market exists for adjacent compliance work: €79–€1,650/yr GPSR services, $11–$249/mo Shopify apps, €420–€34,500/yr battery-passport platforms, $6,500/yr GS1 US API (C2–C10). | Buyers already allocate budget to compliance and product data, so a new line item is plausible. | Whether any buyer has spent money on **authority verification** specifically (W2), and what they would pay per receipt (Q9, Q10). |
| No open, free, general research-call channel for EU B2B compliance buyers was found; major subreddits ban research posts (§4). | Warm intros from Master are the only rule-clean path to reach the quotas without spending. | Whether Master can supply 10 names, or approve a paid panel instead (Gate C blocker). |

## 4. Gate C channel map

Full data with rule quotes and dates: `research/ptp-gate-c/2026-12-17/channels.json`. Rules were read on 2026-12-17; re-check before posting. **No post, message or account was made on any channel.**

### 4.1 Channels that are allowed, invited or conditional

| Channel | Link | Rule on research requests | Account needed? | Status |
| --- | --- | --- | --- | --- |
| **Master's warm network (email / direct intros)** | `plans/PTP-1-VALIDATION-KIT.md` §B | Kit: warm intros through Master only; no cold email, no scraped contacts; Master approves every name. | Master's own email | **Primary route** |
| Master's LinkedIn (own feed or 1st-degree contacts) | https://www.linkedin.com/legal/user-agreement | Own post or 1st-degree message only; terms ban spam and unsolicited bulk messaging; no automation. | Master's LinkedIn account | Allowed with Master's account |
| W3C/GS1 workshop repository — issues | https://github.com/w3c/ecommerce-for-humans-and-AI-Agents-workshop/issues/new | Workshop report (10.12.2026) invites comments and suggestions as issues; must be on-topic and substantive. | GitHub account | **Invited (topical only)** — not a recruiting board |
| W3C Agentic Web Community Group | https://www.w3.org/community/awcg | Call for Participation (8.12.2026): anyone may join with a free W3C account; sign W3C CLA; public list and GitHub. On-topic group work only. | Free W3C account | **Invited (topical only)** — listen and participate; no recruiting |
| CIRPASS-2 Stakeholder Community (EU DPP project) | https://cirpass2.eu/what-is-cirpass-2-stakeholder-community | Open registration form; stakeholders get event and consultation invitations; Community of Practice open to PIM/ERP/PLM vendors and DPP-as-a-Service providers. No public board; no explicit research rule. | Registration (name, email, organisation) | Invited registration — ecosystem access, not a call board |
| Hacker News (Ask HN) | https://news.ycombinator.com/newsfaq.html | No explicit research-question ban found. FAQ: question = submit with empty URL; Ask HN is the format. Guidelines: no promotion-primary use, no generated text, no asking for votes/comments, no automation. | HN account (established advised) | **Conditional** — one honest Ask HN post; not invited |
| Indie Hackers | https://www.indiehackers.com/ | No public rules page found (checks Sept 2026: /guidelines 404); terms ban spam; founder's post invites useful questions/discussions; new accounts moderated. | Account | **Conditional** — weak fit for EU merchants/brands |
| CircularData (CIRPASS-2 platform) | https://circular-data.org/ ; https://circular-data.org/termsConditions | Free networking platform; registration needed to post/contact; no endorsement; no explicit research rule. Has opportunity/service posts. | Account + organisation profile | **Conditional** — individual, disclosed messages only |
| Futurium (EC policy platform) | https://futurium.ec.europa.eu/en/use-policy | Use Policy welcomes informed opinions, research and resources and questions; bans spam, ads, private data. Browsing open; posting needs EU Login. Groups are EC-initiated; no dedicated open DPP group verified. | EU Login (free) | **Conditional** — policy discussion, low fit for buyer interviews |
| DG GROW DPP webinars/events | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport_en | Public webinars with Q&A (e.g., battery DPP webinar 2 on 7.7.2026); no open posting or attendee list. | Event registration | Event only — listen and learn |
| GS1 Member Organisations / GSMP; EuroCommerce, Ecommerce Europe, BEUC, Händlerbund | https://www.gs1.org/ | Membership or member-introduction only; no open research channel. | Membership | Membership only — warm intro only |

### 4.2 Checked and ruled out

| Channel | Link | Rule on research requests | Account? | Verdict |
| --- | --- | --- | --- | --- |
| Reddit r/ecommerce | https://www.reddit.com/r/ecommerce/about/rules | Rule 1 bans soliciting/DM requests; Rule 7 "No 'Dev Research' posts" bans posts seeking pain points, biggest challenges, app validation, beta testers, app reviews or feedback on app/software ideas. | — | **Not allowed** |
| Reddit r/shopify | https://www.reddit.com/r/shopify/about/rules | "No 'Dev Research' or App Developer posts": no pain-point research, beta tests, app reviews or validation; soliciting and DM requests banned. | — | **Not allowed** |
| Reddit r/AmazonSeller | https://www.reddit.com/r/AmazonSeller/about/rules | Restricted post types removed "Surveys or any form of market research"; self-promo only in the Community Promo Post. | — | **Not allowed** (rule confirmed via search excerpt/secondary; direct JSON fetch failed) |
| Lobsters | https://lobste.rs/about | Computing-only; "what do users think" explicitly off-topic; invitation-only; new users can't self-promote for 70 days. | Invitation | **Not suitable** |
| Call for Participants | https://www.callforparticipants.com/ | Notice of Closure 29.9.2025: platform ceased operations. | Closed | **Closed** |

### 4.3 Paid panels (not used — spend needs Master's approval)

| Channel | Link | Price (read 2026-12-17) | Estimate for 10 B2B sessions, list price only |
| --- | --- | --- | --- |
| Respondent.io | https://www.respondent.io/pricing | $40 moderated consumer / $80 moderated B2B per session pay-as-you-go; incentives extra | ≈ **$800 + incentives** (fees unknown) |
| User Interviews | https://www.userinterviews.com/pricing | $49 consumer / $98 professional per session pay-as-you-go; incentives extra; 3% fee if they distribute; 7.5M panel, 34 countries | ≈ **$980 + incentives** (+ possible B2B targeting surcharge) |

Both need an account and payment. **€0 was spent.** Paid panels also skew toward people who join panels and do not replace warm intros for agent platforms; they are a fallback only if Master approves a budget.

### 4.4 What the map means

- **Rule-clean route today: Master's warm intros** (email or LinkedIn 1st-degree), exactly as the kit says.
- **Invited channels are on-topic participation channels, not recruiting boards.** Joining the W3C Agentic Web CG or CIRPASS-2 as a participant is legitimate; posting "please give me 30 minutes for my research" there is not the invited behaviour. If Master joins, listen first and ask only in the proper place (e.g., a substantive issue in the workshop repo that invites comments).
- **No open free research-call board** for EU B2B compliance buyers was verified; the one known general board is closed.
- **Optional public post:** one honest Ask HN text post from an established account is the only general community route not explicitly banned, but it is not invited, has lead-generation risk and should only be used with Master's account and wording.

## 5. Draft interview invitations (for Master's approval)

### 5.1 Rules for using the drafts

- **Send from Master's own identity.** Fill every `[...]` placeholder; do not send with placeholders left in. One-to-one only. No mass mail, no automation, no scraped addresses.
- **Who we are must be true and clear:** an independent early-stage research project; no product for sale today; no payment offered; not affiliated with the EU, GS1 or W3C. Do not use `PTP/1` or "Product Truth Profile" in public (kit §A) and do not mention MandateScope.
- **No pitch, no leading.** Do not describe a product or price. If asked what it is for: "I am testing whether buyers need a machine-checkable record of who is allowed to sell a product and what safety data is attached; I am not selling anything yet."
- **Consent:** notes only after a spoken yes; no recording without a separate spoken yes; say who reads the notes (Master and a research assistant, anonymised); no naming of person or company without written OK.
- **One polite reminder at most.** Stop if no answer. Honour "no" immediately.
- **Honest labels:** do not say "standard", "certified", "first", "compliant" or "verified". Do not claim legal expertise.
- **Channel fit:** use the email/LinkedIn drafts for warm intros. For Ask HN or a community post, use the shorter public version and disclose it is research; never drop a link in the first post. Standards/DPP communities: do not post an interview ask; participate on-topic first.

### 5.2 General invitation (email or LinkedIn, 30–35 minutes)

**Subject:** Short research interview: how product identity and seller authority are checked before an AI agent buys (30 min, no sales pitch)

> Hello [Name],
>
> I am [Master's full name], [honest one-line role, e.g. "an independent researcher working on a small product-data project"]. I am doing 10 short interviews with people who deal with product data, EU safety information (GPSR) and seller authority. I want to understand how you check today that a product page or feed is accurate and that the seller is allowed to represent the brand — and what that costs you when it fails. I am not selling anything and I have no product to pitch.
>
> Would you have 30 minutes for a confidential call in the next two weeks? I will take notes only if you agree, I will not record without your separate OK, and I will not name you or your company without your written OK. I will send participants a short anonymised summary.
>
> If this is not relevant to you, a pointer to the right person would be welcome.
>
> Thank you,
> [Master's name], [role / project], [email], [phone if wanted]

### 5.3 Variant A — Agent platforms (checkout, commerce or procurement agents)

**Subject:** 30-min research call: which seller and product records do AI agents trust before checkout?

> Hello [Name],
>
> I am [Master's full name], [honest role]. I am researching, with 10 short interviews, how AI shopping and procurement agents decide whether a product listing is accurate and whether the seller is authorised to sell it. I am not selling anything and I am not building a pitch for this call.
>
> I would value 30 minutes with someone on your product, partnerships or compliance side. I want to learn how product data and seller authority are checked in your checkout or catalogue flow today, what goes wrong, and what evidence your team would actually trust. Your answers stay confidential and are reported only in anonymised form unless you give written permission.
>
> Would you have time in the next two weeks? A referral to the right colleague is also very welcome.
>
> Thank you,
> [Master's name], [role / project], [email]

### 5.4 Variant B — EU merchants and marketplaces

**Subject:** 30-min research call: GPSR safety information and seller checks on EU listings

> Hello [Name],
>
> I am [Master's full name], [honest role]. I am doing 10 short interviews with EU merchants and marketplaces about how you handle the GPSR information on listings — manufacturer details, the EU responsible person, product identification and safety warnings — and how you check that a seller is allowed to list a brand's products. I am not selling anything or offering a paid service.
>
> A 30-minute call would help me understand what you check today, what it costs in time or money, and what a recall or wrong listing means in practice for your team. Notes are kept anonymous, I do not record without your separate OK, and nothing is attributed to you without written permission.
>
> Would you be open to a call in the next two weeks? If someone else at [company] owns this, I would be grateful for a pointer.
>
> Thank you,
> [Master's name], [role / project], [email]

### 5.5 Variant C — Brands and licensees (first focus: footwear/apparel and batteries/LMT)

**Subject:** 30-min research call: how brand authorisation and product data are checked before AI and marketplace listings

> Hello [Name],
>
> I am [Master's full name], [honest role]. I am doing 10 short interviews with brands and licensees about two things: how you decide who may sell or represent a brand (licence, territory, resellers), and how product and safety data travel to marketplaces and AI shopping agents. For battery and light-means-of-transport products I am also asking how the 18 February 2027 battery passport deadline looks from your side. I am not selling anything.
>
> Would you have 30 minutes in the next two weeks? I want to learn how you check authority today, what has gone wrong recently and what it cost. The call is confidential; notes are anonymised, I will not record without your separate OK, and nothing is attributed to you without written permission.
>
> Thank you,
> [Master's name], [role / project], [email]

### 5.6 Short public version (only for an Ask HN text post or similar, if Master approves it)

**Title:** Ask HN: How do you check seller authority and GPSR data before an AI agent buys?

> I am [Master's name], [honest role]. I am doing 10 short interviews (30 minutes, no sales pitch, no pay) with people who work with product data, EU GPSR safety information, or brand/reseller authority at agent platforms, EU merchants/marketplaces, brands or licensees. I want to learn how you check today that a seller may represent a brand and that a product listing is accurate, what has gone wrong, and what it costs. I am not selling anything. If you are willing to talk, reply here or email me at [email]; I will share an anonymised summary with participants. Thank you.

## 6. Gate C status and what Master must supply

**Gate C: OPEN.** No interview is scheduled or done. `research/ptp-interviews/` does not exist yet.

### 6.1 What Master sends (the link + three notes)

**The link:** https://codered-dot.github.io/income-engine/research/gpsr-field-check/

Send one note to one contact, from Master's own email or LinkedIn. Fill `[Name]` and `[company]`; one ask per contact; one polite follow-up at most. The notes ask for a warm intro, not a sale. They name no product, quote no price, and point to the public brief, which names no brand or shop from the sample.

**Note A — ask for an intro to an agent platform (copy and send)**

> Hi [Name],
>
> A quick ask: a field check of 50 public product pages from 10 brand webshops is live — 49 of 49 loaded pages missed at least one GPSR safety field, and none carried a signed record of who issued the data.
>
> Method, limits and sources: https://codered-dot.github.io/income-engine/research/gpsr-field-check/
>
> I am doing 10 short research chats (about 20 minutes, no pitch, nothing sold) on how agent platforms check product identity and seller authority before an agent buys or lists an item.
>
> Could you introduce me to one person on the product, partnerships or compliance side at [company]?
>
> I will keep it short and share the anonymised findings with them.
>
> Thanks, [Master's name]

**Note B — ask for an intro to an EU merchant or marketplace (copy and send)**

> Hi [Name],
>
> A short data note is live this week: on 50 public product pages from 10 EU-facing brand webshops, 49 of 49 loaded pages were missing at least one GPSR Article 19 field (safety information, manufacturer address or manufacturer name).
>
> Method, limits and sources: https://codered-dot.github.io/income-engine/research/gpsr-field-check/
>
> I am doing 10 short research chats (about 20 minutes, no pitch, nothing sold) with EU merchants and marketplaces about how they check GPSR listing information and seller authority today.
>
> Could you introduce me to one person at [company] who handles product data, compliance or marketplace seller checks?
>
> Their answers stay anonymous unless they agree otherwise.
>
> Thanks, [Master's name]

**Note C — ask for an intro to a brand or licensee (copy and send)**

> Hi [Name],
>
> A short field check is live this week: 50 public product pages from 10 brand webshops, 49 of 49 loaded pages missing at least one GPSR safety field, and 0 of 25 battery pages linking to a battery passport.
>
> Method, limits and sources: https://codered-dot.github.io/income-engine/research/gpsr-field-check/
>
> I am doing 10 short research chats (about 20 minutes, no pitch, nothing sold) with brands and licensees on how they check who may sell or represent a brand, and how product and safety data reach marketplaces and AI agents.
>
> Could you introduce me to one person at [company] in brand protection, compliance or e-commerce?
>
> The 18 February 2027 battery passport deadline is one of the topics.
>
> Thanks, [Master's name]

### 6.2 What Master must still supply or decide

| # | What Master must supply or decide | Why it blocks |
| --- | --- | --- |
| 1 | **10 warm intros or contact approval**: 3 agent platforms, 3 EU merchants/marketplaces, 4 brands/licensees (ideally 2 footwear/apparel and 2 batteries/LMT). A name plus one line of context is enough; Master can also send the drafts himself from his own email/LinkedIn. | Kit §B bans cold email and agent-sent messages; without names the interviews cannot start. |
| 2 | **Approve the drafts, sender identity and who reads notes** (§5): full name, role line, email, whether a phone number is shown, and who is allowed to see raw notes. | The invitation must be truthful about who we are; only Master can approve his identity. |
| 3 | **Choose the channel set**: warm email/LinkedIn only (recommended), plus optional Ask HN post from Master's established account, plus optional participation (no recruiting) in W3C Agentic Web CG or CIRPASS-2. No accounts will be created by the agent. | Community rules forbid research posts in the main merchant subreddits; invited channels invite on-topic participation, not recruiting. |
| 4 | **Budget decision if warm intros fall short**: Respondent (~$800 + incentives for 10 B2B sessions at list price) or User Interviews (~$980 + incentives, possible targeting surcharge). | Any paid panel is spend; current spend limit is €0. |
| 5 | **Interview logistics**: 30–35 minutes, kit §B questions 1–10, P/W/B/R codes, consent log; notes to `research/ptp-interviews/<date>-<segment>.md` and `research/ptp-interviews/summary.json`. | Gate C pass rule needs 10 coded rows and consent records. |
| 6 | **Timing**: target completion by mid-January 2027 if Master wants the result before the 18 Feb 2027 battery-passport deadline; Gate F re-check due by 16 Jan 2027; Gate B G3 re-fetch due on/after 18 Dec 2026. | The battery window is the strongest urgency signal found. |

**Gate C pass/fail rule (unchanged, kit §D):** PASS = ≥3 of 10 interviews coded B2 (named person, date, pilot scope or budget owner), including ≥1 agent platform. FAIL = <2 B2 overall, or 0 agent-platform interviews with B2. HOLD is not defined for Gate C; the kit allows HOLD only for a MARGINAL field test or exactly two B2 interviews. `sources.json` and this file are **not** Gate C evidence and must not be counted toward the 10 interviews.

## 7. Limits and non-actions

- **Non-actions this round (Round 13):** no cold email, no message, no post, no comment, no account creation or signup, no payment, no purchase, no product/spec/code/domain/landing page, no change to `/hire/`, dev.to posts, MandateScope or Gate B data. Stripe remains 0 / €0.
- **Round 14 (2026-12-17):** the one new public item is the static research brief at `/research/gpsr-field-check/` (generator `migrate/lib/gpsr-field-check.mjs`, wired into `migrate/build.mjs`, tested in `test/site.test.mjs`, smoke-checked in `scripts/smoke.mjs`). No cold email, message, post, account, signup, spend or product page; no change to `/hire/`, dev.to posts, MandateScope or Gate B data. The brief names no shop or brand from the sample, carries no product name, no price and no pitch; it links only to the dated public sources and to the Gate B evidence at pinned commits.
- **Evidence limits:** point-in-time reads on 2026-12-17; PDFs read through indexed text and summaries, not a local parser; some secondary figures flagged; KPMG and DG GROW samples self-selected; EUReady is a vendor study; Swedish sample is risk-selected and not representative; comparison-site prices are secondary; r/AmazonSeller rule came from a search excerpt because the JSON fetch failed.
- **Channel limits:** rules can change after 2026-12-17; subreddit rules were read as JSON where possible; HN and Indie Hackers allow judgment calls and can remove a post that reads as promotion; LinkedIn was not re-read this round; joining W3C/CIRPASS-2 requires accepting their terms and is Master's decision.
- **Interpretation limits:** vendor prices show supply, not demand. Enforcement and fines show regulatory pressure, not willingness to pay for a receipt. Readiness surveys show intent, not budget. None of this replaces the 10 interviews.

## 8. Files and hashes

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `research/ptp-gate-c/2026-12-17/sources.json` | 29,229 | `5431325bfbc00b70c5fca384dc5de5934aca86eb40ae433b203b514ee53ee1a7` |
| `research/ptp-gate-c/2026-12-17/channels.json` | 12,957 | `f9c1010478df44c27f0b1cb677f605a60d56e251f2d34fab81d2c09d4e07fe28` |
| `plans/PTP-1-GATE-C-PREP.md` (this file) | see commit | reported in the round report |

Reproduce the JSON hashes from the repository root:

```sh
sha256sum research/ptp-gate-c/2026-12-17/sources.json research/ptp-gate-c/2026-12-17/channels.json
```

Round 14 additions (2026-12-17):

- Live brief: https://codered-dot.github.io/income-engine/research/gpsr-field-check/ (built by the `pages` workflow from the files below).

| File | Bytes | SHA-256 | What it does |
| --- | --- | --- | --- |
| `migrate/lib/gpsr-field-check.mjs` | 42,911 | `4f3f046bab632ab869f7023e86e731fa2f57d3c8735f43f2cb2095de85169fd0` | Builds the brief from `research/ptp-field/2026-12-17/{run,score,sample,review-packet}.json` and `research/ptp-gate-c/2026-12-17/sources.json`; recomputes the counts, checks them against `score.json`, and checks every cited public figure against the recorded source facts at build time. |
| `migrate/build.mjs` | 10,058 | `4917730ca8c9b47eb613ff91c5b934aecff38c3ce8c21f1983d8508e6219c728` | Calls `writeGpsrFieldCheck`; adds `/research/gpsr-field-check/` to the root sitemap, inventory and build report. |
| `test/site.test.mjs` | 41,700 | `c28fbdead5ce8b795448ad7bf551a4a07e8503ced818e269b839a14c4b94e308` | 5 tests for the brief: static/indexable/no executable script, recomputed Gate B counts, source URLs and dates, no shop or internal name or price, generator integrity. |
| `scripts/smoke.mjs` | 5,733 | `af339d4b4e5aba34a0aa66e678ad0ecb8a1e9880c2f5f8746e080665ba0aef8e` | Adds the brief and its sitemap entry to the static and live smoke checks. |
| `plans/PTP-1-GATE-C-PREP.md` (this file) | see commit | reported in the Round 14 report | Gate C section updated with the link, the three notes and the one-line status. |

Prior-round files referenced, not modified: `plans/PTP-1-VALIDATION-KIT.md` (kit), `plans/PTP-1-GATE-A-F-G.md` (Round 12), `plans/PTP-1-GATE-B-RESULT.md` (Gate B first fetch), `research/ptp-gate-a/2026-12-17/` (Round 12 evidence), `research/ptp-field/2026-12-17/` (Gate B data).
