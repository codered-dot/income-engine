#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateKeyPair, keyIdFromPublicJwk } from './crypto.js';
import { createMandate, verifyMandateToken } from './mandate.js';
import { evaluatePurchase } from './evaluator.js';
import { createAgentReceipt, createApproval } from './evidence.js';
import { createBundleDraft, sealBundle } from './bundle.js';
import { reviewDispute } from './dispute.js';
import { POLICY_VERSION } from './citations.js';
import { configFromEnv, createServer } from './server.js';
import { runMcpServer } from './mcp.js';

const HELP = `MandateScope - open evidence standard for AI-agent purchases

Usage:
  mandatescope keygen [--out key.json]
  mandatescope verify <mandate.jws>
  mandatescope check --mandate <file.jws> --purchase <purchase.json> [--approval <file>] [--receipt <file>] [--prior <prior.json>] [--now <iso>]
  mandatescope bundle --mandate <file.jws> --purchase <file> [--approval <file>] [--receipt <file>] [--prior <prior.json>] [--out bundle.json]
  mandatescope seal <draft.json> [--out sealed.json]
  mandatescope review --bundle <bundle.json> [--markdown] [--now <iso>]
  mandatescope demo [--json]
  mandatescope serve [--port 8787] [--host 0.0.0.0]
  mandatescope mcp

Exit codes for check:
  0 WITHIN_MANDATE, 2 HUMAN_APPROVAL_REQUIRED, 3 PARTIAL_EXCESS,
  1 OUTSIDE_MANDATE, 4 INSUFFICIENT_EVIDENCE
Exit codes for review:
  0 PRINCIPAL_BEARS, 1 MERCHANT_BEARS, 2 SPLIT, 3 HUMAN_REVIEW
  64 usage or file error, 65 invalid input

The deterministic gate calls no model and no network. It is an evidence
assessment under MS-POLICY-1, not legal advice.`;

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--') {
      positional.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const equals = arg.indexOf('=');
      if (equals !== -1) {
        flags[arg.slice(2, equals)] = arg.slice(equals + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[index + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          index += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function die(message, code = 64) {
  process.stderr.write(String(message) + '\n');
  process.exit(code);
}

function readJson(file, label = 'file') {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    die(`Cannot read ${label} ${file}: ${error.message}`);
  }
}

function readText(file, label = 'file') {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch (error) {
    die(`Cannot read ${label} ${file}: ${error.message}`);
  }
}

function newKeyMaterial() {
  const { privateKey } = generateKeyPair();
  const privateJwk = privateKey.export({ format: 'jwk' });
  const publicJwk = { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x };
  return { kid: keyIdFromPublicJwk(publicJwk), publicJwk, privateJwk: { kty: 'OKP', crv: 'Ed25519', x: privateJwk.x, d: privateJwk.d } };
}

function decisionExit(decision) {
  switch (decision) {
    case 'WITHIN_MANDATE': return 0;
    case 'OUTSIDE_MANDATE': return 1;
    case 'HUMAN_APPROVAL_REQUIRED': return 2;
    case 'PARTIAL_EXCESS': return 3;
    default: return 4;
  }
}

function outcomeExit(outcome) {
  switch (outcome) {
    case 'PRINCIPAL_BEARS': return 0;
    case 'MERCHANT_BEARS': return 1;
    case 'SPLIT': return 2;
    default: return 3;
  }
}

function markdownDetermination(determination) {
  const lines = [];
  lines.push(`# MandateScope determination ${determination.determination_id}`);
  lines.push('');
  lines.push(`**Outcome: ${determination.outcome}** — ${determination.summary}`);
  lines.push('');
  lines.push(`- Policy: ${determination.policy_version}`);
  lines.push(`- Created: ${determination.created_at}`);
  lines.push(`- Disputed amount: ${determination.disputed_amount ?? 'unknown'} (minor units of ${determination.currency ?? 'unknown currency'})`);
  lines.push(`- Principal bears: ${determination.principal_amount ?? 'n/a'}`);
  lines.push(`- Merchant bears: ${determination.merchant_amount ?? 'n/a'}`);
  lines.push(`- Bundle hash: ${determination.bundle_hash ?? 'not sealed'}`);
  lines.push(`- Mandate hash: ${determination.mandate_hash ?? 'n/a'}`);
  lines.push(`- Purchase hash: ${determination.purchase_hash ?? 'n/a'}`);
  lines.push('');
  lines.push('## Reasons');
  if (determination.reasons.length === 0) {
    lines.push('- No findings: every check passed.');
  } else {
    for (const reason of determination.reasons) {
      lines.push(`- \`${reason.code}\` (${reason.severity}): ${reason.message} [${(reason.rules ?? []).join(', ')}]`);
    }
  }
  lines.push('');
  lines.push('## Disclaimer');
  lines.push(determination.disclaimer);
  return lines.join('\n') + '\n';
}

// A self-contained demo with real Ed25519 keys, real signatures and the real
// evaluator. Nothing is mocked.
export function runDemo({ now } = {}) {
  const nowMs = now ? Date.parse(now) : Date.now();
  if (!Number.isFinite(nowMs)) throw new Error('now must be an ISO date.');
  const nowIso = new Date(nowMs).toISOString();
  const validFrom = new Date(nowMs - 3600_000).toISOString();
  const validUntil = new Date(nowMs + 24 * 3600_000).toISOString();
  const principal = newKeyMaterial();
  const agent = newKeyMaterial();

  const mandate = createMandate({
    issuer: { id: 'principal:demo-buyer' },
    agent: { id: 'agent:shopper-7', operator: 'demo-agents.example', key: agent.publicJwk },
    merchant: { allow: ['shop.example', '*.demo-shop.example'], deny: ['refunds.demo-shop.example'] },
    categories: { allow: ['footwear'], deny: ['gift-cards'] },
    items: { allow: [{ sku: 'RUN-10', name: 'Running shoes size 10', max_qty: 1, max_unit_amount: 10000 }] },
    currency: 'EUR',
    max_amount_per_txn: 10000,
    max_amount_total: 20000,
    max_transactions: 4,
    approval_over_amount: 8000,
    valid_from: validFrom,
    valid_until: validUntil,
    created_at: nowIso,
  }, { privateJwk: principal.privateJwk });

  const claims = mandate.claims;
  const buy = (id, host, amount) => ({
    purchase_id: id,
    merchant: { host, name: host },
    currency: 'EUR',
    amount,
    items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: amount, category: 'footwear' }],
    created_at: nowIso,
    agent: { id: claims.agent.id, operator: claims.agent.operator },
  });
  const priorOf = (purchase) => ({ purchase_id: purchase.purchase_id, amount: purchase.amount, currency: purchase.currency, at: purchase.created_at });
  const review = (name, purchase, extra = {}) => {
    const draft = createBundleDraft({
      mandate_jws: mandate.jws,
      purchase,
      prior_authorized: extra.prior_authorized ?? [],
      ...(extra.approval_jws ? { approval_jws: extra.approval_jws } : {}),
      ...(extra.agent_receipt_jws ? { agent_receipt_jws: extra.agent_receipt_jws } : {}),
    }, { created_at: nowIso });
    const bundle = sealBundle(draft, { sealed_at: nowIso });
    const determination = reviewDispute({ bundle, now: nowIso });
    return {
      name,
      purchase_id: purchase.purchase_id,
      decision: determination.evaluation?.decision ?? null,
      outcome: determination.outcome,
      principal_amount: determination.principal_amount,
      merchant_amount: determination.merchant_amount,
      currency: determination.currency,
      reason_codes: determination.reasons.map((reason) => reason.code),
    };
  };

  const a = buy('ord_A', 'shop.example', 7400);
  const b = buy('ord_B', 'shop.example', 9400);
  const c = buy('ord_C', 'shop.example', 6000);
  const d = buy('ord_D', 'not-allowed.example', 2500);

  const approvalB = createApproval(
    { mandateJws: mandate.jws, purchase: b, decidedAt: nowIso },
    { privateJwk: principal.privateJwk, now: nowIso },
  );
  const receiptB = createAgentReceipt(
    { mandateJws: mandate.jws, purchase: b, at: nowIso },
    { privateJwk: agent.privateJwk, now: nowIso },
  );

  const scenarios = [
    review('within_mandate', a),
    review('approved_purchase', b, { approval_jws: approvalB.jws, agent_receipt_jws: receiptB.jws, prior_authorized: [priorOf(a)] }),
    review('split_at_total_cap', c, { prior_authorized: [priorOf(a), priorOf(b)] }),
    review('merchant_not_allowed', d, { prior_authorized: [priorOf(a), priorOf(b)] }),
  ];

  return {
    policy_version: POLICY_VERSION,
    mandate_id: claims.id,
    mandate_hash: mandate.mandate_hash,
    scenarios,
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    process.stdout.write(HELP + '\n');
    return;
  }
  const { flags, positional } = parseArgs(argv.slice(1));

  if (command === 'keygen') {
    const material = newKeyMaterial();
    if (flags.out) {
      const file = path.resolve(String(flags.out));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(material, null, 2) + '\n', { mode: 0o600 });
      fs.chmodSync(file, 0o600);
      process.stdout.write(JSON.stringify({ kid: material.kid, publicJwk: material.publicJwk, file }) + '\n');
    } else {
      process.stderr.write('Keep privateJwk secret. It is printed once.\n');
      process.stdout.write(JSON.stringify(material, null, 2) + '\n');
    }
    return;
  }

  if (command === 'verify') {
    const token = typeof flags.token === 'string' ? flags.token : positional[0];
    if (!token) die('verify needs a mandate token (argument or --token).');
    const checked = verifyMandateToken(token, typeof flags.now === 'string' ? { now: flags.now } : {});
    process.stdout.write(JSON.stringify(checked, null, 2) + '\n');
    process.exitCode = checked.valid ? 0 : 1;
    return;
  }

  if (command === 'check') {
    if (typeof flags.mandate !== 'string' || typeof flags.purchase !== 'string') {
      die('check needs --mandate <file.jws> and --purchase <purchase.json>.');
    }
    const purchase = readJson(flags.purchase, 'purchase');
    const prior = typeof flags.prior === 'string' ? readJson(flags.prior, 'prior ledger') : [];
    if (!Array.isArray(prior)) die('--prior must be a JSON array.');
    const evaluation = evaluatePurchase({
      mandateJws: readText(flags.mandate, 'mandate'),
      purchase,
      ...(typeof flags.approval === 'string' ? { approvalJws: readText(flags.approval, 'approval') } : {}),
      ...(typeof flags.receipt === 'string' ? { agentReceiptJws: readText(flags.receipt, 'receipt') } : {}),
      priorAuthorized: prior,
      ...(typeof flags.now === 'string' ? { now: flags.now } : {}),
    });
    process.stdout.write(JSON.stringify(evaluation, null, 2) + '\n');
    process.exitCode = decisionExit(evaluation.decision);
    return;
  }

  if (command === 'bundle') {
    if (typeof flags.mandate !== 'string' || typeof flags.purchase !== 'string') {
      die('bundle needs --mandate <file.jws> and --purchase <purchase.json>.');
    }
    const prior = typeof flags.prior === 'string' ? readJson(flags.prior, 'prior ledger') : undefined;
    if (prior !== undefined && !Array.isArray(prior)) die('--prior must be a JSON array.');
    const draft = createBundleDraft({
      mandate_jws: readText(flags.mandate, 'mandate'),
      purchase: readJson(flags.purchase, 'purchase'),
      ...(typeof flags.approval === 'string' ? { approval_jws: readText(flags.approval, 'approval') } : {}),
      ...(typeof flags.receipt === 'string' ? { agent_receipt_jws: readText(flags.receipt, 'receipt') } : {}),
      ...(prior !== undefined ? { prior_authorized: prior } : {}),
    });
    const sealed = sealBundle(draft);
    const text = JSON.stringify(sealed, null, 2) + '\n';
    if (typeof flags.out === 'string') {
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(flags.out, text);
      process.stdout.write(JSON.stringify({ file: path.resolve(flags.out), bundle_hash: sealed.seal.bundle_hash }) + '\n');
    } else {
      process.stdout.write(text);
    }
    return;
  }

  if (command === 'seal') {
    const file = positional[0] ?? (typeof flags.input === 'string' ? flags.input : undefined);
    if (!file) die('seal needs a draft JSON file.');
    const sealed = sealBundle(readJson(file, 'draft bundle'));
    const text = JSON.stringify(sealed, null, 2) + '\n';
    if (typeof flags.out === 'string') {
      fs.writeFileSync(flags.out, text);
      process.stdout.write(JSON.stringify({ file: path.resolve(flags.out), bundle_hash: sealed.seal.bundle_hash }) + '\n');
    } else {
      process.stdout.write(text);
    }
    return;
  }

  if (command === 'review') {
    if (typeof flags.bundle !== 'string') die('review needs --bundle <bundle.json>.');
    const determination = reviewDispute({
      bundle: readJson(flags.bundle, 'bundle'),
      ...(typeof flags.now === 'string' ? { now: flags.now } : {}),
    });
    if (flags.markdown) process.stdout.write(markdownDetermination(determination));
    else process.stdout.write(JSON.stringify(determination, null, 2) + '\n');
    process.exitCode = outcomeExit(determination.outcome);
    return;
  }

  if (command === 'demo') {
    const demo = runDemo();
    if (flags.json) {
      process.stdout.write(JSON.stringify(demo, null, 2) + '\n');
      return;
    }
    process.stdout.write(`MandateScope demo (${demo.policy_version})\n`);
    process.stdout.write(`mandate ${demo.mandate_id}\nhash ${demo.mandate_hash}\n`);
    demo.scenarios.forEach((scenario, index) => {
      process.stdout.write(
        `${index + 1}. ${scenario.name.padEnd(20)} ${scenario.purchase_id}  ${String(scenario.outcome).padEnd(14)}`
        + ` principal=${scenario.principal_amount} merchant=${scenario.merchant_amount}`
        + ` (${scenario.reason_codes.join(', ') || 'no findings'})\n`,
      );
    });
    return;
  }

  if (command === 'serve') {
    const config = configFromEnv(process.env);
    const port = flags.port !== undefined ? Number(flags.port) : Number(process.env.PORT || 8787);
    if (!Number.isInteger(port) || port < 1 || port > 65535) die('--port must be an integer from 1 to 65535.');
    if (flags.port !== undefined && !process.env.MANDATESCOPE_PUBLIC_URL) {
      config.publicBaseUrl = `http://localhost:${port}`;
    }
    const server = createServer(config);
    const host = typeof flags.host === 'string' ? flags.host : (process.env.HOST || '0.0.0.0');
    server.listen(port, host, () => {
      process.stdout.write(`MandateScope listening on http://${host}:${port}\n`);
    });
    const stop = () => server.close(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return;
  }

  if (command === 'mcp') {
    runMcpServer();
    return;
  }

  die(`Unknown command: ${command}\n\n${HELP}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((error) => die(error.stack ?? error.message, 70));
}
