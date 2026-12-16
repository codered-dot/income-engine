# Delivery playbook: Spreadsheet / Apps Script repair

- **Service id:** `sheets_apps_script`
- **Floor:** €149 (one existing spreadsheet or Apps Script project)
- **Add-on:** €150 for an existing multi-part system / CRM follow-up repair
- **Delivery:** 2–3 days after the test copy is available
- **Scope note:** One existing spreadsheet or Apps Script project. Reproduce the failure on a test copy, fix up to two functions or triggers, test the main path, and deliver short handover notes. No new system build, no bulk data entry, and no Google account setting changes.

## Before work

1. Get a copy of the sheet and script (or view access and a shared test copy). Never start on live customer data.
2. Confirm timezone, locale, installable triggers, external services and account quota limits.
3. Ask for the exact failing action, the error message and the last known working date.

## Do

1. Read the execution log before editing code. Reproduce the failure by hand.
2. Write down the cause in one sentence. If the fix is a rebuild, stop and re-quote.
3. Patch only on the copy. Check formula ranges, duplicate-row guards, trigger ownership and notification steps.
4. Test the happy path and two edge cases: empty row and repeated submission.

## Deliver

- Working copy, patch summary, test notes and trigger setup note.
- State what was changed and what was left alone.
- Never ask for or change the client's Google account password, recovery settings or sharing rules.

## Limits

- Do not promise that a third-party add-on or API will stay free.
- Do not promise recovery of deleted data unless the client has version history.
- Do not mix extra feature work into the agreed repair; quote it separately.

## Preisuntergrenze (Deutsch)

- **Festpreis:** 149 € / 149 $ für ein bestehendes Tabellen- oder Apps-Script-Projekt (EUR/USD 1:1, vor Plattformgebühren).
- **Zusatz:** +150 € / 150 $ für ein Prüf- und Reparaturpaket mit bestehendem System, CRM oder mehreren Formularen.
- **Lieferung:** 2 Tage, inklusive Testkopie, Tests und Übergabenotiz.
- **Nicht enthalten:** Neubau, Dateneingabe oder Änderungen an Google-Kontoeinstellungen.
