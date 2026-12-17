// x402 "exact" payment client for the hosted dispute review endpoint.
// Protocol version 2. Headers are standard base64 JSON, as the x402 spec uses.
// The facilitator does verify and settle; this module never holds user keys.
//
// Replay safety: x402 /verify is read-only and does not reserve the payment
// nonce. The chain (EIP-3009 nonce) prevents double-spend, not double-delivery.
// The server keeps a durable ledger of accepted payment payloads and dispute
// ids (src/payment-ledger.js). This module also signs Coinbase CDP facilitator
// requests when CDP API key credentials are supplied.

import crypto from 'node:crypto';
import { canonicalBytes } from './canonical.js';
import { b64urlEncode, sha256b64u } from './crypto.js';

export const X402_DEFAULTS = {
  network: 'eip155:8453',
  asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  priceUsd: '2.00',
  maxTimeoutSeconds: 300,
};

// RFC 8410 PKCS#8 wrapper for a raw 32-byte Ed25519 seed.
const CDP_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

export function usdToAtomic(priceUsd, decimals = 6) {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(String(priceUsd).trim());
  if (!match) throw new Error('priceUsd must be a positive decimal with up to 6 decimal places.');
  const frac = (match[2] ?? '').padEnd(decimals, '0');
  const atomic = (BigInt(match[1]) * 10n ** BigInt(decimals) + BigInt(frac)).toString();
  if (atomic === '0') throw new Error('priceUsd must be greater than zero.');
  return atomic;
}

export function buildX402Challenge({
  resourceUrl,
  priceUsd = X402_DEFAULTS.priceUsd,
  payTo,
  network = X402_DEFAULTS.network,
  asset = X402_DEFAULTS.asset,
  maxTimeoutSeconds = X402_DEFAULTS.maxTimeoutSeconds,
  description,
} = {}) {
  if (typeof payTo !== 'string' || payTo.length === 0) throw new Error('x402 needs a payTo address.');
  const amount = usdToAtomic(priceUsd);
  return {
    x402Version: 2,
    error: 'Payment required',
    resource: {
      url: resourceUrl,
      description: description ?? 'MandateScope dispute review',
      mimeType: 'application/json',
    },
    accepts: [
      {
        scheme: 'exact',
        network,
        amount,
        asset,
        payTo,
        maxTimeoutSeconds: Number.isSafeInteger(maxTimeoutSeconds) ? maxTimeoutSeconds : X402_DEFAULTS.maxTimeoutSeconds,
        extra: { name: 'USDC', version: '2' },
      },
    ],
  };
}

export function encodeX402Header(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

export function decodeX402Header(header) {
  if (typeof header !== 'string' || header.length === 0) throw new Error('Empty x402 header.');
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
  } catch {
    throw new Error('x402 header is not base64 JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('x402 header must decode to a JSON object.');
  }
  return parsed;
}

// Stable hash of the full signed payment payload. A retry that resends the
// same payload produces the same hash. A different payload produces a new one.
export function paymentPayloadHash(paymentPayload) {
  return 'sha256:' + sha256b64u(canonicalBytes(paymentPayload));
}

function sameAddress(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  if (/^0x[0-9a-fA-F]+$/.test(left) && /^0x[0-9a-fA-F]+$/.test(right)) {
    return left.toLowerCase() === right.toLowerCase();
  }
  return left === right;
}

// x402 v2 PaymentPayload carries the chosen requirements in `accepted`.
// Check the chosen terms against this server's requirements before verify.
export function paymentMatchesRequirements(paymentPayload, requirements) {
  if (!paymentPayload || typeof paymentPayload !== 'object' || Array.isArray(paymentPayload)) {
    return { ok: false, error: 'payment payload missing' };
  }
  if (paymentPayload.x402Version !== 2) return { ok: false, error: 'unsupported x402Version' };
  if (!paymentPayload.payload || typeof paymentPayload.payload !== 'object' || Array.isArray(paymentPayload.payload)) {
    return { ok: false, error: 'payload missing' };
  }
  const accepted = paymentPayload.accepted;
  if (!accepted || typeof accepted !== 'object' || Array.isArray(accepted)) {
    return { ok: false, error: 'accepted payment requirements missing' };
  }
  if (accepted.scheme !== requirements.scheme) return { ok: false, error: 'scheme mismatch' };
  if (accepted.network !== requirements.network) return { ok: false, error: 'network mismatch' };
  if (accepted.amount !== requirements.amount) return { ok: false, error: 'amount mismatch' };
  if (!sameAddress(accepted.asset, requirements.asset)) return { ok: false, error: 'asset mismatch' };
  if (!sameAddress(accepted.payTo, requirements.payTo)) return { ok: false, error: 'payTo mismatch' };
  return { ok: true };
}

// Coinbase CDP facilitator auth (https://api.cdp.coinbase.com/platform/v2/x402).
// Accepts a base64 Ed25519 key (32-byte seed + 32-byte public key) or an EC PEM
// private key. Returns a short-lived JWT bound to this exact method, host and path.
export function buildCdpJwt({
  apiKeyId,
  apiKeySecret,
  url,
  method = 'POST',
  nowSeconds = Math.floor(Date.now() / 1000),
  expiresIn = 120,
  nonce,
} = {}) {
  if (typeof apiKeyId !== 'string' || apiKeyId.length === 0) throw new Error('CDP API key id is required.');
  if (typeof apiKeySecret !== 'string' || apiKeySecret.length === 0) throw new Error('CDP API key secret is required.');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('CDP auth needs an absolute request URL.');
  }
  const secret = apiKeySecret.trim();
  let privateKey;
  let alg;
  if (secret.startsWith('-----BEGIN')) {
    privateKey = crypto.createPrivateKey(secret);
    alg = 'ES256';
  } else {
    const raw = Buffer.from(secret.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, ''), 'base64');
    if (raw.length !== 64) {
      throw new Error('CDP Ed25519 key secret must be base64 of 64 bytes (seed + public key).');
    }
    privateKey = crypto.createPrivateKey({
      key: Buffer.concat([CDP_PKCS8_PREFIX, raw.subarray(0, 32)]),
      format: 'der',
      type: 'pkcs8',
    });
    alg = 'EdDSA';
  }
  const header = {
    alg,
    kid: apiKeyId,
    typ: 'JWT',
    nonce: nonce ?? crypto.randomBytes(16).toString('hex'),
  };
  const claims = {
    sub: apiKeyId,
    iss: 'cdp',
    aud: ['cdp_service'],
    nbf: nowSeconds,
    iat: nowSeconds,
    exp: nowSeconds + expiresIn,
    uris: [`${String(method).toUpperCase()} ${parsed.host}${parsed.pathname}`],
  };
  const encodedHeader = b64urlEncode(Buffer.from(JSON.stringify(header), 'utf8'));
  const encodedClaims = b64urlEncode(Buffer.from(JSON.stringify(claims), 'utf8'));
  const signingInput = `${encodedHeader}.${encodedClaims}`;
  const signature = alg === 'ES256'
    ? crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), { key: privateKey, dsaEncoding: 'ieee-p1363' })
    : crypto.sign(null, Buffer.from(signingInput, 'utf8'), privateKey);
  return `${signingInput}.${signature.toString('base64url')}`;
}

async function postJson(fetchImpl, url, body, { cdpAuth = null } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (cdpAuth) {
    try {
      headers.Authorization = `Bearer ${buildCdpJwt({ ...cdpAuth, method: 'POST', url })}`;
    } catch (error) {
      return { ok: false, status: 0, error: `CDP facilitator auth failed: ${error.message}` };
    }
  }
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    return { ok: false, status: 0, error: error.message };
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    return { ok: false, status: response.status, body: data, error: data?.error ?? `facilitator HTTP ${response.status}` };
  }
  return { ok: true, status: response.status, body: data };
}

export async function verifyX402Payment({
  facilitatorUrl,
  paymentPayload,
  paymentRequirements,
  fetchImpl = fetch,
  cdpAuth = null,
}) {
  const url = `${String(facilitatorUrl).replace(/\/+$/, '')}/verify`;
  return postJson(fetchImpl, url, { x402Version: 2, paymentPayload, paymentRequirements }, { cdpAuth });
}

export async function settleX402Payment({
  facilitatorUrl,
  paymentPayload,
  paymentRequirements,
  fetchImpl = fetch,
  cdpAuth = null,
}) {
  const url = `${String(facilitatorUrl).replace(/\/+$/, '')}/settle`;
  return postJson(fetchImpl, url, { x402Version: 2, paymentPayload, paymentRequirements }, { cdpAuth });
}
