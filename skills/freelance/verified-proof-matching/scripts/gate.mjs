import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PROOF_INDEX, getProofItem } from '../../lib/catalog.mjs';
import { scanBrandIdentity, scanLinks } from '../../lib/compliance.mjs';
import { addError, makeResult, requireFields, resolveNowMs, runGateMain } from '../../lib/gate.mjs';
import { normalizeText } from '../../lib/text.mjs';

export const SKILL_NAME = 'verified-proof-matching';

const METRIC_CLAIM_PATTERNS = [
  /\b\d+(?:[.,]\d+)?\s*\/\s*100\b/gi,
  /\b\d+\s+passing\s+tests\b/gi,
  /\b\d+\s+(?:enterprise\s+)?clients?\b/gi,
  /\b\d+\s+years?\s+(?:of\s+)?experience\b/gi,
  /\b\d+\s+raw\s+rows\s*->\s*\d+\s+clean\s+rows\b/gi
];

export function evaluate(payload, opts = {}) {
  const errors = [];
  const { nowIso } = resolveNowMs(opts.now, errors);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'Payload must be an object.', 'payload');
    return makeResult(SKILL_NAME, errors, {});
  }

  requireFields(payload, ['language', 'platform', 'draftText'], errors);
  if (!Array.isArray(payload.selectedProofIds) || payload.selectedProofIds.length < 1 || payload.selectedProofIds.length > 2) {
    addError(errors, 'PROOF_COUNT_OUT_OF_RANGE', 'selectedProofIds must contain 1 or 2 proof IDs.', JSON.stringify(payload.selectedProofIds ?? null));
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }
  if (!Array.isArray(payload.briefTags) || payload.briefTags.length === 0) {
    addError(errors, 'MISSING_REQUIRED_FIELD', 'briefTags must be a non-empty array.', 'briefTags');
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  const normalizedBriefTags = payload.briefTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  const items = [];
  for (const id of payload.selectedProofIds) {
    const item = getProofItem(id);
    if (!item) {
      addError(errors, 'UNKNOWN_PROOF_ID', `Proof ID "${id}" does not exist in proof-index.json.`, String(id));
    } else {
      items.push(item);
    }
  }
  if (items.length === 0) {
    return makeResult(SKILL_NAME, errors, { evaluatedAt: nowIso });
  }

  if (items.length === 1 && items[0].standaloneAllowed === false) {
    addError(errors, 'ROOT_URL_NOT_STANDALONE_PROOF', `Proof item "${items[0].id}" cannot be used standalone without a vertical proof artifact.`, items[0].url);
  }

  const lang = String(payload.language || '').toLowerCase();
  for (const item of items) {
    if (!item.languages.includes(lang)) {
      addError(errors, 'PROOF_LANGUAGE_MISMATCH', `Proof "${item.id}" does not verify support for language "${lang}".`, item.id);
    }
  }

  let bestTagMatch = 0;
  for (const item of items) {
    const itemTags = new Set(item.tags.map((t) => t.toLowerCase()));
    const matches = normalizedBriefTags.filter((t) => itemTags.has(t)).length;
    const score = Number((matches / normalizedBriefTags.length).toFixed(4));
    if (score > bestTagMatch) bestTagMatch = score;
  }
  if (bestTagMatch < 0.8) {
    addError(errors, 'PROOF_TAG_MATCH_TOO_LOW', `Best proof tag match (${bestTagMatch}) is below 0.80 bar.`, String(bestTagMatch));
  }

  const draft = normalizeText(payload.draftText || '');
  for (const item of items) {
    if (!draft.includes(item.url)) {
      addError(errors, 'SELECTED_PROOF_URL_MISSING_FROM_DRAFT', `Draft omits selected proof URL "${item.url}".`, item.url);
    }
  }

  const linkAudit = scanLinks(draft, PROOF_INDEX, {
    allowedPrimaryHosts: Array.isArray(payload.allowedPrimaryHosts) ? payload.allowedPrimaryHosts : []
  });
  for (const u of linkAudit.ephemeral) {
    addError(errors, 'EPHEMERAL_OR_UNTRUSTED_PROOF_HOST', 'Ephemeral/anonymous file hosts are forbidden in proposals.', u);
  }
  for (const u of linkAudit.checkout) {
    addError(errors, 'CHECKOUT_LINK_IN_PROPOSAL', 'Checkout links are forbidden inside proposals.', u);
  }
  for (const u of linkAudit.unverified) {
    addError(errors, 'UNVERIFIED_PROOF_OR_EXTERNAL_URL', 'URL is not in the canonical proof index.', u);
  }

  const verifiedMetricCorpus = items.flatMap((i) => i.verifiedMetrics || []).join(' | ').toLowerCase();
  for (const rx of METRIC_CLAIM_PATTERNS) {
    const hits = draft.match(rx) || [];
    for (const hit of hits) {
      if (!verifiedMetricCorpus.includes(hit.toLowerCase())) {
        addError(errors, 'INVENTED_METRIC_DETECTED', `Metric claim "${hit}" is not backed by selected proof verifiedMetrics.`, hit);
      }
    }
  }

  const brandIssues = scanBrandIdentity(payload);
  for (const b of brandIssues) {
    addError(errors, b.code, `Brand rule violated on ${b.field}.`, b.evidence);
  }

  return makeResult(SKILL_NAME, errors, {
    evaluatedAt: nowIso,
    selectedCount: items.length,
    bestTagMatch,
    verifiedUrls: items.map((i) => i.url)
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  runGateMain(SKILL_NAME, evaluate);
}
