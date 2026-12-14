# Content spec

Every article body is one Markdown file: `content/en/<slug>.md` or
`content/de/<slug>.md`. The file holds the body only. There is no frontmatter
and no H1: the title, canonical URL, language and product link come from
`src/catalog.js`.

## Hard rules

1. Length: 950–1300 words in the body. The gate fails under 900 or over 1400.
2. Start with the answer: a 2–4 sentence paragraph that answers the title
   question directly, with no heading above it.
3. Use 4–6 `##` sections after the answer. Use `###` only inside a section.
4. Include one section titled `## How to do it with <product name>` that links
   to the product URL from the table below. The link is an absolute URL.
5. End with `## FAQ` and exactly three `### <question>` entries, each followed
   by a short paragraph answer (2–4 sentences). No answer may repeat the body.
6. Link at least the two `related` articles from the table, each once, with a
   natural anchor. Relative links: `/slug/` for English, `/de/slug/` for German.
7. No H1 (`# `) anywhere. No HTML. No images. No fake data.
8. Do not claim customers, revenue, awards, benchmarks, testimonials or
   adoption numbers. No invented statistics, no invented case studies, no
   invented quotes. If a fact is worth a number, either use a stable public
   fact with its name (for example "RFC 9116 defines security.txt") or leave the
   number out.
9. No email address, no contact request, no "book a call", no sales pitch.
   Write for a developer who wants the problem solved.
10. English articles: worldwide English audience, simple and direct. German
    articles: German for a worldwide audience, no regional product claims, no
    anglicisms where a German word works, `Sie` form, German quotes.

## Format that the renderer supports

- `## Heading`, `### Heading`
- paragraphs separated by one blank line
- `- item` lists and `1. item` lists
- `[text](https://example.com)` links
- `**bold**`, `*italic*`, `` `code` ``
- fenced code blocks with three backticks
- block quotes with `> `

Do not use tables, footnotes, raw HTML or nested lists deeper than one level.

## Word count

From `blog/`:

```bash
node -e 'const fs=require("fs");for(const f of process.argv.slice(1)){const t=fs.readFileSync(f,"utf8");console.log(t.split(/\s+/).filter(Boolean).length, f)}' content/en/your-file.md
```

Aim for 1050–1200 words. Check every file before you finish.

## Product pages (use the exact URL)

| key | name | English URL | German URL |
| --- | --- | --- | --- |
| agentready-audit | AgentReady Audit | https://actorlanding.codered-engine.workers.dev/en/agentready-audit | https://actorlanding.codered-engine.workers.dev/de/agentready-audit |
| site-health-audit | Site Health Audit | https://actorlanding.codered-engine.workers.dev/en/site-health-audit | https://actorlanding.codered-engine.workers.dev/de/site-health-audit |
| website-uptime-monitor | Website Uptime Monitor | https://actorlanding.codered-engine.workers.dev/en/website-uptime-monitor | https://actorlanding.codered-engine.workers.dev/de/website-uptime-monitor |
| sitemap-broken-link-checker | Sitemap Broken Link Checker | https://actorlanding.codered-engine.workers.dev/en/sitemap-broken-link-checker | https://actorlanding.codered-engine.workers.dev/de/sitemap-broken-link-checker |
| feed-watch | Feed Watch | https://actorlanding.codered-engine.workers.dev/en/feed-watch | https://actorlanding.codered-engine.workers.dev/de/feed-watch |
| tools-mcp-checker | MCP checker | https://tools.codered-engine.workers.dev/mcp-checker | https://tools.codered-engine.workers.dev/de/mcp-checker |
| freetools-json-ld-checker | JSON-LD checker | https://freetools.codered-engine.workers.dev/tools/json-ld-checker | — |
| freetools-security-headers-grader | Security headers grader | https://freetools.codered-engine.workers.dev/tools/security-headers-grader | — |
| tools-security-headers | Security headers builder | https://tools.codered-engine.workers.dev/security-headers | https://tools.codered-engine.workers.dev/de/security-headers |
| sitemap-broken-link-checker | Sitemap Broken Link Checker | https://actorlanding.codered-engine.workers.dev/en/sitemap-broken-link-checker | https://actorlanding.codered-engine.workers.dev/de/sitemap-broken-link-checker |
| audit-api | AgentReady Audit API | https://audit-api.codered-engine.workers.dev/ | https://audit-api.codered-engine.workers.dev/ |
| mcp-server | AgentReady MCP server | https://agentready-mcp.codered-engine.workers.dev/mcp | https://agentready-mcp.codered-engine.workers.dev/mcp |
| freetools-llms-txt-checker | llms.txt checker | https://freetools.codered-engine.workers.dev/tools/llms-txt-checker | https://freetools.codered-engine.workers.dev/tools/llms-txt-checker |
| freetools-robots-ai-checker | AI crawler robots checker | https://freetools.codered-engine.workers.dev/tools/robots-ai-checker | https://freetools.codered-engine.workers.dev/tools/robots-ai-checker |
| freetools-security-headers-grader | Security headers grader | https://freetools.codered-engine.workers.dev/tools/security-headers-grader | https://freetools.codered-engine.workers.dev/tools/security-headers-grader |
| freetools-json-ld-checker | JSON-LD checker | https://freetools.codered-engine.workers.dev/tools/json-ld-checker | https://freetools.codered-engine.workers.dev/tools/json-ld-checker |
| freetools-sitemap-checker | Sitemap checker | https://freetools.codered-engine.workers.dev/tools/sitemap-checker | https://freetools.codered-engine.workers.dev/tools/sitemap-checker |
| tools-robots-txt-generator | robots.txt generator | https://tools.codered-engine.workers.dev/robots-txt-generator | https://tools.codered-engine.workers.dev/de/robots-txt-generator |
| tools-llms-txt-generator | llms.txt generator | https://tools.codered-engine.workers.dev/llms-txt-generator | https://tools.codered-engine.workers.dev/de/llms-txt-generator |
| tools-json-ld-generator | JSON-LD generator | https://tools.codered-engine.workers.dev/json-ld-generator | https://tools.codered-engine.workers.dev/de/json-ld-generator |
| tools-security-headers | Security headers builder | https://tools.codered-engine.workers.dev/security-headers | https://tools.codered-engine.workers.dev/de/security-headers |
| tools-sitemap-checker | Sitemap checker | https://tools.codered-engine.workers.dev/sitemap-checker | https://tools.codered-engine.workers.dev/de/sitemap-checker |
| tools-mcp-checker | MCP checker | https://tools.codered-engine.workers.dev/mcp-checker | https://tools.codered-engine.workers.dev/de/mcp-checker |
| tools-feed-preview | Feed preview | https://tools.codered-engine.workers.dev/feed-preview | https://tools.codered-engine.workers.dev/de/feed-preview |
| tools-uptime-badge | Uptime badge | https://tools.codered-engine.workers.dev/uptime-badge | https://tools.codered-engine.workers.dev/de/uptime-badge |
| tools-agent-readiness | Agent readiness checker | https://tools.codered-engine.workers.dev/agent-readiness | https://tools.codered-engine.workers.dev/de/agent-readiness |
| agentready-site | AgentReady site | https://agentready.codered-engine.workers.dev/ | https://agentready.codered-engine.workers.dev/ |

## Article table

`lang` `slug` | topic | product key | related slugs

### English (30)

1. `what-is-agent-readiness` | agent-readiness | agentready-audit | ai-crawler-access-checklist, semantic-html-for-ai-agents
2. `ai-crawler-access-checklist` | agent-readiness | freetools-robots-ai-checker | what-is-agent-readiness, why-ai-agents-cannot-read-your-site
3. `semantic-html-for-ai-agents` | agent-readiness | tools-agent-readiness | what-is-agent-readiness, why-ai-agents-cannot-read-your-site
4. `why-ai-agents-cannot-read-your-site` | agent-readiness | agentready-audit | what-is-agent-readiness, ai-crawler-access-checklist
5. `llms-txt-guide` | llms-txt | tools-llms-txt-generator | llms-txt-examples, llms-txt-vs-robots-txt
6. `llms-txt-examples` | llms-txt | freetools-llms-txt-checker | llms-txt-guide, llms-txt-mistakes
7. `llms-txt-vs-robots-txt` | llms-txt | tools-robots-txt-generator | llms-txt-guide, llms-txt-mistakes
8. `llms-txt-mistakes` | llms-txt | freetools-llms-txt-checker | llms-txt-guide, llms-txt-examples
9. `what-is-mcp` | mcp | mcp-server | test-your-mcp-server, mcp-tools-list-explained
10. `test-your-mcp-server` | mcp | tools-mcp-checker | what-is-mcp, mcp-tools-list-explained
11. `mcp-tools-list-explained` | mcp | tools-mcp-checker | what-is-mcp, test-your-mcp-server
12. `audit-api-quickstart` | developer-api | audit-api | what-is-mcp, what-is-agent-readiness
13. `structured-data-for-agent-discovery` | structured-data | freetools-json-ld-checker | article-schema-guide, faq-schema-guide
14. `article-schema-guide` | structured-data | tools-json-ld-generator | structured-data-for-agent-discovery, json-ld-validation-errors
15. `faq-schema-guide` | structured-data | freetools-json-ld-checker | structured-data-for-agent-discovery, json-ld-validation-errors
16. `json-ld-validation-errors` | structured-data | freetools-json-ld-checker | article-schema-guide, faq-schema-guide
17. `security-headers-explained` | security-headers | freetools-security-headers-grader | csp-guide, hsts-and-transport-security
18. `csp-guide` | security-headers | tools-security-headers | security-headers-explained, hsts-and-transport-security
19. `hsts-and-transport-security` | security-headers | freetools-security-headers-grader | security-headers-explained, csp-guide
20. `accessibility-basics` | accessibility | site-health-audit | alt-text-guide, keyboard-navigation-audit
21. `alt-text-guide` | accessibility | site-health-audit | accessibility-basics, keyboard-navigation-audit
22. `keyboard-navigation-audit` | accessibility | site-health-audit | accessibility-basics, alt-text-guide
23. `uptime-monitoring-guide` | uptime | website-uptime-monitor | status-page-guide, uptime-badge-guide
24. `status-page-guide` | uptime | website-uptime-monitor | uptime-monitoring-guide, uptime-badge-guide
25. `uptime-badge-guide` | uptime | tools-uptime-badge | uptime-monitoring-guide, status-page-guide
26. `sitemap-hygiene` | sitemaps | freetools-sitemap-checker | broken-link-audit, sitemap-diff-watching
27. `broken-link-audit` | sitemaps | sitemap-broken-link-checker | sitemap-hygiene, rss-feed-hygiene
28. `sitemap-diff-watching` | sitemaps | sitemap-broken-link-checker | sitemap-hygiene, rss-feed-hygiene
29. `rss-feed-hygiene` | sitemaps | feed-watch | sitemap-hygiene, broken-link-audit
30. `site-health-audit-guide` | agent-readiness | site-health-audit | uptime-monitoring-guide, broken-link-audit

### German (10)

31. `agent-readiness-pruefen` | agent-readiness | agentready-audit | llms-txt-erstellen, ki-crawler-robots-txt
32. `llms-txt-erstellen` | llms-txt | tools-llms-txt-generator | agent-readiness-pruefen, ki-crawler-robots-txt
33. `mcp-server-testen` | mcp | tools-mcp-checker | agent-readiness-pruefen, audit-api-nutzen
34. `strukturierte-daten-json-ld` | structured-data | freetools-json-ld-checker | agent-readiness-pruefen, audit-api-nutzen
35. `security-header-setzen` | security-headers | tools-security-headers | barrierefreiheit-grundlagen, sitemap-pruefen
36. `barrierefreiheit-grundlagen` | accessibility | site-health-audit | security-header-setzen, uptime-ueberwachen
37. `uptime-ueberwachen` | uptime | website-uptime-monitor | barrierefreiheit-grundlagen, sitemap-pruefen
38. `sitemap-pruefen` | sitemaps | sitemap-broken-link-checker | security-header-setzen, uptime-ueberwachen
39. `ki-crawler-robots-txt` | llms-txt | agent-readiness-monitor | agent-readiness-pruefen, llms-txt-erstellen
40. `audit-api-nutzen` | developer-api | audit-api | mcp-server-testen, strukturierte-daten-json-ld

## Reference article

`content/en/llms-txt-guide.md` is written and shows the expected shape. Read it
before you write. Do not edit it or any other file outside your assignment.
