import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../src/rate-limit.js';

describe('rate limiter', () => {
  it('allows the per-minute budget and then blocks with a retry time', () => {
    let now = 1_000_000;
    const limiter = createRateLimiter({ perMinute: 2, perDay: 10, now: () => now });

    expect(limiter.consume('ip').allowed).toBe(true);
    expect(limiter.consume('ip').allowed).toBe(true);
    const blocked = limiter.consume('ip');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBe(60);

    now += 61_000;
    expect(limiter.consume('ip').allowed).toBe(true);
  });

  it('enforces the daily budget', () => {
    let now = 2_000_000;
    const limiter = createRateLimiter({ perMinute: 10, perDay: 2, now: () => now });

    expect(limiter.consume('ip').allowed).toBe(true);
    expect(limiter.consume('ip').allowed).toBe(true);
    const blocked = limiter.consume('ip');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBe(86_400);

    now += 86_401_000;
    expect(limiter.consume('ip').allowed).toBe(true);
  });

  it('keeps separate buckets per address', () => {
    const limiter = createRateLimiter({ perMinute: 1, perDay: 10 });
    expect(limiter.consume('a').allowed).toBe(true);
    expect(limiter.consume('a').allowed).toBe(false);
    expect(limiter.consume('b').allowed).toBe(true);
  });

  it('resets its state for tests', () => {
    const limiter = createRateLimiter({ perMinute: 1, perDay: 1 });
    expect(limiter.consume('a').allowed).toBe(true);
    limiter.reset();
    expect(limiter.consume('a').allowed).toBe(true);
  });
});
