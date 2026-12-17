/**
 * Shared helpers for the ten FREELANCE quality gates.
 *
 * Every gate is a deterministic script. It reads one JSON case pack
 * (`--input pack.json`) and prints one JSON object to stdout:
 *
 *   { skill, ok, errors: [{ code, message, evidence }], evidence: {...} }
 *
 * Exit code 0 = pass, 1 = fail closed. A missing input, missing field or
 * missing evidence is a failure, never a pass. The gates never call the
 * network, never send, never spend and never trust a prose claim alone.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function parseArgs(argv = process.argv.slice(2)) {
  const out = { input: null, now: null, write: false, noWrite: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--input' || a === '-i') out.input = argv[++i] || null;
    else if (a.startsWith('--input=')) out.input = a.slice(8);
    else if (a === '--now') out.now = argv[++i] || null;
    else if (a.startsWith('--now=')) out.now = a.slice(6);
    else if (a === '--write') out.write = true;
    else if (a === '--no-write') out.noWrite = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

export function readJson(path, fallback = null) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export function fail(code, message, evidence = null) {
  return { code, message, ...(evidence !== null ? { evidence } : {}) };
}

export function result(skill, errors, evidence = {}) {
  return { skill, ok: errors.length === 0, errors, evidence };
}

export function emit(res) {
  process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
  process.exit(res.ok ? 0 : 1);
}

export function runGate(skill, check) {
  const args = parseArgs();
  if (args.help) {
    process.stdout.write(`${skill}: node skills/freelance/${skill}/scripts/gate.mjs --input <pack.json> [--now ISO] [--no-write]\n`);
    process.exit(0);
  }
  if (!args.input) {
    emit(result(skill, [fail('INPUT_REQUIRED', 'give --input <pack.json>')]));
  }
  const pack = readJson(resolve(args.input));
  if (!pack || typeof pack !== 'object') {
    emit(result(skill, [fail('INPUT_INVALID', `not a JSON object: ${args.input}`)]));
  }
  let res;
  try {
    res = check(pack, args);
  } catch (err) {
    res = result(skill, [fail('GATE_CRASHED', String(err?.message || err).slice(0, 500))]);
  }
  emit(res);
}

export function nowOf(pack, args = {}) {
  const raw = args.now || pack?.now || null;
  const d = raw ? new Date(raw) : new Date();
  return Number.isNaN(d.getTime()) ? null : d;
}

export function iso(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function hoursBetween(a, b) {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3600000;
}
