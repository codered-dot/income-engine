# Gate B field test — run summary (Product Truth Profile, working code PTP/1)

- Date of first fetch: 2026-12-17, 09:07:16Z to 09:08:50Z
- Preregistration (thresholds, sample, extraction and state rules frozen before data): `research/ptp-field/2026-12-17/preregistration.md` (commit `fd64b120e3a42775ab830803748c29b94ffe820d`)
- Sample (committed before any product page was fetched for scoring): `research/ptp-field/2026-12-17/sample.json` (commit `91cbb6537f831e1e2e81c85aaf6b63e816f34173`)
- This run: `run.json` (50 rows), `score.json`, `fetch-meta.json`, raw HTML in `raw-html/` and robots.txt copies in `raw-html/robots/`
- Result plan: `plans/PTP-1-GATE-B-RESULT.md`
- Status: **first fetch and scoring done; G3 (24 h re-fetch) PENDING.** No product, account, spend, publish or change to `/hire/`, dev.to posts or MandateScope.

## 1. Frozen thresholds and measured values

Frozen rules are in `preregistration.md` §1 and §6 (copied from `plans/PTP-1-VALIDATION-KIT.md` §C.3). They were not changed after data was seen.

| Gate | Measure | PASS / MARGINAL / FAIL | Measured | Result |
| --- | --- | --- | --- | --- |
| G1 identity | offers with a GTIN with valid check digit, or a GS1 Digital Link, in page or JSON-LD | ≥30/50 / 20–29 / <20 | **34/50** (34 valid GTINs: 19 JSON-LD `gtin`, 10 JSON-LD `gtin13`, 5 meta `gtin13`; 0 GS1 Digital Links; 0 invalid check digits) | **PASS** |
| G2 gap is real | records with at least one missing GPSR Art. 19 field (or missing EU responsible person where the manufacturer is outside the EU), confirmed by the second reviewer | ≥25/50 / 15–24 / <15 | **49/50** (49 of 49 assessable records; B22 returned HTTP 429 and has 0 fields, kept in denominator, not counted as a confirmed gap). Missing: `safetyInformation` 49, `manufacturerAddress` 40, `manufacturerName` 5. EU responsible person required for 3 (B11 JP, B12 US, B15 JP) and present for all 3. Second pass (seeded 10): 9 of 9 assessable records confirmed with gap, 1 non-assessable, 0 disagreements | **PASS** |
| G3 determinism | same state and reason codes on a repeat fetch 24 h later | ≥45/50 / 40–44 / <40 | **not measured yet** — first fetch 2026-12-17T09:07:16Z–09:08:50Z; re-fetch allowed from 2026-12-18T09:07:16Z; script `recheck.sh` ready | **PENDING** |
| G4 battery wedge | battery products with a resolvable DPP / battery-passport link or official field set | ≥3/25 / 1–2 / 0 | **19/25** via `batteryFieldSet` (≥3 of 6 battery fields). DPP/battery-passport link present on **0/25** battery pages (0 resolvable) | **PASS** (DPP-link branch 0/25; see §5) |
| G5 no overclaim | every state is `PARTIAL` or `UNVERIFIED` with a "no signed authority record" reason; no `VERIFIED`; no "authentic" wording | PASS if true / — / any `VERIFIED` or unit-authenticity wording | **PASS** — 0 `VERIFIED`; 50/50 rows carry `authority_record_missing`; 0 signed authority records found; 0 "authentic" wording in generated outputs. States: 26 `PARTIAL`, 8 `CONFLICT`, 16 `UNVERIFIED` | **PASS** |

Overall Gate B: **PENDING** (preregistration §6: no scored gate failed, G3 pending → PENDING, not PASS).

## 2. Sample and access

- 50 public product detail pages: 25 footwear/apparel + 25 battery products, 5 shops per category, 5 records per shop (no shop > 8).
  - Footwear/apparel: hessnatur.com (F01–F05), vaude.com (F06–F10), skechers.de (F11–F15), grundstoff.net (F16–F20), camper.com (F21–F25).
  - Battery: bosch-professional.com (B01–B05, power-tool battery packs), anker.com (B06–B10, power banks, EU/EN), rosebikes.de (B11–B15, e-bike batteries), canyon.com (B16–B20, e-bikes), kalkhoff-bikes.com (B21–B25, e-bikes).
- Selection (before scoring): product sitemap per shop → deterministic evenly spaced pick → plain GET availability check (HTTP 200 + `text/html`). No product fields were read during selection. Two earlier selection runs were discarded before any field fetch: one had a filter bug that picked non-battery Bosch tools, one stopped at 49 records after a Kalkhoff 429; the final `sample.json` (generated 2026-12-17T09:02:19Z, commit `91cbb653`) is the sample. `selection-log.json` records the sitemap match counts and availability checks.
- User agent: `PTPFieldTestBot/1.0 (+https://github.com/codered-dot/income-engine; public field test)`.
- robots.txt: fetched once per host (all 10 hosts HTTP 200; copies and SHA-256 in `raw-html/robots/` and `fetch-meta.json`). All 50 product URLs were allowed by the robots parser for the test UA.
- Rate: one request per host at a time, 1100 ms delay between requests, no login, no checkout, no purchase. Only the product pages were fetched; no GS1 Digital Link or DPP target was present on any page, so no target fetch was needed.
- Run outcomes: 49 records HTTP 200 HTML; **B22** (`kalkhoff-bikes.com/de_de/endeavour-l-season`) returned **HTTP 429** (162 bytes) and has 0 fields. Per preregistered rule it stays in the denominator, was not retried or replaced.
- Frame note: shops that blocked the test user agent at the initial robots probe were left outside the frame (e.g. globetrotter.de 403, zalando.de 403; drmartens, tamaris, ecovacs, akku-e-bike did not answer). This is a limitation, not a pass.
- Raw evidence: `raw-html/<id>.html.gz` (gzipped response bytes), `fetch-meta.json` (URL, final URL, fetched-at UTC, HTTP status, content type, bytes, HTML SHA-256, robots decision), `run.json` (all extracted fields, per-field evidence snippets and source `jsonld`/`meta`/`text`, offer, resolution results, state and reason codes).

## 3. Per-shop counts

| Shop | Category | n | G1 identity | G2 gap | Battery field set | States |
| --- | --- | --- | --- | --- | --- | --- |
| hessnatur.com | footwear/apparel | 5 | 5 | 5 | — | PARTIAL 5 |
| vaude.com | footwear/apparel | 5 | 5 | 5 | — | CONFLICT 4, PARTIAL 1 |
| skechers.de | footwear/apparel | 5 | 0 | 5 | — | UNVERIFIED 5 |
| grundstoff.net | footwear/apparel | 5 | 5 | 5 | — | PARTIAL 5 |
| camper.com | footwear/apparel | 5 | 0 | 5 | — | UNVERIFIED 5 |
| bosch-professional.com | battery | 5 | 5 | 5 | 5 | PARTIAL 5 |
| anker.com | battery | 5 | 5 | 5 | 5 | PARTIAL 5 |
| rosebikes.de | battery | 5 | 5 | 5 | 5 | PARTIAL 5 |
| canyon.com | battery | 5 | 0 | 5 | 0 | UNVERIFIED 5 |
| kalkhoff-bikes.com | battery | 5 | 4 | 4 | 4 | CONFLICT 4, UNVERIFIED 1 (B22 429) |
| **Total** | | **50** | **34** | **49** | **19** | PARTIAL 26, CONFLICT 8, UNVERIFIED 16 |

## 4. What the extraction found

- JSON-LD `Product` present on 44/50 pages (B22 0, grundstoff F16–F20 no JSON-LD), JSON-LD `Offer` with price or availability on 43/50.
- Product identity (`name` + `image`): 43 from JSON-LD, 6 from OpenGraph fallback, 0 missing on assessable pages.
- GTIN: all 34 present are check-digit valid. Sources: 19 JSON-LD `gtin`, 10 JSON-LD `gtin13`, 5 meta `itemprop="gtin13"` (grundstoff). No GS1 Digital Link (`id.gs1.org/01/...`) appeared anywhere in the 50 saved pages (0/50).
- Manufacturer name: 39 via JSON-LD `brand.name` (brand counts as trade mark per frozen rule), 5 via JSON-LD `manufacturer.name` (Bosch B01–B05), 5 from labelled text (`Hersteller:` on Rosebikes B11–B15). Missing on 5 (grundstoff F16–F20: no JSON-LD, only prose mentions "Der Hersteller …" which is not the frozen labelled field).
- Manufacturer address: present on 9 via labelled `Hersteller:` block contact e-mail or URL (B02–B05 `kontakt@bosch.de`; B11–B15 `www.shimano.com` / `www.garmin.com` / `www.bosch-ebike.com`); missing on 40.
- Manufacturer country detected on 5: DE 2 (B13, B14), JP 2 (B11, B15), US 1 (B12). EU responsible person required on 3 (B11, B12, B15), present on 3 via labelled `Verantwortlicher:` line; not assessable on the other 47 records (country not detected or EU). No record is missing `euResponsiblePerson` when required.
- Safety information: **0/49** assessable pages had substantive labelled safety text. The only matches were generic pointers or navigation: Bosch B02–B05 "Bitte entnehmen Sie die Warn- und Sicherheitshinweise der Betriebsanleitung", Rosebikes B11–B15 "Gefahren- und Sicherheitshinweise beachten." plus a footer link, Kalkhoff B21/B25 "Sicherheitshinweise zum Produkt Download safety instructions". These are not safety text and were not counted (frozen rule: generic notices do not count). No JSON-LD safety field, no `GPSR` safety block, no `Sicherheitshinweis:` label with content.
- Recall: 0 recall notices. Anker B06–B10 have a footer navigation link "Product Recalls" (probe flagged it as false positive in the second pass; not counted).
- DPP / battery-passport: 0 links or labels on any of 50 pages. Anker's footer link to `passport.anker.com` is an order portal (host name only, path `/eu-en/search-orders`), not a DPP link; excluded by the frozen URL-path rule.
- Battery field set (≥3 of GTIN, manufacturer, chemistry, capacity/weight, recycled content or carbon footprint, safety notes): 19/25. All 19 came from GTIN + manufacturer + capacity/weight (mAh or Wh) and on 14 of those also chemistry (Li-Ion). Canyon e-bikes (B16–B20) reached only 2 (manufacturer + capacity/weight; no GTIN in structured data and no chemistry label found). B22 had 0 fields (HTTP 429). Recycled content / carbon footprint was not found on any battery page; safety notes 0/25.
- Signed authority / licence record: 0 candidates. No `application/vc+ld+json`, no verifiable credential, no proof/cryptosuite, no JWS.
- States: 26 `PARTIAL` (valid identity, at least one GPSR field missing or battery DPP missing), 8 `CONFLICT` (variant-level GTINs in one page's JSON-LD: Vaude F06, F07, F09, F10 and Kalkhoff B21, B23, B24, B25; 2–33 distinct valid GTINs per page), 16 `UNVERIFIED` (15 identity missing: Skechers 5, Camper 5, Canyon 5; plus B22 HTTP 429).
- Identity misses are rule-bound, not scraping failures: Skechers pages expose `sku`/`mpn` only; Camper exposes size-level `ean` values in page script data but no GTIN in JSON-LD `Product`/`Offer`; Canyon exposes `sku` only; none had a meta `gtin13`/`product:retailer_item_id`. The frozen rule counts only JSON-LD Product/Offer GTIN fields and the two meta fields.

## 5. Honest limits

- G3 is not measured. A 24 h re-fetch cannot finish in this round. `recheck.sh` runs the same `fetch.mjs` and `extract.mjs` on the same 50 URLs on/after 2026-12-18T09:07:16Z, writes `recheck-<date>.json`, and `compare.mjs` scores G3 against `run.json`. Until then overall Gate B is **PENDING**.
- Second pass was the same operator (AI re-reading the saved raw HTML with an independent probe script and manual checks), not an independent human. G2 confirmation covers the 10 seeded records only; the other 40 are single-pass extraction.
- One page (B22) is a live 429; its 0 fields lower no gate below threshold but it is a real dropout kept in the denominator.
- The sample frame is 10 large brand webshops that allow the test user agent; marketplaces and bot-blocked shops are outside the frame. Footwear/apparel includes a few apparel accessories picked from the Vaude/Camper product sitemaps (F06 towel, F08 trouser clip, F10 beanie, F25 socks).
- HTML is static server response; fields rendered only client-side after JavaScript execution are not counted.
- G4 passes on the `batteryFieldSet` branch (19/25). The DPP / battery-passport link branch is **0/25**: no battery page had a DPP link or label at all. The result plan states this plainly so the pass is not read as evidence that DPP links are live.
- CONFLICT states (8) are a valid frozen state, not an overclaim; they carry `authority_record_missing` like every other row. They are mostly an artefact of variant-level GTINs inside a single `ProductGroup` JSON-LD block and are a rule-design finding for the candidate.

## 6. Reproduce / re-check

```sh
# from research/ptp-field/2026-12-17
node score.mjs run.json score.json              # rebuild counts from run.json
node review.mjs run.json raw-html review-packet.json   # seeded second-pass packet (seed 20261217)
bash recheck.sh 2026-12-18                      # next run: same fetch + extract + compare (needs >=24 h after 2026-12-17T09:07:16Z)
```

- `select.mjs` / `selection-log.json`: sample selection record (sitemaps, filters, availability checks).
- `lib.mjs`: extraction, state and threshold rules; `fetch.mjs`, `extract.mjs`, `score.mjs`, `review.mjs`, `compare.mjs`: run pipeline. All operate on saved raw HTML; no network is used to decide a field.
- File hashes of this run: `run.json` `f4604e6188900207f5bdfcfd0e9ffdbf6363d4ce821ae19c1ca49b2f74ad7749`, `fetch-meta.json` `cf023919d6b79c259164d611c852f91d4f92f9f6fdc5bad7ab124196d9634dca`, `score.json` `8a87bcbd972230e010dcc8d86b9865a85396a62cac7adeca8606b8490b3cf603` (recomputed after the final extraction fixes; hashes are of the files committed in the evidence commit).
