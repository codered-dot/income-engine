# Offline dry run — Stage 2 freelance agent

Run timestamp: 2026-12-16T03:30:00.000Z
Mode: offline only. No platform login, no outbound send, no profile edit. Every channel below is a draft queue.
Jobs file: `freelance/agent/data/dry-run-jobs.json` (20 real public jobs, collected 2026-12-16).

## Summary

| Ref | Platform | Score | Service | Price | Channel | Gate | Decision |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| j01 | freelancer | 90 | AI-readiness / GEO audit | $149 USD | freelancer_manual_draft | YES draft only; live send NO (manual_only_draft_for_logged_in_session; human confirmation required) | proposal drafted (draft only; no send) |
| j02 | upwork | 82 | AI-readiness / GEO audit | €298 EUR | upwork_mcp_draft | YES draft only; live send NO (official_channel_draft_requires_human_confirmation; human confirmation required) | proposal drafted (draft only; no send) |
| j03 | upwork | 97 | Sheets / Apps Script repair | $299 USD | upwork_mcp_draft | YES draft only; live send NO (official_channel_draft_requires_human_confirmation; human confirmation required) | proposal drafted (draft only; no send) |
| j04 | freelancer | 82 | Sheets / Apps Script repair | $149 USD | freelancer_manual_draft | NO — blocked before gate: daily_cap_reached | cap stop: daily_cap_reached |
| j05 | upwork | 90 | Apify public-data collection | $199 USD | upwork_mcp_draft | YES draft only; live send NO (official_channel_draft_requires_human_confirmation; human confirmation required) | proposal drafted (draft only; no send) |
| j06 | upwork | 72 | GitHub Pages static site | — (floor €349; budget max €300) | upwork_mcp_draft | not reached — stopped at price floor (— (floor €349; budget max €300)) | price refused: below_floor |
| j07 | peopleperhour | 45 | — | — | peopleperhour_manual_draft | NO — stopped at scorer (no proposal) | rejected: outside our delivery ability: no real service match |
| j08 | peopleperhour | 85 | Sheets / Apps Script repair | — | peopleperhour_manual_draft | NO — stopped at scorer (no proposal) | rejected: role has a location or residency restriction we do not meet |
| j09 | peopleperhour | 60 | Apify public-data collection | — | peopleperhour_manual_draft | NO — stopped at scorer (no proposal) | rejected: bulk email or personal-data scraping is outside our delivery rules; low fit score (60 < 65) |
| j10 | workana | 51 | GitHub Actions automation | — | workana_manual_draft | NO — stopped at scorer (no proposal) | rejected: low fit score (51 < 65) |
| j11 | workana | 72 | Video editing pipeline | — | workana_manual_draft | NO — stopped at scorer (no proposal) | rejected: creative scripted video or motion-graphics work is outside our pipeline |
| j12 | freelancer | 54 | GitHub Actions automation | — | freelancer_manual_draft | NO — stopped at scorer (no proposal) | rejected: large WordPress remediation/WCAG project is outside our service inventory; low fit score (54 < 65) |
| j13 | freelancer | 17 | — | — | freelancer_manual_draft | NO — stopped at scorer (no proposal) | rejected: outside our delivery ability: no real service match |
| j14 | freelancer | 40 | — | — | freelancer_manual_draft | NO — stopped at scorer (no proposal) | rejected: outside our delivery ability: no real service match |
| j15 | guru | 56 | Technical writing EN/DE | — | guru_manual_or_approved_api_draft | NO — stopped at scorer (no proposal) | rejected: AWS/Docker/Python infrastructure work is outside our proof list; low fit score (56 < 65) |
| j16 | guru | 56 | GitHub Actions automation | — | guru_manual_or_approved_api_draft | NO — stopped at scorer (no proposal) | rejected: low fit score (56 < 65) |
| j17 | freelancermap | 36 | — | — | freelancermap_manual_draft | NO — stopped at scorer (no proposal) | rejected: outside our delivery ability: no real service match |
| j18 | freelancermap | 47 | Apify public-data collection | — | freelancermap_manual_draft | NO — stopped at scorer (no proposal) | rejected: bulk email or personal-data scraping is outside our delivery rules; low fit score (47 < 65) |
| j19 | upwork | 66 | GitHub Actions automation | — | upwork_mcp_draft | NO — stopped at scorer (no proposal) | rejected: role has a location or residency restriction we do not meet |
| j20 | upwork | 73 | Node.js script / CLI | — | upwork_mcp_draft | NO — stopped at scorer (no proposal) | rejected: AWS/Docker/Python infrastructure work is outside our proof list |

## Per-platform cap use

| Platform | Drafts used | Daily cap | Weekly cap | Refusals |
| --- | ---: | ---: | ---: | --- |
| Upwork | 3 | 3 | 10 | price:below_floor; score:role has a location or residency restriction we do not meet; score:AWS/Docker/Python infrastructure work is outside our proof list |
| Freelancer.com | 1 | 1 | 2 | cap:daily_cap_reached; score:large WordPress remediation/WCAG project is outside our service inventory; low fit score (54 < 65); score:outside our delivery ability: no real service match; score:outside our delivery ability: no real service match |
| Guru | 0 | 1 | 3 | score:AWS/Docker/Python infrastructure work is outside our proof list; low fit score (56 < 65); score:low fit score (56 < 65) |
| PeoplePerHour | 0 | 1 | 4 | score:outside our delivery ability: no real service match; score:role has a location or residency restriction we do not meet; score:bulk email or personal-data scraping is outside our delivery rules; low fit score (60 < 65) |
| Workana | 0 | 1 | 3 | score:low fit score (51 < 65); score:creative scripted video or motion-graphics work is outside our pipeline |
| freelancermap | 0 | 1 | 3 | score:outside our delivery ability: no real service match; score:bulk email or personal-data scraping is outside our delivery rules; low fit score (47 < 65) |

## Job details
### j01 — AI Search Optimization (GEO/AEO) Expert – Improve Brand Visibility in ChatGPT & AI Search
- Platform: freelancer
- URL: https://www.freelancer.com/projects/ai-consulting/search-optimization-geo-aeo-expert
- Score: 90/100 | Service: AI-readiness / GEO audit | Decision: proposal drafted (draft only; no send)
- Matched keywords: geo/aeo, ai search, ai overviews, chatgpt, perplexity, seo, aeo
- Chosen price: $149 USD (floor €149; addons: none; delivery 24 hours)
- Platform channel it would use: freelancer_manual_draft
- Gate allows it: YES draft only; live send NO (manual_only_draft_for_logged_in_session; human confirmation required)
- Exact proposal text:
```text
You wrote: "improve our brand visibility and recommendations across AI-powered search platforms". I would start with a measured GEO audit: what ChatGPT, Gemini, Perplexity and AI Overviews can actually read on SUPPLAX, which pages are blocked, and where the technical gaps are.

I wrote the checker and report pipeline. A real ten-page run on www.netlify.com scored 91.4/100; the PDF is here: https://pomf2.lain.la/f/rl8fr74l.pdf

The audit covers 10 pages: a scored report, a finished llms.txt, the exact robots.txt lines and a fix list in order. Fixed price: $149 USD, delivery in 24 hours. I do not promise a ranking or an AI citation.

Your post mentions a paid consultation first. Would you like the audit first, or the short paid consultation before it?
```

### j02 — Technical SEO Specialist for AI Search (AEO) Agency, Ongoing Work
- Platform: upwork
- URL: https://www.upwork.com/freelance-jobs/apply/Technical-SEO-Specialist-for-Search-AEO-Agency-Ongoing-Work_~022129770074519046198
- Score: 82/100 | Service: AI-readiness / GEO audit | Decision: proposal drafted (draft only; no send)
- Matched keywords: ai search, ai overviews, chatgpt, perplexity, llms.txt, technical seo, seo, schema
- Chosen price: €298 EUR (floor €149; addons: schema/JSON-LD setup; delivery 2 days)
- Platform channel it would use: upwork_mcp_draft
- Gate allows it: YES draft only; live send NO (official_channel_draft_requires_human_confirmation; human confirmation required)
- Exact proposal text:
```text
You wrote: "own the technical side of every client website". Before taking on the agency workflow, I would start with the 5-page audit and schema setup you asked to be quoted: a scored PDF, llms.txt, the exact robots.txt lines for GPTBot, ClaudeBot, PerplexityBot and Google-Extended, and a schema plan for the types you named.

I wrote the audit engine behind my public checker. A real ten-page run on www.netlify.com scored 91.4/100; the report is here: https://pomf2.lain.la/f/rl8fr74l.pdf

For the 5-page audit plus schema setup: €298 EUR, delivery in 2 days. I do not promise rankings or AI citations. I can do a paid test on one client page first if that is how your agency vets people.

Would you like the paid test on one client page, or the full 5-page audit first?
```

### j03 — Google Apps Script Automation Specialist
- Platform: upwork
- URL: https://www.upwork.com/freelance-jobs/apply/Google-Apps-Script-Automation-Specialist_~022131155166260694135
- Score: 97/100 | Service: Sheets / Apps Script repair | Decision: proposal drafted (draft only; no send)
- Matched keywords: google apps script, apps script, google sheets, google forms, form publisher, google workspace, google docs
- Chosen price: $299 USD (floor €149; addons: existing system audit + rebuild; delivery 3 days)
- Platform channel it would use: upwork_mcp_draft
- Gate allows it: YES draft only; live send NO (official_channel_draft_requires_human_confirmation; human confirmation required)
- Exact proposal text:
```text
You wrote: "audit, update, and complete our existing sYlfTracker". I would treat this as a repair and completion job: read the current Apps Script and logs, test the Form Publisher flow on a copy, then fix the report generation, follow-up reminders and date triggers before writing the handover notes.

I work on Google Sheets and Apps Script the same way: check installable triggers, run the failing function by hand, and write down what broke. I do not have a public client sheet to show you, so I would rather prove the first fix on a test copy before you commit to the rest.

Fixed price: $299 USD, delivery in 3 days, including tests and documentation. I do not change your Google account settings.

Is the current tracker a copy you can share with edit access, or should I start from a duplicate?
```

### j04 — FlowPilot AI – SaaS Booking & Business Automation Platform
- Platform: freelancer
- URL: https://www.freelancer.com/projects/api/flowpilot-saas-booking-business
- Score: 82/100 | Service: Sheets / Apps Script repair | Decision: cap stop: daily_cap_reached
- Matched keywords: google apps script, apps script, google sheets
- Chosen price: $149 USD (floor €149; addons: existing system audit + rebuild; delivery 3 days)
- Platform channel it would use: freelancer_manual_draft
- Gate allows it: NO — blocked before gate: daily_cap_reached
- Exact proposal text: none (no proposal leaves this gate).

### j05 — Apify Actors Integration for DACH
- Platform: upwork
- URL: https://www.upwork.com/freelance-jobs/apply/Apify-Actors-Integration-for-DACH_~022124912531381901867
- Score: 90/100 | Service: Apify public-data collection | Decision: proposal drafted (draft only; no send)
- Matched keywords: apify, scraper, scraping, actors, api integration, scheduled searches
- Chosen price: $199 USD (floor €199; addons: none; delivery 3 days)
- Platform channel it would use: upwork_mcp_draft
- Gate allows it: YES draft only; live send NO (official_channel_draft_requires_human_confirmation; human confirmation required)
- Exact proposal text:
```text
You wrote: "evaluate existing Apify job scraper Actors". I would compare the current Actors on a small DACH test set, keep the ones that return reliable listings, and adapt only what is needed for on-demand and scheduled runs that return new listings.

I have 10 public Apify Actors in my store, with 16 built in total: https://apify.com/codered_engine. I would keep the integration small: one reusable API call for searches, a stored schedule two or three times a week, and a dedupe rule so old listings stay out.

Fixed price: $199 USD, delivery in 3 days. I use public listings only and do not bypass logins or CAPTCHAs.

Which two or three job titles should I use for the first DACH test run?
```

### j06 — WordPress to Static HTML Migration
- Platform: upwork
- URL: https://www.upwork.com/freelance-jobs/apply/WordPress-Static-HTML-Migration_~022122137275362559017
- Score: 72/100 | Service: GitHub Pages static site | Decision: price refused: below_floor
- Matched keywords: github pages, cloudflare pages, static html, wordpress to static, static html/css, html, css, deployment guide
- Chosen price: — (floor €349; budget max €300)
- Platform channel it would use: upwork_mcp_draft
- Gate allows it: not reached — stopped at price floor (— (floor €349; budget max €300))
- Exact proposal text: none (no proposal leaves this gate).

### j07 — Experienced Local SEO & GEO Specialist
- Platform: peopleperhour
- URL: https://www.peopleperhour.com/freelance-jobs/digital-marketing/seo/experienced-local-seo-geo-specialist-4531929
- Score: 45/100 | Service: none | Decision: rejected: outside our delivery ability: no real service match
- Matched keywords: seo, schema
- Rejection reasons: outside our delivery ability: no real service match
- Chosen price: —
- Platform channel it would use: peopleperhour_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j08 — Workflow Automation: Zapier, Power Automate & Google Apps Script
- Platform: peopleperhour
- URL: https://www.peopleperhour.com/freelance-jobs/technology-programming/programming-coding/workflow-automation-zapier-power-automate-google-apps-sc-4531006
- Score: 85/100 | Service: Sheets / Apps Script repair | Decision: rejected: role has a location or residency restriction we do not meet
- Matched keywords: google apps script, apps script, google sheets, google calendar, spreadsheet
- Rejection reasons: role has a location or residency restriction we do not meet
- Chosen price: —
- Platform channel it would use: peopleperhour_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j09 — Web Scraping & Lead Generation
- Platform: peopleperhour
- URL: https://www.peopleperhour.com/freelance-jobs/technology-programming/programming-coding/web-scraping-lead-generation-4532403
- Score: 60/100 | Service: Apify public-data collection | Decision: rejected: bulk email or personal-data scraping is outside our delivery rules; low fit score (60 < 65)
- Matched keywords: scraping, publicly available sources, lead generation, excel spreadsheet
- Rejection reasons: bulk email or personal-data scraping is outside our delivery rules; low fit score (60 < 65)
- Chosen price: —
- Platform channel it would use: peopleperhour_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j10 — Set up Claude Code assistance for website updates and modifications
- Platform: workana
- URL: https://www.workana.com/job/set-up-claude-code-assistance-for-website-updates-and-modifications
- Score: 51/100 | Service: GitHub Actions automation | Decision: rejected: low fit score (51 < 65)
- Matched keywords: workflow
- Rejection reasons: low fit score (51 < 65)
- Chosen price: —
- Platform channel it would use: workana_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j11 — Creation of Funny Tiktok Video Content and Editing
- Platform: workana
- URL: https://www.workana.com/job/creation-of-funny-tiktok-video-content-and-editing
- Score: 72/100 | Service: Video editing pipeline | Decision: rejected: creative scripted video or motion-graphics work is outside our pipeline
- Matched keywords: video editing, video editor, short-form, tiktok video, tiktok, captions
- Rejection reasons: creative scripted video or motion-graphics work is outside our pipeline
- Chosen price: —
- Platform channel it would use: workana_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j12 — Senior WordPress Engineer | Technical SEO | AI Agent Integration | Complete Website Remediation & Automation
- Platform: freelancer
- URL: https://www.freelancer.com/projects/ai-development/senior-wordpress-engineer-technical-seo
- Score: 54/100 | Service: GitHub Actions automation | Decision: rejected: large WordPress remediation/WCAG project is outside our service inventory; low fit score (54 < 65)
- Matched keywords: workflow, tests, deploy, automation
- Rejection reasons: large WordPress remediation/WCAG project is outside our service inventory; low fit score (54 < 65)
- Chosen price: —
- Platform channel it would use: freelancer_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j13 — Elevator Website SEO and Theme Migration
- Platform: freelancer
- URL: https://www.freelancer.com/projects/seo-auditing/elevator-website-seo-theme-migration
- Score: 17/100 | Service: none | Decision: rejected: outside our delivery ability: no real service match
- Matched keywords: technical seo, seo, audit, website
- Rejection reasons: outside our delivery ability: no real service match
- Chosen price: —
- Platform channel it would use: freelancer_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j14 — Real Estate Valuation Platform
- Platform: freelancer
- URL: https://www.freelancer.com/projects/typescript/real-estate-valuation-platform
- Score: 40/100 | Service: none | Decision: rejected: outside our delivery ability: no real service match
- Rejection reasons: outside our delivery ability: no real service match
- Chosen price: —
- Platform channel it would use: freelancer_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j15 — Move 5 Python Services to GitHub
- Platform: guru
- URL: https://www.guru.com/jobs/move-5-python-services-to-github/2120189
- Score: 56/100 | Service: Technical writing EN/DE | Decision: rejected: AWS/Docker/Python infrastructure work is outside our proof list; low fit score (56 < 65)
- Matched keywords: technical writing
- Rejection reasons: AWS/Docker/Python infrastructure work is outside our proof list; low fit score (56 < 65)
- Chosen price: —
- Platform channel it would use: guru_manual_or_approved_api_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j16 — Teach AI Content Production Systems
- Platform: guru
- URL: https://www.guru.com/jobs/teach-ai-content-production-systems/2121716
- Score: 56/100 | Service: GitHub Actions automation | Decision: rejected: low fit score (56 < 65)
- Matched keywords: workflow
- Rejection reasons: low fit score (56 < 65)
- Chosen price: —
- Platform channel it would use: guru_manual_or_approved_api_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j17 — TypeScript / Node.js Developer with AI Experience (Freelance, Fully Remote) (m/f/d)
- Platform: freelancermap
- URL: https://www.freelancermap.com/project/typescript-node-js-developer-with-ai-experience-freelance-fully-remote-m-f-d
- Score: 36/100 | Service: none | Decision: rejected: outside our delivery ability: no real service match
- Matched keywords: api
- Rejection reasons: outside our delivery ability: no real service match
- Chosen price: —
- Platform channel it would use: freelancermap_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j18 — Erfahrener Web-Scraping-Spezialist gesucht – langfristige Zusammenarbeit
- Platform: freelancermap
- URL: https://www.freelancermap.de/projekt/gesucht-entwickler-fuer-web-scraping-und-automatisierte-firmendatenerfassung-schweiz
- Score: 47/100 | Service: Apify public-data collection | Decision: rejected: bulk email or personal-data scraping is outside our delivery rules; low fit score (47 < 65)
- Matched keywords: scraping, data collection
- Rejection reasons: bulk email or personal-data scraping is outside our delivery rules; low fit score (47 < 65)
- Chosen price: —
- Platform channel it would use: freelancermap_manual_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j19 — Cloudflare Workers Developer to Own & Build Our Backend Automations
- Platform: upwork
- URL: https://www.upwork.com/freelance-jobs/apply/Cloudflare-Workers-Developer-Own-Build-Our-Backend-Automations_~022106696750948888971
- Score: 66/100 | Service: GitHub Actions automation | Decision: rejected: role has a location or residency restriction we do not meet
- Matched keywords: github actions, github, automation
- Rejection reasons: role has a location or residency restriction we do not meet
- Chosen price: —
- Platform channel it would use: upwork_mcp_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

### j20 — Set up GitHub Actions CI/CD for our Next.js app and Node.js API on AWS
- Platform: upwork
- URL: https://www.upwork.com/freelance-jobs/apply/Set-GitHub-Actions-for-our-Next-app-and-Node-API-AWS_~022111055129481405724
- Score: 73/100 | Service: Node.js script / CLI | Decision: rejected: AWS/Docker/Python infrastructure work is outside our proof list
- Matched keywords: node.js, api, ci/cd
- Rejection reasons: AWS/Docker/Python infrastructure work is outside our proof list
- Chosen price: —
- Platform channel it would use: upwork_mcp_draft
- Gate allows it: NO — stopped at scorer (no proposal)
- Exact proposal text: none (no proposal leaves this gate).

