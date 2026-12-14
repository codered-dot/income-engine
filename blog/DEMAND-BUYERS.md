# Demand check for the four buyer hubs

Checked on 12 December 2026, before any page was written. This file records
what was observable for free, what the signal was, and which candidate phrases
were dropped because they had no signal. It is evidence, not a forecast.

## Method, and what it cannot see

One signal was reachable from this machine without a login:

- **Google Suggest** (`suggestqueries.google.com/complete/search`, `client=firefox`,
  `hl`/`gl` set per query). It returns the strings people type for a prefix. An
  exact phrase that comes back as a suggestion, or sits next to close variants,
  is a phrase with typed demand. An empty array is not proof of zero searches;
  it is proof that this engine offered nothing for that string.

What was not reachable:

- **Bing autosuggest** (`api.bing.com/osjson.aspx`) returned an empty body for
  every query on this machine. It gave no signal, so it is not quoted below.
- **Google Trends, Ahrefs, Semrush, Keyword Planner**: no login-free numeric
  volume. No monthly volume number on the pages claims to come from them.
- **Result pages**: the pages were not loaded from the build machine, so no
  ranking claim is made. "Who holds the slots" appears nowhere in the new copy;
  where a competitor is named, the fact comes from that competitor's own page
  and is linked.

So: this is a presence check, not a volume check. A page was built when a
phrase had a suggestion, and dropped when it did not.

## Kept, and why

| Hub | Target phrase | What Google Suggest returned | Verdict |
| --- | --- | --- | --- |
| `/eu-tenders-api` | eu tender api | `eu tenders api`, `eu tenders portal api`, `eu funding tenders api`, `ted eu tenders api`, `eu tender regulations` | Keep. The exact tail exists, including the official source by name (`ted eu tenders api`). |
| `/eu-tenders-api` | eu procurement data | `eu procurement database`, `eu procurement data`, `public procurement data space`, `public procurement dataset`, `eu tender database`, `public procurement datasets`, `eu public procurement data space` | Keep as a supporting phrase. Typed demand is about data, not about a portal. |
| `/website-change-monitoring` | website change monitoring | `website change monitoring`, `… tools`, `… free`, `… software`, `… service`, `… app`, `page change monitoring`, `website update monitoring` | Keep. The longest suggestion list in the whole check. |
| `/website-change-monitoring` | monitor a website for changes | `monitor a website for changes`, `… free`, `monitor a web page for changes`, `watch a website for changes`, `track a website for changes`, `how can i monitor a website for changes` | Keep. Task intent, which is what the hub answers. |
| `/website-change-monitoring/uptimerobot-alternative` | uptimerobot alternative | `uptimerobot alternatives`, `uptimerobot alternative free`, `uptimerobot alternative open source`, `uptimerobot alternative reddit` | Keep. A buyer is already comparing, and the page compares with sourced facts. |
| `/website-audit-tools` | website audit tools | `website audit tools`, `… free`, `… list`, `web audit tools`, `website analysis tools`, `site audit tools`, `… online` | Keep. The hub is the free set plus the honest limit. |
| `/ai-readiness-api` | ai readiness api | `ai ready api`, `postman ai ready api`, `postman ai ready api checklist`, `gen ai ready api` | Keep, with a caveat: the tail is contaminated by "AI-ready API", a different idea (an API ready for AI features). The page therefore answers the literal question "is there an AI readiness API" first. |
| `/ai-readiness-api` | ai readiness checker | `ai readiness checker`, `ai readiness checker website`, `ai readiness checker free`, `ai readiness agent checker`, `ai readiness tool` | Keep as a supporting phrase. It names the job the data API serves. |
| `/website-audit-tools` | ai website audit | `ai website audit`, `ai website auditor`, `ai website audit free`, `ai website audit tool`, `ai website audit report` | Keep. Strong signal, and the free tools answer it directly. |
| `/de/website-ueberwachen` | website überwachen | `website überwachen`, `website überwachen kostenlos`, `website überwachen änderungen`, `website überwachen app`, `website änderung überwachen kostenlos` | Keep. The German twin exists because this signal does. |
| `/de/website-check-kostenlos` | website check kostenlos | `website check kostenlos`, `website traffic check kostenlos`, `website ranking check kostenlos`, `website check online kostenlos`, `seo website check kostenlos` | Keep. German twin built for this phrase. |
| `/de/website-check-kostenlos` | website analyse tool | `website analyse tool kostenlos`, `website analyse tool google` | Keep as a supporting phrase for the same German page. |

## Dropped, and why

| Candidate phrase | What Google Suggest returned | Decision |
| --- | --- | --- |
| ai search visibility api | `[]` | No page. |
| chatgpt visibility api | `[]` | No page. |
| ki sichtbarkeit api | `[]` | No German twin for the data API hub. |
| eu ausschreibungen api | `[]` | No German twin for the tender hub, even though `eu ausschreibungen` alone has suggestions. The API intent is not typed in German. |
| website audit tool kostenlos | `[]` | Used `website check kostenlos` instead, which does return suggestions. |
| ai visibility api | `ai visibility api`, `semrush ai visibility api` | Not used for the data API hub. The phrase means brand mentions in AI answers, and the Codered Data API does not measure that. Building a page for it would overstate the product. |
| tender api | `tender api`, `apiic tender`, `tender tiger api`, `government tender api`, `gem tender api`, `find tender api` | Not used. The intent is India (geM, Tender Tiger), and the feed covers EU notices with Germany as the buyer country. |

## What changed in the copy because of this check

- Two German twins only, not four. The two that exist are written in German for
  the German query, not translated from the English page.
- The data API page answers "is there an AI readiness API" in its first FAQ,
  because the suggested tail is full of people looking for something else.
- No page claims a search volume, a keyword difficulty or a ranking.
