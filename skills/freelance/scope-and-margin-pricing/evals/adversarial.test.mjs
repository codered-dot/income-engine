import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goldenPack, runSkillGate, codes } from '../../lib/fixtures.mjs';

const SKILL = 'scope-and-margin-pricing';

test('golden price passes with computed cost floor, net and effective hourly', () => {
  const r = runSkillGate(SKILL, goldenPack());
  assert.equal(r.status, 0, JSON.stringify(r.out));
  assert.equal(r.out.ok, true);
  assert.equal(r.out.evidence.priceEur, 690);
  assert.equal(r.out.evidence.costFloor, 568.75);
  assert.equal(r.out.evidence.effectiveHourlyEur, 98.57);
});

test('price below hours × rate × risk buffer fails', () => {
  const p = goldenPack();
  p.pricing.priceEur = 300;
  p.offerBook.tiers.find((t) => t.id === 'T2').priceEur = 300;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PRICING_BELOW_COST'));
});

test('milestones that do not sum to 100 fail', () => {
  const p = goldenPack();
  p.pricing.milestones[0].sharePct = 20;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PRICING_MILESTONE_SUM'));
});

test('fewer than two out-of-scope items fail', () => {
  const p = goldenPack();
  p.pricing.outOfScope = ['WhatsApp and voice agents'];
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PRICING_OUT_OF_SCOPE'));
});

test('price that does not match the chosen tier fails', () => {
  const p = goldenPack();
  p.pricing.priceEur = 691;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PRICING_TIER_MISMATCH'));
});

test('low effective hourly after a platform fee fails', () => {
  const p = goldenPack();
  p.pricing.platformFeePct = 45;
  p.pricing.priceEur = 690;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PRICING_EFFECTIVE_HOURLY_LOW'));
});
