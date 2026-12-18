import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanSlop } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { extractOpeningHook, normalizeText } from '../../lib/text.mjs';

export const SKILL_NAME = 'first-two-line-diagnostic-hook';

const GENERIC_OPENER_PATTERNS = [
  /^(?:hi|hello|hey|dear|greetings|good\s+(?:morning|afternoon|evening)|hallo|guten\s+(?:tag|morgen|abend)|sehr\s+geehrte\w*)\b/i,
  /\b(?:i\s+saw\s+your|i\s+read\s+your|i\s+noticed\s+your|i\s+came\s+across\s+your)\s+(?:\S+\s+){0,3}(?:job|post|posting|ad|listing|project)\b/i,
  /\bi(?:'m|\s+am)\s+(?:excited|thrilled|happy|writing)\s+to\s+(?:apply|bid|reach\s+out)\b/i,
  /\bas\s+a\s+(?:senior|seasoned|experienced|dedicated)\b/i,
  /\bhiermit\s+bewerbe\s+ich\s+mich\b/i,
  /\bich\s+habe\s+ihre\s+ausschreibung\s+gelesen\b/i
];

const DIAGNOSTIC_SIGNALS = [
  /\b(?:duplicate|retry|retries|rejects?|refuses?|fails?|breaks?|corrupts?|missing|invalid|latency|timeout|leaks?|blocks?|prevents?|stops?|without|lacks?|before|instead|tradeoff|doppelt|fehlerhaft|ablehnt|verhindert|bricht|ohne)\b/i,
  /\b\d+(?:\.\d+)?(?:%|ms|s|x|\s+rows?|\s+tests?|\s+cases?)\b/i,
  /->/
];

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['language', 'draftText'], errors);
  if (!Array.isArray(payload.briefAnchors) || payload.briefAnchors.length === 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'briefAnchors must be a non-empty array.', 'briefAnchors');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  const hook = extractOpeningHook(payload.draftText || '');
  if (!hook.hookText) {
    addError(errors, 'HOOK_EMPTY', 'Draft contains no opening hook lines.', 'draftText');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (hook.charCount > 220) {
    addError(errors, 'HOOK_TOO_LONG', `Opening hook is ${hook.charCount} chars (max 220).`, `${hook.charCount}>220`);
  }

  for (const rx of GENERIC_OPENER_PATTERNS) {
    const m = hook.hookText.match(rx);
    if (m) {
      addError(errors, 'HOOK_GENERIC_FILLER', 'Opening hook contains generic greeting or job-post filler.', m[0]);
    }
  }

  const slopHits = scanSlop(hook.hookText);
  if (slopHits.length > 0) {
    addError(errors, 'AI_SLOP_PHRASE_DETECTED', 'Opening hook contains banned AI-slop phrase.', slopHits.join(', '));
  }

  const lowerHook = normalizeText(hook.hookText).toLowerCase();
  const anchorMatches = payload.briefAnchors
    .map((a) => String(a).trim())
    .filter((a) => a.length >= 2 && lowerHook.includes(a.toLowerCase()));

  if (anchorMatches.length === 0) {
    addError(errors, 'HOOK_NO_BRIEF_ANCHOR', 'Opening hook references zero briefAnchors.', hook.hookText);
  }

  const hasDiagnosticSignal = DIAGNOSTIC_SIGNALS.some((rx) => rx.test(hook.hookText)) || anchorMatches.length >= 2;
  if (!hasDiagnosticSignal) {
    addError(errors, 'HOOK_NOT_DIAGNOSTIC', 'Opening hook lacks a concrete diagnosis, tradeoff, or outcome metric.', hook.hookText);
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    hookText: hook.hookText,
    hookCharCount: hook.charCount,
    hookLineCount: hook.lineCount,
    anchorMatches
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
