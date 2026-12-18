# MandateScope

**Prove what the human allowed. Decide who pays when an AI agent buys wrong.**

MandateScope is an open evidence standard, a deterministic scope verifier and a public precedent register for agent-initiated purchases. A human signs a spending mandate. Before money moves, a plain-code check decides whether one purchase is inside it. When a dispute arrives, the same check turns an evidence bundle into a determination: principal bears, merchant bears, split at the cap, or human review.

No model is called in the decision path. No network is needed to evaluate. Same inputs and the same time give the same verdict.

## Why this exists

Agentic commerce has proven demand and an unsettled liability layer. Forter's live network data (15 Dec 2026) shows agentic orders at **9.4×** their level in the first week of the latest 90-day window (17 Sep – 15 Dec 2026), an average order of **$233**, and **80%** of orders placed by scraper agents while **20%** arrive through protocol agents. Anthemis (9 Dec 2026) names two layers still open; one is *"deciding who pays when an authorized agent buys the wrong thing."* SUERF Policy Brief No. 1635 (10 Dec 2026) says that when an agent pays correctly for the wrong purchase, users have no single, clearly identified route to put it right, and proposes signed mandates with an operator-first repayment route.

The market already has mandate formats (Mandata MMF, AP2 v0.2, Mastercard Verifiable Intent, Stripe shared payment tokens, IETF RAR payment-mandate draft), merchant checkout middleware (ProveTheBuy), dispute-defense demos (Warrant, Keelson), witness tools (Entpoind `mandate.witness`) and dispute packets (Enruta). It also has adjacent dispute work: TruceHQ (Truce Agent Dispute Protocol v0.1, non-binding mediation), People's Court (binding AI arbitration for a fee), and ATDRP (ACP issue #303 / PR #316, an open proposal with a deterministic per-line rule, not adopted).

What is still absent from adopted standards, network rules and public tools is the combination MandateScope ships: a standalone **open evidence standard** with a sealed bundle, a published **deterministic cap-split policy** with runnable reference and conformance vectors, and an **anonymised precedent register** either side can cite. Deterministic dispute rules are not new (ATDRP proposes them); the standalone executable package and register are the contribution claimed here.

### How it differs from the neighbours

| Layer | Examples | What MandateScope adds |
| --- | --- | --- |
| Mandate formats and gates | Mandata MMF, AP2, Mastercard VI, Stripe SPT | Evaluates any signed mandate record; ships rules-as-code policy MS-POLICY-1 and a sealed evidence bundle |
| Merchant-side defense tools | ProveTheBuy, Warrant, Keelson | Neutral, open source, works for principal, merchant, PSP or platform; publishes reasons and precedent |
| Witness and packet tools | Entpoind, Enruta | Deterministic verdict with split amounts, approval checks, receipt checks and tamper detection |
| Adjacent dispute platforms and proposals | TruceHQ (mediation), People's Court (binding AI arbitration), ATDRP (open ACP proposal) | Open standard and MIT engine either side can run; sealed bundle, conformance vectors, cap-split policy and anonymised register. ATDRP is not adopted; TruceHQ and People's Court are not open evidence formats |
| Card-network rules | Visa 4.1.23.10, Mastercard Agent Pay, Verifiable Intent | Complements the rules. Card-network rules and applicable law prevail; MS-POLICY-1 is an opt-in private evidence policy |

## Quick start

Live page: https://codered-dot.github.io/income-engine/mandatescope/ · Answer page: https://codered-dot.github.io/income-engine/mandatescope/ai-agent-purchase-dispute/ · Release: https://github.com/codered-dot/income-engine/releases/tag/v1.0.0

```bash
# In this folder (no install, zero dependencies)
node src/cli.js demo

# Or straight from the v1.0.0 release tag
git clone --depth 1 --branch v1.0.0 https://github.com/codered-dot/income-engine.git mandatescope-v1
node mandatescope-v1/mandatescope/src/cli.js demo

# After npm publish
npx -y mandatescope demo
```

The demo generates real Ed25519 keys, signs a mandate, signs purchases, signs an approval and an agent receipt, seals bundles and prints four determinations:

```
1. within_mandate       ord_A  PRINCIPAL_BEARS principal=7400 merchant=0 (no findings)
2. approved_purchase    ord_B  PRINCIPAL_BEARS principal=9400 merchant=0 (no findings)
3. split_at_total_cap   ord_C  SPLIT           principal=3200 merchant=2800 (AMOUNT_EXCEEDS_TOTAL)
4. merchant_not_allowed ord_D  MERCHANT_BEARS  principal=0 merchant=2500 (MERCHANT_NOT_ALLOWED)
```

### CLI

```
mandatescope keygen --out principal.json
mandatescope check --mandate mandate.jws --purchase purchase.json [--approval approval.jws] [--receipt receipt.jws] [--prior prior.json] [--now ISO]
mandatescope bundle --mandate mandate.jws --purchase purchase.json [--approval ...] [--receipt ...] [--prior ...] --out bundle.json
mandatescope seal draft.json --out sealed.json
mandatescope review --bundle bundle.json [--markdown] [--now ISO]
mandatescope demo [--json]
mandatescope serve [--port 8787] [--host 0.0.0.0]
mandatescope mcp
```

`check` exit codes: `0` WITHIN_MANDATE, `1` OUTSIDE_MANDATE, `2` HUMAN_APPROVAL_REQUIRED, `3` PARTIAL_EXCESS, `4` INSUFFICIENT_EVIDENCE.
`review` exit codes: `0` PRINCIPAL_BEARS, `1` MERCHANT_BEARS, `2` SPLIT, `3` HUMAN_REVIEW. `64` is a usage or file error.

### Library

```js
import { createMandate, evaluatePurchase, sealBundle, createBundleDraft, reviewDispute } from 'mandatescope';

const { jws } = createMandate({
  issuer: { id: 'principal:alice' },
  agent: { id: 'agent:shopper-7', operator: 'agents.example' },
  merchant: { allow: ['shop.example'], deny: [] },
  currency: 'EUR',
  max_amount_per_txn: 10000,
  max_amount_total: 20000,
  approval_over_amount: 8000,
  valid_from: '2026-12-17T00:00:00Z',
  valid_until: '2026-12-18T00:00:00Z',
}, { privateJwk: alicePrivateJwk });

const evaluation = evaluatePurchase({ mandateJws: jws, purchase });
// evaluation.decision: WITHIN_MANDATE | HUMAN_APPROVAL_REQUIRED | PARTIAL_EXCESS | OUTSIDE_MANDATE | INSUFFICIENT_EVIDENCE

const bundle = sealBundle(createBundleDraft({ mandate_jws: jws, purchase }));
const determination = reviewDispute({ bundle });
// determination.outcome: PRINCIPAL_BEARS | MERCHANT_BEARS | SPLIT | HUMAN_REVIEW
```

### MCP server (stdio)

```json
{
  "mcpServers": {
    "mandatescope": { "command": "npx", "args": ["-y", "mandatescope", "mcp"] }
  }
}
```

Five tools: `verify_mandate`, `evaluate_purchase`, `seal_evidence`, `review_dispute`, `get_policy`. They run locally and call no network.

## Policy MS-POLICY-1 at a glance

1. **Signed authority.** A valid signed mandate proves authority. Agent claims, tool responses and model output never do.
2. **Inside the mandate.** The principal bears the amount; the merchant may contest with the mandate and evidence.
3. **Outside the mandate, or no valid mandate.** The merchant bears the amount.
4. **Above a cap.** The amount is split at the cap: principal bears the capped part, merchant bears the excess.
5. **Human approval threshold.** No valid approval bound to the mandate and the purchase means the merchant bears the amount. Before payment that state is HUMAN_APPROVAL_REQUIRED.
6. **Incomplete, inconsistent or tampered evidence.** Human review. Never a guess.

Read the full normative text in [spec/mandate-scope-1.md](spec/mandate-scope-1.md) and `GET /v1/policy`. This is an evidence-allocation policy for private dispute resolution. **It is not legal advice, not a card-network rule and not a binding arbitration decision.**

The static page is live at https://codered-dot.github.io/income-engine/mandatescope/ and wired into the income-engine GitHub Pages build at `/mandatescope/`.

## HTTP API and the pay door

`node src/cli.js serve` starts a zero-dependency Node server. All free routes work without payment:

| Route | Price | Purpose |
| --- | --- | --- |
| `GET /health`, `/.well-known/mandatescope.json`, `/v1/policy`, `/v1/pricing` | free | Service card, policy, prices |
| `POST /v1/verify` | free | Check a signed envelope or mandate |
| `POST /v1/evaluate` | free | Pre-flight scope verdict |
| `POST /v1/bundles` | free | Seal an evidence bundle |
| `GET /v1/precedents`, `GET /v1/precedents/:id` | free | Read the anonymized register |
| `POST /v1/disputes/review` | **$2.00 per review** | Paid determination; accepts a team API key or x402 |
| `POST /v1/precedents` | team API key | Publish an anonymized precedent |

The paid route is wired, not published. Two payment paths work:

- **x402 (USDC on Base by default):** with `X402_PAY_TO` and `X402_FACILITATOR_URL` set, an unpaid request gets `402` with a `PAYMENT-REQUIRED` challenge (x402 v2, `exact` scheme). A request carrying `X-PAYMENT` (or `PAYMENT-SIGNATURE`) is matched against the challenge, checked against a durable ledger, verified through `<facilitator>/verify`, reviewed, then settled through `<facilitator>/settle`; the receipt returns in `PAYMENT-RESPONSE` and `X-PAYMENT-RESPONSE`. The engine refuses a replayed payment payload (`409 payment_replayed`), a second payment for the same dispute bundle (`409 dispute_already_paid`) and in-flight duplicates before any facilitator call. x402 needs `MANDATESCOPE_PAYMENT_LEDGER_FILE`; the server fails at startup if it is missing. For the Coinbase CDP facilitator on Base mainnet, also set `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET`; the server signs every verify/settle call with a short-lived JWT. Details: `plans/MANDATESCOPE-X402-REPLAY.md`.
- **Stripe payment link:** set `STRIPE_PAYMENT_LINK` and the pricing route and 402 body show it, with a `Link: rel="payment"` header. Automated unlock uses team API keys (`MANDATESCOPE_API_KEYS`).

| Environment variable | Meaning |
| --- | --- |
| `MANDATESCOPE_API_KEYS` | Comma-separated team keys for `Authorization: Bearer <key>` |
| `STRIPE_PAYMENT_LINK` | Checkout URL shown on `/v1/pricing` and 402 responses |
| `X402_PAY_TO` | Receiving address; enables x402 when set |
| `X402_FACILITATOR_URL` | Facilitator base URL (verify and settle) |
| `X402_NETWORK`, `X402_ASSET`, `X402_PRICE_USD` | Defaults: `eip155:8453`, Base USDC, `2.00` |
| `X402_MAX_TIMEOUT_SECONDS` | x402 challenge timeout, default `300` |
| `MANDATESCOPE_PAYMENT_LEDGER_FILE` | Durable JSONL used-payments/receipts ledger; required when x402 is enabled |
| `CDP_API_KEY_ID`, `CDP_API_KEY_SECRET` | Coinbase CDP API key for facilitator JWT auth (Ed25519 base64 seed+public key or EC PEM) |
| `MANDATESCOPE_REGISTER_FILE` | JSONL file for the precedent register |
| `MANDATESCOPE_EVALUATOR_KEY_FILE` | Optional Ed25519 key JSON for `GET /v1/keys` |
| `MANDATESCOPE_PUBLIC_URL` | Public origin used in the x402 resource URL |
| `PORT`, `HOST` | Listen address (default `8787`, `0.0.0.0`) |

The API server needs Node 20+. Run it on any free Node host or locally. The site is static.

## Trust model and limits

- **Keys prove possession, not identity.** A mandate embeds the principal's Ed25519 public key; an approval must be signed by that same key. Who controls that key is out of scope for v1 (no registry, no attestation). Pin keys out of band.
- **Deny wins.** Bare host patterns cover the host and its subdomains; `*.example.com` covers subdomains only. Lookalikes never match.
- **Integers only.** Amounts are integer minor units in one currency per mandate. No floats, anywhere in signed data. Mixed-currency prior ledgers are rejected.
- **No model in the loop.** The evaluator, the dispute review and the precedent builder are pure functions plus Node's built-in crypto.
- **Tampering is visible.** Any change to a sealed bundle fails its `bundle_hash` and the review returns HUMAN_REVIEW with `BUNDLE_SEAL_INVALID`.
- **Optional evidence is still checked.** A supplied agent receipt or approval that fails verification changes the outcome; it is never ignored.
- **Key selection is bound to the token type.** A mandate uses `issuer.key`; an approval uses `approver.key` and must be signed by the principal key. Extra key fields in a payload cannot select another key.
- **Precedent anonymity is enforced, not assumed.** `createPrecedent` and the register reject ids, host-like tokens, keys, signatures, hashes, URLs, control characters and unknown fields in records, facts and notes.
- **Not legal advice.** Courts, card networks and contracts decide real disputes. MandateScope gives the parties a shared, deterministic first answer.

## Repository layout

```
mandatescope/
  src/            zero-dependency engine, API, MCP server, CLI
  spec/           normative specification (MS/1, MS-POLICY-1)
  conformance/    deterministic vectors (fixed test keys, never for production)
  scripts/        vector generator
  test/           110 tests, node:test
  site/           static landing page (no scripts, no external requests)
  distribution/   39-platform distribution kit (+2 bonus channels) and firing list
```

## Tests

```bash
npm test              # 110 tests: crypto, evaluator, bundles, disputes, register, API, x402 replay/ledger, MCP, CLI, conformance, red-team
npm run vectors       # print fresh conformance vectors
npm run demo          # run the real-crypto demo
```

The conformance test regenerates `conformance/vectors.json` from the engine and compares it byte for byte with the committed file. The API tests run the x402 verify and settle calls against a local HTTP facilitator stub and check the exact request shapes, CDP JWT auth and the replay/idempotency refusals; the ledger tests cover durability and fail-closed validation.

## Licence

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 CodeRed Engineering.
