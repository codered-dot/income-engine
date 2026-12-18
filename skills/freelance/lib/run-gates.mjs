import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { evaluate as evalDiscovery } from '../tos-safe-job-discovery/scripts/gate.mjs';
import { evaluate as evalQualification } from '../lead-qualification-and-fit-scoring/scripts/gate.mjs';
import { evaluate as evalBrief } from '../brief-deconstruction-and-pain-mining/scripts/gate.mjs';
import { evaluate as evalProof } from '../verified-proof-matching/scripts/gate.mjs';
import { evaluate as evalPricing } from '../deterministic-scope-and-margin-pricing/scripts/gate.mjs';
import { evaluate as evalPackaging } from '../platform-and-gig-offer-packaging/scripts/gate.mjs';
import { evaluate as evalHook } from '../first-two-line-diagnostic-hook/scripts/gate.mjs';
import { evaluate as evalMicro } from '../micro-deliverable-or-spec-sketch/scripts/gate.mjs';
import { evaluate as evalQuestions } from '../qualifying-question-craft/scripts/gate.mjs';
import { evaluate as evalCompliance } from '../compliance-and-tos-guardrail/scripts/gate.mjs';
import { evaluate as evalReply } from '../reply-triage-and-scope-defense/scripts/gate.mjs';
import { evaluate as evalFollowUp } from '../follow-up-cadence/scripts/gate.mjs';
import { evaluate as evalPipeline } from '../pipeline-and-contract-tracker/scripts/gate.mjs';
import { SKILLS_ROOT } from './fixtures.mjs';

export const GATE_EVALUATORS = Object.freeze({
  'tos-safe-job-discovery': evalDiscovery,
  'lead-qualification-and-fit-scoring': evalQualification,
  'brief-deconstruction-and-pain-mining': evalBrief,
  'verified-proof-matching': evalProof,
  'deterministic-scope-and-margin-pricing': evalPricing,
  'platform-and-gig-offer-packaging': evalPackaging,
  'first-two-line-diagnostic-hook': evalHook,
  'micro-deliverable-or-spec-sketch': evalMicro,
  'qualifying-question-craft': evalQuestions,
  'compliance-and-tos-guardrail': evalCompliance,
  'reply-triage-and-scope-defense': evalReply,
  'follow-up-cadence': evalFollowUp,
  'pipeline-and-contract-tracker': evalPipeline
});

export const STAGE_PIPELINES = Object.freeze({
  discovery: ['tos-safe-job-discovery', 'lead-qualification-and-fit-scoring'],
  scoping: ['brief-deconstruction-and-pain-mining', 'verified-proof-matching', 'deterministic-scope-and-margin-pricing'],
  proposal: [
    'tos-safe-job-discovery',
    'lead-qualification-and-fit-scoring',
    'brief-deconstruction-and-pain-mining',
    'verified-proof-matching',
    'deterministic-scope-and-margin-pricing',
    'platform-and-gig-offer-packaging',
    'first-two-line-diagnostic-hook',
    'micro-deliverable-or-spec-sketch',
    'qualifying-question-craft',
    'compliance-and-tos-guardrail'
  ],
  offer: ['deterministic-scope-and-margin-pricing', 'platform-and-gig-offer-packaging', 'compliance-and-tos-guardrail'],
  reply: ['reply-triage-and-scope-defense', 'compliance-and-tos-guardrail'],
  followup: ['follow-up-cadence', 'compliance-and-tos-guardrail'],
  pipeline: ['pipeline-and-contract-tracker']
});

export function runSkillGate(skillName, payload, opts = {}) {
  const fn = GATE_EVALUATORS[skillName];
  if (!fn) {
    return {
      skill: skillName,
      ok: false,
      errors: [{ code: 'UNKNOWN_SKILL_GATE', message: `No evaluator registered for "${skillName}".`, evidence: skillName }],
      evidence: {}
    };
  }
  return fn(payload, opts);
}

export function runStagePipeline(stageName, packBySkill, opts = {}) {
  const skills = STAGE_PIPELINES[stageName];
  if (!skills) {
    return {
      stage: stageName,
      ok: false,
      errors: [{ code: 'UNKNOWN_PIPELINE_STAGE', message: `Unknown stage "${stageName}".`, evidence: stageName }],
      results: []
    };
  }
  const results = [];
  const errors = [];
  for (const skill of skills) {
    const payload = packBySkill?.[skill];
    if (!payload || typeof payload !== 'object') {
      const fail = {
        skill,
        ok: false,
        errors: [{ code: 'MISSING_STAGE_PAYLOAD', message: `Missing input slice for "${skill}".`, evidence: skill }],
        evidence: {}
      };
      results.push(fail);
      errors.push(...fail.errors.map((e) => ({ skill, ...e })));
      continue;
    }
    const res = runSkillGate(skill, payload, opts);
    results.push(res);
    if (!res.ok) {
      errors.push(...res.errors.map((e) => ({ skill, ...e })));
    }
  }
  return {
    stage: stageName,
    ok: errors.length === 0,
    passedCount: results.filter((r) => r.ok).length,
    totalGates: results.length,
    errors,
    results
  };
}

export function runAllGatesOnPack(pack, opts = {}) {
  const skillsObj = pack?.skills || pack;
  const results = [];
  for (const skill of Object.keys(GATE_EVALUATORS)) {
    const payload = skillsObj?.[skill];
    if (!payload) {
      results.push({
        skill,
        ok: false,
        errors: [{ code: 'MISSING_PACK_ENTRY', message: `Golden pack missing "${skill}".`, evidence: skill }],
        evidence: {}
      });
    } else {
      results.push(runSkillGate(skill, payload, opts));
    }
  }
  return {
    ok: results.every((r) => r.ok),
    passedCount: results.filter((r) => r.ok).length,
    totalGates: results.length,
    results
  };
}

function parseRunnerArgs(argv) {
  const out = { all: false, stage: null, skill: null, pack: null, input: null, now: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--all') out.all = true;
    else if (a === '--stage') { out.stage = argv[i + 1] ?? null; i += 1; }
    else if (a === '--skill') { out.skill = argv[i + 1] ?? null; i += 1; }
    else if (a === '--pack') { out.pack = argv[i + 1] ?? null; i += 1; }
    else if (a === '--input') { out.input = argv[i + 1] ?? null; i += 1; }
    else if (a === '--now') { out.now = argv[i + 1] ?? null; i += 1; }
    else throw new Error(`UNKNOWN_ARG:${a}`);
  }
  return out;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = parseRunnerArgs(process.argv.slice(2));
    const opts = { now: args.now };
    if (args.all) {
      const packPath = path.resolve(args.pack || path.join(SKILLS_ROOT, 'fixtures', 'golden-pack.json'));
      const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
      const report = runAllGatesOnPack(pack, opts);
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      process.exitCode = report.ok ? 0 : 1;
    } else if (args.stage) {
      const packPath = path.resolve(args.pack || path.join(SKILLS_ROOT, 'fixtures', 'golden-pack.json'));
      const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'));
      const report = runStagePipeline(args.stage, pack.skills || pack, opts);
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      process.exitCode = report.ok ? 0 : 1;
    } else if (args.skill) {
      if (!args.input) throw new Error('MISSING_INPUT_FOR_SKILL');
      const payload = JSON.parse(fs.readFileSync(path.resolve(args.input), 'utf8'));
      const report = runSkillGate(args.skill, payload, opts);
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      process.exitCode = report.ok ? 0 : 1;
    } else {
      throw new Error('SPECIFY_ALL_STAGE_OR_SKILL');
    }
  } catch (err) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2)}\n`);
    process.exitCode = 1;
  }
}
