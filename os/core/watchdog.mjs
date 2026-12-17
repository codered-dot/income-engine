import fsp from 'node:fs/promises';
import path from 'node:path';

export async function emitHeartbeat({ episodeId, stage, progressPct = 0, heartbeatPath = 'os/state/heartbeat.json' }) {
  await fsp.mkdir(path.dirname(heartbeatPath), { recursive: true });
  const payload = { brand: 'codered', episode_id: episodeId, stage, progress_pct: progressPct, pid: process.pid, beat_at_utc: new Date().toISOString() };
  await fsp.writeFile(heartbeatPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return payload;
}

export async function runWithWatchdog(fn, { timeoutMs = 900000, label = 'stage' } = {}) {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`ERR_WATCHDOG_TIMEOUT_${label}_${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([fn(), timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}
