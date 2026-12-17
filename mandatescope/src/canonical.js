// Canonical JSON for MandateScope, version 1.
//
// Deterministic bytes for hashing and signing. The rules are deliberately
// narrow so that every implementation can reproduce them without a float
// formatter: object keys sort by UTF-16 code units, no whitespace, integers
// only (money is always an integer count of minor units), UTF-8 output.
// `undefined` members are omitted. Everything else is rejected.

export class CanonicalError extends TypeError {}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function canonicalize(value) {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'number') {
    if (!Number.isFinite(value)) throw new CanonicalError('Non-finite numbers are not allowed.');
    if (!Number.isSafeInteger(value)) {
      throw new CanonicalError('Only safe integers are allowed. Amounts are integer minor units.');
    }
    return String(value);
  }
  if (type === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    const parts = [];
    for (let index = 0; index < value.length; index += 1) {
      if (!(index in value)) throw new CanonicalError('Sparse arrays are not allowed.');
      parts.push(canonicalize(value[index]));
    }
    return '[' + parts.join(',') + ']';
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
  }
  throw new CanonicalError('Unsupported value type: ' + type);
}

export function canonicalBytes(value) {
  return Buffer.from(canonicalize(value), 'utf8');
}
