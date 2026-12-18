# Follow-Up 2 context: freelance/agent Stage 8/10 failures at main 3789828b8bba1f34208caf349748a0eb67acfa7e


===== FILE: freelance/agent/test/stage8.test.mjs (12004 chars) =====
```
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SOURCES, LIVE_SOURCE_IDS, REFUSED_SOURCES } from '../config/sources.mjs';
import { SERVICES, SERVICE_IDS } from '../config/services.mjs';
import { AUDIT_TIERS, PAYMENT_LINE_EN, PAYMENT_LINE_DE, SMALL_AUDIT_LINK } from '../config/payments.mjs';
import { projectListingFilter, stackRefusal } from '../lib/listing-policy.mjs';
import { scoreJob } from '../lib/scorer.mjs';
import { priceJob } from '../lib/pricer.mjs';
import { generateProposal, checkProposal, extractQuote } from '../lib/proposal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentDir = path.resolve(here, '..');
const repoRoot = path.resolve(agentDir, '../..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));

test('Stage 8: Arbeitnow is refused as a job board and its drafts are removed', () => {
  assert.equal(LIVE_SOURCES.arbeitnow, undefined);
  assert.equal(LIVE_SOURCE_IDS.includes('arbeitnow'), false);
  const refused = REFUSED_SOURCES.find((s) => s.id === 'arbeitnow');
  assert.ok(refused, 'Arbeitnow refusal is recorded');
  assert.equal(refused.code, 'JOB_BOARD_NOT_PROJECT');
  assert.deepEqual(refused.removedDrafts, ['D04', 'D05']);
  assert.match(refused.reason, /job board/i);
  assert.match(refused.reason, /D04/);
  assert.match(refused.reason, /D05/);

  const today = readJson('data/proposals/today.json');
  assert.equal(today.drafts.some((d) => d.source === 'arbeitnow'), false, 'no Arbeitnow draft remains');
  assert.equal(today.drafts.some((d) => /Awin|TransPerfect|GEO & AI Search Consultant|SEO Specialist/i.test(d.title)), false);
  assert.ok(Array.isArray(today.refusedSources) && today.refusedSources.some((s) => s.id === 'arbeitnow'));
  assert.ok(Array.isArray(today.digest.refusedSources) && today.digest.refusedSources.some((s) => s.id === 'arbeitnow'));
});

test('Stage 8: employment ads, leasing and recruiting ads fail the project filter', () => {
  const d04 = {
    title: 'GEO & AI Search Consultant (f/m/d) deutschsprachig',
    description: 'Als GEO & AI Search Consultant wirst du Teil unseres Teams. Bitte beachte: Diese Position ist auf 23 Monate befristet. Deine Aufgaben: GEO-Strategien umsetzen.',
    platform: 'arbeitnow'
  };
  const d05 = {
    title: 'SEO Specialist',
    description: 'TransPerfect are looking for a freelance expert. This is a flexible freelance opportunity with project-based assignments. To apply, attach your resume. Find more English Speaking Jobs in Germany on Arbeitnow.',
    platform: 'arbeitnow'
  };
  const d02 = {
    title: 'Content & Social Media Manager (m/w/d).',
    description: 'Das Projekt: Start: Spätestens 01.01.2027 Laufzeit: 3 Monate - Option auf Verlängerung Auslastung: Vollzeit Ort: 3 Tage vor Ort.',
    platform: 'freelancermap'
  };
  for (const [name, job] of [['D04', d04], ['D05', d05], ['D02', d02]]) {
    const filter = projectListingFilter(job);
    assert.equal(filter.ok, false, `${name} must fail the project filter`);
    assert.equal(filter.code, 'EMPLOYMENT_OR_LEASING', `${name} refusal code`);
  }
  const sales = {
    title: 'Erfahrener B2B-Vertriebler für Premium-Webseiten und SEO/GEO gesucht',
    description: 'Unser Schwerpunkt liegt auf Sichtbarkeit bei Google und in KI-Suchsystemen. Sie akquirieren Kunden für unsere Leistungen.',
    platform: 'freelancermap', url: 'https://example.test/sales'
  };
  const score = scoreJob(sales);
  assert.equal(score.status, 'rejected');
  assert.equal(score.refusalCode, 'OUT_OF_SCOPE_SALES_ROLE');
});

test('Stage 8: stack mismatches are refused with STACK_NOT_OFFERED, never substituted', () => {
  const blazor = {
    title: 'Creative Blazor Portfolio Website Design for a Software Developer',
    description: 'I need a distinctive, creative portfolio website built with Blazor and .NET. Fixed price project.',
    platform: 'freelancer_rss', url: 'https://example.test/blazor'
  };
  const stack = stackRefusal(blazor, 'static_site');
  assert.ok(stack);
  assert.equal(stack.code, 'STACK_NOT_OFFERED');
  assert.match(stack.reason, /Blazor/);
  assert.match(stack.reason, /must not substitute/i);
  const score = scoreJob(blazor);
  assert.equal(score.status, 'rejected');
  assert.equal(score.refusalCode, 'STACK_NOT_OFFERED');

  const audit = readJson('data/proposals/listing-audit.json');
  const d01 = audit.stackRefusals.find((r) => r.draftId === 'D01');
  assert.ok(d01, 'D01 refusal is logged');
  assert.equal(d01.refusalCode, 'STACK_NOT_OFFERED');
  assert.match(d01.reason, /Blazor/);
  const today = readJson('data/proposals/today.json');
  assert.equal(today.drafts.some((d) => /Blazor/i.test(d.title)), false, 'no Blazor draft remains');
  assert.equal(today.drafts.some((d) => d.serviceId === 'static_site' && /Blazor/i.test(d.proposal)), false);
});

test('Stage 8: the 21 freelancermap listings each have an exact outcome and one real EUR draft exists', () => {
  const audit = readJson('data/proposals/listing-audit.json');
  const rows = audit.freelancermapTop21.rows;
  assert.equal(rows.length, 21);
  assert.equal(audit.freelancermapTop21.count, 21);
  for (const row of rows) {
    assert.ok(row.rank >= 1 && row.rank <= 21, `rank ${row.rank}`);
    assert.ok(row.title && row.url && row.ref, `row ${row.rank} has identity`);
    assert.ok(row.refusalCode, `row ${row.rank} has a code`);
    assert.ok(row.reason && row.reason.length > 10, `row ${row.rank} has a reason`);
    assert.equal(row.outcome, 'refused', `row ${row.rank} is honestly refused`);
    assert.notEqual(row.refusalCode, 'DRAFTED', `row ${row.rank} is not drafted`);
  }
  assert.equal(rows.filter((r) => r.refusalCode === 'EMPLOYMENT_OR_LEASING').length, 19, '19 of 21 are employment/leasing ads');
  assert.ok(rows.some((r) => r.refusalCode === 'LOW_FIT_SCORE'));
  assert.ok(rows.some((r) => r.refusalCode === 'NO_SERVICE_MATCH'));

  // today.json is rebuilt on every run. The 2026-12-16 slate, with the one real
  // freelancermap EUR draft (D05), stays in the dated archive.
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  const draft = archived.drafts.find((d) => d.source === 'freelancermap');
  assert.ok(draft, 'live freelancermap draft exists');
  assert.equal(draft.currency, 'EUR');
  assert.equal(draft.amountEur, 299);
  assert.equal(draft.language, 'de');
  assert.equal(draft.serviceId, 'landing_page_copy');
  assert.equal(draft.url, 'https://www.freelancermap.de/projekt/seo-und-geo-content-freelancer-fuer-b2b-industrie-metall-kunststoff-maschinenbau-im-dach-raum');
  assert.match(draft.proposal, /^Sie schrieben:/);
  assert.match(draft.proposal, /\bSie\b/);
  assert.match(draft.proposal, /Festpreis: €299 EUR/);
  assert.match(draft.proposal, /Lieferzeit: 4 Werktage/);
  assert.equal((draft.proposal.match(/\?/g) || []).length, 1, 'exactly one question');
  assert.ok(draft.proposal.trim().endsWith(PAYMENT_LINE_DE), 'ends with the German payment line');
  assert.ok(draft.proposal.includes(SMALL_AUDIT_LINK));
  assert.ok(draft.proposal.includes('91,4/100'));
  assert.ok(draft.proposal.includes('https://pomf2.lain.la/f/rl8fr74l.pdf'));
  assert.ok(draft.proposal.includes('https://codered-dot.github.io/income-engine/'));
});

test('Stage 8: every draft ends with the small GEO audit payment line', () => {
  const today = readJson('data/proposals/today.json');
  assert.ok(today.drafts.length >= 1);
  for (const draft of today.drafts) {
    const expected = draft.language === 'de' ? PAYMENT_LINE_DE : PAYMENT_LINE_EN;
    assert.ok(String(draft.proposal).trim().endsWith(expected), `${draft.id} payment line`);
    assert.ok(String(draft.proposal).includes(draft.upsell), `${draft.id} upsell before payment line`);
    assert.equal((String(draft.proposal).match(/\?/g) || []).length, 1, `${draft.id} one question`);
  }
});

test('Stage 8: three live EUR GEO audit tiers have names, delivery times and links', () => {
  const tiers = Object.values(AUDIT_TIERS);
  assert.equal(tiers.length, 3);
  assert.deepEqual(tiers.map((t) => t.priceEur), [149, 299, 499]);
  assert.deepEqual(tiers.map((t) => t.tier), ['small', 'middle', 'high']);
  for (const tier of tiers) {
    assert.match(tier.name, /GEO Audit (Small|Middle|High)/);
    assert.match(tier.name, /delivery/);
    assert.match(tier.url, /^https:\/\/buy\.stripe\.com\//);
    assert.ok(tier.productId.startsWith('prod_'));
    assert.ok(tier.priceId.startsWith('price_'));
    assert.ok(tier.paymentLinkId.startsWith('plink_'));
  }
  assert.ok(PAYMENT_LINE_EN.includes(SMALL_AUDIT_LINK));
  assert.ok(PAYMENT_LINE_DE.includes(SMALL_AUDIT_LINK));
  assert.equal((PAYMENT_LINE_EN.match(/\?/g) || []).length, 0, 'payment line adds no question mark');
  assert.equal((PAYMENT_LINE_DE.match(/\?/g) || []).length, 0, 'payment line adds no question mark');
});

test('Stage 8: proof links for service families are real files and public URLs', () => {
  assert.equal(SERVICES.sheets_apps_script.proofUrl, 'https://github.com/codered-dot/sheets-apps-script-repair-demo');
  assert.equal(SERVICES.llms_robots.proofUrl, 'https://codered-dot.github.io/income-engine/proof/llms-robots/');
  assert.equal(SERVICES.audit.proofUrl, 'https://pomf2.lain.la/f/rl8fr74l.pdf');
  for (const file of ['migrate/proof/llms-robots/llms.txt', 'migrate/proof/llms-robots/robots.txt', 'migrate/proof/llms-robots/run.json']) {
    assert.ok(fs.existsSync(path.join(repoRoot, file)), `${file} exists`);
  }
  const run = readJson('migrate/proof/llms-robots/run.json');
  assert.equal(run.site, 'https://hire.codered-engine.workers.dev/');
  assert.ok(run.log.length >= 1 && run.log.every((row) => row.status === 200));
  assert.ok(run.pages.length >= 1);
  const llms = fs.readFileSync(path.join(repoRoot, 'migrate/proof/llms-robots/llms.txt'), 'utf8');
  assert.match(llms, /^# /m);
  const robots = fs.readFileSync(path.join(repoRoot, 'migrate/proof/llms-robots/robots.txt'), 'utf8');
  assert.match(robots, /User-agent:/);
  const hire = fs.readFileSync(path.join(repoRoot, 'migrate/snapshot/hire/index.html'), 'utf8');
  for (const tier of Object.values(AUDIT_TIERS)) assert.ok(hire.includes(tier.url), `hire page links ${tier.tier}`);
  assert.ok(hire.includes('/proof/llms-robots/'));
  // /hire/ sells the AI-readiness audit. Its proof block links the raw audit
  // proof and the public API description. The Sheets + Apps Script repair demo
  // is proof for the Agent-Proof service family
  // (SERVICES.sheets_apps_script.proofUrl above); the offer pages carry it, not /hire/.
  assert.ok(hire.includes('Proof, not claims'), 'hire page has the proof section');
  assert.ok(hire.includes('https://audit-api.codered-engine.workers.dev/proof'), 'hire page links the raw audit proof');
  assert.ok(hire.includes('href="/openapi.json"'), 'hire page links the public API description');
  assert.ok(hire.includes('href="/sample/"'), 'hire page links the sample working');
});

test('Stage 8: every service still has a German handler that passes the checker at or above its floor', () => {
  const description = 'Wir suchen Unterstützung für unser Projekt. Bitte senden Sie uns ein Angebot mit einem klaren Plan für die Umsetzung. Die Seite und die Inhalte sind vorhanden.';
  for (const id of SERVICE_IDS) {
    const job = {
      platform: 'freelancer_rss', title: `Projekt ${id}`, description,
      quote: 'Wir suchen Unterstützung für unser Projekt',
      budget: { currency: 'EUR', min: 600, max: 600, basis: 'fixed' }, serviceId: id
    };
    const price = priceJob(job, id);
    assert.equal(price.refused, false, id);
    const text = generateProposal(job, id, price);
    const check = checkProposal(text, job, price);
    assert.equal(check.ok, true, `${id}: ${check.errors.join('; ')}`);
    assert.ok(text.trim().endsWith(PAYMENT_LINE_DE), id);
    assert.equal((text.match(/\?/g) || []).length, 1, id);
  }
});

```


===== FILE: freelance/agent/test/stage10.test.mjs (17196 chars) =====
```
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

```


===== FILE: freelance/agent/config/sources.mjs (14904 chars) =====
```
// Live sources that can be read without an account, a paid plan or an API key.
// Every source has its own request budget, raw-response cache and draft cap.
export const LIVE_SOURCES = {
  freelancer_rss: {
    id: 'freelancer_rss',
    name: 'Freelancer.com public RSS',
    kind: 'rss',
    adapter: 'freelancer_rss',
    homepage: 'https://www.freelancer.com/',
    attribution: 'Project from Freelancer.com public RSS. Source: Freelancer.com.',
    termsNote: 'Official public project RSS feeds (rss.xml and per-skill job_*.xml). No login, no page scraping. Freelancer bid-form automation needs express written permission, so the rail sends only where a legal logged-in send path exists and never bids without a session.',
    // Stage 6: more public categories to widen supply. One request per feed per pass.
    requestBudget: { perRun: 44, perDay: 132, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 5, weekly: 25 },
    feeds: [
      { id: 'website-design', url: 'https://www.freelancer.com/rss/job_website-design.xml' },
      { id: 'nodejs', url: 'https://www.freelancer.com/rss/job_nodejs.xml' },
      { id: 'javascript', url: 'https://www.freelancer.com/rss/job_javascript.xml' },
      { id: 'html', url: 'https://www.freelancer.com/rss/job_html.xml' },
      { id: 'seo', url: 'https://www.freelancer.com/rss/job_seo.xml' },
      { id: 'technical-writing', url: 'https://www.freelancer.com/rss/job_technical-writing.xml' },
      { id: 'content-writing', url: 'https://www.freelancer.com/rss/job_content-writing.xml' },
      { id: 'video-editing', url: 'https://www.freelancer.com/rss/job_video-editing.xml' },
      { id: 'google-sheets', url: 'https://www.freelancer.com/rss/job_google-sheets.xml' },
      { id: 'web-scraping', url: 'https://www.freelancer.com/rss/job_web-scraping.xml' },
      { id: 'automation', url: 'https://www.freelancer.com/rss/job_automation.xml' },
      { id: 'google-apps-script', url: 'https://www.freelancer.com/rss/job_google-apps-script.xml' },
      { id: 'api-integration', url: 'https://www.freelancer.com/rss/job_api-integration.xml' },
      { id: 'ai-automation', url: 'https://www.freelancer.com/rss/job_ai-automation.xml' },
      { id: 'ai-development', url: 'https://www.freelancer.com/rss/job_ai-development.xml' },
      { id: 'data-extraction', url: 'https://www.freelancer.com/rss/job_data-extraction.xml' },
      { id: 'workflow-automation', url: 'https://www.freelancer.com/rss/job_workflow-automation.xml' },
      { id: 'google-workspace', url: 'https://www.freelancer.com/rss/job_google-workspace.xml' },
      { id: 'api-development', url: 'https://www.freelancer.com/rss/job_api-development.xml' },
      { id: 'scripting', url: 'https://www.freelancer.com/rss/job_scripting.xml' },
      { id: 'excel', url: 'https://www.freelancer.com/rss/job_excel.xml' },
      { id: 'google-docs', url: 'https://www.freelancer.com/rss/job_google-docs.xml' },
      { id: 'wordpress', url: 'https://www.freelancer.com/rss/job_wordpress.xml' },
      { id: 'css', url: 'https://www.freelancer.com/rss/job_css.xml' },
      { id: 'php', url: 'https://www.freelancer.com/rss/job_php.xml' },
      { id: 'copywriting', url: 'https://www.freelancer.com/rss/job_copywriting.xml' },
      { id: 'article-writing', url: 'https://www.freelancer.com/rss/job_article-writing.xml' },
      { id: 'translation', url: 'https://www.freelancer.com/rss/job_translation.xml' },
      { id: 'video-production', url: 'https://www.freelancer.com/rss/job_video-production.xml' },
      { id: 'data-entry', url: 'https://www.freelancer.com/rss/job_data-entry.xml' },
      { id: 'video-services', url: 'https://www.freelancer.com/rss/job_video-services.xml' },
      { id: 'animation', url: 'https://www.freelancer.com/rss/job_animation.xml' },
      { id: 'motion-graphics', url: 'https://www.freelancer.com/rss/job_motion-graphics.xml' },
      { id: 'after-effects', url: 'https://www.freelancer.com/rss/job_after-effects.xml' },
      { id: 'email-marketing', url: 'https://www.freelancer.com/rss/job_email-marketing.xml' },
      { id: 'landing-pages', url: 'https://www.freelancer.com/rss/job_landing-pages.xml' },
      { id: 'mailchimp', url: 'https://www.freelancer.com/rss/job_mailchimp.xml' },
      { id: 'klaviyo', url: 'https://www.freelancer.com/rss/job_klaviyo.xml' },
      { id: 'search-engine-marketing', url: 'https://www.freelancer.com/rss/job_search-engine-marketing.xml' },
      { id: 'conversion-rate-optimization', url: 'https://www.freelancer.com/rss/job_conversion-rate-optimization.xml' },
      { id: 'business-analysis', url: 'https://www.freelancer.com/rss/job_business-analysis.xml' },
      { id: 'market-research', url: 'https://www.freelancer.com/rss/job_market-research.xml' },
      { id: 'google-ads', url: 'https://www.freelancer.com/rss/job_google-ads.xml' },
      { id: 'digital-marketing', url: 'https://www.freelancer.com/rss/job_digital-marketing.xml' }
    ]
  },
  freelancermap: {
    id: 'freelancermap',
    name: 'freelancermap.de projects',
    kind: 'html',
    adapter: 'freelancermap',
    homepage: 'https://www.freelancermap.de/',
    attribution: 'Project from freelancermap.de project search. Source: freelancermap.de.',
    termsNote: 'Logged-in freelancermap.de project search and application form used with the account owner\'s own session from the FREELANCERMAP_COOKIE secret, falling back to the public search page when no session is set. German projects are in scope and German proposals are allowed; Stage 9 sends a reviewed single application through the logged-in form, respecting the account\'s 10 applications/month and the rail\'s 1/day, 3/week limits. No mass messages and no spam.',
    requestBudget: { perRun: 24, perDay: 72, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 6 },
    authEnv: 'FREELANCERMAP_COOKIE',
    detailLimit: 12,
    // Stage 8: logged-in project search beyond the top-21 IT feed. Active
    // project listings stay open until their own expiry date. Stage 9 adds
    // two high-fit German queries to lift honest eligible supply. Stage 10
    // widens to 20 exact-service German queries (still under the 24-request
    // per-run budget) and reads 12 candidate detail pages instead of 10.
    activeUntilExpiry: true,
    queries: [
      'Webseite', 'SEO', 'GEO', 'Google Sheets', 'Apps Script', 'Content', 'Automatisierung',
      'Landingpage', 'Technische Redaktion', 'Copywriting', 'Google Sheets Automatisierung',
      'Google Apps Script Entwickler', 'Website Texte', 'SEO Texte', 'Landingpage Texte',
      'Google Workspace', 'Formular Automatisierung', 'Prozessautomatisierung',
      'Technische Dokumentation', 'Website Content'
    ],
    url: 'https://www.freelancermap.de/projekte'
  },
  hn_who_is_hiring: {
    id: 'hn_who_is_hiring',
    name: 'Hacker News Who is hiring',
    kind: 'json',
    adapter: 'hn',
    homepage: 'https://news.ycombinator.com/',
    attribution: 'Job post from the Hacker News "Who is hiring?" thread. Source: Hacker News.',
    termsNote: 'Public HN thread read through the free Algolia Hacker News Search API. No login, no scraping.',
    requestBudget: { perRun: 2, perDay: 6, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 }
  },
  remotive: {
    id: 'remotive',
    name: 'Remotive API',
    kind: 'json',
    adapter: 'remotive',
    homepage: 'https://remotive.com/',
    attribution: 'Job listed on Remotive. Source: Remotive.',
    termsNote: 'Free public Remotive API. Legal notice asks for a link back to the Remotive URL and Remotive credited as source; max 4 requests per day.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://remotive.com/api/remote-jobs?limit=100'
  },
  jobicy: {
    id: 'jobicy',
    name: 'Jobicy API',
    kind: 'json',
    adapter: 'jobicy',
    homepage: 'https://jobicy.com/',
    attribution: 'Job listed on Jobicy. Source: Jobicy.',
    termsNote: 'Free public Jobicy API. Notice asks for Jobicy credit with a direct link to the source job URL.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://jobicy.com/api/v2/remote-jobs?count=100'
  },
  remoteok: {
    id: 'remoteok',
    name: 'Remote OK API',
    kind: 'json',
    adapter: 'remoteok',
    homepage: 'https://remoteok.com/',
    attribution: 'Job listed on Remote OK. Source: Remote OK.',
    termsNote: 'Free public Remote OK API. Terms ask for a followed link back to the Remote OK job URL and the name Remote OK as source.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://remoteok.com/api'
  },
  himalayas: {
    id: 'himalayas',
    name: 'Himalayas API',
    kind: 'json',
    adapter: 'himalayas',
    homepage: 'https://himalayas.app/',
    attribution: 'Job listed on Himalayas. Source: Himalayas.',
    termsNote: 'Free public Himalayas jobs API. No login; link back to the source listing.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://himalayas.app/jobs/api?limit=20'
  },
  workingnomads: {
    id: 'workingnomads',
    name: 'Working Nomads API',
    kind: 'json',
    adapter: 'workingnomads',
    homepage: 'https://www.workingnomads.com/',
    attribution: 'Job listed on Working Nomads. Source: Working Nomads.',
    termsNote: 'Free public JSON feed; robots.txt allows reading. No login.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://www.workingnomads.com/api/exposed_jobs/'
  },
  weworkremotely: {
    id: 'weworkremotely',
    name: 'We Work Remotely RSS',
    kind: 'rss',
    adapter: 'rss_generic',
    homepage: 'https://weworkremotely.com/',
    attribution: 'Job listed on We Work Remotely. Source: We Work Remotely.',
    termsNote: 'Public RSS feed; robots.txt allows reading. No login.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    url: 'https://weworkremotely.com/remote-jobs.rss'
  },
  berlinstartupjobs: {
    id: 'berlinstartupjobs',
    name: 'Berlin Startup Jobs RSS',
    kind: 'rss',
    adapter: 'rss_generic',
    homepage: 'https://berlinstartupjobs.com/',
    attribution: 'Job listed on Berlin Startup Jobs. Source: Berlin Startup Jobs.',
    termsNote: 'Public WordPress RSS feed; robots.txt allows reading. No login.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    url: 'https://berlinstartupjobs.com/feed/'
  },
  peopleperhour_public: {
    id: 'peopleperhour_public',
    name: 'PeoplePerHour public feed',
    kind: 'rss',
    adapter: 'peopleperhour',
    homepage: 'https://www.peopleperhour.com/freelance-jobs',
    attribution: 'Project from PeoplePerHour public job feed. Source: PeoplePerHour.',
    termsNote: 'Public PeoplePerHour jobs RSS read through the free Jina Reader text fetch because direct feed requests get a WAF challenge. No login and no proposal API. Detail pages of the top candidates only are read to confirm the budget. Manual submission in the logged-in form only; no logged-in session is present in this run.',
    requestBudget: { perRun: 9, perDay: 27, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    detailLimit: 8,
    url: 'https://r.jina.ai/https://www.peopleperhour.com/feed/jobs',
    headers: { 'x-return-format': 'text', accept: 'text/plain, application/xml, text/xml;q=0.9, */*;q=0.5' }
  },
  twine: {
    id: 'twine',
    name: 'Twine public listings',
    kind: 'html',
    adapter: 'twine',
    homepage: 'https://www.twine.net/jobs',
    attribution: 'Project from Twine public jobs listing. Source: Twine.',
    termsNote: 'Public Twine jobs listing pages read without login (six pages per pass). No Twine proposal API for this feed; manual submission in the logged-in form only. No messaging or bidding automation.',
    requestBudget: { perRun: 6, perDay: 18, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 6 },
    pages: 6,
    url: 'https://www.twine.net/jobs'
  },
  contra_public: {
    id: 'contra_public',
    name: 'Contra public listings',
    kind: 'html',
    adapter: 'contra',
    homepage: 'https://contra.com/featured-jobs/freelance-tech-jobs',
    attribution: 'Job listed on Contra public jobs page. Source: Contra.',
    termsNote: 'Public Contra featured-jobs page read without login. Listings may be old or closed; stale jobs are refused by code and the source is dropped after two runs with nothing usable. No Contra proposal API on this feed; a person applies on Contra.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    url: 'https://contra.com/featured-jobs/freelance-tech-jobs'
  }
};

export const LIVE_SOURCE_IDS = Object.keys(LIVE_SOURCES);

// Stage 8: job boards are not project sources. Arbeitnow was dropped from
// LIVE_SOURCES; the refusal reason and removed drafts live in REFUSED_SOURCES.
export { REFUSED_SOURCES, DROPPED_SOURCE_IDS } from '../lib/listing-policy.mjs';

// Sources checked and not added because no login-free public feed or page exists.
export const UNAVAILABLE_SOURCES = Object.freeze([
  {
    id: 'upwork',
    name: 'Upwork',
    reason: 'No login-free public job feed: the RSS feed was retired in August 2024; /freelance-jobs and /nx/search/jobs return 403 Cloudflare challenges; robots.txt disallows /nx/ and /rss/. Not added.'
  }
]);

// Stage 4: hard daily limit across every source, best-scored first.
export const GLOBAL_DRAFT_CAP = Object.freeze({ daily: 5 });
export const DRAFT_MAX_AGE_HOURS = 36;
export const SOURCE_DEAD_AFTER_HOURS = 24;
export const SOURCE_DROP_AFTER_EMPTY_RUNS = 2;

export function livePlatformEntry(source) {
  const railSend = source.id === 'freelancermap';
  return {
    name: source.name,
    verdict: 'open',
    manualOnly: !railSend,
    sourceType: 'public_job_feed',
    draftChannel: `${source.id}_public_apply_draft`,
    liveChannel: railSend ? 'freelancermap_logged_in_application_form' : null,
    requiresHumanConfirmation: !railSend,
    approvalRequired: false,
    caps: { daily: source.draftCap.daily, weekly: source.draftCap.weekly },
    notes: `${source.termsNote} ${railSend ? 'Reviewed single applications go through the legal logged-in form with daily/weekly/monthly caps.' : 'No permitted automated send path and no logged-in session in this run; the rail records the failure and never impersonates a human.'}`
  };
}

```


===== FILE: freelance/agent/config/services.mjs (28811 chars) =====
```
// Real services from plans/freelance-agent-architecture.md.
// Floors are list prices in EUR/USD at 1:1, before platform fees.
// Stage 5 adds scopeNote and playbook paths for the services we can really deliver.
// Stage 7 adds three priced tiers per service.
export const SCORE_THRESHOLD = 65;
export const POLICY_VERSION = 'stage8-2026-12-16';

export const SERVICES = {
  audit: {
    name: 'AI-readiness / GEO audit',
    floor: 149,
    estimatedHours: 2,
    deliveryDays: 1,
    scopeNote: 'One public site, up to 10 pages: scored report, finished llms.txt, exact robots.txt lines and an ordered fix list. No wording changes, no ranking guarantee and no paid tools.',
    playbook: 'docs/delivery/audit.md',
    proof: 'A real ten-page run on www.netlify.com scored 91.4/100: https://pomf2.lain.la/f/rl8fr74l.pdf',
    proofUrl: 'https://pomf2.lain.la/f/rl8fr74l.pdf',
    strong: ['ai readiness', 'geo/aeo', 'geo audit', 'generative engine', 'ai search', 'ai visibility', 'ai overviews', 'chatgpt', 'perplexity', 'ai crawlers', 'llms.txt', 'technical seo', 'ki-readiness', 'ki audit', 'ki-audit', 'geo-audit', 'ki-suche', 'ki-sichtbarkeit', 'ki crawler', 'ki-crawler'],
    normal: ['seo', 'schema', 'structured data', 'audit', 'aeo', 'robots.txt', 'sitemap', 'website', 'webseite', 'strukturierte daten', 'ki-systeme'],
    negative: ['google business profile', 'local citations', 'local seo', 'link building', 'theme migration', 'monthly content', 'white-label', 'paid ads', 'wordpress remediation', 'wcag', 'core web vitals', 'linkaufbau', 'monatliche inhalte', 'bezahlte anzeigen', 'google business profil', 'lokale seo', 'lokales seo'],
    addons: [
      { id: 'schema_setup', label: 'schema/JSON-LD setup', amount: 149, extraDays: 1, patterns: [/schema (markup|setup)|json-ld|structured data|strukturierte daten/i] },
      { id: 'extra_pages', label: 'extra pages', amount: 90, extraDays: 1, patterns: [/up to 25 pages|25 pages|more than 10 pages|bis zu 25 seiten|mehr als 10 seiten/i] },
      { id: 'rush', label: 'rush delivery', amount: 50, extraDays: 0, patterns: [/\brush\b|\burgent\b|\beilig\b|\bexpress\b/i] }
    ]
  },
  llms_robots: {
    name: 'llms.txt + robots.txt',
    floor: 129,
    estimatedHours: 2,
    deliveryDays: 1,
    scopeNote: 'One site up to 40 sitemap URLs: finished llms.txt, exact robots.txt lines for the AI bots you choose, link checks and a short note. No content writing and no ranking promise.',
    playbook: 'docs/delivery/llms_robots.md',
    proof: 'A real generator run on hire.codered-engine.workers.dev: llms.txt from 7 fetched pages and robots.txt lines for the named AI crawlers, with the fetch log: https://codered-dot.github.io/income-engine/proof/llms-robots/',
    proofUrl: 'https://codered-dot.github.io/income-engine/proof/llms-robots/',
    strong: ['llms.txt', 'llms-full.txt', 'llms txt'],
    normal: ['robots.txt', 'ai crawlers', 'sitemap', 'gptbot', 'claudebot', 'perplexitybot', 'ki-crawler', 'ki crawler'],
    negative: ['ranking guarantee', 'monthly content', 'link building', 'ranking-garantie', 'monatliche inhalte', 'linkaufbau'],
    addons: [{ id: 'extra_site', label: 'second site', amount: 99, extraDays: 1, patterns: [/two sites|second domain|multiple sites|zwei websites|zweite domain/i] }]
  },
  schema: {
    name: 'Schema / JSON-LD',
    floor: 149,
    estimatedHours: 3,
    deliveryDays: 1,
    scopeNote: 'One page set with agreed schema types: valid JSON-LD, placement notes and test output. Facts only from the page; no fake reviews and no rich-result promise.',
    playbook: 'docs/delivery/schema.md',
    proof: 'My own page validates with 3 JSON-LD objects and 0 errors: https://freetools.codered-engine.workers.dev/',
    proofUrl: 'https://freetools.codered-engine.workers.dev/',
    strong: ['json-ld', 'schema markup', 'schema.org', 'structured data', 'faqpage', 'localbusiness', 'breadcrumblist', 'strukturierte daten', 'schema-daten'],
    normal: ['schema', 'microdata', 'rich results', 'search console', 'suchmaschinenkonsole'],
    negative: ['review markup', 'fake reviews', 'guaranteed rich results', 'local seo', 'google business profile', 'link building', 'monthly content', 'white-label', 'local citations', 'gefälschte bewertungen', 'lokales seo', 'linkaufbau'],
    addons: [{ id: 'schema_types', label: 'extra schema types', amount: 75, extraDays: 0, patterns: [/full schema|all schema|multiple schema|schema types|weitere schema-typen|alle schema-typen/i] }]
  },
  technical_seo: {
    name: 'Technical SEO fix list',
    floor: 149,
    estimatedHours: 3,
    deliveryDays: 2,
    scopeNote: 'One public website up to 20 URLs: crawl and index checks, five priority fixes with evidence, and a re-check step for each. Add-on covers up to four extra sites (five sites total). No backlinks, content writing or ranking guarantee.',
    playbook: 'docs/delivery/technical_seo.md',
    proof: 'My public audit report shows the same evidence-first format: https://pomf2.lain.la/f/rl8fr74l.pdf',
    proofUrl: 'https://pomf2.lain.la/f/rl8fr74l.pdf',
    strong: ['crawled - not indexed', 'crawled not indexed', 'not indexed', 'indexation', 'indexing issues', 'seo fix list', 'technical fix list', 'search console', 'google search console', 'canonical tags', 'meta robots', 'title tags', 'redirect chain', 'crawl budget', 'technical seo', 'technische seo', 'technisches seo', 'nicht indexiert', 'indexierungsprobleme', 'crawl-fehler', 'crawlfehler', 'canonical-tags', 'redirect-ketten', 'weiterleitungsketten', 'seo-fixliste', 'technische fehlerliste'],
    normal: ['seo', 'robots.txt', 'sitemap', 'website audit', 'crawl', 'audit', 'html', 'wordpress', 'shopify', 'webseite', 'suchmaschinenkonsole', 'indexierung'],
    negative: ['backlinks', 'link building', 'monthly content', 'content strategy', 'rank guarantee', 'ranking guarantee', 'local seo', 'google business profile', 'paid ads', 'social media', 'theme migration', 'wordpress remediation', 'wcag', 'linkaufbau', 'monatliche inhalte', 'content-strategie', 'ranking-garantie', 'lokales seo', 'bezahlte anzeigen', 'social-media', 'theme-migration', 'wordpress-sanierung'],
    addons: [
      { id: 'extra_sites', label: 'up to four extra sites', amount: 198, extraDays: 1, patterns: [/two to five websites|2[- ]?5 websites|two[- ]five websites|multiple websites|three websites|four websites|five websites|zwei bis fünf websites|mehrere websites|drei websites|vier websites|fünf websites/i] }
    ]
  },
  static_site: {
    name: 'GitHub Pages static site',
    floor: 349,
    estimatedHours: 12,
    deliveryDays: 4,
    scopeNote: 'One to five static pages: responsive HTML/CSS, sitemap, robots.txt and deploy guide. Client owns domain and form endpoint. No CMS, e-commerce, web app or logo design.',
    playbook: 'docs/delivery/static_site.md',
    proof: 'This static site is built, tested and deployed on GitHub Pages: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['github pages', 'cloudflare pages', 'static html', 'static site', 'wordpress to static', 'static html/css', 'single-page rebuild', 'landing page', 'landing pages', 'web design', 'website design', 'landingpage', 'statische website', 'statische seite', 'statische webseite', 'website erstellen', 'webseite erstellen', 'website design', 'webseite design', 'webdesign', 'webseiten design', 'one-pager', 'single-page', 'statisches html'],
    normal: ['html', 'css', 'website', 'webseite', 'deployment guide', 'migration', 'responsive', 'coming soon', 'sign-up', 'anmeldung', 'warteliste', 'umzug'],
    negative: ['e-commerce', 'woocommerce', 'shopify', 'theme migration', 'wordpress theme', 'web app', 'saas', 'marketplace', 'content management system', 'cms', 'branding', 'logo design', 'canva', 'elementor', 'onlineshop', 'online-shop', 'wordpress-theme', 'theme-migration', 'webapp', 'marktplatz', 'logo-design', 'content-management-system'],
    addons: [{ id: 'extra_pages', label: 'extra pages', amount: 99, extraDays: 1, patterns: [/up to 10 pages|10 pages|more than 5 pages|bis zu 10 seiten|mehr als 5 seiten/i] }]
  },
  actions: {
    name: 'GitHub Actions automation',
    floor: 249,
    estimatedHours: 8,
    deliveryDays: 2,
    scopeNote: 'One repo and up to three workflows: YAML, Node scripts, tests, secrets list and rollback notes. No AWS/ECS/Jenkins migration and no ongoing ops.',
    playbook: 'docs/delivery/actions.md',
    proof: 'Public build, data, order and smoke workflows run in this repo: https://github.com/codered-dot/income-engine',
    proofUrl: 'https://github.com/codered-dot/income-engine',
    strong: ['github actions', 'ci/cd', 'workflow', 'deployment pipeline', 'deployment-pipeline', 'github-workflow'],
    normal: ['github', 'node.js', 'tests', 'deploy', 'automation', 'automatisierung', 'testautomatisierung'],
    negative: ['aws', 'ecs', 'ecr', 'iam', 'docker', 'kubernetes', 'jenkins', 'several years', 'full-time', 'long-term', 'professional development experience', 'solutions architect', 'ai automation consultant', 'ai strategy', 'business consulting', 'meta ads', 'gohighlevel', 'follow business procedure', 'n8n', 'monday.com', 'make.com', 'zapier', 'airtable', 'hubspot', 'clickup', 'power automate', 'ai chatbot', 'chatbot development', 'mobile app', 'full-featured apps', 'whatsapp and instagram', 'mehrere jahre', 'vollzeit', 'langfristig', 'festanstellung', 'arbeitnehmerüberlassung'],
    addons: [{ id: 'extra_workflows', label: 'extra workflows', amount: 100, extraDays: 1, patterns: [/three workflows|3 workflows|multiple workflows|drei workflows|mehrere workflows/i] }]
  },
  node_script: {
    name: 'Node.js script / CLI',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    scopeNote: 'One Node 20 script or CLI: one input, one output, tests, sample run and README. No trading/real-time market feeds, no desktop app and no hosted backend.',
    playbook: 'docs/delivery/node_script.md',
    proof: 'Node 20 tools and `node --test` suites live in this repo: https://github.com/codered-dot/income-engine',
    proofUrl: 'https://github.com/codered-dot/income-engine',
    strong: ['node.js', 'node script', 'cli tool', 'cli-tool', 'typescript', 'mcp', 'rate sheet', 'rate sheets', 'call records', 'call data', 'billing script', 'billing calculator', 'abrechnungsskript', 'abrechnungstool', 'berechnungsskript', 'kalkulationstool', 'tarifberechnung'],
    normal: ['javascript', 'api', 'automated testing', 'ci/cd', 'script', 'automation', 'skript', 'automatisierung', 'billing', 'abrechnung', 'berechnen', 'berechnung', 'kalkulieren', 'tarif', 'preisliste', 'tarifliste', 'csv', 'rechner', 'cli'],
    negative: ['several years', 'full-time', 'long-term', 'backend applications', 'production codebase', 'senior', 'sênior', 'postgresql', 'drizzle', 'react', 'vue.js', 'angular', 'front-end', 'frontend', 'front end', 'code review', 'security review', 'meta ads', 'gohighlevel', 'full stack', 'kumomta', 'wildduck', 'proxmox', 'ansible', 'email infrastructure', 'real-time data pipeline', 'commodity market', 'live market prices', 'excel workbook', 'mehrere jahre', 'vollzeit', 'langfristig', 'backend-anwendungen', 'produktionscode', 'code-review', 'sicherheitsprüfung', 'festanstellung', 'arbeitnehmerüberlassung', 'excel-arbeitsmappe'],
    addons: [{ id: 'multi_step', label: 'multi-step automation', amount: 150, extraDays: 2, patterns: [/multi-step|multi step|several services|full pipeline|mehrstufig|mehrere dienste/i] }]
  },
  sheets_apps_script: {
    name: 'Spreadsheet / Apps Script repair',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    scopeNote: 'One existing spreadsheet or Apps Script project: reproduce the failure on a copy, fix up to two functions/triggers, test and deliver handover notes. No rebuild, data entry or Google account setting changes.',
    playbook: 'docs/delivery/sheets_apps_script.md',
    proof: 'Working, tested Google Sheets + Apps Script repair demo (Dates, duplicate emails, follow-up dates, guarded trigger; Node tests run the .gs files): https://github.com/codered-dot/sheets-apps-script-repair-demo',
    proofUrl: 'https://github.com/codered-dot/sheets-apps-script-repair-demo',
    strong: ['google apps script', 'apps script', 'app script', 'google sheets', 'google forms', 'form publisher', 'google calendar', 'excel repair', 'excel formula', 'spreadsheet repair', 'google tabellen', 'google-tabellen', 'excel reparieren', 'excel formel', 'tabelle reparieren', 'tabellenreparatur'],
    normal: ['spreadsheet', 'spreadsheets', 'excel', 'workbook', 'trigger', 'formula', 'google workspace', 'google docs', 'reporting system', 'tabelle', 'tabellen', 'arbeitsmappe', 'formel', 'formeln', 'berichtssystem'],
    negative: ['zapier', 'power automate', 'excel vba', 'sap', 'salesforce', 'data entry', 'part-time assistant', 'admin tasks', 'administrative support', 'enter contact details', 'real-time data pipeline', 'commodity market', 'live market prices', 'excel workbook', 'dateneingabe', 'teilzeit-assistenz', 'administrative unterstützung', 'excel-arbeitsmappe', 'excel vba', 'real-time datenpipeline'],
    addons: [
      { id: 'complex_repair', label: 'existing system audit + rebuild', amount: 150, extraDays: 1, patterns: [/existing .*(system|tracker|platform)|existing google workspace infrastructure|\bcrm\b|form publisher|multiple (forms|triggers)|patient|reporting and follow-up|bestehendes system|bestehenden tracker|bestehende plattform|mehrere formulare|mehrere trigger/i] }
    ]
  },
  apify: {
    name: 'Apify public-data collection',
    floor: 199,
    estimatedHours: 10,
    deliveryDays: 3,
    scopeNote: 'One public site or search listing, up to 500 rows: small Actor, one sample run, CSV/Excel export with dedupe and a short run report. Public data only; no login, CAPTCHA bypass or private personal data.',
    playbook: 'docs/delivery/apify.md',
    proof: '10 public Apify Actors live, 16 built: https://apify.com/codered_engine',
    proofUrl: 'https://apify.com/codered_engine',
    strong: ['apify', 'scraper', 'scraping', 'actors', 'dataset', 'public data', 'publicly available sources', 'product research', 'data extraction', 'extract data', 'public listings', 'shopping data', 'öffentliche daten', 'öffentlich zugängliche quellen', 'produktrecherche', 'datenextraktion', 'daten extrahieren', 'öffentliche listings'],
    normal: ['data collection', 'excel spreadsheet', 'api integration', 'scheduled searches', 'extraction', 'csv', 'datenerhebung', 'datensammlung', 'api-integration', 'geplante suchen', 'extraktion'],
    negative: ['login', 'captcha bypass', 'private data', 'hundreds of thousands', 'thousands of records', 'lead generation', 'email verification', 'pdf', 'enter contact', 'contact details', 'social media and marketplace', 'entire united states', 'all 50 states', 'nationwide', 'complete database', 'login', 'captcha', 'private daten', 'geschäftliche e-mails', 'e-mail-adressen', 'kontaktdaten', 'telefonnummern', 'leadgenerierung'],
    addons: [{ id: 'larger_run', label: 'larger dataset', amount: 100, extraDays: 1, patterns: [/10,000|10000|multiple countries|recurring for months|mehrere länder|über 10.000/i] }]
  },
  landing_page_copy: {
    name: 'Landing-page copy EN/DE',
    floor: 149,
    estimatedHours: 4,
    deliveryDays: 2,
    scopeNote: 'One landing page up to 700 words in English or German: headline, sections, proof points from client facts, short FAQ, one call to action and one revision. Add-on covers a second language. No invented earnings, stats or testimonials.',
    playbook: 'docs/delivery/landing_page_copy.md',
    proof: 'Bilingual English/German site copy and walkthroughs: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['landing page copy', 'landing-page copy', 'landing page', 'sales page', 'website copy', 'web copy', 'homepage copy', 'page copy', 'copywriting', 'copy writer', 'landing page text', 'website text', 'persuasive landing page', 'clear landing page', 'landingpage-text', 'landingpage text', 'landing-page-text', 'website-text', 'website text', 'webtexte', 'werbetexte', 'startseitentext', 'startseiten-text', 'verkaufsseite', 'verkaufstext'],
    normal: ['copy', 'content writing', 'website content', 'translation', 'german', 'deutsch', 'english', 'homepage', 'about page', 'services page', 'texte', 'inhalt', 'inhalte', 'übersetzung', 'startseite', 'leistungen'],
    negative: ['backlinks', 'seo article', 'academic', 'legal advice', 'financial advice', 'ghostwriting full book', 'screenplay', 'picture book', 'novel', 'thesis', 'dissertation', 'social media management', 'monthly content', 'blog posts', 'seo-artikel', 'akademisch', 'rechtliche beratung', 'finanzberatung', 'drehbuch', 'bilderbuch', 'roman', 'dissertation', 'social-media-management', 'monatliche inhalte', 'blogbeiträge'],
    addons: [{ id: 'second_language', label: 'second language', amount: 99, extraDays: 1, patterns: [/english and german|german and english|both languages|bilingual|zweisprachig|deutsch und englisch|englisch und deutsch/i] }]
  },
  video: {
    name: 'Video editing pipeline',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    floorLong: 349,
    scopeNote: 'One batch of client-owned footage: clean cuts, light grade, captions and one 9:16 or 16:9 export per agreed cut, plus one recut. No new filming, scripting, motion graphics or licensed music.',
    playbook: 'docs/delivery/video.md',
    proof: 'Checked 1080p long and 9:16 short outputs are in the repo stream pipeline.',
    proofUrl: 'https://github.com/codered-dot/income-engine/tree/main/stream/episodes',
    strong: ['video editing', 'video editor', 'ffmpeg', 'short-form', 'tiktok video', 'long-form video', 'videoschnitt', 'video-schnitt', 'videobearbeitung', 'video bearbeiten', 'videos bearbeiten', 'videoeditor', 'video-editor'],
    normal: ['tiktok', 'captions', 'mp4', 'youtube', 'thumbnail', 'cuts', 'edit', 'footage', 'videos', 'remote', 'remotely', 'minute', 'color grading', 'colour grading', 'subtitles', 'untertitel', 'schnitt', 'material', 'aufnahme', 'vorschau'],
    negative: ['motion graphics', '3d text', 'remotion', 'funny stories', 'scripted sketch', 'talking-head', 'b-roll', 'fun tiktok', 'creative tiktok', 'original vertical videos', 'script writing', 'voice over', 'social publishing', 'content creation', 'content creator', 'social media management', 'final cut pro', 'videographer', 'on-site', 'onsite', 'filming on location', 'on-site filming', 'vor ort filmen', 'dreharbeiten', 'videograf', 'motion-graphics', 'voice-over', 'drehbuch', 'ai video', 'ai tools', 'ai-generated'],
    addons: [{ id: 'long_plus_short', label: 'long cut + short', amount: 200, extraDays: 1, patterns: [/long-form|long form|long cut|youtube long|langfassung|langvideo|langvideo plus kurzvideo/i] }]
  },
  writing: {
    name: 'Technical writing EN/DE',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 3,
    scopeNote: 'One technical article or guide up to 1,200 words in English or German, one revision, sources checked. No academic writing, legal/financial advice or sales copy.',
    playbook: 'docs/delivery/writing.md',
    proof: 'Bilingual blog and dev.to walkthroughs: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['technical writer', 'technical writing', 'science writer', 'white paper', 'whitepaper', 'developer documentation', 'technischer redakteur', 'technische redaktion', 'technisches schreiben', 'entwicklerdokumentation', 'technische dokumentation'],
    normal: ['article', 'documentation', 'docs', 'blog', 'content writing', 'german and english', 'deutsch und englisch', 'artikel', 'dokumentation', 'fachartikel', 'deutsch', 'englisch'],
    negative: ['academic', 'legal advice', 'financial advice', 'copywriting', 'sales page', 'genealogy', 'family line', 'project details needed', 'requirements to be discussed', 'akademisch', 'rechtliche beratung', 'finanzberatung', 'verkaufsseite', 'werbetexte'],
    addons: [{ id: 'extra_words', label: 'extra words', amount: 120, extraDays: 1, patterns: [/2,000 words|2000 words|long-form article|über 2.000 wörter|2000 wörter/i] }]
  },
  worker_api: {
    name: 'Cloudflare Worker / API',
    floor: 299,
    estimatedHours: 12,
    deliveryDays: 4,
    scopeNote: 'One small Cloudflare Worker or API: up to four endpoints, tests, OpenAPI spec and deploy guide. Client owns the Cloudflare account. No existing platform takeover or long-lived secret storage.',
    playbook: 'docs/delivery/worker_api.md',
    proof: 'Live audit API and OpenAPI 3.1 spec: https://agentready.codered-engine.workers.dev/',
    proofUrl: 'https://agentready.codered-engine.workers.dev/',
    strong: ['cloudflare workers', 'cloudflare worker', 'openapi', 'backend automations', 'worker api', 'backend-automatisierungen', 'worker-api'],
    normal: ['api', 'rest api', 'worker', 'cron', 'javascript', 'github actions', 'rest-api'],
    negative: ['aws', 'ecs', 'ecr', 'iam', 'supabase', 'postgres', 'react', '4+ years', 'production cloudflare workers experience', 'meta ads', 'gohighlevel', 'full stack', 'kumomta', 'wildduck', 'proxmox', 'ansible', 'email infrastructure', 'mehrere jahre', 'vollzeit', 'festanstellung', 'arbeitnehmerüberlassung'],
    addons: [{ id: 'scheduled_jobs', label: 'scheduled jobs', amount: 100, extraDays: 1, patterns: [/cron|scheduled|recurring|geplant|wiederkehrend/i] }]
  }
};

export const SERVICE_IDS = Object.keys(SERVICES);

// Stage 7: three tiers per service. Small is the floor, middle is a package
// around EUR 299 (except static_site and worker_api), high is around EUR 499.
// Scope additions are kept short enough for a proposal sentence.
const TIER_SPECS = {
  audit: {
    middle: { en: 'the priority fixes from the audit plus a re-check of the changed pages', de: 'die wichtigsten Korrekturen aus dem Audit und eine Nachprüfung der geänderten Seiten' },
    high: { en: 'the audit, the fixes and 30 days of monitoring with a re-check of the key pages', de: 'das Audit, die Korrekturen und 30 Tage Monitoring mit einer Nachprüfung der wichtigsten Seiten' }
  },
  llms_robots: {
    middle: { en: 'a second site or up to 80 URLs, with link checks and a re-check', de: 'eine zweite Website oder bis zu 80 URLs mit Linkprüfung und Nachkontrolle' },
    high: { en: 'the files on two sites plus 30 days of monitoring of status codes and bot access', de: 'die Dateien auf zwei Websites und 30 Tage Monitoring von Statuscodes und Bot-Zugriff' }
  },
  schema: {
    middle: { en: 'JSON-LD for up to five page types plus a validation report and fix notes', de: 'JSON-LD für bis zu fünf Seitentypen sowie einen Prüfbericht und Korrekturhinweise' },
    high: { en: 'the schema rollout across the site plus 30 days of validation monitoring', de: 'die Schema-Einführung auf der ganzen Website und 30 Tage Validierungs-Monitoring' }
  },
  technical_seo: {
    middle: { en: 'the priority fixes implemented or a second site checked, with a re-check of each fix', de: 'die wichtigsten Korrekturen oder eine zweite geprüfte Website mit Nachkontrolle jedes Fixes' },
    high: { en: 'the fixes, a second re-check and 30 days of monitoring of index status', de: 'die Korrekturen, eine zweite Nachkontrolle und 30 Tage Monitoring des Indexstatus' }
  },
  static_site: {
    middle: { en: 'up to 10 pages with a blog index or two extra page templates, sitemap and form checks', de: 'bis zu 10 Seiten mit Blog-Übersicht oder zwei zusätzlichen Seitenvorlagen, Sitemap und Formularprüfung' },
    high: { en: 'the 10-page site plus a second language version or 30 days of post-launch checks', de: 'die 10-Seiten-Website sowie eine zweite Sprachversion oder 30 Tage Prüfung nach dem Start' }
  },
  actions: {
    middle: { en: 'two workflows with tests, dry runs and rollback notes', de: 'zwei Workflows mit Tests, Probeläufen und Hinweisen zum Zurückrollen' },
    high: { en: 'the workflow set plus 30 days of run monitoring and one tuning pass', de: 'die Workflow-Reihe und 30 Tage Laufüberwachung mit einer Anpassungsrunde' }
  },
  node_script: {
    middle: { en: 'a second input/output path or a small web interface with tests and sample data', de: 'ein zweiter Eingabe-/Ausgabepfad oder eine kleine Weboberfläche mit Tests und Beispieldaten' },
    high: { en: 'the script, a second deliverable and 30 days of run monitoring or fixes', de: 'das Skript, ein zweites Ergebnis und 30 Tage Laufüberwachung oder Korrekturen' }
  },
  sheets_apps_script: {
    middle: { en: 'the repair plus two related automations or a second sheet template, tested on a copy', de: 'die Reparatur sowie zwei verwandte Automatisierungen oder eine zweite Tabellenvorlage, getestet an einer Kopie' },
    high: { en: 'the repair, the extra automations and 30 days of trigger monitoring', de: 'die Reparatur, die zusätzlichen Automatisierungen und 30 Tage Trigger-Monitoring' }
  },
  apify: {
    middle: { en: 'two Actors or up to 2,000 rows with dedupe, schedule notes and a run report', de: 'zwei Actors oder bis zu 2.000 Zeilen mit Duplikatbereinigung, Zeitplanhinweisen und Laufbericht' },
    high: { en: 'the Actor set plus 30 days of run monitoring and one schedule check', de: 'die Actor-Reihe sowie 30 Tage Laufüberwachung und eine Prüfung des Zeitplans' }
  },
  landing_page_copy: {
    middle: { en: 'the landing page plus a second page such as services or FAQ in the same language', de: 'die Landingpage sowie eine zweite Seite wie Leistungen oder FAQ in derselben Sprache' },
    high: { en: 'the copy in a second language plus 30 days of small text fixes', de: 'die Texte in einer zweiten Sprache und 30 Tage kleine Textkorrekturen' }
  },
  video: {
    middle: { en: 'two deliverables: one long cut plus one short cut', de: 'zwei Ergebnisse: ein langer Schnitt plus ein Kurzvideo' },
    high: { en: 'the long and short cuts plus a second language subtitle version or 30 days of recut checks', de: 'der lange und der kurze Schnitt sowie eine Untertitel-Fassung in einer zweiten Sprache oder 30 Tage Nachschnitt-Prüfung' }
  },
  writing: {
    middle: { en: 'two related articles or a guide plus a summary sheet, with sources checked', de: 'zwei verwandte Artikel oder ein Leitfaden plus Übersichtsblatt mit geprüften Quellen' },
    high: { en: 'the guide in a second language plus 30 days of factual corrections', de: 'der Leitfaden in einer zweiten Sprache und 30 Tage sachliche Korrekturen' }
  },
  worker_api: {
    middle: { en: 'up to four endpoints with tests, OpenAPI spec and scheduled checks', de: 'bis zu vier Endpunkte mit Tests, OpenAPI-Beschreibung und geplanten Prüfungen' },
    high: { en: 'the API plus 30 days of monitoring and one small endpoint addition', de: 'die API sowie 30 Tage Monitoring und ein kleiner zusätzlicher Endpunkt' }
  }
};

function buildTiers(service, id) {
  const spec = TIER_SPECS[id];
  if (!spec) throw new Error(`missing tier spec for ${id}`);
  const middlePrice = id === 'static_site' ? 399 : id === 'worker_api' ? 349 : 299;
  const highPrice = 499;
  const smallDays = service.deliveryDays;
  const middleDays = service.deliveryDays + 2;
  const highDays = service.deliveryDays + 4;
  const small = {
    id: 'small', name: 'Small fixed job', nameDe: 'Kleines Paket', price: service.floor, deliveryDays: smallDays,
    scope: service.scopeNote, scopeAddon: '',
    upsellEn: `The next tier is the Middle package: it delivers ${spec.middle.en}.`,
    upsellDe: `Die nächste Stufe ist das Mittlere Paket: Es liefert ${spec.middle.de}.`
  };
  const middle = {
    id: 'middle', name: 'Middle package', nameDe: 'Mittleres Paket', price: middlePrice, deliveryDays: middleDays,
    scope: `${service.scopeNote} Plus ${spec.middle.en}.`, scopeAddonEn: spec.middle.en, scopeAddonDe: spec.middle.de,
    upsellEn: `The next tier is the High package: it delivers ${spec.high.en}.`,
    upsellDe: `Die nächste Stufe ist das Große Paket: Es liefert ${spec.high.de}.`
  };
  const high = {
    id: 'high', name: 'High package', nameDe: 'Großes Paket', price: highPrice, deliveryDays: highDays,
    scope: `${service.scopeNote} Plus ${spec.middle.en}. Plus ${spec.high.en}.`, scopeAddonEn: spec.high.en, scopeAddonDe: spec.high.de,
    upsellEn: 'The next tier is the Retainer package: it delivers the same scope and monitoring for one site each month.',
    upsellDe: 'Die nächste Stufe ist das Betreuungspaket: Es liefert denselben Umfang mit Monitoring für eine Website pro Monat.'
  };
  return { tiers: [small, middle, high], addonFeatures: service.addons || [] };
}

for (const [id, service] of Object.entries(SERVICES)) {
  Object.assign(service, buildTiers(service, id));
}


```


===== FILE: freelance/agent/config/payments.mjs (2036 chars) =====
```
// Stage 8: live one-time payment links for the three GEO audit tiers.
// Created in Stripe (livemode) on 2026-12-16:
//  - Small:  €149, delivery in 24 hours
//  - Middle: €299, delivery in 3 days
//  - High:   €499, delivery in 5 days
// Product names include the tier name and the delivery time. No subscriptions.
export const AUDIT_TIERS = Object.freeze({
  small: {
    tier: 'small',
    name: 'GEO Audit Small (up to 10 pages) — 24-hour delivery',
    priceEur: 149,
    deliveryDays: 1,
    deliveryLabelEn: '24-hour delivery',
    deliveryLabelDe: 'Lieferung in 24 Stunden',
    productId: 'prod_Vore1oPkizoh6G',
    priceId: 'price_1UnDv7V05gWq3LvXQo5pyT2N',
    paymentLinkId: 'plink_1UnDvFV05gWq3LvX0NlzIvct',
    url: 'https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l'
  },
  middle: {
    tier: 'middle',
    name: 'GEO Audit Middle (priority fixes + re-check) — 3-day delivery',
    priceEur: 299,
    deliveryDays: 3,
    deliveryLabelEn: '3-day delivery',
    deliveryLabelDe: 'Lieferung in 3 Tagen',
    productId: 'prod_VoreMOaQC2JAAj',
    priceId: 'price_1UnDv7V05gWq3LvXsiV5mbsa',
    paymentLinkId: 'plink_1UnDvFV05gWq3LvXjArfBzbr',
    url: 'https://buy.stripe.com/fZuaF0fiqfQI9CVbC84ko1k'
  },
  high: {
    tier: 'high',
    name: 'GEO Audit High (fixes + 30-day monitoring) — 5-day delivery',
    priceEur: 499,
    deliveryDays: 5,
    deliveryLabelEn: '5-day delivery',
    deliveryLabelDe: 'Lieferung in 5 Tagen',
    productId: 'prod_VoreQV4wAWYO4x',
    priceId: 'price_1UnDv7V05gWq3LvXesxvamss',
    paymentLinkId: 'plink_1UnDvFV05gWq3LvX5QIjrvvi',
    url: 'https://buy.stripe.com/fZuaF0c6e4802at8pW4ko1m'
  }
});

export const SMALL_AUDIT_LINK = AUDIT_TIERS.small.url;

export const PAYMENT_LINE_EN =
  `If you want a paid start today, book the small GEO audit (€149, 24-hour delivery) here: ${SMALL_AUDIT_LINK}`;

export const PAYMENT_LINE_DE =
  `Wenn Sie direkt mit einem bezahlten Schritt starten möchten, buchen Sie hier das kleine GEO-Audit (149 €, Lieferung in 24 Stunden): ${SMALL_AUDIT_LINK}`;

```


===== FILE: freelance/agent/lib/listing-policy.mjs (9785 chars) =====
```
// Stage 8: listing policy. Two questions before any score or draft:
//  1. Is this a project listing where a client buys a fixed-scope deliverable
//     from a freelancer (not an employment ad or employee leasing)?
//  2. Does the service we would quote cover the stack the client asked for?
// Anything else is refused with an explicit code.

export const PROJECT_FILTER_VERSION = 'stage8-project-filter-2026-12-16';

// Job boards are not project sources. They are kept here only as a recorded
// policy refusal; they are not in LIVE_SOURCES and are never fetched.
export const REFUSED_SOURCES = Object.freeze([
  {
    id: 'arbeitnow',
    name: 'Arbeitnow API',
    code: 'JOB_BOARD_NOT_PROJECT',
    reason: 'Arbeitnow is a job board, not a project source. Job ads such as D04 (Awin, 23-month fixed-term position, m/w/d) and D05 (TransPerfect, SEO Specialist recruiting ad) are not fixed-scope freelance projects. Source dropped and its drafts removed.',
    removedDrafts: ['D04', 'D05']
  }
]);

export const DROPPED_SOURCE_IDS = new Set(REFUSED_SOURCES.map((source) => source.id));

const EMPLOYMENT_RE = new RegExp([
  '\\bfestanstellung\\b', '\\bfest angestellt\\b', '\\bfeste anstellung\\b',
  '\\barbeitsvertrag\\b', '\\bsozialversicherungspflichtig\\b',
  '\\bunbefristet(?:e|er|en|es)?\\b',
  '\\bbefristete(?:r|n|s)?\\s+(?:stelle|position|vertrag|anstellung)\\b',
  '\\b(?:auf|für)\\s+\\d+\\s+monate(?:n)?\\s+befristet\\b',
  '\\bfixed[- ]term position\\b', '\\bfixed[- ]term contract\\b',
  '\\bcontract duration of \\d+ months\\b',
  '\\b(?:23|24|12)[- ]month(?:s)? (?:fixed[- ]term )?(?:position|contract)\\b',
  '\\bpermanent (?:role|position|employment)\\b', '\\bfull[- ]time position\\b', '\\bpart[- ]time position\\b',
  '\\bworking student\\b', '\\bwerkstudent(?:in)?\\b', '\\bstudentische hilfskraft\\b',
  '\\binternship\\b', '\\bworking student\\b',
  '\\bemployee[- ]leasing\\b', '\\barbeitnehmerüberlassung\\b', '\\bzeitarbeit\\b', '\\bleiharbeit\\b',
  '\\bposition responsibilities\\b', '\\bkey responsibilities\\b', '\\breporting to\\b', '\\breports to\\b',
  '\\bemployment type\\b', '\\bsalary range\\b', '\\bannual salary\\b', '\\bpaid time off\\b',
  '\\bhealth insurance\\b', '\\b401\\(k\\)\\b', '\\bvisa sponsorship\\b', '\\bequal opportunity employer\\b',
  '\\bthis (?:job|position|role) (?:is )?(?:a )?(?:fixed|full|part)[- ]term\\b',
  '\\bm\\s*/\\s*w\\s*/\\s*d\\b',
  '\\bauslastung\\s*:\\s*(?:vollzeit|teilzeit)\\b',
  '\\blaufzeit\\s*:\\s*\\d+\\s*(?:monate|monaten|wochen)\\b',
  '\\boption auf verlängerung\\b',
  '\\b(?:attach(?:ing)? (?:your )?resume|send (?:your )?resume|upload (?:your )?resume|apply with your resume|english speaking jobs in)\\b'
].join('|'), 'i');

export function hasEmploymentWords(text) {
  return EMPLOYMENT_RE.test(String(text || ''))
    || /(?:^|[\s(])anü(?=[\s).,;:]|$)/i.test(String(text || ''));
}

// Words that prove the listing is buying work from a freelancer, not hiring
// an employee. The user's minimum set is included verbatim.
const PROJECT_WORD_PATTERNS = [
  /festpreis/i,
  /fixed[ -]?price/i,
  /pauschal/i,
  /\bbudget\b/i,
  /\bprojekt\b/i,
  /\bproject\b/i,
  /auf anfrage/i,
  /\bstundensatz\b/i,
  /\bhourly rate\b/i,
  /\btagessatz\b/i,
  /\bdaily rate\b/i,
  /\bfreelanc(?:e|er|ing)\b/i,
  /\bfreiberuflich/i,
  /\bcontracting\b/i,
  /\bwerkvertrag\b/i,
  /\bleistungsbeschreibung\b/i,
  /\blieferumfang\b/i,
  /\bdeliverables?\b/i,
  /\bproject[- ]based\b/i
];

// Commercial or concrete fixed-scope signals (stronger than the bare word "project").
const STRONG_SCOPE_PATTERNS = [
  /festpreis/i,
  /fixed[ -]?price/i,
  /pauschal/i,
  /\bbudget\b/i,
  /auf anfrage/i,
  /\bstundensatz\b/i,
  /\bhourly rate\b/i,
  /\btagessatz\b/i,
  /\bdaily rate\b/i,
  /\bprojektpreis\b/i,
  /\bprojektbezogene vergütung\b/i,
  /\bverguetung\b/i,
  /\bvergütung\b/i,
  /\bhonorar\b/i,
  /\bprojektbezogen\b/i,
  /\bprojektumfang\b/i,
  /\bprojektauftrag\b/i,
  /\bwerkvertrag\b/i,
  /\bleistungsbeschreibung\b/i,
  /\blieferumfang\b/i,
  /\bdeliverables?\b/i,
  /\bscope of work\b/i
];

export function projectListingFilter(job) {
  const text = [
    job?.title || '',
    job?.description || '',
    Array.isArray(job?.skills) ? job.skills.join(' ') : '',
    Array.isArray(job?.jobTypes) ? job.jobTypes.join(' ') : '',
    job?.contractType || ''
  ].join(' ').toLowerCase();

  const contractType = String(job?.contractType || '').toLowerCase();
  const skillsText = (Array.isArray(job?.skills) ? job.skills : []).join(' ').toLowerCase();
  const leasing = /employee[_-]?leasing/.test(contractType)
    || /\b(?:arbeitnehmerüberlassung|zeitarbeit|leiharbeit|employee leasing)\b/i.test(`${job?.title || ''} ${skillsText}`);
  const permanent = /permanent[_-]?position/.test(contractType);
  const employment = leasing || permanent || hasEmploymentWords(text);

  const projectWords = [...new Set(PROJECT_WORD_PATTERNS.filter((re) => re.test(text)).map((re) => re.source))];
  const strongSignals = [...new Set(STRONG_SCOPE_PATTERNS.filter((re) => re.test(text)).map((re) => re.source))];
  if (job?.budget && job.budget.currency && job.budget.max != null) {
    projectWords.push('budget');
    strongSignals.push('budget');
  }
  const hasProjectWord = projectWords.length > 0 || /\bproject\b/i.test(text);
  const ok = !employment && hasProjectWord;

  let code = null;
  let reason = null;
  if (employment) {
    code = 'EMPLOYMENT_OR_LEASING';
    reason = leasing
      ? 'listing is an employee-leasing (Arbeitnehmerüberlassung/ANÜ) role, not a fixed-scope freelance project'
      : 'listing is an employment ad (fixed-term/permanent position, m/w/d), not a fixed-scope freelance project';
  } else if (!hasProjectWord) {
    code = 'NO_PROJECT_SIGNAL';
    reason = 'listing has none of the project/fixed-price words (fixed price, budget, project, auf Anfrage, hourly rate); it does not ask for a fixed-scope deliverable';
  }

  return {
    ok,
    code,
    reason,
    contractType: contractType || null,
    employment,
    leasing,
    hasProjectWord,
    strongFixedScope: strongSignals.length > 0,
    signals: [...new Set([...projectWords, ...strongSignals])].slice(0, 12)
  };
}

// Stack rules: a quoted service must be the thing the client asked for.
// Each rule lists what the client asked for and what our service actually covers.
const STACK_RULES = {
  static_site: [
    {
      test: /\bblazor\b/i,
      stack: 'Blazor / .NET',
      offered: 'hand-written HTML/CSS static pages only'
    },
    {
      test: /\b(?:asp\.?net|\.net core|\.net|dotnet|c#)\b/i,
      stack: '.NET / C#',
      offered: 'hand-written HTML/CSS static pages only'
    },
    {
      test: /\b(?:react(?:\.js)?|next\.?js|vue(?:\.js)?|nuxt|angular|svelte(?:kit)?)\b/i,
      stack: 'React/Next.js/Vue/Angular/Svelte',
      offered: 'hand-written HTML/CSS static pages only'
    },
    {
      test: /\b(?:wordpress|woocommerce|shopify|webflow|wix|squarespace|framer)\b/i,
      except: /\b(?:to|into|→)\s*static\b|\bstatic\s+(?:html|site|website)\b[^.]{0,60}\b(?:from|instead of)\b|wordpress to static/i,
      stack: 'WordPress/Shopify/Webflow/Wix CMS',
      offered: 'hand-written HTML/CSS static pages only (WordPress-to-static export is covered)'
    },
    {
      test: /\b(?:laravel|php|ruby on rails|django|flask|node(?:\.js)? app)\b/i,
      stack: 'PHP/Laravel/Ruby/Django/Node web app',
      offered: 'hand-written HTML/CSS static pages only'
    }
  ],
  sheets_apps_script: [
    {
      test: /\b(?:vba|power automate|office scripts?|zapier|salesforce|sap|airtable)\b/i,
      stack: 'VBA/Power Automate/Salesforce/SAP/Airtable',
      offered: 'Google Sheets and Google Apps Script only'
    }
  ],
  actions: [
    {
      test: /\b(?:gitlab ci|jenkins|circleci|azure devops|bitbucket pipelines)\b/i,
      stack: 'GitLab CI/Jenkins/CircleCI/Azure DevOps',
      offered: 'GitHub Actions only'
    }
  ],
  worker_api: [
    {
      test: /\b(?:aws lambda|azure functions?|google cloud functions?|kubernetes|express app|django|rails api)\b/i,
      stack: 'AWS/Azure/GCP/Kubernetes/Express/Django',
      offered: 'one small Cloudflare Worker/API only'
    }
  ],
  video: [
    {
      test: /\b(?:after effects|premiere pro|davinci resolve|motion graphics|3d animation)\b/i,
      stack: 'After Effects/Premiere/DaVinci/motion graphics',
      offered: 'ffmpeg batch editing pipeline only'
    }
  ],
  node_script: [
    {
      test: /\b(?:python|php|c#|ruby|golang)\b/i,
      except: /\bnode(?:\.js)?\b|\bjavascript\b/i,
      stack: 'Python/PHP/C#/Ruby/Go',
      offered: 'Node.js scripts only (Node 20, no paid dependencies)'
    },
    {
      test: /\bjava\b(?!script)/i,
      except: /\bnode(?:\.js)?\b|\bjavascript\b/i,
      stack: 'Java',
      offered: 'Node.js scripts only (Node 20, no paid dependencies)'
    }
  ],
  apify: [
    {
      test: /\b(?:scrapy|selenium|puppeteer|playwright|octoparse|browser automation)\b/i,
      except: /\bapify\b/i,
      stack: 'standalone scraper (Scrapy/Selenium/Puppeteer/Playwright)',
      offered: 'Apify Actors only'
    }
  ]
};

export function stackRefusal(job, serviceId) {
  const rules = STACK_RULES[serviceId];
  if (!rules) return null;
  const text = [
    job?.title || '',
    job?.description || '',
    Array.isArray(job?.skills) ? job.skills.join(' ') : ''
  ].join(' ');
  for (const rule of rules) {
    if (rule.except && rule.except.test(text)) continue;
    if (rule.test.test(text)) {
      return {
        code: 'STACK_NOT_OFFERED',
        stack: rule.stack,
        offered: rule.offered,
        reason: `STACK_NOT_OFFERED: client asked for ${rule.stack}; ${serviceId} covers ${rule.offered}. The draft must not substitute a different product.`
      };
    }
  }
  return null;
}

```


===== FILE: freelance/agent/lib/scorer.mjs (13321 chars) =====
```
import { SERVICES, SCORE_THRESHOLD } from '../config/services.mjs';
import { FX_TO_EUR, PLATFORMS } from '../config/platforms.mjs';
import { stackRefusal } from './listing-policy.mjs';

const HARD_FLAGS = [
  {
    id: 'location_restriction',
    reason: 'role has a location or residency restriction we do not meet',
    test: (t) => /\b(uk[- ]based freelancer|must be based in (north or south america|the us|usa|uk)|applicant location requirement[^.\n]*india|only applicants from|must reside in|us[- ]based freelancer required|nur bewerber aus|muss in deutschland wohnen|vor ort in)\b/i.test(t)
  },
  {
    id: 'off_platform_or_fraud',
    reason: 'off-platform payment, fake reviews or bypass request',
    test: (t) => /\b(whatsapp me|contact me on whatsapp|message me on whatsapp|whatsapp for payment|pay (?:me )?(?:on|via) whatsapp|telegram|gift card|bypass captcha|captcha bypass|fake reviews?|buy reviews?|scrape behind a login|off[- ]platform payment)\b/i.test(t)
  },
  {
    id: 'personal_data_scraping',
    reason: 'bulk email or personal-data scraping is outside our delivery rules',
    test: (t) => /\b(scrap|scraping|data collection|company data|datenerfassung)\b/i.test(t) && /\b(email addresses|business emails|geschäftliche e-mails|e-mails|personal data|gdpr|data protection|contact details|phone numbers|business contact|kontaktdaten|telefonnummern)\b/i.test(t)
  },
  {
    id: 'out_of_scope_creative_video',
    reason: 'creative scripted video or motion-graphics work is outside our pipeline',
    test: (t) => /\b(motion graphics|motion-graphics|3d text|3d animation|remotion|funny stories|scripted sketch|fun or trending|photos or video clips set to music|original vertical videos|script writing|voice over|voice-over|social publishing|documentary filmmaker|creative storyteller|vfx|visual effects)\b/i.test(t)
  },
  {
    id: 'full_time_employment',
    reason: 'employment or employee-leasing role is outside our fixed-scope service model',
    test: (t, job) => {
      const type = String(job?.contractType || '').toLowerCase();
      if (/employee[_-]?leasing|permanent[_-]?position/.test(type)) return true;
      // Stage 8: do not flag availability words such as Vollzeit/full-time on a
      // genuine freelance project. Flag only explicit employment/leasing wording.
      return /\b(feste anstellung|fest angestellt|festanstellung|arbeitsvertrag|sozialversicherungspflichtig|unbefristet|befristete stelle|befristeter arbeitsvertrag|auf \d+ monate befristet|fixed[- ]term position|contract duration of \d+ months|arbeitnehmerüberlassung|zeitarbeit|leiharbeit|employee[- ]leasing|permanent role|permanent position|full[- ]time position|part[- ]time position|position responsibilities|key responsibilities|reporting to|reports to|employment type|salary range|annual salary|salary of|paid time off|health insurance|401\(k\)|visa sponsorship|equal opportunity employer|working student|werkstudent|student assistant|studentische hilfskraft|internship|praktikum|praktikant)\b/i.test(t) || /\bm\s*\/\s*w\s*\/\s*d\b/i.test(t) || /\bauslastung\s*:\s*(?:vollzeit|teilzeit)\b/i.test(t) || /\blaufzeit\s*:\s*\d+\s*(?:monate|monaten|wochen)\b/i.test(t) || /\b(?:attach(?:ing)? (?:your )?resume|send (?:your )?resume|upload (?:your )?resume|apply with your resume|english speaking jobs in)\b/i.test(t) || /(?:^|[\s(])anü(?=\s|$|[.,;:])/i.test(t);
    }
  },
  {
    id: 'out_of_scope_sales_role',
    reason: 'sales, commission or business-development role is outside our fixed-scope service model',
    test: (t) => /\b(vertriebler|vertriebsmitarbeiter|vertriebspartner|sales manager|sales representative|sales executive|business development|akquise|kaltakquise|commission[- ]only|provision[- ]only|provisionsbasis)\b/i.test(t)
  },
  {
    id: 'out_of_scope_platform_build',
    reason: 'large platform build, ad-ops migration or AI consulting role is outside our service inventory',
    test: (t) => /\b(meta ads|gohighlevel|build a proprietary|full[- ]stack development|solutions architect|ai automation consultant|edtech|career development platform)\b/i.test(t) || /\bbuild a\b[^.]{0,80}\b(platform|saas|marketplace|web app)\b/i.test(t) || /\bproduction-ready\b[^.]{0,50}\b(platform|saas|marketplace)\b/i.test(t)
  },
  {
    id: 'out_of_scope_infrastructure',
    reason: 'mail server or infrastructure engineering is outside our service inventory',
    test: (t) => /\b(kumomta|wildduck|proxmox|ansible|email infrastructure|multi-tenant email|multi-tenant saas)\b/i.test(t)
  },
  {
    id: 'out_of_scope_wordpress_remediation',
    reason: 'large WordPress remediation/WCAG project is outside our service inventory',
    test: (t) => /\b(wordpress remediation|wordpress engineer|25 sections|wcag 2\.2|openai codex|claude code-style)\b/i.test(t)
  },
  {
    id: 'out_of_scope_infra',
    reason: 'AWS/Docker infrastructure work is outside our proof list',
    test: (t) => /\b(aws|amazon web services|ecs|ecr|kubernetes|k8s|terraform|dockerized|devops|sre)\b/i.test(t) || /\b(docker (?:builds?|deploy|image|compose)|deploy (?:on|to) docker)\b/i.test(t)
  },
  {
    id: 'out_of_scope_paid_ads',
    reason: 'paid ads campaign management is outside our copy and build services',
    test: (t, job) => {
      const title = String(job?.title || '');
      const body = `${title} ${job?.description || ''}`;
      const adWork = /\b(google ads|google adwords|meta ads|facebook ads|linkedin ads|ppc|paid ads|adwords|ads manager|campaign management|ad optimisation|ad optimization|google ads specialist|google ads manager)\b/i.test(body);
      const adRole = /\b(specialist|manager|expert|consultant|management|manage|optimise|optimize|campaign|set ?up|run)\b/i.test(title);
      const copyJob = /\b(landing page copy|landing-page copy|website copy|web copy|copywriting|copy writer|video editing|apps script|technical writing)\b/i.test(title);
      return adWork && adRole && !copyJob;
    }
  },
  {
    id: 'out_of_scope_email_outreach',
    reason: 'cold email outreach and lead-generation work is outside our service list',
    test: (t, job) => {
      const title = String(job?.title || '');
      const body = `${title} ${job?.description || ''}`;
      const outreach = /\b(email outreach|b2b email outreach|cold email|outreach specialist|outreach campaign|lead generation specialist|appointment setting|lead generation executive|outbound email)\b/i.test(body);
      const copyJob = /\b(landing page copy|website copy|copywriting|technical writing|google apps script|apps script|video editing)\b/i.test(title);
      return outreach && !copyJob;
    }
  }
];

const DE_WORDS = ['ich', 'wir', 'sie', 'und', 'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'für', 'mit', 'von', 'auf', 'ist', 'sind', 'wird', 'werden', 'nicht', 'bitte', 'projekt', 'aufgaben', 'gesucht', 'benötigen', 'benötige', 'brauche', 'ihre', 'ihr', 'unser', 'unsere', 'bei', 'als', 'zu', 'im', 'zum', 'zur', 'über', 'nach', 'aus', 'oder', 'aber', 'auch', 'noch', 'sehr', 'kann', 'muss', 'sollen', 'haben', 'hat', 'wurde', 'würde', 'möchte', 'gerne', 'gern', 'sowie', 'deutsch', 'deutschsprachig', 'webseite', 'seite', 'inhalte', 'texte', 'jetzt'];
const EN_WORDS = ['the', 'and', 'for', 'with', 'you', 'we', 'your', 'our', 'is', 'are', 'to', 'of', 'in', 'on', 'that', 'this', 'need', 'looking', 'project', 'please', 'want', 'from', 'will', 'have', 'has', 'can', 'would', 'should', 'about', 'who', 'what', 'how', 'website', 'pages'];

export function detectLanguage(jobOrText) {
  const text = typeof jobOrText === 'string'
    ? jobOrText
    : `${jobOrText?.title || ''} ${jobOrText?.description || ''} ${(jobOrText?.skills || []).join(' ')}`;
  if (!String(text || '').trim()) return 'en';
  const lower = ` ${String(text).toLowerCase()} `;
  let de = 0;
  let en = 0;
  for (const word of DE_WORDS) {
    const m = lower.match(new RegExp(`\\b${word}\\b`, 'g'));
    if (m) de += m.length;
  }
  for (const word of EN_WORDS) {
    const m = lower.match(new RegExp(`\\b${word}\\b`, 'g'));
    if (m) en += m.length;
  }
  // Umlauts and ß are a strong extra signal when the word lists are close.
  const umlauts = (lower.match(/[äöüß]/g) || []).length;
  if (umlauts >= 2) de += 2;
  if (de >= 3 && de >= en * 1.15) return 'de';
  if (umlauts >= 2 && de >= en) return 'de';
  if (de >= 2 && de > en * 2) return 'de';
  return 'en';
}

function hits(text, list) {
  return list.filter((word) => text.includes(word.toLowerCase()));
}

function budgetFit(job, service) {
  const b = job.budget || {};
  if (!b.currency || b.max == null) return { score: 10, known: false, note: 'budget not stated; confirm before work' };
  const rate = FX_TO_EUR[b.currency];
  if (!rate) return { score: 5, known: true, note: `unsupported currency ${b.currency}` };
  const hours = b.basis === 'hourly' ? service.estimatedHours : 1;
  const maxEur = (b.max * rate) * hours;
  if (maxEur < service.floor) return { score: 0, known: true, maxEur: Math.round(maxEur * 100) / 100, note: 'budget below floor' };
  if (maxEur >= service.floor * 2) return { score: 25, known: true, maxEur: Math.round(maxEur * 100) / 100, note: 'budget covers scope' };
  return { score: 20, known: true, maxEur: Math.round(maxEur * 100) / 100, note: 'budget meets floor' };
}

function scopeFit(text) {
  let scope = text.length >= 120 ? 7 : 4;
  if (/\b(deliver|deliverables|report|build|fix|audit|setup|migrate|integration|script|pdf|debug|analysis|recommendation|liefern|erstellen|bericht|reparieren|beheben|prüfung|analyse|empfehlung|einrichten|konfiguration|migration|skript)\b/i.test(text)) scope += 3;
  if (/\b(5-page|10 pages|up to 10 pages|fixed price|delivery|handover|export|clean|festpreis|lieferung|übergabe|bereinigen)\b/i.test(text)) scope += 2;
  return Math.min(12, scope);
}

export function scoreJob(job) {
  const language = detectLanguage(job);
  const base = {
    jobId: job.jobId || null,
    ref: job.id || null,
    platform: job.platform,
    title: job.title,
    url: job.url,
    language,
    score: 0,
    serviceId: null,
    serviceName: null,
    status: 'rejected',
    reasons: [],
    refusalCode: null,
    stackRefusal: null,
    matchedKeywords: [],
    budgetNote: null
  };
  const mainText = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  const skillText = (job.skills || []).join(' ').toLowerCase();
  const text = `${mainText} ${skillText}`;

  if (!job.platform || !PLATFORMS[job.platform]) {
    return { ...base, reasons: ['platform not in policy config'] };
  }
  if (!job.title || !job.url || !job.description || job.description.trim().length < 50) {
    return { ...base, reasons: ['incomplete job: title, URL or description missing'] };
  }

  const flags = HARD_FLAGS.filter((flag) => flag.test(text, job)).map((flag) => ({ id: flag.id, reason: flag.reason }));
  let best = null;
  for (const [serviceId, service] of Object.entries(SERVICES)) {
    const strong = hits(mainText, service.strong);
    const normalMain = hits(mainText, service.normal);
    const normalSkills = hits(skillText, service.normal).filter((word) => !normalMain.includes(word));
    const normal = [...normalMain, ...normalSkills];
    const negative = hits(text, service.negative);
    const raw = strong.length * 14 + normal.length * 6 - negative.length * 12;
    const serviceMatch = Math.max(0, Math.min(50, raw));
    const b = budgetFit(job, service);
    const score = Math.round(Math.max(0, Math.min(100, serviceMatch + b.score + scopeFit(text) + 10)));
    const candidate = { serviceId, service, serviceMatch, score, strong, normal, negative, budget: b };
    if (!best || candidate.score > best.score || (candidate.score === best.score && candidate.serviceMatch > best.serviceMatch)) best = candidate;
  }

  const reasons = [];
  if (flags.length) reasons.push(...flags.map((f) => f.reason));
  if (job.budgetUnconfirmed) reasons.push('budget not confirmed on detail page');
  const stack = best && best.serviceMatch >= 8 ? stackRefusal(job, best.serviceId) : null;
  if (stack) reasons.push(stack.reason);
  if (!best || best.serviceMatch < 8) reasons.push('outside our delivery ability: no real service match');
  else if (best.score < SCORE_THRESHOLD) reasons.push(`low fit score (${best.score} < ${SCORE_THRESHOLD})`);

  let refusalCode = null;
  if (flags.some((f) => f.id === 'full_time_employment')) refusalCode = 'EMPLOYMENT_OR_LEASING';
  else if (flags.length) refusalCode = flags[0].id.toUpperCase();
  else if (stack) refusalCode = 'STACK_NOT_OFFERED';
  else if (!best || best.serviceMatch < 8) refusalCode = 'NO_SERVICE_MATCH';
  else if (best.score < SCORE_THRESHOLD) refusalCode = 'LOW_FIT_SCORE';
  else if (job.budgetUnconfirmed) refusalCode = 'BUDGET_NOT_CONFIRMED';

  return {
    ...base,
    jobId: job.jobId || null,
    score: best ? best.score : 0,
    serviceId: best && best.serviceMatch >= 8 ? best.serviceId : null,
    serviceName: best && best.serviceMatch >= 8 ? best.service.name : null,
    status: reasons.length === 0 ? 'eligible' : 'rejected',
    reasons,
    refusalCode,
    stackRefusal: stack,
    hardFlags: flags.map((f) => f.id),
    matchedKeywords: best ? [...best.strong, ...best.normal].slice(0, 8) : [],
    negativeKeywords: best ? best.negative : [],
    budgetNote: best ? best.budget.note : null
  };
}

```


===== FILE: freelance/agent/lib/pricer.mjs (7037 chars) =====
```
import { SERVICES } from '../config/services.mjs';
import { FX_TO_EUR, FX_NOTE } from '../config/platforms.mjs';
import { detectLanguage } from './scorer.mjs';

export { FX_NOTE };

// Stage 7: quote in the listing's own currency.
export const PLATFORM_CURRENCIES = Object.freeze({
  peopleperhour: 'GBP',
  peopleperhour_public: 'GBP',
  freelancermap: 'EUR',
  freelancer: 'USD',
  freelancer_rss: 'USD'
});

export function convertToEur(amount, currency) {
  if (amount == null) return null;
  const rate = FX_TO_EUR[currency];
  if (!rate) throw Object.assign(new Error(`unsupported currency: ${currency}`), { code: 'unsupported_currency' });
  return Math.round(amount * rate * 1e6) / 1e6;
}

export function formatMoney(amount, currency = 'EUR') {
  if (currency === 'USD') return `$${amount} USD`;
  if (currency === 'GBP') return `£${amount} GBP`;
  if (currency === 'EUR') return `€${amount} EUR`;
  return `${amount} ${currency}`;
}

export function deliveryLabel(days) {
  return days <= 1 ? '24 hours' : `${days} days`;
}

export function applyDiscount(amount, pct, floor) {
  if (!(pct >= 0) || pct > 100) throw new Error('discount must be 0-100');
  const next = Math.round(amount * (1 - pct / 100));
  if (next < floor) return { allowed: false, reason: 'below_floor', amount: next, floor };
  return { allowed: true, amount: next, floor };
}

export function currencyForJob(job, service) {
  const platform = String(job.platform || job.source || '').toLowerCase();
  const language = job.language || detectLanguage(job);
  if (platform === 'peopleperhour' || platform === 'peopleperhour_public' || platform.includes('peopleperhour')) return 'GBP';
  if (platform === 'freelancermap' || platform.includes('freelancermap')) return 'EUR';
  if (language === 'de') return 'EUR';
  if (platform === 'freelancer' || platform === 'freelancer_rss' || platform.includes('freelancer')) return 'USD';
  const budgetCurrency = String(job.budget?.currency || '').toUpperCase();
  if (['EUR', 'USD', 'GBP'].includes(budgetCurrency)) return budgetCurrency;
  return 'EUR';
}

// Round converted foreign-currency quotes up to a human multiple of five.
// EUR and USD are fixed at 1:1, so their tier prices already end in 9 or 5.
export function roundHuman(amount, currency) {
  if (currency === 'EUR' || currency === 'USD') return amount;
  return Math.ceil(amount / 5) * 5;
}

function quoteTier(tier, displayCurrency) {
  const rate = FX_TO_EUR[displayCurrency];
  const rawLocal = tier.price / rate;
  const amountLocal = roundHuman(Math.round(rawLocal * 100) / 100, displayCurrency);
  const amountEur = Math.round(convertToEur(amountLocal, displayCurrency) * 100) / 100;
  return { amountLocal, amountEur };
}

export function priceJob(job, serviceId) {
  const service = typeof serviceId === 'string' ? SERVICES[serviceId] : serviceId;
  if (!service) return { refused: true, reason: 'unknown_service', display: '—' };
  const tiers = Array.isArray(service.tiers) ? service.tiers : [];
  if (!tiers.length) return { refused: true, reason: 'no_tiers', display: '—' };
  if (job.budgetUnconfirmed) {
    return { refused: true, reason: 'budget_not_confirmed', floor: service.floor, deliveryDays: service.deliveryDays, display: '—' };
  }
  const text = `${job.title || ''} ${job.description || ''} ${(job.skills || []).join(' ')}`;
  const matchedAddons = (service.addons || []).filter((a) => a.patterns.some((p) => p.test(text)));
  const displayCurrency = currencyForJob(job, service);
  const b = job.budget || {};
  const notes = [];
  let budgetKnown = false;
  let budgetMaxEur = null;
  let budgetMaxLocal = null;

  if (b.currency && !FX_TO_EUR[b.currency]) {
    return {
      refused: true, reason: 'unsupported_currency', currency: b.currency, floor: service.floor,
      currency: b.currency, display: '—'
    };
  }
  if (b.currency && b.max != null) {
    budgetKnown = true;
    const hours = b.basis === 'hourly' ? service.estimatedHours : 1;
    budgetMaxLocal = Math.round(Number(b.max) * hours * 100) / 100;
    budgetMaxEur = Math.round(convertToEur(b.max, b.currency) * hours * 100) / 100;
    if (budgetMaxEur < service.floor) {
      return {
        refused: true, reason: 'below_floor', floor: service.floor, budgetMaxEur,
        deliveryDays: service.deliveryDays, display: `— (floor €${service.floor}; budget max €${budgetMaxEur})`
      };
    }
  } else {
    notes.push('budget_not_stated');
  }

  const quotes = tiers.map((tier) => ({ tier, ...quoteTier(tier, displayCurrency) }));
  let chosen = quotes[0];
  if (!budgetKnown) {
    // Without a stated budget, use the middle package only when the brief has
    // clear consulting or ongoing scope; small one-off briefs stay at the floor.
    const language = job.language || detectLanguage(job);
    const largerScope = language === 'de' && /\b(strateg|beratung|consult|betreuung|monatlich|langfristig|reporting|monitoring|automatis|integration|mehrere|komplex|umfassend|ongoing|long-term|monthly|retainer)\w*/i.test(text);
    chosen = largerScope && quotes[1] ? quotes[1] : quotes[0];
    if (chosen !== quotes[0]) notes.push('budget_not_stated_scope_middle');
  } else {
    const fit = (row) => row.tier.price <= budgetMaxEur
      && (b.currency === displayCurrency ? row.amountLocal <= budgetMaxLocal + 1e-9 : row.amountEur <= budgetMaxEur + 1e-9);
    const fitting = quotes.filter(fit);
    if (!fitting.length) {
      // A stated budget can still fail after rounding up a foreign currency quote.
      return {
        refused: true, reason: 'below_floor', floor: service.floor, budgetMaxEur,
        deliveryDays: service.deliveryDays, display: `— (floor €${service.floor}; budget max €${budgetMaxEur})`
      };
    }
    chosen = fitting[fitting.length - 1];
    if (chosen.tier.id !== quotes[quotes.length - 1].tier.id) notes.push('tier_limited_by_budget');
  }

  const tier = chosen.tier;
  const tierIndex = tiers.findIndex((t) => t.id === tier.id);
  const nextTier = tierIndex >= 0 && tierIndex < tiers.length - 1 ? tiers[tierIndex + 1] : null;
  const deliveryDays = tier.deliveryDays;
  return {
    refused: false,
    amountEur: chosen.amountEur,
    amountLocal: chosen.amountLocal,
    amountUsd: chosen.amountEur,
    currency: displayCurrency,
    displayCurrency,
    displayAmount: chosen.amountLocal,
    formatted: formatMoney(chosen.amountLocal, displayCurrency),
    tier: tier.id,
    tierName: tier.name,
    tierNameDe: tier.nameDe,
    nextTierName: nextTier ? nextTier.name : 'Retainer package',
    tierPriceEur: tier.price,
    tierScopeAddonEn: tier.scopeAddonEn || '',
    tierScopeAddonDe: tier.scopeAddonDe || '',
    upsellEn: tier.upsellEn,
    upsellDe: tier.upsellDe,
    upsell: tier.upsellEn,
    floor: service.floor,
    addons: matchedAddons.map((a) => ({ id: a.id, label: a.label })),
    deliveryDays,
    deliveryLabel: deliveryLabel(deliveryDays),
    budgetKnown,
    budgetMaxEur,
    budgetMaxLocal,
    budgetOk: budgetKnown ? chosen.tier.price <= budgetMaxEur : null,
    notes
  };
}

```


===== FILE: freelance/agent/lib/proposal.mjs (44967 chars) =====
```
import { SERVICES } from '../config/services.mjs';
import { FX_TO_EUR } from '../config/platforms.mjs';
import { PAYMENT_LINE_EN, PAYMENT_LINE_DE } from '../config/payments.mjs';
import { detectLanguage } from './scorer.mjs';

export const GENERIC_PATTERNS = [
  /i hope this (message|email) finds you well/i,
  /\bi am excited\b|\bi'm excited\b/i,
  /\bi would love to\b/i,
  /passionate about/i,
  /perfect fit|best fit|look no further/i,
  /cutting[- ]edge|game[- ]changer|world[- ]class|seamless|leverage|delve|unlock/i,
  /i am confident|i'm confident/i,
  /i can help you with that/i,
  /dear hiring manager|to whom it may concern/i,
  /as an ai\b/i,
  /\[[^\]]+\]|\{\{[^}]+\}\}|TODO|lorem ipsum/i,
  /ich hoffe, (?:diese|dies|sie|ihnen)/i,
  /ich freue mich (?:sehr|darauf|auf die zusammenarbeit)/i,
  /ich würde mich freuen/i,
  /\bperfekte[rn]? (?:lösung|fit|kandidat|kandidatin)\b/i,
  /\bich bin (?:der|die) (?:perfekte|richtige)\b/i,
  /\bmit großer freude\b/i,
  /\bhiermit bewerbe ich mich\b/i,
  /\bich bin überzeugt\b/i,
  /\bsehr geehrte[rs]? (?:damen und herren|frau|herr)\b/i,
  /\bmaßgeschneidert|\bbahnbrechend|\bnahtlos|\bweltklasse\b/i
];

export const EXAGGERATED_PATTERNS = [
  /\b100% guaranteed\b|\bguarantee[d]?\b|\brank #?1\b|\bviral\b|\binstant results\b|\bworld[- ]class\b/i,
  /\bgarantiert(?:e|en|er)?\b|\b100\s*%|\bnummer\s*1\b|\bnr\.?\s*1\b|\bsofortige ergebnisse\b/i
];

export const PRESSURE_PATTERNS = [
  /\b(?:act now|limited time|hurry|don'?t miss|last chance|book today|only \d+ spots?|expires (?:today|soon)|now or never)\b/i,
  /\b(?:jetzt buchen|nur noch|beeilen|letzte chance|begrenzte zeit|verpassen sie nicht)\b/i
];

// Stage 4 quality gate: no own tooling names, internal file names or internal IDs.
// Public proof URLs are stripped before this check, because those links are our
// portfolio evidence, not internal tooling talk.
export const INTERNAL_TOOLING_PATTERNS = [
  /\bincome[- ]engine\b/i,
  /\bcodered(?:[-_ ]?(?:engine|watch))?\b/i,
  /\bfreebuff\b/i,
  /\b(?:run-live|run-dry-run|audit-pdf|live-ingest|build-base|daily-data)\b/i,
  /\b[a-z0-9_-]+\.(?:mjs|cjs|js|ts|py|json|jsonl|ya?ml|toml)\b/i,
  /(?:^|[\s(`'\"])[a-z0-9_-]+\/(?:freelance|agent|data|docs|delivery|migrate|scripts|config|lib|workflows)\/[a-z0-9._/-]+/i,
  /\.github\//i,
  /\b(?:draft_you_send|liveSendAllowed|public_feed_draft_only_human_applies|proposal_drafted|draft_outcome|outcome_marked|daily_cap_reached|global_daily_cap_reached|run_live|sheets_apps_script|llms_robots|worker_api|static_site|node_script|technical_seo|landing_page_copy|freelancer_rss|hn_who_is_hiring|peopleperhour_public|contra_public)\b/
];

export function internalToolingHits(text) {
  const prose = String(text || '').replace(/https?:\/\/[^\s)]+/gi, ' ');
  return INTERNAL_TOOLING_PATTERNS.filter((re) => re.test(prose)).map(String);
}

export function extractQuote(job, service) {
  if (job.quote && job.description && job.description.includes(job.quote)) return job.quote.trim();
  const sentences = (job.description || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const words = service.strong || [];
  const noQuestion = sentences.filter((s) => !s.includes('?'));
  const pool = noQuestion.length ? noQuestion : sentences;
  const pick = pool.find((s) => words.some((w) => s.toLowerCase().includes(w))) || pool[0] || '';
  const stripped = pick.replace(/^(?:job title|project title|title)\s*:\s*/i, '');
  let clean = (stripped.length >= 8 ? stripped : pick).replace(/^["']|["']$/g, '').trim().replace(/\.+$/, '');
  if (clean.includes('?')) clean = clean.split('?')[0].replace(/\.+$/, '').trim();
  if (clean.length <= 150) return clean;
  const transition = clean.slice(0, 170).match(/\s+(?:We are|We're|I am|I'm|I need|I'm looking|Looking for|Our |The client|This is|Wir sind|Wir suchen|Ich brauche|Ich suche|Ich bin|Gesucht wird|Für |Das Projekt|Die Aufgabe)\s+/i);
  if (transition && transition.index >= 30) return clean.slice(0, transition.index).trim();
  const cut = clean.slice(0, 150);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/\s+(?:and|or|but|for|with|to|of|in|on|at|by|from|an|a|the|und|oder|aber|für|mit|von|zu|im|in|am|bei|der|die|das|den|dem|ein|eine|einen)$/i, '').replace(/[,;:\-–—]+$/, '').trim();
}

function auditText({ job, quote, price, service, text }) {
  const who = job.clientName || 'your site';
  const pageCount = /5[- ]page/i.test(text) ? 5 : 10;
  const pages = `${pageCount}-page`;
  if (price.addons.some((a) => a.id === 'schema_setup')) {
    return `You wrote: "${quote}". Before taking on the agency workflow, I would start with the ${pages} audit and schema setup you asked to be quoted: a scored PDF, llms.txt, the exact robots.txt lines for GPTBot, ClaudeBot, PerplexityBot and Google-Extended, and a schema plan for the types you named.\n\nI wrote the audit engine behind my public checker. A real ten-page run on www.netlify.com scored 91.4/100; the report is here: ${service.proofUrl}\n\nFor the ${pages} audit plus schema setup: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise rankings or AI citations. I can do a paid test on one client page first if that is how your agency vets people.\n\nWould you like the paid test on one client page, or the full ${pages} audit first?`;
  }
  const consult = /consultation/i.test(text);
  if (consult) {
    return `You wrote: "${quote}". I would start with a measured GEO audit: what ChatGPT, Gemini, Perplexity and AI Overviews can actually read on ${who}, which pages are blocked, and where the technical gaps are.\n\nI wrote the checker and report pipeline. A real ten-page run on www.netlify.com scored 91.4/100; the PDF is here: ${service.proofUrl}\n\nThe audit covers ${pageCount} pages: a scored report, a finished llms.txt, the exact robots.txt lines and a fix list in order. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise a ranking or an AI citation.\n\nYour post mentions a paid consultation first. Would you like the audit first, or the short paid consultation before it?`;
  }
  return `You wrote: "${quote}". I would start with a measured GEO audit of ${who}: what ChatGPT, Gemini, Perplexity and AI Overviews can actually read, which pages are blocked, and where the technical gaps are.\n\nI wrote the checker and report pipeline. A real ten-page run on www.netlify.com scored 91.4/100; the PDF is here: ${service.proofUrl}\n\nThe audit covers ${pageCount} pages: a scored report, a finished llms.txt, the exact robots.txt lines and a fix list in order. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise a ranking or an AI citation.\n\nCan you send the site URL and the three pages that matter most?`;
}

function sheetsText({ quote, price, service, text }) {
  const complex = /form publisher|patient|reporting and follow-up/i.test(text);
  if (complex) {
    return `You wrote: "${quote}". I would treat this as a repair and completion job: read the current Apps Script and logs, test the Form Publisher flow on a copy, then fix the report generation, follow-up reminders and date triggers before writing the handover notes.\n\nI work on Google Sheets and Apps Script the same way: check installable triggers, run the failing function by hand, and write down what broke. A working, tested Apps Script and Sheets repair demo is public here: ${service.proofUrl} — it has fixture data only, no client sheet.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and documentation. I do not change your Google account settings.\n\nIs the current tracker a copy you can share with edit access, or should I start from a duplicate?`;
  }
  const debugFix = /\b(debug|debugging|fix|fixing|broken|bug|errors?|not working|failure)\b/i.test(text) && /apps script|google sheets|firebase|javascript|html|booking|dashboard/i.test(text);
  if (debugFix) {
    return `You wrote: "${quote}". I would inspect the existing Apps Script project and sheet on a test copy, reproduce the failing booking or notification step, and find the backend error before changing anything. Then I would patch the function and trigger, test one booking end to end, review the related code, and send short handover notes.\n\nI work on Sheets and Apps Script this way: check installable triggers, run the failing function by hand, read the log and write down what broke. I do not change your Google account settings or Firebase login rules.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and handover notes.\n\nWhich step fails now: the script trigger, the dashboard write, or the customer notification?`;
  }
  const excelOnly = /\bexcel\b|\bworkbook\b/i.test(text) && !/google sheets|apps script/i.test(text);
  if (excelOnly) {
    return `You wrote: "${quote}". I would ask for a copy of the workbook, find the formula, import or layout step that fails, and test the fix on a duplicate first. Then I would send the repaired workbook plus a short note that names the broken part and how to check it.\n\nI work from a test copy and do not touch live files until the fix is checked. A working, tested Apps Script and Sheets repair demo is public here: ${service.proofUrl} — it has fixture data only, no client sheet.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including the test copy and handover note.\n\nIs the problem a formula error, a broken import, or a macro that will not run?`;
  }
  const crm = /\bcrm\b|workspace infrastructure|task management|business automation/i.test(text);
  if (crm) {
    return `You wrote: "${quote}". I would audit the current Apps Script and Google Workspace setup on a test copy first: triggers, sheet structure, CRM flow and failure logs. Then I would fix the broken automation, add the missing CRM and task steps, and write short handover notes.\n\nI work on Sheets and Apps Script this way: check installable triggers, run the failing function by hand, and write down what broke. I do not change your Google account settings.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and documentation.\n\nIs the current CRM built on Google Sheets plus Forms, or should I inspect the existing script with view access first?`;
  }
  return `You wrote: "${quote}". I would open the script on a copy, check the installable triggers, run the failing function by hand and read the log. Ten minutes decide repair or rebuild, and I say which before touching live data.\n\nI test Sheets and Apps Script workflows on a test copy first. A working, tested Apps Script and Sheets repair demo is public here: ${service.proofUrl} — it has fixture data only, no client sheet. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}.\n\nIs the broken file a copy of a sheet that still works?`;
}

const HANDLERS = {
  audit: auditText,
  llms_robots: ({ quote, price, service }) => `You wrote: "${quote}". I would compare the current robots.txt and sitemap with the pages you want agents to read, then write llms.txt from the sitemap and the exact robots.txt lines for the AI bots you choose.\n\nMy own llms.txt files on six domains answer HTTP 200: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. llms.txt is a convention, not a standard, so I do not promise an AI citation.\n\nCan you send the sitemap URL and say which AI crawlers you want to allow?`,
  schema: ({ quote, price, service }) => `You wrote: "${quote}". I would map the page types you have, write the JSON-LD for the ones that fit, and test it before handover. My own page validates with 3 JSON-LD objects and 0 errors: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I keep markup limited to facts on the page, never invented reviews, and I do not promise rich results.\n\nWhich page should I use for the first schema test?`,
  static_site: ({ quote, price, service, text }) => {
    if (/landing page|coming soon|sign[- ]?up|waitlist|launch/i.test(text)) {
      return `You wrote: "${quote}". I would build a one-page static landing page in clean HTML/CSS: headline, short explanation, sign-up form that posts to the endpoint you choose, mobile layout, and a short deploy guide. This site is built and deployed the same way: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not build a login system or store data myself; the form goes to your form endpoint or email service.\n\nCan you send the sign-up destination and confirm who controls the domain DNS?`;
    }
    return `You wrote: "${quote}". I would rebuild the page as clean static HTML/CSS, keep the URLs that matter, and add sitemap, robots.txt and a short deploy guide. This site is built and deployed the same way: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I need access to the current page or its export.\n\nCan you send the page URL and confirm who controls the DNS?`;
  },
  actions: ({ quote, price, service }) => `You wrote: "${quote}". I would build the workflow in a branch, test it with a dry run, then add the secrets list, rollback notes and handover. Public workflows in my repo show the pattern: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. Client keeps ownership of all secrets. If a step fails, the job stops loudly and leaves a clear log for the next run.\n\nWhich workflow should run first: tests, deploy, or scheduled checks?`,
  node_script: ({ quote, price, service, text }) => {
    if (/rate sheet|call records|call data|billing/.test(text)) {
      return `You wrote: "${quote}". I would build a small Node script that reads one call-record export, applies your destination rate sheet (for example Spain dial code 349 at £0.04 per 60 seconds), rounds each call by the billing increment you choose, and writes a per-extension cost summary plus a line-by-line CSV. The rate sheet stays in an editable file outside the code.\n\nMy Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. The script runs on Node 20 without paid dependencies.\n\nCan you send one sample CSV with a few calls and say how you want each call rounded?`;
    }
    if (/\bmcp\b/.test(text)) {
      return `You wrote: "${quote}". I would write a small Node client that connects to the MCP server, lists its tools and logs the handshake. Then I would configure the assistant connection, test one read-only tool call end to end, and hand over the config, README and test script.\n\nMy Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. I do not store your API keys.\n\nCan you share the MCP server URL and say which tool the assistant should call first?`;
    }
    return `You wrote: "${quote}". I would write the script with a small test suite and a sample run, then hand over the README. My Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. The script runs on Node 20 without paid dependencies.\n\nCan you send one sample input and the exact output you expect?`;
  },
  technical_seo: ({ quote, price, service }) => `You wrote: "${quote}". I would check the public crawl path first: robots.txt, sitemap, canonical tags, meta robots and internal links for the affected URLs. If you can share the Google Search Console export, I would compare it with what search engines report. You get a short technical SEO fix list in priority order, the evidence for each finding, and a re-check note for every fix.\n\nMy public audit report shows the same evidence-first format: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise rankings or an indexing timeline.\n\nCan you send the affected URLs and the Search Console export for the pages that are not indexed?`,
  sheets_apps_script: sheetsText,
  landing_page_copy: ({ quote, price, service, text }) => {
    if (/\b(?:seo|geo|b2b|leistungsseiten|branchenseiten|onepage)\b/i.test(text)) {
      return `You wrote: "${quote}". I would write one technically researched SEO/GEO service or industry page for your B2B client: keyword focus, clear headings, concrete machine, material and certification facts instead of generic text, and a short FAQ for classic search and AI search. You get Markdown copy plus meta title, meta description and placement notes for OnePage.io. I do not invent technical data or references; I ask for missing facts before writing.\n\nMy bilingual site copy and the public GEO audit report (91.4/100) are here: ${service.proofUrl} and ${SERVICES.audit.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel} after the briefing is approved, one revision included.\n\nCan you send the briefing and the machine and certification data for one first service page?`;
    }
    return `You wrote: "${quote}". I would write one landing page in clear English or German: one main promise, three benefit blocks, proof points from your facts, a short FAQ and one call to action. You get Markdown copy plus a simple section outline for your builder. I do not invent earnings, statistics or testimonials.\n\nMy bilingual site copy and walkthroughs are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, one revision included.\n\nCan you send the audience, the exact action you want, and three facts I may use on the page?`;
  },
  apify: ({ quote, price, service, text }) => {
    if (/evaluate existing|actors/i.test(text) && /dach|germany|austria|switzerland/i.test(text)) {
      return `You wrote: "${quote}". I would compare the current Actors on a small DACH test set, keep the ones that return reliable listings, and adapt only what is needed for on-demand and scheduled runs that return new listings.\n\nI have 10 public Apify Actors in my store, with 16 built in total: ${service.proofUrl}. I would keep the integration small: one reusable API call for searches, a stored schedule two or three times a week, and a dedupe rule so old listings stay out.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I use public listings only and do not bypass logins or CAPTCHAs.\n\nWhich two or three job titles should I use for the first DACH test run?`;
    }
    return `You wrote: "${quote}". I would build a small Apify Actor for the public pages you name, test it on a sample, keep only public listings, and deliver a clean Excel/CSV with dedupe and a short run report.\n\nI have 10 public Apify Actors in my store, with 16 built in total: ${service.proofUrl}. I use public data only and do not bypass logins or CAPTCHAs.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not collect private personal data.\n\nCan you send one sample page URL and the exact columns you need?`;
  },
  video: ({ quote, price, service }) => `You wrote: "${quote}". I would cut the footage into the agreed 9:16 or 16:9 versions, keep real cuts and a light grade, and check resolution, audio and frames before delivery.\n\nI built the ffmpeg pipeline behind my own checked outputs: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. You need to own or license the footage; I keep the edit clean, with no unlicensed music or random effects.\n\nCan you send two sample clips and the target length?`,
  writing: ({ quote, price, service }) => `You wrote: "${quote}". I would write the piece in plain English or German, check every technical claim against a primary source, and deliver clean Markdown or HTML. My own bilingual blog and dev.to runs are public proof: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, one revision included. I disclose AI assistance where a client or platform requires it.\n\nCan you send the brief, target length and any source list?`,
  worker_api: ({ quote, price, service }) => `You wrote: "${quote}". I would build the Worker and endpoint, add tests and an OpenAPI spec when the work is an API, and give you a deploy guide. My live audit API is an example: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. Deployment uses your Cloudflare account; I do not hold long-lived secrets. I test error paths and keep secrets out of the repo.\n\nCan you send the endpoints and one sample request?`
};

function deDelivery(price) {
  return (price.deliveryDays ?? 1) <= 1 ? '24 Stunden' : `${price.deliveryDays} Werktagen`;
}

function auditTextDe({ job, quote, price, service, text }) {
  const who = job.clientName || 'Ihre Website';
  const pageCount = /5[- ]seiten|5[- ]page/i.test(text) ? 5 : 10;
  if (price.addons.some((a) => a.id === 'schema_setup')) {
    return `Sie schrieben: "${quote}". Ich beginne mit einem Audit für ${pageCount} Seiten plus Schema-Einrichtung: ein bewerteter PDF-Bericht, eine fertige llms.txt, die genauen robots.txt-Zeilen für GPTBot, ClaudeBot, PerplexityBot und Google-Extended sowie ein Schema-Plan für die genannten Typen.\n\nDen Prüfer hinter meinem öffentlichen Checker habe ich selbst geschrieben. Ein echter Lauf über zehn Seiten auf www.netlify.com ergab 91,4/100; der Bericht liegt hier: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich verspreche keine Rankings und keine KI-Zitate. Wenn Sie zuerst testen möchten, mache ich ein bezahltes Audit auf einer einzelnen Seite.\n\nMöchten Sie zuerst den bezahlten Test auf einer Seite oder das vollständige Audit für ${pageCount} Seiten?`;
  }
  return `Sie schrieben: "${quote}". Ich beginne mit einem gemessenen GEO-Audit für ${who}: Was ChatGPT, Gemini, Perplexity und AI Overviews tatsächlich lesen können, welche Seiten blockiert sind und wo die technischen Lücken liegen.\n\nDen Checker und die Berichtsauswertung habe ich selbst gebaut. Ein echter Lauf über zehn Seiten auf www.netlify.com ergab 91,4/100; der PDF-Bericht ist hier: ${service.proofUrl}\n\nDas Audit umfasst ${pageCount} Seiten: einen bewerteten Bericht, eine fertige llms.txt, die genauen robots.txt-Zeilen und eine geordnete Fix-Liste. Festpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich verspreche kein Ranking und kein KI-Zitat.\n\nKönnen Sie mir die Website-URL und die drei wichtigsten Seiten nennen?`;
}

function sheetsTextDe({ quote, price, service, text }) {
  // proof URL is also appended to every branch below
  const del = deDelivery(price);
  if (/form publisher|patient|reporting and follow-up/i.test(text)) {
    return `Sie schrieben: "${quote}". Ich behandle das als Reparatur und Fertigstellung: Ich lese das bestehende Apps Script und die Protokolle, teste den Form-Publisher-Ablauf an einer Kopie und repariere dann die Berichterstellung, die Erinnerungen und die Datums-Trigger, bevor ich eine kurze Übergabe schreibe.\n\nIch arbeite bei Google Sheets und Apps Script genauso: installierbare Trigger prüfen, die fehlerhafte Funktion von Hand ausführen und aufschreiben, was nicht funktioniert. Eine funktionierende, getestete Apps-Script- und Sheets-Reparatur-Demo ist hier öffentlich: ${service.proofUrl} — nur mit Testdaten, kein Kundenblatt.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Tests und Dokumentation. Ich ändere keine Einstellungen in Ihrem Google-Konto.\n\nIst der bestehende Tracker eine Kopie, die Sie mit Bearbeitungsrechten teilen können, oder soll ich mit einer Duplikation beginnen?`;
  }
  const debugFix = /\b(debug|debugging|fix|fixing|broken|bug|errors?|not working|failure)\b/i.test(text) && /apps script|google sheets|firebase|javascript|html|booking|dashboard/i.test(text);
  if (debugFix) {
    return `Sie schrieben: "${quote}". Ich prüfe das bestehende Apps-Script-Projekt und die Tabelle an einer Testkopie, stelle den fehlerhaften Buchungs- oder Benachrichtigungsschritt nach und suche den Fehler im Backend, bevor ich etwas ändere. Danach korrigiere ich Funktion und Trigger, teste eine Buchung von Anfang bis Ende, sehe den zugehörigen Code durch und schreibe eine kurze Übergabe.\n\nIch arbeite bei Sheets und Apps Script so: installierbare Trigger prüfen, die fehlerhafte Funktion von Hand ausführen, das Protokoll lesen und aufschreiben, was nicht funktioniert. Ich ändere keine Einstellungen in Ihrem Google-Konto und keine Firebase-Anmelderegeln.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Tests und Übergabe.\n\nWelcher Schritt scheitert jetzt: der Script-Trigger, das Schreiben ins Dashboard oder die Benachrichtigung an den Kunden?`;
  }
  const excelOnly = /\bexcel\b|\bworkbook\b|\barbeitsmappe\b/i.test(text) && !/google sheets|apps script|google tabellen/i.test(text);
  if (excelOnly) {
    return `Sie schrieben: "${quote}". Ich bitte um eine Kopie der Arbeitsmappe, suche die Formel, den Import oder das Layout, das den Fehler auslöst, und teste die Korrektur zuerst an einer Duplikation. Danach erhalten Sie die reparierte Arbeitsmappe und eine kurze Notiz, die den defekten Teil nennt und erklärt, wie Sie das Ergebnis prüfen.\n\nIch arbeite mit einer Testkopie und ändere keine live genutzten Dateien, bevor der Fix geprüft ist. Eine funktionierende, getestete Apps-Script- und Sheets-Reparatur-Demo ist hier öffentlich: ${service.proofUrl} — nur mit Testdaten, kein Kundenblatt.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Testkopie und Übergabenotiz.\n\nIst das Problem ein Formelfehler, ein defekter Import oder ein Makro, das nicht läuft?`;
  }
  const crm = /\bcrm\b|workspace infrastructure|task management|business automation/i.test(text);
  if (crm) {
    return `Sie schrieben: "${quote}". Ich prüfe zuerst das bestehende Apps Script und die Google-Workspace-Einrichtung an einer Testkopie: Trigger, Tabellenstruktur, CRM-Ablauf und Fehlerprotokolle. Danach repariere ich die defekte Automatisierung, ergänze die fehlenden CRM- und Aufgaben-Schritte und schreibe eine kurze Übergabe.\n\nIch arbeite bei Sheets und Apps Script so: installierbare Trigger prüfen, die fehlerhafte Funktion von Hand ausführen und aufschreiben, was nicht funktioniert. Ich ändere keine Einstellungen in Ihrem Google-Konto.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Tests und Dokumentation.\n\nIst das bestehende CRM mit Google Sheets und Formularen gebaut, oder soll ich das vorhandene Skript zuerst mit Lesezugriff ansehen?`;
  }
  return `Sie schrieben: "${quote}". Ich öffne das Skript an einer Kopie, prüfe die installierbaren Trigger, führe die fehlerhafte Funktion von Hand aus und lese das Protokoll. Nach zehn Minuten weiß ich, ob eine Reparatur oder ein Neubau sinnvoll ist, und sage Ihnen das, bevor ich live genutzte Daten anfasse.\n\nIch teste Sheets- und Apps-Script-Abläufe zuerst an einer Testkopie. Eine funktionierende, getestete Apps-Script- und Sheets-Reparatur-Demo ist hier öffentlich: ${service.proofUrl} — nur mit Testdaten, kein Kundenblatt. Festpreis: ${price.formatted}, Lieferung in ${del}.\n\nIst die defekte Datei eine Kopie einer Tabelle, die noch funktioniert?`;
}

const HANDLERS_DE = {
  audit: auditTextDe,
  llms_robots: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich vergleiche zuerst die vorhandene robots.txt und die Sitemap mit den Seiten, die KI-Agenten lesen sollen. Danach schreibe ich eine fertige llms.txt aus der Sitemap und die genauen robots.txt-Zeilen für die KI-Bots, die Sie freigeben möchten.\n\nMeine eigenen llms.txt-Dateien auf sechs Domains antworten mit HTTP 200: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. llms.txt ist eine Konvention und kein Standard; ich verspreche deshalb kein KI-Zitat.\n\nKönnen Sie mir die Sitemap-URL senden und sagen, welche KI-Crawler Sie zulassen möchten?`,
  schema: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich ordne zuerst die Seitentypen, schreibe dann das JSON-LD für die passenden Typen und teste es vor der Übergabe. Meine eigene Seite besteht die Prüfung mit 3 JSON-LD-Objekten und 0 Fehlern: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich beschränke die Auszeichnung auf Fakten der Seite, erfinde keine Bewertungen und verspreche keine Rich Results. Die Auszeichnung wird vor der Übergabe mit einem Test geprüft.\n\nWelche Seite soll ich für den ersten Schema-Test verwenden?`,
  static_site: ({ quote, price, service, text }) => {
    if (/landing page|coming soon|sign[- ]?up|waitlist|launch|anmeldung|warteliste|startseite|landingpage/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich baue eine einseitige statische Landingpage in sauberem HTML/CSS: Überschrift, kurze Erklärung, Anmeldeformular an den von Ihnen gewählten Endpunkt, mobile Darstellung und eine kurze Anleitung zum Veröffentlichen. Diese Website ist genauso gebaut und veröffentlicht: ${service.proofUrl}\n\nDer Quellcode bleibt bei Ihnen. Festpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich baue kein Login und speichere keine Daten selbst; das Formular sendet an Ihren Formular-Endpunkt oder E-Mail-Dienst.\n\nKönnen Sie mir das Ziel für die Anmeldungen nennen und bestätigen, wer die DNS-Verwaltung der Domain hat?`;
    }
    return `Sie schrieben: "${quote}". Ich baue die Seite als sauberes statisches HTML/CSS neu, behalte die wichtigen URLs bei und ergänze Sitemap, robots.txt und eine kurze Anleitung zum Veröffentlichen. Diese Website ist genauso gebaut und veröffentlicht: ${service.proofUrl}\n\nDer Quellcode bleibt bei Ihnen. Festpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich brauche Zugriff auf die heutige Seite oder deren Export.\n\nKönnen Sie mir die Seiten-URL senden und bestätigen, wer die DNS-Verwaltung hat?`;
  },
  actions: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich baue den Workflow in einem Branch, teste ihn mit einem Probelauf und ergänze danach die Liste der Secrets, Hinweise zum Zurückrollen und eine Übergabe. Öffentliche Workflows in meinem Repository zeigen das Muster: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Die Secrets bleiben in Ihrem Besitz. Wenn ein Schritt scheitert, stoppt der Job mit klarer Fehlermeldung und einem verständlichen Protokoll für den nächsten Lauf.\n\nWelcher Workflow soll zuerst laufen: Tests, Deployment oder geplante Prüfungen?`,
  node_script: ({ quote, price, service, text }) => {
    if (/rate sheet|call records|call data|billing|tarifliste|abrechnung/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich baue ein kleines Node-Skript, das einen Export mit Anrufdaten einliest, Ihre Tarifliste pro Zielkennzahl anwendet, jede Verbindung auf die gewünschte Abrechnungsstufe rundet und eine Kostenübersicht pro Nebenstelle sowie eine CSV mit einer Zeile pro Anruf ausgibt. Die Tarifliste bleibt als bearbeitbare Datei außerhalb des Codes.\n\nMeine Node-Werkzeuge und Tests sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ein klar begrenzter Umfang; spätere Änderungen sind ein separates Angebot. Das Skript läuft auf Node 20 ohne kostenpflichtige Abhängigkeiten.\n\nKönnen Sie ein Beispiel-CSV mit einigen Anrufen und die gewünschte Rundung senden?`;
    }
    if (/\bmcp\b/.test(text)) {
      return `Sie schrieben: "${quote}". Ich schreibe einen kleinen Node-Client, der sich mit dem MCP-Server verbindet, dessen Werkzeuge auflistet und den Handshake protokolliert. Danach richte ich die Assistenten-Verbindung ein, teste einen schreibgeschützten Werkzeugaufruf von Anfang bis Ende und übergebe Konfiguration, README und Testskript.\n\nMeine Node-Werkzeuge und Tests sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ein klar begrenzter Umfang; spätere Änderungen sind ein separates Angebot. Ich speichere keine API-Schlüssel von Ihnen.\n\nKönnen Sie die MCP-Server-URL senden und sagen, welches Werkzeug der Assistent zuerst aufrufen soll?`;
    }
    return `Sie schrieben: "${quote}". Ich schreibe das Skript mit einer kleinen Testsuite und einem Probelauf und übergebe danach die README. Eine kurze Übergabe mit den Befehlen ist enthalten. Meine Node-Werkzeuge und Tests sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ein klar begrenzter Umfang; spätere Änderungen sind ein separates Angebot. Das Skript läuft auf Node 20 ohne kostenpflichtige Abhängigkeiten.\n\nKönnen Sie eine Beispieldatei als Eingabe und das genaue erwartete Ergebnis senden?`;
  },
  technical_seo: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich prüfe zuerst den öffentlichen Crawl-Pfad: robots.txt, Sitemap, Canonical-Tags, Meta-Robots und interne Links für die betroffenen URLs. Wenn Sie einen Export aus der Google Search Console haben, vergleiche ich ihn mit den Angaben der Suchmaschine. Sie erhalten eine technische SEO-Fixliste in Prioritätsreihenfolge, den Nachweis für jeden Befund und einen kurzen Prüfschritt nach der Umsetzung.\n\nMein öffentlicher Audit-Bericht zeigt dasselbe Format: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich verspreche keine Rankings und keinen Zeitpunkt für die Indexierung.\n\nKönnen Sie die betroffenen URLs und den Search-Console-Export für die nicht indexierten Seiten senden?`,
  sheets_apps_script: sheetsTextDe,
  landing_page_copy: ({ quote, price, service, text }) => {
    if (/\b(?:seo|geo|b2b|leistungsseiten|branchenseiten|onepage)\b/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich schreibe für Ihre B2B-Kunden einen technisch fundierten SEO-/GEO-Text für eine Leistungs- oder Branchenseite: klare Überschriften, relevante Suchbegriffe, konkrete Angaben zu Fertigungsverfahren, Maschinen, Materialien und Zertifizierungen statt austauschbarer Texte sowie eine kurze FAQ für klassische Suchmaschinen und KI-gestützte Suche. Sie erhalten den Text als Markdown mit Meta Title, Meta Description und einer kurzen Einpflege-Anleitung für OnePage.io. Ich erfinde keine technischen Daten oder Referenzen; fehlende Angaben frage ich vor dem Schreiben ab.\n\nMeine zweisprachigen Website-Texte und der öffentliche GEO-Audit-Bericht (91,4/100) sind hier prüfbar: ${service.proofUrl} und ${SERVICES.audit.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferzeit: ${(price.deliveryDays ?? 1) <= 1 ? '24 Stunden' : `${price.deliveryDays} Werktage`} nach Freigabe des Briefings, eine Korrekturrunde inbegriffen.\n\nKönnen Sie mir das Kundenbriefing und die vorhandenen Maschinen- und Zertifizierungsdaten für eine erste Leistungsseite senden?`;
    }
    return `Sie schrieben: "${quote}". Ich schreibe eine Landingpage in klarem Deutsch oder Englisch: ein Hauptversprechen, drei Nutzenblöcke, Belege aus Ihren Fakten, eine kurze FAQ und einen klaren Handlungsaufruf. Sie erhalten die Texte als Markdown und eine einfache Gliederung für Ihren Baukasten. Ich erfinde keine Umsätze, Zahlen oder Testimonials.\n\nMeine zweisprachigen Website-Texte und Walkthroughs sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}, eine Korrekturrunde inbegriffen.\n\nKönnen Sie Zielgruppe, die genaue gewünschte Aktion und drei Fakten nennen, die ich auf der Seite verwenden darf?`;
  },
  apify: ({ quote, price, service, text }) => {
    if (/evaluate existing|actors|akteure/i.test(text) && /dach|germany|austria|switzerland|deutschland|österreich|schweiz/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich vergleiche die vorhandenen Actors an einem kleinen DACH-Testsatz, behalte die zuverlässigen Quellen und passe nur an, was für manuelle und geplante Läufe mit neuen Einträgen nötig ist.\n\nIch habe 10 öffentliche Apify-Actors in meinem Store und insgesamt 16 gebaut: ${service.proofUrl}. Ich halte die Integration klein: ein wiederverwendbarer API-Aufruf für Suchen, ein gespeicherter Zeitplan zwei- oder dreimal pro Woche und eine Regel gegen doppelte Einträge.\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich nutze nur öffentliche Einträge und umgehe keine Logins oder CAPTCHAs.\n\nWelche zwei oder drei Stellentitel soll ich für den ersten DACH-Testlauf verwenden?`;
    }
    return `Sie schrieben: "${quote}". Ich baue einen kleinen Apify-Actor für die von Ihnen genannten öffentlichen Seiten, teste ihn an einer Stichprobe, behalte nur öffentliche Einträge und liefere eine saubere Excel- oder CSV-Datei mit Duplikatbereinigung und einem kurzen Laufbericht.\n\nIch habe 10 öffentliche Apify-Actors in meinem Store und insgesamt 16 gebaut: ${service.proofUrl}. Ich nutze nur öffentliche Daten und umgehe keine Logins oder CAPTCHAs.\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich sammle keine privaten personenbezogenen Daten.\n\nKönnen Sie eine Beispiel-URL und die genauen gewünschten Spalten senden?`;
  },
  video: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich schneide das Material auf die vereinbarten 9:16- oder 16:9-Fassungen, setze echte Schnitte und eine leichte Farbkorrektur und prüfe Auflösung, Ton und Einzelbilder vor der Lieferung.\n\nDie ffmpeg-Pipeline hinter meinen geprüften Ergebnissen habe ich selbst gebaut: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Sie müssen das Material besitzen oder lizenziert haben; ich halte den Schnitt sauber, ohne nicht lizenzierte Musik oder beliebige Effekte. Eine Nachbearbeitung ist inbegriffen.\n\nKönnen Sie zwei Beispielclips und die gewünschte Länge senden?`,
  writing: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich schreibe den Beitrag in klarem Deutsch oder Englisch, prüfe jede technische Aussage an einer Primärquelle und liefere sauberes Markdown oder HTML. Ich prüfe Fakten, statt Behauptungen zu übernehmen. Meine eigenen zweisprachigen Blog- und dev.to-Beiträge sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}, eine Korrekturrunde inbegriffen. KI-Unterstützung weise ich aus, wenn ein Kunde oder eine Plattform das verlangt.\n\nKönnen Sie das Briefing, die gewünschte Länge und eine Quellenliste senden?`,
  worker_api: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich baue den Worker und die Endpunkte, ergänze Tests und eine OpenAPI-Beschreibung, wenn die Aufgabe eine API ist, und liefere eine Anleitung zum Veröffentlichen. Meine öffentliche Audit-API ist ein Beispiel: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Die Veröffentlichung läuft über Ihr Cloudflare-Konto; ich speichere keine langlebigen Secrets. Ich teste auch Fehlerfälle und halte Secrets aus dem Repository.\n\nKönnen Sie die Endpunkte und eine Beispielanfrage senden?`
};

export function generateProposal(job, serviceId, price) {
  const service = SERVICES[serviceId];
  if (!service || price?.refused) throw new Error('proposal needs an allowed service and price');
  const text = `${job.title || ''} ${job.description || ''} ${(job.skills || []).join(' ')}`.toLowerCase();
  const quote = extractQuote(job, service);
  const language = job.language === 'de' ? 'de' : detectLanguage(job);
  const handler = language === 'de' ? HANDLERS_DE[serviceId] : HANDLERS[serviceId];
  if (!handler) throw new Error(`no proposal handler for ${serviceId}${language === 'de' ? ' (German)' : ''}`);
  let body = handler({ job, quote, price, service, text, language }).trim();
  const tiers = Array.isArray(service.tiers) ? service.tiers : [];
  const tierIndex = tiers.findIndex((t) => t.id === price?.tier);
  if (tierIndex > 0) {
    const previous = tiers.slice(1, tierIndex + 1);
    const seoContent = serviceId === 'landing_page_copy' && /\b(?:seo|geo|b2b|leistungsseiten|branchenseiten|onepage)\b/i.test(text);
    const scopeLine = seoContent
      ? (language === 'de' ? 'Dieses Paket ergänzt eine zweite Leistungs- oder Branchenseite in derselben Sprache.' : 'This package adds a second service or industry page in the same language.')
      : (language === 'de'
        ? `Dieses Paket ergänzt ${previous.map((t) => t.scopeAddonDe).filter(Boolean).join(' und ')}.`
        : `This ${price.tier} package adds ${previous.map((t) => t.scopeAddonEn).filter(Boolean).join(' and ')}.`);
    const finalQ = body.match(/\n\n([^\n]*\?)\s*$/);
    if (finalQ) body = body.slice(0, finalQ.index) + '\n\n' + scopeLine + '\n\n' + finalQ[1];
    else body += '\n\n' + scopeLine;
  }
  const upsell = language === 'de' ? (price?.upsellDe || price?.upsell) : (price?.upsellEn || price?.upsell);
  if (upsell) body += '\n\n' + upsell;
  // Stage 8: every draft ends with one short line offering the small GEO audit
  // tier at its live Stripe payment link, so a client who answers yes can pay.
  body += '\n\n' + (language === 'de' ? PAYMENT_LINE_DE : PAYMENT_LINE_EN);
  return body.trim();
}

export function checkProposal(proposal, job, price) {
  const errors = [];
  const text = String(proposal || '');
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const quote = String(job.quote || '').trim();
  if (words < 70 || words > 240) errors.push(`word count ${words} outside 70-240`);
  if (!quote || quote.length < 8 || !text.includes(quote)) errors.push('missing client quote');
  if (!price || price.refused) errors.push(`price not allowed: ${price?.reason || 'refused'}`);
  if (!price?.formatted || !text.includes(price.formatted)) errors.push('missing exact price');
  if ((text.match(/\?/g) || []).length !== 1) errors.push('must have exactly one clear question');
  if (!/\?/.test(text)) errors.push('must have one clear question');
  const language = job.language === 'de' ? 'de' : detectLanguage(job);
  const expectedUpsell = language === 'de' ? (price?.upsellDe || price?.upsell) : (price?.upsellEn || price?.upsell);
  const expectedPayment = language === 'de' ? PAYMENT_LINE_DE : PAYMENT_LINE_EN;
  if (!expectedUpsell) errors.push('missing next-tier upsell line');
  else if (!text.includes(expectedUpsell)) errors.push('missing next-tier upsell line');
  if (!text.trim().endsWith(expectedPayment)) errors.push('must end with the small GEO audit payment line');
  else if (expectedUpsell && !text.trim().slice(0, -expectedPayment.length).trim().endsWith(expectedUpsell)) {
    errors.push('next-tier upsell line must come before the payment line');
  }
  if (!/\b(?:I|ich)\b/i.test(text)) errors.push('must be first person');
  if (!/https?:\/\/|test copy|test set|testkopie|testlauf/i.test(text)) errors.push('missing concrete proof');

  const floor = Number(price?.floor ?? SERVICES[job.serviceId]?.floor ?? 0);
  if (price?.amountEur != null && floor && Number(price.amountEur) < floor) {
    errors.push(`price below floor (${price.amountEur} < ${floor})`);
  }
  if (floor) {
    const amounts = [];
    // The payment line is a separate small GEO audit offer (€149), not the
    // quoted service price, so it must not trip the service floor check.
    const pricingText = (quote ? text.split(quote).join(' ') : text).split(expectedPayment).join(' ');
    const symbols = { '€': 'EUR', '$': 'USD', '£': 'GBP' };
    for (const match of pricingText.matchAll(/([€$£])\s*(\d[\d,]*(?:\.\d+)?)/g)) {
      const currency = symbols[match[1]];
      const n = Number(match[2].replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 1) amounts.push({ n, eur: n * (FX_TO_EUR[currency] || 1) });
    }
    for (const match of pricingText.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(EUR|USD|GBP)\b/g)) {
      const currency = match[2];
      const n = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 1) amounts.push({ n, eur: n * (FX_TO_EUR[currency] || 1) });
    }
    const below = amounts.filter((a) => a.eur < floor);
    if (below.length) errors.push(`price below floor (${below[0].n} < ${floor})`);
  }

  const internal = internalToolingHits(text);
  if (internal.length) errors.push(`internal tooling name or file name: ${internal.join(', ')}`);
  const filler = GENERIC_PATTERNS.filter((re) => re.test(text)).map(String);
  if (filler.length) errors.push(`generic filler: ${filler.join(', ')}`);
  const hype = EXAGGERATED_PATTERNS.filter((re) => re.test(text)).map(String);
  if (hype.length) errors.push(`exaggerated claim: ${hype.join(', ')}`);
  const pressure = PRESSURE_PATTERNS.filter((re) => re.test(text)).map(String);
  if (pressure.length) errors.push(`pressure language: ${pressure.join(', ')}`);
  return { ok: errors.length === 0, errors, wordCount: words };
}

```


===== FILE: freelance/agent/lib/send-review.mjs (3993 chars) =====
```
// Stage 9: human-style send review before any proposal leaves the rail.
// A draft is refused if it reads machine-made, answers in the wrong language,
// substitutes a different service, or pushes a payment link the client did not ask for.
const INDONESIAN_RE = /\b(saya|anda|yang|untuk|dengan|halaman|teks|iklan|promosi|membutuhkan|menarik)\b/i;
const CREATIVE_VIDEO_RE = /\b(violin|performance|music video|cinematic|creative edit|colour grad|color grad|wedding|motion graphics|animation)\b/i;
const MARKETING_WEBSITE_RE = /\b(marketing expert|website designer|online presence|rebrand|lead generation|digital marketing agency)\b/i;
const PAYMENT_LINK_RE = /https:\/\/buy\.stripe\.com\//i;

function sentenceList(text) {
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

function fail(code, reason, detail = null) {
  return { ok: false, code, reason, detail };
}

export function reviewDraftForSend(draft) {
  if (!draft || typeof draft !== 'object') return fail('INCOMPLETE_DRAFT', 'draft is missing');
  const text = String(draft.proposal || '').trim();
  const quote = String(draft.quote || '').trim();
  const sourceText = [draft.title, quote].filter(Boolean).join(' ');
  const serviceId = String(draft.serviceId || '');

  if (!draft.id || !draft.url || !draft.source || !text) {
    return fail('INCOMPLETE_DRAFT', 'draft must have id, platform/source, listing URL and proposal text');
  }
  if (!/^(?:You wrote|Sie schrieben):\s*["“]/.test(text)) {
    return fail('NO_CLIENT_QUOTE', 'proposal does not open by naming the client\'s own words back');
  }
  if (quote && !text.includes(quote)) {
    return fail('QUOTE_MISMATCH', 'proposal quote does not match the stored listing quote');
  }
  if ((text.match(/\?/g) || []).length !== 1) {
    return fail('QUESTION_COUNT', 'proposal must ask exactly one clear question');
  }

  if (INDONESIAN_RE.test(sourceText) || INDONESIAN_RE.test(quote)) {
    return fail('WRONG_LANGUAGE', 'listing is written in Indonesian; this rail only writes English and German proposals, and the stored draft is an unrelated English B2B template');
  }

  if (serviceId === 'video' && CREATIVE_VIDEO_RE.test(sourceText)) {
    return fail('WRONG_FIT_CREATIVE_VIDEO', 'listing asks for creative editing of technical performance videos; the video service covers only an ffmpeg batch editing pipeline and the draft offers no matching proof');
  }

  if (serviceId === 'static_site' && MARKETING_WEBSITE_RE.test(sourceText)) {
    return fail('WRONG_FIT_MARKETING_WEBSITE', 'listing asks for a marketing expert and website designer to create a new online presence; the static-site service covers a static rebuild only and the draft wrongly offers to rebuild a page that does not exist yet');
  }

  for (const sentence of sentenceList(text)) {
    const plusCount = (sentence.match(/\bplus\b/gi) || []).length;
    if (plusCount >= 2) {
      return fail('MACHINE_MADE_DRAFT', 'the package sentence repeats "plus" and bundles unrelated deliverables in one run-on clause; it reads machine-assembled');
    }
    const repeatPages = sentence.match(/\b(\d+)[- ]pages?\b[^.\n]*\b\1[- ]page\b/i);
    if (/adds\b/i.test(sentence) && repeatPages) {
      return fail('MACHINE_MADE_DRAFT', `the package sentence repeats the ${repeatPages[1]}-page scope after already naming it; it reads machine-assembled`);
    }
  }

  if (PAYMENT_LINK_RE.test(text) && ['video', 'actions', 'node_script', 'sheets_apps_script', 'apify', 'worker_api'].includes(serviceId)) {
    const relevant = /\b(geo|seo|ai search|llms|website|website text|content)\b/i.test(sourceText);
    if (!relevant) {
      return fail('UNRELATED_PAYMENT_LINK', 'proposal adds a GEO audit payment link to a listing that did not ask for SEO, GEO or website work; the payment link belongs only where a client would expect it');
    }
  }

  return { ok: true, code: null, reason: null, checks: ['quote', 'language', 'fit', 'human_style', 'payment_link'] };
}

```


===== FILE: freelance/agent/lib/send.mjs (41804 chars) =====
```
// Stage 9/10: autonomous send rail with manual-safe queue.
// - checks the sent folder first (dedupe by draft, job, URL and exact text)
// - runs the human-style send review before any network call
// - uses only legal logged-in send paths and the platform's own limits
// - writes confirmed sends under freelance/sent/ with exact text and platform response
// - where a platform rule forbids automated access/sending, writes the exact send
//   under freelance/sent/queue/ as awaiting_human_hand instead of automating it
// - logs failures/refusals with error and public page text; never marks sent without confirmation
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildDigest } from './digest.mjs';
import { outcomeSummary, latestOutcomeByDraft } from './outcomes.mjs';
import { Ledger, normalizeUrl } from './ledger.mjs';
import { reviewDraftForSend } from './send-review.mjs';

export const SENT_SCHEMA = 'income-engine/sent-proposal-v1';
export const FAILURE_SCHEMA = 'income-engine/send-failure-v1';
export const MANUAL_QUEUE_SCHEMA = 'income-engine/manual-send-queue-v1';
export const SEND_TARGET_DAILY = 5;

// Rules checked 2026-12-16. Only freelancermap has a permitted automated form
// used by this rail today. Freelancer.com, Twine and Upwork forbid automated
// access/sending; they get a manual-safe queue record instead of automation.
// PeoplePerHour is the next channel to verify with the owner's own browser
// session; until that path is proven, a reviewed PPH draft is queued too.
export const SEND_PLATFORMS = Object.freeze({
  freelancermap: {
    id: 'freelancermap', name: 'freelancermap.de', autoSendSupported: true,
    requiresSession: true, sessionEnv: 'FREELANCERMAP_COOKIE',
    channel: 'freelancermap_logged_in_application_form',
    rulesUrl: 'https://www.freelancermap.de/allgemeine-geschaeftsbedingungen.html',
    caps: { daily: 1, weekly: 3, monthly: 10 },
    rule: {
      name: 'freelancermap AGB §4 (proper use; no spam or mass messages)',
      url: 'https://www.freelancermap.de/allgemeine-geschaeftsbedingungen.html',
      quote: 'Single personalised applications are allowed; mass messages, spam and abusive load are banned.'
    },
    notes: 'Logged-in application form /api/projects/apply. Basic account limit 10 applications/month, self-cap 1/day and 3/week. No mass messages; AGB §4 bans spam/abuse.'
  },
  freelancer_rss: {
    id: 'freelancer_rss', name: 'Freelancer.com public RSS', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'FREELANCER_COOKIE', manualQueueAllowed: true,
    channel: 'freelancer_logged_in_bid_form',
    rulesUrl: 'https://www.freelancer.com/about/terms',
    rule: {
      name: 'Freelancer User Agreement §33 (Access and Interference)',
      url: 'https://www.freelancer.com/about/terms',
      quote: 'You agree that you will not use any robot, spider, scraper or other automated means to access the Website via any means, including for the avoidance of doubt access to our API or application programming interface, for any purpose without our express written permission.'
    },
    notes: 'No automated access or bidding without express written permission. Public RSS is read only as a public feed; the bid form is queued for a human hand. No Freelancer session is used by the rail.'
  },
  freelancer: {
    id: 'freelancer', name: 'Freelancer.com', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'FREELANCER_COOKIE', manualQueueAllowed: true,
    channel: 'freelancer_logged_in_bid_form',
    rulesUrl: 'https://www.freelancer.com/about/terms',
    rule: {
      name: 'Freelancer User Agreement §33 (Access and Interference)',
      url: 'https://www.freelancer.com/about/terms',
      quote: 'You agree that you will not use any robot, spider, scraper or other automated means to access the Website via any means, including for the avoidance of doubt access to our API or application programming interface, for any purpose without our express written permission.'
    },
    notes: 'Manual bid form only; automated access/bidding is not permitted without written permission. The rail queues the exact send for a human hand.'
  },
  twine: {
    id: 'twine', name: 'Twine public listings', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'TWINE_COOKIE', manualQueueAllowed: true,
    channel: 'twine_logged_in_proposal_form',
    rulesUrl: 'https://help.twine.net/en/article/can-i-use-an-ai-agent-or-bot-on-twine-11ym3pa',
    rule: {
      name: 'Twine Trust & Safety: AI agents and bots are not allowed',
      url: 'https://help.twine.net/en/article/can-i-use-an-ai-agent-or-bot-on-twine-11ym3pa',
      quote: 'No. Twine doesn’t allow any account to be run, in whole or in part, by a third-party AI agent, bot, script or other automated tool. Any account we find using one is permanently suspended without warning. This covers searching or browsing Twine automatically, drafting or sending messages or applications, and logging in to your account.'
    },
    notes: 'No automation at all: no automated login, browsing, drafting or sending. The rail never logs in or touches a Twine account; a reviewed exact send can only be queued for a human hand.'
  },
  peopleperhour_public: {
    id: 'peopleperhour_public', name: 'PeoplePerHour public feed', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'PEOPLEPERHOUR_COOKIE', manualQueueAllowed: true,
    channel: 'peopleperhour_logged_in_proposal_form',
    rulesUrl: 'https://www.peopleperhour.com/static/terms-of-website-use',
    caps: { daily: 1, weekly: 4, monthly: 15 },
    rule: {
      name: 'PeoplePerHour Terms of Website Use: Acceptable use',
      url: 'https://www.peopleperhour.com/static/terms-of-website-use',
      quote: 'You shall not run any form of auto-responder or ‘spam’ on the services; use manual or automated software, devices, or other processes to “crawl” or “spider” any page of the site; harvest or scrape any Content from the services.'
    },
    notes: 'No proposal API; 15 free credits/month. No explicit clause bans one human-reviewed proposal in the logged-in form, but the site bans crawling/spidering/scraping and auto-responder spam. The rail may use the owner’s browser session only after a guided sign-in; otherwise it queues the exact send for a human hand.'
  },
  peopleperhour: {
    id: 'peopleperhour', name: 'PeoplePerHour', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'PEOPLEPERHOUR_COOKIE', manualQueueAllowed: true,
    channel: 'peopleperhour_logged_in_proposal_form',
    rulesUrl: 'https://www.peopleperhour.com/static/terms-of-website-use',
    caps: { daily: 1, weekly: 4, monthly: 15 },
    rule: {
      name: 'PeoplePerHour Terms of Website Use: Acceptable use',
      url: 'https://www.peopleperhour.com/static/terms-of-website-use',
      quote: 'You shall not run any form of auto-responder or ‘spam’ on the services; use manual or automated software, devices, or other processes to “crawl” or “spider” any page of the site; harvest or scrape any Content from the services.'
    },
    notes: 'No proposal API; manual submission or one reviewed logged-in form send only after guided sign-in. No automated crawling/spam.'
  },
  upwork: {
    id: 'upwork', name: 'Upwork', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'UPWORK_COOKIE', manualQueueAllowed: true,
    channel: 'upwork_logged_in_proposal_form',
    rulesUrl: 'https://support.upwork.com/hc/en-us/articles/43342677368467-Use-bots-and-other-automation-properly',
    rule: {
      name: 'Upwork: Use bots and other automation properly',
      url: 'https://support.upwork.com/hc/en-us/articles/43342677368467-Use-bots-and-other-automation-properly',
      quote: 'Upwork defines bots and automated tools as any scripts, programs, or browser extensions that perform actions faster than a human. Unauthorized use can lead to warnings or bans. Even non-malicious tools can trigger enforcement. No exceptions are made, but compliant automation is possible through an approved API key request.'
    },
    notes: 'No unapproved browser automation or scripts. Upwork MCP proposals need the owner’s explicit confirmation and an approved connection; no session or MCP connection is used by the rail. The exact send is queued for a human hand.'
  },
  malt: {
    id: 'malt', name: 'Malt', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'MALT_COOKIE', manualQueueAllowed: false,
    channel: 'malt_logged_in_quote',
    rulesUrl: 'https://en.malt.de/legal',
    rule: {
      name: 'Malt General Terms §10.2 (Prohibition on scraping)',
      url: 'https://en.malt.de/legal',
      quote: 'It is strictly prohibited to extract, collect, transfer or reuse information from web pages hosted by Malt, whether automatically or otherwise, using dedicated software, bots or any other device designed, in particular, to scrape user data available on the Marketplace.'
    },
    notes: 'Malt is direct matchmaking: it publishes no job listings, and quotes start only after a client invitation. Scraping and bots are banned; no Malt account session was found. No automated queue item is created without a live invitation.'
  }
});

export function sendPolicyFor(platform) {
  return SEND_PLATFORMS[String(platform || '')] || {
    id: String(platform || 'unknown'), name: String(platform || 'unknown'),
    autoSendSupported: false, requiresSession: true, channel: null,
    notes: 'No legal logged-in send path is configured for this source.'
  };
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

// Every JSON file in freelance/sent/ is checked before a send. Failure logs are
// JSONL and never count as sent, but confirmed records can never be overwritten.
export function loadSentRecords(sentDir) {
  return walkFiles(sentDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      try {
        const record = JSON.parse(fs.readFileSync(file, 'utf8'));
        return { ...record, recordFile: path.relative(sentDir, file) };
      } catch { return null; }
    })
    .filter((record) => record && record.schema === SENT_SCHEMA && record.status === 'confirmed')
    .sort((a, b) => String(a.sentAt || '').localeCompare(String(b.sentAt || '')));
}

export function findSentRecord(draft, sentRecords = []) {
  if (!draft) return null;
  const url = normalizeUrl(draft.url || '');
  const id = String(draft.id || '');
  const jobId = String(draft.jobId || '');
  return sentRecords.find((record) =>
    (id && String(record.draftId || '') === id)
    || (jobId && String(record.jobId || '') === jobId
      && (!record.listingUrl || normalizeUrl(record.listingUrl) === url))
    || (url && record.listingUrl && normalizeUrl(record.listingUrl) === url)
  ) || null;
}

export function exactTextFor(draft) {
  return String(draft?.proposal || '');
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

export function getCookieHeader(policy, { env = process.env, cookieFile = null } = {}) {
  if (policy?.sessionEnv && env && String(env[policy.sessionEnv] || '').trim()) {
    return String(env[policy.sessionEnv]).trim();
  }
  if (!cookieFile || !fs.existsSync(cookieFile)) return null;
  const raw = fs.readFileSync(cookieFile, 'utf8').trim();
  if (!raw) return null;
  if (!raw.includes('\t') && !raw.startsWith('# HTTP')) return raw;
  const cookies = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length >= 7) {
      const domain = parts[0];
      const name = parts[5];
      const value = parts[6];
      if (name && value && (!policy?.id || /freelancermap/i.test(domain) || policy.id === 'freelancermap')) {
        cookies.push(`${name}=${value}`);
      }
    }
  }
  return cookies.length ? cookies.join('; ') : null;
}

export function checkSendCaps({ platform, sentRecords = [], now = new Date().toISOString() }) {
  const policy = sendPolicyFor(platform);
  if (!policy.autoSendSupported) {
    return { allowed: false, reason: 'platform_no_permitted_automated_send', policy };
  }
  const caps = policy.caps || {};
  const nowMs = new Date(now).getTime();
  const dayStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const counts = { daily: 0, weekly: 0, monthly: 0 };
  for (const record of sentRecords) {
    if (record.platform !== platform || record.status !== 'confirmed') continue;
    const t = new Date(record.sentAt || 0).getTime();
    if (!Number.isFinite(t)) continue;
    if (t >= dayStart && t < dayStart + 24 * 3600 * 1000) counts.daily += 1;
    if (t >= nowMs - 7 * 24 * 3600 * 1000) counts.weekly += 1;
    if (t >= nowMs - 30 * 24 * 3600 * 1000) counts.monthly += 1;
  }
  if (caps.daily != null && counts.daily >= caps.daily) return { allowed: false, reason: 'daily_cap_reached', counts, caps, policy };
  if (caps.weekly != null && counts.weekly >= caps.weekly) return { allowed: false, reason: 'weekly_cap_reached', counts, caps, policy };
  if (caps.monthly != null && counts.monthly >= caps.monthly) return { allowed: false, reason: 'monthly_cap_reached', counts, caps, policy };
  return { allowed: true, reason: 'allowed', counts, caps, policy };
}

export function sentRecordFile(sentDir, draft, sentAt) {
  const date = String(sentAt || new Date().toISOString()).slice(0, 10);
  const id = String(draft.id || draft.jobId || 'draft').replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    json: path.join(sentDir, `${date}-${id}.json`),
    txt: path.join(sentDir, `${date}-${id}.txt`)
  };
}

export function writeSentRecord({ sentDir, repoRoot, draft, sentAt, platformResponse, review, channel, notes = '' }) {
  const files = sentRecordFile(sentDir, draft, sentAt);
  if (fs.existsSync(files.json)) throw new Error(`sent record already exists: ${files.json}`);
  const text = exactTextFor(draft);
  fs.mkdirSync(sentDir, { recursive: true });
  fs.writeFileSync(files.txt, text, 'utf8');
  const record = {
    schema: SENT_SCHEMA,
    status: 'confirmed',
    platform: draft.source,
    platformName: sendPolicyFor(draft.source).name,
    channel: channel || sendPolicyFor(draft.source).channel,
    listingUrl: draft.url,
    draftId: draft.id,
    jobId: draft.jobId || null,
    title: draft.title || null,
    price: draft.price || null,
    amountEur: draft.amountEur ?? null,
    currency: draft.currency || null,
    language: draft.language || null,
    tier: draft.tier || null,
    serviceId: draft.serviceId || null,
    sentAt,
    exactTextFile: repoRoot ? path.relative(repoRoot, files.txt).replace(/\\/g, '/') : path.basename(files.txt),
    exactTextSha256: sha256(text),
    exactTextBytes: Buffer.byteLength(text, 'utf8'),
    exactTextChars: text.length,
    exactText: text,
    platformResponse,
    humanReview: review || { passed: true },
    operator: 'Buffy autonomous freelance send rail (Stage 9)',
    notes
  };
  fs.writeFileSync(files.json, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { record, files };
}

export function manualQueueFile(queueDir, draft, at) {
  const date = String(at || new Date().toISOString()).slice(0, 10);
  const id = String(draft.id || draft.jobId || 'draft').replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    json: path.join(queueDir, `${date}-${id}.json`),
    txt: path.join(queueDir, `${date}-${id}.txt`)
  };
}

export function loadQueueRecords(queueDir) {
  return walkFiles(queueDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      try {
        const record = JSON.parse(fs.readFileSync(file, 'utf8'));
        return { ...record, queueFile: path.relative(queueDir, file).replace(/\\/g, '/') };
      } catch { return null; }
    })
    .filter((record) => record && record.schema === MANUAL_QUEUE_SCHEMA && record.status === 'awaiting_human_hand')
    .sort((a, b) => String(a.queuedAt || '').localeCompare(String(b.queuedAt || '')));
}

export function findQueueRecord(draft, queueRecords = []) {
  if (!draft) return null;
  const url = normalizeUrl(draft.url || '');
  const id = String(draft.id || '');
  const jobId = String(draft.jobId || '');
  return queueRecords.find((record) =>
    (id && String(record.draftId || '') === id)
    || (jobId && String(record.jobId || '') === jobId)
    || (url && record.listingUrl && normalizeUrl(record.listingUrl) === url)
  ) || null;
}

export function writeManualQueueRecord({ queueDir, repoRoot = null, draft, queuedAt = new Date().toISOString(), review, policy = null }) {
  const activePolicy = policy || sendPolicyFor(draft.source);
  const text = exactTextFor(draft);
  const queueFiles = manualQueueFile(queueDir, draft, queuedAt);
  if (fs.existsSync(queueFiles.json)) {
    const existing = JSON.parse(fs.readFileSync(queueFiles.json, 'utf8'));
    if (existing.exactTextSha256 === sha256(text)) return { record: existing, files: queueFiles, existing: true };
    throw new Error(`manual queue record already exists with different text: ${queueFiles.json}`);
  }
  fs.mkdirSync(queueDir, { recursive: true });
  fs.writeFileSync(queueFiles.txt, text, 'utf8');
  const record = {
    schema: MANUAL_QUEUE_SCHEMA,
    status: 'awaiting_human_hand',
    platform: draft.source,
    platformName: activePolicy.name,
    channel: activePolicy.channel,
    listingUrl: draft.url,
    draftId: draft.id,
    jobId: draft.jobId || null,
    title: draft.title || null,
    price: draft.price || null,
    amountEur: draft.amountEur ?? null,
    currency: draft.currency || null,
    language: draft.language || null,
    tier: draft.tier || null,
    serviceId: draft.serviceId || null,
    queuedAt,
    exactTextFile: repoRoot ? path.relative(repoRoot, queueFiles.txt).replace(/\\/g, '/') : path.basename(queueFiles.txt),
    exactTextSha256: sha256(text),
    exactTextBytes: Buffer.byteLength(text, 'utf8'),
    exactTextChars: text.length,
    exactText: text,
    humanReview: review || { passed: true },
    rule: activePolicy.rule || null,
    reason: activePolicy.notes || 'Platform rules do not permit automated sending.',
    rulesUrl: activePolicy.rulesUrl || activePolicy.rule?.url || null,
    limits: activePolicy.caps || null,
    instructions: [
      'Open listingUrl while signed in as the account owner. Do not use an automated script or bot.',
      'Paste the exact text from exactTextFile; do not edit it after sending.',
      'After the platform confirms, save its response and screenshot text, then record the send like freelancermap D05.'
    ],
    operator: 'Buffy freelance send rail (Stage 10 manual-safe queue)'
  };
  fs.writeFileSync(queueFiles.json, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { record, files: queueFiles, existing: false };
}

export function appendFailureRecord({ sentDir, now, draft, outcome, code, reason, error = null, screenshotText = null, platformResponse = null, policy = null }) {
  const date = String(now || new Date().toISOString()).slice(0, 10);
  const dir = path.join(sentDir, 'failures');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${date}.jsonl`);
  const entry = {
    schema: FAILURE_SCHEMA,
    at: now || new Date().toISOString(),
    outcome, // refused_before_send | failed_before_send | failed_after_attempt | unconfirmed
    draftId: draft?.id || null,
    jobId: draft?.jobId || null,
    platform: draft?.source || null,
    channel: policy?.channel || null,
    listingUrl: draft?.url || null,
    title: draft?.title || null,
    price: draft?.price || null,
    code: code || null,
    reason: reason || null,
    error: error || null,
    screenshotText: screenshotText || null,
    platformResponse: platformResponse || null,
    policyNotes: policy?.notes || null
  };
  fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  return { file, entry };
}

// Read the public listing signed out. This is the "screenshot text" for a
// failed send: the visible markers that prove no logged-in session was present.
export async function capturePublicPageText(url, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!url) return { url: null, httpStatus: null, screenshotText: 'no listing URL' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', Accept: 'text/html,application/xhtml+xml' },
      signal: controller.signal,
      redirect: 'follow'
    });
    const html = await res.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
    const markers = [];
    for (const line of text.split('\n')) {
      if (/\b(log ?in|log in|sign ?up|sign up|sign in|please enable javascript|apply now|place bid|bid now|javascript disabled)\b/i.test(line)) {
        if (!markers.includes(line.trim())) markers.push(line.trim());
      }
      if (markers.length >= 6) break;
    }
    const title = text.split('\n').slice(0, 4).join(' | ');
    return {
      url, httpStatus: res.status,
      screenshotText: `${title}${markers.length ? ` | ${markers.join(' | ')}` : ''}`.slice(0, 600)
    };
  } catch (error) {
    return { url, httpStatus: null, screenshotText: `public page fetch failed: ${error.message}` };
  } finally {
    clearTimeout(timer);
  }
}

function parseProjectShow(html) {
  const match = String(html || '').match(/<script type="application\/json" class="js-react-on-rails-component" data-component-name="ProjectShow"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

export async function preflightFreelancermap({ draft, cookie, fetchImpl = fetch }) {
  const res = await fetchImpl(draft.url, {
    headers: { Cookie: cookie, Accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow'
  });
  const html = await res.text();
  const obj = parseProjectShow(html);
  if (!obj || !obj.project) return { ok: false, httpStatus: res.status, error: 'ProjectShow data missing; not logged in or listing removed' };
  const meta = obj.meta || {};
  const user = obj.loggedInUser || {};
  const profile = Array.isArray(obj.profiles) ? obj.profiles[0] : null;
  const info = {
    ok: true,
    httpStatus: res.status,
    projectId: obj.project.id,
    projectActive: obj.project.active !== false,
    applicationsPaused: Boolean(obj.project.applicationsPaused),
    disabled: Boolean(obj.project.disabled),
    archived: Boolean(obj.project.isArchived),
    hasApplied: Boolean(meta.appliedInfo?.hasApplied),
    dateApplied: meta.appliedInfo?.dateApplied || null,
    profilesThatApplied: meta.appliedInfo?.profilesThatApplied || [],
    remainingApplications: user.metaBag?.remainingApplications ?? null,
    countMonthApplications: user.metaBag?.countMonthApplications ?? null,
    maxApplications: user.metaBag?.maxApplications ?? null,
    userId: user.id || null,
    profileId: profile?.id || null,
    profileActive: Boolean(profile?.isActive ?? profile?.active),
    loggedIn: Boolean(user.id)
  };
  return info;
}

async function verifyFreelancermapSend({ draft, cookie, fetchImpl, profileId }) {
  const check = await preflightFreelancermap({ draft, cookie, fetchImpl });
  if (!check.ok) return { verified: false, error: check.error, check };
  const appliedProfile = (check.profilesThatApplied || []).some((row) => String(row.profile || '').endsWith(`/api/profiles/${profileId}`));
  if (!check.hasApplied || !appliedProfile) {
    return { verified: false, error: `platform page not confirmed after POST: hasApplied=${check.hasApplied}, profileInAppliedList=${appliedProfile}`, check };
  }
  let inbox = null;
  try {
    const res = await fetchImpl('https://www.freelancermap.de/api/conversations', {
      headers: { Cookie: cookie, Accept: 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const found = items.find((item) => item.ioType === 'sent_application' && String(item.title || '') === String(draft.title || ''))
        || items.find((item) => item.ioType === 'sent_application');
      if (found) {
        inbox = { inboxConversationId: found.id, inboxIoType: found.ioType, inboxConversationType: found.conversationType, inboxStatus: found.status };
        try {
          const detailRes = await fetchImpl(`https://www.freelancermap.de/api/conversations/${found.id}`, {
            headers: { Cookie: cookie, Accept: 'application/json' }
          });
          if (detailRes.ok) {
            const detail = await detailRes.json();
            const msg = Array.isArray(detail?.items) ? detail.items[0] : null;
            if (msg && typeof msg.content === 'string') inbox.inboxMessageMatchesExactText = msg.content === exactTextFor(draft);
          }
        } catch { /* inbox detail is additional confirmation; page state is enough */ }
      }
    }
  } catch { /* page confirmation already present */ }
  return { verified: true, check, inbox };
}

export async function applyFreelancermap({ draft, cookie, fetchImpl = fetch, preflight, dryRun = false }) {
  if (dryRun) return { ok: true, dryRun: true, preflight, platformResponse: null };
  const form = new FormData();
  form.append('user', `/api/users/${preflight.userId}`);
  form.append('project', `/api/projects/${preflight.projectId}`);
  form.append('profile', String(preflight.profileId));
  form.append('body', exactTextFor(draft));
  form.append('sendEmail', 'true');
  form.append('sendPhone', 'false');
  form.append('profileAttachmentIds', '[]');
  const startedAt = new Date().toISOString();
  const res = await fetchImpl('https://www.freelancermap.de/api/projects/apply', {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Accept: 'application/json',
      Origin: 'https://www.freelancermap.de',
      Referer: draft.url
    },
    body: form,
    redirect: 'follow'
  });
  const bodyText = await res.text();
  const headers = {};
  for (const key of ['date', 'content-type', 'link', 'cache-control']) {
    const value = res.headers?.get?.(key);
    if (value) headers[key] = value;
  }
  const platformResponse = {
    method: 'POST',
    url: 'https://www.freelancermap.de/api/projects/apply',
    startedAt,
    finishedAt: new Date().toISOString(),
    httpStatus: res.status,
    responseBody: bodyText.slice(0, 2000),
    responseHeaders: headers
  };
  if (!res.ok) {
    return { ok: false, status: 'failed', error: `platform POST refused with HTTP ${res.status}`, platformResponse };
  }
  const verification = await verifyFreelancermapSend({ draft, cookie, fetchImpl, profileId: preflight.profileId });
  if (!verification.verified) {
    return { ok: false, status: 'unconfirmed', error: verification.error, platformResponse, verification };
  }
  const check = verification.check;
  platformResponse.confirmation = {
    projectPageHttpStatus: check.httpStatus,
    hasApplied: check.hasApplied,
    dateApplied: check.dateApplied,
    profilesThatApplied: check.profilesThatApplied,
    remainingApplications: check.remainingApplications,
    countMonthApplications: check.countMonthApplications,
    maxApplications: check.maxApplications,
    ...(verification.inbox || {})
  };
  const confirmedAt = check.dateApplied ? new Date(check.dateApplied).toISOString() : new Date().toISOString();
  return { ok: true, status: 'confirmed', confirmedAt, platformResponse, verification };
}

export function rebuildProposalOutcomes({ proposalsFile, ledger }) {
  if (!proposalsFile || !fs.existsSync(proposalsFile)) return null;
  const data = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
  const marks = ledger.outcomeMarks();
  const outcomes = outcomeSummary(marks);
  data.outcomes = outcomes;
  data.digest = buildDigest({
    generatedAt: data.generatedAt,
    totals: data.totals,
    drafts: Array.isArray(data.drafts) ? data.drafts : [],
    outcomeMarks: marks,
    refusalBreakdown: data.refusals || data.digest?.refusals || null,
    sourceRows: data.sources || data.digest?.sourceTable || [],
    unavailableSources: data.unavailableSources || [],
    refusedSources: data.refusedSources || []
  });
  fs.writeFileSync(proposalsFile, JSON.stringify(data, null, 2) + '\n');
  return { data, outcomes, marks };
}

async function logFailure({ sentDir, now, draft, outcome, code, reason, error = null, policy = null, captureFailureText = true, fetchImpl = fetch, screenshotText = null, platformResponse = null }) {
  let shot = screenshotText;
  if (!shot && captureFailureText && draft?.url) {
    const capture = await capturePublicPageText(draft.url, { fetchImpl });
    shot = capture.screenshotText;
  }
  return appendFailureRecord({
    sentDir, now, draft, outcome, code, reason,
    error: error || reason,
    screenshotText: shot,
    platformResponse, policy
  });
}

export async function runSendPass({
  drafts = [], sentDir, queueDir = null, repoRoot = null, proposalsFile = null, stateDir = null, ledger = null,
  now = new Date().toISOString(), dryRun = false, cookieFile = null, env = process.env,
  fetchImpl = fetch, captureFailureText = true, draftId = null, markOutcomes = true
}) {
  const activeLedger = ledger || new Ledger(stateDir || path.join(repoRoot || process.cwd(), 'freelance/agent/state/live'));
  const activeQueueDir = queueDir || path.join(sentDir, 'queue');
  const sentRecords = loadSentRecords(sentDir);
  const queueRecords = loadQueueRecords(activeQueueDir);
  const outcomeMap = latestOutcomeByDraft(activeLedger.outcomeMarks());
  const selected = draftId ? drafts.filter((d) => String(d.id) === String(draftId) || String(d.jobId) === String(draftId)) : drafts;
  const results = [];
  const summary = { processed: 0, sent: [], queued: [], refused: [], failed: [], skipped: [], dryRun: Boolean(dryRun) };

  for (const draft of selected) {
    summary.processed += 1;
    const existing = findSentRecord(draft, sentRecords);
    if (existing) {
      const result = { draftId: draft.id, outcome: 'already_sent', recordFile: existing.recordFile, sentAt: existing.sentAt };
      results.push(result); summary.skipped.push(result); continue;
    }
    const marked = outcomeMap.get(String(draft.id));
    if (marked && ['sent', 'replied', 'won', 'lost'].includes(marked.status)) {
      const result = { draftId: draft.id, outcome: 'already_marked', status: marked.status, note: 'outcome already marked; sent folder has no record, so the rail does not resend' };
      results.push(result); summary.skipped.push(result); continue;
    }
    const existingQueue = findQueueRecord(draft, queueRecords);
    if (existingQueue) {
      const result = { draftId: draft.id, outcome: 'already_queued', queueFile: repoRoot ? path.relative(repoRoot, path.join(activeQueueDir, existingQueue.queueFile)).replace(/\\/g, '/') : existingQueue.queueFile, status: existingQueue.status };
      results.push(result); summary.skipped.push(result); continue;
    }

    const policy = sendPolicyFor(draft.source);
    const review = reviewDraftForSend(draft);
    if (!review.ok) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'refused_before_send', code: review.code, reason: review.reason,
        policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'refused_before_send', code: review.code, reason: review.reason, failureFile: failure.file };
      results.push(result); summary.refused.push(result); continue;
    }

    if (!policy.autoSendSupported) {
      if (policy.manualQueueAllowed) {
        const queued = writeManualQueueRecord({ queueDir: activeQueueDir, repoRoot, draft, queuedAt: now, review, policy });
        const queueFile = repoRoot ? path.relative(repoRoot, queued.files.json).replace(/\\/g, '/') : queued.files.json;
        const result = {
          draftId: draft.id, outcome: 'awaiting_human_hand', platform: draft.source,
          queueFile, exactTextFile: queued.record.exactTextFile, exactTextSha256: queued.record.exactTextSha256,
          rule: policy.rule || null, reason: policy.notes
        };
        results.push(result); summary.queued.push(result); queueRecords.push({ ...queued.record, queueFile: path.basename(queued.files.json) }); continue;
      }
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'MANUAL_SEND_NOT_AVAILABLE',
        reason: policy.notes, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'MANUAL_SEND_NOT_AVAILABLE', reason: policy.notes, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    const caps = checkSendCaps({ platform: draft.source, sentRecords, now });
    if (!caps.allowed) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: caps.reason.toUpperCase(),
        reason: `platform cap blocks this send (${JSON.stringify(caps.counts)})`, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: caps.reason.toUpperCase(), reason: 'platform cap reached', failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    const cookie = getCookieHeader(policy, { env, cookieFile });
    if (!cookie) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'NO_LOGGED_IN_SESSION',
        reason: `No ${policy.sessionEnv || 'session cookie'} present; cannot use the legal logged-in form.`, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'NO_LOGGED_IN_SESSION', reason: 'no logged-in session', failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    let preflight;
    try {
      preflight = await preflightFreelancermap({ draft, cookie, fetchImpl });
    } catch (error) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'PREFLIGHT_ERROR',
        reason: 'could not load the logged-in project page', error: error.message, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'PREFLIGHT_ERROR', reason: error.message, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!preflight.ok) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'PREFLIGHT_FAILED',
        reason: preflight.error, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'PREFLIGHT_FAILED', reason: preflight.error, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (preflight.hasApplied) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'ALREADY_APPLIED_ON_PLATFORM',
        reason: `platform already shows an application${preflight.dateApplied ? ` at ${preflight.dateApplied}` : ''}; not resending`,
        policy, captureFailureText, fetchImpl, screenshotText: `hasApplied=true; dateApplied=${preflight.dateApplied || 'unknown'}`
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'ALREADY_APPLIED_ON_PLATFORM', reason: failure.entry.reason, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!preflight.projectActive || preflight.applicationsPaused || preflight.disabled || preflight.archived) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'PROJECT_NOT_ACCEPTING',
        reason: 'project is inactive, paused, disabled or archived', policy, captureFailureText, fetchImpl,
        screenshotText: `active=${preflight.projectActive}; paused=${preflight.applicationsPaused}; disabled=${preflight.disabled}; archived=${preflight.archived}`
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'PROJECT_NOT_ACCEPTING', reason: failure.entry.reason, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!preflight.profileId || !preflight.userId || (preflight.remainingApplications ?? 1) <= 0) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'APPLICATION_LIMIT_OR_PROFILE',
        reason: `remainingApplications=${preflight.remainingApplications}; profileId=${preflight.profileId}`, policy, captureFailureText, fetchImpl,
        screenshotText: `remainingApplications=${preflight.remainingApplications}; profileActive=${preflight.profileActive}`
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'APPLICATION_LIMIT_OR_PROFILE', reason: failure.entry.reason, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    if (dryRun) {
      const result = { draftId: draft.id, outcome: 'dry_run_allowed', preflight };
      results.push(result); summary.dryRunDetails = [...(summary.dryRunDetails || []), result]; continue;
    }

    let response;
    try {
      response = await applyFreelancermap({ draft, cookie, fetchImpl, preflight });
    } catch (error) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_after_attempt', code: 'SEND_REQUEST_ERROR',
        reason: 'send request threw before confirmation; do not retry blindly', error: error.message,
        policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_after_attempt', code: 'SEND_REQUEST_ERROR', reason: error.message, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!response.ok) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: response.status === 'unconfirmed' ? 'unconfirmed' : 'failed_after_attempt',
        code: response.status === 'unconfirmed' ? 'SEND_UNCONFIRMED' : 'PLATFORM_REJECTED',
        reason: response.error, error: response.error, policy, captureFailureText, fetchImpl,
        platformResponse: response.platformResponse,
        screenshotText: response.status === 'unconfirmed' ? 'POST returned success but platform page did not show hasApplied=true' : `POST HTTP ${response.platformResponse?.httpStatus}`
      });
      const result = { draftId: draft.id, outcome: response.status === 'unconfirmed' ? 'unconfirmed' : 'failed_after_attempt', code: response.status === 'unconfirmed' ? 'SEND_UNCONFIRMED' : 'PLATFORM_REJECTED', reason: response.error, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    const sentAt = response.confirmedAt;
    const channel = sendPolicyFor(draft.source).channel;
    const written = writeSentRecord({
      sentDir, repoRoot, draft, sentAt, platformResponse: response.platformResponse,
      review, channel, notes: 'Platform-confirmed send via legal logged-in form; exact text locked and matched against the platform inbox. Do not edit or resend.'
    });
    activeLedger.action({
      type: 'proposal_sent', platform: draft.source, source: draft.source,
      jobId: draft.jobId, draftId: draft.id, channel, sentAt,
      recordFile: repoRoot ? path.relative(repoRoot, written.files.json).replace(/\\/g, '/') : written.files.json,
      httpStatus: response.platformResponse?.httpStatus || null
    }, sentAt);
    if (markOutcomes) {
      activeLedger.recordOutcome({
        draftId: draft.id, status: 'sent',
        note: `Sent on ${sendPolicyFor(draft.source).name} via ${channel}; platform confirmed at ${sentAt}; record ${repoRoot ? path.relative(repoRoot, written.files.json).replace(/\\/g, '/') : path.basename(written.files.json)}`,
        amountEur: draft.amountEur ?? null, price: draft.price || null,
        source: draft.source || null, sourceName: draft.sourceName || null,
        serviceId: draft.serviceId || null, serviceName: draft.serviceName || null, title: draft.title || null
      }, sentAt);
    }
    const result = { draftId: draft.id, outcome: 'sent', sentAt, recordFile: repoRoot ? path.relative(repoRoot, written.files.json).replace(/\\/g, '/') : written.files.json };
    results.push(result); summary.sent.push(result);
    sentRecords.push(written.record);
  }

  if (markOutcomes && !dryRun && proposalsFile) {
    rebuildProposalOutcomes({ proposalsFile, ledger: activeLedger });
  }
  return { ...summary, results };
}

```


===== FILE: freelance/agent/lib/ledger.mjs (9196 chars) =====
```
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { OUTCOME_STATUSES } from './outcomes.mjs';

export function jobIdFor(job) {
  const key = `${job.platform || ''}|${(job.url || '').trim().toLowerCase()}`;
  return 'job_' + crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

export function normalizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|ref$|source$|mc_|cmpid$)/i.test(key)) u.searchParams.delete(key);
    }
    let pathname = u.pathname.replace(/\/+$/, '');
    if (/(^|\.)freelancer\.com$/i.test(u.hostname)) pathname = pathname.toLowerCase().replace(/\.html$/i, '');
    if (/(^|\.)weworkremotely\.com$/i.test(u.hostname)) pathname = pathname.toLowerCase();
    // Keep www for hosts whose public pages reject the bare domain (PeoplePerHour WAF, freelancermap links).
    const keepWww = /(^|\.)(peopleperhour\.com|freelancermap\.de)$/i.test(u.hostname);
    const host = keepWww ? u.hostname.toLowerCase() : u.hostname.toLowerCase().replace(/^www\./, '');
    const query = u.searchParams.toString();
    return `${u.protocol}//${host}${pathname}${query ? '?' + query : ''}`;
  } catch {
    return raw.toLowerCase();
  }
}

export function urlKeyFor(url) {
  return crypto.createHash('sha256').update(normalizeUrl(url)).digest('hex').slice(0, 16);
}

export function titleKeyFor(title, company = '') {
  const clean = `${title || ''} ${company || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return clean ? crypto.createHash('sha256').update(clean).digest('hex').slice(0, 16) : null;
}

export function contentHashFor(job) {
  if (job.contentHash) return job.contentHash;
  const text = `${job.title || ''}|${job.company || ''}|${String(job.description || '').replace(/\W+/g, ' ').toLowerCase().slice(0, 800)}`.trim();
  return text ? crypto.createHash('sha256').update(text).digest('hex') : null;
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function appendJsonl(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(value) + '\n');
}

export class Ledger {
  constructor(dir, options = {}) {
    this.dir = dir;
    this.seedDir = options.seedDir || null;
    this.files = {
      jobs: path.join(dir, 'jobs.jsonl'),
      proposals: path.join(dir, 'proposals.jsonl'),
      actions: path.join(dir, 'actions.jsonl'),
      refusals: path.join(dir, 'refusals.jsonl')
    };
    fs.mkdirSync(dir, { recursive: true });
  }

  jobs() { return readJsonl(this.files.jobs); }
  seedJobs() { return this.seedDir ? readJsonl(path.join(this.seedDir, 'jobs.jsonl')) : []; }
  seedProposals() { return this.seedDir ? readJsonl(path.join(this.seedDir, 'proposals.jsonl')) : []; }
  hasSeedProposal(jobId) { return this.seedProposals().some((row) => row.jobId === jobId); }
  allKnownJobs() { return [...this.jobs(), ...this.seedJobs()]; }
  proposals() { return readJsonl(this.files.proposals); }
  actions() { return readJsonl(this.files.actions); }
  refusals() { return readJsonl(this.files.refusals); }

  hasJob(jobId) {
    return this.allKnownJobs().some((row) => row.jobId === jobId);
  }

  // Stage 5: a job already in the live ledger can be re-checked once when the
  // scorer/services policy changes. Exact job id or URL only, never a fuzzy match.
  findExactLiveJob(job) {
    const jobId = job.jobId || jobIdFor(job);
    const urlKey = job.urlKey || urlKeyFor(job.url);
    return this.jobs().find((row) =>
      row.jobId === jobId || (urlKey && (row.urlKey || urlKeyFor(row.url)) === urlKey)
    ) || null;
  }

  // Seed rows are dry-run examples. A seed row that was refused (not drafted)
  // must not block the real live job with the same URL.
  findExactSeedJob(job) {
    const jobId = job.jobId || jobIdFor(job);
    const urlKey = job.urlKey || urlKeyFor(job.url);
    return this.seedJobs().find((row) =>
      row.jobId === jobId || (urlKey && (row.urlKey || urlKeyFor(row.url)) === urlKey)
    ) || null;
  }

  findDuplicate(job, jobId, options = {}) {
    const urlKey = job.urlKey || urlKeyFor(job.url);
    const contentHash = contentHashFor(job);
    const titleKey = job.titleKey || titleKeyFor(job.title, job.company);
    const rows = options.ignoreSeed ? this.jobs() : this.allKnownJobs();
    for (const row of rows) {
      const rowUrlKey = row.urlKey || urlKeyFor(row.url);
      if (row.jobId === jobId || (urlKey && rowUrlKey === urlKey)) return { jobId: row.jobId, reason: 'url_already_seen' };
      if (contentHash && (row.contentHash === contentHash || (!row.contentHash && contentHashFor(row) === contentHash))) {
        return { jobId: row.jobId, reason: 'content_hash_already_seen' };
      }
      if (titleKey && (row.titleKey || titleKeyFor(row.title, row.company)) === titleKey) {
        return { jobId: row.jobId, reason: 'title_already_seen' };
      }
    }
    return null;
  }

  recordJobSeen(job, extra = {}) {
    const jobId = job.jobId || jobIdFor(job);
    const now = extra.now || new Date().toISOString();
    const duplicate = this.findDuplicate(job, jobId, { ignoreSeed: Boolean(extra.ignoreSeed) });
    if (duplicate) {
      this.action({ type: 'dedupe_skip', platform: job.platform, jobId: duplicate.jobId, reason: duplicate.reason }, now);
      return { jobId: duplicate.jobId, duplicate: true, reason: duplicate.reason };
    }
    appendJsonl(this.files.jobs, {
      jobId, ref: job.ref || null, platform: job.platform || null, source: job.source || extra.source || null,
      title: job.title, company: job.company || null, url: job.url, urlKey: job.urlKey || urlKeyFor(job.url),
      contentHash: contentHashFor(job), titleKey: job.titleKey || titleKeyFor(job.title, job.company),
      publishedAt: job.publishedAt || null, fetchedAt: job.fetchedAt || now, seenAt: now, firstSeenAt: now,
      status: 'seen'
    });
    this.action({ type: 'job_seen', platform: job.platform, source: job.source || null, jobId }, now);
    return { jobId, duplicate: false };
  }

  updateJob(jobId, patch, now = new Date().toISOString()) {
    const rows = this.jobs();
    const i = rows.findIndex((row) => row.jobId === jobId);
    if (i < 0) throw new Error(`job not found: ${jobId}`);
    rows[i] = { ...rows[i], ...patch, updatedAt: now };
    fs.writeFileSync(this.files.jobs, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  }

  hasProposal(jobId) {
    return this.proposals().some((row) => row.jobId === jobId);
  }

  recordProposal(jobId, data, now = new Date().toISOString()) {
    if (this.hasProposal(jobId)) {
      this.action({ type: 'dedupe_skip', platform: data.platform, jobId, reason: 'proposal_already_drafted' }, now);
      return { duplicate: true };
    }
    appendJsonl(this.files.proposals, { jobId, ...data, createdAt: now });
    this.action({ type: 'proposal_drafted', platform: data.platform, source: data.source || null, jobId, price: data.price }, now);
    return { duplicate: false };
  }

  action(entry, now = new Date().toISOString()) {
    appendJsonl(this.files.actions, { at: now, ...entry });
  }

  outcomeMarks() {
    return this.actions().filter((row) => row.type === 'draft_outcome');
  }

  recordOutcome({ draftId, status, note = '', amountEur = null, price = null, source = null, sourceName = null, serviceId = null, serviceName = null, title = null }, now = new Date().toISOString()) {
    if (!draftId) throw new Error('draftId is required');
    if (!OUTCOME_STATUSES.includes(status)) throw new Error(`invalid outcome status: ${status}`);
    const entry = {
      at: now, type: 'draft_outcome', draftId: String(draftId), status, note: String(note || ''),
      amountEur: amountEur == null ? null : Number(amountEur), price: price || null,
      source: source || null, sourceName: sourceName || null,
      serviceId: serviceId || null, serviceName: serviceName || null, title: title || null
    };
    appendJsonl(this.files.actions, entry);
    return entry;
  }

  refuse(entry, now = new Date().toISOString()) {
    const record = { at: now, ...entry };
    appendJsonl(this.files.refusals, record);
    appendJsonl(this.files.actions, { at: now, type: 'refusal', ...entry });
    return record;
  }

  countActions({ platform, type = 'proposal_drafted', since }) {
    const sinceMs = new Date(since).getTime();
    return this.actions().filter((row) =>
      (platform == null || row.platform === platform) && row.type === type && new Date(row.at).getTime() >= sinceMs
    ).length;
  }

  lastActionAt({ platform, type = 'proposal_drafted' }) {
    const rows = this.actions().filter((row) => row.platform === platform && row.type === type);
    if (!rows.length) return null;
    return rows.map((row) => row.at).sort().at(-1);
  }

  summary() {
    return {
      jobs: this.jobs().length,
      proposals: this.proposals().length,
      actions: this.actions().length,
      refusals: this.refusals().length
    };
  }
}

```
