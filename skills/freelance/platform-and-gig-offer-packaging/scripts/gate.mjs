import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICING_CONSTANTS, findBannedServiceMatch, getPlatform } from '../../lib/catalog.mjs';
import { scanBotOrIllegal, scanCheckoutOrProduct } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { containsDisallowedFormatting, maxLinesInParagraph, normalizeText, wordCount } from '../../lib/text.mjs';

export const SKILL_NAME = 'platform-and-gig-offer-packaging';

const TIER_LABEL_REGEX = /\b(?:rescue|back office|große paket|nächste stufe|tier\s*[123]|starter package|complete package|kleine geo-audit)\b/gi;
const PRICE_REGEX = /(?:[€$]\s?\d[\d.,]*|\d[\d.,]*\s?(?:EUR|USD|€))/gi;

export function detectMultiTierDump(draftText) {
  const norm = normalizeText(draftText);
  const prices = [...new Set((norm.match(PRICE_REGEX) || []).map((p) => p.replace(/\s+/g, '').toLowerCase()))];
  const tierLabels = [...new Set((norm.match(TIER_LABEL_REGEX) || []).map((t) => t.toLowerCase()))];
  return {
    isMultiTier: prices.length >= 3 || (prices.length >= 2 && tierLabels.length >= 2) || /\bnächste stufe\b/i.test(norm),
    priceMentions: prices,
    tierLabels
  };
}

function evaluateOutbound(payload, errors, nowIso) {
  requireFields(payload, ['platform', 'serviceId', 'draftText'], errors);
  if (typeof payload.quotedCents !== 'number' || !Number.isInteger(payload.quotedCents) || payload.quotedCents <= 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Outbound proposal requires positive integer quotedCents.', 'quotedCents');
  }
  const platform = getPlatform(payload.platform);
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown platform "${payload.platform}".`, String(payload.platform || ''));
  }

  const draft = normalizeText(payload.draftText || '');
  const words = wordCount(draft);
  if (words > 260) {
    addError(errors, 'PROPOSAL_TOO_LONG', `Outbound proposal has ${words} words (max 260).`, String(words));
  } else if (words < 60) {
    addError(errors, 'PROPOSAL_TOO_SHORT', `Outbound proposal has ${words} words (min 60).`, String(words));
  }

  const paraInfo = maxLinesInParagraph(draft);
  if (paraInfo.maxLines > 3) {
    addError(errors, 'PARAGRAPH_TOO_LONG', `Paragraph #${paraInfo.longestIndex + 1} has ${paraInfo.maxLines} lines (max 3).`, String(paraInfo.maxLines));
  }

  const badFormat = containsDisallowedFormatting(draft);
  if (badFormat.length > 0) {
    addError(errors, 'DISALLOWED_MARKDOWN_OR_HTML', 'Outbound proposal must be clean plain text without HTML or bold/heading spam.', badFormat.join(', '));
  }

  const multiTier = detectMultiTierDump(draft);
  if (multiTier.isMultiTier) {
    addError(errors, 'MULTI_TIER_DUMP_IN_OUTBOUND', 'Outbound proposals must quote one scoped offer, not a multi-tier menu or upsell.', JSON.stringify(multiTier));
  }

  const checkoutHits = scanCheckoutOrProduct(draft);
  if (checkoutHits.length > 0) {
    addError(errors, 'CHECKOUT_LINK_IN_PROPOSAL', 'Stripe or external checkout links are forbidden inside proposals.', checkoutHits.join(', '));
  }

  if (typeof payload.screeningToken === 'string' && payload.screeningToken.trim()) {
    if (!draft.includes(payload.screeningToken.trim())) {
      addError(errors, 'SCREENING_TOKEN_NOT_IN_DRAFT', `Draft omits screening token "${payload.screeningToken}".`, payload.screeningToken);
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    mode: 'outbound_proposal',
    words,
    maxParagraphLines: paraInfo.maxLines,
    priceMentions: multiTier.priceMentions
  });
}

function evaluateInbound(payload, errors, nowIso) {
  requireFields(payload, ['offerId', 'platform'], errors);
  const platform = getPlatform(payload.platform);
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown platform "${payload.platform}".`, String(payload.platform || ''));
  }

  const tiers = payload.tiers;
  if (!Array.isArray(tiers) || tiers.length !== 3) {
    addError(errors, 'INVALID_TIER_COUNT', 'Inbound productized offer requires a deterministic 3-tier matrix.', String(tiers?.length ?? 0));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso, mode: 'inbound_offer' });
  }

  const expectedRevisions = [1, 2, 2];
  const expectedFlagshipUsd = [32000, 76000, 142000];
  let prevPrice = 0;
  let prevDays = 0;

  tiers.forEach((tier, idx) => {
    if (!tier || typeof tier !== 'object') {
      addError(errors, 'INVALID_OFFER_TIER', `Tier ${idx + 1} must be an object.`, String(idx));
      return;
    }
    if (!Number.isInteger(tier.priceEurCents) || tier.priceEurCents <= prevPrice) {
      addError(errors, 'NON_MONOTONIC_OFFER_TIERS', `Tier ${idx + 1} priceEurCents must increase strictly across tiers.`, String(tier.priceEurCents));
    }
    prevPrice = Number(tier.priceEurCents) || prevPrice;

    if (!Number.isInteger(tier.deliveryDays) || tier.deliveryDays <= prevDays) {
      addError(errors, 'NON_MONOTONIC_OFFER_TIERS', `Tier ${idx + 1} deliveryDays must increase strictly across tiers.`, String(tier.deliveryDays));
    }
    prevDays = Number(tier.deliveryDays) || prevDays;

    if (tier.revisionsIncluded !== expectedRevisions[idx]) {
      addError(errors, 'INVALID_REVISION_CAP', `Tier ${idx + 1} must include exactly ${expectedRevisions[idx]} revision(s) per Offer Book policy.`, String(tier.revisionsIncluded));
    }

    if (!Array.isArray(tier.deliverables) || tier.deliverables.length < 2) {
      addError(errors, 'INSUFFICIENT_TIER_DELIVERABLES', `Tier ${idx + 1} needs >= 2 deterministic deliverables.`, String(tier.deliverables?.length ?? 0));
    } else {
      const delivText = tier.deliverables.join(' ');
      const banned = findBannedServiceMatch(delivText);
      const illegal = scanBotOrIllegal(delivText);
      if (banned || illegal.length > 0) {
        addError(errors, 'OUT_OF_CATALOG_SERVICE', `Tier ${idx + 1} includes banned service or guarantee.`, JSON.stringify(banned || illegal));
      }
    }

    if (payload.platform === 'fiverr') {
      if (!Number.isInteger(tier.fiverrUsdCents) || tier.fiverrUsdCents < PRICING_CONSTANTS.FIVERR_MIN_LISTED_USD_CENTS) {
        addError(errors, 'FIVERR_BELOW_150_MIN_LISTED', `Fiverr Tier ${idx + 1} must be >= $150 USD (15000 cents).`, String(tier.fiverrUsdCents));
      }
      if (payload.offerId === 'agent_proof_sheet' && tier.fiverrUsdCents !== expectedFlagshipUsd[idx]) {
        addError(errors, 'FLAGSHIP_FIVERR_MAPPING_MISMATCH', `Agent-Proof Sheet Fiverr Tier ${idx + 1} must equal ${expectedFlagshipUsd[idx]} USD cents.`, String(tier.fiverrUsdCents));
      }
    }
  });

  if (!Array.isArray(payload.outOfScope) || payload.outOfScope.length < 2) {
    addError(errors, 'INSUFFICIENT_EXCLUSIONS', 'Inbound offer requires >= 2 Out of Scope items.', String(payload.outOfScope?.length ?? 0));
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    mode: 'inbound_offer',
    offerId: payload.offerId,
    tierPricesEurCents: tiers.map((t) => t?.priceEurCents ?? null)
  });
}

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }
  if (payload.mode === 'outbound_proposal') {
    return evaluateOutbound(payload, errors, nowIso);
  }
  if (payload.mode === 'inbound_offer') {
    return evaluateInbound(payload, errors, nowIso);
  }
  addError(errors, 'INVALID_PACKAGING_MODE', 'mode must be "outbound_proposal" or "inbound_offer".', String(payload.mode ?? ''));
  return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
