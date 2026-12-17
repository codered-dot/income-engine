# PTP/1 Gate F — dated standards re-check (2026-12-17)

- Date of check: **2026-12-17** (UTC). All pages were read on this date unless a line says otherwise.
- Scope: GS1 Digital Link and its product/passport guidance; EU Digital Product Passport / ESPR and battery-passport link format; GPSR safety-information duties; plus the W3C/GS1 agent-commerce follow-up and any open, free, agent-facing authority verification API.
- Gate F spec: `plans/PTP-1-VALIDATION-KIT.md` §D: artifact `research/ptp-standards-check-<date>.md` with dated sources (≤ 30 days old). PASS rule: **no open, free, agent-facing authority verification API with signed receipts found**. Any such standard/API → stop and re-scope.
- **Verdict: PASS on 2026-12-17.** No open, free, agent-facing authority verification API with signed receipts was found. Sources are valid for 30 days: **re-check by 2027-01-16** if the decision comes later.
- Labels used below: **[primary]** = official register/journal/standard body page read directly; **[secondary]** = trade press, law-firm note or other third-party summary; **[unverified]** = not confirmed from a primary source in this check.

## 1. GS1 Digital Link and GS1 product/passport guidance

| Item | Source (URL) | Publication / update date | Status and date read | One line for PTP/1 |
| --- | --- | --- | --- | --- |
| GS1 Digital Link standard family | https://www.gs1.org/standards/gs1-digital-link **[primary]** | Page updated 2026-09-24 | Read 2026-12-17 | Digital Link is the carrier/identifier layer (GTIN → HTTPS URI); it does not carry issuer or licence authority and has no signed receipt or verification state. |
| — URI syntax 1.7.0 | https://www.gs1.org/standards/gs1-digital-link (standard PDF linked from the page) **[primary]** | PDF dated 2026-08-06; ratified August 2026 | Read 2026-12-17 | Current syntax version; stable enough for PTP/1 to resolve links, not to prove who may speak for a product. |
| — GS1-Conformant Resolver 1.2.0 | same page **[primary]** | January 2026 | Read 2026-12-17 | Resolver guidance exists; a resolver maps a link to data, it is not an authority registry. |
| — Link compression 1.0.0; legacy 1.1.4 | same page **[primary]** | Compression July 2025; legacy 1.1.4 December 2025 / January 2026 | Read 2026-12-17 | No authority or receipt layer in these versions. |
| GS1 Digital Product Passport (DPP) provisional standard | https://www.gs1.org/standards/standards-emerging-regulations/DPP **[primary]** | Page updated 2026-09-24 | Read 2026-12-17 | GS1 guidance for DPP data; no agent-facing verification API and no signed authority receipts. |
| — GSCN 26-226, DPP provisional standard v2 | same page (PDF linked from the page) **[primary]** | June 2026 (PDF dated 2026-06-23); v1 = GSCN 23-103 | Read 2026-12-17 | Provisional (not a final ratified GS1 standard); the page states the first DPPs must be fully operational **by February 2027**. |

**Meaning for PTP/1:** GS1 supplies the link syntax, resolver rules and DPP data guidance. It does not supply a signed record that proves an issuer or licence is authorised to publish a product record. PTP/1 must cite GS1 Digital Link as its carrier, not claim to replace it or to be a GS1 standard.

## 2. EU Digital Product Passport, ESPR and battery-passport link format

| Item | Source (URL) | Publication / update date | Status and date read | One line for PTP/1 |
| --- | --- | --- | --- | --- |
| ESPR — Regulation (EU) 2024/1781 | https://eur-lex.europa.eu/eli/reg/2024/1781/oj **[primary]** | OJ 13.6.2024; in force 18.7.2024 (20th day after publication, Art. 80) | Read 2026-12-17 | Framework for DPP and other ecodesign requirements; does not itself set a product-group DPP rule. |
| EU DPP information page and timeline | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport_en **[primary]** | Page updated 2026-09-16 | Read 2026-12-17 | Timeline: DPP Registry live 20 Jul 2026; decision on the last two standards expected November 2026; iron/steel delegated act Q4 2026; battery access-rights implementing act Q1 2027; **battery DPP mandatory 18 Feb 2027**; textiles, aluminium, tyres Q3–Q4 2027; furniture 2028; mattresses 2029; transition of at least 18 months after each delegated act. Dates are plans, not adopted acts. |
| DPP Registry now live (Commission news) | https://single-market-economy.ec.europa.eu/news/digital-product-passport-registry-now-live-2026-07-20_en **[primary]** | 20 July 2026 | Read 2026-12-17 | Registry is live; six of the eight DPP standards are published/cited; two are still pending. |
| Commission Implementing Regulation (EU) 2026/1778 | https://eur-lex.europa.eu/eli/reg_impl/2026/1778/oj **[primary]** | Adopted 16 Jul 2026; OJ L 2026/1778, 17.7.2026; in force 6 Aug 2026 (20th day after publication, Art. 24) | Read 2026-12-17 | Lays down the registration and registry framework; registration in the registry is not the same as holding full passport data or proof of authority. |
| Commission Implementing Decision (EU) 2026/1736 | https://eur-lex.europa.eu/eli/dec_impl/2026/1736/oj **[primary]** | Adopted 14 Jul 2026; OJ 15.7.2026 | Read 2026-12-17 | Cites six harmonised standards: EN 18216, EN 18219, EN 18220, EN 18221, EN 18222, EN 18223. |
| List of DPP harmonised standards | https://single-market-economy.ec.europa.eu/single-market/goods/european-standards/harmonised-standards/digital-product-passport-dpp_en **[primary]** | Read 2026-12-17 | As of this read the page lists only Implementing Decision (EU) 2026/1736. | Do not rely on uncited standards as settled law yet. |
| — EN 18239 (access rights/security) and EN 18246 (authentication/integrity) | Not cited in the OJ decision or the standards list on 2026-12-17 **[unverified / secondary]** | Published 16 Sep 2026, not cited as of 10 Dec 2026 per secondary source | Not confirmed from a primary source | If cited later, they matter for access control and integrity, but no rule to build on today. |
| DPP Registry technical guidance (news) | https://single-market-economy.ec.europa.eu/news/digital-product-passport-registry-technical-guidance-available-2026-11-16_en **[primary]** | 16 November 2026 | Read 2026-12-17 | Technical material released: OpenAPI/API guide, service-account model, self-hosted authorisation, semantic data resources. The news text says "from 18 February 2026", a typo for 18 February 2027 (the DPP page and the Batteries Regulation say 2027). |
| Unique product identifier format | Secondary summary only **[unverified]** | — | — | Reported as a URL opened over HTTPS; not verified from a primary source in this check. |
| Battery passport page | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport/batteries_en **[primary]** | Page metadata 2026-08-12; data-point guidance PDF last updated 19 Nov 2026 | Read 2026-12-17 | Battery passport is linked by QR code and is decentralised; applies to EV, e-bike/e-moped/e-scooter LMT batteries, industrial batteries above 2 kWh and home storage; mandatory 18 Feb 2027. |
| Battery DPP FAQ | https://single-market-economy.ec.europa.eu/single-market/digital-product-passport/eu-digital-product-passport-faq-batteries_en **[primary]** | 30 September 2026 | Read 2026-12-17 | The central DPP Registry does not hold the full passport data; unique identifiers are created locally per the standards; proof of registration is available 90 days; no automated proof exchange. |
| Batteries Regulation (EU) 2023/1542 (consolidated) | https://eur-lex.europa.eu/eli/reg/2023/1542/2026-08-13 **[primary]** | OJ 28.7.2023; consolidated 13 Aug 2026 | Read 2026-12-17 | Art. 13(6): all batteries carry a QR code from 18 Feb 2027; passport link by QR applies to LMT, industrial > 2 kWh and EV batteries. Art. 77(1)–(3): passport accessible via QR code to a unique identifier; QR code and UID follow ISO/IEC 15459-1 to -6 or equivalent. |
| Battery delegated act on QR/UID format (Ares(2026)9188325) | Draft, not adopted; feedback 29 Sep–27 Oct 2026 **[unverified / secondary]** | Not adopted as of 7 Dec 2026 per secondary source | Not confirmed from a primary source | Reported to replace ISO/IEC 15459 with EN 18220 (QR) and EN 18219 (UID). Treat the link-format detail as draft until published in the OJ. |
| Battery access-rights implementing act | Draft feedback 19 Oct–16 Nov 2026 **[unverified / secondary]**; Q1 2027 date is in the EU DPP page timeline **[primary]** | Planned Q1 2027 | Read 2026-12-17 | Access rules for battery passport data are not final; PTP/1 must not promise access rights. |
| ESPR Art. 4 delegated act for any product group | Not adopted as of mid-December 2026 per secondary sources **[unverified]** | — | — | The primary DPP page lists expected dates only; no product-group delegated act is confirmed adopted in this check. |

**Meaning for PTP/1:** the battery passport is a QR code that opens a unique identifier (a URL) and a decentralised data record. There is no central full-data store and no automated proof exchange. PTP/1 can read the link and the battery field set; it cannot claim to be the passport, to issue identifiers, or to certify access rights. Gate B already saw 0/25 battery pages with a DPP/passport link on 2026-12-17, so the "DPP link" wedge is not observable yet.

## 3. GPSR safety-information duties

| Item | Source (URL) | Publication / update date | Status and date read | One line for PTP/1 |
| --- | --- | --- | --- | --- |
| GPSR — Regulation (EU) 2023/988, Art. 19 | https://eur-lex.europa.eu/eli/reg/2023/988/art_19/oj/eng (full act: https://eur-lex.europa.eu/eli/reg/2023/988/oj/eng) **[primary]** | OJ L 135, 23.5.2023; applies 13 Dec 2024; consolidated 29 May 2026 | Read 2026-12-17 | Art. 19 requires, for products offered online or by distance sale: (a) manufacturer name, trade name or trade mark and postal/electronic address; (b) EU responsible person name and postal/electronic address where the manufacturer is outside the EU; (c) product identification (picture, type, other identifier); (d) warnings and safety information in a language consumers understand. The only 2026 amendment (Regulation (EU) 2024/2748) added Chapter IIa on internal-market emergencies and did not change Art. 19. |
| Commission Guidelines C/2025/6233 on GPSR Art. 17(2) (distance sales) | https://eur-lex.europa.eu/eli/C/2025/6233/oj/eng **[primary]** | OJ C, 21.11.2025 | Read 2026-12-17 | Guidance only (not binding law): explains the online-offer information duties and what counts as an electronic address. |
| 2026 Consumer Safety Network product safety sweep — summary report | https://api.tech.ec.europa.eu/justools-content/buckets/saga/folder/safetyProductsOnline/filename/sweep_summary_report-2026.pdf (page: https://ec.europa.eu/safety-gate/screen/pages/SafetyProductsOnlineSweeps) **[primary]** | Published 4 Sep 2026; presented 7 Sep 2026; checks 15 May–7 Jul 2026 | Read 2026-12-17 | 1,681 offers on 35 online marketplaces: manufacturer information missing/non-compliant on 19% (81% compliant, up from 52% in 2025); EU responsible person information non-compliant on 18% (82% compliant); product identification non-compliant on 31% (69% compliant); only 58% of listings showed all three together. In the Art. 16 check of 727 listed responsible persons, 20% did not confirm contact details on the product; only 22% were cumulatively compliant with Art. 16 checks. The GPSR information gap is real and measurable in official data. |

**Meaning for PTP/1:** GPSR Art. 19 is in force and unchanged. The official 2026 sweep shows 42% of checked listings still fail to show manufacturer, EU responsible person and product identification together. That supports the gap claim, but the sweep also shows enforcement is about visible offer information, not signed authority records.

## 4. W3C / GS1 agent-commerce follow-up

| Item | Source (URL) | Publication / update date | Status and date read | One line for PTP/1 |
| --- | --- | --- | --- | --- |
| W3C–GS1 workshop report, "E-commerce for Humans and AI Agents" | https://www.w3.org/2026/ecommerce-agents/report.html (news: https://www.w3.org/news/2026/w3c-gs1-workshop-report-e-commerce-for-humans-and-ai-agents/) **[primary]** | News 10 Dec 2026; report page now says "final report of the workshop"; comments/follow-up open via GitHub | Read 2026-12-17 | No standard or API was shipped. The report names the gap: "Product identity is absent from agent protocols; authority to speak for a product is not machine-checkable." A GS1 breakout suggests exploring an index of authorised Digital Links and open access to registry data. This is the gap PTP/1 targets; it is a workshop recommendation, not a standard. |

## 5. Is there an open, free, agent-facing authority verification API with signed receipts?

| Item | Source (URL) | Date | Finding |
| --- | --- | --- | --- |
| Verified by GS1 | https://www.gs1.org/services/verified-by-gs1 **[primary]**; workshop report above **[primary]** | Read 2026-12-17 | Public lookup exists. API access is offered through GS1 Member Organisations (paid, per their price pages). The W3C/GS1 workshop material describes Verified by GS1 as "rate-limited and unsigned". No signed receipts, no licence/authority statement. |
| GS1 DPP provisional standard v2 | see §1 **[primary]** | June 2026 | DPP data guidance, not an authority-verification API. |
| EU DPP Registry technical guidance | see §2 **[primary]** | 16 Nov 2026 | Registry service-account and self-hosted authorisation material for registration/data access; not an open, free, agent-facing authority verification API with signed receipts. FAQ says "no automated proof exchange". |
| W3C / GS1 workshop follow-up | see §4 **[primary]** | 10 Dec 2026 | No specification or API; open discussion only. |
| Scan result | — | 2026-12-17 | **No open, free, agent-facing authority verification API with signed receipts found.** Gate F PASS rule met on this date. |

## 6. What this means for PTP/1

1. **The gap is confirmed by third parties, not only by our field test.** W3C/GS1 (10 Dec 2026) says authority to speak for a product is not machine-checkable; the EU's own 2026 sweep finds 42% of offline/online offers missing at least one of the three Art. 19 information blocks; the EU DPP FAQ says there is no automated proof exchange.
2. **No one has shipped the open, free, signed-receipt authority API.** Gate F passes. The closest things are GS1 Digital Link (carrier), GS1 DPP guidance (data fields), the EU DPP Registry (registration), and Verified by GS1 (rate-limited lookup, not signed, API paid). PTP/1 must sit on top of these and say so.
3. **The EU dates are real but staged.** Battery DPP is mandatory 18 Feb 2027 under Regulation (EU) 2023/1542 Art. 13(6) and Art. 77; the registry framework is in force since 6 Aug 2026; but product-group rules and the last two standards are still moving (Nov 2026 decision expected; Q1 2027 battery access-rights act; delegated act on battery QR/UID format not adopted on the latest secondary report).
4. **The "DPP link" wedge is not present today.** Gate B found 0/25 battery pages with a DPP/passport link on 2026-12-17. Until the Feb 2027 deadline, the near-term product is GPSR Art. 19 offer data + GTIN identity, with DPP as a forward-compatible field.
5. **Words to avoid:** "GS1-compliant", "certified", "passport issuer", "verified authentic", "EU-approved". PTP/1 outputs are records checked / not checked, with no unit-authenticity or legal-compliance claim.

## 7. Limits and re-check

- This is a desk check of public pages on 2026-12-17, not legal advice. It does not replace Gate D (lawyer memo) or a paid standards subscription.
- Items marked **[unverified]** were seen only in secondary sources; they do not change the PASS verdict, but they must be checked in the OJ/EU page before any build depends on them.
- The Gate F PASS is valid for 30 days. Re-check before 2027-01-16 if the go/no-go decision is later, or earlier if any of these changes: the November 2026 standards decision, the iron/steel delegated act, the battery access-rights implementing act, the battery QR/UID delegated act, the European Product Act, or the W3C/GS1 follow-up.
- No spend, no account, no purchase, no filing, no cold email, no product built or published. Gate B data, `/hire/`, dev.to posts and MandateScope were not touched.
