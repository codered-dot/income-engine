import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SOURCES, LIVE_SOURCE_IDS, UNAVAILABLE_SOURCES, REFUSED_SOURCES } from '../config/sources.mjs';
import { PAYMENT_LINE_DE, PAYMENT_LINE_EN } from '../config/payments.mjs';
import { SERVICES, SERVICE_IDS } from '../config/services.mjs';
import { PARSERS, parsePeoplePerHourDetail, freshnessRefusal } from '../lib/live-ingest.mjs';
import { scoreJob, detectLanguage } from '../lib/scorer.mjs';
import { priceJob } from '../lib/pricer.mjs';
import { generateProposal, checkProposal, extractQuote } from '../lib/proposal.mjs';
import {
  emptySourceHealth, recordSourceRun, sourceHealthStatus, loadSourceHealth, saveSourceHealth, isSourceDead
} from '../lib/source-health.mjs';
import { buildDigest } from '../lib/digest.mjs';
import { buildRefusalBreakdown } from '../lib/refusals.mjs';
import { renderInboxHtml } from '../../../migrate/lib/inbox.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const raw = (body, label = 'test', url = 'https://example.test/feed') => ({
  body, label, url, status: 200, fetchedAt: '2026-12-16T06:00:00.000Z'
});

test('Stage 6 required real sources are configured with public feeds and more Freelancer categories', () => {
  const required = [
    'freelancermap', 'weworkremotely', 'himalayas', 'jobicy', 'remoteok',
    'peopleperhour_public', 'twine', 'contra_public', 'freelancer_rss'
  ];
  for (const id of required) {
    assert.ok(LIVE_SOURCES[id], `${id} is configured`);
    assert.ok(LIVE_SOURCES[id].termsNote && LIVE_SOURCES[id].termsNote.length > 30, `${id} terms note`);
    assert.ok(LIVE_SOURCES[id].attribution, `${id} attribution`);
    assert.ok(LIVE_SOURCES[id].requestBudget.perRun >= 1, `${id} budget`);
  }
  assert.equal(LIVE_SOURCE_IDS.length, 13);
  assert.equal(LIVE_SOURCES.arbeitnow, undefined, 'Arbeitnow is a job board and is refused');
  assert.ok(REFUSED_SOURCES.some((s) => s.id === 'arbeitnow' && /job board/i.test(s.reason)), 'Arbeitnow refusal is recorded');
  const feeds = LIVE_SOURCES.freelancer_rss.feeds;
  assert.ok(feeds.length > 20, 'Freelancer.com has more categories than Stage 5');
  assert.equal(new Set(feeds.map((f) => f.id)).size, feeds.length, 'feed ids are unique');
  assert.ok(feeds.length <= LIVE_SOURCES.freelancer_rss.requestBudget.perRun);
  for (const id of ['excel', 'wordpress', 'copywriting', 'video-production', 'landing-pages', 'email-marketing']) {
    assert.ok(feeds.some((f) => f.id === id && f.url.includes(`job_${id}.xml`)), `Freelancer feed ${id}`);
  }
  assert.equal(LIVE_SOURCES.upwork, undefined, 'Upwork is not added without a login-free feed');
  const upwork = UNAVAILABLE_SOURCES.find((s) => s.id === 'upwork');
  assert.ok(upwork && /no login-free/i.test(upwork.reason) && /403|rss/i.test(upwork.reason));
  assert.equal(LIVE_SOURCES.twine.pages >= 2, true, 'Twine reads more than the first listing page');
});

test('Stage 6 parsers read real freelancermap, Twine, Arbeitnow and Contra shapes', () => {
  const fcmHtml = `<html><script type="application/json" class="js-react-on-rails-component" data-component-name="ProjectSearch">${JSON.stringify({
    initialResults: [
      { id: 1, slug: 'technische-seo-projekt', title: 'Technische SEO Reparatur', description: '<div><p>Wir suchen Unterstützung bei der technischen SEO. Die Seiten sind nicht indexiert und die Indexierung macht Probleme.</p></div>', created: '2026-12-16T07:00:00+01:00', company: 'Test GmbH', budget: null, projectContractType: { type: 'contracting', remoteInPercent: 100 }, subCategories: [] },
      { id: 2, slug: 'anue-projekt', title: 'Entwickler', description: '<p>Fest angestellt bei unserem Kunden im Rahmen der Arbeitnehmerüberlassung.</p>', created: '2026-12-16T06:00:00+01:00', company: 'Recruiting GmbH', budget: null, projectContractType: { type: 'employee_leasing', remoteInPercent: 0 }, subCategories: [] }
    ]
  })}</script></html>`;
  const fcmJobs = PARSERS.freelancermap([raw(fcmHtml)], LIVE_SOURCES.freelancermap);
  assert.equal(fcmJobs.length, 2);
  assert.equal(fcmJobs[0].url, 'https://www.freelancermap.de/projekt/technische-seo-projekt');
  assert.equal(fcmJobs[0].platform, 'freelancermap');
  assert.equal(fcmJobs[0].publishedAt, '2026-12-16T06:00:00.000Z');
  assert.match(fcmJobs[0].description, /technischen SEO/);
  assert.ok(fcmJobs[1].skills.includes('Arbeitnehmerüberlassung'));

  const twineData = { jobs: [
    { id: 168218, text: '[Urgent] Video Editor for Violin Performance Videos', budget: -1, timestamp: '2026-12-15T18:26:31+00:00', remote: true, role: 'Video Editor', spec: 'Edit approximately one-minute videos featuring Western violin performances. The work can be completed remotely.', links: { main: 'https://www.twine.net/projects/test-violin' } },
    { id: 99, text: 'Landing page designer', budget: 300000, timestamp: '2026-12-15T10:00:00+00:00', remote: false, role: 'Web Designer', spec: 'Build a clean landing page layout for a small website project.', links: { main: 'https://www.twine.net/projects/test-landing' } }
  ] };
  const twineJobs = PARSERS.twine([raw(`<html><script>window.__data = ${JSON.stringify(twineData)};</script></html>`)], LIVE_SOURCES.twine);
  assert.equal(twineJobs.length, 2);
  assert.equal(twineJobs.find((j) => j.ref === '168218').budget.currency, undefined);
  assert.deepEqual(twineJobs.find((j) => j.ref === '99').budget, { currency: 'USD', min: 3000, max: 3000, basis: 'fixed' });
  assert.ok(twineJobs.find((j) => j.ref === '168218').skills.includes('remote'));

  const arbeitnowData = { data: [{ slug: 'a', company_name: 'Acme', title: 'Werkstudent Marketing', description: '<p>Support the marketing team with campaigns and reports.</p>', remote: true, url: 'https://www.arbeitnow.com/jobs/a', tags: ['Marketing'], job_types: ['Full Time'], location: 'Berlin', created_at: 1797307200 }] };
  const arbeitnowJobs = PARSERS.arbeitnow([raw(JSON.stringify(arbeitnowData))], { id: 'arbeitnow', name: 'Arbeitnow', attribution: 'Arbeitnow', termsNote: 'Refused job board; parser kept only to audit rejected rows.' });
  assert.equal(arbeitnowJobs.length, 1);
  assert.ok(arbeitnowJobs[0].skills.includes('Full Time'));
  assert.equal(arbeitnowJobs[0].publishedAt, '2026-12-15T04:00:00.000Z');

  const contraContext = { publicAppConfiguration: { relayRecordMap: {
    jobref: { __typename: 'Job', status: 'CLOSED' },
    posting: { __typename: 'JobPosting', id: 'p1', analyticsId: 4449636, title: 'Webflow Dev for MVP Build', slug: 'test-webflow-dev', approvedAt: '2025-06-13T22:07:55.438Z', job: { __ref: 'jobref' } }
  } } };
  const contraHtml = `<script id="vike_pageContext" type="application/json">${JSON.stringify(contraContext)}</script>`;
  const contraJobs = PARSERS.contra([raw(contraHtml)], LIVE_SOURCES.contra_public);
  assert.equal(contraJobs.length, 1);
  assert.equal(contraJobs[0].closed, true);
  assert.equal(contraJobs[0].url, 'https://contra.com/jobs/test-webflow-dev');
  assert.equal(freshnessRefusal(contraJobs[0], LIVE_SOURCES.contra_public, '2026-12-16T06:00:00.000Z'), 'job_closed');
});

test('Stage 6 PeoplePerHour feed and detail parser confirm the budget and build a real draft', () => {
  const feedXml = `<rss><channel><item>
    <title><![CDATA[Create software to bill calls from monthly call data records]]></title>
    <description><![CDATA[We want to use a rate sheet of destination rates for example Spain dial code 349 @ £0.04 per 60 seconds to calculate the cost of individual calls made by extension users.]]></description>
    <link>https://www.peopleperhour.com/freelance-jobs/create-software-to-bill-calls-from-monthly-call-data-records-4534874</link>
    <pubDate>Tue, 15 Dec 2026 04:42:27 +0000</pubDate>
  </item></channel></rss>`;
  const jobs = PARSERS.peopleperhour([raw(feedXml, 'feed')], LIVE_SOURCES.peopleperhour_public);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].ref, '4534874');
  assert.equal(jobs[0].budgetUnconfirmed, true);
  assert.equal(scoreJob(jobs[0]).status, 'rejected');
  assert.ok(scoreJob(jobs[0]).reasons.includes('budget not confirmed on detail page'));
  assert.equal(priceJob(jobs[0], 'node_script').reason, 'budget_not_confirmed');

  const md = `Title: Create software to bill calls from monthly call data records

URL Source: https://www.peopleperhour.com/freelance-jobs/x-4534874

Final URL: https://www.peopleperhour.com/freelance-jobs/technology-programming/databases/create-software-to-bill-calls-from-monthly-call-data-records-4534874

# Create software to bill calls from monthly call data records

Fixed Price

£176(approx. $226)

### Description

**Experience Level:** Entry

 We want to use a rate sheet of destination rates for example Spain dial code 349 @ £0.04 per 60 seconds to calculate the cost of individual calls made by extension users, the individual call records will include the extension number and call duration

![Image 79: Chris S.]
`;
  parsePeoplePerHourDetail(md, jobs[0]);
  assert.equal(jobs[0].budgetUnconfirmed, false);
  assert.deepEqual(jobs[0].budget, { currency: 'GBP', min: 176, max: 176, basis: 'fixed' });
  assert.match(jobs[0].description, /^We want to use a rate sheet/);
  assert.match(jobs[0].url, /technology-programming\/databases\/create-software-to-bill-calls/);
  const score = scoreJob(jobs[0]);
  assert.equal(score.status, 'eligible', score.reasons.join('; '));
  assert.equal(score.serviceId, 'node_script');
  const price = priceJob(jobs[0], 'node_script');
  assert.equal(price.refused, false);
  assert.equal(price.formatted, '£130 GBP');
  jobs[0].quote = extractQuote(jobs[0], SERVICES.node_script);
  const text = generateProposal(jobs[0], 'node_script', price);
  const check = checkProposal(text, jobs[0], price);
  assert.equal(check.ok, true, check.errors.join('; '));
  assert.ok(text.includes('rate sheet'));
  assert.ok(text.includes(jobs[0].quote));
  assert.ok(text.includes(price.formatted));
  assert.equal((text.match(/\?/g) || []).length, 1);
});

test('Stage 6 Twine video job scores at the threshold and stays English', () => {
  const job = {
    source: 'twine', platform: 'twine', sourceName: 'Twine public listings',
    title: '[Urgent] Video Editor for Violin Performance Videos',
    company: null, url: 'https://www.twine.net/projects/test-violin',
    description: 'Edit approximately one-minute videos featuring Western violin performances. The work can be completed remotely. There is potential for an ongoing collaboration if the initial project goes well. Budget range: Simple project',
    skills: ['Video Editor', 'remote'], budget: {}, budgetUnconfirmed: false,
    publishedAt: '2026-12-15T18:26:31.000Z'
  };
  const score = scoreJob(job);
  assert.equal(score.status, 'eligible', score.reasons.join('; '));
  assert.equal(score.serviceId, 'video');
  assert.equal(score.language, 'en');
  const price = priceJob(job, 'video');
  assert.equal(price.refused, false);
  job.quote = extractQuote(job, SERVICES.video);
  const text = generateProposal(job, 'video', price);
  assert.equal(checkProposal(text, job, price).ok, true);
  assert.match(text, /^You wrote:/);

  const finalCut = { ...job, title: 'Cinematic YouTube Mini-Documentary Video Editor', url: 'https://www.twine.net/projects/test-doc', description: 'I am looking for a video editor to produce cinematic YouTube mini-documentaries. I provide organized footage, transcripts and editing briefs. Final Cut Pro is strongly preferred.' };
  assert.equal(scoreJob(finalCut).status, 'rejected', 'Final Cut Pro preference is not a fit for our ffmpeg pipeline');

  const doc = { ...job, title: 'Story of a minister documentary', url: 'https://www.twine.net/projects/test-story', description: 'EXPERIENCED DOCUMENTARY EDITOR & CREATIVE STORYTELLER. I am looking for an experienced documentary filmmaker who is more than an editor. This is a 20-25 minute documentary with a fixed payment of $1,000.', budget: { currency: 'USD', min: 1000, max: 1000, basis: 'fixed' } };
  assert.equal(scoreJob(doc).status, 'rejected');
  assert.ok(scoreJob(doc).hardFlags.includes('out_of_scope_creative_video'));
});

test('Stage 6 source health marks dead after 24 hours and drops after two runs with nothing usable', () => {
  const health = emptySourceHealth('2026-12-16T06:00:00.000Z');
  const first = recordSourceRun({ health, sourceId: 'a', nowIso: '2026-12-16T06:00:00.000Z', rawItems: 5, jobsSeen: 5, usable: 0, errors: [] });
  assert.equal(first.dropped, false);
  assert.equal(first.dead, false);
  assert.equal(first.consecutiveEmptyRuns, 1);
  assert.equal(first.lastFetchAt, '2026-12-16T06:00:00.000Z');
  assert.equal(sourceHealthStatus(first), 'active');
  const second = recordSourceRun({ health, sourceId: 'a', nowIso: '2026-12-16T06:05:00.000Z', rawItems: 5, jobsSeen: 5, usable: 0, errors: [] });
  assert.equal(second.dropped, true);
  assert.match(second.dropReason, /2 runs with no usable job/);
  assert.equal(second.dead, false);
  assert.equal(sourceHealthStatus(second), 'dropped');

  const healthy = recordSourceRun({ health, sourceId: 'b', nowIso: '2026-12-16T06:00:00.000Z', rawItems: 2, jobsSeen: 2, usable: 1, errors: [] });
  assert.equal(healthy.consecutiveEmptyRuns, 0);
  recordSourceRun({ health, sourceId: 'b', nowIso: '2026-12-16T06:10:00.000Z', rawItems: 2, jobsSeen: 2, usable: 0, errors: [] });
  const revived = recordSourceRun({ health, sourceId: 'b', nowIso: '2026-12-16T06:20:00.000Z', rawItems: 2, jobsSeen: 2, usable: 1, errors: [] });
  assert.equal(revived.dropped, false);
  assert.equal(revived.consecutiveEmptyRuns, 0);

  const old = recordSourceRun({ health, sourceId: 'old', nowIso: '2026-12-16T06:00:00.000Z', rawItems: 1, jobsSeen: 1, usable: 1, errors: [] });
  assert.equal(old.lastJobAt, '2026-12-16T06:00:00.000Z');
  assert.equal(isSourceDead({ ...old, lastJobAt: '2026-12-16T06:00:00.000Z' }, '2026-12-17T07:00:00.000Z'), true);
  const dead = recordSourceRun({ health, sourceId: 'old', nowIso: '2026-12-17T07:00:00.000Z', rawItems: 0, jobsSeen: 0, usable: 0, errors: ['timeout'] });
  assert.equal(dead.dead, true);
  assert.equal(dead.dropped, false);
  assert.equal(sourceHealthStatus(dead), 'dead');
  const dropped = recordSourceRun({ health, sourceId: 'old', nowIso: '2026-12-17T07:05:00.000Z', rawItems: 0, jobsSeen: 0, usable: 0, errors: [] });
  assert.equal(dropped.dead, false);
  assert.equal(dropped.dropped, true);
  assert.equal(sourceHealthStatus(dropped), 'dropped');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'income-engine-health-'));
  saveSourceHealth(dir, health, '2026-12-17T07:05:00.000Z');
  const loaded = loadSourceHealth(dir, '2026-12-17T07:06:00.000Z');
  assert.equal(loaded.sources.a.dropped, true);
  assert.equal(loaded.sources.old.status, undefined);
  assert.equal(loaded.sources.b.runs, 3);
});

test('Stage 6 German jobs get native German drafts with the same quote, price and one-question rules', () => {
  const deJob = {
    platform: 'freelancer_rss', title: 'Technische SEO für unsere Website', url: 'https://example.test/job-de',
    description: 'Wir suchen Unterstützung bei der technischen SEO. Unsere Seiten sind bei Google nicht indexiert und die Indexierung macht Probleme. Bitte senden Sie uns ein Angebot mit einer klaren Fixliste für die wichtigsten Seiten.',
    budget: { currency: 'EUR', min: 500, max: 500, basis: 'fixed' }, skills: ['SEO']
  };
  assert.equal(detectLanguage(deJob), 'de');
  const score = scoreJob(deJob);
  assert.equal(score.language, 'de');
  assert.equal(score.status, 'eligible', score.reasons.join('; '));
  assert.equal(score.serviceId, 'technical_seo');
  const price = priceJob(deJob, 'technical_seo');
  assert.equal(price.refused, false);
  deJob.quote = extractQuote(deJob, SERVICES.technical_seo);
  const text = generateProposal(deJob, 'technical_seo', price);
  const check = checkProposal(text, deJob, price);
  assert.equal(check.ok, true, check.errors.join('; '));
  assert.match(text, /^Sie schrieben:/);
  assert.match(text, /\b(?:Ich|ich)\b/);
  assert.ok(text.includes(deJob.quote));
  assert.ok(text.includes(price.formatted));
  assert.equal((text.match(/\?/g) || []).length, 1);
  assert.ok(text.includes(price.upsellDe));
  assert.ok(text.trim().endsWith(PAYMENT_LINE_DE));

  const enJob = {
    platform: 'freelancer_rss', title: 'Technical SEO fix list for our website', url: 'https://example.test/job-en',
    description: 'We need help with technical SEO. Our pages are not indexed and indexation issues are blocking the launch. Please send a fix list for the affected URLs.',
    budget: { currency: 'USD', min: 300, max: 300, basis: 'fixed' }, skills: ['SEO']
  };
  assert.equal(detectLanguage(enJob), 'en');
  const enScore = scoreJob(enJob);
  assert.equal(enScore.language, 'en');
  enJob.quote = extractQuote(enJob, SERVICES.technical_seo);
  const enPrice = priceJob(enJob, 'technical_seo');
  const enText = generateProposal(enJob, 'technical_seo', enPrice);
  assert.match(enText, /^You wrote:/);
  assert.equal(checkProposal(enText, enJob, enPrice).ok, true);

  const germanGeneric = 'Ich hoffe, diese Nachricht findet Sie gut. Ich bin der perfekte Kandidat für dieses Projekt und biete eine maßgeschneiderte Lösung. Sie schrieben: "' + deJob.quote + '". Festpreis: ' + price.formatted + ', Lieferung in 2 Werktagen. Mehr auf https://example.test/proof. Passt das?';
  const genericCheck = checkProposal(germanGeneric, deJob, price);
  assert.equal(genericCheck.ok, false);
  assert.ok(genericCheck.errors.join(' ').includes('generic filler'));
});

test('every service has a German handler that passes the checker at or above its floor', () => {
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
    assert.ok(check.wordCount >= 70 && check.wordCount <= 240, `${id} words ${check.wordCount}`);
    assert.match(text, /^Sie schrieben:/, id);
    assert.ok(text.includes(job.quote), id);
    assert.ok(text.includes(price.formatted), id);
    assert.equal((text.match(/\?/g) || []).length, 1, id);
    assert.ok(text.includes(price.upsellDe), id);
    assert.ok(text.trim().endsWith(PAYMENT_LINE_DE), id);
    assert.ok(price.amountEur >= SERVICES[id].floor, id);
  }
});

test('every delivery playbook includes German floor prices that match the service config', () => {
  const playbooks = Object.entries(SERVICES).filter(([, service]) => service.playbook);
  assert.ok(playbooks.length >= 13);
  for (const [id, service] of playbooks) {
    const file = path.join(repoRoot, service.playbook);
    assert.ok(fs.existsSync(file), `${id} playbook exists`);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.includes('Preisuntergrenze (Deutsch)'), `${id} has a German floor section`);
    assert.ok(text.includes(`${service.floor} €`), `${id} German floor is ${service.floor} €`);
    assert.ok(/EUR\/USD 1:1/.test(text), `${id} states the EUR/USD 1:1 rule`);
  }
});

test('digest and inbox show the per-source yield table, dropped/dead notes and a send-ready pack', () => {
  const sourceRows = [
    { id: 'freelancer_rss', name: 'Freelancer.com public RSS', status: 'active', seen: 100, fresh: 20, eligible: 4, drafts: 2, refused: 96,
      refusedByCode: { fit_reject: 80, below_floor: 4, too_old: 2, closed: 0, duplicate: 10, cap: 0, other: 0 }, lastFetchAt: '2026-12-16T06:00:00.000Z', lastJobAt: '2026-12-16T06:00:00.000Z' },
    { id: 'twine', name: 'Twine public listings', status: 'active', seen: 10, fresh: 3, eligible: 1, drafts: 1, refused: 9,
      refusedByCode: { fit_reject: 8, below_floor: 0, too_old: 0, closed: 0, duplicate: 1, cap: 0, other: 0 }, lastFetchAt: '2026-12-16T06:00:00.000Z', lastJobAt: '2026-12-16T06:00:00.000Z' },
    { id: 'contra_public', name: 'Contra public listings', status: 'dropped', dropped: true, seen: 10, fresh: 0, eligible: 0, drafts: 0, refused: 10,
      refusedByCode: { fit_reject: 0, below_floor: 0, too_old: 0, closed: 10, duplicate: 0, cap: 0, other: 0 }, lastFetchAt: '2026-12-16T06:00:00.000Z', dropReason: '2 runs with no usable job (2 runs checked)', droppedAt: '2026-12-16T06:00:00.000Z' },
    { id: 'sleeper', name: 'Sleeper source', status: 'dead', dead: true, seen: 0, fresh: 0, eligible: 0, drafts: 0, refused: 0,
      refusedByCode: {}, lastFetchAt: '2026-12-14T05:00:00.000Z', lastJobAt: '2026-12-14T05:00:00.000Z' }
  ];
  const unavailable = [{ id: 'upwork', name: 'Upwork', reason: 'No login-free public job feed: RSS retired; 403 Cloudflare.' }];
  const breakdown = buildRefusalBreakdown({
    generatedAt: '2026-12-16T06:00:00.000Z', date: '2026-12-16',
    totals: { seen: 120, eligible: 5, drafts: 3, refused: 115, duplicatesWithinSource: 0 },
    sourceRows, fitSubReasons: { 'low fit score (below 65)': 88 }, unavailableSources: unavailable
  });
  assert.equal(breakdown.droppedSources.length, 1);
  assert.equal(breakdown.droppedSources[0].id, 'contra_public');
  assert.equal(breakdown.deadSources.length, 1);
  assert.equal(breakdown.deadSources[0].id, 'sleeper');
  assert.equal(breakdown.unavailableSources[0].id, 'upwork');
  assert.equal(breakdown.unusableSources.find((s) => s.id === 'contra_public').dropped, true);
  assert.match(breakdown.unusableSources.find((s) => s.id === 'contra_public').detail, /nothing usable/);

  const drafts = [
    {
      id: 'D01', rank: 1, jobId: 'job_en', source: 'freelancer_rss', sourceName: 'Freelancer.com public RSS',
      title: 'Technical SEO fix', url: 'https://example.test/job-en', score: 88, serviceId: 'technical_seo',
      serviceName: 'Technical SEO fix list', price: '€149 EUR', amountEur: 149, delivery: '2 days', language: 'en',
      proposal: 'You wrote: "Our pages are not indexed." Fixed price: €149 EUR, delivery in 2 days. Proof: https://example.test/proof. Can you send the URLs?',
      state: 'draft_you_send', liveSendAllowed: false, requiresHuman: true
    },
    {
      id: 'D02', rank: 2, jobId: 'job_de', source: 'freelancer_rss', sourceName: 'Freelancer.com public RSS',
      title: 'Technische SEO Reparatur', url: 'https://example.test/job-de', score: 84, serviceId: 'technical_seo',
      serviceName: 'Technical SEO fix list', price: '€149 EUR', amountEur: 149, delivery: '2 days', language: 'de',
      proposal: 'Sie schrieben: "Unsere Seiten sind nicht indexiert." Festpreis: €149 EUR, Lieferung in 2 Werktagen. Nachweis: https://example.test/proof. Können Sie die URLs senden?',
      state: 'draft_you_send', liveSendAllowed: false, requiresHuman: true
    }
  ];
  const digest = buildDigest({
    generatedAt: '2026-12-16T06:00:00.000Z', totals: { seen: 120, newJobs: 23 }, drafts, outcomeMarks: [],
    refusalBreakdown: breakdown, sourceRows, unavailableSources: unavailable
  });
  assert.equal(digest.sourceTable.length, 4);
  assert.equal(digest.sourceTable[0].fresh, 20);
  assert.equal(digest.sourceTable[0].drafted, 2);
  assert.equal(digest.sourceTable[0].lastFetchAt, '2026-12-16T06:00:00.000Z');
  assert.equal(digest.droppedSources[0].id, 'contra_public');
  assert.equal(digest.deadSources[0].id, 'sleeper');
  assert.equal(digest.unavailableSources[0].id, 'upwork');
  assert.equal(digest.refusals.droppedSources.length, 1);

  const html = renderInboxHtml({
    schema: 'income-engine/proposals-v1', generatedAt: '2026-12-16T06:00:00.000Z', state: 'draft_you_send',
    totals: { seen: 120, newJobs: 23, drafts: 2, refused: 115, sources: 4 },
    digest, sources: sourceRows, drafts, unavailableSources: unavailable
  });
  assert.ok(html.includes('Source yield'), 'inbox has the per-source yield table');
  assert.ok(html.includes('Dropped sources'), 'inbox names dropped sources');
  assert.ok(html.includes('Contra public listings'), 'dropped source is named');
  assert.ok(html.includes('Dead sources'), 'inbox names dead sources');
  assert.ok(html.includes('Sleeper source'), 'dead source is named');
  assert.ok(html.includes('Not added (no login-free feed)'));
  assert.ok(html.includes('Upwork'));
  assert.ok(html.includes('Last successful fetch'));
  assert.ok(html.includes('Refused by code'));
  assert.ok(html.includes('2026-12-16T06:00:00.000Z'));
  assert.ok(html.includes('Copy send-ready pack'), 'inbox has a copy button for the send-ready pack');
  assert.ok(html.includes('SEND-READY PACK'));
  assert.ok(html.includes('URL: https://example.test/job-de'));
  assert.ok(html.includes('Price: €149 EUR'));
  assert.ok(html.includes('Platform: Freelancer.com public RSS'));
  assert.ok(html.includes(drafts[0].proposal.replace(/"/g, '&quot;')));
  assert.ok(html.includes(drafts[1].proposal.replace(/"/g, '&quot;')));
  assert.ok(html.includes('German (DE)'));
  assert.doesNotMatch(html, /method="post"/i);
  assert.doesNotMatch(html, /send proposal/i);
});
