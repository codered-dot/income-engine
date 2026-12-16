# Delivery playbook: AI-readiness / GEO audit

Fixed-scope service. One public site, up to 10 pages, delivered within 24 hours of the pages being reachable.

- List price: **€149 / $149** (EUR/USD 1:1). Floors and add-ons live in `freelance/agent/config/services.mjs`.
- Add-ons: schema / JSON-LD setup +€149 / $149 (1 extra day); extra pages +€90 / $90 per block up to 25 pages (1 extra day); rush +€50 / $50 (same day when capacity allows).
- Deliverable: scored PDF report, the same report in Markdown, machine-readable JSON, finished `llms.txt`, exact `robots.txt` lines and an ordered fix list.
- Proof to cite: `https://pomf2.lain.la/f/rl8fr74l.pdf` (real ten-page run on www.netlify.com, 91.4/100).

## What it is and what it is not

The script runs 11 checks in 6 parts that add to 100 points. Every check prints the evidence it used: the saved page, file or recorded header. Six parts: crawler access, llms.txt, agent interfaces, sitemap, structured data, and the page and its delivery.

It is a snapshot audit of saved public HTML and files. It is **not** a ranking report, a traffic forecast or a promise that an AI product will cite the site. Say that in the offer and in the handover.

## When to accept

- The buyer has a public website with 1 to 10 pages and wants to know what AI crawlers and assistants can read.
- The buyer asks for a scored PDF, `llms.txt`, `robots.txt` lines and a fix list.
- The buyer can send the site URL and confirm the page list (or a sitemap).

## When to refuse or re-quote

- More than 10 pages: quote the extra-page add-on first; the script stops at 10 pages.
- Login-only, private or staged pages: out of scope.
- The buyer wants a guarantee of rankings, traffic or AI citations: refuse that promise; offer the measured audit only.
- The buyer wants theme migration, local citations, link building, monthly content or WordPress remediation: those are outside this service. Refuse or quote separately only if you choose to add that service.
- The site is unreachable: stop and tell the buyer; the 24-hour clock starts when the pages are reachable.

## Customer input

Create a work folder per customer, for example `work/acme/`. Save public files exactly as served; do not edit the HTML before measuring.

```bash
mkdir -p work/acme/pages
BASE="https://acme.example"
curl -sL "$BASE/" -o work/acme/pages/home.html
curl -sL "$BASE/services/" -o work/acme/pages/services.html
curl -sL "$BASE/robots.txt" -o work/acme/robots.txt
curl -sL "$BASE/sitemap.xml" -o work/acme/sitemap.xml
curl -sL "$BASE/llms.txt" -o work/acme/llms.txt   # 404 is a real finding; keep the empty file or omit
curl -sSI -H "Accept: text/markdown" "$BASE/" | sed -n '1,20p'   # record content-type
curl -sSI "$BASE/" | sed -n '1,30p'                               # record response headers
```

Fill `work/acme/input.json` using the shape of `delivery/audit/sample/input.json`:

- `auditDate`: date of the snapshot, `YYYY-MM-DD`.
- `business.name`, optional `business.contact`.
- `site.url`, `site.robots`, `site.sitemap`, optional `site.llms` (paths relative to `input.json`; leave out a file or point to a missing path if it is not published).
- `site.markdownNegotiation`: `true` only when an `Accept: text/markdown` request returned Markdown; otherwise `false`.
- `site.headers`: lowercase response header names and values from `curl -sSI` (use a representative HTML page).
- `pages`: array of `{ "url", "html", "title" }`; `html` is the saved snapshot path. Maximum 10 pages.

Do not include cookies, tokens, private URLs or pages behind a login.

## Run the script

Node 20 or newer, no npm install needed. The script imports the existing dependency-free PDF writer at `blog/scripts/audit-pdf.mjs`.

```bash
node delivery/audit/audit.mjs work/acme/input.json work/acme/out
```

The command writes:

- `work/acme/out/report.pdf` — the scored PDF report.
- `work/acme/out/report.md` — the same evidence and fix list in Markdown.
- `work/acme/out/report.json` — the machine-readable report.

Exit code 0 means all 11 checks ran and the weights add to 100. A validation error exits 1 with a reason.

Run the checked sample end to end:

```bash
node delivery/audit/audit.mjs delivery/audit/sample/input.json delivery/audit/sample-output
```

Sample input is the fictional Northwind Dental Studio (`delivery/audit/sample/`). Committed sample output: `delivery/audit/sample-output/report.pdf` and `report.md` (2 pages, score 55.5/100, Grade C); the script also writes `report.json` in the output folder.

## Work checklist

1. Confirm scope, price, page count and the fixed delivery time in the platform chat before starting.
2. Capture every page and file as shown above. Check HTTP status for each capture (a 404 for `llms.txt` is a finding, not an error in the script).
3. Fill `input.json` and check that every listed URL is on the buyer's domain.
4. Run the script. Read every check row in `report.md` against the saved snapshot.
5. Confirm the fix list is in descending lost-point order and names only real gaps.
6. Read the PDF once: score, site URL, page count, date, every check and the limits line.
7. Deliver `report.pdf`, `report.md`, `report.json` (or the buyer's requested subset) with the handover message below.

## Quality checks before sending

- Score equals the sum of the 11 check scores; maximum is 100.
- Every fail or partial check has a concrete fix, not generic advice.
- Every pass has evidence in the saved files.
- `pagesMeasured` matches the URLs actually captured.
- The report says no ranking, traffic or AI citation is promised.
- No login data, cookies, private URLs or invented measurements appear in any output.
- PDF opens and shows the right customer name and site.

## Handover message

> Hi [Name], your audit for [site] is attached: the PDF, the same report as Markdown and the JSON. It scored [score]/100 across [n] pages on [date]. The first fixes in order are: [first three fixes]. The limits are in the report: this is a snapshot of saved public pages, not a ranking report, and I do not promise AI citations. Put `llms.txt` at the site root and add the `robots.txt` lines from the report. I will re-check the same [n] pages within 7 days at no extra charge. Reply here if any saved file looks wrong — I will fix a capture mistake first.

## Revision and close

- One in-scope revision round for capture mistakes or a changed page within 24 hours of delivery; new pages or new scope get a separate quote.
- Ask for a review once after the buyer accepts; never gate a review or pay for it.
- Re-run the audit for the three most important pages 7 days after delivery and send the new score and remaining gaps.
- Keep the buyer's snapshots and outputs in the work folder; never commit customer data to this public repo without permission.

## Refusal lines

- "I cannot promise a ranking or an AI citation. I can measure what the site exposes and give you the exact fixes."
- "That request is outside the audit scope. I can quote it separately or stop here."
- "This covers one site of up to 10 pages; the extra-page add-on is [price]."

## Preisuntergrenze (Deutsch)

- **Festpreis:** 149 € / 149 $ für ein öffentliches Website-Audit mit bis zu 10 Seiten (EUR/USD 1:1, vor Plattformgebühren).
- **Zusätze:** Schema/JSON-LD +149 € / 149 $; je weitere Seitenblock bis 25 Seiten +90 € / 90 $; Eilzuschlag +50 € / 50 $.
- **Lieferung:** 24 Stunden, sobald die Seiten erreichbar sind.
- **Nicht versprochen:** Rankings, Traffic oder KI-Zitate.

## Three tiers (scope, steps, time)

Prices are in EUR at list rates. Quotes use the listing currency: GBP on PeoplePerHour, EUR for freelancermap and German jobs, USD on Freelancer. The agent picks the highest tier the stated budget supports and never quotes above that budget. Euro values are stored in the digest for reporting.

### Small fixed job — €149 (24 hours)
- **Scope:** One public site, up to 10 pages: scored report, finished llms.txt, exact robots.txt lines and an ordered fix list. No wording changes, no ranking guarantee and no paid tools.
- **Steps:**
  1. Confirm the fixed scope, inputs and price in writing in the platform chat.
  2. Complete the small scope using the main playbook steps in this document.
  3. Check the result against the quality checks and send the handover with one revision offer.
- **Time:** 24 hours after the agreed inputs are ready.

### Middle package — €299 (3 days)
- **Scope:** One public site, up to 10 pages: scored report, finished llms.txt, exact robots.txt lines and an ordered fix list. No wording changes, no ranking guarantee and no paid tools. Plus the priority fixes from the audit plus a re-check of the changed pages.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the small scope plus the priority fixes from the audit plus a re-check of the changed pages.
  3. Test each deliverable, record the evidence, and send one handover with an included revision round.
- **Time:** 3 days after the agreed inputs are ready.

### High package — €499 (5 days)
- **Scope:** One public site, up to 10 pages: scored report, finished llms.txt, exact robots.txt lines and an ordered fix list. No wording changes, no ranking guarantee and no paid tools. Plus the priority fixes from the audit plus a re-check of the changed pages. Plus the audit, the fixes and 30 days of monitoring with a re-check of the key pages.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the middle scope plus the audit, the fixes and 30 days of monitoring with a re-check of the key pages.
  3. Run the 30-day monitoring or second-language check, record the result, and send the final handover.
- **Time:** 5 days after the agreed inputs are ready; the 30-day monitoring or follow-up window starts at delivery.
## Upsell line

- Small: “The next tier is the Middle package: it delivers the priority fixes from the audit plus a re-check of the changed pages.”
- Middle: “The next tier is the High package: it delivers the audit, the fixes and 30 days of monitoring with a re-check of the key pages.”
- High: “The next tier is the Retainer package: it delivers the same scope and monitoring for one site each month.”

Each draft ends with the neutral sentence that names the next tier by what it delivers. No pressure language.

