/**
 * Shared classification for custom-thumbnail failures.
 *
 * A permission error (HTTP 401/403, insufficient OAuth scope or permission) is
 * permanent until the account or token is fixed. The row is recorded as
 * unavailable with its reason and required scope, never marked verified, and
 * never retried in a loop. Transient failures (5xx, 408, 429, timeouts and
 * network faults) stay real failures and must fail the run.
 */

export const THUMBNAIL_PERMISSION_DENIED = "THUMBNAIL_PERMISSION_DENIED";
export const THUMBNAIL_UNAVAILABLE = "THUMBNAIL_UNAVAILABLE";
export const THUMBNAIL_TRANSIENT_ERROR = "THUMBNAIL_TRANSIENT_ERROR";
export const THUMBNAIL_FAILED = "THUMBNAIL_FAILED";
export const YOUTUBE_READ_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
export const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";

const QUOTA_OR_BLOCK = /quotaexceeded|quota exceeded|rate limit|rate_limit|too many requests|uploadlimitexceeded|daily upload limit|captcha|just a moment|cloudflare|attention required/;
const PERMISSION_TEXT = /insufficient (?:authentication )?scopes?|insufficient (?:permission|permissions)|insufficient_scope|insufficientpermissions|access_token_scope_insufficient|permission_denied|permission denied|access denied|not authorized|unauthorized|unauthorised|forbidden|does not have (?:the )?(?:required )?(?:permission|permissions|scope|scopes)|doesn't have (?:the )?(?:required )?(?:permission|permissions|scope|scopes)|lacks? (?:the )?(?:required )?(?:permission|permissions|scope|scopes)|missing (?:required )?scope|invalid_scope|invalid scope/;
const PERMISSION_REASON = /insufficientpermissions|access_token_scope_insufficient|insufficient_scope|permission_denied|unauthorized|forbidden|access_denied|invalid_scope/;
const TRANSIENT_STATUS = new Set([408, 425, 429]);
const TRANSIENT_TEXT = /timed? ?out|timeout|etimedout|econnreset|econnrefused|enotfound|eai_again|socket hang up|fetch failed|network ?error|temporar(?:y|ily)|service unavailable|bad gateway|gateway timeout|try again|aborted|abort/;

function asText(value, depth = 0, seen = new Set()) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (depth > 5 || typeof value !== "object") return "";
  if (seen.has(value)) return "";
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => asText(item, depth + 1, seen)).filter(Boolean).join(" ");
  const parts = [];
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === "function" || key === "stack") continue;
    const text = asText(child, depth + 1, seen);
    if (text) parts.push(`${key}: ${text}`);
  }
  return parts.join(" ");
}

function parseJsonCandidates(src) {
  const out = [];
  for (const key of ["body", "readBackBody", "errorBody", "detail", "message", "error", "youtubeError"]) {
    const value = src?.[key];
    if (!value) continue;
    if (typeof value === "object") {
      out.push(value);
      continue;
    }
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (!text.startsWith("{")) continue;
    try {
      out.push(JSON.parse(text));
    } catch {
      /* a truncated body still gives its message and reason to the regex scan below */
    }
  }
  return out;
}

function walkNode(node, acc, depth = 0) {
  if (!node || typeof node !== "object" || depth > 6) return;
  if (Array.isArray(node)) {
    for (const item of node) walkNode(item, acc, depth + 1);
    return;
  }
  if (acc.status == null) {
    if (node.code != null && Number.isFinite(Number(node.code))) acc.status = Number(node.code);
    else if (node.status != null && Number.isFinite(Number(node.status))) acc.status = Number(node.status);
  }
  if (typeof node.status === "string" && /DENIED|UNAUTH|FORBID|INSUFFICIENT/i.test(node.status)) acc.reasons.push(node.status);
  if (node.reason != null) acc.reasons.push(String(node.reason));
  if (node.message != null) acc.messages.push(String(node.message));
  if (node.metadata?.method) acc.calls.push(String(node.metadata.method));
  for (const key of ["error", "errors", "details", "cause", "data"]) {
    if (node[key] != null) walkNode(node[key], acc, depth + 1);
  }
}

/** Extract status, provider reasons, messages and the failing method from an error shape. */
export function parseErrorFacts(input = {}) {
  const src = input && typeof input === "object" ? input : { message: String(input) };
  const acc = { status: null, reasons: [], messages: [], calls: [] };
  const numericStatus = Number(src.status ?? src.readBackStatus ?? src.statusCode ?? src.httpStatus ?? NaN);
  if (Number.isFinite(numericStatus) && numericStatus > 0) acc.status = numericStatus;
  if (src.reason != null) acc.reasons.push(String(src.reason));
  if (src.code != null && typeof src.code === "string") acc.reasons.push(src.code);
  if (src.detail != null) acc.messages.push(String(src.detail));
  if (src.message != null) acc.messages.push(String(src.message));
  for (const parsed of parseJsonCandidates(src)) walkNode(parsed, acc);
  const rawText = [src.body, src.readBackBody, src.errorBody, src.detail, src.message, src.error, src.youtubeError, src.reason, src.code]
    .map((value) => asText(value))
    .filter(Boolean)
    .join("\n");
  for (const match of rawText.matchAll(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) acc.messages.push(match[1]);
  for (const match of rawText.matchAll(/"reason"\s*:\s*"([^"]+)"/g)) acc.reasons.push(match[1]);
  return {
    status: acc.status,
    reasons: [...new Set(acc.reasons.map((r) => String(r).trim()).filter(Boolean))],
    messages: [...new Set(acc.messages.map((m) => String(m).trim()).filter(Boolean))],
    calls: [...new Set(acc.calls.filter(Boolean))],
    text: rawText.toLowerCase(),
    rawText,
  };
}

/** The OAuth scope a YouTube thumbnail step needs when it fails with a permission error. */
export function requiredThumbnailScope(platform, failedCall = null) {
  if (String(platform || "").toLowerCase() !== "youtube") return null;
  const call = String(failedCall || "");
  if (/videos?\.?list|videos\/v3\/videos|read.?back/i.test(call)) return YOUTUBE_READ_SCOPE;
  if (/thumbnails?\.?set|thumbnails\/set|setthumbnail/i.test(call)) return YOUTUBE_UPLOAD_SCOPE;
  return YOUTUBE_READ_SCOPE;
}

function shortMessage(facts) {
  const messages = facts.messages
    .map((m) => String(m).replace(/\s+/g, " ").trim())
    .filter((m) => m && !m.startsWith("{"));
  return (messages[0] || facts.messages[0] || "").slice(0, 400);
}

/**
 * Classify one thumbnail step failure.
 *   permission  -> permanent permission/scope error; record unavailable, never loop
 *   transient   -> 5xx, 408, 429, timeout or network fault; must fail the run
 *   other       -> any other failure; must fail the run
 *   known_limit -> YouTube channel-verification 403; existing 24-hour wait path
 */
export function classifyThumbnailFailure(input = {}, { platform = null, failedCall = null, requiredScope = null } = {}) {
  const facts = parseErrorFacts(input);
  const status = facts.status ?? (Number(input?.status) > 0 ? Number(input.status) : null);
  const call = failedCall || input?.failedCall || facts.calls[0] || null;
  const text = facts.text;
  const reasonText = facts.reasons.join(" ").toLowerCase();
  const scope = requiredScope || requiredThumbnailScope(platform, call);
  const base = {
    status,
    failedCall: call,
    requiredScope: scope,
    providerReasons: facts.reasons,
    message: shortMessage(facts) || (typeof input === "string" ? input.slice(0, 400) : ""),
  };
  const isYoutube = String(platform || "").toLowerCase() === "youtube";
  if (isYoutube && status === 403
    && /doesn't have permissions to upload and set custom video thumbnails|cannot upload and set custom video thumbnails/i.test(text)
    && !/insufficient (?:authentication )?scopes?|insufficientpermissions|access_token_scope_insufficient|insufficient_scope|permission_denied/i.test(text)) {
    return { ...base, kind: "known_limit", code: "YOUTUBE_THUMBNAIL_403", retryable: false };
  }
  const quota = QUOTA_OR_BLOCK.test(text) || QUOTA_OR_BLOCK.test(reasonText);
  const permission = !quota && (
    PERMISSION_REASON.test(reasonText)
    || PERMISSION_TEXT.test(text)
    || status === 401
    || status === 403
  );
  if (permission) {
    return { ...base, kind: "permission", code: THUMBNAIL_PERMISSION_DENIED, retryable: false };
  }
  const transientByStatus = Number.isFinite(status) && (status >= 500 || TRANSIENT_STATUS.has(status));
  const transientByText = TRANSIENT_TEXT.test(text)
    || TRANSIENT_TEXT.test(String(input?.name || ""))
    || TRANSIENT_TEXT.test(String(input?.code || ""));
  if (transientByStatus || transientByText) {
    return { ...base, kind: "transient", code: THUMBNAIL_TRANSIENT_ERROR, retryable: true };
  }
  return { ...base, kind: "other", code: THUMBNAIL_FAILED, retryable: false };
}

/** Classify the `thumb` result object returned by a provider upload or retry. */
export function classifyThumbnailOutcome(thumb, { platform = "youtube" } = {}) {
  if (!thumb || typeof thumb !== "object") return null;
  if (thumb.state === "set" && thumb.verified === true && thumb.readBack === true) {
    return { kind: "verified", code: null, message: null, status: null, failedCall: null, requiredScope: null };
  }
  if (thumb.state === "none") {
    return { kind: "none", code: null, message: null, status: null, failedCall: null, requiredScope: null };
  }
  const readBackStage = thumb.state === "set" || thumb.readBack === false;
  const status = readBackStage ? (thumb.readBackStatus ?? null) : (thumb.status ?? null);
  const body = readBackStage
    ? (thumb.readBackBody || thumb.errorBody || thumb.detail || thumb.message)
    : (thumb.body || thumb.errorBody || thumb.detail || thumb.message);
  const failedCall = thumb.failedCall || (readBackStage ? "videos.list" : "thumbnails.set");
  return classifyThumbnailFailure(
    { status, body, detail: thumb.detail, message: thumb.message, error: thumb.error, reason: thumb.reason },
    { platform, failedCall },
  );
}

/** True when a thumbnail queue row is permanently unavailable and must not be retried. */
export function isThumbnailUnavailable(item = {}) {
  return item?.unavailable === true
    || item?.reason === THUMBNAIL_PERMISSION_DENIED
    || item?.reason === THUMBNAIL_UNAVAILABLE;
}

/** Exit code for a thumbnail step: 1 when a real (non-permission) failure happened. */
export function thumbnailStepExitCode(rows = []) {
  return (Array.isArray(rows) ? rows : []).some((row) => row && row.fatal === true) ? 1 : 0;
}

/**
 * Count this run's thumbnail outcomes. A permission skip is counted as skipped
 * with its reason and scope; a transient or other failure is counted as failed.
 */
export function summarizeThumbnails({ retryRows = [], broadcastRows = [] } = {}) {
  const events = [];
  for (const row of Array.isArray(retryRows) ? retryRows : []) {
    if (row && row.scope === "thumbnail") events.push(row);
  }
  const explicit = new Set();
  for (const row of Array.isArray(broadcastRows) ? broadcastRows : []) {
    if (!row) continue;
    if (row.scope === "thumbnail") {
      events.push(row);
      explicit.add(`${row.platform}|${row.kind}`);
    }
  }
  for (const row of Array.isArray(broadcastRows) ? broadcastRows : []) {
    if (!row || row.scope || row.platform !== "youtube") continue;
    const key = `youtube|${row.kind}`;
    if (explicit.has(key)) continue;
    if (row.ok === true && row.thumb?.verified === true) {
      events.push({ scope: "thumbnail", platform: "youtube", kind: row.kind, ok: true });
    } else if (row.ok === true && row.thumb && row.thumb.state !== "none" && row.thumb.verified !== true && row.thumb.errorClass) {
      events.push({
        scope: "thumbnail", platform: "youtube", kind: row.kind, ok: false,
        errorClass: row.thumb.errorClass,
        reason: row.thumb.errorClass === "permission" ? THUMBNAIL_PERMISSION_DENIED : (row.thumb.errorClass === "transient" ? THUMBNAIL_TRANSIENT_ERROR : THUMBNAIL_FAILED),
        skipped: row.thumb.errorClass === "permission" ? THUMBNAIL_UNAVAILABLE : null,
        unavailable: row.thumb.errorClass === "permission",
        requiredScope: row.thumb.requiredScope || null,
        fatal: row.thumb.errorClass !== "permission",
      });
    }
  }
  const summary = {
    total: events.length,
    verified: 0,
    skipped: 0,
    failed: 0,
    skippedReasons: {},
    failedReasons: {},
    requiredScopes: [],
  };
  const scopes = new Set();
  for (const row of events) {
    if (row.ok === true) {
      summary.verified += 1;
      continue;
    }
    const permission = row.unavailable === true || row.errorClass === "permission" || row.skipped === THUMBNAIL_UNAVAILABLE;
    const knownLimit = row.skipped === "PLATFORM_LIMIT";
    const reason = row.reason || row.skipped || (permission ? THUMBNAIL_PERMISSION_DENIED : THUMBNAIL_FAILED);
    if (permission || knownLimit) {
      summary.skipped += 1;
      summary.skippedReasons[reason] = Number(summary.skippedReasons[reason] || 0) + 1;
    } else {
      summary.failed += 1;
      summary.failedReasons[reason] = Number(summary.failedReasons[reason] || 0) + 1;
    }
    if (row.requiredScope) scopes.add(String(row.requiredScope));
  }
  summary.requiredScopes = [...scopes];
  return summary;
}
