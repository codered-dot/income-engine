# Gate B field test — second-pass review

- Date: 2026-12-17 (UTC)
- Rule: `preregistration.md` §5 — 10 records drawn with fixed seed `20261217` from the 50 ids before review; second pass re-reads the raw evidence for those 10 and confirms or corrects each field and state.
- Reviewer: same operator (AI re-reading the saved raw HTML with an independent probe script, `review.mjs`, plus manual reading of the snippets). **This is not an independent human review** and is recorded as a limitation.
- Packet: `review-packet.json` (10 ids, extracted fields, evidence sources, independent probes, flags).
- Draw (sorted): **B09, B11, B22, B23, F03, F07, F09, F21, F24, F25**.

## 1. Results

| ID | Shop | HTTP | State | Reason codes | Second-pass check |
| --- | --- | --- | --- | --- | --- |
| B09 | anker.com | 200 | PARTIAL | manufacturerAddress, safetyInformation, authority_record_missing, dpp_missing | Confirmed. GTIN 194644291471 in JSON-LD, check digit valid; brand Anker; JSON-LD offer SoldOut; no address, no safety text, no DPP. Probe flagged "Recalls" — manual read shows footer nav "Product Recalls / Cancel Order", not a recall notice; `recall` stays absent. Gap confirmed. |
| B11 | rosebikes.de | 200 | PARTIAL | safetyInformation, authority_record_missing, dpp_missing | Confirmed. GTIN 4550170762490 (`gtin13`) valid; brand SHIMANO; labelled `Hersteller: SHIMANO INC., …, Japan, www.shimano.com` gives address and country JP; labelled `Verantwortlicher: Shimano Europe BV, …, Netherlands` gives EU responsible person; battery fields GTIN + manufacturer + chemistry + capacity = 4 → field set. Probe flagged safety label — manual read shows "Gefahren- und Sicherheitshinweise beachten." and footer link, generic pointer, not safety text; `safetyInformation` stays missing. Gap confirmed. |
| B22 | kalkhoff-bikes.com | 429 | UNVERIFIED | identity_missing_or_invalid, authority_record_missing | Confirmed. HTTP 429, 162 bytes, no HTML product page, 0 fields, assessable=false. Kept in denominator, not counted as a G2 gap. |
| B23 | kalkhoff-bikes.com | 200 | CONFLICT | gtin_conflict, authority_record_missing | Confirmed. JSON-LD `ProductGroup` with `hasVariant` lists 16 distinct valid GTINs (4000990491723 first); frozen rule 1 → CONFLICT. Brand Kalkhoff; no manufacturer address, no safety text, no DPP. |
| F03 | hessnatur.com | 200 | PARTIAL | manufacturerAddress, safetyInformation, authority_record_missing | Confirmed. GTIN 4099623476183 in JSON-LD, valid; brand hessnatur; JSON-LD offer InStock; no manufacturer address, no safety text, no DPP. Gap confirmed. |
| F07 | vaude.com | 200 | CONFLICT | gtin_conflict, authority_record_missing | Confirmed. JSON-LD variant list has 33 distinct valid GTINs (4062218342019 first); frozen rule 1 → CONFLICT. Brand VAUDE; no address/safety/DPP. |
| F09 | vaude.com | 200 | CONFLICT | gtin_conflict, authority_record_missing | Confirmed. 18 distinct valid GTINs in JSON-LD variants (4067729123041 first); CONFLICT. Brand VAUDE; no address/safety/DPP. |
| F21 | camper.com | 200 | UNVERIFIED | identity_missing_or_invalid, authority_record_missing | Confirmed. JSON-LD Product has `sku`/`mpn`/brand Camper and offer InStock, but no `gtin*` field and no meta `gtin13`/`product:retailer_item_id`; size-level `ean` values exist only in page script data, outside the frozen GTIN sources. identityValid=false. Gap fields manufacturerAddress/safetyInformation absent (state rule 2 stops at UNVERIFIED). |
| F24 | camper.com | 200 | UNVERIFIED | identity_missing_or_invalid, authority_record_missing | Confirmed. Same Camper pattern: JSON-LD Product with brand Pix, no GTIN in JSON-LD/meta; size `ean` only in script data. identityValid=false. |
| F25 | camper.com | 200 | UNVERIFIED | identity_missing_or_invalid, authority_record_missing | Confirmed. Same Camper pattern (Odd Socks Pack); no GTIN in frozen sources. identityValid=false. |

## 2. Agreement

- State and reason-code set: **10/10 identical** between first extraction and second pass; **0 disagreements, 0 corrections**.
- Field extraction: 10/10 confirmed. Independent GTIN scan matches the extracted GTIN on every record that has one (B09, B11, B23, F03, F07, F09) and finds none on the records scored as missing (B22, F21, F24, F25).
- G2 gap confirmation: 9 of 10 reviewed records are assessable and all 9 have at least one missing GPSR field (all 9 miss `safetyInformation`; 8 also miss `manufacturerAddress`; F21/F24/F25 included). B22 is not assessable (HTTP 429) and is not counted as a gap. **Confirmed gaps: 9/9 assessable reviewed records.**
- Probe flags raised: B09 `recallLabel` (footer nav "Product Recalls") and B11 `safetyLabel` (generic "Gefahren- und Sicherheitshinweise beachten." + footer link). Both resolved as non-findings in favour of the extraction; no state or reason change.
- Notes carried to the result plan: the Camper and Skechers identity misses depend on the frozen GTIN source rule (JSON-LD Product/Offer + two meta fields); if a later version widens GTIN sources to size-level or script data, those records would change. This is a rule finding, not a correction.

## 3. Limitation

Same-operator second pass (AI re-reading raw HTML with an independent probe script and manual checks). It checks extraction and state against the saved evidence; it is not an independent human review and does not remove that limitation for Gate B.
