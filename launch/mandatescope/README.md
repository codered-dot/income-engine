# MandateScope — MS/1 open evidence standard (v1.0.0)

**Prove what the human allowed. Decide who pays when an AI agent buys wrong.**

- Live page: https://codered-dot.github.io/income-engine/mandatescope/
- Release v1.0.0: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0
- Normative spec (MS/1 + MS-POLICY-1): https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md
- Source, CLI, API, MCP server, tests and conformance vectors: https://github.com/codered-dot/income-engine/tree/main/mandatescope
- Licence: MIT · Editor: CodeRed Engineering · Status: public since 2026-12-17

MandateScope is an open evidence standard and a deterministic scope verifier for AI-agent purchases. A human signs a spending mandate. Plain code compares one purchase with it. A sealed evidence bundle becomes a dispute determination under policy MS-POLICY-1: principal bears, merchant bears, split at the cap, or human review. No model is called in the decision path. No network is needed to evaluate. Zero runtime dependencies.

This folder holds the public launch docs and assets (logo, screenshots, demo video, Product Hunt copy).

## What MS/1 is

MS/1 is the normative specification behind MandateScope v1.0.0 (dated 2026-12-17). It defines:

- **Roles:** principal (the human who signs), agent (software that buys), operator, merchant (lowercase hostname), approver (the principal acting again) and verifier (any party checking).
- **A signed mandate (`ms.mandate+jws`):** an Ed25519 JWS over canonical JSON. It binds the principal key, allowed and denied merchants, categories, items, currency, per-transaction cap, total cap, transaction count, validity window and the human approval threshold. Money is an integer count of minor units, never a float.
- **A purchase record** with merchant host, currency, integer amount, item lines and creation time; optional **signed approval** (`ms.approval+jws`) and **signed agent receipt** (`ms.receipt+jws`); optional **prior authorised ledger** for cumulative caps.
- **A deterministic evaluation:** canonical JSON (sorted keys), SHA-256 hashes, Ed25519 verification and a fixed check order. It returns one of five decisions: `WITHIN_MANDATE`, `HUMAN_APPROVAL_REQUIRED`, `PARTIAL_EXCESS`, `OUTSIDE_MANDATE`, `INSUFFICIENT_EVIDENCE`.
- **A sealed evidence bundle:** one SHA-256 `bundle_hash` covers the mandate, purchase, approvals, receipts and prior ledger. Change one byte and the seal breaks; review returns `HUMAN_REVIEW` with `BUNDLE_SEAL_INVALID`.
- **Dispute determination under MS-POLICY-1:** `PRINCIPAL_BEARS`, `MERCHANT_BEARS`, `SPLIT` or `HUMAN_REVIEW`, with exact integer allocation, reason codes and cited rules.
- **An anonymised precedent record:** outcome, amounts, reason codes and rule ids only; never ids, hosts, keys or signatures.
- **Nine conformance vectors** regenerated from the engine by `npm run vectors`; public test keys only (fixed seeds, never for real mandates).
- **HTTP API profile and stdio MCP server** with five local tools: `verify_mandate`, `evaluate_purchase`, `seal_evidence`, `review_dispute`, `get_policy`.

What MS/1 adds: AP2 v0.2, Mastercard Verifiable Intent, ACP, x402 v2 and IETF RAR payment-mandate drafts define mandates or payments but set no dispute allocation rule; ATDRP (ACP #303 / PR #316) proposes a deterministic per-line rule but is not adopted; TruceHQ mediates and People's Court arbitrates. MS/1 is a standalone open evidence format, a published cap-split policy with a runnable reference and conformance vectors, and an anonymised precedent register. **Not legal advice; card-network rules, merchant terms and applicable law prevail.**

## MS-POLICY-1 Rule 5 in focus

Normative text (spec §11):

> **MS-RULE-5 Human approval threshold.** Without a valid approval bound to the mandate and the purchase, the merchant bears the amount. Before payment the state is `HUMAN_APPROVAL_REQUIRED`.

How the rule works:

- A mandate can set `approval_over_amount` (integer minor units) and/or `requires_human_approval: true`. A purchase strictly above the threshold, or any purchase when the flag is set, needs a valid approval.
- An approval (`ms.approval+jws`) is valid only when all of these hold: the envelope verifies and has the right type; `decision` is `"approve"`; `mandate_id`, `mandate_hash` and `purchase_hash` match the evaluated mandate and purchase (binding); the approver is the principal (`approver.id` equals the mandate `issuer.id` and the key id equals `issuer.key`); `decided_at` is inside the mandate window; and `decided_at` is not later than the purchase's `created_at` (all with the 60-second default clock skew).
- Before payment, `evaluatePurchase` returns `HUMAN_APPROVAL_REQUIRED` with `authorized_amount: 0` and `excess_amount: amount` (CLI exit code 2). In `reviewDispute` the same evidence maps to `MERCHANT_BEARS`: principal 0, merchant amount = purchase amount, reason `HUMAN_APPROVAL_REQUIRED`.
- A valid approval unlocks only the threshold. It never overrides a cap or any hard rule (currency mismatch, denied merchant, disallowed category or item, expired mandate).
- An approval for a different purchase is not a valid approval. Conformance vector `approval_bound_to_other_purchase` expects `HUMAN_APPROVAL_REQUIRED` / `MERCHANT_BEARS` with reason `APPROVAL_MISMATCH`.
- A supplied approval when no approval is required is ignored and recorded as `present` with `valid: null`.
- Why this default: an approval the merchant cannot verify is not consent. Agent claims, tool responses and model output never prove authorisation (MS-RULE-1). The principal's signed key is the only proof that the human said yes above the threshold. Rule 5 is also the rule most worth arguing about, so the launch posts invite feedback on it.

Worked example (tested against the v1.0.0 tag):

- Mandate: EUR, 100.00 per-transaction cap, 200.00 total cap, `approval_over_amount: 8000` (80.00 EUR).
- Purchase: one pair of running shoes, 9400 (94.00 EUR), at `shop.example`.
- No approval: `evaluatePurchase` → `HUMAN_APPROVAL_REQUIRED` (`authorized_amount: 0`, `excess_amount: 9400`); `reviewDispute` → `MERCHANT_BEARS` (principal 0, merchant 9400, reason `HUMAN_APPROVAL_REQUIRED`).
- Valid principal-signed approval bound to that purchase (conformance vector `approval_valid`): `WITHIN_MANDATE` / `PRINCIPAL_BEARS` (9400 / 0).

## Quickstart with the CLI

Run the real engine from the v1.0.0 release tag. No install, no runtime dependencies; Node 20 or newer.

```bash
git clone --depth 1 --branch v1.0.0 https://github.com/codered-dot/income-engine.git mandatescope-v1
cd mandatescope-v1
node mandatescope/src/cli.js demo
```

Expected output (fresh Ed25519 keys are generated on each run, so the mandate id and hash differ):

```
MandateScope demo (MS-POLICY-1)
mandate ms_mand_...
hash sha256:...
1. within_mandate       ord_A  PRINCIPAL_BEARS principal=7400 merchant=0 (no findings)
2. approved_purchase    ord_B  PRINCIPAL_BEARS principal=9400 merchant=0 (no findings)
3. split_at_total_cap   ord_C  SPLIT           principal=3200 merchant=2800 (AMOUNT_EXCEEDS_TOTAL)
4. merchant_not_allowed ord_D  MERCHANT_BEARS  principal=0 merchant=2500 (MERCHANT_NOT_ALLOWED)
```

Everyday commands:

```bash
node mandatescope/src/cli.js keygen --out principal.json
node mandatescope/src/cli.js verify mandate.jws
node mandatescope/src/cli.js check --mandate mandate.jws --purchase purchase.json --approval approval.jws --now 2026-12-17T12:00:00Z
node mandatescope/src/cli.js bundle --mandate mandate.jws --purchase purchase.json --out bundle.json
node mandatescope/src/cli.js seal draft.json --out sealed.json
node mandatescope/src/cli.js review --bundle bundle.json --markdown
node mandatescope/src/cli.js serve --port 8787
node mandatescope/src/cli.js mcp
```

Exit codes:

| Command | 0 | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- | --- |
| `check` | `WITHIN_MANDATE` | `OUTSIDE_MANDATE` | `HUMAN_APPROVAL_REQUIRED` | `PARTIAL_EXCESS` | `INSUFFICIENT_EVIDENCE` |
| `review` | `PRINCIPAL_BEARS` | `MERCHANT_BEARS` | `SPLIT` | `HUMAN_REVIEW` | — |

Usage or file errors exit 64; invalid input exits 65.

Library (run from the repo root; this is the Rule 5 walkthrough above, verified against v1.0.0):

```js
import { generateKeyPair, createMandate, createApproval,
         evaluatePurchase, createBundleDraft, sealBundle, reviewDispute }
  from './mandatescope/src/index.js';

const T0 = '2026-12-17T12:00:00.000Z';
const { privateKey } = generateKeyPair();
const privateJwk = privateKey.export({ format: 'jwk' });

const { jws } = createMandate({
  issuer: { id: 'principal:demo-buyer' },
  agent: { id: 'agent:shopper-7', operator: 'agents.example' },
  merchant: { allow: ['shop.example'], deny: [] },
  categories: { allow: ['footwear'], deny: ['gift-cards'] },
  items: { allow: [{ sku: 'RUN-10', name: 'Running shoes size 10', max_qty: 1, max_unit_amount: 10000 }] },
  currency: 'EUR',
  max_amount_per_txn: 10000,
  max_amount_total: 20000,
  max_transactions: 4,
  approval_over_amount: 8000,
  valid_from: '2026-12-17T00:00:00.000Z',
  valid_until: '2026-12-18T00:00:00.000Z',
  created_at: T0,
}, { privateJwk });

const purchase = {
  purchase_id: 'ord_94',
  merchant: { host: 'shop.example', name: 'Example Shop' },
  currency: 'EUR',
  amount: 9400,
  items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 9400, category: 'footwear' }],
  created_at: T0,
  agent: { id: 'agent:shopper-7', operator: 'agents.example' },
};

const check = evaluatePurchase({ mandateJws: jws, purchase, now: T0 });
// HUMAN_APPROVAL_REQUIRED, authorized_amount 0, excess_amount 9400

const bundle = sealBundle(createBundleDraft({ mandate_jws: jws, purchase }, { created_at: T0 }), { sealed_at: T0 });
const ruling = reviewDispute({ bundle, now: T0 });
// MERCHANT_BEARS, principal_amount 0, merchant_amount 9400, reason HUMAN_APPROVAL_REQUIRED

const approval = createApproval({ mandateJws: jws, purchase, decidedAt: T0 }, { privateJwk, now: T0 });
const approved = evaluatePurchase({ mandateJws: jws, purchase, approvalJws: approval.jws, now: T0 });
// WITHIN_MANDATE, authorized_amount 9400, excess_amount 0
```

MCP server (stdio), from the release checkout:

```json
{
  "mcpServers": {
    "mandatescope": {
      "command": "node",
      "args": ["/absolute/path/to/mandatescope-v1/mandatescope/src/cli.js", "mcp"]
    }
  }
}
```

When the npm registry package is published, `mandatescope` will also be the command name; until then use the release tag path above.

Tests and vectors:

```bash
cd mandatescope
npm test          # 110 tests, 0 fail (node:test, zero dependencies)
npm run demo
npm run vectors   # print fresh conformance vectors
```

## Why it is different from generic audits

| | Generic website / agent audit | MandateScope |
| --- | --- | --- |
| Question | How good does this site or setup look? | Was this one purchase inside the signed mandate, and who bears the money? |
| Input | A URL or a configuration | Signed mandate, purchase, optional signed approval, receipt and prior ledger |
| Output | Score, grade, checklist, advice | Deterministic decision, integer split amounts, reason codes, rule citations, verdict |
| Decision path | Heuristics, model calls or human judgement | Pure functions plus Node built-in crypto (Ed25519, SHA-256, canonical JSON); no model, no network |
| Evidence | A report snapshot | A sealed bundle with a SHA-256 `bundle_hash`; tampering returns `HUMAN_REVIEW` |
| Who can run it | The auditor | Principal, merchant, PSP, agent platform or a neutral reviewer — same inputs and time give the same result |
| Repeatability | Scores change with model, weights or date | Nine conformance vectors; `npm run vectors` regenerates them and compares byte for byte |
| Limits | Advice only | Evidence allocation for private disputes; not legal advice, not a court, not a chargeback process |

It is also not another mandate format or a closed dispute tool:

| Layer | Examples | What MandateScope adds |
| --- | --- | --- |
| Mandate formats and gates | Mandata MMF, AP2, Mastercard Verifiable Intent, Stripe SPT | Evaluates a signed mandate record; ships rules-as-code policy MS-POLICY-1 and a sealed evidence bundle |
| Merchant-side defence tools | ProveTheBuy, Warrant, Keelson | Neutral, open source, works for principal, merchant, PSP or platform; publishes reasons and precedent |
| Witness and packet tools | Entpoind, Enruta | Deterministic verdict with split amounts, approval checks, receipt checks and tamper detection |
| Adjacent dispute platforms and proposals | TruceHQ (mediation), People's Court (binding AI arbitration), ATDRP (open ACP proposal) | Open standard and MIT engine either side can run; sealed bundle, conformance vectors, cap-split policy and anonymised register |
| Card-network rules | Visa 4.1.23.10, Mastercard Agent Pay, Verifiable Intent | Complements the rules. Card-network rules and applicable law prevail; MS-POLICY-1 is an opt-in private evidence policy |

## What is in the box

- Zero-dependency Node engine (`mandatescope/src/`): Ed25519 envelopes, canonical JSON, evaluator, bundle seal, dispute review, precedent builder, durable x402 payment ledger, HTTP API, stdio MCP server, CLI.
- Normative specification `mandatescope/spec/mandate-scope-1.md` (MS/1, MS-POLICY-1).
- Nine deterministic conformance vectors (`mandatescope/conformance/vectors.json`) with public test keys.
- 110 tests (`cd mandatescope && npm test`), including x402 verify/settle, replay refusal and fail-closed ledger tests.
- Live page at `/mandatescope/` and this folder's launch assets.

## Launch assets in this folder

| File | Format / size | What it is |
| --- | --- | --- |
| `logo.svg` | SVG, 512×512 viewBox, transparent, 1.6 KB | Primary logo: mint rounded square, dark "MS" monogram, CodeRed red dot. Hand-built paths; no external fonts or images. |
| `logo-240.png` | PNG, 240×240 RGBA, transparent, 8.0 KB | Raster logo for Product Hunt and profile images. |
| `screenshots/01-desktop-headline-demo.png` | PNG, 2880×2000, 410 KB | Desktop 1440×1000 at 2× DPR. Headline and real demo terminal (all four verdicts). |
| `screenshots/02-desktop-live-example.png` | PNG, 2880×2000, 358 KB | Desktop, scrolled to the live SPLIT determination card. |
| `screenshots/03-desktop-policy-rules.png` | PNG, 2880×2000, 352 KB | Desktop, scrolled to the six MS-POLICY-1 rules. |
| `screenshots/04-phone-headline-demo.png` | PNG, 780×2160, 223 KB | Phone 390×1080 at 2× DPR. Headline and full demo output. |
| `demo-1080p.webm` | WebM, 1920×1080, 25.24 s, 2.0 MB, no audio | Screen capture of the real CLI demo: four cases and allocation output. Captions are burned in. |
| `demo-captions.vtt` | WebVTT, 782 B | Text-only caption sidecar matching the seven captions in the recording. |
| `product-hunt-draft.md` | Markdown | English Product Hunt launch copy: tagline, description, first comment, gallery order, posting checklist. Not posted yet. |
| `README.md` | Markdown | This public launch README. |

![MandateScope landing page headline and real demo output](screenshots/01-desktop-headline-demo.png)

## How the assets were made

**Logo.** `logo.svg` is a transparent 512×512 vector mark. The mint tile uses `#5ee0b5`; the dark monogram uses `#0b1220`; the CodeRed dot uses `#ff5d6c` with a dark outline. The MS outlines were generated from DejaVu Sans Bold with `opentype.js`, then placed as paths so the SVG needs no font. `logo-240.png` was rendered from the same SVG at 240×240 with a transparent background. Checked visually on white and dark backgrounds.

**Screenshots.** Taken from the actual `/mandatescope/` page built locally with `node migrate/build.mjs` and served with `node scripts/serve.mjs --port 3999`. A real headless Chromium 140 browser (Playwright 1.55.1) at device scale factor 2 captured desktop (1440×1000) and phone (390×1080) views. No image was composited, retouched or mocked.

**Demo video.** Recorded at 1920×1080 with Playwright Chromium's video recorder from a local terminal-styled page that spawns the real CLI (`node src/cli.js demo`) in the checkout and reveals its actual stdout. The run exits 0. The recording is 25.24 s with no audio; English captions are burned in and match `demo-captions.vtt`. The four cases are `within_mandate` (7400 / 0), `approved_purchase` (9400 / 0), `split_at_total_cap` (3200 / 2800, SPLIT) and `merchant_not_allowed` (0 / 2500, MERCHANT_BEARS).

The assets are kept in this folder and are **not** in the npm package (`mandatescope/package.json` `files` lists only `src`, `spec`, `site`, `conformance`, `README.md`, `LICENSE`) and **not** under `public/`, so they do not enter the Pages bundle.

## Current status (2026-12-17)

- Public: `/mandatescope/` page, GitHub release v1.0.0, repository topics, spec, engine, this launch folder.
- Not open yet: npm registry package (`mandatescope@1.0.0` is prepared, not published) and the hosted review API ($2 per case via x402 on Base or team API key; the pay door is wired and tested locally, no hosted endpoint is live and no payment was made).
- Product Hunt: copy is ready in `product-hunt-draft.md`; not posted.
- Blockers that need Master are listed in `plans/waiting-on-master.md`.

## Links

- Live page: https://codered-dot.github.io/income-engine/mandatescope/
- Release v1.0.0: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0
- Spec MS/1: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md
- Source and README: https://github.com/codered-dot/income-engine/tree/main/mandatescope
- x402 replay and double-spend analysis: `plans/MANDATESCOPE-X402-REPLAY.md`

## Licence and disclaimer

MIT. See `mandatescope/LICENSE`. Copyright (c) 2026 CodeRed Engineering. MandateScope is an evidence-allocation policy for private dispute resolution. It is not legal advice, not a card-network rule and not a binding arbitration decision; card-network rules, merchant terms and applicable law prevail.
