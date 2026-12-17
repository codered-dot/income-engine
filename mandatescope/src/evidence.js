import { keyIdFromPublicJwk, randomId } from './crypto.js';
import { signEnvelope, verifyEnvelope } from './envelope.js';
import { isIsoDate, verifyMandateToken } from './mandate.js';
import { hashPurchase } from './purchase.js';

export const APPROVAL_TYP = 'ms.approval+jws';
export const RECEIPT_TYP = 'ms.receipt+jws';

// Build and sign a human approval for one purchase under one mandate.
// The approver must be the principal (same id and same key as issuer).
export function createApproval(
  { mandateJws, purchase, decision = 'approve', decidedAt },
  { privateJwk, now } = {},
) {
  if (!privateJwk || typeof privateJwk.x !== 'string') throw new Error('createApproval needs the approver private JWK.');
  const checked = verifyMandateToken(mandateJws, now ? { now } : {});
  if (!checked.valid) {
    throw new Error('Mandate is not valid: ' + checked.errors.map((error) => error.code).join(', '));
  }
  const claims = checked.claims;
  if (claims.issuer.key.x !== privateJwk.x) {
    throw new Error('The approval key must be the principal key that signed the mandate.');
  }
  const publicJwk = { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x };
  const payload = {
    v: 'ms/1',
    typ: 'approval',
    id: randomId('ms_appr'),
    mandate_id: claims.id,
    mandate_hash: checked.mandate_hash,
    purchase_hash: hashPurchase(purchase),
    approver: { id: claims.issuer.id, key: publicJwk },
    decision,
    decided_at: decidedAt ?? new Date().toISOString(),
  };
  const signed = signEnvelope(payload, { privateJwk, typ: APPROVAL_TYP });
  return { jws: signed.token, payload: signed.payload, kid: signed.header.kid };
}

// Build and sign an agent action receipt. It binds the mandate, the purchase
// and the agent identity to one Ed25519 key.
export function createAgentReceipt(
  { mandateJws, purchase, action = 'checkout', at, agentId, operator },
  { privateJwk, now } = {},
) {
  if (!privateJwk || typeof privateJwk.x !== 'string') throw new Error('createAgentReceipt needs the agent private JWK.');
  const checked = verifyMandateToken(mandateJws, now ? { now } : {});
  if (!checked.valid) {
    throw new Error('Mandate is not valid: ' + checked.errors.map((error) => error.code).join(', '));
  }
  const claims = checked.claims;
  const publicJwk = { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x };
  const payload = {
    v: 'ms/1',
    typ: 'receipt',
    id: randomId('ms_rcpt'),
    mandate_id: claims.id,
    mandate_hash: checked.mandate_hash,
    purchase_hash: hashPurchase(purchase),
    agent: {
      id: agentId ?? claims.agent.id,
      operator: operator ?? claims.agent.operator,
      key: publicJwk,
    },
    action,
    at: at ?? purchase.created_at ?? new Date().toISOString(),
  };
  const signed = signEnvelope(payload, { privateJwk, typ: RECEIPT_TYP });
  return { jws: signed.token, payload: signed.payload, kid: signed.header.kid };
}

// Validate an approval token against the mandate and the purchase.
// Exported for tests and for callers that want to pre-check a token.
export function checkApproval({
  approvalJws,
  claims,
  mandateHash,
  purchaseHash,
  purchaseCreatedAt,
  clockSkewSeconds = 60,
}) {
  const errors = [];
  const err = (code, message) => errors.push({ code, message });
  if (typeof approvalJws !== 'string' || approvalJws.length === 0) {
    err('APPROVAL_MALFORMED', 'An approval token must be a compact signed string.');
    return { valid: false, errors };
  }
  const env = verifyEnvelope(approvalJws, { expectedTyp: APPROVAL_TYP });
  if (!env.valid) {
    const signatureFailure = env.error === 'bad_signature' || env.error === 'kid_mismatch';
    err(signatureFailure ? 'APPROVAL_SIGNATURE_INVALID' : 'APPROVAL_MALFORMED', `Approval token rejected (${env.error}).`);
    return { valid: false, errors };
  }
  const payload = env.payload;
  if (payload.v !== 'ms/1' || payload.typ !== 'approval') {
    err('APPROVAL_MALFORMED', 'Approval payload must have v "ms/1" and typ "approval".');
  }
  if (payload.decision !== 'approve') {
    err('APPROVAL_DECLINED', `The approval decision is ${JSON.stringify(payload.decision)}, not "approve".`);
  }
  if (
    payload.mandate_id !== claims.id
    || payload.mandate_hash !== mandateHash
    || payload.purchase_hash !== purchaseHash
  ) {
    err('APPROVAL_MISMATCH', 'The approval does not bind this mandate and this purchase.');
  }
  const approver = payload.approver;
  if (!approver || approver.id !== claims.issuer.id) {
    err('APPROVAL_MISMATCH', 'The approver must be the principal who issued the mandate.');
  } else {
    try {
      if (keyIdFromPublicJwk(approver.key) !== keyIdFromPublicJwk(claims.issuer.key)) {
        err('APPROVAL_MISMATCH', 'The approval must be signed by the principal key that signed the mandate.');
      }
    } catch {
      err('APPROVAL_MALFORMED', 'The approver key is not a valid Ed25519 key.');
    }
  }
  if (!isIsoDate(payload.decided_at)) {
    err('APPROVAL_MALFORMED', 'decided_at must be an ISO date string.');
  } else {
    const decidedMs = Date.parse(payload.decided_at);
    const skewSeconds = Number.isFinite(clockSkewSeconds) ? Math.max(0, clockSkewSeconds) : 60;
    const skewMs = skewSeconds * 1000;
    const fromMs = Date.parse(claims.valid_from);
    const untilMs = Date.parse(claims.valid_until);
    if (Number.isFinite(fromMs) && Number.isFinite(untilMs)) {
      if (decidedMs < fromMs - skewMs || decidedMs > untilMs + skewMs) {
        err('APPROVAL_OUTSIDE_WINDOW', 'The approval was given outside the mandate validity window.');
      }
    }
    const purchaseMs = Date.parse(purchaseCreatedAt);
    if (Number.isFinite(purchaseMs) && decidedMs > purchaseMs + skewMs) {
      err('APPROVAL_AFTER_PURCHASE', 'The approval was given after the purchase was created.');
    }
  }
  return { valid: errors.length === 0, errors };
}
