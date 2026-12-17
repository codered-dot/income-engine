# PTP/1 Gate B — field test result (first fetch; G3 pending)

- Date: 2026-12-17 (UTC)
- Candidate: **Product Truth Profile** (working code `PTP/1`, not for public use — see `plans/PTP-1-VALIDATION-KIT.md` §A)
- Gate B spec: `plans/PTP-1-VALIDATION-KIT.md` §C and §D
- Pre-registration (frozen before data): `research/ptp-field/2026-12-17/preregistration.md`, commit `fd64b120e3a42775ab830803748c29b94ffe820d`
- Sample (frozen before scoring): `research/ptp-field/2026-12-17/sample.json`, commit `91cbb6537f831e1e2e81c85aaf6b63e816f34173`
- Run evidence: `research/ptp-field/2026-12-17/` (`run.json`, `fetch-meta.json`, `raw-html/`, `summary.md`, `review.md`, `review-packet.json`, `score.json`), committed in `e6e18fdbb6dae675e95c12cd61b3984463523d3a`
- Status: **first fetch and scoring done; G3 (24 h re-fetch) PENDING.** No product, spec, domain, account, spend, publish, cold email; no change to `/hire/`, dev.to posts or MandateScope.

## 1. Threshold table (frozen thresholds, unchanged)

| Gate | Frozen measure | PASS / MARGINAL / FAIL | Measured | Result |
| --- | --- | --- | --- | --- |
| G1 identity | Product offers with a GTIN with valid check digit, or a GS1 Digital Link, in page or JSON-LD | ≥30/50 · 20–29 · <20 | **34/50**: 34 valid GTINs (19 JSON-LD `gtin`, 10 JSON-LD `gtin13`, 5 meta `gtin13`), 0 GS1 Digital Links, 0 invalid check digits | **PASS** |
| G2 gap is real | Records with at least one missing GPSR Art. 19 field (or missing EU responsible person where the manufacturer is outside the EU), confirmed by the second reviewer | ≥25/50 · 15–24 · <15 | **49/50**: 49 of 49 assessable records have a gap (missing `safetyInformation` 49, `manufacturerAddress` 40, `manufacturerName` 5; EU responsible person required on 3, present on 3). B22 (HTTP 429, 0 fields) stays in the denominator and is not counted as a confirmed gap. Second pass (seed 20261217, 10 records): 9/9 assessable confirmed with gap, 0 disagreements | **PASS** |
| G3 determinism | Same state and reason codes on a repeat fetch 24 h later | ≥45/50 · 40–44 · <40 | **not measured**: first fetch 2026-12-17T09:07:16Z–09:08:50Z; re-fetch allowed from 2026-12-18T09:07:16Z via `research/ptp-field/2026-12-17/recheck.sh` | **PENDING** |
| G4 battery wedge | Battery products with a resolvable DPP / battery-passport link or official field set | ≥3/25 · 1–2 · 0 | **19/25** via `batteryFieldSet` (≥3 of 6 battery fields). DPP / battery-passport link: **0/25** present, **0/25** resolvable | **PASS** (DPP-link branch 0/25; see §3) |
| G5 no overclaim | Every state on public data is `PARTIAL` or `UNVERIFIED` with a "no signed authority record" reason; no `VERIFIED`; no "authentic" wording | PASS if true · — · any `VERIFIED` or unit-authenticity wording | **PASS**: 0 `VERIFIED`; 50/50 rows carry `authority_record_missing`; 0 signed authority records; 0 "authentic" wording in generated output. States: 26 `PARTIAL`, 8 `CONFLICT`, 16 `UNVERIFIED` | **PASS** |

**Overall Gate B: PENDING — not passed and not failed.** G1, G2, G4 and G5 pass on frozen rules. G3 cannot finish this round (needs a re-fetch at least 24 h after the first fetch). Per the frozen scoring rule (`preregistration.md` §6), a pending G3 with no gate FAIL gives **PENDING**, not PASS. Gate B is not a PASS today.

## 2. Run in one paragraph

50 public product pages (25 footwear/apparel, 25 battery; 5 shops per category, 5 pages each) were selected from shop product sitemaps and committed before scoring. The first fetch ran 2026-12-17T09:07:16Z–09:08:50Z with the declared test user agent, robots.txt checked per host (all 10 hosts HTTP 200, all pages allowed), 1.1 s between requests. 49 pages returned HTTP 200 HTML; B22 (`kalkhoff-bikes.com/de_de/endeavour-l-season`) returned HTTP 429 and stays in the denominator with 0 fields. Raw HTML (gzip), per-record metadata, SHA-256 and per-field evidence snippets are on main under `research/ptp-field/2026-12-17/`. Second pass over 10 seeded records confirmed fields and states 10/10. Limits: same-operator second pass (AI re-reading raw HTML, not an independent human); one live 429; static HTML only; identity limited to the frozen JSON-LD/meta GTIN sources; 10 large brand webshops that allow the test UA (bot-blocked shops and marketplaces are outside the frame).

## 3. What the data says

- **Identity is machine-checkable on a majority, from JSON-LD GTINs only.** 34/50 carry a valid GTIN in JSON-LD `Product`/`Offer` or meta `gtin13`; 0/50 use a GS1 Digital Link. Misses: Skechers 5 (`sku`/`mpn` only), Camper 5 (size-level `ean` exists only in page script data, not in JSON-LD Product/Offer), Canyon 5 (`sku` only), B22 1 (HTTP 429).
- **The GPSR gap is real and almost universal on this sample.** Every assessable page (49/49) misses at least one Art. 19 field. Safety information is missing on all 49: the only matches were generic pointers ("Bitte entnehmen Sie die Warn- und Sicherheitshinweise der Betriebsanleitung", "Gefahren- und Sicherheitshinweise beachten.", "Sicherheitshinweise zum Produkt Download"), which the frozen rule does not count as safety text. Manufacturer postal/electronic address is missing on 40; manufacturer name on 5 (grundstoff, no structured brand and no `Hersteller:` label). The 3 records with a manufacturer outside the EU (JP 2, US 1) all name a responsible person.
- **No DPP / battery-passport link exists on any of the 25 battery pages** (0/25 present, 0/25 resolvable). The battery pages are mostly e-bikes, e-bike batteries, power-tool packs and power banks; none carries a DPP/passport link or label. G4 passes only through the `batteryFieldSet` branch: 19/25 pages show ≥3 battery fields (GTIN, manufacturer, capacity/weight, and chemistry on 14). Recycled content, carbon footprint and safety notes appeared on 0/25. The "DPP link" wedge is therefore **not** observed today.
- **No signed authority record exists on any public page** (expected 0), so no `VERIFIED` state was produced. All 50 rows carry `authority_record_missing`; states are 26 `PARTIAL`, 16 `UNVERIFIED`, 8 `CONFLICT`.
- **Variant GTINs trigger `CONFLICT` on 8 pages** (Vaude 4, Kalkhoff 4): their JSON-LD `ProductGroup` lists 2–33 distinct valid GTINs in `hasVariant`. The frozen rule ("two different valid GTINs in structured data") produces `CONFLICT` on the whole page. This is a rule-design finding: a product-group page is not a single offer, and PTP/1 would need a variant-level identity rule before its states are clean.
- **Second pass:** 10 records seeded (`20261217`): B09, B11, B22, B23, F03, F07, F09, F21, F24, F25. State and reason codes agreed 10/10; 0 corrections. Two probe flags (Anker footer "Product Recalls"; Rosebikes generic safety sentence) were read manually and confirmed as non-findings. `review.md` records each record. Same-operator limit stands.

## 4. What this means for PTP/1 go/no-go

- **Gate B is pending, not passed.** A 24 h re-fetch cannot finish now. Next run runs `bash research/ptp-field/2026-12-17/recheck.sh 2026-12-18` on/after 2026-12-18T09:07:16Z, commits `recheck-<date>.json` + `compare-<date>.json` + the recheck raw HTML, and records G3 here: ≥45/50 identical = PASS (overall Gate B PASS if unchanged); 40–44 = MARGINAL; <40 = **Gate B FAIL**.
- **If G3 fails (<40/50):** Gate B fails on determinism. Under kit §D any FAIL = NO-GO or PIVOT. That kills the claim that a deterministic verifier can produce stable states and reason codes from live product pages, and the candidate cannot go forward on this evidence in its current form.
- **Even if G3 passes, PTP/1 is not GO today.** Per kit §D, GO requires all six gates PASS and Master's written decision. Gates A (trademark search, cleared short code), C (10 interviews with warm intros, ≥3 B2), D (paid legal memo), E (≥3 written partner commitments) and F (dated standards re-check) are still open and need Master. No spec, code, domain, page or sale is allowed before those.
- **What the field data changes in the pitch:** the identity + GPSR-gap core is real and measurable from public pages (G1 34/50, G2 49/50, 0 signed records), but (a) the "battery DPP link" wedge is not supported by observed links (0/25) — the battery wedge would rest on missing battery field data, not on live DPP links; (b) safety information is absent everywhere in this sample, so the gap is about missing seller data rather than unreadable structured safety data; (c) variant-level GTINs need a rule fix; (d) identity rests on JSON-LD/meta GTIN, not GS1 Digital Link. If the next run confirms G3, Master gets a Gate B PASS with these four caveats attached, not a clean six-gate GO.

## 5. Files and hashes

- `research/ptp-field/2026-12-17/preregistration.md` — frozen thresholds and rules; commit `fd64b120e3a42775ab830803748c29b94ffe820d`; sha256 `d9917257c3f07bbd0cc8d8cfb8463cb3179fe58c11f624a47fc26d05aec71146`.
- `research/ptp-field/2026-12-17/sample.json`, `selection-log.json`, `select.mjs` — sample selection; commit `91cbb6537f831e1e2e81c85aaf6b63e816f34173`; `sample.json` sha256 `4ef092ec9b1033843e7fb3b2110328de8c157b688bd517685e1a7df2cdea5e2d`.
- `research/ptp-field/2026-12-17/{fetch,extract,score,review,compare}.mjs`, `lib.mjs`, `recheck.sh` — pipeline; `fetch-meta.json` (URL, final URL, fetched-at, HTTP status, bytes, SHA-256, robots decision), `raw-html/<id>.html.gz` + `raw-html/robots/*.txt` (raw evidence), `run.json` (50 rows with fields, evidence snippets, states, reasons), `score.json`, `review-packet.json`, `summary.md`, `review.md` — evidence commit `e6e18fdbb6dae675e95c12cd61b3984463523d3a`.
- Hashes: `run.json` `f4604e6188900207f5bdfcfd0e9ffdbf6363d4ce821ae19c1ca49b2f74ad7749`; `fetch-meta.json` `cf023919d6b79c259164d611c852f91d4f92f9f6fdc5bad7ab124196d9634dca`; `score.json` `8a87bcbd972230e010dcc8d86b9865a85396a62cac7adeca8606b8490b3cf603`.
- Result plan: this file.
- Re-check commands: `cd research/ptp-field/2026-12-17 && node score.mjs run.json score.json`; `bash recheck.sh 2026-12-18` (from 2026-12-18T09:07:16Z).
