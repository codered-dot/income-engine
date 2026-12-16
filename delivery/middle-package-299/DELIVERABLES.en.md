# What the client receives — Middle package, €299, 3 days

One public site, up to 10 pages. Delivery is 3 days after the agreed inputs are ready. The package includes one revision round.

> Snapshot audit of saved public files. No ranking, traffic or AI citation is promised.

## Package contents, file by file

### 1. `handover.en.md` (and `handover.de.md`)

The cover note for the delivery. It names the site, snapshot date, score and grade, lists the measured pages, summarises the priority fixes, states the next steps and repeats the scope limits. One version in English, one in German.

### 2. `report.pdf`

The client-facing report. It is laid out automatically in this order: cover and score panel, all checks with their evidence, ordered fix list, limits. In the sample it renders as a **2-page A4 PDF**. A larger site can run to more pages; the PDF paginates automatically.

### 3. `report.md`

The same report in Markdown. Use it to paste results into a ticket, a CMS note or a project document. It has the same score, checks, evidence, fix list, measured pages and limits as the PDF.

### 4. `report.json`

Machine-readable results for the client's developer or later re-check. It contains the business name and site, audit date, generation time, `pagesMeasured`, `score`, `grade`, `maxScore`, `pointsLost`, the eleven `checks` with part, title, score, status, evidence and fix, the ordered `fixOrder`, the `limits` and the method line.

### 5. `llms.txt`

A finished text file for the measured pages, ready to publish at `/llms.txt`. It has:

- an H1 site name;
- a one-line blockquote summary;
- a `## Pages` section with one linked entry per measured page;
- a `## Sitemap` link when the snapshot has a sitemap;
- a short note that llms.txt is a convention and does not guarantee citations.

Review it with the client before publishing; it is generated from the saved snapshot and contains no private pages.

### 6. `robots-lines.txt`

Exact `robots.txt` lines for the four AI crawlers checked by the audit (`GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`) and the `Sitemap:` line. If the snapshot already allows all four crawlers and has a sitemap line, the file says so and tells the client to keep the existing line: no change is needed. If a crawler is blocked or not explicitly allowed, the file contains the exact `User-agent` and `Allow: /` lines to add.

### 7. `fix-checklist.md`

The ordered priority-fix checklist for the Middle package. Every item shows the check title, the points lost, the exact change, where it applies and the re-check step. It also has tick boxes for publishing and a re-check record (changed URLs received, fresh snapshot saved, before/after score). The Middle package includes the priority fixes from the audit and one re-check of the changed pages.

### Not delivered as client files

The saved snapshot (`input.json`, `pages/`, `robots.txt`, `sitemap.xml`, existing `llms.txt`, recorded header files) stays in our work folder as evidence. The client gets the seven deliverables above. Raw scrapes are not sent unless the client asks for them.

## Sample from a real audited site — page by page

The committed sample is a real public snapshot of `https://www.netlify.com/` captured on **2026-12-16** for this kit. It is not a paying client and nothing was uploaded to Netlify. Files are in `sample-netlify/out/`.

| Measured page | URL | Title in the saved snapshot |
| --- | --- | --- |
| Home | `https://www.netlify.com/` | Where apps come to life \| Netlify |
| About | `https://www.netlify.com/about/` | About Netlify |
| Pricing | `https://www.netlify.com/pricing/` | Pricing and Plans \| Netlify |

### Sample result

- **Score:** 90/100 (Grade A), points lost: 10.
- **Pages measured:** 3 public pages.
- **Checks:** 9 pass, 1 partial, 1 fail out of 11 checks that add to 100.
- **Partial:** machine interfaces are linked, 5/10 — OpenAPI link not found; RSS/Atom feed found.
- **Fail:** basic browser security headers, 0/5 — none of the four checked headers were recorded. The evidence is in `sample-netlify/headers-home.txt` and `sample-netlify/headers-md.txt`; HSTS and Permissions-Policy were recorded, but the audit checks for Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy and X-Frame-Options.
- **Ordered fix list:** (1) link machine interfaces (-5 points); (2) send the four browser security headers (-5 points).
- **`llms.txt`:** the live site already has an `llms.txt` with 27 links and passes 10/10. The file in `sample-netlify/out/llms.txt` is a proposed three-page sample deliverable, not a replacement to upload.
- **`robots-lines.txt`:** all four measured AI crawlers are already allowed by the live robots.txt; the existing sitemap line points to `https://www.netlify.com/sitemap-index.xml`.
- **`report.pdf`:** 2 pages.

### Page 1 of the delivered package: report

The PDF opens with the title, site URL, snapshot date and the score panel (`90 / 100`, `Grade A`), followed by the method line and the checks table with evidence.

### Page 2 of the delivered package: findings and next steps

The rest of the checks, the ordered fix list and the limits follow. The client can act on the two fixes in order and send the changed URLs for the included re-check.

### What the client does next

1. Publish `llms.txt` at `/llms.txt` and apply the lines in `robots-lines.txt` if it lists a change.
2. Work through `fix-checklist.md` in order, or give written access if agreed.
3. Send the changed URLs for the included re-check.
4. Receive the updated report and the before/after score.

Out of scope: wording changes, theme migration, link building, paid ads, paid tools, private or login-only pages, and guarantees for rankings, traffic or AI citations. One public site, up to 10 pages. Delivery: 3 days after the agreed inputs are ready.
