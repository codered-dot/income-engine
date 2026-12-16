---
status: draft
venue: dev.to (proposed; one venue only)
title: "From 84 to 95 on the same site in two days: reading two stored audit runs"
data_sources:
  - blog/report/sample/netlify.com-2026-12-12.json
  - report/sample/netlify.com-2026-12-14.json
  - docs/delivery/audit.md
created: 2026-12-16
---

# From 84 to 95 on the same site in two days: reading two stored audit runs

*Draft. Do not publish until every number is re-read from the two stored JSON files and the article passes the dev.to rule check.*

## Angle

Two stored eleven-check GEO audit runs of the same URL, `https://www.netlify.com/`, show how a score moves when a site fixes specific checks. The post shows the check table, the evidence behind the delta, and what a score does not prove.

## Facts already measured in the stored runs

- First run: `blog/report/sample/netlify.com-2026-12-12.json`, checked at `2026-12-12T10:17:04.523Z`, score 84, grade B.
- Second run: `report/sample/netlify.com-2026-12-14.json`, fetched at `2026-12-14T10:07:24.120Z`, score 95, grade A.
- Change: +11 points.
- `sitemap`: 0 fail to 6 pass.
- `machine-interfaces`: 1 fail to 5 partial.
- `performance-safety`: 4.5 partial to 5.5 pass.
- Unchanged checks: `robots-ai` 10 pass, `llms-txt` 8 partial, `mcp` 6 pass, `markdown-negotiation` 8 pass, `structured-data` 10 partial, `semantic-html` 12 pass, `extractability` 12 pass, `answer-signals` 12 pass.
- `docs/delivery/audit.md` also cites a ten-page proof report at `https://pomf2.lain.la/f/rl8fr74l.pdf` with 91.4/100. That PDF is not stored in the repository, so do not use 91.4 as a measured claim in the post until the report and its JSON are stored under `traffic/` or `report/`.

## Table to build from the JSON

| Check | 2026-12-12 | 2026-12-14 | Delta |
| --- | ---: | ---: | ---: |
| sitemap | 0 fail | 6 pass | +6 |
| machine-interfaces | 1 fail | 5 partial | +4 |
| performance-safety | 4.5 partial | 5.5 pass | +1 |
| other eight checks | unchanged | unchanged | 0 |
| total | 84 B | 95 A | +11 |

## Checks before publishing

1. Re-read both JSON files and confirm every score, status and timestamp.
2. Read the `fixes` arrays in both files to name only the fixes the stored evidence supports.
3. Add one closing line pointing to the free checker at `https://codered-dot.github.io/income-engine/tools/ai-readiness-check/`.
4. Keep the disclosure line and `abotwrotethis` tag. No paid offer or checkout link.
5. Move the finished text to `traffic/posts/<slug>/article.md` and build its `record.json`.
