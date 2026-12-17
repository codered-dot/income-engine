# 01 — Developer and product platforms (10)

Every block is exact copy plus exact steps. Replace `{SITE}`, `{API}`, `{REPO}`, `{NPM}`, `{SPEC}` first.

---

## 1. GitHub — repository home, release, topics

**Where:** `{REPO}` (already on main)
**Angle:** Open standard plus a working reference implementation; the repo is the trust anchor.
**Exact copy (release title and body):**
> **Title:** MandateScope v1.0.0 — prove what the human allowed when an AI agent buys
>
> **Body:** MandateScope is an open evidence standard and neutral scope verifier for agent-initiated purchases. It turns a signed spending mandate, a purchase, an optional signed approval and an optional signed agent receipt into a deterministic verdict: WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE or INSUFFICIENT_EVIDENCE. Policy MS-POLICY-1 then maps a dispute to PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW. No model is called in the decision path. Zero runtime dependencies. Includes CLI, HTTP API, stdio MCP server, nine conformance vectors and 102 tests. Not legal advice; card-network rules prevail. Read the spec: {SPEC}. Try it: `npx -y mandatescope demo`.

**Steps:** 1) Open `{REPO}` → Releases → Draft a new release. 2) Tag `v1.0.0` on `main`, use the copy above. 3) About → add topics: `ai-agents`, `agentic-commerce`, `agent-payments`, `mandates`, `disputes`, `chargebacks`, `open-standard`, `ed25519`, `mcp`, `x402`. 4) Pin the release in the repo description if Master wants.
**Status:** READY. Code is on main; release and topics need Master.

---

## 2. npm — publish the package

**Where:** `{NPM}` (name `mandatescope` is free; registry returned 404 on 2026-12-17)
**Angle:** Installable standard: `npx -y mandatescope demo` gives a real verdict in seconds.
**Exact copy (package description, already in package.json):**
> Open evidence standard and neutral scope verifier for AI-agent purchases: signed mandates in, deterministic verdicts out.

**Steps:** 1) From a clean checkout: `cd mandatescope && npm test` (expect 102 passing). 2) `npm pack --dry-run` (expect 22 files). 3) `npm publish --access public` with the CodeRed npm account. 4) Check `npx -y mandatescope demo` and `npx -y mandatescope mcp` on a clean machine. 5) Never publish with test keys or an evaluator private key in the package.
**Status:** NEEDS NPM (Master runs publish).

---

## 3. Hacker News — Show HN

**Where:** https://news.ycombinator.com/submit
**Angle:** A public, deterministic policy for a live liability question in agentic commerce; technical readers can audit the code and the conformance vectors today.
**Exact copy:**
> **Title:** Show HN: MandateScope – deterministic evidence for who pays when an AI agent buys wrong
>
> **URL:** `{SITE}`
>
> **First comment:** I built MandateScope because agent purchases now create a dispute nobody can answer with evidence. The merchant has a payment record; the buyer has a prompt. MandateScope defines a signed mandate, a sealed evidence bundle and policy MS-POLICY-1, and decides with plain code (no model in the loop): inside the mandate → principal bears; outside → merchant bears; above a cap → split at the cap; missing approval above the threshold → merchant bears; inconsistent or tampered evidence → human review. Everything is deterministic: Ed25519 envelopes, canonical JSON, integer minor units, SHA-256 bundle seal. Nine conformance vectors regenerate from the engine in CI-style tests. Try `npx -y mandatescope demo`. Spec and code: {REPO}. I would like harsh feedback on the policy choices (especially rule 5) and on the merchant host-matching rules.

**Steps:** 1) Submit URL `{SITE}` with the title above (it must start with "Show HN:"). 2) Immediately add the first comment above. 3) Answer technical questions; do not ask for votes. 4) If the post stalls, do not repost for at least a month.
**Status:** NEEDS DEPLOY (`{SITE}`).

---

## 4. Lobsters — technical link

**Where:** https://lobste.rs (needs an account or invite)
**Angle:** Canonical JSON, Ed25519 key ids, conformance vectors and a deterministic policy engine; Lobsters readers like small zero-dependency tools.
**Exact copy:**
> **Title:** MandateScope: a deterministic evidence standard for AI-agent purchase disputes
>
> **URL:** `{REPO}`
>
> **Tags:** ai, security, privacy, distributed (pick the closest allowed set)
>
> **Summary:** A zero-dependency Node library, CLI, MCP server and policy for deciding whether an agent purchase was inside a signed human mandate, and who bears the money when it was not. Uses Ed25519 envelopes over canonical JSON, SHA-256 sealed bundles, integer-only money and a nine-vector conformance suite. Not legal advice; card-network rules prevail.

**Steps:** 1) Submit link `{REPO}`. 2) Add the summary. 3) Stay for comments; correct errors in the thread and in the repo.
**Status:** NEEDS ACCOUNT.

---

## 5. dev.to — article

**Where:** https://dev.to/new
**Angle:** Developer tutorial: compute a verdict locally in a few lines, then read the policy. Different from HN: show code, not news.
**Exact copy:**
> **Title:** Your agent said it was allowed. Prove it.
>
> **Tags:** ai, agents, payments, opensource
>
> **Body:**
>
> An AI agent buys running shoes for €94. The limit you signed was €80 without approval. Nobody approved it. The buyer disputes the charge. The merchant has a payment record and nothing else. Who pays?
>
> That question is now a live market: Forter's merchant network reports agentic orders at 9.4× their first-week level in the latest 90-day window (17 Sep – 15 Dec 2026) with an average order of $233. Anthemis calls "who pays when an authorized agent buys the wrong thing" one of the two open layers in agentic commerce.
>
> MandateScope is my answer: an open standard (MS/1) and a zero-dependency Node engine. A human signs a mandate (merchants, caps, items, window, approval threshold). Plain code compares a purchase with it:
>
> ```js
> import { evaluatePurchase } from 'mandatescope';
> const check = evaluatePurchase({ mandateJws, purchase });
> // HUMAN_APPROVAL_REQUIRED — 9400 > approval_over_amount 8000
> ```
>
> Seal the evidence bundle, and the same engine returns a dispute determination under policy MS-POLICY-1: PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW, with reasons and rule citations. No model in the decision path. Tamper with one byte and the seal breaks.
>
> Try it: `npx -y mandatescope demo`. Spec: {SPEC}. Code: {REPO}.
>
> It is an evidence-allocation policy, not legal advice, and card-network rules prevail. I would like feedback on the rules and the API.
>
> **Canonical URL:** `{SITE}` (set it in dev.to's canonical field if the landing page is live).

**Steps:** 1) Paste the copy, fix formatting. 2) Add a cover image if Master has one. 3) Publish; do not enable "series" spam. 4) Reply to every comment for 48 hours.
**Status:** NEEDS DEPLOY (`{SITE}`) + ACCOUNT.

---

## 6. Hashnode — tutorial

**Where:** https://hashnode.com (new blog)
**Angle:** Hands-on tutorial: sign a mandate, evaluate a purchase, seal a bundle, review a dispute, in one script.
**Exact copy:**
> **Title:** Verify an AI agent purchase mandate in 40 lines of Node
>
> **Subtitle:** A no-dependency walkthrough of signing, evaluation and dispute review with MandateScope.
>
> **Intro:** Most agent demos show the happy path. Here is the unhappy path: an agent spends more than the human allowed, and the merchant wants to know if the charge can be contested. We generate an Ed25519 key pair, sign a mandate with a €100 per-transaction cap and an €80 approval threshold, evaluate a €94 purchase, then seal the bundle and get a determination. The same script is in the repo. `npx -y mandatescope demo` prints four real outcomes, including a split at the total cap. Full spec: {SPEC}. Not legal advice. **Tags:** ai, node, payments, tutorial, opensource.

**Steps:** 1) Create or reuse the CodeRed Hashnode blog. 2) Paste the intro and the code block from `README.md` / `src/cli.js demo`. 3) Add canonical link `{SITE}` if available. 4) Publish and add the repo link.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 7. Reddit r/AI_Agents — discussion

**Where:** https://www.reddit.com/r/AI_Agents/
**Angle:** Ask practitioners how they handle agent overspend disputes, then show the open standard as a candidate answer.
**Exact copy:**
> **Title:** When a shopping agent buys the wrong thing, who pays? I built an open evidence standard for it — would like your critique
>
> **Body:** We keep seeing the same failure: an agent buys outside what the human allowed, the buyer disputes, and the merchant has no proof of what was authorised. Merchant network data now shows agentic orders reaching 9.4× their first-week level in the latest 90-day window (Forter, Dec 2026), and Anthemis names "who pays when an authorized agent buys the wrong thing" as an open layer.
>
> I built MandateScope: a signed mandate (Ed25519), a deterministic evaluator with no LLM in the decision path, a sealed evidence bundle (SHA-256), and a policy (MS-POLICY-1) that maps a dispute to principal bears, merchant bears, split at the cap, or human review. It runs as a CLI, an MCP server (`npx -y mandatescope mcp`) and a library. Code and spec: {REPO}.
>
> Questions for you: (1) Is "merchant bears when approval above a threshold is missing" the right default? (2) What evidence would you want in a bundle that I missed? (3) Would an MCP tool that checks a cart against a mandate before checkout be useful in your agents? Not legal advice. I built this and I am looking for hard feedback.

**Steps:** 1) Read the subreddit rules on self-promotion; if links are restricted, put the repo in a comment or profile. 2) Post the text. 3) Reply to every substantive comment; log policy objections as GitHub issues.
**Status:** NEEDS ACCOUNT. Use this in day 0 only if the account has normal history; otherwise wait.

---

## 8. Product Hunt — launch

**Where:** https://www.producthunt.com/posts/new
**Angle:** "Open standard for the who-pays question in agentic commerce." Product Hunt needs a working site, a logo and gallery images.
**Exact copy:**
> **Name:** MandateScope
> **Tagline:** Prove what the human allowed when an AI agent buys wrong.
> **Description:** MandateScope is an open evidence standard and deterministic verifier for AI-agent purchases. A human signs a spending mandate; plain code decides whether one purchase is inside it; a sealed evidence bundle becomes a dispute determination: principal bears, merchant bears, split at the cap, or human review. Zero dependencies. No model in the decision path. Free open-source engine, CLI, API and MCP server for Claude, Cursor and other clients. Hosted dispute reviews: $2 via x402 or team API key. Not legal advice.
> **Topics:** Developer Tools, Artificial Intelligence, Open Source, Payments, Fintech
> **First comment:** Hi Product Hunt — I built MandateScope because agentic checkout has a liability hole: when an agent buys the wrong thing, neither side can prove what the human allowed. The repo ships a normative spec, nine conformance vectors and 102 tests, including a real x402 verify/settle flow. Try `npx -y mandatescope demo`. I would love feedback on the policy and on which evidence fields a merchant or PSP needs. Spec: {SPEC}. Code: {REPO}.

**Steps:** 1) Create logo (240×240) and 3 gallery images: hero text, the SPLIT verdict card from `{SITE}`, and the demo terminal. 2) Schedule a 12:01 a.m. PT launch on a weekday. 3) Post the first comment immediately. 4) Answer every comment; do not ask for upvotes.
**Status:** NEEDS ASSET (logo, screenshots) + DEPLOY + ACCOUNT.

---

## 9. Indie Hackers — build-in-public post

**Where:** https://www.indiehackers.com (Groups → post)
**Angle:** Founder story: chose a neutral evidence layer after finding every other agent-infra layer crowded; show the build and the open questions.
**Exact copy:**
> **Title:** I shipped a neutral evidence standard for AI-agent purchase disputes (open source, zero deps)
>
> **Body:** I surveyed the agent-infrastructure market this week. Every easy layer has 3–15 entrants: mandate formats, merchant dispute tools, transparency logs, drift scanners. Several tools sit near it now: ATDRP is an open ACP proposal with a deterministic per-line rule, TruceHQ mediates and People's Court arbitrates. None yet pairs an open evidence standard and sealed bundle with a runnable policy and an anonymised register. So I built MandateScope. A principal signs an Ed25519 mandate; a deterministic evaluator checks a purchase; a sealed bundle becomes a determination under MS-POLICY-1 (principal bears, merchant bears, split at the cap, human review). It has a CLI, a stdio MCP server, conformance vectors and a wired pay door (x402 USDC or Stripe link, $2 per hosted review) that is not published yet. Code: {REPO}. The hard part is not the code; it is becoming the policy merchants, PSPs and agent platforms cite. Feedback welcome, especially from anyone who has handled chargebacks.

**Steps:** 1) Post in the relevant group (AI or Fintech). 2) Add the repo link. 3) Reply with specifics; do not pitch paid use.
**Status:** NEEDS ACCOUNT.

---

## 10. Peerlist — project launch

**Where:** https://peerlist.io (Launchpad)
**Angle:** Short launch post for developers and product people; show the demo output and the open-source angle.
**Exact copy:**
> **Project name:** MandateScope
> **Tagline:** Deterministic evidence for who pays when an AI agent buys wrong — open standard, CLI, MCP server.
> **Description:** An AI agent spends outside what the human allowed. MandateScope verifies a signed mandate, seals the evidence bundle, and returns a dispute determination (principal bears / merchant bears / split at cap / human review) with plain code and no model in the loop. Zero dependencies, 102 tests, nine conformance vectors. Try `npx -y mandatescope demo`. Free and open source (MIT); hosted dispute review $2 via x402/API key when live. Not legal advice. Links: {REPO} · {SITE}.

**Steps:** 1) Sign in, open Launchpad → New project. 2) Paste copy, add the repo and `{SITE}` links, upload the demo image. 3) Publish and reply to comments.
**Status:** NEEDS ACCOUNT + DEPLOY.
