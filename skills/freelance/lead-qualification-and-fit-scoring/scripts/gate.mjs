import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICING_CONSTANTS, findBannedServiceMatch, getPlatform, getService } from '../../lib/catalog.mjs';
import { scanBotOrIllegal, scanRestrictedMarket } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { normalizeText, wordCount } from '../../lib/text.mjs';

export const SKILL_NAME = 'lead-qualification-and-fit-scoring';

const DELIVERABLE_CLUES = ['audit', 'script', 'sheet', 'guard', 'api', 'worker', 'webhook', 'pipeline', 'cli', 'automation', 'schema', 'json-ld', 'llms.txt', 'robots.txt', 'report', 'video', 'documentation', 'docs', 'tests', 'test', 'check', 'repair', 'sync', 'etl', 'seite', 'anleitung', 'bericht', 'automatisierung'];
const STACK_CLUES = ['google sheets', 'apps script', 'node.js', 'nodejs', 'n8n', 'cloudflare', 'github pages', 'github actions', 'apify', 'json-ld', 'llms.txt', 'robots.txt', 'ffmpeg', 'javascript', 'typescript', 'webhook', 'rest api', 'csv', 'markdown'];

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['platform', 'serviceId', 'rawBriefText', 'language', 'market', 'budgetType'], errors);
  if (typeof payload.ageHours !== 'number' || !Number.isFinite(payload.ageHours) || payload.ageHours < 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing or invalid numeric ageHours.', 'ageHours');
  }

  const bannedMatch = findBannedServiceMatch(payload.serviceId) || findBannedServiceMatch(payload.rawBriefText || '');
  if (bannedMatch) {
    addError(errors, 'OUT_OF_CATALOG_SERVICE', `Service "${bannedMatch.id || bannedMatch.matched}" is outside Codered catalog.`, JSON.stringify(bannedMatch));
  }

  const service = getService(payload.serviceId);
  if (!service) {
    addError(errors, 'UNKNOWN_SERVICE_ID', `Unknown serviceId "${payload.serviceId}".`, String(payload.serviceId || ''));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }
  if (service.addOnOnly && payload.isExistingClientAddOn !== true) {
    addError(errors, 'ADDON_REQUIRES_EXISTING_SCOPE', `Add-on service "${service.id}" requires an active base scope.`, service.id);
  }

  const botHits = scanBotOrIllegal(payload.rawBriefText || '');
  if (botHits.length > 0) {
    addError(errors, 'OUT_OF_CATALOG_SERVICE', 'Brief asks for forbidden scraping, bypass, fake engagement, or guarantee.', botHits.join(', '));
  }

  const marketHits = scanRestrictedMarket([payload.market, payload.language, payload.rawBriefText]);
  if (marketHits.length > 0) {
    addError(errors, 'RESTRICTED_MARKET_VIOLATION', 'Iranian/Persian market or language is strictly banned.', marketHits.join(', '));
  }

  const lang = String(payload.language || '').toLowerCase();
  const reqLangs = Array.isArray(payload.requiredLanguages) ? payload.requiredLanguages.map((l) => String(l).toLowerCase()) : [lang];
  if (!['en', 'de'].includes(lang) || reqLangs.some((l) => !['en', 'de'].includes(l))) {
    addError(errors, 'LANGUAGE_REQUIREMENT_MISMATCH', 'Lead requires a language outside EN/DE.', JSON.stringify(reqLangs));
  }

  const platformCfg = getPlatform(payload.platform);
  const exposesPayment = typeof payload.platformExposesPaymentVerified === 'boolean'
    ? payload.platformExposesPaymentVerified
    : Boolean(platformCfg?.exposesPaymentVerified);
  const exposesHire = typeof payload.platformExposesHireRate === 'boolean'
    ? payload.platformExposesHireRate
    : Boolean(platformCfg?.exposesHireRate);

  if (exposesPayment) {
    if (payload.paymentVerified === false) {
      addError(errors, 'PAYMENT_UNVERIFIED', 'Client payment method is unverified.', 'paymentVerified=false');
    } else if (payload.paymentVerified !== true) {
      addError(errors, 'PAYMENT_VERIFICATION_MISSING', 'Platform exposes paymentVerified; true status is required.', 'paymentVerified');
    }
  }

  if (typeof payload.hireRatePct === 'number') {
    if (payload.hireRatePct < 35) {
      addError(errors, 'LOW_CLIENT_HIRE_RATE', `Client hire rate ${payload.hireRatePct}% is below 35% threshold.`, `${payload.hireRatePct}%`);
    }
  } else if (exposesHire) {
    addError(errors, 'MISSING_CLIENT_HIRE_RATE', 'Platform exposes hireRatePct; numeric hire rate is required.', 'hireRatePct');
  }

  const minFixedBudget = Math.round(service.floorCents * PRICING_CONSTANTS.BUDGET_REJECT_RATIO);
  if (payload.budgetType === 'hourly') {
    if (typeof payload.budgetCents !== 'number' || payload.budgetCents < PRICING_CONSTANTS.MIN_HOURLY_BUDGET_CENTS) {
      addError(errors, 'HOURLY_RATE_TOO_LOW', 'Hourly budget is missing or below €25/$25 floor.', String(payload.budgetCents ?? 'null'));
    }
  } else if (payload.budgetType === 'fixed') {
    if (typeof payload.budgetCents !== 'number' || payload.budgetCents < minFixedBudget) {
      addError(errors, 'BUDGET_BELOW_07X_FLOOR', `Fixed budget (${payload.budgetCents}) is below 0.7x floor (${minFixedBudget}).`, `${payload.budgetCents}/${minFixedBudget}`);
    }
  } else if (payload.budgetType !== 'unlisted') {
    addError(errors, 'INVALID_BUDGET_TYPE', 'budgetType must be fixed, hourly, or unlisted.', String(payload.budgetType));
  }

  const proposalCount = typeof payload.proposalCount === 'number' ? payload.proposalCount : 0;
  if (typeof payload.ageHours === 'number') {
    if (payload.ageHours > 12 && proposalCount > 25) {
      addError(errors, 'STALE_CROWDED_JOB', `Age ${payload.ageHours}h with ${proposalCount} proposals exceeds crowding limit.`, `${payload.ageHours}h/${proposalCount}`);
    }
    if (payload.ageHours > 168 || (payload.ageHours > 72 && payload.confirmedStillOpen !== true)) {
      addError(errors, 'JOB_EXPIRED', `Job age ${payload.ageHours}h exceeds freshness cap.`, `${payload.ageHours}h`);
    }
  }

  const lowerBrief = normalizeText(payload.rawBriefText || '').toLowerCase();
  const briefWords = wordCount(lowerBrief);
  const delivHits = DELIVERABLE_CLUES.filter((c) => lowerBrief.includes(c));
  const stackHits = STACK_CLUES.filter((c) => lowerBrief.includes(c));
  if (briefWords < 15 || (delivHits.length === 0 && stackHits.length === 0)) {
    addError(errors, 'VAGUE_SPEC_REJECT', 'Brief is too vague (<15 words or zero deliverable and stack clues).', `words=${briefWords},deliv=${delivHits.length},stack=${stackHits.length}`);
  }

  const tagMatches = (service.tags || []).filter((t) => lowerBrief.includes(t.replace(/-/g, ' ')) || lowerBrief.includes(t));
  const skillPts = Math.min(30, (delivHits.length > 0 ? 15 : 5) + tagMatches.length * 5);

  let budgetPts = 0;
  if (payload.budgetType === 'unlisted') {
    budgetPts = 15;
  } else if (payload.budgetType === 'fixed' && typeof payload.budgetCents === 'number') {
    const ratio = payload.budgetCents / service.floorCents;
    budgetPts = ratio >= 1.2 ? 25 : ratio >= 1.0 ? 22 : ratio >= 0.85 ? 17 : ratio >= 0.7 ? 10 : 0;
  } else if (payload.budgetType === 'hourly' && typeof payload.budgetCents === 'number') {
    budgetPts = payload.budgetCents >= 6500 ? 25 : payload.budgetCents >= 4500 ? 18 : payload.budgetCents >= 2500 ? 10 : 0;
  }

  let buyerPts = briefWords >= 30 ? 5 : 2;
  buyerPts += payload.paymentVerified === true ? 8 : !exposesPayment ? 6 : 0;
  buyerPts += typeof payload.hireRatePct === 'number' ? (payload.hireRatePct >= 60 ? 7 : 4) : !exposesHire ? 7 : 0;

  let freshPts = 0;
  if (typeof payload.ageHours === 'number') {
    freshPts += payload.ageHours <= 12 ? 8 : payload.ageHours <= 48 ? 5 : 2;
  }
  freshPts += proposalCount <= 5 ? 7 : proposalCount <= 15 ? 4 : proposalCount <= 25 ? 2 : 0;

  const proofCount = typeof payload.proofMatchCount === 'number' ? payload.proofMatchCount : 0;
  const proofPts = proofCount >= 2 ? 10 : proofCount === 1 ? 6 : 0;

  const fitScore = Math.min(100, skillPts + budgetPts + buyerPts + freshPts + proofPts);
  if (fitScore < 75) {
    addError(errors, 'FIT_SCORE_BELOW_THRESHOLD', `Fit score ${fitScore}/100 is below 75 threshold.`, String(fitScore));
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    fitScore,
    threshold: 75,
    breakdown: { skillPts, budgetPts, buyerPts, freshPts, proofPts },
    briefWords,
    tagMatches
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
