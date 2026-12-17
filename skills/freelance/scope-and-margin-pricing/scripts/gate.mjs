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
    costFloor = hours * rate * 1 + risk;
  }
