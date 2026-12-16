import { SERVICES } from '../config/services.mjs';
import { FX_TO_EUR, FX_NOTE } from '../config/platforms.mjs';
import { detectLanguage } from './scorer.mjs';

export { FX_NOTE };

// Stage 7: quote in the listing's own currency.
export const PLATFORM_CURRENCIES = Object.freeze({
  peopleperhour: 'GBP',
  peopleperhour_public: 'GBP',
  freelancermap: 'EUR',
  freelancer: 'USD',
  freelancer_rss: 'USD'
});

export function convertToEur(amount, currency) {
  if (amount == null) return null;
  const rate = FX_TO_EUR[currency];
  if (!rate) throw Object.assign(new Error(`unsupported currency: ${currency}`), { code: 'unsupported_currency' });
  return Math.round(amount * rate * 1e6) / 1e6;
}

export function formatMoney(amount, currency = 'EUR') {
  if (currency === 'USD') return `$${amount} USD`;
  if (currency === 'GBP') return `£${amount} GBP`;
  if (currency === 'EUR') return `€${amount} EUR`;
  return `${amount} ${currency}`;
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

export function currencyForJob(job, service) {
  const platform = String(job.platform || job.source || '').toLowerCase();
  const language = job.language || detectLanguage(job);
  if (platform === 'peopleperhour' || platform === 'peopleperhour_public' || platform.includes('peopleperhour')) return 'GBP';
  if (platform === 'freelancermap' || platform.includes('freelancermap')) return 'EUR';
  if (language === 'de') return 'EUR';
  if (platform === 'freelancer' || platform === 'freelancer_rss' || platform.includes('freelancer')) return 'USD';
  const budgetCurrency = String(job.budget?.currency || '').toUpperCase();
  if (['EUR', 'USD', 'GBP'].includes(budgetCurrency)) return budgetCurrency;
  return 'EUR';
}

// Round converted foreign-currency quotes up to a human multiple of five.
// EUR and USD are fixed at 1:1, so their tier prices already end in 9 or 5.
export function roundHuman(amount, currency) {
  if (currency === 'EUR' || currency === 'USD') return amount;
  return Math.ceil(amount / 5) * 5;
}

function quoteTier(tier, displayCurrency) {
  const rate = FX_TO_EUR[displayCurrency];
  const rawLocal = tier.price / rate;
  const amountLocal = roundHuman(Math.round(rawLocal * 100) / 100, displayCurrency);
  const amountEur = Math.round(convertToEur(amountLocal, displayCurrency) * 100) / 100;
  return { amountLocal, amountEur };
}

export function priceJob(job, serviceId) {
  const service = typeof serviceId === 'string' ? SERVICES[serviceId] : serviceId;
  if (!service) return { refused: true, reason: 'unknown_service', display: '—' };
  const tiers = Array.isArray(service.tiers) ? service.tiers : [];
  if (!tiers.length) return { refused: true, reason: 'no_tiers', display: '—' };
  if (job.budgetUnconfirmed) {
    return { refused: true, reason: 'budget_not_confirmed', floor: service.floor, deliveryDays: service.deliveryDays, display: '—' };
  }
  const text = `${job.title || ''} ${job.description || ''} ${(job.skills || []).join(' ')}`;
  const matchedAddons = (service.addons || []).filter((a) => a.patterns.some((p) => p.test(text)));
  const displayCurrency = currencyForJob(job, service);
  const b = job.budget || {};
  const notes = [];
  let budgetKnown = false;
  let budgetMaxEur = null;
  let budgetMaxLocal = null;

  if (b.currency && !FX_TO_EUR[b.currency]) {
    return {
      refused: true, reason: 'unsupported_currency', currency: b.currency, floor: service.floor,
      currency: b.currency, display: '—'
    };
  }
  if (b.currency && b.max != null) {
    budgetKnown = true;
    const hours = b.basis === 'hourly' ? service.estimatedHours : 1;
    budgetMaxLocal = Math.round(Number(b.max) * hours * 100) / 100;
    budgetMaxEur = Math.round(convertToEur(b.max, b.currency) * hours * 100) / 100;
    if (budgetMaxEur < service.floor) {
      return {
        refused: true, reason: 'below_floor', floor: service.floor, budgetMaxEur,
        deliveryDays: service.deliveryDays, display: `— (floor €${service.floor}; budget max €${budgetMaxEur})`
      };
    }
  } else {
    notes.push('budget_not_stated');
  }

  const quotes = tiers.map((tier) => ({ tier, ...quoteTier(tier, displayCurrency) }));
  let chosen = quotes[0];
  if (!budgetKnown) {
    // Without a stated budget, use the middle package only when the brief has
    // clear consulting or ongoing scope; small one-off briefs stay at the floor.
    const language = job.language || detectLanguage(job);
    const largerScope = language === 'de' && /\b(strateg|beratung|consult|betreuung|monatlich|langfristig|reporting|monitoring|automatis|integration|mehrere|komplex|umfassend|ongoing|long-term|monthly|retainer)\w*/i.test(text);
    chosen = largerScope && quotes[1] ? quotes[1] : quotes[0];
    if (chosen !== quotes[0]) notes.push('budget_not_stated_scope_middle');
  } else {
    const fit = (row) => row.tier.price <= budgetMaxEur
      && (b.currency === displayCurrency ? row.amountLocal <= budgetMaxLocal + 1e-9 : row.amountEur <= budgetMaxEur + 1e-9);
    const fitting = quotes.filter(fit);
    if (!fitting.length) {
      // A stated budget can still fail after rounding up a foreign currency quote.
      return {
        refused: true, reason: 'below_floor', floor: service.floor, budgetMaxEur,
        deliveryDays: service.deliveryDays, display: `— (floor €${service.floor}; budget max €${budgetMaxEur})`
      };
    }
    chosen = fitting[fitting.length - 1];
    if (chosen.tier.id !== quotes[quotes.length - 1].tier.id) notes.push('tier_limited_by_budget');
  }

  const tier = chosen.tier;
  const tierIndex = tiers.findIndex((t) => t.id === tier.id);
  const nextTier = tierIndex >= 0 && tierIndex < tiers.length - 1 ? tiers[tierIndex + 1] : null;
  const deliveryDays = tier.deliveryDays;
  return {
    refused: false,
    amountEur: chosen.amountEur,
    amountLocal: chosen.amountLocal,
    amountUsd: chosen.amountEur,
    currency: displayCurrency,
    displayCurrency,
    displayAmount: chosen.amountLocal,
    formatted: formatMoney(chosen.amountLocal, displayCurrency),
    tier: tier.id,
    tierName: tier.name,
    tierNameDe: tier.nameDe,
    nextTierName: nextTier ? nextTier.name : 'Retainer package',
    tierPriceEur: tier.price,
    tierScopeAddonEn: tier.scopeAddonEn || '',
    tierScopeAddonDe: tier.scopeAddonDe || '',
    upsellEn: tier.upsellEn,
    upsellDe: tier.upsellDe,
    upsell: tier.upsellEn,
    floor: service.floor,
    addons: matchedAddons.map((a) => ({ id: a.id, label: a.label })),
    deliveryDays,
    deliveryLabel: deliveryLabel(deliveryDays),
    budgetKnown,
    budgetMaxEur,
    budgetMaxLocal,
    budgetOk: budgetKnown ? chosen.tier.price <= budgetMaxEur : null,
    notes
  };
}
