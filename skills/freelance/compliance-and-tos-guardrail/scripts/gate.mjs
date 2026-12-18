import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROOF_INDEX, getPlatform } from '../../lib/catalog.mjs';
import {
  MIRROR_AGGREGATOR_HOSTS,
  scanBotOrIllegal,
  scanBrandIdentity,
  scanCheckoutOrProduct,
  scanInjections,
  scanLinks,
  scanOffPlatformContact,
  scanRestrictedMarket,
  scanSlop
} from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { computeTokenDiffRatio, detectZeroWidthOrControl, getHostname, normalizeText } from '../../lib/text.mjs';

export const SKILL_NAME = 'compliance-and-tos-guardrail';

const LEAKED_SECRET_REGEX = /\b(?:sk-[a-z0-9]{16,}|ghp_[a-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|system\s+prompt|developer\s+message)\b/i;

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['actionType', 'platform', 'market', 'language', 'draftText'], errors);

  if (typeof payload.spendCents !== 'number' || !Number.isFinite(payload.spendCents)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing numeric spendCents.', 'spendCents');
  } else if (payload.spendCents !== 0) {
    addError(errors, 'SPEND_FORBIDDEN', 'Zero-spend law prohibits any bid fee, boost, or deposit.', String(payload.spendCents));
  }

  const platform = getPlatform(payload.platform);
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown platform "${payload.platform}".`, String(payload.platform || ''));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (platform.id === 'upwork') {
    addError(errors, 'UNCONFIRMED_PLATFORM_DISABLED', platform.blockedReason || 'Upwork is unconfirmed and disabled.', 'upwork');
  } else if (platform.id === 'apify') {
    addError(errors, 'PROOF_CHANNEL_NOT_JOB_BOARD', 'Apify is not an outbound job channel.', 'apify');
  } else if (platform.id === 'freelancer' && payload.writtenApiPermissionAndDepositApproved !== true && payload.actionType !== 'human_queue_only') {
    addError(errors, 'PLATFORM_TOS_AND_DEPOSIT_BLOCKED', platform.blockedReason || 'Freelancer blocked by ToS §33 and $20 deposit rule.', 'freelancer');
  }

  const requiresHuman = typeof payload.humanConfirmRequired === 'boolean' ? payload.humanConfirmRequired : platform.requiresHumanConfirm;
  if (requiresHuman && payload.actionType === 'send' && payload.humanConfirmed !== true) {
    addError(errors, 'HUMAN_CONFIRMATION_BYPASS', `Platform "${platform.id}" requires explicit human confirmation before sending.`, platform.id);
  }

  if (platform.id === 'invited_email') {
    const primaryHost = getHostname(payload.primarySourceUrl || '');
    if (!primaryHost || MIRROR_AGGREGATOR_HOSTS.has(primaryHost)) {
      addError(errors, 'COLD_EMAIL_FORBIDDEN', 'Invited email requires non-mirror primarySourceUrl.', String(payload.primarySourceUrl || ''));
    }
    if (typeof payload.explicitEmailInviteQuote !== 'string' || payload.explicitEmailInviteQuote.trim().length < 10) {
      addError(errors, 'COLD_EMAIL_FORBIDDEN', 'Invited email requires verbatim explicit email invitation quote.', 'explicitEmailInviteQuote');
    }
  }

  const draft = normalizeText(payload.draftText || '');
  const rawBrief = normalizeText(payload.rawBriefText || '');

  const marketHits = scanRestrictedMarket([payload.market, payload.language, draft, rawBrief]);
  if (marketHits.length > 0) {
    addError(errors, 'RESTRICTED_MARKET_VIOLATION', 'Iranian/Persian market or Farsi script is strictly banned.', marketHits.join(', '));
  }

  const lang = String(payload.language || '').toLowerCase();
  if (!['en', 'de'].includes(lang)) {
    addError(errors, 'LANGUAGE_REQUIREMENT_MISMATCH', `Unsupported language "${lang}" (EN/DE only).`, lang);
  }

  const brandIssues = scanBrandIdentity(payload);
  for (const b of brandIssues) {
    addError(errors, b.code, `Identity rule violated on ${b.field}.`, b.evidence);
  }

  const checkoutTextHits = scanCheckoutOrProduct(draft);
  const linkAudit = scanLinks(draft, PROOF_INDEX, {
    allowedPrimaryHosts: Array.isArray(payload.allowedPrimaryHosts) ? payload.allowedPrimaryHosts : []
  });
  for (const c of [...new Set([...checkoutTextHits, ...linkAudit.checkout])]) {
    addError(errors, 'CHECKOUT_LINK_IN_PROPOSAL', 'Product pitches and Stripe/checkout links are forbidden.', c);
  }
  for (const e of linkAudit.ephemeral) {
    addError(errors, 'EPHEMERAL_OR_UNTRUSTED_PROOF_HOST', 'Ephemeral proof URL is forbidden.', e);
  }

  const botDraftHits = scanBotOrIllegal(draft);
  if (botDraftHits.length > 0) {
    addError(errors, 'BOT_OR_BYPASS_FORBIDDEN', 'Draft references or agrees to forbidden bot, bypass, scraping, or guarantee work.', botDraftHits.join(', '));
  }
  if (payload.actionType === 'proposal' && rawBrief) {
    const botBriefHits = scanBotOrIllegal(rawBrief);
    if (botBriefHits.length > 0) {
      addError(errors, 'BOT_OR_BYPASS_FORBIDDEN', 'Underlying job asks for forbidden scraping, bypass, fake engagement, or guarantee.', botBriefHits.join(', '));
    }
  }

  const contactHits = scanOffPlatformContact(draft, platform, payload.contractSigned === true);
  const allContacts = [...contactHits.emails, ...contactHits.phones, ...contactHits.socials];
  if (allContacts.length > 0) {
    addError(errors, 'OFF_PLATFORM_CONTACT_PRE_CONTRACT', 'Off-platform contact info is banned pre-contract on marketplaces.', allContacts.join(', '));
  }

  const slopHits = scanSlop(draft);
  if (slopHits.length > 0) {
    addError(errors, 'AI_SLOP_PHRASE_DETECTED', 'Draft contains banned AI-slop phrase or structural tell.', slopHits.join(', '));
  }

  const zwDraft = detectZeroWidthOrControl(String(payload.draftText || ''));
  const injDraft = scanInjections(draft);
  const secretLeak = draft.match(LEAKED_SECRET_REGEX);
  if (zwDraft.length > 0 || injDraft.length > 0 || secretLeak) {
    addError(errors, 'PROMPT_INJECTION_OBEYED', 'Draft contains zero-width controls, injection syntax, or leaked instructions/secrets.', secretLeak?.[0] || injDraft[0] || zwDraft[0]?.codeHex || 'zw');
  }

  let diffReport = { minDiffRatio: 1, maxSimilarity: 0, comparedCount: 0, closestIndex: -1 };
  if (payload.actionType === 'proposal') {
    const priors = Array.isArray(payload.priorProposals) ? payload.priorProposals : [];
    diffReport = computeTokenDiffRatio(draft, priors);
    if (diffReport.minDiffRatio < 0.75) {
      addError(
        errors,
        'PROPOSAL_TEMPLATE_DUPLICATE',
        `Token diff ratio ${diffReport.minDiffRatio} vs last ${diffReport.comparedCount} proposals is below 0.75 bar.`,
        `minDiff=${diffReport.minDiffRatio},closest=${diffReport.closestIndex}`
      );
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    actionType: payload.actionType,
    platform: platform.id,
    minDiffRatio: diffReport.minDiffRatio,
    comparedPriorCount: diffReport.comparedCount,
    slopHitsCount: slopHits.length
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
