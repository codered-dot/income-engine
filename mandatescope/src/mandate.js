import { canonicalBytes } from './canonical.js';
import { keyIdFromPublicJwk, randomId, sha256b64u } from './crypto.js';
import { signEnvelope, verifyEnvelope } from './envelope.js';

export const MANDATE_TYP = 'ms.mandate+jws';
export const DEFAULT_CLOCK_SKEW_SECONDS = 60;

export const CURRENCY_RE = /^[A-Z]{3}$/;
export const HOST_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const ISO_DATE_RE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function isIsoDate(value) {
  return typeof value === 'string' && ISO_DATE_RE.test(value) && !Number.isNaN(Date.parse(value));
}

export function hashClaims(claims) {
  return 'sha256:' + sha256b64u(canonicalBytes(claims));
}

export function isHostPattern(value) {
  if (typeof value !== 'string' || value.length > 255) return false;
  const raw = value.startsWith('*.') ? value.slice(2) : value;
  return HOST_RE.test(raw);
}

function keysAreValid(jwk, errors, label) {
  if (!isPlainObject(jwk)) {
    errors.push({ code: 'MANDATE_MALFORMED', message: `${label} must be an OKP Ed25519 JWK.` });
    return false;
  }
  try {
    keyIdFromPublicJwk(jwk);
    return true;
  } catch (error) {
    errors.push({ code: 'MANDATE_MALFORMED', message: `${label} is not a valid Ed25519 key: ${error.message}` });
    return false;
  }
}

// Validate mandate claims. Returns every structural error and every time
// error so the caller can show one complete list.
export function validateMandateClaims(
  claims,
  { now = new Date().toISOString(), clockSkewSeconds = DEFAULT_CLOCK_SKEW_SECONDS } = {},
) {
  const errors = [];
  const err = (code, message) => errors.push({ code, message });

  if (!isPlainObject(claims)) {
    err('MANDATE_MALFORMED', 'Mandate claims must be a JSON object.');
    return { valid: false, errors };
  }
  const nowMs = typeof now === 'string' ? Date.parse(now) : Number.NaN;
  if (Number.isNaN(nowMs)) err('MANDATE_MALFORMED', 'now must be an ISO date string.');
  if (claims.v !== 'ms/1') err('MANDATE_MALFORMED', 'Mandate version must be "ms/1".');
  if (claims.typ !== 'mandate') err('MANDATE_MALFORMED', 'Mandate payload typ must be "mandate".');
  if (typeof claims.id !== 'string' || claims.id.trim().length < 3) {
    err('MANDATE_MALFORMED', 'Mandate id must be a string of at least 3 characters.');
  }
  if (claims.created_at !== undefined && !isIsoDate(claims.created_at)) {
    err('MANDATE_MALFORMED', 'created_at must be an ISO date string.');
  }

  // Issuer (the principal).
  if (!isPlainObject(claims.issuer) || typeof claims.issuer.id !== 'string' || claims.issuer.id.length === 0) {
    err('MANDATE_MALFORMED', 'issuer.id must be a non-empty string.');
  }
  keysAreValid(claims.issuer?.key, errors, 'issuer.key');

  // Agent.
  if (!isPlainObject(claims.agent) || typeof claims.agent.id !== 'string' || claims.agent.id.length === 0) {
    err('MANDATE_MALFORMED', 'agent.id must be a non-empty string.');
  } else {
    if (typeof claims.agent.operator !== 'string' || claims.agent.operator.length === 0) {
      err('MANDATE_MALFORMED', 'agent.operator must be a non-empty string.');
    }
    if (claims.agent.key !== undefined) keysAreValid(claims.agent.key, errors, 'agent.key');
  }

  // Money bounds.
  if (typeof claims.currency !== 'string' || !CURRENCY_RE.test(claims.currency)) {
    err('MANDATE_MALFORMED', 'currency must be a three-letter uppercase ISO 4217 code.');
  }
  if (!Number.isSafeInteger(claims.max_amount_per_txn) || claims.max_amount_per_txn <= 0) {
    err('MANDATE_MALFORMED', 'max_amount_per_txn must be a positive integer in minor units.');
  }
  if (claims.max_amount_total !== undefined && (!Number.isSafeInteger(claims.max_amount_total) || claims.max_amount_total <= 0)) {
    err('MANDATE_MALFORMED', 'max_amount_total must be a positive integer in minor units when present.');
  }
  if (claims.max_transactions !== undefined && (!Number.isSafeInteger(claims.max_transactions) || claims.max_transactions < 1)) {
    err('MANDATE_MALFORMED', 'max_transactions must be an integer of at least 1 when present.');
  }
  if (claims.approval_over_amount !== undefined && (!Number.isSafeInteger(claims.approval_over_amount) || claims.approval_over_amount < 0)) {
    err('MANDATE_MALFORMED', 'approval_over_amount must be a non-negative integer when present.');
  }
  if (claims.requires_human_approval !== undefined && typeof claims.requires_human_approval !== 'boolean') {
    err('MANDATE_MALFORMED', 'requires_human_approval must be a boolean when present.');
  }
  if (claims.one_time !== undefined && typeof claims.one_time !== 'boolean') {
    err('MANDATE_MALFORMED', 'one_time must be a boolean when present.');
  }
  if (claims.one_time === true && Number.isSafeInteger(claims.max_transactions) && claims.max_transactions > 1) {
    err('MANDATE_MALFORMED', 'A one_time mandate cannot allow more than one transaction.');
  }

  // Merchants: an allow list is mandatory. Deny always wins.
  if (!isPlainObject(claims.merchant) || !Array.isArray(claims.merchant.allow) || claims.merchant.allow.length === 0) {
    err('MANDATE_MALFORMED', 'merchant.allow must be a non-empty array of host patterns.');
  } else {
    for (const pattern of claims.merchant.allow) {
      if (!isHostPattern(pattern)) err('MANDATE_MALFORMED', `Invalid merchant.allow pattern: ${JSON.stringify(pattern)}`);
    }
  }
  if (claims.merchant?.deny !== undefined) {
    if (!Array.isArray(claims.merchant.deny)) err('MANDATE_MALFORMED', 'merchant.deny must be an array when present.');
    else {
      for (const pattern of claims.merchant.deny) {
        if (!isHostPattern(pattern)) err('MANDATE_MALFORMED', `Invalid merchant.deny pattern: ${JSON.stringify(pattern)}`);
      }
    }
  }

  // Categories (optional).
  if (claims.categories !== undefined) {
    if (!isPlainObject(claims.categories)) err('MANDATE_MALFORMED', 'categories must be an object when present.');
    else {
      for (const side of ['allow', 'deny']) {
        if (claims.categories[side] !== undefined) {
          if (!Array.isArray(claims.categories[side]) || claims.categories[side].some((c) => typeof c !== 'string' || c.length === 0)) {
            err('MANDATE_MALFORMED', `categories.${side} must be an array of non-empty strings.`);
          }
        }
      }
    }
  }

  // Items (optional allow list).
  if (claims.items !== undefined) {
    if (!isPlainObject(claims.items)) err('MANDATE_MALFORMED', 'items must be an object when present.');
    else {
      if (claims.items.allow !== undefined) {
        if (!Array.isArray(claims.items.allow) || claims.items.allow.length === 0) {
          err('MANDATE_MALFORMED', 'items.allow must be a non-empty array when present.');
        } else {
          for (const entry of claims.items.allow) {
            if (!isPlainObject(entry)) {
              err('MANDATE_MALFORMED', 'Each items.allow entry must be an object.');
              continue;
            }
            const hasId = ['sku', 'gtin', 'name'].some((key) => typeof entry[key] === 'string' && entry[key].length > 0);
            if (!hasId) err('MANDATE_MALFORMED', 'Each items.allow entry needs sku, gtin or name.');
            if (entry.max_qty !== undefined && (!Number.isSafeInteger(entry.max_qty) || entry.max_qty < 1)) {
              err('MANDATE_MALFORMED', 'items.allow.max_qty must be an integer of at least 1.');
            }
            if (entry.max_unit_amount !== undefined && (!Number.isSafeInteger(entry.max_unit_amount) || entry.max_unit_amount < 0)) {
              err('MANDATE_MALFORMED', 'items.allow.max_unit_amount must be a non-negative integer.');
            }
          }
        }
      }
      if (claims.items.require_match !== undefined && typeof claims.items.require_match !== 'boolean') {
        err('MANDATE_MALFORMED', 'items.require_match must be a boolean when present.');
      }
    }
  }

  // Validity window.
  const from = Date.parse(claims.valid_from);
  const until = Date.parse(claims.valid_until);
  if (!isIsoDate(claims.valid_from)) err('MANDATE_MALFORMED', 'valid_from must be an ISO date string.');
  if (!isIsoDate(claims.valid_until)) err('MANDATE_MALFORMED', 'valid_until must be an ISO date string.');
  if (isIsoDate(claims.valid_from) && isIsoDate(claims.valid_until)) {
    if (from >= until) {
      err('MANDATE_VALIDITY_INVERTED', 'valid_until must be after valid_from.');
    } else {
      const skewSeconds = Number.isFinite(clockSkewSeconds) ? Math.max(0, clockSkewSeconds) : DEFAULT_CLOCK_SKEW_SECONDS;
      const skewMs = skewSeconds * 1000;
      if (!Number.isNaN(nowMs) && nowMs + skewMs < from) err('MANDATE_NOT_YET_VALID', `The mandate is not valid before ${claims.valid_from}.`);
      if (!Number.isNaN(nowMs) && nowMs - skewMs > until) err('MANDATE_EXPIRED', `The mandate expired at ${claims.valid_until}.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

// Create and sign a mandate. The issuer key is embedded from privateJwk.
export function createMandate(claims, { privateJwk } = {}) {
  if (!privateJwk || typeof privateJwk.x !== 'string') {
    throw new Error('createMandate needs the principal private JWK.');
  }
  const issuer = { ...(claims?.issuer ?? {}), key: { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x } };
  const draft = {
    ...claims,
    v: 'ms/1',
    typ: 'mandate',
    id: claims?.id ?? randomId('ms_mand'),
    created_at: claims?.created_at ?? new Date().toISOString(),
    issuer,
  };
  const signed = signEnvelope(draft, { privateJwk, typ: MANDATE_TYP });
  return {
    jws: signed.token,
    claims: signed.payload,
    mandate_hash: hashClaims(signed.payload),
    kid: signed.header.kid,
  };
}

// Verify a signed mandate: envelope, signature, structure and validity window.
export function verifyMandateToken(
  jws,
  { now = new Date().toISOString(), clockSkewSeconds = DEFAULT_CLOCK_SKEW_SECONDS } = {},
) {
  if (typeof jws !== 'string' || jws.length === 0) {
    return {
      valid: false,
      errors: [{ code: 'MANDATE_MISSING', message: 'No mandate token was provided.' }],
      claims: null,
      kid: null,
      mandate_hash: null,
    };
  }
  const env = verifyEnvelope(jws, { expectedTyp: MANDATE_TYP });
  if (!env.valid) {
    const signatureFailure = env.error === 'bad_signature' || env.error === 'kid_mismatch';
    const code = signatureFailure ? 'MANDATE_SIGNATURE_INVALID' : 'MANDATE_MALFORMED';
    return {
      valid: false,
      errors: [{ code, message: `Mandate token rejected (${env.error}).`, detail: env.detail }],
      claims: null,
      kid: null,
      mandate_hash: null,
    };
  }
  const claims = env.payload;
  const checked = validateMandateClaims(claims, { now, clockSkewSeconds });
  return {
    valid: checked.valid,
    errors: checked.errors,
    claims,
    kid: env.kid,
    mandate_hash: hashClaims(claims),
  };
}
