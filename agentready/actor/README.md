# AgentReady - AI agent readiness audit

Bulk audit for how well websites can be read and used by AI agents and AI answer engines: ChatGPT, Claude, Perplexity, Gemini and Copilot.

For every URL the Actor returns a score from 0 to 100, a letter grade, per-check evidence and a prioritized list of copy-paste fixes. It uses the same open-source engine as the AgentReady web app and CLI, so results are identical across all three.

## What it checks

Eleven checks, weighted to 100 points:

| Check | Points | What it tests |
| --- | ---: | --- |
| AI crawler access | 10 | robots.txt rules for GPTBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot |
| llms.txt | 10 | `/llms.txt` and `/llms-full.txt` presence and quality |
| MCP discovery | 6 | `/.well-known/mcp.json` or an MCP server card with usable fields |
| Markdown negotiation | 8 | whether `Accept: text/markdown` returns Markdown |
| Sitemap | 6 | presence, page count and freshness (`lastmod`) |
| Structured data | 12 | valid schema.org JSON-LD: Organization, Product/Service, FAQ, Breadcrumb |
| Semantic HTML | 12 | one H1, heading order, landmarks, image alt coverage |
| Content extractability | 12 | text volume, main-content ratio, paragraph shape, JS-only risk |
| Answer-engine signals | 12 | title, description, canonical, Open Graph, language, Q&A blocks |
| Machine interfaces | 6 | OpenAPI, RSS/Atom, API and discovery links |
| Performance and safety | 6 | HTTPS, TTFB, page weight, compression, security headers, no interstitials |

## Input

| Field | Type | Default | Notes |
| --- | --- | --- | --- |
| `urls` | string[] | required | 1 to 500 public http/https pages. Duplicates and invalid URLs are skipped and counted. |
| `timeoutSecs` | integer | 15 | Per-site timeout, 5 to 60 seconds. |
| `maxConcurrency` | integer | 2 | Parallel audits, 1 to 5. Keep it low to be polite. |
| `minScore` | integer | none | Save only reports at or above this score. Filtered audits are not charged. |
| `includeEvidence` | boolean | true | Save evidence lines for each check. |

Example:

```json
{
  "urls": ["https://example.com", "https://www.stripe.com/docs"],
  "timeoutSecs": 15,
  "maxConcurrency": 2,
  "includeEvidence": true
}
```

## Output

One dataset item per saved report:

```json
{
  "url": "https://example.com/",
  "finalUrl": "https://example.com/",
  "score": 62,
  "grade": "D",
  "topFix": "Allow GPTBot, ClaudeBot and 2 others in robots.txt",
  "checks": [
    {
      "id": "robots-ai",
      "title": "AI crawler access",
      "score": 4,
      "maxScore": 10,
      "status": "fail",
      "summary": "3 of 5 AI crawlers are blocked from /.",
      "evidence": [{ "label": "GPTBot", "value": "allowed", "ok": true }]
    }
  ],
  "fixes": [
    {
      "checkId": "robots-ai",
      "checkTitle": "AI crawler access",
      "points": 6,
      "status": "fail",
      "title": "Allow GPTBot and ClaudeBot in robots.txt",
      "detail": "Add a group for each blocked crawler with Allow: /.",
      "language": "text",
      "code": "User-agent: GPTBot\nAllow: /"
    }
  ],
  "stats": {
    "statusCode": 200,
    "ttfbMs": 118,
    "totalMs": 1240,
    "htmlBytes": 184320,
    "requests": 9,
    "https": true
  },
  "auditedAt": "2026-12-09T12:00:00.000Z"
}
```

A failed URL is saved as `{ "url": "...", "error": "robots.txt blocks AgentReadyBot from /", "code": "robots-blocked" }`. One bad URL never fails the whole run.

The run summary is stored in the key-value store under `SUMMARY`: total, completed, saved, failed, filtered, skipped, invalid, duplicates, overLimit, durationMs.

Dataset views:

- **Audit overview**: URL, score, grade, top fix, error.
- **Full reports**: the complete report with checks, fixes and stats.

## Local development

```bash
cd agentready/actor
npm install
npm run typecheck
npm test
npm run build
```

The build bundles the shared engine from `../core/src` into `dist/main.js`. `apify` stays external because the Docker image installs it.

Run against a local test site or a public sandbox with Apify CLI:

```bash
npm run build
npx apify-cli run . --input '{"urls":["https://example.com"],"maxConcurrency":1}'
```

Local runs need no Apify token. Pay-per-event calls are skipped when the Actor runs without monetization.

## Deploy

1. Build the bundle. The Dockerfile copies it, so it must exist:
   ```bash
   npm run build
   ```
2. Log in and push:
   ```bash
   npx apify-cli login
   npx apify-cli push
   ```
3. The first push creates the Actor. Set the title, description and a public icon in Apify Console, then run a test with two URLs.

The `.actor/actor.json` file defines the name, input schema, Dockerfile and dataset views. Change the `name` before the first push if the Apify account already has an Actor with that name.

## Pay-per-event pricing

The Actor charges the event `site-audited` once for each saved report. Failed audits, filtered audits below `minScore`, and duplicate URLs are free.

Suggested price: **$0.03 per audited site**, with volume tiers:

| Monthly audits | Suggested price per audit |
| --- | ---: |
| 1 - 1,000 | $0.03 |
| 1,001 - 10,000 | $0.02 |
| 10,000+ | $0.01 |

This is a pricing suggestion, not a platform rule. Check your own cost per audit and the current Apify payout terms before you publish.

Configure it in Apify Console:

1. Open the Actor and choose **Publication**.
2. Open **Monetization** and select **Pay per event**.
3. Add an event with the exact name `site-audited`. Describe it as "One completed website audit with a saved report."
4. Add a free trial or free-run allowance if your plan supports it. Platform plan limits are set by Apify.
5. Publish. If pay-per-event is not enabled, the Actor still runs; `Actor.charge` is caught and ignored.

The event name is fixed in `src/main.ts`. If you rename it, update the Console event and this README together.

## Limits and ethics

- **robots.txt is respected.** The engine fetches robots.txt first and blocks itself when a rule forbids `AgentReadyBot`. It also checks redirects and cross-host hops.
- **Public pages only.** Login pages, 401/403 pages and password forms stop the audit.
- **No personal data is stored.** The Actor stores only the public URL, the report and the fetch statistics. No cookies, no IP addresses, no input PII.
- **Clear identity.** Every request uses `AgentReadyBot/0.1 (+https://github.com/codered-dot/income-engine)`.
- **One request per URL.** Each page is fetched once as HTML and once with `Accept: text/markdown`. Supporting files are requested once and cached for the audit.
- **Bounded.** At most 14 HTTP requests per site, a per-request timeout, a total deadline and a 500-URL cap.
- **No bypass.** The Actor does not solve CAPTCHAs, rotate proxies or evade bot protection.

## When to use the web app or CLI instead

- One site, shareable result, no account: the AgentReady web app.
- A score on every pull request: the AgentReady CLI (`agentready-audit`) and its GitHub Action.
- A list of sites, a dataset and pay-per-event billing: this Actor.

## License

MIT. The audit engine is in `agentready/core`; run its tests before you change scoring.
