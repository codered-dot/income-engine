import test from 'node:test';
import assert from 'node:assert/strict';
import { signEnvelope } from '../src/envelope.js';
import { createAgentReceipt, createApproval, APPROVAL_TYP } from '../src/evidence.js';
import { evaluatePurchase, hostMatches } from '../src/evaluator.js';
import { hashPurchase } from '../src/purchase.js';
import { POLICY_VERSION } from '../src/citations.js';
import { T0, buy, keyMaterial, priorOf, setup, tamperPayload, tamperSignature } from './helpers.mjs';

const evaluate = (s, purchase, extra = {}) => evaluatePurchase({ mandateJws: s.jws, purchase, now: T0, ...extra });
const codes = (evaluation) => evaluation.findings.map((finding) => finding.code);

test('host matching: exact, subdomain, wildcard and lookalike', () => {
  assert.equal(hostMatches('shop.example', 'shop.example'), true);
  assert.equal(hostMatches('shop.example', 'checkout.shop.example'), true);
  assert.equal(hostMatches('shop.example', 'evilshop.example'), false);
  assert.equal(hostMatches('shop.example', 'shop.example.evil.com'), false);
  assert.equal(hostMatches('shop.example', 'not-shop.example'), false);
  assert.equal(hostMatches('*.example.com', 'a.example.com'), true);
  assert.equal(hostMatches('*.example.com', 'example.com'), false);
  assert.equal(hostMatches('*.example.com', 'a.b.example.com'), true);
  assert.equal(hostMatches('shop.example', 'SHOP.EXAMPLE.'), true);
});

test('a purchase inside every bound is WITHIN_MANDATE', () => {
  const s = setup();
  const evaluation = evaluate(s, buy(7400));
  assert.equal(evaluation.decision, 'WITHIN_MANDATE');
  assert.equal(evaluation.authorized_amount, 7400);
  assert.equal(evaluation.excess_amount, 0);
  assert.equal(evaluation.policy_version, POLICY_VERSION);
  assert.equal(evaluation.mandate_id, 'ms_mand_TEST_0001');
  assert.equal(evaluation.mandate_hash, s.mandate_hash);
  assert.equal(evaluation.currency, 'EUR');
  assert.deepEqual(evaluation.findings, []);
  assert.deepEqual(evaluation.rules_cited, []);
  assert.deepEqual(evaluation.approval, { required: false, present: false, valid: null });
  assert.equal(evaluation.checks.every((entry) => entry.ok), true);
  assert.equal(evaluation.purchase_hash, hashPurchase(buy(7400)));
});

test('the approval threshold is strict: 8000 passes, 8001 needs approval', () => {
  const s = setup();
  assert.equal(evaluate(s, buy(8000)).decision, 'WITHIN_MANDATE');
  const over = evaluate(s, buy(8001));
  assert.equal(over.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(over).includes('HUMAN_APPROVAL_REQUIRED'));
  assert.deepEqual(over.approval, { required: true, present: false, valid: false });
  assert.equal(over.authorized_amount, 0);
  assert.equal(over.excess_amount, 8001);
});

test('a valid principal approval unlocks a purchase above the threshold', () => {
  const s = setup();
  const purchase = buy(9400);
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: approval.jws });
  assert.equal(evaluation.decision, 'WITHIN_MANDATE');
  assert.equal(evaluation.authorized_amount, 9400);
  assert.deepEqual(evaluation.approval, { required: true, present: true, valid: true });
});

test('a declined approval is not an approval', () => {
  const s = setup();
  const purchase = buy(9400);
  const approval = createApproval({ mandateJws: s.jws, purchase, decision: 'reject', decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: approval.jws });
  assert.equal(evaluation.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(evaluation).includes('APPROVAL_DECLINED'));
});

test('an approval given after the purchase is rejected', () => {
  const s = setup();
  const purchase = buy(9400, { created_at: '2026-12-17T11:00:00.000Z' });
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: '2026-12-17T11:30:00.000Z' }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: approval.jws });
  assert.equal(evaluation.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(evaluation).includes('APPROVAL_AFTER_PURCHASE'));
});

test('an approval given outside the mandate window is rejected', () => {
  const s = setup({ valid_from: '2026-12-17T10:00:00.000Z' });
  const purchase = buy(9400, { created_at: '2026-12-17T09:30:00.000Z' });
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: '2026-12-17T09:00:00.000Z' }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: approval.jws });
  assert.equal(evaluation.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(evaluation).includes('APPROVAL_OUTSIDE_WINDOW'));
});

test('an approval bound to another purchase is rejected', () => {
  const s = setup();
  const first = buy(9400, { purchase_id: 'ord_first' });
  const second = buy(9400, { purchase_id: 'ord_second' });
  const approval = createApproval({ mandateJws: s.jws, purchase: first, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, second, { approvalJws: approval.jws });
  assert.equal(evaluation.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(evaluation).includes('APPROVAL_MISMATCH'));
});

test('an approval signed by a different key with the same principal id is rejected', () => {
  const s = setup();
  const attacker = keyMaterial();
  const purchase = buy(9400);
  const payload = {
    v: 'ms/1',
    typ: 'approval',
    id: 'ms_appr_attacker',
    mandate_id: s.claims.id,
    mandate_hash: s.mandate_hash,
    purchase_hash: hashPurchase(purchase),
    approver: { id: s.claims.issuer.id, key: attacker.publicJwk },
    decision: 'approve',
    decided_at: T0,
  };
  const signed = signEnvelope(payload, { privateJwk: attacker.privateJwk, typ: APPROVAL_TYP });
  const evaluation = evaluate(s, purchase, { approvalJws: signed.token });
  assert.equal(evaluation.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(evaluation).includes('APPROVAL_MISMATCH'));
});

test('a tampered approval signature is rejected', () => {
  const s = setup();
  const purchase = buy(9400);
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: tamperSignature(approval.jws) });
  assert.equal(evaluation.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(codes(evaluation).includes('APPROVAL_SIGNATURE_INVALID'));
});

test('an approval supplied when not required is ignored, not trusted', () => {
  const s = setup();
  const purchase = buy(7400);
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: approval.jws });
  assert.equal(evaluation.decision, 'WITHIN_MANDATE');
  assert.deepEqual(evaluation.approval, { required: false, present: true, valid: null });
});

test('amount above the per-transaction cap splits at the cap', () => {
  const s = setup({ approval_over_amount: undefined, items: { allow: [{ sku: 'RUN-10', max_qty: 5, max_unit_amount: 50000 }] } });
  const evaluation = evaluate(s, buy(12000));
  assert.equal(evaluation.decision, 'PARTIAL_EXCESS');
  assert.equal(evaluation.authorized_amount, 10000);
  assert.equal(evaluation.excess_amount, 2000);
  assert.deepEqual(codes(evaluation), ['AMOUNT_EXCEEDS_PER_TXN']);
  assert.equal(evaluation.findings[0].severity, 'limit');
  assert.deepEqual(evaluation.findings[0].rules, ['MS-RULE-4']);
});

test('amount above the remaining total cap splits at the remaining total', () => {
  const s = setup({ approval_over_amount: undefined });
  const prior = [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }];
  const evaluation = evaluate(s, buy(8000), { priorAuthorized: prior });
  assert.equal(evaluation.decision, 'PARTIAL_EXCESS');
  assert.equal(evaluation.authorized_amount, 5000);
  assert.equal(evaluation.excess_amount, 3000);
  assert.deepEqual(codes(evaluation), ['AMOUNT_EXCEEDS_TOTAL']);
  assert.equal(evaluation.usage.spent_before, 15000);
  assert.equal(evaluation.usage.spent_after, 23000);
});

test('an exhausted total cap is OUTSIDE_MANDATE with nothing authorized', () => {
  const s = setup({ approval_over_amount: undefined });
  const prior = [{ purchase_id: 'ord_0', amount: 20000, currency: 'EUR' }];
  const evaluation = evaluate(s, buy(7400), { priorAuthorized: prior });
  assert.equal(evaluation.decision, 'OUTSIDE_MANDATE');
  assert.equal(evaluation.authorized_amount, 0);
  assert.equal(evaluation.excess_amount, 7400);
  assert.ok(codes(evaluation).includes('AMOUNT_EXCEEDS_TOTAL'));
});

test('a valid approval does not unlock an amount above the cap', () => {
  const s = setup();
  const purchase = buy(12000);
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const evaluation = evaluate(s, purchase, { approvalJws: approval.jws, priorAuthorized: [] });
  // 12000 exceeds both the per-transaction cap (10000) and the item unit cap (10000).
  assert.equal(evaluation.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(evaluation).includes('ITEM_UNIT_AMOUNT_EXCEEDS'));
});

test('currency mismatch is a hard failure', () => {
  const s = setup();
  const evaluation = evaluate(s, buy(7400, { currency: 'USD' }));
  assert.equal(evaluation.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(evaluation).includes('CURRENCY_MISMATCH'));
});

test('merchant not in the allow list, denied merchant and subdomain/wildcard rules', () => {
  const s = setup();
  const notAllowed = evaluate(s, buy(7400, { merchant: { host: 'other.example' } }));
  assert.equal(notAllowed.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(notAllowed).includes('MERCHANT_NOT_ALLOWED'));

  const denied = evaluate(s, buy(7400, { merchant: { host: 'refunds.demo-shop.example' } }));
  assert.equal(denied.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(denied).includes('MERCHANT_DENIED'));

  const subdomain = evaluate(s, buy(7400, { merchant: { host: 'a.demo-shop.example' } }));
  assert.equal(subdomain.decision, 'WITHIN_MANDATE');

  const lookalike = evaluate(s, buy(7400, { merchant: { host: 'shop.example.evil.com' } }));
  assert.equal(lookalike.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(lookalike).includes('MERCHANT_NOT_ALLOWED'));
});

test('category allow and deny lists are enforced', () => {
  const s = setup();
  const outside = evaluate(s, buy(7400, { items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7400, category: 'electronics' }] }));
  assert.equal(outside.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(outside).includes('CATEGORY_NOT_ALLOWED'));

  const denied = evaluate(s, buy(7400, { items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7400, category: 'gift-cards' }] }));
  assert.equal(denied.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(denied).includes('CATEGORY_DENIED'));

  const missing = evaluate(s, buy(7400, { items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7400 }] }));
  assert.equal(missing.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(missing).includes('ITEM_CATEGORY_MISSING'));
});

test('item allow list: wrong item, excess quantity, excess unit amount and missing items', () => {
  const s = setup();
  const wrongItem = evaluate(s, buy(7400, { items: [{ sku: 'HAT-1', name: 'Hat', qty: 1, unit_amount: 7400, category: 'footwear' }] }));
  assert.equal(wrongItem.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(wrongItem).includes('ITEM_NOT_ALLOWED'));

  const tooMany = evaluate(s, buy(7400, { items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 2, unit_amount: 3700, category: 'footwear' }] }));
  assert.equal(tooMany.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(tooMany).includes('ITEM_QTY_EXCEEDS'));

  const sUnit = setup({ approval_over_amount: undefined, max_amount_per_txn: 30000, max_amount_total: 30000, items: { allow: [{ sku: 'RUN-10', max_qty: 2, max_unit_amount: 10000 }] } });
  const tooPricey = evaluate(sUnit, buy(15000));
  assert.equal(tooPricey.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(tooPricey).includes('ITEM_UNIT_AMOUNT_EXCEEDS'));

  const noItems = evaluate(s, { purchase_id: 'ord_x', merchant: { host: 'shop.example' }, currency: 'EUR', amount: 5000, created_at: T0 });
  assert.equal(noItems.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(noItems).includes('ITEMS_MISSING'));
});

test('an item named instead of a SKU matches by normalized name', () => {
  const s = setup({ items: { allow: [{ name: 'Running Shoes  Size 10', max_qty: 1 }] } });
  const evaluation = evaluate(s, buy(7400, { items: [{ name: ' running shoes size 10 ', qty: 1, unit_amount: 7400, category: 'footwear' }] }));
  assert.equal(evaluation.decision, 'WITHIN_MANDATE');
});

test('purchase data that does not add up is INSUFFICIENT_EVIDENCE, never a guess', () => {
  const s = setup();
  const mismatch = evaluate(s, buy(7400, { items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7000, category: 'footwear' }] }));
  assert.equal(mismatch.decision, 'INSUFFICIENT_EVIDENCE');
  assert.equal(mismatch.authorized_amount, null);
  assert.equal(mismatch.excess_amount, null);
  assert.ok(codes(mismatch).includes('PURCHASE_TOTAL_MISMATCH'));

  const malformed = evaluate(s, buy(7400, { purchase_id: '' }));
  assert.equal(malformed.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(codes(malformed).includes('PURCHASE_MALFORMED'));

  const badHost = evaluate(s, buy(7400, { merchant: { host: 'https://shop.example' } }));
  assert.equal(badHost.decision, 'INSUFFICIENT_EVIDENCE');

  const floatAmount = evaluate(s, buy(7400, { amount: 74.5 }));
  assert.equal(floatAmount.decision, 'INSUFFICIENT_EVIDENCE');

  const noPurchase = evaluatePurchase({ mandateJws: s.jws, purchase: null, now: T0 });
  assert.equal(noPurchase.decision, 'INSUFFICIENT_EVIDENCE');
});

test('purchase naming a different agent is OUTSIDE_MANDATE', () => {
  const s = setup();
  const evaluation = evaluate(s, buy(7400, { agent: { id: 'agent:other', operator: 'agents.example' } }));
  assert.equal(evaluation.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(evaluation).includes('AGENT_MISMATCH'));
});

test('a valid agent receipt is verified and an invalid one poisons the evidence', () => {
  const s = setup();
  const purchase = buy(7400);
  const receipt = createAgentReceipt({ mandateJws: s.jws, purchase, at: T0 }, { privateJwk: s.agent.privateJwk, now: T0 });
  const valid = evaluate(s, purchase, { agentReceiptJws: receipt.jws });
  assert.equal(valid.decision, 'WITHIN_MANDATE');
  assert.equal(valid.checks.find((entry) => entry.id === 'evidence.agent_receipt').ok, true);

  const tampered = evaluate(s, purchase, { agentReceiptJws: tamperPayload(receipt.jws, (data) => { data.action = 'refund'; }) });
  assert.equal(tampered.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(codes(tampered).includes('AGENT_RECEIPT_INVALID'));

  const otherKey = keyMaterial();
  const foreign = createAgentReceipt({ mandateJws: s.jws, purchase, at: T0 }, { privateJwk: otherKey.privateJwk, now: T0 });
  const pinned = evaluate(s, purchase, { agentReceiptJws: foreign.jws });
  assert.equal(pinned.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(codes(pinned).includes('AGENT_RECEIPT_INVALID'));
});

test('the same purchase id cannot be charged twice against one mandate', () => {
  const s = setup();
  const purchase = buy(7400);
  const evaluation = evaluate(s, purchase, { priorAuthorized: [priorOf(purchase)] });
  assert.equal(evaluation.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(evaluation).includes('DUPLICATE_PURCHASE'));
});

test('max_transactions is enforced', () => {
  const s = setup({ approval_over_amount: undefined, max_transactions: 1 });
  const evaluation = evaluate(s, buy(7400), { priorAuthorized: [{ purchase_id: 'ord_0', amount: 100, currency: 'EUR' }] });
  assert.equal(evaluation.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(evaluation).includes('TXN_COUNT_EXCEEDED'));
});

test('a malformed or mixed-currency prior ledger is INSUFFICIENT_EVIDENCE', () => {
  const s = setup();
  const malformed = evaluate(s, buy(7400), { priorAuthorized: [{ purchase_id: 'ord_0', amount: 100, currency: 'USD' }] });
  assert.equal(malformed.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(codes(malformed).includes('PRIOR_AUTHORIZED_MALFORMED'));

  const badAmount = evaluate(s, buy(7400), { priorAuthorized: [{ purchase_id: 'ord_0', amount: 10.5, currency: 'EUR' }] });
  assert.equal(badAmount.decision, 'INSUFFICIENT_EVIDENCE');
});

test('an expired mandate and a missing mandate are OUTSIDE_MANDATE', () => {
  const s = setup();
  const expired = evaluatePurchase({
    mandateJws: s.jws,
    purchase: buy(7400, { created_at: '2026-12-18T00:05:00.000Z' }),
    now: '2026-12-18T00:05:00.000Z',
  });
  assert.equal(expired.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(expired).includes('MANDATE_EXPIRED'));

  const missing = evaluatePurchase({ mandateJws: undefined, purchase: buy(7400), now: T0 });
  assert.equal(missing.decision, 'OUTSIDE_MANDATE');
  assert.ok(codes(missing).includes('MANDATE_MISSING'));
  assert.equal(missing.authorized_amount, 0);
});

test('evaluation is deterministic for identical inputs and time', () => {
  const s = setup({ approval_over_amount: undefined });
  const prior = [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }];
  const first = evaluate(s, buy(8000), { priorAuthorized: prior });
  const second = evaluate(s, buy(8000), { priorAuthorized: prior });
  assert.deepEqual(first, second);
  assert.deepEqual(first.rules_cited, ['MS-RULE-4']);
  assert.throws(() => evaluatePurchase({ mandateJws: s.jws, purchase: buy(7400), now: 'not-a-date' }), /now must be an ISO date/);
});
