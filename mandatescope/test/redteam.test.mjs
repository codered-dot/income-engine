import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canonicalize, CanonicalError } from '../src/canonical.js';
import { signEnvelope, verifyEnvelope } from '../src/envelope.js';
import { APPROVAL_TYP, createAgentReceipt, createApproval } from '../src/evidence.js';
import { evaluatePurchase } from '../src/evaluator.js';
import { createBundleDraft, sealBundle } from '../src/bundle.js';
import { reviewDispute } from '../src/dispute.js';
import { createPrecedent, RegisterStore } from '../src/precedent.js';
import { isIsoDate, validateMandateClaims, verifyMandateToken } from '../src/mandate.js';
import { hashPurchase } from '../src/purchase.js';
import { callTool } from '../src/mcp.js';
import { createServer } from '../src/server.js';
import { T0, buy, keyMaterial, setup } from './helpers.mjs';

const sealFor = (s, purchase, extra = {}) => sealBundle(
  createBundleDraft({ mandate_jws: s.jws, purchase, ...extra }, { created_at: T0 }),
  { sealed_at: T0 },
);

test('redteam: an approval payload cannot pick an attacker key through issuer.key', () => {
  const s = setup();
  const attacker = keyMaterial();
  const purchase = buy(9400);
  const payload = {
    v: 'ms/1',
    typ: 'approval',
    id: 'ms_appr_spoof',
    mandate_id: s.claims.id,
    mandate_hash: s.mandate_hash,
    purchase_hash: hashPurchase(purchase),
    issuer: { id: s.claims.issuer.id, key: attacker.publicJwk },
    approver: { id: s.claims.issuer.id, key: s.principal.publicJwk },
    decision: 'approve',
    decided_at: T0,
  };
  const signed = signEnvelope(payload, { privateJwk: attacker.privateJwk, typ: APPROVAL_TYP });
  const ev = evaluatePurchase({ mandateJws: s.jws, purchase, approvalJws: signed.token, now: T0 });
  assert.equal(ev.decision, 'HUMAN_APPROVAL_REQUIRED');
  assert.ok(ev.findings.some((finding) => finding.code === 'APPROVAL_SIGNATURE_INVALID'));
});

test('redteam: base64url encodings must be canonical', () => {
  const s = setup();
  const [header, payload, signature] = s.jws.split('.');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const last = signature.at(-1);
  const alt = alphabet[alphabet.indexOf(last) + 1];
  const malleated = `${header}.${payload}.${signature.slice(0, -1)}${alt}`;
  assert.equal(verifyEnvelope(malleated, { expectedTyp: 'ms.mandate+jws' }).error, 'malformed_signature');
  assert.equal(verifyMandateToken(malleated, { now: T0 }).valid, false);
  assert.equal(verifyMandateToken(`${s.jws}=`, { now: T0 }).valid, false);
});

test('redteam: canonical JSON rejects sparse arrays', () => {
  // eslint-disable-next-line no-sparse-arrays
  const sparse = [1, , 3];
  assert.throws(() => canonicalize(sparse), CanonicalError);
});

test('redteam: timestamps need a full RFC 3339 date-time and a valid now', () => {
  const s = setup();
  assert.equal(isIsoDate('2026-12-18'), false);
  assert.equal(isIsoDate('2026-12-18T00:00:00'), false);
  assert.equal(isIsoDate('2026-12-18T00:00:00.000Z'), true);
  const base = structuredClone(s.claims);
  const bad = validateMandateClaims({ ...base, valid_from: '2026-12-17' }, { now: T0 });
  assert.ok(bad.errors.some((error) => error.code === 'MANDATE_MALFORMED'));
  assert.equal(verifyMandateToken(s.jws, { now: 'not-a-date' }).valid, false);
  assert.equal(verifyMandateToken(s.jws, { now: 12345 }).valid, false);
});

test('redteam: NaN clock skew falls back to the default, never disables the window', () => {
  const s = setup();
  const early = verifyMandateToken(s.jws, { now: '2026-12-16T23:58:00.000Z', clockSkewSeconds: Number.NaN });
  assert.equal(early.valid, false);
  assert.equal(early.errors[0].code, 'MANDATE_NOT_YET_VALID');
});

test('redteam: a non-array prior ledger is an integrity failure everywhere', () => {
  const s = setup();
  const direct = evaluatePurchase({ mandateJws: s.jws, purchase: buy(7400), priorAuthorized: { amount: 0 }, now: T0 });
  assert.equal(direct.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(direct.findings.some((finding) => finding.code === 'PRIOR_AUTHORIZED_MALFORMED' && finding.severity === 'integrity'));

  const bundle = sealBundle(createBundleDraft({
    mandate_jws: s.jws,
    purchase: buy(7400),
    prior_authorized: {},
  }, { created_at: T0 }), { sealed_at: T0 });
  const review = reviewDispute({ bundle, now: T0 });
  assert.equal(review.outcome, 'HUMAN_REVIEW');
  assert.ok(review.reasons.some((reason) => reason.code === 'PRIOR_AUTHORIZED_MALFORMED'));

  const viaMcp = callTool('evaluate_purchase', { mandate_jws: s.jws, purchase: buy(7400), prior_authorized: 'none', now: T0 });
  assert.equal(viaMcp.decision, 'INSUFFICIENT_EVIDENCE');
});

test('redteam: a prior ledger whose total leaves the safe integer range is rejected', () => {
  const s = setup({ approval_over_amount: undefined });
  const prior = [
    { purchase_id: 'ord_a', amount: Number.MAX_SAFE_INTEGER - 10, currency: 'EUR' },
    { purchase_id: 'ord_b', amount: 100, currency: 'EUR' },
  ];
  const ev = evaluatePurchase({ mandateJws: s.jws, purchase: buy(7400), priorAuthorized: prior, now: T0 });
  assert.equal(ev.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(ev.findings.some((finding) => finding.code === 'PRIOR_AUTHORIZED_MALFORMED'));
  assert.equal(ev.usage.spent_before, null);
});

test('redteam: purchase line totals outside the safe integer range are malformed', () => {
  const s = setup();
  const max = Number.MAX_SAFE_INTEGER;
  const purchase = buy(max - 2, {
    items: [
      { sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: max - 5, category: 'footwear' },
      { sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 10, category: 'footwear' },
    ],
  });
  const ev = evaluatePurchase({ mandateJws: s.jws, purchase, now: T0 });
  assert.equal(ev.decision, 'INSUFFICIENT_EVIDENCE');
  assert.ok(ev.findings.some((finding) => finding.code === 'PURCHASE_MALFORMED'));
});

test('redteam: one_time mandates allow exactly one transaction', () => {
  const s = setup({ one_time: true, max_transactions: undefined, approval_over_amount: undefined });
  const first = evaluatePurchase({ mandateJws: s.jws, purchase: buy(7400), now: T0 });
  assert.equal(first.decision, 'WITHIN_MANDATE');
  assert.equal(first.usage.max_transactions, 1);
  const second = evaluatePurchase({
    mandateJws: s.jws,
    purchase: buy(7400),
    priorAuthorized: [{ purchase_id: 'ord_0', amount: 100, currency: 'EUR' }],
    now: T0,
  });
  assert.equal(second.decision, 'OUTSIDE_MANDATE');
  assert.ok(second.findings.some((finding) => finding.code === 'TXN_COUNT_EXCEEDED'));
});

test('redteam: a valid approval never unlocks the per-transaction cap', () => {
  const s = setup({ items: { allow: [{ sku: 'RUN-10', name: 'Running shoes size 10', max_qty: 5, max_unit_amount: 50000 }] } });
  const purchase = buy(12000);
  const approval = createApproval({ mandateJws: s.jws, purchase, decidedAt: T0 }, { privateJwk: s.principal.privateJwk, now: T0 });
  const ev = evaluatePurchase({ mandateJws: s.jws, purchase, approvalJws: approval.jws, now: T0 });
  assert.equal(ev.decision, 'PARTIAL_EXCESS');
  assert.equal(ev.authorized_amount, 10000);
  assert.equal(ev.excess_amount, 2000);
});

test('redteam: cap split keeps principal + merchant equal to the disputed amount', () => {
  const s = setup({ approval_over_amount: undefined });
  const prior = [{ purchase_id: 'ord_0', amount: 19999, currency: 'EUR' }];
  const ev = evaluatePurchase({ mandateJws: s.jws, purchase: buy(7400), priorAuthorized: prior, now: T0 });
  assert.equal(ev.decision, 'PARTIAL_EXCESS');
  assert.equal(ev.authorized_amount, 1);
  assert.equal(ev.excess_amount, 7399);
  assert.equal(ev.authorized_amount + ev.excess_amount, 7400);
  const review = reviewDispute({ bundle: sealFor(s, buy(7400), { prior_authorized: prior }), now: T0 });
  assert.equal(review.outcome, 'SPLIT');
  assert.equal(review.principal_amount + review.merchant_amount, review.disputed_amount);
});

test('redteam: an agent receipt is not called verified when the purchase is malformed', () => {
  const s = setup();
  const goodPurchase = buy(7400);
  const receipt = createAgentReceipt({ mandateJws: s.jws, purchase: goodPurchase, at: T0 }, { privateJwk: s.agent.privateJwk, now: T0 });
  const good = evaluatePurchase({ mandateJws: s.jws, purchase: goodPurchase, agentReceiptJws: receipt.jws, now: T0 });
  assert.equal(good.checks.find((entry) => entry.id === 'evidence.agent_receipt').ok, true);
  const bad = evaluatePurchase({ mandateJws: s.jws, purchase: buy(7400, { purchase_id: '' }), agentReceiptJws: receipt.jws, now: T0 });
  assert.equal(bad.checks.find((entry) => entry.id === 'evidence.agent_receipt').ok, false);
});

test('redteam: precedents reject identifiers, hosts, keys, hashes, control text and forged shapes', () => {
  const s = setup();
  const det = reviewDispute({ bundle: sealFor(s, buy(9400)), now: T0 });
  const badNotes = [
    'shop.example order',
    'ms_mand_TEST_0001',
    'sha256:abc',
    'line1\nline2',
    'buyer@example',
    'a'.repeat(501),
    s.principal.publicJwk.x,
    s.jws,
  ];
  for (const notes of badNotes) {
    assert.throws(() => createPrecedent(det, { notes }), /must not|at most/, `notes rejected: ${notes.slice(0, 20)}`);
  }
  assert.throws(() => createPrecedent(det, { category: 'shop.example' }), /must not/);
  assert.throws(() => createPrecedent(det, { region: { key: s.principal.publicJwk } }), /must be a string/);
  assert.throws(() => createPrecedent(det, { channel: 'x'.repeat(81) }), /at most/);
  assert.throws(() => createPrecedent(det, { notes: 42 }), /must be a string/);
  assert.throws(
    () => createPrecedent({ ...det, reasons: [{ code: 'shop.example', severity: 'hard', message: 'x', rules: ['MS-RULE-1'] }] }),
    /code names only/,
  );
  assert.throws(() => createPrecedent({ ...det, policy_version: 'MS-POLICY-1 shop.example' }), /policy_version is malformed/);
  assert.throws(
    () => createPrecedent({ ...det, reasons: [{ code: 'X1', severity: 'hard', message: 'x', rules: ['shop.example'] }] }),
    /rule ids only/,
  );
  assert.throws(() => createPrecedent({ ...det, outcome: 'shop.example' }), /outcome is not a policy outcome/);
  assert.throws(() => createPrecedent({ ...det, evaluation: 'forged' }), /evaluation is malformed/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mandatescope-redteam-'));
  try {
    const store = new RegisterStore(path.join(dir, 'precedents.jsonl'));
    const good = createPrecedent(det, { category: 'footwear', region: 'EU', channel: 'acp', notes: 'clean note' });
    const forged = { ...good, mandate_jws: s.jws };
    assert.throws(() => store.append(forged), /forbidden member/);
    store.append(good);
    const unsafe = { ...good, precedent_id: 'ms_prec_other123456', notes: 'leak shop.example' };
    const unsafeFile = path.join(dir, 'unsafe.jsonl');
    fs.writeFileSync(unsafeFile, JSON.stringify(unsafe) + '\n');
    assert.throws(() => new RegisterStore(unsafeFile).list(), /Unsafe precedent register line/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('redteam: region is a recorded fact and never changes the allocation', () => {
  const s = setup();
  const det = reviewDispute({ bundle: sealFor(s, buy(7400)), now: T0 });
  const eu = createPrecedent(det, { region: 'EU' });
  const us = createPrecedent(det, { region: 'US' });
  assert.equal(eu.outcome, us.outcome);
  assert.equal(eu.principal_amount, us.principal_amount);
  assert.equal(eu.merchant_amount, us.merchant_amount);
  assert.equal(createPrecedent(det, {}).facts.region, null);
  assert.throws(() => createPrecedent(det, { region: 'https://shop.example' }), /must not/);
});

test('redteam: API returns 400 for bad now, bad precedent encoding and unsafe precedent notes', async () => {
  const s = setup();
  const bundle = sealFor(s, buy(7400));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mandatescope-redteam-api-'));
  const server = createServer({ apiKeys: ['redteam_key'], registerFile: path.join(dir, 'p.jsonl') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (pathname, body, headers = {}) => {
    const res = await fetch(base + pathname, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  try {
    const badNowEval = await post('/v1/evaluate', { mandate_jws: s.jws, purchase: buy(7400), now: 'not-a-date' });
    assert.equal(badNowEval.status, 400);
    assert.equal(badNowEval.json.error, 'invalid_request');

    const badPriorEval = await post('/v1/evaluate', { mandate_jws: s.jws, purchase: buy(7400), prior_authorized: {}, now: T0 });
    assert.equal(badPriorEval.status, 200);
    assert.equal(badPriorEval.json.decision, 'INSUFFICIENT_EVIDENCE');

    const badNowReview = await post('/v1/disputes/review', { bundle, now: 'nope' }, { authorization: 'Bearer redteam_key' });
    assert.equal(badNowReview.status, 400);

    const badId = await fetch(base + '/v1/precedents/%E0%A4%A');
    assert.equal(badId.status, 400);

    const det = reviewDispute({ bundle, now: T0 });
    const unsafeNote = await post(
      '/v1/precedents',
      { determination: det, precedent: { notes: 'paid at shop.example' } },
      { authorization: 'Bearer redteam_key' },
    );
    assert.equal(unsafeNote.status, 400);
    const goodNote = await post(
      '/v1/precedents',
      { determination: det, precedent: { category: 'footwear', region: 'EU', channel: 'web' } },
      { authorization: 'Bearer redteam_key' },
    );
    assert.equal(goodNote.status, 201);
    assert.equal(goodNote.json.facts.region, 'EU');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
