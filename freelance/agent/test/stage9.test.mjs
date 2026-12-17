import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewDraftForSend } from '../lib/send-review.mjs';
import {
  SENT_SCHEMA, loadSentRecords, findSentRecord, writeSentRecord, appendFailureRecord,
  getCookieHeader, checkSendCaps, runSendPass, rebuildProposalOutcomes, SEND_TARGET_DAILY
} from '../lib/send.mjs';
import { Ledger } from '../lib/ledger.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'income-engine-stage9-'));
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));

function mockResponse({ status = 200, body = '', headers = {} } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (key) => headers[key.toLowerCase()] ?? null },
    text: async () => text,
    json: async () => JSON.parse(text)
  };
}

function projectPage(obj) {
  return `<html><script type="application/json" class="js-react-on-rails-component" data-component-name="ProjectShow">${JSON.stringify(obj)}</script></html>`;
}

test('Stage 9: human review refuses D01-D04 for exact reasons and passes D05', () => {
  // today.json is rebuilt on every run. The 2026-12-16 slate (D01-D05) stays in the dated archive.
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  const byId = Object.fromEntries(archived.drafts.map((d) => [d.id, d]));
  assert.equal(reviewDraftForSend(byId.D01).code, 'MACHINE_MADE_DRAFT');
  assert.equal(reviewDraftForSend(byId.D02).code, 'WRONG_FIT_CREATIVE_VIDEO');
  assert.equal(reviewDraftForSend(byId.D03).code, 'WRONG_LANGUAGE');
  assert.equal(reviewDraftForSend(byId.D04).code, 'WRONG_FIT_MARKETING_WEBSITE');
  const d05 = reviewDraftForSend(byId.D05);
  assert.equal(d05.ok, true, 'D05 passes the human-style gate');
  assert.deepEqual(d05.checks, ['quote', 'language', 'fit', 'human_style', 'payment_link']);
});

test('Stage 9: sent folder is checked first and confirmed sends are recorded with exact text', () => {
  const dir = tempDir();
  const draft = {
    id: 'T01', jobId: 'job_test_sent', source: 'freelancermap',
    url: 'https://www.freelancermap.de/projekt/test-sent', title: 'Test project', price: '€299 EUR', amountEur: 299,
    currency: 'EUR', language: 'de', tier: 'middle', serviceId: 'landing_page_copy',
    proposal: 'Sie schrieben: "Test". Ich schreibe einen Text.\n\nFestpreis: €299 EUR.\n\nKönnen Sie das Briefing senden?'
  };
  const sentAt = '2026-12-16T10:00:00.000Z';
  const written = writeSentRecord({
    sentDir: dir, repoRoot: null, draft, sentAt,
    platformResponse: { httpStatus: 201, confirmation: { hasApplied: true } },
    review: { ok: true }, channel: 'freelancermap_logged_in_application_form'
  });
  const records = loadSentRecords(dir);
  assert.equal(records.length, 1);
  assert.equal(records[0].schema, SENT_SCHEMA);
  assert.equal(records[0].status, 'confirmed');
  assert.equal(records[0].exactText, draft.proposal);
  assert.equal(fs.readFileSync(written.files.txt, 'utf8'), draft.proposal);
  assert.equal(findSentRecord(draft, records).draftId, 'T01');
  assert.equal(findSentRecord({ ...draft, id: 'OTHER', jobId: 'job_other' }, records)?.draftId, 'T01', 'dedupe also matches the listing URL');
  assert.throws(() => writeSentRecord({ sentDir: dir, repoRoot: null, draft, sentAt, platformResponse: {}, review: {} }), /already exists/);
});

test('Stage 9: caps count only confirmed sends and enforce freelancermap 1/day', () => {
  assert.equal(SEND_TARGET_DAILY, 5);
  const platform = 'freelancermap';
  const base = { platform, status: 'confirmed', draftId: 'D1' };
  assert.equal(checkSendCaps({ platform, sentRecords: [], now: '2026-12-16T09:00:00.000Z' }).allowed, true);
  const blocked = checkSendCaps({ platform, sentRecords: [{ ...base, sentAt: '2026-12-16T09:38:53.000Z' }], now: '2026-12-16T12:00:00.000Z' });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'daily_cap_reached');
  const nextDay = checkSendCaps({ platform, sentRecords: [{ ...base, sentAt: '2026-12-16T09:38:53.000Z' }], now: '2026-12-17T09:00:00.000Z' });
  assert.equal(nextDay.allowed, true);
  const noAuto = checkSendCaps({ platform: 'freelancer_rss', sentRecords: [], now: '2026-12-16T12:00:00.000Z' });
  assert.equal(noAuto.allowed, false);
  assert.equal(noAuto.reason, 'platform_no_permitted_automated_send');
});

test('Stage 9: cookie header comes from env or a Netscape jar and never from committed data', () => {
  const policy = { id: 'freelancermap', sessionEnv: 'FREELANCERMAP_COOKIE' };
  assert.equal(getCookieHeader(policy, { env: { FREELANCERMAP_COOKIE: 'PHPSESSID=env-test' } }), 'PHPSESSID=env-test');
  const dir = tempDir();
  const jar = path.join(dir, 'cookies.txt');
  fs.writeFileSync(jar, '# Netscape HTTP Cookie File\n.freelancermap.de\tTRUE\t/\tTRUE\t0\tPHPSESSID\tjar-test\n');
  assert.equal(getCookieHeader(policy, { env: {}, cookieFile: jar }), 'PHPSESSID=jar-test');
  assert.equal(getCookieHeader(policy, { env: {}, cookieFile: path.join(dir, 'missing.txt') }), null);
});

test('Stage 9: failed send logs error and public screenshot text, never marks sent', async () => {
  const dir = tempDir();
  // Stage 10 queues reviewed Freelancer.com drafts for a human hand; use a
  // blocked platform with no queue path to keep testing failure logging.
  const draft = {
    id: 'T02', jobId: 'job_test_fail', source: 'malt',
    url: 'https://freelancer.example/projects/test-fail', title: 'Landing page copy', price: '$299 USD', amountEur: 299,
    currency: 'USD', language: 'en', tier: 'middle', serviceId: 'landing_page_copy',
    quote: 'I need a clear landing page for my new service',
    proposal: 'You wrote: "I need a clear landing page for my new service". I would write one landing page.\n\nFixed price: $299 USD.\n\nCan you send the briefing?'
  };
  const fetchImpl = async () => mockResponse({ status: 200, body: '<html><body>Log in | Sign up | Please enable JavaScript to continue using this application.</body></html>' });
  const ledger = new Ledger(path.join(dir, 'state'));
  const summary = await runSendPass({
    drafts: [draft], sentDir: path.join(dir, 'sent'), ledger, now: '2026-12-16T10:00:00.000Z',
    env: {}, fetchImpl, captureFailureText: true
  });
  assert.equal(summary.sent.length, 0);
  assert.equal(summary.failed.length, 1);
  const failDir = path.join(dir, 'sent', 'failures');
  const lines = fs.readFileSync(path.join(failDir, '2026-12-16.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].draftId, 'T02');
  assert.equal(lines[0].code, 'MANUAL_SEND_NOT_AVAILABLE');
  assert.ok(lines[0].reason.length > 20);
  assert.match(lines[0].screenshotText, /Log in/i);
  assert.equal(loadSentRecords(path.join(dir, 'sent')).length, 0, 'no sent JSON record for a failure');
  assert.equal(ledger.outcomeMarks().length, 0, 'never marked sent without platform confirmation');
});

test('Stage 9: mocked freelancermap send confirms on page, records exact text and marks sent once', async () => {
  const dir = tempDir();
  const sentDir = path.join(dir, 'sent');
  const stateDir = path.join(dir, 'state');
  const proposalsFile = path.join(dir, 'today.json');
  const draft = {
    id: 'T03', jobId: 'job_test_send', source: 'freelancermap',
    url: 'https://www.freelancermap.de/projekt/test-send', title: 'SEO Projekt', price: '€299 EUR', amountEur: 299,
    currency: 'EUR', language: 'de', tier: 'middle', serviceId: 'landing_page_copy',
    quote: 'Wir suchen einen SEO-Texter für B2B',
    proposal: 'Sie schrieben: "Wir suchen einen SEO-Texter für B2B". Ich schreibe einen Text.\n\nFestpreis: €299 EUR.\n\nKönnen Sie das Briefing senden?'
  };
  const todayFixture = {
    schema: 'income-engine/proposals-v1', generatedAt: '2026-12-16T08:00:00.000Z', state: 'draft_you_send',
    totals: { seen: 1, newJobs: 1, drafts: 1 }, outcomes: { records: [] }, drafts: [draft]
  };
  fs.writeFileSync(proposalsFile, JSON.stringify(todayFixture, null, 2));
  const projectObj = (hasApplied) => ({
    meta: { appliedInfo: { hasApplied, dateApplied: hasApplied ? '2026-12-16T11:00:00+01:00' : null, profilesThatApplied: hasApplied ? [{ profile: '/api/profiles/380560', applicationDate: '2026-12-16T11:00:00+01:00' }] : [] } },
    project: { id: 3030999, title: draft.title, active: true, applicationsPaused: false, disabled: false, isArchived: false },
    loggedInUser: { id: 807854, metaBag: { remainingApplications: hasApplied ? 9 : 10, countMonthApplications: hasApplied ? 1 : 0, maxApplications: 10 } },
    profiles: [{ id: 380560, active: true, isActive: true }]
  });
  let calls = 0;
  let postedForm = null;
  const fetchImpl = async (url, init = {}) => {
    if (url === draft.url) {
      calls += 1;
      return mockResponse({ status: 200, body: projectPage(projectObj(calls > 1)) });
    }
    if (url === 'https://www.freelancermap.de/api/projects/apply') {
      assert.equal(init.method, 'POST');
      assert.ok(init.headers.Cookie.includes('PHPSESSID=test-session'));
      postedForm = init.body;
      return mockResponse({ status: 201, body: 'null', headers: { date: 'Wed, 16 Dec 2026 10:00:00 GMT', 'content-type': 'application/json; charset=utf-8' } });
    }
    if (url === 'https://www.freelancermap.de/api/conversations') {
      return mockResponse({ status: 200, body: { items: [{ id: 123, ioType: 'sent_application', title: draft.title, conversationType: 'application', status: 'waiting_for_answer' }] } });
    }
    if (url === 'https://www.freelancermap.de/api/conversations/123') {
      return mockResponse({ status: 200, body: { items: [{ content: draft.proposal }] } });
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  const ledger = new Ledger(stateDir);
  const summary = await runSendPass({
    drafts: [draft], sentDir, repoRoot: null, proposalsFile, ledger,
    now: '2026-12-16T10:00:00.000Z', env: { FREELANCERMAP_COOKIE: 'PHPSESSID=test-session' },
    fetchImpl, captureFailureText: false
  });
  assert.equal(summary.sent.length, 1, JSON.stringify(summary));
  assert.ok(postedForm && typeof postedForm.get === 'function', 'posted multipart form');
  assert.equal(postedForm.get('body'), draft.proposal, 'exact text sent');
  assert.equal(postedForm.get('user'), '/api/users/807854');
  assert.equal(postedForm.get('project'), '/api/projects/3030999');
  assert.equal(postedForm.get('profile'), '380560');
  const records = loadSentRecords(sentDir);
  assert.equal(records.length, 1);
  assert.equal(records[0].exactText, draft.proposal);
  assert.equal(records[0].platformResponse.httpStatus, 201);
  assert.equal(records[0].platformResponse.confirmation.hasApplied, true);
  assert.equal(records[0].platformResponse.confirmation.inboxConversationId, 123);
  assert.equal(records[0].platformResponse.confirmation.inboxMessageMatchesExactText, true);
  assert.equal(ledger.outcomeMarks().length, 1);
  assert.equal(ledger.outcomeMarks()[0].status, 'sent');
  assert.equal(ledger.outcomeMarks()[0].draftId, 'T03');

  // A second pass must skip the already-sent draft and never POST again.
  let postCount = 0;
  const second = await runSendPass({
    drafts: [draft], sentDir, repoRoot: null, proposalsFile, ledger: new Ledger(stateDir),
    now: '2026-12-16T10:05:00.000Z', env: { FREELANCERMAP_COOKIE: 'PHPSESSID=test-session' },
    fetchImpl: async (url, init) => { if (init?.method === 'POST') postCount += 1; return fetchImpl(url, init); },
    captureFailureText: false
  });
  assert.equal(second.skipped.length, 1);
  assert.equal(second.skipped[0].outcome, 'already_sent');
  assert.equal(postCount, 0, 'no duplicate POST');
});

test('Stage 9: committed D05 send is confirmed, locked and wired into the scheduled rail', () => {
  const today = readJson('data/proposals/today.json');
  // D05 left today.json when the 2026-12-17 slate was built; its draft record is in the dated archive.
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  assert.equal(today.state, 'autonomous_send_rail');
  assert.equal(today.outcomes.sent, 1);
  assert.equal(today.outcomes.replied, 0);
  assert.equal(today.outcomes.won, 0);
  assert.equal(today.outcomes.lost, 0);
  assert.equal(today.outcomes.revenueWonEur, 0);
  assert.equal(today.outcomes.pipelineValueEur, 299);
  assert.equal(today.digest.sent, 1);
  assert.equal(archived.digest.sent, 1);
  assert.equal(archived.digest.draftStatuses.D05, 'sent');
  const record = readJson('freelance/sent/2026-12-16-D05.json');
  assert.equal(record.status, 'confirmed');
  assert.equal(record.platform, 'freelancermap');
  assert.equal(record.draftId, 'D05');
  assert.equal(record.sentAt, '2026-12-16T09:38:53.000Z');
  assert.equal(record.platformResponse.httpStatus, 201);
  assert.equal(record.platformResponse.confirmation.hasApplied, true);
  assert.equal(record.platformResponse.confirmation.inboxConversationId, 5360020);
  assert.equal(record.exactText, fs.readFileSync(path.join(repoRoot, 'freelance/sent/2026-12-16-D05.txt'), 'utf8'));
  const d05 = archived.drafts.find((d) => d.id === 'D05');
  assert.equal(d05.proposal, record.exactText, 'sent text is not edited after send');
  assert.equal(d05.sendDisposition, 'sent_confirmed');
  const failures = fs.readFileSync(path.join(repoRoot, 'freelance/sent/failures/2026-12-16.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(failures.map((f) => f.draftId), ['D01', 'D02', 'D03', 'D04']);
  assert.ok(failures.every((f) => f.outcome === 'refused_before_send' && f.reason && f.screenshotText));
  assert.ok(failures.every((f) => /Log ?In|Log in|Sign up/i.test(f.screenshotText)));
  const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/freelance-inbox.yml'), 'utf8');
  assert.match(workflow, /cli\.mjs send/);
  assert.match(workflow, /freelance\/sent/);
  assert.match(workflow, /FREELANCERMAP_COOKIE/);
});

test('Stage 9: refusal gate writes failure record for machine-made or wrong-fit draft', async () => {
  const dir = tempDir();
  // Self-contained fixture: today.json and the dated archive are rebuilt on
  // every autopilot run, so the test must not depend on a mutable daily draft.
  const d01 = {
    id: 'T-MACHINE', jobId: 'job_machine_made_fixture', source: 'freelancer_rss',
    url: 'https://www.freelancer.com/projects/content-writing/machine-made-fixture',
    title: 'AI Training Work Landing Page',
    quote: 'I need a clear, persuasive landing page for our AI training work opportunity',
    serviceId: 'landing_page_copy', price: '$499 USD', amountEur: 499, currency: 'USD', tier: 'high', language: 'en',
    proposal: 'You wrote: "I need a clear, persuasive landing page for our AI training work opportunity". I would write one landing page in clear English: one main promise, three benefit blocks, proof points, a short FAQ and one call to action. Fixed price: $499 USD, delivery in 6 days, one revision included. This high package adds the landing page plus a second page such as services or FAQ in the same language and the copy in a second language plus 30 days of small text fixes. Can you send the audience and three facts I may use on the page?'
  };
  const ledger = new Ledger(path.join(dir, 'state'));
  const fetchImpl = async () => mockResponse({ status: 200, body: '<html><body>Log In | Sign Up | Please enable JavaScript to continue using this application.</body></html>' });
  const summary = await runSendPass({
    drafts: [d01], sentDir: path.join(dir, 'sent'), ledger, now: '2026-12-16T10:00:00.000Z',
    env: {}, fetchImpl, captureFailureText: true
  });
  assert.equal(summary.refused.length, 1);
  assert.equal(summary.refused[0].code, 'MACHINE_MADE_DRAFT');
  assert.equal(summary.sent.length, 0);
  const lines = fs.readFileSync(path.join(dir, 'sent', 'failures', '2026-12-16.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(lines[0].outcome, 'refused_before_send');
  assert.match(lines[0].reason, /reads machine-assembled/i);
  assert.match(lines[0].screenshotText, /Log In/i);
  assert.equal(ledger.outcomeMarks().length, 0);
});
