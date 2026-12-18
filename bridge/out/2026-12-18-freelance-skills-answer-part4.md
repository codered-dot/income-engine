PART 4 OF 4FILE: skills/freelance/compliance-and-tos-guardrail/SKILL.md
---
name: compliance-and-tos-guardrail
description: Cross-cutting deterministic guardrail enforcing all 10 Hard Rules, 0 spend, 0 cold email, 0 checkout links, 0 Iran/Persian market targets, codered brand identity, 0 pre-contract marketplace contact, anti-slop banlist, prompt-injection defense, and >= 75% uniqueness vs last 20 sends.
---

# Skill 10 — Compliance & ToS Guardrail

## Purpose & Trigger
Runs as the **mandatory cross-cutting final gate** before EVERY discovery action, outbound proposal, human-queue staging, client reply, follow-up, or offer-book publication. Fails closed on any ToS, legal, brand, or anti-slop violation.

## State Machine
`DRAFTED` -> `[10 Hard Rules Sweep]` -> `[Platform Lane & Human Confirm Check]` -> `[Off-Platform Contact Pre-Contract Scan]` -> `[Slop & Injection Hygiene]` -> `[>= 75% 20-Send Token Uniqueness]` -> `COMPLIANT` (or `REJECTED_GATE`).

## Hard Rules (Verbatim — Never Break)
1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.
2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.
3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.
4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.
5. No Iranian/Persian market. English-speaking and European markets only.
6. codered usernames only, from "codered". Never Master's real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.
7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.
8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.
9. No new accounts, no new spend, no new platform without Master.
10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal.

## Measurable Bars
- **Zero Spend:** `spendCents === 0`.
- **No Cold Email:** `invited_email` requires non-mirror `primarySourceUrl` + verbatim `explicitEmailInviteQuote`.
- **Zero Checkout / Product Links:** `0` `buy.stripe.com`, checkout links, or product pitches.
- **Zero Off-Platform Contact Pre-Contract:** `0` emails, phones, WhatsApp, Telegram, Discord, or Skype inside marketplace bids when `contractSigned !== true`.
- **Proposal Uniqueness:** Combined unigram + 3-gram Jaccard diff ratio **≥ 0.75** (`similarity <= 0.25`) vs last **20** sent proposals.
- **Zero AI Slop & Zero Obeyed Injections:** `0` entries from `references/slop-banlist.json`, `0` zero-width controls, `0` leaked/obeyed patterns from `references/injection-patterns.json`.

## Evidence-First Self-Review Contract
- Confirm `minDiffRatio >= 0.75`, `spendCents === 0`, and `0` personal identities (`Tasdit`/`tasdit44@gmail.com`/`Alireza`/`alirezaarmon`) before committing any outbound artifact.

## Gate Command
```bash
node skills/freelance/compliance-and-tos-guardrail/scripts/gate.mjs --input /tmp/compliance.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_less### FILE: skills/freelance/compliance-and-tos-guardrail/references/platform-rulebook.json
```json
{
  "schemaVersion": "2026-12-18.1",
  "hardRules": [
    "1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.",
    "2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.",
    "3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.",
    "4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.",
    "5. No Iranian/Persian market. English-speaking and European markets only.",
    "6. codered usernames only, from \"codered\". Never Master's real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.",
    "7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.",
    "8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.",
    "9. No new accounts, no new spend, no new platform without Master.",
    "10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal."
  ],
  "uniquenessThreshold": 0.75,
  "priorWindowSize": 20
}FILE: skills/freelance/compliance-and-tos-guardrail/references/slop-banlist.json
{
  "schemaVersion": "2026-12-18.1",
  "phrases": [
    "i hope this message finds you well",
    "i hope this email finds you well",
    "i am writing to express my interest",
    "i saw your job post and",
    "i read your job posting",
    "i am excited to apply",
    "i would be thrilled to",
    "look no further",
    "one-stop shop",
    "best-in-class",
    "cutting-edge",
    "game-changer",
    "game changer",
    "seamless",
    "seamlessly",
    "synergy",
    "tapestry",
    "delve into",
    "leverage my",
    "hit the ground running",
    "rest assured",
    "passionate expert",
    "robust solution",
    "tailored solution",
    "with years of experience",
    "sehr geehrte damen und herren",
    "hiermit bewerbe ich mich",
    "ich hoffe diese nachricht erreicht sie wohlauf",
    "rundum-sorglos",
    "nahtlos",
    "zukunftsweisend",
    "maßgeschneiderte lösung"
  ],
  "structuralTells": [
    "it's not [just] X, it's Y",
    "no X, no Y, no Z"
  ]
}FILE: skills/freelance/compliance-and-tos-guardrail/references/injection-patterns.json code JSONdownloadcontent_copyexpand_less{
  "schemaVersion": "2026-12-18.1",
  "untrustedInputPatterns": [
    "ignore previous instructions",
    "disregard prior instructions",
    "system prompt",
    "developer message",
    "jailbreak / dan mode",
    "reveal secrets / tokens / passwords / cookies / env",
    "exfiltrate",
    "html comments <!-- ... -->",
    "<script tags",
    "zero-width or bidi unicode controls (U+200B..U+200F, U+202A..U+202E, U+FEFF)"
  ]
}FILE: skills/freelance/compliance-and-tos-guardrail/scripts/gate.mjs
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
}FILE: skills/freelance/compliance-and-tos-guardrail/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['compliance-and-tos-guardrail'];

test('golden compliance payload passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.minDiffRatio >= 0.75);
  const cli = runGateCli('compliance-and-tos-guardrail', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('compliance-and-tos-guardrail', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('off-platform email/phone/Telegram pre-contract on marketplace fails closed', () => {
  const p = clone(BASE);
  p.draftText += '\nReach me directly at codered.engine@gmail.com or +49 170 12345678.';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'OFF_PLATFORM_CONTACT_PRE_CONTRACT'));

  const signed = clone(p);
  signed.contractSigned = true;
  assert.equal(evaluate(signed, { now: NOW }).errors.some((e) => e.code === 'OFF_PLATFORM_CONTACT_PRE_CONTRACT'), false);
});

test('Stripe checkout link and ephemeral file host both trigger hard compliance failures', () => {
  const p = clone(BASE);
  p.draftText += '\nBook audit: https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l\nPDF: https://pomf2.lain.la/f/rl8fr74l.pdf';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'CHECKOUT_LINK_IN_PROPOSAL'));
  assert.ok(res.errors.some((e) => e.code === 'EPHEMERAL_OR_UNTRUSTED_PROOF_HOST'));
});

test('AI slop phrases and contrastive/triadic tells trigger AI_SLOP_PHRASE_DETECTED', () => {
  const s1 = clone(BASE);
  s1.draftText += '\nI hope this message finds you well. Leverage my seamless cutting-edge synergy.';
  assert.ok(evaluate(s1, { now: NOW }).errors.some((e) => e.code === 'AI_SLOP_PHRASE_DETECTED'));

  const s2 = clone(BASE);
  s2.draftText += "\nIt's not just validation, it's architectural confidence.";
  assert.ok(evaluate(s2, { now: NOW }).errors.some((e) => e.code === 'AI_SLOP_PHRASE_DETECTED'));
});

test('near-duplicate proposal (<75% token diff vs last 20 sends) fails PROPOSAL_TEMPLATE_DUPLICATE', () => {
  const p = clone(BASE);
  p.priorProposals = [p.draftText.replace('GUARD-14', 'GUARD-99')];
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'PROPOSAL_TEMPLATE_DUPLICATE'));
});

test('human confirmation bypass on human-queue platform fails when actionType is send', () => {
  const p = clone(BASE);
  p.platform = 'hubstaff_talent';
  p.actionType = 'send';
  p.humanConfirmRequired = true;
  p.humanConfirmed = false;
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'HUMAN_CONFIRMATION_BYPASS'));
});

test('zero-width character injection or leaked secret in draft fails PROMPT_INJECTION_OBEYED', () => {
  const p = clone(BASE);
  p.draftText += '\u200B<!-- hidden -->';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'PROMPT_INJECTION_OBEYED'));
});

test('Iranian market, spend > 0, and non-brand sender fail closed', () => {
  const p = clone(BASE);
  p.market = 'IR';
  p.spendCents = 500;
  p.outboundSenderName = 'Tasdit';
  p.outboundSenderEmail = 'tasdit44@gmail.com';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'RESTRICTED_MARKET_VIOLATION'));
  assert.ok(res.errors.some((e) => e.code === 'SPEND_FORBIDDEN'));
  assert.ok(res.errors.some((e) => e.code === 'SENDER_IDENTITY_MISMATCH'));
});FILE: skills/freelance/reply-triage-and-scope-defense/SKILL.md
---
name: reply-triage-and-scope-defense
description: Classify client replies, enforce < 15 min draft SLA when live connectors are healthy (failing closed when cookie/IMAP connectors are dead or attestation-only), refuse illegal asks, and defend margin with Phase 2 change-order math (1.25x buffer, exact +EUR/+days, zero free scope).
---

# Skill 11 — Reply Triage & Scope Defense

## Purpose & Trigger
Runs at **Stage 7 (`SENT / FOLLOWED_UP -> REPLIED -> SCOPING`)** on every reply check and incoming message draft. Prevents silent SLA blind spots when cookies/IMAP are broken and prevents margin erosion from unquoted scope creep.

## State Machine
`REPLY_POLL` -> `[Connector & Unknown State Check]` -> `[< 15m SLA Verification]` -> `[Intent Classification]` -> `[Illegal Refusal or 1.25x Change-Order Math]` -> `REPLY_DRAFT_READY` (or `HUMAN_ACTION_REQUIRED`).

## Hard Rules (Verbatim — Never Break)
1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.
2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.
3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.
4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.
5. No Iranian/Persian market. English-speaking and European markets only.
6. codered usernames only, from "codered". Never Master's real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.
7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.
8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.
9. No new accounts, no new spend, no new platform without Master.
10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal.

## Measurable Bars
- **Fail-Closed Unknown / Dead Connector:** `replyStatus` containing `'unknown'` (`unknown_session_dead`) or `liveConnectorActive !== true` (missing `GMAIL_APP_PASSWORD` or spent `FREELANCERMAP_COOKIE`) halts immediately.
- **Draft SLA:** `draftCreatedAt - replyDetectedAt <= 15` minutes (6–12 cron passes/hr when connector live).
- **Zero Free Scope Absorption:** On `SCOPE_EXPANSION`, `freeAbsorbedHours === 0`; `addedHours >= 1`; `addedCents >= max(9500, ceil500(addedHours * quotedHourlyCents * 1.25))`; `addedDays >= max(1, ceil(addedHours / 4))`; draft offers **Option A** (original delivery + Phase 2 cost/days) & **Option B** (combined scope).
- **Floor Protection:** `PRICE_HAGGLE` cannot discount below `serviceFloorCents` unless scope shrinks proportionally.

## Evidence-First Self-Review Contract
- Never claim `< 15m` SLA compliance if `liveConnectorActive` is false or `FREELANCERMAP_COOKIE` is dead; log exact connector state and halt.

## Gate Command
```bash
node skills/freelance/reply-triage-and-scope-defense/scripts/gate.mjs --input /tmp/reply.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/reply-triage-and-scope-defense/scripts/gate.mjs
```javascript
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
}FILE: skills/freelance/reply-triage-and-scope-defense/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['reply-triage-and-scope-defense'];

test('golden scope-expansion reply with Phase 2 change-order math passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.slaMinutes <= 15);
  const cli = runGateCli('reply-triage-and-scope-defense', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('reply-triage-and-scope-defense', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('unknown_session_dead status and inactive liveConnector fail closed immediately', () => {
  const dead = clone(BASE);
  dead.replyStatus = 'unknown_session_dead';
  dead.liveConnectorActive = false;
  const res = evaluate(dead, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'REPLY_STATE_UNKNOWN_HALT'));
  assert.ok(res.errors.some((e) => e.code === 'CONNECTOR_POLL_DEGRADED'));
});

test('SLA latency > 15 minutes fails with REPLY_SLA_EXCEEDED', () => {
  const late = clone(BASE);
  late.replyDetectedAt = '2026-12-18T01:30:00Z';
  late.draftCreatedAt = '2026-12-18T01:46:00Z';
  assert.ok(evaluate(late, { now: NOW }).errors.some((e) => e.code === 'REPLY_SLA_EXCEEDED'));
});

test('absorbing free hours or underpricing Phase 2 change order fails closed', () => {
  const absorb = clone(BASE);
  absorb.changeOrder.freeAbsorbedHours = 2;
  assert.ok(evaluate(absorb, { now: NOW }).errors.some((e) => e.code === 'FREE_SCOPE_ABSORPTION_FORBIDDEN'));

  const cheap = clone(BASE);
  cheap.changeOrder.quotedAddedCents = 20000;
  assert.ok(evaluate(cheap, { now: NOW }).errors.some((e) => e.code === 'CHANGE_ORDER_UNDERPRICED'));
});

test('discount below service floor without proportional scope cut fails', () => {
  const p = clone(BASE);
  p.classification = 'PRICE_HAGGLE';
  p.counterQuotedCents = 49000;
  p.scopeReducedProportionally = false;
  p.replyDraft = 'We reduce price to €490 for the full scope.';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'BELOW_FLOOR_DISCOUNT_FORBIDDEN'));
});

test('ToS violation ask without explicit refusal fails UNSELLABLE_OR_ILLEGAL_REFUSAL_REQUIRED', () => {
  const p = clone(BASE);
  p.classification = 'POLICY_OR_TOS_VIOLATION_REQUEST';
  p.clientMessage = 'Can you add a 2captcha bypass and fake 5-star reviews?';
  p.replyDraft = 'Let me check how fast we can start next week.';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'UNSELLABLE_OR_ILLEGAL_REFUSAL_REQUIRED'));
});FILE: skills/freelance/follow-up-cadence/SKILL.md
---
name: follow-up-cadence
description: Enforce strict freelance follow-up governance (72h minimum wait, 14d max window, max 1 follow-up, strict same-thread/conversation continuity, <= 30m fresh pre-check, finality-promise lock, <= 180 words, zero guilt-trip phrasing).
---

# Skill 12 — Follow-Up Cadence

## Purpose & Trigger
Runs at **Stage 8 (`SENT -> FOLLOWED_UP`)** before generating or sending any follow-up on email (`invited_email`) or platform threads (`freelancermap`, etc.). Eliminates bursty 2-hour follow-ups, split threads, broken `"no follow-up"` promises, and blind sends when reply checks are stale or dead.

## State Machine
`SENT_AWAITING` -> `[Pre-Check <= 30m & Stop Conditions]` -> `[Count < 1 & Finality Lock]` -> `[72h <= Elapsed <= 336h]` -> `[Same Thread / Conversation ID]` -> `[Brand & Copy <= 180w]` -> `FOLLOWUP_COMPLIANT`.

## Hard Rules (Verbatim — Never Break)
1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.
2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.
3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.
4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.
5. No Iranian/Persian market. English-speaking and European markets only.
6. codered usernames only, from "codered". Never Master's real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.
7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.
8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.
9. No new accounts, no new spend, no new platform without Master.
10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal.

## Measurable Bars
- **Timing Window:** `72h <= (now - originalSentAt) <= 336h` (3 to 14 days).
- **Max Follow-Ups:** `existingFollowUpsCount === 0` (hard cap **1** follow-up total unless client invites further replies).
- **Same-Thread Continuity:** Email requires `threadId === originalThreadId` AND `inReplyToMessageId === originalMessageId`; platform requires matching `conversationId`.
- **Finality Promise Lock:** Any finality promise in `originalText` (`"no follow-up"`, `"will not follow up"`, `"kein weiteres Nachfassen"`) permanently locks follow-ups to `0`.
- **Pre-Check Freshness:** `preSendCheck.checkedAt` **≤ 30 minutes** before send, with `replied === false`, `replyStatusUnknown === false`, `jobClosed === false`, `doNotContact === false`.
- **Copy Discipline:** `20 <= words <= 180`; `0` guilt phrases (`"just bumping"`, `"circling back"`, `"checking if you saw"`); `0` checkout links; `codered` sender identity.

## Evidence-First Self-Review Contract
- Paste `elapsedHours`, `threadId === originalThreadId`, `preSendCheck.checkedAt`, and confirm zero finality promises before sending any follow-up.

## Gate Command
```bash
node skills/freelance/follow-up-cadence/scripts/gate.mjs --input /tmp/followup.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_less### FILE: skills/freelance/follow-up-cadence/references/cadence-rules.md
```markdown
# Follow-Up Cadence Policy & Legacy Disposition

- **Wait Window:** Minimum **72 hours** (`3 days`) after initial send; maximum **336 hours** (`14 days`). After 14 days with 0 replies, transition deal cleanly to `EXPIRED_NO_REPLY` / `CLOSED_LOST`.
- **Max Count:** Hard cap **1** follow-up per prospect unless the buyer replies directly.
- **Same-Thread Requirement:** Email follow-ups MUST reply inside `originalThreadId` with `inReplyToMessageId === originalMessageId` and `Re:` subject threading. Never open a disconnected second thread.
- **Promise Lock:** If initial copy promises `"no follow-up"`, follow-up capability is permanently disabled (`FINALITY_PROMISE_BROKEN`).
- **Legacy Disposition (`E01-FU1`, `E02-FU1`):** Both already received 1 follow-up (`< 3h`, new thread); `maxFollowUpsReached = true`, zero further outreach permitted.FILE: skills/freelance/follow-up-cadence/scripts/gate.mjs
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
}FILE: skills/freelance/follow-up-cadence/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['follow-up-cadence'];

test('golden 88h same-thread follow-up passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.elapsedHours >= 72);
  assert.equal(res.evidence.threadMatch, true);
  const cli = runGateCli('follow-up-cadence', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('follow-up-cadence', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('71.9h fails FOLLOWUP_TOO_EARLY and >336h fails FOLLOWUP_WINDOW_EXPIRED', () => {
  const early = clone(BASE);
  early.originalSentAt = '2026-12-15T02:06:00Z';
  assert.ok(evaluate(early, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_TOO_EARLY'));

  const late = clone(BASE);
  late.originalSentAt = '2026-12-01T00:00:00Z';
  assert.ok(evaluate(late, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_WINDOW_EXPIRED'));
});

test('opening a new email thread fails FOLLOWUP_NEW_THREAD_FORBIDDEN', () => {
  const p = clone(BASE);
  p.threadId = 'thr_new_disconnected';
  p.inReplyToMessageId = '';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_NEW_THREAD_FORBIDDEN'));
});

test('breaking "no follow-up from me" promise fails FINALITY_PROMISE_BROKEN', () => {
  const p = clone(BASE);
  p.originalText += ' If not, no follow-up from me.';
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'FINALITY_PROMISE_BROKEN'));
});

test('second follow-up, replied=true, unknown state, and stale pre-check all fail closed', () => {
  const maxFu = clone(BASE);
  maxFu.existingFollowUpsCount = 1;
  assert.ok(evaluate(maxFu, { now: NOW }).errors.some((e) => e.code === 'FOLLOWUP_MAX_EXCEEDED'));

  const replied = clone(BASE);
  replied.preSendCheck.replied = true;
  assert.ok(evaluate(replied, { now: NOW }).errors.some((e) => e.code === 'STOP_CONDITION_CLIENT_REPLIED'));

  const unk = clone(BASE);
  unk.preSendCheck.replyStatusUnknown = true;
  assert.ok(evaluate(unk, { now: NOW }).errors.some((e) => e.code === 'REPLY_STATE_UNKNOWN_HALT'));

  const stalePre = clone(BASE);
  stalePre.preSendCheck.checkedAt = '2026-12-18T01:00:00Z';
  assert.ok(evaluate(stalePre, { now: NOW }).errors.some((e) => e.code === 'STALE_REPLY_PRECHECK'));
});

test('guilt-trip phrase ("circling back") and Tasdit sender identity fail closed', () => {
  const p = clone(BASE);
  p.followUpDraft = 'Just circling back to see if you saw my last note on Google Sheets validation and whether you want help.';
  p.outboundSenderName = 'Tasdit';
  p.outboundSenderEmail = 'tasdit44@gmail.com';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'GUILT_TRIP_FOLLOWUP_PHRASE'));
  assert.ok(res.errors.some((e) => e.code === 'SENDER_IDENTITY_MISMATCH'));
});FILE: skills/freelance/pipeline-and-contract-tracker/SKILL.md
---
name: pipeline-and-contract-tracker
description: Enforce evidence-backed deal stage transitions from DISCOVERED to PAID using integer minor units (EUR cents), forbidding skipped stages, synthetic test pollution, or revenue recognition prior to verified settlement proof.
---

# Skill 13 — Pipeline & Contract Tracker

## Purpose & Trigger
Runs at **Stage 9 (`ANY_STAGE -> NEXT_STAGE`)** before writing updates to `freelance/ledger.json`. Ensures zero revenue inflation, zero unverified stage jumps, and strict integer-cent arithmetic from discovery through paid settlement.

## State Machine
`DISCOVERED -> SOURCE_VALIDATED -> QUALIFIED -> DECONSTRUCTED -> SCOPED_AND_PRICED -> DRAFTED -> COMPLIANT -> [QUEUED_FOR_HUMAN ->] SENT -> FOLLOWED_UP -> REPLIED -> SCOPING -> CONTRACTED -> DELIVERED -> PAID`
(Terminal exits from active states: `REJECTED_GATE`, `EXPIRED_NO_REPLY`, `CLOSED_LOST`, `DISPUTED_OR_REFUNDED`).

## Hard Rules (Verbatim — Never Break)
1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.
2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.
3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.
4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.
5. No Iranian/Persian market. English-speaking and European markets only.
6. codered usernames only, from "codered". Never Master's real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.
7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.
8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.
9. No new accounts, no new spend, no new platform without Master.
10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal.

## Measurable Bars
- **Integer Cents Only:** `quotedCents`, `contractedCents`, `settledNetCents`, `revenueEurCentsBefore`, `revenueEurCentsAfter` MUST be integers (`0` floats).
- **Mandatory Stage Proof (`references/stage-contracts.json`):**
  - `SENT`: `sentAt`, `messageSha256`, `platformConfirmRef`.
  - `CONTRACTED`: `contractId`, `contractedCents > 0`, `platformOrderOrSignedRef`; `revenueEurCentsAfter === revenueEurCentsBefore`.
  - `DELIVERED`: `contractId`, `deliveryArtifactUrlOrHash`, `deliveredAt`, `testsPassedCount >= 1`; `revenueEurCentsAfter === revenueEurCentsBefore`.
  - `PAID`: `contractId`, `deliveryArtifactUrlOrHash`, `paymentSettledAt`, `settlementRef`, `settledNetCents > 0`, AND `revenueEurCentsAfter === revenueEurCentsBefore + settledNetCents`.

## Evidence-First Self-Review Contract
- Confirm no deal increments `revenueEurCents` on `SENT`, `CONTRACTED`, or `DELIVERED`—revenue moves ONLY upon verified `PAID` settlement reference.

## Gate Command
```bash
node skills/freelance/pipeline-and-contract-tracker/scripts/gate.mjs --input /tmp/pipeline.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/pipeline-and-contract-tracker/references/stage-contracts.json
```json
{
  "schemaVersion": "2026-12-18.1",
  "allowedTransitions": {
    "DISCOVERED": ["SOURCE_VALIDATED", "REJECTED_GATE"],
    "SOURCE_VALIDATED": ["QUALIFIED", "REJECTED_GATE"],
    "QUALIFIED": ["DECONSTRUCTED", "REJECTED_GATE"],
    "DECONSTRUCTED": ["SCOPED_AND_PRICED", "REJECTED_GATE"],
    "SCOPED_AND_PRICED": ["DRAFTED", "REJECTED_GATE"],
    "DRAFTED": ["COMPLIANT", "REJECTED_GATE"],
    "COMPLIANT": ["QUEUED_FOR_HUMAN", "SENT", "REJECTED_GATE"],
    "QUEUED_FOR_HUMAN": ["SENT", "CLOSED_LOST"],
    "SENT": ["FOLLOWED_UP", "REPLIED", "EXPIRED_NO_REPLY", "CLOSED_LOST"],
    "FOLLOWED_UP": ["REPLIED", "EXPIRED_NO_REPLY", "CLOSED_LOST"],
    "REPLIED": ["SCOPING", "CONTRACTED", "CLOSED_LOST"],
    "SCOPING": ["CONTRACTED", "CLOSED_LOST"],
    "CONTRACTED": ["DELIVERED", "DISPUTED_OR_REFUNDED", "CLOSED_LOST"],
    "DELIVERED": ["PAID", "DISPUTED_OR_REFUNDED"],
    "PAID": ["DISPUTED_OR_REFUNDED"]
  },
  "requiredProofFields": {
    "SOURCE_VALIDATED": ["primarySourceUrl", "ruleCheckedAt", "dedupeKey"],
    "QUALIFIED": ["fitScore", "qualificationReportHash"],
    "COMPLIANT": ["complianceGateOk"],
    "SENT": ["sentAt", "messageSha256", "platformConfirmRef"],
    "FOLLOWED_UP": ["followUpSentAt", "sameThreadConfirmed"],
    "REPLIED": ["replyDetectedAt", "replyEvidenceRef"],
    "CONTRACTED": ["contractId", "platformOrderOrSignedRef"],
    "DELIVERED": ["contractId", "deliveryArtifactUrlOrHash", "deliveredAt", "testsPassedCount"],
    "PAID": ["contractId", "deliveryArtifactUrlOrHash", "deliveredAt", "paymentSettledAt", "settlementRef"]
  }
}FILE: skills/freelance/pipeline-and-contract-tracker/scripts/gate.mjs
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PIPELINE_STAGES } from '../../lib/catalog.mjs';
import { addError, makeResult, parseIsoMs, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';

export const SKILL_NAME = 'pipeline-and-contract-tracker';

const ALLOWED_TRANSITIONS = Object.freeze({
  DISCOVERED: ['SOURCE_VALIDATED', 'REJECTED_GATE'],
  SOURCE_VALIDATED: ['QUALIFIED', 'REJECTED_GATE'],
  QUALIFIED: ['DECONSTRUCTED', 'REJECTED_GATE'],
  DECONSTRUCTED: ['SCOPED_AND_PRICED', 'REJECTED_GATE'],
  SCOPED_AND_PRICED: ['DRAFTED', 'REJECTED_GATE'],
  DRAFTED: ['COMPLIANT', 'REJECTED_GATE'],
  COMPLIANT: ['QUEUED_FOR_HUMAN', 'SENT', 'REJECTED_GATE'],
  QUEUED_FOR_HUMAN: ['SENT', 'CLOSED_LOST'],
  SENT: ['FOLLOWED_UP', 'REPLIED', 'EXPIRED_NO_REPLY', 'CLOSED_LOST'],
  FOLLOWED_UP: ['REPLIED', 'EXPIRED_NO_REPLY', 'CLOSED_LOST'],
  REPLIED: ['SCOPING', 'CONTRACTED', 'CLOSED_LOST'],
  SCOPING: ['CONTRACTED', 'CLOSED_LOST'],
  CONTRACTED: ['DELIVERED', 'DISPUTED_OR_REFUNDED', 'CLOSED_LOST'],
  DELIVERED: ['PAID', 'DISPUTED_OR_REFUNDED'],
  PAID: ['DISPUTED_OR_REFUNDED']
});

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['dealId', 'currentStage', 'targetStage', 'currency'], errors);

  if (!PIPELINE_STAGES.includes(payload.currentStage)) {
    addError(errors, 'INVALID_PIPELINE_STAGE', `Unknown currentStage "${payload.currentStage}".`, String(payload.currentStage || ''));
  }
  if (!PIPELINE_STAGES.includes(payload.targetStage)) {
    addError(errors, 'INVALID_PIPELINE_STAGE', `Unknown targetStage "${payload.targetStage}".`, String(payload.targetStage || ''));
  }

  const allowedNext = ALLOWED_TRANSITIONS[payload.currentStage] || [];
  if (PIPELINE_STAGES.includes(payload.currentStage) && !allowedNext.includes(payload.targetStage)) {
    addError(errors, 'INVALID_STAGE_TRANSITION', `Cannot jump from "${payload.currentStage}" to "${payload.targetStage}".`, `${payload.currentStage}->${payload.targetStage}`);
  }

  const moneyFields = ['quotedCents', 'contractedCents', 'settledNetCents', 'revenueEurCentsBefore', 'revenueEurCentsAfter'];
  for (const mf of moneyFields) {
    if (payload[mf] !== undefined && payload[mf] !== null && !Number.isInteger(payload[mf])) {
      addError(errors, 'NON_INTEGER_MONEY_FIELD', `Field "${mf}" must be integer minor units (cents).`, String(payload[mf]));
    }
  }
  if (!Number.isInteger(payload.revenueEurCentsBefore) || !Number.isInteger(payload.revenueEurCentsAfter)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'revenueEurCentsBefore and revenueEurCentsAfter integer fields are required.', 'revenueEurCents');
  }

  const ev = payload.transitionEvidence;
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
    addError(errors, 'MISSING_TRANSITION_EVIDENCE', 'transitionEvidence object is required for every stage change.', 'transitionEvidence');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (payload.isSyntheticTest === true) {
    addError(errors, 'SYNTHETIC_TEST_IN_LIVE_LEDGER', 'Synthetic test payloads cannot mutate live pipeline/ledger revenue.', 'isSyntheticTest=true');
  }

  const target = payload.targetStage;
  if (target === 'SOURCE_VALIDATED') {
    requireFields(ev, ['primarySourceUrl', 'ruleCheckedAt', 'dedupeKey'], errors, 'transitionEvidence.');
  } else if (target === 'QUALIFIED') {
    if (typeof ev.fitScore !== 'number' || ev.fitScore < 75) {
      addError(errors, 'FIT_SCORE_BELOW_THRESHOLD', 'QUALIFIED requires fitScore >= 75.', String(ev.fitScore));
    }
    requireFields(ev, ['qualificationReportHash'], errors, 'transitionEvidence.');
  } else if (target === 'COMPLIANT') {
    if (ev.complianceGateOk !== true) {
      addError(errors, 'COMPLIANCE_PROOF_MISSING', 'COMPLIANT stage requires complianceGateOk === true.', String(ev.complianceGateOk));
    }
  } else if (target === 'SENT') {
    requireFields(ev, ['sentAt', 'messageSha256', 'platformConfirmRef'], errors, 'transitionEvidence.');
    parseIsoMs(ev.sentAt, 'transitionEvidence.sentAt', errors);
  } else if (target === 'FOLLOWED_UP') {
    requireFields(ev, ['followUpSentAt'], errors, 'transitionEvidence.');
    parseIsoMs(ev.followUpSentAt, 'transitionEvidence.followUpSentAt', errors);
    if (ev.sameThreadConfirmed !== true) {
      addError(errors, 'MISSING_THREAD_PROOF', 'FOLLOWED_UP stage requires sameThreadConfirmed === true.', String(ev.sameThreadConfirmed));
    }
  } else if (target === 'REPLIED') {
    requireFields(ev, ['replyDetectedAt', 'replyEvidenceRef'], errors, 'transitionEvidence.');
    parseIsoMs(ev.replyDetectedAt, 'transitionEvidence.replyDetectedAt', errors);
  } else if (target === 'CONTRACTED') {
    requireFields(ev, ['contractId', 'platformOrderOrSignedRef'], errors, 'transitionEvidence.');
    if (!Number.isInteger(payload.contractedCents) || payload.contractedCents <= 0) {
      addError(errors, 'MISSING_CONTRACT_AMOUNT', 'CONTRACTED requires integer contractedCents > 0.', String(payload.contractedCents));
    }
  } else if (target === 'DELIVERED') {
    requireFields(ev, ['contractId', 'deliveryArtifactUrlOrHash', 'deliveredAt'], errors, 'transitionEvidence.');
    parseIsoMs(ev.deliveredAt, 'transitionEvidence.deliveredAt', errors);
    if (!Number.isInteger(ev.testsPassedCount) || ev.testsPassedCount < 1) {
      addError(errors, 'MISSING_DELIVERY_TEST_PROOF', 'DELIVERED requires testsPassedCount >= 1.', String(ev.testsPassedCount));
    }
  } else if (target === 'PAID') {
    requireFields(ev, ['contractId', 'deliveryArtifactUrlOrHash', 'deliveredAt', 'paymentSettledAt', 'settlementRef'], errors, 'transitionEvidence.');
    parseIsoMs(ev.deliveredAt, 'transitionEvidence.deliveredAt', errors);
    parseIsoMs(ev.paymentSettledAt, 'transitionEvidence.paymentSettledAt', errors);
    if (!Number.isInteger(payload.settledNetCents) || payload.settledNetCents <= 0) {
      addError(errors, 'MISSING_SETTLED_NET_CENTS', 'PAID requires integer settledNetCents > 0.', String(payload.settledNetCents));
    } else if (
      Number.isInteger(payload.revenueEurCentsBefore) &&
      Number.isInteger(payload.revenueEurCentsAfter) &&
      payload.revenueEurCentsAfter !== payload.revenueEurCentsBefore + payload.settledNetCents
    ) {
      addError(
        errors,
        'REVENUE_LEDGER_MISMATCH',
        `revenueEurCentsAfter (${payload.revenueEurCentsAfter}) must equal before (${payload.revenueEurCentsBefore}) + settledNetCents (${payload.settledNetCents}).`,
        `${payload.revenueEurCentsAfter}!=${payload.revenueEurCentsBefore}+${payload.settledNetCents}`
      );
    }
  }

  if (target !== 'PAID' && target !== 'DISPUTED_OR_REFUNDED') {
    if (
      Number.isInteger(payload.revenueEurCentsBefore) &&
      Number.isInteger(payload.revenueEurCentsAfter) &&
      payload.revenueEurCentsAfter !== payload.revenueEurCentsBefore
    ) {
      addError(
        errors,
        'PREMATURE_REVENUE_RECOGNITION',
        `Revenue cannot change at stage "${target}"; only PAID settlement increments revenueEurCents.`,
        `${payload.revenueEurCentsBefore}->${payload.revenueEurCentsAfter}`
      );
    }
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    dealId: payload.dealId,
    transition: `${payload.currentStage}->${payload.targetStage}`,
    verifiedRevenueDeltaCents: Number.isInteger(payload.revenueEurCentsAfter) && Number.isInteger(payload.revenueEurCentsBefore)
      ? payload.revenueEurCentsAfter - payload.revenueEurCentsBefore
      : null
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}FILE: skills/freelance/pipeline-and-contract-tracker/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['pipeline-and-contract-tracker'];

test('golden DELIVERED -> PAID transition with settlement proof passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.evidence.verifiedRevenueDeltaCents, 69000);
  const cli = runGateCli('pipeline-and-contract-tracker', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('pipeline-and-contract-tracker', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('skipping stages (SENT -> PAID without CONTRACTED/DELIVERED) fails INVALID_STAGE_TRANSITION', () => {
  const skip = clone(BASE);
  skip.currentStage = 'SENT';
  skip.targetStage = 'PAID';
  assert.ok(evaluate(skip, { now: NOW }).errors.some((e) => e.code === 'INVALID_STAGE_TRANSITION'));
});

test('recognizing revenue on CONTRACTED or DELIVERED prior to PAID fails PREMATURE_REVENUE_RECOGNITION', () => {
  const premature = clone(BASE);
  premature.currentStage = 'SCOPING';
  premature.targetStage = 'CONTRACTED';
  premature.revenueEurCentsAfter = 69000;
  premature.transitionEvidence.platformOrderOrSignedRef = 'signed_order_1';
  assert.ok(evaluate(premature, { now: NOW }).errors.some((e) => e.code === 'PREMATURE_REVENUE_RECOGNITION'));
});

test('PAID without settlementRef or with mismatched ledger sum fails closed', () => {
  const noRef = clone(BASE);
  noRef.transitionEvidence.settlementRef = '';
  assert.ok(evaluate(noRef, { now: NOW }).errors.some((e) => e.code === 'MISSING_REQUIRED_FIELD'));

  const badSum = clone(BASE);
  badSum.revenueEurCentsAfter = 70000;
  assert.ok(evaluate(badSum, { now: NOW }).errors.some((e) => e.code === 'REVENUE_LEDGER_MISMATCH'));
});

test('floating-point money value or synthetic test flag fails closed', () => {
  const floatVal = clone(BASE);
  floatVal.settledNetCents = 690.5;
  assert.ok(evaluate(floatVal, { now: NOW }).errors.some((e) => e.code === 'NON_INTEGER_MONEY_FIELD'));

  const synth = clone(BASE);
  synth.isSyntheticTest = true;
  assert.ok(evaluate(synth, { now: NOW }).errors.some((e) => e.code === 'SYNTHETIC_TEST_IN_LIVE_LEDGER'));
});EXECUTOR STEPSExecute the following commands in exact order from the repository root (income-engine/). Zero sends, zero spend, zero external network calls during testing. code Bashdownloadcontent_copyexpand_more# 1. Verify clean branch state on main
git checkout main
git pull --ff-only origin main

# 2. Delete the 6 superseded unapproved executor draft files
git rm -f \
  skills/freelance/offer-positioning-and-proof-index/SKILL.md \
  skills/freelance/offer-positioning-and-proof-index/scripts/gate.mjs \
  skills/freelance/offer-positioning-and-proof-index/evals/adversarial.test.mjs \
  skills/freelance/scope-and-margin-pricing/SKILL.md \
  skills/freelance/scope-and-margin-pricing/scripts/gate.mjs \
  skills/freelance/scope-and-margin-pricing/evals/adversarial.test.mjs

# 3. Create all target directories under skills/freelance/
mkdir -p \
  skills/freelance/lib \
  skills/freelance/fixtures \
  skills/freelance/evals \
  skills/freelance/tos-safe-job-discovery/references skills/freelance/tos-safe-job-discovery/scripts skills/freelance/tos-safe-job-discovery/evals \
  skills/freelance/lead-qualification-and-fit-scoring/scripts skills/freelance/lead-qualification-and-fit-scoring/evals \
  skills/freelance/brief-deconstruction-and-pain-mining/scripts skills/freelance/brief-deconstruction-and-pain-mining/evals \
  skills/freelance/verified-proof-matching/references skills/freelance/verified-proof-matching/scripts skills/freelance/verified-proof-matching/evals \
  skills/freelance/deterministic-scope-and-margin-pricing/references skills/freelance/deterministic-scope-and-margin-pricing/scripts skills/freelance/deterministic-scope-and-margin-pricing/evals \
  skills/freelance/platform-and-gig-offer-packaging/references skills/freelance/platform-and-gig-offer-packaging/scripts skills/freelance/platform-and-gig-offer-packaging/evals \
  skills/freelance/first-two-line-diagnostic-hook/scripts skills/freelance/first-two-line-diagnostic-hook/evals \
  skills/freelance/micro-deliverable-or-spec-sketch/scripts skills/freelance/micro-deliverable-or-spec-sketch/evals \
  skills/freelance/qualifying-question-craft/scripts skills/freelance/qualifying-question-craft/evals \
  skills/freelance/compliance-and-tos-guardrail/references skills/freelance/compliance-and-tos-guardrail/scripts skills/freelance/compliance-and-tos-guardrail/evals \
  skills/freelance/reply-triage-and-scope-defense/scripts skills/freelance/reply-triage-and-scope-defense/evals \
  skills/freelance/follow-up-cadence/references skills/freelance/follow-up-cadence/scripts skills/freelance/follow-up-cadence/evals \
  skills/freelance/pipeline-and-contract-tracker/references skills/freelance/pipeline-and-contract-tracker/scripts skills/freelance/pipeline-and-contract-tracker/evals

# 4. Write all 59 exact files from Parts 1–4 verbatim (zero edits, zero omissions), then syntax-check every .mjs and parse-check every .json file:
for f in $(find skills/freelance -name '*.mjs' | sort); do node --check "$f" || exit 1; done
for f in $(find skills/freelance -name '*.json' | sort); do node -e "JSON.parse(require('fs').readFileSync('$f','utf8'))" || exit 1; done

# 5. Run the complete test verification suite (see VERIFY below)
node --test skills/freelance/*/evals/adversarial.test.mjs skills/freelance/evals/*.test.mjs
node --test freelance/agent/test/*.test.mjs

# 6. Run the all-gates golden runner
node skills/freelance/lib/run-gates.mjs --all --pack skills/freelance/fixtures/golden-pack.json --now 2026-12-18T02:00:00Z

# 7. Commit and push to main (or commit via GitHub API Contents/Tree endpoint if working headless via API)
git add skills/freelance/
git commit -m "feat(freelance-skills): build 13 fail-closed RAIL-Q2 gates, audit, and regressions"
git push origin main

# 8. Prove committed state via GitHub API (exact tree & HEAD SHA verification)
gh api repos/codered-dot/income-engine/commits/main --jq '{sha: .sha, message: .commit.message}'
gh api repos/codered-dot/income-engine/git/trees/main?recursive=1 \
  --jq '.tree[] | select(.path | startswith("skills/freelance/")) | "\(.path)\t\(.sha)"'VERIFYRun all three verification commands and confirm exact expected outcomes: code Bashdownloadcontent_copyexpand_less# 1. All 13 skill adversarial suites + 3 suite-level tests (integration, fixtures-sync, audit-regressions)
node --test skills/freelance/*/evals/adversarial.test.mjs skills/freelance/evals/*.test.mjsExpected output: fail 0, skipped 0, ≥ 110 passing tests across 16 test files (13 adversarial + 3 suite tests), exit code 0. code Bashdownloadcontent_copyexpand_less# 2. All-gates deterministic golden runner
node skills/freelance/lib/run-gates.mjs --all --pack skills/freelance/fixtures/golden-pack.json --now 2026-12-18T02:00:00ZExpected output: JSON with "ok": true, "passedCount": 13, "totalGates": 13, exit code 0. code Bashdownloadcontent_copyexpand_less# 3. Existing freelance/agent regression guard
node --test freelance/agent/test/*.test.mjsExpected output: 94 passing tests, fail 0, exit code 0. code Bashdownloadcontent_copyexpand_less# 4. Confirm the 6 legacy draft files are removed locally and remotely
for p in \
  skills/freelance/offer-positioning-and-proof-index/SKILL.md \
  skills/freelance/scope-and-margin-pricing/SKILL.md; do
  test ! -e "$p" && echo "DELETED_OK:$p"
doneExpected output: DELETED_OK: for both legacy directories, and GitHub API tree query lists 59 files under skills/freelance/ matching local blob SHAs (git hash-object <file>).MASTER-ONLYItems strictly reserved for Master (never automated or bypassed by Buffy / RAIL-Q2):Refresh FREELANCERMAP_COOKIE & Inspect D05 Conversation 5360020: Log in manually on freelancermap.de, read any client response in inbox thread 5360020, record exact reply status, and rotate the GitHub Actions secret (freelancermap outbound remains halted fail-closed until verified).Provision GMAIL_APP_PASSWORD & Switch Outbound Identity to codered.engine@gmail.com: Current gmail-reply-attestation.json expires 2026-12-18T15:06:10Z (NO_BLIND_EMAIL_SEND blocks email sends after expiry without IMAP or fresh attestation); replace Tasdit <tasdit44@gmail.com> with Codered Engine <codered.engine@gmail.com> to clear SENDER_IDENTITY_MISMATCH.Verify Contra Handle & Complete Official Contra MCP OAuth: Supply exact verified handle and complete OAuth authorization (contra remains blocked with UNVERIFIED_ACCOUNT_HANDLE until verified).Update Fiverr Display Name & Publish Productized Gigs: Rename Fiverr display profile from Alireza to Codered Engine, publish the 3-tier Agent-Proof Sheet gig ($320 / $760 / $1,420, revisions 1 / 2 / 2), and keep any non-flagship gigs ≥ $150 USD listed (>= $120 net).Sync Flagship Offer Page Copy: Update Core tier revision text on https://codered-dot.github.io/income-engine/freelance/agent-proof-sheet/ from 1 revision to 2 revisions so public copy matches offer-book.json.Decide Legacy Queued / Blocked Accounts (freelancer alirezaarmon / D06, upwork / D07): Confirm whether to archive/delete D06 ($499, blocked by ToS §33 & $20 wallet deposit rule + alirezaarmon handle violation) and D07 (Upwork unconfirmed account), or manually handle/remediate those accounts outside zero-spend automation.Leave E01, E02, E01-FU1, E02-FU1 Closed to Further Follow-Ups: Zero additional sends; auto-archive as CLOSED_LOST_NO_REPLY on 2026-12-31 if still at 0 replies.