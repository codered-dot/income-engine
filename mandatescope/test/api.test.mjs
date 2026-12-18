import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createBundleDraft, sealBundle, verifyBundleSeal } from '../src/bundle.js';
import { reviewDispute } from '../src/dispute.js';
import { createServer, configFromEnv } from '../src/server.js';
import { PaymentLedger } from '../src/payment-ledger.js';
import { importPublicJwk } from '../src/crypto.js';
import {
  buildCdpJwt,
  buildX402Challenge,
  decodeX402Header,
  encodeX402Header,
  paymentMatchesRequirements,
  paymentPayloadHash,
  usdToAtomic,
} from '../src/x402.js';
import { T0, buy, keyMaterial, setup } from './helpers.mjs';

const PAY_TO = '0x000000000000000000000000000000000000dEaD';
const ASSET = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const API_KEY = 'test_team_key';

const stub = { requests: [], verifyValid: true, settleSuccess: true, verifyDelayMs: 0 };
let stubServer;
let stubBase;
let appServer;
let appBase;
let tmpDir;
let siteDir;
let registerFile;
let paymentLedgerFile;
let cdpSecret;
let cdpPublicJwk;
let sBase;
let sLimit;
let bundleInside;
let bundleSplit;
let bundleOutside;
let paymentSeq = 0;
let bundleSeq = 0;

function sealFor(s, purchase, extra = {}) {
  return sealBundle(
    createBundleDraft({ mandate_jws: s.jws, purchase, ...extra }, { created_at: T0 }),
    { sealed_at: T0 },
  );
}

function freshBundle(orderId = `ord_fresh_${++bundleSeq}`) {
  return sealFor(sBase, buy(7400, { purchase_id: orderId }));
}

function resetStub() {
  stub.requests = [];
  stub.verifyValid = true;
  stub.settleSuccess = true;
  stub.verifyDelayMs = 0;
}

function samplePayment(overrides = {}) {
  const { accepted = {}, nonce, ...rest } = overrides;
  const paymentNonce = nonce ?? `0x${(++paymentSeq).toString(16).padStart(2, '0')}`;
  return encodeX402Header({
    x402Version: 2,
    resource: {
      url: 'https://mandatescope.example/v1/disputes/review',
      description: 'MandateScope dispute review',
      mimeType: 'application/json',
    },
    accepted: {
      scheme: 'exact',
      network: 'eip155:8453',
      amount: '2000000',
      asset: ASSET,
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      extra: { name: 'USDC', version: '2' },
      ...accepted,
    },
    payload: {
      signature: '0xdeadbeef',
      authorization: {
        from: '0xbuyer',
        to: PAY_TO,
        value: '2000000',
        validAfter: '0',
        validBefore: '9999999999',
        nonce: paymentNonce,
      },
    },
    ...rest,
  });
}

function appConfig(overrides = {}) {
  return {
    apiKeys: [API_KEY],
    stripePaymentLink: 'https://buy.stripe.com/test_link',
    publicBaseUrl: 'https://mandatescope.example',
    x402: {
      payTo: PAY_TO,
      network: 'eip155:8453',
      asset: ASSET,
      priceUsd: '2.00',
      facilitatorUrl: stubBase,
      maxTimeoutSeconds: 300,
    },
    cdpAuth: { apiKeyId: 'test-cdp-key', apiKeySecret: cdpSecret },
    paymentLedgerFile,
    registerFile,
    siteDir,
    fetchImpl: fetch,
    ...overrides,
  };
}

async function call(pathname, { method = 'GET', body, rawBody, headers = {} } = {}) {
  const init = { method, headers: { ...headers } };
  if (rawBody !== undefined) {
    init.body = rawBody;
    init.headers['content-type'] = init.headers['content-type'] ?? 'application/json';
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers['content-type'] = 'application/json';
  }
  const response = await fetch(appBase + pathname, init);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, headers: response.headers, json, text };
}

before(async () => {
  stubServer = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let body = null;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    } catch {
      body = null;
    }
    stub.requests.push({ url: req.url, method: req.method, body, headers: req.headers });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/verify') {
      if (stub.verifyDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, stub.verifyDelayMs));
      res.end(JSON.stringify({ isValid: stub.verifyValid, invalidReason: stub.verifyValid ? null : 'insufficient_funds', payer: '0xbuyer' }));
      return;
    }
    if (req.url === '/settle') {
      res.end(JSON.stringify(stub.settleSuccess
        ? { success: true, transaction: '0xabc123', network: 'eip155:8453', payer: '0xbuyer' }
        : { success: false, errorReason: 'settlement_failed' }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not_found' }));
  });
  await new Promise((resolve) => stubServer.listen(0, '127.0.0.1', resolve));
  stubBase = `http://127.0.0.1:${stubServer.address().port}`;

  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mandatescope-api-'));
  registerFile = path.join(tmpDir, 'register', 'precedents.jsonl');
  paymentLedgerFile = path.join(tmpDir, 'payments', 'x402-payments.jsonl');
  siteDir = path.join(tmpDir, 'site');
  fs.mkdirSync(siteDir);
  fs.writeFileSync(path.join(siteDir, 'index.html'), '<!doctype html><html><head><title>MandateScope</title></head><body><h1>Prove what the human allowed.</h1></body></html>');
  const cdpMaterial = keyMaterial();
  cdpPublicJwk = cdpMaterial.publicJwk;
  cdpSecret = Buffer.concat([
    Buffer.from(cdpMaterial.privateJwk.d, 'base64url'),
    Buffer.from(cdpMaterial.publicJwk.x, 'base64url'),
  ]).toString('base64');

  sBase = setup();
  sLimit = setup({ approval_over_amount: undefined });
  bundleInside = sealFor(sBase, buy(7400));
  bundleSplit = sealFor(sLimit, buy(8000), { prior_authorized: [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }] });
  bundleOutside = sealFor(sBase, buy(2500, { merchant: { host: 'other.example' } }));

  appServer = createServer(appConfig());
  await new Promise((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  appBase = `http://127.0.0.1:${appServer.address().port}`;
});

after(async () => {
  await new Promise((resolve) => appServer.close(resolve));
  await new Promise((resolve) => stubServer.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('x402 helpers: USD to atomic units and challenge shape', () => {
  assert.equal(usdToAtomic('2.00'), '2000000');
  assert.equal(usdToAtomic('0.05'), '50000');
  assert.equal(usdToAtomic('19.99'), '19990000');
  assert.equal(usdToAtomic('10'), '10000000');
  assert.equal(usdToAtomic('1.123456'), '1123456');
  assert.throws(() => usdToAtomic('0'), /greater than zero/);
  assert.throws(() => usdToAtomic('abc'), /positive decimal/);
  assert.throws(() => usdToAtomic('1.1234567'), /positive decimal/);
  const challenge = { x402Version: 2, error: 'Payment required', resource: { url: 'x' }, accepts: [] };
  const decoded = decodeX402Header(encodeX402Header(challenge));
  assert.deepEqual(decoded, challenge);
  assert.throws(() => decodeX402Header('not base64 json'), /base64 JSON/);
});

test('health, descriptor, pricing, policy, keys and the static landing page', async () => {
  const health = await call('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.json, { ok: true, service: 'mandatescope', version: '1.0.0', policy_version: 'MS-POLICY-1' });

  const descriptor = await call('/.well-known/mandatescope.json');
  assert.equal(descriptor.status, 200);
  assert.equal(descriptor.json.name, 'mandatescope');
  assert.equal(descriptor.json.endpoints.review, 'POST /v1/disputes/review');
  assert.equal(descriptor.json.mcp.command, 'npx -y mandatescope mcp');
  assert.equal(descriptor.json.pricing.paid.dispute_review.price_usd, '2.00');

  const pricing = await call('/v1/pricing');
  assert.equal(pricing.status, 200);
  assert.equal(pricing.json.paid.dispute_review.price_usd, '2.00');
  assert.equal(pricing.json.paid.dispute_review.stripe_payment_link, 'https://buy.stripe.com/test_link');
  assert.equal(pricing.json.paid.dispute_review.x402.amount_atomic, '2000000');
  assert.equal(pricing.json.paid.dispute_review.x402.pay_to, PAY_TO);
  assert.equal(pricing.json.paid.dispute_review.x402.facilitator_configured, true);

  const policy = await call('/v1/policy');
  assert.equal(policy.status, 200);
  assert.equal(policy.json.policy_version, 'MS-POLICY-1');
  assert.deepEqual(Object.keys(policy.json.rules).sort(), ['MS-RULE-1', 'MS-RULE-2', 'MS-RULE-3', 'MS-RULE-4', 'MS-RULE-5', 'MS-RULE-6']);
  assert.equal(policy.json.rules['MS-RULE-1'].sources.length > 0, true);
  assert.equal(policy.json.sources.some((source) => source.url.includes('anthemis.com')), true);
  assert.match(policy.json.disclaimer, /not legal advice/);

  const keys = await call('/v1/keys');
  assert.equal(keys.status, 404);
  assert.equal(keys.json.error, 'no_evaluator_key');

  const home = await call('/');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(home.text, /Prove what the human allowed/);
  assert.match(home.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
});

test('configFromEnv reads pay-door settings and disables x402 without a payTo address', () => {
  const config = configFromEnv({
    PORT: '9000',
    MANDATESCOPE_API_KEYS: ' key_one , key_two ',
    STRIPE_PAYMENT_LINK: 'https://buy.stripe.com/abc',
    X402_PAY_TO: PAY_TO,
    X402_FACILITATOR_URL: 'https://facilitator.example',
    X402_PRICE_USD: '3.50',
    MANDATESCOPE_PUBLIC_URL: 'https://mandatescope.example/',
    MANDATESCOPE_REGISTER_FILE: '/tmp/precedents.jsonl',
    MANDATESCOPE_PAYMENT_LEDGER_FILE: '/tmp/x402-payments.jsonl',
    CDP_API_KEY_ID: 'test-key-id',
    CDP_API_KEY_SECRET: 'test-key-secret',
  });
  assert.deepEqual(config.apiKeys, ['key_one', 'key_two']);
  assert.equal(config.stripePaymentLink, 'https://buy.stripe.com/abc');
  assert.equal(config.publicBaseUrl, 'https://mandatescope.example');
  assert.equal(config.x402.priceUsd, '3.50');
  assert.equal(config.x402.payTo, PAY_TO);
  assert.equal(config.x402.network, 'eip155:8453');
  assert.equal(config.x402.asset, ASSET);
  assert.equal(config.registerFile, '/tmp/precedents.jsonl');
  assert.equal(config.paymentLedgerFile, '/tmp/x402-payments.jsonl');
  assert.deepEqual(config.cdpAuth, { apiKeyId: 'test-key-id', apiKeySecret: 'test-key-secret' });

  const bare = configFromEnv({});
  assert.equal(bare.x402, null);
  assert.equal(bare.stripePaymentLink, null);
  assert.deepEqual(bare.apiKeys, []);
  assert.equal(bare.publicBaseUrl, 'http://localhost:8787');
  assert.equal(bare.paymentLedgerFile, '');
  assert.equal(bare.cdpAuth, null);
});

test('POST /v1/verify checks signatures; POST /v1/evaluate decides scope', async () => {
  // /v1/verify checks validity against the real clock, so use a mandate that is
  // open now; the shared sBase fixture keeps its fixed 17–18 Dec 2026 window.
  const sVerify = setup({ valid_until: '2099-01-01T00:00:00.000Z' });
  const verified = await call('/v1/verify', { method: 'POST', body: { jws: sVerify.jws } });
  assert.equal(verified.status, 200);
  assert.equal(verified.json.valid, true);
  assert.equal(verified.json.typ, 'ms.mandate+jws');
  assert.equal(verified.json.mandate.valid, true);
  assert.equal(verified.json.mandate.mandate_hash, sVerify.mandate_hash);

  const invalid = await call('/v1/verify', { method: 'POST', body: { jws: 'a.b.c' } });
  assert.equal(invalid.status, 200);
  assert.equal(invalid.json.valid, false);
  assert.equal((await call('/v1/verify', { method: 'POST', body: {} })).status, 400);

  const within = await call('/v1/evaluate', { method: 'POST', body: { mandate_jws: sBase.jws, purchase: buy(7400), now: T0 } });
  assert.equal(within.status, 200);
  assert.equal(within.json.decision, 'WITHIN_MANDATE');
  assert.equal(within.json.authorized_amount, 7400);

  const needsApproval = await call('/v1/evaluate', { method: 'POST', body: { mandate_jws: sBase.jws, purchase: buy(9400), now: T0 } });
  assert.equal(needsApproval.status, 200);
  assert.equal(needsApproval.json.decision, 'HUMAN_APPROVAL_REQUIRED');

  assert.equal((await call('/v1/evaluate', { method: 'POST', body: { mandate_jws: sBase.jws } })).status, 400);
  assert.equal((await call('/v1/evaluate', { method: 'POST', rawBody: '{not json' })).status, 400);
});

test('POST /v1/bundles seals an evidence bundle', async () => {
  const bundled = await call('/v1/bundles', {
    method: 'POST',
    body: { mandate_jws: sBase.jws, purchase: buy(7400), prior_authorized: [], meta: { channel: 'api-test' } },
  });
  assert.equal(bundled.status, 200);
  assert.equal(bundled.json.v, 'ms.evidence/1');
  assert.equal(bundled.json.meta.channel, 'api-test');
  const verified = verifyBundleSeal(bundled.json);
  assert.equal(verified.valid, true);
  assert.equal(verified.bundle_hash, bundled.json.seal.bundle_hash);
  assert.equal((await call('/v1/bundles', { method: 'POST', body: { purchase: buy(7400) } })).status, 400);
});

test('POST /v1/disputes/review without payment answers 402 with an x402 challenge', async () => {
  const response = await call('/v1/disputes/review', { method: 'POST', body: { bundle: bundleInside, now: T0 } });
  assert.equal(response.status, 402);
  assert.equal(response.json.error, 'payment_required');
  assert.equal(response.json.stripe_checkout_url, 'https://buy.stripe.com/test_link');
  const header = response.headers.get('payment-required');
  assert.ok(header);
  const challenge = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
  assert.equal(challenge.x402Version, 2);
  assert.equal(challenge.accepts[0].scheme, 'exact');
  assert.equal(challenge.accepts[0].network, 'eip155:8453');
  assert.equal(challenge.accepts[0].amount, '2000000');
  assert.equal(challenge.accepts[0].asset, ASSET);
  assert.equal(challenge.accepts[0].payTo, PAY_TO);
  assert.equal(challenge.accepts[0].maxTimeoutSeconds, 300);
  assert.equal(challenge.resource.url, 'https://mandatescope.example/v1/disputes/review');
  assert.deepEqual(response.json.payment, challenge);
  assert.match(response.headers.get('link'), /rel="payment"/);
  assert.equal(stub.requests.length, 0);
});

test('POST /v1/disputes/review rejects a bad key, a bad payment header and a wrong network', async () => {
  resetStub();
  const wrongKey = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { authorization: 'Bearer not_the_key' },
    body: { bundle: bundleInside, now: T0 },
  });
  assert.equal(wrongKey.status, 402);

  const badHeader = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': 'not base64 json' },
    body: { bundle: bundleInside, now: T0 },
  });
  assert.equal(badHeader.status, 402);
  assert.equal(badHeader.json.error, 'invalid_payment');

  const wrongNetwork = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': samplePayment({ accepted: { network: 'eip155:1' } }) },
    body: { bundle: bundleInside, now: T0 },
  });
  assert.equal(wrongNetwork.status, 402);
  assert.equal(wrongNetwork.json.error, 'invalid_payment');
  assert.match(wrongNetwork.json.message, /network mismatch/);
  assert.equal(stub.requests.length, 0);
});

test('a team API key reviews a split case and the facilitator is never called', async () => {
  resetStub();
  const response = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { authorization: `Bearer ${API_KEY}` },
    body: { bundle: bundleSplit, now: T0 },
  });
  assert.equal(response.status, 200);
  assert.equal(response.json.outcome, 'SPLIT');
  assert.equal(response.json.principal_amount, 5000);
  assert.equal(response.json.merchant_amount, 3000);
  assert.equal(response.json.bundle_hash, bundleSplit.seal.bundle_hash);
  assert.equal(response.headers.get('payment-response'), null);
  assert.equal(stub.requests.length, 0);
});

test('x402 happy path: verify, review, settle, response header, durable receipt', async () => {
  resetStub();
  const payHeader = samplePayment();
  const response = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': payHeader },
    body: { bundle: bundleInside, now: T0 },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.outcome, 'PRINCIPAL_BEARS');
  assert.equal(response.json.principal_amount, 7400);

  const receiptHeader = response.headers.get('payment-response');
  assert.ok(receiptHeader);
  assert.equal(receiptHeader, response.headers.get('x-payment-response'));
  const receipt = JSON.parse(Buffer.from(receiptHeader, 'base64').toString('utf8'));
  assert.deepEqual(receipt, { success: true, transaction: '0xabc123', network: 'eip155:8453', payer: '0xbuyer' });

  assert.equal(stub.requests.length, 2);
  assert.equal(stub.requests[0].url, '/verify');
  assert.equal(stub.requests[0].body.x402Version, 2);
  assert.equal(stub.requests[0].body.paymentPayload.accepted.scheme, 'exact');
  assert.equal(stub.requests[0].body.paymentPayload.accepted.network, 'eip155:8453');
  assert.equal(stub.requests[0].body.paymentRequirements.amount, '2000000');
  assert.equal(stub.requests[0].body.paymentRequirements.payTo, PAY_TO);
  assert.match(stub.requests[0].headers.authorization, /^Bearer /);
  assert.match(stub.requests[1].headers.authorization, /^Bearer /);
  assert.equal(stub.requests[1].url, '/settle');
  assert.equal(stub.requests[1].body.paymentRequirements.amount, '2000000');

  const paymentHash = paymentPayloadHash(decodeX402Header(payHeader));
  const ledger = new PaymentLedger(paymentLedgerFile);
  assert.equal(ledger.hasPayment(paymentHash), true);
  const record = ledger.list().find((entry) => entry.payment_hash === paymentHash);
  assert.ok(record);
  assert.match(record.dispute_id, /^sha256:/);
  assert.equal(record.amount, '2000000');
  assert.equal(record.asset, ASSET);
  assert.equal(record.transaction, '0xabc123');
  assert.equal(ledger.hasDispute(record.dispute_id), true);
});

test('x402 with the PAYMENT-SIGNATURE header alias also works', async () => {
  resetStub();
  const response = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': samplePayment() },
    body: { bundle: bundleOutside, now: T0 },
  });
  assert.equal(response.status, 200, JSON.stringify(response.json));
  assert.equal(response.json.outcome, 'MERCHANT_BEARS');
  assert.equal(stub.requests.length, 2);
});

test('x402 facilitator rejection returns 402 and never settles', async () => {
  resetStub();
  stub.verifyValid = false;
  const response = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': samplePayment() },
    body: { bundle: freshBundle('ord_reject'), now: T0 },
  });
  assert.equal(response.status, 402);
  assert.equal(response.json.error, 'payment_verification_failed');
  assert.match(response.json.message, /insufficient_funds/);
  assert.equal(stub.requests.length, 1);
  assert.equal(stub.requests[0].url, '/verify');
});

test('x402 settlement failure returns 502 and no determination', async () => {
  resetStub();
  stub.settleSuccess = false;
  const payHeader = samplePayment();
  const response = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': payHeader },
    body: { bundle: freshBundle('ord_settlefail'), now: T0 },
  });
  assert.equal(response.status, 502);
  assert.equal(response.json.error, 'settlement_failed');
  assert.equal(response.json.outcome, undefined);
  assert.deepEqual(stub.requests.map((request) => request.url), ['/verify', '/settle']);
  assert.equal(new PaymentLedger(paymentLedgerFile).hasPayment(paymentPayloadHash(decodeX402Header(payHeader))), false);
});

test('x402 helper: strict accepted terms, CDP Ed25519 and ES256 JWT signatures', () => {
  const challenge = buildX402Challenge({
    resourceUrl: 'https://mandatescope.example/v1/disputes/review',
    payTo: PAY_TO,
    priceUsd: '2.00',
  }).accepts[0];
  const payload = decodeX402Header(samplePayment());
  assert.equal(paymentMatchesRequirements(payload, challenge).ok, true);
  assert.match(paymentMatchesRequirements(payload, { ...challenge, payTo: '0x0000000000000000000000000000000000000001' }).error, /payTo mismatch/);
  assert.match(paymentMatchesRequirements(payload, { ...challenge, amount: '3000000' }).error, /amount mismatch/);
  assert.match(paymentMatchesRequirements(payload, { ...challenge, asset: '0x0000000000000000000000000000000000000002' }).error, /asset mismatch/);
  const missingAccepted = decodeX402Header(samplePayment());
  delete missingAccepted.accepted;
  assert.match(paymentMatchesRequirements(missingAccepted, challenge).error, /accepted payment requirements missing/);

  const nowSeconds = Math.floor(Date.parse(T0) / 1000);
  const jwt = buildCdpJwt({
    apiKeyId: 'test-cdp-key',
    apiKeySecret: cdpSecret,
    url: 'https://api.cdp.coinbase.com/platform/v2/x402/verify',
    nowSeconds,
    nonce: 'test-nonce-1',
  });
  const [headerB64, payloadB64, signatureB64] = jwt.split('.');
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  assert.deepEqual(header, { alg: 'EdDSA', kid: 'test-cdp-key', typ: 'JWT', nonce: 'test-nonce-1' });
  assert.equal(claims.sub, 'test-cdp-key');
  assert.equal(claims.iss, 'cdp');
  assert.deepEqual(claims.aud, ['cdp_service']);
  assert.deepEqual(claims.uris, ['POST api.cdp.coinbase.com/platform/v2/x402/verify']);
  assert.equal(claims.nbf, nowSeconds);
  assert.equal(claims.iat, nowSeconds);
  assert.equal(claims.exp, nowSeconds + 120);
  const publicKey = importPublicJwk(cdpPublicJwk);
  assert.equal(crypto.verify(null, Buffer.from(`${headerB64}.${payloadB64}`), publicKey, Buffer.from(signatureB64, 'base64url')), true);

  const { publicKey: ecPublicKey, privateKey: ecPrivateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ecSecret = ecPrivateKey.export({ type: 'pkcs8', format: 'pem' });
  const ecJwt = buildCdpJwt({
    apiKeyId: 'test-ec-key',
    apiKeySecret: ecSecret,
    url: 'https://api.cdp.coinbase.com/platform/v2/x402/settle',
    nowSeconds,
    nonce: 'test-nonce-2',
  });
  const [ecHeaderB64, ecPayloadB64, ecSignatureB64] = ecJwt.split('.');
  assert.equal(JSON.parse(Buffer.from(ecHeaderB64, 'base64url').toString('utf8')).alg, 'ES256');
  assert.equal(crypto.verify(
    'sha256',
    Buffer.from(`${ecHeaderB64}.${ecPayloadB64}`),
    { key: ecPublicKey, dsaEncoding: 'ieee-p1363' },
    Buffer.from(ecSignatureB64, 'base64url'),
  ), true);
});

test('x402 replay: a used payment payload is refused even when the facilitator still accepts it', async () => {
  resetStub();
  const bundle = freshBundle('ord_replay');
  const payHeader = samplePayment();
  const first = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': payHeader },
    body: { bundle, now: T0 },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(stub.requests.length, 2);
  const callsAfterFirst = stub.requests.length;

  resetStub();
  const replaySame = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': payHeader },
    body: { bundle, now: T0 },
  });
  assert.equal(replaySame.status, 409);
  assert.equal(replaySame.json.error, 'payment_replayed');
  assert.equal(replaySame.headers.get('payment-response'), null);

  const replayNewDispute = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': payHeader },
    body: { bundle: freshBundle('ord_replay_other'), now: T0 },
  });
  assert.equal(replayNewDispute.status, 409);
  assert.equal(replayNewDispute.json.error, 'payment_replayed');
  assert.equal(stub.requests.length, 0, 'replay must be refused before verify or settle');
  assert.equal(callsAfterFirst, 2);
});

test('x402 replay: one accepted payment per dispute id refuses a second new payment', async () => {
  resetStub();
  const bundle = freshBundle('ord_twice');
  const first = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': samplePayment() },
    body: { bundle, now: T0 },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(stub.requests.length, 2);
  const ledger = new PaymentLedger(paymentLedgerFile);
  const countBefore = ledger.count();

  const second = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': samplePayment() },
    body: { bundle, now: T0 },
  });
  assert.equal(second.status, 409);
  assert.equal(second.json.error, 'dispute_already_paid');
  assert.equal(stub.requests.length, 2, 'the second payment must not reach verify or settle');
  assert.equal(new PaymentLedger(paymentLedgerFile).count(), countBefore);
});

test('x402 replay: the ledger survives a restart and still refuses the old payload', async () => {
  resetStub();
  const bundle = freshBundle('ord_restart');
  const payHeader = samplePayment();
  const first = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { 'x-payment': payHeader },
    body: { bundle, now: T0 },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));

  const restarted = createServer(appConfig());
  await new Promise((resolve) => restarted.listen(0, '127.0.0.1', resolve));
  const restartedBase = `http://127.0.0.1:${restarted.address().port}`;
  try {
    const response = await fetch(restartedBase + '/v1/disputes/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-payment': payHeader },
      body: JSON.stringify({ bundle, now: T0 }),
    });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.error, 'payment_replayed');
    assert.equal(stub.requests.length, 2);
  } finally {
    await new Promise((resolve) => restarted.close(resolve));
  }
});

test('x402 replay: two in-flight requests with the same payload allow only one', async () => {
  resetStub();
  stub.verifyDelayMs = 150;
  const bundle = freshBundle('ord_race');
  const payHeader = samplePayment();
  const responses = await Promise.all([
    call('/v1/disputes/review', {
      method: 'POST',
      headers: { 'x-payment': payHeader },
      body: { bundle, now: T0 },
    }),
    call('/v1/disputes/review', {
      method: 'POST',
      headers: { 'x-payment': payHeader },
      body: { bundle, now: T0 },
    }),
  ]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);
  const blocked = responses.find((response) => response.status === 409);
  assert.equal(blocked.json.error, 'payment_in_progress');
  assert.equal(stub.requests.length, 2);
});

test('a paid review can publish an anonymized precedent; the register reads it back', async () => {
  resetStub();
  const before = await call('/v1/precedents');
  assert.equal(before.status, 200);
  assert.equal(before.json.count, 0);

  const reviewed = await call('/v1/disputes/review', {
    method: 'POST',
    headers: { authorization: `Bearer ${API_KEY}` },
    body: { bundle: bundleInside, now: T0, publish_precedent: true, precedent: { category: 'footwear', region: 'EU' } },
  });
  assert.equal(reviewed.status, 200);
  assert.match(reviewed.json.precedent.precedent_id, /^ms_prec_/);

  const list = await call('/v1/precedents');
  assert.equal(list.json.count, 1);
  const record = list.json.precedents[0];
  assert.equal(record.precedent_id, reviewed.json.precedent.precedent_id);
  assert.equal(record.outcome, 'PRINCIPAL_BEARS');
  const serialized = JSON.stringify(record);
  assert.equal(serialized.includes('ord_1001'), false);
  assert.equal(serialized.includes('ms_mand_TEST_0001'), false);
  assert.equal(serialized.includes('shop.example'), false);

  const one = await call(`/v1/precedents/${record.precedent_id}`);
  assert.equal(one.status, 200);
  assert.equal(one.json.precedent_id, record.precedent_id);
  assert.equal((await call('/v1/precedents/ms_prec_missing')).status, 404);
});

test('POST /v1/precedents needs a key and the register filters by outcome and code', async () => {
  const outsideDetermination = reviewDispute({ bundle: bundleOutside, now: T0 });
  const unauthorized = await call('/v1/precedents', { method: 'POST', body: { determination: outsideDetermination, precedent: { category: 'books' } } });
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('www-authenticate'), 'Bearer');

  const invalid = await call('/v1/precedents', {
    method: 'POST',
    headers: { authorization: `Bearer ${API_KEY}` },
    body: { determination: { kind: 'wrong' } },
  });
  assert.equal(invalid.status, 400);

  const created = await call('/v1/precedents', {
    method: 'POST',
    headers: { authorization: `Bearer ${API_KEY}` },
    body: { determination: outsideDetermination, precedent: { category: 'books', region: 'EU' } },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.outcome, 'MERCHANT_BEARS');
  assert.deepEqual(created.json.reason_codes, ['MERCHANT_NOT_ALLOWED']);

  const byOutcome = await call('/v1/precedents?outcome=MERCHANT_BEARS');
  assert.equal(byOutcome.json.count, 1);
  assert.equal(byOutcome.json.precedents[0].outcome, 'MERCHANT_BEARS');
  const byCode = await call('/v1/precedents?code=MERCHANT_NOT_ALLOWED');
  assert.equal(byCode.json.count, 1);
  const byWrong = await call('/v1/precedents?outcome=SPLIT');
  assert.equal(byWrong.json.count, 0);
  const limited = await call('/v1/precedents?limit=1');
  assert.equal(limited.json.count, 1);
});

test('large bodies are refused with 413, unknown routes return JSON 404', async () => {
  const big = JSON.stringify({ mandate_jws: 'x', purchase: { pad: 'y'.repeat(1_100_000) } });
  const tooLarge = await call('/v1/evaluate', { method: 'POST', rawBody: big });
  assert.equal(tooLarge.status, 413);
  assert.equal(tooLarge.json.error, 'invalid_request');

  const missing = await call('/v1/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error, 'not_found');
});

test('a bare server without x402 or register degrades cleanly; evaluator keys load from file', async () => {
  const material = keyMaterial();
  const keyFile = path.join(tmpDir, 'evaluator-key.json');
  fs.writeFileSync(keyFile, JSON.stringify({ privateJwk: material.privateJwk }));

  assert.throws(() => createServer({ x402: { payTo: '', priceUsd: '2.00' } }), /payTo/);
  assert.throws(() => createServer({ x402: { payTo: PAY_TO, priceUsd: '2.00' } }), /ledger/);
  assert.throws(() => createServer({ evaluatorKeyFile: path.join(tmpDir, 'missing.json') }), /ENOENT|no such file/);

  const siteDir = path.join(tmpDir, 'site');
  const bare = createServer({ evaluatorKeyFile: keyFile, siteDir });
  await new Promise((resolve) => bare.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${bare.address().port}`;
  try {
    const keys = await fetch(base + '/v1/keys');
    assert.equal(keys.status, 200);
    const keyBody = await keys.json();
    assert.equal(keyBody.kid, material.kid);
    assert.equal(keyBody.publicJwk.x, material.publicJwk.x);

    const pricing = await (await fetch(base + '/v1/pricing')).json();
    assert.equal(pricing.paid.dispute_review.x402, null);
    assert.equal(pricing.paid.dispute_review.stripe_payment_link, null);

    const precedents = await (await fetch(base + '/v1/precedents')).json();
    assert.deepEqual(precedents, { count: 0, precedents: [] });

    const review = await fetch(base + '/v1/disputes/review', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bundle: bundleInside, now: T0 }),
    });
    assert.equal(review.status, 402);
    const body = await review.json();
    assert.equal(body.error, 'payment_required');
    assert.equal(body.payment, null);
    assert.equal(body.stripe_checkout_url, null);

    const publish = await fetch(base + '/v1/precedents', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ determination: reviewDispute({ bundle: bundleInside, now: T0 }) }),
    });
    assert.equal(publish.status, 401);
  } finally {
    await new Promise((resolve) => bare.close(resolve));
  }
});
