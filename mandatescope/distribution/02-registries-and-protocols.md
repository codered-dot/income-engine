# 02 — Registries, data archives and listings (11)

Every block is exact copy plus exact steps. Replace `{SITE}`, `{REPO}`, `{NPM}`, `{SPEC}` first. All listings are free; never choose a paid option.

---

## 11. Smithery — MCP server listing

**Where:** https://smithery.ai
**Angle:** An MCP server that lets any agent check a cart against a human-signed mandate before checkout, locally, with no model call.
**Exact copy:**
> **Name:** MandateScope
> **Description:** Deterministic scope verifier for AI-agent purchases. Five local tools: verify_mandate, evaluate_purchase, seal_evidence, review_dispute, get_policy. Signed mandates in, deterministic verdicts out. No network, no model in the decision path. Policy MS-POLICY-1; not legal advice.
> **Connection:** `npx -y mandatescope mcp` (stdio)
> **Repository:** `{REPO}`

**Steps:** 1) Sign in with GitHub. 2) "Add server" / "Publish server" → paste name, description, repository URL and the stdio command. 3) Test the connection from the dashboard if offered. 4) Submit for listing.
**Status:** NEEDS NPM + ACCOUNT.

---

## 12. Glama — MCP directory

**Where:** https://glama.ai/mcp/servers
**Angle:** Hosted directory that inspects MCP servers from a repository; a public quality listing for the five tools.
**Exact copy:**
> **Title:** MandateScope — deterministic evidence for AI-agent purchase disputes
> **Description:** Open standard and MCP server for checking AI-agent purchases against a signed human mandate (Ed25519), sealing evidence bundles and reviewing disputes under policy MS-POLICY-1. Tools: verify_mandate, evaluate_purchase, seal_evidence, review_dispute, get_policy. No model in the decision path; no network. Not legal advice.
> **Install:** `npx -y mandatescope mcp`

**Steps:** 1) Sign in at glama.ai. 2) Use "Add MCP server" and submit `{REPO}` (or the npm package path if the form asks). 3) Add the description above and the license MIT. 4) Claim the listing under the CodeRed account.
**Status:** NEEDS NPM + ACCOUNT.

---

## 13. mcp.so — MCP server submission

**Where:** https://mcp.so
**Angle:** One of the larger MCP directories; the angle is the agent-side tool: check a purchase before paying, explain a refusal with rule IDs.
**Exact copy:**
> **Name:** mandatescope
> **Short description:** Verify AI-agent purchase mandates and review disputes deterministically. 5 tools, zero network, no LLM in the loop.
> **Long description:** MandateScope gives MCP clients a neutral scope verifier for agentic purchases. A principal signs a spending mandate; evaluate_purchase returns WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE or INSUFFICIENT_EVIDENCE with findings tied to policy MS-POLICY-1. seal_evidence hashes a bundle; review_dispute allocates an amount to principal or merchant, splits at the cap, or sends weak evidence to human review. MIT licence. Not legal advice.
> **Command:** `npx -y mandatescope mcp`

**Steps:** 1) Open mcp.so and choose Submit / Add server. 2) Paste the fields, repository `{REPO}`, license MIT. 3) Submit the form (or the directory's GitHub pull request if it asks for one).
**Status:** NEEDS NPM + ACCOUNT.

---

## 14. PulseMCP — MCP newsletter and directory

**Where:** https://www.pulsemcp.com
**Angle:** PulseMCP lists and newsletters new MCP servers; the angle is a money-safety tool for shopping and payment agents.
**Exact copy:**
> **Server name:** MandateScope
> **One-liner:** Deterministic proof of what a human allowed when an AI agent buys, with a dispute policy.
> **Description:** Local stdio MCP server with five tools: verify_mandate, evaluate_purchase, seal_evidence, review_dispute, get_policy. Checks a purchase against a signed Ed25519 mandate, seals the evidence bundle with SHA-256, and maps a dispute to PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW. No network, no model calls. Not legal advice.
> **Install:** `npx -y mandatescope mcp`

**Steps:** 1) Use the "Submit a server" form on pulsemcp.com. 2) Paste the copy, add `{REPO}`, choose category Security or Finance. 3) Submit; listing is free.
**Status:** NEEDS NPM + ACCOUNT.

---

## 15. Hugging Face — dataset with the conformance vectors

**Where:** https://huggingface.co/new-dataset
**Angle:** Machine-readable conformance data for the standard: signed mandates, purchases and expected verdicts other implementations can test against.
**Exact copy (dataset card):**
> **Title:** MandateScope conformance vectors (MS/1, MS-POLICY-1)
>
> **Card:** Deterministic conformance vectors for the MandateScope v1 evidence standard for AI-agent purchase disputes. Contains two Ed25519-signed mandates (base and approval-threshold), nine purchase scenarios with optional approvals and prior ledgers, and the expected evaluation and dispute outcomes under policy MS-POLICY-1. Test keys are derived from fixed 32-byte seeds (0x07, 0x0b) and are public; never use them for real mandates. The generator that produced this file recomputes every expected value from the reference engine and refuses to emit a vector that disagrees. Spec: {SPEC}. Code: {REPO}. Not legal advice.

**Steps:** 1) Create the dataset under the CodeRed Hugging Face account. 2) Upload `conformance/vectors.json`, `spec/mandate-scope-1.md` and `src/citations.js` (or a small `policy.json` export). 3) Paste the card, set license MIT, choose a data-only visibility. 4) Commit.
**Status:** NEEDS ACCOUNT. Files exist now.

---

## 16. Kaggle Datasets — conformance and policy dataset

**Where:** https://www.kaggle.com/datasets (New Dataset)
**Angle:** A small, clean dataset for people building agent-payment evals: signed mandate, purchase, expected verdict.
**Exact copy:**
> **Title:** MandateScope conformance vectors for AI-agent purchase mandates
> **Subtitle:** Signed mandates, purchases and expected deterministic verdicts under policy MS-POLICY-1
> **Description:** Nine deterministic scenarios for an open standard on agent-initiated purchase disputes: within mandate, above per-transaction cap, above remaining total cap, denied merchant, missing approval, valid approval, approval bound to another purchase, expired mandate and inconsistent purchase total. Includes signed tokens, expected decisions, amounts and reason codes. Public test keys only. Spec and reference engine: {REPO}. Not legal advice.

**Steps:** 1) Create a Kaggle account or sign in as CodeRed. 2) New Dataset → upload `vectors.json` and the spec. 3) Paste title and description, choose MIT licence, publish.
**Status:** NEEDS ACCOUNT. Files exist now.

---

## 17. SSRN — working paper

**Where:** https://www.ssrn.com (Submit a paper)
**Angle:** A short working paper that defines the evidence-allocation policy and asks for critique: useful for legal, policy and fintech readers who do not read GitHub.
**Exact copy (title and abstract):**
> **Title:** Who Pays When an AI Agent Buys Wrong? An Open Evidence-Allocation Policy for Agent-Initiated Purchases
>
> **Abstract:** Agentic commerce has a liability gap. When an agent buys within an authorised mandate but the buyer later disputes, or buys outside it, merchants hold a payment record while the buyer holds a prompt. Anthemis (December 2026) names this as an open layer; SUERF Policy Brief No. 1635 (December 2026) notes there is no single, clearly identified route to put a wrong agent purchase right. Adjacent work exists: ATDRP (ACP issue #303) is an open proposal with a deterministic per-line rule, TruceHQ offers mediation and People's Court offers arbitration. None is an adopted standard with a sealed bundle, runnable policy, conformance vectors and an anonymised register. This paper specifies an open evidence format and a six-rule evidence-allocation policy (MS-POLICY-1) built on signed mandates, principal-signed approvals bound to one purchase, optional agent receipts and sealed evidence bundles. It states the evaluation order, the split-at-the-cap rule, the treatment of missing approvals and tampered evidence, and the limits: the policy is for private dispute resolution, is not legal advice, and card-network rules and applicable law prevail. A reference implementation, conformance vectors and a public anonymised precedent register accompany the paper. Keywords: agentic commerce, AI agents, payment disputes, chargebacks, mandates, evidence standards.

**Steps:** 1) Create an SSRN author account under CodeRed Engineering. 2) Submit the paper as a PDF (export the spec plus a short intro). 3) Choose the closest networks (e.g. Law & Economics, Information Systems & eBusiness, Banking & Financial Institutions). 4) Wait for SSRN review; do not pay for expedited posting.
**Status:** NEEDS ACCOUNT + a PDF made from the spec (Master or agent on go).

---

## 18. Zenodo — DOI for the specification

**Where:** https://zenodo.org (New upload)
**Angle:** Citable, versioned DOI for the spec and vectors, so posts and papers can cite MS/1 v1.0.0.
**Exact copy:**
> **Title:** MandateScope Specification MS/1 v1.0.0 — evidence standard and dispute policy for AI-agent purchases
> **Description:** Normative specification, policy MS-POLICY-1 and nine deterministic conformance vectors for checking AI-agent purchases against a signed human mandate and allocating disputed amounts between principal and merchant. Includes the canonical JSON rules, Ed25519 envelope formats, evidence bundle seal, evaluation order and precedent record format. Test keys are public. Not legal advice. MIT licence.
> **Creators:** CodeRed Engineering (organisation). Never a personal name.
> **Keywords:** AI agents, agentic commerce, payment disputes, mandates, evidence standard, Ed25519
> **Licence:** MIT for code and vectors; CC BY 4.0 for the specification text.

**Steps:** 1) Upload `spec/mandate-scope-1.md`, `conformance/vectors.json`, `LICENSE` and a zip or raw copies of `src/`. 2) Paste the copy, add the CodeRed organisation as creator. 3) Publish; add the DOI link to the README later via a commit.
**Status:** NEEDS ACCOUNT. Files exist now.

---

## 19. AlternativeTo — software listing

**Where:** https://alternativeto.net (Add software)
**Angle:** Position against manual chargeback evidence spreadsheets and closed merchant-side dispute tools: open, neutral, deterministic.
**Exact copy:**
> **Name:** MandateScope
> **Tagline:** Open evidence standard for who pays when an AI agent buys wrong
> **Description:** MandateScope is a free, open-source, zero-dependency tool for merchants, PSPs, agent platforms and buyers. It verifies a signed spending mandate (Ed25519), evaluates a purchase against limits, merchants, items, categories and approval thresholds, seals an evidence bundle with SHA-256, and returns a deterministic dispute determination under policy MS-POLICY-1. Includes CLI, library, HTTP API and stdio MCP server. Not legal advice.
> **Licence:** MIT · **Platforms:** Windows, macOS, Linux (Node 20+)
> **Alternatives to:** manual chargeback evidence tools, closed merchant dispute-defense demos

**Steps:** 1) Sign in as CodeRed. 2) "Add software" → paste copy, license, platforms. 3) Link `{REPO}` and `{SITE}`. 4) Submit for moderation.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 20. SaaSHub — product listing

**Where:** https://www.saashub.com (Submit product)
**Angle:** Directory listing for the hosted paid review; point to the free open-source engine as proof.
**Exact copy:**
> **Name:** MandateScope
> **Tagline:** Prove what the human allowed when an AI agent buys wrong — deterministic dispute evidence.
> **Description:** Open-source engine plus hosted dispute reviews for agent-initiated purchases. Signed mandate in, deterministic verdict out; policy MS-POLICY-1 allocates the amount or sends weak evidence to human review. Free CLI, API and MCP server; hosted review $2 per case when the pay door opens. x402 USDC or team API key. Not legal advice.
> **Category:** Payments, Developer Tools, AI Agents

**Steps:** 1) Create a free SaaSHub account. 2) Submit product with the copy and links. 3) Do not buy a featured placement.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 21. BetaList — pre-launch listing

**Where:** https://betalist.com (Submit)
**Angle:** Pre-launch waitlist for the hosted review desk and the precedent register; free queue only.
**Exact copy:**
> **Name:** MandateScope
> **Tagline:** Prove what the human allowed when an AI agent buys wrong.
> **Description (short):** An open standard and deterministic verifier that decides whether an AI-agent purchase was inside the human's signed mandate, and who bears the amount when it was not. Free open-source CLI and MCP server; hosted dispute reviews open at launch. Not legal advice.
> **URL:** `{SITE}`

**Steps:** 1) Submit through the free form at betalist.com. 2) Never select the paid skip-the-queue option. 3) Prepare to answer the "how did you build it" email when it arrives; that is a reply, not a cold email.
**Status:** NEEDS ACCOUNT + DEPLOY.
