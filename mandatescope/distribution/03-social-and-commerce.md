# 03 — Social, writing and commerce communities (12)

Every block is exact copy plus exact steps. Replace `{SITE}`, `{API}`, `{REPO}`, `{NPM}`, `{SPEC}` first.

---

## 22. LinkedIn — company page post and a longer article

**Where:** LinkedIn company page for CodeRed Engineering (create if absent) + personal-style page of the brand
**Angle:** Business and payments audience: name the liability gap, give the three outcomes, invite PSPs and merchants to comment. No jargon dump.
**Exact copy (post):**
> When an AI agent buys the wrong thing, who pays?
>
> Agentic orders on Forter's merchant network were 9.4× their first-week level in the latest 90-day window (average order $233; 80% from scraper agents). Anthemis names the open layer: deciding who pays when an authorized agent buys the wrong thing. SUERF Policy Brief No. 1635 says users have no single, clearly identified route to put it right.
>
> I built MandateScope: an open standard for the proof. A human signs a spending mandate. Plain code checks a purchase against it. A sealed evidence bundle becomes a determination: principal bears, merchant bears, split at the cap, or human review. No model in the decision path.
>
> Free and open source (MIT), with CLI, API and an MCP server for agent tools. Hosted dispute review: $2 per case when the pay door opens.
>
> It is an evidence-allocation policy for private dispute resolution, not legal advice. Card-network rules and applicable law prevail.
>
> Spec and code: {REPO}
>
> Merchants, PSPs and chargeback teams: which evidence fields would you add? #agenticcommerce #payments #chargebacks #AIagents
>
> **Article version:** title "The agent bought wrong. Who pays?"; 600 words; sections: the dispute, why logs are not evidence, the six rules, what is open, what is not (not legal advice). Canonical link `{SITE}`.

**Steps:** 1) Create or use the CodeRed LinkedIn company page. 2) Publish the post from the page; share it from the brand profile. 3) Publish the article on the same page. 4) Reply to comments; never DM people to pitch.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 23. X — 6-post thread

**Where:** X account for the CodeRed brand
**Angle:** Fast, concrete, visual: the split verdict and the Show HN-style technical hook.
**Exact copy:**
> **1/** An AI agent buys €94 of shoes. The human signed an €80 approval threshold. Nobody approved it. The buyer disputes the charge. Who pays?
>
> **2/** That question is now a live market: agentic orders are at 9.4× their first-week level in the latest 90-day window on Forter's network, average order $233. Anthemis calls "who pays when an authorized agent buys the wrong thing" one of two open layers.
>
> **3/** I built MandateScope: an open standard + deterministic verifier for agent purchases. A human signs an Ed25519 mandate (merchants, caps, items, window, approval threshold). No LLM in the decision path.
>
> **4/** Policy MS-POLICY-1: inside mandate → principal bears. Outside or no valid mandate → merchant bears. Above a cap → split at the cap. Missing approval above threshold → merchant bears. Tampered or inconsistent evidence → human review.
>
> **5/** Everything is auditable: canonical JSON, SHA-256 sealed bundles, 9 conformance vectors, 102 tests including a real x402 verify/settle flow. CLI, API, MCP server for Claude/Cursor. MIT.
>
> **6/** Try `npx -y mandatescope demo`. Spec: {SPEC}. Code: {REPO}. Not legal advice; card-network rules prevail. Tell me which rule you would change. 1/1

**Steps:** 1) Post thread from the brand account. 2) Attach the SPLIT verdict card image from `{SITE}` to post 4. 3) No mass tagging, no engagement pods. 4) Reply to replies for 48 hours.
**Status:** NEEDS ACCOUNT + ASSET + DEPLOY.

---

## 24. Bluesky — 3-post thread

**Where:** Bluesky brand account (create a CodeRed handle if none exists)
**Angle:** Same audience as X but shorter and more conversational; lead with the question.
**Exact copy:**
> **1/** When an AI agent buys the wrong thing, the merchant has a payment record and the buyer has a prompt. Who pays? I built an open standard for the answer: MandateScope. {REPO}
>
> **2/** Signed mandate in, deterministic verdict out: principal bears, merchant bears, split at the cap, or human review. No model in the decision path. Nine conformance vectors, 102 tests, zero dependencies. `npx -y mandatescope demo`
>
> **3/** Policy MS-POLICY-1 is an evidence-allocation policy for private disputes, not legal advice; card-network rules prevail. What evidence would you want in the bundle? Spec: {SPEC}

**Steps:** 1) Post 1, then reply with 2 and 3 to form a thread. 2) Add one image (the demo terminal). 3) Reply to anyone who engages.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 25. Mastodon — techhub.social (two toots)

**Where:** Mastodon instance techhub.social (create an account; read its rules first)
**Angle:** Fediverse technical crowd; explain the standard and link the spec, not a sales page.
**Exact copy:**
> **Toot 1 (alt text: terminal output of four MandateScope verdicts):** New open standard + reference implementation: MandateScope. A human signs an Ed25519 mandate for an AI agent; plain code decides whether a purchase is inside it (WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE, INSUFFICIENT_EVIDENCE). Then policy MS-POLICY-1 says who bears the money in a dispute. No model in the decision path. CLI, HTTP API, MCP server. MIT. {REPO} #AIagents #payments #opensource
>
> **Toot 2:** Why it exists: agentic orders are at 9.4× their first-week level in the latest 90-day window (Forter, 17 Sep – 15 Dec 2026) and "who pays when an authorized agent buys the wrong thing" is still an open layer (Anthemis, Dec 2026). Spec: {SPEC}. Not legal advice; card-network rules prevail. `npx -y mandatescope demo`

**Steps:** 1) Create account and add a bio + the repo link. 2) Post toot 1 with the demo image and alt text. 3) Reply with toot 2. 4) Use only two or three hashtags; no hashtag stuffing.
**Status:** NEEDS ACCOUNT + ASSET.

---

## 26. Medium — article (import or original)

**Where:** Medium publication or brand profile
**Angle:** Story-first article for a business/tech readership: the €94 shoe that nobody approved.
**Exact copy:**
> **Title:** The €94 Shoe Nobody Approved: Who Pays When an AI Agent Buys Wrong?
>
> **Subtitle:** Agentic commerce has a liability hole. The fix is not another log; it is evidence both sides can check.
>
> **Opening (300–600 words, then link to spec):** An AI shopping agent buys a €94 pair of running shoes for a buyer whose signed instructions allowed €80 without human approval. Nobody approved it. The order ships. The buyer disputes the card charge. The merchant looks at its records: it has a payment, an order and an agent session. It does not have what the human actually allowed. Multiply that by agentic orders at 9.4× their first-week level in the latest 90-day window (Forter, 17 Sep – 15 Dec 2026) and an average order of $233, and you have the open layer Anthemis named in December 2026. MandateScope is an open evidence standard for that moment: a signed mandate, a sealed bundle, and a six-rule policy (MS-POLICY-1) that returns principal bears, merchant bears, split at the cap, or human review. The code is zero-dependency and calls no model. Try `npx -y mandatescope demo`. Read the spec: {SPEC}. Not legal advice; card-network rules prevail.

**Steps:** 1) Sign in with the brand Google account. 2) Write the full article from the opening above and the six rules. 3) Set canonical link `{SITE}` if the same essay is hosted there later. 4) Add tags: AI, Payments, Fintech, E-commerce, Open Source. Publish.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 27. Substack — newsletter "The Mandate"

**Where:** Substack (create publication "The Mandate" under CodeRed)
**Angle:** Own the ongoing research channel: one issue per week on agentic-purchase disputes, policy changes (Visa/Mastercard/AP2/ACP), and anonymised precedents.
**Exact copy (welcome post):**
> **Title:** Who pays when the agent buys wrong?
>
> **Body:** Welcome to The Mandate. Every week I will write about one question: when an AI agent acts for a human and gets the purchase wrong, what evidence decides who pays? I built MandateScope, an open standard and deterministic verifier for that question: a signed mandate, a sealed evidence bundle and policy MS-POLICY-1 (principal bears, merchant bears, split at the cap, human review). The engine is MIT-licensed; the spec is public; the precedent register is anonymised. In this issue: the €94 shoe problem, the six rules, and why no model sits in the decision path. Read the spec: {SPEC}. Try it: `npx -y mandatescope demo`. Not legal advice; card-network rules and applicable law prevail. Subscribe for policy changes, disputes and the first public precedent report.

**Steps:** 1) Create the publication (free tier only; never enable paid subscriptions until Master approves pricing). 2) Paste the welcome post and publish. 3) Add the spec link and the landing page. 4) Email subscribers only through Substack; no external cold email.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 28. HackerNoon — story

**Where:** https://hackernoon.com (Write)
**Angle:** Practitioner essay: "Why we put no LLM in the dispute decision path"; explains the design trade-off for a broad engineering audience.
**Exact copy:**
> **Title:** The Agent Bought Wrong. Who Pays? Why Dispute Evidence Should Not Come From a Model
>
> **Subtitle:** Signed mandates, deterministic checks and sealed bundles for agentic commerce.
>
> **Dek/story:** Logs prove an agent ran; a model summary argues what it meant; neither proves what the human allowed. A signed mandate fixes the scope. A plain-code evaluator (canonical JSON, Ed25519, integer minor units, SHA-256 bundle seal) decides whether one purchase fits, splits at the cap when it does not, and sends weak evidence to human review. Policy MS-POLICY-1 is open: {SPEC}. Reference engine: {REPO}. Not legal advice. **Tags:** ai, agents, payments, security, open-source.

**Steps:** 1) Create a HackerNoon account as CodeRed. 2) Paste the story with sections: the dispute, the six rules, why no model, the conformance vectors, limits. 3) Add canonical `{SITE}` if asked. 4) Publish free (do not enter paid/story-boost programs).
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 29. Reddit r/ecommerce — merchant angle

**Where:** https://www.reddit.com/r/ecommerce/
**Angle:** Merchants care about chargebacks and losing disputes. Speak their language; ask what evidence they can actually collect.
**Exact copy:**
> **Title:** If a shopping agent places a disputed order, what evidence do you actually have as the merchant?
>
> **Body:** We are seeing more agent-driven orders, and the chargeback story is ugly: the customer says "my agent wasn't allowed to buy that", and the merchant has a payment record and a support chat. Anthemis (Dec 2026) called this one of the two open layers in agentic commerce.
>
> I built an open-source tool for this and I want merchant feedback. MandateScope checks an order against a signed mandate from the buyer (allowed store, caps, items, approval threshold). Then it returns: buyer authorised it (you can contest), buyer did not (merchant refunds/credits the excess or the full amount), or split at the cap. Evidence is sealed with a hash so it can't be edited later. It's not a chargeback guarantee and not legal advice; card-network rules still decide.
>
> Honest questions: (1) Would you ask agent platforms to send a signed mandate with agent orders? (2) What would make this usable in a dispute response? (3) What am I missing? Code/spec: {REPO}. I built this; no paid pitch here.

**Steps:** 1) Check subreddit rules on self-promotion and links; if links are restricted, put the repo in a comment. 2) Post the text. 3) Reply to merchants with specifics. 4) Do not cross-post the same text to other subreddits.
**Status:** NEEDS ACCOUNT.

---

## 30. Reddit r/shopify — store operator angle

**Where:** https://www.reddit.com/r/shopify/
**Angle:** Shopify operators see agent traffic first. Frame around checkout, fraud filters and disputes for agent orders.
**Exact copy:**
> **Title:** Shopping agents are ordering. Are you collecting proof of what the buyer allowed?
>
> **Body:** Agentic orders (Meta Muse, ChatGPT, Grok, scraper agents) are suddenly a real slice of orders. When one turns into a dispute, the store often has nothing showing what the shopper authorised — just a checkout.
>
> I built an open standard + tool called MandateScope: a buyer signs a mandate (max amount, store, items, whether approval is needed above a threshold). A deterministic check compares the order with it and returns whether the buyer authorised the charge, whether the merchant bears it, or a split at the cap. It's open source, zero dependencies, and not legal advice — card-network rules still decide disputes.
>
> I'd like Shopify operator feedback: where would this fit — checkout extension, order tag, dispute app? What would you need before asking agent platforms to send mandates? Spec/code: {REPO}. I built this; feedback, not a sale.

**Steps:** 1) Read r/shopify rules (many restrict promotional posts). 2) Use a text post, link in a comment if required. 3) Reply to every comment. 4) No DM offers.
**Status:** NEEDS ACCOUNT.

---

## 31. Reddit r/fintech — payments angle

**Where:** https://www.reddit.com/r/fintech/
**Angle:** Chargebacks, liability and dispute operations. Ask about the network rules and evidence gaps.
**Exact copy:**
> **Title:** Agent-initiated purchases and chargebacks: can a signed mandate settle "did the buyer authorise this?"
>
> **Body:** Card networks are writing rules for agentic payments (Visa treats an enrolled Agentic Payment Provider as the cardholder; Mastercard Agent Pay uses a verifiable intent record; AP2 defines mandate verification at dispute time). But in practice, a disputed agent order often lands on the merchant with no proof of the shopper's instructions.
>
> I published an open evidence standard and policy for this, MandateScope. It checks a purchase against an Ed25519-signed mandate, seals the bundle, and returns a deterministic allocation: principal bears, merchant bears, split at the cap, or human review. Policy: {SPEC}. I'm looking for fintech/disputes feedback: does the rule set match how representment actually works? What evidence would acquirers accept? It's not legal advice and card-network rules prevail. I built this.

**Steps:** 1) Read the subreddit rules; text post only. 2) Do not link-drop. 3) Answer with sources. 4) Stop if moderators remove it; do not repost.
**Status:** NEEDS ACCOUNT.

---

## 32. Shopify Community — forum guide

**Where:** https://community.shopify.com (Shopify Discussions → Payments or Orders)
**Angle:** Evergreen how-to: "what to save when an AI shopping agent places an order and later disputes it".
**Exact copy:**
> **Title:** AI shopping agent orders and disputes: what proof should a store keep?
>
> **Body:** When a shopper's AI agent places an order and the cardholder later disputes it, the store needs to show what the shopper allowed. Save: (1) the agent's signed mandate (or the platform's cart/intent mandate) with the limits and expiry; (2) the order record with items and amounts; (3) any human approval for amounts above the buyer's threshold; (4) the agent's signed action receipt; (5) prior charges under the same mandate, so a split at a cap is visible.
>
> I built an open-source tool that checks these against a signed mandate and seals them into one hash-sealed bundle; policy MS-POLICY-1 then says who bears the amount. It is not legal advice; card-network rules and the platform's own dispute process prevail. Code and spec: {REPO}. Feedback welcome from anyone who has handled agent orders.

**Steps:** 1) Sign in as CodeRed. 2) Post in the right board with the copy. 3) Link the repo once. 4) Reply with practical answers; no selling.
**Status:** NEEDS ACCOUNT.

---

## 33. YouTube — 90-second demo video

**Where:** YouTube channel for CodeRed (create if none exists)
**Angle:** Screen recording of the real CLI demo plus a browser view of the SPLIT verdict card; it doubles as the Product Hunt gallery video.
**Exact copy (title and description):**
> **Title:** MandateScope in 90 seconds: who pays when an AI agent buys wrong?
> **Description:** `npx -y mandatescope demo` generates real Ed25519 keys, signs a mandate, signs purchases, an approval and an agent receipt, seals evidence bundles and prints four determinations: within mandate, approved purchase, split at the total cap, and unauthorized merchant. Policy MS-POLICY-1 is open; no model is called in the decision path. Spec: {SPEC}. Code: {REPO}. Not legal advice; card-network rules prevail.
> **Script (90s):** 0:00 "An AI agent buys outside what the human allowed. Who pays?" 0:10 show `npx -y mandatescope demo` live. 0:25 highlight scenario 3 SPLIT: principal 3200, merchant 2800, reason AMOUNT_EXCEEDS_TOTAL. 0:45 show `review --bundle bundle.json --markdown` → one-page determination. 1:05 show `npx -y mandatescope mcp` tools list in an MCP client. 1:20 "Open source, zero dependencies, not legal advice." 1:30 end card: {SITE}.

**Steps:** 1) Record with OBS or QuickTime: terminal at readable size, no personal notifications. 2) Upload, paste copy, set thumbnail (the SPLIT verdict card). 3) Add to a playlist "MandateScope". 4) No paid promotion.
**Status:** NEEDS ASSET (video) + ACCOUNT + DEPLOY.
