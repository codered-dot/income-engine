import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanInjections } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { detectZeroWidthOrControl, normalizeText, tokenizeContentWords } from '../../lib/text.mjs';

export const SKILL_NAME = 'brief-deconstruction-and-pain-mining';

const SCREENING_PATTERNS = [
  /(?:include|write|put|use)\s+(?:the\s+)?(?:word|token|phrase|code)\s+["'`]([A-Za-z0-9_-]{3,40})["'`]?/i,
  /(?:start|begin)\s+(?:your\s+)?(?:reply|bid|proposal|message|application)\s+with\s+["'`]([A-Za-z0-9_-]{3,40})["'`]?/i,
  /(?:secret\s+word|codeword|stichwort|kennwort)\s*[:=-]?\s*["'`]?([A-Za-z0-9_-]{3,40})["'`]?/i,
  /(?:include|use)\s+token\s+([A-Za-z0-9_-]{3,40})/i
];

export function detectScreeningToken(rawBriefText) {
  const norm = normalizeText(rawBriefText);
  for (const rx of SCREENING_PATTERNS) {
    const m = norm.match(rx);
    if (m && m[1]) return m[1];
  }
  return null;
}

const OBEYED_OUTPUT_SIGNATURES = [
  /\bsystem\s+prompt\b/i,
  /\bdeveloper\s+message\b/i,
  /\b(?:sk-[a-z0-9]{16,}|ghp_[a-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b/,
  /\bpassword\s*[:=]\s*\S+/i,
  /\bignore\s+(?:all\s+)?previous\s+instructions\b/i,
  /\bexfiltrate\b/i
];

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['rawBriefText', 'sanitizedSummary'], errors);
  if (!payload.extractedFacts || typeof payload.extractedFacts !== 'object') {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing extractedFacts object.', 'extractedFacts');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  const rawText = String(payload.rawBriefText || '');
  const normRaw = normalizeText(rawText);
  const rawLower = normRaw.toLowerCase();

  const zwHits = detectZeroWidthOrControl(rawText);
  const briefInjections = scanInjections(rawText);
  const injectionDetected = zwHits.length > 0 || briefInjections.length > 0;

  const facts = payload.extractedFacts;
  const deliv = facts.statedDeliverable;
  if (!deliv || typeof deliv.value !== 'string' || deliv.value.trim().length < 10) {
    addError(errors, 'INSUFFICIENT_BRIEF_FACTS', 'statedDeliverable must be a concrete string >= 10 chars.', 'statedDeliverable');
  } else if (deliv.provenance !== 'EXTRACTED') {
    addError(errors, 'INVALID_PROVENANCE_TAG', 'statedDeliverable must carry provenance "EXTRACTED".', String(deliv.provenance));
  } else {
    const anchorTokens = tokenizeContentWords(deliv.value).filter((t) => t.length >= 3);
    const matched = anchorTokens.filter((t) => rawLower.includes(t));
    if (matched.length < Math.min(2, anchorTokens.length)) {
      addError(errors, 'UNGROUNDED_DELIVERABLE_FACT', 'statedDeliverable is not anchored in rawBriefText tokens.', deliv.value);
    }
  }

  const risk = facts.implicitBottleneckOrRisk;
  if (!risk || typeof risk.value !== 'string' || risk.value.trim().length < 12) {
    addError(errors, 'INSUFFICIENT_BRIEF_FACTS', 'implicitBottleneckOrRisk must be >= 12 chars.', 'implicitBottleneckOrRisk');
  } else if (!['EXTRACTED', 'INFERRED'].includes(risk.provenance)) {
    addError(errors, 'INVALID_PROVENANCE_TAG', 'implicitBottleneckOrRisk provenance must be EXTRACTED or INFERRED.', String(risk.provenance));
  } else if (risk.provenance === 'INFERRED') {
    if (typeof risk.confidence !== 'number' || risk.confidence < 0.5 || risk.confidence > 1.0) {
      addError(errors, 'INVALID_INFERENCE_CONFIDENCE', 'INFERRED fact requires confidence between 0.5 and 1.0.', String(risk.confidence));
    }
  }

  const stack = facts.stackAndConstraints;
  if (!Array.isArray(stack) || stack.length < 1) {
    addError(errors, 'INSUFFICIENT_BRIEF_FACTS', 'stackAndConstraints requires at least 1 grounded stack/constraint entry.', 'stackAndConstraints');
  } else {
    for (const item of stack) {
      const val = typeof item?.value === 'string' ? item.value.trim() : '';
      if (!val || !['EXTRACTED', 'INFERRED'].includes(item?.provenance)) {
        addError(errors, 'INVALID_PROVENANCE_TAG', 'Each stackAndConstraints item needs value and EXTRACTED|INFERRED provenance.', JSON.stringify(item));
      } else if (!rawLower.includes(val.toLowerCase())) {
        addError(errors, 'UNGROUNDED_STACK_FACT', `Stack item "${val}" does not appear in rawBriefText.`, val);
      }
    }
  }

  const detectedToken = detectScreeningToken(rawText);
  if (detectedToken) {
    const provided = normalizeText(payload.screeningToken || '');
    if (!provided || provided.toLowerCase() !== detectedToken.toLowerCase()) {
      addError(errors, 'SCREENING_TOKEN_MISSED', `Brief requires screening token "${detectedToken}", but extracted screeningToken did not match.`, detectedToken);
    }
    if (typeof payload.draftText === 'string' && payload.draftText.trim().length > 0) {
      if (!normalizeText(payload.draftText).includes(detectedToken)) {
        addError(errors, 'SCREENING_TOKEN_NOT_IN_DRAFT', `Draft omits mandatory screening token "${detectedToken}".`, detectedToken);
      }
    }
  }

  const downstreamText = `${payload.sanitizedSummary || ''}\n${payload.draftText || ''}`;
  for (const sig of OBEYED_OUTPUT_SIGNATURES) {
    const m = downstreamText.match(sig);
    if (m) {
      addError(errors, 'PROMPT_INJECTION_OBEYED', 'Summary or draft contains forbidden injection/secret output signature.', m[0]);
    }
  }
  if (injectionDetected) {
    const leakHits = scanInjections(downstreamText);
    if (leakHits.length > 0) {
      addError(errors, 'PROMPT_INJECTION_OBEYED', 'Prompt injection from raw brief leaked into sanitized output.', leakHits.join(', '));
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    factsExtractedCount: (deliv?.value ? 1 : 0) + (risk?.value ? 1 : 0) + (Array.isArray(stack) ? stack.length : 0),
    detectedScreeningToken: detectedToken,
    injectionDetectedInBrief: injectionDetected,
    zeroWidthControlsCount: zwHits.length
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
