// x402 "exact" payment client for the hosted dispute review endpoint.
// Protocol version 2. Headers are standard base64 JSON, as the x402 spec uses.
// The facilitator does verify and settle; this module never holds user keys.

export const X402_DEFAULTS = {
  network: 'eip155:8453',
  asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  priceUsd: '2.00',
  maxTimeoutSeconds: 300,
};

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

export function paymentMatchesRequirements(paymentPayload, requirements) {
  if (!paymentPayload || typeof paymentPayload !== 'object') return { ok: false, error: 'payment payload missing' };
  if (paymentPayload.x402Version !== 2) return { ok: false, error: 'unsupported x402Version' };
  if (paymentPayload.scheme !== requirements.scheme) return { ok: false, error: 'scheme mismatch' };
  if (paymentPayload.network !== requirements.network) return { ok: false, error: 'network mismatch' };
  if (!paymentPayload.payload || typeof paymentPayload.payload !== 'object') {
    return { ok: false, error: 'payload missing' };
  }
  return { ok: true };
}

async function postJson(fetchImpl, url, body) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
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

export async function verifyX402Payment({ facilitatorUrl, paymentPayload, paymentRequirements, fetchImpl = fetch }) {
  const url = `${String(facilitatorUrl).replace(/\/+$/, '')}/verify`;
  return postJson(fetchImpl, url, { x402Version: 2, paymentPayload, paymentRequirements });
}

export async function settleX402Payment({ facilitatorUrl, paymentPayload, paymentRequirements, fetchImpl = fetch }) {
  const url = `${String(facilitatorUrl).replace(/\/+$/, '')}/settle`;
  return postJson(fetchImpl, url, { x402Version: 2, paymentPayload, paymentRequirements });
}
