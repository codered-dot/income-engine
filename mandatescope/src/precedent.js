import fs from 'node:fs';
import path from 'node:path';
import { randomId } from './crypto.js';
import { isIsoDate } from './mandate.js';

// Public precedent records are anonymized: they never contain mandate ids,
// purchase ids, merchant hosts, bundle hashes, keys or signatures.

const OUTCOMES = new Set(['PRINCIPAL_BEARS', 'MERCHANT_BEARS', 'SPLIT', 'HUMAN_REVIEW']);
const DECISIONS = new Set([
  'WITHIN_MANDATE',
  'PARTIAL_EXCESS',
  'OUTSIDE_MANDATE',
  'HUMAN_APPROVAL_REQUIRED',
  'INSUFFICIENT_EVIDENCE',
]);
const ALLOWED_KEYS = new Set([
  'v',
  'kind',
  'precedent_id',
  'published_at',
  'policy_version',
  'outcome',
  'decision',
  'disputed_amount',
  'principal_amount',
  'merchant_amount',
  'currency',
  'approval_required',
  'approval_valid',
  'reason_codes',
  'rules_cited',
  'facts',
  'notes',
  'summary',
]);
const FACT_KEYS = ['category', 'region', 'channel'];
const FORBIDDEN_IN_TEXT = [
  /ms_(?:mand|det|prec|appr|rcpt|key)_[A-Za-z0-9_-]+/i,
  /[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /[A-Za-z0-9_-]{40,}/,
  /sha256:/i,
  /https?:\/\//i,
  /(?:[a-z0-9-]+\.)+[a-z]{2,}\b/i,
  /@/,
];
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

function safeText(value, label, maxLength) {
  if (typeof value !== 'string') throw new Error(`${label} must be a string.`);
  const text = value.trim();
  if (text.length === 0) throw new Error(`${label} must not be empty.`);
  if (text.length > maxLength) throw new Error(`${label} must be at most ${maxLength} characters.`);
  if (CONTROL_RE.test(text)) throw new Error(`${label} must not contain control characters or newlines.`);
  for (const pattern of FORBIDDEN_IN_TEXT) {
    if (pattern.test(text)) {
      throw new Error(`${label} must not contain identifiers, hosts, keys, signatures or hashes.`);
    }
  }
  return text;
}

function cleanFact(value, label) {
  if (value === undefined || value === null) return null;
  return safeText(value, label, 80);
}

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

// Check that a precedent record carries only allowed, anonymized fields and
// values. Throws on any identifier, host, key, signature, hash or extra member.
export function validatePrecedentRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Precedent record must be an object.');
  }
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key)) throw new Error(`Precedent record has forbidden member ${key}.`);
  }
  if (record.v !== 'ms/1' || record.kind !== 'precedent') {
    throw new Error('Precedent record must have v "ms/1" and kind "precedent".');
  }
  if (typeof record.precedent_id !== 'string' || !/^ms_prec_[A-Za-z0-9_-]{8,}$/.test(record.precedent_id)) {
    throw new Error('Precedent id is malformed.');
  }
  if (!isIsoDate(record.published_at)) throw new Error('published_at must be an ISO date string.');
  if (typeof record.policy_version !== 'string' || !/^[A-Z0-9-]{1,32}$/.test(record.policy_version)) {
    throw new Error('policy_version is malformed.');
  }
  if (!OUTCOMES.has(record.outcome)) throw new Error('outcome is not a policy outcome.');
  if (record.decision !== null && !DECISIONS.has(record.decision)) {
    throw new Error('decision is not an evaluation decision.');
  }
  for (const field of ['disputed_amount', 'principal_amount', 'merchant_amount']) {
    const value = record[field];
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) {
      throw new Error(`${field} must be a non-negative safe integer or null.`);
    }
  }
  if (record.disputed_amount !== null && record.disputed_amount <= 0) {
    throw new Error('disputed_amount must be positive or null.');
  }
  if (record.currency !== null && (typeof record.currency !== 'string' || !/^[A-Z]{3}$/.test(record.currency))) {
    throw new Error('currency must be a three-letter code or null.');
  }
  for (const field of ['approval_required', 'approval_valid']) {
    if (record[field] !== null && typeof record[field] !== 'boolean') {
      throw new Error(`${field} must be a boolean or null.`);
    }
  }
  if (!Array.isArray(record.reason_codes) || record.reason_codes.length > 64) {
    throw new Error('reason_codes must be a short array.');
  }
  for (const code of record.reason_codes) {
    if (typeof code !== 'string' || !/^[A-Z][A-Z0-9_]{1,63}$/.test(code)) {
      throw new Error('reason_codes must contain code names only.');
    }
  }
  if (!Array.isArray(record.rules_cited) || record.rules_cited.length > 16) {
    throw new Error('rules_cited must be a short array.');
  }
  for (const rule of record.rules_cited) {
    if (typeof rule !== 'string' || !/^MS-RULE-\d+$/.test(rule)) {
      throw new Error('rules_cited must contain rule ids only.');
    }
  }
  if (!record.facts || typeof record.facts !== 'object' || Array.isArray(record.facts)) {
    throw new Error('facts must be an object.');
  }
  for (const key of Object.keys(record.facts)) {
    if (!FACT_KEYS.includes(key)) throw new Error(`Unknown fact ${key}.`);
  }
  for (const key of FACT_KEYS) {
    const value = record.facts[key];
    if (value !== null && value !== undefined) safeText(value, `facts.${key}`, 80);
  }
  if (record.notes !== undefined) safeText(record.notes, 'notes', 500);
  safeText(record.summary, 'summary', 500);
  return record;
}

export function createPrecedent(determination, { category, region, channel, notes } = {}) {
  if (!determination || determination.kind !== 'dispute_determination') {
    throw new Error('createPrecedent needs a dispute_determination.');
  }
  const evaluation = determination.evaluation ?? null;
  if (evaluation !== null && (typeof evaluation !== 'object' || Array.isArray(evaluation))) {
    throw new Error('Determination evaluation is malformed.');
  }
  const reasons = determination.reasons ?? [];
  if (!Array.isArray(reasons)) throw new Error('Determination reasons must be an array.');
  const reasonCodes = uniqueSorted(reasons.map((reason) => {
    if (!reason || typeof reason !== 'object' || typeof reason.code !== 'string') {
      throw new Error('Each reason needs a code.');
    }
    return reason.code;
  }));
  const rulesCited = uniqueSorted(reasons.flatMap((reason) => {
    const rules = reason.rules ?? [];
    if (!Array.isArray(rules)) throw new Error('Each reason rules member must be an array.');
    return rules;
  }));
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
      category: cleanFact(category, 'facts.category'),
      region: cleanFact(region, 'facts.region'),
      channel: cleanFact(channel, 'facts.channel'),
    },
  };
  if (notes !== undefined && notes !== null) {
    if (typeof notes !== 'string') throw new Error('notes must be a string.');
    const trimmed = notes.trim();
    if (trimmed.length > 0) record.notes = safeText(trimmed, 'notes', 500);
  }
  record.summary = precedentSummary(record);
  return validatePrecedentRecord(record);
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
    for (const record of records) {
      try {
        validatePrecedentRecord(record);
      } catch (error) {
        throw new Error(`Unsafe precedent register line: ${error.message}`);
      }
    }
    return records;
  }

  append(record) {
    if (!record || record.kind !== 'precedent' || typeof record.precedent_id !== 'string') {
      throw new Error('Only precedent records can be appended.');
    }
    validatePrecedentRecord(record);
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
