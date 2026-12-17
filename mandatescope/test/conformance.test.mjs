import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBundleDraft } from '../src/bundle.js';
import { reviewDispute } from '../src/dispute.js';
import { evaluatePurchase } from '../src/evaluator.js';
import { verifyMandateToken } from '../src/mandate.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const vectorsPath = path.join(root, 'conformance', 'vectors.json');
const data = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

test('conformance file is exactly the output of scripts/make-vectors.mjs', () => {
  const regenerated = spawnSync(process.execPath, ['scripts/make-vectors.mjs'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.equal(regenerated.status, 0, regenerated.stderr);
  assert.equal(regenerated.stdout, fs.readFileSync(vectorsPath, 'utf8'));
});

test('conformance header, keys and mandates are well formed', () => {
  assert.equal(data.v, 'ms.conformance/1');
  assert.equal(data.policy_version, 'MS-POLICY-1');
  assert.equal(data.vectors.length >= 8, true);
  assert.match(data.keys.principal.kid, /^ms_key_/);
  assert.match(data.keys.agent.kid, /^ms_key_/);
  assert.equal(data.keys.principal.publicJwk.x.length > 20, true);
  for (const [name, jws] of Object.entries(data.mandates)) {
    const checked = verifyMandateToken(jws, { now: data.created_at });
    assert.equal(checked.valid, true, `mandate ${name}`);
    assert.equal(checked.claims.issuer.key.x, data.keys.principal.publicJwk.x);
    assert.equal(checked.claims.agent.key.x, data.keys.agent.publicJwk.x);
  }
  const ids = data.vectors.map((vector) => vector.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('every conformance vector matches the engine for evaluation and dispute review', () => {
  for (const vector of data.vectors) {
    const mandateJws = data.mandates[vector.mandate];
    assert.ok(mandateJws, `unknown mandate ${vector.mandate}`);
    const now = vector.now ?? data.created_at;
    const evaluation = evaluatePurchase({
      mandateJws,
      purchase: vector.purchase,
      approvalJws: vector.approval_jws,
      priorAuthorized: vector.prior_authorized ?? [],
      now,
    });
    const expected = vector.expected;
    assert.equal(evaluation.decision, expected.decision, vector.id);
    assert.equal(evaluation.authorized_amount, expected.authorized_amount, vector.id);
    assert.equal(evaluation.excess_amount, expected.excess_amount, vector.id);
    const codes = evaluation.findings.map((finding) => finding.code);
    for (const code of expected.reasons_includes) {
      assert.ok(codes.includes(code), `${vector.id} should include ${code}, got ${codes.join(',')}`);
    }
    if (expected.reasons_includes.length === 0) assert.deepEqual(codes, [], vector.id);

    const determination = reviewDispute({
      bundle: createBundleDraft({
        mandate_jws: mandateJws,
        purchase: vector.purchase,
        ...(vector.approval_jws ? { approval_jws: vector.approval_jws } : {}),
        ...(vector.prior_authorized ? { prior_authorized: vector.prior_authorized } : {}),
      }, { created_at: data.created_at }),
      now,
    });
    assert.equal(determination.outcome, expected.outcome, vector.id);
    assert.equal(determination.principal_amount, expected.principal_amount, vector.id);
    assert.equal(determination.merchant_amount, expected.merchant_amount, vector.id);
    assert.equal(determination.currency, 'EUR', vector.id);
  }
});
