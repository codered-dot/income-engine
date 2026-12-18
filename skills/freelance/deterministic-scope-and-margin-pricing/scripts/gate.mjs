import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICING_CONSTANTS, findBannedServiceMatch, getPlatform, getService } from '../../lib/catalog.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';

export const SKILL_NAME = 'deterministic-scope-and-margin-pricing';

function roundUpTo500(cents) {
  return Math.ceil(cents / 500) * 500;
}

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['serviceId', 'platform', 'currency'], errors);
  if (typeof payload.spendCents !== 'number' || !Number.isFinite(payload.spendCents)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing numeric spendCents.', 'spendCents');
  } else if (payload.spendCents !== 0) {
    addError(errors, 'SPEND_FORBIDDEN', 'Zero-spend rule bans deposits, boosts, or paid bids.', String(payload.spendCents));
  }

  if (typeof payload.estimatedHours !== 'number' || !Number.isFinite(payload.estimatedHours) || payload.estimatedHours <= 0) {
    addError(errors, 'INVALID_ESTIMATED_HOURS', 'estimatedHours must be a positive finite number.', String(payload.estimatedHours));
  }
  if (!Number.isInteger(payload.quotedCents) || payload.quotedCents <= 0) {
    addError(errors, 'INVALID_QUOTED_CENTS', 'quotedCents must be a positive integer (minor units).', String(payload.quotedCents));
  }

  const banned = findBannedServiceMatch(payload.serviceId);
  if (banned) {
    addError(errors, 'OUT_OF_CATALOG_SERVICE', 'Service is in BANNED_SERVICES.', JSON.stringify(banned));
  }

  const service = getService(payload.serviceId);
  const platform = getPlatform(payload.platform);
  if (!service) {
    addError(errors, 'UNKNOWN_SERVICE_ID', `Unknown serviceId "${payload.serviceId}".`, String(payload.serviceId || ''));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown platform "${payload.platform}".`, String(payload.platform || ''));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (service.addOnOnly && payload.isAddOnWithActiveBase !== true) {
    addError(errors, 'ADDON_REQUIRES_EXISTING_SCOPE', `Add-on "${service.id}" requires an existing base order.`, service.id);
  }

  const currency = String(payload.currency || '').toUpperCase();
  if (!['EUR', 'USD'].includes(currency)) {
    addError(errors, 'UNSUPPORTED_CURRENCY', 'Only EUR and USD are supported.', currency);
  }

  let effectiveFloorCents = service.floorCents;
  if (service.id === 'tech_writing_en_de' && typeof payload.wordCount === 'number' && payload.wordCount > service.maxWordsIncluded) {
    effectiveFloorCents += (payload.wordCount - service.maxWordsIncluded) * service.extraWordCents;
  }

  if (platform.id === 'fiverr') {
    if (currency !== 'USD') {
      addError(errors, 'FIVERR_REQUIRES_USD_MAPPING', 'Fiverr surface quotes must specify USD mapping.', currency);
    }
    effectiveFloorCents = Math.max(
      PRICING_CONSTANTS.FIVERR_MIN_LISTED_USD_CENTS,
      service.fiverrUsdCents || roundUpTo500(Math.ceil(effectiveFloorCents / (1 - platform.feePct)))
    );
    if (Number.isInteger(payload.quotedCents) && payload.quotedCents < PRICING_CONSTANTS.FIVERR_MIN_LISTED_USD_CENTS) {
      addError(errors, 'FIVERR_BELOW_150_MIN_LISTED', 'Fiverr price must be >= $150 USD listed ($120 net after 20% fee).', String(payload.quotedCents));
    }
    if (service.flagship && service.fiverrUsdCents && Number.isInteger(payload.quotedCents) && payload.quotedCents < service.fiverrUsdCents) {
      addError(errors, 'FLAGSHIP_FIVERR_MAPPING_MISMATCH', `Flagship ${service.id} on Fiverr must be >= ${service.fiverrUsdCents} USD cents.`, String(payload.quotedCents));
    }
  }

  const reqHourly = typeof payload.requestedHourlyCents === 'number' && payload.requestedHourlyCents > 0
    ? Math.max(PRICING_CONSTANTS.TARGET_HOURLY_EUR_CENTS, payload.requestedHourlyCents)
    : PRICING_CONSTANTS.TARGET_HOURLY_EUR_CENTS;

  let riskBufferedCents = null;
  let effectiveHourlyNetCents = null;
  if (typeof payload.estimatedHours === 'number' && payload.estimatedHours > 0 && Number.isInteger(payload.quotedCents)) {
    const baseCents = Math.round(payload.estimatedHours * reqHourly);
    riskBufferedCents = roundUpTo500(Math.round(baseCents * PRICING_CONSTANTS.RISK_BUFFER_MULTIPLIER));
    const formulaFloorCents = Math.max(effectiveFloorCents, riskBufferedCents);

    if (payload.quotedCents < effectiveFloorCents) {
      addError(errors, 'BELOW_SERVICE_FLOOR', `Quoted ${payload.quotedCents} is below catalog floor ${effectiveFloorCents}.`, `${payload.quotedCents}<${effectiveFloorCents}`);
    }
    if (payload.quotedCents < formulaFloorCents) {
      addError(errors, 'BELOW_RISK_BUFFERED_FORMULA', `Quoted ${payload.quotedCents} is below 1.25x risk-buffered minimum ${formulaFloorCents}.`, `${payload.quotedCents}<${formulaFloorCents}`);
    }

    const netCents = Math.floor(payload.quotedCents * (1 - platform.feePct));
    effectiveHourlyNetCents = Math.floor(netCents / payload.estimatedHours);
    if (effectiveHourlyNetCents < PRICING_CONSTANTS.TARGET_HOURLY_EUR_CENTS) {
      addError(errors, 'EFFECTIVE_HOURLY_BELOW_FLOOR', `Effective net hourly ${effectiveHourlyNetCents} cents/hr is below €65/hr floor.`, `${effectiveHourlyNetCents}<6500`);
    }
  }

  if (!Array.isArray(payload.milestones) || payload.milestones.length === 0) {
    addError(errors, 'MISSING_MILESTONES', 'Milestones array (1 to 4 entries) is required.', 'milestones');
  } else if (payload.milestones.length > PRICING_CONSTANTS.MAX_MILESTONES) {
    addError(errors, 'TOO_MANY_MILESTONES', `Milestones count ${payload.milestones.length} exceeds max ${PRICING_CONSTANTS.MAX_MILESTONES}.`, String(payload.milestones.length));
  } else {
    let pctSum = 0;
    let amountSum = 0;
    for (const m of payload.milestones) {
      if (!m || typeof m.name !== 'string' || !m.name.trim() || !Number.isInteger(m.pct) || m.pct <= 0 || !Number.isInteger(m.amountCents) || m.amountCents <= 0) {
        addError(errors, 'INVALID_MILESTONE_ENTRY', 'Each milestone requires non-empty name, integer pct > 0, and integer amountCents > 0.', JSON.stringify(m));
      } else {
        pctSum += m.pct;
        amountSum += m.amountCents;
      }
    }
    if (pctSum !== 100) {
      addError(errors, 'MILESTONE_PERCENT_SUM_INVALID', `Milestone percentages sum to ${pctSum} instead of 100.`, String(pctSum));
    }
    if (Number.isInteger(payload.quotedCents) && amountSum !== payload.quotedCents) {
      addError(errors, 'MILESTONE_AMOUNT_SUM_MISMATCH', `Milestone amounts sum to ${amountSum} instead of quotedCents ${payload.quotedCents}.`, `${amountSum}!=${payload.quotedCents}`);
    }
  }

  if (!Array.isArray(payload.outOfScope)) {
    addError(errors, 'INSUFFICIENT_EXCLUSIONS', 'outOfScope array (>= 2 items) is required.', 'outOfScope');
  } else {
    const validExclusions = payload.outOfScope.filter((x) => typeof x === 'string' && x.trim().length >= 5);
    if (validExclusions.length < PRICING_CONSTANTS.MIN_EXCLUSIONS) {
      addError(errors, 'INSUFFICIENT_EXCLUSIONS', `At least ${PRICING_CONSTANTS.MIN_EXCLUSIONS} concrete Out of Scope exclusions are required.`, String(validExclusions.length));
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    serviceId: service.id,
    platform: platform.id,
    currency,
    effectiveFloorCents,
    riskBufferedCents,
    quotedCents: payload.quotedCents ?? null,
    effectiveHourlyNetCents
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
