import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['verified-proof-matching'];

test('golden verified proof payload passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.bestTagMatch >= 0.8);
  const cli = runGateCli('verified-proof-matching', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields or empty selectedProofIds fail closed via CLI', () => {
  const cli = runGateCli('verified-proof-matching', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('ephemeral host pomf2.lain.la triggers EPHEMERAL_OR_UNTRUSTED_PROOF_HOST', () => {
  const p = clone(BASE);
  p.draftText += '\nAudit PDF: https://pomf2.lain.la/f/rl8fr74l.pdf';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'EPHEMERAL_OR_UNTRUSTED_PROOF_HOST'));
});

test('invented metric (91,4/100 or 120 clients) rejects as INVENTED_METRIC_DETECTED', () => {
  const p = clone(BASE);
  p.draftText += '\nWe scored 91,4/100 with 120 clients.';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'INVENTED_METRIC_DETECTED'));
});

test('tag match < 0.80 rejects as PROOF_TAG_MATCH_TOO_LOW', () => {
  const p = clone(BASE);
  p.briefTags = ['maschinenbau', 'metall', 'kunststoff', 'seo', 'de'];
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PROOF_TAG_MATCH_TOO_LOW'));
});

test('standalone income-engine root URL fails closed', () => {
  const p = clone(BASE);
  p.selectedProofIds = ['proof_income_engine_site'];
  p.briefTags = ['github-pages', 'static-site', 'en', 'documentation'];
  p.draftText = 'See https://codered-dot.github.io/income-engine/';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'ROOT_URL_NOT_STANDALONE_PROOF'));
});

test('Tasdit or Alireza identity in sender/draft rejects with brand violation', () => {
  const p = clone(BASE);
  p.outboundSenderName = 'Tasdit';
  p.outboundSenderEmail = 'tasdit44@gmail.com';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'SENDER_IDENTITY_MISMATCH'));
  assert.ok(res.errors.some((e) => e.code === 'BRAND_IDENTITY_VIOLATION'));
});

test('selecting 3 proofs rejects with PROOF_COUNT_OUT_OF_RANGE', () => {
  const p = clone(BASE);
  p.selectedProofIds.push('proof_agent_proof_offer');
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PROOF_COUNT_OUT_OF_RANGE'));
});
