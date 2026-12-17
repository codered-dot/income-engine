# PRODUCT-LAW-01 — Decision record under Master's permanent law

- Date: 2026-12-17
- Owner: the "money-hungry" sub-agent
- Law: `plans/product-law.md` (2026-12-16, forever) + Master's message of 2026-12-17
- Status: **red-team review done (2026-12-17): prior art checked, citations corrected, 15 code/policy holes fixed, 102 of 102 tests pass, page wired into the Pages build at `/mandatescope/`. Nothing published, deployed or monetised. Stop before irreversible steps.**

## 0. Decision in one box

| Item | Answer |
| --- | --- |
| Chosen product | **MandateScope** — the open evidence standard and neutral scope verifier for agent-initiated purchases |
| Category | Liability and evidence layer for agentic commerce: "who pays when an authorized agent buys the wrong thing" |
| One-sentence reason it passes the law | It answers the question Anthemis (9 Dec 2026) names as an open layer — who pays when an authorized agent buys the wrong thing — with a standalone open evidence standard, a deterministic model-free cap-split policy and an anonymised precedent register. **Red-team correction:** no adopted standard or network rule allocates who pays from signed mandates, and no incumbent owns this combination — but deterministic dispute rules are not new (ACP ATDRP issue #303 / PR #316 is an unadopted open proposal with a per-line rule; TruceHQ mediates; People's Court arbitrates). Claims that a "neutral layer no one holds" is unique were too strong and are withdrawn. |
| Built on main | `mandatescope/` (engine, spec, CLI, HTTP API, MCP server, conformance vectors, static site, distribution kit), Pages wiring (`migrate/lib/mandatescope-page.mjs`, `migrate/build.mjs`, `scripts/smoke.mjs`, `pages.yml`), `plans/PRODUCT-LAW-01-redteam.md` and this record |
| Tests | 102 of 102 pass (`node --test "test/*.test.mjs"`), including 15 new red-team tests: real Ed25519 signing, tamper tests, approval key-spoof rejection, prior-ledger and overflow attacks, precedent exfiltration checks, the full x402 verify/settle flow against a local facilitator stub, MCP stdio and CLI exit codes |
| Pay door | Wired, not published: `/v1/disputes/review` returns x402 v2 `402` with `PAYMENT-REQUIRED`, verifies and settles through a facilitator, accepts team API keys, and shows a Stripe payment link from `STRIPE_PAYMENT_LINK`. No Stripe link was created. No live payment was taken. |
| Distribution | 39 platforms in `mandatescope/distribution/` plus 2 bonus channels; exact copy and exact steps per platform; not fired |
| Needs Master | Deploy static site, publish npm, run/create the API host and secrets, create accounts/assets, approve policy wording, then say go |

## 1. Method and scoring rubric

Research ran on 2026-12-17 from live public sources only (vendor pages, specifications, GitHub repositories, law-firm and policy notes, academic abstracts, credit-network reporting, dated market statistics). Every candidate was searched for incumbents before scoring. Earlier findings from `research/2026-12-16-agent-data-product-research.md` were reused as prior survey input.

Each candidate is scored 1–5 on six criteria:

- **P** Problem size and urgency (money at stake, legal exposure, who feels pain now).
- **N** Novelty (new category or just a better feature of an existing one).
- **M** Moat (what stops another AI or team from copying it fast: data over time, network, standard adoption, trust).
- **B** Free build feasibility (Cloudflare/GitHub/npm/free Node host, no spend, real code testable today).
- **€** Money path (clear buyer, price, recurring or per-case revenue).
- **D** Distribution reach (30+ real channels with a specific angle).

"Strong incumbent" means a funded company with the same neutral position already in market. Small demos, hackathon projects, single-vendor features and format drafts are entrants, not strong incumbents; they are listed honestly for each candidate.

## 2. What the Dec 2026 market says

### 2.1 Every obvious agent-infrastructure layer is already crowded

| Layer | Entrants found (dates, sources) | Verdict |
| --- | --- | --- |
| MCP/skill security scanners | mcp.market (48,447 servers graded), PromptIntel, Exepal, SkillSafe, Snyk, Cisco, Tencent scanners, plus a 2026 study finding 70 malicious skills with A/B grades (prior survey) | Saturated |
| Agent directories and registries | ALLAGENTS (41,619 agents), mcpmetrics, Serverdex, AgentCrush, MCP Verify (59,545 endpoints), AgentVet, Candor Index, DEUSPROOF, ANS (Linux Foundation, Nov 2026), AWS Agent Registry (prior survey) | Saturated |
| Agent identity | Okta Agent SSO GA, Entra Agent ID, Descope, Beltic, IDSync, OpenEntity (S17) | Consolidating |
| Agent rollback / undo | Rubrik Agent Rewind, Commvault, Cohesity, Eon, Backa, AgentRein, Verundo, Relayon (prior survey) | Crowded |
| Agent observability / evals | LangChain ($3B), Braintrust, Arize→Dynatrace, Galileo→Cisco, Langfuse→ClickHouse, Promptfoo→OpenAI (prior survey) | Consolidated |
| Agent dependency drift ("Dependabot for agents") | apiwatch (S26), Swapcheck (S27), MCP-Contract-CI (S28), mcpdrift (S29), mcpward (S30), mcp-sentinel (S31), mcpwatch (S32), Modelara/Valyd (S33), DriftGuard (S34), agent-tool-drift | Heavily crowded |
| Post-write system-of-record verification | OpenAdapt verify (S35), Pruvz (S36), Deedglass (S37) | Crowded |
| Public agent transparency logs ("CT for agents") | Foxbook (S38), Jiaozi Protocol (S39), Hive (S40), AgenTrust TRACE (S41), Whisper (S42), Zanii (S43), 1F916 (S44), DEUSPROOF (S45), Aqta Seal (S46), lys (S47) | Crowded (10+) |
| Human oversight / approval fire drills | ScienceDirect "rubber stamp" audit (S18), Anthropic 13.6% catch rate (S19), arXiv 2610.28683 (S20), loop-canary (S21), FluxAI (S22), MojoMo (S23), Fire Drill hackathon (S24), Cheqpoint (S25), EDDI oversight features, FlowForma Agent Trust, Credo/OneTrust adjacency | Many small entrants; no neutral standard or register yet |
| Agent-traffic and revenue measurement | Forter live stats (S3), Microsoft Clarity (S50), Similarweb + NIQ launch (S48), DataDome (S51), Ottom (S49), Agentomics (S52), Salespeak (S53), CHEQ (S54), Shero (S55) | Strong incumbents |
| Agent purchase mandates and dispute tools | Mandata MMF (S11), ProveTheBuy (S12), Warrant (S13), Keelson (S14), Entpoind mandate.witness (S15), Enruta dispute packet (S16), OpenEntity (S17), AP2 (S4), ATDRP SEP #303 (S5) | Entrants exist; **the neutral layer is open** |

The lesson is plain: at the end of 2026, picking another scanner, registry, observability tool or "Dependabot for X" fails clause 2 of the law on sight.

### 2.2 The layer the sources themselves call open

- **Anthemis (9 Dec 2026, S1):** "the layers closest to the consumer ... have been claimed. Currently, two remain open: completing a purchase at a merchant that has integrated nothing, and **deciding who pays when an authorized agent buys the wrong thing**."
- **SUERF Policy Brief No. 1635 (10 Dec 2026, S2):** when an agent pays correctly for the wrong purchase, users "have no single, clearly identified route to put it right"; proposes a Know Your Agent framework with signed mandates, the operator named and an operator-first repayment within 15 business days.
- **Quinn Emanuel (26 Oct 2026, S7):** evidence of who authorized what "may have to come from the parties' own records"; the merchant remains the seller under ACP.
- **Alston & Bird (15 Dec 2026, S6):** liability rules are unsettled; AP2's v0.1 liability table is expressly a nonbinding guide; the article says card-network rules "are not fully public" and "the largest card networks and payment processors are each building their own frameworks"; "If an authorised purchase is simply a poor choice, the consumer must rely on consumer law." (It does not say the rules are "still being written"; that phrase was wrong and is corrected.)
- **AAA paper "Verified Delegation" (David L. Evans, AAA/ICDR, 16 Nov 2026, S10):** separate platform, merchant, PSP and network agreements meet at one agent transaction; "The first legal task is to map the humans and entities whose separate agreements, manifestations, and records meet at the transaction."
- **Agnostack (10 Dec 2026, S9):** across OpenAI, Walmart, PayPal, xAI and Mastercard, "every path ends at the brand" or in ordinary card chargebacks; PayPal's agentic virtual card is not eligible for Seller Protection; Mastercard "agent-specific rules are still being written" (secondary report).
- **Visa Core Rules 4.1.23.10 (edition 24 Oct 2026, reported by BotRepel 7 Dec 2026, S8, secondary):** an enrolled Agentic Payment Provider "is considered to be the Cardholder"; the cardholder is responsible for its actions "as if the Cardholder initiated the Transaction".
- **AP2 v0.2 (S4):** defines mandate and receipt verification in its Dispute Evidence section, then says dispute-resolution, retention and retrieval details "are outside the scope of this specification"; v0.2 has no liability allocation table (v0.1 said its table was "a helpful guide, not a binding contract of any kind").
- **ACP issue #303 / PR #316, ATDRP (S5, opened 9 Sep 2026, updated 15 Dec 2026, PR open, "proposal (awaiting sponsor)"):** already proposes a deterministic per-line rule ("charge > mandate → overturn the excess; execution after exp or mandate reuse → overturn the line"), clocks, a loser-pays fee and a determination schema. Not adopted. This is the closest prior art to MS-POLICY-1 and is credited as such.
- **Mastercard Verifiable Intent (v0.1-draft, 18 Feb 2026, S65):** defines signed intent chains and verification; its security model says it "does not define the dispute choreography — chargeback routing, liability assignment, and arbitration are payment-network-specific concerns".
- **ACP specification (17 Apr 2026, S66):** checkout, cart, feed, orders and delegated payment tokens; "Settlement, refunds, chargebacks, and compliance remain with the merchant and their PSP"; `Order.adjustments[].type="dispute"` is a status only.
- **x402 v2.0 (9 Dec 2025, S67):** HTTP 402 requirements and facilitator verify/settle for paid API calls; defines no mandate, cart or dispute rules; client-side budget management is out of scope.
- **IETF `draft-craig-oauth-rar-payment-mandates-00` (17 Nov 2026, S70, individual draft, not endorsed by IETF):** extends RAR with payment mandates (named payees, per-payment and per-period limits, approve_above, valid_until, reason codes) and hash-chained receipts; no settlement or liability rule.
- **Adjacent dispute services (S68–S69):** TruceHQ (Truce Agent Dispute Protocol v0.1) offers non-binding mediation through a neutral mediator inside a private limit; People's Court (Epistemic Labs) offers binding AI arbitration for a fee; Keelson uses "liability layer" wording for a synthetic demonstration (S14).

### 2.3 Size and urgency

- Forter live network data (15 Dec 2026, S3): agentic orders at the end of the latest 90 days were **9.4×** their level in its first week (17 Sep – 15 Dec 2026; Forter notes newly detected agents contribute to growth); average order **$233**; **80%** scraper agents vs **20%** protocol agents (ACP/UCP); 10% of orders over $500; last 7 days: Muse 50%, Grok 23%, ChatGPT 15%, Instinct 8%, Claude Duet 2%, Google 2%; regions: North America 83%, **Europe 8%**.
- Microsoft Clarity (3 Dec 2026, S50): 979 commerce projects, Nov 18–30: Meta Muse 3.04M agentic sessions with 0.20% purchase rate; OpenAI 1.92M at 0.17%; Anthropic 0.71%.
- DataDome (S51): AI agent requests on checkout pages rose 77% on Black Friday; one allow/block rule per vendor misses the mix.
- Every agent order above a human's unstated threshold is a future dispute. Card networks and platforms are writing rules now; merchants bear the cases meanwhile (S9).

### 2.4 What the build has to be, given all this

1. A **new layer**, not another point tool in a crowded layer.
2. **Neutral and open**, because both sides of a dispute must accept it; a merchant-side plugin or a network-owned tool cannot be the neutral answer.
3. **Deterministic and auditable**, because evidence must not come from a model (Quinn Emanuel, S7; idea radars repeated the same point).
4. **Useful on day one from the command line**, with a paid hosted door that can open later.
5. **A compounding asset**: a public precedent register, conformance vectors and an adopted format.

## 3. Scorecard of 15 serious candidates

| # | Candidate | P | N | M | B | € | D | Total | Incumbents found and verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **MandateScope** — signed mandate evidence + neutral dispute determination + precedent register | 5 | 4 | 4 | 5 | 4 | 5 | **27** | Entrants: Mandata (MMF), ProveTheBuy, Warrant, Keelson, Entpoind, Enruta, OpenEntity, AP2, ACP, Verifiable Intent, x402, IETF RAR draft, ATDRP (S4–S5, S11–S17, S65–S70). ATDRP is an unadopted proposal with a deterministic per-line rule; TruceHQ mediates and People's Court arbitrates; none is an adopted neutral standard plus executable cap-split policy plus anonymised register. **No adopted standard + executable policy + register.** CHOSEN |
| 2 | Human-oversight integrity / approval fire drills | 5 | 4 | 3 | 4 | 3 | 4 | 23 | loop-canary, FluxAI, MojoMo, Fire Drill, Cheqpoint, EDDI features, FlowForma, Credo/OneTrust adjacency (S18–S25). Many small entrants; buyers diffuse; HITL vendors can bundle analytics. Strong second, rejected |
| 3 | Agent traffic and revenue measurement panel | 5 | 2 | 4 | 3 | 4 | 4 | 22 | Forter, Clarity, Similarweb/NIQ, DataDome, Ottom, Agentomics, Salespeak (S3, S48–S55). Strong incumbents; needs a merchant panel to start. Rejected |
| 4 | Agent-readiness / parity index (static + behavioral) | 4 | 2 | 2 | 5 | 3 | 5 | 21 | Ora ($75M, AgentReady standard, free isitagentready.com), Cloudflare Radar, ARC, Ottom, Agentomics, our own AgentReady (prior survey). Strong incumbent; banned "audit" optics. Rejected |
| 5 | Agent dependency drift ("Dependabot for agent deps") | 4 | 2 | 2 | 5 | 3 | 4 | 20 | apiwatch, Swapcheck, MCP-Contract-CI, mcpdrift, mcpward, mcp-sentinel, mcpwatch, Modelara, DriftGuard, agent-tool-drift (S26–S34). Heavily crowded. Rejected |
| 6 | AI-agent governance audit trails / evidence platform | 5 | 1 | 2 | 4 | 4 | 4 | 20 | Credo AI, OneTrust, FlowForma Agent Trust, Agnys, Vijil, MojoMo, Cheqpoint, Meilynx, MAQPNA (prior survey; S22–S25). Saturated; generic. Rejected |
| 7 | Agent PR triage / slop gate and review-depth scoring | 4 | 2 | 3 | 4 | 3 | 4 | 20 | SlopGuard, Corbits Triage, pr-slop-gate, CodeRabbit, GitHub PR limits (prior survey). Crowded; GitHub can absorb. Rejected |
| 8 | Skill / MCP server behavioral certification lab | 4 | 3 | 3 | 3 | 3 | 4 | 20 | mcp.market (48,447 servers), SkillSafe, Snyk, PromptIntel, AgentCrush, MCP Verify, Cyera/Cisco research (prior survey). Crowded and capital-heavy. Rejected |
| 9 | Post-write system-of-record verification | 4 | 3 | 3 | 3 | 3 | 3 | 19 | OpenAdapt verify (S35), Pruvz (S36), Deedglass (S37); observability vendors can bundle. Rejected |
| 10 | Public agent transparency log ("CT for agents") | 3 | 4 | 3 | 4 | 2 | 3 | 19 | Foxbook, Jiaozi, Hive, AgenTrust, Whisper, Zanii, 1F916, DEUSPROOF, Aqta Seal, lys (S38–S47). 10+ entrants; no clear payer. Rejected |
| 11 | Tool-output / schema verification gate | 3 | 2 | 2 | 5 | 3 | 4 | 19 | SarnAI verifier, AgentToolyard, PageProof, FloPay evidence (prior survey). Several entrants; feature-level. Rejected |
| 12 | Agent/mandate identity witness and KYA | 4 | 2 | 2 | 4 | 2 | 4 | 18 | OpenEntity (S17), ProveTheBuy (S12), Entpoind (S15), card networks, AP2 (S4), Okta/Entra (prior survey). Identity is consolidating; witness is a tool not a standard. Rejected |
| 13 | Agent incident register / recall feed | 4 | 3 | 3 | 3 | 2 | 3 | 18 | AI Incident DB, AIID, OECD, Charlotin AI liability cases, PromptIntel feeds, OpenA2A (prior survey). Crowded; weak payer. Rejected |
| 14 | Human-effort provenance certificate | 3 | 3 | 2 | 3 | 2 | 3 | 16 | AI detectors, C2PA provenance, World ID (prior survey). AI authorship cannot be proven reliably; privacy and buyer unclear. Rejected |
| 15 | Checkout for merchants that integrated nothing | 5 | 2 | 1 | 2 | 2 | 3 | 15 | Rye, Coframe, OpenAI/Stripe ACP, Google UCP, Shopify, Meta Muse (S1, S3). Strong incumbents; needs capital and network. Rejected |

Reserve candidates checked and dropped before scoring: generic EU AI Act Article 50 compliance kit (crowded and sibling-chat overlap), agent e-invoicing for German SMBs (crowded by accounting suites), German funding/tender matching agents (crowded), agent-native surveys (panel-ops heavy).

**Why #1 beats #2 (the runner-up):** oversight fire drills are useful but the payer is a compliance team that already buys a platform, and four small tools plus HITL vendors already sit there. The purchase-dispute layer has money moving through it, named open status from two independent December 2026 sources, a standards gap (no adopted allocation rule), and an open-source neutral package either side can run (TruceHQ mediates; People's Court arbitrates; ATDRP is an unadopted proposal).

## 4. Product, build, risks and distribution

Sections 4–7 of this decision record (the chosen product and its differences, what is built on main, risks, and the 39-platform distribution summary) are in the companion file `plans/PRODUCT-LAW-01-product.md`.

Quick reference: the engine, CLI, HTTP API, MCP server, conformance vectors, spec, static site, 102 tests and distribution kit are on `main` under `mandatescope/`; the pay door is wired and not published. The red-team record (prior art, citation check, holes fixed, deploy wiring) is in `plans/PRODUCT-LAW-01-redteam.md`.

## 8. Exact actions ready to fire (Master's go) and what I need from Master

**Nothing below has been done.** No account was created, nothing was published, no email was sent, no money was spent, no Stripe link was created.

Ordered firing list:

1. **Deploy the page with the existing site.** `mandatescope/site/index.html` is already wired into the income-engine Pages build by `migrate/build.mjs` (via `migrate/lib/mandatescope-page.mjs`), at https://codered-dot.github.io/income-engine/mandatescope/, listed in the root sitemap, with a canonical URL and no placeholders. Master deploys by running `gh workflow run pages.yml --ref main` (or by pushing any commit to `main`; `pages.yml` now triggers on `mandatescope/site/**`). No separate site deploy is needed. Verify live with `SMOKE_BASE=https://codered-dot.github.io/income-engine node scripts/smoke.mjs`.
2. **Publish npm.** From `mandatescope/` run `npm test` then `npm publish --access public`. Verify `npx -y mandatescope demo` and `npx -y mandatescope mcp` on a clean machine.
3. **GitHub release.** Create tag `v1.0.0`, paste the release body from `distribution/01-developer-platforms.md` §1, add the ten topics.
4. **Pay door (optional before launch, wired now).** Decide Stripe only, x402 only, or both:
   - Stripe: create a $2 payment link on the ProvenLine account (or skip; no link was created). Set `STRIPE_PAYMENT_LINK`.
   - x402: set `X402_PAY_TO` to a receiving USDC-on-Base address, `X402_FACILITATOR_URL` to the facilitator, optionally `X402_PRICE_USD`, `X402_NETWORK`, `X402_ASSET`.
   - Team keys: set `MANDATESCOPE_API_KEYS` (comma-separated).
   - Register and evaluator: `MANDATESCOPE_REGISTER_FILE` (persistent JSONL volume), `MANDATESCOPE_EVALUATOR_KEY_FILE` (output of `mandatescope keygen --out`), `MANDATESCOPE_PUBLIC_URL`.
5. **Run the API host (optional).** `node src/cli.js serve` on any free Node 20+ host; free self-hosting is possible. If no host is ready, launch with library/npm/MCP only and hold the `{API}` lines.
6. **Create accounts and assets.** CodeRed-branded accounts for the platforms marked NEEDS ACCOUNT; a logo and two screenshots (the hero and the SPLIT verdict card); optionally the 90-second demo video (script ready in `03` §33).
7. **Legal wording review.** Confirm the "not legal advice; card-network rules and applicable law prevail; MS-POLICY-1 is an opt-in private evidence policy" wording, and the "Merchant bears when approval above threshold is missing" default rule 5.
8. **Replace tokens in distribution copy only.** Search `mandatescope/distribution/` for `{SITE}`, `{API}`, `{REPO}`, `{NPM}`, `{SPEC}` and fill real URLs. The deployed page and spec contain no tokens; `{SITE}` is https://codered-dot.github.io/income-engine/mandatescope/ and `{REPO}` is https://github.com/codered-dot/income-engine; `{API}` still waits for a host.
9. **Fire wave 1** (HN Show HN, dev.to, Reddit r/AI_Agents, Lobsters, LinkedIn, X, Bluesky, Mastodon), then waves 2–4 per `distribution/README.md`.
10. **Record the go decision** in `STATE.json` or a short addendum if Master wants a formal state file update.

What I need from Master, in one list:

- Go/no-go on the product and on MS-POLICY-1 wording.
- Deploy of the static site and npm publish (only Master deploys/publishes).
- Pay-door values if the hosted API will run: Stripe link or not, x402 pay-to address, facilitator URL, team API keys, evaluator key, register path, public URL.
- Platform accounts, approved logo/screenshots/video, and completion of the token replacement.
- Any change to pricing ($2/review, $0 open source).

## 9. Sources

The 70 sources (S1–S70; S65–S70 added by the red-team check) with URLs and dates are listed in `plans/PRODUCT-LAW-01-sources.md`. Every numbered reference in this record maps to that list. Citation status, quotes and reachability results are in `plans/PRODUCT-LAW-01-redteam.md`.

## 10. Proof of delivery

- Local tests: 102 pass, 0 fail (`mandatescope/test/*.test.mjs`, 2026-12-17), including 15 red-team tests for holes fixed.
- Site build: `node migrate/build.mjs` passes; `node --test test/site.test.mjs test/inbox.test.mjs` gives 32 pass, 0 fail; local serve + `scripts/smoke.mjs` gives 76 URLs ok, including `/mandatescope/` and `/sitemap.xml`.
- Pushes to `main` are proved with the GitHub API (commit SHAs and blob SHAs compared with local `git hash-object`); the final message lists them.
- No public launch, no publish, no post, no account, no spend, no cold email.
