import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Ledger, jobIdFor } from '../lib/ledger.mjs';
import { scoreJob } from '../lib/scorer.mjs';
import { priceJob, applyDiscount, convertToEur } from '../lib/pricer.mjs';
import { evaluateDraftGate, assertSendAllowed } from '../lib/compliance.mjs';
import { checkCaps } from '../lib/caps.mjs';
import { nextPassDelayMs, passesPerHourRange } from '../lib/rhythm.mjs';
import { buildDeliveryPlan, enqueueDelivery } from '../lib/delivery.mjs';
import { SERVICE_IDS } from '../config/services.mjs';
import { PLATFORMS } from '../config/platforms.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentDir = path.resolve(here, '..');
const saved = JSON.parse(fs.readFileSync(path.join(agentDir, 'data', 'dry-run-jobs.json'), 'utf8'));
const byRef = Object.fromEntries(saved.jobs.map((job) => [job.id, job]));
const NOW = '2026-12-16T03:30:00.000Z';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'freelance-agent-'));

test('ledger deduplicates jobs, proposals and logs refusals', () => {
  const ledger = new Ledger(tmp());
  const job = byRef.j01;
  assert.equal(ledger.recordJobSeen(job, { now: NOW }).duplicate, false);
  assert.equal(ledger.recordJobSeen(job, { now: NOW }).duplicate, true);
  assert.equal(ledger.jobs().length, 1);
  assert.equal(ledger.recordProposal(jobIdFor(job), { platform: job.platform, price: '$149 USD' }, NOW).duplicate, false);
  assert.equal(ledger.recordProposal(jobIdFor(job), { platform: job.platform, price: '$149 USD' }, NOW).duplicate, true);
  assert.equal(ledger.proposals().length, 1);
  ledger.refuse({ platform: job.platform, jobId: jobIdFor(job), stage: 'cap', reason: 'daily_cap_reached' }, NOW);
  assert.equal(ledger.refusals().length, 1);
  assert.equal(ledger.refusals()[0].reason, 'daily_cap_reached');
  assert.ok(ledger.actions().some((a) => a.type === 'dedupe_skip'));
});

test('caps enforce daily, weekly, min interval and platform restrictions', () => {
  const ledger = new Ledger(tmp());
  for (let i = 0; i < 3; i++) ledger.action({ type: 'proposal_drafted', platform: 'upwork' }, NOW);
  const up = checkCaps({ platform: 'upwork', ledger, now: NOW });
  assert.equal(up.allowed, false);
  assert.equal(up.reason, 'daily_cap_reached');

  const weeklyLedger = new Ledger(tmp());
  for (let i = 0; i < 25; i++) weeklyLedger.action({ type: 'proposal_drafted', platform: 'contra' }, '2026-12-15T10:00:00.000Z');
  const weekly = checkCaps({ platform: 'contra', ledger: weeklyLedger, now: NOW });
  assert.equal(weekly.allowed, false);
  assert.equal(weekly.reason, 'weekly_cap_reached');

  const oneLedger = new Ledger(tmp());
  oneLedger.action({ type: 'proposal_drafted', platform: 'upwork' }, NOW);
  assert.equal(checkCaps({ platform: 'upwork', ledger: oneLedger, now: NOW }).reason, 'min_interval_active');
  assert.equal(checkCaps({ platform: 'upwork', ledger: oneLedger, now: NOW, enforceMinInterval: false }).allowed, true);
  oneLedger.action({ type: 'proposal_drafted', platform: 'freelancer' }, NOW);
  assert.equal(checkCaps({ platform: 'freelancer', ledger: oneLedger, now: NOW, enforceMinInterval: false }).reason, 'daily_cap_reached');

  const locked = checkCaps({ platform: 'contra', ledger: new Ledger(tmp()), now: NOW, restrictions: { contra: 'test stop' } });
  assert.equal(locked.allowed, false);
  assert.equal(locked.reason, 'platform_restriction_active');
  assert.equal(checkCaps({ platform: 'unknown', ledger, now: NOW }).reason, 'platform_not_supported');
});

test('scorer accepts real fits and rejects garbage, off-scope, location and personal-data jobs', () => {
  assert.equal(scoreJob(byRef.j01).status, 'eligible');
  assert.equal(scoreJob(byRef.j01).serviceId, 'audit');
  assert.ok(scoreJob(byRef.j03).score >= 90);
  const garbage = scoreJob({
    platform: 'upwork', title: 'Logo and Instagram ads', url: 'https://example.com/job',
    description: 'Need a designer to create a logo and run Instagram ads for our fashion brand. Please send a portfolio and price.'
  });
  assert.equal(garbage.status, 'rejected');
  assert.equal(garbage.serviceId, null);
  assert.equal(scoreJob(byRef.j08).status, 'rejected');
  assert.ok(scoreJob(byRef.j08).hardFlags.includes('location_restriction'));
  assert.equal(scoreJob(byRef.j11).status, 'rejected');
  assert.ok(scoreJob(byRef.j11).hardFlags.includes('out_of_scope_creative_video'));
  assert.equal(scoreJob(byRef.j09).status, 'rejected');
  assert.ok(scoreJob(byRef.j09).hardFlags.includes('personal_data_scraping'));
  assert.equal(scoreJob({ platform: 'upwork', title: '', url: '', description: '' }).status, 'rejected');
  assert.equal(scoreJob({ ...byRef.j01, platform: 'unknown' }).status, 'rejected');
});

test('pricer keeps floors, adds scope, converts currency and refuses low budgets', () => {
  const audit = priceJob(byRef.j01, 'audit');
  assert.equal(audit.refused, false);
  assert.equal(audit.tier, 'small');
  assert.equal(audit.amountEur, 149);
  assert.equal(audit.formatted, '$149 USD');
  assert.equal(audit.deliveryLabel, '24 hours');

  const combined = priceJob(byRef.j02, 'audit');
  assert.equal(combined.refused, false);
  assert.equal(combined.tier, 'small');
  assert.equal(combined.amountEur, 149);
  assert.equal(combined.deliveryDays, 1);
  assert.ok(combined.addons.some((a) => a.id === 'schema_setup'));

  const sheets = priceJob(byRef.j03, 'sheets_apps_script');
  assert.equal(sheets.tier, 'high');
  assert.equal(sheets.amountEur, 499);
  assert.equal(sheets.formatted, '$499 USD');
  assert.ok(sheets.addons.some((a) => a.id === 'complex_repair'));

  const low = priceJob(byRef.j06, 'static_site');
  assert.equal(low.refused, true);
  assert.equal(low.reason, 'below_floor');
  assert.equal(low.floor, 349);
  assert.equal(low.budgetMaxEur, 300);

  const inr = priceJob(byRef.j13, 'audit');
  assert.equal(inr.refused, true);
  assert.equal(inr.reason, 'below_floor');

  const unknown = priceJob({ ...byRef.j01, budget: { currency: 'XYZ', min: 500, max: 500, basis: 'fixed' } }, 'audit');
  assert.equal(unknown.refused, true);
  assert.equal(unknown.reason, 'unsupported_currency');

  assert.equal(convertToEur(100, 'GBP'), 115);
  assert.equal(applyDiscount(149, 0, 149).allowed, true);
  assert.equal(applyDiscount(149, 10, 149).allowed, false);
  assert.equal(applyDiscount(149, 10, 149).reason, 'below_floor');
});

test('compliance gate allows drafts only and refuses unsupported live sends', () => {
  const up = evaluateDraftGate('upwork');
  assert.equal(up.allowedDraft, true);
  assert.equal(up.liveSendAllowed, false);
  assert.equal(up.draftChannel, 'upwork_mcp_draft');
  assert.equal(evaluateDraftGate('peopleperhour').reason, 'manual_only_draft_for_logged_in_session');
  assert.equal(evaluateDraftGate('jobbers').allowedDraft, false);
  assert.equal(evaluateDraftGate('unknown').allowedDraft, false);

  assert.equal(assertSendAllowed({ platform: 'linkedin', channel: 'linkedin_api' }).allowed, false);
  assert.equal(assertSendAllowed({ platform: 'linkedin', channel: 'linkedin_api' }).reason, 'manual_only_no_automated_send');
  assert.equal(assertSendAllowed({ platform: 'fiverr', channel: 'fiverr_authorized_api' }).allowed, false);
  assert.ok(assertSendAllowed({ platform: 'fiverr', channel: 'fiverr_authorized_api' }).reason.includes('no_seller_proposal_api'));
  assert.equal(assertSendAllowed({ platform: 'contra', channel: 'contra_mcp_confirmed' }).reason, 'human_confirmation_required');
  assert.equal(assertSendAllowed({ platform: 'contra', channel: 'contra_mcp_confirmed', approvals: { contraHumanConfirmed: true } }).allowed, true);
  assert.equal(assertSendAllowed({ platform: 'upwork', channel: 'upwork_mcp_draft', approvals: { upworkHumanConfirmed: true } }).allowed, false);
  assert.equal(assertSendAllowed({ platform: 'upwork', channel: 'upwork_mcp_confirmed', approvals: { upworkHumanConfirmed: true } }).allowed, true);
  assert.equal(assertSendAllowed({ platform: 'upwork', channel: 'upwork_api' }).reason, 'upwork_api_approval_required');
  assert.equal(assertSendAllowed({ platform: 'upwork', channel: 'upwork_api', approvals: { upworkApiApproved: true } }).allowed, true);
  assert.equal(assertSendAllowed({ platform: 'guru', channel: 'guru_approved_api' }).reason, 'guru_api_approval_required');
  assert.equal(assertSendAllowed({ platform: 'guru', channel: 'guru_approved_api', approvals: { guruApiApproved: true } }).allowed, true);
  assert.equal(assertSendAllowed({ platform: 'freelancer', channel: 'freelancer_api_or_mcp' }).reason, 'written_permission_required');
  assert.equal(assertSendAllowed({ platform: 'freelancer', channel: 'freelancer_api_or_mcp', approvals: { freelancerWrittenPermission: true } }).allowed, true);
});

test('rhythm is randomised between 5 and 10 minutes and gives 6 to 12 passes per hour', () => {
  assert.equal(nextPassDelayMs({ random: () => 0 }), 5 * 60000);
  assert.equal(nextPassDelayMs({ random: () => 0.5 }), 7.5 * 60000);
  assert.ok(nextPassDelayMs({ random: () => 0.999 }) < 10 * 60000);
  assert.deepEqual(passesPerHourRange(), { min: 6, max: 12 });
  let calls = [0.1, 0.8];
  const a = nextPassDelayMs({ random: () => calls.shift() });
  const b = nextPassDelayMs({ random: () => 0.9 });
  assert.notEqual(a, b);
});

test('delivery queue has do, deliver, revise and close checklists for every service', () => {
  for (const id of SERVICE_IDS) {
    const plan = buildDeliveryPlan(id, { id: 'j01' });
    assert.deepEqual(plan.phases.map((p) => p.phase), ['do', 'deliver', 'revise', 'close']);
    assert.ok(plan.phases[0].checklist.length >= 5);
    assert.ok(plan.phases.some((p) => p.phase === 'revise'));
  }
  const ledger = new Ledger(tmp());
  enqueueDelivery(ledger, { id: 'j01', jobId: 'job_x', platform: 'upwork' }, 'audit', NOW);
  assert.ok(ledger.actions().some((a) => a.type === 'delivery_queued'));
});

test('dry run processes 20 real jobs, drafts 4, stops dupes and sends nothing', () => {
  const stateDir = tmp();
  const run = () => execFileSync(process.execPath, [
    path.join(agentDir, 'run-dry-run.mjs'), '--fresh', '--now', NOW, '--state-dir', stateDir,
    '--jobs', path.join(agentDir, 'data', 'dry-run-jobs.json')
  ], { cwd: agentDir, encoding: 'utf8' });
  const first = JSON.parse(run().split('\n').slice(0, -1).join('\n'));
  assert.equal(first.jobs, 20);
  assert.equal(first.proposals, 4);
  const ledger = new Ledger(stateDir);
  assert.equal(ledger.jobs().length, 20);
  assert.equal(ledger.proposals().length, 4);
  assert.equal(ledger.refusals().length, 16);
  assert.deepEqual(ledger.proposals().map((p) => p.ref).sort(), ['j01', 'j02', 'j03', 'j05']);
  assert.ok(ledger.proposals().every((p) => p.gate.liveSendAllowed === false));
  assert.ok(ledger.actions().every((a) => !String(a.type).includes('send')));
  assert.ok(ledger.refusals().some((r) => r.stage === 'cap' && r.reason === 'daily_cap_reached' && r.platform === 'freelancer'));
  assert.ok(ledger.refusals().some((r) => r.stage === 'score' && r.refusalCode === 'STACK_NOT_OFFERED' && r.ref === 'j06'));
  assert.ok(ledger.refusals().some((r) => r.ref === 'j08' && r.stage === 'score'));
  const report = fs.readFileSync(path.join(stateDir, 'dry-run-report.md'), 'utf8');
  assert.ok(report.includes('YES draft only; live send NO'));
  assert.ok(report.includes('Exact proposal text:'));

  // Second run without --fresh: no duplicate job or proposal rows.
  execFileSync(process.execPath, [
    path.join(agentDir, 'run-dry-run.mjs'), '--now', NOW, '--state-dir', stateDir,
    '--jobs', path.join(agentDir, 'data', 'dry-run-jobs.json')
  ], { cwd: agentDir, encoding: 'utf8' });
  const again = new Ledger(stateDir);
  assert.equal(again.jobs().length, 20);
  assert.equal(again.proposals().length, 4);
  assert.ok(again.actions().filter((a) => a.type === 'job_seen').length === 20);
});

test('platform config has caps for every Stage 1 platform', () => {
  for (const [id, cfg] of Object.entries(PLATFORMS)) {
    assert.ok(cfg.caps && typeof cfg.caps.daily === 'number' && typeof cfg.caps.weekly === 'number', id);
    assert.ok(cfg.draftChannel, id);
  }
  assert.equal(PLATFORMS.upwork.caps.daily, 3);
  assert.equal(PLATFORMS.freelancer.caps.daily, 1);
  assert.equal(PLATFORMS.jobbers.caps.daily, 0);
});
