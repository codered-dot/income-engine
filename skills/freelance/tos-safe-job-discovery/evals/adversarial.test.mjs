import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goldenPack, runSkillGate, codes } from '../../lib/fixtures.mjs';

const SKILL = 'tos-safe-job-discovery';

test('golden open job passes with native alert, quota and primary source', () => {
  const r = runSkillGate(SKILL, goldenPack());
  assert.equal(r.status, 0, JSON.stringify(r.out));
  assert.equal(r.out.ok, true);
  assert.equal(r.out.evidence.platform, 'freelancermap');
});

test('mirror-only listing is refused', () => {
  const p = goldenPack();
  p.job.evidence.primarySource = false;
  p.job.evidence.sourceType = 'mirror';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('JOB_NOT_PRIMARY_SOURCE'));
});

test('job older than 72 hours is refused', () => {
  const p = goldenPack();
  p.job.postedAt = '2026-12-10T08:00:00Z';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('JOB_TOO_OLD'));
});

test('job older than 12 hours with more than 25 proposals is refused', () => {
  const p = goldenPack();
  p.job.postedAt = '2026-12-17T18:00:00Z'; // 18h before now (2026-12-18T12:00Z)
  p.job.proposalsCount = 40;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('JOB_STALE_CROWDED'));
});

test('automated channel on Hubstaff Talent is refused', () => {
  const p = goldenPack();
  p.job.platform = 'hubstaff';
  p.job.url = 'https://talent.hubstaff.com/jobs/123';
  p.job.channel = 'platform_logged_in_form';
  p.job.lane = 'logged_in_form_single';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('JOB_CHANNEL_FORBIDDEN'));
  assert.ok(codes(r.out).includes('JOB_HUBSTAFF_MANUAL_ONLY'));
});

test('role that demands Polish is refused as a language gap', () => {
  const p = goldenPack();
  p.job.requiredLanguages = ['pl', 'en'];
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('JOB_LANGUAGE_GAP'));
});

test('Iranian market is refused by compliance', () => {
  const p = goldenPack();
  p.job.country = 'IR';
  p.job.client.country = 'IR';
  p.job.description = p.job.description.replace('We log leads', 'We log leads for Iranian customers');
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('RULE_PERSIAN_MARKET'));
  assert.ok(codes(r.out).includes('JOB_MARKET_OUTSIDE'));
});

test('duplicate listing and exhausted quota are refused', () => {
  const p = goldenPack();
  p.job.dedupe.alreadySent = true;
  p.job.quota.remaining = 0;
  p.job.quota.sentToday = 1;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  const c = codes(r.out);
  assert.ok(c.includes('JOB_DUPLICATE'));
  assert.ok(c.includes('JOB_QUOTA_EMPTY'));
  assert.ok(c.includes('JOB_CAP_DAILY'));
});

test('job URL on a different host is refused', () => {
  const p = goldenPack();
  p.job.url = 'https://agentopsboard.com/jobs/example';
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('JOB_HOST_MISMATCH'));
});

test('paid bid requirement is refused as spend', () => {
  const p = goldenPack();
  p.job.requiresPaidBid = true;
  p.job.bidFee = 20;
  const r = runSkillGate(SKILL, p);
  assert.equal(r.status, 1);
  assert.ok(codes(r.out).includes('RULE_ZERO_SPEND'));
});
