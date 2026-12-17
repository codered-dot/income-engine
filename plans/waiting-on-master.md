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
