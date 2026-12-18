import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack } from '../lib/fixtures.mjs';
import { runAllGatesOnPack, runStagePipeline } from '../lib/run-gates.mjs';
import {
  validateDiscoveryJob,
  validateFollowUpPacket,
  validateOfferCatalogPacket,
  validatePipelineTransition,
  validateProposalPacket,
  validateReplyPacket
} from '../lib/agent-bridge.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;

test('runAllGatesOnPack passes all 13 deterministic gates on golden pack', () => {
  const report = runAllGatesOnPack(pack, { now: NOW });
  assert.equal(report.totalGates, 13);
  assert.equal(report.ok, true, JSON.stringify(report.results.filter((r) => !r.ok), null, 2));
  assert.equal(report.passedCount, 13);
});

test('proposal stage pipeline chains 10 gates end-to-end and passes cleanly', () => {
  const report = validateProposalPacket(pack.skills, NOW);
  assert.equal(report.stage, 'proposal');
  assert.equal(report.totalGates, 10);
  assert.equal(report.ok, true, JSON.stringify(report.errors, null, 2));
});

test('proposal stage pipeline fails closed if any intermediate slice violates compliance', () => {
  const mutated = clone(pack.skills);
  mutated['compliance-and-tos-guardrail'].draftText += ' https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l';
  const report = validateProposalPacket(mutated, NOW);
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.skill === 'compliance-and-tos-guardrail' && e.code === 'CHECKOUT_LINK_IN_PROPOSAL'));
});

test('reply stage pipeline validates reply triage and compliance together', () => {
  const replyPack = {
    'reply-triage-and-scope-defense': pack.skills['reply-triage-and-scope-defense'],
    'compliance-and-tos-guardrail': {
      actionType: 'reply',
      platform: 'freelancermap',
      contractSigned: false,
      spendCents: 0,
      market: 'DE',
      language: 'en',
      humanConfirmRequired: false,
      humanConfirmed: false,
      outboundSenderName: 'Codered Engine',
      outboundSenderEmail: 'codered.engine@gmail.com',
      signature: 'Codered Engine',
      rawBriefText: pack.skills['reply-triage-and-scope-defense'].clientMessage,
      draftText: pack.skills['reply-triage-and-scope-defense'].replyDraft,
      priorProposals: []
    }
  };
  const report = validateReplyPacket(replyPack, NOW);
  assert.equal(report.ok, true, JSON.stringify(report.errors, null, 2));
});

test('followup stage pipeline enforces cadence plus compliance guardrails', () => {
  const fuPack = {
    'follow-up-cadence': pack.skills['follow-up-cadence'],
    'compliance-and-tos-guardrail': {
      actionType: 'followup',
      platform: 'invited_email',
      contractSigned: false,
      spendCents: 0,
      market: 'DE',
      language: 'en',
      humanConfirmRequired: false,
      humanConfirmed: false,
      outboundSenderName: 'Codered Engine',
      outboundSenderEmail: 'codered.engine@gmail.com',
      signature: 'Codered Engine',
      primarySourceUrl: 'https://community.n8n.io/t/clean-thread/999',
      explicitEmailInviteQuote: 'Email your proposal to ops@example.de',
      rawBriefText: 'Looking for n8n Google Sheets validation',
      draftText: pack.skills['follow-up-cadence'].followUpDraft,
      priorProposals: []
    }
  };
  const report = validateFollowUpPacket(fuPack, NOW);
  assert.equal(report.ok, true, JSON.stringify(report.errors, null, 2));
});

test('offer stage pipeline verifies pricing, packaging, and compliance together', () => {
  const offerPack = {
    'deterministic-scope-and-margin-pricing': pack.skills['deterministic-scope-and-margin-pricing'],
    'platform-and-gig-offer-packaging': pack.skills['platform-and-gig-offer-packaging'],
    'compliance-and-tos-guardrail': pack.skills['compliance-and-tos-guardrail']
  };
  const report = validateOfferCatalogPacket(offerPack, NOW);
  assert.equal(report.ok, true, JSON.stringify(report.errors, null, 2));
});

test('agent-bridge discovery & pipeline helpers expose clean deterministic verdicts', () => {
  const d = validateDiscoveryJob(pack.skills['tos-safe-job-discovery'], NOW);
  assert.equal(d.ok, true);
  const p = validatePipelineTransition(pack.skills['pipeline-and-contract-tracker'], NOW);
  assert.equal(p.ok, true);
  const missingStage = runStagePipeline('nonexistent_stage', pack.skills, NOW);
  assert.equal(missingStage.ok, false);
  assert.equal(missingStage.errors[0].code, 'UNKNOWN_PIPELINE_STAGE');
});
