// tests/random-rhythm.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertDefiniteGoApproval, computeRandomizedSchedule } from '../loop/random-rhythm.mjs';

test('assertDefiniteGoApproval fails closed when missing or hold_active=true', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-go-'));
  const p = path.join(tmp, 'go.json');
  assert.throws(() => assertDefiniteGoApproval(p), /ERR_MISSING_DEFINITE_GO_APPROVAL/);
  await fsp.writeFile(p, JSON.stringify({ definite_go: false, hold_active: true }));
  assert.throws(() => assertDefiniteGoApproval(p), /ERR_HOLD_ACTIVE_BY_MASTER_ORDER/);
  await fsp.writeFile(p, JSON.stringify({ definite_go: true, hold_active: false }));
  assert.equal(assertDefiniteGoApproval(p).definite_go, true);
  await fsp.rm(tmp, { recursive: true, force: true });
});

test('computeRandomizedSchedule respects non-zero jitter and platform stagger bounds', () => {
  const s = computeRandomizedSchedule({ baseEpochMs: 1766000000000 });
  assert.ok(s.run_delay_min >= 15 && s.run_delay_min <= 95);
  for (const p of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    assert.ok(s.platform_schedule[p].long_offset_min > s.platform_schedule[p].short_offset_min);
  }
});
