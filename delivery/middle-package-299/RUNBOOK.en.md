# Runbook — Middle package, €299, 3 days

Goal: turn a paid or confirmed inbound lead into a finished handover in hours, not days. One public site, up to 10 pages. The 3-day clock starts when the agreed inputs are ready. One revision round is included.

## 0. Before you accept

- The lead contacted us first. Do not use this runbook for cold email or product selling.
- Confirm the exact fit: AI-readiness / GEO audit of a public website, up to 10 pages, wants a scored report, `llms.txt`, `robots.txt` lines, ordered fix list, priority fixes and a re-check.
- Refuse or re-quote if the lead wants ranking, traffic or AI-citation guarantees, wording changes, theme migration, link building, paid ads, WordPress remediation, WCAG work, private/login-only pages, or more than 10 pages without the add-on.
- Quote **€299** for the Middle package, **3 days**, one public site, up to 10 pages, one revision round. Add-ons only if agreed in writing before starting: schema/JSON-LD +€149 (1 day), extra pages +€90 per block up to 25 pages (1 day), rush +€50 (same day when capacity allows).
- Get written go-ahead in the platform chat or email reply. Do not spend on tools or ads.

## 1. Intake and inputs

Ask for the inputs in one message (see `REPLIES.en.md`):

1. Site URL.
2. Page list (maximum 10 URLs) or sitemap URL.
3. Who publishes changes: client, developer, or written access/snippets.
4. Which AI crawlers or files matter to them, if they have a preference.
5. Any deadline or internal review date.

Start the delivery clock only when these inputs are ready. If the site is unreachable, stop and say so; the clock starts when the pages are reachable.

## 2. Capture the public snapshot

Create a work folder outside the public repo's committed sample area, for example `work/acme-2026-12-16/`. Save files exactly as served. Do not edit HTML before measuring.

```bash
mkdir -p work/acme-2026-12-16/pages
BASE="https://acme.example"
curl -sSL "$BASE/" -o work/acme-2026-12-16/pages/home.html
curl -sSL "$BASE/about/" -o work/acme-2026-12-16/pages/about.html
curl -sSL "$BASE/services/" -o work/acme-2026-12-16/pages/services.html
curl -sSL "$BASE/robots.txt" -o work/acme-2026-12-16/robots.txt
curl -sSL "$BASE/sitemap.xml" -o work/acme-2026-12-16/sitemap.xml
curl -sSL "$BASE/llms.txt" -o work/acme-2026-12-16/llms.txt
curl -sSI "$BASE/" | sed -n '1,40p' > work/acme-2026-12-16/headers-home.txt
curl -sSI -H "Accept: text/markdown" "$BASE/" | sed -n '1,40p' > work/acme-2026-12-16/headers-md.txt
```

- Keep `robots.txt` and `sitemap.xml` as served; a 404 is a real finding.
- Save up to 10 HTML pages. Record each page URL and its H1/title text.
- Do not save cookies, tokens, private URLs or pages behind a login.
- Check what `Accept: text/markdown` returned before setting `markdownNegotiation`: use `true` only if the response content type was `text/markdown` (or Markdown body was actually returned).

## 3. Build `input.json`

Copy the shape of `delivery/middle-package-299/sample-netlify/input.json`:

- `auditDate`: `YYYY-MM-DD`.
- `business.name`, optional `business.contact`.
- `site.url`, `site.robots`, `site.sitemap`, optional `site.llms` (relative paths to the saved files).
- `site.markdownNegotiation`: `true` or `false` from the recorded response.
- `site.headers`: lowercase response header names and values from `headers-home.txt` for one representative HTML page.
- `pages`: array of `{ "url", "html", "title" }`, maximum 10 entries; `html` is the saved page path relative to `input.json`.

## 4. Run the delivery runner

```bash
node delivery/middle-package-299/run.mjs work/acme-2026-12-16/input.json work/acme-2026-12-16/out
```

Node 20 or newer; no npm install. The runner calls `delivery/audit/audit.mjs` and writes:

1. `report.pdf`
2. `report.md`
3. `report.json`
4. `llms.txt`
5. `robots-lines.txt`
6. `fix-checklist.md`
7. `handover.en.md`
8. `handover.de.md`

A validation error exits non-zero with a reason. Fix the input or snapshot; do not hide the error.

## 5. Quality checks before delivery

Run these checks on the output folder:

```bash
node -e "const r=require('./work/acme-2026-12-16/out/report.json'); console.log({score:r.score,grade:r.grade,max:r.maxScore,lost:r.pointsLost,checks:r.checks.length,pages:r.pagesMeasured.length,fixes:r.fixOrder.length})"
grep -c '/Type /Page' work/acme-2026-12-16/out/report.pdf
sed -n '1,80p' work/acme-2026-12-16/out/llms.txt
cat work/acme-2026-12-16/out/robots-lines.txt
```

Check every item:

- `checks.length` is 11 and `maxScore` is 100.
- `score` equals the sum of check scores; `pointsLost` equals `100 - score`; grade matches the score.
- `pagesMeasured.length` is 1 to 10 and every URL/title matches the snapshot.
- Every check has evidence text; no placeholder or invented value.
- `report.pdf` is present and opens; its page count matches what the handover says.
- `report.md` and `report.json` show the same score, fixes and measured pages as the PDF.
- `llms.txt` has an H1, a `>` summary, at least two links and only public measured pages; the sitemap link matches the real sitemap URL in `robots.txt`/snapshot.
- `robots-lines.txt` matches the real robots state: either the exact missing blocks, or a clear statement that all four crawlers are already allowed and the existing sitemap line is kept.
- `fix-checklist.md` lists the same items, in the same order, as `report.json.fixOrder`.
- `handover.en.md` and `handover.de.md` show the correct site, date, score, page count, price (€299) and delivery time (3 days).
- No private data, client secrets or raw scrape are in the files you will send.

Run the committed sample once if you changed the runner:

```bash
node delivery/middle-package-299/run.mjs delivery/middle-package-299/sample-netlify/input.json delivery/middle-package-299/sample-netlify/out
```

## 6. Priority fixes and re-check (Middle package)

The Middle package includes priority fixes from the audit and a re-check of changed pages. Keep a baseline copy first:

```bash
cp work/acme-2026-12-16/out/report.json work/acme-2026-12-16/report-before.json
```

- Deliver the ready files: `llms.txt` (publish at `/llms.txt`), `robots-lines.txt`, and the exact fix descriptions in `fix-checklist.md`.
- For fixes in public files you can safely supply (llms.txt, robots lines, HTML link tags, response-header snippets), prepare the exact paste-ready change. Do not change wording, theme or copy. Do not turn a paid add-on (schema/JSON-LD setup, extra pages, rush) into free work.
- Where the change is inside a client CMS, hosting panel or server config the client controls, hand over the exact paste values and ask them to publish, unless access was agreed in writing.
- When the client sends the changed URLs, take a fresh snapshot of the changed pages and, where possible, the full page set. Run `run.mjs` again into `work/acme-2026-12-16/out-recheck`.
- Compare `report-before.json`, `out-recheck/report.json` and `fix-checklist.md`. Record before/after score, checks improved, and any remaining item.
- One revision round is included. If the client asks for work outside scope, quote a separate add-on or say no.

## 7. Deliver and close

- Send the handover message from `REPLIES.en.md` or `REPLIES.de.md` as a reply in the same platform chat or email thread.
- Attach the seven deliverables (`report.pdf`, `report.md`, `report.json`, `llms.txt`, `robots-lines.txt`, `fix-checklist.md`, `handover` in the client's language). Never promise rankings, traffic or AI citations.
- State clearly: publish `llms.txt`, apply `robots-lines.txt` if it lists a change, work through the checklist, then send the changed URLs for the included re-check.
- After the re-check, send the updated report with the before/after score and name any remaining items. Close the loop politely; no pressure.
- Keep the work folder and evidence for your records. Do not commit a real client's raw scrape or private data to the public repo unless the client expressly allows it.
- If the client wants more, name the next package or add-on neutrally; do not upsell before delivering the paid scope.

## Target timing

- Intake and snapshot: 20–30 minutes.
- Run and quality check: 10 minutes.
- Handover and priority-fix pack: 60–90 minutes.
- Delivery: same day when inputs are ready, comfortably inside the 3-day limit.
