import { verifyEnvelope } from './envelope.js';
import {
  DEFAULT_CLOCK_SKEW_SECONDS,
  hashClaims,
  verifyMandateToken,
} from './mandate.js';
import { hashPurchase, validatePurchase } from './purchase.js';
import { APPROVAL_TYP, RECEIPT_TYP, checkApproval } from './evidence.js';
import { POLICY_VERSION, rulesForCode } from './citations.js';
import { keyIdFromPublicJwk } from './crypto.js';

// Host matching for merchant allow/deny patterns:
//   "shop.example"    matches shop.example and any subdomain of shop.example
//   "*.example.com"   matches subdomains of example.com, not example.com itself
// Matching is on lowercase host labels. Lookalikes never match.
export function hostMatches(pattern, host) {
  if (typeof pattern !== 'string' || typeof host !== 'string') return false;
  const p = pattern.toLowerCase().replace(/\.$/, '');
  const h = host.toLowerCase().replace(/\.$/, '');
  if (p.startsWith('*.')) {
    const base = p.slice(2);
    return h.endsWith('.' + base) && h.length > base.length + 1;
  }
  return h === p || h.endsWith('.' + p);
}

function normalizeName(value) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function itemMatches(entry, item) {
  if (entry.sku !== undefined) {
    return typeof item.sku === 'string' && item.sku.toLowerCase() === entry.sku.toLowerCase();
  }
  if (entry.gtin !== undefined) {
    return typeof item.gtin === 'string' && item.gtin === entry.gtin;
  }
  if (entry.name !== undefined) {
    return typeof item.name === 'string' && normalizeName(item.name) === normalizeName(entry.name);
  }
  return false;
}

// Evaluate one purchase against one signed mandate. No model is called, no
// network is used: same inputs and the same `now` give the same verdict.
export function evaluatePurchase({
  mandateJws,
  purchase,
  approvalJws,
  agentReceiptJws,
  priorAuthorized = [],
  now = new Date().toISOString(),
  clockSkewSeconds = DEFAULT_CLOCK_SKEW_SECONDS,
} = {}) {
  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) throw new Error('now must be an ISO date string.');
  const nowMs = Date.parse(now);
  const findings = [];
  const checks = [];
  const add = (code, severity, message) => {
    findings.push({ code, severity, message, rules: rulesForCode(code) });
  };
  const mark = (id, ok, detail) => {
    const entry = { id, ok: Boolean(ok) };
    if (detail !== undefined) entry.detail = detail;
    checks.push(entry);
  };

  const priorIsArray = priorAuthorized === undefined || Array.isArray(priorAuthorized);
  const prior = Array.isArray(priorAuthorized) ? priorAuthorized : [];
  const M = verifyMandateToken(mandateJws, { now, clockSkewSeconds });
  const mValid = M.valid;
  const claims = M.claims;
  for (const error of M.errors) add(error.code, 'hard', error.message);
  mark('mandate.valid', mValid, mValid ? `signed by ${M.kid}` : M.errors.map((error) => error.code).join(', '));
  if (!priorIsArray) {
    add('PRIOR_AUTHORIZED_MALFORMED', 'integrity', 'prior_authorized must be an array of charges.');
    mark('prior.structure', false, 'prior_authorized must be an array');
  }

  const P = validatePurchase(purchase);
  for (const error of P.errors) add(error.code, 'integrity', error.message);
  mark('purchase.structure', P.valid, P.valid ? 'ok' : P.errors.map((error) => error.code).join(', '));
  const purchaseOk = P.valid;

  let purchaseHash = null;
  if (purchase && typeof purchase === 'object' && !Array.isArray(purchase)) {
    try {
      purchaseHash = hashPurchase(purchase);
    } catch {
      purchaseHash = null;
    }
  }

  let approval = { required: false, present: false, valid: null };
  let cap = null;
  let limitFindings = 0;
  let spentBefore = null;
  const txnBefore = prior.length;

  if (mValid) {
    // Evidence: optional agent receipt.
    if (agentReceiptJws !== undefined && agentReceiptJws !== null && agentReceiptJws !== '') {
      let problem = null;
      if (typeof agentReceiptJws !== 'string') {
        problem = 'The agent receipt must be a compact signed string.';
      } else {
        const env = verifyEnvelope(agentReceiptJws, { expectedTyp: RECEIPT_TYP });
        if (!env.valid) {
          problem = `Agent receipt rejected (${env.error}).`;
        } else if (!purchaseOk) {
          problem = 'Purchase is not valid; receipt binding was not checked.';
        } else {
          const r = env.payload;
          if (r.v !== 'ms/1' || r.typ !== 'receipt') problem = 'Receipt payload must have v "ms/1" and typ "receipt".';
          else if (r.mandate_id !== claims.id || r.mandate_hash !== M.mandate_hash) problem = 'Receipt does not bind this mandate.';
          else if (r.purchase_hash !== purchaseHash) problem = 'Receipt does not bind this purchase.';
          else if (!r.agent || r.agent.id !== claims.agent.id || r.agent.operator !== claims.agent.operator) {
            problem = 'Receipt agent identity does not match the mandate.';
          } else if (!r.agent.key) {
            problem = 'Receipt has no agent key.';
          } else if (claims.agent.key && keyIdFromPublicJwk(claims.agent.key) !== env.kid) {
            problem = 'Receipt key differs from the agent key pinned in the mandate.';
          }
        }
      }
      if (problem) add('AGENT_RECEIPT_INVALID', 'integrity', problem);
      mark('evidence.agent_receipt', !problem, problem ?? 'verified');
    } else {
      mark('evidence.agent_receipt', true, 'not supplied (optional)');
    }
  }

  if (mValid && purchaseOk) {
    const amount = purchase.amount;
    const currency = purchase.currency;

    // Currency.
    const currencyOk = currency === claims.currency;
    if (!currencyOk) add('CURRENCY_MISMATCH', 'hard', `Purchase currency ${currency} differs from mandate currency ${claims.currency}.`);
    mark('scope.currency', currencyOk);

    // Agent identity, when the purchase names one.
    let agentOk = true;
    if (purchase.agent) {
      agentOk = purchase.agent.id === claims.agent.id
        && (purchase.agent.operator === undefined || purchase.agent.operator === claims.agent.operator);
      if (!agentOk) add('AGENT_MISMATCH', 'hard', 'The purchase names a different agent or operator than the mandate.');
    }
    mark('scope.agent', agentOk, purchase.agent ? 'compared' : 'not named in purchase');

    // Merchant: deny wins over allow.
    const denyPatterns = Array.isArray(claims.merchant.deny) ? claims.merchant.deny : [];
    const denied = denyPatterns.some((pattern) => hostMatches(pattern, purchase.merchant.host));
    const allowed = claims.merchant.allow.some((pattern) => hostMatches(pattern, purchase.merchant.host));
    if (denied) add('MERCHANT_DENIED', 'hard', `Merchant ${purchase.merchant.host} matches a deny rule.`);
    else if (!allowed) add('MERCHANT_NOT_ALLOWED', 'hard', `Merchant ${purchase.merchant.host} is not in the mandate allow list.`);
    mark('scope.merchant', !denied && allowed, purchase.merchant.host);

    // Categories.
    let categoriesOk = true;
    const catAllow = (claims.categories?.allow ?? []).map((c) => c.toLowerCase());
    const catDeny = (claims.categories?.deny ?? []).map((c) => c.toLowerCase());
    if (catAllow.length > 0 || catDeny.length > 0) {
      const items = Array.isArray(purchase.items) ? purchase.items : [];
      if (catAllow.length > 0 && items.length === 0) {
        categoriesOk = false;
        add('ITEMS_MISSING', 'hard', 'The mandate limits categories, but the purchase has no item lines.');
      }
      for (const item of items) {
        const category = typeof item.category === 'string' ? item.category.toLowerCase() : null;
        if (!category) {
          if (catAllow.length > 0) {
            categoriesOk = false;
            add('ITEM_CATEGORY_MISSING', 'hard', `Item ${item.sku ?? item.name ?? '?'} has no category.`);
          }
          continue;
        }
        if (catDeny.includes(category)) {
          categoriesOk = false;
          add('CATEGORY_DENIED', 'hard', `Category ${category} is denied by the mandate.`);
        } else if (catAllow.length > 0 && !catAllow.includes(category)) {
          categoriesOk = false;
          add('CATEGORY_NOT_ALLOWED', 'hard', `Category ${category} is not in the mandate allow list.`);
        }
      }
    }
    mark('scope.categories', categoriesOk);

    // Items allow list.
    let itemsOk = true;
    const itemAllow = claims.items?.allow ?? [];
    if (itemAllow.length > 0) {
      const requireMatch = claims.items?.require_match !== false;
      const items = Array.isArray(purchase.items) ? purchase.items : [];
      if (items.length === 0) {
        itemsOk = false;
        add('ITEMS_MISSING', 'hard', 'The mandate limits items, but the purchase has no item lines.');
      } else {
        const usedQty = new Map();
        for (const item of items) {
          let found = -1;
          for (let index = 0; index < itemAllow.length; index += 1) {
            if (itemMatches(itemAllow[index], item)) {
              found = index;
              break;
            }
          }
          if (found === -1) {
            if (requireMatch) {
              itemsOk = false;
              add('ITEM_NOT_ALLOWED', 'hard', `Item ${item.sku ?? item.name ?? item.gtin ?? '?'} is not in the mandate item list.`);
            }
            continue;
          }
          const entry = itemAllow[found];
          const totalQty = (usedQty.get(found) ?? 0) + item.qty;
          usedQty.set(found, totalQty);
          if (entry.max_qty !== undefined && totalQty > entry.max_qty) {
            itemsOk = false;
            add('ITEM_QTY_EXCEEDS', 'hard', `Item ${item.sku ?? item.name ?? '?'} quantity ${totalQty} exceeds allowed ${entry.max_qty}.`);
          }
          if (entry.max_unit_amount !== undefined && item.unit_amount > entry.max_unit_amount) {
            itemsOk = false;
            add('ITEM_UNIT_AMOUNT_EXCEEDS', 'hard', `Item ${item.sku ?? item.name ?? '?'} unit amount ${item.unit_amount} exceeds allowed ${entry.max_unit_amount}.`);
          }
        }
      }
    }
    mark('scope.items', itemsOk, itemAllow.length ? 'allow list applied' : 'no item list');

    // Prior spend and duplicate protection.
    let priorOk = priorIsArray;
    let priorSum = 0;
    for (let index = 0; index < prior.length; index += 1) {
      const entry = prior[index];
      const good = entry
        && typeof entry === 'object'
        && Number.isSafeInteger(entry.amount)
        && entry.amount > 0
        && typeof entry.currency === 'string';
      if (!good || entry.currency !== claims.currency) {
        priorOk = false;
        add('PRIOR_AUTHORIZED_MALFORMED', 'integrity', `prior_authorized[${index}] is not a valid charge in ${claims.currency}.`);
        break;
      }
      priorSum += entry.amount;
      if (!Number.isSafeInteger(priorSum)) {
        priorOk = false;
        add('PRIOR_AUTHORIZED_MALFORMED', 'integrity', 'The prior_authorized total is outside the safe integer range.');
        break;
      }
    }
    if (priorOk) {
      const duplicate = prior.some((entry) => typeof entry.purchase_id === 'string' && entry.purchase_id === purchase.purchase_id);
      if (duplicate) add('DUPLICATE_PURCHASE', 'hard', `Purchase ${purchase.purchase_id} is already in the prior authorized ledger.`);
      mark('prior.duplicate', !duplicate);
      spentBefore = priorSum;
      const maxTxns = claims.one_time === true ? 1 : claims.max_transactions;
      if (maxTxns !== undefined && txnBefore + 1 > maxTxns) {
        add('TXN_COUNT_EXCEEDED', 'hard', `This would be transaction ${txnBefore + 1}, above max_transactions ${maxTxns}.`);
      }
      const perTxn = claims.max_amount_per_txn;
      const remaining = claims.max_amount_total !== undefined
        ? Math.max(0, claims.max_amount_total - spentBefore)
        : Number.MAX_SAFE_INTEGER;
      cap = Math.min(perTxn, remaining);
      if (amount > perTxn) {
        limitFindings += 1;
        add('AMOUNT_EXCEEDS_PER_TXN', 'limit', `Amount ${amount} exceeds max_amount_per_txn ${perTxn}.`);
      }
      if (amount > remaining) {
        limitFindings += 1;
        add('AMOUNT_EXCEEDS_TOTAL', 'limit', `Amount ${amount} exceeds the remaining total ${remaining} (spent ${spentBefore} of ${claims.max_amount_total}).`);
      }
    }
    mark('scope.limits', limitFindings === 0 && priorOk, cap === null ? 'not evaluated' : `cap ${cap}`);

    // Human approval threshold.
    const approvalRequired = claims.requires_human_approval === true
      || (claims.approval_over_amount !== undefined && amount > claims.approval_over_amount);
    const hasApprovalInput = approvalJws !== undefined && approvalJws !== null && approvalJws !== '';
    approval = { required: approvalRequired, present: hasApprovalInput, valid: null };
    if (approvalRequired) {
      if (!hasApprovalInput) {
        add('HUMAN_APPROVAL_REQUIRED', 'approval', `A human approval is required for this amount; no approval token was supplied.`);
        approval.valid = false;
        mark('approval.threshold', false, 'approval required and absent');
      } else {
        const checked = checkApproval({
          approvalJws,
          claims,
          mandateHash: M.mandate_hash,
          purchaseHash,
          purchaseCreatedAt: purchase.created_at,
          clockSkewSeconds,
        });
        if (checked.valid) {
          approval.valid = true;
          mark('approval.threshold', true, `approved for purchase ${purchase.purchase_id}`);
        } else {
          approval.valid = false;
          for (const error of checked.errors) add(error.code, 'approval', error.message);
          mark('approval.threshold', false, checked.errors.map((error) => error.code).join(', '));
        }
      }
    } else {
      mark('approval.threshold', true, hasApprovalInput ? 'not required; supplied approval ignored' : 'not required');
    }
  }

  const amount = Number.isSafeInteger(purchase?.amount) ? purchase.amount : null;
  const currency = typeof claims?.currency === 'string' ? claims.currency : (typeof purchase?.currency === 'string' ? purchase.currency : null);
  const integrity = findings.some((finding) => finding.severity === 'integrity');
  const hard = findings.some((finding) => finding.severity === 'hard');

  let decision;
  let authorized_amount;
  let excess_amount;
  if (integrity) {
    decision = 'INSUFFICIENT_EVIDENCE';
    authorized_amount = null;
    excess_amount = null;
  } else if (!mValid || hard) {
    decision = 'OUTSIDE_MANDATE';
    authorized_amount = 0;
    excess_amount = amount;
  } else if (approval.required && approval.valid !== true) {
    decision = 'HUMAN_APPROVAL_REQUIRED';
    authorized_amount = 0;
    excess_amount = amount;
  } else if (limitFindings > 0 && cap !== null && cap < amount) {
    if (cap > 0) {
      decision = 'PARTIAL_EXCESS';
      authorized_amount = cap;
      excess_amount = amount - cap;
    } else {
      decision = 'OUTSIDE_MANDATE';
      authorized_amount = 0;
      excess_amount = amount;
    }
  } else {
    decision = 'WITHIN_MANDATE';
    authorized_amount = amount;
    excess_amount = 0;
  }

  const rulesCited = [...new Set(findings.flatMap((finding) => finding.rules))].sort();
  const approvalState = {
    required: approval.required,
    present: approval.present,
    valid: approval.valid,
  };

  return {
    v: 'ms/1',
    kind: 'scope_evaluation',
    policy_version: POLICY_VERSION,
    evaluated_at: new Date(nowMs).toISOString(),
    mandate_id: claims?.id ?? null,
    mandate_hash: M.mandate_hash ?? null,
    purchase_id: typeof purchase?.purchase_id === 'string' ? purchase.purchase_id : null,
    purchase_hash: purchaseHash,
    decision,
    authorized_amount,
    excess_amount,
    currency,
    approval: approvalState,
    usage: {
      spent_before: spentBefore,
      spent_after: spentBefore === null || amount === null || !Number.isSafeInteger(spentBefore + amount) ? null : spentBefore + amount,
      txn_count_before: txnBefore,
      max_transactions: claims?.one_time === true ? 1 : (claims?.max_transactions ?? null),
      max_amount_per_txn: claims?.max_amount_per_txn ?? null,
      max_amount_total: claims?.max_amount_total ?? null,
    },
    checks,
    findings,
    rules_cited: rulesCited,
  };
}
