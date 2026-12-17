#!/usr/bin/env node
/**
 * Skill 1 — offer-positioning-and-proof-index.
 * One sharp position, three priced tiers on the thirteen-service catalog,
 * five account-platform profiles with codered names, and a proof index whose
 * every entry carries a live URL, a concrete metric and a verification date.
 */
import { fail, iso, result, runGate } from '../../lib/gate.mjs';
import { ACCOUNT_PLATFORMS, BRAND_NAMES, PLATFORM_ALLOW_REAL_NAME_DISPLAY, SERVICE_FLOORS } from '../../lib/catalog.mjs';
import { complianceErrors } from '../../lib/compliance.mjs';
import { slopHits } from '../../lib/text.mjs';

const SKILL = 'offer-positioning-and-proof-index';
const UNSTABLE_PROOF_HOSTS = /pomf2\.lain\.la|file\.io|0x0\.st|transfer\.sh|gofile\.io|mega\.nz|drive\.google\.com|wetransfer\.com|dropbox\.com\/s\//i;
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

runGate(SKILL, (pack) => check(pack));

function check(pack) {
  const errors = [];
  const book = pack.offerBook || {};
  const positioning = book.positioning || {};
  errors.push(...complianceErrors(pack, { phase: 'offer' }));

  // Position
  const textFields = ['statement', 'targetClient', 'outcome', 'differentiator'];
  for (const f of textFields) {
    const v = String(positioning[f] || '');
    if (v.length < 20) errors.push(fail('OFFER_POSITION_MISSING', `positioning.${f} must be at least 20 characters`));
    if (v.length > 400) errors.push(fail('OFFER_POSITION_TOO_LONG', `positioning.${f} is longer than 400 characters`));
    const slop = slopHits(v);
    if (slop.length) errors.push(fail('OFFER_SLOP', `positioning.${f} contains slop: ${slop.join(', ')}`, { hits: slop }));
    if (/\b(?:guarantee[ds]?|100%|#1|world'?s best|millions|thousands of clients|instant results)\b/i.test(v)) {
      errors.push(fail('OFFER_UNVERIFIABLE_CLAIM', `positioning.${f} contains an unverifiable claim`));
    }
  }

  // Proof index
  const proofIndex = Array.isArray(book.proofIndex) ? book.proofIndex : [];
  if (proofIndex.length < 1 || proofIndex.length > 20) errors.push(fail('PROOF_INDEX_SIZE', 'proofIndex must hold 1 to 20 entries'));
  const proofIds = new Set();
  const proofUrls = new Set();
  for (const [i, p] of proofIndex.entries()) {
    const id = String(p?.id || '');
    if (!/^P[0-9A-Z_-]+$/i.test(id)) errors.push(fail('PROOF_ID_INVALID', `proofIndex[${i}].id "${id}" must look like P01`));
    if (proofIds.has(id)) errors.push(fail('PROOF_ID_DUPLICATE', `duplicate proof id ${id}`));
    proofIds.add(id);
    if (String(p?.title || '').length < 5) errors.push(fail('PROOF_TITLE_MISSING', `${id}: title is too short`));
    let urlOk = false;
    try {
      const u = new URL(String(p?.url || ''));
      urlOk = u.protocol === 'https:';
      const clean = String(p?.url || '').replace(/\/+$/, '');
      if (proofUrls.has(clean)) errors.push(fail('PROOF_URL_DUPLICATE', `duplicate proof url ${clean}`));
      proofUrls.add(clean);
      if (UNSTABLE_PROOF_HOSTS.test(u.hostname)) {
        errors.push(fail('PROOF_HOST_UNSTABLE', `${id}: ${u.hostname} is a temporary or drive host; use an owned stable URL`, { host: u.hostname }));
      }
    } catch {
      urlOk = false;
    }
    if (!urlOk) errors.push(fail('PROOF_URL_INVALID', `${id}: proof url must be https`));
    const claim = String(p?.claim || '');
    if (claim.length < 15) errors.push(fail('PROOF_CLAIM_MISSING', `${id}: claim is too short`));
    if (!/\d/.test(claim)) errors.push(fail('PROOF_CLAIM_NO_METRIC', `${id}: claim needs at least one concrete number or metric`));
    if (!iso(p?.verifiedAt)) errors.push(fail('PROOF_UNVERIFIED', `${id}: verifiedAt ISO date is required`));
    if (!Array.isArray(p?.tags) || p.tags.length < 1) errors.push(fail('PROOF_TAGS_MISSING', `${id}: at least one tag is required`));
  }
  if (!proofIds.has(String(positioning.primaryProofId || ''))) {
    errors.push(fail('OFFER_PRIMARY_PROOF_MISSING', 'positioning.primaryProofId must exist in proofIndex'));
  }

  // Three tiers with floors
  const tiers = Array.isArray(book.tiers) ? book.tiers : [];
  if (tiers.length !== 3) errors.push(fail('OFFER_TIER_COUNT', 'offerBook.tiers must have exactly 3 tiers'));
  const tierIds = new Set();
  let prevPrice = 0;
  for (const t of tiers) {
    const id = String(t?.id || '');
    if (!id) errors.push(fail('OFFER_TIER_ID_MISSING', 'every tier needs an id'));
    if (tierIds.has(id)) errors.push(fail('OFFER_TIER_ID_DUPLICATE', `duplicate tier id ${id}`));
    tierIds.add(id);
    if (String(t?.name || '').length < 2) errors.push(fail('OFFER_TIER_NAME_MISSING', `${id}: name is required`));
    if (t?.kind && t.kind !== 'service') errors.push(fail('RULE_NO_PRODUCT_SELLING', `${id}: kind ${t.kind} is not a service`));
    const floor = SERVICE_FLOORS[t?.serviceId];
    if (!floor) errors.push(fail('OFFER_SERVICE_UNKNOWN', `${id}: serviceId "${t?.serviceId}" is not in the service catalog`));
    const price = Number(t?.priceEur);
    if (!Number.isFinite(price) || price <= 0) errors.push(fail('OFFER_TIER_PRICE', `${id}: priceEur must be a positive number`));
    else {
      if (floor && price < floor) errors.push(fail('OFFER_BELOW_FLOOR', `${id}: €${price} is below the €${floor} service floor`));
      if (price < prevPrice) errors.push(fail('OFFER_TIER_ORDER', `${id}: tier prices must not decrease`));
      prevPrice = price;
    }
    const days = Number(t?.deliveryDays);
    if (!Number.isInteger(days) || days < 1 || days > 30) errors.push(fail('OFFER_TIER_DAYS', `${id}: deliveryDays must be an integer from 1 to 30`));
    const rev = Number(t?.revisions);
    if (!Number.isInteger(rev) || rev < 0 || rev > 3) errors.push(fail('OFFER_TIER_REVISIONS', `${id}: revisions must be 0 to 3`));
    const best = String(t?.bestFor || '');
    if (best.length < 10) errors.push(fail('OFFER_TIER_BEST_FOR', `${id}: bestFor must say who the tier is for`));
    const slop = slopHits(best);
    if (slop.length) errors.push(fail('OFFER_SLOP', `${id}: bestFor contains slop: ${slop.join(', ')}`, { hits: slop }));
  }

  // Five account-platform profiles
  const profiles = Array.isArray(book.profiles) ? book.profiles : [];
  const seenPlatforms = new Set();
  for (const p of profiles) {
    const platform = String(p?.platform || '');
    if (!ACCOUNT_PLATFORMS.includes(platform)) {
      errors.push(fail('PROFILE_PLATFORM_UNKNOWN', `profile platform "${platform}" is not one of the five account platforms`));
      continue;
    }
    if (seenPlatforms.has(platform)) errors.push(fail('PROFILE_PLATFORM_DUPLICATE', `duplicate profile for ${platform}`));
    seenPlatforms.add(platform);
    const exceptionAllowed = PLATFORM_ALLOW_REAL_NAME_DISPLAY.includes(platform) && p?.exceptionApplied === true;
    const handle = String(p?.handle || '');
    const display = norm(p?.displayName);
    if (!handle) errors.push(fail('PROFILE_HANDLE_MISSING', `${platform}: handle is required`));
    else if (!/^codered/i.test(handle) && !exceptionAllowed) {
      errors.push(fail('PROFILE_NOT_CODERED', `${platform}: handle "${handle}" is not a codered username`));
    }
    if (!display) errors.push(fail('PROFILE_DISPLAY_MISSING', `${platform}: displayName is required`));
    else if (!BRAND_NAMES.includes(display) && !exceptionAllowed) {
      errors.push(fail('PROFILE_NOT_CODERED', `${platform}: displayName "${p.displayName}" is not a codered name`));
    }
    if ((p?.realNameUsed === true || p?.masterRealNameUsed === true) && !exceptionAllowed) {
      errors.push(fail('RULE_REAL_NAME', `${platform}: real name is not allowed on this public profile`));
    }
    const headline = String(p?.headline || '');
    if (headline.length < 25 || headline.length > 90) {
      errors.push(fail('PROFILE_HEADLINE_LENGTH', `${platform}: headline must be 25 to 90 characters`));
    }
    const slop = slopHits(headline);
    if (slop.length) errors.push(fail('OFFER_SLOP', `${platform}: headline contains slop: ${slop.join(', ')}`, { hits: slop }));
    if (!['live', 'prepared', 'master_required', 'blocked'].includes(p?.publishState)) {
      errors.push(fail('PROFILE_STATE_INVALID', `${platform}: publishState is invalid`));
    }
  }
  for (const platform of ACCOUNT_PLATFORMS) {
    if (!seenPlatforms.has(platform)) errors.push(fail('PROFILE_MISSING', `missing profile for account platform ${platform}`));
  }

  return result(SKILL, errors, {
    positionFields: textFields.filter((f) => String(positioning[f] || '').length >= 20).length,
    proofs: proofIndex.length,
    tiers: tiers.map((t) => ({ id: t.id, priceEur: t.priceEur })),
    profiles: profiles.map((p) => ({ platform: p.platform, state: p.publishState })),
  });
}
