import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVICE_IDS } from '../config/services.mjs';
import { priceJob } from '../lib/pricer.mjs';
import { generateProposal, checkProposal, GENERIC_PATTERNS } from '../lib/proposal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentDir = path.resolve(here, '..');
const saved = JSON.parse(fs.readFileSync(path.join(agentDir, 'data', 'dry-run-jobs.json'), 'utf8'));
const byRef = Object.fromEntries(saved.jobs.map((job) => [job.id, job]));

test('three real proposals pass the human-voice and specificity checker', () => {
  const cases = [
    ['j01', 'audit'],
    ['j02', 'audit'],
    ['j03', 'sheets_apps_script'],
    ['j05', 'apify']
  ];
  for (const [ref, serviceId] of cases) {
    const job = byRef[ref];
    const price = priceJob(job, serviceId);
    const text = generateProposal(job, serviceId, price);
    const check = checkProposal(text, job, price);
    assert.equal(price.refused, false, ref);
    assert.equal(check.ok, true, `${ref}: ${check.errors.join('; ')}`);
    assert.ok(check.wordCount >= 70 && check.wordCount <= 240, `${ref} words ${check.wordCount}`);
    assert.ok(text.includes(job.quote), ref);
    assert.equal((text.match(/\?/g) || []).length, 1, ref);
  }
});

test('proposals are specific and honest', () => {
  const p1 = priceJob(byRef.j01, 'audit');
  const t1 = generateProposal(byRef.j01, 'audit', p1);
  assert.ok(t1.includes('SUPPLAX'));
  assert.ok(t1.includes('91.4/100'));
  assert.ok(t1.includes('paid consultation'));
  assert.ok(t1.includes('$149 USD'));

  const p2 = priceJob(byRef.j02, 'audit');
  const t2 = generateProposal(byRef.j02, 'audit', p2);
  assert.ok(t2.includes('5-page audit'));
  assert.ok(t2.includes('paid test'));
  assert.ok(t2.includes('€149 EUR'));

  const p3 = priceJob(byRef.j03, 'sheets_apps_script');
  const t3 = generateProposal(byRef.j03, 'sheets_apps_script', p3);
  assert.ok(t3.includes('sYlfTracker'));
  assert.ok(t3.includes('github.com/codered-dot/sheets-apps-script-repair-demo'));
  assert.ok(t3.includes('$499 USD'));

  const p5 = priceJob(byRef.j05, 'apify');
  const t5 = generateProposal(byRef.j05, 'apify', p5);
  assert.ok(t5.includes('DACH'));
  assert.ok(t5.includes('10 public Apify Actors'));
  assert.ok(t5.includes('$199 USD'));
});

test('generic filler is blocked', () => {
  assert.ok(GENERIC_PATTERNS.length > 5);
  const generic = `I hope this message finds you well. I am excited to work with you and I am the perfect fit for this project. I would love to leverage my cutting-edge skills to deliver seamless results.`;
  const res = checkProposal(generic, byRef.j01, priceJob(byRef.j01, 'audit'));
  assert.equal(res.ok, false);
  assert.ok(res.errors.join(' ').includes('generic filler'));
});

test('proposal checker catches missing quote, price and question', () => {
  const job = byRef.j01;
  const price = priceJob(job, 'audit');
  const text = generateProposal(job, 'audit', price);
  const noQuote = text.replace(job.quote, 'a different phrase');
  assert.equal(checkProposal(noQuote, job, price).ok, false);
  const noPrice = text.replace(price.formatted, '');
  assert.equal(checkProposal(noPrice, job, price).ok, false);
  const twoQuestions = text.replace('I do not promise', 'Do you agree? I do not promise');
  assert.equal(checkProposal(twoQuestions, job, price).ok, false);
});

test('every service has a proposal handler that passes the checker', () => {
  for (const id of SERVICE_IDS) {
    const job = {
      id: 't', platform: 'upwork', title: 'Project',
      description: 'We need help with this project. Contact us with a plan for the site.',
      quote: 'Contact us with a plan for the site',
      budget: { currency: 'USD', min: 500, max: 500, basis: 'fixed' }
    };
    const price = priceJob(job, id);
    assert.equal(price.refused, false, `${id} price`);
    const text = generateProposal(job, id, price);
    const check = checkProposal(text, job, price);
    assert.equal(check.ok, true, `${id}: ${check.errors.join('; ')}`);
  }
});
