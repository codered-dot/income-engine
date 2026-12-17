import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goldenPack, runSkillGate, codes } from '../../lib/fixtures.mjs';

const SKILL = 'offer-positioning-and-proof-index';

test('golden positioning pack passes', () => {
  const r = runSkillGate(SKILL, goldenPack());
  assert.equal(r.status, 0, JSON.stringify(r.out));
  assert.equal(r.out.skill, SKILL);
  assert.equal(r.out.ok, true);
  assert.equal(r.out.evidence.proofs, 2);
});

test('real name on a non-exception platform profile fails', () => {
  const p = goldenPack();
  p.offerBook.profiles.find((x) => x.platform === 'freelancer').displayName = 'Alireza A.';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PROFILE_NOT_CODERED'));
  assert.ok(!codes(r.out).includes('GATE_CRASHED'));
});

test('temporary file host as proof fails', () => {
  const p = goldenPack();
  p.offerBook.proofIndex[0].url = 'https://pomf2.lain.la/f/rl8fr74l.pdf';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PROOF_HOST_UNSTABLE'));
});

test('tier below service floor fails', () => {
  const p = goldenPack();
  p.offerBook.tiers[0].priceEur = 99;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('OFFER_BELOW_FLOOR'));
});

test('missing profile for an account platform fails', () => {
  const p = goldenPack();
  p.offerBook.profiles = p.offerBook.profiles.filter((x) => x.platform !== 'hubstaff');
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PROFILE_MISSING'));
});

test('proof claim without a metric fails', () => {
  const p = goldenPack();
  p.offerBook.proofIndex[1].claim = 'Great case study that shows strong work.';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('PROOF_CLAIM_NO_METRIC'));
});
