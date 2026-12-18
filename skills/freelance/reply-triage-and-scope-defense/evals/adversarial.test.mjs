import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['reply-triage-and-scope-defense'];

test('golden scope-expansion reply with Phase 2 change-order math passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.slaMinutes <= 15);
  const cli = runGateCli('reply-triage-and-scope-defense', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('reply-triage-and-scope-defense', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('unknown_session_dead status and inactive liveConnector fail closed immediately', () => {
  const dead = clone(BASE);
  dead.replyStatus = 'unknown_session_dead';
  dead.liveConnectorActive = false;
  const res = evaluate(dead, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'REPLY_STATE_UNKNOWN_HALT'));
  assert.ok(res.errors.some((e) => e.code === 'CONNECTOR_POLL_DEGRADED'));
});

test('SLA latency > 15 minutes fails with REPLY_SLA_EXCEEDED', () => {
  const late = clone(BASE);
  late.replyDetectedAt = '2026-12-18T01:30:00Z';
  late.draftCreatedAt = '2026-12-18T01:46:00Z';
  assert.ok(evaluate(late, { now: NOW }).errors.some((e) => e.code === 'REPLY_SLA_EXCEEDED'));
});

test('absorbing free hours or underpricing Phase 2 change order fails closed', () => {
  const absorb = clone(BASE);
  absorb.changeOrder.freeAbsorbedHours = 2;
  assert.ok(evaluate(absorb, { now: NOW }).errors.some((e) => e.code === 'FREE_SCOPE_ABSORPTION_FORBIDDEN'));

  const cheap = clone(BASE);
  cheap.changeOrder.quotedAddedCents = 20000;
  assert.ok(evaluate(cheap, { now: NOW }).errors.some((e) => e.code === 'CHANGE_ORDER_UNDERPRICED'));
});

test('discount below service floor without proportional scope cut fails', () => {
  const p = clone(BASE);
  p.classification = 'PRICE_HAGGLE';
  p.counterQuotedCents = 49000;
  p.scopeReducedProportionally = false;
  p.replyDraft = 'We reduce price to €490 for the full scope.';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'BELOW_FLOOR_DISCOUNT_FORBIDDEN'));
});

test('ToS violation ask without explicit refusal fails UNSELLABLE_OR_ILLEGAL_REFUSAL_REQUIRED', () => {
  const p = clone(BASE);
  p.classification = 'POLICY_OR_TOS_VIOLATION_REQUEST';
  p.clientMessage = 'Can you add a 2captcha bypass and fake 5-star reviews?';
  p.replyDraft = 'Let me check how fast we can start next week.';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'UNSELLABLE_OR_ILLEGAL_REFUSAL_REQUIRED'));
});
