import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyEnvelope } from './envelope.js';
import { verifyMandateToken } from './mandate.js';
import { evaluatePurchase } from './evaluator.js';
import { createBundleDraft, sealBundle } from './bundle.js';
import { reviewDispute } from './dispute.js';
import { createPrecedent, RegisterStore } from './precedent.js';
import { DISCLAIMER, POLICY_VERSION, SOURCES, rulesWithSources } from './citations.js';
import { timingSafeEqualString, keyIdFromPublicJwk, sha256b64u } from './crypto.js';
import { canonicalBytes } from './canonical.js';
import { PaymentLedger } from './payment-ledger.js';
import {
  X402_DEFAULTS,
  buildX402Challenge,
  decodeX402Header,
  encodeX402Header,
  paymentMatchesRequirements,
  paymentPayloadHash,
  settleX402Payment,
  usdToAtomic,
  verifyX402Payment,
} from './x402.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const VERSION = '1.0.0';
export const SERVICE_NAME = 'mandatescope';
const BODY_LIMIT = 1_000_000;

export function configFromEnv(env = process.env) {
  const port = Number(env.PORT || 8787);
  const x402 = env.X402_PAY_TO
    ? {
      payTo: env.X402_PAY_TO,
      network: env.X402_NETWORK || X402_DEFAULTS.network,
      asset: env.X402_ASSET || X402_DEFAULTS.asset,
      priceUsd: env.X402_PRICE_USD || X402_DEFAULTS.priceUsd,
      facilitatorUrl: env.X402_FACILITATOR_URL || '',
      maxTimeoutSeconds: Number(env.X402_MAX_TIMEOUT_SECONDS || X402_DEFAULTS.maxTimeoutSeconds),
    }
    : null;
  return {
    apiKeys: (env.MANDATESCOPE_API_KEYS || '').split(',').map((value) => value.trim()).filter(Boolean),
    stripePaymentLink: env.STRIPE_PAYMENT_LINK || null,
    publicBaseUrl: (env.MANDATESCOPE_PUBLIC_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
    x402,
    cdpAuth: env.CDP_API_KEY_ID && env.CDP_API_KEY_SECRET
      ? { apiKeyId: env.CDP_API_KEY_ID, apiKeySecret: env.CDP_API_KEY_SECRET }
      : null,
    paymentLedgerFile: env.MANDATESCOPE_PAYMENT_LEDGER_FILE || '',
    registerFile: env.MANDATESCOPE_REGISTER_FILE || '',
    evaluatorKeyFile: env.MANDATESCOPE_EVALUATOR_KEY_FILE || '',
    siteDir: env.MANDATESCOPE_SITE_DIR || path.join(__dirname, '..', 'site'),
    fetchImpl: fetch,
  };
}

function readJsonBody(req, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(Object.assign(new Error('Request body too large.'), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Request body is not valid JSON.'), { status: 400 }));
      }
    });
    req.on('error', () => {
      if (done) return;
      done = true;
      reject(Object.assign(new Error('Request stream error.'), { status: 400 }));
    });
  });
}

function sendJson(res, status, body, headers = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(text);
}

function loadEvaluatorKey(file) {
  if (!file) return null;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const privateJwk = raw.privateJwk ?? raw;
  if (!privateJwk || typeof privateJwk.x !== 'string' || typeof privateJwk.d !== 'string') {
    throw new Error('The evaluator key file must hold an Ed25519 private JWK (or {privateJwk}).');
  }
  const publicJwk = { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x };
  return { kid: keyIdFromPublicJwk(publicJwk), publicJwk };
}

export function createServer(config = {}) {
  const cfg = {
    apiKeys: [],
    stripePaymentLink: null,
    publicBaseUrl: 'http://localhost:8787',
    x402: null,
    cdpAuth: null,
    paymentLedgerFile: '',
    registerFile: '',
    evaluatorKeyFile: '',
    siteDir: path.join(__dirname, '..', 'site'),
    fetchImpl: fetch,
    ...config,
  };
  cfg.publicBaseUrl = String(cfg.publicBaseUrl).replace(/\/+$/, '');
  if (cfg.x402) {
    if (typeof cfg.x402.payTo !== 'string' || cfg.x402.payTo.length === 0) throw new Error('x402.payTo is required when x402 is enabled.');
    usdToAtomic(cfg.x402.priceUsd ?? X402_DEFAULTS.priceUsd);
    if (typeof cfg.paymentLedgerFile !== 'string' || cfg.paymentLedgerFile.trim().length === 0) {
      throw new Error('x402 needs a durable payment ledger file. Set MANDATESCOPE_PAYMENT_LEDGER_FILE.');
    }
  }
  const evaluator = loadEvaluatorKey(cfg.evaluatorKeyFile);
  const store = cfg.registerFile ? new RegisterStore(cfg.registerFile) : null;
  const paymentLedger = cfg.x402 ? new PaymentLedger(cfg.paymentLedgerFile) : null;
  const inFlightPayments = new Set();
  const inFlightDisputes = new Set();
  const releaseClaim = (claim) => {
    if (!claim) return;
    inFlightPayments.delete(claim.paymentHash);
    inFlightDisputes.delete(claim.disputeId);
  };
  const apiKeys = (cfg.apiKeys ?? []).filter((key) => typeof key === 'string' && key.length > 0);
  const siteIndex = path.join(cfg.siteDir, 'index.html');

  const isApiKey = (header) => {
    const match = /^Bearer\s+(.+)$/i.exec(String(header ?? ''));
    if (!match) return false;
    return apiKeys.some((key) => timingSafeEqualString(match[1], key));
  };

  const pricing = () => {
    const priceUsd = cfg.x402?.priceUsd ?? X402_DEFAULTS.priceUsd;
    let amountAtomic = null;
    try {
      amountAtomic = usdToAtomic(priceUsd);
    } catch {
      amountAtomic = null;
    }
    return {
      currency: 'USD',
      free: [
        'Open-source engine (MIT)',
        'Mandate verification',
        'Pre-flight purchase evaluation',
        'Evidence bundle sealing',
        'Precedent register reads',
      ],
      paid: {
        dispute_review: {
          price_usd: priceUsd,
          unit: 'per review',
          x402: cfg.x402?.payTo
            ? {
              network: cfg.x402.network ?? X402_DEFAULTS.network,
              asset: cfg.x402.asset ?? X402_DEFAULTS.asset,
              pay_to: cfg.x402.payTo,
              amount_atomic: amountAtomic,
              facilitator_configured: Boolean(cfg.x402.facilitatorUrl),
            }
            : null,
          stripe_payment_link: cfg.stripePaymentLink ?? null,
          api_key: 'Send Authorization: Bearer <key> with a team key.',
        },
        precedent_publishing: {
          included_with: 'team API key',
          endpoint: 'POST /v1/precedents',
        },
      },
    };
  };

  const paymentRequired = (res, extra = {}) => {
    let challenge = null;
    if (cfg.x402?.payTo) {
      try {
        challenge = buildX402Challenge({
          resourceUrl: `${cfg.publicBaseUrl}/v1/disputes/review`,
          ...cfg.x402,
        });
      } catch {
        challenge = null;
      }
    }
    const headers = {};
    if (challenge) headers['PAYMENT-REQUIRED'] = encodeX402Header(challenge);
    if (cfg.stripePaymentLink) headers.Link = `<${cfg.stripePaymentLink}>; rel="payment"`;
    return sendJson(res, 402, {
      error: 'payment_required',
      ...extra,
      payment: challenge,
      stripe_checkout_url: cfg.stripePaymentLink ?? null,
    }, headers);
  };

  const handle = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;
    const method = req.method ?? 'GET';

    if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      try {
        const html = fs.readFileSync(siteIndex);
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-length': html.length,
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
          'referrer-policy': 'no-referrer',
          'x-content-type-options': 'nosniff',
          'cache-control': 'no-cache',
        });
        res.end(html);
      } catch {
        sendJson(res, 404, { error: 'site_not_built', message: 'No site/index.html was found next to this server.' });
      }
      return;
    }

    if (method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { ok: true, service: SERVICE_NAME, version: VERSION, policy_version: POLICY_VERSION });
      return;
    }

    if (method === 'GET' && pathname === '/.well-known/mandatescope.json') {
      sendJson(res, 200, {
        name: SERVICE_NAME,
        version: VERSION,
        policy_version: POLICY_VERSION,
        description: 'Open evidence standard and neutral scope verifier for AI-agent purchases.',
        endpoints: {
          verify: 'POST /v1/verify',
          evaluate: 'POST /v1/evaluate',
          bundles: 'POST /v1/bundles',
          review: 'POST /v1/disputes/review',
          precedents: 'GET /v1/precedents',
          policy: 'GET /v1/policy',
        },
        mcp: { command: 'npx -y mandatescope mcp', transport: 'stdio' },
        pricing: pricing(),
        disclaimer: DISCLAIMER,
      });
      return;
    }

    if (method === 'GET' && pathname === '/v1/pricing') {
      sendJson(res, 200, pricing());
      return;
    }

    if (method === 'GET' && pathname === '/v1/policy') {
      sendJson(res, 200, {
        policy_version: POLICY_VERSION,
        disclaimer: DISCLAIMER,
        rules: rulesWithSources(),
        sources: SOURCES,
      });
      return;
    }

    if (method === 'GET' && pathname === '/v1/keys') {
      if (!evaluator) {
        sendJson(res, 404, { error: 'no_evaluator_key', message: 'No evaluator key is configured on this server.' });
        return;
      }
      sendJson(res, 200, { alg: 'EdDSA', kid: evaluator.kid, publicJwk: evaluator.publicJwk });
      return;
    }

    if (method === 'POST' && pathname === '/v1/verify') {
      const body = await readJsonBody(req);
      if (typeof body.jws !== 'string' || body.jws.length === 0) {
        sendJson(res, 400, { error: 'invalid_request', message: 'jws is required.' });
        return;
      }
      const env = verifyEnvelope(body.jws, { expectedTyp: typeof body.typ === 'string' ? body.typ : undefined });
      const result = { valid: env.valid, error: env.error ?? null, kid: env.kid ?? null };
      if (env.valid) {
        result.typ = env.header.typ ?? null;
        result.payload_kind = env.payload.typ ?? null;
        result.v = env.payload.v ?? null;
        if (env.header.typ === 'ms.mandate+jws') {
          const checked = verifyMandateToken(body.jws);
          result.mandate = {
            valid: checked.valid,
            id: checked.claims?.id ?? null,
            mandate_hash: checked.mandate_hash,
            errors: checked.errors,
          };
        }
      }
      sendJson(res, 200, result);
      return;
    }

    if (method === 'POST' && pathname === '/v1/evaluate') {
      const body = await readJsonBody(req);
      if (typeof body.mandate_jws !== 'string' || !body.purchase || typeof body.purchase !== 'object' || Array.isArray(body.purchase)) {
        sendJson(res, 400, { error: 'invalid_request', message: 'mandate_jws and purchase are required.' });
        return;
      }
      if (body.now !== undefined && (typeof body.now !== 'string' || Number.isNaN(Date.parse(body.now)))) {
        sendJson(res, 400, { error: 'invalid_request', message: 'now must be an ISO date string.' });
        return;
      }
      const evaluation = evaluatePurchase({
        mandateJws: body.mandate_jws,
        purchase: body.purchase,
        approvalJws: body.approval_jws,
        agentReceiptJws: body.agent_receipt_jws,
        ...(body.prior_authorized !== undefined ? { priorAuthorized: body.prior_authorized } : {}),
        ...(body.now !== undefined ? { now: body.now } : {}),
      });
      sendJson(res, 200, evaluation);
      return;
    }

    if (method === 'POST' && pathname === '/v1/bundles') {
      const body = await readJsonBody(req);
      if (typeof body.mandate_jws !== 'string' || !body.purchase || typeof body.purchase !== 'object' || Array.isArray(body.purchase)) {
        sendJson(res, 400, { error: 'invalid_request', message: 'mandate_jws and purchase are required.' });
        return;
      }
      const draft = createBundleDraft(body, {
        ...(typeof body.created_at === 'string' ? { created_at: body.created_at } : {}),
      });
      sendJson(res, 200, sealBundle(draft));
      return;
    }

    if (method === 'POST' && pathname === '/v1/disputes/review') {
      const body = await readJsonBody(req);
      if (!body.bundle || typeof body.bundle !== 'object' || Array.isArray(body.bundle)) {
        sendJson(res, 400, { error: 'invalid_request', message: 'bundle is required.' });
        return;
      }
      if (body.now !== undefined && (typeof body.now !== 'string' || Number.isNaN(Date.parse(body.now)))) {
        sendJson(res, 400, { error: 'invalid_request', message: 'now must be an ISO date string.' });
        return;
      }
      let disputeId;
      try {
        disputeId = 'sha256:' + sha256b64u(canonicalBytes(body.bundle));
      } catch (error) {
        sendJson(res, 400, { error: 'invalid_request', message: `bundle must be canonical JSON: ${error.message}` });
        return;
      }

      let paymentContext = null;
      let claim = null;
      if (!isApiKey(req.headers.authorization)) {
        const x = cfg.x402;
        if (!x || !x.payTo) {
          paymentRequired(res, {
            message: 'Send a team API key or an x402 payment. This server has no x402 payTo address configured.',
          });
          return;
        }
        const headerValue = req.headers['payment-signature'] ?? req.headers['x-payment'];
        if (!headerValue) {
          paymentRequired(res, { message: 'Pay with x402 (USDC) or send a team API key.' });
          return;
        }
        if (!x.facilitatorUrl) {
          paymentRequired(res, {
            error: 'payment_configuration_error',
            message: 'This server has no x402 facilitator URL configured, so it cannot verify payments.',
          });
          return;
        }
        const requirements = buildX402Challenge({
          resourceUrl: `${cfg.publicBaseUrl}/v1/disputes/review`,
          ...x,
        }).accepts[0];
        let paymentPayload;
        try {
          paymentPayload = decodeX402Header(String(headerValue));
        } catch (error) {
          paymentRequired(res, { error: 'invalid_payment', message: error.message });
          return;
        }
        const match = paymentMatchesRequirements(paymentPayload, requirements);
        if (!match.ok) {
          paymentRequired(res, { error: 'invalid_payment', message: match.error });
          return;
        }
        let paymentHash;
        try {
          paymentHash = paymentPayloadHash(paymentPayload);
        } catch (error) {
          paymentRequired(res, {
            error: 'invalid_payment',
            message: `payment payload is not canonical JSON: ${error.message}`,
          });
          return;
        }
        if (paymentLedger.hasPayment(paymentHash)) {
          sendJson(res, 409, {
            error: 'payment_replayed',
            message: 'This payment payload was already accepted. Send a new payment payload for a new review.',
          });
          return;
        }
        if (paymentLedger.hasDispute(disputeId)) {
          sendJson(res, 409, {
            error: 'dispute_already_paid',
            message: 'This dispute bundle already has an accepted payment. Do not pay twice for the same review.',
          });
          return;
        }
        if (inFlightPayments.has(paymentHash)) {
          sendJson(res, 409, {
            error: 'payment_in_progress',
            message: 'This payment payload is already being processed.',
          });
          return;
        }
        if (inFlightDisputes.has(disputeId)) {
          sendJson(res, 409, {
            error: 'dispute_in_progress',
            message: 'This dispute bundle is already being paid for.',
          });
          return;
        }
        claim = { paymentHash, disputeId };
        inFlightPayments.add(paymentHash);
        inFlightDisputes.add(disputeId);
        try {
          const verified = await verifyX402Payment({
            facilitatorUrl: x.facilitatorUrl,
            paymentPayload,
            paymentRequirements: requirements,
            fetchImpl: cfg.fetchImpl,
            cdpAuth: cfg.cdpAuth,
          });
          if (!verified.ok || verified.body?.isValid !== true) {
            paymentRequired(res, {
              error: 'payment_verification_failed',
              message: verified.body?.invalidReason ?? verified.error ?? 'The facilitator rejected the payment.',
            });
            return;
          }
          paymentContext = {
            paymentPayload,
            paymentHash,
            disputeId,
            requirements,
            payer: verified.body?.payer ?? null,
          };
        } finally {
          if (!paymentContext) releaseClaim(claim);
        }
      }

      try {
        const determination = reviewDispute({
          bundle: body.bundle,
          ...(body.now !== undefined ? { now: body.now } : {}),
        });

        const headers = {};
        if (paymentContext) {
          const settled = await settleX402Payment({
            facilitatorUrl: cfg.x402.facilitatorUrl,
            paymentPayload: paymentContext.paymentPayload,
            paymentRequirements: paymentContext.requirements,
            fetchImpl: cfg.fetchImpl,
            cdpAuth: cfg.cdpAuth,
          });
          if (!settled.ok || settled.body?.success !== true) {
            sendJson(res, 502, {
              error: 'settlement_failed',
              message: settled.body?.errorReason ?? settled.error ?? 'The facilitator did not settle the payment.',
            });
            return;
          }
          const transaction = settled.body.transaction;
          if (typeof transaction !== 'string' || transaction.length === 0) {
            sendJson(res, 502, {
              error: 'settlement_failed',
              message: 'The facilitator returned no transaction reference.',
            });
            return;
          }
          const receipt = {
            success: true,
            transaction,
            network: settled.body.network ?? paymentContext.requirements.network,
            payer: settled.body.payer ?? paymentContext.payer ?? null,
          };
          try {
            paymentLedger.append({
              v: 'ms.payment/1',
              kind: 'x402_payment',
              payment_hash: paymentContext.paymentHash,
              dispute_id: paymentContext.disputeId,
              network: paymentContext.requirements.network,
              asset: paymentContext.requirements.asset,
              amount: paymentContext.requirements.amount,
              payer: receipt.payer,
              transaction,
              settled_at: new Date().toISOString(),
            });
          } catch (error) {
            sendJson(res, 500, {
              error: 'payment_ledger_error',
              message: 'The payment was settled, but the ledger could not record it. Do not resend the same payment payload. Contact support with the transaction reference.',
              transaction,
            });
            return;
          }
          headers['PAYMENT-RESPONSE'] = encodeX402Header(receipt);
          headers['X-PAYMENT-RESPONSE'] = headers['PAYMENT-RESPONSE'];
        }

        if (body.publish_precedent === true) {
          if (!store) {
            determination.precedent_error = 'No precedent register is configured on this server.';
          } else {
            try {
              const record = createPrecedent(
                determination,
                body.precedent && typeof body.precedent === 'object' ? body.precedent : {},
              );
              store.append(record);
              determination.precedent = { precedent_id: record.precedent_id, summary: record.summary };
            } catch (error) {
              determination.precedent_error = error.message;
            }
          }
        }
        sendJson(res, 200, determination, headers);
        return;
      } finally {
        releaseClaim(claim);
      }
    }

    if (pathname === '/v1/precedents' && method === 'GET') {
      if (!store) {
        sendJson(res, 200, { count: 0, precedents: [] });
        return;
      }
      const outcome = url.searchParams.get('outcome') ?? undefined;
      const code = url.searchParams.get('code') ?? undefined;
      const limitRaw = url.searchParams.get('limit');
      const limit = limitRaw && /^\d+$/.test(limitRaw) ? Number(limitRaw) : undefined;
      const precedents = store.list({ outcome, code, limit });
      sendJson(res, 200, { count: precedents.length, precedents });
      return;
    }

    if (pathname === '/v1/precedents' && method === 'POST') {
      if (!isApiKey(req.headers.authorization)) {
        sendJson(res, 401, { error: 'unauthorized', message: 'A team API key is required to publish a precedent.' }, { 'WWW-Authenticate': 'Bearer' });
        return;
      }
      if (!store) {
        sendJson(res, 503, { error: 'register_unavailable', message: 'No precedent register is configured on this server.' });
        return;
      }
      const body = await readJsonBody(req);
      let record;
      try {
        record = createPrecedent(
          body.determination,
          body.precedent && typeof body.precedent === 'object' ? body.precedent : {},
        );
        store.append(record);
      } catch (error) {
        sendJson(res, 400, { error: 'invalid_request', message: error.message });
        return;
      }
      sendJson(res, 201, record);
      return;
    }

    if (pathname.startsWith('/v1/precedents/') && method === 'GET') {
      let id;
      try {
        id = decodeURIComponent(pathname.slice('/v1/precedents/'.length));
      } catch {
        sendJson(res, 400, { error: 'invalid_request', message: 'Precedent id is not valid URL encoding.' });
        return;
      }
      const record = store ? store.get(id) : null;
      if (!record) {
        sendJson(res, 404, { error: 'not_found', message: 'No precedent with that id.' });
        return;
      }
      sendJson(res, 200, record);
      return;
    }

    sendJson(res, 404, { error: 'not_found', message: `No route for ${method} ${pathname}.` });
  };

  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    handle(req, res).catch((error) => {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, status, {
        error: status === 500 ? 'internal_error' : 'invalid_request',
        message: status === 500 ? 'Unexpected server error.' : error.message,
      });
    });
  });
  server.config = cfg;
  server.registerStore = store;
  server.paymentLedger = paymentLedger;
  return server;
}
