# AgentReady roadmap

Three moves, in order, that would grow usage fastest. Each is small enough to ship without a paid service.

## 1. Ship the npm package and the score badge

**Why:** the GitHub Action and `npx agentready-audit` are the cheapest distribution that exists. Every install puts the tool in a developer's terminal and every PR comment puts the score in front of a team. A badge does the same for public READMEs, without an ad spend.

**Scope**
- Publish `agentready-core` and `agentready-audit` to npm (owner action). Done at 0.1.0. The short `agentready` name is taken by an unrelated package.
- Add a badge endpoint: `GET /r/<hash>/badge.svg` with the score and grade, plus a short Markdown snippet on each report.
- Put the badge and the Action in the README of the repository itself.
- Add `agentready init` to write a starter workflow into a project.

**Measure:** weekly npm installs, Action runs, and the share of reports opened from a badge or a PR comment rather than the landing page.

## 2. Close the loop: fix pack, re-audit, diff

**Why:** one audit is a visit. A fix-and-verify loop is a habit. The report already knows the exact missing files and code. Make the next step one click.

**Scope**
- Generate a downloadable fix pack from a report: `robots.txt` lines, `llms.txt` skeleton filled from the page, JSON-LD for the detected business, and the security headers block.
- Re-audit button that runs the same URL again and shows a before/after diff per check.
- Keep both reports public and linked, with no account. The URL is still the identity.
- Add a share text that names the weakest check and the points it costs, because that is the part people send to a colleague.

**Measure:** re-audit rate within seven days and the number of reports that improve by 10 points or more.

## 3. Make bulk audits a real channel: agency reports and an MCP tool

**Why:** agencies, SEO consultants and platform teams audit many sites. The Apify Actor already handles 500 URLs and charges per audit. The next step is to make the output something they can send to a client, and to expose the audit as an MCP tool so other agents can call it.

**Scope**
- A white-label bulk report: one PDF or HTML page with the portfolio score, each site's weakest check and the fix list. No new engine logic.
- Stripe-free delivery: the Actor dataset plus a signed share link for each report.
- Publish an MCP server that exposes `audit_site`, `get_report` and `explain_check`. The web app already publishes a server card; wire the tools behind it.
- Keep the free single audit. Bulk is the paid edge, not a paywall on the score.

**Measure:** Actor runs with more than 10 URLs, repeat customers, and MCP tool calls from third-party agents.

## Not on the roadmap

- A leaderboard of "most agent-ready" sites built from unverified or sampled data. It would be easy to game and would damage trust.
- Email capture or accounts. The product works without identity, and the privacy promise is part of the offer.
- Ranking or citation guarantees. The audit measures readiness, not ranking. A site can pass and still lose a citation to a better page.
