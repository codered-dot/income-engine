#!/usr/bin/env node
/**
 * Skill 2 — scope-and-margin-pricing.
 * No guessed number. Price = hours × target rate × (1 + risk buffer), plus a
 * floor check, a platform-fee check, one to four milestones that sum to 100%
 * and at least two explicit out-of-scope items.
 */
import { fail, result, runGate } from '../../lib/gate.mjs';
import { SERVICE_FLOORS } from '../../lib/catalog.mjs';
import { complianceErrors } from '../../lib/compliance.mjs';

const SKILL = 'scope-and-margin-pricing';
const MIN_TARGET_RATE = 50;
const MIN_EFFECTIVE_HOURLY = 65;

runGate(SKILL, (pack) => check(pack));

function check(pack) {
  const errors = [];
  const p = pack.pricing || {};
  const book = pack.offerBook || {};
  errors.push(...complianceErrors(pack, { phase: 'proposal' }));

  const floor = SERVICE_FLOORS[p.serviceId];
  if (!floor) errors.push(fail('PRICING_SERVICE_UNKNOWN', `serviceId "${p.serviceId}" is not in the service catalog`));
  const number = (key, min, max = Infinity) => {
    const v = Number(p[key]);
    if (!Number.isFinite(v)) {
      errors.push(fail('PRICING_FIELD_MISSING', `pricing.${key} must be a number`));
      return null;
    }
    if (v < min || v > max) errors.push(fail('PRICING_FIELD_RANGE', `pricing.${key}=${v} is outside ${min}..${max}`));
    return v;
  };

  const hours = number('hours', 0.5, 500);
  const rate = number('targetRateEur', MIN_TARGET_RATE, 500);
  const risk = number('riskBuffer', 0, 0.6);
  const price = number('priceEur', 1, 1000000);
  const floorEur = number('floorEur', 1, 1000000);
  const fee = number('platformFeePct', 0, 50);

  if (floor && floorEur !== null && floorEur < floor) {
    errors.push(fail('PRICING_FLOOR_TOO_LOW', `floorEur €${floorEur} is below the €${floor} service floor`));
  }
  let costFloor = null;
  let netEur = null;
  let effectiveHourly = null;
  if (hours !== null && rate !== null && risk !== null) {
    costFloor = hours * rate * (1 + risk);
    if (price !== null && price < costFloor) {
      errors.push(fail('PRICING_BELOW_COST', `price €${price} is below the computed cost floor €${costFloor.toFixed(2)}`, { costFloor }));
    }
  }
  if (price !== null && fee !== null) {
    netEur = price * (1 - fee / 100);
    if (floorEur !== null && netEur < floorEur) {
      errors.push(fail('PRICING_NET_BELOW_FLOOR', `net €${netEur.toFixed(2)} after fee is below floor €${floorEur}`));
    }
    if (hours) {
      effectiveHourly = netEur / hours;
      if (effectiveHourly < MIN_EFFECTIVE_HOURLY) {
        errors.push(fail('PRICING_EFFECTIVE_HOURLY_LOW', `effective hourly €${effectiveHourly.toFixed(2)} is below the €${MIN_EFFECTIVE_HOURLY} studio floor`, { effectiveHourly }));
      }
    }
  }

  // Tie the quote to the tier book.
  if (Array.isArray(book.tiers) && book.tiers.length) {
    const tier = book.tiers.find((t) => t.id === p.tierId);
    if (!tier) errors.push(fail('PRICING_TIER_UNKNOWN', `tierId "${p.tierId}" is not in offerBook.tiers`));
    else {
      if (tier.priceEur !== price) errors.push(fail('PRICING_TIER_MISMATCH', `priceEur €${price} does not match tier ${tier.id} at €${tier.priceEur}`));
      if (tier.serviceId !== p.serviceId) errors.push(fail('PRICING_SERVICE_MISMATCH', `serviceId ${p.serviceId} does not match tier serviceId ${tier.serviceId}`));
    }
  }

  // Add-ons
  const addons = Array.isArray(p.addons) ? p.addons : [];
  for (const [i, a] of addons.entries()) {
    if (String(a?.name || '').length < 3) errors.push(fail('PRICING_ADDON_NAME', `addons[${i}] needs a name`));
    if (!(Number(a?.priceEur) > 0)) errors.push(fail('PRICING_ADDON_PRICE', `addons[${i}].priceEur must be positive`));
    if (!(Number(a?.hours) > 0)) errors.push(fail('PRICING_ADDON_HOURS', `addons[${i}].hours must be positive`));
  }

  // Milestones: 1 to 4, shares sum to 100
  const milestones = Array.isArray(p.milestones) ? p.milestones : [];
  if (milestones.length < 1 || milestones.length > 4) errors.push(fail('PRICING_MILESTONE_COUNT', 'milestones must contain 1 to 4 items'));
  let shareSum = 0;
  for (const [i, m] of milestones.entries()) {
    if (String(m?.name || '').length < 3) errors.push(fail('PRICING_MILESTONE_NAME', `milestones[${i}] needs a name`));
    const s = Number(m?.sharePct);
    if (!Number.isFinite(s) || s <= 0 || s > 100) errors.push(fail('PRICING_MILESTONE_SHARE', `milestones[${i}].sharePct must be 1..100`));
    else shareSum += s;
  }
  if (milestones.length && Math.abs(shareSum - 100) > 0.01) {
    errors.push(fail('PRICING_MILESTONE_SUM', `milestone shares sum to ${shareSum}, not 100`));
  }

  // Out of scope: at least two items
  const out = Array.isArray(p.outOfScope) ? p.outOfScope.map((s) => String(s || '').trim()).filter(Boolean) : [];
  if (out.length < 2) errors.push(fail('PRICING_OUT_OF_SCOPE', 'outOfScope needs at least 2 explicit items'));

  return result(SKILL, errors, {
    serviceId: p.serviceId,
    hours,
    targetRateEur: rate,
    riskBuffer: risk,
    priceEur: price,
    costFloor: costFloor === null ? null : Number(costFloor.toFixed(2)),
    netEur: netEur === null ? null : Number(netEur.toFixed(2)),
    effectiveHourlyEur: effectiveHourly === null ? null : Number(effectiveHourly.toFixed(2)),
    milestones: milestones.length,
    outOfScope: out.length,
  });
}
