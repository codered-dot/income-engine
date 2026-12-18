import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['lead-qualification-and-fit-scoring'];

test('golden qualification payload scores >= 75 and passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.fitScore >= 75);
  const cli = runGateCli('lead-qualification-and-fit-scoring', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('lead-qualification-and-fit-scoring', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
  assert.ok(cli.result.errors.some((e) => e.code === 'MISSING_REQUIRED_FIELD'));
});

test('unverified payment and low hire rate (<35%) hard-reject even with high score clues', () => {
  const p = clone(BASE);
  p.platform = 'freelancer';
  p.platformExposesPaymentVerified = true;
  p.platformExposesHireRate = true;
  p.paymentVerified = false;
  p.hireRatePct = 34;
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PAYMENT_UNVERIFIED'));
  assert.ok(res.errors.some((e) => e.code === 'LOW_CLIENT_HIRE_RATE'));
});

test('hourly rate < €25/hr and fixed budget < 0.7x floor hard-reject', () => {
  const h = clone(BASE);
  h.budgetType = 'hourly';
  h.budgetCents = 2400;
  assert.ok(evaluate(h, { now: NOW }).errors.some((e) => e.code === 'HOURLY_RATE_TOO_LOW'));

  const f = clone(BASE);
  f.budgetType = 'fixed';
  f.budgetCents = 48000;
  assert.ok(evaluate(f, { now: NOW }).errors.some((e) => e.code === 'BUDGET_BELOW_07X_FLOOR'));
});

test('age > 12h with > 25 proposals rejects as STALE_CROWDED_JOB', () => {
  const p = clone(BASE);
  p.ageHours = 13;
  p.proposalCount = 26;
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'STALE_CROWDED_JOB'));
});

test('vague one-sentence spec rejects as VAGUE_SPEC_REJECT', () => {
  const p = clone(BASE);
  p.rawBriefText = 'Need someone reliable to help my team ASAP please.';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'VAGUE_SPEC_REJECT'));
});

test('unsellable category (logo design / captcha bypass / paid ads) rejects', () => {
  const p = clone(BASE);
  p.rawBriefText = 'Looking for a figma mockup and logo design plus captcha bypass script for our store.';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'OUT_OF_CATALOG_SERVICE'));
});

test('score < 75 fails even when no hard-reject trigger fires', () => {
  const p = clone(BASE);
  p.budgetType = 'fixed';
  p.budgetCents = 49000;
  p.ageHours = 60;
  p.proposalCount = 20;
  p.proofMatchCount = 0;
  p.rawBriefText = 'We want a general website setup for our company operations and some text files updated next week cleanly.';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.evidence.fitScore < 75);
  assert.ok(res.errors.some((e) => e.code === 'FIT_SCORE_BELOW_THRESHOLD'));
});

test('required non-EN/DE language fails with LANGUAGE_REQUIREMENT_MISMATCH', () => {
  const p = clone(BASE);
  p.requiredLanguages = ['pl'];
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'LANGUAGE_REQUIREMENT_MISMATCH'));
});
