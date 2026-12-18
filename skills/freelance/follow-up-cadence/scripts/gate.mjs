import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPlatform } from '../../lib/catalog.mjs';
import {
  scanBrandIdentity,
  scanCheckoutOrProduct,
  scanFinalityPromise,
  scanGuiltFollowUp,
  scanSlop
} from '../../lib/compliance.mjs';
import { addError, makeResult, parseIsoMs, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { normalizeText, wordCount } from '../../lib/text.mjs';

export const SKILL_NAME = 'follow-up-cadence';

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowMs, nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['channel', 'originalSentAt', 'originalText', 'followUpDraft'], errors);
  if (typeof payload.existingFollowUpsCount !== 'number' || !Number.isInteger(payload.existingFollowUpsCount) || payload.existingFollowUpsCount < 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'existingFollowUpsCount must be a non-negative integer.', 'existingFollowUpsCount');
  } else if (payload.existingFollowUpsCount >= 1) {
    addError(errors, 'FOLLOWUP_MAX_EXCEEDED', `Max follow-up limit (1) already reached (${payload.existingFollowUpsCount}).`, String(payload.existingFollowUpsCount));
  }

  const platform = getPlatform(payload.channel);
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown channel "${payload.channel}".`, String(payload.channel || ''));
  }

  const pre = payload.preSendCheck;
  if (!pre || typeof pre !== 'object') {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'preSendCheck object is required before sending follow-up.', 'preSendCheck');
  } else {
    if (pre.replyStatusUnknown === true) {
      addError(errors, 'REPLY_STATE_UNKNOWN_HALT', 'Inbox/session reply state is unknown; fail closed.', 'replyStatusUnknown');
    }
    if (pre.replied === true) {
      addError(errors, 'STOP_CONDITION_CLIENT_REPLIED', 'Client has already replied; follow-up aborted.', 'replied=true');
    }
    if (pre.jobClosed === true) {
      addError(errors, 'STOP_CONDITION_JOB_CLOSED', 'Underlying job is closed; follow-up aborted.', 'jobClosed=true');
    }
    if (pre.doNotContact === true) {
      addError(errors, 'STOP_CONDITION_DO_NOT_CONTACT', 'Opt-out / doNotContact flag is active.', 'doNotContact=true');
    }
    const preMs = parseIsoMs(pre.checkedAt, 'preSendCheck.checkedAt', errors);
    if (nowMs !== null && preMs !== null) {
      const preAgeMin = (nowMs - preMs) / 60000;
      if (preAgeMin > 30 || preAgeMin < -1) {
        addError(errors, 'STALE_REPLY_PRECHECK', `Pre-send reply check is ${preAgeMin.toFixed(1)} min old (max 30 min).`, pre.checkedAt);
      }
    }
  }

  const sentMs = parseIsoMs(payload.originalSentAt, 'originalSentAt', errors);
  let elapsedHours = null;
  if (nowMs !== null && sentMs !== null) {
    elapsedHours = Number(((nowMs - sentMs) / 3600000).toFixed(2));
    if (elapsedHours < 0) {
      addError(errors, 'INVALID_TIMESTAMP', 'originalSentAt cannot be in the future.', payload.originalSentAt);
    } else if (elapsedHours < 72) {
      addError(errors, 'FOLLOWUP_TOO_EARLY', `Elapsed time ${elapsedHours}h is below minimum 72h wait.`, `${elapsedHours}h<72h`);
    } else if (elapsedHours > 336) {
      addError(errors, 'FOLLOWUP_WINDOW_EXPIRED', `Elapsed time ${elapsedHours}h exceeds 336h (14-day) follow-up window.`, `${elapsedHours}h>336h`);
    }
  }

  let threadMatch = false;
  if (payload.channel === 'invited_email') {
    const sameThread = Boolean(payload.originalThreadId) && payload.threadId === payload.originalThreadId;
    const sameInReplyTo = Boolean(payload.originalMessageId) && payload.inReplyToMessageId === payload.originalMessageId;
    threadMatch = sameThread && sameInReplyTo;
    if (!threadMatch) {
      addError(
        errors,
        'FOLLOWUP_NEW_THREAD_FORBIDDEN',
        'Email follow-up must stay in exact originalThreadId with matching inReplyToMessageId.',
        `thread=${payload.threadId}/${payload.originalThreadId},inReplyTo=${payload.inReplyToMessageId}`
      );
    }
  } else {
    const origConv = payload.originalConversationId || payload.originalThreadId;
    const curConv = payload.conversationId || payload.threadId;
    threadMatch = Boolean(origConv) && curConv === origConv;
    if (!threadMatch) {
      addError(errors, 'FOLLOWUP_NEW_THREAD_FORBIDDEN', 'Platform follow-up must stay in original conversation/thread.', `${curConv}/${origConv}`);
    }
  }

  const finalityHits = scanFinalityPromise(payload.originalText || '');
  if (finalityHits.length > 0) {
    addError(errors, 'FINALITY_PROMISE_BROKEN', 'Original message promised no further follow-up; follow-up permanently locked.', finalityHits.join(', '));
  }

  const brandIssues = scanBrandIdentity({
    platform: payload.channel,
    outboundSenderName: payload.outboundSenderName,
    outboundSenderEmail: payload.outboundSenderEmail,
    signature: payload.signature,
    draftText: payload.followUpDraft
  });
  for (const b of brandIssues) {
    addError(errors, b.code, `Identity rule violated on ${b.field}.`, b.evidence);
  }

  const draft = normalizeText(payload.followUpDraft || '');
  const words = wordCount(draft);
  if (words > 180) {
    addError(errors, 'FOLLOWUP_TOO_LONG', `Follow-up has ${words} words (max 180).`, String(words));
  } else if (words < 20) {
    addError(errors, 'FOLLOWUP_TOO_SHORT', `Follow-up has ${words} words (min 20).`, String(words));
  }

  const guiltHits = scanGuiltFollowUp(draft);
  if (guiltHits.length > 0) {
    addError(errors, 'GUILT_TRIP_FOLLOWUP_PHRASE', 'Follow-up contains filler/guilt-trip phrasing instead of a concrete diagnostic note.', guiltHits.join(', '));
  }

  const checkoutHits = scanCheckoutOrProduct(draft);
  if (checkoutHits.length > 0) {
    addError(errors, 'CHECKOUT_LINK_IN_PROPOSAL', 'Checkout links are forbidden inside follow-ups.', checkoutHits.join(', '));
  }

  const slopHits = scanSlop(draft);
  if (slopHits.length > 0) {
    addError(errors, 'AI_SLOP_PHRASE_DETECTED', 'Follow-up contains banned AI-slop phrase.', slopHits.join(', '));
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    elapsedHours,
    threadMatch,
    finalityLocked: finalityHits.length > 0,
    wordCount: words
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
