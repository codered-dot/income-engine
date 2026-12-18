import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAuditRegressions } from '../lib/fixtures.mjs';
import { runSkillGate } from '../lib/run-gates.mjs';

const regressions = loadAuditRegressions();

test('audit-regressions.json contains all historical D05/E01/E02/FU1 regressions', () => {
  assert.ok(Array.isArray(regressions.cases));
  assert.ok(regressions.cases.length >= 12);
});

for (const c of regressions.cases) {
  test(`Regression ${c.id} (${c.sendId} -> ${c.skill}) fails closed with exact expected codes`, () => {
    const res = runSkillGate(c.skill, c.payload, { now: c.nowIso || regressions.nowIso });
    assert.equal(res.ok, false, `Expected failure for ${c.id}, got ok: true`);
    const actualCodes = new Set(res.errors.map((e) => e.code));
    for (const expectedCode of c.expectedCodes) {
      assert.ok(
        actualCodes.has(expectedCode),
        `${c.id} missing expected code ${expectedCode}. Got: ${JSON.stringify([...actualCodes])}`
      );
    }
  });
}
