import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handleMcpMessage, MCP_TOOLS, MCP_PROTOCOL_VERSION } from '../src/mcp.js';
import { createBundleDraft, verifyBundleSeal } from '../src/bundle.js';
import { T0, buy, setup } from './helpers.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = path.join(root, 'src', 'cli.js');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
    ...options,
  });
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mandatescope-cli-'));
}

test('MCP handler: initialize, ping, tools/list and notifications', () => {
  const init = handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  assert.equal(init.result.protocolVersion, MCP_PROTOCOL_VERSION);
  assert.equal(init.result.serverInfo.name, 'mandatescope');
  assert.deepEqual(init.result.capabilities, { tools: { listChanged: false } });

  const older = handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(older.result.protocolVersion, '2024-11-05');

  assert.equal(handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual(handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'ping' }), { jsonrpc: '2.0', id: 3, result: {} });
  const list = handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((tool) => tool.name), ['verify_mandate', 'evaluate_purchase', 'seal_evidence', 'review_dispute', 'get_policy']);
  assert.equal(MCP_TOOLS.every((tool) => tool.inputSchema.type === 'object'), true);
  assert.equal(handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'nope' }).error.code, -32601);
  assert.equal(handleMcpMessage('bad').error.code, -32600);
});

test('MCP tools: verify, evaluate, seal, review, policy and tool errors', () => {
  const s = setup();
  const purchase = buy(7400);
  const verify = handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'verify_mandate', arguments: { jws: s.jws, now: T0 } } });
  assert.equal(verify.result.isError, false);
  assert.equal(JSON.parse(verify.result.content[0].text).valid, true);

  const evaluate = handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'evaluate_purchase', arguments: { mandate_jws: s.jws, purchase, now: T0 } } });
  assert.equal(JSON.parse(evaluate.result.content[0].text).decision, 'WITHIN_MANDATE');

  const sealed = handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'seal_evidence', arguments: { bundle: createBundleDraft({ mandate_jws: s.jws, purchase }, { created_at: T0 }) } } });
  const bundle = JSON.parse(sealed.result.content[0].text);
  assert.equal(verifyBundleSeal(bundle).valid, true);

  const review = handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'review_dispute', arguments: { bundle, now: T0 } } });
  assert.equal(JSON.parse(review.result.content[0].text).outcome, 'PRINCIPAL_BEARS');

  const policy = handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_policy', arguments: {} } });
  assert.equal(JSON.parse(policy.result.content[0].text).policy_version, 'MS-POLICY-1');

  const badArgs = handleMcpMessage({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'evaluate_purchase', arguments: { mandate_jws: s.jws } } });
  assert.equal(badArgs.result.isError, true);
  assert.match(badArgs.result.content[0].text, /purchase are required/);

  const unknownTool = handleMcpMessage({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  assert.equal(unknownTool.error.code, -32602);
});

test('MCP stdio server answers JSON-RPC lines and ignores notifications', () => {
  const s = setup();
  const lines = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'verify_mandate', arguments: { jws: s.jws, now: T0 } } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_policy', arguments: {} } },
    { jsonrpc: '2.0', id: 5, method: 'unknown/method' },
  ];
  const result = runCli(['mcp'], { input: lines.map((line) => JSON.stringify(line)).join('\n') + '\n' });
  assert.equal(result.status, 0, result.stderr);
  const responses = result.stdout.trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(responses.map((response) => response.id), [1, 2, 3, 4, 5]);
  assert.equal(responses[0].result.serverInfo.name, 'mandatescope');
  assert.equal(responses[1].result.tools.length, 5);
  assert.equal(JSON.parse(responses[2].result.content[0].text).valid, true);
  assert.equal(JSON.parse(responses[3].result.content[0].text).rules['MS-RULE-1'].sources.length > 0, true);
  assert.equal(responses[4].error.code, -32601);
});

test('CLI demo prints the four scenarios and exits zero', () => {
  const json = runCli(['demo', '--json']);
  assert.equal(json.status, 0, json.stderr);
  const demo = JSON.parse(json.stdout);
  assert.equal(demo.policy_version, 'MS-POLICY-1');
  assert.deepEqual(demo.scenarios.map((scenario) => scenario.outcome), ['PRINCIPAL_BEARS', 'PRINCIPAL_BEARS', 'SPLIT', 'MERCHANT_BEARS']);
  assert.equal(demo.scenarios[2].principal_amount, 3200);
  assert.equal(demo.scenarios[2].merchant_amount, 2800);
  assert.deepEqual(demo.scenarios[2].reason_codes, ['AMOUNT_EXCEEDS_TOTAL']);

  const text = runCli(['demo']);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /MandateScope demo \(MS-POLICY-1\)/);
  assert.match(text.stdout, /split_at_total_cap\s+ord_C\s+SPLIT/);
});

test('CLI keygen writes a private key file with mode 600', () => {
  const dir = tempDir();
  try {
    const file = path.join(dir, 'keys', 'principal.json');
    const result = runCli(['keygen', '--out', file]);
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.match(output.kid, /^ms_key_/);
    assert.equal(output.file, path.resolve(file));
    assert.equal(result.stdout.includes('"d"'), false);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(typeof saved.privateJwk.d, 'string');
    assert.equal(saved.kid, output.kid);
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

    const printed = runCli(['keygen']);
    assert.equal(printed.status, 0, printed.stderr);
    assert.match(printed.stderr, /Keep privateJwk secret/);
    assert.equal(typeof JSON.parse(printed.stdout).privateJwk.d, 'string');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI verify, check, bundle, seal and review use the documented exit codes', () => {
  const dir = tempDir();
  try {
    const s = setup();
    const sLimit = setup({ approval_over_amount: undefined });
    const mandate = path.join(dir, 'mandate.jws');
    const limitMandate = path.join(dir, 'limit.jws');
    fs.writeFileSync(mandate, s.jws);
    fs.writeFileSync(limitMandate, sLimit.jws);
    const write = (name, value) => {
      const file = path.join(dir, name);
      fs.writeFileSync(file, JSON.stringify(value));
      return file;
    };

    const verified = runCli(['verify', s.jws, '--now', T0]);
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).valid, true);
    assert.equal(runCli(['verify', 'bogus.token.value']).status, 1);

    const within = write('within.json', buy(7400));
    const checkWithin = runCli(['check', '--mandate', mandate, '--purchase', within, '--now', T0]);
    assert.equal(checkWithin.status, 0, checkWithin.stderr);
    assert.equal(JSON.parse(checkWithin.stdout).decision, 'WITHIN_MANDATE');

    const above = write('above.json', buy(9400));
    const checkAbove = runCli(['check', '--mandate', mandate, '--purchase', above, '--now', T0]);
    assert.equal(checkAbove.status, 2);
    assert.equal(JSON.parse(checkAbove.stdout).decision, 'HUMAN_APPROVAL_REQUIRED');

    const outside = write('outside.json', buy(2500, { merchant: { host: 'other.example' } }));
    const checkOutside = runCli(['check', '--mandate', mandate, '--purchase', outside, '--now', T0]);
    assert.equal(checkOutside.status, 1);
    assert.equal(JSON.parse(checkOutside.stdout).decision, 'OUTSIDE_MANDATE');

    const splitPurchase = write('split.json', buy(8000));
    const prior = write('prior.json', [{ purchase_id: 'ord_0', amount: 15000, currency: 'EUR' }]);
    const checkSplit = runCli(['check', '--mandate', limitMandate, '--purchase', splitPurchase, '--prior', prior, '--now', T0]);
    assert.equal(checkSplit.status, 3);
    assert.equal(JSON.parse(checkSplit.stdout).decision, 'PARTIAL_EXCESS');

    const mismatch = write('mismatch.json', buy(7400, { items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7000, category: 'footwear' }] }));
    assert.equal(runCli(['check', '--mandate', mandate, '--purchase', mismatch, '--now', T0]).status, 4);

    const bundleFile = path.join(dir, 'bundle.json');
    const bundled = runCli(['bundle', '--mandate', mandate, '--purchase', within, '--out', bundleFile]);
    assert.equal(bundled.status, 0, bundled.stderr);
    const sealed = JSON.parse(fs.readFileSync(bundleFile, 'utf8'));
    assert.equal(verifyBundleSeal(sealed).valid, true);
    assert.equal(JSON.parse(bundled.stdout).bundle_hash, sealed.seal.bundle_hash);

    const reviewWithin = runCli(['review', '--bundle', bundleFile, '--now', T0]);
    assert.equal(reviewWithin.status, 0, reviewWithin.stderr);
    assert.equal(JSON.parse(reviewWithin.stdout).outcome, 'PRINCIPAL_BEARS');

    const markdown = runCli(['review', '--bundle', bundleFile, '--now', T0, '--markdown']);
    assert.equal(markdown.status, 0, markdown.stderr);
    assert.match(markdown.stdout, /# MandateScope determination ms_det_/);
    assert.match(markdown.stdout, /Outcome: PRINCIPAL_BEARS/);
    assert.match(markdown.stdout, /## Disclaimer/);

    const outsideBundle = path.join(dir, 'outside-bundle.json');
    assert.equal(runCli(['bundle', '--mandate', mandate, '--purchase', outside, '--out', outsideBundle]).status, 0);
    assert.equal(runCli(['review', '--bundle', outsideBundle, '--now', T0]).status, 1);

    const draft = path.join(dir, 'draft.json');
    fs.writeFileSync(draft, JSON.stringify(createBundleDraft({ mandate_jws: s.jws, purchase: buy(7400) }, { created_at: T0 })));
    const sealedOut = path.join(dir, 'sealed.json');
    const sealRun = runCli(['seal', draft, '--out', sealedOut]);
    assert.equal(sealRun.status, 0, sealRun.stderr);
    assert.equal(verifyBundleSeal(JSON.parse(fs.readFileSync(sealedOut, 'utf8'))).valid, true);
    assert.equal(runCli(['seal']).status, 64);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI help and usage errors', () => {
  const help = runCli(['help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);
  assert.equal(runCli(['nonsense']).status, 64);
  assert.match(runCli(['nonsense']).stderr, /Unknown command/);
  assert.equal(runCli(['check']).status, 64);
});
