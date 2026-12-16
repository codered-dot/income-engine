import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SERVICES, SERVICE_IDS } from '../config/services.mjs';
import { LIVE_SOURCES, LIVE_SOURCE_IDS, UNAVAILABLE_SOURCES } from '../config/sources.mjs';
import { PAYMENT_LINE_EN } from '../config/payments.mjs';
import { priceJob, formatMoney, convertToEur } from '../lib/pricer.mjs';
import { generateProposal, checkProposal, PRESSURE_PATTERNS } from '../lib/proposal.mjs';
import { OUTCOME_STATUSES, outcomeSummary } from '../lib/outcomes.mjs';
import { buildDigest } from '../lib/digest.mjs';
import { PARSERS, parseFreelancermapDetail, sourceHeaders, hasSourceSession } from '../lib/live-ingest.mjs';
import { renderInboxHtml } from '../../../migrate/lib/inbox.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentDir = path.resolve(here, '..');
const repoRoot = path.resolve(agentDir, '../..');
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'income-engine-stage7-'));

test('Stage 7: every service has small, middle and high tiers with scope, time and a playbook', () => {
  assert.equal(SERVICE_IDS.length, 13);
  for (const id of SERVICE_IDS) {
    const service = SERVICES[id];
    assert.equal(service.tiers.length, 3, `${id} has three tiers`);
    assert.deepEqual(service.tiers.map((t) => t.id), ['small', 'middle', 'high'], id);
    const [small, middle, high] = service.tiers;
    assert.equal(small.price, service.floor, `${id} small is the floor`);
    assert.equal(high.price, 499, `${id} high is 499`);
    assert.ok(middle.price >= 299 && middle.price <= 399, `${id} middle around 299`);
    for (const tier of service.tiers) {
      assert.ok(tier.scope && tier.scope.length >= 60, `${id} ${tier.id} scope`);
      assert.ok(tier.deliveryDays >= 1, `${id} ${tier.id} delivery days`);
      assert.ok(tier.upsellEn && tier.upsellEn.includes('next tier'), `${id} ${tier.id} English upsell`);
      assert.ok(tier.upsellDe && tier.upsellDe.includes('nächste Stufe'), `${id} ${tier.id} German upsell`);
    }
    const file = path.join(repoRoot, service.playbook);
    assert.ok(fs.existsSync(file), `${id} playbook exists`);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.includes('## Three tiers (scope, steps, time)'), `${id} playbook has three tiers`);
    assert.ok(text.includes('**Scope:**') && text.includes('**Steps:**') && text.includes('**Time:**'), `${id} tier scope/steps/time`);
    assert.ok(text.includes('Preisuntergrenze (Deutsch)'), `${id} German floor section`);
  }
});

test('Stage 7: pricer picks the highest tier the stated budget supports and never exceeds it', () => {
  const base = { platform: 'freelancer', title: 'SEO audit', description: 'We need a technical SEO audit for our site.', skills: ['SEO'] };
  const unknown = priceJob({ ...base, budget: {} }, 'audit');
  assert.equal(unknown.refused, false);
  assert.equal(unknown.tier, 'small');
  assert.equal(unknown.amountEur, 149);
  assert.ok(unknown.notes.includes('budget_not_stated'));

  const germanConsulting = priceJob({
    platform: 'arbeitnow', title: 'GEO & AI Search Consultant (f/m/d) deutschsprachig',
    description: 'Du entwickelst und setzt GEO-Strategien um und begleitest Kunden mit monatlichem Reporting und Monitoring. Diese Position ist auf 23 Monate befristet.',
    budget: {}
  }, 'audit');
  assert.equal(germanConsulting.refused, false);
  assert.equal(germanConsulting.currency, 'EUR');
  assert.equal(germanConsulting.tier, 'middle');
  assert.equal(germanConsulting.formatted, '€299 EUR');
  assert.ok(germanConsulting.notes.includes('budget_not_stated_scope_middle'));

  const small = priceJob({ ...base, budget: { currency: 'USD', min: 100, max: 200, basis: 'fixed' } }, 'audit');
  assert.equal(small.tier, 'small');
  assert.ok(small.amountEur <= 200);

  const middle = priceJob({ ...base, budget: { currency: 'USD', min: 300, max: 350, basis: 'fixed' } }, 'audit');
  assert.equal(middle.tier, 'middle');
  assert.equal(middle.amountEur, 299);
  assert.ok(middle.amountEur <= 350);

  const high = priceJob({ ...base, budget: { currency: 'USD', min: 500, max: 1000, basis: 'fixed' } }, 'audit');
  assert.equal(high.tier, 'high');
  assert.equal(high.amountEur, 499);
  assert.ok(high.amountEur <= 1000);

  const tooLow = priceJob({ ...base, budget: { currency: 'USD', min: 50, max: 100, basis: 'fixed' } }, 'audit');
  assert.equal(tooLow.refused, true);
  assert.equal(tooLow.reason, 'below_floor');
  assert.equal(tooLow.budgetMaxEur, 100);

  assert.equal(priceJob({ ...base, budget: { currency: 'XYZ', min: 500, max: 500, basis: 'fixed' } }, 'audit').reason, 'unsupported_currency');
});

test('Stage 7: quotes use listing currency, human rounding and store the euro value', () => {
  const pph = priceJob({ platform: 'peopleperhour', title: 'Node script', description: 'Build a small Node script.', budget: { currency: 'GBP', min: 150, max: 176, basis: 'fixed' } }, 'node_script');
  assert.equal(pph.currency, 'GBP');
  assert.equal(pph.tier, 'small');
  assert.equal(pph.formatted, '£130 GBP');
  assert.equal(pph.amountLocal, 130);
  assert.equal(pph.amountEur, 149.5);

  const fcm = priceJob({ platform: 'freelancermap', title: 'Technische SEO', description: 'Wir suchen Hilfe bei der technischen SEO für unsere Website.', budget: { currency: 'EUR', min: 300, max: 350, basis: 'fixed' } }, 'technical_seo');
  assert.equal(fcm.currency, 'EUR');
  assert.equal(fcm.tier, 'middle');
  assert.equal(fcm.formatted, '€299 EUR');

  const german = priceJob({ platform: 'freelancer_rss', title: 'Technische SEO', description: 'Wir suchen Hilfe bei der technischen SEO für unsere Website.', budget: { currency: 'USD', min: 500, max: 800, basis: 'fixed' } }, 'technical_seo');
  assert.equal(german.currency, 'EUR');
  assert.equal(german.tier, 'high');
  assert.equal(german.formatted, '€499 EUR');

  const freelancerEn = priceJob({ platform: 'freelancer_rss', title: 'Static site', description: 'We need a static site for our small business.', budget: { currency: 'USD', min: 400, max: 450, basis: 'fixed' } }, 'static_site');
  assert.equal(freelancerEn.currency, 'USD');
  assert.equal(freelancerEn.tier, 'middle');
  assert.equal(freelancerEn.formatted, '$399 USD');

  assert.equal(formatMoney(130, 'GBP'), '£130 GBP');
  assert.equal(formatMoney(499, 'USD'), '$499 USD');
  assert.equal(convertToEur(130, 'GBP'), 149.5);
});

test('Stage 7/8: every draft has a neutral next-tier upsell, one question and ends with the small GEO audit payment line', () => {
  const description = 'We need help with this project. Please send a plan for the site.';
  for (const id of SERVICE_IDS) {
    const [small, middle, high] = SERVICES[id].tiers;
    const cases = [
      { platform: 'freelancer', budget: { currency: 'USD', min: small.price, max: small.price + Math.floor((middle.price - small.price) / 2), basis: 'fixed' } },
      { platform: 'freelancer', budget: { currency: 'USD', min: middle.price, max: middle.price + Math.floor((high.price - middle.price) / 2), basis: 'fixed' } },
      { platform: 'freelancer', budget: { currency: 'USD', min: high.price, max: high.price + 200, basis: 'fixed' } }
    ];
    for (let i = 0; i < cases.length; i += 1) {
      const job = { ...cases[i], id: `t-${i}`, title: `Project ${i}`, description, quote: 'Please send a plan for the site.' };
      const price = priceJob(job, id);
      assert.equal(price.refused, false, `${id} case ${i}`);
      assert.equal(price.tier, ['small', 'middle', 'high'][i], `${id} case ${i} tier`);
      const text = generateProposal(job, id, price);
      const check = checkProposal(text, job, price);
      assert.equal(check.ok, true, `${id} case ${i}: ${check.errors.join('; ')}`);
      assert.equal((text.match(/\?/g) || []).length, 1, `${id} case ${i} one question`);
      assert.ok(text.includes(price.upsellEn), `${id} case ${i} upsell present`);
      assert.ok(text.trim().endsWith(PAYMENT_LINE_EN), `${id} case ${i} payment line at end`);
      assert.equal(PRESSURE_PATTERNS.some((re) => re.test(text)), false, `${id} case ${i} no pressure`);
    }
  }
  const pressured = `${generateProposal({ platform: 'freelancer', title: 'Project', description, quote: 'Please send a plan for the site.', budget: { currency: 'USD', min: 150, max: 180, basis: 'fixed' } }, 'audit', priceJob({ platform: 'freelancer', title: 'Project', description, quote: 'Please send a plan for the site.', budget: { currency: 'USD', min: 150, max: 180, basis: 'fixed' } }, 'audit'))}\n\nAct now, limited time only.`;
  assert.ok(/pressure language/.test(JSON.stringify(checkProposal(pressured, { description, quote: 'Please send a plan for the site.' }, priceJob({ platform: 'freelancer', title: 'Project', description, quote: 'Please send a plan for the site.', budget: { currency: 'USD', min: 150, max: 180, basis: 'fixed' } }, 'audit')).errors)));
});

test('Stage 7: CLI drives all five status chips, digest stats and euro revenue', () => {
  assert.deepEqual([...OUTCOME_STATUSES], ['new', 'sent', 'replied', 'won', 'lost']);
  const summary = outcomeSummary([
    { draftId: 'A', status: 'replied', amountEur: 299, at: '2026-12-16T05:00:00Z', source: 's', serviceId: 'audit' },
    { draftId: 'A', status: 'won', amountEur: 299, at: '2026-12-16T06:00:00Z', source: 's', serviceId: 'audit' },
    { draftId: 'B', status: 'sent', amountEur: 149, at: '2026-12-16T06:00:00Z', source: 's', serviceId: 'audit' },
    { draftId: 'C', status: 'lost', amountEur: 499, at: '2026-12-16T06:00:00Z', source: 's', serviceId: 'audit' }
  ]);
  assert.equal(summary.sent, 1);
  assert.equal(summary.replied, 0);
  assert.equal(summary.won, 1);
  assert.equal(summary.lost, 1);
  assert.equal(summary.winRate, 0.5);
  assert.equal(summary.revenueWonEur, 299);
  assert.equal(summary.pipelineValueEur, 149);

  const dir = tempDir();
  const todayFile = path.join(dir, 'today.json');
  const stateDir = path.join(dir, 'state');
  const mk = (id, amountEur, tier) => ({
    id, jobId: `job-${id}`, title: `Draft ${id}`, source: 'test_source', sourceName: 'Test Source',
    serviceId: 'audit', serviceName: 'AI-readiness / GEO audit', price: `€${amountEur} EUR`, amountEur,
    currency: 'EUR', tier, tierName: `${tier} package`, score: 80, url: `https://example.test/${id}`,
    delivery: '3 days', language: 'en', proposal: `Hello ${id}?`
  });
  const fixture = {
    schema: 'income-engine/proposals-v1', generatedAt: '2026-12-16T04:00:00.000Z', state: 'draft_you_send',
    totals: { seen: 10, newJobs: 10, drafts: 6 },
    outcomes: { records: [] },
    drafts: [mk('D01', 299, 'middle'), mk('D02', 499, 'high'), mk('D03', 149, 'small'), mk('D04', 149, 'small'), mk('D05', 299, 'middle'), mk('D06', 149, 'small')]
  };
  fs.writeFileSync(todayFile, JSON.stringify(fixture, null, 2));
  const cli = path.join(agentDir, 'cli.mjs');
  const mark = (id, status, note, now) => JSON.parse(execFileSync(process.execPath, [
    cli, 'mark', id, status, note, '--proposals', todayFile, '--state-dir', stateDir, '--now', now
  ], { encoding: 'utf8' }));
  mark('D01', 'replied', 'client replied', '2026-12-16T05:00:00.000Z');
  const won = mark('D02', 'won', 'paid', '2026-12-16T05:10:00.000Z');
  mark('D03', 'lost', 'no answer', '2026-12-16T05:20:00.000Z');
  mark('D04', 'sent', 'sent', '2026-12-16T05:30:00.000Z');
  mark('D05', 'new', 'reset to new', '2026-12-16T05:40:00.000Z');
  assert.equal(won.outcomes.replied, 1);
  assert.equal(won.outcomes.won, 1);
  assert.equal(won.outcomes.revenueWonEur, 499);
  const updated = JSON.parse(fs.readFileSync(todayFile, 'utf8'));
  assert.equal(updated.digest.sent, 1);
  assert.equal(updated.digest.replied, 1);
  assert.equal(updated.digest.won, 1);
  assert.equal(updated.digest.winRatePercent, 50);
  assert.equal(updated.digest.revenueWonEur, 499);
  assert.equal(updated.digest.draftStatuses.D01, 'replied');
  assert.equal(updated.digest.draftStatuses.D06, 'new');
  assert.equal(updated.digest.waitingOnMe, 3);
  const html = renderInboxHtml(updated);
  for (const status of ['new', 'sent', 'replied', 'won', 'lost']) {
    assert.ok(html.includes(`data-status-chip="${status}"`), `inbox has ${status} chip`);
  }
  assert.ok(html.includes('Revenue won (EUR)'));
  assert.ok(html.includes('€499 EUR'));
  assert.ok(html.includes('Win rate'));
});

test('Stage 7: logged-in freelancermap route, detail budget parser and kept-out sources', () => {
  const source = LIVE_SOURCES.freelancermap;
  assert.equal(source.authEnv, 'FREELANCERMAP_COOKIE');
  const withCookie = sourceHeaders(source, { FREELANCERMAP_COOKIE: 'PHPSESSID=test-session' });
  assert.equal(withCookie.cookie, 'PHPSESSID=test-session');
  assert.equal(hasSourceSession(source, { FREELANCERMAP_COOKIE: 'PHPSESSID=test-session' }), true);
  assert.deepEqual(sourceHeaders(source, {}), {});
  assert.equal(hasSourceSession(source, {}), false);

  const listing = `<script type="application/json" class="js-react-on-rails-component" data-component-name="ProjectSearch">${JSON.stringify({
    loggedInUser: { id: 7, name: 'Owner' },
    initialResults: [{
      id: 99, slug: 'seo-projekt', title: 'Technische SEO für unsere Website', created: '2026-12-16T07:00:00+01:00',
      description: '<p>Wir suchen Unterstützung bei der technischen SEO und Indexierung.</p>', budget: null,
      company: 'Test GmbH', projectContractType: { type: 'contracting' }, subCategories: []
    }]
  })}</script>`;
  const jobs = PARSERS.freelancermap([{ body: listing, fetchedAt: '2026-12-16T06:00:00.000Z', label: 'projekte' }], source);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].budget.currency, undefined);
  const detail = `<script type="application/json" class="js-react-on-rails-component" data-component-name="ProjectShow">${JSON.stringify({
    loggedInUser: { id: 7, name: 'Owner' },
    project: { id: 99, title: 'Technische SEO für unsere Website', created: '2026-12-16T07:00:00+01:00', expires: '2027-01-14T15:36:39+01:00', active: true, isArchived: false, applicationsPaused: false, description: '<p>Wir suchen Unterstützung bei der technischen SEO und Indexierung.</p>', budget: { currency: { code: 'EUR', symbol: '€' }, amountInCents: 50000 } }
  })}</script>`;
  parseFreelancermapDetail(detail, jobs[0]);
  assert.deepEqual(jobs[0].budget, { currency: 'EUR', min: 500, max: 500, basis: 'fixed' });
  assert.equal(jobs[0].expiryAt, '2027-01-14T14:36:39.000Z');
  const price = priceJob(jobs[0], 'technical_seo');
  assert.equal(price.tier, 'high');
  assert.equal(price.formatted, '€499 EUR');

  assert.ok(fs.readFileSync(path.join(repoRoot, '.github/workflows/freelance-inbox.yml'), 'utf8').includes('secrets.FREELANCERMAP_COOKIE'));
  assert.equal(LIVE_SOURCE_IDS.includes('upwork'), false);
  assert.ok(UNAVAILABLE_SOURCES.some((s) => s.id === 'upwork' && /no login-free/i.test(s.reason)));
  const health = JSON.parse(fs.readFileSync(path.join(agentDir, 'state/live/source-health.json'), 'utf8'));
  assert.equal(health.sources.freelancermap.dropped, false, 'freelancermap is re-enabled for the logged-in route');
});
