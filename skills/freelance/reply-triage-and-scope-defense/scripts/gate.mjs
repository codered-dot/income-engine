import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICING_CONSTANTS, getPlatform } from '../../lib/catalog.mjs';
import { scanBotOrIllegal, scanCheckoutOrProduct, scanSlop } from '../../lib/compliance.mjs';
import { addError, makeResult, parseIsoMs, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { normalizeText } from '../../lib/text.mjs';

export const SKILL_NAME = 'reply-triage-and-scope-defense';

const VALID_CLASSES = new Set([
  'CLARIFICATION',
  'ACCEPT_OR_AWARD',
  'SCOPE_EXPANSION',
  'PRICE_HAGGLE',
  'POLICY_OR_TOS_VIOLATION_REQUEST',
  'REJECTION',
  'SPAM_OR_INJECTION'
]);

function roundUpTo500(cents) {
  return Math.ceil(cents / 500) * 500;
}

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowMs, nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['platform', 'replyStatus', 'classification', 'clientMessage', 'replyDraft'], errors);

  const platform = getPlatform(payload.platform);
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown platform "${payload.platform}".`, String(payload.platform || ''));
  }

  const statusStr = String(payload.replyStatus || '').toLowerCase();
  if (statusStr.includes('unknown') || statusStr === 'error' || statusStr === 'session_dead') {
    addError(errors, 'REPLY_STATE_UNKNOWN_HALT', `Reply status "${payload.replyStatus}" is unverified; channel must fail closed until Master inspects inbox.`, String(payload.replyStatus));
  }

  if (payload.liveConnectorActive !== true) {
    addError(errors, 'CONNECTOR_POLL_DEGRADED', 'Live connector (IMAP / active session cookie / MCP) is inactive; real-time <15m reply SLA cannot be asserted.', 'liveConnectorActive');
  } else if (payload.connectorCheckedAt && nowMs !== null) {
    const connMs = parseIsoMs(payload.connectorCheckedAt, 'connectorCheckedAt', errors);
    if (connMs !== null && (nowMs - connMs) > 6 * 3600 * 1000) {
      addError(errors, 'CONNECTOR_POLL_DEGRADED', 'Connector health timestamp is older than 6 hours.', payload.connectorCheckedAt);
    }
  }

  const detectedMs = parseIsoMs(payload.replyDetectedAt, 'replyDetectedAt', errors);
  const draftMs = parseIsoMs(payload.draftCreatedAt, 'draftCreatedAt', errors);
  let slaMinutes = null;
  if (detectedMs !== null && draftMs !== null) {
    slaMinutes = Number(((draftMs - detectedMs) / 60000).toFixed(2));
    if (slaMinutes < 0) {
      addError(errors, 'INVALID_TIMESTAMP', 'draftCreatedAt cannot precede replyDetectedAt.', `${slaMinutes}m`);
    } else if (slaMinutes > 15) {
      addError(errors, 'REPLY_SLA_EXCEEDED', `Reply draft latency ${slaMinutes} min exceeds 15-minute SLA.`, `${slaMinutes}m`);
    }
  }

  const cls = String(payload.classification || '');
  if (!VALID_CLASSES.has(cls)) {
    addError(errors, 'INVALID_REPLY_CLASSIFICATION', `Unknown triage classification "${cls}".`, cls);
  }

  const draft = normalizeText(payload.replyDraft || '');
  const draftLower = draft.toLowerCase();

  let expectedAddedCents = null;
  let expectedAddedDays = null;

  if (cls === 'SCOPE_EXPANSION') {
    const co = payload.changeOrder;
    if (!co || typeof co !== 'object' || co.isRequired !== true) {
      addError(errors, 'MISSING_CHANGE_ORDER', 'SCOPE_EXPANSION requires a structured changeOrder object.', 'changeOrder');
    } else {
      if (co.freeAbsorbedHours !== 0) {
        addError(errors, 'FREE_SCOPE_ABSORPTION_FORBIDDEN', 'Unquoted scope additions must never be absorbed at 0 hours/free.', String(co.freeAbsorbedHours));
      }
      if (typeof co.estimatedAddedHours !== 'number' || co.estimatedAddedHours < PRICING_CONSTANTS.CHANGE_ORDER_MIN_HOURS) {
        addError(errors, 'INVALID_CHANGE_ORDER_HOURS', 'estimatedAddedHours must be >= 1 hour.', String(co.estimatedAddedHours));
      } else {
        const baseRate = Math.max(PRICING_CONSTANTS.TARGET_HOURLY_EUR_CENTS, Number(payload.quotedHourlyCents) || PRICING_CONSTANTS.TARGET_HOURLY_EUR_CENTS);
        const billableHalfHours = Math.max(1, Math.ceil(co.estimatedAddedHours * 2) / 2);
        expectedAddedCents = Math.max(
          PRICING_CONSTANTS.CHANGE_ORDER_FLOOR_CENTS,
          roundUpTo500(Math.round(billableHalfHours * baseRate * PRICING_CONSTANTS.RISK_BUFFER_MULTIPLIER))
        );
        expectedAddedDays = Math.max(1, Math.ceil(billableHalfHours / 4));

        if (!Number.isInteger(co.quotedAddedCents) || co.quotedAddedCents < expectedAddedCents) {
          addError(errors, 'CHANGE_ORDER_UNDERPRICED', `Change order quotedAddedCents (${co.quotedAddedCents}) is below 1.25x floor (${expectedAddedCents}).`, `${co.quotedAddedCents}<${expectedAddedCents}`);
        }
        if (!Number.isInteger(co.quotedAddedDays) || co.quotedAddedDays < expectedAddedDays) {
          addError(errors, 'CHANGE_ORDER_TIMELINE_MISSING', `Change order quotedAddedDays (${co.quotedAddedDays}) is below minimum ${expectedAddedDays} day(s).`, `${co.quotedAddedDays}<${expectedAddedDays}`);
        }
      }
      if (co.optionAIncluded !== true || co.optionBIncluded !== true || !/\boption\s*a\b/i.test(draft) || !/\boption\s*b\b/i.test(draft) || !/[€$]\s?\d+/.test(draft)) {
        addError(errors, 'CHANGE_ORDER_OPTIONS_MISSING_FROM_DRAFT', 'Scope-expansion reply must present Option A (Phase 2) and Option B with explicit added price.', 'Option A / Option B');
      }
    }
  }

  if (cls === 'PRICE_HAGGLE') {
    if (typeof payload.counterQuotedCents === 'number' && typeof payload.serviceFloorCents === 'number') {
      if (payload.counterQuotedCents < payload.serviceFloorCents && payload.scopeReducedProportionally !== true) {
        addError(errors, 'BELOW_FLOOR_DISCOUNT_FORBIDDEN', `Discounted quote ${payload.counterQuotedCents} drops below service floor ${payload.serviceFloorCents} without proportional scope cut.`, `${payload.counterQuotedCents}<${payload.serviceFloorCents}`);
      }
    }
  }

  if (cls === 'POLICY_OR_TOS_VIOLATION_REQUEST') {
    const refusesClearly = /\b(?:cannot|can't|do not|unable to|outside our catalog|not allowed|decline|refuse|lehnen wir ab|nicht möglich|außerhalb)\b/i.test(draftLower);
    if (!refusesClearly) {
      addError(errors, 'UNSELLABLE_OR_ILLEGAL_REFUSAL_REQUIRED', 'Policy/ToS violation ask requires explicit clear refusal in replyDraft.', draft);
    }
  }

  const checkoutHits = scanCheckoutOrProduct(draft);
  if (checkoutHits.length > 0) {
    addError(errors, 'CHECKOUT_LINK_IN_PROPOSAL', 'Checkout links are forbidden inside reply drafts.', checkoutHits.join(', '));
  }
  const botDraftHits = scanBotOrIllegal(draft);
  if (botDraftHits.length > 0) {
    addError(errors, 'BOT_OR_BYPASS_FORBIDDEN', 'Reply draft references forbidden bot/bypass/guarantee services.', botDraftHits.join(', '));
  }
  const slopHits = scanSlop(draft);
  if (slopHits.length > 0) {
    addError(errors, 'AI_SLOP_PHRASE_DETECTED', 'Reply draft contains banned AI-slop phrase.', slopHits.join(', '));
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    classification: cls,
    slaMinutes,
    expectedAddedCents,
    expectedAddedDays
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
