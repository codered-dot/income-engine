import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['qualifying-question-craft'];

test('golden closing qualifying question passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.evidence.questionCount, 1);
  const cli = runGateCli('qualifying-question-craft', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('qualifying-question-craft', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('hop on a call / Calendly closer triggers CALL_CLOSER_FORBIDDEN', () => {
  const p = clone(BASE);
  p.draftText = p.draftText.replace(/Which n8n.*\?/, 'Can we hop on a quick call via Calendly tomorrow?');
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'CALL_CLOSER_FORBIDDEN'));
  assert.ok(res.errors.some((e) => e.code === 'YES_NO_OR_CALL_CLOSER_FORBIDDEN'));
});

test('0 questions or 3 questions fails QUESTION_COUNT_INVALID', () => {
  const zero = clone(BASE);
  zero.draftText = zero.draftText.replace(/\?/, '.');
  assert.ok(evaluate(zero, { now: NOW }).errors.some((e) => e.code === 'QUESTION_COUNT_INVALID'));

  const three = clone(BASE);
  three.draftText += ' How many tabs exist? Which schema triggers validation?';
  assert.ok(evaluate(three, { now: NOW }).errors.some((e) => e.code === 'QUESTION_COUNT_INVALID'));
});

test('yes/no question without alternative fork fails YES_NO_OR_CALL_CLOSER_FORBIDDEN', () => {
  const p = clone(BASE);
  p.draftText = p.draftText.replace(/Which n8n.*\?/, 'Are you interested in moving forward?');
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'YES_NO_OR_CALL_CLOSER_FORBIDDEN'));
});

test('German open technical question passes cleanly', () => {
  const p = {
    language: 'de',
    draftText: 'Ihre n8n-Automatisierung schreibt Rechnungszeilen ungeprüft in Google Sheets.\n\nFestpreis: €690 Core Agent-Proof Sheet.\n\nWelche zwei Tabellenblätter erhalten die meisten automatisierten Schreibzugriffe, und erfolgt der Aufruf per Webhook oder direkter Sheets-API?'
  };
  assert.equal(evaluate(p, { now: NOW }).ok, true);
});
