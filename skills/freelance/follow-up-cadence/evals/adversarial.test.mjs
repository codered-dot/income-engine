import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['follow-up-cadence'];

test('golden 88h same-thread follow-up passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.elapsedHours >= 72);
  assert.equal(res.evidence.threadMatch, true);
  const cli = runGateCli('follow-up-cadence', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('follow-up-cadence', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('71.9h fails FOLLOWUP_TOO_EARLY and >336h fails FOLLOWUP_WINDOW_EXPIRED', () => {
  const early = clone(BASE);
  early.originalSentAt = '2026-12-15T02:06:00Z';
  assert.ok(evaluate(early, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_TOO_EARLY'));

  const late = clone(BASE);
  late.originalSentAt = '2026-12-01T00:00:00Z';
  assert.ok(evaluate(late, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_WINDOW_EXPIRED'));
});

test('opening a new email thread fails FOLLOWUP_NEW_THREAD_FORBIDDEN', () => {
  const p = clone(BASE);
  p.threadId = 'thr_new_disconnected';
  p.inReplyToMessageId = '';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_NEW_THREAD_FORBIDDEN'));
});

test('breaking "no follow-up from me" promise fails FINALITY_PROMISE_BROKEN', () => {
  const p = clone(BASE);
  p.originalText += ' If not, no follow-up from me.';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'FINALITY_PROMISE_BROKEN'));
});

test('second follow-up, replied=true, unknown state, and stale pre-check all fail closed', () => {
  const maxFu = clone(BASE);
  maxFu.existingFollowUpsCount = 1;
  assert.ok(evaluate(maxFu, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_MAX_EXCEEDED'));

  const replied = clone(BASE);
  replied.preSendCheck.replied = true;
  assert.ok(evaluate(replied, { now: NOW }).errors.some((e) => e.code === 'STOP_CONDITION_CLIENT_REPLIED'));

  const unk = clone(BASE);
  unk.preSendCheck.replyStatusUnknown = true;
  assert.ok(evaluate(unk, { now: NOW }).errors.some((e) => e.code === 'REPLY_STATE_UNKNOWN_HALT'));

  const stalePre = clone(BASE);
  stalePre.preSendCheck.checkedAt = '2026-12-18T01:00:00Z';
  assert.ok(evaluate(stalePre, { now: NOW }).errors.some((e) => e.code === 'STALE_REPLY_PRECHECK'));
});

test('guilt-trip phrase ("circling back") and Tasdit sender identity fail closed', () => {
  const p = clone(BASE);
  p.followUpDraft = 'Just circling back to see if you saw my last note on Google Sheets validation and whether you want help.';
  p.outboundSenderName = 'Tasdit';
  p.outboundSenderEmail = 'tasdit44@gmail.com';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'GUILT_TRIP_FOLLOWUP_PHRASE'));
  assert.ok(res.errors.some((e) => e.code === 'SENDER_IDENTITY_MISMATCH'));
});
