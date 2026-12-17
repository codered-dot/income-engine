import fs from 'node:fs';
import path from 'node:path';
import { isIsoDate } from './mandate.js';

// Append-only receipt/used-payment ledger for the x402 paid door.
// One record = one accepted payment. A payment payload hash and a dispute id
// may each appear at most once. Every line is validated on read and write.
// Only hashes and settlement metadata are stored; never the signed payload.

const HASH_RE = /^sha256:[A-Za-z0-9_-]{43}$/;
const CAIP2_RE = /^[a-z0-9]+:[A-Za-z0-9_-]+$/;
const TEXT_RE = /^[^\u0000-\u001f\u007f]+$/;
const DIGITS_RE = /^(?:0|[1-9]\d*)$/;
const ALLOWED_KEYS = new Set([
  'v',
  'kind',
  'payment_hash',
  'dispute_id',
  'network',
  'asset',
  'amount',
  'payer',
  'transaction',
  'settled_at',
]);

function checkText(value, label, maxLength, { nullable = false } = {}) {
  if (nullable && value === null) return;
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength || !TEXT_RE.test(value)) {
    throw new Error(`${label} must be ${nullable ? 'null or ' : ''}a non-empty string of at most ${maxLength} printable characters.`);
  }
}

export function validatePaymentRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Payment record must be an object.');
  }
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key)) throw new Error(`Payment record has forbidden member ${key}.`);
  }
  if (record.v !== 'ms.payment/1' || record.kind !== 'x402_payment') {
    throw new Error('Payment record must have v "ms.payment/1" and kind "x402_payment".');
  }
  if (typeof record.payment_hash !== 'string' || !HASH_RE.test(record.payment_hash)) {
    throw new Error('payment_hash is malformed.');
  }
  if (typeof record.dispute_id !== 'string' || !HASH_RE.test(record.dispute_id)) {
    throw new Error('dispute_id is malformed.');
  }
  if (typeof record.network !== 'string' || !CAIP2_RE.test(record.network)) {
    throw new Error('network is malformed.');
  }
  checkText(record.asset, 'asset', 128);
  if (typeof record.amount !== 'string' || !DIGITS_RE.test(record.amount) || record.amount === '0') {
    throw new Error('amount must be a positive atomic-unit integer string.');
  }
  checkText(record.payer, 'payer', 128, { nullable: true });
  checkText(record.transaction, 'transaction', 200);
  if (!isIsoDate(record.settled_at)) throw new Error('settled_at must be an ISO date string.');
  return record;
}

// Append-only JSONL ledger. Safe to back with a mounted persistent volume.
export class PaymentLedger {
  constructor(filePath) {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) {
      throw new Error('PaymentLedger needs a file path.');
    }
    this.filePath = filePath;
  }

  _readAll() {
    if (!fs.existsSync(this.filePath)) return [];
    const text = fs.readFileSync(this.filePath, 'utf8');
    const records = [];
    const seenPayments = new Set();
    const seenDisputes = new Set();
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue;
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        throw new Error('Corrupt payment ledger line.');
      }
      validatePaymentRecord(record);
      if (seenPayments.has(record.payment_hash)) throw new Error('Payment ledger has a duplicate payment_hash.');
      if (seenDisputes.has(record.dispute_id)) throw new Error('Payment ledger has a duplicate dispute_id.');
      seenPayments.add(record.payment_hash);
      seenDisputes.add(record.dispute_id);
      records.push(record);
    }
    return records;
  }

  hasPayment(paymentHash) {
    return this._readAll().some((record) => record.payment_hash === paymentHash);
  }

  hasDispute(disputeId) {
    return this._readAll().some((record) => record.dispute_id === disputeId);
  }

  append(record) {
    validatePaymentRecord(record);
    const existing = this._readAll();
    if (existing.some((item) => item.payment_hash === record.payment_hash)) {
      throw new Error('Payment payload was already used.');
    }
    if (existing.some((item) => item.dispute_id === record.dispute_id)) {
      throw new Error('Dispute already has an accepted payment.');
    }
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const fd = fs.openSync(this.filePath, 'a', 0o600);
    try {
      fs.writeSync(fd, JSON.stringify(record) + '\n', null, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    return record;
  }

  list() {
    return this._readAll();
  }

  count() {
    return this._readAll().length;
  }
}
