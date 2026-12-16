/**
 * Hard volume rule: ONE episode per rolling 24 hours.
 *
 * One episode = 1 Short + 1 Long on each of the five platforms = 10 links.
 * The loop may keep retrying or catching up the links of that ONE episode.
 * It must refuse to start a second episode until the 24-hour window ends.
 *
 * The window owner is recorded in loop/episode-window.json. On the first run
 * after this module arrives, the owner is seeded from the latest episode start
 * already in loop/ledger.json, so an earlier second episode cannot slip in.
 * Every refusal is appended to loop/refusal-log.jsonl with its reason.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const EPISODE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WINDOW_FILE = "loop/episode-window.json";
export const REFUSAL_LOG = "loop/refusal-log.jsonl";
export const ONE_EPISODE_PER_24H = "ONE_EPISODE_PER_24H";

const timeOf = (value) => {
  const t = Date.parse(value || "");
  return Number.isFinite(t) ? t : null;
};

/** Episode id from a ledger or queue row. */
export function episodeOfRecord(row) {
  if (row?.episode) return String(row.episode);
  const item = String(row?.item || "");
  return item.replace(/-(short|long)(?:[-_]\d+)?$/i, "") || item;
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
 * Resolve the active 24-hour window. State wins when active; otherwise the
 * ledger seeds the owner so a historical second episode is refused immediately.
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
 * A platform may not take a different episode within 24 hours. The state file
 * is checked first, then the ledger (successful uploads).
 */
export function platformBlocker({ platform, episode, ledger, state = null, now = Date.now() } = {}) {
  let latest = null;
  const consider = (otherEpisode, atMs, extra = {}) => {
    if (!otherEpisode || otherEpisode === episode || atMs === null) return;
    if (now - atMs >= EPISODE_WINDOW_MS) return;
    if (!latest || atMs > latest.atMs) latest = { atMs, episode: otherEpisode, platform, ...extra };
  };
  const stateStart = timeOf(state?.platforms?.[platform]?.windowStartedAt);
  consider(state?.platforms?.[platform]?.episode, stateStart, { source: "state" });
  for (const row of ledger?.records || []) {
    if (!isRealUpload(row) || row.platform !== platform) continue;
    consider(episodeOfRecord(row), timeOf(row.at), { source: "ledger", item: row.item || null });
  }
  if (!latest) return null;
  return {
    episode: latest.episode,
    platform,
    at: new Date(latest.atMs).toISOString(),
    source: latest.source,
    nextAllowedUtc: new Date(latest.atMs + EPISODE_WINDOW_MS).toISOString(),
  };
}

/** Check whether this episode may start or continue. */
export function checkEpisodeGate({ root, ledger, episode, now = Date.now() } = {}) {
  const window = resolveEpisodeWindow({ root, ledger, now });
  if (window.owner && window.owner !== episode) {
    return {
      allowed: false,
      code: ONE_EPISODE_PER_24H,
      episode,
      owner: window.owner,
      windowStartedAt: window.windowStartedAt,
      nextAllowedUtc: window.nextAllowedUtc,
      source: window.source,
      reason: `ONE_EPISODE_PER_24H: episode ${window.owner} opened the current 24-hour window at ${window.windowStartedAt}; a second episode (${episode}) is refused until ${window.nextAllowedUtc}`,
      window,
    };
  }
  return { allowed: true, code: "OK", episode, owner: window.owner, windowStartedAt: window.windowStartedAt, nextAllowedUtc: window.nextAllowedUtc, source: window.source, window };
}

/** Open the window for this episode if no active owner exists, or update platform start. */
export function markEpisodeStart({ root, episode, now = Date.now(), platform = null } = {}) {
  const state = readEpisodeWindow(root) || { version: 1, owner: null, windowStartedAt: null, platforms: {}, updatedAt: null };
  const stateStart = timeOf(state?.windowStartedAt);
  const active = state?.owner && stateStart !== null && now < stateStart + EPISODE_WINDOW_MS;
  if (active && state.owner !== episode) {
    return {
      ok: false,
      code: ONE_EPISODE_PER_24H,
      owner: state.owner,
      nextAllowedUtc: new Date(stateStart + EPISODE_WINDOW_MS).toISOString(),
    };
  }
  if (!active) {
    state.owner = episode;
    state.windowStartedAt = new Date(now).toISOString();
  }
  state.version = 1;
  state.platforms = state.platforms && typeof state.platforms === "object" ? state.platforms : {};
  if (platform) {
    const prior = state.platforms[platform];
    const priorStart = timeOf(prior?.windowStartedAt);
    const priorActive = prior?.episode === episode && priorStart !== null && now < priorStart + EPISODE_WINDOW_MS;
    if (!priorActive) {
      state.platforms[platform] = { episode, windowStartedAt: new Date(now).toISOString() };
    }
  }
  state.updatedAt = new Date(now).toISOString();
  writeEpisodeWindow(root, state);
  return { ok: true, state };
}

/** Append one refusal line. Never throws into the upload path. */
export function logEpisodeRefusal({
  root,
  episode = null,
  platform = null,
  code = ONE_EPISODE_PER_24H,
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
