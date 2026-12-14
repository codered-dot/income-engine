# Demand check: the phrases our audit answers

Checked on 2026-12-14, for the two pages added on the same day. This file keeps
the evidence so the next person does not repeat the check.

## Method, and its limits

1. **Google Suggest**, queried live on 2026-12-14 through
   `suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=us`.
   A suggestion means people type the string. It is not a volume number.
2. **The public result page** for each phrase, read through a search index on the
   same day. "What ranks" below means what is in the result set and what kind of
   page each result is: vendor documentation, an agency page, a tool page, a
   listicle, or a big-brand blog.
3. **Search Console was not used.** It needs the property owner's account, and
   this work runs without one. The impressions the owner sees are not part of
   this table.

Limits: no keyword tool with absolute volume was reachable (Ahrefs, Semrush and
Google Ads Keyword Planner all need a login or a paid query). The result pages
were not read by loading google.com from this machine. Everything below is a
current snapshot, not a rank-tracker history.

## The six phrases

| # | Phrase | Google Suggest returns it | Page one, as it stands | Big brand or small site | Verdict |
| --- | --- | --- | --- | --- | --- |
| 1 | geo audit | yes, plus 9 variants (`geo audit tool`, `geo audit report`, `geo audit checklist`) | Listicles and directory pages: aimarketingconsensusindex.com, websiteaeogeochecker.com, geoaudittools.com, getjuniors.pro, comparenow.ai, ubapy.com. Two German agency directories. | Small sites. No vendor documentation, no mainstream SEO brand page in the set. | Open, but crowded with "best tools" listicles. Keep as a follow-up, not a first page. |
| 2 | ai search audit | yes, plus `ai search audit free` | Agency and start-up pages: sentic.io, leadlinemarketing.com, search.agency, citare.ai, trustmrr.com; one listicle (outreachbloom.com); one consensus list (aimarketingconsensusindex.com). | Small sites and agencies. Semrush and Ahrefs appear only inside listicles, not as the page that answers the query. | Open, and the intent is buying. A close second. |
| 3 | llms.txt checker | yes, plus `llms txt checker online`, `llms txt validator tool`, `llms txt tester` | Nine independent checkers: llmsledger.com, simpleverifier.com, llmtxt.info, submitator.com, aiwebsitepipeline.com, audra.greta.sh, llmstxtdb.com, tools.yukai.uk, outrank.so. | Small sites only. No big brand holds a result. | **Picked.** |
| 4 | how to get cited by chatgpt | yes, plus `how to get your brand cited by chatgpt` | Ahrefs' study page first, then brandlight.ai, evoix.io, citematic.io, gogochimp.com, marketerhire.com, shrutikaushik.com, threadslab.in, solcrys.com, alicelabs.ai. | One big brand (Ahrefs) with a data study, then nine small sites. | Crowded and split by "cited" versus "mentioned". Skip: Ahrefs owns the evidence angle. |
| 5 | ai visibility audit | yes, plus `ai visibility audit tool`, `ai visibility audit services` | agency scorecards and audits: broadcastwell.com, rankbee.ai, pixelmojo.io, agenzy.lt, fluenta.space, polydraft.ai, citedby.eu; one consensus list. | Small sites and agencies, with Profound and Semrush named inside lists only. | Open, but the intent mixes software tracking with a one-time audit. Third choice. |
| 6 | aeo audit | yes, plus `aeo audit tool`, `aeo audit checklist`, `aeo audit report` | Small tools and agency pages: aeo-audit.app, aeo-audit.co.uk, aeotool.ai, aeo-audit.sh, websiteaeogeochecker.com, novastacks-ai.com, aipageready.com; one LinkedIn company page. | Small sites only. The one big-brand name in the set (HubSpot) appears as a grader inside a listicle, not as the answer. | **Picked.** |

## The two that were written, and why

- **llms.txt checker.** Every result on page one is an independent checker or a
  validator comparison, the query has nine typed variants, and we already
  publish a checker plus four llms.txt guides, so one page can answer the
  question and link the tool without inventing authority.
- **aeo audit.** The result page is small tools and single-person agencies, no
  vendor documentation answers it, and the intent is exactly ours: someone
  wants an audit of one site, priced, not another dashboard subscription. Our
  page can answer the question first and offer the $149 report last.

## The pages

| Phrase | Page | Words |
| --- | --- | --- |
| llms.txt checker | `/llms-txt-checker/` | 1,355 |
| aeo audit | `/aeo-audit/` | 1,399 |

Counted with `node -e` over the Markdown body, before the build; the gate fails
a page under 1,200 for these two and over 1,400 for any article.

Both pages link two existing posts, and those two posts link back:

- `/llms-txt-guide/` (the reference article for the file) links `/llms-txt-checker/`.
- `/how-to-check-ai-readability/` (the eleven-check pillar) links `/aeo-audit/`.

## What happens after the deploy

`scripts/indexnow-new-urls.json` holds the two new URLs and the four from the
previous pack, so one `npm run indexnow` covers every path added since the last
submission. IndexNow accepts a repeated URL; it does not accept a URL that is not
in the sitemap, and the content gate checks that every entry is.
