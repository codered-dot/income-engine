import fsp from 'node:fs/promises';
import path from 'node:path';

const DEFAULT_MEM = { schema_version: '2026.12.1', winning_angles: {}, suppressed_signatures: [], retired_clip_keys: [], last_heartbeat_utc: null, consecutive_failures: 0 };

export async function loadMemory(memPath = 'os/state/agent-memory.json') {
  try { return JSON.parse(await fsp.readFile(memPath, 'utf8')); } catch { return structuredClone(DEFAULT_MEM); }
}

export async function saveMemory(mem, memPath = 'os/state/agent-memory.json') {
  await fsp.mkdir(path.dirname(memPath), { recursive: true });
  const tmp = `${memPath}.tmp.${process.pid}`;
  await fsp.writeFile(tmp, JSON.stringify(mem, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, memPath);
}

export async function recordEpisodeOutcome({ episodeId, gameSlug, narrativeAngle, retiredKeys = [], overallScore }, memPath) {
  const mem = await loadMemory(memPath);
  const set = new Set(mem.retired_clip_keys || []);
  for (const k of retiredKeys) set.add(k);
  mem.retired_clip_keys = Array.from(set);
  const key = `${gameSlug}:${narrativeAngle}`;
  const prev = mem.winning_angles[key] || { runs: 0, avg_score: 0 };
  const runs = prev.runs + 1;
  mem.winning_angles[key] = { runs, avg_score: Number((((prev.avg_score * prev.runs) + overallScore) / runs).toFixed(2)), last_episode_id: episodeId };
  mem.consecutive_failures = overallScore >= 70 ? 0 : mem.consecutive_failures + 1;
  await saveMemory(mem, memPath);
  return mem;
}
