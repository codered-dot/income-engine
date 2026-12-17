import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { draftFreshnessRefusal } from '../lib/live-ingest.mjs';
import { checkProposal, generateProposal } from '../lib/proposal.mjs';
import { priceJob } from '../lib/pricer.mjs';
import { outcomeSummary } from '../lib/outcomes.mjs';
import { buildDigest } from '../lib/digest.mjs';
import { archiveExistingToday } from '../lib/archive.mjs';
import { remainingGlobalDrafts, sortDraftCandidates } from '../lib/draft-policy.mjs';
import { GLOBAL_DRAFT_CAP } from '../config/sources.mjs';
import { PAYMENT_LINE_EN } from '../config/payments.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentDir = path.resolve(here, '..');
const repoRoot = path.resolve(agentDir, '../..');
const saved = JSON.parse(fs.readFileSync(path.join(agentDir, 'data', 'dry-run-jobs.json'), 'utf8'));
const byRef = Object.fromEntries(saved.jobs.map((job) => [job.id, job]));
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'income-engine-stage4-'));

test('Stage 4 kills drafts older than 36 hours or already closed', () => {
  const now = '2026-12-16T12:00:00.000Z';
  assert.equal(draftFreshnessRefusal({ publishedAt: '2026-12-15T12:00:00.000Z' }, now), null);
  assert.equal(draftFreshnessRefusal({ publishedAt: '2026-12-14T23:00:00.000Z' }, now), 'older_than_36_hours');
  assert.equal(draftFreshnessRefusal({ publishedAt: '2026-12-16T00:00:00.000Z', expiryAt: '2026-12-16T11:59:00.000Z' }, now), 'job_closed');
  assert.equal(draftFreshnessRefusal({ publishedAt: '2026-12-16T00:00:00.000Z', description: 'This position has been filled.' }, now), 'job_closed');
  assert.equal(draftFreshnessRefusal({ publishedAt: '2026-12-16T00:00:00.000Z', description: 'Applications are now closed.' }, now), 'job_closed');
  assert.equal(draftFreshnessRefusal({ publishedAt: '2026-12-16T00:00:00.000Z', closed: true }, now), 'job_closed');
});

test('Stage 4 kills drafts with internal names, internal files, bad quotes or below-floor prices', () => {
  const job = byRef.j01;
  const price = priceJob(job, 'audit');
  const good = generateProposal(job, 'audit', price);
  assert.equal(checkProposal(good, job, price).ok, true);

  const internalName = good.replace('I wrote the checker', 'I wrote the income-engine checker');
  assert.ok(checkProposal(internalName, job, price).errors.some((e) => e.includes('internal tooling')));

  const internalFile = good.replace('I wrote the checker', 'I edited today.json and proposal.mjs');
  assert.ok(checkProposal(internalFile, job, price).errors.some((e) => e.includes('internal tooling')));

  const cheap = good.replace(price.formatted, '€99 EUR');
  assert.ok(checkProposal(cheap, job, price).errors.some((e) => e.includes('price below floor')));

  const belowFloorPrice = { ...price, amountEur: 9, floor: price.floor };
  assert.ok(checkProposal(good, job, belowFloorPrice).errors.some((e) => e.includes('price below floor')));

  const noQuote = good.replace(job.quote, 'something else');
  assert.ok(checkProposal(noQuote, job, price).errors.includes('missing client quote'));

  const noQuestion = good.replace('?', '.');
  assert.ok(checkProposal(noQuestion, job, price).errors.some((e) => e.includes('one clear question')));

  const noUpsell = good.replace(price.upsellEn, '').trim();
  assert.ok(checkProposal(noUpsell, job, price).errors.includes('missing next-tier upsell line'));
  const noPayment = good.replace(PAYMENT_LINE_EN, '').trim();
  assert.ok(checkProposal(noPayment, job, price).errors.includes('must end with the small GEO audit payment line'));
  const pressure = `${good}\n\nAct now, limited time only.`;
  assert.ok(checkProposal(pressure, job, price).errors.some((e) => e.includes('pressure language')));
});

test('Stage 4 enforces at most 5 drafts per day across sources, best score first', () => {
  assert.equal(GLOBAL_DRAFT_CAP.daily, 5);
  const candidates = [41, 95, 67, 88, 72, 59, 91].map((score, i) => ({
    sourceId: `source_${i}`, job: { title: `Job ${i}` }, score: { score }, price: { amountEur: 100 + i }
  }));
  const sorted = sortDraftCandidates(candidates);
  assert.deepEqual(sorted.slice(0, 5).map((c) => c.score.score), [95, 91, 88, 72, 67]);
  assert.equal(remainingGlobalDrafts({ draftedToday: 0 }), 5);
  assert.equal(remainingGlobalDrafts({ draftedToday: 3 }), 2);
  assert.equal(remainingGlobalDrafts({ draftedToday: 7 }), 0);
});

test('Stage 4 outcome summary counts sent, won, lost, win rate and average price', () => {
  const summary = outcomeSummary([
    { draftId: 'D01', status: 'sent', amountEur: 149, source: 'freelancer_rss', serviceId: 'audit', at: '2026-12-16T05:00:00.000Z' },
    { draftId: 'D01', status: 'won', amountEur: 149, source: 'freelancer_rss', serviceId: 'audit', at: '2026-12-16T06:00:00.000Z' },
    { draftId: 'D02', status: 'lost', amountEur: 299, source: 'remoteok', serviceId: 'sheets_apps_script', at: '2026-12-16T07:00:00.000Z' },
    { draftId: 'D03', status: 'won', amountEur: 199, source: 'freelancer_rss', serviceId: 'apify', at: '2026-12-16T08:00:00.000Z' },
    { draftId: 'D04', status: 'sent', amountEur: 149, source: 'remoteok', serviceId: 'audit', at: '2026-12-16T09:00:00.000Z' }
  ]);
  assert.equal(summary.sent, 1);
  assert.equal(summary.won, 2);
  assert.equal(summary.lost, 1);
  assert.equal(summary.winRate, 0.6667);
  assert.equal(summary.averagePrice, 174);
  assert.equal(summary.bySource.freelancer_rss.won, 2);
});

test('Stage 4 archive keeps the previous today.json under its date', () => {
  const dir = tempDir();
  const today = path.join(dir, 'today.json');
  fs.writeFileSync(today, JSON.stringify({ generatedAt: '2026-12-15T08:00:00.000Z', drafts: [{ id: 'D01' }] }));
  const archived = archiveExistingToday({ proposalsFile: today, now: '2026-12-16T08:00:00.000Z' });
  assert.equal(path.basename(archived), '2026-12-15.json');
  assert.equal(path.dirname(archived), path.join(dir, 'archive'));
  assert.equal(JSON.parse(fs.readFileSync(archived, 'utf8')).drafts.length, 1);
});

test('Stage 4 digest reads only the run JSON fields and counts waiting drafts', () => {
  const digest = buildDigest({
    generatedAt: '2026-12-16T08:00:00.000Z',
    totals: { seen: 900, newJobs: 850 },
    drafts: [
      { id: 'D01', title: 'Best job', score: 95, price: '€299 EUR', serviceName: 'Sheets / Apps Script repair', sourceName: 'Freelancer.com public RSS' },
      { id: 'D02', title: 'Second job', score: 80, price: '€149 EUR', serviceName: 'AI-readiness / GEO audit', sourceName: 'Remote OK API' }
    ],
    outcomeMarks: [{ draftId: 'D01', status: 'sent', at: '2026-12-16T09:00:00.000Z' }]
  });
  assert.equal(digest.date, '2026-12-16');
  assert.equal(digest.jobsSeen, 900);
  assert.equal(digest.draftsReady, 2);
  assert.equal(digest.waitingOnMe, 1);
  assert.equal(digest.bestDraft.id, 'D01');
  assert.ok(digest.bestDraftReason.includes('95/100'));
});

test('Stage 4 CLI marks sent and won on test ids and updates today.json', () => {
  const dir = tempDir();
  const todayFile = path.join(dir, 'today.json');
  const stateDir = path.join(dir, 'state');
  const fixture = {
    schema: 'income-engine/proposals-v1',
    generatedAt: '2026-12-16T04:00:00.000Z',
    state: 'draft_you_send',
    totals: { seen: 12, newJobs: 12, drafts: 2 },
    outcomes: { sent: 0, won: 0, lost: 0, winRate: 0, averagePrice: 0, records: [] },
    drafts: [
      { id: 'TEST-SENT', jobId: 'test-sent', title: 'Test sent draft', source: 'test_source', sourceName: 'Test Source', serviceId: 'audit', serviceName: 'AI-readiness / GEO audit', amountEur: 149, price: '€149 EUR', score: 70, url: 'https://example.test/a' },
      { id: 'TEST-WON', jobId: 'test-won', title: 'Test won draft', source: 'test_source', sourceName: 'Test Source', serviceId: 'sheets_apps_script', serviceName: 'Sheets / Apps Script repair', amountEur: 299, price: '€299 EUR', score: 90, url: 'https://example.test/b' }
    ]
  };
  fs.writeFileSync(todayFile, JSON.stringify(fixture, null, 2));
  const cli = path.join(agentDir, 'cli.mjs');
  const args = (id, status, note, now) => [cli, 'mark', id, status, note, '--proposals', todayFile, '--state-dir', stateDir, '--now', now];
  const sent = JSON.parse(execFileSync(process.execPath, args('TEST-SENT', 'sent', 'sent to test client', '2026-12-16T05:00:00.000Z'), { encoding: 'utf8' }));
  assert.equal(sent.marked.status, 'sent');
  assert.equal(sent.marked.at, '2026-12-16T05:00:00.000Z');
  assert.equal(sent.outcomes.sent, 1);
  const won = JSON.parse(execFileSync(process.execPath, args('TEST-WON', 'won', 'test client paid', '2026-12-16T06:00:00.000Z'), { encoding: 'utf8' }));
  assert.equal(won.outcomes.sent, 1);
  assert.equal(won.outcomes.won, 1);
  assert.equal(won.outcomes.lost, 0);
  assert.equal(won.outcomes.winRate, 1);
  assert.equal(won.outcomes.averagePrice, 299);
  assert.ok(won.outcomes.bySource.test_source);
  const updated = JSON.parse(fs.readFileSync(todayFile, 'utf8'));
  assert.equal(updated.outcomes.sent, 1);
  assert.equal(updated.outcomes.won, 1);
  assert.equal(updated.digest.waitingOnMe, 0);
  const lines = fs.readFileSync(path.join(stateDir, 'actions.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].type, 'draft_outcome');
  assert.equal(lines[0].at, '2026-12-16T05:00:00.000Z');
});

test('Stage 4 workflow has a jittered schedule under 6 hours, cache, ledger commit and pages dispatch', () => {
  const wf = fs.readFileSync(path.join(repoRoot, '.github/workflows/freelance-inbox.yml'), 'utf8');
  const cron = wf.match(/cron:\s*"([^"]+)"/);
  assert.ok(cron, 'workflow has a cron schedule');
  const fields = cron[1].split(/\s+/);
  assert.equal(fields[1], '*/4', 'schedule runs every 4 hours or more often');
  assert.match(wf, /RANDOM/, 'workflow uses a random offset');
  assert.match(wf, /actions\/cache@v4/);
  assert.match(wf, /path:\s*freelance\/agent\/state\/live\/cache/);
  assert.match(wf, /data\/proposals\/archive/);
  assert.match(wf, /freelance\/agent\/state\/live\/\*\.jsonl/);
  assert.match(wf, /gh workflow run pages\.yml --ref main/);
  assert.match(wf, /GITHUB_TOKEN:\s*\$\{\{\s*secrets\.GITHUB_TOKEN\s*\}\}/);
  const secretRefs = [...wf.matchAll(/secrets\.[A-Za-z0-9_]+/g)].map((m) => m[0]);
  assert.ok(secretRefs.length >= 1);
  // Stage 10 adds the guided PeoplePerHour session secret; the reply check uses
  // the Gmail app-password secrets already present for SMTP. Banned channels
  // never get a session secret.
  assert.deepEqual([...new Set(secretRefs)].sort(), ['secrets.FREELANCERMAP_COOKIE', 'secrets.GITHUB_TOKEN', 'secrets.GMAIL_APP_PASSWORD', 'secrets.GMAIL_USER', 'secrets.PEOPLEPERHOUR_COOKIE'], 'only the owner session and mail secrets are added');
});
