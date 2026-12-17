import fs from 'node:fs';
import { loadChannelRegistry } from '../../lib/config/channel-registry.mjs';

const FORBIDDEN_PAID_HOST_PATTERNS = [/api\.openai\.com/i, /api\.anthropic\.com/i, /api\.elevenlabs\.io/i, /runwayml\.com/i, /stripe\.com/i, /checkout/i];

export function assertZeroSpend({ requestUrl, estimatedSpendEur = 0 } = {}) {
  if (Number(estimatedSpendEur) > 0) throw new Error(`ERR_COST_GUARD_SPEND_FORBIDDEN: ${estimatedSpendEur} EUR`);
  if (requestUrl && FORBIDDEN_PAID_HOST_PATTERNS.some((re) => re.test(requestUrl))) {
    throw new Error(`ERR_COST_GUARD_PAID_ENDPOINT: ${requestUrl}`);
  }
}

export function assertLegalPlatform(platformKey) {
  const reg = loadChannelRegistry();
  const base = String(platformKey).toLowerCase().replace(/_(shorts|long)$/, '');
  if ((reg.banned_platforms || []).includes(base)) throw new Error(`ERR_STANDING_LAW_BANNED_PLATFORM: ${base}`);
}

export function assertIdentityAndNoOwnerName({ text = '', forbiddenNamesEnv = process.env.FORBIDDEN_OWNER_NAMES || '' } = {}) {
  const forbidden = forbiddenNamesEnv.split(',').map((s) => s.trim()).filter(Boolean);
  for (const name of forbidden) {
    if (name.length >= 3 && text.toLowerCase().includes(name.toLowerCase())) {
      throw new Error('ERR_STANDING_LAW_OWNER_NAME_LEAK');
    }
  }
}

export function assertProvenanceCleared(clipKeys, registryPath = 'PROVENANCE_REGISTRY.jsonl') {
  const lines = fs.readFileSync(registryPath, 'utf8').split(/\r?\n/).filter(Boolean);
  const map = new Map();
  for (const line of lines) {
    const rec = JSON.parse(line);
    if (rec.license_scope_verified === true && rec.commercial_use_allowed === true) map.set(rec.clip_key, rec);
  }
  for (const k of clipKeys) {
    if (!map.has(k)) throw new Error(`ERR_PROVENANCE_NOT_CLEARED: ${k}`);
  }
  return map;
}
