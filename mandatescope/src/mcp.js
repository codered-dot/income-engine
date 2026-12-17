import readline from 'node:readline';
import { DISCLAIMER, POLICY_VERSION, SOURCES, rulesWithSources } from './citations.js';
import { evaluatePurchase } from './evaluator.js';
import { verifyMandateToken } from './mandate.js';
import { sealBundle } from './bundle.js';
import { reviewDispute } from './dispute.js';
import { VERSION } from './server.js';

export const MCP_PROTOCOL_VERSION = '2025-06-18';
const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

export const MCP_TOOLS = [
  {
    name: 'verify_mandate',
    description: 'Verify a signed MandateScope mandate token (Ed25519 envelope, structure, validity window). Returns the mandate claims and hash when valid.',
    inputSchema: {
      type: 'object',
      properties: {
        jws: { type: 'string', description: 'Compact signed mandate token (ms.mandate+jws).' },
        now: { type: 'string', description: 'Optional ISO date to evaluate the validity window at.' },
      },
      required: ['jws'],
      additionalProperties: false,
    },
  },
  {
    name: 'evaluate_purchase',
    description: 'Decide deterministically whether one purchase is inside a signed mandate. Returns WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE or INSUFFICIENT_EVIDENCE with findings.',
    inputSchema: {
      type: 'object',
      properties: {
        mandate_jws: { type: 'string' },
        purchase: { type: 'object', description: 'Purchase record: purchase_id, merchant.host, currency, amount (minor units), created_at, optional items.' },
        approval_jws: { type: 'string', description: 'Optional signed principal approval (ms.approval+jws).' },
        agent_receipt_jws: { type: 'string', description: 'Optional signed agent action receipt (ms.receipt+jws).' },
        prior_authorized: { type: 'array', items: { type: 'object' }, description: 'Earlier authorized charges under the same mandate.' },
        now: { type: 'string' },
      },
      required: ['mandate_jws', 'purchase'],
      additionalProperties: false,
    },
  },
  {
    name: 'seal_evidence',
    description: 'Seal an evidence bundle draft with a SHA-256 bundle_hash. The seal covers every member except seal.',
    inputSchema: {
      type: 'object',
      properties: { bundle: { type: 'object' } },
      required: ['bundle'],
      additionalProperties: false,
    },
  },
  {
    name: 'review_dispute',
    description: 'Review an evidence bundle and return a dispute determination under policy MS-POLICY-1: PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW, with amounts and reasons.',
    inputSchema: {
      type: 'object',
      properties: { bundle: { type: 'object' }, now: { type: 'string' } },
      required: ['bundle'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_policy',
    description: 'Return the MandateScope policy version, rules with public sources, and the disclaimer.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

export function callTool(name, args = {}) {
  const input = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'verify_mandate': {
      if (typeof input.jws !== 'string') throw new Error('jws is required.');
      const checked = verifyMandateToken(input.jws, typeof input.now === 'string' ? { now: input.now } : {});
      return checked;
    }
    case 'evaluate_purchase': {
      if (typeof input.mandate_jws !== 'string' || !input.purchase || typeof input.purchase !== 'object') {
        throw new Error('mandate_jws and purchase are required.');
      }
      return evaluatePurchase({
        mandateJws: input.mandate_jws,
        purchase: input.purchase,
        approvalJws: input.approval_jws,
        agentReceiptJws: input.agent_receipt_jws,
        ...(input.prior_authorized !== undefined ? { priorAuthorized: input.prior_authorized } : {}),
        ...(typeof input.now === 'string' ? { now: input.now } : {}),
      });
    }
    case 'seal_evidence': {
      if (!input.bundle || typeof input.bundle !== 'object' || Array.isArray(input.bundle)) {
        throw new Error('bundle must be an object.');
      }
      return sealBundle(input.bundle);
    }
    case 'review_dispute': {
      if (!input.bundle || typeof input.bundle !== 'object' || Array.isArray(input.bundle)) {
        throw new Error('bundle must be an object.');
      }
      return reviewDispute({
        bundle: input.bundle,
        ...(typeof input.now === 'string' ? { now: input.now } : {}),
      });
    }
    case 'get_policy':
      return { policy_version: POLICY_VERSION, disclaimer: DISCLAIMER, rules: rulesWithSources(), sources: SOURCES };
    default:
      throw Object.assign(new Error(`Unknown tool: ${name}`), { rpcCode: -32602 });
  }
}

export function handleMcpMessage(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const { id, method, params } = message;
  if (id === undefined) return null; // notification
  if (typeof method !== 'string') {
    return { jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid Request' } };
  }
  try {
    switch (method) {
      case 'initialize': {
        const requested = params?.protocolVersion;
        const protocolVersion = SUPPORTED_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSION;
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'mandatescope', version: VERSION },
            instructions: 'MandateScope verifies signed purchase mandates and reviews agent-purchase disputes deterministically. No model is called. Deterministic policy MS-POLICY-1; not legal advice.',
          },
        };
      }
      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
      case 'tools/call': {
        const name = params?.name;
        if (typeof name !== 'string' || !MCP_TOOLS.some((tool) => tool.name === name)) {
          return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${String(name)}` } };
        }
        try {
          const output = callTool(name, params?.arguments ?? {});
          return {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify(output, null, 2) }], isError: false },
          };
        } catch (error) {
          return {
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify({ error: error.message }) }], isError: true },
          };
        }
      }
      default:
        return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
  } catch (error) {
    return { jsonrpc: '2.0', id, error: { code: -32603, message: error.message } };
  }
}

// Newline-delimited JSON-RPC over stdio, as MCP stdio transport requires.
export function runMcpServer({ input = process.stdin, output = process.stdout } = {}) {
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (trimmed === '') return;
    let message;
    try {
      message = JSON.parse(trimmed);
    } catch {
      output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const response = handleMcpMessage(message);
    if (response) output.write(JSON.stringify(response) + '\n');
  });
  return rl;
}
