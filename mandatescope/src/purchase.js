import { canonicalBytes } from './canonical.js';
import { sha256b64u } from './crypto.js';
import { CURRENCY_RE, HOST_RE, isIsoDate } from './mandate.js';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function hashPurchase(purchase) {
  return 'sha256:' + sha256b64u(canonicalBytes(purchase));
}

function hasItemIdentifier(item) {
  return ['sku', 'gtin', 'name'].some((key) => typeof item[key] === 'string' && item[key].trim().length > 0);
}

// Validate a purchase record. Items are optional, but when present they must
// add up to amount exactly (qty * unit_amount across every line).
export function validatePurchase(purchase) {
  const errors = [];
  const err = (code, message) => errors.push({ code, message });

  if (!isPlainObject(purchase)) {
    err('PURCHASE_MALFORMED', 'Purchase must be a JSON object.');
    return { valid: false, errors };
  }
  if (typeof purchase.purchase_id !== 'string' || purchase.purchase_id.trim().length === 0) {
    err('PURCHASE_MALFORMED', 'purchase_id must be a non-empty string.');
  }
  if (!isPlainObject(purchase.merchant) || typeof purchase.merchant.host !== 'string' || !HOST_RE.test(purchase.merchant.host)) {
    err('PURCHASE_MALFORMED', 'merchant.host must be a bare lowercase hostname.');
  } else {
    const host = purchase.merchant.host;
    if (host.startsWith('*.') || host.includes('/') || host.includes(':')) {
      err('PURCHASE_MALFORMED', 'merchant.host must be a bare lowercase hostname without scheme, port or wildcard.');
    }
  }
  if (purchase.merchant?.name !== undefined && (typeof purchase.merchant.name !== 'string' || purchase.merchant.name.length === 0)) {
    err('PURCHASE_MALFORMED', 'merchant.name must be a non-empty string when present.');
  }
  if (typeof purchase.currency !== 'string' || !CURRENCY_RE.test(purchase.currency)) {
    err('PURCHASE_MALFORMED', 'currency must be a three-letter uppercase ISO 4217 code.');
  }
  if (!Number.isSafeInteger(purchase.amount) || purchase.amount <= 0) {
    err('PURCHASE_MALFORMED', 'amount must be a positive integer in minor units.');
  }
  if (!isIsoDate(purchase.created_at)) {
    err('PURCHASE_MALFORMED', 'created_at must be an ISO date string.');
  }

  if (purchase.agent !== undefined) {
    if (!isPlainObject(purchase.agent) || typeof purchase.agent.id !== 'string' || purchase.agent.id.length === 0) {
      err('PURCHASE_MALFORMED', 'agent.id must be a non-empty string when agent is present.');
    }
    if (purchase.agent?.operator !== undefined && (typeof purchase.agent.operator !== 'string' || purchase.agent.operator.length === 0)) {
      err('PURCHASE_MALFORMED', 'agent.operator must be a non-empty string when present.');
    }
  }

  if (purchase.items !== undefined) {
    if (!Array.isArray(purchase.items) || purchase.items.length === 0) {
      err('PURCHASE_MALFORMED', 'items must be a non-empty array when present.');
    } else {
      let sum = 0;
      let linesOk = true;
      purchase.items.forEach((item, index) => {
        const before = errors.length;
        if (!isPlainObject(item)) {
          err('PURCHASE_MALFORMED', `items[${index}] must be an object.`);
        } else {
          if (!hasItemIdentifier(item)) err('PURCHASE_MALFORMED', `items[${index}] needs sku, gtin or name.`);
          if (!Number.isSafeInteger(item.qty) || item.qty < 1) err('PURCHASE_MALFORMED', `items[${index}].qty must be an integer of at least 1.`);
          if (!Number.isSafeInteger(item.unit_amount) || item.unit_amount < 0) err('PURCHASE_MALFORMED', `items[${index}].unit_amount must be a non-negative integer.`);
          if (item.category !== undefined && (typeof item.category !== 'string' || item.category.length === 0)) {
            err('PURCHASE_MALFORMED', `items[${index}].category must be a non-empty string when present.`);
          }
          for (const key of ['sku', 'gtin', 'name']) {
            if (item[key] !== undefined && (typeof item[key] !== 'string' || item[key].trim().length === 0)) {
              err('PURCHASE_MALFORMED', `items[${index}].${key} must be a non-empty string when present.`);
            }
          }
        }
        if (errors.length > before) {
          linesOk = false;
          return;
        }
        const line = item.qty * item.unit_amount;
        if (!Number.isSafeInteger(line)) {
          err('PURCHASE_MALFORMED', `items[${index}] line total is outside the safe integer range.`);
          linesOk = false;
          return;
        }
        sum += line;
      });
      if (linesOk && errors.length === 0 && !Number.isSafeInteger(sum)) {
        err('PURCHASE_MALFORMED', 'Item totals are outside the safe integer range.');
        linesOk = false;
      }
      if (linesOk && errors.length === 0 && Number.isSafeInteger(purchase.amount) && sum !== purchase.amount) {
        err('PURCHASE_TOTAL_MISMATCH', `Items add up to ${sum}, but amount is ${purchase.amount}.`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
