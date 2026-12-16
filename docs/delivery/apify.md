# Delivery playbook: Apify public-data collection

- **Service id:** `apify`
- **Floor:** €199 (one public source, up to 500 rows)
- **Add-on:** €100 for a larger agreed dataset
- **Delivery:** 3 days after the sample URL is confirmed
- **Scope note:** One public site or search listing, up to 500 rows: small Actor, one sample run, CSV/Excel export with dedupe and a short run report. Public data only. No login, CAPTCHA bypass, private data or personal email collection.

## Before work

1. Confirm one sample public URL, the exact columns and the row cap.
2. Check the site terms, robots.txt and whether the data is public business information.
3. Reject jobs that ask for email addresses, phone lists, private profiles or login-only pages. Do not accept a whole-country “complete database” scrape inside this floor.

## Do

1. Use an existing public Actor where it fits. Otherwise build a small Actor with one parser and one dataset schema.
2. Run it on a small public sample. Check missing fields, duplicates, stale records and wrong-row merges.
3. Cap the run at the agreed row limit. Keep the run log.

## Deliver

- Actor/config or run instructions, CSV/JSON dataset, Excel copy when asked.
- Short run report: source URL, run date, row count, fields, dedupe rule and known gaps.
- State clearly that the client must respect the source site's terms on future runs.

## Limits

- No bypass of logins, paywalls, CAPTCHAs or rate limits.
- No guarantee of continuous uptime or that a site will not change its layout.
- Ongoing monthly refresh is a separate agreement, not part of the one-time floor.

## Preisuntergrenze (Deutsch)

- **Festpreis:** 199 € / 199 $ für eine öffentliche Quelle mit bis zu 500 Zeilen (EUR/USD 1:1, vor Plattformgebühren).
- **Zusatz:** +100 € / 100 $ für einen größeren, vorher vereinbarten Datensatz.
- **Lieferung:** 3 Tage nach Bestätigung der Beispiel-URL.
- **Nicht enthalten:** Logins, CAPTCHA-Umgehung, private Daten oder E-Mail-Sammlung; monatliche Aktualisierung ist ein eigener Auftrag.

## Three tiers (scope, steps, time)

Prices are in EUR at list rates. Quotes use the listing currency: GBP on PeoplePerHour, EUR for freelancermap and German jobs, USD on Freelancer. The agent picks the highest tier the stated budget supports and never quotes above that budget. Euro values are stored in the digest for reporting.

### Small fixed job — €199 (3 days)
- **Scope:** One public site or search listing, up to 500 rows: small Actor, one sample run, CSV/Excel export with dedupe and a short run report. Public data only; no login, CAPTCHA bypass or private personal data.
- **Steps:**
  1. Confirm the fixed scope, inputs and price in writing in the platform chat.
  2. Complete the small scope using the main playbook steps in this document.
  3. Check the result against the quality checks and send the handover with one revision offer.
- **Time:** 3 days after the agreed inputs are ready.

### Middle package — €299 (5 days)
- **Scope:** One public site or search listing, up to 500 rows: small Actor, one sample run, CSV/Excel export with dedupe and a short run report. Public data only; no login, CAPTCHA bypass or private personal data. Plus two Actors or up to 2,000 rows with dedupe, schedule notes and a run report.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the small scope plus two Actors or up to 2,000 rows with dedupe, schedule notes and a run report.
  3. Test each deliverable, record the evidence, and send one handover with an included revision round.
- **Time:** 5 days after the agreed inputs are ready.

### High package — €499 (7 days)
- **Scope:** One public site or search listing, up to 500 rows: small Actor, one sample run, CSV/Excel export with dedupe and a short run report. Public data only; no login, CAPTCHA bypass or private personal data. Plus two Actors or up to 2,000 rows with dedupe, schedule notes and a run report. Plus the Actor set plus 30 days of run monitoring and one schedule check.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the middle scope plus the Actor set plus 30 days of run monitoring and one schedule check.
  3. Run the 30-day monitoring or second-language check, record the result, and send the final handover.
- **Time:** 7 days after the agreed inputs are ready; the 30-day monitoring or follow-up window starts at delivery.
## Upsell line

- Small: “The next tier is the Middle package: it delivers two Actors or up to 2,000 rows with dedupe, schedule notes and a run report.”
- Middle: “The next tier is the High package: it delivers the Actor set plus 30 days of run monitoring and one schedule check.”
- High: “The next tier is the Retainer package: it delivers the same scope and monitoring for one site each month.”

Each draft ends with the neutral sentence that names the next tier by what it delivers. No pressure language.

