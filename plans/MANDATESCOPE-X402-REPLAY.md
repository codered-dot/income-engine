# MandateScope x402 paid door — replay and double-spend safety

- Date: 2026-12-17
- Scope: the $2 `POST /v1/disputes/review` door (x402 v2, `exact` scheme, USDC on Base) and its Base facilitator.
- Status: research checked against current documents; engine made idempotent on its own; tests pass. No live payment was made, no deploy, no publish, no spend.

## 1. Short answer

| Question | Answer |
| --- | --- |
| Can the same x402 payment be spent twice on-chain? | **No, not by the `exact` scheme on Base.** The payment is an EIP-3009 `TransferWithAuthorization`; its nonce is single-use on-chain. A second settlement of the same authorization fails because the nonce is consumed. |
| Does the facilitator enforce single-use at `/verify`? | **No reservation happens at `/verify`.** x402 `/verify` is read-only and stateless; it does not lock the nonce or reserve funds. Replaying the same payload can pass verification again until settlement consumes the nonce. |
| Does the facilitator guarantee one delivery per payment? | **No.** x402's network primitive prevents double-spend, not double-delivery. Duplicate delivery was measured on CDP/Base. Coinbase's own FAQ points to the `payment-identifier` extension for request-level idempotency. |
| Is Base facilitator single-use confirmed? | **Confirmed for on-chain settlement; not confirmed as a request-level idempotency service.** CDP rejects a reused authorization nonce at settlement; it does not sell "one accepted request per payload" to the seller. The engine must enforce that itself, and now does. |
| What does MandateScope add? | A durable, fsynced used-payments and receipts ledger keyed by `sha256` of the canonical payment payload, plus a unique dispute ID. A replay is refused with `409 payment_replayed`, a second payment for the same dispute with `409 dispute_already_paid`, and in-flight duplicates with `409 payment_in_progress` / `dispute_in_progress`. Refused calls never reach `/verify` or `/settle`. |
| If single-use could not be confirmed, what is the safe alternative? | The safe alternative is the engine-side durable idempotency now implemented; for multiple server instances, put the same unique constraints in a shared transactional store (or run one writer) before opening the door. |

## 2. What the current x402 and Base documents say

Sources are listed in section 6. Checked 2026-12-17.

### 2.1 x402 v2 payment flow

- x402 v2 uses `PaymentRequirements` and a signed `PaymentPayload`. In v2 the payload carries the chosen terms in `accepted` (`scheme`, `network`, `amount`, `asset`, `payTo`, `maxTimeoutSeconds`, `extra`), not as top-level fields. The old engine checked top-level fields; that was a v1-style check and is fixed.
- The `exact` scheme on EVM uses EIP-3009 `TransferWithAuthorization`: the payer signs an authorization with `from`, `to`, `value`, `validAfter`, `validBefore` and a random `nonce`; the facilitator submits it on-chain.
- `POST <facilitator>/verify` checks the payload against the requirements. It is a read-only check and does not move funds or reserve the nonce.
- `POST <facilitator>/settle` submits the authorization on-chain. The token contract enforces that each authorization `nonce` is used once. A reused authorization fails on-chain.
- The x402 v2 specification says the network's replay protection (unique nonce) is what prevents double-spend; it does not claim that the protocol prevents duplicate delivery of the same paid request to a seller.

### 2.2 The Base facilitator to use

- **Coinbase CDP Facilitator** is the Base mainnet facilitator: base URL `https://api.cdp.coinbase.com/platform/v2/x402`, endpoints `/verify`, `/settle`, `/supported`.
- Every CDP facilitator request needs a CDP JWT. The JWT header carries `alg`, `kid`, `typ` and `nonce`; the claims carry `sub`, `iss: "cdp"`, `aud: ["cdp_service"]`, `nbf`, `iat`, `exp` and a `uris` list bound to the exact method, host and path (for example `POST api.cdp.coinbase.com/platform/v2/x402/verify`). CDP API keys can sign with an Ed25519 key (base64 of 32-byte seed + 32-byte public key) or an EC PEM key; default token lifetime is 120 seconds.
- The CDP facilitator pricing page states the first 1,000 transactions per month are free, then $0.001 per transaction. That is a platform price, not a MandateScope price; confirm before volume.
- The public `x402.org` facilitator is testnet-only and does not support Base mainnet, so it is not the production choice.
- CDP documents `invalid_payload` for a used authorization nonce. CDP also has a non-terminal `settlement_pending` state: a settlement response can say pending before it is final. This server treats anything other than `success === true` as not paid, writes nothing to the ledger and returns `502 settlement_failed`.

### 2.3 Residual risk in the protocol layer

- Guardian's x402 explainer (5 Nov 2026, updated 16 Dec 2026) reports measurements on CDP/Base where duplicate delivery of the same paid request occurred: the payment could not be double-spent on-chain, but the seller's endpoint could process the same request more than once.
- Coinbase's x402 FAQ recommends the x402 `payment-identifier` extension for sellers that need request-level idempotency. That extension is implemented by some x402 seller SDKs; this zero-dependency engine does not depend on it and instead keeps its own ledger.
- Therefore, "the facilitator enforces single-use" is only true at the settlement layer, not at the HTTP delivery layer.

## 3. Engine changes made on 2026-12-17

All under `mandatescope/src/`.

### 3.1 Strict v2 matching and payload hashing (`src/x402.js`)

- `paymentMatchesRequirements(paymentPayload, requirements)` now requires `x402Version === 2`, a `payload` object, and an `accepted` object. It checks `scheme`, `network`, `amount`, `asset` and `payTo`. Address comparisons are case-insensitive for `0x` addresses. A payment whose `accepted` terms do not match this server's challenge is rejected with `402 invalid_payment` before any facilitator call.
- `paymentPayloadHash(paymentPayload)` returns `sha256:` + base64url SHA-256 of the canonical JSON of the whole `PaymentPayload`. Key order does not change the hash; a changed signature, nonce, accepted term or payload member does.
- `buildCdpJwt` signs CDP requests with Ed25519 (base64 seed+public key) or ES256 (PEM private key), binds `uris` to the exact method and host/path, adds a random `nonce` and expires after 120 seconds.
- `verifyX402Payment` and `settleX402Payment` accept optional `cdpAuth` and send `Authorization: Bearer <jwt>` on each call. `configFromEnv` reads `CDP_API_KEY_ID` and `CDP_API_KEY_SECRET`.

### 3.2 Durable receipts / used-payments ledger (`src/payment-ledger.js`)

- One JSONL file, one record per accepted payment. The record is `v: "ms.payment/1"`, `kind: "x402_payment"`, `payment_hash`, `dispute_id`, `network`, `asset`, `amount`, `payer`, `transaction`, `settled_at`.
- The ledger stores only hashes and settlement metadata. It never stores the signed payment payload or authorization.
- `PaymentLedger.append` validates the record, re-reads the file, rejects a duplicate `payment_hash` or duplicate `dispute_id`, creates the parent directory, opens with mode `0600`, writes one line and calls `fsync` before returning.
- Every read re-validates every line. A corrupt line, unknown member, malformed hash, zero/float amount, control character or duplicate key fails closed with an error; the server does not silently ignore ledger damage.
- The x402 door needs `MANDATESCOPE_PAYMENT_LEDGER_FILE`. `createServer` throws at startup if x402 is enabled without a ledger path. This prevents accidentally opening the door without replay protection.

### 3.3 Route order and response codes (`src/server.js`)

For `POST /v1/disputes/review` without a team API key:

1. Read and validate the JSON body (`bundle`, optional `now`). Bad input is `400` before payment handling.
2. Compute `disputeId = "sha256:" + sha256b64u(canonicalBytes(bundle))`.
3. Require an x402 header (`PAYMENT-SIGNATURE` or `X-PAYMENT`), decode it, match accepted terms, compute `paymentHash`.
4. Refuse duplicates before calling the facilitator:
   - known `paymentHash` in ledger → `409 payment_replayed`;
   - known `disputeId` in ledger → `409 dispute_already_paid`;
   - same `paymentHash` in flight → `409 payment_in_progress`;
   - same `disputeId` in flight → `409 dispute_in_progress`.
5. Claim both keys in memory, call `/verify`, run the deterministic dispute review, call `/settle`.
6. Only after settlement returns `success: true` with a non-empty `transaction`, append the ledger record and then send `200` with `PAYMENT-RESPONSE` / `X-PAYMENT-RESPONSE`.
7. Release the in-flight claim in `finally`, including on errors.

Consequences:

- A replayed payload is refused with `409` even if the facilitator stub still returns `isValid: true` and `success: true`. The test asserts the stub receives **zero** verify/settle calls on replay.
- A second, different valid payment for a dispute bundle that already has an accepted payment is refused with `409 dispute_already_paid`, also before verify/settle. The buyer is not charged twice.
- Two concurrent requests with the same payload produce one `200` and one `409 payment_in_progress`; the stub sees exactly one verify and one settle.
- Restarting the server against the same ledger file still refuses the old payload, because the ledger is read from disk.
- If settlement succeeds but the ledger append fails (disk full, permissions, corrupt file), the server returns `500 payment_ledger_error` with the transaction reference and does not return the determination. The on-chain nonce is already consumed, so the same payload cannot settle again; the operator must reconcile from the transaction reference. Do not ask the buyer to resend the same payload.
- If `/settle` returns `settlement_pending` or another non-success, the server returns `502 settlement_failed`, writes no ledger record and returns no determination. If the pending settlement later finalizes, that payload's nonce is consumed; the operator must reconcile in the CDP dashboard before asking for a new payment. This is an operational edge, not a double-spend hole.

### 3.4 Team API keys and Stripe

Team API key calls (`Authorization: Bearer <key>`) skip x402 and the ledger; they are prepaid/contract access. The Stripe link remains a manual checkout URL shown on `/v1/pricing` and 402 responses; unlocking a review after Stripe payment still needs a team key. Nothing was created or charged.

## 4. Tests (110 pass, 0 fail)

Run on 2026-12-17: `cd mandatescope && npm test` → **110 tests, 110 pass, 0 fail** (2.5 s).

New coverage:

- `test/api.test.mjs`
  - strict v2 `accepted` matching (network, amount, asset, payTo, missing `accepted`);
  - happy path with unique v2 payment payload, CDP auth header on verify and settle, durable ledger record;
  - facilitator rejection uses a fresh dispute and never settles;
  - settlement failure writes no ledger record;
  - replay of a used payload is refused with `409 payment_replayed` on the same dispute and on a different dispute, without calling verify/settle;
  - second new payment for the same dispute is refused with `409 dispute_already_paid`, ledger count unchanged, stub calls unchanged;
  - replay after server restart is refused from the durable ledger;
  - two concurrent requests with the same payload → one `200`, one `409 payment_in_progress`, one verify + one settle;
  - CDP JWT: Ed25519 header/claims/signature verified with the public key; ES256 PEM signature verified;
  - `configFromEnv` reads `MANDATESCOPE_PAYMENT_LEDGER_FILE`, `CDP_API_KEY_ID`, `CDP_API_KEY_SECRET`; x402 enabled without a ledger path throws at startup.
- `test/payment-ledger.test.mjs`
  - append, reopen, duplicate payment and duplicate dispute rejection, forbidden/extra data not stored;
  - corrupt line, duplicate payment hash and duplicate dispute id fail closed;
  - record validation (hash shape, amount format, network, control characters, timestamp);
  - payload hash is canonical across key order and changes with nonce.

Other checks on 2026-12-17:

- `npm run demo` → exit 0, four scenarios.
- `npm pack --dry-run` → 23 files (new `src/payment-ledger.js` is packed; tests are not).
- `node migrate/build.mjs` → exit 0, `/mandatescope/` in sitemap.
- `node --test test/site.test.mjs test/inbox.test.mjs` → 32 pass.
- Local `scripts/serve.mjs` + `SMOKE_BASE=http://127.0.0.1:3999 node scripts/smoke.mjs` → 76 URLs ok.
- No live facilitator, no Base transaction, no npm publish, no deploy.

## 5. Residual limits and operating rules

- **Single-host file ledger.** `fsync` and append are durable on one host with a persistent disk. Two server processes writing the same file are not coordinated beyond the duplicate check at append time; a race between verify and append across processes could double-serve. Run one process, or move the unique constraints to a shared transactional store, before scaling horizontally.
- **In-flight claims are process-local.** They close the concurrent-request hole inside one process; the durable ledger closes it across restarts. Horizontal scaling needs a shared lock/transaction.
- **`settlement_pending` is non-terminal.** The server treats it as unpaid. Reconcile pending settlements in the CDP dashboard before opening or retrying. A later CDP status endpoint or webhook can be added if volume makes manual reconciliation painful.
- **No receipt read API.** Receipts are in the JSONL ledger; use the file or add an authenticated admin route later. The ledger is append-only and contains no personal data beyond the public payer address and transaction hash.
- **Backup and retention are deployment duties.** Keep the ledger on persistent storage and back it up; losing it loses replay protection for old payloads (though on-chain nonces still prevent double-spend).
- **CDP credentials are mandatory for the CDP base URL in practice.** Without `CDP_API_KEY_ID` / `CDP_API_KEY_SECRET`, requests to the CDP facilitator will fail auth; the server then returns `402 payment_verification_failed` / `502 settlement_failed` and writes no receipt. Configure both before the live paid smoke.
- **No facilitator-side `payment-identifier` extension.** The engine does not implement the x402 extension; its own ledger is the idempotency layer. If a future seller SDK requires the extension for a different facilitator, add it alongside the ledger, not instead of it.
- **Payer spend cap.** The server fixes the amount at $2.00 (`2000000` atomic USDC). A malicious or buggy client can still sign a wrong asset/amount; strict matching rejects it before verify.

## 6. Sources (checked 2026-12-17)

| Source | URL | Date | Fact used |
| --- | --- | --- | --- |
| x402 v2 specification | https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md | v2.0, 2025-12-09 | v2 payload shape; verify/settle flow; network nonce as replay protection; no double-delivery claim |
| x402 exact scheme (EVM) | https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md | current main, checked 2026-12-17 | EIP-3009 `TransferWithAuthorization`, single-use nonce, Base network `eip155:8453` |
| Facilitator concept | https://docs.x402.org/core-concepts/facilitator | current, checked 2026-12-17 | `/verify` is read-only and does not reserve funds; `/settle` moves funds |
| x402 `payment-identifier` extension | https://github.com/x402-foundation/x402/blob/main/specs/extensions/payment_identifier.md | current, checked 2026-12-17 | Request-level idempotency extension for sellers |
| CDP x402 FAQ | https://docs.cdp.coinbase.com/x402/support/faq | current, checked 2026-12-17 | Recommends `payment-identifier` for duplicate-delivery idempotency; reused nonce errors |
| CDP settlement pending | https://docs.cdp.coinbase.com/x402/seller/settlement-pending | current, checked 2026-12-17 | `settlement_pending` is non-terminal |
| CDP facilitator | https://docs.cdp.coinbase.com/x402/seller/facilitator | current, checked 2026-12-17 | Base URL `https://api.cdp.coinbase.com/platform/v2/x402`; JWT auth with CDP API key; first 1,000 tx/month free then $0.001 |
| CDP x402 troubleshooting | https://docs.cdp.coinbase.com/x402/support/troubleshooting | current, checked 2026-12-17 | `invalid_payload`, auth and network errors |
| CDP JWT auth / SDK auth | https://docs.cdp.coinbase.com/x402/seller/facilitator and CDP SDK auth docs | current, checked 2026-12-17 | Ed25519 base64 seed+public key or EC PEM; JWT header/claims and `uris` method+host+path |
| x402.org support/FAQ | https://x402.org (support/FAQ pages) | current, checked 2026-12-17 | Public facilitator is testnet-only; does not support Base mainnet |
| Guardian, "x402 protocol explained" | https://guardian.security/blog/x402-protocol-explained | 2026-11-05, updated 2026-12-16 | Measured duplicate delivery on CDP/Base; nonce stops double-spend, not double-delivery |
| Coinbase CDP x402 buyer quickstart | https://docs.cdp.coinbase.com/x402/buyer/quickstart | current, checked 2026-12-17 | CDP-managed buyer client and `wrapFetchWithPayment` |

## 7. Launch gate for the paid door

Before the door takes a live payment:

1. Set `X402_PAY_TO` to the receiving Base address, `X402_FACILITATOR_URL=https://api.cdp.coinbase.com/platform/v2/x402`, `CDP_API_KEY_ID`, `CDP_API_KEY_SECRET`, `MANDATESCOPE_PAYMENT_LEDGER_FILE` on a persistent disk, and `MANDATESCOPE_PUBLIC_URL` to the public API origin.
2. Confirm `npm test` passes 110/110 on the checkout that will run.
3. Run the unpaid 402 smoke and the $2 paid smoke in `plans/MANDATESCOPE-LAUNCH.md`.
4. Confirm the ledger has one record with the returned transaction hash.
5. Run the server as a single writer unless the ledger is replaced by a shared transactional store.
