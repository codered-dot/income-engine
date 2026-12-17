import { canonicalBytes } from './canonical.js';
import { sha256b64u } from './crypto.js';

// Evidence bundle and its SHA-256 seal.
// seal = {alg:"sha256", bundle_hash:"sha256:...", sealed_at}
// bundle_hash covers every member except seal.

export function createBundleDraft(input, { created_at } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('createBundleDraft needs an object.');
  }
  const { mandate_jws, purchase, approval_jws, agent_receipt_jws, prior_authorized, timeline, meta } = input;
  const draft = {
    v: 'ms.evidence/1',
    created_at: created_at ?? new Date().toISOString(),
    mandate_jws,
    purchase,
  };
  if (approval_jws !== undefined) draft.approval_jws = approval_jws;
  if (agent_receipt_jws !== undefined) draft.agent_receipt_jws = agent_receipt_jws;
  if (prior_authorized !== undefined) draft.prior_authorized = prior_authorized;
  if (timeline !== undefined) draft.timeline = timeline;
  if (meta !== undefined) draft.meta = meta;
  return draft;
}

export function sealBundle(draft, { sealed_at } = {}) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
    throw new Error('sealBundle needs an object.');
  }
  const { seal: _seal, ...rest } = draft;
  const body = {
    ...rest,
    v: 'ms.evidence/1',
    created_at: rest.created_at ?? new Date().toISOString(),
  };
  const bundleHash = 'sha256:' + sha256b64u(canonicalBytes(body));
  return {
    ...body,
    seal: {
      alg: 'sha256',
      bundle_hash: bundleHash,
      sealed_at: sealed_at ?? new Date().toISOString(),
    },
  };
}

export function verifyBundleSeal(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return { valid: false, error: 'malformed', detail: 'Bundle must be an object.' };
  }
  const { seal, ...rest } = bundle;
  if (!seal || typeof seal !== 'object' || seal.alg !== 'sha256' || typeof seal.bundle_hash !== 'string') {
    return { valid: false, error: 'missing_seal', detail: 'Bundle has no sha256 seal.' };
  }
  if (rest.v !== 'ms.evidence/1') {
    return { valid: false, error: 'unsupported_version', detail: 'Bundle v must be "ms.evidence/1".' };
  }
  let computed;
  try {
    computed = 'sha256:' + sha256b64u(canonicalBytes(rest));
  } catch (error) {
    return { valid: false, error: 'uncanonicalizable', detail: error.message };
  }
  if (computed !== seal.bundle_hash) {
    return { valid: false, error: 'hash_mismatch', expected: computed, actual: seal.bundle_hash };
  }
  return { valid: true, bundle_hash: computed };
}
