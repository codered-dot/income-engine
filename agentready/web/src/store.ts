import type { Report } from '@agentready/core';

/** The subset of the Cloudflare KV API this app needs. */
export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface AppStats {
  reports: number;
  views: number;
}

export interface ReportStore {
  get(hash: string): Promise<Report | null>;
  put(hash: string, report: Report): Promise<void>;
  incrementViews(): Promise<number>;
  stats(): Promise<AppStats>;
}

const REPORT_PREFIX = 'report:';
const REPORT_TTL_SECONDS = 60 * 60 * 24 * 30;

function parseCount(raw: string | null): number {
  const value = Number.parseInt(raw ?? '0', 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** KV-backed storage for production. Reports expire after 30 days. */
export class KvReportStore implements ReportStore {
  constructor(private readonly kv: KVNamespaceLike) {}

  async get(hash: string): Promise<Report | null> {
    const raw = await this.kv.get(`${REPORT_PREFIX}${hash}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Report;
    } catch {
      return null;
    }
  }

  async put(hash: string, report: Report): Promise<void> {
    await this.kv.put(`${REPORT_PREFIX}${hash}`, JSON.stringify(report), {
      expirationTtl: REPORT_TTL_SECONDS,
    });
    await this.bump('stats:reports');
  }

  async incrementViews(): Promise<number> {
    return this.bump('stats:views');
  }

  async stats(): Promise<AppStats> {
    const [reports, views] = await Promise.all([this.kv.get('stats:reports'), this.kv.get('stats:views')]);
    return { reports: parseCount(reports), views: parseCount(views) };
  }

  private async bump(key: string): Promise<number> {
    const next = parseCount(await this.kv.get(key)) + 1;
    await this.kv.put(key, String(next));
    return next;
  }
}

interface MemoryEntry {
  report: Report;
  expiresAt: number;
}

/** In-memory fallback for local development, tests and Workers without a KV binding. */
export function createMemoryStore(now: () => number = Date.now): ReportStore {
  const reports = new Map<string, MemoryEntry>();
  let views = 0;
  let reportCount = 0;

  return {
    async get(hash) {
      const entry = reports.get(hash);
      if (!entry) return null;
      if (entry.expiresAt <= now()) {
        reports.delete(hash);
        return null;
      }
      return entry.report;
    },
    async put(hash, report) {
      reports.set(hash, { report, expiresAt: now() + REPORT_TTL_SECONDS * 1000 });
      reportCount += 1;
    },
    async incrementViews() {
      views += 1;
      return views;
    },
    async stats() {
      return { reports: reportCount, views };
    },
  };
}

const kvStores = new WeakMap<KVNamespaceLike, ReportStore>();
const localStore = createMemoryStore();

/** Choose KV when the binding exists, otherwise the per-isolate memory store. */
export function storeForEnv(kv: KVNamespaceLike | undefined): ReportStore {
  if (!kv) return localStore;
  const existing = kvStores.get(kv);
  if (existing) return existing;
  const store = new KvReportStore(kv);
  kvStores.set(kv, store);
  return store;
}
