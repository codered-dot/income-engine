# MandateScope distribution kit

Status: **prepared, not fired.** Nothing in this folder has been posted, published or sent. Every step below is ready for Master's go. Only Master deploys, publishes and posts.

## Tokens to replace before any post

| Token | Value |
| --- | --- |
| `{REPO}` | `https://github.com/codered-dot/income-engine/tree/main/mandatescope` |
| `{SPEC}` | `https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md` |
| `{NPM}` | `https://www.npmjs.com/package/mandatescope` (package name free on the registry, checked 2026-12-17) |
| `{SITE}` | Landing page URL after Master deploys `mandatescope/site/` (suggested: a free Cloudflare Pages or GitHub Pages project) |
| `{API}` | Hosted API origin after Master runs `mandatescope serve` (optional; remove API lines if not hosted) |

Search for `{SITE}`, `{API}`, `{REPO}`, `{NPM}` and `{SPEC}` in this folder before posting. Never post a copy block with a raw token.

## Fire order

| Wave | When | Channels | Goal |
| --- | --- | --- | --- |
| 0 | Before any post | npm publish, GitHub release v1.0.0 + topics, deploy `{SITE}`, create the team API key and evaluator key | Make every link work |
| 1 | Day 0 | Hacker News Show HN, dev.to, Reddit r/AI_Agents, Lobsters, LinkedIn, X thread, Bluesky, Mastodon | Technical proof and first feedback |
| 2 | Day 1 | Product Hunt (after assets exist), Indie Hackers, Peerlist, Hashnode, Medium, Substack, HackerNoon | Launch surfaces and long-form |
| 3 | Day 2–3 | Smithery, Glama, mcp.so, PulseMCP, AlternativeTo, SaaSHub, BetaList, F6S, Crunchbase, Hugging Face, Kaggle, Zenodo | Permanent listings and data artifacts |
| 4 | Week 1–2 | Reddit r/ecommerce, r/shopify, r/fintech, r/legaltech, Shopify Community, YouTube, XING, Entwickler.de, Onlinehändler-News, Payment & Banking, SSRN, ACP GitHub Discussion | Buyer-side communities and authority |

Rules for every wave:

- **No cold email and no cold DM.** Use only self-serve forms, profile pages, official guest-article submission forms and community posts. Where an editor needs an email, mark it "Master decides" and do not send.
- **No vote requests, no upvote rings, no link dumping.** Each post must stand alone with real content.
- **Disclose the maker** ("I built this") in every community post. Use the CodeRed name, never Master's real name.
- **Follow each platform's rules.** Where a subreddit or forum restricts links or promotion, post the text and put the link in the profile or first comment as its rules require. Read the rules before posting.
- **One post per platform per wave.** Do not cross-post identical text. Every block below is written for its platform.
- **No paid promotion, no spend.** Ignore paid-fast-track options (for example BetaList skip-the-queue); never enter card data.
- **Not legal advice.** Keep the disclaimer in any post that describes MS-POLICY-1.

## Platform count

39 distinct platforms in four files, plus two bonus community channels:

- [01-developer-platforms.md](01-developer-platforms.md) — 10: GitHub, npm, Hacker News, Lobsters, dev.to, Hashnode, Reddit r/AI_Agents, Product Hunt, Indie Hackers, Peerlist
- [02-registries-and-protocols.md](02-registries-and-protocols.md) — 11: Smithery, Glama, mcp.so, PulseMCP, Hugging Face, Kaggle Datasets, SSRN, Zenodo, AlternativeTo, SaaSHub, BetaList
- [03-social-and-commerce.md](03-social-and-commerce.md) — 12: LinkedIn, X, Bluesky, Mastodon, Medium, Substack, HackerNoon, Reddit r/ecommerce, Reddit r/shopify, Reddit r/fintech, Shopify Community, YouTube
- [04-germany-europe.md](04-germany-europe.md) — 6: XING, Entwickler.de, Onlinehändler-News, Payment & Banking, F6S, Crunchbase, plus bonus channels r/legaltech and the ACP GitHub Discussion

## Status legend

- **READY** — artifact exists on main; Master fires with an account.
- **NEEDS DEPLOY** — needs `{SITE}` and/or `{API}` live first.
- **NEEDS NPM** — needs `npm publish` first.
- **NEEDS ASSET** — needs a logo, screenshot or video that only Master can approve.
- **NEEDS ACCOUNT** — Master must create or sign in to the platform as CodeRed.

## What Master must do before wave 1

1. Deploy `mandatescope/site/` to a free static host → sets `{SITE}`.
2. Publish the npm package: `cd mandatescope && npm publish --access public` → sets `{NPM}`.
3. Create release `v1.0.0` and add repository topics on GitHub.
4. Optional hosted pay door: run `mandatescope serve` with `MANDATESCOPE_API_KEYS`, `STRIPE_PAYMENT_LINK`, `X402_PAY_TO`, `X402_FACILITATOR_URL`, `MANDATESCOPE_PUBLIC_URL`, `MANDATESCOPE_REGISTER_FILE`, `MANDATESCOPE_EVALUATOR_KEY_FILE` → sets `{API}`.
5. Confirm the legal review of the MS-POLICY-1 wording ("not legal advice; card-network rules prevail").
6. Approve a logo and two screenshots (the landing hero and the `mandatescope demo` terminal).

## Measurement without analytics

The landing page has no scripts and no trackers. To measure each channel, add a UTM query to links where the platform allows it (`{SITE}?utm_source=hn&utm_medium=social`, `utm_source=devto`, `utm_source=linkedin`, and so on). The server keeps no request logs; use the pay-door and GitHub traffic views if Master enables them.
