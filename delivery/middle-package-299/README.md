# Middle package — €299 AI-readiness / GEO audit delivery kit

Real delivery material for the **Middle package** of the `audit` service. One public site, up to 10 pages, delivered in **3 days** after the agreed inputs are ready. One public site, up to 10 pages: scored report, finished `llms.txt`, exact `robots.txt` lines and an ordered fix list. No wording changes, no ranking guarantee and no paid tools. Plus the priority fixes from the audit plus a re-check of the changed pages. One revision round is included.

This kit is reply-only material for people who contact us first. Do not use it for cold email, bulk outreach or product selling. Never publish the client's private data or put their pages behind a login into the sample.

## What is in this folder

| File | What it is |
| --- | --- |
| `README.md` | This overview and scope. |
| `run.mjs` | End-to-end runner: runs the audit script and writes every Middle-package deliverable. |
| `DELIVERABLES.en.md` / `DELIVERABLES.de.md` | What the client receives, page by page and file by file, in English and German. |
| `RUNBOOK.en.md` / `RUNBOOK.de.md` | Step-by-step runbook from intake to handover and re-check. |
| `REPLIES.en.md` / `REPLIES.de.md` | Reply-and-close draft set: first reply, questions, delivery, follow-up, polite no. |
| `sample-netlify/` | Real sample from `https://www.netlify.com/`, captured and audited on 2026-12-16. |
| `sample-netlify/input.json` + `robots.txt` + `llms.txt` + `headers-*.txt` | Saved public evidence used by the sample run. The raw HTML pages and full sitemap were captured for the run but are not stored in the repo; re-capture them with the runbook commands if you need to rerun this exact sample. |
| `sample-netlify/out/` | Rendered sample deliverables: `report.pdf`, `report.md`, `report.json`, `llms.txt`, `robots-lines.txt`, `fix-checklist.md`, `handover.en.md`, `handover.de.md`. |

## Quick start

```bash
node delivery/middle-package-299/run.mjs work/acme/input.json work/acme/out
```

The runner calls `delivery/audit/audit.mjs`, checks that it exits 0, then writes all eight deliverables into the output folder. It uses Node 20 or newer and no npm install.

Regenerate the committed sample:

```bash
node delivery/middle-package-299/run.mjs delivery/middle-package-299/sample-netlify/input.json delivery/middle-package-299/sample-netlify/out
```

## Exact scope and limits

- **Price:** €299 fixed price.
- **Delivery time:** 3 days after the agreed inputs are ready.
- **Site limit:** one public site, up to 10 pages.
- **Included:** scored PDF report, same report in Markdown, machine-readable JSON, finished `llms.txt`, exact `robots.txt` lines, ordered fix list, priority fixes from the audit and a re-check of the changed pages, plus one revision round.
- **Not included:** wording changes, theme migration, link building, local citations, paid ads, monthly content, paid tools, private or login-only pages, ranking/traffic/AI-citation guarantees, WordPress remediation or WCAG work.
- **Add-ons if agreed before the quote changes:** schema/JSON-LD setup +€149 (1 extra day); extra pages +€90 per block up to 25 pages (1 extra day); rush +€50 (same day when capacity allows).
- **Snapshot only:** this is an audit of saved public HTML, `robots.txt`, `sitemap.xml`, `llms.txt` and recorded headers. It is not a live ranking test and does not promise that an AI product will cite the site.

## Sample provenance

`sample-netlify/` is a real public site snapshot of `https://www.netlify.com/` captured on **2026-12-16** for this kit. It is not a paying client and no files were uploaded to Netlify. The sample audit measured **3 public pages** (`/`, `/about/`, `/pricing/`) and scored **90/100 (Grade A)**:

- pass: 9 checks (crawler access, existing llms.txt, MCP reference, Markdown negotiation, sitemap, structured data, semantic HTML, extractable content, direct answers);
- partial: machine interfaces linked, 5/10;
- fail: basic browser security headers, 0/5.

The result is consistent with the earlier ten-page public proof on the same domain (91.4/100, `https://pomf2.lain.la/f/rl8fr74l.pdf`). The `llms.txt` in `sample-netlify/out/` is a proposed file generated from the measured pages for the kit; the live site already has its own `llms.txt`, so do not upload the sample file to Netlify. The raw HTML pages and full sitemap from the capture are not committed (they are about 1.1 MB); the committed sample outputs are the rendered deliverables from that real run.

The sample does not include real client data. For a real client, keep their raw snapshot and private notes in `work/<client-date>/`, outside the public repository unless they expressly allow it.

## German and English

Use the English files for English-speaking clients and the German files for German-speaking clients. Both describe the same €299 Middle package scope and the same limits. The D05 German auto-reply is stored where the reply watcher reads it: `freelance/agent/replies/2026-12-16-D05.de.txt`.
