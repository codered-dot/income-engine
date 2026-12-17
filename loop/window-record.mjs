/**
 * Durable per-window publish record.
 *
 * One 24-hour window publishes one episode. A run can fail or be killed after
 * one platform went out and before the next one finishes. This file is the
 * clear record of that window:
 *   - which platform/kind went out (id and public url);
 *   - which did not, and why (withheld, failed, not attempted);
 *   - which upload was started but never confirmed (state "uploading").
 *
 * Safety rule: the next pass reads this record before any upload. A row that is
 * "uploaded" or "already_published" is never sent again. A row left in
 * "uploading" from an earlier run is never retried automatically; it becomes
 * WINDOW_UPLOAD_UNRESOLVED and needs a person to inspect the platform.
 * A crash or kill leaves the last written JSON on disk for the workflow's
 * always() commit step to put on main.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { berlinTime } from "./auto-policy.mjs";
import { readUploadQueue, withQueueLock, writeUploadQueue } from "./upload-queue.mjs";

export const WINDOW_RECORD_FILE = "loop/window-record.json";
export const WINDOW_UPLOAD_UNRESOLVED = "WINDOW_UPLOAD_UNRESOLVED";
export const WINDOW_ROW_STATES = ["planned", "uploading", "uploaded", "already_published", "withheld", "failed", "not_attempted"];

// A Dailymotion row stopped by the appeal pause is a known hold, not a failed
// attempt. Dailymotion stays paused until a person lifts it.
const BENIGN_WITHHOLD = new Set([
  "DAILYMOTION_PAUSED",
  "DAILYMOTION_APPEAL_PAUSED",
  "DAILYMOTION_REMOVED_NEVER_REUPLOAD",
]);

const iso = (value = Date.now()) => new Date(value).toISOString();
const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const clip = (value, max = 1200) => {
  const text = clean(value);
  return text ? text.slice(0, max) : null;
};

export const windowRowKey = (platform, kind) => `${platform}|${kind}`;

export function emptyWindowRecord() {
  return { version: 1, updatedAt: null, currentEpisode: null, windows: {} };
}

/** Compute the clear summary of one window from its rows. */
export function summarizeWindow(win) {
  const rows = Object.values(win?.rows || {});
  const wentOut = [];
  const didNotGoOut = [];
  const unresolved = [];
  for (const row of rows) {
    const item = {
      key: windowRowKey(row.platform, row.kind),
      platform: row.platform,
      kind: row.kind,
      state: row.state,
      reason: row.reason || null,
      detail: row.detail || null,
      id: row.id || null,
      url: row.url || null,
      nextAllowedUtc: row.nextAllowedUtc || null,
    };
    if (row.state === "uploaded" || row.state === "already_published") wentOut.push(item);
    else if (row.state === "uploading") unresolved.push(item);
    else didNotGoOut.push(item);
  }
  const pending = rows.some((row) => row.state === "planned" || row.state === "uploading");
  const done = rows.length > 0 && rows.every((row) =>
    row.state === "uploaded" || row.state === "already_published" || (row.state === "withheld" && BENIGN_WITHHOLD.has(row.reason)),
  );
  let status;
  if (win?.status === "in_progress" && pending) status = "in_progress";
  else if (done) status = "complete";
  else if (rows.length > 0 || win?.status === "partial") status = "partial";
  else status = win?.status || "planned";
  return {
    status,
    counts: {
      total: rows.length,
      wentOut: wentOut.length,
      didNotGoOut: didNotGoOut.length,
      unresolved: unresolved.length,
    },
    wentOut,
    didNotGoOut,
    unresolved,
  };
}

function refreshWindow(win) {
  const summary = summarizeWindow(win);
  win.status = summary.status;
  win.summary = summary;
  return summary;
}

function normalizeLoadedRow(key, row) {
  if (!row || typeof row !== "object") return null;
  const [platformKey, kindKey] = String(key).split("|");
  const state = WINDOW_ROW_STATES.includes(row.state) ? row.state : "planned";
  return {
    platform: String(row.platform || platformKey || ""),
    kind: String(row.kind || kindKey || ""),
    state,
    reason: row.reason || null,
    detail: row.detail || null,
    id: row.id || null,
    url: row.url || null,
    sha256: row.sha256 || null,
    claimId: row.claimId || null,
    nextAllowedUtc: row.nextAllowedUtc || null,
    firstAttemptedAt: row.firstAttemptedAt || null,
    attemptedAt: row.attemptedAt || null,
    finishedAt: row.finishedAt || null,
    updatedAt: row.updatedAt || null,
  };
}

export function readWindowRecord(root) {
  const path = join(root, WINDOW_RECORD_FILE);
  if (!existsSync(path)) return emptyWindowRecord();
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    const record = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    record.version = 1;
    record.updatedAt = record.updatedAt || null;
    record.currentEpisode = record.currentEpisode || null;
    record.windows = record.windows && typeof record.windows === "object" && !Array.isArray(record.windows) ? record.windows : {};
    for (const [episode, win] of Object.entries(record.windows)) {
      if (!win || typeof win !== "object" || Array.isArray(win)) {
        delete record.windows[episode];
        continue;
      }
      win.episode = win.episode || episode;
      win.rows = win.rows && typeof win.rows === "object" && !Array.isArray(win.rows) ? win.rows : {};
      const rows = {};
      for (const [key, row] of Object.entries(win.rows)) {
        const cleanRow = normalizeLoadedRow(key, row);
        if (cleanRow && cleanRow.platform && cleanRow.kind) rows[key] = cleanRow;
      }
      win.rows = rows;
      win.summary = summarizeWindow(win);
      win.status = win.summary.status;
    }
    return record;
  } catch {
    return emptyWindowRecord();
  }
}

export function writeWindowRecord(root, record, { now = Date.now() } = {}) {
  record.version = 1;
  record.updatedAt = iso(now);
  for (const win of Object.values(record.windows || {})) refreshWindow(win);
  const path = join(root, WINDOW_RECORD_FILE);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(tmp, path);
  return record;
}

function initialRow({ platform, kind, item = null, now }) {
  let state = "planned";
  let reason = null;
  let detail = null;
  if (item?.state === "uploaded" && item.id && item.url) {
    state = "uploaded";
    detail = `queue already uploaded at ${item.uploadedAt || "an earlier run"}`;
  } else if (item?.state === "withheld" && item.reason && item.reason !== "EPISODE_WINDOW") {
    state = "withheld";
    reason = item.reason;
    detail = item.detail || null;
  }
  return {
    platform,
    kind,
    state,
    reason,
    detail: clip(detail),
    id: item?.id || null,
    url: item?.url || null,
    sha256: item?.sha256 || null,
    claimId: null,
    nextAllowedUtc: item?.earliestAllowedUtc || null,
    firstAttemptedAt: null,
    attemptedAt: null,
    finishedAt: state === "uploaded" ? item?.uploadedAt || null : null,
    updatedAt: iso(now),
  };
}

/**
 * Start or resume the record for one episode/window. Existing rows are kept,
 * so a resumed window never loses the row that says an upload is in flight.
 */
export function ensureWindowRecord({
  root,
  episode,
  startedAt = null,
  nextAllowedUtc = null,
  queue = null,
  platforms = [],
  videos = [],
  now = Date.now(),
  dryRun = false,
}) {
  const record = readWindowRecord(root);
  record.currentEpisode = episode;
  const win = record.windows[episode] || {
    episode,
    status: "in_progress",
    createdAt: iso(now),
    startedAt: startedAt || iso(now),
    nextAllowedUtc: nextAllowedUtc || null,
    finishedAt: null,
    rows: {},
  };
  if (!win.startedAt) win.startedAt = startedAt || iso(now);
  if (nextAllowedUtc) win.nextAllowedUtc = nextAllowedUtc;
  win.status = "in_progress";
  win.finishedAt = null;
  win.rows = win.rows && typeof win.rows === "object" ? win.rows : {};

  const queued = Object.values(queue?.items || {}).filter((item) => item?.episode === episode && item.scope === "video");
  if (queued.length) {
    for (const item of queued) {
      const key = windowRowKey(item.platform, item.kind);
      if (!win.rows[key]) win.rows[key] = initialRow({ platform: item.platform, kind: item.kind, item, now });
    }
  } else {
    for (const platform of platforms) {
      for (const video of videos) {
        const key = windowRowKey(platform, video.kind);
        if (!win.rows[key]) win.rows[key] = initialRow({ platform, kind: video.kind, now });
      }
    }
  }
  if (!win.rows || Object.keys(win.rows).length === 0) {
    for (const platform of platforms) {
      for (const video of videos) {
        const key = windowRowKey(platform, video.kind);
        if (!win.rows[key]) win.rows[key] = initialRow({ platform, kind: video.kind, now });
      }
    }
  }
  record.windows[episode] = win;
  refreshWindow(win);
  if (!dryRun) writeWindowRecord(root, record, { now });
  return { record, window: win, path: join(root, WINDOW_RECORD_FILE) };
}

/**
 * Write one row transition immediately. Used before an upload starts
 * (state "uploading") and right after the public read-back passes
 * (state "uploaded") so a crash between those lines leaves a clear record.
 */
export function setWindowRow({
  root,
  episode,
  platform,
  kind,
  state,
  reason = null,
  detail = null,
  id = undefined,
  url = undefined,
  sha256 = undefined,
  claimId = undefined,
  nextAllowedUtc = undefined,
  now = Date.now(),
  dryRun = false,
}) {
  if (!WINDOW_ROW_STATES.includes(state)) throw new Error(`WINDOW_ROW_STATE_BAD ${state}`);
  const record = readWindowRecord(root);
  record.currentEpisode = episode;
  const win = record.windows[episode] || {
    episode,
    status: "in_progress",
    createdAt: iso(now),
    startedAt: iso(now),
    nextAllowedUtc: null,
    finishedAt: null,
    rows: {},
  };
  record.windows[episode] = win;
  win.rows = win.rows && typeof win.rows === "object" ? win.rows : {};
  const key = windowRowKey(platform, kind);
  const existing = normalizeLoadedRow(key, win.rows[key]) || initialRow({ platform, kind, now });
  const final = existing.state === "uploaded" || existing.state === "already_published";
  if (final && state !== "uploaded" && state !== "already_published") {
    return existing;
  }
  const row = { ...existing, platform, kind, state };
  if (state === "uploading" || state === "uploaded" || state === "already_published") row.reason = null;
  else row.reason = reason || existing.reason || null;
  row.detail = clip(detail) || (state === "uploading" || state === "uploaded" || state === "already_published" ? null : existing.detail || null);
  if (id !== undefined) row.id = id;
  if (url !== undefined) row.url = url;
  if (sha256 !== undefined) row.sha256 = sha256;
  if (claimId !== undefined) row.claimId = claimId;
  if (nextAllowedUtc !== undefined) row.nextAllowedUtc = nextAllowedUtc;
  if (state === "uploading") {
    row.firstAttemptedAt = row.firstAttemptedAt || row.attemptedAt || iso(now);
    row.attemptedAt = iso(now);
    row.finishedAt = null;
  } else if (state === "uploaded" || state === "already_published" || state === "withheld" || state === "failed") {
    row.finishedAt = iso(now);
  } else if (state === "planned") {
    row.finishedAt = null;
  }
  row.updatedAt = iso(now);
  win.rows[key] = row;
  win.status = "in_progress";
  win.finishedAt = null;
  refreshWindow(win);
  if (!dryRun) writeWindowRecord(root, record, { now });
  return row;
}

/**
 * Guard before a new upload attempt. Rows already recorded as out are never
 * sent again. A row left "uploading" is an unresolved prior attempt and must
 * be inspected by a person, not retried automatically.
 */
export function guardWindowRow(record, episode, platform, kind) {
  const row = record?.windows?.[episode]?.rows?.[windowRowKey(platform, kind)] || null;
  if (!row) return { blocked: false, kind: null, row: null, detail: null };
  if (row.state === "uploaded" || row.state === "already_published") {
    if (!row.id || !row.url) {
      return {
        blocked: true,
        kind: "UNRESOLVED",
        reason: WINDOW_UPLOAD_UNRESOLVED,
        row,
        detail: `window record (${episode}) says ${platform} ${kind} is ${row.state} but has no id/url; inspect the platform before any retry`,
      };
    }
    return {
      blocked: true,
      kind: "ALREADY_PUBLISHED",
      reason: row.state,
      row,
      detail: `window record (${episode}) already holds ${platform} ${kind} as ${row.state}: ${row.id} ${row.url}; no second upload`,
    };
  }
  if (row.state === "uploading") {
    return {
      blocked: true,
      kind: "UNRESOLVED",
      reason: WINDOW_UPLOAD_UNRESOLVED,
      row,
      detail: `window record (${episode}) shows ${platform} ${kind} upload started at ${row.attemptedAt || row.updatedAt || "an earlier run"} and never confirmed; no automatic retry to avoid a duplicate; inspect the platform before another attempt`,
    };
  }
  return { blocked: false, kind: null, row, detail: null };
}

function mappedRow(row) {
  if (!row || row.scope === "thumbnail") return null;
  if (row.kind !== "short" && row.kind !== "long") return null;
  if (row.ok === true) {
    if (row.skipped === "DRY_RUN") return null;
    if (row.skipped === "ALREADY_PUBLISHED") {
      return {
        state: "already_published",
        reason: null,
        detail: row.detail || "already published",
        id: row.id || null,
        url: row.url || null,
      };
    }
    if (row.id && row.url) {
      return { state: "uploaded", reason: null, detail: row.detail || "uploaded and read back", id: row.id, url: row.url };
    }
    return null;
  }
  if (row.uploaded === true && row.ok !== true) {
    // An upload returned an id but its public read-back failed: the platform
    // may hold the file, so this row stays unresolved and is never retried
    // automatically.
    return {
      state: "uploading",
      reason: WINDOW_UPLOAD_UNRESOLVED,
      detail: row.detail || "an upload returned an id but its public read-back failed; inspect the platform before any retry",
    };
  }
  if (row.reason === "QUEUE_UPLOADING" || row.reason === WINDOW_UPLOAD_UNRESOLVED || row.state === "uploading") {
    return { state: "uploading", reason: row.reason || WINDOW_UPLOAD_UNRESOLVED, detail: row.detail || null };
  }
  if (row.skipped === "PLATFORM_LIMIT" || row.skipped === "NEVER_REUPLOAD") {
    return {
      state: "withheld",
      reason: row.reason || row.skipped,
      detail: row.detail || null,
      nextAllowedUtc: row.platformLimit?.nextAllowedUtc || row.nextEligibleAt || null,
    };
  }
  if (row.skipped === "RETRY_CAP" || row.skipped === "FAILED") {
    return { state: "failed", reason: row.reason || row.skipped, detail: row.detail || null };
  }
  return { state: "failed", reason: row.reason || row.skipped || "FAILED", detail: row.detail || null };
}

/** Fold one platform's broadcast report rows into the durable window record. */
export function applyBroadcastRowsToWindow({
  root,
  episode,
  rows = [],
  now = Date.now(),
  dryRun = false,
}) {
  const record = readWindowRecord(root);
  const win = record.windows[episode];
  if (!win) return null;
  let changed = false;
  for (const row of rows || []) {
    if (!row) continue;
    if ((row.kind === "?" || !row.kind) && row.reason === "RUN_FAILED" && row.platform) {
      for (const existing of Object.values(win.rows)) {
        if (existing.platform !== row.platform || existing.state !== "planned") continue;
        existing.state = "failed";
        existing.reason = "RUN_FAILED";
        existing.detail = clip(row.detail) || "platform run failed before a result was recorded";
        existing.finishedAt = iso(now);
        existing.updatedAt = iso(now);
        changed = true;
      }
      continue;
    }
    const next = mappedRow(row);
    if (!next) continue;
    const key = windowRowKey(row.platform, row.kind);
    const existing = normalizeLoadedRow(key, win.rows[key]) || initialRow({ platform: row.platform, kind: row.kind, now });
    if (existing.state === "uploaded" || existing.state === "already_published") {
      if (next.state !== "uploaded" && next.state !== "already_published") continue;
    }
    // A reported failure before any upload id (for example an empty form or a
    // missing claim id) moves the row from uploading to failed so the retry lane
    // can try it once more. A row with an upload id stays uploading (mapped
    // above), and a missing report leaves uploading untouched.
    const updated = {
      ...existing,
      ...next,
      platform: row.platform,
      kind: row.kind,
      updatedAt: iso(now),
    };
    if (next.state === "uploading") {
      updated.firstAttemptedAt = existing.firstAttemptedAt || existing.attemptedAt || iso(now);
      updated.attemptedAt = existing.attemptedAt || iso(now);
      updated.finishedAt = null;
    } else if (next.state === "uploaded" || next.state === "already_published" || next.state === "withheld" || next.state === "failed") {
      updated.finishedAt = iso(now);
    }
    win.rows[key] = updated;
    changed = true;
  }
  if (changed) {
    record.currentEpisode = episode;
    writeWindowRecord(root, record, { now });
  }
  return win;
}

/**
 * Close the window record after the broadcast run. A row that was planned but
 * got no result is recorded as not attempted, never silently dropped.
 */
export function finalizeWindowRecord({ root, episode, now = Date.now(), dryRun = false }) {
  const record = readWindowRecord(root);
  const win = record.windows[episode];
  if (!win) return null;
  for (const row of Object.values(win.rows || {})) {
    if (row.state !== "planned") continue;
    row.state = "not_attempted";
    row.reason = "NOT_ATTEMPTED";
    row.detail = "no result was recorded in this broadcast run; the queue still holds the row";
    row.finishedAt = iso(now);
    row.updatedAt = iso(now);
  }
  win.status = "in_progress";
  win.finishedAt = iso(now);
  const summary = summarizeWindow(win);
  if (summary.unresolved.length) summary.status = "partial";
  win.status = summary.status;
  win.summary = summary;
  record.currentEpisode = episode;
  if (!dryRun) writeWindowRecord(root, record, { now });
  return win;
}

/**
 * When one episode opens a new rolling 24-hour window, keep every other
 * episode's queued video rows withheld until the window closes. Only rows
 * already queued for a future window (reason EPISODE_WINDOW) move; legacy
 * pending rows and Dailymotion pause/removal reasons are left untouched.
 */
export function withholdOtherEpisodesForWindow(queue, { owner, nextAllowedUtc, now = Date.now(), detail = null } = {}) {
  if (!queue?.items || !owner) return [];
  const nextMs = Date.parse(nextAllowedUtc || "");
  if (!Number.isFinite(nextMs)) return [];
  const nextIso = iso(nextMs);
  const changed = [];
  for (const [key, item] of Object.entries(queue.items)) {
    if (item.scope !== "video" || item.episode === owner) continue;
    if (item.reason !== "EPISODE_WINDOW") continue;
    if (item.state === "uploaded" || item.state === "uploading" || item.state === "failed" || item.needsHuman || item.neverReupload) continue;
    if (item.platform === "dailymotion" && ["DAILYMOTION_PAUSED", "DAILYMOTION_APPEAL_PAUSED", "DAILYMOTION_REMOVED_NEVER_REUPLOAD"].includes(item.reason)) continue;
    item.state = "withheld";
    item.reason = "EPISODE_WINDOW";
    item.detail = detail || `Rolling 24-hour episode window belongs to ${owner} until ${nextIso}; this file waits for the window. No upload happened.`;
    item.earliestAllowedUtc = nextIso;
    item.earliestAllowedBerlin = berlinTime(nextMs);
    item.needsHuman = false;
    item.nextAction = `ready to upload when the episode window opens at ${nextIso}`;
    item.updatedAt = iso(now);
    changed.push(key);
  }
  return changed;
}

/** Store wrapper: serialise the read-modify-write with the queue lock. */
export async function withholdOtherEpisodesForWindowInStore(root, { owner, nextAllowedUtc, now = Date.now(), detail = null } = {}) {
  return withQueueLock(root, async () => {
    const queue = await readUploadQueue(root);
    const changed = withholdOtherEpisodesForWindow(queue, { owner, nextAllowedUtc, now, detail });
    if (changed.length) {
      queue.updated_at = iso(now);
      await writeUploadQueue(root, queue);
    }
    return changed;
  }, { now });
}
