import { randomId } from './crypto.js';
import { evaluatePurchase } from './evaluator.js';
import { verifyBundleSeal } from './bundle.js';
import { DISCLAIMER, POLICY_VERSION, rulesForCode } from './citations.js';

function fmtAmount(amount, currency) {
  if (!Number.isSafeInteger(amount)) return 'an unknown amount';
  return `${amount} minor units of ${currency ?? 'the purchase currency'}`;
}

function reasonsFromEvaluation(evaluation) {
  const seen = new Set();
  const reasons = [];
  for (const finding of evaluation.findings) {
    if (seen.has(finding.code)) continue;
    seen.add(finding.code);
    reasons.push({ code: finding.code, severity: finding.severity, message: finding.message, rules: finding.rules });
  }
  return reasons;
}

function summarize({ outcome, principal_amount, merchant_amount, currency }) {
  if (outcome === 'PRINCIPAL_BEARS') {
    return `The purchase is inside the signed mandate. The principal bears ${fmtAmount(principal_amount, currency)}; the merchant may contest with the mandate and evidence.`;
  }
  if (outcome === 'MERCHANT_BEARS') {
    return `The purchase is not authorized by a valid mandate. Under ${POLICY_VERSION} the merchant bears ${fmtAmount(merchant_amount, currency)}.`;
  }
  if (outcome === 'SPLIT') {
    return `The mandate authorizes ${fmtAmount(principal_amount, currency)} and the excess of ${fmtAmount(merchant_amount, currency)} is outside it. The principal bears the authorized part; the merchant bears the excess.`;
  }
  return 'The evidence is incomplete, inconsistent or tampered. A human must review the case before any allocation.';
}

// Review a dispute from a sealed (or unsealed) evidence bundle. This is an
// evidence assessment under MS-POLICY-1, not a legal ruling.
export function reviewDispute({ bundle, now = new Date().toISOString() } = {}) {
  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) throw new Error('now must be an ISO date string.');
  const createdAt = new Date(now).toISOString();

  const base = {
    v: 'ms/1',
    kind: 'dispute_determination',
    determination_id: randomId('ms_det'),
    created_at: createdAt,
    policy_version: POLICY_VERSION,
    bundle_hash: null,
    mandate_id: null,
    mandate_hash: null,
    purchase_id: null,
    purchase_hash: null,
    outcome: 'HUMAN_REVIEW',
    disputed_amount: null,
    principal_amount: null,
    merchant_amount: null,
    currency: null,
    reasons: [],
    summary: '',
    evaluation: null,
    disclaimer: DISCLAIMER,
  };

  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return {
      ...base,
      reasons: [{ code: 'BUNDLE_MALFORMED', severity: 'integrity', message: 'No bundle object was supplied.', rules: rulesForCode('BUNDLE_MALFORMED') }],
      summary: summarize(base),
    };
  }

  if (bundle.seal !== undefined) {
    const seal = verifyBundleSeal(bundle);
    if (!seal.valid) {
      return {
        ...base,
        bundle_hash: typeof bundle.seal?.bundle_hash === 'string' ? bundle.seal.bundle_hash : null,
        reasons: [{
          code: 'BUNDLE_SEAL_INVALID',
          severity: 'integrity',
          message: `The bundle seal does not verify (${seal.error}).`,
          rules: rulesForCode('BUNDLE_SEAL_INVALID'),
        }],
        summary: summarize(base),
      };
    }
    base.bundle_hash = seal.bundle_hash;
  }

  if (typeof bundle.mandate_jws !== 'string' || !bundle.purchase || typeof bundle.purchase !== 'object') {
    return {
      ...base,
      reasons: [{ code: 'BUNDLE_MALFORMED', severity: 'integrity', message: 'A bundle needs mandate_jws and purchase.', rules: rulesForCode('BUNDLE_MALFORMED') }],
      summary: summarize(base),
    };
  }

  const evaluation = evaluatePurchase({
    mandateJws: bundle.mandate_jws,
    purchase: bundle.purchase,
    approvalJws: bundle.approval_jws,
    agentReceiptJws: bundle.agent_receipt_jws,
    priorAuthorized: bundle.prior_authorized === undefined ? [] : bundle.prior_authorized,
    now,
  });

  const amount = Number.isSafeInteger(bundle.purchase?.amount) ? bundle.purchase.amount : null;
  let outcome;
  let principal_amount;
  let merchant_amount;
  switch (evaluation.decision) {
    case 'WITHIN_MANDATE':
      outcome = 'PRINCIPAL_BEARS';
      principal_amount = amount;
      merchant_amount = 0;
      break;
    case 'PARTIAL_EXCESS':
      outcome = 'SPLIT';
      principal_amount = evaluation.authorized_amount;
      merchant_amount = evaluation.excess_amount;
      break;
    case 'OUTSIDE_MANDATE':
    case 'HUMAN_APPROVAL_REQUIRED':
      outcome = 'MERCHANT_BEARS';
      principal_amount = 0;
      merchant_amount = amount;
      break;
    default:
      outcome = 'HUMAN_REVIEW';
      principal_amount = null;
      merchant_amount = null;
  }

  const determination = {
    ...base,
    mandate_id: evaluation.mandate_id,
    mandate_hash: evaluation.mandate_hash,
    purchase_id: evaluation.purchase_id,
    purchase_hash: evaluation.purchase_hash,
    outcome,
    disputed_amount: amount,
    principal_amount,
    merchant_amount,
    currency: evaluation.currency,
    reasons: reasonsFromEvaluation(evaluation),
    evaluation,
  };
  determination.summary = summarize(determination);
  return determination;
}
