import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PIPELINE_STAGES } from '../../lib/catalog.mjs';
import { addError, makeResult, parseIsoMs, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';

export const SKILL_NAME = 'pipeline-and-contract-tracker';

const ALLOWED_TRANSITIONS = Object.freeze({
  DISCOVERED: ['SOURCE_VALIDATED', 'REJECTED_GATE'],
  SOURCE_VALIDATED: ['QUALIFIED', 'REJECTED_GATE'],
  QUALIFIED: ['DECONSTRUCTED', 'REJECTED_GATE'],
  DECONSTRUCTED: ['SCOPED_AND_PRICED', 'REJECTED_GATE'],
  SCOPED_AND_PRICED: ['DRAFTED', 'REJECTED_GATE'],
  DRAFTED: ['COMPLIANT', 'REJECTED_GATE'],
  COMPLIANT: ['QUEUED_FOR_HUMAN', 'SENT', 'REJECTED_GATE'],
  QUEUED_FOR_HUMAN: ['SENT', 'CLOSED_LOST'],
  SENT: ['FOLLOWED_UP', 'REPLIED', 'EXPIRED_NO_REPLY', 'CLOSED_LOST'],
  FOLLOWED_UP: ['REPLIED', 'EXPIRED_NO_REPLY', 'CLOSED_LOST'],
  REPLIED: ['SCOPING', 'CONTRACTED', 'CLOSED_LOST'],
  SCOPING: ['CONTRACTED', 'CLOSED_LOST'],
  CONTRACTED: ['DELIVERED', 'DISPUTED_OR_REFUNDED', 'CLOSED_LOST'],
  DELIVERED: ['PAID', 'DISPUTED_OR_REFUNDED'],
  PAID: ['DISPUTED_OR_REFUNDED']
});

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['dealId', 'currentStage', 'targetStage', 'currency'], errors);

  if (!PIPELINE_STAGES.includes(payload.currentStage)) {
    addError(errors, 'INVALID_PIPELINE_STAGE', `Unknown currentStage "${payload.currentStage}".`, String(payload.currentStage || ''));
  }
  if (!PIPELINE_STAGES.includes(payload.targetStage)) {
    addError(errors, 'INVALID_PIPELINE_STAGE', `Unknown targetStage "${payload.targetStage}".`, String(payload.targetStage || ''));
  }

  const allowedNext = ALLOWED_TRANSITIONS[payload.currentStage] || [];
  if (PIPELINE_STAGES.includes(payload.currentStage) && !allowedNext.includes(payload.targetStage)) {
    addError(errors, 'INVALID_STAGE_TRANSITION', `Cannot jump from "${payload.currentStage}" to "${payload.targetStage}".`, `${payload.currentStage}->${payload.targetStage}`);
  }

  const moneyFields = ['quotedCents', 'contractedCents', 'settledNetCents', 'revenueEurCentsBefore', 'revenueEurCentsAfter'];
  for (const mf of moneyFields) {
    if (payload[mf] !== undefined && payload[mf] !== null && !Number.isInteger(payload[mf])) {
      addError(errors, 'NON_INTEGER_MONEY_FIELD', `Field "${mf}" must be integer minor units (cents).`, String(payload[mf]));
    }
  }
  if (!Number.isInteger(payload.revenueEurCentsBefore) || !Number.isInteger(payload.revenueEurCentsAfter)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'revenueEurCentsBefore and revenueEurCentsAfter integer fields are required.', 'revenueEurCents');
  }

  const ev = payload.transitionEvidence;
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
    addError(errors, 'MISSING_TRANSITION_EVIDENCE', 'transitionEvidence object is required for every stage change.', 'transitionEvidence');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (payload.isSyntheticTest === true) {
    addError(errors, 'SYNTHETIC_TEST_IN_LIVE_LEDGER', 'Synthetic test payloads cannot mutate live pipeline/ledger revenue.', 'isSyntheticTest=true');
  }

  const target = payload.targetStage;
  if (target === 'SOURCE_VALIDATED') {
    requireFields(ev, ['primarySourceUrl', 'ruleCheckedAt', 'dedupeKey'], errors, 'transitionEvidence.');
  } else if (target === 'QUALIFIED') {
    if (typeof ev.fitScore !== 'number' || ev.fitScore < 75) {
      addError(errors, 'FIT_SCORE_BELOW_THRESHOLD', 'QUALIFIED requires fitScore >= 75.', String(ev.fitScore));
    }
    requireFields(ev, ['qualificationReportHash'], errors, 'transitionEvidence.');
  } else if (target === 'COMPLIANT') {
    if (ev.complianceGateOk !== true) {
      addError(errors, 'COMPLIANCE_PROOF_MISSING', 'COMPLIANT stage requires complianceGateOk === true.', String(ev.complianceGateOk));
    }
  } else if (target === 'SENT') {
    requireFields(ev, ['sentAt', 'messageSha256', 'platformConfirmRef'], errors, 'transitionEvidence.');
    parseIsoMs(ev.sentAt, 'transitionEvidence.sentAt', errors);
  } else if (target === 'FOLLOWED_UP') {
    requireFields(ev, ['followUpSentAt'], errors, 'transitionEvidence.');
    parseIsoMs(ev.followUpSentAt, 'transitionEvidence.followUpSentAt', errors);
    if (ev.sameThreadConfirmed !== true) {
      addError(errors, 'MISSING_THREAD_PROOF', 'FOLLOWED_UP stage requires sameThreadConfirmed === true.', String(ev.sameThreadConfirmed));
    }
  } else if (target === 'REPLIED') {
    requireFields(ev, ['replyDetectedAt', 'replyEvidenceRef'], errors, 'transitionEvidence.');
    parseIsoMs(ev.replyDetectedAt, 'transitionEvidence.replyDetectedAt', errors);
  } else if (target === 'CONTRACTED') {
    requireFields(ev, ['contractId', 'platformOrderOrSignedRef'], errors, 'transitionEvidence.');
    if (!Number.isInteger(payload.contractedCents) || payload.contractedCents <= 0) {
      addError(errors, 'MISSING_CONTRACT_AMOUNT', 'CONTRACTED requires integer contractedCents > 0.', String(payload.contractedCents));
    }
  } else if (target === 'DELIVERED') {
    requireFields(ev, ['contractId', 'deliveryArtifactUrlOrHash', 'deliveredAt'], errors, 'transitionEvidence.');
    parseIsoMs(ev.deliveredAt, 'transitionEvidence.deliveredAt', errors);
    if (!Number.isInteger(ev.testsPassedCount) || ev.testsPassedCount < 1) {
      addError(errors, 'MISSING_DELIVERY_TEST_PROOF', 'DELIVERED requires testsPassedCount >= 1.', String(ev.testsPassedCount));
    }
  } else if (target === 'PAID') {
    requireFields(ev, ['contractId', 'deliveryArtifactUrlOrHash', 'deliveredAt', 'paymentSettledAt', 'settlementRef'], errors, 'transitionEvidence.');
    parseIsoMs(ev.deliveredAt, 'transitionEvidence.deliveredAt', errors);
    parseIsoMs(ev.paymentSettledAt, 'transitionEvidence.paymentSettledAt', errors);
    if (!Number.isInteger(payload.settledNetCents) || payload.settledNetCents <= 0) {
      addError(errors, 'MISSING_SETTLED_NET_CENTS', 'PAID requires integer settledNetCents > 0.', String(payload.settledNetCents));
    } else if (
      Number.isInteger(payload.revenueEurCentsBefore) &&
      Number.isInteger(payload.revenueEurCentsAfter) &&
      payload.revenueEurCentsAfter !== payload.revenueEurCentsBefore + payload.settledNetCents
    ) {
      addError(
        errors,
        'REVENUE_LEDGER_MISMATCH',
        `revenueEurCentsAfter (${payload.revenueEurCentsAfter}) must equal before (${payload.revenueEurCentsBefore}) + settledNetCents (${payload.settledNetCents}).`,
        `${payload.revenueEurCentsAfter}!=${payload.revenueEurCentsBefore}+${payload.settledNetCents}`
      );
    }
  }

  if (target !== 'PAID' && target !== 'DISPUTED_OR_REFUNDED') {
    if (
      Number.isInteger(payload.revenueEurCentsBefore) &&
      Number.isInteger(payload.revenueEurCentsAfter) &&
      payload.revenueEurCentsAfter !== payload.revenueEurCentsBefore
    ) {
      addError(
        errors,
        'PREMATURE_REVENUE_RECOGNITION',
        `Revenue cannot change at stage "${target}"; only PAID settlement increments revenueEurCents.`,
        `${payload.revenueEurCentsBefore}->${payload.revenueEurCentsAfter}`
      );
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    dealId: payload.dealId,
    transition: `${payload.currentStage}->${payload.targetStage}`,
    verifiedRevenueDeltaCents: Number.isInteger(payload.revenueEurCentsAfter) && Number.isInteger(payload.revenueEurCentsBefore)
      ? payload.revenueEurCentsAfter - payload.revenueEurCentsBefore
      : null
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
