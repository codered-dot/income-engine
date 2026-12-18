import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICING_CONSTANTS } from '../../lib/catalog.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { extractSketchOrBlueprint, normalizeText, wordCount } from '../../lib/text.mjs';

export const SKILL_NAME = 'micro-deliverable-or-spec-sketch';

const PLACEHOLDER_REGEX = /\b(?:TODO|TBD|FIXME)\b|\/\/\s*\.\.\.|#\s*\.\.\./i;

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['draftText'], errors);
  if (typeof payload.quotedCents !== 'number' || !Number.isFinite(payload.quotedCents) || payload.quotedCents < 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing valid numeric quotedCents.', 'quotedCents');
  }

  const draft = normalizeText(payload.draftText || '');
  const words = wordCount(draft);
  if (words > 260) {
    addError(errors, 'PROPOSAL_TOO_LONG', `Total proposal words ${words} exceeds 260-word limit.`, String(words));
  }

  const budgetCents = typeof payload.jobBudgetCents === 'number' && Number.isFinite(payload.jobBudgetCents)
    ? payload.jobBudgetCents
    : 0;
  const maxCents = Math.max(Number(payload.quotedCents) || 0, budgetCents);
  const required = maxCents >= PRICING_CONSTANTS.MICRO_DELIVERABLE_THRESHOLD_CENTS;

  const sketch = extractSketchOrBlueprint(draft);
  if (required) {
    if (sketch.kind === 'none') {
      addError(errors, 'MISSING_MICRO_DELIVERABLE', 'Scopes/budgets >= €1,000 ($1,000) require a 3-5 bullet blueprint or <= 15-line snippet.', `${maxCents}`);
    } else if (sketch.kind === 'fenced_snippet') {
      if (sketch.lineCount < 1 || sketch.lineCount > 15) {
        addError(errors, 'SNIPPET_EXCEEDS_15_LINES', `Snippet has ${sketch.lineCount} lines (must be 1..15).`, String(sketch.lineCount));
      }
    } else if (sketch.kind === 'blueprint_bullets') {
      if (sketch.bulletCount < 3 || sketch.bulletCount > 5) {
        addError(errors, 'BLUEPRINT_BULLET_COUNT_INVALID', `Blueprint has ${sketch.bulletCount} bullets (must be 3..5).`, String(sketch.bulletCount));
      }
      for (const b of sketch.lines) {
        if (b.length < 18) {
          addError(errors, 'VAGUE_BLUEPRINT_BULLET', 'Each blueprint step must be concrete (>= 18 chars).', b);
        }
      }
    }
  } else if (sketch.kind === 'fenced_snippet' && sketch.lineCount > 15) {
    addError(errors, 'SNIPPET_EXCEEDS_15_LINES', `Snippet has ${sketch.lineCount} lines (max 15).`, String(sketch.lineCount));
  }

  const ph = draft.match(PLACEHOLDER_REGEX);
  if (ph) {
    addError(errors, 'PLACEHOLDER_IN_MICRO_DELIVERABLE', 'Micro-deliverable/draft must not contain TODO/TBD/... placeholders.', ph[0]);
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    required,
    maxCents,
    sketchKind: sketch.kind,
    sketchLineCount: sketch.lineCount,
    totalWords: words
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
