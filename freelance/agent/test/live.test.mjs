import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SOURCES, LIVE_SOURCE_IDS } from '../config/sources.mjs';
import { PLATFORMS } from '../config/platforms.mjs';
import { Ledger } from '../lib/ledger.mjs';
import { evaluateDraftGate, assertSendAllowed } from '../lib/compliance.mjs';
import { parseBudget, stripHtml, isoDate, freshnessRefusal } from '../lib/live-ingest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'income-engine-live-'));

test('every live source has a request budget, cache TTL, attribution and draft cap', () => {
  assert.ok(LIVE_SOURCE_IDS.length >= 9);
  for (const id of LIVE_SOURCE_IDS) {
    const source = LIVE_SOURCES[id];
    assert.ok(source.name, id);
    assert.ok(source.termsNote && source.termsNote.length > 20, `${id} terms note`);
    assert.ok(source.attribution, `${id} attribution`);
    assert.ok(source.requestBudget.perRun >= 1, `${id} perRun`);
    assert.ok(source.requestBudget.perDay >= source.requestBudget.perRun, `${id} perDay`);
    assert.ok(source.requestBudget.cacheTtlMinutes >= 1, `${id} cache TTL`);
    assert.ok(source.draftCap.daily >= 1 && source.draftCap.weekly >= source.draftCap.daily, `${id} draft cap`);
    const platform = PLATFORMS[id];
    assert.ok(platform, `${id} in PLATFORMS`);
    assert.equal(platform.sourceType, 'public_job_feed');
    assert.equal(platform.manualOnly, id !== 'freelancermap', `${id} manual status`);
    if (id === 'freelancermap') assert.equal(platform.liveChannel, 'freelancermap_logged_in_application_form');
    assert.equal(platform.caps.daily, source.draftCap.daily);
    assert.equal(platform.caps.weekly, source.draftCap.weekly);
  }
  const freelancer = LIVE_SOURCES.freelancer_rss.feeds;
  assert.ok(freelancer.length <= LIVE_SOURCES.freelancer_rss.requestBudget.perRun);
  assert.equal(new Set(freelancer.map((f) => f.id)).size, freelancer.length);
});

test('live platform drafts use the legal rail only where a logged-in send path exists', () => {
  for (const id of LIVE_SOURCE_IDS) {
    const gate = evaluateDraftGate(id);
    assert.equal(gate.allowedDraft, true, id);
    if (id === 'freelancermap') {
      assert.equal(gate.liveSendAllowed, true, id);
      assert.equal(gate.requiresHuman, false, id);
      assert.equal(gate.reason, 'legal_logged_in_send_rail');
      const rail = assertSendAllowed({ platform: id, channel: 'freelancermap_logged_in_application_form' });
      assert.equal(rail.allowed, true, id);
      assert.equal(rail.reason, 'legal_logged_in_application_form');
      const wrong = assertSendAllowed({ platform: id, channel: gate.draftChannel });
      assert.equal(wrong.allowed, false, id);
    } else {
      assert.equal(gate.liveSendAllowed, false, id);
      assert.equal(gate.requiresHuman, true, id);
      assert.equal(gate.reason, 'public_feed_draft_only_human_applies');
      const send = assertSendAllowed({ platform: id, channel: gate.draftChannel, approvals: { human: true } });
      assert.equal(send.allowed, false, id);
      assert.equal(send.reason, 'manual_only_no_automated_send');
    }
  }
});

test('budget, HTML and date parsers handle real feed shapes', () => {
  const cad = parseBudget('$250 - $750 CAD');
  assert.deepEqual(cad, { currency: 'CAD', min: 250, max: 750, basis: 'fixed' });
  const inr = parseBudget('₹12500 - ₹37500 INR');
  assert.equal(inr.currency, 'INR');
  assert.equal(inr.min, 12500);
  assert.equal(inr.max, 37500);
  const hourly = parseBudget('$25 - $50 USD hourly');
  assert.equal(hourly.basis, 'hourly');
  assert.deepEqual(parseBudget(''), {});
  assert.equal(stripHtml('<p>Hello &amp; <b>world</b></p>'), 'Hello & world');
  const epoch = isoDate(1797307200);
  assert.equal(typeof epoch, 'string');
  assert.ok(!Number.isNaN(Date.parse(epoch)));
  const now = '2026-12-16T04:00:00.000Z';
  const source = { maxAgeDays: 30 };
  assert.equal(freshnessRefusal({ publishedAt: '2026-12-10T00:00:00.000Z' }, source, now), null);
  assert.equal(freshnessRefusal({ publishedAt: '2026-10-01T00:00:00.000Z' }, source, now), 'older_than_30_days');
  assert.equal(freshnessRefusal({ publishedAt: '2026-12-10T00:00:00.000Z', expiryAt: '2026-12-15T00:00:00.000Z' }, source, now), 'expired');
  assert.equal(freshnessRefusal({}, source, now), 'missing_published_at');
});

test('ledger deduplicates live jobs by URL, content hash and title', () => {
  const ledger = new Ledger(tempDir());
  const now = '2026-12-16T04:00:00.000Z';
  const base = {
    platform: 'remotive', title: 'AI readiness audit for our site', company: 'Acme',
    description: 'We need a measured audit of our public pages, robots.txt and llms.txt for AI crawlers.', url: 'https://remotive.example/jobs/audit-1'
  };
  const first = ledger.recordJobSeen(base, { now, source: 'remotive' });
  assert.equal(first.duplicate, false);

  const byUrl = ledger.recordJobSeen({ ...base, description: 'A different description for the same URL.', title: 'Another title' }, { now });
  assert.equal(byUrl.duplicate, true);
  assert.equal(byUrl.reason, 'url_already_seen');

  const byContent = ledger.recordJobSeen({ ...base, url: 'https://remotive.example/jobs/audit-1-copy' }, { now });
  assert.equal(byContent.duplicate, true);
  assert.equal(byContent.reason, 'content_hash_already_seen');

  const byTitle = ledger.recordJobSeen({ ...base, url: 'https://remotive.example/jobs/audit-1-second', description: 'Completely different wording of the brief, with extra detail about pages and sitemaps.' }, { now });
  assert.equal(byTitle.duplicate, true);
  assert.equal(byTitle.reason, 'title_already_seen');

  const fresh = ledger.recordJobSeen({ ...base, url: 'https://remotive.example/jobs/audit-2', title: 'Structured data setup', description: 'We need JSON-LD for our organisation, services and FAQ pages.' }, { now });
  assert.equal(fresh.duplicate, false);
  assert.equal(ledger.jobs().length, 2);
});

test('committed today.json has drafts, per-source counts and the autonomous send rail state', () => {
  const file = path.resolve(here, '../../../data/proposals/today.json');
  assert.ok(fs.existsSync(file), 'run run-live.mjs first');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(data.schema, 'income-engine/proposals-v1');
  assert.equal(data.state, 'autonomous_send_rail');
  assert.ok(Number.isFinite(data.totals.newJobs) && data.totals.newJobs >= 0, `fresh jobs ${data.totals.newJobs}`);
  assert.ok(Number.isFinite(data.totals.freshTarget), 'fresh target is recorded');
  assert.equal(data.totals.sources, LIVE_SOURCE_IDS.length);
  assert.equal(data.sources.length, LIVE_SOURCE_IDS.length);
  assert.equal(data.drafts.length, data.totals.drafts);
  assert.ok(data.drafts.length >= 0);
  assert.ok(data.refusalReasons && Object.keys(data.refusalReasons).length > 0);
  assert.ok(data.digest && Array.isArray(data.digest.sourceTable), 'digest carries the per-source yield table');
  assert.equal(data.digest.sourceTable.length, LIVE_SOURCE_IDS.length);
  for (const row of data.sources) {
    assert.ok(['active', 'dead', 'dropped'].includes(row.status), `${row.id} health status`);
    assert.ok('lastFetchAt' in row && 'runs' in row && 'consecutiveEmptyRuns' in row, `${row.id} health fields`);
  }
  // Older committed files may predate the refusal breakdown; the next live run writes it.
  if (data.refusals) {
    assert.ok(Array.isArray(data.refusals.codes), 'refusal breakdown is in today.json');
    assert.ok(data.refusals.codes.every((row) => Number.isFinite(row.count)), 'refusal counts are numbers');
  }
  const sumSeen = data.sources.reduce((sum, s) => sum + s.seen, 0);
  const sumDrafts = data.sources.reduce((sum, s) => sum + s.drafts, 0);
  assert.equal(data.totals.seen, sumSeen);
  assert.equal(data.totals.drafts, sumDrafts);
  for (const draft of data.drafts) {
    assert.ok(draft.source && draft.sourceName);
    assert.ok(draft.title && draft.url);
    assert.ok(draft.price && draft.proposal.length > 70);
    if (draft.id === 'D05') {
      // D05 was sent and confirmed by the platform in Stage 9; its proposal and
      // original draft fields are locked and never rewritten.
      assert.equal(draft.proposal, readJson('freelance/sent/2026-12-16-D05.json').exactText);
    } else {
      assert.ok(['draft_you_send', 'ready_for_autonomous_send', 'manual_send_required'].includes(draft.state), `${draft.id} state`);
    }
    assert.ok(draft.proposal.includes(draft.price));
    assert.ok(draft.language === 'en' || draft.language === 'de', `${draft.title} has a language`);
    assert.ok(draft.sendPack && draft.sendPack.includes(draft.proposal) && draft.sendPack.includes(draft.url) && draft.sendPack.includes(draft.price), `${draft.title} has a send-ready pack`);
    assert.equal((draft.proposal.match(/\?/g) || []).length, 1, `${draft.title} asks one question`);
    assert.ok(draft.proposal.includes(draft.quote), `${draft.title} quotes the client`);
  }
});
