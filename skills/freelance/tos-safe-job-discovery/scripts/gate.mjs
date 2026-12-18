import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPlatform } from '../../lib/catalog.mjs';
import { MIRROR_AGGREGATOR_HOSTS, scanBotOrIllegal, scanRestrictedMarket } from '../../lib/compliance.mjs';
import { addError, makeResult, parseIsoMs, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { getHostname } from '../../lib/text.mjs';

export const SKILL_NAME = 'tos-safe-job-discovery';

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowMs, nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  const hasCore = requireFields(
    payload,
    ['channel', 'jobId', 'title', 'language', 'market', 'primarySourceUrl', 'primarySourceReadAt', 'postedAt', 'ruleCheckedAt', 'rawBriefText'],
    errors
  );
  if (!payload.quotaUsage || typeof payload.quotaUsage !== 'object') {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing quotaUsage object.', 'quotaUsage');
  }
  if (!Array.isArray(payload.seenJobKeys)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing seenJobKeys array.', 'seenJobKeys');
  }
  if (typeof payload.spendCents !== 'number' || !Number.isFinite(payload.spendCents)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing numeric spendCents.', 'spendCents');
  } else if (payload.spendCents !== 0) {
    addError(errors, 'SPEND_FORBIDDEN', 'Zero-spend law forbids any non-zero fee, credit, or deposit.', String(payload.spendCents));
  }

  const platform = getPlatform(payload.channel);
  if (!platform) {
    addError(errors, 'UNAPPROVED_PLATFORM_OR_ACCOUNT', `Unknown or unapproved channel "${payload.channel}".`, String(payload.channel || ''));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (platform.id === 'upwork') {
    addError(errors, 'UNCONFIRMED_PLATFORM_DISABLED', platform.blockedReason || 'Upwork is unconfirmed and disabled.', 'upwork');
  } else if (platform.id === 'apify') {
    addError(errors, 'PROOF_CHANNEL_NOT_JOB_BOARD', 'Apify is a public proof/actor channel, not a job marketplace.', 'apify');
  } else if (platform.id === 'freelancer' && payload.writtenApiPermissionAndDepositApproved !== true) {
    addError(errors, 'PLATFORM_TOS_AND_DEPOSIT_BLOCKED', platform.blockedReason, 'freelancer');
  }

  if (platform.requiresVerifiedHandle && !platform.verifiedHandle && !payload.verifiedHandle) {
    addError(errors, 'UNVERIFIED_ACCOUNT_HANDLE', `Platform "${platform.id}" requires a verified handle before discovery/drafting.`, platform.id);
  }

  if (platform.requiresHealthySession) {
    const sh = payload.sessionHealth;
    if (!sh || typeof sh !== 'object' || sh.ok !== true) {
      addError(errors, 'SESSION_UNVERIFIED_FAIL_CLOSED', `Session cookie health for "${platform.id}" is unverified or dead.`, String(sh?.status || 'missing'));
    } else if (nowMs !== null) {
      const checkedMs = parseIsoMs(sh.checkedAt, 'sessionHealth.checkedAt', errors);
      if (checkedMs !== null && (nowMs - checkedMs) > 6 * 3600 * 1000) {
        addError(errors, 'SESSION_UNVERIFIED_FAIL_CLOSED', 'Session health check is older than 6 hours.', sh.checkedAt);
      }
    }
  }

  if (platform.requiresPrimaryEmailInvite) {
    if (typeof payload.explicitEmailInviteQuote !== 'string' || payload.explicitEmailInviteQuote.trim().length < 10) {
      addError(errors, 'COLD_EMAIL_FORBIDDEN', 'Email outreach requires verbatim explicit email invitation quote from the primary job post.', 'explicitEmailInviteQuote');
    }
    if (payload.attestationOrImapOk !== true) {
      addError(errors, 'ATTESTATION_EXPIRED', 'Email monitoring requires live IMAP or valid unexpired Gmail reply attestation.', 'attestationOrImapOk');
    } else if (payload.attestationExpiresAt && nowMs !== null) {
      const expMs = parseIsoMs(payload.attestationExpiresAt, 'attestationExpiresAt', errors);
      if (expMs !== null && nowMs >= expMs) {
        addError(errors, 'ATTESTATION_EXPIRED', 'Gmail reply attestation has expired; email channel halted.', payload.attestationExpiresAt);
      }
    }
  }

  const ruleMs = parseIsoMs(payload.ruleCheckedAt, 'ruleCheckedAt', errors);
  const readMs = parseIsoMs(payload.primarySourceReadAt, 'primarySourceReadAt', errors);
  const postedMs = parseIsoMs(payload.postedAt, 'postedAt', errors);

  if (nowMs !== null && ruleMs !== null) {
    const ruleAgeHours = (nowMs - ruleMs) / 3600000;
    if (ruleAgeHours > 168 || ruleAgeHours < -0.1) {
      addError(errors, 'RULE_CHECK_STALE', `Platform rule check is stale (${ruleAgeHours.toFixed(1)}h > 168h).`, payload.ruleCheckedAt);
    }
  }

  const primaryHost = getHostname(payload.primarySourceUrl || '');
  if (!primaryHost || !/^https:\/\//i.test(String(payload.primarySourceUrl || ''))) {
    addError(errors, 'INVALID_PRIMARY_SOURCE_URL', 'primarySourceUrl must be a valid https:// URL.', String(payload.primarySourceUrl || ''));
  } else if (MIRROR_AGGREGATOR_HOSTS.has(primaryHost)) {
    addError(errors, 'MIRROR_ONLY_UNVERIFIED', `Aggregator mirror "${primaryHost}" cannot act as primary solicitation source.`, payload.primarySourceUrl);
  }

  if (nowMs !== null && readMs !== null) {
    const readAgeHours = (nowMs - readMs) / 3600000;
    if (readAgeHours > 24 || readAgeHours < -0.1) {
      addError(errors, 'PRIMARY_SOURCE_STALE_OR_UNREAD', `Primary source read age (${readAgeHours.toFixed(1)}h) exceeds 24h limit.`, payload.primarySourceReadAt);
    }
  }

  let ageHours = null;
  if (nowMs !== null && postedMs !== null) {
    ageHours = Number(((nowMs - postedMs) / 3600000).toFixed(2));
    if (ageHours < -0.1) {
      addError(errors, 'INVALID_TIMESTAMP', 'postedAt cannot be in the future.', payload.postedAt);
    } else {
      const proposalCount = typeof payload.proposalCount === 'number' ? payload.proposalCount : 0;
      if (ageHours > 12 && proposalCount > 25) {
        addError(errors, 'STALE_CROWDED_JOB', `Job is ${ageHours}h old with ${proposalCount} proposals (>12h and >25 proposals).`, `${ageHours}h/${proposalCount}`);
      }
      if (ageHours > 168 || (ageHours > 72 && payload.confirmedStillOpen !== true)) {
        addError(errors, 'JOB_EXPIRED', `Job age ${ageHours}h exceeds freshness window without active open confirmation.`, `${ageHours}h`);
      }
    }
  }

  const marketHits = scanRestrictedMarket([payload.market, payload.language, payload.title, payload.company, payload.primarySourceUrl, payload.rawBriefText]);
  if (marketHits.length > 0) {
    addError(errors, 'RESTRICTED_MARKET_VIOLATION', 'Iranian/Persian market or currency is strictly forbidden.', marketHits.join(', '));
  }

  const lang = String(payload.language || '').toLowerCase();
  const reqLangs = Array.isArray(payload.requiredLanguages) ? payload.requiredLanguages.map((l) => String(l).toLowerCase()) : [lang];
  if (!['en', 'de'].includes(lang) || reqLangs.some((l) => !['en', 'de'].includes(l))) {
    addError(errors, 'LANGUAGE_REQUIREMENT_MISMATCH', 'Only EN/DE languages are supported.', JSON.stringify(reqLangs));
  }

  const botHits = scanBotOrIllegal(payload.rawBriefText || '');
  if (botHits.length > 0) {
    addError(errors, 'BOT_OR_BYPASS_FORBIDDEN', 'Brief asks for forbidden scraping, bypass, fake engagement, or guarantee.', botHits.join(', '));
  }

  if (payload.quotaUsage && typeof payload.quotaUsage === 'object') {
    const q = payload.quotaUsage;
    const c = platform.caps;
    if (
      (typeof q.day === 'number' && q.day >= c.perDay) ||
      (typeof q.week === 'number' && q.week >= c.perWeek) ||
      (typeof q.month === 'number' && q.month >= c.perMonth) ||
      (c.minCooldownMinutes > 0 && typeof q.minutesSinceLastAction === 'number' && q.minutesSinceLastAction < c.minCooldownMinutes)
    ) {
      addError(errors, 'QUOTA_CAP_EXCEEDED', `Platform "${platform.id}" daily/weekly/monthly cap or cooldown reached.`, JSON.stringify(q));
    }
  }

  const companyNorm = String(payload.company || '').trim().toLowerCase();
  const titleNorm = String(payload.title || '').trim().toLowerCase();
  const urlNorm = String(payload.primarySourceUrl || '').trim().toLowerCase();
  const dedupeKey = `${platform.id}|${companyNorm}|${titleNorm}|${urlNorm}`;
  if (hasCore && Array.isArray(payload.seenJobKeys)) {
    const normalizedSeen = new Set(payload.seenJobKeys.map((k) => String(k).trim().toLowerCase()));
    if (normalizedSeen.has(dedupeKey)) {
      addError(errors, 'DUPLICATE_JOB', 'Opportunity matches an already recorded 30-day job key.', dedupeKey);
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    channel: platform.id,
    lane: platform.lane,
    requiresHumanConfirm: platform.requiresHumanConfirm,
    ageHours,
    dedupeKey
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
