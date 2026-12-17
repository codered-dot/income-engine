import crypto from 'node:crypto';

// Ed25519 keys, base64url helpers, SHA-256 digests and key identifiers.
// Node's built-in crypto is the only dependency.

const B64URL_RE = /^[A-Za-z0-9_-]*$/;

export function b64urlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

export function b64urlDecode(value) {
  if (typeof value !== 'string' || !B64URL_RE.test(value)) {
    throw new Error('Invalid base64url string.');
  }
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) {
    throw new Error('Non-canonical base64url string.');
  }
  return bytes;
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function sha256b64u(value) {
  return crypto.createHash('sha256').update(value).digest('base64url');
}

export function generateKeyPair() {
  return crypto.generateKeyPairSync('ed25519');
}

export function publicJwkFromPrivate(privateJwk) {
  return { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x };
}

export function importPublicJwk(jwk) {
  if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519') {
    throw new Error('A public key must be an OKP Ed25519 JWK.');
  }
  const raw = b64urlDecode(jwk.x);
  if (raw.length !== 32) throw new Error('An Ed25519 public key must be 32 bytes.');
  return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x }, format: 'jwk' });
}

export function importPrivateJwk(jwk) {
  if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'OKP' || jwk.crv !== 'Ed25519') {
    throw new Error('A private key must be an OKP Ed25519 JWK.');
  }
  const d = b64urlDecode(jwk.d);
  const x = b64urlDecode(jwk.x);
  if (d.length !== 32 || x.length !== 32) throw new Error('An Ed25519 private key needs 32-byte d and x.');
  return crypto.createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d }, format: 'jwk' });
}

// Key id: "ms_key_" + base64url(SHA-256(SPKI DER)). Stable across platforms.
export function keyIdFromPublicJwk(jwk) {
  const key = importPublicJwk(jwk);
  const der = key.export({ format: 'der', type: 'spki' });
  return 'ms_key_' + sha256b64u(der);
}

export function signBytes(bytes, privateKey) {
  return crypto.sign(null, bytes, privateKey);
}

export function verifyBytes(bytes, signature, publicKey) {
  try {
    return crypto.verify(null, bytes, publicKey, signature);
  } catch {
    return false;
  }
}

export function randomId(prefix, byteLength = 12) {
  return `${prefix}_${b64urlEncode(crypto.randomBytes(byteLength))}`;
}

export function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}
