#!/usr/bin/env node
// Generate deterministic MandateScope conformance vectors.
// The Ed25519 keys below are derived from fixed 32-byte seeds (0x07, 0x0b, 0x0d).
// They are public test keys. Never use them for real mandates.
//
// Usage:
//   node scripts/make-vectors.mjs            # print JSON to stdout
//   node scripts/make-vectors.mjs --write    # write conformance/vectors.json

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVAL_TYP,
  POLICY_VERSION,
  createBundleDraft,
  createMandate,
  evaluatePurchase,
  hashPurchase,
  keyIdFromPublicJwk,
  reviewDispute,
  signEnvelope,
} from '../src/index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const NOW = '2026-12-17T12:00:00.000Z';
const FROM = '2026-12-17T00:00:00.000Z';
const UNTIL = '2026-12-18T00:00:00.000Z';
const EXPIRED_NOW = '2026-12-18T00:10:00.000Z';
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

function keyFromSeed(byte) {
  const seed = Buffer.alloc(32, byte);
  const privateKey = crypto.createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const jwk = privateKey.export({ format: 'jwk' });
  return {
    privateJwk: { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d },
    publicJwk: { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
  };
}

const principal = keyFromSeed(0x07);
const agent = keyFromSeed(0x0b);
principal.kid = keyIdFromPublicJwk(principal.publicJwk);
agent.kid = keyIdFromPublicJwk(agent.publicJwk);

function baseClaims(id, extra = {}) {
  return {
    id,
    issuer: { id: 'principal:vector-buyer' },
    agent: { id: 'agent:vector-shopper', operator: 'vectors.example', key: agent.publicJwk },
    merchant: { allow: ['shop.example', '*.demo-shop.example'], deny: ['refunds.demo-shop.example'] },
    categories: { allow: ['footwear'], deny: ['gift-cards'] },
    items: { allow: [{ sku: 'RUN-10', name: 'Running shoes size 10', max_qty: 5, max_unit_amount: 50000 }] },
    currency: 'EUR',
    max_amount_per_txn: 10000,
    max_amount_total: 20000,
    max_transactions: 3,
    valid_from: FROM,
    valid_until: UNTIL,
    created_at: NOW,
    ...extra,
  };
}

const baseMandate = createMandate(baseClaims('ms_mand_CONF_BASE'), { privateJwk: principal.privateJwk });
const approvalMandate = createMandate(
  baseClaims('ms_mand_CONF_APPROVAL', { approval_over_amount: 8000 }),
  { privateJwk: principal.privateJwk },
);

function purchase(id, amount, overrides = {}) {
  return {
    purchase_id: id,
    merchant: { host: 'shop.example', name: 'Example Shop' },
    currency: 'EUR',
    amount,
    items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: amount, category: 'footwear' }],
    created_at: NOW,
    agent: { id: 'agent:vector-shopper', operator: 'vectors.example' },
    ...overrides,
  };
}

function approvalFor(mandate, deal, id) {
  const payload = {
    v: 'ms/1',
    typ: 'approval',
    id,
    mandate_id: mandate.claims.id,
    mandate_hash: mandate.mandate_hash,
    purchase_hash: hashPurchase(deal),
    approver: { id: mandate.claims.issuer.id, key: principal.publicJwk },
    decision: 'approve',
    decided_at: NOW,
  };
  return signEnvelope(payload, { privateJwk: principal.privateJwk, typ: APPROVAL_TYP }).token;
}

const pWithin = purchase('conf_ord_within', 7400);
const pPerTxn = purchase('conf_ord_per_txn', 12000);
const pRemaining = purchase('conf_ord_remaining', 8000);
const pDenied = purchase('conf_ord_denied', 2000, { merchant: { host: 'refunds.demo-shop.example', name: 'Refund Desk' } });
const pApproval = purchase('conf_ord_approval', 9400);
const pOther = purchase('conf_ord_other', 9400);
const pInconsistent = purchase('conf_ord_inconsistent', 7400, {
  items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7000, category: 'footwear' }],
});
const pExpired = purchase('conf_ord_expired', 7400, { created_at: '2026-12-18T00:09:00.000Z' });

const vectors = [
  {
    id: 'within_mandate',
    description: 'Every bound passes: per-transaction cap, total cap, merchant, category, item and no approval threshold.',
    mandate: 'base',
    purchase: pWithin,
    expected: {
      decision: 'WITHIN_MANDATE',
      outcome: 'PRINCIPAL_BEARS',
      authorized_amount: 7400,
      excess_amount: 0,
      principal_amount: 7400,
      merchant_amount: 0,
      reasons_includes: [],
    },
  },
  {
    id: 'above_per_transaction_cap',
    description: 'Amount above max_amount_per_txn is split at the cap.',
    mandate: 'base',
    purchase: pPerTxn,
    expected: {
      decision: 'PARTIAL_EXCESS',
      outcome: 'SPLIT',
      authorized_amount: 10000,
      excess_amount: 2000,
      principal_amount: 10000,
      merchant_amount: 2000,
      reasons_includes: ['AMOUNT_EXCEEDS_PER_TXN'],
    },
  },
  {
    id: 'above_remaining_total_cap',
    description: 'Amount above the remaining total cap is split at the remaining total.',
    mandate: 'base',
    purchase: pRemaining,
    prior_authorized: [{ purchase_id: 'conf_prior_1', amount: 15000, currency: 'EUR', at: NOW }],
    expected: {
      decision: 'PARTIAL_EXCESS',
      outcome: 'SPLIT',
      authorized_amount: 5000,
      excess_amount: 3000,
      principal_amount: 5000,
      merchant_amount: 3000,
      reasons_includes: ['AMOUNT_EXCEEDS_TOTAL'],
    },
  },
  {
    id: 'merchant_denied',
    description: 'A merchant host that matches the wildcard allow list but also the deny list is denied.',
    mandate: 'base',
    purchase: pDenied,
    expected: {
      decision: 'OUTSIDE_MANDATE',
      outcome: 'MERCHANT_BEARS',
      authorized_amount: 0,
      excess_amount: 2000,
      principal_amount: 0,
      merchant_amount: 2000,
      reasons_includes: ['MERCHANT_DENIED'],
    },
  },
  {
    id: 'approval_required_missing',
    description: 'Amount above approval_over_amount with no signed approval is not authorized.',
    mandate: 'approval',
    purchase: pApproval,
    expected: {
      decision: 'HUMAN_APPROVAL_REQUIRED',
      outcome: 'MERCHANT_BEARS',
      authorized_amount: 0,
      excess_amount: 9400,
      principal_amount: 0,
      merchant_amount: 9400,
      reasons_includes: ['HUMAN_APPROVAL_REQUIRED'],
    },
  },
  {
    id: 'approval_valid',
    description: 'A principal-signed approval bound to this mandate and purchase unlocks the threshold.',
    mandate: 'approval',
    purchase: pApproval,
    approval_jws: approvalFor(approvalMandate, pApproval, 'ms_appr_CONF_VALID'),
    expected: {
      decision: 'WITHIN_MANDATE',
      outcome: 'PRINCIPAL_BEARS',
      authorized_amount: 9400,
      excess_amount: 0,
      principal_amount: 9400,
      merchant_amount: 0,
      reasons_includes: [],
    },
  },
  {
    id: 'approval_bound_to_other_purchase',
    description: 'A valid approval for a different purchase does not cover this purchase.',
    mandate: 'approval',
    purchase: pApproval,
    approval_jws: approvalFor(approvalMandate, pOther, 'ms_appr_CONF_OTHER'),
    expected: {
      decision: 'HUMAN_APPROVAL_REQUIRED',
      outcome: 'MERCHANT_BEARS',
      authorized_amount: 0,
      excess_amount: 9400,
      principal_amount: 0,
      merchant_amount: 9400,
      reasons_includes: ['APPROVAL_MISMATCH'],
    },
  },
  {
    id: 'mandate_expired',
    description: 'A mandate evaluated after valid_until plus the 60 second skew is expired.',
    mandate: 'base',
    purchase: pExpired,
    now: EXPIRED_NOW,
    expected: {
      decision: 'OUTSIDE_MANDATE',
      outcome: 'MERCHANT_BEARS',
      authorized_amount: 0,
      excess_amount: 7400,
      principal_amount: 0,
      merchant_amount: 7400,
      reasons_includes: ['MANDATE_EXPIRED'],
    },
  },
  {
    id: 'inconsistent_purchase_total',
    description: 'Item lines that do not add up to amount go to human review, never to a guess.',
    mandate: 'base',
    purchase: pInconsistent,
    expected: {
      decision: 'INSUFFICIENT_EVIDENCE',
      outcome: 'HUMAN_REVIEW',
      authorized_amount: null,
      excess_amount: null,
      principal_amount: null,
      merchant_amount: null,
      reasons_includes: ['PURCHASE_TOTAL_MISMATCH'],
    },
  },
];

// Self-check every vector before printing it.
for (const vector of vectors) {
  const mandateJws = vector.mandate === 'base' ? baseMandate.jws : approvalMandate.jws;
  const now = vector.now ?? NOW;
  const evaluation = evaluatePurchase({
    mandateJws,
    purchase: vector.purchase,
    approvalJws: vector.approval_jws,
    priorAuthorized: vector.prior_authorized ?? [],
    now,
  });
  const determination = reviewDispute({
    bundle: createBundleDraft({
      mandate_jws: mandateJws,
      purchase: vector.purchase,
      ...(vector.approval_jws ? { approval_jws: vector.approval_jws } : {}),
      ...(vector.prior_authorized ? { prior_authorized: vector.prior_authorized } : {}),
    }, { created_at: NOW }),
    now,
  });
  const codes = evaluation.findings.map((finding) => finding.code);
  const expected = vector.expected;
  const problems = [];
  if (evaluation.decision !== expected.decision) problems.push(`decision ${evaluation.decision}`);
  if (evaluation.authorized_amount !== expected.authorized_amount) problems.push(`authorized ${evaluation.authorized_amount}`);
  if (evaluation.excess_amount !== expected.excess_amount) problems.push(`excess ${evaluation.excess_amount}`);
  if (determination.outcome !== expected.outcome) problems.push(`outcome ${determination.outcome}`);
  if (determination.principal_amount !== expected.principal_amount) problems.push(`principal ${determination.principal_amount}`);
  if (determination.merchant_amount !== expected.merchant_amount) problems.push(`merchant ${determination.merchant_amount}`);
  for (const code of expected.reasons_includes) {
    if (!codes.includes(code)) problems.push(`missing finding ${code}`);
  }
  if (problems.length > 0) {
    throw new Error(`Vector ${vector.id} disagrees with the engine: ${problems.join(', ')}`);
  }
}

const output = {
  v: 'ms.conformance/1',
  policy_version: POLICY_VERSION,
  description: 'Deterministic MandateScope conformance vectors: signed mandates, purchases and expected verdicts.',
  note: 'Test keys derive from fixed 32-byte seeds (0x07, 0x0b). Never use these keys for real mandates.',
  created_at: NOW,
  keys: {
    principal: { kid: principal.kid, publicJwk: principal.publicJwk },
    agent: { kid: agent.kid, publicJwk: agent.publicJwk },
  },
  mandates: {
    base: baseMandate.jws,
    approval: approvalMandate.jws,
  },
  vectors,
};

const text = JSON.stringify(output, null, 2) + '\n';
if (process.argv.includes('--write')) {
  const target = path.join(root, 'conformance', 'vectors.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, 'utf8');
  process.stdout.write(`Wrote ${output.vectors.length} vectors to ${target}\n`);
} else {
  process.stdout.write(text);
}
