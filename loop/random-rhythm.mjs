import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseCliArgs } from '../os/core/cli-args.mjs';

export function assertDefiniteGoApproval(approvalPath = 'state/definite-go-approval.json') {
  if (!fs.existsSync(approvalPath)) throw new Error('ERR_MISSING_DEFINITE_GO_APPROVAL: system remains on HOLD');
  const doc = JSON.parse(fs.readFileSync(approvalPath, 'utf8'));
  if (doc.definite_go !== true || doc.hold_active !== false) {
    throw new Error('ERR_HOLD_ACTIVE_BY_MASTER_ORDER: definite_go must be true and hold_active false');
  }
  return doc;
}

export function computeRandomizedSchedule({
  platforms = ['youtube', 'tiktok', 'rumble', 'odysee'],
  minJitterMin = 15,
  maxJitterMin = 95,
  minStaggerMin = 60,
  maxStaggerMin = 270,
  baseEpochMs = Date.now()
} = {}) {
  const randInt = (lo, hi) => crypto.randomInt(lo, hi + 1);
  const runDelayMinutes = randInt(minJitterMin, maxJitterMin);
  const platformOffsetsMin = {};
  let cursor = runDelayMinutes;
  const shuffled = [...platforms].sort(() => crypto.randomInt(0, 3) - 1);
  for (const p of shuffled) {
    platformOffsetsMin[p] = {
      short_offset_min: cursor,
      short_at_utc: new Date(baseEpochMs + cursor * 60000).toISOString(),
      long_offset_min: cursor + randInt(90, 180),
      long_at_utc: new Date(baseEpochMs + (cursor + 120) * 60000).toISOString()
    };
    cursor += randInt(minStaggerMin, maxStaggerMin);
  }
  return { generated_at_utc: new Date(baseEpochMs).toISOString(), run_delay_min: runDelayMinutes, platform_schedule: platformOffsetsMin };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  if (flags['assert-go']) assertDefiniteGoApproval();
  const sched = computeRandomizedSchedule();
  if (flags.wait && Number(sched.run_delay_min) > 0) {
    await new Promise((r) => setTimeout(r, sched.run_delay_min * 60000));
  }
  console.log(JSON.stringify(sched, null, 2));
}
