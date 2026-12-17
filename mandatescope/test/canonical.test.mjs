import test from 'node:test';
import assert from 'node:assert/strict';
import { CanonicalError, canonicalBytes, canonicalize } from '../src/canonical.js';

test('canonical JSON sorts keys at every level and removes whitespace', () => {
  const value = { b: 1, a: { z: true, c: [3, { y: 'x', k: null }] } };
  assert.equal(canonicalize(value), '{"a":{"c":[3,{"k":null,"y":"x"}],"z":true},"b":1}');
});

test('canonical JSON preserves array order and escapes strings', () => {
  assert.equal(canonicalize(['b', 'a']), '["b","a"]');
  assert.equal(canonicalize('a"b\nc'), '"a\\"b\\nc"');
  assert.equal(canonicalize('\u00e9'), '"\u00e9"');
});

test('canonical JSON omits undefined members of objects', () => {
  assert.equal(canonicalize({ a: 1, b: undefined, c: { d: undefined, e: 2 } }), '{"a":1,"c":{"e":2}}');
});

test('canonical JSON turns negative zero into zero', () => {
  assert.equal(canonicalize(-0), '0');
});

test('canonical JSON rejects floats, non-finite numbers and unsafe integers', () => {
  assert.throws(() => canonicalize(1.5), CanonicalError);
  assert.throws(() => canonicalize(Number.NaN), CanonicalError);
  assert.throws(() => canonicalize(Number.POSITIVE_INFINITY), CanonicalError);
  assert.throws(() => canonicalize(Number.MAX_SAFE_INTEGER + 1), CanonicalError);
});

test('canonical JSON rejects unsupported types', () => {
  assert.throws(() => canonicalize(BigInt(1)), CanonicalError);
  assert.throws(() => canonicalize(new Date()), CanonicalError);
  assert.throws(() => canonicalize(() => 1), CanonicalError);
  assert.throws(() => canonicalize(undefined), CanonicalError);
  assert.throws(() => canonicalize([undefined]), CanonicalError);
});

test('canonical bytes are identical for objects built in different key orders', () => {
  const one = canonicalBytes({ b: 2, a: [1, { d: 'x', c: 'y' }] });
  const two = canonicalBytes({ a: [1, { c: 'y', d: 'x' }], b: 2 });
  assert.deepEqual(one, two);
  assert.equal(one.toString('utf8'), '{"a":[1,{"c":"y","d":"x"}],"b":2}');
});
