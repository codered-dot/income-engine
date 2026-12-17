# Product Hunt launch copy — MandateScope

- Status: **copy ready, not posted.** The `/mandatescope/` page and GitHub release v1.0.0 are live (2026-12-17). Product Hunt needs Master's account and a weekday slot.
- Brand: CodeRed Engineering / MandateScope only. No real personal name.
- Language: English only.
- Live URL: https://codered-dot.github.io/income-engine/mandatescope/
- Release: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0
- Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md
- Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope

## Launch fields

**Name**

```
MandateScope
```

**Tagline (57/60 characters)**

```
Prove what the human allowed when an AI agent buys wrong.
```

**Short description (250/260 characters)**

```
MandateScope is an open evidence standard and deterministic verifier for AI-agent purchases. A signed mandate in; a plain-code verdict out: who pays, with reasons and a sealed bundle. CLI, HTTP API, MCP server. Free and open source. Not legal advice.
```

**Topics**

Developer Tools, Artificial Intelligence, Open Source, Payments, Fintech

## First comment (post immediately after launch)

```text
Hi Product Hunt — I built MandateScope because agentic checkout has a liability hole: when an agent buys the wrong thing, the merchant has a payment record and the buyer a prompt. Neither side can prove what the human allowed.

MandateScope is an open evidence standard (MS/1) and deterministic verifier. A human signs a spending mandate; plain code compares a purchase with it; a sealed bundle becomes a determination under MS-POLICY-1: principal bears, merchant bears, split at the cap, or human review. Rule 5 is the human approval threshold: without a valid principal-signed approval bound to this mandate and purchase, the merchant bears the amount. No model in the decision path. Zero dependencies, nine conformance vectors, 110 tests, including a durable x402 payment ledger that refuses replays and duplicate payments.

Try it from the v1.0.0 release tag (Node 20+, nothing to install): git clone --depth 1 --branch v1.0.0 https://github.com/codered-dot/income-engine.git mandatescope-v1 && node mandatescope-v1/mandatescope/src/cli.js demo. Feedback welcome on the six rules and the evidence fields a merchant or PSP needs. Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Release: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0. Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope. The hosted review API ($2/case via x402 or team API key) is prepared for when a host opens; the engine is free and open source today. Not legal advice; card-network rules prevail.
```

Hosted-API note: this text matches the recommended **Option A** (no public hosted API at launch) from the Round 5 host review. If Master chooses **Option B** and the API is live before posting, replace the sentence `The hosted review API ... is prepared for when a host opens; the engine is free and open source today.` with `Hosted dispute reviews are live at $2 per case via x402 (USDC on Base) or team API key: <public API origin>.` Add the live API origin only after the unpaid 402 check and approved cap policy pass.

## Gallery order

| Order | File | Size | Role / caption |
| --- | --- | --- | --- |
| 1 | `screenshots/01-desktop-headline-demo.png` | 2880×2000 (1440×1000 @2x) | Thumbnail / hero. Headline "Prove what the human allowed." and the real demo terminal with all four verdicts. Alt: "MandateScope landing page with the headline and four real demo verdicts." |
| 2 | `demo-1080p.webm` | 1920×1080, 25.24 s, 2.0 MB | Silent screen capture of the real CLI demo showing `within_mandate`, `approved_purchase`, `split_at_total_cap`, `merchant_not_allowed`. Upload only if the Product Hunt gallery accepts video; otherwise skip this slot. Captions are burned in; sidecar is `demo-captions.vtt`. |
| 3 | `screenshots/02-desktop-live-example.png` | 2880×2000 (1440×1000 @2x) | Live example: SPLIT determination card (principal bears 32.00, merchant bears 28.00, rule MS-RULE-4). Alt: "MandateScope SPLIT determination showing principal bears 32.00 and merchant bears 28.00." |
| 4 | `screenshots/03-desktop-policy-rules.png` | 2880×2000 (1440×1000 @2x) | Policy MS-POLICY-1 rule table, six rules. Alt: "MandateScope policy MS-POLICY-1 shown as six rules, from signed authority to weak evidence." |
| 5 | `screenshots/04-phone-headline-demo.png` | 780×2160 (390×1080 @2x) | Phone-width proof: headline and full demo output at 390 px. Alt: "MandateScope landing page at phone width with the headline and demo output." |

Separate profile/thumbnail upload: `logo-240.png` (240×240 RGBA, transparent). Master file: `logo.svg` (512×512 viewBox, transparent).

## Posting checklist (only after Master's GO)

- [ ] Master approved the logo, screenshots, video and this text.
- [ ] Master is logged in to the Product Hunt brand account.
- [ ] `npx -y mandatescope demo` works (only if npm is published; otherwise keep the release-tag command in the first comment).
- [ ] `/mandatescope/` is live on Pages and the URL above loads.
- [ ] Schedule 12:01 a.m. PT on a weekday; post the first comment immediately; never ask for upvotes.
- [ ] Use only brand accounts. No real personal name, no secrets, no raw tokens, no paid promotion.
