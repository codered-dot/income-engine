import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['micro-deliverable-or-spec-sketch'];

test('golden >= €1,000 proposal with 4-bullet blueprint passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.evidence.required, true);
  assert.equal(res.evidence.sketchKind, 'blueprint_bullets');
  const cli = runGateCli('micro-deliverable-or-spec-sketch', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('micro-deliverable-or-spec-sketch', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('quote >= €1,000 without blueprint or snippet fails with MISSING_MICRO_DELIVERABLE', () => {
  const p = clone(BASE);
  p.draftText = 'Unchecked n8n writes create duplicates. We will fix your Google Sheets script for €1,290 in 10 days. Which tab breaks first?';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'MISSING_MICRO_DELIVERABLE'));
});

test('snippet > 15 lines fails with SNIPPET_EXCEEDS_15_LINES', () => {
  const p = clone(BASE);
  const codeLines = Array.from({ length: 16 }, (_, i) => `const check${i} = validateRow(input);`).join('\n');
  p.draftText = `Guard snippet:\n\`\`\`js\n${codeLines}\n\`\`\`\nWhich tab writes first?`;
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'SNIPPET_EXCEEDS_15_LINES'));
});

test('6-bullet blueprint fails BLUEPRINT_BULLET_COUNT_INVALID and > 260 words fails PROPOSAL_TOO_LONG', () => {
  const p = clone(BASE);
  p.draftText = [
    'Blueprint:',
    '1. Validate ISO dates cleanly in guard.',
    '2. Deduplicate event keys in memory index.',
    '3. Reject leading formula prefixes cleanly.',
    '4. Log rejected rows into audit sheet.',
    '5. Execute 14 misuse checks on staging copy.',
    '6. Export markdown runbook for operators.'
  ].join('\n');
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'BLUEPRINT_BULLET_COUNT_INVALID'));

  const long = clone(BASE);
  long.draftText += ' extra'.repeat(180);
  assert.ok(evaluate(long, { now: NOW }).errors.some((e) => e.code === 'PROPOSAL_TOO_LONG'));
});

test('TODO placeholder inside micro-deliverable rejects cleanly', () => {
  const p = clone(BASE);
  p.draftText = p.draftText.replace('auditLog tab records', 'TODO: auditLog tab records');
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'PLACEHOLDER_IN_MICRO_DELIVERABLE'));
});

test('sub-€1,000 proposal (< 100000 cents) does not require mandatory sketch', () => {
  const p = {
    mode: 'outbound_proposal',
    quotedCents: 69000,
    jobBudgetCents: 80000,
    draftText: 'n8n retries duplicate Google Sheets rows without idempotency keys.\nWe add Apps Script validation + 14 misuse tests for €690. Which n8n node writes to the Sheet?'
  };
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, true);
  assert.equal(res.evidence.required, false);
});
