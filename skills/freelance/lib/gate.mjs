import fs from 'node:fs';
import path from 'node:path';
import { RULE_VERSION } from './catalog.mjs';

export function parseCliArgs(argv) {
  const args = { input: null, now: null, pretty: false, strict: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--input') {
      args.input = argv[i + 1] ?? null;
      i += 1;
    } else if (token === '--now') {
      args.now = argv[i + 1] ?? null;
      i += 1;
    } else if (token === '--pretty') {
      args.pretty = true;
    } else if (token === '--strict') {
      args.strict = true;
    } else {
      throw new Error(`UNKNOWN_CLI_ARG:${token}`);
    }
  }
  if (!args.input) {
    throw new Error('MISSING_CLI_INPUT_FLAG');
  }
  if (/^(?:https?|ftp):\/\//i.test(args.input)) {
    throw new Error('NETWORK_FORBIDDEN_IN_GATE');
  }
  return args;
}

export function readInputJson(inputPath) {
  let raw;
  if (inputPath === '-') {
    raw = fs.readFileSync(0, 'utf8');
  } else {
    const resolved = path.resolve(inputPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`INPUT_FILE_NOT_FOUND:${inputPath}`);
    }
    raw = fs.readFileSync(resolved, 'utf8');
  }
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INPUT_MUST_BE_JSON_OBJECT');
  }
  return parsed;
}

export function parseIsoMs(value, fieldName, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    addError(errors, 'MISSING_REQUIRED_FIELD', `Missing timestamp field "${fieldName}".`, fieldName);
    return null;
  }
  const isoStrict = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoStrict.test(value.trim())) {
    addError(errors, 'INVALID_TIMESTAMP', `Field "${fieldName}" must be full ISO-8601 with timezone.`, value);
    return null;
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    addError(errors, 'INVALID_TIMESTAMP', `Field "${fieldName}" is not a valid date.`, value);
    return null;
  }
  return ms;
}

export function addError(errors, code, message, evidence = '') {
  const ev = typeof evidence === 'string' ? evidence.slice(0, 240) : JSON.stringify(evidence ?? '').slice(0, 240);
  const exists = errors.some((e) => e.code === code && e.evidence === ev);
  if (!exists) {
    errors.push({ code, message, evidence: ev });
  }
}

export function requireFields(obj, fields, errors, prefix = '') {
  let allPresent = true;
  for (const field of fields) {
    const val = obj?.[field];
    const missing =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim().length === 0) ||
      (typeof val === 'number' && !Number.isFinite(val));
    if (missing) {
      addError(errors, 'MISSING_REQUIRED_FIELD', `Missing required field "${prefix}${field}".`, `${prefix}${field}`);
      allPresent = false;
    }
  }
  return allPresent;
}

export function makeResult(skill, errors, evidence = {}) {
  return {
    skill,
    ruleVersion: RULE_VERSION,
    ok: errors.length === 0,
    errors,
    evidence
  };
}

export function resolveNowMs(nowArg, errors) {
  if (nowArg) {
    const ms = parseIsoMs(nowArg, '--now', errors);
    return ms === null ? { nowMs: null, nowIso: null } : { nowMs: ms, nowIso: new Date(ms).toISOString() };
  }
  const ms = Date.now();
  return { nowMs: ms, nowIso: new Date(ms).toISOString() };
}

export function runGateMain(skillName, evaluateFn) {
  let pretty = false;
  try {
    const args = parseCliArgs(process.argv.slice(2));
    pretty = args.pretty;
    const payload = readInputJson(args.input);
    const result = evaluateFn(payload, { now: args.now, strict: args.strict });
    process.stdout.write(`${JSON.stringify(result, null, pretty ? 2 : 0)}\n`);
    process.exitCode = result.ok ? 0 : 1;
  } catch (err) {
    const code = String(err?.message || 'GATE_INTERNAL_ERROR').split(':')[0];
    const fail = makeResult(
      skillName,
      [{ code, message: String(err?.message || err), evidence: '' }],
      { failedClosed: true }
    );
    process.stdout.write(`${JSON.stringify(fail, null, pretty ? 2 : 0)}\n`);
    process.exitCode = 1;
  }
}
