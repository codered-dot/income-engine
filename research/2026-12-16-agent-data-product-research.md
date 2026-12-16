# Agent-web data: research, hard test, and build decision

**Date:** 2026-12-16  
**Repository:** `codered-dot/income-engine`, `main`  
**Law applied:** `plans/product-law.md` (commit `4ea2856a`, 2026-12-16)  
**Scope:** research and design only. No product was built. No product or marketing content was published; this report is the only artifact. No cold email was sent. No money was spent. No client message was sent.

## Decision (one page)

**1. Do not build the proposed "live AI-agent website dataset" as a paid product.** It fails Master's Product Law.

- **Commodity, not a new category.** Free incumbents cover the same fields at larger scale: Cloudflare Radar scans the top 200,000 domains weekly (robots.txt AI rules, MCP server cards, UCP, ACP, x402, WebMCP; 115,124 domains scanned in the week of 14 Dec 2026); HTTP Archive covers ~12.9M sites (robots 94.1%, GPTBot 4.5%, valid llms.txt 2.13%); ARC checks 38,134 stores free under CC BY 4.0 with weekly snapshots and cart tests; Crawlora, SiteTells, AnswerIndex and IABIG publish free censuses. A 1,000–5,000-site daily panel is smaller and derivative.
- **The code is trivial to reproduce.** One AI session can write the crawler, shards, diff engine and explorer. All inputs are public. A single prompt cannot produce a real 90-day history, but free histories already exist (Cloudflare weekly, HTTP Archive monthly, ARC weekly). Daily cadence is a speed difference, not a moat.
- **The money is not in raw static-file scans.** Buyers pay for prompt-panel dashboards (Peec $95–$495/month; Otterly €29–€489/month; Semrush ~$99/domain/month; Ahrefs $50–$199/month), tech/data indexes (BuiltWith $295–$995/month; Wappalyzer $250–$850+/month; PublicWWW $109–$499/month; Similarweb $199–$649/month), or per-store monitoring (Ottom $19–$199/store/month). No verified demand exists for raw static-file scans at €99–€499/month; API access is an upsell.
- **The free layer cannibalizes the paid layer.** The proposal makes the only asset public; "paid = convenience" is weak against free Cloudflare, HTTP Archive and ARC.
- **The law rejects the adjacent audit as a headline.** The €149/€299 AI-visibility audit is rejected; a dataset feeding the same category is at most a lead magnet.

**2. Price reality for €1,000/day (€30,000/month).** After Stripe EEA fees and Billing, net is €96.57 at €99, €292.17 at €299, €487.77 at €499 and €976.77 at €999. You need **311 subscribers at €99, 103 at €299, 62 at €499, or 31 at €999** to net €30,000/month. At 3% monthly churn those bases need 9, 3, 2 or 1 new subscribers every month just to stand still. 30–100+ B2B subscriptions are not credible near-term without an audience or sales team; a €999–€2,000 data licence to 16–31 organisations is the realistic route, and it is unproven.

**3. Stronger alternative — validate, do not build yet: the Agent Parity Index.** The one white space found: a continuous, independent, public **real-agent trace and human-vs-agent parity benchmark** on a fixed panel of live sites. It measures declarations vs. served response vs. the human page vs. read-only task outcomes. No continuous public dataset of actual agent task traces on live sites was found; ARC and Ottom stop at payment (outcomes, not public traces); Cloudflare isitagentready, Scovant and LiftMCP are passive scans. The problem is documented: 42% of cart attempts failed (ARC); 34.4% of 1,832 retailers bot-walled (Eli); 28% of 102 checkouts never reached payment (Herald); 27 of 50 stores blocked or stuck (VitalHound). Moat = accumulating public traces, open methodology and distribution; day-one code is still copyable. **Gate before building (14 days, private, zero spend):** (a) ≥300 sites × 3 profiles/day and ≥100 read-only tasks/day inside free GitHub limits; (b) ≥20% of the panel shows a reproducible declared-vs-served or human-vs-agent gap; (c) 15 buyer conversations and 3 written pilot commitments at ≥€99/month, no cold email; (d) legal review passed (read-only, honest UA, robots respected, no spoofing, no purchases). Any failed gate = stop. All pass = build this as the headline product; the static dataset stays a free lead-in.

**4. Designed here:** schema, zero-spend crawl plan, storage split, free/paid layers, Stripe path and a 22-platform distribution plan (sections 2–3). No product code exists yet.

**5. Needs a person:** Master's go/no-go on validation; Stripe price approval; accounts/tokens for platforms marked "needs person"; legal review. Full list at the end.

### Session checks (requested first)

| Check | Result | Evidence |
|---|---|---|
| freelancermap session | **Alive, HTTP 200** | `GET https://www.freelancermap.de/api/conversations/5360020` at 2026-12-16T15:29:33Z returned JSON: conversation 5360020, `replied:false`, `hasRejected:false`, `hasEverReplied:false`, `itemCount:1`, `canReply:true`, status `waiting_for_answer`. No POST, no message sent. |
| Contra sign-in | **Works** | `https://contra.com/log-in` offers Google or an email code. A one-time code was sent to the account mailbox `tasdit44@gmail.com` and accepted. The browser landed on `https://contra.com/community/for-you` (title "Community") on 2026-12-16. Public profile: `https://contra.com/w/codered_engine_7q5hznkb`. No profile, gig or account data was changed. |

---

## 1. The proposed dataset, tested hard

### 1.1 What would have to be true

The proposal is a live, continuously re-measured public dataset of how thousands of real websites treat AI agents and machines: robots.txt, llms.txt, structured data, agent-facing interfaces and payment endpoints, with history and daily diffs. For it to be a headline product under the Product Law it must be:

1. **New, creative and revolutionary** — not an existing category with one more crawler.
2. **A big problem** — enough buyers must care enough to pay.
3. **Not trivially buildable by other AIs or anyone else** — the data or the operation must have a real barrier.
4. **Broadly distributable** — many platforms, not four or five.

### 1.2 Who pays today for this space

| Buyer | What they actually buy | Example public prices | Source |
|---|---|---|---|
| Brands, SEO teams, agencies | Prompt panels: mentions, citations, sentiment, share of voice across AI engines | Peec AI $95 / $245 / $495 per month; Otterly.ai €29 / €189 / €489 per month; Semrush AI Visibility about $99/domain/month (reported); Ahrefs Brand Radar $50–$199/month; Profound moved to enterprise-only (custom) in Sep 2026 | [Peec pricing](https://peec.ai/pricing), [Otterly pricing](https://otterly.ai/pricing), [tool comparison 2026-12-05](https://visibility.partners/compare/ai-visibility-tools), [Ahrefs Brand Radar](https://ahrefs.com/brand-radar), [Profound pricing](https://tryprofound.com/pricing) |
| Agencies | White-label reports, audit resale, multi-client dashboards | White-label AI-visibility dashboards around $479/month for 25 clients; agent-audit agency plan £399/month for 30 client sites (vendor claims); fixed-price agentic-commerce audits $249–$2,250 | [AI visibility APIs guide 2026-11-21](https://www.ai-visibility-api.com/blog/guides/who-uses-ai-visibility-apis), [AgentChecker agency plan](https://agentchecker.ai/agencies), [audit price survey 2026-12-13](https://findmybrand.ai/agentic-commerce-readiness-audit-cost) |
| Publishers, crawler/product teams | AI crawler analytics, bot access control | Cloudflare AI Crawl Control free on every plan (pay-per-crawl in private beta); TollBit Analytics free for publishers; Botify LogAnalyzer enterprise; Known Agents (Dark Visitors) free / $29 / $299 / enterprise per month | [Cloudflare AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control), [TollBit Analytics](https://tollbit.com/analytics), [Botify LogAnalyzer](https://www.botify.com/platform/botify-analytics/loganalyzer-feature), [Known Agents pricing](https://darkvisitors.com/pricing) |
| Tech-intelligence and data buyers | Domain/technology lists, historical tech changes, lead enrichment, API credits | BuiltWith Basic/Pro/Team $295 / $495 / $995 per month; Wappalyzer Pro/Business/Enterprise $250 / $450 / $850+ per month; PublicWWW Pro/Business/Enterprise $109 / $199 / $499 per month; Similarweb self-serve $199 / $399 / $649 per month, API by sales | [BuiltWith plans](https://builtwith.com/plans), [Wappalyzer pricing](https://www.wappalyzer.com/pricing), [PublicWWW prices](https://publicwww.com/prices.html), [Similarweb packages](https://www.similarweb.com/packages/web?type=Individuals), [Similarweb 2025 20-F](https://www.sec.gov/Archives/edgar/data/1842731/000184273126000018/smwb-20251231.htm) |
| E-commerce merchants | Per-store agent testing and monitoring | Ottom free scan, $9 one-off report, then $19 / $49 / $99 / $199 per storefront per month; Ghost Agent Lab $99–$1,499/month; Yarvi $29–$299 per store/month; AgentPass $199–$499/month; AgentChecker.ai audit £19 | [Ottom pricing](https://ottom.io/pricing), [Ghost Agent Lab pricing](https://ghostagentlab.com/pricing), [Yarvi pricing](https://yarvi.ai/pricing), [AgentPass pricing](https://getagentpass.com/pricing), [AgentChecker](https://agentchecker.ai/agencies) |

**Conclusion of 1.2:** money is being spent in this category. It is spent on dashboards, prompt panels, alerting, lead lists and agency deliverables. No source found shows meaningful demand for a raw, static-file scan dataset sold by subscription. The closest "dataset as product" quotes are inside bigger platforms (Ahrefs Brand Radar API; Semrush prompt databases; Similarweb API sold by sales). A raw panel would be a feature, not a company.

### 1.3 Comparable indexes and datasets already exist — and most are free

| Source | Coverage and cadence | Price and licence | What it measures | What it means for the proposal |
|---|---|---|---|---|
| Cloudflare Radar AI Insights + isitagentready.com | Top 200,000 domains, scanned weekly; 115,124 domains scanned in week of 14 Dec 2026; free score tool with ~23–24 checks | Free; Radar data via API, CC BY-NC 4.0 for Radar | Robots.txt AI rules, Content Signals, sitemap, Link headers, Markdown for Agents, Web Bot Auth, UCP, MCP server cards, A2A cards, ACP, x402, WebMCP, AP2 | Covers the proposed "agent-facing interfaces and payment endpoints" at 40–200× the proposed weekly panel size, free |
| HTTP Archive / Web Almanac | ~12.9 million sites; monthly crawl, annual report | Free; public BigQuery dataset | robots.txt (94.1% serve it), GPTBot named on 4.5%, valid llms.txt on 2.13% of desktop pages, structured data (~50%) | Covers the proposed static fields at internet scale, free |
| Common Crawl | ~monthly crawls, 2B+ pages per crawl, 10+ PB | Free | Raw web archive; a July 2026 analysis found 11.72% of sampled `/llms.txt` URLs returned text | Covers raw snapshot and research use, free |
| ARC (Agentic Report Card) | 38,134 stores checked (14 Dec 2026); weekly snapshots; 1,170 well-known stores in the daily set; 415 browser cart attempts on 83 stores | Free, no paid plans, CC BY 4.0; open dataset on Hugging Face | robots.txt, product data, agent files, browser cart test to the cart step (not payment) | Closest competitor to "behavioral agent readiness"; already free and larger on stores |
| Ottom | 564 stores over 90 days to 14 Dec 2026; monthly reports; synthetic agent journeys to payment step but never submits payment | Free scan; $9 report; $19–$199 per storefront per month | Agent journey discover → evaluate → buy up to payment step; price, stock, structured data, policies | Commercial validation that per-store monitoring sells; covers similar ground for a fee |
| Scovant Agent Web Index | 8,463 sites, monthly (Dec 2026) | Free JSON/CSV aggregate dataset | Passive policy/WAF/protocol scans; explicitly no agent journeys | Same static layer, free |
| LiftMCP Agentic Readiness Index | ~180,000 sites scanned monthly; first edition 11 Dec 2026 | Free aggregate shares; operator sells a scanner | Pass rate per check; no per-site scores | More scale in the same static layer |
| Vendor censuses: Crawlora, SiteTells, AnswerIndex, IABIG | Crawlora: Tranco top 1M (998,497 domains); SiteTells: 7.97M sites; AnswerIndex: top 10k; IABIG: weekly top 10k | Free, some CC BY 4.0 | AI crawler blocking, llms.txt adoption (SiteTells 10.8%; IABIG 13.6%; AnswerIndex 11.23%) | The exact proposed fields are already published for free, repeatedly |
| MCP Registry and x402 discovery feeds | Official MCP Registry about 90,000+ servers (preview registry); x402 discovery feeds 75,677 listings / 5,709 hosts (13 Dec 2026) | Free, weekly snapshots, CC BY 4.0 | Agent tools and paid endpoints | Even the "agent economy" endpoint census is public and free |
| BuiltWith, Wappalyzer, PublicWWW, Known Agents | Hundreds of millions of pages; continuous | Paid: $29–$995 per month plus enterprise | Technology changes, bot visits, site lists | Proof that paid web-data indexes work when they have years of history, a workflow and distribution |

Sources: [Cloudflare Radar AI Insights](https://radar.cloudflare.com/ai-insights), [Cloudflare Agent Readiness launch](https://blog.cloudflare.com/agent-readiness), [agent standards counts for week 2026-12-14](https://agenteconomy.to/stats/which-agent-standards-are-actually-adopted), [Web Almanac 2025 Generative AI](https://almanac.httparchive.org/en/2025/generative-ai), [Common Crawl about](https://www.commoncrawl.org/about), [Common Crawl llms.txt analysis Aug 2026](https://blog.commoncrawl.org/blog/a-content-analysis-of-llms-txt-files-from-the-july-2026-crawl-archive), [ARC](https://www.arcreport.ai/), [ARC methodology](https://www.arcreport.ai/methodology), [Ottom benchmarks](https://ottom.io/benchmarks), [Scovant research](https://scovant.com/research), [LiftMCP about](https://agenticreadiness.org/about), [Crawlora dataset](https://github.com/Crawlora-org/ai-crawler-blocking-index-data), [SiteTells llms.txt study](https://sitetells.com/research/llms-txt-adoption), [AnswerIndex](https://answerindex.org/reports/2026-11-ai-crawler-index), [IABIG census](https://iabig.com/ai-crawler-census), [MCP Registry size tracker](https://tanod.dev/reports/weekly/2026-W50.html), [x402 index](https://agent402index.com/).

One more data point that hits the proposed llms.txt field directly: Ahrefs analysed 137,000 domains in May 2026, found 28% publish an llms.txt, and found **97% of those files received zero requests**; no AI bot looks for a missing llms.txt. ([Ahrefs study, 2026-06-15](https://ahrefs.com/blog/llmstxt-study)). The presence of the file is not evidence of use. A dataset that counts files without measuring actual agent behavior is counting declarations.

### 1.4 The single-call reproducibility test

| Test | Result |
|---|---|
| Can one AI call produce a true 90-day daily diff history for 3,000 sites? | **No.** No model has the live historical measurements; it would need to fetch and archive over time. Public free sources offer aggregate or weekly/monthly history, not the proposed daily per-site series. |
| Can one AI call write the collector that produces today's snapshot and tomorrow's diff? | **Yes.** Fetch robots.txt/llms.txt/well-known files/HTML, parse, hash, diff, store Parquet/JSON in GitHub. It is ordinary scripting; no proprietary access, hardware or licence is needed. |
| Are the fields scarce? | **No.** robots.txt AI rules, llms.txt, structured data, agent files and payment endpoints are publicly listed and measured free by Cloudflare, HTTP Archive, Common Crawl, ARC, Crawlora and others (table 1.3). |
| Is the proposed product non-trivially buildable by other AIs or anyone else? | **No.** The raw collection is commodity. Only time creates history, and free incumbents already have history. The law's barrier is not met. |

The honest reading: "no single prompt can reproduce the dataset" is true only in the trivial sense that live data changes. The useful test is **substitutability**: can a buyer get the same facts free, and can another agent build the same collector in an afternoon? The answer is yes to both.

### 1.5 Price and subscriber math for €1,000/day

Target: €1,000/day = €30,000/month = €365,000/year. Fees below are the Stripe EEA consumer-card case: 1.5% + €0.25 per successful charge, plus 0.7% Stripe Billing on subscription volume. ([Stripe pricing](https://stripe.com/en-de/pricing), [Stripe Billing pricing](https://stripe.com/billing/pricing)). International cards cost more (3.15% + €0.25; plus 2% if currency conversion applies).

| Monthly price | Net per subscriber (EEA) | Gross subscribers for €30,000/month net | New subscribers needed each month at 3% churn just to stand still |
|---:|---:|---:|---:|
| €49 | €47.67 | 630 | 18.9 |
| €99 | €96.57 | 311 | 9.3 |
| €199 | €194.37 | 155 | 4.6 |
| €299 | €292.17 | 103 | 3.1 |
| €499 | €487.77 | 62 | 1.9 |
| €999 | €976.77 | 31 | 0.9 |
| €2,000 | €1,955.75 | 16 | 0.5 |

A mixed scenario that would net over €30,000/month: 15 data partners at €999 + 25 agencies at €299 + 84 pro users at €99 = €30,776 gross, €30,068 net. Even that mix requires 15 enterprise-style accounts and 109 smaller accounts. The more realistic route to €1,000/day is a **€999–€2,000 data licence** sold to 16–31 organisations, not 300 small subscriptions. That is a direct-sales motion, which needs a person and a reputation. It is not a zero-touch GitHub product in month one.

### 1.6 Verdict on the proposed direction

**Weak/commodity as a paid headline product.** Free substitutes are larger and more credible; the collection is trivial; buyers do not show verified demand for raw static-file scans; the free layer kills the paid layer; and the adjacent audit is already rejected by the Product Law. At most, this dataset is a free lead magnet or a supporting layer for something that measures behavior no one else measures. Do not build it as proposed.

### 1.7 A stronger alternative: the Agent Parity Index

**What it is.** A live, independent public benchmark that records, for a fixed panel of real websites, four things every day:

1. **Declared access** — robots.txt rules for named AI agents, Content Signals, sitemaps, llms.txt, agent files and advertised payment endpoints.
2. **Served access** — what the site actually returns to an honest agent identity (HTTP status, bot challenge, markdown negotiation, 402 payment challenge, redirects, content size).
3. **Human vs. agent parity** — whether the page a browser sees and the page an agent receives show the same title, price, availability, offer and policy text. A difference is recorded as an event, not a conclusion about intent.
4. **Read-only task success** — pinned open-source browser agents attempt real read-only tasks (find the product, read the total price including shipping, check availability, read the return policy, compare two items). They never log in, add to a cart, or pay. Full step traces and failure classes are published.

**Why this is the gap.** The evidence in 1.3 shows static checks are crowded and free, while behavioral evidence is scarce and mostly commercial or one-off:

- No continuous, independent, public dataset of actual agent task traces on live sites was found. ClawBench is a dated snapshot (283 tasks, 163 platforms, 1,724 runs, 13 models; last data 20 May 2026); WebChain is human trajectories; ARC publishes weekly outcome aggregates but stops at the cart and has no public trace corpus; Ottom is commercial and stops before payment.
- ARC (free) is the closest: 38,134 stores checked, weekly snapshots from Oct 2026, browser cart test on 83 stores. It does not publish per-step traces, does not do human-vs-agent content/price parity, and focuses on Shopify-type stores.
- Failure rates show the problem is real: ARC found 42% of cart attempts failed (57.6% reached cart); Eli found 34.4% of 1,832 retailers bot-walled and 86.9% of Shopify product pages returned 429 at ≤1 request/second; Herald found 28% of 102 agent checkouts never reached the payment page; VitalHound found only 4 of 50 stores reached checkout, 27 were turned away by bot protection and 17 were stuck. Sources: [ARC state of agent checkout 2026-12-05](https://www.arcreport.ai/blog/state-of-agent-checkout-2026-12-05), [Eli 2026-12-05](https://www.hireeli.io/research/ai-agent-readiness-2026), [Herald 2026-10-16](https://useherald.dev/research/agent-checkout), [VitalHound 2026-12-07](https://vitalhound.com/research/ai-shopping-readiness).

**Who would pay.**

- **Agencies and e-commerce teams:** alerts when a partner or client site breaks for agents, with the failing step and evidence; comparable agency plans sell at £399/month for 30 sites and Ottom at $19–$199 per storefront per month. Price: €99/month Pro (25 domain alerts, API), €299/month Agency (100 domains, exports, webhooks), €999–€2,000/month data partner (bulk history, commercial licence, custom cohorts).
- **AI shopping/agent vendors:** a quality signal for routing and a public benchmark to point to; data licence.
- **Analysts and press:** free aggregates create citations and distribution; paid reports cover sectors.

**The moat, stated honestly.** The harness code is copyable. The defensible asset would be (a) a public, dated trace archive that competitors cannot backfill, (b) a transparent, reproducible methodology that earns citations, and (c) distribution across 20+ platforms and a category name. None of that exists on day one. That is why the decision is **validate first, build only if the gates pass**, not "launch next week".

**Product Law test on the alternative (current status).**

| Law test | Status |
|---|---|
| New / creative / revolutionary | **Plausibly yes** for continuous public human-vs-agent parity traces; no comparable open dataset was found. "Revolutionary" is not proven until the data exists. |
| Solves a big problem | **Yes.** Agent access failures and human/agent differences affect merchants, agent vendors and consumers; documented failure rates above. |
| Cannot be trivially built | **Unproven.** Code is easy; sustained measurement and history are not. Only 6–12 months of operation creates a real barrier. Gates below require proof of execution before building. |
| Broad distribution | **Yes.** The 22-platform plan in section 3 fits a benchmark + open dataset. |

**Pre-build gates (zero spend, 14 days, private, no publishing):**

1. **Feasibility:** 300 sites × 3 profiles/day and 100 read-only tasks/day run inside GitHub Free limits; schema validates; no job over 6 hours.
2. **Signal:** at least 20% of the 300-site panel shows a reproducible declared-vs-served gap or human-vs-agent content/price gap; rerun of a 10% sample gives the same classification.
3. **Demand:** 15 conversations with agencies, merchants or agent vendors and 3 written pilot commitments at ≥€99/month (no cold email; use existing contacts, communities and inbound). If no one will pre-commit, stop.
4. **Law and safety:** legal review; honest user agent; robots.txt respected; no spoofing of third-party crawler identities; no login; no purchase; no CAPTCHA/WAF bypass; opt-out page; no personal data.

If gates pass, publish the benchmark as the headline product. If any gate fails, the honest result is another refusal, recorded with proof.

---

## 2. Measurement schema and daily crawl plan (zero spend)

The design below covers the proposed fields and the behavioral layer of the Agent Parity Index. Even if Master later chooses only a subset, the schema is versioned so the same panel can be collected once and reused.

### 2.1 Architecture at a glance

```
Panel (domains.csv, versioned)
   │
   ├─ Static layer (GitHub Actions, 4 shards)  ──▶ observations/date=YYYY-MM-DD/*.parquet
   │     robots.txt · llms.txt · HTML head · JSON-LD · agent files · payment signals
   ├─ Parity layer (GitHub Actions, 8 shards)   ──▶ parity/date=YYYY-MM-DD/*.parquet
   │     human browser vs plain HTTP vs markdown Accept vs honest agent UA
   ├─ Task layer (GitHub Actions, 10 shards)    ──▶ tasks/date=YYYY-MM-DD/*.parquet + traces
   │     pinned local open agent, read-only tasks, failure classes, trace hashes
   ▼
Merge + validate (single job) ──▶ diffs/ · aggregates/ · manifest.json (sha256 per file)
   │                                    │
   │                                    ├─▶ Hugging Face dataset (public free layer, canonical)
   │                                    ├─▶ Kaggle mirror (monthly/free snapshot)
   │                                    ├─▶ Zenodo DOI (quarterly frozen snapshot)
   │                                    ├─▶ GitHub Pages static explorer (latest + 30-day diffs)
   │                                    └─▶ R2 private bucket + free Worker (paid history/API)
   ▼
Alerts / licensed access (Stripe subscription → licence key → Worker)
```

### 2.2 Panel and cadence

- **Panel:** fixed core of 1,000 domains (Tranco top 10,000 stratified by rank) plus 2,000 retail/e-commerce/travel/SaaS domains from public lists, plus 2,000 rotating domains from Tranco top 100,000. `panel/domains.csv` is versioned with `domain`, `cohort`, `vertical`, `country_if_known`, `source`, `first_seen`, `active`. Start with 1,000 core sites daily, expand to 4,000 when throughput is measured. Do not add sites that ask to be removed.
- **Cadence:** daily crawl at 03:17 UTC (GitHub cron uses UTC; avoid the top of the hour because runs can be delayed; do not rely on exact timing). Weekly panel refresh; monthly roll-up; quarterly frozen DOI snapshot.
- **Politeness:** 1 concurrent request per host; ≥1 second between requests to the same host; 3s connect timeout, 8s total timeout; body cap 512 KB for HTML/text; stop on 429/503 and record `Retry-After`; GET/HEAD only; no POST; no auth; no CAPTCHA solving; identify honestly as `CodeRedAgentIndex/0.1 (+https://codered-dot.github.io/income-engine/bot)`.
- **Robots:** fetch `/robots.txt` first. For our own user agent, if a path is disallowed, record `robots_disallowed` and do not fetch it. For the parity measurement, compare only within what our honest agent is allowed to fetch. **Never spoof GPTBot, ClaudeBot, Googlebot or any other identity.** If the law/legal review wants a "named bot" view, use only published robots rules, not impersonation.

### 2.3 Exact measurement schema

All datasets use UTF-8 JSON/Parquet and a manifest with SHA-256 per file. The observation record is one row per domain per day:

```json
{
  "schema": "agent-parity/observation-v1",
  "scan_id": "2026-12-16:example.com",
  "date": "2026-12-16",
  "domain": "example.com",
  "url": "https://example.com/",
  "panel": "core",
  "rank_bucket": "top-1k",
  "vertical": "retail",
  "country": "DE",
  "scanned_at": "2026-12-16T03:21:44Z",
  "probe_region": "github-actions",
  "harness_version": "0.1.0",
  "user_agent": "CodeRedAgentIndex/0.1 (+https://codered-dot.github.io/income-engine/bot)",
  "fetch": {
    "status": 200, "final_url": "https://example.com/", "elapsed_ms": 412,
    "content_type": "text/html; charset=utf-8", "bytes": 18422,
    "sha256": "…", "truncated": false, "error": null
  },
  "robots": {
    "url": "https://example.com/robots.txt",
    "status": 200, "bytes": 312, "sha256": "…",
    "sitemaps": ["https://example.com/sitemap.xml"],
    "groups": [
      {"user_agents": ["GPTBot"], "rules": [{"type": "disallow", "path": "/"}], "crawl_delay": null}
    ],
    "content_signals": {"ai-train": "no", "search": "yes", "ai-input": "no"},
    "ai_bots": {
      "GPTBot": {"declared": "disallow", "group": "GPTBot", "rule": "Disallow: /", "crawl_delay": null},
      "OAI-SearchBot": {"declared": "absent", "group": null, "rule": null, "crawl_delay": null},
      "ClaudeBot": {"declared": "absent", "group": null, "rule": null, "crawl_delay": null},
      "PerplexityBot": {"declared": "absent", "group": null, "rule": null, "crawl_delay": null},
      "CCBot": {"declared": "disallow", "group": "*", "rule": "Disallow: /", "crawl_delay": null}
    }
  },
  "llms": {
    "url": "https://example.com/llms.txt", "status": 404,
    "content_type": null, "bytes": 0, "sha256": null,
    "valid": false, "h1": null, "summary": null, "sections": 0,
    "link_count": 0, "full_status": 404
  },
  "html": {
    "title": "Example Shop", "description": "…", "canonical": "https://example.com/",
    "lang": "de", "h1_count": 1, "word_count": 812,
    "jsonld_types": ["Organization", "WebSite", "Product", "Offer"],
    "open_graph": true, "markdown_alternate_links": []
  },
  "structured_data": {
    "jsonld_blocks": 3,
    "products": 1,
    "offers": [{"price": "19.99", "currency": "EUR", "availability": "InStock"}],
    "organization": true, "breadcrumb": true
  },
  "agent_interfaces": {
    "probes": [
      {"path": "/.well-known/agents.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/.well-known/ai-agent.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/.well-known/ai-catalog.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/.well-known/mcp.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/.well-known/mcp/server-card.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/.well-known/agent-card.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/.well-known/ucp", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/agents.md", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null},
      {"path": "/openapi.json", "method": "GET", "status": 404, "content_type": null, "sha256": null, "valid_json": false, "spec": null}
    ],
    "link_headers": {}
  },
  "payments": {
    "x402": {"present": false, "status": null, "accepts": []},
    "acp": {"manifest": false, "feed": false},
    "ucp": {"profile": false, "services": []},
    "ap2": {"manifest": false},
    "checkout_links": []
  },
  "parity": {
    "profiles": {
      "browser": {"status": 200, "bytes": 18422, "sha256": "…", "price": "19.99", "availability": "InStock", "title": "Example Shop"},
      "plain_http": {"status": 200, "bytes": 17201, "sha256": "…", "price": "19.99", "availability": "InStock", "title": "Example Shop"},
      "markdown": {"status": 200, "content_type": "text/markdown", "bytes": 5210, "sha256": "…"},
      "agent": {"status": 200, "bytes": 17201, "sha256": "…", "price": "19.99", "availability": "InStock", "title": "Example Shop"}
    },
    "diffs": []
  },
  "tasks": [
    {"task_id": "find_price", "type": "read_only", "agent": "local-browser-agent",
     "model": "pinned-open-model@version", "harness": "0.1.0",
     "outcome": "success", "failure_class": null, "steps": 6,
     "duration_ms": 48210, "trace_sha256": "…"}
  ],
  "hashes": {"state_sha256": "…"},
  "errors": []
}
```

**Field rules**

- `ai_bots` covers at least: `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User`, `Googlebot`, `Google-Extended`, `Applebot`, `Applebot-Extended`, `CCBot`, `Meta-ExternalAgent`, `Amazonbot`, `Bytespider`, `DuckAssistBot`, `YouBot`. The list lives in `schema/bots.v1.json`. `declared` is `allow`, `disallow` or `absent`; group-specific rules override `*`; comments and empty lines ignored.
- `llms.valid` is structural only: HTTP 200, text/markdown or text/plain, an H1 on the first non-empty line, optional blockquote summary, H2 sections with Markdown links. It does not grade quality and does not claim any AI reads the file.
- Probe list is bounded to the paths above plus `/llms-full.txt` and `Content-Signal` parsing. A 200 JSON body is recorded as a "signal", not proof of conformance; validate only minimal shape (JSON object, required keys) and log `spec_guess`.
- Payment detection is passive: HTTP 402 responses, `PAYMENT-REQUIRED` / `WWW-Authenticate` headers, a documented x402 `accepts` object, `/.well-known/ucp`, and checkout/agent links found in the site's own files. No endpoint is called with POST; no order is created.
- Parity profiles use honest user agents: Chromium default UA for `browser`; `CodeRedAgentIndex/0.1` for `plain_http`, `markdown` (`Accept: text/markdown`) and `agent`. Compare extracted price (first matching product price + currency), availability text, title, H1 and policy snippets. Store text hashes, not full page copies. Raw HTML bodies are not kept long-term; hashes allow audit.
- Task layer: only read-only tasks on product/detail pages: `find_price`, `total_price_with_shipping_if_shown`, `availability`, `return_policy`, `compare_two_items`. `failure_class` is one of `bot_wall`, `captcha`, `js_required`, `login_required`, `price_missing`, `out_of_stock`, `navigation_failure`, `timeout`, `robots_disallowed`, `other`. Agents run with a pinned open-weight model and harness version; no network calls to paid model APIs.
- `diff` records use `agent-parity/diff-v1`: `{schema, date, domain, events:[{type, path, before_sha256, after_sha256, from, to, severity}]}`. Event types: `robots.file_added|removed|changed`, `robots.bot_rule_flip`, `robots.content_signal_change`, `llms.added|removed|changed`, `html.jsonld_types_changed`, `agent_interface.added|removed|status_change`, `payment_endpoint.added|removed|status_change`, `parity.price_changed`, `parity.content_changed`, `task.outcome_flip`, `fetch.status_class_change`.
- `aggregate` records use `agent-parity/aggregate-v1`: panel size, scanned count, error count, share and 95% Wilson interval for each metric, week-over-week delta, cohort splits by rank/vertical/country, methodology version. Small samples are always shown with `n`; no percentage without n. Canary reruns of 50 sites measure the noise floor.

### 2.4 Daily crawl plan and realistic throughput

GitHub limits assumed (checked December 2026): standard GitHub-hosted runners on **public repositories are free/unmetered**; **6-hour** max per job; **20 concurrent jobs** on the Free plan (shared by the account); matrix up to 256 jobs; cron can be delayed and public-repo schedules auto-disable after 60 days of inactivity; Pages site soft limits 1 GB and 100 GB/month bandwidth; repository recommended under 1–5 GB. Sources: [GitHub Actions limits](https://docs.github.com/en/actions/reference/limits), [Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [workflow events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [large files](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).

| Layer | Per-site cost (estimate) | Shards × duration | Realistic daily volume | Notes |
|---|---|---|---|---|
| Static | 6–10 GETs, ≤512 KB HTML cap; ~2–5s per site per worker with 8 workers | 4 shards × 1–2h | **2,000–5,000 sites/day**; start at 1,000 | Conservative; first one-day spike must measure actual times; respect 20-job account limit; keep other repo workflows running |
| Parity | 3 profiles × 1 page; JS render; ~10–25s per site | 8 shards × 1–2h | **300–1,000 sites/day**; start at 300 | Block images/fonts/media; browser contexts 2 per shard; compare extracted facts only |
| Read-only agent tasks | 1 task; local small model on CPU; ~30–120s | 10 shards × 2–4h | **100–300 tasks/day**; start at 100 | The bottleneck; local model only, zero API spend; measure tokens/s on the first spike; degrade gracefully if a task times out |
| Merge + validate | One job | 1 job × 5–15 min | Daily | Runs after matrix; validates schema, builds diffs/aggregates, publishes |
| Weekly report | One job | 1 job × 15 min | Weekly | Refresh panel, rollups, public report |

Estimated average daily Actions use: static ~6 job-hours, parity ~8 job-hours, tasks ~20 job-hours, merge <1 — all free on a public repo, but it uses the account's 20-job concurrency window for parts of the day. Schedule layers at different hours (static 03:17 UTC, parity 05:00 UTC, tasks 07:00 UTC, merge 13:00 UTC) so other workflows are not starved and no single job exceeds 6h. A one-day feasibility spike is required before committing to these numbers; they are estimates, not measurements.

### 2.5 Storage, size and free-tier limits

| Store | What goes there | Estimated size | Limit / cost |
|---|---|---|---|
| Hugging Face Dataset (public) | Parquet observations, diffs, aggregates, tasks (free layer); weekly snapshots | 3,000 sites/day at ~3 KB gzipped ≈ 9 MB/day ≈ 264 MB/month ≈ 3.1 GB/year; parity/tasks add ~2–4 GB/year | Public storage best-effort; private 100 GB on free account; `huggingface_hub` upload with write token ([storage limits](https://huggingface.co/docs/hub/storage-limits), [upload guide](https://huggingface.co/docs/huggingface_hub/guides/upload)) |
| Kaggle Dataset (mirror) | Monthly snapshot + notebook | < 50 GB/year | 200 GB per dataset, 50 top-level files, CLI/API key ([docs](https://www.kaggle.com/docs/datasets), [API](https://www.kaggle.com/docs/api)) |
| Zenodo | Quarterly frozen snapshot + DOI | < 5 GB per record | 50 GB / 100 files per record; no promotional-only uploads; REST API with token ([FAQ](https://support.zenodo.org/help/en-gb/1-upload-deposit/80-what-are-the-size-limitations-of-zenodo), [developer docs](https://developers.zenodo.org/)) |
| GitHub | Code, workflows, schema, panel, static explorer data (latest + 30-day diffs) | Repo < 500 MB; Pages < 100 MB | Public repo free Actions; Pages ≤ 1 GB site, soft 100 GB/month bandwidth; repo recommended < 1 GB, hard guidance < 5 GB ([repo limits](https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits)) |
| GitHub Releases | Monthly Parquet bundles | ~250 MB/month; < 2 GiB per asset | 1,000 assets/release, < 2 GiB each, no total release size limit ([docs](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)) |
| GitHub Actions artifacts | Short-lived raw traces/screenshots for 7–14 days | Keep < 400 MB at any time | Free plan artifact storage is small (500 MB private); retention 7–14 days; public repo quotas should still be treated as finite |
| Cloudflare R2 + Worker (optional, free) | Paid full-history objects + API/licence check | Full history under 10 GB for several years at this rate | R2 free: 10 GB-month, 1M Class A, 10M Class B, zero egress; Workers free: 100k requests/day; 5 cron triggers ([R2 pricing](https://developers.cloudflare.com/r2/pricing), [Workers limits](https://developers.cloudflare.com/workers/platform/limits)) |

Raw HTML bodies are not committed. Store hashes and extracted fields; keep raw parity screenshots only on failures and only for 7–14 days in Actions artifacts. Never commit live ledger dumps or raw pages; the repository stays small.

### 2.6 Free public layer and paid tier

**Free public layer (acquisition and trust):**

- Daily aggregate JSON/CSV: panel counts, declared vs served access, llms.txt validity, agent interface presence, parity difference rate, task success rates with confidence intervals.
- Latest per-domain observation (no history) and the last 30 days of diffs on a static GitHub Pages explorer; search and filters run in the browser, no server.
- Weekly public report and methodology; harness code MIT; schema files.
- Hugging Face/Kaggle public mirror of the latest snapshot + 30-day window + aggregates, under CC BY-NC 4.0 (data) and MIT (code). Zenodo gets a frozen quarterly aggregate snapshot with a DOI.
- Why this works: free aggregate/index data earns citations, backlinks and platform distribution; it does not give away the full time series.

**Paid tier (the product is history, alerts, and commercial use):**

| Tier | Price | What the buyer gets |
|---|---:|---|
| Pro | €99/month | Full history API for 25 domains, 10,000 requests/month, daily diffs, email alerts, 12-month archive |
| Agency | €299/month | 100 domains, 100,000 requests/month, CSV/Parquet exports, webhook/Slack alerts, full history, 5 seats, white-label charts |
| Data partner | €999/month | Bulk history, commercial-use licence, custom cohort, quarterly analyst call; €2,000/month with custom crawl of buyer-supplied domains |

Do not sell "AI-visibility audit" here. The paid value is a unique longitudinal record and alerts. Free data stays fresh enough to be cited; the archive is the paid asset.

### 2.7 How a buyer pays through the existing Stripe

1. In the existing Stripe account, create three recurring EUR prices (Pro €99, Agency €299, Data partner €999) and Payment Links (or one Checkout Session endpoint). No new vendor; no card data touches us.
2. Buyer pays through Stripe Checkout. Stripe handles tax/receipts as configured today.
3. A scheduled GitHub Actions job `billing-sync.yml` (cron every hour; manual dispatch; using the existing `STRIPE_SECRET_KEY` secret) lists active subscriptions from the last 24 hours, maps `subscription_id` → tier, and writes a licence record: random 32-byte key, `sha256(key)`, tier, status, customer email, period end. It emails the key once through the existing `GMAIL_USER` / `GMAIL_APP_PASSWORD` secrets. The key itself is never committed; only its hash and Stripe ids.
4. API: a free Cloudflare Worker checks `Authorization: Bearer <key>` against its KV/licence store and serves R2 objects (or signed download links) within the free 100k requests/day limit. Stripe customer portal handles cancel/refund; next hourly sync disables the key. If the project keeps its "no Cloudflare" rule, fallback: no API; the GitHub job emails a licensed download link daily; the paid tier starts as a daily data bundle, not an API.
5. Existing Stripe fees apply only when a buyer pays (see 1.5). The job itself uses free GitHub Actions minutes.

No secret goes in the repository. The report lists only secret names and uses the existing repo secrets.

### 2.8 Legal, ethical and data-protection rules

- Read-only GET/HEAD only. No login, no account creation on target sites, no purchase, no cart, no POST, no CAPTCHA/WAF bypass, no spoofing of third-party crawler names.
- Respect robots.txt for our own agent; publish a contact and removal page; stop on request; honour 429/Retry-After; rate-limit per host.
- Public, non-personal page data only. No scraping of logged-in, banking, health, government or minors-focused sites; exclude pages with personal data; do not store full page bodies long-term.
- No AI training on stored content. Compare only extracted facts and hashes. Attribute sources; link to the live page so readers can verify.
- Check each target site's terms and the platform's rules before any commercial launch; obtain legal review (EU/Germany) before charging money. Do not present measurements as legal conclusions or accuse a site of "cloaking" without evidence; label differences as "observed difference on date X".

---

## 3. Distribution plan — 22 real platforms

The Product Law requires broad distribution. Publishing is free on all platforms below, except where noted ("paid API" or "not zero-spend"). "Have it?" was checked against the repository workflows/secrets and the browser on 2026-12-16; it does not claim any account beyond evidence. Nothing was posted in this piece.

| # | Platform | Fits what format | Account / token needed | Have it? (2026-12-16) | Programmatic publish? | Start today? |
|---:|---|---|---|---|---|---|
| 1 | **GitHub** (repo, Releases, Pages, Discussions) | Code, harness, schema, releases, static explorer, monthly data bundles | GitHub account + repo token; account `codered-dot` connected; `GITHUB_TOKEN` in Actions | **Yes** | **Yes** — REST API, git, Actions, Pages | **Yes** |
| 2 | **GitHub awesome-lists / data lists** (PRs to public lists) | PR adding dataset + methodology + licence | Same GitHub account | **Yes** | **Yes** — PR via API/gh | No (needs product) |
| 3 | **dev.to** | Technical posts: methodology, first findings, schema, agent failure classes; canonical back to repo | `DEVTO_API_KEY` repo secret; account `codered-engine` with published posts | **Yes** | **Yes** — `POST /api/articles` with `api-key` header | **Yes** |
| 4 | **npm** | `agent-parity` CLI/schema validator + dataset downloader | npm account + granular token with 2FA or OIDC trusted publishing | **No** | **Yes** — `npm publish`, OIDC trusted publishing (npm CLI ≥11.5.1) | No (needs account/token) |
| 5 | **PyPI** | Python client `agent-parity` + notebook helper | PyPI account + token or Trusted Publishing | **No** | **Yes** — upload API / OIDC; 100 MB/file, 10 GB/project | No |
| 6 | **Hugging Face Datasets** | Canonical public dataset (Parquet) + dataset card, interactive viewer | HF account + write token | **No** | **Yes** — `huggingface_hub` upload | No |
| 7 | **Kaggle** | Monthly snapshot + notebook "Agent parity: what changed this month" | Kaggle account + `kaggle.json` API token | **No** | **Yes** — Kaggle CLI `datasets create/version` | No |
| 8 | **Zenodo** | Quarterly frozen snapshot + DOI (citable) | Zenodo account + access token | **No** | **Yes** — REST depositions + publish | No |
| 9 | **Figshare** | Dataset mirror + DOI | Figshare account; OAuth/API token | **No** | **Yes** — API v2 create/publish | No |
| 10 | **data.world** | Queryable dataset + SQL/Notebook demo | data.world account + API token | **No** | **Yes** — REST datasets/uploads API | No |
| 11 | **Google Dataset Search** | Landing page with schema.org `Dataset` markup + sitemap | No account; needs a public, crawlable landing page | **Yes** (we control Pages) | **No submission API** — indexing by markup/sitemap | No (needs landing page first) |
| 12 | **Product Hunt** | Launch post: "Agent Parity Index — what AI agents actually get on the web" | Product Hunt account; GraphQL API write access is gated/read-only by default | **No** | **Partial** — API read by default; write on request | No (manual launch after product) |
| 13 | **Hacker News** | Show HN post (runnable benchmark + data) | HN account; no official write API | **No** | **No** — Firebase API read-only; web form | No (manual; follow Show HN rules) |
| 14 | **Reddit** | Posts only in communities that allow data/launches: r/datasets, r/SideProject, r/InternetIsBeautiful, r/webdev (Showoff Saturday), r/SEO (check rules) | Reddit account + OAuth app (script app) | **No** | **Yes** — `POST /api/submit` via OAuth; strict subreddit rules; commercial use gated | No (rules + account) |
| 15 | **Mastodon** | Short posts, daily diff highlights, links; bot account allowed with rules | Mastodon account + OAuth token with `write:statuses` | **No** | **Yes** — `POST /api/v1/statuses` | No |
| 16 | **Bluesky** | Short posts, daily top movers; custom feed | Bluesky account + app password | **No** | **Yes** — `com.atproto.server.createSession` + `repo.createRecord` | No |
| 17 | **LinkedIn** | Longer professional posts, charts, benchmark findings; personal profile share API; company page requires approval | LinkedIn account/OAuth; personal share token; browser shows auth wall/not signed in | **No** | **Partial** — personal "Share on LinkedIn" API; org pages need Community Management approval | No (needs sign-in/OAuth) |
| 18 | **Medium** | Narrative posts (import/canonical from repo) | Medium account; **no new integration tokens issued**; existing tokens only | **No** | **No** for new tokens — manual/import/RSS | No (manual) |
| 19 | **Substack** | Newsletter series, weekly benchmark digest | Substack account; **no public publishing API** | **No** | **No** — manual/email | No (manual) |
| 20 | **Hashnode** | Developer articles (manual/free) | Hashnode account; GraphQL API requires paid Pro since 2026-05-13 | **No** | **No** at zero spend (free API retired; manual only) | No (manual if used) |
| 21 | **Indie Hackers** | Build-in-public updates, revenue/lessons, milestone posts | Indie Hackers account; no official write API found | **No** | **No** — manual | No |
| 22 | **Apify** | Public Actor that fetches one domain's agent-parity record; funnel to dataset | Apify account; store `codered_engine` exists with 10 public actors; no token in repo secrets | **Account exists; token not verified** | **Yes** — Apify API/store publishing | No (needs token) |

**Not recommended for new work:** **OSF Projects** (new Projects closed 2026-11-16, read-only 2027-02-19; only Registrations/Preprints continue); **Lobsters** (invite-only, no write API); **X/Twitter** and other paid/restricted APIs are outside zero-spend.

**Ready to start today (credentials in place):** GitHub (repo/Pages/Releases; same account for awesome-list PRs once a product exists) and dev.to. Both already have working credentials in the project. Everything else is free to use once a person signs in or creates a token; none requires spend.

### 3.1 What each platform needs to be worth posting

Do not post the same link everywhere. Each platform gets an artifact it can use:

- **GitHub:** `agent-parity` harness, schema, panel list, issues, weekly release; one canonical README with decision, method, licence.
- **dev.to / Hashnode / Medium:** three technical articles with real numbers: "What AI agents actually receive", "How we measure human vs agent parity", "The first 30 days of agent access changes".
- **Hugging Face / Kaggle:** dataset card, Parquet files, notebook; dataset viewer; monthly notebook with charts.
- **Zenodo / Figshare / data.world:** citable DOI snapshot + methodology; updated quarterly (not monthly promotional uploads).
- **Google Dataset Search:** a static landing page with `Dataset` JSON-LD, licence, spatial/temporal coverage, same canonical URL as the data.
- **npm / PyPI:** CLI and Python client to download/slice data or validate a URL against the schema.
- **Mastodon / Bluesky:** daily or weekly automated top-mover posts from the public aggregates; no spam; link to the data and methodology.
- **LinkedIn:** weekly summary for agencies/merchants; native charts; link in comments if platform convention requires.
- **Reddit:** only where rules allow; post the data/methodology and answer questions; no pure self-promotion; r/datasets and r/SideProject first; r/webdev only on Showoff Saturday.
- **Product Hunt / Hacker News / Indie Hackers:** launch after the benchmark has real history and a live explorer; Show HN must be runnable and non-trivial; no launch before gates pass.
- **Apify:** a small actor returning one domain's latest record; free tier; link to dataset.

### 3.2 Rollout order when (and only when) the product is approved

1. **Day 0 (after build):** GitHub repo public, Pages explorer, ML licence, dev.to launch post. Start collecting daily data before any promotion; publish weekly aggregates from week 1.
2. **Week 1–2:** create accounts/tokens for HF, Kaggle, Zenodo, npm, PyPI; publish dataset v0.1 and clients; update Google Dataset Search markup; Figshare/data.world mirrors.
3. **Week 2–4:** Mastodon/Bluesky daily top movers; one LinkedIn post per week; one Reddit post in r/datasets after checking rules; Indie Hackers build log.
4. **Week 4+ (if gates pass and history exists):** Product Hunt launch, Show HN, Medium/Substack/Hashnode cross-posts, awesome-list PRs, Apify actor.

---

## 4. What still needs a person

1. **Master: go/no-go** on the 14-day validation of the Agent Parity Index (zero spend, private). No build or publish before that.
2. **Stripe:** approve the pricing tiers and create (or authorise creation of) the three recurring EUR prices/Payment Links in the live Stripe account. Existing `STRIPE_SECRET_KEY` covers API access, but pricing is a business decision.
3. **Accounts and tokens:** npm, PyPI, Hugging Face, Kaggle, Zenodo, Figshare, data.world, Reddit (and subreddit rule check), Mastodon, Bluesky, LinkedIn, Product Hunt, Hacker News, Medium, Substack, Hashnode, IndieHackers, Apify token. Only GitHub and dev.to are ready today.
4. **Legal review:** robots/ToS, read-only task rules, data licence, imprint/contact and removal policy, Stripe/tax setup before charging.
5. **Distribution decisions:** which Reddit communities and which wording pass their rules; LinkedIn/Product Hunt/HN launch timing; whether to keep the "No Cloudflare" rule (if yes, paid API is replaced by emailed daily bundles).
6. **Contra:** sign-in works; no action needed for sign-in itself. Profile/gig edits from the earlier brief still wait on Master's decisions.

---

## 5. Sources

All links were opened or checked on 2026-12-16 unless a date is shown in the text.

### Law and repository

- `plans/product-law.md`, commit `4ea2856a`, in `codered-dot/income-engine`.
- Existing repo facts: `.github/workflows/devto-publish.yml` (dev.to key names), `.github/workflows/pages.yml` (site build/test path), `.github/workflows/freelance-inbox.yml` (reply watcher), README (secret names, Stripe payment link).

### Market, buyers and pricing

- https://tryprofound.com/pricing
- https://peec.ai/pricing
- https://otterly.ai/pricing
- https://ahrefs.com/brand-radar
- https://ahrefs.com/ai-visibility-index
- https://visibility.partners/compare/ai-visibility-tools
- https://dealroom.co/charts/generative-engine-optimization-startups
- https://valueaddvc.com/blog/ai-search-optimization-startups-2026-geo-aeo-funding-investors
- https://sacra.com/c/peec
- https://firstpagesage.com/seo-blog/geo-aeo-pricing-statistics
- https://www.ai-visibility-api.com/blog/guides/who-uses-ai-visibility-apis
- https://www.ai-visibility-api.com/blog/guides/white-label-ai-visibility-api-to-resell-geo-data
- https://www.getaicited.co/en/agencies
- https://zenodo.org/records/22480734
- https://arxiv.org/html/2604.07585
- https://zadoosh.com/blog/trust-ai-visibility-data
- https://assets-eu.researchsquare.com/files/rs-11390685/v1/7a35ad53-1e7d-410f-9103-19f868753dbe.pdf
- https://pinecrestinsights.com/analysis/ai-visibility-tools-dont-say-how-their-numbers-are-made/

### Comparable indexes, datasets and limits

- https://builtwith.com/plans
- https://www.wappalyzer.com/pricing
- https://publicwww.com/prices.html
- https://www.similarweb.com/packages/web?type=Individuals
- https://www.sec.gov/Archives/edgar/data/1842731/000184273126000018/smwb-20251231.htm
- https://darkvisitors.com/pricing
- https://httparchive.org/docs/guides/getting-started
- https://www.commoncrawl.org/about
- https://tranco-list.eu/
- https://developers.cloudflare.com/radar/
- https://radar.cloudflare.com/ai-insights
- https://blog.cloudflare.com/agent-readiness
- https://agenteconomy.to/stats/which-agent-standards-are-actually-adopted
- https://almanac.httparchive.org/en/2025/generative-ai
- https://blog.commoncrawl.org/blog/a-content-analysis-of-llms-txt-files-from-the-july-2026-crawl-archive
- https://www.arcreport.ai/
- https://www.arcreport.ai/methodology
- https://www.arcreport.ai/pricing
- https://www.arcreport.ai/blog/state-of-agent-checkout-2026-12-05
- https://huggingface.co/datasets/ArcReport/arc-agent-commerce
- https://ottom.io/pricing
- https://ottom.io/benchmarks
- https://ottom.io/benchmarks/all
- https://scovant.com/research
- https://agenticreadiness.org/about
- https://github.com/Crawlora-org/ai-crawler-blocking-index-data
- https://sitetells.com/research/llms-txt-adoption
- https://answerindex.org/reports/2026-11-ai-crawler-index
- https://iabig.com/ai-crawler-census
- https://ahrefs.com/blog/llmstxt-study
- https://tanod.dev/reports/weekly/2026-W50.html
- https://agent402index.com/
- https://github.com/ai-robots-txt/ai.robots.txt
- https://www.hireeli.io/research/ai-agent-readiness-2026
- https://useherald.dev/research/agent-checkout
- https://www.vitalhound.com/research/ai-shopping-readiness
- https://scayl.ai/ai-agent-checkout-benchmark-414-stores
- https://ghostagentlab.com/pricing
- https://agentmonitor.io/pricing
- https://yarvi.ai/pricing
- https://getagentpass.com/pricing
- https://asvaai.com/pricing
- https://agentchecker.ai/agencies
- https://findmybrand.ai/agentic-commerce-readiness-audit-cost

### Standards and agent interfaces

- https://llmstxt.org/
- https://www.answer.ai/posts/2024-09-03-llmstxt
- https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- https://developers.openai.com/api/docs/bots
- https://anthropic.com/crawl
- https://developers.google.com/crawling/docs/google-extended
- https://commoncrawl.org/ccbot
- https://docs.perplexity.ai/docs/resources/perplexity-crawlers
- https://www.cloudflare.com/press/press-releases/2025/cloudflare-just-changed-how-ai-crawlers-scrape-the-internet-at-large
- https://www.cloudflare.com/press/press-releases/2025/cloudflare-gives-creators-new-tool-to-control-use-of-their-content
- https://blog.cloudflare.com/content-independence-day-ai-options
- https://developers.google.com/merchant/ucp/guides/merchant-center/integration
- https://blog.google/products/ads-commerce/agentic-commerce-ai-tools-protocol-retailers-platforms
- https://www.coinbase.com/developer-platform/discover/launches/x402
- https://www.linuxfoundation.org/press/linux-foundation-announces-operational-launch-of-x402-foundation-to-standardize-internet-native-payments-for-ai-agents-and-applications
- https://stripe.com/blog/machine-payments-protocol
- https://stripe.com/newsroom/news/agentic-commerce-suite
- https://github.com/wild-card-ai/agents-json
- https://aiia.ro/spec/ai-agent-json/
- https://agents.md/
- https://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/
- https://modelcontextprotocol.io/seps/2127-mcp-server-cards
- https://cloud.google.com/blog/products/ai-machine-learning/announcing-agents-to-payments-ap2-protocol
- https://www.mastercard.com/global/en/news-and-trends/stories/2025/agentic-commerce-framework.html
- https://fidoalliance.org/fido-alliance-to-develop-standards-for-trusted-ai-agent-interactions

### Infrastructure, fees and platform APIs/rules

- https://docs.github.com/en/actions/reference/limits
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
- https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows
- https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github
- https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits
- https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases
- https://developers.cloudflare.com/workers/platform/limits
- https://developers.cloudflare.com/workers/platform/pricing
- https://developers.cloudflare.com/workers/configuration/cron-triggers
- https://developers.cloudflare.com/r2/pricing
- https://developers.cloudflare.com/pages/platform/limits
- https://huggingface.co/docs/hub/storage-limits
- https://huggingface.co/docs/hub/repositories-recommendations
- https://huggingface.co/docs/huggingface_hub/guides/upload
- https://www.kaggle.com/docs/datasets
- https://www.kaggle.com/docs/api
- https://support.zenodo.org/help/en-gb/1-upload-deposit/80-what-are-the-size-limitations-of-zenodo
- https://developers.zenodo.org/
- https://docs.npmjs.com/about-authentication-tokens
- https://docs.npmjs.com/trusted-publishers
- https://docs.pypi.org/project-management/storage-limits
- https://docs.pypi.org/publishing/publishing-to-pypi
- https://stripe.com/en-de/pricing
- https://stripe.com/billing/pricing
- https://developers.forem.com/api/v1 (dev.to API; see also https://docs.dev.to/api)
- https://producthunt.com/v2/docs
- https://news.ycombinator.com/showhn.html
- https://support.reddithelp.com/hc/en-us/articles/16160319875092
- https://support.reddithelp.com/hc/en-us/articles/360043504051-What-constitutes-spam
- https://docs.joinmastodon.org/methods/statuses
- https://docs.bsky.app/docs/tutorials/creating-a-post
- https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin
- https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review
- https://help.medium.com/hc/en-us/articles/213480228-API-Importing
- https://support.substack.com/hc/en-us/articles/360038433912-Does-Substack-have-an-API
- https://hashnode.com/changelog/2026-05-13-graphql-api-paid-access
- https://apidocs.hashnode.com
- https://developer.data.world/docs/api-getting-started
- https://docs.figshare.com
- https://info.figshare.com/user-guide/how-to-use-the-figshare-api
- https://developer.osf.io
- https://help.osf.io/article/759-details-of-osf-projects-transition
- https://developers.google.com/search/docs/appearance/structured-data/dataset
