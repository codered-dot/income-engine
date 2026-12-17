/**
 * The rules the automatic loop uses, with no browser and no upload.
 *
 * Dailymotion: one file per 24 hours. The file that waits is PENDING, not
 * failed. The next window takes the other kind first, so a Long can never be
 * skipped forever.
 *
 * Retry lane: a failed row gets one more run. Two runs is the cap. A platform
 * limit is not a failed attempt: it waits for its own next-allowed time.
 *
 * Lock: one file, created with O_EXCL. A second run sees it and stops. A lock
 * older than six hours is stale and may be taken over.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { alreadyPublished } from "./ledger-guard.mjs";

export const DAILYMOTION_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_RUN_ATTEMPTS = 2;
export const LOCK_STALE_MS = 6 * 60 * 60 * 1000;

/** A timestamp in Berlin time, for the Dailymotion 24-hour allowance. */
export function berlinTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")} ${part("timeZoneName") || "Berlin"}`;
}

/**
 * Dailymotion allows one upload per 24 hours on this account. The official help
 * says 24 hours, not a fixed midnight reset, so the next opening comes from the
 * last successful upload in the ledger. No ledger row means no local block; the
 * platform still answers if its own 24-hour window is still closed.
 */
export function dailymotionUploadState(ledger, now = Date.now()) {
  let last = null;
  for (const row of ledger?.records || []) {
    if (row.platform !== "dailymotion" || !row.ok || row.skipped) continue;
    const time = Date.parse(row.at || "");
    if (!Number.isFinite(time)) continue;
    if (!last || time > last.time) {
      last = { time, at: row.at, id: row.id || null, url: row.url || null, kind: row.kind || null, item: row.item || null };
    }
  }
  if (!last) return { blocked: false, last: null, nextAllowedUtc: null, nextAllowedBerlin: null };
  const next = last.time + DAILYMOTION_WINDOW_MS;
  const info = {
    at: last.at, id: last.id, url: last.url, kind: last.kind, item: last.item,
    nextAllowedUtc: new Date(next).toISOString(),
    nextAllowedBerlin: berlinTime(next),
  };
  return { blocked: now < next, last: info, nextAllowedUtc: info.nextAllowedUtc, nextAllowedBerlin: info.nextAllowedBerlin };
}

/**
 * Pick the one Dailymotion file for this window. If the last upload was the
 * Short, the Long goes first; if it was the Long, the Short goes first. A file
 * already in the ledger is never picked again.
 */
export function chooseDailymotionVideo(videos, ledger, now = Date.now()) {
  const state = dailymotionUploadState(ledger, now);
  if (state.blocked) {
    return { blocked: true, state, chosen: null, preferred: null, reason: "the 24-hour window is still closed" };
  }
  const eligible = (videos || []).filter((video) => video?.sha256 && !alreadyPublished(ledger, video.sha256, "dailymotion"));
  if (!eligible.length) {
    return { blocked: false, state, chosen: null, preferred: null, reason: "both files are already in the ledger" };
  }
  const lastKind = state.last?.kind;
  const preferred = lastKind === "short" ? "long" : lastKind === "long" ? "short" : "short";
  const chosen = eligible.find((video) => video.kind === preferred) || eligible[0];
  const reason = lastKind
    ? `the last upload was the ${lastKind}, so the ${preferred} goes first`
    : chosen.kind === preferred
      ? "the first file is the Short"
      : `the ${preferred} is not eligible, so the ${chosen.kind} goes first`;
  return { blocked: false, state, chosen, preferred, reason };
}

export function retryKey(episode, platform, kind, scope = "") {
  return `${episode || "?"}|${platform || "?"}|${kind || "?"}${scope ? `|${scope}` : ""}`;
}

/** Order pool files by the trend queue, then any leftovers. */
export function orderPoolsByQueue(pools = [], queue = []) {
  const items = (queue?.queue || []).filter((item) => item?.eligible !== false);
  const used = new Set();
  const ordered = [];
  for (const item of items) {
    const wanted = item.episode_slug || item.slug || "";
    const match = pools.find((pool) => !used.has(pool) && (
      (wanted && pool.slug === wanted) || (item.game && pool.game === item.game)
    ));
    if (match) {
      used.add(match);
      ordered.push(match);
    }
  }
  for (const pool of pools) if (!used.has(pool)) ordered.push(pool);
  return ordered;
}

/** The newest row for each episode|platform|kind. Reports must be newest first. */
export function latestReportRows(reports = []) {
  const rows = new Map();
  for (const report of reports) {
    for (const row of report?.rows || []) {
      const key = retryKey(report?.episode, row?.platform, row?.kind, row?.scope);
      if (!rows.has(key)) rows.set(key, row);
    }
  }
  return rows;
}

/**
 * What to do with one report row on the next run.
 *   done  - a real readback exists
 *   wait  - a platform limit has not expired yet
 *   retry - eligible now, and under the two-run cap
 *   cap   - two runs used; no third upload
 */
export function retryDecision({ row, state, now = Date.now(), ledger = null } = {}) {
  if (!row) return { action: "none", reason: "NO_ROW" };
  if (row.ok === true) return { action: "done", reason: row.skipped || "READBACK" };
  if (row.skipped === "RETRY_CAP") return { action: "cap", reason: "RETRY_CAP", attempts: Number(state?.attempts || MAX_RUN_ATTEMPTS) };
  if (row.platform === "dailymotion" && ledger) {
    const dm = dailymotionUploadState(ledger, now);
    if (dm.blocked) {
      return {
        action: "wait",
        reason: "DAILYMOTION_DAILY_UPLOAD_LIMIT",
        nextEligibleAt: dm.nextAllowedUtc,
        nextAction: `retry after ${dm.nextAllowedBerlin || dm.nextAllowedUtc}`,
      };
    }
  }
  const next = Date.parse(row.platformLimit?.nextAllowedUtc || row.nextEligibleAt || "");
  if (row.skipped === "PLATFORM_LIMIT") {
    if (Number.isFinite(next) && now < next) {
      return {
        action: "wait",
        reason: row.reason || "PLATFORM_LIMIT",
        nextEligibleAt: new Date(next).toISOString(),
        nextAction: `retry after ${row.platformLimit?.nextAllowedBerlin || new Date(next).toISOString()}`,
      };
    }
    return { action: "retry", reason: row.reason || "PLATFORM_LIMIT", attempts: Number(state?.attempts || 0) };
  }
  const attempts = Number(state?.attempts || 0);
  if (attempts >= MAX_RUN_ATTEMPTS) {
    return { action: "cap", reason: "RETRY_CAP", attempts, nextAction: "needs a person: two attempts used" };
  }
  return { action: "retry", reason: row.reason || "FAILED", attempts, nextAction: "retry once on the next run" };
}

/**
 * Fold one broadcast report into the durable retry state. A success removes the
 * row. A limit keeps the attempt count and records the next allowed time. A
 * failure adds one run attempt. A capped row stays capped.
 */
export function updateRetryState(state = {}, report = {}, now = Date.now()) {
  if (report.dryRun === true) return { ...state, updatedAt: new Date(now).toISOString() };
  const next = {
    version: 1,
    updatedAt: new Date(now).toISOString(),
    rows: { ...(state.rows || {}) },
  };
  const episode = report.episode || "?";
  for (const row of report.rows || []) {
    const key = retryKey(episode, row.platform, row.kind, row.scope);
    const prior = next.rows[key] || { attempts: 0 };
    if (row.ok === true) {
      delete next.rows[key];
      continue;
    }
    if (row.skipped === "THUMBNAIL_UNAVAILABLE" || row.unavailable === true || row.errorClass === "permission") {
      next.rows[key] = {
        ...prior,
        status: "unavailable",
        attempts: Number(prior.attempts || 0),
        lastReason: row.reason || "THUMBNAIL_PERMISSION_DENIED",
        requiredScope: row.requiredScope || prior.requiredScope || null,
        nextAction: row.nextAction || "fix the provider permission, then retry the custom thumbnail",
        updatedAt: next.updatedAt,
      };
      continue;
    }
    if (row.skipped === "RETRY_CAP") {
      next.rows[key] = {
        ...prior,
        status: "capped",
        attempts: Number(prior.attempts || MAX_RUN_ATTEMPTS),
        lastReason: row.reason || "RETRY_CAP",
        nextAction: row.nextAction || "needs a person: two attempts used",
        updatedAt: next.updatedAt,
      };
      continue;
    }
    if (row.skipped === "PLATFORM_LIMIT") {
      const nextAt = row.platformLimit?.nextAllowedUtc || row.nextEligibleAt || null;
      next.rows[key] = {
        ...prior,
        status: row.pending ? "pending" : "limited",
        attempts: Number(prior.attempts || 0),
        nextEligibleAt: nextAt,
        lastReason: row.reason || "PLATFORM_LIMIT",
        nextAction: row.nextAction || (nextAt ? `retry after ${nextAt}` : "retry on the next run"),
        updatedAt: next.updatedAt,
      };
      continue;
    }
    if (row.ok !== true) {
      const attempts = Number(prior.attempts || 0) + 1;
      next.rows[key] = {
        ...prior,
        status: attempts >= MAX_RUN_ATTEMPTS ? "capped" : "failed",
        attempts,
        lastReason: row.reason || "FAILED",
        nextAction: attempts >= MAX_RUN_ATTEMPTS ? "needs a person: two attempts used" : "retry once on the next run",
        updatedAt: next.updatedAt,
      };
    }
  }
  return next;
}

/**
 * True when this episode still has a platform/kind that can be attempted now.
 * A published hash, a capped row, a future limit, or a pending Dailymotion file
 * whose 24-hour window is closed does not count. The retry lane still sees it.
 */
export function episodeHasActionableWork({
  episode,
  videos = [],
  ledger = null,
  retryState = {},
  latestRows = new Map(),
  platforms = [],
  now = Date.now(),
} = {}) {
  for (const video of videos) {
    if (!video?.sha256) continue;
    for (const platform of platforms) {
      if (alreadyPublished(ledger, video.sha256, platform)) continue;
      const key = retryKey(episode, platform, video.kind);
      const state = retryState?.rows?.[key] || null;
      if (state?.status === "capped") continue;
      const row = latestRows.get(key) || (state ? {
        platform,
        kind: video.kind,
        ok: false,
        skipped: state.status === "limited" || state.status === "pending" ? "PLATFORM_LIMIT" : undefined,
        nextEligibleAt: state.nextEligibleAt || null,
        platformLimit: state.nextEligibleAt ? { nextAllowedUtc: state.nextEligibleAt } : null,
      } : null);
      if (!row) return true;
      if (retryDecision({ row, state, now, ledger }).action === "retry") return true;
    }
  }
  return false;
}

/**
 * What the upload queue can really attempt now for one episode. Returns
 * hasQueue=false for an episode without queue records (legacy path: all).
 * A withheld, capped, human or uploaded row is skipped so a run does no work
 * it cannot finish.
 */
export function dueBroadcastFilter(queue, episode, { now = Date.now(), skip = [] } = {}) {
  const items = Object.values(queue?.items || {}).filter((item) => item.episode === episode && item.scope === "video");
  if (!items.length) return { hasQueue: false, platforms: null, kinds: null, due: [] };
  const skipSet = new Set(skip);
  const due = [];
  for (const item of items) {
    if (item.state === "uploaded" || item.state === "uploading" || item.state === "failed" || item.needsHuman || item.neverReupload) continue;
    if (skipSet.has(`${item.platform}:${item.kind}`)) continue;
    const pendingEarliest = Date.parse(item.earliestAllowedUtc || "");
    if (item.state === "pending" && Number.isFinite(pendingEarliest) && pendingEarliest > now) continue;
    if (item.state === "withheld") {
      const earliest = Date.parse(item.earliestAllowedUtc || "");
      if (Number.isFinite(earliest)) {
        if (earliest > now) continue;
      } else if (item.reason !== "DAILYMOTION_ONE_FILE_PER_DAY") {
        // No wake time means a pause or another indefinite hold, not due work.
        continue;
      }
      if (item.reason === "DAILYMOTION_ONE_FILE_PER_DAY" && item.waitingFor) {
        const prior = queue.items[item.waitingFor];
        if (prior?.state !== "uploaded") continue;
        const priorAt = Date.parse(prior.uploadedAt || "");
        if (!Number.isFinite(priorAt) || priorAt + DAILYMOTION_WINDOW_MS > now) continue;
      }
    }
    due.push(item);
  }
  return {
    hasQueue: true,
    platforms: [...new Set(due.map((item) => item.platform))],
    kinds: [...new Set(due.map((item) => item.kind))],
    due: due.map((item) => `${item.episode}|${item.platform}|${item.kind}`),
  };
}

/**
 * Exit code for publish-window.mjs across platforms. A partial success exits 0
 * when at least one verified row went out and no uploaded row is unverified.
 * A missing broadcast report or an upload whose read-back failed stays a
 * failure. A guarded unresolved row with no other success is also a failure.
 */
export function publishWindowExitCode({ rows = [], childExit = 0, missingReport = false } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const okRows = list.filter((row) => row && row.ok === true);
  const unverifiedUploads = list.filter((row) => row && row.ok !== true && row.uploaded === true);
  const fatalRows = list.filter((row) => row && row.fatal === true);
  const unresolved = list.some((row) => row && row.ok !== true && row.reason === "WINDOW_UPLOAD_UNRESOLVED");
  if (missingReport || unverifiedUploads.length) return childExit || 2;
  if (fatalRows.length) return childExit || 1;
  if (okRows.length) return 0;
  if (childExit) return childExit;
  if (unresolved) return 1;
  return 0;
}

/** The `platform:kind` pairs the next broadcast must not touch. */
export function skipListForEpisode(state, episode) {
  const out = [];
  for (const [key, row] of Object.entries(state?.rows || {})) {
    if (row?.status !== "capped") continue;
    const [ep, platform, kind, scope] = key.split("|");
    if (ep !== episode || scope) continue;
    out.push(`${platform}:${kind}`);
  }
  return out.sort();
}

/**
 * Create the lock with O_EXCL. Returns { ok: true, path } or
 * { ok: false, held }. A stale lock is removed once and the create is retried.
 */
export function acquireLock(file, { now = Date.now(), staleMs = LOCK_STALE_MS, pid = process.pid } = {}) {
  mkdirSync(dirname(file), { recursive: true });
  const write = () => {
    const fd = openSync(file, "wx");
    try {
      writeSync(fd, `${JSON.stringify({ pid, at: new Date(now).toISOString(), host: process.env.HOSTNAME || "" })}\n`);
    } finally {
      closeSync(fd);
    }
  };
  try {
    write();
    return { ok: true, path: file, pid, at: new Date(now).toISOString() };
  } catch (err) {
    if (err?.code !== "EEXIST") throw err;
    let held = null;
    try {
      held = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      held = null;
    }
    const at = Date.parse(held?.at || "");
    if (Number.isFinite(at) && now - at < staleMs) {
      return { ok: false, path: file, held, reason: "LOCKED" };
    }
    try {
      unlinkSync(file);
    } catch {
      // Another run removed it first; the create below decides.
    }
    try {
      write();
      return { ok: true, path: file, pid, at: new Date(now).toISOString(), tookOver: true };
    } catch (again) {
      if (again?.code === "EEXIST") return { ok: false, path: file, held, reason: "LOCKED" };
      throw again;
    }
  }
}

export function releaseLock(handle) {
  if (!handle?.ok || !handle.path) return false;
  try {
    if (existsSync(handle.path)) unlinkSync(handle.path);
    return true;
  } catch {
    return false;
  }
}
