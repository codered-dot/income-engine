// Persistent per-source health for Stage 6.
// A source is marked dead when it has not returned any job for 24 hours.
// A source is dropped after two runs in a row that produced no usable job.
import fs from 'node:fs';
import path from 'node:path';
import { SOURCE_DEAD_AFTER_HOURS, SOURCE_DROP_AFTER_EMPTY_RUNS } from '../config/sources.mjs';

export const SOURCE_HEALTH_SCHEMA = 'income-engine/source-health-v1';

export function sourceHealthFile(stateDir) {
  return path.join(stateDir, 'source-health.json');
}

export function emptySourceHealth(nowIso) {
  return { schema: SOURCE_HEALTH_SCHEMA, generatedAt: nowIso || null, sources: {} };
}

export function loadSourceHealth(stateDir, nowIso = null) {
  const file = sourceHealthFile(stateDir);
  if (!fs.existsSync(file)) return emptySourceHealth(nowIso);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || typeof parsed.sources !== 'object' || parsed.sources === null) {
      return emptySourceHealth(nowIso);
    }
    parsed.schema = SOURCE_HEALTH_SCHEMA;
    return parsed;
  } catch {
    return emptySourceHealth(nowIso);
  }
}

export function saveSourceHealth(stateDir, health, nowIso) {
  const file = sourceHealthFile(stateDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  health.schema = SOURCE_HEALTH_SCHEMA;
  health.generatedAt = nowIso;
  fs.writeFileSync(file, JSON.stringify(health, null, 2) + '\n');
  return file;
}

export function isSourceDead(entry, nowIso) {
  if (!entry || entry.dropped) return false;
  const base = entry.lastJobAt || entry.firstSeenAt;
  if (!base) return false;
  const ageHours = (new Date(nowIso).getTime() - new Date(base).getTime()) / 3600000;
  return Number.isFinite(ageHours) && ageHours > SOURCE_DEAD_AFTER_HOURS;
}

export function ensureSourceHealthEntry(health, sourceId, nowIso) {
  if (!health.sources[sourceId]) {
    health.sources[sourceId] = {
      id: sourceId,
      firstSeenAt: nowIso,
      lastRunAt: null,
      lastFetchAt: null,
      lastJobAt: null,
      runs: 0,
      consecutiveEmptyRuns: 0,
      dropped: false,
      droppedAt: null,
      dropReason: null,
      dead: false,
      lastError: null
    };
  }
  return health.sources[sourceId];
}

export function recordSourceRun({ health, sourceId, nowIso, rawItems = 0, jobsSeen = 0, usable = 0, errors = [] }) {
  const h = ensureSourceHealthEntry(health, sourceId, nowIso);
  h.firstSeenAt = h.firstSeenAt || nowIso;
  h.lastRunAt = nowIso;
  h.runs = Number(h.runs || 0) + 1;
  h.lastError = errors && errors.length ? String(errors[0]).slice(0, 300) : null;
  const returnedJob = Number(rawItems || 0) > 0 || Number(jobsSeen || 0) > 0;
  if (returnedJob) {
    h.lastFetchAt = nowIso;
    h.lastJobAt = nowIso;
  }
  if (Number(usable || 0) > 0) {
    h.consecutiveEmptyRuns = 0;
  } else {
    h.consecutiveEmptyRuns = Number(h.consecutiveEmptyRuns || 0) + 1;
    if (!h.dropped && h.consecutiveEmptyRuns >= SOURCE_DROP_AFTER_EMPTY_RUNS) {
      h.dropped = true;
      h.droppedAt = nowIso;
      h.dropReason = `${h.consecutiveEmptyRuns} runs with no usable job (${h.runs} runs checked)`;
    }
  }
  h.dead = isSourceDead(h, nowIso);
  return h;
}

export function refreshDeadFlags(health, nowIso) {
  for (const h of Object.values(health.sources || {})) {
    if (!h.dropped) h.dead = isSourceDead(h, nowIso);
  }
  return health;
}

export function sourceHealthStatus(entry) {
  if (!entry) return 'active';
  if (entry.dropped) return 'dropped';
  if (entry.dead || isSourceDead(entry, entry.lastRunAt || entry.firstSeenAt)) return 'dead';
  return 'active';
}
