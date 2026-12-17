import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PaymentLedger, validatePaymentRecord } from '../src/payment-ledger.js';
import { paymentPayloadHash } from '../src/x402.js';

const HASH_A = 'sha256:' + 'A'.repeat(43);
const HASH_B = 'sha256:' + 'B'.repeat(43);
const ASSET = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';

function record(overrides = {}) {
  return {
    v: 'ms.payment/1',
    kind: 'x402_payment',
    payment_hash: HASH_A,
    dispute_id: HASH_B,
    network: 'eip155:8453',
    asset: ASSET,
    amount: '2000000',
    payer: '0xbuyer',
    transaction: '0xabc123',
    settled_at: '2026-12-17T00:00:00.000Z',
    ...overrides,
  };
}

function tmpLedgerFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mandatescope-ledger-'));
  return { dir, file: path.join(dir, 'nested', 'payments.jsonl') };
}

test('PaymentLedger appends a valid receipt and survives a new instance', () => {
  const { dir, file } = tmpLedgerFile();
  try {
    const ledger = new PaymentLedger(file);
    assert.equal(ledger.count(), 0);
    assert.equal(ledger.hasPayment(HASH_A), false);
    ledger.append(record());

    const reopened = new PaymentLedger(file);
    assert.equal(reopened.count(), 1);
    assert.equal(reopened.hasPayment(HASH_A), true);
    assert.equal(reopened.hasDispute(HASH_B), true);
    assert.deepEqual(reopened.list()[0], record());
    const raw = fs.readFileSync(file, 'utf8');
    assert.equal(raw.includes('signature'), false);
    assert.equal(raw.includes('authorization'), false);

    assert.throws(() => reopened.append(record({ dispute_id: 'sha256:' + 'C'.repeat(43) })), /already used/);
    assert.throws(() => reopened.append(record({ payment_hash: 'sha256:' + 'D'.repeat(43) })), /already has an accepted payment/);
    assert.equal(reopened.count(), 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('PaymentLedger fails closed on a corrupt or duplicate ledger file', () => {
  const { dir, file } = tmpLedgerFile();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(record()) + '\n{broken line\n');
    assert.throws(() => new PaymentLedger(file).count(), /Corrupt payment ledger line/);
    assert.throws(() => new PaymentLedger(file).hasPayment(HASH_A), /Corrupt payment ledger line/);

    const dupFile = path.join(dir, 'duplicate.jsonl');
    fs.writeFileSync(dupFile, JSON.stringify(record()) + '\n' + JSON.stringify(record({ dispute_id: 'sha256:' + 'C'.repeat(43) })) + '\n');
    assert.throws(() => new PaymentLedger(dupFile).count(), /duplicate payment_hash/);

    const dupDisputeFile = path.join(dir, 'duplicate-dispute.jsonl');
    fs.writeFileSync(dupDisputeFile, JSON.stringify(record()) + '\n' + JSON.stringify(record({ payment_hash: 'sha256:' + 'D'.repeat(43) })) + '\n');
    assert.throws(() => new PaymentLedger(dupDisputeFile).count(), /duplicate dispute_id/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('validatePaymentRecord rejects bad shapes and paymentPayloadHash is canonical', () => {
  assert.equal(validatePaymentRecord(record()).payment_hash, HASH_A);
  assert.equal(validatePaymentRecord(record({ payer: null })).payer, null);
  assert.throws(() => validatePaymentRecord(record({ extra: true })), /forbidden member/);
  assert.throws(() => validatePaymentRecord(record({ payment_hash: 'sha256:short' })), /payment_hash is malformed/);
  assert.throws(() => validatePaymentRecord(record({ dispute_id: 'not-a-hash' })), /dispute_id is malformed/);
  assert.throws(() => validatePaymentRecord(record({ amount: '0' })), /positive atomic-unit/);
  assert.throws(() => validatePaymentRecord(record({ amount: '2.00' })), /positive atomic-unit/);
  assert.throws(() => validatePaymentRecord(record({ network: 'Base' })), /network is malformed/);
  assert.throws(() => validatePaymentRecord(record({ transaction: 'bad\nline' })), /transaction/);
  assert.throws(() => validatePaymentRecord(record({ settled_at: 'today' })), /settled_at/);
  assert.throws(() => new PaymentLedger(''), /file path/);

  const payloadA = {
    x402Version: 2,
    accepted: { scheme: 'exact', network: 'eip155:8453' },
    payload: { authorization: { nonce: '0x01' } },
  };
  const payloadB = {
    payload: { authorization: { nonce: '0x01' } },
    accepted: { network: 'eip155:8453', scheme: 'exact' },
    x402Version: 2,
  };
  const payloadC = {
    ...payloadA,
    payload: { authorization: { nonce: '0x02' } },
  };
  const hashA = paymentPayloadHash(payloadA);
  assert.match(hashA, /^sha256:[A-Za-z0-9_-]{43}$/);
  assert.equal(hashA, paymentPayloadHash(payloadB));
  assert.notEqual(hashA, paymentPayloadHash(payloadC));
});
