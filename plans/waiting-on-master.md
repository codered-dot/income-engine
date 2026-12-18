# Waiting on Master — MandateScope launch and discovery

- Date: 2026-12-17 (Round 16)
- Purpose: channels and actions that need an account, cookie, token, 2FA or spend only Master can give. Everything that needs no spend and no account secret is done in Round 16 (dev.to post, IndexNow submission, `launch/mandatescope/` docs and assets, `/mandatescope/` page).
- Rule: never paste secrets, cookies, tokens or 2FA codes into a file, a post or a commit. Save them in GitHub project secrets or run the step yourself.

| # | Channel / action | What is needed from Master | Why it is blocked here | What happens until then |
| --- | --- | --- | --- | --- |
| 1 | npm publish `mandatescope@1.0.0` | npm account login or automation token with publish rights (2FA/OTP) — e.g. `npm login` on your machine or a granular token in the repo/project secrets | No npm token or 2FA in the repo; npm publish is permanent and public | Not touched. Docs and page use the v1.0.0 release tag quickstart (`git clone --depth 1 --branch v1.0.0 ...` → `node mandatescope/src/cli.js demo`). When the package is live, switch the page/article command to `npx -y mandatescope demo` and verify with `npm view mandatescope version`. |
| 2 | Google Search Console | Google account login/cookie (or DNS/HTML verification access) for the `codered-dot.github.io` property | Google requires account ownership verification; IndexNow does not submit to Google | Sitemap already lists `/mandatescope/`; no Google indexing request was sent |
| 3 | Bing Webmaster Tools (index status view) | Microsoft account login/cookie for the site property | IndexNow already notifies Bing/Yandex/Seznam/Naver, but coverage/index reports need the account | IndexNow submission done via the repo workflow; check the report in `traffic/indexnow/` |
| 4 | x402 $2 paid smoke on Base | Explicit approval for the $2 spend **and** a funded Base wallet private key + CDP API keys (+ hosted API origin and persistent ledger disk) | Spend is closed until Master approves $2; no wallet key, CDP keys or host exist here | Pay door stays closed. Verified locally only (unpaid 402 shape, replay ledger tests). No hosted API. |
| 5 | Hosted review API host | Choice of host from the Round 5 host review (recommended Option A: no hosted API at launch) and host credentials | No host or persistent disk with credentials; opening the door needs Master's decision | Engine, CLI, MCP and self-host server are public; page says hosted review is prepared, not open |
| 6 | Product Hunt launch | Product Hunt account login/cookie and a weekday 12:01 a.m. PT slot; approve the assets/copy | Account and scheduling are Master-only; never ask for upvotes | Copy is ready in `launch/mandatescope/product-hunt-draft.md`; assets are public in `launch/mandatescope/` |
| 7 | Hacker News, Reddit, Lobsters, LinkedIn, X, Bluesky, Mastodon | Brand account logins/cookies (or Master posts them) | No account secrets in the repo; platform rules require a real account history for some | Launch copy is ready in `plans/MANDATESCOPE-LAUNCH.md`; nothing posted |
| 8 | Hashnode, Medium, Substack, Indie Hackers, Peerlist, HackerNoon | Account logins for the CodeRed brand (Substack free tier only, no paid subscriptions) | Account secrets are Master-only | Copy ready in `plans/MANDATESCOPE-LAUNCH.md` |
| 9 | MCP registries (Smithery, Glama, mcp.so, PulseMCP) and software directories | GitHub/account logins to submit or claim the server/profile | Submission forms need a signed-in account | Copy ready in `mandatescope/distribution/`; not submitted |
| 10 | Hugging Face, Kaggle, Zenodo, AlternativeTo, SaaSHub, BetaList, F6S, Crunchbase | Account logins; no paid placement or paid programs | Account secrets are Master-only; free options only | Copy ready in the distribution kit; not submitted |

## Not blocked (completed in Round 16)

- dev.to post on the `codered-engine` account via the existing repo pipeline (`scripts/publish-devto.mjs` + `DEVTO_API_KEY` secret in GitHub Actions).
- IndexNow submission for the MandateScope URL via the existing `indexnow` workflow and `scripts/indexnow-submit.mjs`.
- Public launch docs and assets in `launch/mandatescope/`, and the `/mandatescope/` page update (CTA, CLI quickstart, links to spec and v1.0.0 release).
- Standing law recorded in `freelance/RAIL-NOTES.md`; all work used self-built repo tools only, no downloaded skills.

## Round 17 (2026-12-18): revenue audit and discovery

No secrets, cookies, tokens or 2FA were requested or used. Items that need Master, new or still open:

| # | Channel / action | What is needed from Master | Why it is blocked here | What happens until then |
| --- | --- | --- | --- | --- |
| 11 | Confirm `codered.engine@gmail.com` is read (or change it) | Confirm the mailbox behind the email address on `/hire/`, `/start/`, `/tools/` and the Stripe GEO tier confirmation receives mail; the connected Gmail app account is `tasdit44@gmail.com` | If a €149/€299/€499 buyer emails the site URL to an unread address, delivery stalls; only Master can confirm or change mailboxes / Stripe confirmation text | Page states the URL step and the address truthfully; no paid traffic is sent to the offer until confirmed |
| 12 | Refresh the Data API index (168 scored of 300, last scan 2026-12-11; AI Index shows a different count) | Fix/rerun the ingest Worker + D1 (source not in this repo) | Home band now sells Data API Pro at $19/month or $190/year and links the live pricing page + Stripe checkout; stale scores are the biggest trust risk for a paying subscriber | Checkout links verified HTTP 200 (no payment made); pricing page shows "last index scan, on 2026-12-11" truthfully |
| 13 | npm publish `mandatescope@1.0.0` (still open from #1) | npm token/2FA as in row 1 | Same | Round 17 dev.to post and new answer page use the v1.0.0 tag quickstart; switch to `npx -y mandatescope` only after publish |
| 14 | Existing awesome-list PRs (6 on awesome-geo, awesome-aeo-geo, awesome-llms-txt, awesome-web-tools) | Maintainer review; nothing to do | Still open on 2026-12-18 (checked via GitHub API); no nudge sent (no contact with real people this round) | Wait; do not re-submit |
| 15 | Data API Pro monthly/yearly checkout links (verified 200, no purchase) | Nothing now; optional test purchase if Master wants to verify fulfilment end to end | A real test purchase spends money; spend is closed | Links are on the home band and `/tools/`; pricing page has the same links |

Round 17 done without Master: home/DE start band with visible prices and links to the €149/€299/€499 audit page, Data API Pro pricing and checkout links, MandateScope and the new answer page; `/tools/` developer/standard links; new answer page `/mandatescope/ai-agent-purchase-dispute/`; `llms-full.txt` 404 fixed and both MandateScope pages added to `llms.txt`/`llms-full.txt`; stale Watch link in `llms.txt` fixed; sitemap + IndexNow + dev.to cross-post; GitHub repo topics expanded (owned, no account secret needed). Not done on purpose: no new third-party PRs/issues/comments (rule: do not send messages to real people).
