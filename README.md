# CodeRed Engine

Free tools and paid checks for one question: **can AI agents read your website?**

We measure how well public sites can be read by ChatGPT, Claude, Perplexity and other agents, publish the ranking as open data, and sell the checks that run at scale.

## Start here

| What | Where |
| --- | --- |
| Scan a whole domain, free | https://tools.codered-engine.workers.dev/scan |
| The daily AI Readiness Index (300 sites, open data) | https://aiindex.codered-engine.workers.dev |
| The state of AI readiness, a living report | https://blog.codered-engine.workers.dev/ai-readiness-report |
| Guides, in English and German | https://blog.codered-engine.workers.dev/ai-readiness |
| Paid checks on Apify | https://apify.com/codered_engine |
| MCP server for agents | https://agentready-mcp.codered-engine.workers.dev/mcp |

## Free tools

Thirteen checks, no account, no key, no stored IP address:

- `robots.txt` generator and checker, `llms.txt` generator, `ai.txt`
- structured data (JSON-LD) generator and validator
- security headers, meta tags preview, sitemap checker
- MCP server checker, RSS and Atom feed preview, uptime badge
- agent readiness for one page, and a whole-domain scan with a shareable report and a badge
- DMARC and SPF checker, status page checker, OpenAPI contract diff

Every result gets its own page with an image card, so it can be shared or embedded. A score badge is free to put on your own site.

## Paid checks

Ten public Actors on Apify, priced per result or per event:

- **AgentReady Audit** - score a page for AI agent readiness, $0.03 per site
- **Site Health Audit**, **Website Uptime Monitor**, **Sitemap Broken-Link Checker**, **Feed Watch**
- **Policy Change Monitor**, **API Contract Drift Monitor**, **Status Page Monitor**, **SEO Regression Monitor**, **DMARC Monitor**

## The index

300 public domains, checked daily. 190 scored, 103 block AI crawlers, 7 unreachable, median score 49 of 100. The data is open under CC BY 4.0 and served at `/api/v1/index.json`. Machine files: `/llms.txt`, `/llms-full.txt`, `/ai.txt`, `/sitemap.xml`.

## The GitHub Action

`action.yml` at the repository root scores one page for AI agent readiness and fails the step when the score is below your minimum.

```yaml
name: AgentReady
on: pull_request
permissions:
  contents: read
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: codered-dot/income-engine@v0.1.0
        with:
          url: https://example.com
          min-score: 80
```

Inputs: `url` (required), `min-score` (default `0`), `json` (default `false`). Output: `score`.

## How this is built

Cloudflare Workers and KV for every site, GitHub Actions for the daily IndexNow push, Apify for the paid runs. No paid API keys, no tracking scripts, no cookies on the free tools.

## Licence

MIT. See `LICENSE`. Copyright (c) 2026 CodeRed Engineering.
