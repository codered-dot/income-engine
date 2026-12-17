import { b64urlDecode, b64urlEncode, generateKeyPair, keyIdFromPublicJwk } from '../src/crypto.js';
import { createMandate } from '../src/mandate.js';

export const T0 = '2026-12-17T12:00:00.000Z';

export function keyMaterial() {
  const { privateKey } = generateKeyPair();
  const jwk = privateKey.export({ format: 'jwk' });
  const publicJwk = { kty: 'OKP', crv: 'Ed25519', x: jwk.x };
  const privateJwk = { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d };
  return { kid: keyIdFromPublicJwk(publicJwk), publicJwk, privateJwk };
}

export function mandateDraft(principal, agent, overrides = {}) {
  return {
    id: 'ms_mand_TEST_0001',
    issuer: { id: 'principal:alice' },
    agent: { id: 'agent:shopper-7', operator: 'agents.example', key: agent.publicJwk },
    merchant: { allow: ['shop.example', '*.demo-shop.example'], deny: ['refunds.demo-shop.example'] },
    categories: { allow: ['footwear'], deny: ['gift-cards'] },
    items: { allow: [{ sku: 'RUN-10', name: 'Running shoes size 10', max_qty: 1, max_unit_amount: 10000 }] },
    currency: 'EUR',
    max_amount_per_txn: 10000,
    max_amount_total: 20000,
    max_transactions: 4,
    approval_over_amount: 8000,
    valid_from: '2026-12-17T00:00:00.000Z',
    valid_until: '2026-12-18T00:00:00.000Z',
    created_at: T0,
    ...overrides,
  };
}

export function setup(overrides = {}) {
  const principal = keyMaterial();
  const agent = keyMaterial();
  const created = createMandate(mandateDraft(principal, agent, overrides), { privateJwk: principal.privateJwk });
  return { principal, agent, jws: created.jws, claims: created.claims, mandate_hash: created.mandate_hash };
}

export function buy(amount, overrides = {}) {
  const base = {
    purchase_id: 'ord_1001',
    merchant: { host: 'shop.example', name: 'Example Shop' },
    currency: 'EUR',
    amount,
    items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: amount, category: 'footwear' }],
    created_at: T0,
    agent: { id: 'agent:shopper-7', operator: 'agents.example' },
  };
  return { ...base, ...overrides };
}

export function priorOf(purchase) {
  return {
    purchase_id: purchase.purchase_id,
    amount: purchase.amount,
    currency: purchase.currency,
    at: purchase.created_at,
  };
}

// Replace the payload of a compact token and keep the old signature.
export function tamperPayload(token, mutate) {
  const [header, payload, signature] = token.split('.');
  const data = JSON.parse(b64urlDecode(payload).toString('utf8'));
  mutate(data);
  return `${header}.${b64urlEncode(Buffer.from(JSON.stringify(data), 'utf8'))}.${signature}`;
}

export function tamperSignature(token) {
  const [header, payload, signature] = token.split('.');
  const bytes = b64urlDecode(signature);
  bytes[0] ^= 0x01;
  return `${header}.${payload}.${b64urlEncode(bytes)}`;
}
