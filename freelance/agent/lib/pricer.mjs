import { SERVICES } from '../config/services.mjs';
import { FX_TO_EUR, FX_NOTE } from '../config/platforms.mjs';

export { FX_NOTE };

export function convertToEur(amount, currency) {
  if (amount == null) return null;
  const rate = FX_TO_EUR[currency];
  if (!rate) throw Object.assign(new Error(`unsupported currency: ${currency}`), { code: 'unsupported_currency' });
  return Math.round(amount * rate * 1e6) / 1e6;
}

export function formatMoney(amount, currency = 'EUR') {
  return currency === 'USD' ? `$${amount} USD` : `€${amount} EUR`;
}

export function deliveryLabel(days) {
  return days <= 1 ? '24 hours' : `${days} days`;
}

export function applyDiscount(amount, pct, floor) {
  if (!(pct >= 0) || pct > 100) throw new Error('discount must be 0-100');
  const next = Math.round(amount * (1 - pct / 100));
  if (next < floor) return { allowed: false, reason: 'below_floor', amount: next, floor };
  return { allowed: true, amount: next, floor };
}

export function priceJob(job, serviceId) {
  const service = typeof serviceId === 'string' ? SERVICES[serviceId] : serviceId;
  if (!service) return { refused: true, reason: 'unknown_service', display: '—' };
  if (job.budgetUnconfirmed) return { refused: true, reason: 'budget_not_confirmed', floor: service.floor, deliveryDays: service.deliveryDays, display: '—' };
  const text = `${job.title || ''} ${job.description || ''} ${(job.skills || []).join(' ')}`;
  const addons = (service.addons || []).filter((a) => a.patterns.some((p) => p.test(text)));
  const extraDays = addons.reduce((sum, a) => sum + (a.extraDays || 0), 0);
  const deliveryDays = service.deliveryDays + extraDays;
  let amount = service.floor + addons.reduce((sum, a) => sum + a.amount, 0);
  const notes = [];
  const b = job.budget || {};
  let budgetKnown = false;
  let budgetMaxEur = null;

  if (b.currency && !FX_TO_EUR[b.currency]) {
    return { refused: true, reason: 'unsupported_currency', currency: b.currency, floor: service.floor, display: '—' };
  }
  if (b.currency && b.max != null) {
    budgetKnown = true;
    const hours = b.basis === 'hourly' ? service.estimatedHours : 1;
    budgetMaxEur = Math.round(convertToEur(b.max, b.currency) * hours * 100) / 100;
    if (budgetMaxEur < service.floor) {
      return {
        refused: true, reason: 'below_floor', floor: service.floor, budgetMaxEur,
        deliveryDays, display: `— (floor €${service.floor}; budget max €${budgetMaxEur})`
      };
    }
    if (amount > budgetMaxEur) {
      notes.push('scope_reduced_to_floor');
      amount = service.floor;
    }
  } else {
    notes.push('budget_not_stated');
  }

  const displayCurrency = b.currency === 'USD' ? 'USD' : 'EUR';
  return {
    refused: false,
    amountEur: amount,
    amountUsd: amount,
    currency: 'EUR',
    displayCurrency,
    displayAmount: amount,
    formatted: formatMoney(amount, displayCurrency),
    floor: service.floor,
    addons: addons.map((a) => ({ id: a.id, label: a.label, amount: a.amount })),
    deliveryDays,
    deliveryLabel: deliveryLabel(deliveryDays),
    budgetKnown,
    budgetMaxEur,
    budgetOk: budgetKnown ? amount <= budgetMaxEur : null,
    notes
  };
}
