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
  assert.match(draft.proposal, /\bSie\b/);
  assert.equal((draft.proposal.match(/\?/g) || []).length, 1, 'exactly one question');
  assert.ok(draft.proposal.trim().endsWith(PAYMENT_LINE_DE), 'ends with the German payment line');
  assert.ok(draft.proposal.includes(SMALL_AUDIT_LINK));
  assert.ok(draft.proposal.includes('91,4/100'));
  assert.ok(draft.proposal.includes('https://pomf2.lain.la/f/rl8fr74l.pdf'));
  assert.ok(draft.proposal.includes('https://codered-dot.github.io/income-engine/'));
});

test('Stage 8: every draft ends with the small GEO audit payment line', () => {
  const today = readJson('data/proposals/today.json');
  const archived = readJson('data/proposals/archive/2026-12-16.json');
  assert.ok(Array.isArray(today.drafts), 'today.drafts is always an array');
  assert.ok(archived.drafts.length >= 1, 'archived 2026-12-16 Stage 8 slate has drafts');
  for (const draft of [...archived.drafts, ...today.drafts]) {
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
