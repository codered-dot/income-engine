import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createBundleDraft, sealBundle, verifyBundleSeal } from '../src/bundle.js';
import { createAgentReceipt, createApproval } from '../src/evidence.js';
import { reviewDispute } from '../src/dispute.js';
import { createPrecedent, RegisterStore } from '../src/precedent.js';
import { DISCLAIMER, POLICY_VERSION } from '../src/citations.js';
import { T0, buy, priorOf, setup, tamperPayload } from './helpers.mjs';

function sealedBundle(s, purchase, extra = {}) {
  const draft = createBundleDraft({ mandate_jws: s.jws, purchase, ...extra }, { created_at: T0 });
  return sealBundle(draft, { sealed_at: T0 });
}

test('bundle seal is deterministic, ignores a previous seal and detects any change', () => {
  const s = setup();
  const purchase = buy(7400);
  const draft = createBundleDraft({ mandate_jws: s.jws, purchase }, { created_at: T0 });
  const first = sealBundle(draft, { sealed_at: T0 });
  const second = sealBundle(first, { sealed_at: T0 });
  assert.equal(first.seal.alg, 'sha256');
  assert.match(first.seal.bundle_hash, /^sha256:[A-Za-z0-9_-]+$/);
  assert.deepEqual(first, second);
  assert.deepEqual(verifyBundleSeal(first), { valid: true, bundle_hash: first.seal.bundle_hash });

  const tampered = structuredClone(first);
  tampered.purchase.amount = 1;
  const bad = verifyBundleSeal(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.error, 'hash_mismatch');

  assert.equal(verifyBundleSeal({ ...first, seal: undefined }).error, 'missing_seal');
  assert.equal(verifyBundleSeal(null).error, 'malformed');
  assert.equal(verifyBundleSeal({ v: 'ms.evidence/2', seal: { alg: 'sha256', bundle_hash: 'x' } }).error, 'unsupported_version');
});

test('bundle draft keeps optional members only when supplied', () => {
  const s = setup();
  const draft = createBundleDraft({ mandate_jws: s.jws, purchase: buy(7400) }, { created_at: T0 });
  assert.equal(draft.v, 'ms.evidence/1');
  assert.equal(draft.created_at, T0);
  assert.equal('approval_jws' in draft, false);
  assert.equal('prior_authorized' in draft, false);
  assert.throws(() => createBundleDraft(null), /needs an object/);
  assert.throws(() => sealBundle([]), /needs an object/);
});

test('review: a purchase inside the mandate puts the amount on the principal', () => {
  const s = setup();
  const bundle = sealedBundle(s, buy(7400));
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.kind, 'dispute_determination');
  assert.match(determination.determination_id, /^ms_det_/);
  assert.equal(determination.policy_version, POLICY_VERSION);
  assert.equal(determination.outcome, 'PRINCIPAL_BEARS');
  assert.equal(determination.decision, undefined);
  assert.equal(determination.disputed_amount, 7400);
  assert.equal(determination.principal_amount, 7400);
  assert.equal(determination.merchant_amount, 0);
  assert.equal(determination.currency, 'EUR');
  assert.equal(determination.bundle_hash, bundle.seal.bundle_hash);
  assert.equal(determination.mandate_hash, s.mandate_hash);
  assert.equal(determination.purchase_id, 'ord_1001');
  assert.equal(determination.evaluation.decision, 'WITHIN_MANDATE');
  assert.deepEqual(determination.reasons, []);
  assert.match(determination.summary, /inside the signed mandate/);
  assert.equal(determination.disclaimer, DISCLAIMER);
});

test('review: an unauthorized merchant puts the amount on the merchant', () => {
  const s = setup();
  const bundle = sealedBundle(s, buy(2500, { merchant: { host: 'other.example' } }));
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'MERCHANT_BEARS');
  assert.equal(determination.principal_amount, 0);
  assert.equal(determination.merchant_amount, 2500);
  assert.ok(determination.reasons.some((reason) => reason.code === 'MERCHANT_NOT_ALLOWED'));
  assert.match(determination.summary, /merchant bears/);
});

test('review: an amount above the remaining cap is split', () => {
  const s = setup({ approval_over_amount: undefined });
  const bundle = sealedBundle(s, buy(8000), { prior_authorized: [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }] });
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'SPLIT');
  assert.equal(determination.disputed_amount, 8000);
  assert.equal(determination.principal_amount, 5000);
  assert.equal(determination.merchant_amount, 3000);
  assert.deepEqual(determination.reasons.map((reason) => reason.code), ['AMOUNT_EXCEEDS_TOTAL']);
  assert.match(determination.summary, /excess of 3000 minor units/);
});

test('review: a missing approval above the threshold puts the amount on the merchant', () => {
  const s = setup();
  const bundle = sealedBundle(s, buy(9400));
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'MERCHANT_BEARS');
  assert.equal(determination.principal_amount, 0);
  assert.equal(determination.merchant_amount, 9400);
  assert.ok(determination.reasons.some((reason) => reason.code === 'HUMAN_APPROVAL_REQUIRED'));
});

test('review: a valid approval and agent receipt put the amount on the principal', () => {
  const s = setup();
  const purchase = buy(9400);
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const receipt = createAgentReceipt({ mandateJws: s.jws, purchase, at: T0 }, { privateJwk: s.agent.privateJwk, now: T0 });
  const bundle = sealedBundle(s, purchase, { approval_jws: approval.jws, agent_receipt_jws: receipt.jws });
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'PRINCIPAL_BEARS');
  assert.equal(determination.principal_amount, 9400);
  assert.equal(determination.merchant_amount, 0);
  assert.deepEqual(determination.reasons, []);
  assert.equal(determination.evaluation.approval.valid, true);
});

test('review: inconsistent evidence goes to human review, never to a guess', () => {
  const s = setup();
  const bundle = sealedBundle(s, buy(7400, {
    items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7000, category: 'footwear' }],
  }));
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'HUMAN_REVIEW');
  assert.equal(determination.principal_amount, null);
  assert.equal(determination.merchant_amount, null);
  assert.equal(determination.evaluation.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(determination.reasons.some((reason) => reason.code === 'PURCHASE_TOTAL_MISMATCH'));
  assert.match(determination.summary, /human must review/);
});

test('review: a broken seal stops the review with HUMAN_REVIEW', () => {
  const s = setup();
  const bundle = sealedBundle(s, buy(7400));
  bundle.purchase.amount = 1;
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'HUMAN_REVIEW');
  assert.equal(determination.evaluation, null);
  assert.equal(determination.principal_amount, null);
  assert.equal(determination.merchant_amount, null);
  assert.deepEqual(determination.reasons.map((reason) => reason.code), ['BUNDLE_SEAL_INVALID']);
});

test('review: a malformed bundle returns HUMAN_REVIEW and an unsealed bundle still works', () => {
  for (const bundle of [null, {}, [], { mandate_jws: 'x', purchase: {} }]) {
    const determination = reviewDispute({ bundle, now: T0 });
    assert.equal(determination.outcome, 'HUMAN_REVIEW');
  }
  const s = setup();
  const unsealed = createBundleDraft({ mandate_jws: s.jws, purchase: buy(7400) }, { created_at: T0 });
  const determination = reviewDispute({ bundle: unsealed, now: T0 });
  assert.equal(determination.outcome, 'PRINCIPAL_BEARS');
  assert.equal(determination.bundle_hash, null);
  assert.throws(() => reviewDispute({ bundle: unsealed, now: 'nope' }), /now must be an ISO date/);
});

test('review: a tampered agent receipt makes the evidence insufficient', () => {
  const s = setup();
  const purchase = buy(7400);
  const receipt = createAgentReceipt({ mandateJws: s.jws, purchase, at: T0 }, { privateJwk: s.agent.privateJwk, now: T0 });
  const bundle = sealedBundle(s, purchase, { agent_receipt_jws: tamperPayload(receipt.jws, (data) => { data.action = 'refund'; }) });
  const determination = reviewDispute({ bundle, now: T0 });
  assert.equal(determination.outcome, 'HUMAN_REVIEW');
  assert.ok(determination.reasons.some((reason) => reason.code === 'AGENT_RECEIPT_INVALID'));
});

test('precedent: anonymized records keep the outcome and drop every identifier', () => {
  const s = setup();
  const determination = reviewDispute({ bundle: sealedBundle(s, buy(9400)), now: T0 });
  const record = createPrecedent(determination, { category: 'footwear', region: 'EU', channel: 'acp', notes: '  first approval-threshold case  ' });
  assert.equal(record.kind, 'precedent');
  assert.match(record.precedent_id, /^ms_prec_/);
  assert.equal(record.outcome, 'MERCHANT_BEARS');
  assert.equal(record.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.equal(record.principal_amount, 0);
  assert.equal(record.merchant_amount, 9400);
  assert.equal(record.currency, 'EUR');
  assert.equal(record.approval_required, true);
  assert.equal(record.approval_valid, false);
  assert.deepEqual(record.reason_codes, ['HUMAN_APPROVAL_REQUIRED']);
  assert.deepEqual(record.rules_cited, ['MS-RULE-5']);
  assert.deepEqual(record.facts, { category: 'footwear', region: 'EU', channel: 'acp' });
  assert.equal(record.notes, 'first approval-threshold case');
  assert.match(record.summary, /Merchant bears 9400 minor units of EUR/);

  const serialized = JSON.stringify(record);
  for (const secret of ['ms_mand_TEST_0001', 'ord_1001', 'shop.example', s.mandate_hash, determination.purchase_hash, determination.bundle_hash, s.jws]) {
    assert.equal(serialized.includes(secret), false, `precedent leaked ${secret}`);
  }
  for (const key of ['mandate_id', 'purchase_id', 'mandate_hash', 'purchase_hash', 'bundle_hash', 'evaluation']) {
    assert.equal(key in record, false, `precedent has forbidden key ${key}`);
  }
  assert.equal('notes' in createPrecedent(determination, {}), false);
  assert.throws(() => createPrecedent({ kind: 'scope_evaluation' }), /needs a dispute_determination/);
});

test('precedent: split and human-review summaries carry their reasons', () => {
  const sLimit = setup({ approval_over_amount: undefined });
  const split = reviewDispute({
    bundle: sealedBundle(sLimit, buy(8000), { prior_authorized: [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }] }),
    now: T0,
  });
  const splitRecord = createPrecedent(split, {});
  assert.equal(splitRecord.outcome, 'SPLIT');
  assert.deepEqual(splitRecord.reason_codes, ['AMOUNT_EXCEEDS_TOTAL']);
  assert.deepEqual(splitRecord.rules_cited, ['MS-RULE-4']);
  assert.match(splitRecord.summary, /above the mandate cap/);

  const s = setup();
  const broken = sealedBundle(s, buy(7400));
  broken.purchase.amount = 1;
  const review = reviewDispute({ bundle: broken, now: T0 });
  const record = createPrecedent(review, {});
  assert.equal(record.outcome, 'HUMAN_REVIEW');
  assert.equal(record.decision, null);
  assert.deepEqual(record.reason_codes, ['BUNDLE_SEAL_INVALID']);
  assert.deepEqual(record.rules_cited, ['MS-RULE-6']);
  assert.match(record.summary, /Human review required/);
});

test('register store appends, filters and protects its own format', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mandatescope-store-'));
  try {
    const file = path.join(dir, 'nested', 'precedents.jsonl');
    const store = new RegisterStore(file);
    assert.deepEqual(store.list(), []);
    assert.equal(store.count(), 0);
    assert.equal(store.get('ms_prec_missing'), null);

    const s = setup();
    const inside = reviewDispute({ bundle: sealedBundle(s, buy(7400)), now: T0 });
    const outside = reviewDispute({ bundle: sealedBundle(s, buy(2500, { merchant: { host: 'other.example' } })), now: T0 });
    const sLimit = setup({ approval_over_amount: undefined });
    const split = reviewDispute({
      bundle: sealedBundle(sLimit, buy(8000), { prior_authorized: [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }] }),
      now: T0,
    });
    const records = [
      createPrecedent(inside, { category: 'footwear' }),
      createPrecedent(split, { category: 'footwear' }),
      createPrecedent(outside, { category: 'books' }),
    ];
    for (const record of records) store.append(record);
    assert.equal(store.count(), 3);
    assert.equal(store.list().length, 3);
    assert.equal(store.list({ outcome: 'SPLIT' }).length, 1);
    assert.equal(store.list({ code: 'MERCHANT_NOT_ALLOWED' })[0].precedent_id, records[2].precedent_id);
    assert.equal(store.list({ limit: 1 })[0].precedent_id, records[2].precedent_id);
    assert.equal(store.get(records[1].precedent_id).outcome, 'SPLIT');
    assert.throws(() => store.append(records[0]), /already exists/);
    assert.throws(() => store.append({ kind: 'scope_evaluation' }), /Only precedent records/);
    assert.throws(() => new RegisterStore(''), /needs a file path/);

    const corrupt = path.join(dir, 'corrupt.jsonl');
    fs.writeFileSync(corrupt, '{"kind":"precedent","precedent_id":"a"}\nnot json\n');
    assert.throws(() => new RegisterStore(corrupt).list(), SyntaxError);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
