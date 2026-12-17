/**
 * Durable per-platform upload queue.
 *
 * One record exists for every (episode, platform, kind) video upload, plus one
 * record for each YouTube custom thumbnail (scope=thumbnail). The states are:
 *
 *   pending   - ready to try at the next loop run
 *   uploading - claimed by one run; no other run may touch it
 *   uploaded  - published and read back; never uploaded again
 *   withheld  - waiting for a platform window, a dependency, or a person
 *
 * A platform limit is never a lost link. It becomes withheld with the earliest
 * allowed time the platform gave us. When that time arrives the next run claims
 * the item on its own.
 *
 * Duplicate safety: the ledger is the hash record and this queue is the claim
 * record. A claim is a file-locked read-modify-write, so two overlapping runs
 * cannot both claim the same item. A ledger match always wins over a pending
 * queue item.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { alreadyPublished } from "./ledger-guard.mjs";
import { berlinTime, dailymotionUploadState } from "./auto-policy.mjs";
import {
  THUMBNAIL_FAILED,
  THUMBNAIL_PERMISSION_DENIED,
  THUMBNAIL_TRANSIENT_ERROR,
  THUMBNAIL_UNAVAILABLE,
  classifyThumbnailFailure,
  isThumbnailUnavailable,
} from "./thumbnail-errors.mjs";
// Platform order, kept free of browser imports so link-health runs without Playwright.
const ORDER = ["youtube", "rumble", "dailymotion", "tiktok", "odysee"];

export const UPLOAD_QUEUE_FILE = "loop/upload-queue.json";
export const QUEUE_LOCK_FILE = "loop/upload-queue.lock";
// S7: manual human fallback drops live in their own file, never in loop/upload-queue.json.
export const HUMAN_PUBLISH_QUEUE_FILE = "os/state/human-publish-queue.json";
export const HANDED_OFF_TO_HUMAN_QUEUE = "HANDED_OFF_TO_HUMAN_QUEUE";
export const HUMAN_TRIGGER_REASONS = Object.freeze([
  "persistent_dns_failure",
  "bot_guard_403",
  "cloudflare_challenge",
  "captcha_required",
  "api_upload_lock",
]);
export const HUMAN_FALLBACK_MODES = Object.freeze({
  rumble: "RUMBLE_STUDIO_DROP_BUNDLE",
  odysee: "ODYSEE_STAGED_HUMAN_UPLOAD",
});
export const HUMAN_ONE_TAP_UPLOAD_URLS = Object.freeze({
  rumble: "https://rumble.com/upload.php",
  odysee: "https://odysee.com/$/upload",
});
export const HUMAN_QUEUE_EXPIRES_MS = 72 * 60 * 60 * 1000;
export const QUEUE_STATES = ["pending", "uploading", "uploaded", "withheld", "failed", HANDED_OFF_TO_HUMAN_QUEUE];
export const FAILED_QUEUE_REASONS = new Set([
  "NO_VIDEO_ID_AFTER_UPLOAD",
  "NOT_A_PUBLIC_LINK",
  "READBACK_FAILED",
  "READBACK_MISMATCH",
  "READBACK_NOT_PUBLIC",
  "DUPLICATE_UPLOAD_ID",
  "DEAD_LINK",
]);
export const DAILYMOTION_PAUSE_FILE = "loop/dailymotion-pause.json";
export const DAY_MS = 24 * 60 * 60 * 1000;
export const THUMBNAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

const nowIso = (value = Date.now()) => new Date(value).toISOString();
const parseMs = (value) => {
  const ms = Date.parse(value || "");
  return Number.isFinite(ms) ? ms : NaN;
};

export function queueKey(episode, platform, kind, scope = "video") {
  const base = `${episode || "?"}|${platform || "?"}|${kind || "?"}`;
  return scope === "thumbnail" ? `${base}|thumbnail` : base;
}

export function emptyQueue() {
  return { version: 1, updated_at: null, items: {} };
}

function normalizeItem(item) {
  const scope = item.scope === "thumbnail" ? "thumbnail" : "video";
  const earliestAllowedUtc = item.earliestAllowedUtc || null;
  return {
    episode: String(item.episode || ""),
    platform: String(item.platform || ""),
    kind: String(item.kind || ""),
    scope,
    sha256: item.sha256 || null,
    state: QUEUE_STATES.includes(item.state) ? item.state : "pending",
    reason: item.reason || null,
    detail: item.detail || null,
    attempts: Number(item.attempts || 0),
    earliestAllowedUtc,
    earliestAllowedBerlin: earliestAllowedUtc ? item.earliestAllowedBerlin || berlinTime(earliestAllowedUtc) : null,
    lastAttemptAt: item.lastAttemptAt || null,
    uploadedAt: item.uploadedAt || null,
    id: item.id || null,
    url: item.url || null,
    videoId: item.videoId || null,
    thumbPath: item.thumbPath || null,
    waitingFor: item.waitingFor || null,
    waitingForVideo: Boolean(item.waitingForVideo),
    needsHuman: Boolean(item.needsHuman),
    readBack: Boolean(item.readBack),
    verified: Boolean(item.verified),
    claimId: item.claimId || null,
    neverReupload: Boolean(item.neverReupload),
    ...(item.linkHealth && typeof item.linkHealth === "object" ? { linkHealth: item.linkHealth } : {}),
    nextAction: item.nextAction || null,
    ...(item.unavailable ? { unavailable: true } : {}),
    ...(item.requiredScope ? { requiredScope: String(item.requiredScope) } : {}),
    ...(item.failedCall ? { failedCall: String(item.failedCall) } : {}),
    ...(Number.isFinite(Number(item.providerStatus)) && Number(item.providerStatus) > 0 ? { providerStatus: Number(item.providerStatus) } : {}),
    ...(item.releaseSlotUtc ? { releaseSlotUtc: String(item.releaseSlotUtc) } : {}),
    updatedAt: item.updatedAt || null,
    ...(item.episodeDir ? { episodeDir: String(item.episodeDir) } : {}),
    ...(item.filePath ? { filePath: String(item.filePath) } : {}),
    ...(Number.isFinite(Number(item.fileBytes)) && Number(item.fileBytes) > 0 ? { fileBytes: Number(item.fileBytes) } : {}),
    ...(item.webPath ? { webPath: String(item.webPath) } : {}),
    ...(item.manifestPath ? { manifestPath: String(item.manifestPath) } : {}),
    ...(Array.isArray(item.webParts) ? { webParts: item.webParts } : {}),
    ...(Array.isArray(item.webFiles) ? { webFiles: item.webFiles } : {}),
    ...(item.metadata && typeof item.metadata === "object" && !Array.isArray(item.metadata) ? { metadata: item.metadata } : {}),
    ...(item.trendEvidenceUrl ? { trendEvidenceUrl: String(item.trendEvidenceUrl) } : {}),
    ...(item.humanQueueId ? { humanQueueId: String(item.humanQueueId) } : {}),
    ...(item.postWindowUtc ? { postWindowUtc: String(item.postWindowUtc) } : {}),
    ...(item.attributionText ? { attributionText: String(item.attributionText) } : {}),
    ...(item.videoDownloadUrl ? { videoDownloadUrl: String(item.videoDownloadUrl) } : {}),
    ...(item.thumbnailDownloadUrl ? { thumbnailDownloadUrl: String(item.thumbnailDownloadUrl) } : {}),
    ...(item.thumbnailSha256 ? { thumbnailSha256: String(item.thumbnailSha256) } : {}),
    ...(item.releaseTag ? { releaseTag: String(item.releaseTag) } : {}),
    ...(Array.isArray(item.tags) ? { tags: item.tags.map(String) } : {}),
    ...(Array.isArray(item.hashtags) ? { hashtags: item.hashtags.map(String) } : {}),
    ...(item.description ? { description: String(item.description) } : {}),
    ...(item.assetUrl ? { assetUrl: String(item.assetUrl) } : {}),
    ...(item.localAsset ? { localAsset: String(item.localAsset) } : {}),
    ...(item.bundleAssets && typeof item.bundleAssets === "object" && !Array.isArray(item.bundleAssets) ? { bundleAssets: item.bundleAssets } : {}),
  };
}

export function normalizeQueue(data) {
  const source = data && typeof data === "object" ? data : {};
  const items = {};
  const rawItems = source.items && typeof source.items === "object" && !Array.isArray(source.items)
    ? Object.entries(source.items)
    : Array.isArray(source.items)
      ? source.items.map((item) => [queueKey(item?.episode, item?.platform, item?.kind, item?.scope), item])
      : [];
  for (const [key, raw] of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = normalizeItem(raw);
    if (!item.episode || !item.platform || !item.kind) continue;
    items[key] = item;
  }
  return { version: 1, updated_at: source.updated_at || null, items };
}

export async function readUploadQueue(root) {
  const path = join(root, UPLOAD_QUEUE_FILE);
  if (!existsSync(path)) return emptyQueue();
  try {
    return normalizeQueue(JSON.parse(await readFile(path, "utf8")));
  } catch {
    return emptyQueue();
  }
}

export async function writeUploadQueue(root, queue) {
  const path = join(root, UPLOAD_QUEUE_FILE);
  const clean = normalizeQueue(queue);
  clean.updated_at = clean.updated_at || new Date().toISOString();
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(clean, null, 2)}\n`);
  renameSync(tmp, path);
  return path;
}

/** Read os/state/human-publish-queue.json (array of S7 HumanPublishQueueItem records). */
export async function readHumanPublishQueue(root) {
  const path = join(root, HUMAN_PUBLISH_QUEUE_FILE);
  if (!existsSync(path)) return [];
  try {
    const data = JSON.parse(await readFile(path, "utf8"));
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.items)) return data.items;
    return [];
  } catch {
    return [];
  }
}

export async function writeHumanPublishQueue(root, records) {
  const path = join(root, HUMAN_PUBLISH_QUEUE_FILE);
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(Array.isArray(records) ? records : [], null, 2)}\n`);
  renameSync(tmp, path);
  return path;
}

/**
 * S7 trigger detector: persistent DNS, bot guard 403, Cloudflare challenge,
 * CAPTCHA, or API upload lock on a rumble/odysee upload.
 */
export function detectHumanHandoffTrigger({ platform = "", reason = "", detail = "", triggerReason = null, attempts = 0 } = {}) {
  const p = String(platform || "").toLowerCase();
  if (!HUMAN_FALLBACK_MODES[p]) return null;
  const explicit = HUMAN_TRIGGER_REASONS.includes(triggerReason) ? triggerReason : null;
  const text = `${reason || ""} ${detail || ""}`.toLowerCase();
  let detected = explicit;
  if (!detected) {
    if (/enotfound|eai_again|getaddrinfo|name_not_resolved|\bdns\b|dns failure/.test(text)) detected = "persistent_dns_failure";
    else if (/cloudflare|cf-chl|just a moment|challenge platform/.test(text)) detected = "cloudflare_challenge";
    else if (/captcha|hcaptcha|recaptcha|turnstile/.test(text)) detected = "captcha_required";
    else if (/bot.?guard|bot detection|\b403\b|forbidden/.test(text)) detected = "bot_guard_403";
    else if (/api.?upload.?lock|partner.?lock|upload.?lock|account.?lock/.test(text)) detected = "api_upload_lock";
  }
  if (!detected) return null;
  const persistent = Boolean(explicit) || Number(attempts || 0) >= 1 || /persistent|repeated|again|retry|timeout/.test(text);
  return persistent ? detected : null;
}

/** Build the S7 HumanPublishQueueItem record for a handed-off queue row. */
export function buildHumanPublishQueueItem(item, { triggerReason, now = Date.now(), humanQueue = null } = {}) {
  const platform = String(item.platform || "").toLowerCase();
  if (!HUMAN_FALLBACK_MODES[platform] || !HUMAN_TRIGGER_REASONS.includes(triggerReason)) return null;
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const nowIsoStr = new Date(nowMs).toISOString();
  const datePart = nowIsoStr.slice(0, 10).replace(/-/g, "");
  const q = humanQueue && typeof humanQueue === "object" ? humanQueue : {};
  const slugBase = `${item.episode || "episode"}-${platform}-${item.kind || "long"}`.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "episode";
  const bundle = { ...(item.bundleAssets && typeof item.bundleAssets === "object" ? item.bundleAssets : {}), ...(q.bundleAssets && typeof q.bundleAssets === "object" ? q.bundleAssets : {}) };
  const releaseTag = bundle.release_tag || item.releaseTag || `episode-${item.episode || "unknown"}-${item.kind || "long"}`;
  const httpUrl = (v) => (typeof v === "string" && /^https?:\/\//.test(v) ? v : "");
  const bundleAssets = {
    release_tag: String(releaseTag),
    video_download_url: bundle.video_download_url || httpUrl(item.videoDownloadUrl) || httpUrl(item.webPath) || httpUrl(item.url),
    video_local_path: String(bundle.video_local_path || item.filePath || item.localAsset || item.assetUrl || item.manifestPath || ""),
    video_sha256: String(bundle.video_sha256 || item.sha256 || ""),
    thumbnail_download_url: bundle.thumbnail_download_url || httpUrl(item.thumbnailDownloadUrl) || httpUrl(item.thumbnailUrl),
    thumbnail_local_path: String(bundle.thumbnail_local_path || item.thumbPath || item.thumbnailPath || ""),
    thumbnail_sha256: String(bundle.thumbnail_sha256 || item.thumbnailSha256 || item.thumbSha256 || ""),
  };
  const cp = { ...(item.metadata && typeof item.metadata === "object" ? item.metadata : {}), ...(q.copyPasteMetadata && typeof q.copyPasteMetadata === "object" ? q.copyPasteMetadata : {}) };
  const copyPasteMetadata = {
    title: String(cp.title || item.title || item.episode || ""),
    description: String(cp.description || item.description || ""),
    tags: Array.isArray(cp.tags) ? cp.tags.map(String) : Array.isArray(item.tags) ? item.tags.map(String) : [],
    hashtags: Array.isArray(cp.hashtags) ? cp.hashtags.map(String) : Array.isArray(item.hashtags) ? item.hashtags.map(String) : [],
    category: String(cp.category || "Gaming"),
    licensing: String(cp.licensing || (platform === "rumble" ? "non_exclusive" : "")),
    claim_slug: cp.claim_slug !== undefined ? cp.claim_slug : (platform === "odysee" ? slugBase.replace(/_/g, "-").slice(0, 60) : null),
    attribution_text: String(cp.attribution_text || item.attributionText || ""),
  };
  return {
    schema_version: "2026.12.1",
    queue_id: `hpq_${datePart}_${slugBase}`,
    episode_id: String(q.episodeId || item.episode || ""),
    platform,
    format: item.kind === "short" ? "short" : "long",
    fallback_mode: HUMAN_FALLBACK_MODES[platform],
    trigger_reason: triggerReason,
    status: "PENDING_HUMAN",
    created_at_utc: nowIsoStr,
    expires_at_utc: q.expiresAtUtc || new Date(nowMs + HUMAN_QUEUE_EXPIRES_MS).toISOString(),
    one_tap_upload_url: q.oneTapUploadUrl || HUMAN_ONE_TAP_UPLOAD_URLS[platform],
    bundle_assets: bundleAssets,
    copy_paste_metadata: copyPasteMetadata,
    post_window_utc: String(q.postWindowUtc || item.postWindowUtc || cp.post_window_utc || ""),
    human_completion_receipt: null,
  };
}

/** Append one S7 record under the human publish queue path. */
export async function appendHumanPublishQueue(root, record) {
  if (!record || typeof record !== "object") return null;
  const records = await readHumanPublishQueue(root);
  if (!records.some((r) => r?.queue_id === record.queue_id)) records.push(record);
  await writeHumanPublishQueue(root, records);
  return record;
}

/** Read the Dailymotion appeal pause. Missing file means no pause. */
export async function readDailymotionPause(root) {
  const path = join(root, DAILYMOTION_PAUSE_FILE);
  if (!existsSync(path)) return null;
  try {
    const data = JSON.parse(await readFile(path, "utf8"));
    if (!data || data.paused !== true) return null;
    return data;
  } catch {
    return null;
  }
}

const matchesRemovedUpload = (pause, item) => {
  const removed = pause?.removed || null;
  if (!removed) return false;
  if (removed.sha256 && item.sha256 && String(removed.sha256).toLowerCase() === String(item.sha256).toLowerCase()) return true;
  if (removed.episode && removed.kind && removed.episode === item.episode && removed.kind === item.kind) return true;
  if (removed.key && removed.key === queueKey(item.episode, item.platform, item.kind)) return true;
  return false;
};

function lockHeld(file, now, staleMs) {
  try {
    const held = JSON.parse(readFileSync(file, "utf8"));
    const at = parseMs(held?.at);
    return Number.isFinite(at) && now - at < staleMs ? held : null;
  } catch {
    return null;
  }
}

/** Serialize a queue read-modify-write across processes. */
export async function withQueueLock(root, fn, { now = Date.now(), staleMs = 60_000, tries = 240 } = {}) {
  const file = join(root, QUEUE_LOCK_FILE);
  mkdirSync(dirname(file), { recursive: true });
  let acquired = false;
  for (let i = 0; i < tries; i += 1) {
    try {
      const fd = openSync(file, "wx");
      try {
        writeSync(fd, `${JSON.stringify({ pid: process.pid, at: nowIso(now) })}\n`);
      } finally {
        closeSync(fd);
      }
      acquired = true;
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      let stale = false;
      try {
        const held = JSON.parse(readFileSync(file, "utf8"));
        const at = parseMs(held?.at);
        stale = !Number.isFinite(at) || now - at >= staleMs;
      } catch {
        stale = true;
      }
      if (stale) {
        try { unlinkSync(file); } catch { /* another process won the race */ }
        continue;
      }
      await new Promise((done) => setTimeout(done, 25));
    }
  }
  if (!acquired) {
    const held = lockHeld(file, now, staleMs);
    throw new Error(`QUEUE_LOCKED ${held?.pid || "another run"}`);
  }
  try {
    return await fn();
  } finally {
    try { if (existsSync(file)) unlinkSync(file); } catch { /* best effort */ }
  }
}

/**
 * Create any missing records for one episode. Existing state is never reset.
 */
export function ensureEpisodeQueue(queue, { episode, platforms = ORDER, videos = [], thumbnails = true } = {}) {
  if (!queue.items) queue.items = {};
  const byKind = new Map((videos || []).map((video) => [video.kind, video]));
  const kinds = ["short", "long"];
  for (const platform of platforms) {
    for (const kind of kinds) {
      const video = byKind.get(kind) || {};
      const key = queueKey(episode, platform, kind);
      const existing = queue.items[key];
      const item = existing || normalizeItem({ episode, platform, kind, scope: "video", releaseSlotUtc: new Date().toISOString() });
      item.episode = episode;
      item.platform = platform;
      item.kind = kind;
      item.scope = "video";
      if (video.sha256 && (!item.sha256 || item.state !== "uploaded")) item.sha256 = video.sha256;
      queue.items[key] = normalizeItem(item);

      if (platform === "youtube" && thumbnails) {
        const thumbKey = queueKey(episode, platform, kind, "thumbnail");
        const existingThumb = queue.items[thumbKey];
        const thumb = existingThumb || normalizeItem({ episode, platform, kind, scope: "thumbnail" });
        thumb.episode = episode;
        thumb.platform = platform;
        thumb.kind = kind;
        thumb.scope = "thumbnail";
        if (video.sha256 && (!thumb.sha256 || thumb.state !== "uploaded")) thumb.sha256 = video.sha256;
        if (queue.items[key]?.state !== "uploaded") thumb.waitingForVideo = existingThumb ? thumb.waitingForVideo : true;
        queue.items[thumbKey] = normalizeItem(thumb);
      }
    }
  }
  return queue;
}

/** Mark queue items uploaded when the ledger already holds their hash. */
export function syncQueueFromLedger(queue, ledger) {
  if (!queue?.items) return queue;
  for (const item of Object.values(queue.items)) {
    if (item.scope !== "video" || !item.sha256) continue;
    const prior = alreadyPublished(ledger, item.sha256, item.platform);
    if (!prior) continue;
    if (item.state !== "uploaded" || item.id !== prior.id || item.url !== prior.url) {
      item.state = "uploaded";
      item.reason = null;
      item.detail = `ledger hash match: ${prior.id} was read back on an earlier run`;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.id = prior.id;
      item.url = prior.url;
      item.uploadedAt = prior.at || item.uploadedAt || null;
      item.readBack = true;
      item.verified = true;
      item.needsHuman = false;
      item.claimId = null;
    }
    const thumbKey = queueKey(item.episode, item.platform, item.kind, "thumbnail");
    const thumb = queue.items[thumbKey];
    if (thumb && thumb.state !== "uploaded") {
      thumb.waitingForVideo = false;
      thumb.waitingFor = null;
      thumb.videoId = thumb.videoId || prior.id || null;
      thumb.url = thumb.url || prior.url || null;
    }
  }
  return queue;
}

/** Put matching pending/withheld items on a platform known-limit wait. */
export function applyPlatformLimit(queue, {
  platform,
  code,
  nextAllowedUtc,
  nextAllowedBerlin = null,
  detail = null,
  scope = "video",
  episode = null,
  kinds = null,
  excludeKey = null,
} = {}) {
  if (!queue?.items || !platform || !code) return [];
  const nextMs = parseMs(nextAllowedUtc);
  if (!Number.isFinite(nextMs)) return [];
  const berlin = nextAllowedBerlin || berlinTime(nextMs);
  const changed = [];
  for (const [key, item] of Object.entries(queue.items)) {
    if (item.platform !== platform || item.scope !== scope) continue;
    if (episode && item.episode !== episode) continue;
    if (kinds && !kinds.includes(item.kind)) continue;
    if (excludeKey && key === excludeKey) continue;
    if (item.state === "uploaded" || item.state === "uploading" || item.state === "failed" || item.neverReupload) continue;
    if (item.unavailable) continue;
    item.state = "withheld";
    item.reason = code;
    item.detail = detail || item.detail || null;
    item.earliestAllowedUtc = nowIso(nextMs);
    item.earliestAllowedBerlin = berlin;
    item.needsHuman = false;
    changed.push(key);
  }
  return changed;
}

/**
 * Wake withheld items whose window is now open, and apply live platform files.
 * This does not choose Dailymotion's one file per day; broadcast does that per run.
 */
export function syncQueueWithLimits(queue, { now = Date.now(), ytLimit = null, thumbLimit = null, ledger = null, dmPause = null } = {}) {
  if (ledger) syncQueueFromLedger(queue, ledger);
  if (!queue?.items) return queue;

  if (ytLimit?.nextAllowedUtc && parseMs(ytLimit.nextAllowedUtc) > now) {
    applyPlatformLimit(queue, {
      platform: "youtube",
      code: ytLimit.code || "YOUTUBE_DAILY_UPLOAD_LIMIT",
      nextAllowedUtc: ytLimit.nextAllowedUtc,
      nextAllowedBerlin: ytLimit.nextAllowedBerlin,
      detail: `YouTube daily upload limit is active until ${ytLimit.nextAllowedUtc} (${ytLimit.nextAllowedBerlin || berlinTime(ytLimit.nextAllowedUtc)} Berlin).`,
      scope: "video",
    });
  } else {
    for (const item of Object.values(queue.items)) {
      if (item.platform !== "youtube" || item.scope !== "video") continue;
      if (item.state !== "withheld" || item.needsHuman) continue;
      if (item.reason !== "YOUTUBE_DAILY_UPLOAD_LIMIT") continue;
      const due = parseMs(item.earliestAllowedUtc);
      if (!Number.isFinite(due) || due <= now) {
        item.state = "pending";
        item.reason = null;
        item.earliestAllowedUtc = null;
        item.earliestAllowedBerlin = null;
      }
    }
  }

  if (thumbLimit?.nextAllowedUtc && parseMs(thumbLimit.nextAllowedUtc) > now) {
    applyPlatformLimit(queue, {
      platform: "youtube",
      code: thumbLimit.code || "YOUTUBE_THUMBNAIL_403",
      nextAllowedUtc: thumbLimit.nextAllowedUtc,
      nextAllowedBerlin: thumbLimit.nextAllowedBerlin,
      detail: "Custom thumbnails need channel verification; the bright first frame covers the video meanwhile.",
      scope: "thumbnail",
    });
  } else {
    for (const item of Object.values(queue.items)) {
      if (item.platform !== "youtube" || item.scope !== "thumbnail") continue;
      const video = queue.items[queueKey(item.episode, item.platform, item.kind)];
      if (video?.state === "uploaded") item.waitingForVideo = false;
      if (item.state !== "withheld" || item.needsHuman) continue;
      if (item.reason !== "YOUTUBE_THUMBNAIL_403") continue;
      const due = parseMs(item.earliestAllowedUtc);
      if (!Number.isFinite(due) || due <= now) {
        item.state = "pending";
        item.reason = null;
        item.earliestAllowedUtc = null;
        item.earliestAllowedBerlin = null;
      }
    }
  }

  if (ledger) {
    const dm = dailymotionUploadState(ledger, now);
    if (dm.blocked) {
      applyPlatformLimit(queue, {
        platform: "dailymotion",
        code: "DAILYMOTION_DAILY_UPLOAD_LIMIT",
        nextAllowedUtc: dm.nextAllowedUtc,
        nextAllowedBerlin: dm.nextAllowedBerlin,
        detail: `Dailymotion allows one upload per 24 hours; last upload ${dm.last?.id || dm.last?.kind || "unknown"} at ${dm.last?.at}; next allowed ${dm.nextAllowedBerlin} Berlin (${dm.nextAllowedUtc} UTC).`,
        scope: "video",
      });
    } else {
      for (const item of Object.values(queue.items)) {
        if (item.platform !== "dailymotion" || item.scope !== "video") continue;
        if (item.state === "failed" || item.neverReupload) continue;
        if (item.reason === "DAILYMOTION_DAILY_UPLOAD_LIMIT" && item.state === "withheld" && !item.needsHuman) {
          const due = parseMs(item.earliestAllowedUtc);
          if (!Number.isFinite(due) || due <= now) {
            item.state = "pending";
            item.reason = null;
            item.earliestAllowedUtc = null;
            item.earliestAllowedBerlin = null;
          }
        }
        if (item.reason === "DAILYMOTION_ONE_FILE_PER_DAY" && item.state === "withheld" && item.waitingFor) {
          const prior = queue.items[item.waitingFor];
          if (prior?.state === "uploaded" && prior.uploadedAt) {
            const nextMs = parseMs(prior.uploadedAt) + DAY_MS;
            item.earliestAllowedUtc = nowIso(nextMs);
            item.earliestAllowedBerlin = berlinTime(nextMs);
            if (nextMs <= now) {
              item.state = "pending";
              item.reason = null;
              item.earliestAllowedUtc = null;
              item.earliestAllowedBerlin = null;
              item.waitingFor = null;
            }
          }
        }
      }
    }
  }

  // Dailymotion appeal pause: every Dailymotion row stays withheld while the
  // appeal is unanswered, and the removed VALORANT file is never re-uploaded.
  for (const item of Object.values(queue.items || {})) {
    if (item.platform !== "dailymotion" || item.scope !== "video") continue;
    if (item.state === "uploaded" || item.state === "uploading") continue;
    if (item.state === "failed") continue;
    if (dmPause?.paused === true) {
      if (matchesRemovedUpload(dmPause, item)) {
        item.state = "withheld";
        item.reason = "DAILYMOTION_REMOVED_NEVER_REUPLOAD";
        item.detail = dmPause.removed?.detail || "This upload was removed on Dailymotion and is never re-uploaded; the appeal is pending.";
        item.earliestAllowedUtc = null;
        item.earliestAllowedBerlin = null;
        item.needsHuman = true;
        item.neverReupload = true;
        item.waitingFor = null;
        item.waitingForVideo = null;
        item.nextAction = "do not re-upload; wait for the Dailymotion appeal answer";
      } else {
        item.state = "withheld";
        item.reason = dmPause.reason || "DAILYMOTION_APPEAL_PAUSED";
        item.detail = dmPause.detail || "Dailymotion uploads are paused until the appeal for the removed VALORANT upload is answered.";
        item.earliestAllowedUtc = null;
        item.earliestAllowedBerlin = null;
        item.needsHuman = false;
        item.waitingFor = null;
        item.waitingForVideo = null;
        item.nextAction = "wait for the Dailymotion appeal answer; no upload until then";
      }
    } else if (item.neverReupload || item.reason === "DAILYMOTION_REMOVED_NEVER_REUPLOAD") {
      item.state = "withheld";
      item.reason = "DAILYMOTION_REMOVED_NEVER_REUPLOAD";
      item.needsHuman = true;
      item.neverReupload = true;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.nextAction = "do not re-upload; the removed video is permanently blocked";
    } else if (item.state === "withheld" && item.reason === (dmPause?.reason || "DAILYMOTION_APPEAL_PAUSED")) {
      item.state = "pending";
      item.reason = null;
      item.detail = null;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.nextAction = null;
    }
  }
  return queue;
}

/** True when this episode has a video queue item that may be attempted now. */
export function queueHasActionableVideoWork(queue, episode, { now = Date.now() } = {}) {
  const items = Object.values(queue?.items || {}).filter((item) => item.episode === episode && item.scope === "video");
  if (!items.length) return false;
  for (const item of items) {
    if (item.state === "uploaded" || item.state === "uploading" || item.state === "failed" || item.needsHuman || item.neverReupload) continue;
    if (item.state === "pending") {
      const earliest = parseMs(item.earliestAllowedUtc);
      if (!Number.isFinite(earliest) || earliest <= now) return true;
      continue;
    }
    if (item.state === "withheld") {
      if (item.reason === "DAILYMOTION_ONE_FILE_PER_DAY") {
        const prior = queue?.items?.[item.waitingFor];
        if (prior?.state !== "uploaded") continue;
        const earliest = parseMs(prior.uploadedAt) + DAY_MS;
        if (earliest <= now) return true;
        continue;
      }
      const earliest = parseMs(item.earliestAllowedUtc);
      if (Number.isFinite(earliest) && earliest <= now) return true;
    }
  }
  return false;
}

/** Next scheduled auto loop run (minutes 0, 15, 30 and 45 every hour UTC) strictly after now. */
export const LOOP_CRON_MINUTES = [0, 15, 30, 45];
export function nextLoopRunUtc(now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const date = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  for (let dayOffset = 0; dayOffset <= 1; dayOffset += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      for (const minute of LOOP_CRON_MINUTES) {
        const candidate = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + dayOffset, hour, minute, 0, 0);
        if (candidate > nowMs) return new Date(candidate).toISOString();
      }
    }
  }
  return new Date(nowMs + 30 * 60 * 1000).toISOString();
}

function itemFire(item, { now, runAt, queue, episodeOrder }) {
  if (item.state === "uploaded") return { action: "done", fireAtUtc: item.uploadedAt || null };
  if (item.state === "uploading") return { action: "in_flight", fireAtUtc: null };
  if (item.state === "failed") return { action: "failed", fireAtUtc: null, detail: item.detail || "failed; no automatic retry" };
  if (item.state === HANDED_OFF_TO_HUMAN_QUEUE) return { action: "handed_off_to_human", fireAtUtc: null, detail: item.nextAction || "handed off to human publish queue; no automatic retry" };
  if (item.neverReupload) return { action: "blocked", fireAtUtc: null, detail: item.detail || "removed video; never re-upload" };
  if (item.needsHuman) return { action: "human", fireAtUtc: null };
  const earliest = parseMs(item.earliestAllowedUtc);
  if (Number.isFinite(earliest) && earliest > now) {
    return { action: "wait", fireAtUtc: nextLoopRunUtc(earliest) };
  }
  if (item.reason === "DAILYMOTION_ONE_FILE_PER_DAY" && item.waitingFor) {
    const prior = queue.items[item.waitingFor];
    if (!prior) return { action: "wait", fireAtUtc: null, projected: true };
    if (prior.state !== "uploaded") {
      const priorFire = itemFire(prior, { now, runAt, queue, episodeOrder });
      const priorMs = parseMs(priorFire.fireAtUtc || runAt);
      const projectedMs = priorMs + DAY_MS;
      return {
        action: "wait",
        fireAtUtc: nextLoopRunUtc(projectedMs),
        projected: true,
        detail: `24 h after ${item.waitingFor} uploads; projected from its fire time`,
      };
    }
    const nextMs = parseMs(prior.uploadedAt) + DAY_MS;
    if (nextMs > now) return { action: "wait", fireAtUtc: nextLoopRunUtc(nextMs) };
    return { action: "due", fireAtUtc: runAt };
  }
  return { action: "due", fireAtUtc: runAt };
}

/**
 * Read-only plan for a set of items. Doesn't write the queue or call a platform.
 */
export function planQueue(queue, {
  now = Date.now(),
  runAt = null,
  episodes = null,
  episodeOrder = [],
} = {}) {
  const nextRun = runAt || nextLoopRunUtc(now);
  const wanted = episodes ? new Set(episodes) : null;
  const orderIndex = (episode) => {
    const idx = episodeOrder.indexOf(episode);
    return idx === -1 ? 999 : idx;
  };
  const list = Object.values(queue?.items || {});
  const videoItems = list.filter((item) => item.scope === "video");
  const thumbItems = list.filter((item) => item.scope === "thumbnail");

  // Compute video fire times first; Dailymotion dependency chains refer to them.
  const plannedVideo = new Map();
  const sortedVideos = [...videoItems].sort((a, b) => {
    if (a.platform === "dailymotion" && b.platform === "dailymotion") {
      if (a.episode === b.episode) return a.kind === "short" ? -1 : 1;
      return orderIndex(a.episode) - orderIndex(b.episode) || a.episode.localeCompare(b.episode);
    }
    return orderIndex(a.episode) - orderIndex(b.episode)
      || a.episode.localeCompare(b.episode)
      || ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform)
      || (a.kind === "short" ? -1 : 1);
  });
  for (const item of sortedVideos) {
    plannedVideo.set(queueKey(item.episode, item.platform, item.kind), itemFire(item, { now, runAt: nextRun, queue, episodeOrder }));
  }

  const rows = [];
  for (const item of [...videoItems, ...thumbItems]) {
    if (wanted && !wanted.has(item.episode)) continue;
    let fire = item.scope === "video"
      ? plannedVideo.get(queueKey(item.episode, item.platform, item.kind)) || itemFire(item, { now, runAt: nextRun, queue, episodeOrder })
      : itemFire(item, { now, runAt: nextRun, queue, episodeOrder });
    let waitingOnVideo = null;
    if (item.scope === "thumbnail") {
      const videoKey = queueKey(item.episode, item.platform, item.kind);
      const video = queue.items[videoKey];
      const videoFire = plannedVideo.get(videoKey);
      if (video && video.state !== "uploaded") {
        item.waitingForVideo = item.waitingForVideo || true;
        waitingOnVideo = videoKey;
        const videoMs = parseMs(videoFire?.fireAtUtc || nextRun);
        const thumbMs = parseMs(fire.fireAtUtc || nextRun);
        const effectiveMs = Math.max(videoMs, thumbMs);
        if (effectiveMs > thumbMs || fire.action === "due") {
          fire = {
            ...fire,
            action: "wait_video",
            fireAtUtc: new Date(effectiveMs).toISOString(),
            detail: `video ${videoKey} must upload first; thumbnail window opens ${item.earliestAllowedUtc || "with upload"}`,
          };
        } else {
          fire = {
            ...fire,
            action: "wait_video",
            fireAtUtc: new Date(effectiveMs).toISOString(),
            detail: `video ${videoKey} must upload first`,
          };
        }
      }
    }
    rows.push({
      key: queueKey(item.episode, item.platform, item.kind, item.scope),
      episode: item.episode,
      platform: item.platform,
      kind: item.kind,
      scope: item.scope,
      state: item.state,
      reason: item.reason,
      action: fire.action,
      earliestAllowedUtc: item.earliestAllowedUtc || null,
      earliestAllowedBerlin: item.earliestAllowedBerlin || null,
      fireAtUtc: fire.fireAtUtc || null,
      fireAtBerlin: fire.fireAtUtc ? berlinTime(fire.fireAtUtc) : null,
      projected: Boolean(fire.projected),
      detail: fire.detail || item.detail || null,
      waitingFor: item.waitingFor || waitingOnVideo || null,
      attempts: item.attempts,
      needsHuman: item.needsHuman,
      neverReupload: Boolean(item.neverReupload),
      id: item.id || null,
      url: item.url || null,
      videoId: item.videoId || null,
      thumbPath: item.thumbPath || null,
      sha256: item.sha256 || null,
    });
  }
  return rows;
}

export async function getQueueItem(root, key) {
  const queue = await readUploadQueue(root);
  return queue.items[key] || null;
}

/**
 * Claim one due item. Two processes cannot both claim it: the read-modify-write
 * is under one lock file and the first writer changes state to uploading.
 */
export async function claimQueueItem(root, key, { now = Date.now(), claimId = `${process.pid}-${now}` } = {}) {
  return withQueueLock(root, async () => {
    const queue = await readUploadQueue(root);
    const item = queue.items[key];
    if (!item) return { ok: false, reason: "NO_ITEM" };
    if (item.state === "uploaded") return { ok: false, reason: "ALREADY_UPLOADED", item };
    if (item.state === "uploading") return { ok: false, reason: "IN_FLIGHT", item };
    if (item.state === "failed") return { ok: false, reason: "FAILED", item };
    if (item.state === HANDED_OFF_TO_HUMAN_QUEUE) return { ok: false, reason: "HANDED_OFF_TO_HUMAN_QUEUE", item };
    if (item.neverReupload) return { ok: false, reason: "NEVER_REUPLOAD", item };
    if (item.state === "withheld" && item.reason === "DAILYMOTION_APPEAL_PAUSED") return { ok: false, reason: "WITHHELD", item };
    if (item.needsHuman) return { ok: false, reason: "NEEDS_HUMAN", item };
    if (item.state === "withheld") {
      const earliest = parseMs(item.earliestAllowedUtc);
      if (Number.isFinite(earliest) && earliest > now) return { ok: false, reason: "WITHHELD", item };
      if (!Number.isFinite(earliest) && item.reason !== "DAILYMOTION_ONE_FILE_PER_DAY") return { ok: false, reason: "WITHHELD", item };
      if (item.waitingFor && item.waitingFor !== key) {
        const prior = queue.items[item.waitingFor];
        if (prior && prior.state !== "uploaded") return { ok: false, reason: "WAITING_FOR", item };
      }
    }
    if (item.scope === "thumbnail") {
      const video = queue.items[queueKey(item.episode, item.platform, item.kind)];
      if (!item.videoId || video?.state !== "uploaded") return { ok: false, reason: "WAITING_FOR_VIDEO", item };
    }
    item.state = "uploading";
    item.attempts = Number(item.attempts || 0) + 1;
    item.lastAttemptAt = nowIso(now);
    item.claimId = claimId;
    item.needsHuman = false;
    item.updatedAt = nowIso(now);
    queue.updated_at = nowIso(now);
    await writeUploadQueue(root, queue);
    return { ok: true, item };
  }, { now });
}

export async function finishQueueItem(root, key, {
  now = Date.now(),
  id = null,
  url = null,
  uploadedAt = null,
  readBack = false,
  verified = false,
  detail = null,
} = {}) {
  if (readBack !== true) {
    throw new Error(`FINISH_REQUIRES_READBACK ${key}: a queue row moves to uploaded only on a passing read-back`);
  }
  return withQueueLock(root, async () => {
    const queue = await readUploadQueue(root);
    const item = queue.items[key];
    if (!item) return null;
    item.state = "uploaded";
    item.reason = null;
    item.detail = detail || item.detail || null;
    item.earliestAllowedUtc = null;
    item.earliestAllowedBerlin = null;
    item.uploadedAt = uploadedAt || nowIso(now);
    if (id) item.id = id;
    if (url) item.url = url;
    item.readBack = Boolean(readBack);
    item.verified = Boolean(verified);
    item.claimId = null;
    item.needsHuman = false;
    item.unavailable = false;
    item.requiredScope = null;
    item.failedCall = null;
    item.providerStatus = null;
    item.updatedAt = nowIso(now);
    queue.updated_at = nowIso(now);
    await writeUploadQueue(root, queue);
    return item;
  }, { now });
}

export async function failQueueItem(root, key, {
  now = Date.now(),
  limit = null,
  reason = "UPLOAD_FAILED",
  detail = null,
  nextAction = null,
  state = null,
  triggerReason = null,
  humanQueue = null,
} = {}) {
  return withQueueLock(root, async () => {
    const queue = await readUploadQueue(root);
    const item = queue.items[key];
    if (!item) return null;
    const handoffTrigger = detectHumanHandoffTrigger({
      platform: item.platform,
      reason,
      detail,
      triggerReason,
      attempts: item.attempts,
    });
    if (handoffTrigger && !limit) {
      const record = buildHumanPublishQueueItem(item, { triggerReason: handoffTrigger, now, humanQueue });
      item.state = HANDED_OFF_TO_HUMAN_QUEUE;
      item.reason = handoffTrigger;
      item.detail = detail || item.detail || null;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.needsHuman = true;
      item.nextAction = nextAction || `handed off to human publish queue: ${HUMAN_ONE_TAP_UPLOAD_URLS[String(item.platform).toLowerCase()] || "manual upload"}`;
      if (record) {
        item.humanQueueId = record.queue_id;
        await appendHumanPublishQueue(root, record);
      }
    } else if (limit) {
      const earliest = limit.nextAllowedUtc || limit.earliestAllowedUtc || null;
      item.state = "withheld";
      item.reason = limit.code || reason || "PLATFORM_LIMIT";
      item.detail = detail || limit.text || item.detail || null;
      item.earliestAllowedUtc = earliest;
      item.earliestAllowedBerlin = limit.nextAllowedBerlin || (earliest ? berlinTime(earliest) : null);
      item.needsHuman = false;
      item.nextAction = nextAction || (earliest ? `retry after ${earliest}` : null);
    } else if (state === "failed" || FAILED_QUEUE_REASONS.has(reason)) {
      item.state = "failed";
      item.reason = reason || "FAILED";
      item.detail = detail || null;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.needsHuman = true;
      item.nextAction = nextAction || "needs a person: inspect the failed read-back; no automatic retry";
    } else if (Number(item.attempts || 0) >= 2) {
      item.state = "withheld";
      item.reason = "RETRY_CAP";
      item.detail = detail || "two attempts failed; no third upload was made";
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.needsHuman = true;
      item.nextAction = nextAction || "needs a person: inspect the last report and fix the platform page";
    } else {
      item.state = "pending";
      item.reason = reason;
      item.detail = detail || null;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.needsHuman = false;
      item.nextAction = nextAction || "retry on the next run";
    }
    item.claimId = null;
    item.updatedAt = nowIso(now);
    queue.updated_at = nowIso(now);
    await writeUploadQueue(root, queue);
    return item;
  }, { now });
}

/** Mutate one item under the queue lock. */
export async function updateQueueItem(root, key, mutator, { now = Date.now() } = {}) {
  return withQueueLock(root, async () => {
    const queue = await readUploadQueue(root);
    const item = queue.items[key];
    if (!item) return null;
    await mutator(item, queue);
    item.updatedAt = nowIso(now);
    queue.updated_at = nowIso(now);
    await writeUploadQueue(root, queue);
    return item;
  }, { now });
}

/** Record the provider video id and blocked/unverified/unavailable thumbnail state. */
export async function setThumbnailState(root, {
  episode, platform = "youtube", kind, videoId, url = null, sha256 = null, thumbPath = null,
  limit = null, state = null, reason = null, detail = null,
  unavailable = false, requiredScope = null, failedCall = null, providerStatus = null,
  nextAction = null, now = Date.now(),
} = {}) {
  const key = queueKey(episode, platform, kind, "thumbnail");
  return updateQueueItem(root, key, (item) => {
    if (videoId) item.videoId = videoId;
    if (url) item.url = url;
    if (sha256) item.sha256 = sha256;
    if (thumbPath) item.thumbPath = thumbPath;
    item.waitingForVideo = false;
    item.claimId = null;
    if (state === "uploaded") {
      item.state = "uploaded";
      item.reason = null;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.readBack = true;
      item.verified = true;
      item.uploadedAt = item.uploadedAt || nowIso(now);
      item.needsHuman = false;
      item.unavailable = false;
      item.requiredScope = null;
      item.failedCall = null;
      item.providerStatus = null;
      item.detail = detail || item.detail || null;
    } else if (limit) {
      const earliest = limit.nextAllowedUtc || limit.earliestAllowedUtc || null;
      item.state = "withheld";
      item.reason = limit.code || "YOUTUBE_THUMBNAIL_403";
      item.detail = detail || limit.text || item.detail || null;
      item.earliestAllowedUtc = earliest;
      item.earliestAllowedBerlin = limit.nextAllowedBerlin || (earliest ? berlinTime(earliest) : null);
      item.needsHuman = false;
      item.unavailable = false;
      item.requiredScope = null;
      item.failedCall = null;
      item.providerStatus = null;
      item.nextAction = nextAction || (earliest ? `retry custom thumbnail after ${earliest}` : "retry custom thumbnail on the next run");
    } else if (unavailable) {
      item.state = "withheld";
      item.reason = reason || THUMBNAIL_PERMISSION_DENIED;
      item.detail = detail || item.detail || null;
      item.earliestAllowedUtc = null;
      item.earliestAllowedBerlin = null;
      item.needsHuman = false;
      item.unavailable = true;
      item.requiredScope = requiredScope || null;
      item.failedCall = failedCall || null;
      item.providerStatus = Number.isFinite(Number(providerStatus)) && Number(providerStatus) > 0 ? Number(providerStatus) : null;
      item.readBack = false;
      item.verified = false;
      item.nextAction = nextAction || (requiredScope
        ? `grant ${requiredScope}, then retry the custom thumbnail; the bright first frame covers the video meanwhile`
        : "fix the provider permission, then retry the custom thumbnail; the bright first frame covers the video meanwhile");
    } else {
      item.state = state || item.state || "pending";
      if (reason) item.reason = reason;
      if (detail) item.detail = detail;
      if (nextAction) item.nextAction = nextAction;
      item.unavailable = false;
      item.requiredScope = null;
      item.failedCall = null;
      item.providerStatus = null;
      if (item.state === "pending") {
        item.earliestAllowedUtc = null;
        item.earliestAllowedBerlin = null;
        item.needsHuman = false;
      }
    }
  }, { now });
}

/** Pure plan helper: order Dailymotion items so one is due and the rest wait. */
export function planDailymotionOrder(queue, episodeOrder = []) {
  const dmItems = Object.values(queue?.items || {})
    .filter((item) => item.platform === "dailymotion" && item.scope === "video" && item.state !== "uploaded" && item.state !== "failed" && !item.needsHuman && !item.neverReupload && item.reason !== "DAILYMOTION_APPEAL_PAUSED")
    .sort((a, b) => {
      const ai = episodeOrder.indexOf(a.episode);
      const bi = episodeOrder.indexOf(b.episode);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
        || a.episode.localeCompare(b.episode)
        || (a.kind === "short" ? -1 : 1);
    });
  // Keep a real pending head and its existing waitingFor chain. Only a fresh
  // batch (all pending, no chain) is ordered here; a partial episodeOrder must
  // never rewire another episode's chain.
  const hasChain = dmItems.some((item) => item.reason === "DAILYMOTION_ONE_FILE_PER_DAY" && item.waitingFor);
  const hasPendingHead = dmItems.some((item) => item.state === "pending" && !item.earliestAllowedUtc);
  if (hasChain && hasPendingHead) return queue;
  let previous = null;
  for (const [index, item] of dmItems.entries()) {
    if (item.state === "withheld" && item.reason === "DAILYMOTION_ONE_FILE_PER_DAY") {
      previous = queueKey(item.episode, item.platform, item.kind);
      continue;
    }
    if (item.earliestAllowedUtc) {
      previous = queueKey(item.episode, item.platform, item.kind);
      continue;
    }
    if (index > 0 || previous) {
      item.state = "withheld";
      item.reason = "DAILYMOTION_ONE_FILE_PER_DAY";
      item.waitingFor = previous;
      item.detail = `Dailymotion takes one file per day; waits for ${previous}`;
    }
    previous = queueKey(item.episode, item.platform, item.kind);
  }
  return queue;
}

/**
 * Turn a YouTube 403 thumbnail answer into a known-limit object. The window is
 * 24 hours from the moment YouTube returned the 403; no reset time is returned.
 */
export function thumbnailLimitFrom403(result, { now = Date.now(), item = null, detail = null } = {}) {
  if (!(result && result.state === "refused" && Number(result.status) === 403)) return null;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const atMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const fromResult = parseMs(result.nextAllowedUtc);
  const nextMs = Number.isFinite(fromResult) ? fromResult : atMs + THUMBNAIL_WINDOW_MS;
  return {
    code: "YOUTUBE_THUMBNAIL_403",
    text: detail || result.detail || "The authenticated user doesn't have permissions to upload and set custom video thumbnails.",
    at: nowIso(atMs),
    item,
    status: 403,
    knownLimit: true,
    source: "YouTube Data API thumbnails.set (channel verification is required for custom thumbnails)",
    nextAllowedUtc: nowIso(nextMs),
    nextAllowedBerlin: berlinTime(nextMs),
  };
}

/**
 * Process due custom-thumbnail retries. A thumbnail record becomes due only
 * after its video is uploaded and any wait window has opened. A permission
 * error is recorded once as unavailable (reason + required scope, never
 * verified, no retry loop); a transient or other failure stays fatal.
 */
export async function processDueThumbnails({
  root,
  now = Date.now(),
  dryRun = false,
  log = () => {},
  setThumbnail = null,
} = {}) {
  const queue = await readUploadQueue(root);
  const due = Object.values(queue.items).filter((item) => {
    if (item.scope !== "thumbnail" || item.platform !== "youtube") return false;
    if (item.state !== "pending" && item.state !== "withheld") return false;
    if (isThumbnailUnavailable(item)) return false;
    if (item.needsHuman || item.waitingForVideo || !item.videoId || !item.thumbPath) return false;
    const video = queue.items[queueKey(item.episode, item.platform, item.kind)];
    if (video?.state !== "uploaded") return false;
    const earliest = parseMs(item.earliestAllowedUtc);
    return !Number.isFinite(earliest) || earliest <= now;
  });
  if (!due.length) return { rows: [], planned: [] };
  if (dryRun) {
    const planned = due.map((item) => ({
      key: queueKey(item.episode, item.platform, item.kind, "thumbnail"),
      episode: item.episode,
      platform: "youtube",
      kind: item.kind,
      scope: "thumbnail",
      action: "due",
      fireAtUtc: nowIso(now),
      detail: "thumbnail retry is due now",
    }));
    return { rows: [], planned };
  }
  const impl = setThumbnail || (await import("./browser/youtube.mjs")).setThumbnailAndVerify;
  const rows = [];
  for (const item of due) {
    const key = queueKey(item.episode, item.platform, item.kind, "thumbnail");
    const claim = await claimQueueItem(root, key, { now });
    if (!claim.ok) {
      log(`THUMB_SKIP ${key}: ${claim.reason}`);
      continue;
    }
    const full = resolve(root, "stream/episodes", item.episode, item.thumbPath);
    if (!existsSync(full)) {
      const updated = await failQueueItem(root, key, {
        now,
        reason: "THUMBNAIL_MISSING",
        detail: `thumbnail file not found: ${item.thumbPath}`,
      });
      rows.push({
        key, episode: item.episode, platform: item.platform, kind: item.kind, scope: "thumbnail",
        ok: false, reason: updated?.reason || "THUMBNAIL_MISSING",
        detail: updated?.detail || `thumbnail file not found: ${item.thumbPath}`,
        state: updated?.state || "withheld", errorClass: "other", fatal: true,
      });
      continue;
    }
    const saveUnavailable = async (cls, fallbackDetail) => {
      const detail = `custom thumbnail was not verified: ${cls.message || fallbackDetail || "provider permission error"}. The video is uploaded and public; no retry while the permission is missing${cls.requiredScope ? `; required scope ${cls.requiredScope}` : ""}.`;
      const updated = await setThumbnailState(root, {
        episode: item.episode, platform: item.platform, kind: item.kind,
        videoId: item.videoId, url: item.url, sha256: item.sha256, thumbPath: item.thumbPath,
        unavailable: true, reason: THUMBNAIL_PERMISSION_DENIED,
        requiredScope: cls.requiredScope || null, failedCall: cls.failedCall || null, providerStatus: cls.status,
        detail: detail.slice(0, 600), now,
      });
      const row = {
        key, episode: item.episode, platform: item.platform, kind: item.kind, scope: "thumbnail",
        ok: false, skipped: THUMBNAIL_UNAVAILABLE, state: updated?.state || "withheld",
        reason: THUMBNAIL_PERMISSION_DENIED, requiredScope: cls.requiredScope || null,
        failedCall: cls.failedCall || null, errorClass: "permission", unavailable: true, fatal: false,
        detail: updated?.detail || detail, nextAction: updated?.nextAction || null,
      };
      rows.push(row);
      return row;
    };
    try {
      const out = await impl({ id: item.videoId, thumbPath: full });
      if (out?.state === "set" && out.verified === true && out.readBack === true) {
        const updated = await finishQueueItem(root, key, {
          now,
          id: item.videoId,
          url: item.url || null,
          readBack: true,
          verified: true,
          detail: "custom thumbnail set and verified by videos.list read-back",
        });
        rows.push({
          key, episode: item.episode, platform: item.platform, kind: item.kind, scope: "thumbnail",
          ok: true, id: item.videoId, url: item.url || null, readBack: true, verified: true,
          state: "uploaded", errorClass: "verified", fatal: false,
          detail: updated?.detail || "custom thumbnail set and verified by videos.list read-back",
        });
        continue;
      }
      const failedCall = out?.failedCall || (out?.state === "set" ? "videos.list" : "thumbnails.set");
      const cls = classifyThumbnailFailure(
        {
          status: out?.state === "set" ? (out.readBackStatus ?? out.status ?? null) : out?.status,
          body: out?.readBackBody || out?.body || out?.detail,
          detail: out?.detail,
          message: out?.message,
        },
        { platform: item.platform, failedCall },
      );
      if (cls.kind === "permission") {
        await saveUnavailable(cls, out?.detail);
        continue;
      }
      const limit = cls.kind === "known_limit"
        ? thumbnailLimitFrom403({ ...(out || {}), state: "refused", status: 403 }, { now, item: `${item.episode}-${item.kind}` })
        : null;
      if (limit) {
        const updated = await failQueueItem(root, key, {
          now,
          limit,
          reason: limit.code,
          detail: limit.text,
          nextAction: `retry custom thumbnail after ${limit.nextAllowedUtc}`,
        });
        const qAfter = await readUploadQueue(root);
        applyPlatformLimit(qAfter, {
          platform: item.platform,
          code: limit.code,
          nextAllowedUtc: limit.nextAllowedUtc,
          nextAllowedBerlin: limit.nextAllowedBerlin,
          detail: limit.text,
          scope: "thumbnail",
        });
        await writeUploadQueue(root, qAfter);
        rows.push({
          key, episode: item.episode, platform: item.platform, kind: item.kind, scope: "thumbnail",
          ok: false, skipped: "PLATFORM_LIMIT", reason: limit.code, state: updated?.state || "withheld",
          detail: limit.text, platformLimit: limit, errorClass: "known_limit", fatal: false,
        });
        continue;
      }
      const reason = cls.kind === "transient" ? THUMBNAIL_TRANSIENT_ERROR : THUMBNAIL_FAILED;
      const detail = cls.message || out?.detail || "custom thumbnail was not verified by the videos.list read-back";
      const updated = await failQueueItem(root, key, { now, reason, detail });
      rows.push({
        key, episode: item.episode, platform: item.platform, kind: item.kind, scope: "thumbnail",
        ok: false, reason: updated?.reason || reason,
        detail: updated?.detail || detail, state: updated?.state || "pending",
        errorClass: cls.kind, fatal: true, status: cls.status || null, failedCall: cls.failedCall || failedCall,
      });
    } catch (err) {
      const cls = classifyThumbnailFailure(err, { platform: item.platform, failedCall: "thumbnails.set" });
      if (cls.kind === "permission") {
        await saveUnavailable(cls, String(err?.message || err));
        continue;
      }
      const reason = cls.kind === "transient" ? THUMBNAIL_TRANSIENT_ERROR : THUMBNAIL_FAILED;
      const updated = await failQueueItem(root, key, {
        now,
        reason,
        detail: String(err?.message || err).slice(0, 600),
      });
      rows.push({
        key, episode: item.episode, platform: item.platform, kind: item.kind, scope: "thumbnail",
        ok: false, reason: updated?.reason || reason,
        detail: updated?.detail || null, state: updated?.state || "pending",
        errorClass: cls.kind, fatal: true, status: cls.status || null,
      });
    }
  }
  return { rows, planned: [] };
}

// CLI: plan only; never uploads and never writes the queue.
function parseCli(argv) {
  const out = { plan: false, episodes: [], now: Date.now(), json: false, runAt: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i] || "";
    if (arg === "--plan" || arg === "--dry-run") out.plan = true;
    else if (arg === "--episode" || arg === "-e") out.episodes.push(next());
    else if (arg.startsWith("--episode=")) out.episodes.push(arg.slice(10));
    else if (arg === "--now") out.now = Date.parse(next());
    else if (arg.startsWith("--now=")) out.now = Date.parse(arg.slice(6));
    else if (arg === "--run-at") out.runAt = next();
    else if (arg.startsWith("--run-at=")) out.runAt = arg.slice(9);
    else if (arg === "--json") out.json = true;
  }
  return out;
}

function printPlan(rows) {
  for (const row of rows) {
    const fire = row.fireAtUtc ? `${row.fireAtUtc} (${row.fireAtBerlin} Berlin)` : "none";
    const extra = row.reason ? ` reason=${row.reason}` : "";
    const human = row.needsHuman ? " needsHuman=true" : "";
    const projected = row.projected ? " projected=true" : "";
    console.log(`${row.action.toUpperCase().padEnd(10)} ${row.episode} | ${row.platform} | ${row.kind} | ${row.scope} | state=${row.state}${extra}${human}${projected}`);
    console.log(`  earliest=${row.earliestAllowedUtc || "none"} fire=${fire}`);
    if (row.detail) console.log(`  detail=${String(row.detail).replace(/\s+/g, " ").slice(0, 500)}`);
  }
}

async function cliMain() {
  const args = parseCli(process.argv.slice(2));
  const root = resolve(new URL("..", import.meta.url).pathname);
  const queue = await readUploadQueue(root);
  let ledger = { records: [] };
  try { ledger = JSON.parse(await readFile(join(root, "loop/ledger.json"), "utf8")); } catch { /* empty */ }
  let ytState = null;
  try { ytState = JSON.parse(await readFile(join(root, "loop/youtube-upload-limit.json"), "utf8")); } catch { /* empty */ }
  let thumbState = null;
  try { thumbState = JSON.parse(await readFile(join(root, "loop/youtube-thumb-refusal.json"), "utf8")); } catch { /* empty */ }
  let trendQueue = null;
  try { trendQueue = JSON.parse(await readFile(join(root, "stream/trends/queue.json"), "utf8")); } catch { /* empty */ }
  const now = Number.isFinite(args.now) ? args.now : Date.now();
  const { youtubeLimitActive, youtubeThumbnailLimitActive } = await import("./broadcast.mjs");
  const ytLimit = youtubeLimitActive(ytState, now);
  const thumbLimit = youtubeThumbnailLimitActive(thumbState, now);
  const episodes = args.episodes.length ? args.episodes : [];
  for (const episode of episodes) {
    ensureEpisodeQueue(queue, { episode, platforms: ORDER, videos: [], thumbnails: true });
  }
  syncQueueWithLimits(queue, { now, ytLimit, thumbLimit, ledger });
  const episodeOrder = (trendQueue?.queue || []).map((row) => row.episode_slug || row.slug).filter(Boolean);
  // Dailymotion's one-file-per-day order: first waiting item is due, the rest
  // wait on the previous item. This is a plan only; broadcast sets the exact
  // wake-up from the upload time the platform returns.
  planDailymotionOrder(queue, episodeOrder);
  const rows = planQueue(queue, {
    now,
    runAt: args.runAt || null,
    episodes: episodes.length ? episodes : null,
    episodeOrder,
  });
  if (args.json) console.log(JSON.stringify({ at: nowIso(now), runAt: args.runAt || nextLoopRunUtc(now), rows }, null, 2));
  else printPlan(rows);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  cliMain().catch((err) => {
    console.error(`QUEUE_FAILED ${err?.stack || err}`);
    process.exit(2);
  });
}
