export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
}

export interface RateLimiter {
  consume(key: string): RateLimitResult;
}

export interface RateLimiterOptions {
  perMinute?: number;
  perDay?: number;
  now?: () => number;
}

interface Bucket {
  stamps: number[];
}

/**
 * A small in-memory sliding window. IP addresses are used as a transient key
 * and are never written to storage. Behind several Worker isolates the limit
 * is per isolate, which is acceptable for a free public tool.
 */
export function createRateLimiter(options: RateLimiterOptions = {}): RateLimiter & { reset(): void } {
  const perMinute = options.perMinute ?? 3;
  const perDay = options.perDay ?? 25;
  const now = options.now ?? Date.now;
  const buckets = new Map<string, Bucket>();
  const DAY = 86_400_000;
  const MINUTE = 60_000;

  return {
    consume(key: string): RateLimitResult {
      const current = now();
      const bucket = buckets.get(key) ?? { stamps: [] };
      bucket.stamps = bucket.stamps.filter((stamp) => current - stamp < DAY);

      const lastMinute = bucket.stamps.filter((stamp) => current - stamp < MINUTE);
      if (lastMinute.length >= perMinute) {
        const oldest = lastMinute[0] ?? current;
        return { allowed: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((oldest + MINUTE - current) / 1000)) };
      }
      if (bucket.stamps.length >= perDay) {
        const oldest = bucket.stamps[0] ?? current;
        return { allowed: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((oldest + DAY - current) / 1000)) };
      }

      bucket.stamps.push(current);
      buckets.set(key, bucket);
      return { allowed: true, remaining: Math.max(0, perMinute - lastMinute.length - 1), retryAfter: 0 };
    },
    reset() {
      buckets.clear();
    },
  };
}
