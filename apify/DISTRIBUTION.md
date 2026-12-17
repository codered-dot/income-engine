# Distribution kit: AgentReady and the Codered tools

Checked and executed on **16–17 December 2026 (UTC)**. No account was created. No money was
spent. No email was sent. No run was faked.

The goal is the first real users and runs. Every entry below is a free place that really accepts
listings, checked against the live page on the date above. Where a login or an email is needed,
the step is marked **OWNER** and written as one line in section 5.

## 1. What we distribute

| Tool | Canonical URL | Notes |
| --- | --- | --- |
| AgentReady web audit | https://agentready.codered-engine.workers.dev/ | Free, 11 checks, no account |
| AgentReady MCP server | https://agentready-mcp.codered-engine.workers.dev/mcp | Free Streamable HTTP, 4 tools, no key |
| AgentReady MCP server card | https://agentready-mcp.codered-engine.workers.dev/.well-known/mcp/server-card.json | JSON card served by the Worker |
| AgentReady CLI | https://www.npmjs.com/package/agentready-audit | npm `agentready-audit` 0.1.0, MIT |
| AgentReady engine | https://www.npmjs.com/package/agentready-core | npm `agentready-core` 0.1.0, MIT |
| Free browser checks | https://codered-dot.github.io/income-engine/tools/ | 16 tools: llms.txt, robots.txt, headers, JSON-LD, sitemaps |
| AI Readiness Index | https://aiindex.codered-engine.workers.dev/ | 105 public sites scored, daily data |
| Apify Store portfolio | https://apify.com/codered_engine | 18 public Actors, prices $0.002 to $0.03 per event |
| Apify directory page | https://actorlanding.codered-engine.workers.dev/directory | Price and one real sample row per Actor |
| Blog (English) | https://codered-dot.github.io/income-engine/ | 60 articles in the root export |
| Blog (German) | https://codered-dot.github.io/income-engine/de/ | 31 articles |
| Machine index | https://codered-dot.github.io/income-engine/llms.txt | Short index for agents |
| Full machine index | https://codered-dot.github.io/income-engine/llms-full.txt | Full catalogue, added in this pass |
| Source | https://github.com/codered-dot/income-engine | MIT |

Fixed values for every listing: **name** `AgentReady MCP` (directory listings) or `AgentReady`
(web tool listings), **contact** `agentmarkets@codered-engine.workers.dev`, **licence** MIT,
**category** Developer Tools (or the closest category on the directory).

## 2. Executed and proven in this pass

### 2.1 GitHub repository and README

- [x] Repository description, homepage and topics updated through the GitHub API.
  - Description: `Free tools that check whether AI agents can read a website: llms.txt, AI crawler rules, JSON-LD, sitemaps, MCP and Markdown. AgentReady MCP, CLI and 18 Apify Actors.`
  - Homepage: `https://codered-dot.github.io/income-engine/`
  - Topics: `ai-agents`, `llms-txt`, `mcp`, `ai-readiness`, `seo`, `web-audit`, `apify`, `apify-actors`
- [x] `README.md` has a new section "Tools for agents and developers" with the AgentReady web
  audit, the MCP endpoint, npm, the free checks, the Apify Store, the Actor directory, the AI
  Readiness Index and this kit.
- [x] Proof: `GET https://api.github.com/repos/codered-dot/income-engine` returns the new
  description, homepage and topics. `GET .../contents/README.md?ref=main` contains the section.

### 2.2 Machine-readable files on the live site (GitHub Pages)

- [x] `migrate/lib/agent-files.mjs` writes two files on every build:
  - `/.well-known/mcp/server-card.json` — the AgentReady MCP server card (same body the Worker
    serves: name, 4 tools, endpoint, auth `none`, pricing `free`).
  - `/llms-full.txt` — the full catalogue: the short `llms.txt` content, the 4 MCP tools, the
    npm packages, and all 18 public Apify Actors with price, charge event, link and one-line
    output summary.
- [x] `llms.txt` gets a new "Machine files" block that links `llms.txt`, `llms-full.txt` and the
  MCP server card. The same build adds the 8 public Actors that were missing from "Product
  pages" (the snapshot named 10 of 18) and the Apify Store link, so all 18 public Actors are
  named. `migrate/snapshot/blog/llms.txt` stays unchanged; `agent-files.mjs` does the edit.
- [x] Proof: `GET https://api.github.com/repos/codered-dot/income-engine/contents/apify/DISTRIBUTION.md`
  and the workflow run for the Pages deploy listed in section 2.6. Live URLs:
  `https://codered-dot.github.io/income-engine/llms-full.txt` and
  `https://codered-dot.github.io/income-engine/.well-known/mcp/server-card.json` answer 200.
- [x] Sitemaps and robots verified live and left unchanged because they are already complete:
  `sitemap-index.xml` lists `sitemap.xml`, `sitemap-de.xml`, `tools/sitemap.xml`, `hire/sitemap.xml`
  and `blog/sitemap.xml`; `robots.txt` allows every AI crawler, names the sitemaps and blocks
  `/reports/`. `/tools/llms.txt` and `/ai.txt` answer 200.
- [x] IndexNow: dispatched the `indexnow` workflow on `main` (run
  [49939047310](https://github.com/codered-dot/income-engine/actions/runs/49939047310), event
  `workflow_dispatch`, head `4e99c8e6`). It finished `success` at 00:15:49 UTC. The report in
  `traffic/indexnow/latest.json` and `traffic/indexnow/2026-12-17.json` records 449 sitemap
  URLs, 449 accepted with HTTP 200 and 0 failed (generated 00:12:30 UTC, committed as
  `175e2c72c2192964fd7d3a496f7e3589f231acb1`).

### 2.3 Directory listings sent without an account

| Directory | Submit URL | What we sent | Response and state (17 Dec 2026 UTC) |
| --- | --- | --- | --- |
| Agents Index | https://agentsindex.org/submit/ | Copy A (AgentReady MCP) | HTTP 200, id `smxqso7oq1c6i15`, plan `free`, status `pending`; checked again at `/api/submission/smxqso7oq1c6i15` |
| AgentStackd | https://agentstackd.com/submit | Copy B (AgentReady web audit) | HTTP 200 `{"ok":true,"via":"silentforms"}`; `/submit/thanks/` answers 200 |
| MCPALL | https://mcpall.com/submit | Copy A (AgentReady MCP) | First POST HTTP 400 "take a moment"; second POST HTTP 409 "This repository is already listed or awaiting review." State: awaiting review or already listed |

### 2.4 Live listings confirmed today

| Listing | URL | Proof |
| --- | --- | --- |
| MCP Collection | https://mcpcollection.com/server/agentready-mcp | HTTP 200; page title "AgentReady MCP MCP Server \| MCP Collection"; 4 tools, MIT, remote endpoint verified |
| mcpservers.org | https://mcpservers.org/servers/agentready-codered-engine-workers-dev | Found in the public search index on 16 Dec; the site's bot check answers 403 to the command line, so the page can only be confirmed in a browser or by search |
| npm CLI | https://www.npmjs.com/package/agentready-audit | Version 0.1.0, published 9 Dec 2026, maintainer `codered-engine`; 397 downloads in the last week (npm API, 15 Dec) |
| npm engine | https://www.npmjs.com/package/agentready-core | Version 0.1.0, published 9 Dec 2026, maintainer `codered-engine`; 441 downloads in the last week |
| dev.to | https://dev.to/codered-engine | 28 articles live; 4 published on 16 Dec by the `devto-publish` workflow, all listed in `traffic/posts/published.json`: https://dev.to/codered-engine/what-chatgpt-gemini-and-perplexity-crawlers-are-allowed-to-read-on-40-real-sites-2g6d, https://dev.to/codered-engine/llmstxt-and-robotstxt-that-survive-ai-crawlers-the-exact-lines-jpk, https://dev.to/codered-engine/from-84-to-95-on-the-same-site-in-two-days-reading-two-stored-audit-runs-4g76, https://dev.to/codered-engine/a-page-view-counter-with-no-server-github-release-asset-downloads-1n5o |
| Apify Store | https://apify.com/codered_engine | 18 Actors `isPublic: true` and `isListed: true` on `GET /v2/acts/{id}`; the 19th (`audit-api-gateway`) is private; every public Actor has `totalUsers: 1` (our account), so no outside user yet |

### 2.5 What this pass did not do

- No account was created on any directory, GitHub, npm or dev.to.
- No payment was made. Paid listings were excluded.
- No email was sent. Email-only directories are owner steps.
- No Apify run was started and no usage number was changed.

### 2.6 Commit and deploy proof

Filled in; see section 6.

## 3. Free directories and channels: full audit

Status values: **LIVE** (our listing is public), **PENDING** (submitted, in review), **OWNER**
(needs your account, login, email or captcha in a browser), **BLOCKED** (site down or broken),
**PAID** (no free route), **CLOSED** (service ended), **WAIT** (submissions paused).

### 3.1 MCP server directories

| Directory | URL | Free? | Account needed? | Required | Status |
| --- | --- | --- | --- | --- | --- |
| MCP Collection | https://mcpcollection.com/submit | Yes | No | Name, tagline, description, endpoint, category, contact email | **LIVE** — https://mcpcollection.com/server/agentready-mcp |
| mcpservers.org | https://mcpservers.org/submit | Yes (free plan) | No | Name, category, description, site URL, remote URL, auth = none, email | **LIVE** — /servers/agentready-codered-engine-workers-dev (bot check blocks curl) |
| MCPALL | https://mcpall.com/submit | Yes (Community Listing $0; optional Featured promo also $0) | No | Repo URL, website, category, description (max 500), email, time on page | **PENDING** — submit returned 409 "already listed or awaiting review"; not in the site's 1221-URL sitemap at 00:13 UTC |
| Agents Index | https://agentsindex.org/submit/ | Yes (free plan) | No | Name, website, MCP URL, repo, description (max 500), category, email | **PENDING** — id `smxqso7oq1c6i15` |
| mcp.site | https://mcp.site/submit | Yes | No, but Cloudflare Turnstile | Name, category, GitHub URL, hosted URL, description (max 200), email; repo needs README, licence, working HTTPS endpoint and stated auth | **OWNER** — captcha blocks a script; submit Copy A in a browser |
| The Clean Site / Brandlisted | https://thecleansite.com/submit/ (redirects to https://brandlisted.com/submit/) | Yes | Yes — sign in or create account | Sign in, then product facts and source links | **OWNER** — account |
| Serverdex | https://serverdex.io/submit | Yes, with one followed link back to serverdex.io on our site | No account, but email confirmation | Backlink on our site, description, repo and homepage, email confirm | **OWNER** — decide on the backlink; then submit Copy A |
| MCP Server Atlas | https://mcpserversatlas.com/submit | Yes | Yes — free account with confirmed email (GitHub or Google) | Account, repository or remote URL, name, description, email | **OWNER** — account |
| Tulimoa | https://tulimoa.com/submit | Yes | Yes — dashboard account (max 2 listings per account) | Long form: URL, name, tagline, about, key features, category, pricing, 60-minute test task, sample, review answers | **OWNER** — account; lower priority because of the form length |
| MCP Hunter | https://mcp-hunter.com/submit | Yes (free weekly launch) | Yes — sign in | Account, server details | **OWNER** — account |
| MCP Market | https://mcpmarket.com/submit | Free review reported (paid $29 optional) | Unclear; page is behind a Vercel security checkpoint | Repo or remote URL | **OWNER** — open in a browser and submit Copy A if the free route is shown |
| HookMCP | https://hookmcp.com/submit/ | Yes | Email only | Email to `submit@hookmcp.com` with the fields on the page, plus the "Listed on HookMCP" badge in our README | **OWNER** — email and badge decision |
| Few Servers | https://www.fewservers.com/mcp/submit | Yes | Form ends with an email step | Server name, repo or registry URL, description, contact email, then email `hello@fewservers.com` | **OWNER** — email |
| Official MCP Registry | https://registry.modelcontextprotocol.io/ | Yes | Yes — GitHub device login (`mcp-publisher login github`) | `apify/distribution/agentready-mcp/server.json`, GitHub namespace `io.github.codered-dot` | **OWNER** — root listing; search `codered` returns 0 today |
| Glama | https://glama.ai/mcp/connectors | Yes (claim free; paid boosts excluded) | Yes — sign up (GitHub, Google, email) | Account, add hosted connector endpoint, or claim once the official registry picks it up (syncs hourly) | **OWNER** — do after the official registry |
| LobeHub | https://lobehub.com/mcp | Yes | Yes — LobeHub sign-in and GitHub verification through its CLI | Sign-in, publish flow | **OWNER** — optional, lower priority |
| awesome-mcp-servers (punkpeye) | https://github.com/punkpeye/awesome-mcp-servers | Yes | Yes — GitHub account | Pull request with one line in the right category; line must link the Glama listing | **OWNER** — after Glama; Copy D |
| awesome-remote-mcp-servers | https://github.com/wong2/awesome-mcp-servers | Yes | Yes — GitHub account | Pull request for a remote server | **OWNER** — optional |
| PulseMCP | https://www.pulsemcp.com/submit | Not stated | — | Submissions paused since 3 Sep 2026; it reads the official registry | **WAIT** |
| mcp.so | https://mcp.so/submit | No — paid one-time listing shown ($39 to $69 in checks) | — | — | **PAID** — excluded |
| MCPfinder | https://mcpfinder.org/submit | No — $10 or $25 | — | — | **PAID** — excluded |
| Smithery | https://smithery.ai/ | — | — | Service stopped 31 Oct 2026; no submission route | **CLOSED** |
| MCP Server Spot | https://www.mcpserverspot.com/ | Was free | — | Accepted on 10 Dec, but on 17 Dec the site returned HTTP 402 `DEPLOYMENT_DISABLED` | **BLOCKED** — not live |
| MCP Server Hub | https://mcpserverhub.com/submit | Claimed free | — | Submit page renders no form | **BLOCKED** |
| Claude Connectors Directory | https://claude.ai/directory/manage | No free plan: needs a paid Claude plan | Yes | Remote HTTPS only, tool titles, annotations, docs, privacy, support, icon | **NOT FREE** — excluded |
| OpenAI plugins directory | https://platform.openai.com/plugins | No fee stated | Yes — organisation owner and business verification | Stable HTTPS MCP URL, OAuth, domain verification, privacy, terms, test cases, video | **OWNER** — later, not a quick listing |

### 3.2 AI tool directories and developer channels (AgentReady web audit)

| Channel | URL | Free? | Account needed? | Required | Status |
| --- | --- | --- | --- | --- | --- |
| AgentStackd | https://agentstackd.com/submit | Yes | No — no account, no captcha | Tool name, website, category, description (40+ chars), name, email, time on page | **PENDING** — HTTP 200 `{"ok":true}` |
| FutureTools | https://futuretools.io/submit-a-tool | Yes | No account shown, captcha | Tool name, URL, short description, category, pricing tier, name, email | **OWNER** — captcha; submit Copy B in a browser |
| AZN8 | https://azn8.com/submit | Yes (free forever; paid featured excluded) | Yes — redirects to sign-up; email verification | Account, product details | **OWNER** — account |
| AgentScout | https://agentscouthq.com/submit.html | Yes (free community listing, 10-day review) | Yes — sign in / sign up | Account, Turnstile, tool details | **OWNER** — account |
| AI Tool Index | https://aitoolindex.org/submit/ | Yes (free editorial queue) | No account; the form opens an email to `kasey@aitoolindex.org` | Tool name, URL, category, pricing, description, contact email | **OWNER** — email |
| Product Hunt | https://www.producthunt.com/ | Yes | Yes | Account, launch page, assets; follow the site rules, never ask for votes | **OWNER** — optional launch |
| Hacker News (Show HN) | https://news.ycombinator.com/showhn.html | Yes | Yes | Account; must follow the Show HN rules; post as the maker | **OWNER** — optional launch |
| AlternativeTo | https://alternativeto.net/ | Yes (free suggestion queue) | Yes | Account, suggest the tool as an alternative | **OWNER** — optional |
| There's An AI For That | https://theresanaiforthat.com/submit/ | Paid options reported; site answers 403 | Yes | — | **NOT VERIFIED** — not used |
| GitHub repo metadata | https://github.com/codered-dot/income-engine | Yes | GitHub account (already ours) | Description, homepage, topics | **DONE** — section 2.1 |
| npm | https://www.npmjs.com/package/agentready-audit | Yes | npm account `codered-engine` for new versions | Publish a new version | **LIVE** — 0.1.0 at 9 Dec 2026 |
| dev.to | https://dev.to/codered-engine | Yes | dev.to account; `DEVTO_API_KEY` secret is already set in Actions | Post record in `traffic/posts/<slug>/record.json` with status `ready` and the slug in `traffic/posts/RELEASE` | **LIVE** — 28 posts, 4 published 16 Dec |
| GitHub Pages machine files | https://codered-dot.github.io/income-engine/llms.txt | Yes | None | llms.txt, llms-full.txt, server card, sitemaps, robots | **DONE** — section 2.2 |
| Existing awesome-list PRs | 8 open PRs (see below) | Yes | GitHub account (already opened) | Maintainer review | **WAITING** — no action |

Open awesome-list pull requests opened on 12–13 December (all still open on 16 December):

- https://github.com/tentenco/awesome-geo/pull/38
- https://github.com/RankSpotAI/awesome-geo-tools/pull/56
- https://github.com/Altyzo/awesome-aeo-geo/pull/31
- https://github.com/arenza-ai/awesome-geo/pull/5
- https://github.com/BrethofAI/awesome-llms-txt/pull/56
- https://github.com/NwabKhan/awesome-web-tools/pull/260
- https://github.com/mcpmux/mcp-servers/pull/433
- https://github.com/remotemcplist/servers/pull/217

## 4. Exact copy

Do not change these strings per site except to fit a field limit. Character counts are shown so a
limit is never hit by accident.

### Copy A — AgentReady MCP (MCP directories)

- **Name:** `AgentReady MCP`
- **Tagline (55 chars):** `Score any public page for AI readiness in one MCP call.`
- **Short description (147 chars, for 200-character fields):**
  `Free MCP server that scores a public page out of 100 for AI readiness: AI crawler rules, llms.txt, MCP discovery, Markdown and JSON-LD, with fixes.`
- **Long description (453 chars, for 500-character fields):**
  `AgentReady MCP scores a public web page for how well AI agents can read, cite and recommend it. It returns a score out of 100, the failed checks with evidence, and the fixes worth the most points. Four free tools: audit_site, check_llms_txt, check_ai_crawlers and compare_sites. No account and no key. Streamable HTTP endpoint at https://agentready-mcp.codered-engine.workers.dev/mcp; MIT-licensed source at https://github.com/codered-dot/income-engine.`
- **Website:** `https://agentready.codered-engine.workers.dev/`
- **MCP endpoint:** `https://agentready-mcp.codered-engine.workers.dev/mcp`
- **Repository:** `https://github.com/codered-dot/income-engine`
- **Server card:** `https://agentready-mcp.codered-engine.workers.dev/.well-known/mcp/server-card.json`
- **Category:** `Developer Tools` (MCPALL: `developer-tools`; Agents Index: `developer`)
- **Auth:** `None`
- **Price:** `Free`
- **Licence:** `MIT`
- **Contact email:** `agentmarkets@codered-engine.workers.dev`
- **Tools:**
  - `audit_site` — score one public page out of 100 with 11 checks; returns failed checks with evidence and fixes.
  - `check_llms_txt` — check the `llms.txt` part only, including `/llms-full.txt` and link quality.
  - `check_ai_crawlers` — read `robots.txt` as GPTBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot would.
  - `compare_sites` — audit two pages and return both scores, the gap per check and the shared failures.

### Copy B — AgentReady web audit (AI tool directories)

- **Name:** `AgentReady`
- **URL:** `https://agentready.codered-engine.workers.dev/`
- **Tagline (52 chars):** `Free instant audit: can AI agents read your website?`
- **Short description (148 chars, for 200-character fields):**
  `Free instant audit that scores any public page out of 100 for how well AI agents can read it, with the failed checks, evidence and copy-paste fixes.`
- **Long description:**
  `AgentReady fetches one public page, runs 11 checks worth 100 points, and returns a score, a letter grade, the evidence for each failed check and a prioritized fix list with copy-paste code. It checks robots.txt rules for five AI crawlers, llms.txt, MCP discovery, Markdown content negotiation, sitemaps, JSON-LD, semantic HTML, content extractability, answer-engine signals, machine interfaces, speed and safety. Free, no signup. Also available as an MCP server and an npm CLI.`
- **Category:** `Developer Tools` or `AI Search Visibility`
- **Pricing tier:** `Free`
- **Maker / name:** `CodeRed Engineering`
- **Contact email:** `agentmarkets@codered-engine.workers.dev`

### Copy C — Official MCP Registry

The file is committed at `apify/distribution/agentready-mcp/server.json` (schema `2025-12-11`,
name `io.github.codered-dot/agentready`, remote Streamable HTTP endpoint, 4 tools, MIT). Run from
the repository root:

```bash
cd apify/distribution/agentready-mcp
mcp-publisher login github
mcp-publisher publish server.json
curl -s "https://registry.modelcontextprotocol.io/v0/servers?search=codered"
```

### Copy D — awesome-mcp-servers (after the Glama listing exists)

Add this line in the right category (replace the Glama URL with our listing URL):

```markdown
- [AgentReady MCP](<Glama listing URL>) - Free audit of any public page for AI readiness: AI crawler rules, llms.txt, MCP discovery, Markdown and JSON-LD.
```

### Copy E — GitHub repository metadata

- Description: `Free tools that check whether AI agents can read a website: llms.txt, AI crawler rules, JSON-LD, sitemaps, MCP and Markdown. AgentReady MCP, CLI and 18 Apify Actors.`
- Homepage: `https://codered-dot.github.io/income-engine/`
- Topics: `ai-agents`, `llms-txt`, `mcp`, `ai-readiness`, `seo`, `web-audit`, `apify`, `apify-actors`

### Copy F — optional badge lines (owner decision)

- Serverdex (if the backlink is approved): `<a href="https://serverdex.io/">Serverdex — MCP server directory</a>`
- HookMCP: add the badge code shown on https://hookmcp.com/submit/ near the top of the README, then send the listing details to `submit@hookmcp.com`.

## 5. Steps only the owner can do (one line each)

1. **Official MCP Registry:** run `cd apify/distribution/agentready-mcp && mcp-publisher login github && mcp-publisher publish server.json` (free; GitHub login for `codered-dot`).
2. **Glama:** sign in at https://glama.ai/mcp/connectors and add the hosted connector `https://agentready-mcp.codered-engine.workers.dev/mcp` with Copy A (free; do it after the registry, which it reads hourly).
3. **mcp.site:** open https://mcp.site/submit in a browser and submit Copy A (free; Turnstile captcha).
4. **FutureTools:** open https://futuretools.io/submit-a-tool and submit Copy B (free; captcha).
5. **The Clean Site / Brandlisted:** create an account at https://brandlisted.com/submit/ and submit Copy A or B (free).
6. **MCP Server Atlas:** create an account at https://mcpserversatlas.com/submit and submit Copy A (free).
7. **MCP Market:** open https://mcpmarket.com/submit in a browser and submit Copy A if the free review route is shown (free; skip any paid option).
8. **MCP Hunter:** sign in at https://mcp-hunter.com/submit and submit Copy A for the free weekly launch.
9. **Serverdex:** add the backlink from Copy F to the README if you approve it, then submit Copy A at https://serverdex.io/submit and confirm the email (free).
10. **HookMCP:** add the HookMCP badge from Copy F to the README and email the listing fields to `submit@hookmcp.com` (free; email is yours).
11. **Few Servers:** send the server details from https://www.fewservers.com/mcp/submit to `hello@fewservers.com` (free; email is yours).
12. **AI Tool Index:** send Copy B through https://aitoolindex.org/submit/ (the form opens an email to `kasey@aitoolindex.org`; free).
13. **AgentScout:** create an account at https://agentscouthq.com/submit.html and submit Copy B (free community listing).
14. **AZN8:** sign up at https://azn8.com/submit and submit Copy B (free; email verification).
15. **Tulimoa:** sign in at https://tulimoa.com/submit and submit Copy B (free; long form; max 2 per account).
16. **awesome-mcp-servers:** after Glama, open a PR adding the Copy D line to the list (free; GitHub account).
17. **awesome-remote-mcp-servers:** open a PR for the remote endpoint at https://github.com/wong2/awesome-mcp-servers (free; GitHub account; optional).
18. **LobeHub:** sign in at https://lobehub.com/mcp and publish through its CLI with GitHub verification (free; optional, lower priority).
19. **Claude Connectors Directory:** skip unless you already pay for a Claude plan; it needs a paid plan (no spend otherwise).
20. **OpenAI plugins directory:** apply at https://platform.openai.com/plugins only if you can complete business verification, OAuth and the test video (no fee stated).
21. **PulseMCP:** do nothing; it paused submissions and reads the official registry when it reopens.
22. **Product Hunt / Show HN / AlternativeTo (optional):** launch AgentReady with Copy B from your own accounts; follow each site's rules and never ask for votes.
23. **npm:** no action now; when a new CLI version is ready, run `npm publish` in `agentready/core` and then `agentready/cli` (account `codered-engine`).

## 6. Commit and deploy proof

Proven on 17 December 2026 (UTC).

- `main` commits:
  - `630107d64f90b6a2a727771aa2daa583510e49ff`: `README.md`, `migrate/build.mjs`, `migrate/lib/agent-files.mjs`, `migrate/lib/agentready-mcp-card.json`
  - `4e99c8e6a29f8f17e1fe77d4a4eec3e47a3a0771`: `apify/DISTRIBUTION.md`, `apify/distribution/audit-2026-12-17.json`, `apify/distribution/agentready-mcp/server.json`
  - `4002470c3dd0be020c0e2e5e16f7f5126d13925a`: proof section, IndexNow result, corrected Altyzo link, MCPALL sitemap check
  - the commit that last changed this file: Copy A long description now reads "public web page" in both places, so it matches the 453-character count and the text sent to Agents Index and AgentStackd
- GitHub Actions `pages` push run [49938631900](https://github.com/codered-dot/income-engine/actions/runs/49938631900) on head `630107d6` completed `success` (created 00:09:50 UTC, updated 00:10:57 UTC).
- Live checks after the deploy (user agent `codered-dist-check/1.0`):
  - `GET /llms-full.txt`: 200, 49242 bytes, `text/plain; charset=utf-8`; holds the 4 MCP tool names and all 18 public Actors with prices.
  - `GET /.well-known/mcp/server-card.json`: 200, 3033 bytes, `application/json; charset=utf-8`; name `agentready`, 4 tools, endpoint `https://agentready-mcp.codered-engine.workers.dev/mcp`, auth `none`, pricing `free`.
  - `GET /llms.txt`: 200, 43366 bytes, `text/plain; charset=utf-8`; 18 Actor lines, 11 direct Store Actor links (3 old + 8 new), the Store line, one `## Machine files` block and one `AgentReady Audit API` line.
  - `GET /sitemap-index.xml` 200; `/sitemap.xml` 200; `/robots.txt` 200; `/ai.txt` 200; `/tools/llms.txt` 200.
- GitHub API readback:
  - `GET https://api.github.com/repos/codered-dot/income-engine`: description `Free tools that check whether AI agents can read a website: llms.txt, AI crawler rules, JSON-LD, sitemaps, MCP and Markdown. AgentReady MCP, CLI and 18 Apify Actors.`; homepage `https://codered-dot.github.io/income-engine/`; topics `ai-agents`, `ai-readiness`, `apify`, `apify-actors`, `llms-txt`, `mcp`, `seo`, `web-audit`.
  - `GET /contents/README.md?ref=main`: blob `0e6f8d5a`, size 7348, contains the section "Tools for agents and developers".
  - `GET /contents/migrate/build.mjs?ref=main`: blob `8f68a713`, size 4908.
  - `GET /contents/migrate/lib/agent-files.mjs?ref=main`: blob `dfde16ac`, size 11230.
  - `GET /contents/migrate/lib/agentready-mcp-card.json?ref=main`: blob `d45672f3`, size 2731.
  - `GET /contents/apify/distribution/agentready-mcp/server.json?ref=main`: blob `d6b87fb6`, size 2115.
- IndexNow: run [49939047310](https://github.com/codered-dot/income-engine/actions/runs/49939047310) (`workflow_dispatch` on `main`, head `4e99c8e6`) completed `success` at 00:15:49 UTC. Commit `175e2c72c2192964fd7d3a496f7e3589f231acb1` adds `traffic/indexnow/latest.json` and `traffic/indexnow/2026-12-17.json`: 449 URLs submitted, 449 accepted (HTTP 200), 0 failed, generated at 00:12:30 UTC.
