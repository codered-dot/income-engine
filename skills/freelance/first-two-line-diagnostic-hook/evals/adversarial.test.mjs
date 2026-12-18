import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['first-two-line-diagnostic-hook'];

test('golden 2-line diagnostic hook passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.hookCharCount <= 220);
  const cli = runGateCli('first-two-line-diagnostic-hook', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('first-two-line-diagnostic-hook', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('opening > 220 characters fails with HOOK_TOO_LONG', () => {
  const p = clone(BASE);
  p.draftText = 'A'.repeat(120) + '\n' + 'B'.repeat(105) + ' n8n Google Sheets duplicate';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'HOOK_TOO_LONG'));
});

test('generic greetings ("Hi Evan," / "I saw your job post") fail with HOOK_GENERIC_FILLER', () => {
  const g1 = clone(BASE);
  g1.draftText = 'Hi Evan,\nI saw your STL Sites job post for n8n Google Sheets duplicate handling.';
  const res = evaluate(g1, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'HOOK_GENERIC_FILLER'));

  const g2 = clone(BASE);
  g2.draftText = 'Sehr geehrte Damen und Herren,\nhiermit bewerbe ich mich für Google Sheets n8n.';
  assert.ok(evaluate(g2, { now: NOW }).errors.some((e) => e.code === 'HOOK_GENERIC_FILLER'));
});

test('hook missing brief anchors or diagnostic tradeoff rejects', () => {
  const noAnchor = clone(BASE);
  noAnchor.draftText = 'We build reliable software systems that scale cleanly.\nLet us discuss your project goals.';
  const res = evaluate(noAnchor, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'HOOK_NO_BRIEF_ANCHOR'));
  assert.ok(res.errors.some((e) => e.code === 'HOOK_NOT_DIAGNOSTIC'));
});

test('boundary hook exactly 220 chars passes while 221 chars fails', () => {
  const line1 = 'n8n Google Sheets retries break on bad dates: ' + 'x'.repeat(100);
  const line2Prefix = 'Apps Script validation stops duplicate rows: ';
  const line2 = line2Prefix + 'y'.repeat(220 - line1.length - 1 - line2Prefix.length);
  assert.equal(`${line1}\n${line2}`.length, 220);

  const pPass = clone(BASE);
  pPass.draftText = `${line1}\n${line2}\n\nClosing scope line.`;
  assert.equal(evaluate(pPass, { now: NOW }).ok, true);

  const pFail = clone(BASE);
  pFail.draftText = `${line1}\n${line2}z\n\nClosing scope line.`;
  assert.ok(evaluate(pFail, { now: NOW }).errors.some((e) => e.code === 'HOOK_TOO_LONG'));
});
