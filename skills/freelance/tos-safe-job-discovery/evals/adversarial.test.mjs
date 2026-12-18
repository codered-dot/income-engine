import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['tos-safe-job-discovery'];

test('golden discovery payload passes via evaluate and CLI exit 0', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  const cli = runGateCli('tos-safe-job-discovery', clone(BASE), NOW);
  assert.equal(cli.status, 0);
  assert.equal(cli.result.ok, true);
});

test('missing required fields fail closed via CLI with exit 1', () => {
  const cli = runGateCli('tos-safe-job-discovery', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
  assert.ok(cli.result.errors.some((e) => e.code === 'MISSING_REQUIRED_FIELD'));
});

test('upwork is strictly disabled as unconfirmed platform', () => {
  const p = clone(BASE);
  p.channel = 'upwork';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'UNCONFIRMED_PLATFORM_DISABLED'));
});

test('apify is rejected as proof channel rather than job board', () => {
  const p = clone(BASE);
  p.channel = 'apify';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PROOF_CHANNEL_NOT_JOB_BOARD'));
});

test('freelancer blocked without $20-free written API waiver', () => {
  const p = clone(BASE);
  p.channel = 'freelancer';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PLATFORM_TOS_AND_DEPOSIT_BLOCKED'));
});

test('contra fails closed until verifiedHandle is recorded', () => {
  const p = clone(BASE);
  p.channel = 'contra';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'UNVERIFIED_ACCOUNT_HANDLE'));
});

test('mirror aggregator primarySourceUrl triggers MIRROR_ONLY_UNVERIFIED', () => {
  const p = clone(BASE);
  p.primarySourceUrl = 'https://agentopsboard.com/jobs/n8n-sheets-guard';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'MIRROR_ONLY_UNVERIFIED'));
});

test('invited_email without explicit invite quote or expired attestation fails closed', () => {
  const p = clone(BASE);
  p.channel = 'invited_email';
  p.primarySourceUrl = 'https://community.n8n.io/t/sheets-guard/123';
  p.explicitEmailInviteQuote = '';
  p.attestationOrImapOk = true;
  p.attestationExpiresAt = '2026-12-18T01:00:00Z';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'COLD_EMAIL_FORBIDDEN'));
  assert.ok(res.errors.some((e) => e.code === 'ATTESTATION_EXPIRED'));
});

test('dead or >6h sessionHealth on freelancermap fails closed', () => {
  const p = clone(BASE);
  p.sessionHealth = { checkedAt: '2026-12-18T01:00:00Z', ok: false };
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'SESSION_UNVERIFIED_FAIL_CLOSED'));

  const p2 = clone(BASE);
  p2.sessionHealth = { checkedAt: '2026-12-17T12:00:00Z', ok: true };
  assert.ok(evaluate(p2, { now: NOW }).errors.some((e) => e.code === 'SESSION_UNVERIFIED_FAIL_CLOSED'));
});

test('stale rule check (>168h), spend > 0, Iranian market, and duplicate job all fail closed', () => {
  const stale = clone(BASE);
  stale.ruleCheckedAt = '2026-12-01T00:00:00Z';
  assert.ok(evaluate(stale, { now: NOW }).errors.some((e) => e.code === 'RULE_CHECK_STALE'));

  const spend = clone(BASE);
  spend.spendCents = 2000;
  assert.ok(evaluate(spend, { now: NOW }).errors.some((e) => e.code === 'SPEND_FORBIDDEN'));

  const iran = clone(BASE);
  iran.market = 'IR';
  iran.primarySourceUrl = 'https://example.ir/job/1';
  assert.ok(evaluate(iran, { now: NOW }).errors.some((e) => e.code === 'RESTRICTED_MARKET_VIOLATION'));

  const dup = clone(BASE);
  dup.seenJobKeys.push(`freelancermap|dach logistik gmbh|google sheets webhook guard & apps script data validation|${BASE.primarySourceUrl}`);
  assert.ok(evaluate(dup, { now: NOW }).errors.some((e) => e.code === 'DUPLICATE_JOB'));
});

test('quota cap exhaustion and crowded stale ads fail closed', () => {
  const q = clone(BASE);
  q.quotaUsage.day = 1;
  assert.ok(evaluate(q, { now: NOW }).errors.some((e) => e.code === 'QUOTA_CAP_EXCEEDED'));

  const crowded = clone(BASE);
  crowded.postedAt = '2026-12-17T06:00:00Z';
  crowded.proposalCount = 26;
  assert.ok(evaluate(crowded, { now: NOW }).errors.some((e) => e.code === 'STALE_CROWDED_JOB'));
});
