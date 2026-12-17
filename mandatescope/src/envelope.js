import { canonicalBytes } from './canonical.js';
import {
  b64urlDecode,
  b64urlEncode,
  importPrivateJwk,
  importPublicJwk,
  keyIdFromPublicJwk,
  publicJwkFromPrivate,
  signBytes,
  verifyBytes,
} from './crypto.js';

// Compact signed envelopes:
//   base64url(header) "." base64url(canonical(payload)) "." base64url(signature)
// header = {"alg":"EdDSA","typ":"ms.mandate+jws","kid":"ms_key_..."}
// The signing input is the ASCII of the first two parts, as in JWS.

export class EnvelopeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function signEnvelope(payload, { privateJwk, typ, kid } = {}) {
  if (!privateJwk) throw new EnvelopeError('missing_key', 'signEnvelope needs a private JWK.');
  if (!typ) throw new EnvelopeError('missing_typ', 'signEnvelope needs a typ.');
  const publicJwk = publicJwkFromPrivate(privateJwk);
  const header = { alg: 'EdDSA', typ, kid: kid ?? keyIdFromPublicJwk(publicJwk) };
  const headerB64 = b64urlEncode(Buffer.from(JSON.stringify(header), 'utf8'));
  const payloadBytes = canonicalBytes(payload);
  const payloadB64 = b64urlEncode(payloadBytes);
  const signingInput = Buffer.from(headerB64 + '.' + payloadB64, 'ascii');
  const signature = signBytes(signingInput, importPrivateJwk(privateJwk));
  return {
    token: `${headerB64}.${payloadB64}.${b64urlEncode(signature)}`,
    header,
    payload: JSON.parse(payloadBytes.toString('utf8')),
    payloadB64,
  };
}

export function parseEnvelope(token) {
  if (typeof token !== 'string') throw new EnvelopeError('malformed_token', 'Token is not a string.');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw new EnvelopeError('malformed_token', 'Token must have three non-empty parts.');
  }
  let header;
  let payload;
  let signature;
  try {
    header = JSON.parse(b64urlDecode(parts[0]).toString('utf8'));
  } catch {
    throw new EnvelopeError('malformed_header', 'Header is not base64url JSON.');
  }
  try {
    payload = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
  } catch {
    throw new EnvelopeError('malformed_payload', 'Payload is not base64url JSON.');
  }
  try {
    signature = b64urlDecode(parts[2]);
  } catch {
    throw new EnvelopeError('malformed_signature', 'Signature is not base64url.');
  }
  if (!header || typeof header !== 'object' || Array.isArray(header)) {
    throw new EnvelopeError('malformed_header', 'Header must be a JSON object.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new EnvelopeError('malformed_payload', 'Payload must be a JSON object.');
  }
  return {
    header,
    payload,
    signature,
    signingInput: Buffer.from(parts[0] + '.' + parts[1], 'ascii'),
  };
}

const TYP_KEY = {
  'ms.mandate+jws': (payload) => payload.issuer?.key,
  'ms.approval+jws': (payload) => payload.approver?.key,
  'ms.receipt+jws': (payload) => payload.agent?.key,
};

// verifyEnvelope checks structure, algorithm, typ, key id and signature.
// The public key comes from the caller, or from the embedded key that belongs
// to the token type: issuer.key for a mandate, approver.key for an approval,
// agent.key for a receipt. Another member of the payload cannot nominate a key.
export function verifyEnvelope(token, { publicJwk, expectedTyp } = {}) {
  let env;
  try {
    env = parseEnvelope(token);
  } catch (error) {
    return { valid: false, error: error.code ?? 'malformed_token', detail: error.message };
  }
  const header = env.header;
  if (header.alg !== 'EdDSA') {
    return { valid: false, error: 'unsupported_alg', detail: 'Only EdDSA is supported.' };
  }
  if (expectedTyp && header.typ !== expectedTyp) {
    return { valid: false, error: 'unexpected_typ', detail: `Expected ${expectedTyp}, got ${String(header.typ)}.` };
  }
  const typForKey = expectedTyp ?? (typeof header.typ === 'string' ? header.typ : '');
  const pick = Object.hasOwn(TYP_KEY, typForKey) ? TYP_KEY[typForKey] : null;
  const embedded = pick
    ? pick(env.payload)
    : (env.payload.issuer?.key ?? env.payload.approver?.key ?? env.payload.agent?.key ?? null);
  const keyJwk = publicJwk ?? embedded ?? null;
  if (!keyJwk || typeof keyJwk !== 'object') {
    return { valid: false, error: 'no_key', detail: 'No public key is available for this token.' };
  }
  let key;
  let kid;
  let normalized;
  try {
    normalized = { kty: 'OKP', crv: 'Ed25519', x: keyJwk.x };
    key = importPublicJwk(normalized);
    kid = keyIdFromPublicJwk(normalized);
  } catch (error) {
    return { valid: false, error: 'invalid_key', detail: error.message };
  }
  if (typeof header.kid !== 'string' || header.kid !== kid) {
    return { valid: false, error: 'kid_mismatch', detail: 'Header kid does not match the public key.', kid };
  }
  if (!verifyBytes(env.signingInput, env.signature, key)) {
    return { valid: false, error: 'bad_signature', detail: 'Signature does not verify.' };
  }
  return { valid: true, header, payload: env.payload, kid, publicJwk: normalized };
}
