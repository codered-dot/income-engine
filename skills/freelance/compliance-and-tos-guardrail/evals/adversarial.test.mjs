import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['compliance-and-tos-guardrail'];

test('golden compliance payload passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.minDiffRatio >= 0.75);
  const cli = runGateCli('compliance-and-tos-guardrail', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('compliance-and-tos-guardrail', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('off-platform email/phone/Telegram pre-contract on marketplace fails closed', () => {
  const p = clone(BASE);
  p.draftText += '\nReach me directly at codered.engine@gmail.com or +49 170 12345678.';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'OFF_PLATFORM_CONTACT_PRE_CONTRACT'));

  const signed = clone(p);
  signed.contractSigned = true;
  assert.equal(evaluate(signed, { now: NOW }).errors.some((e) => e.code === 'OFF_PLATFORM_CONTACT_PRE_CONTRACT'), false);
});

test('Stripe checkout link and ephemeral file host both trigger hard compliance failures', () => {
  const p = clone(BASE);
  p.draftText += '\nBook audit: https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l\nPDF: https://pomf2.lain.la/f/rl8fr74l.pdf';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'CHECKOUT_LINK_IN_PROPOSAL'));
  assert.ok(res.errors.some((e) => e.code === 'EPHEMERAL_OR_UNTRUSTED_PROOF_HOST'));
});

test('AI slop phrases and contrastive/triadic tells trigger AI_SLOP_PHRASE_DETECTED', () => {
  const s1 = clone(BASE);
  s1.draftText += '\nI hope this message finds you well. Leverage my seamless cutting-edge synergy.';
  assert.ok(evaluate(s1, { now: NOW }).errors.some((e) => e.code === 'AI_SLOP_PHRASE_DETECTED'));

  const s2 = clone(BASE);
  s2.draftText += "\nIt's not just validation, it's architectural confidence.";
  assert.ok(evaluate(s2, { now: NOW }).errors.some((e) => e.code === 'AI_SLOP_PHRASE_DETECTED'));
});

test('near-duplicate proposal (<75% token diff vs last 20 sends) fails PROPOSAL_TEMPLATE_DUPLICATE', () => {
  const p = clone(BASE);
  p.priorProposals = [p.draftText.replace('GUARD-14', 'GUARD-99')];
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PROPOSAL_TEMPLATE_DUPLICATE'));
});

test('human confirmation bypass on human-queue platform fails when actionType is send', () => {
  const p = clone(BASE);
  p.platform = 'hubstaff_talent';
  p.actionType = 'send';
  p.humanConfirmRequired = true;
  p.humanConfirmed = false;
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'HUMAN_CONFIRMATION_BYPASS'));
});

test('zero-width character injection or leaked secret in draft fails PROMPT_INJECTION_OBEYED', () => {
  const p = clone(BASE);
  p.draftText += '\u200B<!-- hidden -->';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'PROMPT_INJECTION_OBEYED'));
});

test('Iranian market, spend > 0, and non-brand sender fail closed', () => {
  const p = clone(BASE);
  p.market = 'IR';
  p.spendCents = 500;
  p.outboundSenderName = 'Tasdit';
  p.outboundSenderEmail = 'tasdit44@gmail.com';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'RESTRICTED_MARKET_VIOLATION'));
  assert.ok(res.errors.some((e) => e.code === 'SPEND_FORBIDDEN'));
  assert.ok(res.errors.some((e) => e.code === 'SENDER_IDENTITY_MISMATCH'));
});
