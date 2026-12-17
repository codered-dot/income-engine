import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewDraftForSend } from '../lib/send-review.mjs';
import {
  SEND_PLATFORMS, MANUAL_QUEUE_SCHEMA, sendPolicyFor, loadQueueRecords,
  writeManualQueueRecord, runSendPass
} from '../lib/send.mjs';
import { Ledger } from '../lib/ledger.mjs';
import { scoreJob } from '../lib/scorer.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'income-engine-stage10-'));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
const sha256 = (text) => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

test('Stage 10: platform rules are recorded and banned channels are manual-only', () => {
  const freelancer = sendPolicyFor('freelancer_rss');
  assert.equal(freelancer.autoSendSupported, false);
  assert.equal(freelancer.manualQueueAllowed, true);
  assert.match(freelancer.rule.name, /§33/);
  assert.match(freelancer.rule.quote, /robot, spider, scraper/i);
  assert.match(freelancer.rule.url, /freelancer\.com/);

  const twine = sendPolicyFor('twine');
  assert.equal(twine.autoSendSupported, false);
  assert.match(twine.rule.name, /AI agents and bots/i);
  assert.match(twine.rule.quote, /permanently suspended/i);
  assert.match(twine.rule.quote, /searching or browsing Twine automatically/i);

  const upwork = sendPolicyFor('upwork');
  assert.equal(upwork.autoSendSupported, false);
  assert.equal(upwork.manualQueueAllowed, true);
  assert.match(upwork.rule.name, /automation properly/i);
  assert.match(upwork.rule.quote, /approved API key request/i);

  const pph = sendPolicyFor('peopleperhour_public');
  assert.equal(pph.autoSendSupported, false);
  assert.equal(pph.manualQueueAllowed, true);
  assert.match(pph.rule.quote, /auto-responder/i);
  assert.equal(pph.sessionEnv, 'PEOPLEPERHOUR_COOKIE');

  const malt = sendPolicyFor('malt');
  assert.equal(malt.autoSendSupported, false);
  assert.equal(malt.manualQueueAllowed, false);
  assert.match(malt.rule.name, /§10\.2/);
  assert.match(malt.rule.quote, /strictly prohibited/i);

  assert.equal(sendPolicyFor('freelancermap').autoSendSupported, true);
  assert.equal(sendPolicyFor('freelancermap').sessionEnv, 'FREELANCERMAP_COOKIE');
  assert.equal(SEND_PLATFORMS.freelancer.sessionEnv, 'FREELANCER_COOKIE');
  assert.equal(sendPolicyFor('twine').sessionEnv, 'TWINE_COOKIE');
  assert.equal(sendPolicyFor('upwork').sessionEnv, 'UPWORK_COOKIE');
  assert.equal(sendPolicyFor('malt').sessionEnv, 'MALT_COOKIE');
});

test('Stage 10: committed manual-safe queue records exist for Freelancer and Upwork with exact text and rule', () => {
  // Queue records accumulate by date; today.json is rebuilt on every run and keeps
  // only the same-day slate. The 2026-12-16 slate (with D06 and D07) stays in the archive.
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  const records = loadQueueRecords(path.join(repoRoot, 'freelance/sent/queue'));
  assert.ok(records.length >= 2, 'at least the D06 and D07 queue records exist');
  for (const [draftId, platform] of [['D06', 'freelancer_rss'], ['D07', 'upwork']]) {
    const record = records.find((r) => r.draftId === draftId);
    assert.ok(record, `${draftId} is queued`);
    assert.equal(record.schema, MANUAL_QUEUE_SCHEMA);
    assert.equal(record.status, 'awaiting_human_hand');
    assert.equal(record.platform, platform);
    assert.equal(record.review, undefined);
    assert.equal(record.humanReview.ok, true);
    assert.equal(record.exactText, fs.readFileSync(path.join(repoRoot, record.exactTextFile), 'utf8'));
    assert.equal(record.exactTextSha256, sha256(record.exactText));
    assert.equal(record.exactTextBytes, Buffer.byteLength(record.exactText, 'utf8'));
    assert.ok(record.rule && record.rule.name && record.rule.url && record.rule.quote);
    assert.ok(record.reason && record.reason.length > 30);
    assert.ok(record.listingUrl && /^https?:\/\//.test(record.listingUrl));
    assert.ok(Array.isArray(record.instructions) && record.instructions.length >= 3);
    const draft = (archived.manualQueue || []).find((d) => d.id === draftId);
    assert.ok(draft, `${draftId} is in the archived 2026-12-16 manualQueue`);
    assert.equal(draft.proposal, record.exactText);
    assert.equal(draft.sendDisposition, 'awaiting_human_hand');
    assert.equal(draft.queueRecord, `freelance/sent/queue/${path.basename(record.exactTextFile, '.txt')}.json`);
    assert.equal(draft.queueRule.url, record.rule.url);
    assert.equal(reviewDraftForSend(draft).ok, true);
  }
  for (const record of records.filter((r) => r.queuedAt >= '2026-12-17T00:00:00.000Z')) {
    assert.equal(record.status, 'awaiting_human_hand');
    assert.equal(record.exactText, fs.readFileSync(path.join(repoRoot, record.exactTextFile), 'utf8'));
    assert.equal(record.exactTextSha256, sha256(record.exactText));
    assert.ok(record.rule && record.rule.url && record.rule.quote);
  }
  const d06 = archived.manualQueue.find((d) => d.id === 'D06');
  assert.equal(d06.source, 'freelancer_rss');
  assert.match(d06.proposal, /^You wrote: "I need a clear, persuasive landing page focused exclusively on our AI training work opportunity"/);
  assert.equal(d06.sendPack.includes(d06.proposal), true);
  const d07 = archived.manualQueue.find((d) => d.id === 'D07');
  assert.equal(d07.source, 'upwork');
  assert.equal(d07.serviceId, 'sheets_apps_script');
  assert.match(d07.proposal, /^You wrote: "audit, update, and complete our existing sYlfTracker"/);
  assert.equal(d07.sendPack.includes(d07.proposal), true);
});

test('Stage 10: send rail writes manual queue records instead of failure logs and never calls the platform', async () => {
  const dir = tempDir();
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  const d06 = archived.manualQueue.find((d) => d.id === 'D06');
  const d07 = archived.manualQueue.find((d) => d.id === 'D07');
  const ledger = new Ledger(path.join(dir, 'state'));
  let fetches = 0;
  const fetchImpl = async () => { fetches += 1; throw new Error('queue path must not call the network'); };
  const summary = await runSendPass({
    drafts: [d06, d07], sentDir: path.join(dir, 'sent'), ledger,
    now: '2026-12-16T10:30:00.000Z', env: {}, fetchImpl, captureFailureText: false
  });
  assert.equal(fetches, 0);
  assert.equal(summary.sent.length, 0);
  assert.equal(summary.queued.length, 2);
  assert.equal(summary.failed.length, 0);
  assert.equal(summary.refused.length, 0);
  assert.deepEqual(summary.queued.map((x) => x.draftId), ['D06', 'D07']);
  assert.ok(summary.queued.every((x) => x.outcome === 'awaiting_human_hand' && x.rule && x.queueFile && x.exactTextSha256));
  const failures = path.join(dir, 'sent', 'failures', '2026-12-16.jsonl');
  assert.equal(fs.existsSync(failures), false, 'queueing is not a failure');
  const records = loadQueueRecords(path.join(dir, 'sent', 'queue'));
  assert.equal(records.length, 2);
  assert.equal(records[0].status, 'awaiting_human_hand');
  assert.ok(fs.existsSync(path.join(dir, 'sent', 'queue', '2026-12-16-D06.txt')));
  assert.ok(fs.existsSync(path.join(dir, 'sent', 'queue', '2026-12-16-D07.txt')));
  const second = await runSendPass({
    drafts: [d06, d07], sentDir: path.join(dir, 'sent'), ledger,
    now: '2026-12-16T10:31:00.000Z', env: {}, fetchImpl, captureFailureText: false
  });
  assert.equal(second.queued.length, 0);
  assert.deepEqual(second.skipped.map((x) => x.outcome), ['already_queued', 'already_queued']);
  assert.equal(loadQueueRecords(path.join(dir, 'sent', 'queue')).length, 2);
});

test('Stage 10: writeManualQueueRecord refuses to overwrite different text for one draft', () => {
  const dir = tempDir();
  const draft = {
    id: 'QX1', source: 'freelancer_rss', url: 'https://example.test/job',
    title: 'Landing page copy', price: '$499 USD', amountEur: 460, currency: 'USD', language: 'en',
    tier: 'high', serviceId: 'landing_page_copy', jobId: 'job_x',
    quote: 'I need a landing page',
    proposal: 'You wrote: "I need a landing page". I can write it.\n\nCan you send the brief?'
  };
  const first = writeManualQueueRecord({ queueDir: path.join(dir, 'queue'), repoRoot: dir, draft, queuedAt: '2026-12-16T10:00:00.000Z', review: { ok: true } });
  assert.equal(first.existing, false);
  assert.equal(first.record.status, 'awaiting_human_hand');
  const same = writeManualQueueRecord({ queueDir: path.join(dir, 'queue'), repoRoot: dir, draft, queuedAt: '2026-12-16T10:00:01.000Z', review: { ok: true } });
  assert.equal(same.existing, true);
  assert.throws(() => writeManualQueueRecord({
    queueDir: path.join(dir, 'queue'), repoRoot: dir, queuedAt: '2026-12-16T10:00:00.000Z',
    draft: { ...draft, proposal: 'You wrote: "I need a landing page". Changed text.\n\nCan you send the brief?' },
    review: { ok: true }
  }), /different text/);
});

test('Stage 10: committed funnel shows sent per platform and awaiting human hand per platform', () => {
  const today = readJson('data/proposals/today.json');
  // today.json is rebuilt on every pass. The 2026-12-16 funnel is checked in the
  // dated archive; today.json is checked for invariants that hold on any day.
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  const records = loadQueueRecords(path.join(repoRoot, 'freelance/sent/queue'));
  assert.equal(today.outcomes.sent, 1);
  assert.equal(today.outcomes.pipelineValueEur, 299);
  assert.equal(today.digest.sent, 1);
  assert.equal(today.digest.draftStatuses.D05, undefined, 'the sent 2026-12-16 slate is archived, not carried into a new day');
  assert.deepEqual(today.sendFunnel.sentByPlatform, { freelancermap: 1 });
  assert.deepEqual(today.sendFunnel.confirmedByPlatform, { freelancermap: 1 });
  assert.equal(today.sendFunnel.draftsInToday, today.drafts.length);
  assert.equal(today.sendFunnel.awaitingHumanHand, today.drafts.filter((d) => d.sendDisposition === 'awaiting_human_hand').length);
  assert.equal(Object.values(today.sendFunnel.queuedByPlatform).reduce((a, b) => a + b, 0), records.length, 'queuedByPlatform counts every committed queue record');
  assert.ok(today.sendFunnel.queuedByPlatform.freelancer_rss >= 1);
  assert.ok(today.sendFunnel.queuedByPlatform.upwork >= 1);
  assert.equal(today.sendAudit.queued.length, today.sendFunnel.queuedForHumanThisPass);
  assert.equal(archived.digest.draftStatuses.D05, 'sent');
  assert.deepEqual(archived.sendFunnel.sentByPlatform, { freelancermap: 1 });
  assert.deepEqual(archived.sendFunnel.confirmedByPlatform, { freelancermap: 1 });
  assert.deepEqual(archived.sendFunnel.queuedByPlatform, { freelancer_rss: 1, upwork: 1 });
  assert.equal(archived.sendFunnel.awaitingHumanHand, 2);
  assert.equal(archived.sendFunnel.draftsInToday, 5);
  assert.equal(archived.drafts.length, 5);
  assert.equal(archived.manualQueue.length, 2);
  assert.ok(archived.sendFunnel.sendablePlatforms.includes('freelancermap'));
  assert.ok(archived.sendFunnel.automationBlockedPlatforms.includes('freelancer_rss'));
  assert.ok(archived.sendFunnel.automationBlockedPlatforms.includes('upwork'));
  assert.equal(archived.sendAudit.queued.length, 2);
  const record = readJson('freelance/sent/2026-12-16-D05.json');
  assert.equal(record.status, 'confirmed');
  assert.equal(record.draftId, 'D05');
  assert.equal(archived.drafts.find((d) => d.id === 'D05').proposal, record.exactText);
});

test('Stage 10: channel status and D05 reply check are written honestly', () => {
  const status = readJson('freelance/channels/2026-12-16.json');
  assert.deepEqual(Object.keys(status.channels).sort(), ['freelancer', 'freelancermap', 'malt', 'peopleperhour', 'twine', 'upwork']);
  assert.equal(status.channels.freelancermap.status, 'proven_send');
  assert.equal(status.channels.freelancer.status, 'manual_queue_only');
  assert.equal(status.channels.upwork.status, 'manual_queue_only');
  assert.equal(status.channels.twine.status, 'blocked_automation_and_no_fitting_listing');
  assert.equal(status.channels.peopleperhour.status, 'manual_queue_only_no_active_fitting_listing');
  assert.equal(status.channels.peopleperhour.secretStored, false);
  assert.equal(status.channels.peopleperhour.signIn, 'declined_now');
  assert.equal(status.channels.malt.status, 'blocked_no_account_evidence_and_no_public_listings');
  for (const key of Object.keys(status.channels)) {
    const c = status.channels[key];
    assert.ok(c.reason && c.reason.length > 30, `${key} has a written reason`);
    if (key !== 'freelancermap') assert.ok(c.rule && c.rule.name && c.rule.url && c.rule.quote, `${key} rule`);
  }
  const check = readJson('freelance/sent/2026-12-16-D05-reply-check.json');
  assert.equal(check.conversationId, 5360020);
  assert.equal(check.stateChange, false);
  assert.equal(check.quoteTier, 'Middle package');
  assert.equal(check.quotePriceEur, 299);
  if (check.needsHuman) {
    // Soft record: the session was spent or the request failed, so the reply state
    // is unknown and must not be claimed as "no reply".
    assert.equal(check.replied, null);
    assert.equal(check.httpStatus, 200);
    assert.match(check.reason, /HTML, not JSON|request failed before any response|returned HTTP \d+/);
    assert.match(check.note, /unknown/i);
    assert.match(check.nextAction, /FREELANCERMAP_COOKIE/);
  } else {
    assert.equal(check.replied, false);
    assert.equal(check.hasRejected, false);
    assert.match(check.note, /German/i);
    assert.match(check.note, /€299/);
  }
  const watch = fs.readFileSync(path.join(repoRoot, 'freelance/agent/reply-watch.mjs'), 'utf8');
  assert.match(watch, /conversations\/\$\{conversationId\}/);
  assert.match(watch, /cli\.mjs'\)?, 'mark', 'D05', 'replied'/);
  const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/freelance-inbox.yml'), 'utf8');
  assert.match(workflow, /reply-watch\.mjs/);
});

test('Stage 10: the reply watch treats an HTML answer as a spent session, not a crash', () => {
  const watch = fs.readFileSync(path.join(repoRoot, 'freelance/agent/reply-watch.mjs'), 'utf8');
  assert.match(watch, /typeof conv !== 'object'/);
  assert.match(watch, /answered with HTML, not JSON/);
  assert.match(watch, /needsHuman: true/);
  assert.match(watch, /FREELANCERMAP_COOKIE/);
  assert.doesNotMatch(watch, /await res\.json\(\)/);
});

test('Stage 10: secret note lists names only and workflow passes the PeoplePerHour session secret', () => {
  const note = fs.readFileSync(path.join(repoRoot, 'freelance/agent/SESSION_SECRETS.md'), 'utf8');
  for (const name of ['FREELANCERMAP_COOKIE', 'PEOPLEPERHOUR_COOKIE', 'FREELANCER_COOKIE', 'TWINE_COOKIE', 'UPWORK_COOKIE', 'MALT_COOKIE']) {
    assert.ok(note.includes(name), `secret note names ${name}`);
  }
  assert.match(note, /no cookie value/i);
  assert.match(note, /guided sign-in/i);
  assert.doesNotMatch(note, /PHPSESSID=[A-Za-z0-9]/);
  const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/freelance-inbox.yml'), 'utf8');
  assert.match(workflow, /PEOPLEPERHOUR_COOKIE: \$\{\{ secrets\.PEOPLEPERHOUR_COOKIE \}\}/);
  assert.match(workflow, /freelance\/channels/);
  assert.doesNotMatch(workflow, /FREELANCER_COOKIE|TWINE_COOKIE|UPWORK_COOKIE|MALT_COOKIE/);
});

test('Stage 10: paid-ads and cold-email roles are rejected as outside the service list', () => {
  const platforms = ['peopleperhour_public'];
  for (const platform of platforms) {
    const ads = scoreJob({
      platform, title: 'Google Ads Specialist', url: 'https://example.test/ads',
      description: 'We need a Google Ads specialist to manage our campaigns, improve ROAS and handle PPC campaign management for our UK shop.',
      budget: { currency: 'EUR', min: 600, max: 1200, basis: 'fixed' }, budgetUnconfirmed: false
    });
    assert.equal(ads.status, 'rejected');
    assert.ok(ads.hardFlags.includes('out_of_scope_paid_ads'), 'paid ads flag is raised');
    const outreach = scoreJob({
      platform, title: 'UK B2B Email Outreach Specialist', url: 'https://example.test/outreach',
      description: 'We need a B2B email outreach specialist for cold email, lead generation and appointment setting with UK prospects.',
      budget: { currency: 'EUR', min: 500, max: 1000, basis: 'fixed' }, budgetUnconfirmed: false
    });
    assert.equal(outreach.status, 'rejected');
    assert.ok(outreach.hardFlags.includes('out_of_scope_email_outreach'), 'outreach flag is raised');
  }
});

test('Stage 10: freelancermap search widens to 20 exact-service German queries within budget', () => {
  const source = fs.readFileSync(path.join(repoRoot, 'freelance/agent/config/sources.mjs'), 'utf8');
  assert.match(source, /Google Sheets Automatisierung/);
  assert.match(source, /Google Apps Script Entwickler/);
  assert.match(source, /Landingpage Texte/);
  assert.match(source, /Prozessautomatisierung/);
  assert.match(source, /detailLimit: 12/);
  assert.match(source, /perRun: 24, perDay: 72/);
});
