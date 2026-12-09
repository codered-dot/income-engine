import { normalizeUrl, validateTargetUrl } from '@agentready/core';

export interface ActorInput {
  urls?: unknown;
  timeoutSecs?: unknown;
  maxConcurrency?: unknown;
  minScore?: unknown;
  includeEvidence?: unknown;
}

export interface NormalizedInput {
  urls: string[];
  timeoutSecs: number;
  maxConcurrency: number;
  minScore: number | null;
  includeEvidence: boolean;
  duplicates: number;
  invalid: number;
  overLimit: number;
}

const MAX_URLS = 500;
const DEFAULT_TIMEOUT_SECS = 15;
const DEFAULT_CONCURRENCY = 2;

function readUrl(entry: unknown): string | null {
  if (typeof entry === 'string') return entry;
  if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
    const value = (entry as Record<string, unknown>).url;
    if (typeof value === 'string') return value;
  }
  return null;
}

function clampInteger(value: unknown, fallback: number, min: number, max: number): number {
  const number = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

/**
 * Turn Console input into a clean, deduplicated list of public URLs.
 * Invalid, private and duplicate addresses are counted, not silently dropped.
 */
export function normalizeInput(raw: ActorInput): NormalizedInput {
  const list = Array.isArray(raw.urls)
    ? raw.urls
    : typeof raw.urls === 'string'
      ? [raw.urls]
      : [];

  const seen = new Set<string>();
  const urls: string[] = [];
  let duplicates = 0;
  let invalid = 0;
  let overLimit = 0;

  for (const entry of list) {
    const candidate = readUrl(entry);
    if (candidate === null) {
      invalid += 1;
      continue;
    }
    let url: URL;
    try {
      url = normalizeUrl(candidate);
      validateTargetUrl(url, false);
    } catch {
      invalid += 1;
      continue;
    }
    const key = url.toString();
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    if (urls.length >= MAX_URLS) {
      overLimit += 1;
      continue;
    }
    seen.add(key);
    urls.push(key);
  }

  const minScoreRaw = typeof raw.minScore === 'number' ? raw.minScore : Number.NaN;
  const minScore = Number.isFinite(minScoreRaw) ? Math.min(100, Math.max(0, Math.round(minScoreRaw))) : null;

  return {
    urls,
    timeoutSecs: clampInteger(raw.timeoutSecs, DEFAULT_TIMEOUT_SECS, 5, 60),
    maxConcurrency: clampInteger(raw.maxConcurrency, DEFAULT_CONCURRENCY, 1, 5),
    minScore,
    includeEvidence: raw.includeEvidence !== false,
    duplicates,
    invalid,
    overLimit,
  };
}
