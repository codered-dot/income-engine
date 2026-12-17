#!/usr/bin/env node
/**
 * Run all ten FREELANCE skill gates on one case pack.
 * Usage: node skills/freelance/lib/run-gates.mjs --input <pack.json> [--now ISO]
 * Prints one JSON report. Exit 0 only when all ten gates pass.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, result } from './gate.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const GATE_SKILLS = [
  'offer-positioning-and-proof-index',
  'scope-and-margin-pricing',
  'tos-safe-job-discovery',
  'compliance-and-tos-guardrail',
  'lead-qualification-and-fit-scoring',
  'brief-deconstruction-and-pain-mining',
  'diagnostic-proposal-craft',
  'reply-triage-and-scope-defense',
  'follow-up-cadence',
  'contract-and-paid-handoff-tracking',
];

export function runQualityGates(inputPath, { now = null, timeoutMs = 60000 } = {}) {
  const absolute = resolve(inputPath);
  const pack = readJson(absolute);
  if (!pack) {
    return { version: 1, ok: false, gates: [], failures: [{ skill: '*', code: 'INPUT_INVALID', message: `not JSON: ${inputPath}` }] };
  }
  const gates = [];
  const failures = [];
  for (const skill of GATE_SKILLS) {
    const script = join(ROOT, skill, 'scripts', 'gate.mjs');
    const args = [script, '--input', absolute];
    if (now) args.push('--now', now);
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 });
    let parsed = null;
    try {
      parsed = JSON.parse(String(r.stdout || '').trim());
    } catch {
      parsed = null;
    }
    if (!parsed) {
      const row = { skill, ok: false, errors: [{ code: 'GATE_OUTPUT_INVALID', message: String(r.stderr || r.stdout || `exit ${r.status}`).slice(0, 400) }], evidence: {} };
      gates.push(row);
      failures.push({ skill, code: 'GATE_OUTPUT_INVALID', message: row.errors[0].message });
      continue;
    }
    const ok = r.status === 0 && parsed.ok === true;
    gates.push({ ...parsed, ok });
    if (!ok) for (const e of parsed.errors || []) failures.push({ skill, code: e.code, message: e.message });
  }
  return {
    version: 1,
    ok: failures.length === 0,
    skillCount: GATE_SKILLS.length,
    passed: gates.filter((g) => g.ok).length,
    gates,
    failures,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  let input = null;
  let now = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--input' || argv[i] === '-i') input = argv[++i] || null;
    else if (argv[i].startsWith('--input=')) input = argv[i].slice(8);
    else if (argv[i] === '--now') now = argv[++i] || null;
  }
  if (!input) {
    process.stdout.write(`${JSON.stringify(result('run-gates', [{ code: 'INPUT_REQUIRED', message: 'give --input <pack.json>' }]), null, 2)}\n`);
    process.exit(1);
  }
  const report = runQualityGates(input, { now });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(report.ok ? 0 : 1);
}
