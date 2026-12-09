import { describe, expect, it } from 'vitest';
import { createMemoryStore, KvReportStore, type KVNamespaceLike } from '../src/store.js';
import { makeReport } from './fixtures.js';

class FakeKv implements KVNamespaceLike {
  readonly data = new Map<string, string>();
  readonly options = new Map<string, unknown>();

  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }

  async put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> {
    this.data.set(key, value);
    this.options.set(key, options);
  }
}

describe('memory store', () => {
  it('stores reports and counts reports and views', async () => {
    const store = createMemoryStore();
    const report = makeReport();
    await store.put('abcdef1234567890', report);
    expect(await store.get('abcdef1234567890')).toMatchObject({ score: 82 });
    await store.incrementViews();
    await store.incrementViews();
    expect(await store.stats()).toEqual({ reports: 1, views: 2 });
  });

  it('expires reports after 30 days', async () => {
    let now = Date.UTC(2026, 11, 9);
    const store = createMemoryStore(() => now);
    await store.put('abcdef1234567890', makeReport());
    expect(await store.get('abcdef1234567890')).not.toBeNull();
    now += 31 * 86_400_000;
    expect(await store.get('abcdef1234567890')).toBeNull();
  });
});

describe('KV store', () => {
  it('writes reports with a 30-day TTL and increments counters', async () => {
    const kv = new FakeKv();
    const store = new KvReportStore(kv);
    await store.put('abcdef1234567890', makeReport());

    expect(kv.options.get('report:abcdef1234567890')).toEqual({ expirationTtl: 2_592_000 });
    expect(await store.get('abcdef1234567890')).toMatchObject({ score: 82 });
    expect(await store.incrementViews()).toBe(1);
    expect(await store.stats()).toEqual({ reports: 1, views: 1 });
  });

  it('returns null for missing or corrupt reports', async () => {
    const kv = new FakeKv();
    const store = new KvReportStore(kv);
    expect(await store.get('missing')).toBeNull();
    kv.data.set('report:abcdef1234567890', '{not json');
    expect(await store.get('abcdef1234567890')).toBeNull();
  });
});
