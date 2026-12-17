# Find out what AI crawlers can read on your site

AI-readiness audit for one public website. I run 11 checks on up to 10 pages and email you a scored PDF report with the raw evidence for every finding, a finished llms.txt, the exact robots.txt lines and a fix list in order.

**€149 one-time · delivered in 24 hours · public pages only · no call · no subscription**

- Pay €149 — start the audit: https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l (Stripe checkout; the charge shows ProvenLine)

At checkout: Stripe picks a currency from your location. Pick EUR at the top of the Stripe page to pay €149.00; if you pay in US dollars, Stripe adds its 4% conversion fee. Stripe does not ask for your site URL — email it to codered.engine@gmail.com after payment.
- See the published proof: https://codered-dot.github.io/income-engine/hire/#proof
- Email before you pay: codered.engine@gmail.com
- Deutsch: https://codered-dot.github.io/income-engine/hire/de/
- Terms: https://codered-dot.github.io/income-engine/hire/terms/

## Three fixed-scope tiers — pay in euro

One-time payment in EUR through Stripe. No subscription, no call. The tier name and delivery time are on the Stripe checkout and receipt. If you choose US dollars, Stripe shows a dollar price with its 4% conversion fee.

### GEO Audit Small — up to 10 pages — €149, 24-hour delivery

Stripe product: GEO Audit Small (up to 10 pages) — 24-hour delivery

One public site, up to 10 pages: scored PDF report, finished llms.txt, exact robots.txt lines and an ordered fix list. Includes one re-check of your fixes within 7 days.

Buy: https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l

### GEO Audit Middle — priority fixes + re-check — €299, 3-day delivery

Stripe product: GEO Audit Middle (priority fixes + re-check) — 3-day delivery

The Small audit plus the priority fixes from the report and a re-check of the changed pages.

Buy: https://buy.stripe.com/fZuaF0fiqfQI9CVbC84ko1k

### GEO Audit High — fixes + 30-day monitoring — €499, 5-day delivery

Stripe product: GEO Audit High (fixes + 30-day monitoring) — 5-day delivery

The Small audit, the fixes, 30 days of monitoring and a re-check of the key pages.

Buy: https://buy.stripe.com/fZuaF0c6e4802at8pW4ko1m

After payment: Stripe asks for your email and card only. Email your site URL to codered.engine@gmail.com. The delivery time starts when the payment lands and the URL is received, whichever is later. If your site sits behind a login, a paywall or a bot wall, email first: I check whether I can read it, and you do not pay.

## What you get for €149

GEO Audit Small: one public site, up to 10 pages. Delivered within 24 hours of payment and your URL.

- 11 checks, one score out of 100 — the same checks the linked leaderboard uses.
- The evidence for every finding: the URL fetched, the HTTP status, the header or file content, and the UTC time.
- A finished llms.txt, written from your own sitemap, ready to upload.
- The exact lines for robots.txt: what to allow or block for GPTBot, ClaudeBot, PerplexityBot and others.
- A fix list in order, first item first, ranked by points lost.
- One PDF report by email: the checks, the evidence and the steps, in one file.
- One re-check within 7 days, after you apply the fixes, both scores side by side.

## Need the fixes applied? — €95/hour

I apply the fixes from your audit or check: robots.txt groups, llms.txt, JSON-LD, sitemap and the HTML edits they need. One hour minimum; scope and hours agreed by email before the first hour. You get the changed files and a short note on what changed.

Email to book: codered.engine@gmail.com (subject: Hourly AI readiness help €95)

## Proof, not claims

I have no client testimonials yet: this service is new and has no paying clients so far. What I have is published measurement.

- 56 of 60 public developer sites answered and scored on 13 December 2026. Median 57/100, highest 92/100, mean 54/100. The same 11 checks the paid audit uses, run once on public sites on 13 December 2026, 02:36–02:37 UTC: https://codered-dot.github.io/income-engine/tools/ai-readiness-leaderboard/
- This page scored 50/100 on 13 December 2026, then 100/100 after our fixes. Every failing check, the evidence, the fix and the re-run: https://codered-dot.github.io/income-engine/hire/sample/
- One real report, raw: three public sites, the eleven checks, the evidence and the score, exactly as the engine returned them: https://audit-api.codered-engine.workers.dev/proof
- llms.txt + robots.txt generator output — real run: https://codered-dot.github.io/income-engine/proof/llms-robots/
- Case study: supabase.com — 88/100, grade B+ (five of eleven checks passed): https://codered-dot.github.io/income-engine/case-studies/supabase-com/
- Case study: developers.cloudflare.com — 83/100, grade B: https://codered-dot.github.io/income-engine/case-studies/cloudflare-developers/
- Case study: linear.app — 70/100, grade C-: https://codered-dot.github.io/income-engine/case-studies/linear-app/

These are my own runs on public sites, not paying clients. I write the score the engine returns, including when it is bad news. The three case-study scores were captured on 13 December 2026, before two corrections to the engine; the live engine may score the same page slightly differently.

The engine is public. The API description (https://codered-dot.github.io/income-engine/hire/openapi.json) covers both endpoints, and https://agentready.codered-engine.workers.dev/api/audit is the one that scores a URL. You can run it yourself before you buy.

## What you get, exactly

Eleven checks, 100 points. One section per check, each with its evidence.

- AI crawler access, 10 points: what robots.txt lets GPTBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot read.
- llms.txt, 10 points: does it exist, does it parse, does it list the pages that matter, and is there an llms-full.txt.
- MCP discovery, 6 points: is there a server card at /.well-known/mcp/server-card.json that an agent can read and use.
- Markdown negotiation, 8 points: does the page return clean Markdown when an agent asks for it with Accept: text/markdown.
- Sitemap freshness, 6 points: a sitemap that exists, parses, and carries recent dates.
- Structured data, 12 points: valid JSON-LD for the organization, the page, the service, the offers and the questions.
- Semantic HTML, 12 points: landmarks, one h1, headings in order, labels on links and images.
- Content extractability, 12 points: is the text in the raw HTML, or does it only appear after JavaScript runs.
- Answer-engine signals, 12 points: short direct answers, dates, numbers, and a clear answer to the question the page is about.
- Machine interfaces, 6 points: an OpenAPI description, a feed, and a discovery link an agent can follow.
- Performance and safety, 6 points: HTTPS, time to first byte, page weight, compression, and the six security headers.

The evidence format: every finding carries the URL that was fetched, the HTTP status it returned, the header value or file content that produced the finding, and the UTC time of the check. You can repeat every line yourself, and the report names the command that does it.

The delivery time: 24 hours from payment and your URL for Small, 3 days for Middle, 5 days for High. The report and the files to upload arrive in one email.

## What this is not

- No ranking promise. I do not promise a position in Google, a mention in ChatGPT, or traffic of any kind. Nobody can.
- No work on a site I cannot fetch. If your site sits behind a login, a paywall or a bot wall, I say so before you pay.
- No fixes in the €149. The audit tells you what to change and gives you the files. Doing the work is separate: hourly help is €95/hour, booked after you have seen the report.
- No access to your accounts. I do not ask for a login, a CMS password or a hosting key. Everything I check is public.

## Questions a buyer asks

What do I send after I pay?
One URL, and the three pages that matter most if you have a preference. Email it to codered.engine@gmail.com. Stripe does not ask for it, so that email starts the work.

How fast is the report?
GEO Audit Small within 24 hours of payment and your URL, usually the same day. Middle includes the priority fixes and a re-check within 3 days. High includes the fixes, 30 days of monitoring and a re-check within 5 days. The report prints the date and the UTC time of the run.

Do you need access to my site?
No. Every check reads a public page, a public file or a response header. If a fix needs your CMS, you get the exact text to paste.

Can you promise that ChatGPT will cite my site?
No, and nobody can. The report shows what a machine can read and what blocks it.

What if my site already scores well?
You get a short report that says so, and the llms.txt you were missing. If I see before the work starts that the audit would find nothing worth €149, I say so and you do not pay.

Do you offer refunds?
If the report is not delivered within the delivery time for your tier, ask for a full refund and you get it. Once the report is delivered, the work is done and no refund is due. The terms state the details: https://codered-dot.github.io/income-engine/hire/terms/

## One way to reach me

Email reaches me directly. There is no form on this page, because a form that silently drops a message is worse than an address you can see.

- codered.engine@gmail.com
- https://contra.com/codered_engine_7q5hznkb

I answer in English or German, usually within a few hours. Send the URL and I will tell you what I would check first, before you pay anything.

## Other services

These are separate from the GEO audit. Each is paid on the platform or by the method named.

- Spreadsheet and Apps Script repair — from $99 USD. One file, one fix: the fixed file, the cause in plain words and a short note on what changed. Ordered and paid on Contra, where scope and delivery are agreed: https://contra.com/s/goOBMEYO-spreadsheet-and-apps-script-repair-in-24-hours
- Agency audit retainer — $390 USD per month. Five audits a month, one scored report per site, a rescan the next month, priority on fixes and a short call when a launch is close. One invoice a month, cancel any month. Email me first to agree the five sites and the start date (subject: Agency retainer — $390 a month). Agreed by email, not bought on a checkout page.

## About this page

Who runs this: CodeRed Engine — one person in Germany, codered on GitHub (https://github.com/codered-dot) and Contra (https://contra.com/codered_engine_7q5hznkb). I write and sign every report. No agency, no subcontractors. Email: codered.engine@gmail.com. Card payments are processed by Stripe under the account name ProvenLine.

This page is a static file on GitHub Pages. No cookies, no analytics, no external fonts. One cookieless page-view counter and a cookieless checkout-button click counter; both respect Do Not Track.

GEO audit tiers in euros; other services in US dollars, as of 17 December 2026.
