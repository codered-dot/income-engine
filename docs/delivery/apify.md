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
