# MandateScope Specification — MS/1

Status: 1.0.0 (2026-12-17)
Policy: MS-POLICY-1
Editor: CodeRed Engineering
Licence: MIT

This document is normative for the MandateScope v1 engine, envelope formats,
evidence bundle, dispute determination and precedent record. The HTTP API
profile and the conformance vectors are described in sections 12 and 13.
The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are used as in RFC 2119.

## 1. Purpose and scope

MandateScope answers two questions with plain code:

1. Is this purchase inside the spending authority that a human signed?
2. If a dispute arrives, which side bears the amount under policy MS-POLICY-1?

It does not move money, hold funds, act as a wallet or decide legal liability.
Card-network rules, merchant terms and applicable law prevail. MS-POLICY-1 is
an evidence-allocation policy that parties may adopt in private dispute
resolution.

Prior art and what MS/1 adds. MS/1 is not the first agent-payment mandate
format, and MS-POLICY-1 is not the first proposal for deterministic dispute
rules. AP2 v0.2 defines Checkout and Payment Mandates, Receipts and a Dispute
Evidence section, but states that dispute-resolution, retention and retrieval
details are outside its scope and sets no allocation rule. Mastercard
Verifiable Intent states that it does not define dispute choreography and
that chargeback routing, liability assignment and arbitration are
payment-network concerns. ACP keeps settlement, refunds and chargebacks with
the merchant and PSP. x402 v2 defines HTTP payment requirements and leaves
client-side budget management out of scope. IETF
`draft-craig-oauth-rar-payment-mandates-00` (17 Nov 2026, individual draft) adds
rich-authorization-request payment mandates and receipts but no liability
rule. ACP issue #303 / PR #316 (ATDRP) is an open proposal that already
describes a deterministic per-line rule, clocks and a loser-pays fee; it is not
adopted. TruceHQ offers non-binding mediation, People's Court offers binding AI
arbitration for a fee, and Keelson uses "liability layer" wording for a
synthetic demonstration.

What is absent from adopted standards, network rules and public tools is one
standalone package: an open evidence format with a sealed bundle (MS/1), a
published deterministic cap-split policy (MS-POLICY-1) with a runnable
reference and conformance vectors, and an anonymised precedent register. That
is the contribution claimed here.

Roles:

- **Principal** — the human who signs a mandate. Holds an Ed25519 key pair.
- **Agent** — software that proposes or makes purchases. May hold its own key pair.
- **Operator** — the organisation that runs the agent.
- **Merchant** — the seller, identified by a lowercase hostname.
- **Approver** — the principal acting again, with a signed approval token.
- **Verifier** — any party running the evaluation or review.

## 2. Data types and common rules

- JSON objects, arrays, strings, booleans, null and integers only.
- Money is an integer count of minor units in one ISO 4217 currency per
  mandate. Floats, NaN and Infinity MUST be rejected. Safe integers only.
- Timestamps are RFC 3339 date-time strings with a numeric timezone offset or
  `Z`: `YYYY-MM-DDTHH:MM:SS[.fraction](Z|+HH:MM|-HH:MM)`. Date-only strings and
  local times without a timezone MUST be rejected. Comparisons use `Date.parse`.
  Implementations MUST accept the UTC `Z` form.
- Currencies are three uppercase letters (`^[A-Z]{3}$`).
- Hostnames in purchases are bare lowercase hostnames: labels of
  `[a-z0-9-]`, no scheme, no port, no path, no wildcard, no trailing dot.
- Default clock skew for mandate validity and approval checks: 60 seconds.
- Unknown members in claims, purchases, approvals and receipts are preserved
  when hashing (canonical JSON covers every member). Implementations MUST NOT
  silently strip members before signing or hashing.

## 3. Canonical JSON

Deterministic bytes for hashing:

1. Object keys are sorted by UTF-16 code units (JavaScript `Array.prototype.sort`
   default). Nested objects sort at every level.
2. No whitespace. Strings use standard JSON escaping. UTF-8 output.
3. Members whose value is `undefined` MUST be omitted. `null` is kept.
4. Numbers MUST be safe integers. `-0` serialises as `0`. No exponent form.
5. Arrays keep their order. Non-plain objects (Date, class instances, functions,
   symbols, BigInt) MUST be rejected.

Example: `{"b":1,"a":[2,{"z":null,"c":"x"}]}` becomes
`{"a":[2,{"c":"x","z":null}],"b":1}`.

This is a deliberately narrow canonical form. It is not RFC 8785; it rejects
every value whose RFC 8785 form could differ between implementations.

## 4. Hashes and key identifiers

- `H(x)` = `"sha256:"` followed by base64url (no padding) of SHA-256 over the
  canonical bytes of `x` (or over the raw bytes named by the context).
- Key id: `"ms_key_"` followed by base64url of SHA-256 over the
  SubjectPublicKeyInfo DER encoding of an Ed25519 public key.
- Keys are JWK objects: public `{ "kty": "OKP", "crv": "Ed25519", "x": ... }`;
  private adds `"d"`. `x` and `d` are base64url of 32 bytes.

## 5. Signed envelope (`+jws` types)

A token is `base64url(header) "." base64url(canonical(payload)) "." base64url(signature)`.

Header members: `alg` MUST be `"EdDSA"`; `typ` MUST be one of:

| typ | Payload `typ` | Signer |
| --- | --- | --- |
| `ms.mandate+jws` | `mandate` | Principal (`issuer.key`) |
| `ms.approval+jws` | `approval` | Principal (`approver.key`, same key as issuer) |
| `ms.receipt+jws` | `receipt` | Agent (`agent.key`) |

`kid` MUST equal the key id of the key that verifies the signature. The
signature is Ed25519 over the ASCII bytes of `header "." payload` and is
base64url encoded (64 bytes). Payloads carry `v: "ms/1"` and the matching `typ`.

Verification order: parse, `alg`, expected `typ`, key availability, key validity,
`kid`, signature. A verifier MUST reject the token if any step fails. Verifiers
MUST resolve the key from the caller's trust data when they have it, otherwise
from the embedded key for that token type (section 6–8).

## 6. Mandate

A mandate is a signed envelope of type `ms.mandate+jws` with payload:

| Field | Required | Rule |
| --- | --- | --- |
| `v` | yes | `"ms/1"` |
| `typ` | yes | `"mandate"` |
| `id` | yes | string, at least 3 characters |
| `issuer.id` | yes | non-empty string; the principal |
| `issuer.key` | yes | valid Ed25519 public JWK; MUST verify the signature |
| `agent.id`, `agent.operator` | yes | non-empty strings |
| `agent.key` | no | Ed25519 public JWK; if present, agent receipts MUST be signed by this key |
| `currency` | yes | `^[A-Z]{3}$` |
| `max_amount_per_txn` | yes | integer > 0 |
| `max_amount_total` | no | integer > 0; lifetime cap across this mandate |
| `max_transactions` | no | integer ≥ 1 |
| `approval_over_amount` | no | integer ≥ 0; purchases strictly above it need approval |
| `requires_human_approval` | no | boolean; true requires approval for every purchase |
| `one_time` | no | boolean; if true, `max_transactions` MUST NOT exceed 1; when omitted the evaluator applies a limit of 1 transaction |
| `merchant.allow` | yes | non-empty array of host patterns |
| `merchant.deny` | no | array of host patterns; a deny match wins over any allow match |
| `categories.allow`, `categories.deny` | no | arrays of non-empty strings; compared case-insensitively |
| `items.allow` | no | non-empty array of `{sku?, gtin?, name?, max_qty?, max_unit_amount?}`; each entry needs sku, gtin or name |
| `items.require_match` | no | boolean, default true; if false, non-matching items are allowed but matching items keep their caps |
| `valid_from`, `valid_until` | yes | date-time strings; `valid_until` MUST be after `valid_from` |
| `created_at` | no | date-time string |
| `nonce` | no | opaque string, preserved |

Host pattern rules:

- A bare entry `shop.example` matches `shop.example` and every subdomain.
- `*.example.com` matches subdomains of `example.com`, not `example.com` itself.
- Matching is by complete DNS labels after lowercasing. `evilshop.example`,
  `shop.example.evil.com` and `not-shop.example` do not match `shop.example`.
- Malformed patterns (scheme, path, port, whitespace, uppercase) make the
  mandate malformed.

Validity window: with `now` and skew `s` (default 60 s), the mandate is not yet
valid if `now + s < valid_from` and expired if `now - s > valid_until`.
`valid_from >= valid_until` is invalid.

Mandate hash: `H(payload)` over the exact verified payload.

## 7. Purchase record

A purchase is an unsigned JSON object describing what the merchant charged:

| Field | Required | Rule |
| --- | --- | --- |
| `purchase_id` | yes | non-empty string; unique per merchant order |
| `merchant.host` | yes | bare lowercase hostname |
| `merchant.name` | no | non-empty string |
| `currency` | yes | `^[A-Z]{3}$` |
| `amount` | yes | integer > 0 |
| `created_at` | yes | date-time string |
| `items` | no | non-empty array; when present, `sum(qty * unit_amount)` MUST equal `amount` |
| `items[].qty` | yes | integer ≥ 1 |
| `items[].unit_amount` | yes | integer ≥ 0 |
| `items[].sku`, `.gtin`, `.name`, `.category` | no | non-empty strings when present; at least one of sku, gtin, name is required |
| `agent` | no | `{id, operator?}`; if present, id MUST equal the mandate agent id and operator (when given) MUST equal the mandate operator |

Purchase hash: `H(purchase)` over the exact record.

Item matching against `items.allow`: the first matching entry is used. If the
entry has `sku`, compare sku case-insensitively. Else if it has `gtin`, compare
exactly. Else compare `name` after trimming, collapsing whitespace and
lowercasing. `max_qty` caps the summed quantity of matching lines for that
entry. `max_unit_amount` caps each matching line's unit amount.

## 8. Approval and agent receipt

### 8.1 Approval (`ms.approval+jws`)

Payload: `v`, `typ: "approval"`, `id`, `mandate_id`, `mandate_hash`,
`purchase_hash`, `approver: {id, key}`, `decision`, `decided_at`.

An approval is valid only if all hold:

1. Envelope verifies with `typ` `ms.approval+jws`; payload `v` and `typ` match.
2. `decision` is `"approve"`.
3. `mandate_id`, `mandate_hash` and `purchase_hash` equal the evaluated mandate
   and purchase (binding).
4. `approver.id` equals the mandate `issuer.id` and `approver.key` has the same
   key id as `issuer.key` (the principal signs again).
5. `decided_at` is a date-time inside the mandate window, with skew.
6. `decided_at` is not later than `created_at` of the purchase, with skew.

An approval is required when `requires_human_approval` is true or `amount >
approval_over_amount`. If required and no valid approval is supplied, the
pre-flight decision is `HUMAN_APPROVAL_REQUIRED`. A supplied approval when no
approval is required is ignored and recorded as `present` with `valid: null`.

### 8.2 Agent receipt (`ms.receipt+jws`)

Payload: `v`, `typ: "receipt"`, `id`, `mandate_id`, `mandate_hash`,
`purchase_hash`, `agent: {id, operator, key}`, `action`, `at`.

A receipt is valid only if the envelope verifies with `typ` `ms.receipt+jws`,
its ids and hashes equal the mandate and purchase, its `agent.id` and
`agent.operator` equal the mandate values, and when the mandate pins
`agent.key`, the receipt key id equals it. Receipts are optional. A receipt
that is supplied but invalid is an integrity finding.

### 8.3 Prior authorised ledger

`prior_authorized` is an array of `{purchase_id?, amount, currency, at?}` for
charges already authorised under the same mandate. A supplied value that is
not an array is an integrity failure (`PRIOR_AUTHORIZED_MALFORMED`), as is any
entry that lacks the mandate currency or a positive integer amount, or a total
that leaves the safe integer range. Either case yields `INSUFFICIENT_EVIDENCE`.
A prior entry with the same `purchase_id` as the purchase is a hard failure
(`DUPLICATE_PURCHASE`).

## 9. Evaluation

Inputs: `mandateJws`, `purchase`, optional `approvalJws`, optional
`agentReceiptJws`, optional `priorAuthorized`, `now`, `clockSkewSeconds`.

Checks, in order. Findings carry a code, a severity and rule ids.

1. **Mandate** — envelope, signature, structure and window. Hard failures:
   `MANDATE_MISSING`, `MANDATE_MALFORMED`, `MANDATE_SIGNATURE_INVALID`,
   `MANDATE_NOT_YET_VALID`, `MANDATE_EXPIRED`, `MANDATE_VALIDITY_INVERTED`.
2. **Purchase structure** — `PURCHASE_MALFORMED` or `PURCHASE_TOTAL_MISMATCH`
   (integrity). If not valid, stop and return `INSUFFICIENT_EVIDENCE`.
3. **Agent receipt**, if supplied — failures are integrity
   (`AGENT_RECEIPT_INVALID`).
4. **Currency** — mismatch is hard (`CURRENCY_MISMATCH`).
5. **Agent identity** — mismatch is hard (`AGENT_MISMATCH`).
6. **Merchant** — deny wins (`MERCHANT_DENIED`), then allow
   (`MERCHANT_NOT_ALLOWED`), both hard.
7. **Categories** — denied (`CATEGORY_DENIED`), not allowed
   (`CATEGORY_NOT_ALLOWED`), or missing when an allow list exists
   (`ITEM_CATEGORY_MISSING`, `ITEMS_MISSING`). All hard.
8. **Item list** — `ITEM_NOT_ALLOWED` (only when `require_match` is not false),
   `ITEM_QTY_EXCEEDS`, `ITEM_UNIT_AMOUNT_EXCEEDS`, `ITEMS_MISSING`. All hard.
9. **Prior ledger and caps** — a non-array ledger, malformed entries or an
   unsafe total are integrity; duplicate purchase and `TXN_COUNT_EXCEEDED` are
   hard. `one_time: true` is evaluated as a transaction limit of 1. Otherwise
   `remaining = max(0, max_amount_total - spent_before)` (unbounded if no
   total cap exists) and `cap = min(max_amount_per_txn, remaining)`. Amounts
   above `max_amount_per_txn` add a limit finding `AMOUNT_EXCEEDS_PER_TXN`;
   amounts above `remaining` add `AMOUNT_EXCEEDS_TOTAL`.
10. **Approval** — section 8.1. Missing or invalid approval adds approval
    findings (`HUMAN_APPROVAL_REQUIRED`, `APPROVAL_DECLINED`,
    `APPROVAL_MISMATCH`, `APPROVAL_SIGNATURE_INVALID`, `APPROVAL_AFTER_PURCHASE`,
    `APPROVAL_OUTSIDE_WINDOW`, `APPROVAL_MALFORMED`).

Severities: `integrity`, `hard`, `approval`, `limit`.

Decision precedence (first match wins):

1. Any `integrity` finding → `INSUFFICIENT_EVIDENCE`; `authorized_amount` and
   `excess_amount` are `null`.
2. Mandate invalid/missing, or any `hard` finding → `OUTSIDE_MANDATE`;
   `authorized_amount = 0`, `excess_amount = amount`.
3. Approval required and not valid → `HUMAN_APPROVAL_REQUIRED`;
   `authorized_amount = 0`, `excess_amount = amount`.
4. One or more `limit` findings and `cap < amount`: if `cap > 0` →
   `PARTIAL_EXCESS` with `authorized_amount = cap`, `excess_amount = amount - cap`;
   if `cap = 0` → `OUTSIDE_MANDATE`, `authorized_amount = 0`, `excess_amount = amount`.
5. Otherwise → `WITHIN_MANDATE`; `authorized_amount = amount`, `excess_amount = 0`.

A valid approval never overrides a cap or any hard rule. `clockSkewSeconds`
must be a finite number; a non-finite value falls back to the default 60
seconds and never disables a window check. Invalid `now` values are rejected:
the library throws and the HTTP API returns `400`.

Output is a `scope_evaluation` object: `v`, `kind`, `policy_version`,
`evaluated_at`, `mandate_id`, `mandate_hash`, `purchase_id`, `purchase_hash`,
`decision`, `authorized_amount`, `excess_amount`, `currency`, `approval`,
`usage`, `checks`, `findings`, `rules_cited`. The evaluation MUST be a
deterministic function of its inputs and `now`.

## 10. Evidence bundle and seal

A bundle (`v: "ms.evidence/1"`) has `created_at`, `mandate_jws`, `purchase`,
and optional `approval_jws`, `agent_receipt_jws`, `prior_authorized`,
`timeline`, `meta`, plus `seal`.

`seal` = `{ "alg": "sha256", "bundle_hash": H(bundle without seal), "sealed_at": ... }`.
`bundle_hash` covers every member except `seal`, including `v` and `created_at`.
Sealing again replaces any previous seal. Any byte change in the covered
members changes the hash. A review of a bundle whose seal does not verify MUST
return `HUMAN_REVIEW` with `BUNDLE_SEAL_INVALID` and no evaluation.

## 11. Dispute determination (MS-POLICY-1)

`reviewDispute({ bundle, now })` returns a `dispute_determination`:

| Field | Meaning |
| --- | --- |
| `determination_id` | `ms_det_` + 16 random bytes base64url |
| `policy_version` | `MS-POLICY-1` |
| `bundle_hash` | from the verified seal, or null for an unsealed bundle |
| `mandate_id`, `mandate_hash`, `purchase_id`, `purchase_hash` | copied from the evaluation |
| `outcome` | `PRINCIPAL_BEARS`, `MERCHANT_BEARS`, `SPLIT`, `HUMAN_REVIEW` |
| `disputed_amount` | purchase amount, or null |
| `principal_amount`, `merchant_amount` | allocation, or null for `HUMAN_REVIEW` |
| `currency` | mandate currency |
| `reasons` | unique finding codes with severity, message and rule ids |
| `summary` | one deterministic sentence |
| `evaluation` | the full scope evaluation, or null |
| `disclaimer` | fixed legal notice |

Mapping:

| Evaluation decision | Outcome | Principal bears | Merchant bears |
| --- | --- | --- | --- |
| `WITHIN_MANDATE` | `PRINCIPAL_BEARS` | amount | 0 |
| `PARTIAL_EXCESS` | `SPLIT` | authorized cap | excess |
| `OUTSIDE_MANDATE` | `MERCHANT_BEARS` | 0 | amount |
| `HUMAN_APPROVAL_REQUIRED` | `MERCHANT_BEARS` | 0 | amount |
| `INSUFFICIENT_EVIDENCE` | `HUMAN_REVIEW` | null | null |

Policy rules:

- **MS-RULE-1 Signed authority.** Authority is proven by a valid signed mandate.
  Agent claims, tool responses and model output are never proof of authorization.
- **MS-RULE-2 Inside the mandate.** The principal bears the amount; the merchant
  may contest with the mandate and evidence.
- **MS-RULE-3 Outside the mandate.** The merchant bears the amount.
- **MS-RULE-4 Split at the cap.** The principal bears the capped part; the
  merchant bears the excess.
- **MS-RULE-5 Human approval threshold.** Without a valid approval bound to the
  mandate and the purchase, the merchant bears the amount. Before payment the
  state is `HUMAN_APPROVAL_REQUIRED`.
- **MS-RULE-6 Incomplete or tampered evidence.** Human review.

MS-POLICY-1 applies one rule set in every jurisdiction. `region` is an
anonymised precedent fact only and never changes the allocation. The policy
chooses no law; card-network rules, merchant terms and applicable law prevail.
All amounts are integer minor units. The policy performs no rounding and no
currency conversion; a split is exact integer subtraction (`authorized + excess
= amount`).

## 12. Precedent record

`createPrecedent(determination, {category, region, channel, notes})` produces
an anonymized `precedent`:

`v`, `kind: "precedent"`, `precedent_id` (`ms_prec_` + 16 random bytes
base64url), `published_at`, `policy_version`, `outcome`, `decision`,
`disputed_amount`, `principal_amount`, `merchant_amount`, `currency`,
`approval_required`, `approval_valid`, `reason_codes` (sorted, unique),
`rules_cited` (sorted, unique), `facts: {category, region, channel}`, optional
trimmed `notes`, and `summary`.

A precedent MUST NOT contain mandate ids, purchase ids, merchant hosts, keys,
signatures, mandate hashes, purchase hashes, bundle hashes or the full
evaluation. `createPrecedent` and `RegisterStore.append` MUST enforce this,
not just omit fields: they reject unknown record members, non-string or
over-long facts and notes, control characters and newlines, and text that
contains an identifier (`ms_mand_`, `ms_det_`, `ms_prec_`, `ms_appr_`,
`ms_rcpt_`, `ms_key_`), a dotted host-like token, a JWS, a long base64url key,
`sha256:` or a URL. Reason codes and rules must be code or rule ids only;
outcomes, decisions, amounts, currency and approval flags must be valid policy
values. The register validates every record on append and on read, and fails
closed on an unsafe or corrupt line.

## 13. HTTP API profile

Informative profile implemented by `src/server.js`:

- `GET /health`, `GET /.well-known/mandatescope.json`, `GET /v1/policy`,
  `GET /v1/pricing`, `GET /v1/keys`
- `POST /v1/verify` — `{jws, typ?}` → envelope result
- `POST /v1/evaluate` — `{mandate_jws, purchase, approval_jws?, agent_receipt_jws?, prior_authorized?, now?}`
- `POST /v1/bundles` — same inputs → sealed bundle
- `POST /v1/disputes/review` — `{bundle, now?, publish_precedent?, precedent?}`
- `GET /v1/precedents[?outcome=&code=&limit=]`, `GET /v1/precedents/:id`
- `POST /v1/precedents` — `{determination, precedent?}` (team API key)

Paid route authentication, in order:

1. `Authorization: Bearer <key>` matching a configured team key.
2. x402 v2 `exact` payment: `X-PAYMENT` or `PAYMENT-SIGNATURE` header carries
   base64 JSON `{x402Version: 2, scheme: "exact", network, payload}`. On a
   missing or invalid payment the server answers `402` with a
   `PAYMENT-REQUIRED` header containing base64 JSON with `accepts[0]` =
   `{scheme, network, amount, asset, payTo, maxTimeoutSeconds, extra}`.
   The facilitator receives `POST /verify` and, only after a valid review,
   `POST /settle`, each with `{x402Version, paymentPayload, paymentRequirements}`.
   The settle result is returned base64 JSON in `PAYMENT-RESPONSE` and
   `X-PAYMENT-RESPONSE`. No work is delivered when verification fails; no
   determination is returned when settlement fails.
3. If neither is configured, the answer is `402` with `error: "payment_required"`.

Optional `STRIPE_PAYMENT_LINK` is shown in `/v1/pricing` and 402 bodies and in
a `Link: rel="payment"` header. Body limit: 1,000,000 bytes. Oversized bodies
get `413`; invalid JSON gets `400`.

## 14. Conformance

`conformance/vectors.json` (`v: "ms.conformance/1"`) holds deterministic
signed mandates and nine vectors covering `WITHIN_MANDATE`,
`PARTIAL_EXCESS` (per-transaction and remaining total),
`OUTSIDE_MANDATE` (denied merchant, expired mandate),
`HUMAN_APPROVAL_REQUIRED` (missing approval, approval bound to another
purchase), `INSUFFICIENT_EVIDENCE` and the valid-approval case, with expected
evaluation and review results.

The principal and agent keys are derived from fixed 32-byte seeds (0x07, 0x0b).
They are public test keys. Never use them for real mandates. The generator
`scripts/make-vectors.mjs` recomputes every expected value from the engine and
refuses to print a vector that disagrees.

## 15. Security considerations

- **Embedded keys prove possession only.** A mandate proves that whoever holds
  the issuer key authorised the scope. Key custody, revocation and identity
  attestation are deployment concerns. Key selection is bound to the token
  type: a mandate verifies with `issuer.key`, an approval with `approver.key`
  and a receipt with `agent.key`. Extra key members in a payload MUST NOT
  select another key. An approval must be signed by the principal key pinned
  in the mandate.
- **Encoding.** Base64url parts MUST be canonical (no padding, no non-zero
  trailing bits). Re-encoding a signature with different unused bits is
  rejected.
- **Replay.** A purchase id already in `prior_authorized` is rejected. Mandates
  without a total cap or transaction limit permit unlimited spend up to the
  per-transaction cap; issuers SHOULD set `max_amount_total`, `max_transactions`
  and a short validity window, or `one_time: true`. The server is stateless:
  x402 payment replay protection is delegated to the facilitator's `verify` and
  `settle` steps, as in x402 v2. Confirm single-use authorization enforcement
  before opening the paid route.
- **Approval freshness.** Approvals bind one mandate and one purchase and must
  not postdate the purchase (beyond skew).
- **Canonicalisation.** Never sign or hash JSON produced by a different
  canonicaliser for these structures. Floats are rejected to avoid
  cross-language disagreement.
- **Availability.** The evaluator is CPU-light. Servers limit body size; they
  MUST NOT log secrets from bundles. Precedent publishing is authenticated.
- **No model.** Determinism is the point: an LLM in the decision path would
  make verdicts unrepeatable and explainable only after the fact.
- **Determinations are not signed.** `reviewDispute` returns plain JSON. The
  optional evaluator key is published at `GET /v1/keys` for identification
  only; it does not sign determinations in v1. A party that needs a signed
  receipt can hash or sign the returned object with its own key.

## 16. Normative references and sources

- Anthemis, *Agentic Commerce: Demand Has Been Proven, Execution Has Not*, 2026-12-09.
- SUERF Policy Brief No. 1635, *Know Your Agent: Accountability for payments made by AI agents*, 2026-12-10.
- Agent Payments Protocol (AP2) v0.2, Dispute Evidence section, https://ap2-protocol.org/ap2/specification (verification only; dispute details outside scope; no liability table in v0.2).
- Agentic Commerce Protocol specification (2026-04-17): settlement, refunds and chargebacks stay with merchant and PSP; `Order.adjustments[].type="dispute"` is a status.
- ACP issue #303 (2026-09-09, updated 2026-12-15) and PR #316 (open, proposal awaiting sponsor): *SEP: Dispute Resolution Extension for Agent-Initiated Transactions (ATDRP)*.
- Mastercard Verifiable Intent v0.1-draft (2026-02-18), security model, https://verifiableintent.dev/spec/security-model: dispute choreography excluded.
- x402 specification v2.0 (2025-12-09), https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md: payment requirements and facilitator verify/settle only; client-side budget management out of scope.
- IETF `draft-craig-oauth-rar-payment-mandates-00` (2026-11-17, individual draft, not endorsed by IETF): payment mandates and receipts; no liability rule.
- TruceHQ Agent Dispute Protocol v0.1, https://trucehq.com/protocol: non-binding mediation. People's Court, https://peoplescourt.ai/agents: binding AI arbitration. Mandata Mandate Format, https://mandataformat.dev/: signed mandate bounds and gate.
- Visa Core Rules 4.1.23.10 (edition of 24 October 2026), as reported by BotRepel, 2026-12-07 (secondary).
- Forter Intelligence, *Agentic commerce statistics, live*, updated 2026-12-15.
- Quinn Emanuel, *When AI Agents Do the Transaction*, 2026-10-26.

URLs and notes for each source are returned by `GET /v1/policy` and listed in
`plans/PRODUCT-LAW-01.md`.
