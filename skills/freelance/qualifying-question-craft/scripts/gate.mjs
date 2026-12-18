import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanCallClosers } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { classifyQuestion, extractQuestions, normalizeText } from '../../lib/text.mjs';

export const SKILL_NAME = 'qualifying-question-craft';

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['language', 'draftText'], errors);
  const draft = normalizeText(payload.draftText || '');

  const callHits = scanCallClosers(draft);
  if (callHits.length > 0) {
    addError(errors, 'CALL_CLOSER_FORBIDDEN', 'Proposal must not ask to hop on/book a call.', callHits.join(', '));
  }

  const questions = extractQuestions(draft);
  if (questions.length < 1 || questions.length > 2) {
    addError(errors, 'QUESTION_COUNT_INVALID', `Expected 1 or 2 closing questions, found ${questions.length}.`, String(questions.length));
  }

  const classified = questions.map((q) => {
    const c = classifyQuestion(q);
    const startPos = draft.lastIndexOf(q);
    const endPos = startPos + q.length;
    const midPos = startPos + q.length / 2;
    const inClosingHalf =
      draft.length > 0 &&
      startPos > 0 &&
      midPos >= draft.length * 0.55 &&
      endPos >= draft.length * 0.70;
    return { ...c, inClosingHalf };
  });

  if (classified.length > 0 && !classified.every((c) => c.inClosingHalf)) {
    addError(errors, 'QUESTIONS_NOT_AT_CLOSE', 'Qualifying questions must sit at the closing end of the proposal.', classified.map((c) => c.question).join(' | '));
  }

  for (const c of classified) {
    if (c.isCallRequest || !c.isNonYesNo) {
      addError(errors, 'YES_NO_OR_CALL_CLOSER_FORBIDDEN', 'Closing question must be a sharp non-yes/no or alternative-fork technical question, not yes/no or call ask.', c.question);
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    questionCount: questions.length,
    questions: classified,
    callClosersDetected: callHits
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
