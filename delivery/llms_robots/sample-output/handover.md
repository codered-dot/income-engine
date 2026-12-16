# Handover: llms.txt and robots.txt for Northwind Dental Studio

Site: https://northwind-dental.example/  
Date: 2026-12-16  
Pages covered: 5  
Chosen AI crawlers: GPTBot, ClaudeBot, PerplexityBot, Google-Extended, OAI-SearchBot

## What is in this delivery

- `llms.txt` - publish at the site root: `/llms.txt`.
- `llms-full.txt` - publish at `/llms-full.txt`; it repeats each page's summary text in full.
- `robots-snippet.txt` - exact AI crawler groups and Sitemap line for `robots.txt`. Keep your other rules; replace or remove older groups for the agents listed here.
- `handover.md` - this note; `result.json` - the same checks and counts as JSON.

## Before and after checks (first three pages)

| Page | Before | After generated files |
| --- | ---: | ---: |
| Family dental care in Leeds | 33.0/100 | 100/100 |
| Dental check-ups and hygiene appointments | 33.0/100 | 100/100 |
| Meet the dental team | 33.0/100 | 100/100 |

Rules: crawler access 30, llms.txt published 25, llms-full.txt published 15, Sitemap line 15, page linked from llms.txt 15.

Before: allowed by existing robots.txt: ClaudeBot, PerplexityBot, OAI-SearchBot; blocked: GPTBot, Google-Extended. Existing llms.txt: not supplied.

The 'after' column is computed from the files in this delivery. It becomes live only after you upload them. Check the live URLs after upload; the 7-day re-check repeats the same rules.

## Upload steps

1. Upload `llms.txt` to https://northwind-dental.example/llms.txt and `llms-full.txt` to /llms-full.txt.
2. Add `robots-snippet.txt` to `robots.txt` at the root. Remove old conflicting groups for the listed agents first, and keep rules for other bots and private paths.
3. Confirm the Sitemap line points to the live sitemap, then request a re-check within 7 days.

## Verify after upload

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://northwind-dental.example/llms.txt
curl -sS -o /dev/null -w '%{http_code}\n' https://northwind-dental.example/llms-full.txt
curl -sS https://northwind-dental.example/robots.txt | grep -E 'GPTBot|ClaudeBot|PerplexityBot|Google-Extended|OAI-SearchBot|Sitemap'
```

## Scope and limits

- One site, up to 40 URLs, one round of edits to the supplied text. Extra sites are a separate quote.
- llms.txt is a convention, not an official standard. AI crawlers and assistants may read it differently; no ranking, traffic or AI citation is promised.
- Page summaries come from the customer input. Check prices, hours and claims before publishing.
- Do not upload private, personal or login-only URLs.
