import test from 'node:test';
import assert from 'node:assert/strict';
import { signEnvelope, verifyEnvelope, EnvelopeError } from '../src/envelope.js';
import { keyIdFromPublicJwk } from '../src/crypto.js';
import { hashClaims, verifyMandateToken, validateMandateClaims } from '../src/mandate.js';
import { T0, keyMaterial, mandateDraft, setup, tamperPayload, tamperSignature } from './helpers.mjs';

test('envelope round trip with an embedded issuer key', () => {
  const key = keyMaterial();
  const payload = { v: 'ms/1', typ: 'test', issuer: { id: 'principal:alice', key: key.publicJwk }, n: 1 };
  const signed = signEnvelope(payload, { privateJwk: key.privateJwk, typ: 'ms.test+jws' });
  assert.equal(signed.header.alg, 'EdDSA');
  assert.equal(signed.header.kid, key.kid);
  const checked = verifyEnvelope(signed.token, { expectedTyp: 'ms.test+jws' });
  assert.equal(checked.valid, true);
  assert.equal(checked.kid, key.kid);
  assert.deepEqual(checked.payload, payload);
});

test('envelope rejects a changed payload, a changed signature and a changed header', () => {
  const key = keyMaterial();
  const signed = signEnvelope({ v: 'ms/1', issuer: { key: key.publicJwk }, n: 1 }, { privateJwk: key.privateJwk, typ: 'ms.test+jws' });
  const changedPayload = tamperPayload(signed.token, (data) => { data.n = 2; });
  assert.equal(verifyEnvelope(changedPayload, { expectedTyp: 'ms.test+jws' }).valid, false);
  assert.equal(verifyEnvelope(changedPayload, { expectedTyp: 'ms.test+jws' }).error, 'bad_signature');

  const changedSig = tamperSignature(signed.token);
  assert.equal(verifyEnvelope(changedSig, { expectedTyp: 'ms.test+jws' }).error, 'bad_signature');

  const [header, payload, signature] = signed.token.split('.');
  const headerObj = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
  headerObj.alg = 'none';
  const changedHeader = `${Buffer.from(JSON.stringify(headerObj)).toString('base64url')}.${payload}.${signature}`;
  assert.equal(verifyEnvelope(changedHeader, { expectedTyp: 'ms.test+jws' }).error, 'unsupported_alg');
});

test('envelope rejects the wrong typ, the wrong key and a missing key', () => {
  const a = keyMaterial();
  const b = keyMaterial();
  const signed = signEnvelope({ v: 'ms/1', issuer: { key: a.publicJwk } }, { privateJwk: a.privateJwk, typ: 'ms.test+jws' });
  assert.equal(verifyEnvelope(signed.token, { expectedTyp: 'ms.other+jws' }).error, 'unexpected_typ');
  assert.equal(verifyEnvelope(signed.token, { expectedTyp: 'ms.test+jws', publicJwk: b.publicJwk }).error, 'kid_mismatch');
  const noKey = signEnvelope({ v: 'ms/1', n: 1 }, { privateJwk: a.privateJwk, typ: 'ms.test+jws' });
  assert.equal(verifyEnvelope(noKey.token, { expectedTyp: 'ms.test+jws' }).error, 'no_key');
  assert.equal(verifyEnvelope('not-a-token').error, 'malformed_token');
  assert.equal(verifyEnvelope('a.b').error, 'malformed_token');
  assert.equal(verifyEnvelope('e30.e30.e30').error, 'unsupported_alg');
  const headerWithAlg = Buffer.from(JSON.stringify({ alg: 'EdDSA', typ: 'ms.test+jws', kid: 'k' })).toString('base64url');
  const empty = Buffer.from('{}').toString('base64url');
  assert.equal(verifyEnvelope(`${headerWithAlg}.${empty}.AA`).error, 'no_key');
});

test('signEnvelope needs a typ and a private key', () => {
  const key = keyMaterial();
  assert.throws(() => signEnvelope({ a: 1 }, { privateJwk: key.privateJwk }), EnvelopeError);
  assert.throws(() => signEnvelope({ a: 1 }, { typ: 'ms.test+jws' }), EnvelopeError);
});

test('key identifiers are stable for one key and differ between keys', () => {
  const a = keyMaterial();
  const b = keyMaterial();
  assert.match(a.kid, /^ms_key_[A-Za-z0-9_-]+$/);
  assert.equal(keyIdFromPublicJwk(a.publicJwk), a.kid);
  assert.notEqual(a.kid, b.kid);
});

test('a signed mandate verifies and keeps a stable hash', () => {
  const s = setup();
  const checked = verifyMandateToken(s.jws, { now: T0 });
  assert.equal(checked.valid, true);
  assert.equal(checked.claims.id, 'ms_mand_TEST_0001');
  assert.equal(checked.claims.issuer.key.x, s.principal.publicJwk.x);
  assert.equal(checked.mandate_hash, s.mandate_hash);
  assert.equal(hashClaims(checked.claims), s.mandate_hash);
  assert.match(s.mandate_hash, /^sha256:[A-Za-z0-9_-]+$/);
});

test('a tampered mandate fails the signature check', () => {
  const s = setup();
  const tampered = tamperPayload(s.jws, (claims) => { claims.merchant.allow = ['evil.example']; });
  const checked = verifyMandateToken(tampered, { now: T0 });
  assert.equal(checked.valid, false);
  assert.equal(checked.errors[0].code, 'MANDATE_SIGNATURE_INVALID');
});

test('mandate validity window with a 60 second skew and without skew', () => {
  const s = setup();
  assert.equal(verifyMandateToken(s.jws, { now: '2026-12-16T23:59:30.000Z' }).valid, true);
  assert.equal(verifyMandateToken(s.jws, { now: '2026-12-16T23:58:00.000Z' }).errors[0].code, 'MANDATE_NOT_YET_VALID');
  assert.equal(verifyMandateToken(s.jws, { now: '2026-12-18T00:00:30.000Z' }).valid, true);
  assert.equal(verifyMandateToken(s.jws, { now: '2026-12-18T00:01:01.000Z' }).errors[0].code, 'MANDATE_EXPIRED');
  assert.equal(verifyMandateToken(s.jws, { now: '2026-12-16T23:58:00.000Z', clockSkewSeconds: 999999 }).valid, true);
  assert.equal(verifyMandateToken(s.jws, { now: '2026-12-16T23:59:30.000Z', clockSkewSeconds: 0 }).errors[0].code, 'MANDATE_NOT_YET_VALID');
});

test('a missing mandate token is reported as MANDATE_MISSING', () => {
  assert.equal(verifyMandateToken(undefined, { now: T0 }).errors[0].code, 'MANDATE_MISSING');
  assert.equal(verifyMandateToken('', { now: T0 }).errors[0].code, 'MANDATE_MISSING');
});

test('validateMandateClaims finds structural problems', () => {
  const s = setup();
  const base = structuredClone(s.claims);
  const codes = (patch) => validateMandateClaims({ ...structuredClone(base), ...patch }, { now: T0 }).errors.map((error) => error.code);

  assert.deepEqual(codes({}), []);
  assert.ok(codes({ v: 'ms/2' }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ typ: 'approval' }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ currency: 'eur' }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ max_amount_per_txn: 0 }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ max_amount_per_txn: 10.5 }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ max_amount_total: -1 }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ max_transactions: 0 }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ merchant: { allow: [] } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ merchant: { allow: ['https://shop.example'] } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ merchant: { allow: ['SHOP.example'] } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ merchant: { allow: ['shop.example'], deny: ['bad host'] } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ one_time: true, max_transactions: 2 }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ requires_human_approval: 'yes' }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ approval_over_amount: -5 }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ items: { allow: [{ max_qty: 1 }] } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ items: { allow: [{ sku: 'X' }], require_match: 'yes' } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ valid_from: '2026-12-18T00:00:00.000Z' }).includes('MANDATE_VALIDITY_INVERTED'));
  assert.ok(codes({ issuer: { id: 'principal:alice', key: { kty: 'RSA' } } }).includes('MANDATE_MALFORMED'));
  assert.ok(codes({ agent: { id: 'agent:x', operator: '' } }).includes('MANDATE_MALFORMED'));
});

test('a well-formed but wrongly typed token is rejected as malformed', () => {
  const s = setup();
  const wrongTyp = signEnvelope(s.claims, { privateJwk: s.principal.privateJwk, typ: 'ms.approval+jws' });
  const checked = verifyMandateToken(wrongTyp.token, { now: T0 });
  assert.equal(checked.valid, false);
  assert.equal(checked.errors[0].code, 'MANDATE_MALFORMED');
});

test('mandateDraft helper produces claims that pass validation', () => {
  const principal = keyMaterial();
  const agent = keyMaterial();
  const draft = mandateDraft(principal, agent);
  const signed = signEnvelope({ ...draft, v: 'ms/1', typ: 'mandate', issuer: { ...draft.issuer, key: principal.publicJwk } }, { privateJwk: principal.privateJwk, typ: 'ms.mandate+jws' });
  assert.equal(verifyMandateToken(signed.token, { now: T0 }).valid, true);
});
