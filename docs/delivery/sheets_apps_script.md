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

## Three tiers (scope, steps, time)

Prices are in EUR at list rates. Quotes use the listing currency: GBP on PeoplePerHour, EUR for freelancermap and German jobs, USD on Freelancer. The agent picks the highest tier the stated budget supports and never quotes above that budget. Euro values are stored in the digest for reporting.

### Small fixed job — €149 (2 days)
- **Scope:** One existing spreadsheet or Apps Script project: reproduce the failure on a copy, fix up to two functions/triggers, test and deliver handover notes. No rebuild, data entry or Google account setting changes.
- **Steps:**
  1. Confirm the fixed scope, inputs and price in writing in the platform chat.
  2. Complete the small scope using the main playbook steps in this document.
  3. Check the result against the quality checks and send the handover with one revision offer.
- **Time:** 2 days after the agreed inputs are ready.

### Middle package — €299 (4 days)
- **Scope:** One existing spreadsheet or Apps Script project: reproduce the failure on a copy, fix up to two functions/triggers, test and deliver handover notes. No rebuild, data entry or Google account setting changes. Plus the repair plus two related automations or a second sheet template, tested on a copy.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the small scope plus the repair plus two related automations or a second sheet template, tested on a copy.
  3. Test each deliverable, record the evidence, and send one handover with an included revision round.
- **Time:** 4 days after the agreed inputs are ready.

### High package — €499 (6 days)
- **Scope:** One existing spreadsheet or Apps Script project: reproduce the failure on a copy, fix up to two functions/triggers, test and deliver handover notes. No rebuild, data entry or Google account setting changes. Plus the repair plus two related automations or a second sheet template, tested on a copy. Plus the repair, the extra automations and 30 days of trigger monitoring.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the middle scope plus the repair, the extra automations and 30 days of trigger monitoring.
  3. Run the 30-day monitoring or second-language check, record the result, and send the final handover.
- **Time:** 6 days after the agreed inputs are ready; the 30-day monitoring or follow-up window starts at delivery.
## Upsell line

- Small: “The next tier is the Middle package: it delivers the repair plus two related automations or a second sheet template, tested on a copy.”
- Middle: “The next tier is the High package: it delivers the repair, the extra automations and 30 days of trigger monitoring.”
- High: “The next tier is the Retainer package: it delivers the same scope and monitoring for one site each month.”

Each draft ends with the neutral sentence that names the next tier by what it delivers. No pressure language.

