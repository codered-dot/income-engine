# Gate B field test — pre-registration (PTP/1)

- Date: 2026-12-17 (UTC)
- Source: `plans/PTP-1-VALIDATION-KIT.md` §C (committed 2026-12-17, commit `529ca203ae2c75cef55937c4c6748f05f79eb077`).
- Status: written and committed **before** `sample.json`, before any product page fetch, and before any scoring. Thresholds, extraction rules and state rules below are frozen. No threshold may move after data is seen. If a rule cannot be measured, it is scored as failed or excluded with the reason written down.

## 1. Frozen thresholds (copied unchanged from kit §C.3)

| Gate | Measure | PASS | MARGINAL | FAIL |
| --- | --- | --- | --- | --- |
| G1 identity | Product offers with a GTIN with valid check digit, or a GS1 Digital Link, in page or JSON-LD | ≥ 30 of 50 | 20–29 | < 20 |
| G2 gap is real | Records with at least one missing GPSR Art. 19 field (or missing EU responsible person where the manufacturer is outside the EU), confirmed by the second reviewer | ≥ 25 of 50 | 15–24 | < 15 |
| G3 determinism | Same state and reason codes on a repeat fetch 24 h later | ≥ 45 of 50 identical (≤ 5 changes, each explained in writing) | 40–44 | < 40 |
| G4 battery wedge | Battery products with a resolvable DPP / battery-passport link or official field set | ≥ 3 of 25 | 1–2 | 0 |
| G5 no overclaim | Every state on public data is `PARTIAL` or `UNVERIFIED` with a "no signed authority record" reason; no "authentic" wording | PASS if true | — | Any `VERIFIED` or unit-authenticity wording |

**Overall field test:** PASS when G1, G2, G3 and G5 pass and G4 is not FAIL. Any FAIL = field test FAIL. If G3 is pending, the overall verdict is PENDING, not PASS.

## 2. Sample rules (frozen)

- **Size and mix:** 50 records: 25 footwear/apparel, 25 products with batteries (power-tool batteries, e-bike batteries, portable electronics batteries, vacuum batteries).
- **Frame:** public product detail pages of large EU-facing marketplaces and brand webshops that sell into the EU.
- **Selection:** the 50 URLs are chosen and saved in `sample.json` before any product page is fetched for scoring. A URL enters the sample only if a plain GET with the test user agent answered HTTP 200 with HTML during selection (no field scoring at selection). Shops that block the test user agent are outside the frame by rule and are listed in `summary.md` with the HTTP code; this is a limitation, not a pass.
- **Pre-registered sample:** 4 large shops per category minimum, spread across at least 6 shops per category where possible. No shop may exceed 8 of the 50 records.
- **No cherry-picking:** the exact 50 URLs in `sample.json` are the sample. No replacement after looking at fields. If a page is blocked, errors or drops out during the run, it stays in the denominator with its HTTP status and 0 fields.
- **Access:** test user agent `PTPFieldTestBot/1.0 (+https://github.com/codered-dot/income-engine; public field test)`, robots.txt checked per host before product fetches, max 1 request per second per host, no login, no checkout, no purchase. Only the product page and public targets linked from it (Digital Link, DPP link) are requested.

## 3. Extraction rules (frozen)

Every record stores URL, final URL, fetched-at UTC, HTTP status, HTML bytes, HTML SHA-256, and the exact evidence snippet for each field (with its source: `jsonld`, `meta`, `text`). Extraction runs on the saved raw HTML; no network is used to decide a field.

1. **Identity**
   - `gtin`: first value from JSON-LD Product/Offer fields `gtin`, `gtin8`, `gtin12`, `gtin13`, `gtin14` (also under `offers`), or meta `product:retailer_item_id` / `itemprop=gtin13` only when it is 8, 12, 13 or 14 digits. Check digit computed with the GS1 mod-10 algorithm (weights 3,1 from the right). `gtinValid` = length in {8,12,13,14} and check digit correct.
   - `gs1DigitalLink`: any `href`/JSON-LD URL matching `id\.gs1\.org/01/\d{8,14}` or `/01/\d{14}` with a GS1 host path. Recorded present; resolution attempted with one GET (follow up to 3 redirects); `resolved` = HTTP 200.
   - `identityValid` = (`gtin` present with valid check digit) OR (`gs1DigitalLink` present, whether or not it resolves).
2. **JSON-LD Product/Offer presence:** at least one valid JSON-LD block whose `@type` contains `Product` or `ProductGroup` or `IndividualProduct`, or whose `@graph` has one. `offer` = an `offers` object with price or availability.
3. **GPSR Article 19 fields** (machine-readable or explicitly labelled on the page):
   - `manufacturerName`: JSON-LD `manufacturer.name` or `brand.name` (brand counts as trade mark), or labelled text `Hersteller:` / `Manufacturer:` / `Inverkehrbringer:` on the page.
   - `manufacturerAddress`: JSON-LD `manufacturer.address` (any part) or `manufacturer.email`/`url`; or the labelled manufacturer text block (same line or next 200 characters) contains a postal-code pattern `\b\d{4,5}\b` with a street word, or an e-mail address, or a contact URL. Country, when present in structured `address.addressCountry` or a country name in the labelled block, is recorded as `manufacturerCountry`.
   - `productIdentity`: JSON-LD Product with non-empty `name` and `image` (or `og:title` and `og:image` when no JSON-LD).
   - `safetyInformation`: text labelled `Sicherheitshinweis(e)`, `Warnhinweis(e)`, `Sicherheitsinformationen`, `Safety information`, `Safety warnings`, or `GPSR` next to safety text, or a JSON-LD `hasSafetyInformation`-like field. A generic cookie or shipping notice does not count.
   - `euResponsiblePerson`: JSON-LD `euResponsiblePerson`/`responsiblePerson`; or text labelled `EU-Verantwortlicher`, `Verantwortliche Person`, `EU responsible person`, or a `GPSR` block naming a responsible person/address. Required (`euResponsiblePersonRequired`) only when `manufacturerCountry` is detected and is not an EU/EEA state; if country is not detected, recorded as `not_assessable` and not counted as missing.
   - `gpsrMissing[]` = missing entries among `manufacturerName`, `manufacturerAddress`, `productIdentity`, `safetyInformation`, plus `euResponsiblePerson` when required. A record has a GPSR gap when `gpsrMissing.length > 0`.
4. **DPP / battery passport:** labelled link/text `Digital Product Passport`, `Batteriepass`, `Battery Passport`, `DPP`, or URL path containing `/dpp` or `passport` on the product page. `dppResolved` = GET returns HTTP 200 after redirects (max 3). `batteryFieldSet` = at least 3 of: GTIN, manufacturer, battery chemistry, capacity/weight, recycled content or carbon footprint, safety notes on the page. G4 counts battery records with a resolvable DPP link or an official battery field set.
5. **Recall / safety notice:** labelled `Rückruf`, `recall`, `Sicherheitswarnung`, `Produktwarnung` with notice text.
6. **Signed authority / licence record:** any JSON-LD/VC/JWT signed credential naming the issuer and role for the GTIN. Expected 0; any candidate is saved with its snippet and checked by hand.

## 4. State rules (frozen, evaluated in this order)

1. `CONFLICT` if any of: two different valid GTINs appear in structured data for the same record; a GS1 Digital Link or DPP link contains a GTIN that differs from the product's structured GTIN; JSON-LD `availability` says InStock while a labelled recall notice is present.
2. `UNVERIFIED` if `identityValid` is false. Reason: `identity_missing_or_invalid`.
3. `PARTIAL` if `identityValid` is true and `gpsrMissing.length > 0` (or battery DPP link missing). Reasons: the `gpsrMissing` codes plus `authority_record_missing` plus `dpp_missing` for battery records without a DPP link.
4. `UNVERIFIED` if identity is valid and GPSR fields are complete but no signed issuer/authority record exists. Reason: `authority_record_missing`.
5. `VERIFIED` only if every check passes and a signed issuer/authority record exists. Public data is expected to have none, so any `VERIFIED` is a scoring defect (G5 fail).

Every state must carry a `no signed authority record` reason (`authority_record_missing`) unless a real signed record is found. No wording may call a product "authentic".

## 5. Review and G3 re-fetch

- **Second pass:** 10 records are drawn with a fixed seed (`20261217`) from the 50 ids before review. A second pass re-reads the raw evidence for those 10 and confirms or corrects each field and the state. The reviewer is the same operator (AI re-reading raw HTML with the frozen rules), not an independent human; this is a limitation to state in the result. Disagreements are recorded and resolved.
- **G3 re-fetch:** the same `fetch` and `extract` scripts run on the same 50 URLs at least 24 h after the first fetch, write `recheck-<date>.json`, and compare state + reason-code set for each record against `run.json`. This round records the first fetch and marks G3 **pending**; the next run completes it. Changes ≤ 5 are allowed only with a written explanation each.

## 6. Scoring rule (frozen)

- G1 = count of records with `identityValid` / 50 → PASS ≥ 30, MARGINAL 20–29, FAIL < 20.
- G2 = count of records with `gpsrMissing.length > 0` / 50 → PASS ≥ 25, MARGINAL 15–24, FAIL < 15.
- G3 = pending this round; scored on the re-fetch.
- G4 = count of battery records with `dppResolved` or `batteryFieldSet` / 25 → PASS ≥ 3, MARGINAL 1–2, FAIL 0.
- G5 = PASS if no record is `VERIFIED` and every state has `authority_record_missing` (or a real signed record) and no "authentic" wording is produced.
- Overall Gate B: FAIL if any scored gate is FAIL; PENDING if no gate is FAIL but G3 is pending; PASS only when G1, G2, G3, G5 pass and G4 is not FAIL.
