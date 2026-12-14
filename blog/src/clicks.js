// Affiliate click counters: one KV key per partner per day.
//
// Same shape as the funnel counters in the tools Worker: the first click of a
// partner writes to KV, further clicks within the same minute join an in-memory
// buffer and go out together. A visitor never waits on a KV read. No cookie, no
// IP, no user agent is stored: only the partner slug and the day.
//
// KV binding: AFFILIATE_KV (see wrangler.toml).

export const MINUTE = 60_000;
export const RETENTION_DAYS = 90;

// partner -> { day, pending, lastWrite }
const buffers = new Map();
const inflight = new Set();

export function dayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export function clickKey(partner, day) {
  return `affiliate:click:${partner}:${day}`;
}

export function resetClicks() {
  buffers.clear();
  inflight.clear();
}

function track(promise) {
  const job = Promise.resolve(promise).catch(() => {});
  inflight.add(job);
  job.finally(() => inflight.delete(job));
  return job;
}

// Wait for every write that is still in flight. Tests and local checks use it;
// a request never does.
export async function settle() {
  while (inflight.size) await Promise.allSettled([...inflight]);
}

async function bump(env, partner, day, delta) {
  const key = clickKey(partner, day);
  const raw = await env.AFFILIATE_KV.get(key, "text");
  const base = Number.parseInt(raw || "0", 10) || 0;
  await env.AFFILIATE_KV.put(key, String(base + delta), {
    expirationTtl: RETENTION_DAYS * 86400,
  });
  return base + delta;
}

// Count one click. Returns { written, pending }; `written` is false when the
// click joined the buffer of the current minute instead of hitting KV.
export async function record(env, partner, now = Date.now()) {
  if (!env || !env.AFFILIATE_KV) return { written: false, pending: 0 };
  const day = dayKey(now);
  let entry = buffers.get(partner);
  if (!entry || entry.day !== day) {
    entry = { day, pending: 0, lastWrite: 0 };
    buffers.set(partner, entry);
  }
  entry.pending += 1;
  if (entry.lastWrite && now - entry.lastWrite < MINUTE) {
    return { written: false, pending: entry.pending };
  }
  const delta = entry.pending;
  entry.pending = 0;
  entry.lastWrite = now;
  const total = await bump(env, partner, entry.day, delta);
  return { written: true, delta, total, pending: 0 };
}

// Write every buffered count now.
export async function flushClicks(env, now = Date.now()) {
  const jobs = [];
  for (const [partner, entry] of buffers) {
    if (!entry.pending) continue;
    const delta = entry.pending;
    entry.pending = 0;
    entry.lastWrite = now;
    jobs.push(bump(env, partner, entry.day, delta));
  }
  await Promise.allSettled(jobs);
  return jobs.length;
}

export function trackClick(promise) {
  return track(promise);
}
