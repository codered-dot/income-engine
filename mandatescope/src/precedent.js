import fs from 'node:fs';
import path from 'node:path';
import { randomId } from './crypto.js';

// Public precedent records are anonymized: they never contain mandate ids,
// purchase ids, merchant hosts, bundle hashes, keys or signatures.

function uniqueSorted(values) {
  return [...new Set(values)].sort();
}

function precedentSummary(record) {
  const currency = record.currency ?? 'the purchase currency';
  const amount = (value) => (Number.isSafeInteger(value) ? `${value} minor units of ${currency}` : 'an unknown amount');
  if (record.outcome === 'PRINCIPAL_BEARS') {
    return `Purchase inside the signed mandate (${record.decision}). Principal bears ${amount(record.principal_amount)}.`;
  }
  if (record.outcome === 'MERCHANT_BEARS') {
    return `Purchase not authorized by a valid mandate (${record.decision}). Merchant bears ${amount(record.merchant_amount)}.`;
  }
  if (record.outcome === 'SPLIT') {
    return `Purchase above the mandate cap (${record.decision}). Principal bears ${amount(record.principal_amount)}; merchant bears the excess of ${amount(record.merchant_amount)}.`;
  }
  return `Evidence incomplete, inconsistent or tampered (${record.decision ?? 'no decision'}). Human review required.`;
}

export function createPrecedent(determination, { category, region, channel, notes } = {}) {
  if (!determination || determination.kind !== 'dispute_determination') {
    throw new Error('createPrecedent needs a dispute_determination.');
  }
  const evaluation = determination.evaluation ?? null;
  const reasonCodes = uniqueSorted((determination.reasons ?? []).map((reason) => reason.code));
  const rulesCited = uniqueSorted((determination.reasons ?? []).flatMap((reason) => reason.rules ?? []));
  const record = {
    v: 'ms/1',
    kind: 'precedent',
    precedent_id: randomId('ms_prec'),
    published_at: new Date().toISOString(),
    policy_version: determination.policy_version,
    outcome: determination.outcome,
    decision: evaluation?.decision ?? null,
    disputed_amount: determination.disputed_amount ?? null,
    principal_amount: determination.principal_amount ?? null,
    merchant_amount: determination.merchant_amount ?? null,
    currency: determination.currency ?? null,
    approval_required: evaluation?.approval?.required ?? null,
    approval_valid: evaluation?.approval?.valid ?? null,
    reason_codes: reasonCodes,
    rules_cited: rulesCited,
    facts: {
      category: category ?? null,
      region: region ?? null,
      channel: channel ?? null,
    },
  };
  if (typeof notes === 'string' && notes.trim().length > 0) record.notes = notes.trim();
  record.summary = precedentSummary(record);
  return record;
}

// Append-only JSONL register. Safe to back with a mounted volume.
export class RegisterStore {
  constructor(filePath) {
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new Error('RegisterStore needs a file path.');
    }
    this.filePath = filePath;
  }

  _readAll() {
    if (!fs.existsSync(this.filePath)) return [];
    const text = fs.readFileSync(this.filePath, 'utf8');
    const records = [];
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue;
      const record = JSON.parse(line);
      if (!record || record.kind !== 'precedent' || typeof record.precedent_id !== 'string') {
        throw new Error('Corrupt precedent register line.');
      }
      records.push(record);
    }
    return records;
  }

  append(record) {
    if (!record || record.kind !== 'precedent' || typeof record.precedent_id !== 'string') {
      throw new Error('Only precedent records can be appended.');
    }
    const existing = this._readAll();
    if (existing.some((item) => item.precedent_id === record.precedent_id)) {
      throw new Error(`Precedent ${record.precedent_id} already exists.`);
    }
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.appendFileSync(this.filePath, JSON.stringify(record) + '\n', 'utf8');
    return record;
  }

  list({ outcome, code, limit } = {}) {
    let records = this._readAll();
    if (outcome) records = records.filter((record) => record.outcome === outcome);
    if (code) records = records.filter((record) => (record.reason_codes ?? []).includes(code));
    if (Number.isSafeInteger(limit) && limit > 0) records = records.slice(-limit);
    return records;
  }

  get(id) {
    return this._readAll().find((record) => record.precedent_id === id) ?? null;
  }

  count() {
    return this._readAll().length;
  }
}
