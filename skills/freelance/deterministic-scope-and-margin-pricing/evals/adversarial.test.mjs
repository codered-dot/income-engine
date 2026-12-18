import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['deterministic-scope-and-margin-pricing'];

test('golden pricing payload passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.effectiveHourlyNetCents >= 6500);
  const cli = runGateCli('deterministic-scope-and-margin-pricing', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('deterministic-scope-and-margin-pricing', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('quoting below service floor or below 1.25x risk buffer rejects', () => {
  const low = clone(BASE);
  low.quotedCents = 68500;
  low.milestones = [{ name: 'M1', pct: 100, amountCents: 68500 }];
  const res = evaluate(low, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'BELOW_SERVICE_FLOOR'));
  assert.ok(res.errors.some((e) => e.code === 'BELOW_RISK_BUFFERED_FORMULA'));
});

test('inflated hours pushing effective hourly < €65/hr fails closed', () => {
  const p = clone(BASE);
  p.estimatedHours = 12;
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'EFFECTIVE_HOURLY_BELOW_FLOOR'));
});

test('Fiverr fees are deducted before effective hourly and $150 min + flagship USD mapping enforced', () => {
  const validFiverrCore = {
    serviceId: 'agent_proof_core',
    platform: 'fiverr',
    currency: 'USD',
    estimatedHours: 8,
    requestedHourlyCents: 6500,
    quotedCents: 76000,
    spendCents: 0,
    milestones: [{ name: 'Full Core Fiverr milestone', pct: 100, amountCents: 76000 }],
    outOfScope: ['Voice agent prompts', 'Workspace admin']
  };
  assert.equal(evaluate(validFiverrCore, { now: NOW }).ok, true);

  const tooLowFiverr = clone(validFiverrCore);
  tooLowFiverr.serviceId = 'llms_robots';
  tooLowFiverr.estimatedHours = 1.5;
  tooLowFiverr.quotedCents = 14000;
  tooLowFiverr.milestones = [{ name: 'Full', pct: 100, amountCents: 14000 }];
  assert.ok(evaluate(tooLowFiverr, { now: NOW }).errors.some((e) => e.code === 'FIVERR_BELOW_150_MIN_LISTED'));
});

test('> 4 milestones, pct sum != 100, amount mismatch, or < 2 exclusions fail closed', () => {
  const tooMany = clone(BASE);
  tooMany.milestones = [
    { name: 'M1', pct: 20, amountCents: 13800 },
    { name: 'M2', pct: 20, amountCents: 13800 },
    { name: 'M3', pct: 20, amountCents: 13800 },
    { name: 'M4', pct: 20, amountCents: 13800 },
    { name: 'M5', pct: 20, amountCents: 13800 }
  ];
  assert.ok(evaluate(tooMany, { now: NOW }).errors.some((e) => e.code === 'TOO_MANY_MILESTONES'));

  const badSum = clone(BASE);
  badSum.milestones = [{ name: 'M1', pct: 99, amountCents: 69000 }];
  assert.ok(evaluate(badSum, { now: NOW }).errors.some((e) => e.code === 'MILESTONE_PERCENT_SUM_INVALID'));

  const badAmt = clone(BASE);
  badAmt.milestones[0].amountCents = 34000;
  assert.ok(evaluate(badAmt, { now: NOW }).errors.some((e) => e.code === 'MILESTONE_AMOUNT_SUM_MISMATCH'));

  const fewExcl = clone(BASE);
  fewExcl.outOfScope = ['Only one exclusion'];
  assert.ok(evaluate(fewExcl, { now: NOW }).errors.some((e) => e.code === 'INSUFFICIENT_EXCLUSIONS'));
});

test('tech_writing_en_de enforces €0.12/word over 1,200 words', () => {
  const p = {
    serviceId: 'tech_writing_en_de',
    platform: 'freelancermap',
    currency: 'EUR',
    estimatedHours: 2.5,
    requestedHourlyCents: 6500,
    wordCount: 2200,
    quotedCents: 20000,
    spendCents: 0,
    milestones: [{ name: 'Draft & technical edits', pct: 100, amountCents: 20000 }],
    outOfScope: ['CMS image design', 'Ad campaign setup']
  };
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.equal(res.evidence.effectiveFloorCents, 26900);
  assert.ok(res.errors.some((e) => e.code === 'BELOW_SERVICE_FLOOR'));
});
