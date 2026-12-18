import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['pipeline-and-contract-tracker'];

test('golden DELIVERED -> PAID transition with settlement proof passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.evidence.verifiedRevenueDeltaCents, 69000);
  const cli = runGateCli('pipeline-and-contract-tracker', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('pipeline-and-contract-tracker', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('skipping stages (SENT -> PAID without CONTRACTED/DELIVERED) fails INVALID_STAGE_TRANSITION', () => {
  const skip = clone(BASE);
  skip.currentStage = 'SENT';
  skip.targetStage = 'PAID';
  assert.ok(evaluate(skip, { now: NOW }).errors.some((e) => e.code === 'INVALID_STAGE_TRANSITION'));
});

test('recognizing revenue on CONTRACTED or DELIVERED prior to PAID fails PREMATURE_REVENUE_RECOGNITION', () => {
  const premature = clone(BASE);
  premature.currentStage = 'SCOPING';
  premature.targetStage = 'CONTRACTED';
  premature.revenueEurCentsAfter = 69000;
  premature.transitionEvidence.platformOrderOrSignedRef = 'signed_order_1';
  assert.ok(evaluate(premature, { now: NOW }).errors.some((e) => e.code === 'PREMATURE_REVENUE_RECOGNITION'));
});

test('PAID without settlementRef or with mismatched ledger sum fails closed', () => {
  const noRef = clone(BASE);
  noRef.transitionEvidence.settlementRef = '';
  assert.ok(evaluate(noRef, { now: NOW }).errors.some((e) => e.code === 'MISSING_REQUIRED_FIELD'));

  const badSum = clone(BASE);
  badSum.revenueEurCentsAfter = 70000;
  assert.ok(evaluate(badSum, { now: NOW }).errors.some((e) => e.code === 'REVENUE_LEDGER_MISMATCH'));
});

test('floating-point money value or synthetic test flag fails closed', () => {
  const floatVal = clone(BASE);
  floatVal.settledNetCents = 690.5;
  assert.ok(evaluate(floatVal, { now: NOW }).errors.some((e) => e.code === 'NON_INTEGER_MONEY_FIELD'));

  const synth = clone(BASE);
  synth.isSyntheticTest = true;
  assert.ok(evaluate(synth, { now: NOW }).errors.some((e) => e.code === 'SYNTHETIC_TEST_IN_LIVE_LEDGER'));
});
