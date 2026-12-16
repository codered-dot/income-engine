import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVICES, SERVICE_IDS, SCORE_THRESHOLD } from '../config/services.mjs';
import { scoreJob } from '../lib/scorer.mjs';
import { priceJob } from '../lib/pricer.mjs';
import { generateProposal, checkProposal, extractQuote } from '../lib/proposal.mjs';
import { classifyRefusal, buildRefusalBreakdown, REFUSAL_CODES, topFitSubReasons } from '../lib/refusals.mjs';
import { buildDigest } from '../lib/digest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

test('Stage 5 refusal breakdown uses seven codes and five fit sub-reasons', () => {
  assert.deepEqual(REFUSAL_CODES.map((row) => row.code), ['fit_reject', 'below_floor', 'too_old', 'closed', 'duplicate', 'cap', 'other']);
  assert.equal(classifyRefusal({ stage: 'score', reason: 'low fit score (40 < 65)' }), 'fit_reject');
  assert.equal(classifyRefusal({ stage: 'price', reason: 'below_floor' }), 'below_floor');
  assert.equal(classifyRefusal({ stage: 'quality', reason: 'older_than_36_hours' }), 'too_old');
  assert.equal(classifyRefusal({ stage: 'ingest', reason: 'older_than_30_days' }), 'too_old');
  assert.equal(classifyRefusal({ stage: 'quality', reason: 'job_closed' }), 'closed');
  assert.equal(classifyRefusal({ stage: 'duplicate', reason: 'url_already_seen' }), 'duplicate');
  assert.equal(classifyRefusal({ stage: 'cap', reason: 'daily_cap_reached' }), 'cap');
  assert.equal(classifyRefusal({ stage: 'ingest', reason: 'weird_new_reason' }), 'other');

  const sourceRows = [
    { id: 'a', name: 'Source A', seen: 10, rawItems: 12, duplicatesWithinSource: 2, eligible: 1, drafts: 1, refused: 9,
      refusedByCode: { fit_reject: 4, below_floor: 1, too_old: 2, closed: 1, duplicate: 1, cap: 0, other: 0 }, errors: [] },
    { id: 'b', name: 'Source B', seen: 6, rawItems: 6, duplicatesWithinSource: 0, eligible: 0, drafts: 0, refused: 6,
      refusedByCode: { fit_reject: 6, below_floor: 0, too_old: 0, closed: 0, duplicate: 0, cap: 0, other: 0 }, errors: [] }
  ];
  const breakdown = buildRefusalBreakdown({
    generatedAt: '2026-12-16T06:00:00.000Z', date: '2026-12-16',
    totals: { seen: 16, eligible: 1, drafts: 1, refused: 15, duplicatesWithinSource: 2 },
    sourceRows,
    fitSubReasons: { 'low fit score (below 65)': 4, 'no real service match': 3, 'creative scripted video': 2, 'infrastructure': 1, 'employment role': 1, 'extra reason': 1 },
    historyProposalsBySource: { a: 1 }
  });
  assert.equal(breakdown.byCode.fit_reject, 10);
  assert.equal(breakdown.topFitSubReasons.length, 5);
  assert.equal(breakdown.topFitSubReasons[0].count, 4);
  assert.equal(breakdown.otherFitRejects, 0);
  assert.equal(breakdown.unusableSources.length, 1);
  assert.equal(breakdown.unusableSources[0].id, 'b');
  assert.match(breakdown.unusableSources[0].detail, /nothing usable/);
  assert.equal(topFitSubReasons({ a: 1, b: 2 }, 1)[0].reason, 'b');
  const digest = buildDigest({ generatedAt: '2026-12-16T06:00:00.000Z', totals: { seen: 16, newJobs: 10 }, drafts: [], refusalBreakdown: breakdown });
  assert.ok(digest.refusals && digest.refusals.codes.length === 7);
  assert.ok(digest.refusals.topFitSubReasons.length <= 5);
});

test('Stage 5 minimum services have floors, scope notes and delivery playbooks', () => {
  const required = ['sheets_apps_script', 'llms_robots', 'audit', 'apify', 'landing_page_copy', 'technical_seo'];
  for (const id of required) {
    const service = SERVICES[id];
    assert.ok(service, id);
    assert.ok(service.floor >= 100, `${id} floor`);
    assert.ok(service.scopeNote && service.scopeNote.length > 40, `${id} scopeNote`);
    assert.ok(service.playbook && fs.existsSync(path.join(repoRoot, service.playbook)), `${id} playbook ${service.playbook}`);
  }
  for (const id of ['static_site', 'video']) {
    assert.ok(SERVICES[id].scopeNote && SERVICES[id].scopeNote.length > 40, `${id} scopeNote`);
    assert.ok(fs.existsSync(path.join(repoRoot, SERVICES[id].playbook)), `${id} playbook`);
  }
});

test('Stage 5 scorer fixes real misfires without opening garbage', () => {
  const fixCrawled = {
    platform: 'freelancer_rss', title: 'Fix Crawled Not Indexed Pages', url: 'https://freelancer.com/projects/website-audit/fix-crawled-not-indexed-pages',
    budget: { currency: 'USD', min: 250, max: 750, basis: 'fixed' },
    description: 'I need to resolve “crawled - not indexed” issues across two to five websites following a redesign or platform change. I can show past experience with this exact problem. Google Search Console export is available.',
    skills: ['SEO', 'website audit']
  };
  const fixed = scoreJob(fixCrawled);
  assert.equal(fixed.status, 'eligible', fixed.reasons.join('; '));
  assert.equal(fixed.serviceId, 'technical_seo');
  const fixedPrice = priceJob(fixCrawled, 'technical_seo');
  assert.equal(fixedPrice.refused, false);
  assert.equal(fixedPrice.amountEur, 347);
  fixCrawled.quote = extractQuote(fixCrawled, SERVICES.technical_seo);
  const fixedText = generateProposal(fixCrawled, 'technical_seo', fixedPrice);
  assert.equal(checkProposal(fixedText, fixCrawled, fixedPrice).ok, true);
  assert.equal((fixedText.match(/\?/g) || []).length, 1);

  const landing = {
    platform: 'freelancer_rss', title: 'Launch Sign-Up Landing Page', url: 'https://freelancer.com/projects/web-design/launch-sign-landing-page',
    budget: { currency: 'EUR', min: 250, max: 750, basis: 'fixed' },
    description: 'I need a website or landing page for something coming soon, designed to collect contact details and sign-ups ahead of the launch. The page should clearly communicate that an upcoming launch is near.',
    skills: ['HTML', 'web design', 'landing pages']
  };
  assert.equal(scoreJob(landing).status, 'eligible');
  assert.equal(scoreJob(landing).serviceId, 'static_site');

  const aiCopy = {
    platform: 'freelancer_rss', title: 'AI Training Work Landing Page', url: 'https://freelancer.com/projects/content-writing/training-work-landing-page',
    budget: { currency: 'USD', min: 250, max: 750, basis: 'fixed' },
    description: 'I need a clear, persuasive landing page focused exclusively on our AI training work opportunity. The page should explain the offer to new applicants and invite them to apply.',
    skills: ['content writing', 'web design']
  };
  assert.equal(scoreJob(aiCopy).status, 'eligible');
  assert.equal(scoreJob(aiCopy).serviceId, 'landing_page_copy');

  const whatsappSite = {
    platform: 'freelancer_rss', title: 'Business Website for Customer Leads', url: 'https://freelancer.com/projects/web-design/business-website',
    budget: { currency: 'INR', min: 12500, max: 37500, basis: 'fixed' },
    description: 'Mujhe apne business ke liye ek professional website banwani hai jo naye customers ko call ya WhatsApp par mujhse contact karne ke liye encourage kare. Website simple aur mobile-friendly honi chahiye.',
    skills: ['HTML', 'web design']
  };
  const whatsappScore = scoreJob(whatsappSite);
  assert.equal(whatsappScore.hardFlags.includes('off_platform_or_fraud'), false);
  assert.equal(whatsappScore.status, 'rejected');

  const infraJob = {
    platform: 'freelancer_rss', title: 'Move 5 Python Services to GitHub', url: 'https://guru.com/jobs/x',
    budget: { currency: 'USD', min: 150, max: 250, basis: 'fixed' },
    description: 'Five Dockerized Python services need to be organized into GitHub repos with clean structure, tests and README files for a small automation business.',
    skills: ['GitHub', 'Python', 'Docker']
  };
  assert.equal(scoreJob(infraJob).hardFlags.includes('out_of_scope_infra'), true);

  const shopping = {
    platform: 'freelancer_rss', title: 'Shopping Research Automation & Monthly Subscription service', url: 'https://freelancer.com/projects/data-collection/shopping-research-automation-monthly',
    budget: { currency: 'USD', min: 30, max: 250, basis: 'fixed' },
    description: 'Job Title: Product Research & Data Collection Automation Expert. We need a reusable data collection and research tool for Naver Shopping public listings with a clean Excel export.',
    skills: ['Python', 'data collection', 'web scraping']
  };
  const shoppingScore = scoreJob(shopping);
  assert.equal(shoppingScore.status, 'eligible', shoppingScore.reasons.join('; '));
  assert.equal(shoppingScore.serviceId, 'apify');
  assert.equal(priceJob(shopping, 'apify').formatted, '$199 USD');

  const realTime = {
    platform: 'freelancer_rss', title: 'Real-Time Commodity Data Pipeline', url: 'https://freelancer.com/projects/web-development/real-time-commodity-data-pipeline',
    budget: { currency: 'USD', min: 250, max: 750, basis: 'fixed' },
    description: 'I am looking for an experienced Python or Node.js developer to build a reliable real-time data pipeline that pulls live commodity market prices and streams them simultaneously into a browser dashboard and an Excel workbook.',
    skills: ['node.js', 'api', 'python']
  };
  assert.equal(scoreJob(realTime).hardFlags.includes('out_of_scope_infra'), false);
  assert.equal(scoreJob(realTime).status, 'rejected');

  const employment = {
    platform: 'himalayas', title: 'Revenue Marketing Specialist', url: 'https://himalayas.app/companies/enlitic-inc/jobs/revenue-marketing-specialist',
    budget: {},
    description: 'The Revenue Marketing Specialist supports pipeline growth. Reporting to the VP of Revenue Operations, this role develops campaigns, landing pages and sales materials. Position Responsibilities: lead marketing activities, build prospect lists, manage conferences.',
    skills: ['marketing']
  };
  const employmentScore = scoreJob(employment);
  assert.equal(employmentScore.status, 'rejected');
  assert.ok(employmentScore.hardFlags.includes('full_time_employment'));
});

test('Stage 5 scorer keeps the existing dry-run fit threshold', () => {
  for (const id of SERVICE_IDS) assert.ok(SERVICES[id].floor > 0, id);
  assert.equal(SCORE_THRESHOLD, 65);
});
