PART 3 OF 4FILE: skills/freelance/deterministic-scope-and-margin-pricing/SKILL.md
---
name: deterministic-scope-and-margin-pricing
description: Enforce Codered EUR canonical service floors, integer-cent margin math (1.25x risk buffer, >= €65/hr effective net hourly after platform fees), Fiverr fee-adjusted pricing ($150 min; $320/$760/$1,420 flagship), <= 4 milestones summing to 100%, and >= 2 out-of-scope exclusions.
---

# Skill 05 — Deterministic Scope & Margin Pricing

## Purpose & Trigger
Runs at **Stage 5 (`PROOF_MATCHED -> SCOPED_AND_PRICED`)** before any proposal, inbound gig tier, or Phase 2 change order is drafted. Anchors every quote in integer minor units (cents) against `references/service-catalog.json`.

## State Machine
`PROOF_MATCHED` -> `[Catalog Floor Lookup]` -> `[1.25x Risk Buffer & Fee-Net Hourly >= €65]` -> `[Milestones <= 4 & Sum 100%]` -> `[Exclusions >= 2]` -> `SCOPED_AND_PRICED` (or `REJECTED_GATE`).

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
- **Integer Cents:** Every price/milestone operates strictly in integer cents (`€1 = 100`).
- **Service Floors:** Must meet or exceed canonical EUR floor in `references/service-catalog.json` (plus `tech_writing_en_de` €0.12/word over 1,200 words).
- **Risk-Buffered Formula:** `baseCents = estimatedHours * max(6500, requestedHourlyCents)`; `riskBuffered = ceil500(baseCents * 1.25)`; `quotedCents >= max(floorCents, riskBuffered)`.
- **Effective Net Hourly:** `(quotedCents * (1 - feePct)) / estimatedHours >= 6500` (`€65.00/hr` net after Fiverr 20% or Freelancer 10% fees).
- **Fiverr Surface Policy:** Non-flagship gigs `>= 15000` USD cents ($150 listed / $120 net); flagship Agent-Proof Sheet mapping exact `$320 / $760 / $1,420`.
- **Milestones & Exclusions:** `1..4` milestones summing to `100%` and `quotedCents`; `>= 2` concrete `outOfScope` items.

## Evidence-First Self-Review Contract
- Show `floorCents`, `riskBufferedCents`, `effectiveHourlyNetCents`, and milestone sum check before writing any price in text.
- Never discount below catalog floor or omit platform fee math on Fiverr.

## Gate Command
```bash
node skills/freelance/deterministic-scope-and-margin-pricing/scripts/gate.mjs --input /tmp/pricing.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/deterministic-scope-and-margin-pricing/references/service-catalog.json
```json
{
  "schemaVersion": "2026-12-18.1",
  "canonicalCurrency": "EUR",
  "targetHourlyEurCents": 6500,
  "riskBufferMultiplier": 1.25,
  "services": {
    "ai_readiness_audit": { "id": "ai_readiness_audit", "name": "AI-Readiness / GEO Audit", "floorCents": 14900, "estHours": 2.0, "tags": ["geo", "ai-readiness", "audit", "llms.txt", "robots.txt", "seo"] },
    "llms_robots": { "id": "llms_robots", "name": "llms.txt + robots.txt Implementation", "floorCents": 12900, "estHours": 1.5, "tags": ["llms.txt", "robots.txt", "geo", "ai-readiness"] },
    "audit_plus_impl": { "id": "audit_plus_impl", "name": "AI-Readiness Audit + Implementation", "floorCents": 39000, "estHours": 4.5, "tags": ["geo", "ai-readiness", "llms.txt", "robots.txt", "schema", "json-ld"] },
    "recheck_addon": { "id": "recheck_addon", "name": "AI-Readiness Re-Check Add-on", "floorCents": 6900, "estHours": 0.75, "addOnOnly": true, "tags": ["geo", "audit", "recheck"] },
    "schema_jsonld": { "id": "schema_jsonld", "name": "Schema / JSON-LD Structured Data", "floorCents": 14900, "estHours": 2.0, "tags": ["schema", "json-ld", "seo", "geo"] },
    "gh_pages_site": { "id": "gh_pages_site", "name": "GitHub Pages Static Site", "floorCents": 34900, "estHours": 4.0, "tags": ["github-pages", "static-site", "html", "ci"] },
    "gh_actions_automation": { "id": "gh_actions_automation", "name": "GitHub Actions Automation", "floorCents": 24900, "estHours": 3.0, "tags": ["github-actions", "ci", "automation", "workflow"] },
    "node_script_cli": { "id": "node_script_cli", "name": "Node.js Script / CLI", "floorCents": 14900, "estHours": 2.0, "tags": ["nodejs", "cli", "script", "automation", "api"] },
    "node_multi_step": { "id": "node_multi_step", "name": "Multi-Step Node.js Pipeline", "floorCents": 29900, "estHours": 3.5, "tags": ["nodejs", "pipeline", "automation", "webhook", "api"] },
    "sheets_apps_script_repair": { "id": "sheets_apps_script_repair", "name": "Google Sheets / Apps Script Repair", "floorCents": 14900, "estHours": 2.0, "tags": ["google-sheets", "apps-script", "repair", "automation"] },
    "apify_public_collection": { "id": "apify_public_collection", "name": "Apify Public-Data Collection", "floorCents": 19900, "estHours": 2.5, "tags": ["apify", "public-data", "etl", "json"] },
    "video_edit_short": { "id": "video_edit_short", "name": "Short-Form Video Editing", "floorCents": 14900, "estHours": 2.0, "tags": ["video", "editing", "shorts", "ffmpeg"] },
    "video_edit_long_short": { "id": "video_edit_long_short", "name": "Long + Short Video Editing Package", "floorCents": 34900, "estHours": 4.5, "tags": ["video", "editing", "youtube", "shorts"] },
    "tech_writing_en_de": { "id": "tech_writing_en_de", "name": "Technical Writing (EN/DE ≤1,200 words + €0.12/word)", "floorCents": 14900, "estHours": 2.0, "maxWordsIncluded": 1200, "extraWordCents": 12, "tags": ["technical-writing", "documentation", "de", "en", "geo", "b2b"] },
    "cloudflare_worker_api": { "id": "cloudflare_worker_api", "name": "Cloudflare Worker / Edge API", "floorCents": 29900, "estHours": 3.5, "tags": ["cloudflare-worker", "api", "webhook", "edge"] },
    "agent_proof_rescue": { "id": "agent_proof_rescue", "name": "Agent-Proof Sheet — Rescue", "floorCents": 29000, "estHours": 3.5, "deliveryDays": 3, "revisionsIncluded": 1, "fiverrUsdCents": 32000, "flagship": true, "tags": ["google-sheets", "apps-script", "agent-guard", "validation", "n8n", "webhook"] },
    "agent_proof_core": { "id": "agent_proof_core", "name": "Agent-Proof Sheet — Core", "floorCents": 69000, "estHours": 8.0, "deliveryDays": 5, "revisionsIncluded": 2, "fiverrUsdCents": 76000, "flagship": true, "tags": ["google-sheets", "apps-script", "agent-guard", "misuse-test", "n8n", "ai-agent"] },
    "agent_proof_back_office": { "id": "agent_proof_back_office", "name": "Agent-Proof Back Office", "floorCents": 129000, "estHours": 15.0, "deliveryDays": 10, "revisionsIncluded": 2, "warrantyDays": 14, "fiverrUsdCents": 142000, "flagship": true, "tags": ["google-sheets", "apps-script", "agent-guard", "back-office", "multi-sheet", "automation"] },
    "agent_proof_extra_sheet": { "id": "agent_proof_extra_sheet", "name": "Agent-Proof Extra Sheet Add-on", "floorCents": 24000, "estHours": 2.5, "addOnOnly": true, "tags": ["google-sheets", "apps-script", "agent-guard"] },
    "agent_proof_retest": { "id": "agent_proof_retest", "name": "Agent-Proof Re-Test After Change", "floorCents": 19000, "estHours": 2.0, "addOnOnly": true, "tags": ["google-sheets", "apps-script", "misuse-test", "qa"] }
  }
}FILE: skills/freelance/deterministic-scope-and-margin-pricing/scripts/gate.mjs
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
}FILE: skills/freelance/deterministic-scope-and-margin-pricing/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['deterministic-scope-and-margin-pricing'];

test('golden pricing payload passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.effectiveHourlyNetCents >= 6500);
  const cli = runGateCli('deterministic-scope-and-margin-pricing', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('deterministic-scope-and-margin-pricing', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('quoting below service floor or below 1.25x risk buffer rejects', () => {
  const low = clone(BASE);
  low.quotedCents = 68500;
  low.milestones = [{ name: 'M1', pct: 100, amountCents: 68500 }];
  const res = evaluate(low, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'BELOW_SERVICE_FLOOR'));
  assert.ok(res.errors.some((e) => e.code === 'BELOW_RISK_BUFFERED_FORMULA'));
});

test('inflated hours pushing effective hourly < €65/hr fails closed', () => {
  const p = clone(BASE);
  p.estimatedHours = 12;
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'EFFECTIVE_HOURLY_BELOW_FLOOR'));
});

test('Fiverr fees are deducted before effective hourly and $150 min + flagship USD mapping enforced', () => {
  const validFiverrCore = {
    serviceId: 'agent_proof_core',
    platform: 'fiverr',
    currency: 'USD',
    estimatedHours: 8,
    requestedHourlyCents: 6500,
    quotedCents: 76000,
    spendCents: 0,
    milestones: [{ name: 'Full Core Fiverr milestone', pct: 100, amountCents: 76000 }],
    outOfScope: ['Voice agent prompts', 'Workspace admin']
  };
  assert.equal(evaluate(validFiverrCore, { now: NOW }).ok, true);

  const tooLowFiverr = clone(validFiverrCore);
  tooLowFiverr.serviceId = 'llms_robots';
  tooLowFiverr.estimatedHours = 1.5;
  tooLowFiverr.quotedCents = 14000;
  tooLowFiverr.milestones = [{ name: 'Full', pct: 100, amountCents: 14000 }];
  assert.ok(evaluate(tooLowFiverr, { now: NOW }).errors.some((e) => e.code === 'FIVERR_BELOW_150_MIN_LISTED'));
});

test('> 4 milestones, pct sum != 100, amount mismatch, or < 2 exclusions fail closed', () => {
  const tooMany = clone(BASE);
  tooMany.milestones = [
    { name: 'M1', pct: 20, amountCents: 13800 },
    { name: 'M2', pct: 20, amountCents: 13800 },
    { name: 'M3', pct: 20, amountCents: 13800 },
    { name: 'M4', pct: 20, amountCents: 13800 },
    { name: 'M5', pct: 20, amountCents: 13800 }
  ];
  assert.ok(evaluate(tooMany, { now: NOW }).errors.some((e) => e.code === 'TOO_MANY_MILESTONES'));

  const badSum = clone(BASE);
  badSum.milestones = [{ name: 'M1', pct: 99, amountCents: 69000 }];
  assert.ok(evaluate(badSum, { now: NOW }).errors.some((e) => e.code === 'MILESTONE_PERCENT_SUM_INVALID'));

  const badAmt = clone(BASE);
  badAmt.milestones[0].amountCents = 34000;
  assert.ok(evaluate(badAmt, { now: NOW }).errors.some((e) => e.code === 'MILESTONE_AMOUNT_SUM_MISMATCH'));

  const fewExcl = clone(BASE);
  fewExcl.outOfScope = ['Only one exclusion'];
  assert.ok(evaluate(fewExcl, { now: NOW }).errors.some((e) => e.code === 'INSUFFICIENT_EXCLUSIONS'));
});

test('tech_writing_en_de enforces €0.12/word over 1,200 words', () => {
  const p = {
    serviceId: 'tech_writing_en_de',
    platform: 'freelancermap',
    currency: 'EUR',
    estimatedHours: 2.5,
    requestedHourlyCents: 6500,
    wordCount: 2200,
    quotedCents: 20000,
    spendCents: 0,
    milestones: [{ name: 'Draft & technical edits', pct: 100, amountCents: 20000 }],
    outOfScope: ['CMS image design', 'Ad campaign setup']
  };
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.equal(res.evidence.effectiveFloorCents, 26900);
  assert.ok(res.errors.some((e) => e.code === 'BELOW_SERVICE_FLOOR'));
});FILE: skills/freelance/platform-and-gig-offer-packaging/SKILL.md
---
name: platform-and-gig-offer-packaging
description: Enforce single-offer plain-text outbound proposal packaging (<= 260 words, <= 3 lines per paragraph, 0 multi-tier dumps, 0 checkout links) and canonical 3-tier inbound Offer Book matrices (1/2/2 revisions, Fiverr >= $150 & $320/$760/$1,420 flagship mapping).
---

# Skill 06 — Platform & Gig Offer Packaging

## Purpose & Trigger
Runs in **both** lanes:
1. **`outbound_proposal` (Stage 6a):** Before sending/queuing any proposal—prevents walls of text (`>3` lines/para), bloated bids (`>260w`), Markdown/HTML clutter, and D05/E01-style multi-tier price dumps or checkout links.
2. **`inbound_offer` (Offer Book / Gig Guard):** Before updating Fiverr gigs, Contra service offers, Hubstaff profiles, or static offer pages (`references/offer-book.json`).

## State Machine
`SCOPED_AND_PRICED` -> `[Mode Dispatch: outbound_proposal | inbound_offer]` -> `[Word / Line / Format Check or 3-Tier Matrix / Revision / Surface Floor Check]` -> `PACKAGED` (or `REJECTED_GATE`).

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
- **Outbound Proposals:** `60 <= words <= 260`; `<= 3` lines per paragraph; plain text (no `**bold**`, headings, or HTML tags); single scoped price (no multi-tier dump or upsell menu); zero checkout links; screening token retained if supplied.
- **Inbound 3-Tier Offer Matrix:** Exactly 3 monotonically escalating tiers (`Rescue/Starter`, `Core/Standard`, `Back Office/Complete`); canonical revision caps **`1` (Tier 1), `2` (Tier 2), `2` (Tier 3)**; `>= 2` exclusions; zero ranking/AI-citation guarantees; Fiverr gigs `>= $150` listed (`$320/$760/$1,420` for `agent_proof_sheet`).

## Evidence-First Self-Review Contract
- Confirm outbound drafts pitch ONE clear offer and NEVER append Stripe checkout links (`buy.stripe.com`).
- Confirm Core inbound offers carry **2 included revisions** aligned across Offer Book and surface copy.

## Gate Command
```bash
node skills/freelance/platform-and-gig-offer-packaging/scripts/gate.mjs --input /tmp/package.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/platform-and-gig-offer-packaging/references/offer-book.json
```json
{
  "schemaVersion": "2026-12-18.1",
  "revisionPolicy": {
    "tier1": 1,
    "tier2": 2,
    "tier3": 2
  },
  "offers": {
    "agent_proof_sheet": {
      "offerId": "agent_proof_sheet",
      "title": "Agent-Proof Sheet",
      "canonicalCurrency": "EUR",
      "tiers": [
        {
          "tier": "rescue",
          "serviceId": "agent_proof_rescue",
          "priceEurCents": 29000,
          "fiverrUsdCents": 32000,
          "deliveryDays": 3,
          "revisionsIncluded": 1,
          "deliverables": [
            "Repair one broken write step",
            "Add write-point validation guard",
            "Run 14-case Agent Misuse Test on copy",
            "Code + test file + per-case report"
          ]
        },
        {
          "tier": "core",
          "serviceId": "agent_proof_core",
          "priceEurCents": 69000,
          "fiverrUsdCents": 76000,
          "deliveryDays": 5,
          "revisionsIncluded": 2,
          "deliverables": [
            "Full write-path guard for 1 Sheet workflow",
            "Idempotency + injection + formula + date checks",
            "14-case Agent Misuse Test suite",
            "Code + test report + handover notes"
          ]
        },
        {
          "tier": "back_office",
          "serviceId": "agent_proof_back_office",
          "priceEurCents": 129000,
          "fiverrUsdCents": 142000,
          "deliveryDays": 10,
          "revisionsIncluded": 2,
          "warrantyDays": 14,
          "deliverables": [
            "Up to 2 Sheets or 5 Apps Script functions",
            "Cross-sheet dedupe + schema guard + audit log",
            "Expanded misuse test suite",
            "Handover runbook + 14-day guard bug warranty"
          ]
        }
      ],
      "outOfScope": [
        "AI voice or chat agent prompt engineering",
        "Google Workspace admin / billing setup",
        "Custom UI design or mobile apps"
      ]
    },
    "ai_readiness_geo": {
      "offerId": "ai_readiness_geo",
      "title": "AI-Readiness & GEO Package",
      "canonicalCurrency": "EUR",
      "tiers": [
        {
          "tier": "starter",
          "serviceId": "llms_robots",
          "priceEurCents": 12900,
          "fiverrUsdCents": 16500,
          "deliveryDays": 2,
          "revisionsIncluded": 1,
          "deliverables": [
            "Verified llms.txt specification",
            "Updated robots.txt crawl policy",
            "Header check summary"
          ]
        },
        {
          "tier": "core",
          "serviceId": "ai_readiness_audit",
          "priceEurCents": 14900,
          "fiverrUsdCents": 19000,
          "deliveryDays": 3,
          "revisionsIncluded": 2,
          "deliverables": [
            "Full technical AI-readiness & GEO audit",
            "Prioritized JSON-LD & crawl fix backlog",
            "Exact code snippets for implementation"
          ]
        },
        {
          "tier": "complete",
          "serviceId": "audit_plus_impl",
          "priceEurCents": 39000,
          "fiverrUsdCents": 49000,
          "deliveryDays": 5,
          "revisionsIncluded": 2,
          "deliverables": [
            "Full AI-readiness audit",
            "Deployed llms.txt, robots.txt & JSON-LD schema",
            "Verification re-check report"
          ]
        }
      ],
      "outOfScope": [
        "Guaranteed search rankings or AI citations",
        "Paid ads or backlink outreach",
        "Brand visual redesign"
      ]
    }
  }
}FILE: skills/freelance/platform-and-gig-offer-packaging/references/platform-profiles.md
# Per-Platform Packaging & Profile Rules

- **Fiverr (`codered_engine`):** Productized 3-tier gigs published by human only. Minimum listed gig price **$150 USD** (nets $120 after 20% fee); Flagship Agent-Proof Sheet mapped **$320 / $760 / $1,420**. Approved inbox replies respect 60-minute cooldown. Display name migration `Alireza -> Codered Engine` logged as Master-only task.
- **freelancermap (`807854`):** Single personalised application via logged-in form (1/d, 3/w, 10/m). Plain text EN/DE, single fixed-scope offer, no Stripe checkout URLs, no ephemeral proof links.
- **Contra:** Official MCP OAuth service listings & proposal drafts (human confirms preview before send). Blocked until Master verifies handle + OAuth scope.
- **Hubstaff Talent (`codered-engine`):** Human-submit queue only (max 1/d). Zero automated submissions.
- **Freelancer (`alirezaarmon`):** Blocked from automated outbound ($20 wallet deposit & ToS §33 + Rule #6 handle violation).
- **Upwork / LinkedIn:** Upwork disabled (`unconfirmed`); LinkedIn owner-UI drafts only (`real-name exception` only if explicitly recorded).FILE: skills/freelance/platform-and-gig-offer-packaging/scripts/gate.mjs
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
}FILE: skills/freelance/platform-and-gig-offer-packaging/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, loadJson, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE_OUTBOUND = pack.skills['platform-and-gig-offer-packaging'];
const OFFER_BOOK = loadJson('platform-and-gig-offer-packaging/references/offer-book.json');

test('golden outbound proposal packaging passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE_OUTBOUND), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  const cli = runGateCli('platform-and-gig-offer-packaging', clone(BASE_OUTBOUND), NOW);
  assert.equal(cli.status, 0);
});

test('golden inbound 3-tier Agent-Proof Sheet Fiverr offer passes cleanly', () => {
  const inbound = {
    mode: 'inbound_offer',
    offerId: 'agent_proof_sheet',
    platform: 'fiverr',
    ...clone(OFFER_BOOK.offers.agent_proof_sheet)
  };
  const res = evaluate(inbound, { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('platform-and-gig-offer-packaging', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('outbound > 260 words or > 3 lines per paragraph fails closed', () => {
  const tooLong = clone(BASE_OUTBOUND);
  tooLong.draftText += ' word'.repeat(200);
  assert.ok(evaluate(tooLong, { now: NOW }).errors.some((e) => e.code === 'PROPOSAL_TOO_LONG'));

  const fourLines = clone(BASE_OUTBOUND);
  fourLines.draftText = 'Line one.\nLine two.\nLine three.\nLine four breaks rule.\n\n' + 'extra word '.repeat(55);
  assert.ok(evaluate(fourLines, { now: NOW }).errors.some((e) => e.code === 'PARAGRAPH_TOO_LONG'));
});

test('outbound multi-tier price dump or Stripe checkout link fails closed', () => {
  const multi = clone(BASE_OUTBOUND);
  multi.draftText = 'Fixed prices: €290 Rescue, €690 Core, €1,290 Back Office. ' + 'detail '.repeat(55);
  assert.ok(evaluate(multi, { now: NOW }).errors.some((e) => e.code === 'MULTI_TIER_DUMP_IN_OUTBOUND'));

  const stripe = clone(BASE_OUTBOUND);
  stripe.draftText += ' https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l';
  assert.ok(evaluate(stripe, { now: NOW }).errors.some((e) => e.code === 'CHECKOUT_LINK_IN_PROPOSAL'));
});

test('outbound markdown bold / HTML formatting fails closed', () => {
  const md = clone(BASE_OUTBOUND);
  md.draftText = '**Bold header** breaks plain text formatting.\n\n' + md.draftText;
  assert.ok(evaluate(md, { now: NOW }).errors.some((e) => e.code === 'DISALLOWED_MARKDOWN_OR_HTML'));
});

test('inbound Fiverr gig < $150 or inconsistent Core revision cap (1 instead of 2) rejects', () => {
  const badRev = {
    mode: 'inbound_offer',
    offerId: 'agent_proof_sheet',
    platform: 'fiverr',
    ...clone(OFFER_BOOK.offers.agent_proof_sheet)
  };
  badRev.tiers[1].revisionsIncluded = 1;
  assert.ok(evaluate(badRev, { now: NOW }).errors.some((e) => e.code === 'INVALID_REVISION_CAP'));

  const badPrice = {
    mode: 'inbound_offer',
    offerId: 'custom_check',
    platform: 'fiverr',
    ...clone(OFFER_BOOK.offers.ai_readiness_geo)
  };
  badPrice.tiers[0].fiverrUsdCents = 12000;
  assert.ok(evaluate(badPrice, { now: NOW }).errors.some((e) => e.code === 'FIVERR_BELOW_150_MIN_LISTED'));
});FILE: skills/freelance/first-two-line-diagnostic-hook/SKILL.md
---
name: first-two-line-diagnostic-hook
description: Enforce <= 220-character proposal opening hooks (first two non-empty lines) with zero generic greetings/filler and at least one concrete brief-anchored diagnosis, tradeoff, or outcome metric.
---

# Skill 07 — First Two-Line Diagnostic Hook

## Purpose & Trigger
Runs at **Stage 6b** on every outbound proposal draft before final packaging and compliance screening. Prevents throat-clearing openings (`"Hi Evan, I saw your job post..."`, `"Sehr geehrte Damen und Herren..."`) that waste preview snippets on Fiverr, Freelancer, freelancermap, Contra, and email.

## State Machine
`PACKAGED` -> `[Extract First 2 Non-Empty Lines]` -> `[<= 220 Char Check]` -> `[0 Greetings / 0 Filler / 0 Slop]` -> `[Brief Anchor & Diagnostic Signal Check]` -> `HOOK_VERIFIED`.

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
- **Length:** First 2 non-empty lines combined **≤ 220 characters**.
- **Zero Greetings / Zero Filler:** `0` generic salutations (`Hi`, `Hello`, `Dear`, `Hallo`, `Sehr geehrte...`), `0` job-post announcements (`I saw your job post`, `I'm excited to apply`), `0` AI slop clichés.
- **Brief Anchor + Diagnosis:** Must match **≥ 1** concrete token from `briefAnchors` AND express a concrete failure mode, tradeoff, or verified outcome metric.

## Evidence-First Self-Review Contract
- Paste the exact extracted 2-line hook and character count; if `> 220` chars or containing filler, rewrite from the root bottleneck first.

## Gate Command
```bash
node skills/freelance/first-two-line-diagnostic-hook/scripts/gate.mjs --input /tmp/hook.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/first-two-line-diagnostic-hook/scripts/gate.mjs
```javascript
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanSlop } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { extractOpeningHook, normalizeText } from '../../lib/text.mjs';

export const SKILL_NAME = 'first-two-line-diagnostic-hook';

const GENERIC_OPENER_PATTERNS = [
  /^(?:hi|hello|hey|dear|greetings|good\s+(?:morning|afternoon|evening)|hallo|guten\s+(?:tag|morgen|abend)|sehr\s+geehrte\w*)\b/i,
  /\b(?:i\s+saw\s+your|i\s+read\s+your|i\s+noticed\s+your|i\s+came\s+across\s+your)\s+(?:\S+\s+){0,3}(?:job|post|posting|ad|listing|project)\b/i,
  /\bi(?:'m|\s+am)\s+(?:excited|thrilled|happy|writing)\s+to\s+(?:apply|bid|reach\s+out)\b/i,
  /\bas\s+a\s+(?:senior|seasoned|experienced|dedicated)\b/i,
  /\bhiermit\s+bewerbe\s+ich\s+mich\b/i,
  /\bich\s+habe\s+ihre\s+ausschreibung\s+gelesen\b/i
];

const DIAGNOSTIC_SIGNALS = [
  /\b(?:duplicate|retry|retries|rejects?|refuses?|fails?|breaks?|corrupts?|missing|invalid|latency|timeout|leaks?|blocks?|prevents?|stops?|without|lacks?|before|instead|tradeoff|doppelt|fehlerhaft|ablehnt|verhindert|bricht|ohne)\b/i,
  /\b\d+(?:\.\d+)?(?:%|ms|s|x|\s+rows?|\s+tests?|\s+cases?)\b/i,
  /->/
];

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['language', 'draftText'], errors);
  if (!Array.isArray(payload.briefAnchors) || payload.briefAnchors.length === 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'briefAnchors must be a non-empty array.', 'briefAnchors');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  const hook = extractOpeningHook(payload.draftText || '');
  if (!hook.hookText) {
    addError(errors, 'HOOK_EMPTY', 'Draft contains no opening hook lines.', 'draftText');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (hook.charCount > 220) {
    addError(errors, 'HOOK_TOO_LONG', `Opening hook is ${hook.charCount} chars (max 220).`, `${hook.charCount}>220`);
  }

  for (const rx of GENERIC_OPENER_PATTERNS) {
    const m = hook.hookText.match(rx);
    if (m) {
      addError(errors, 'HOOK_GENERIC_FILLER', 'Opening hook contains generic greeting or job-post filler.', m[0]);
    }
  }

  const slopHits = scanSlop(hook.hookText);
  if (slopHits.length > 0) {
    addError(errors, 'AI_SLOP_PHRASE_DETECTED', 'Opening hook contains banned AI-slop phrase.', slopHits.join(', '));
  }

  const lowerHook = normalizeText(hook.hookText).toLowerCase();
  const anchorMatches = payload.briefAnchors
    .map((a) => String(a).trim())
    .filter((a) => a.length >= 2 && lowerHook.includes(a.toLowerCase()));

  if (anchorMatches.length === 0) {
    addError(errors, 'HOOK_NO_BRIEF_ANCHOR', 'Opening hook references zero briefAnchors.', hook.hookText);
  }

  const hasDiagnosticSignal = DIAGNOSTIC_SIGNALS.some((rx) => rx.test(hook.hookText)) || anchorMatches.length >= 2;
  if (!hasDiagnosticSignal) {
    addError(errors, 'HOOK_NOT_DIAGNOSTIC', 'Opening hook lacks a concrete diagnosis, tradeoff, or outcome metric.', hook.hookText);
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    hookText: hook.hookText,
    hookCharCount: hook.charCount,
    hookLineCount: hook.lineCount,
    anchorMatches
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}FILE: skills/freelance/first-two-line-diagnostic-hook/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['first-two-line-diagnostic-hook'];

test('golden 2-line diagnostic hook passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.ok(res.evidence.hookCharCount <= 220);
  const cli = runGateCli('first-two-line-diagnostic-hook', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('first-two-line-diagnostic-hook', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('opening > 220 characters fails with HOOK_TOO_LONG', () => {
  const p = clone(BASE);
  p.draftText = 'A'.repeat(120) + '\n' + 'B'.repeat(105) + ' n8n Google Sheets duplicate';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'HOOK_TOO_LONG'));
});

test('generic greetings ("Hi Evan," / "I saw your job post") fail with HOOK_GENERIC_FILLER', () => {
  const g1 = clone(BASE);
  g1.draftText = 'Hi Evan,\nI saw your STL Sites job post for n8n Google Sheets duplicate handling.';
  const res = evaluate(g1, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'HOOK_GENERIC_FILLER'));

  const g2 = clone(BASE);
  g2.draftText = 'Sehr geehrte Damen und Herren,\nhiermit bewerbe ich mich für Google Sheets n8n.';
  assert.ok(evaluate(g2, { now: NOW }).errors.some((e) => e.code === 'HOOK_GENERIC_FILLER'));
});

test('hook missing brief anchors or diagnostic tradeoff rejects', () => {
  const noAnchor = clone(BASE);
  noAnchor.draftText = 'We build reliable software systems that scale cleanly.\nLet us discuss your project goals.';
  const res = evaluate(noAnchor, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'HOOK_NO_BRIEF_ANCHOR'));
  assert.ok(res.errors.some((e) => e.code === 'HOOK_NOT_DIAGNOSTIC'));
});

test('boundary hook exactly 220 chars passes while 221 chars fails', () => {
  const exact220 = 'n8n Google Sheets retries break on bad dates: ' + 'x'.repeat(220 - 'n8n Google Sheets retries break on bad dates: '.length);
  const pPass = clone(BASE);
  pPass.draftText = exact220 + '\n\nClosing line.';
  assert.equal(evaluate(pPass, { now: NOW }).ok, true);

  const pFail = clone(BASE);
  pFail.draftText = exact220 + 'y\n\nClosing line.';
  assert.ok(evaluate(pFail, { now: NOW }).errors.some((e) => e.code === 'HOOK_TOO_LONG'));
});FILE: skills/freelance/micro-deliverable-or-spec-sketch/SKILL.md
---
name: micro-deliverable-or-spec-sketch
description: Require a 3-5 bullet architectural blueprint or <= 15-line code/schema snippet for jobs or quotes >= €1,000 ($1,000) within <= 260 proposal words, with zero placeholders or unprompted multi-tier dumps.
---

# Skill 08 — Micro-Deliverable or Spec Sketch

## Purpose & Trigger
Runs at **Stage 6c** on every outbound proposal. For scopes or budgets **≥ €1,000 ($1,000)** (e.g., Agent-Proof Back Office €1,290), enforces concrete upfront engineering proof via a compact 3–5 step blueprint or ≤15-line snippet while keeping total proposal length ≤ 260 words.

## State Machine
`HOOK_VERIFIED` -> `[Check >= €1,000 / $1,000 Threshold]` -> `[Validate 3-5 Bullet Blueprint or <= 15-Line Snippet]` -> `[Word Budget <= 260 & 0 Placeholders]` -> `SKETCH_VERIFIED`.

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
- **Mandatory Threshold:** Required whenever `max(quotedCents, jobBudgetCents) >= 100000` (`€1,000` / `$1,000`).
- **Blueprint Bounds:** `3 <= bullets <= 5` concrete implementation steps (each ≥ 15 chars), OR
- **Snippet Bounds:** Fenced code/schema block `1 <= lines <= 15`.
- **Total Word Budget:** Full proposal **`<= 260` words**.
- **Zero Placeholders / Multi-Tier Dumps:** `0` `TODO`/`TBD`/`...` placeholders; `0` multi-tier upsell menus.

## Evidence-First Self-Review Contract
- Confirm any `>= €1,000` proposal contains an actionable 3–5 bullet blueprint or ≤15-line snippet specific to the client's stack, leaving total words ≤260.

## Gate Command
```bash
node skills/freelance/micro-deliverable-or-spec-sketch/scripts/gate.mjs --input /tmp/sketch.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/micro-deliverable-or-spec-sketch/scripts/gate.mjs
```javascript
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PRICING_CONSTANTS } from '../../lib/catalog.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { extractSketchOrBlueprint, normalizeText, wordCount } from '../../lib/text.mjs';

export const SKILL_NAME = 'micro-deliverable-or-spec-sketch';

const PLACEHOLDER_REGEX = /\b(?:TODO|TBD|FIXME)\b|\/\/\s*\.\.\.|#\s*\.\.\./i;

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['draftText'], errors);
  if (typeof payload.quotedCents !== 'number' || !Number.isFinite(payload.quotedCents) || payload.quotedCents < 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Missing valid numeric quotedCents.', 'quotedCents');
  }

  const draft = normalizeText(payload.draftText || '');
  const words = wordCount(draft);
  if (words > 260) {
    addError(errors, 'PROPOSAL_TOO_LONG', `Total proposal words ${words} exceeds 260-word limit.`, String(words));
  }

  const budgetCents = typeof payload.jobBudgetCents === 'number' && Number.isFinite(payload.jobBudgetCents)
    ? payload.jobBudgetCents
    : 0;
  const maxCents = Math.max(Number(payload.quotedCents) || 0, budgetCents);
  const required = maxCents >= PRICING_CONSTANTS.MICRO_DELIVERABLE_THRESHOLD_CENTS;

  const sketch = extractSketchOrBlueprint(draft);
  if (required) {
    if (sketch.kind === 'none') {
      addError(errors, 'MISSING_MICRO_DELIVERABLE', 'Scopes/budgets >= €1,000 ($1,000) require a 3-5 bullet blueprint or <= 15-line snippet.', `${maxCents}`);
    } else if (sketch.kind === 'fenced_snippet') {
      if (sketch.lineCount < 1 || sketch.lineCount > 15) {
        addError(errors, 'SNIPPET_EXCEEDS_15_LINES', `Snippet has ${sketch.lineCount} lines (must be 1..15).`, String(sketch.lineCount));
      }
    } else if (sketch.kind === 'blueprint_bullets') {
      if (sketch.bulletCount < 3 || sketch.bulletCount > 5) {
        addError(errors, 'BLUEPRINT_BULLET_COUNT_INVALID', `Blueprint has ${sketch.bulletCount} bullets (must be 3..5).`, String(sketch.bulletCount));
      }
      for (const b of sketch.lines) {
        if (b.length < 18) {
          addError(errors, 'VAGUE_BLUEPRINT_BULLET', 'Each blueprint step must be concrete (>= 18 chars).', b);
        }
      }
    }
  } else if (sketch.kind === 'fenced_snippet' && sketch.lineCount > 15) {
    addError(errors, 'SNIPPET_EXCEEDS_15_LINES', `Snippet has ${sketch.lineCount} lines (max 15).`, String(sketch.lineCount));
  }

  const ph = draft.match(PLACEHOLDER_REGEX);
  if (ph) {
    addError(errors, 'PLACEHOLDER_IN_MICRO_DELIVERABLE', 'Micro-deliverable/draft must not contain TODO/TBD/... placeholders.', ph[0]);
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    required,
    maxCents,
    sketchKind: sketch.kind,
    sketchLineCount: sketch.lineCount,
    totalWords: words
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}FILE: skills/freelance/micro-deliverable-or-spec-sketch/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['micro-deliverable-or-spec-sketch'];

test('golden >= €1,000 proposal with 4-bullet blueprint passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.evidence.required, true);
  assert.equal(res.evidence.sketchKind, 'blueprint_bullets');
  const cli = runGateCli('micro-deliverable-or-spec-sketch', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('micro-deliverable-or-spec-sketch', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('quote >= €1,000 without blueprint or snippet fails with MISSING_MICRO_DELIVERABLE', () => {
  const p = clone(BASE);
  p.draftText = 'Unchecked n8n writes create duplicates. We will fix your Google Sheets script for €1,290 in 10 days. Which tab breaks first?';
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'MISSING_MICRO_DELIVERABLE'));
});

test('snippet > 15 lines fails with SNIPPET_EXCEEDS_15_LINES', () => {
  const p = clone(BASE);
  const codeLines = Array.from({ length: 16 }, (_, i) => `const check${i} = validateRow(input);`).join('\n');
  p.draftText = `Guard snippet:\n\`\`\`js\n${codeLines}\n\`\`\`\nWhich tab writes first?`;
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'SNIPPET_EXCEEDS_15_LINES'));
});

test('6-bullet blueprint fails BLUEPRINT_BULLET_COUNT_INVALID and > 260 words fails PROPOSAL_TOO_LONG', () => {
  const p = clone(BASE);
  p.draftText = [
    'Blueprint:',
    '1. Validate ISO dates cleanly in guard.',
    '2. Deduplicate event keys in memory index.',
    '3. Reject leading formula prefixes cleanly.',
    '4. Log rejected rows into audit sheet.',
    '5. Execute 14 misuse checks on staging copy.',
    '6. Export markdown runbook for operators.'
  ].join('\n');
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'BLUEPRINT_BULLET_COUNT_INVALID'));

  const long = clone(BASE);
  long.draftText += ' extra'.repeat(180);
  assert.ok(evaluate(long, { now: NOW }).errors.some((e) => e.code === 'PROPOSAL_TOO_LONG'));
});

test('TODO placeholder inside micro-deliverable rejects cleanly', () => {
  const p = clone(BASE);
  p.draftText = p.draftText.replace('auditLog tab records', 'TODO: auditLog tab records');
  assert.ok(evaluate(p, { now: NOW }).errors.some((e) => e.code === 'PLACEHOLDER_IN_MICRO_DELIVERABLE'));
});

test('sub-€1,000 proposal (< 100000 cents) does not require mandatory sketch', () => {
  const p = {
    mode: 'outbound_proposal',
    quotedCents: 69000,
    jobBudgetCents: 80000,
    draftText: 'n8n retries duplicate Google Sheets rows without idempotency keys.\nWe add Apps Script validation + 14 misuse tests for €690. Which n8n node writes to the Sheet?'
  };
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, true);
  assert.equal(res.evidence.required, false);
});FILE: skills/freelance/qualifying-question-craft/SKILL.md
---
name: qualifying-question-craft
description: Require 1 to 2 sharp non-yes/no technical or scope-fork closing questions at the end of every outbound proposal and forbid call-booking closers ("hop on a call", Calendly, Zoom requests).
---

# Skill 09 — Qualifying Question Craft

## Purpose & Trigger
Runs at **Stage 6d** as the final copy-craft check before `compliance-and-tos-guardrail`. Ensures every proposal ends with 1–2 concrete technical or scope questions that surface true buyer constraints without begging for calls or dropping lazy yes/no pleasantries.

## State Machine
`SKETCH_VERIFIED` -> `[Scan Call Closers]` -> `[Extract Trailing Questions]` -> `[Count 1..2 Check]` -> `[Non-Yes/No Technical Fork Check]` -> `QUESTIONS_VERIFIED`.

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
- **Count:** `1 <= questions.length <= 2` questions.
- **Position:** Questions must appear in the closing half (trailing 45% of text).
- **Non-Yes/No Craft:** Must open with an interrogative (`Which`, `What`, `How`, `Where`, `Welch*`, `Wie`, `Was`) OR present a concrete architectural `X or Y` / `X oder Y` alternative fork.
- **Zero Call Closers:** Reject `"hop on a call"`, `"quick call"`, `"Calendly"`, `"schedule a Zoom"`, `"Telefonat vereinbaren"`, etc.

## Evidence-First Self-Review Contract
- Confirm each closing question resolves a real scoping fork (write path, data volume, credential model, schema version)—never `"Does this work for you?"`.

## Gate Command
```bash
node skills/freelance/qualifying-question-craft/scripts/gate.mjs --input /tmp/questions.json --now 2026-12-18T02:00:00Z --pretty code Codedownloadcontent_copyexpand_more### FILE: skills/freelance/qualifying-question-craft/scripts/gate.mjs
```javascript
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
    const pos = draft.lastIndexOf(q);
    const inClosingHalf = pos >= Math.floor(draft.length * 0.5);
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
}FILE: skills/freelance/qualifying-question-craft/evals/adversarial.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, loadGoldenPack, runGateCli } from '../../lib/fixtures.mjs';
import { evaluate } from '../scripts/gate.mjs';

const pack = loadGoldenPack();
const NOW = pack.nowIso;
const BASE = pack.skills['qualifying-question-craft'];

test('golden closing qualifying question passes via evaluate and CLI', () => {
  const res = evaluate(clone(BASE), { now: NOW });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.evidence.questionCount, 1);
  const cli = runGateCli('qualifying-question-craft', clone(BASE), NOW);
  assert.equal(cli.status, 0);
});

test('missing fields fail closed via CLI', () => {
  const cli = runGateCli('qualifying-question-craft', {}, NOW);
  assert.equal(cli.status, 1);
  assert.equal(cli.result.ok, false);
});

test('hop on a call / Calendly closer triggers CALL_CLOSER_FORBIDDEN', () => {
  const p = clone(BASE);
  p.draftText = p.draftText.replace(/Which n8n.*\?/, 'Can we hop on a quick call via Calendly tomorrow?');
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'CALL_CLOSER_FORBIDDEN'));
  assert.ok(res.errors.some((e) => e.code === 'YES_NO_OR_CALL_CLOSER_FORBIDDEN'));
});

test('0 questions or 3 questions fails QUESTION_COUNT_INVALID', () => {
  const zero = clone(BASE);
  zero.draftText = zero.draftText.replace(/\?/, '.');
  assert.ok(evaluate(zero, { now: NOW }).errors.some((e) => e.code === 'QUESTION_COUNT_INVALID'));

  const three = clone(BASE);
  three.draftText += ' How many tabs exist? Which schema triggers validation?';
  assert.ok(evaluate(three, { now: NOW }).errors.some((e) => e.code === 'QUESTION_COUNT_INVALID'));
});

test('yes/no question without alternative fork fails YES_NO_OR_CALL_CLOSER_FORBIDDEN', () => {
  const p = clone(BASE);
  p.draftText = p.draftText.replace(/Which n8n.*\?/, 'Are you interested in moving forward?');
  const res = evaluate(p, { now: NOW });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'YES_NO_OR_CALL_CLOSER_FORBIDDEN'));
});

test('German open technical question passes cleanly', () => {
  const p = {
    language: 'de',
    draftText: 'Ihre n8n-Automatisierung schreibt Rechnungszeilen ungeprüft in Google Sheets.\n\nFestpreis: €690 Core Agent-Proof Sheet.\n\nWelche zwei Tabellenblätter erhalten die meisten automatisierten Schreibzugriffe, und erfolgt der Aufruf per Webhook oder direkter Sheets-API?'
  };
  assert.equal(evaluate(p, { now: NOW }).ok, true);
});Continuation Instruction for PART 4 OF 4When Buffy / the executor is ready for the final batch, send this exact prompt:Continue with PART 4 OF 4. Output Skills 10–13 (compliance-and-tos-guardrail, reply-triage-and-scope-defense, follow-up-cadence, pipeline-and-contract-tracker) with complete SKILL.md, references/*, scripts/gate.mjs, and evals/adversarial.test.mjs, plus complete ### EXECUTOR STEPS, ### VERIFY, and ### MASTER-ONLY, keeping 100% alignment with Parts 1–3.