import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const SKILLS_ROOT = path.resolve(THIS_DIR, '..');
export const REPO_ROOT = path.resolve(SKILLS_ROOT, '..', '..');

export const SKILL_NAMES = Object.freeze([
  'tos-safe-job-discovery',
  'lead-qualification-and-fit-scoring',
  'brief-deconstruction-and-pain-mining',
  'verified-proof-matching',
  'deterministic-scope-and-margin-pricing',
  'platform-and-gig-offer-packaging',
  'first-two-line-diagnostic-hook',
  'micro-deliverable-or-spec-sketch',
  'qualifying-question-craft',
  'compliance-and-tos-guardrail',
  'reply-triage-and-scope-defense',
  'follow-up-cadence',
  'pipeline-and-contract-tracker'
]);

export const LEGACY_DELETED_PATHS = Object.freeze([
  'skills/freelance/offer-positioning-and-proof-index/SKILL.md',
  'skills/freelance/offer-positioning-and-proof-index/scripts/gate.mjs',
  'skills/freelance/offer-positioning-and-proof-index/evals/adversarial.test.mjs',
  'skills/freelance/scope-and-margin-pricing/SKILL.md',
  'skills/freelance/scope-and-margin-pricing/scripts/gate.mjs',
  'skills/freelance/scope-and-margin-pricing/evals/adversarial.test.mjs'
]);

export function clone(value) {
  return structuredClone(value);
}

export function loadJson(relFromSkillsRoot) {
  const full = path.join(SKILLS_ROOT, relFromSkillsRoot);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

export function loadGoldenPack() {
  return loadJson('fixtures/golden-pack.json');
}

export function loadAuditRegressions() {
  return loadJson('fixtures/audit-regressions.json');
}

export function runGateCli(skillName, payload, nowIso = '2026-12-18T02:00:00Z') {
  const gatePath = path.join(SKILLS_ROOT, skillName, 'scripts', 'gate.mjs');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codered-gate-'));
  const tmpFile = path.join(tmpDir, 'input.json');
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(payload), 'utf8');
    const args = [gatePath, '--input', tmpFile];
    if (nowIso) args.push('--now', nowIso);
    const stdout = execFileSync(process.execPath, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
    return { status: 0, result: JSON.parse(stdout), stdout, stderr: '' };
  } catch (err) {
    const stdout = String(err.stdout || '');
    const stderr = String(err.stderr || '');
    let result = null;
    try {
      result = JSON.parse(stdout);
    } catch {
      result = null;
    }
    return { status: typeof err.status === 'number' ? err.status : 1, result, stdout, stderr };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
