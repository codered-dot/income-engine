/**
 * Episode window and per-platform cadence gate.
 *
 * Master order (2026-12-17): the old hard rule "one episode per rolling 24
 * hours" is replaced by the per-platform cadence policy in loop/cadence.mjs.
 * One episode is still one Short and one Long on every platform = ten links.
 * The schedule now has ten randomised runs per rolling 24 hours. Each platform
 * publishes up to its own checked ceiling (YouTube/TikTok 7 episodes = 14
 * videos; Rumble/Odysee 10 episodes = 20 videos); Dailymotion keeps its
 * observed one-file-per-24h limit and stays paused until the appeal is
 * answered. Unknown platforms are refused, never guessed.
 *
 * The old export names stay for old reports and logs. Every refusal is
 * appended to loop/refusal-log.jsonl with its reason.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  CADENCE_CHECKED_AT,
  CADENCE_LIMIT,
  CADENCE_PLATFORMS,
  CADENCE_WINDOW_MS,
  nextCadenceOpening,
  platformCapacity,
} from "./cadence.mjs";

export const EPISODE_WINDOW_MS = CADENCE_WINDOW_MS;
export const WINDOW_FILE = "loop/episode-window.json";
export const REFUSAL_LOG = "loop/refusal-log.jsonl";
export const ONE_EPISODE_PER_24H = CADENCE_LIMIT;
export { CADENCE_CHECKED_AT, CADENCE_LIMIT };

const timeOf = (value) => {
  const t = Date.parse(value || "");
  return Number.isFinite(t) ? t : null;
};

/** Episode id from a ledger or queue row. */
export function episodeOfRecord(row) {
  if (row?.episode) return String(row.episode);
  const item = String(row?.item || "");
  return item.replace(/-(short|long)(?:[-_]?\d+)?$/i, "") || item;
}

const isRealUpload = (row) => row && row.ok === true && row.dryRun !== true && !row.skipped && timeOf(row.at) !== null;

/** Earliest real upload per episode in the ledger. */
export function episodeStartsFromLedger(ledger, now = Date.now()) {
  const starts = new Map();
  for (const row of ledger?.records || []) {
    if (!isRealUpload(row)) continue;
    const episode = episodeOfRecord(row);
    if (!episode) continue;
    const at = timeOf(row.at);
    if (at === null || at > now) continue;
    const prior = starts.get(episode);
    if (!prior || at < prior.startedAtMs) {
      starts.set(episode, { episode, startedAtMs: at, platform: row.platform || null, item: row.item || null });
    }
  }
  return starts;
}

/** Latest episode start that is still inside the rolling 24-hour window. */
export function deriveOwnerFromLedger(ledger, now = Date.now()) {
  let best = null;
  for (const start of episodeStartsFromLedger(ledger, now).values()) {
    if (now - start.startedAtMs >= EPISODE_WINDOW_MS) continue;
    if (!best || start.startedAtMs > best.startedAtMs || (start.startedAtMs === best.startedAtMs && start.episode > best.episode)) {
      best = start;
    }
  }
  if (!best) return null;
  return {
    episode: best.episode,
    windowStartedAt: new Date(best.startedAtMs).toISOString(),
    platform: best.platform,
    source: "ledger",
  };
}

export function readEpisodeWindow(root) {
  const file = join(root, WINDOW_FILE);
  if (!existsSync(file)) return null;
  try {
    const state = JSON.parse(readFileSync(file, "utf8"));
    if (!state || typeof state !== "object") return null;
    return state;
  } catch {
    return null;
  }
}

export function writeEpisodeWindow(root, state) {
  const file = join(root, WINDOW_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
  return file;
}

/**
 * Resolve the latest active 24-hour window for reports. This no longer blocks
 * another episode: cadence limits are checked per platform in checkEpisodeGate.
 */
export function resolveEpisodeWindow({ root, ledger, now = Date.now() } = {}) {
  const state = root ? readEpisodeWindow(root) : null;
  const stateStart = timeOf(state?.windowStartedAt);
  if (state?.owner && stateStart !== null && now < stateStart + EPISODE_WINDOW_MS) {
    return {
      owner: String(state.owner),
      windowStartedAt: new Date(stateStart).toISOString(),
      source: "state",
      active: true,
      nextAllowedUtc: new Date(stateStart + EPISODE_WINDOW_MS).toISOString(),
      state,
    };
  }
  const derived = deriveOwnerFromLedger(ledger, now);
  if (derived) {
    const start = timeOf(derived.windowStartedAt);
    return {
      owner: derived.episode,
      windowStartedAt: derived.windowStartedAt,
      source: "ledger",
      active: true,
      nextAllowedUtc: new Date(start + EPISODE_WINDOW_MS).toISOString(),
      state,
    };
  }
  return { owner: null, windowStartedAt: null, source: "none", active: false, nextAllowedUtc: null, state };
}

/**
 * Backward-compatible name: now reports the per-platform cadence limit. It
 * returns null while the platform still has upload room in the rolling 24 h.
 */
export function platformBlocker({ platform, episode, ledger, state = null, now = Date.now() } = {}) {
  const cap = platformCapacity({ platform, ledger, now });
  if (cap.allowed) return null;
  const last = cap.recent[cap.recent.length - 1] || null;
  return {
    episode: last?.episode || episode || null,
    platform,
    at: last?.at || null,
    source: "cadence",
    used: cap.used,
    cap: cap.cap,
    nextAllowedUtc: cap.nextAllowedUtc,
    nextAllowedBerlin: cap.nextAllowedBerlin,
    reason: `PLATFORM_DAILY_CADENCE_LIMIT: ${platform} has ${cap.used}/${cap.cap} uploads in the last 24 hours; next slot opens at ${cap.nextAllowedUtc}`,
  };
}

/**
 * Check whether this episode may start or continue.
 *   platform given  -> only that platform's rolling cadence limit is checked.
 *   platform absent -> allowed while at least one active platform has room.
 */
export function checkEpisodeGate({ root, ledger, episode, platform = null, now = Date.now() } = {}) {
  if (platform) {
    const cap = platformCapacity({ platform, ledger, now });
    if (!cap.known || !cap.allowed) {
      const last = cap.recent[cap.recent.length - 1] || null;
      return {
        allowed: false,
        code: CADENCE_LIMIT,
        episode,
        platform,
        owner: last?.episode || null,
        windowStartedAt: cap.recent[0]?.at || null,
        nextAllowedUtc: cap.nextAllowedUtc,
        nextAllowedBerlin: cap.nextAllowedBerlin,
        used: cap.used,
        cap: cap.cap,
        source: "cadence",
        reason: `PLATFORM_DAILY_CADENCE_LIMIT: ${platform} has ${cap.used}/${cap.cap} uploads in the last 24 hours; ${episode} waits until ${cap.nextAllowedUtc || "the limit is defined"}`,
      };
    }
    return {
      allowed: true,
      code: "OK",
      episode,
      platform,
      nextAllowedUtc: null,
      used: cap.used,
      cap: cap.cap,
      source: "cadence",
    };
  }
  const opening = nextCadenceOpening({ ledger, now });
  if (!opening.allowed) {
    return {
      allowed: false,
      code: CADENCE_LIMIT,
      episode,
      owner: deriveOwnerFromLedger(ledger, now)?.episode || null,
      windowStartedAt: deriveOwnerFromLedger(ledger, now)?.windowStartedAt || null,
      nextAllowedUtc: opening.nextAllowedUtc,
      source: "cadence",
      reason: `PLATFORM_DAILY_CADENCE_LIMIT: every platform is at its checked 24-hour upload ceiling; next slot opens at ${opening.nextAllowedUtc}`,
    };
  }
  return {
    allowed: true,
    code: "OK",
    episode,
    platform: opening.platform,
    nextAllowedUtc: null,
    source: "cadence",
  };
}

/**
 * Record that this platform is uploading this episode. Cadence gating lives in
 * checkEpisodeGate; this record is for reports, not a refusal.
 */
export function markEpisodeStart({ root, episode, now = Date.now(), platform = null } = {}) {
  const state = readEpisodeWindow(root) || { version: 1, owner: null, windowStartedAt: null, platforms: {}, updatedAt: null };
  state.version = 1;
  state.owner = episode;
  state.windowStartedAt = new Date(now).toISOString();
  state.platforms = state.platforms && typeof state.platforms === "object" ? state.platforms : {};
  if (platform) {
    state.platforms[platform] = {
      ...(state.platforms[platform] || {}),
      episode,
      windowStartedAt: new Date(now).toISOString(),
    };
  }
  state.updatedAt = new Date(now).toISOString();
  writeEpisodeWindow(root, state);
  return { ok: true, state, code: "OK" };
}

/** Append one refusal line. Never throws into the upload path. */
export function logEpisodeRefusal({
  root,
  episode = null,
  platform = null,
  code = CADENCE_LIMIT,
  reason,
  detail = null,
  blocker = null,
  nextAllowedUtc = null,
  requested = null,
  now = Date.now(),
} = {}) {
  const entry = {
    at: new Date(now).toISOString(),
    code,
    episode,
    ...(requested ? { requested } : {}),
    ...(platform ? { platform } : {}),
    reason: reason || code,
    ...(detail ? { detail: String(detail).slice(0, 800) } : {}),
    ...(blocker ? { blocker } : {}),
    ...(nextAllowedUtc ? { nextAllowedUtc } : {}),
  };
  try {
    if (root) {
      const file = join(root, REFUSAL_LOG);
      mkdirSync(dirname(file), { recursive: true });
      appendFileSync(file, `${JSON.stringify(entry)}\n`);
    }
  } catch {
    /* the refusal is still returned to the caller and printed */
  }
  return entry;
}

export function readRefusals(root) {
  const file = join(root || ".", REFUSAL_LOG);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}
