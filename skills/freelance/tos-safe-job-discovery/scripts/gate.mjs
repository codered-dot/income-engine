#!/usr/bin/env node
/**
 * Skill 3 — tos-safe-job-discovery.
 * Only real, open jobs on the five platforms we hold accounts on. Reads only
 * through legal, primary-source channels; checks the platform rule and quota;
 * rejects stale, crowded, mirrored, off-market or duplicate listings.
 */
import { fail, iso, nowOf, result, runGate } from '../../lib/gate.mjs';
import {
  ACCOUNT_PLATFORMS, ALLOWED_LANGUAGES, ALLOWED_MARKETS, CHANNEL_LANES,
  PLATFORM_CHANNELS, PLATFORM_DOMAINS,
} from '../../lib/catalog.mjs';
import { complianceErrors } from '../../lib/compliance.mjs';

const SKILL = 'tos-safe-job-discovery';
const MAX_AGE_HOURS = 72;
const CROWDED_AGE_HOURS = 12;
const CROWDED_BIDS = 25;
const SCAM_RE = /\b(?:training fee|registration fee|pay (?:a|an) [\w ]{0,20}fee|security deposit|whatsapp us|telegram us|contact (?:me|us) on (?:whatsapp|telegram)|crypto only|gift cards? only|bank transfer only|pay (?:me|us) outside|no experience.{0,20}high pay|buy (?:an? )?account|share your (?:login|password)|solve (?:a )?captcha)\b/i;

runGate(SKILL, (pack, args) => check(pack, args));

function check(pack, args) {
  const errors = [];
  const job = pack.job || {};
  const now = nowOf(pack, args);
  if (!now) errors.push(fail('NOW_INVALID', 'pack.now or --now must be an ISO date'));
  errors.push(...complianceErrors(pack, { phase: 'proposal', channel: job.channel }));

  const platform = String(job.platform || '');
  if (!ACCOUNT_PLATFORMS.includes(platform)) {
    errors.push(fail('JOB_PLATFORM_UNKNOWN', `platform "${platform}" is not one of the five account platforms`));
  }

  // URL and primary source evidence
  let host = '';
  try {
    const u = new URL(String(job.url || ''));
    host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:') errors.push(fail('JOB_URL_INSECURE', 'job url must be https'));
  } catch {
    errors.push(fail('JOB_URL_INVALID', 'job.url must be a valid URL'));
  }
  if (platform && host && PLATFORM_DOMAINS[platform] && !PLATFORM_DOMAINS[platform].includes(host)) {
    errors.push(fail('JOB_HOST_MISMATCH', `job url host ${host} is not a ${platform} domain`, { host }));
  }
  if (job.evidence?.primarySource !== true) errors.push(fail('JOB_NOT_PRIMARY_SOURCE', 'job must be read from the primary platform page, not a mirror'));
  if (job.evidence?.sourceType === 'mirror' || job.evidence?.mirrorOnly === true) errors.push(fail('JOB_NOT_PRIMARY_SOURCE', 'mirror listings are refused'));
  if (![200, 201].includes(Number(job.evidence?.pageHttpStatus))) errors.push(fail('JOB_NOT_LIVE', 'job page must return HTTP 200 or 201'));
  if (!iso(job.evidence?.checkedAt)) errors.push(fail('JOB_EVIDENCE_UNDATED', 'evidence.checkedAt is required'));

  // Account must exist and be verified
  if (job.account?.exists !== true) errors.push(fail('JOB_ACCOUNT_MISSING', 'no verified account on this platform'));
  if (!String(job.account?.handle || '').trim()) errors.push(fail('JOB_ACCOUNT_HANDLE_MISSING', 'account.handle is required'));
  const accAt = iso(job.account?.verifiedAt);
  if (!accAt) errors.push(fail('JOB_ACCOUNT_UNVERIFIED', 'account.verifiedAt is required'));
  else if (now && (now.getTime() - new Date(accAt).getTime()) / 86400000 > 120) errors.push(fail('JOB_ACCOUNT_STALE', 'account verification is older than 120 days'));

  if (job.status !== 'open') errors.push(fail('JOB_NOT_OPEN', `job status "${job.status}" is not open`));
  if (job.engagement !== 'freelance') errors.push(fail('JOB_NOT_FREELANCE', `engagement "${job.engagement}" is not a freelance contract`));
  if (job.loginBypassed === true || job.captchaBypassed === true || job.scrapedBehindLogin === true) {
    errors.push(fail('JOB_BYPASS_FORBIDDEN', 'login, captcha or behind-login access is forbidden'));
  }
  if (!['official_api', 'native_alert', 'public_feed', 'manual_browse'].includes(job.discoveryMethod)) {
    errors.push(fail('JOB_DISCOVERY_METHOD', `discoveryMethod "${job.discoveryMethod}" is not a legal read path`));
  }

  // Platform rule and legal channel
  const allowedChannels = PLATFORM_CHANNELS[platform] || [];
  const channel = String(job.channel || '');
  if (!allowedChannels.includes(channel)) {
    errors.push(fail('JOB_CHANNEL_FORBIDDEN', `channel "${channel}" is not allowed on ${platform}`, { platform, allowedChannels }));
  }
  const expectedLane = CHANNEL_LANES[channel];
  if (expectedLane && job.lane !== expectedLane) {
    errors.push(fail('JOB_LANE_MISMATCH', `lane "${job.lane}" does not match channel "${channel}" (expected ${expectedLane})`));
  }
  const rule = job.rule || {};
  if (String(rule.name || '').length < 4) errors.push(fail('JOB_RULE_MISSING', 'rule.name is required'));
  if (!/^https?:\/\//.test(String(rule.url || ''))) errors.push(fail('JOB_RULE_URL_MISSING', 'rule.url is required'));
  const ruleAt = iso(rule.checkedAt);
  if (!ruleAt) errors.push(fail('JOB_RULE_UNDATED', 'rule.checkedAt is required'));
  else if (now && (now.getTime() - new Date(ruleAt).getTime()) / 86400000 > 180) errors.push(fail('JOB_RULE_STALE', 'platform rule check is older than 180 days'));
  if (platform === 'freelancermap' && rule.allowsSinglePersonalApplication !== true) {
    errors.push(fail('JOB_RULE_SINGLE_APPLICATION', 'freelancermap needs rule.allowsSinglePersonalApplication=true for one personal application'));
  }
  if (channel === 'official_api' && rule.writtenPermission !== true) {
    errors.push(fail('JOB_WRITTEN_PERMISSION_MISSING', 'official_api channel needs recorded written permission'));
  }
  if (platform === 'hubstaff' && channel !== 'human_click_queue') {
    errors.push(fail('JOB_HUBSTAFF_MANUAL_ONLY', 'Hubstaff Talent allows human-submit drafts only'));
  }

  // Quota and caps
  const q = job.quota || {};
  for (const k of ['remaining', 'max', 'dailyCap', 'weeklyCap', 'monthlyCap', 'sentToday', 'sentWeek', 'sentMonth']) {
    if (!Number.isFinite(Number(q[k]))) errors.push(fail('JOB_QUOTA_MISSING', `quota.${k} must be a number`));
  }
  if (Number(q.remaining) <= 0) errors.push(fail('JOB_QUOTA_EMPTY', 'no applications left this period'));
  if (Number(q.sentToday) >= Number(q.dailyCap)) errors.push(fail('JOB_CAP_DAILY', 'daily cap is already used'));
  if (Number(q.sentWeek) >= Number(q.weeklyCap)) errors.push(fail('JOB_CAP_WEEKLY', 'weekly cap is already used'));
  if (Number(q.sentMonth) >= Number(q.monthlyCap)) errors.push(fail('JOB_CAP_MONTHLY', 'monthly cap is already used'));

  // Freshness and crowding
  const postedAt = iso(job.postedAt);
  const fetchedAt = iso(job.fetchedAt);
  if (!postedAt) errors.push(fail('JOB_POSTED_AT_MISSING', 'job.postedAt is required'));
  if (!fetchedAt) errors.push(fail('JOB_FETCHED_AT_MISSING', 'job.fetchedAt is required'));
  if (postedAt && now) {
    const ageHours = (now.getTime() - new Date(postedAt).getTime()) / 3600000;
    if (ageHours < -0.25) errors.push(fail('JOB_POSTED_IN_FUTURE', `postedAt is ${(-ageHours).toFixed(2)}h in the future`));
    if (ageHours > MAX_AGE_HOURS) errors.push(fail('JOB_TOO_OLD', `job is ${ageHours.toFixed(1)}h old (max ${MAX_AGE_HOURS}h)`, { ageHours }));
    const bids = Number(job.proposalsCount);
    if (!Number.isFinite(bids) || bids < 0) errors.push(fail('JOB_PROPOSALS_COUNT_MISSING', 'job.proposalsCount must be a number'));
    if (ageHours > CROWDED_AGE_HOURS && bids > CROWDED_BIDS) {
      errors.push(fail('JOB_STALE_CROWDED', `job is ${ageHours.toFixed(1)}h old with ${bids} proposals (max ${CROWDED_BIDS})`));
    }
  }

  // Market, language, budget, clarity
  if (!ALLOWED_MARKETS.includes(String(job.country || '').toUpperCase())) {
    errors.push(fail('JOB_MARKET_OUTSIDE', `country "${job.country}" is outside the English-speaking and European markets`));
  }
  if (!ALLOWED_LANGUAGES.includes(String(job.language || '').toLowerCase())) {
    errors.push(fail('JOB_LANGUAGE_OUTSIDE', `job language "${job.language}" is outside English/German`));
  }
  const reqLangs = Array.isArray(job.requiredLanguages) ? job.requiredLanguages : [];
  if (!reqLangs.length) errors.push(fail('JOB_REQUIRED_LANGUAGES_MISSING', 'job.requiredLanguages must list the languages the job demands'));
  for (const l of reqLangs) {
    if (!ALLOWED_LANGUAGES.includes(String(l).toLowerCase())) {
      errors.push(fail('JOB_LANGUAGE_GAP', `job requires language "${l}" that we do not serve`));
    }
  }
  const desc = String(job.description || '').trim();
  if (desc.length < 80) errors.push(fail('JOB_SPEC_VAGUE', 'job description is shorter than 80 characters'));
  const fixed = Number(job.budget?.fixedEur ?? job.budget?.amountEur);
  if (!Number.isFinite(fixed) || fixed <= 0) errors.push(fail('JOB_BUDGET_MISSING', 'job.budget.fixedEur must be a positive number'));
  if (job.budget?.paymentVerified !== true && job.client?.paymentVerified !== true) {
    errors.push(fail('JOB_PAYMENT_UNVERIFIED', 'client payment must be verified'));
  }
  if (SCAM_RE.test(`${job.title || ''} ${desc}`)) errors.push(fail('JOB_SCAM_MARKER', 'job text contains a fee, off-platform or credential scam marker'));

  // Dedupe
  const d = job.dedupe || {};
  if (d.alreadySent === true || d.alreadyQueued === true || d.contentHashSeen === true) {
    errors.push(fail('JOB_DUPLICATE', 'job is already sent, queued or seen by content hash'));
  }

  return result(SKILL, errors, {
    platform,
    channel,
    lane: job.lane,
    ageHours: postedAt && now ? Number(((now.getTime() - new Date(postedAt).getTime()) / 3600000).toFixed(2)) : null,
    proposalsCount: job.proposalsCount ?? null,
    remainingQuota: q.remaining ?? null,
  });
}
