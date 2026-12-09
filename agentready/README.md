# AgentReady

A free, instant audit that scores how well a website can be read and used by AI agents and AI answer engines.

AgentReady fetches one public page, runs eleven checks worth 100 points, and returns a report with evidence, a letter grade, a prioritized fix list and copy-paste code. Any result has a shareable link and an Open Graph card. There is no signup and no paid API.

**Status:** live at https://agentready.codered-engine.workers.dev. The npm packages `agentready-core` and `agentready-audit` are published. The Apify Actor is not published yet. See [What the owner must do next](#what-the-owner-must-do-next).

## Why this exists

People now ask ChatGPT, Claude, Perplexity, Gemini and Copilot for answers. Those systems must crawl a site, parse it, trust it and quote it. Most sites were built for browsers and search crawlers, not for agents. Common failures:

- `robots.txt` blocks GPTBot, ClaudeBot, PerplexityBot, Google-Extended or CCBot.
- There is no `llms.txt` or MCP discovery file.
- The answer only exists after client-side JavaScript runs.
- JSON-LD is missing, invalid or covers only one entity.
- The server ignores `Accept: text/markdown`.
- No sitemap, feed or OpenAPI description exists.

AgentReady turns those failures into a score, shows the evidence, and gives the fix.

## Architecture

```
                        +---------------------------+
   agentready/web  ---> |                           |
   agentready/cli  ---> |   agentready-core         | ---> one Report shape
   agentready/actor --> |   fetch -> checks -> score|      (score, grade,
                        +---------------------------+       checks, fixes)
```

| Folder | What it is | Runtime |
| --- | --- | --- |
| `core/` | Dependency-light TypeScript engine. All checks, scoring, crawl rules and types. | Node 20+, Cloudflare Workers, any fetch runtime |
| `web/` | Cloudflare Worker app. Landing page, instant audit, `/r/<hash>` reports, PNG share cards. | Cloudflare Workers free plan |
| `cli/` | npm package `agentready-audit`, plus a composite GitHub Action and an example PR workflow. | Node 20+ |
| `actor/` | Apify Actor for bulk audits, with pay-per-event notes. | Apify `actor-node:20` |

The engine is imported by all three surfaces. The score and the fix text cannot drift between the web app, the CLI and the Actor.

## Score model

Eleven checks add up to 100 points:

| Check | Points |
| --- | ---: |
| AI crawler access (`robots.txt` for five bots) | 10 |
| `llms.txt` and `llms-full.txt` | 10 |
| MCP discovery | 6 |
| Markdown content negotiation | 8 |
| Sitemap presence and freshness | 6 |
| Structured data (JSON-LD) | 12 |
| Semantic HTML | 12 |
| Content extractability | 12 |
| Answer-engine signals | 12 |
| Machine interfaces | 6 |
| Performance and safety | 6 |

Grades: A+ 97–100, A 93–96, A- 90–92, B+ 87–89, B 83–86, B- 80–82, C+ 77–79, C 73–76, C- 70–72, D+ 67–69, D 63–66, D- 60–62, F below 60.

Every check is documented in [core/CHECKS.md](core/CHECKS.md): what it tests, why an agent cares, the exact scoring, and the fix with example code.

## Install

The audit engine and the CLI are on npm:

```bash
npm i -g agentready-audit      # the `agentready` command
npx agentready-audit <url>     # one-off run
```

- CLI: https://www.npmjs.com/package/agentready-audit
- Core engine: https://www.npmjs.com/package/agentready-core

## Quick start

Requirements: Node.js 20 or newer.

```bash
cd agentready
npm install
npm run build
npm test
```

`npm test` runs the core suite. The other packages have their own test commands; see [Tests](#tests).

## Build from a clean checkout

These commands work in a fresh clone with Node.js 20 or newer.

```bash
git clone https://github.com/codered-dot/income-engine.git
cd income-engine/agentready
npm ci
npm run typecheck
npm run build
npm test -w agentready-core
npm test -w agentready-audit
npm test -w @agentready/web

cd actor
npm ci
npm run typecheck
npm test
npm run build
```

The root install includes core, CLI and web. The Actor is a separate package with its own lockfile.

### Run the web app locally

```bash
npm run build -w agentready-core
npm run dev -w @agentready/web
# open http://localhost:3003
```

The local server uses an in-memory report store. Reports last until the process stops. No Cloudflare account is needed for local work.

### Run the CLI from source

From the repository root:

```bash
node agentready/cli/dist/bin.js example.com
node agentready/cli/dist/bin.js example.com --json
node agentready/cli/dist/bin.js example.com --markdown --min-score 70
```

Options: `--json`, `--markdown`, `--min-score <0-100>`, `--timeout <ms>`, `--output <file>`, `--no-color`, `--allow-private`, `--help`, `--version`.

Exit codes:

| Code | Meaning |
| ---: | --- |
| 0 | Audit completed. If `--min-score` is set, the score met it. |
| 1 | The audit failed (bad URL, blocked, timeout, network). |
| 2 | The audit completed below `--min-score`. |
| 64 | Usage error. |

The CLI is published as `agentready-audit` on npm, so the command is `npx agentready-audit <url>`. The npm name `agentready` is already used by an unrelated package. A global install gives the short command: `npm install -g agentready-audit` then `agentready <url>`.

### Run the Apify Actor locally

```bash
cd agentready/actor
npm install
npm run build
npx apify-cli run . --input '{"urls":["https://example.com"],"maxConcurrency":1}'
```

The Actor accepts 1–500 URLs, audits with a small concurrency pool, saves one dataset item per URL, and charges the `site-audited` pay-per-event only after a report is saved.

## Deploy the free web app

The web app needs only Cloudflare Workers and KV, both available on the free plan without a card.

```bash
cd agentready
npm install
npm run build
cd web
npx wrangler login
npx wrangler kv namespace create REPORTS
# Copy the id into wrangler.toml, then replace SITE_URL with the final origin.
npx wrangler deploy
```

Cloudflare returns a `*.workers.dev` URL immediately. A custom domain is optional and also free on the same plan. The app works without KV, but reports then live only in one isolate's memory.

The share card generator is dependency-free and measured at about 6 ms median per new card in Node (6.5 KB PNG). A per-isolate cache and long CDN cache cover repeat views. If a future free-plan CPU limit is too tight, put the PNG behind KV or a Cloudflare Cache rule.

### Deploy notes

- `SITE_URL` must be the public origin, without a trailing slash.
- The placeholder KV id in `wrangler.toml` must be replaced before production.
- Pages do not need a build step; `dist/worker.js` is the Worker entry.
- There is no database, no account, no email and no paid service.

## GitHub Action

Copy [`cli/.github/workflows/agentready-pr.yml`](cli/.github/workflows/agentready-pr.yml) to `.github/workflows/` in your repository. Set the repository variable `AGENTREADY_URL` to the page to audit. Optional: set `AGENTREADY_MIN_SCORE` (default 70).

The workflow audits on each pull request, posts or updates one comment marked with `<!-- agentready-report -->`, and fails when the score is below the minimum. The composite Action is in [`cli/action.yml`](cli/action.yml).

The Action runs `npx agentready-audit@latest`. To publish a new version, publish the engine first:

```bash
cd agentready/core && npm publish --access public
cd ../cli && npm publish
```

That step needs the owner's npm account and two-factor approval. Version 0.1.0 of both packages is live.

## Publish the Apify Actor

```bash
cd agentready/actor
npm run build
npx apify-cli login
npx apify-cli push
```

Then open the Actor in Apify Console, go to Monetization, enable pay per event, and add the event name `site-audited`. The README in `actor/` has the suggested pricing and the full input/output reference. The Actor name `agentready-audit` may be taken; change it in `.actor/actor.json` before the first push.

## Crawl rules and privacy

The engine is deliberately conservative:

- Clear user agent: `AgentReadyBot/0.1 (+https://github.com/codered-dot/income-engine)`.
- `robots.txt` is fetched first and respected for the target path and for every redirect hop.
- One request per URL and `Accept` variant. The Markdown probe is the only second request to the same URL, because it needs a different `Accept` header.
- Hard cap of 14 requests per audit. Redirects are capped at 5.
- Per-request timeout 8 s in the core, 9 s in the web app. Whole-audit deadline 25 s in the core, 20 s in the web app.
- Response bodies are capped at 2 MB in the core and 1.5 MB in the web app.
- No login-walled pages. HTTP 401 and login forms stop the audit.
- No cookies, no auth headers, no personal data stored.
- SSRF protection: private, loopback, link-local and metadata addresses are blocked. Non-standard ports are blocked. Cross-domain redirects stop the audit.
- The web app rate limits audits per network in memory (3 per minute, 25 per day) and stores no IP address.
- The only analytics is a page view counter. It is not per visitor.

## Tests

All test runs use fixtures, a mock fetch layer or a local HTTP server. The default suite makes no live network calls.

| Package | Command | Result |
| --- | --- | ---: |
| core | `cd agentready/core && npx vitest run` | 69 passed |
| cli | `cd agentready/cli && npx vitest run` | 31 passed |
| web | `cd agentready/web && npx vitest run` | 26 passed |
| actor | `cd agentready/actor && npx vitest run` | 6 passed |

Build checks:

```bash
cd agentready && npm run typecheck && npm run build
cd agentready/actor && npx tsc --noEmit && npm run build
```

The core suite has one test file per check, parser tests, scoring tests and an integration test against a local `node:http` server.

## How the pieces feed each other

1. **Web** is the front door. A stranger gets a score in about 30 seconds, shares `/r/<hash>`, and the OG card does the marketing in chats and social feeds.
2. **CLI and GitHub Action** put the same score in a developer's terminal and in every pull request. The comment links to the audit rules; the next step is the web report.
3. **Actor** gives agencies and SEO teams bulk audits without a new integration. It uses the identical engine, so a bulk result matches the free web result.
4. **Core** is the single source of truth. A scoring change ships once and appears in all three surfaces.

## Repository conventions

The `income-engine` repository has a global market rule: work is global, no country or region is preferred. AgentReady is English-first because the tool and the AI-agent problem are English-first today; the audit itself works on any language, and `hreflang` and `html lang` are scored.

The repository did not contain `engine/` or `apify/` folders when this product was added. This work adds only `agentready/` and does not modify any other folder.

## What the owner must do next

1. Deploy the web app to Cloudflare (commands above). Done: it runs at https://agentready.codered-engine.workers.dev.
2. Publish `agentready-core` and then `agentready-audit` to npm. Done: both are live at 0.1.0. The name `agentready` is taken by another package.
3. Publish the Apify Actor and enable the `site-audited` event. Needs the owner's Apify login.
4. Put `agentready/cli/.github/workflows/agentready-pr.yml` in the repository and set `AGENTREADY_URL`.
5. Point `SITE_URL` at the final domain and re-run the audit on AgentReady itself.

Deployment and publishing need the owner's accounts.
